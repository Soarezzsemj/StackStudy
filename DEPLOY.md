# Deploy do StackStudy (Neon + Render + Vercel)

Guia passo a passo, na ordem certa. Tudo usa planos gratuitos.

```
Navegador ──► Vercel (frontend estático)
                │  /api/*  (rewrite: o navegador vê uma origem só)
                ▼
              Render (backend Spring Boot, Docker, plano free)
                │  pooled: aplicação  ·  direta: migrations (Flyway)
                ▼
              Neon (PostgreSQL, plano free)

GitHub Actions ── pg_dump semanal (criptografado) ──► artifact privado
```

**Como cada parte se comporta no plano free**

- **Render free:** hiberna após ~15 min sem tráfego. Tem 512 MB de RAM e CPU bem limitada (~0,1 CPU).
  - Medimos o boot da imagem com esses limites: cerca de **90–105 s** até o health responder. Com o tempo de o Render acordar o container, conte com **1,5–2 min** no primeiro acesso depois de um tempo parado.
  - Com o serviço acordado, as respostas são normais. Veja "Quando migrar para sempre ligado".
- **Neon free:** o banco "dorme" depois de alguns minutos parado e acorda sozinho em menos de 1 s.
- **Frontend:** mostra o aviso "Acordando o servidor…" quando uma requisição passa de 3 s.

---

## Checklist rápido

- [ ] 1. Neon: projeto criado, **URL direta** e **URL pooled** copiadas
- [ ] 2. `JWT_SECRET` gerado e guardado num gerenciador de senhas
- [ ] 3. Render: serviço criado pelo `render.yaml`, variáveis preenchidas, logs com migration aplicada, `/actuator/health/liveness` e `/actuator/health/readiness` = `UP`
- [ ] 4. `frontend/vercel.json` com o host real do Render; projeto na Vercel com root `frontend/`; primeiro deploy ok
- [ ] 5. Teste ponta a ponta: cadastro, login, refresh, logout e cookie `HttpOnly` + `Secure`
- [ ] 6. GitHub: repositório **privado**, secrets do backup criados, backup rodado uma vez à mão
- [ ] 7. Monitor gratuito chamando `/actuator/health/liveness` a cada 5–10 min (opcional, recomendado)
- [ ] 8. Painel do admin: conta criada **antes**, depois `ADMIN_EMAILS` no Render (opcional)
- [ ] 9. Roadmaps: `ROADMAPS_PREMIUM_ENABLED` ausente ou `false` (lançamento, tudo grátis)
- [ ] 10. Cadernos: `NOTE_ATTACHMENTS_ENABLED` ausente ou `false`; `NOTES_AI_ENABLED` ausente (a IA da nota segue o `AI_ENABLED`)
- [ ] 11. Google: `AUTH_GOOGLE_ENABLED` ausente ou `false` até seguir a seção 16 (cliente OAuth e Termos)
- [ ] 12. Cobrança: `BILLING_ENABLED` ausente ou `false` até seguir a seção 17 (Stripe, textos legais, contador)
- [ ] 13. Documentos legais: `TERMS_VERSION`/`PRIVACY_VERSION` = `2026-11-30` no Render **antes** de ligar IA, cobrança ou Google (seção 18); `APP_ENV=production` na Vercel
- [ ] 14. Integração das Fases 13.1 a 23: seguiu a seção 19 (variáveis, Google Cloud, webhook do Stripe, limite de upload)
- [ ] 15. Leu "O que fazer se…"

---

## 1. Neon (banco)

1. Crie uma conta em <https://neon.tech> e um **projeto** (um só).
   - **Região:** escolha a mesma área do Render. Recomendado: **AWS US East 1 (N. Virginia)** com o Render em `virginia`, que já é o padrão no `render.yaml`.
     - O que mais pesa é a distância entre backend e banco: cada requisição faz várias consultas.
     - Neon em São Paulo com Render nos EUA deixa tudo mais lento.
   - **Versão do Postgres:** a padrão serve. Anote qual é, porque o backup usa (passo 6).
2. No painel do projeto, clique em **Connect**. Ele mostra a *connection string*.
   - **URL pooled:** com **Connection pooling ligado**, o host tem `-pooler`, por exemplo `ep-xxx-pooler.us-east-1.aws.neon.tech`.
     - Passa pelo PgBouncer do Neon e aguenta muitas conexões.
     - É a da **aplicação** (`DATABASE_URL`).
   - **URL direta:** com **Connection pooling desligado**, o host **não tem** `-pooler`.
     - Conecta direto no Postgres.
     - É a das **migrations** (`DATABASE_DIRECT_URL`) e do **backup**. O pooler não é adequado para DDL, locks e `pg_dump`.
3. Copie as duas no formato que o Neon mostra:
   ```
   postgresql://neondb_owner:SENHA@ep-xxx-pooler.us-east-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require
   postgresql://neondb_owner:SENHA@ep-xxx.us-east-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require
   ```
   - O backend aceita esse formato direto e converte para JDBC sozinho (`PostgresUrl`). Usuário e senha saem da própria URL.
   - Também aceita `jdbc:postgresql://...`. Nesse caso, preencha `DATABASE_USERNAME` e `DATABASE_PASSWORD`.

## 2. Segredo do JWT

```bash
openssl rand -base64 48
```

Guarde o resultado num gerenciador de senhas.

- **Precisa ter pelo menos 32 bytes.** Se faltar ou for curto, o backend **não sobe**, de propósito.
- Trocar o segredo depois desloga todo mundo (os tokens antigos deixam de valer).

## 3. Render (backend)

1. Crie uma conta em <https://render.com> e conecte o GitHub.
2. **New → Blueprint** e escolha este repositório. O Render lê o `render.yaml` da raiz e cria o serviço `stackstudy-api`:
   - Docker, plano free, `healthCheckPath: /actuator/health/liveness`, região `virginia`.
   - O health check usa o **liveness**, que não consulta o banco (veja o passo 7).
   - Ele **não** cria banco, porque usamos o Neon.
   - Quer outra região? Edite `region` no `render.yaml` antes de criar.
   - Sem Blueprint, faça à mão: **New → Web Service → Docker**, Dockerfile `backend/Dockerfile`, contexto `backend`, health check `/actuator/health/liveness`.
3. Preencha as variáveis (o Render pede cada uma; a tabela completa está no fim):

   | Variável | Valor |
   | --- | --- |
   | `SPRING_PROFILES_ACTIVE` | `prod` |
   | `DATABASE_URL` | URL **pooled** do Neon |
   | `DATABASE_DIRECT_URL` | URL **direta** do Neon |
   | `DATABASE_USERNAME` / `DATABASE_PASSWORD` | deixe em branco se estão na URL |
   | `JWT_SECRET` | o segredo do passo 2 |
   | `ALLOWED_ORIGINS` | **em branco** (o rewrite da Vercel faz tudo ser mesma origem) |
   | `JAVA_TOOL_OPTIONS` | em branco |

4. Espere o primeiro deploy. O build leva alguns minutos. Nos **Logs**, procure:
   ```
   The following 1 profile is active: "prod"
   Migrating schema "public" to version "1 - init"
   Successfully applied 1 migration to schema "public", now at version v1
   Tomcat started on port 10000
   Started StackStudyApplication in ... seconds
   ```
5. Confira os dois endpoints de health:
   - `https://<seu-servico>.onrender.com/actuator/health/liveness`: `{"status":"UP"}`. Só diz que o processo está vivo; **não consulta o banco**.
   - `https://<seu-servico>.onrender.com/actuator/health/readiness`: `{"status":"UP"}`. Este **consulta o Neon**; use para diagnóstico, não para pings frequentes. (O `/actuator/health` agregado pede login desde a Fase 7: só os dois probes são públicos.)
   - Anote o host (`<seu-servico>.onrender.com`): ele vai no `vercel.json`.
   - Em prod o Swagger fica desligado (404). Para ligar temporariamente: `SWAGGER_ENABLED=true`.

## 4. Vercel (frontend)

1. Em `frontend/vercel.json`, troque **`SEU-SERVICO.onrender.com`** pelo host real do passo 3:
   ```json
   { "source": "/api/(.*)", "destination": "https://stackstudy-api-xxxx.onrender.com/api/$1" }
   ```
   - **Enquanto o placeholder estiver lá, o build na Vercel falha de propósito** (`scripts/check-vercel-config.mjs`).
   - Commite e faça push.
2. Crie uma conta em <https://vercel.com>, **Add New → Project** e importe o repositório.
   - **Root Directory:** `frontend`
   - **Framework:** Vite (detectado). Build e output já vêm do `vercel.json`.
3. **Environment Variables** (Production):

   | Variável | Valor |
   | --- | --- |
   | `VITE_API_URL` | `/api` (é o padrão; pode omitir) |
   | `VITE_WAKE_URL` | `https://<seu-servico>.onrender.com/actuator/health/liveness` |

   - O `VITE_WAKE_URL` acorda o backend assim que alguém abre o app, antes do login. O ping vai direto ao Render, sem passar pelo rewrite.
   - Use o **liveness**: acordar o backend não precisa acordar o banco junto (o login logo em seguida faz isso).
   - Variáveis `VITE_*` entram **no build**: depois de mudar, faça **Redeploy**.
4. **Deploy.** O app fica em `https://<projeto>.vercel.app`.

## 5. Verificação ponta a ponta

Abra o app numa janela anônima, com o DevTools aberto (F12).

1. **Primeiro acesso:** se o backend estava dormindo, o aviso "Acordando o servidor…" aparece. Espere.
2. **Cadastro:** crie uma conta. Você deve cair no Cockpit.
3. **Mesma origem:** na aba *Network*, as chamadas vão para `https://<projeto>.vercel.app/api/...`. Nunca devem ir direto para `onrender.com`; só o ping de wake vai.
4. **Cookie:** em *Application → Cookies → <projeto>.vercel.app*, confira `ss_refresh`:
   - **HttpOnly** ✓ e **Secure** ✓
   - **SameSite** `Lax`
   - **Path** `/api/auth`
5. **Recarregar** a página: você continua logado (o app renova a sessão pelo cookie).
6. **Refresh do token:** o access token dura 15 min. Espere 16 min com a aba aberta e clique em outra página: deve continuar funcionando, com um `POST /api/auth/refresh` 200 no Network.
   - Para testar mais rápido, ponha `JWT_ACCESS_TTL=PT1M` no Render, teste e **remova depois**.
7. **Logout:** clique em Sair. O cookie some. Recarregue: você vai para o login.
8. **Login** de novo com a mesma conta.
9. **Segurança (Fase 7):**
   - `curl -sI https://<projeto>.vercel.app | grep -i -E "content-security|strict-transport|x-frame"`: os três cabeçalhos aparecem.
   - `curl -s -o /dev/null -w "%{http_code}\n" https://<seu-servico>.onrender.com/actuator/health`: **401** (só liveness e readiness são públicos).
   - Errar a senha 11 vezes seguidas na mesma conta: a 11ª tentativa responde "Muitas tentativas" (429) e a conta fica bloqueada por 15 min, mesmo com a senha certa.

## 6. Backup do banco (GitHub Actions)

O workflow `.github/workflows/db-backup.yml` faz o backup assim:

1. Roda todo domingo às 06:00 UTC, ou quando você dispara à mão.
2. Faz `pg_dump` (formato custom, `--no-owner --no-privileges`).
3. **Criptografa** com GPG (AES-256) e guarda como artifact.

> ⚠️ **O repositório precisa ser privado.** Mesmo criptografado, o backup não deve ficar público.

1. **Settings → Secrets and variables → Actions → New repository secret:**
   - `DATABASE_DIRECT_URL`: URL **direta** do Neon no formato `postgresql://...`. Não use a JDBC nem a pooled.
   - `BACKUP_PASSPHRASE`: frase longa e aleatória (ex.: `openssl rand -base64 32`). **Guarde num gerenciador de senhas: sem ela o backup não abre.**
2. *(Opcional)* Na aba **Variables**: `BACKUP_RETENTION_DAYS` (padrão 30; máximo 90 em repositório privado no plano free).
3. Se o seu Neon usa uma versão do Postgres **maior que 17**, ajuste `PG_MAJOR` no workflow. Se esquecer, o próprio workflow avisa e falha.
4. **Actions → DB backup → Run workflow.** Confira que terminou verde e que há um artifact `db-backup-<data>`.

### Como restaurar

```bash
# 1. Baixar o artifact (ou pela página do run no GitHub)
gh run list --workflow db-backup.yml
gh run download <RUN_ID> --dir restore
cd restore/db-backup-*/

# 2. Conferir integridade e descriptografar (pede a BACKUP_PASSPHRASE)
sha256sum -c stackstudy-*.dump.gpg.sha256
gpg --output backup.dump --decrypt stackstudy-*.dump.gpg

# 3. Restaurar (cliente pg_restore da mesma versão ou mais nova que a do pg_dump)
pg_restore --no-owner --no-privileges --clean --if-exists \
  --dbname "postgresql://...URL DIRETA DO DESTINO..." backup.dump
```

### Ensaio de restauração (testado)

Backup que nunca foi restaurado não é backup. O script `scripts/db-restore-drill.sh` repete, **só no seu computador** (Docker, sem nuvem e sem credencial real), os mesmos comandos do workflow e da restauração acima:

1. Sobe dois Postgres vazios, aplica todas as migrations no primeiro e põe dados em todas as tabelas.
2. `pg_dump --format=custom --no-owner --no-privileges` → `pg_restore --list` → GPG AES-256 → `sha256sum`.
3. `sha256sum -c` → `gpg --decrypt` → `pg_restore --clean --if-exists` no segundo banco, duas vezes (a restauração é repetível).
4. Compara a contagem de linhas de cada tabela e uma amostra com acentos e arrays.

```bash
bash scripts/db-restore-drill.sh      # na raiz do repositório; precisa de docker, gpg e sha256sum
```

Resultado do ensaio feito na Fase 7 (Postgres 16, migrations V1–V8): **OK**. As 15 tabelas (`users`, `auth_sessions`, `refresh_tokens`, `semesters`, `subjects`, `assessments`, `absences`, `tasks`, `study_sessions`, `decks`, `cards`, `card_reviews` e os três `*_settings`) voltaram com as mesmas contagens e os mesmos dados. Rode de novo depois de qualquer migration nova; para testar com a versão do seu Neon, use `PG_IMAGE=postgres:17-alpine bash scripts/db-restore-drill.sh`.

Para ensaiar com o **backup real** (artifact do GitHub), siga "Como restaurar" apontando o `pg_restore` para um **branch novo do Neon**, nunca para o banco em uso.

**Dica:** restaure primeiro num **branch novo do Neon** (Branches → New branch), confira os dados e só então troque as URLs do Render para esse branch. Assim o banco atual não é tocado.

## 7. Manter o backend acordado (monitor gratuito)

O Render free hiberna depois de ~15 min sem tráfego, e acordar leva 1,5–2 min. Um monitor externo que chama o backend a cada 5–10 min evita isso: o serviço nunca chega a dormir.

**Use sempre o liveness:** `https://<seu-servico>.onrender.com/actuator/health/liveness`

### Por que não usar o readiness

| Endpoint | O que confere | Toca no banco? | Uso |
| --- | --- | --- | --- |
| `/actuator/health/liveness` | O processo Java está vivo | **Não** | Monitor, health check do Render, `VITE_WAKE_URL` |
| `/actuator/health/readiness` | O app **e o banco** respondem | **Sim** (abre conexão com o Neon) | Diagnóstico manual |
| `/actuator/health` (agregado) e componentes | Detalhes | Sim | **Não é público** (401) |

- O Neon cobra o tempo de banco ligado em **CU-horas**. Quando ninguém usa, a compute "dorme" (*scale to zero*) depois de ~5 min e para de consumir.
- Um ping que toca no banco a cada 5–10 min **nunca deixa o Neon dormir**: o banco fica ligado 24 h por dia mesmo sem nenhum usuário.
  - Na menor compute (0,25 CU), isso dá **~180 CU-horas por mês** (0,25 × ~730 h).
  - É mais do que a cota mensal do plano free (confira o valor atual em <https://neon.tech/pricing>). Esgotada a cota, o banco fica indisponível até o mês virar.
- O liveness mantém o **Render** acordado sem acordar o **Neon**. O banco só liga quando alguém realmente usa o app.

> O health check do próprio Render (`healthCheckPath` no `render.yaml`) também usa o liveness, pelo mesmo motivo.

### Opção A: UptimeRobot

1. Crie uma conta em <https://uptimerobot.com> (plano free).
2. **Add New Monitor**:
   - **Monitor Type:** HTTP(s)
   - **URL:** `https://<seu-servico>.onrender.com/actuator/health/liveness`
   - **Monitoring Interval:** 5 minutos (o mínimo do plano free)
3. Em **Alert Contacts**, deixe o seu e-mail: você recebe um aviso se o backend cair.

### Opção B: cron-job.org

1. Crie uma conta em <https://cron-job.org>.
2. **Create cronjob**:
   - **URL:** `https://<seu-servico>.onrender.com/actuator/health/liveness`
   - **Execution schedule:** a cada 5 ou 10 minutos
3. Em **Notifications**, ligue o aviso de falha, se quiser.

### Conferir que funcionou

- No painel do Render, o serviço deixa de aparecer como hibernado, e o primeiro acesso ao app fica rápido.
- No painel do Neon (**Monitoring**), a compute continua indo para **Idle** depois de alguns minutos sem uso do app, mesmo com o monitor ligado. Se ela ficar sempre **Active**, algum ping está usando o health com banco.
- **Horas do Render:** um serviço ligado o mês inteiro usa ~730 h das horas gratuitas mensais de instância do Render (confira o limite atual). Se você tiver outro serviço free no mesmo workspace, eles dividem essas horas.

---

## 8. Painel do admin (`/admin/status`)

O painel mostra saúde do serviço e uso agregado (ativos, retenção, funil, erros). Só quem tem papel **ADMIN** abre; o papel é conferido no banco a cada requisição e cada acesso fica registrado (`admin_access_log`, 90 dias).

### Virar admin (na ordem certa)

1. **Crie a sua conta primeiro**, pelo próprio app (cadastro normal), com o e-mail que vai ser o do admin.
2. No Render: **Environment → `ADMIN_EMAILS`** = esse e-mail. Vários admins: separe por vírgula (`dono@x.com,outra@y.com`).
3. **Save Changes** (o Render reinicia o serviço). Na inicialização, o backend:
   - promove a ADMIN **só contas que já existem** com esses e-mails;
   - rebaixa para USER quem era ADMIN e saiu da lista (lista vazia = nenhum admin).
4. Saia e entre de novo no app: o link **Administração** aparece na barra lateral.

> ⚠️ **Por que a ordem importa:** o cadastro nunca dá papel de admin. Se você configurasse a variável antes de criar a conta, alguém poderia registrar o seu e-mail primeiro e virar admin no próximo reinício. Criando a conta antes, o e-mail já é seu (o cadastro de outra pessoa com ele falha).
>
> Confira no log do boot a linha `Admin roles synced from ADMIN_EMAILS: 1 listed, 1 promoted, 0 demoted` (só contagens; e-mail não vai para o log).

Localmente: ponha `ADMIN_EMAILS=demo@stackstudy.local` no `.env`, suba com `SEED_DEMO=true docker compose up` e **reinicie o backend uma vez** depois que a conta de demonstração for criada (`docker compose restart backend`).

### Links para os painéis dos provedores

O app **não consegue medir** horas do Render, CU-horas do Neon nem tráfego da Vercel sem tokens desses serviços, e nenhum token é pedido. O painel mostra só o que mede (tamanho do banco, latência, memória, inicializações) e, para o resto, cartões com link. Configure no Render (todas opcionais, precisam começar com `https://`):

| Variável | Exemplo |
| --- | --- |
| `ADMIN_LINK_RENDER` | `https://dashboard.render.com/web/srv-xxxxxxxx` |
| `ADMIN_LINK_NEON` | `https://console.neon.tech/app/projects/<projeto>` |
| `ADMIN_LINK_VERCEL` | `https://vercel.com/<time>/<projeto>` |
| `ADMIN_LINK_BACKUP` | `https://github.com/<você>/<repo>/actions/workflows/db-backup.yml` |

Sem a variável, o cartão diz qual falta. O commit em produção aparece sozinho (o Render injeta `RENDER_GIT_COMMIT`).

### Custo no plano grátis

- Nada roda em segundo plano. "Última atividade" grava no máximo **1 vez por minuto por usuário**; erros são contados em memória e gravados no máximo 1 vez por minuto; a limpeza de dados antigos roda junto de uma dessas escritas, **no máximo 1 vez por dia**.
- O painel se atualiza a cada 60 s **só com a aba visível**: deixá-lo aberto num canto não mantém o Render e o Neon acordados.

---

## 9. Roadmaps e o futuro Premium (`ROADMAPS_PREMIUM_ENABLED`)

Os roadmaps são conteúdo estático, versionado por migration (`V11__roadmaps_seed.sql`): o backend lê tudo uma vez por inicialização (4 consultas) e serve da memória, sem job em segundo plano. Para mudar ou acrescentar conteúdo, crie uma migration nova e faça deploy.

| Valor | Efeito |
| --- | --- |
| `false` ou ausente (**padrão, recomendado agora**) | Lançamento: tudo liberado, inclusive as etapas marcadas como PREMIUM. A tela mostra "Lançamento: tudo grátis por tempo limitado". |
| `true` | Etapas (ou roadmaps) PREMIUM vêm com `locked: true`: título visível, descrição e materiais escondidos, progresso e sessões de foco nelas recusados (403 `ROADMAP_STAGE_LOCKED`). O botão "Ver planos" aparece **desativado**. |

> ⚠️ Não ligue a flag em produção antes de existir assinatura: nesta fase **ninguém** tem direito ao Premium (`NoPremiumEntitlements` responde sempre "não"), então todo mundo perderia acesso à última etapa de cada roadmap. O ponto de extensão está em `PremiumEntitlements` (ver CLAUDE.md, "Roadmaps").

Para testar localmente: `ROADMAPS_PREMIUM_ENABLED=true docker compose up`.

---

## 10. Salas de estudo (presença em memória)

Não há variável nova: os tempos e limites ficam em `stackstudy.rooms.*` no `application.yml` (heartbeat de 30 s, ausente após 2 min, TIMEOUT após 15 min, salvamento a cada 30 min, confirmação de presença a cada 60 min com 5 min para responder; 5 salas por dono, 10 por pessoa; limites de criação, entrada, denúncia e reação).

**Como funciona no plano grátis**

- A presença ("quem está estudando agora"), o cronômetro de cada sessão e as reações ficam **na memória do backend** (`RoomPresence`). O heartbeat não abre transação nem consulta o banco; só grava ao começar, a cada 30 min, ao pausar/retomar/parar e ao encerrar.
- **Não há job em segundo plano**: sessão sem heartbeat é encerrada (TIMEOUT, com o tempo até o último heartbeat válido) quando alguém lê a presença da sala ou quando a própria pessoa volta ao app.
- **Reinício/deploy**: a memória zera. No desligamento normal (SIGTERM do Render) o backend grava o que estava em memória; cada sessão se reconstrói no próximo heartbeat (até 30 s) a partir do último salvamento. Num desligamento brusco perde-se no máximo o tempo desde o último salvamento (≤ 30 min). As reações não entregues se perdem.
- **Neon dormindo**: sala vazia não acorda nada. Com alguém estudando, o backend fica acordado (são requisições a cada 30 s) e o banco recebe poucas consultas por minuto que já existiam antes (checagem da sessão do login a cada 30 s e "última atividade" a cada minuto), não da presença. Ou seja: enquanto alguém estuda numa sala, o Neon tende a não suspender; quando todos saem, volta a dormir.
- O polling da presença (30 s) e do ranking (2 min) para com a aba oculta; o heartbeat continua (senão o tempo pararia de contar), e o "Ainda está estudando?" evita cronômetro ligado sem estudo.

**Limitações**: a memória vale por instância. Com **mais de uma instância** (ou várias réplicas), cada uma veria só parte da presença e a mesma sessão poderia ser contada em duas. Mantenha uma instância só (é o caso do Render free).

**Para escalar depois** (fora desta fase):

1. Trocar `RoomPresence` e `RoomDirectory` por um armazenamento compartilhado (Redis: hash por sessão com TTL de 2 min, conjunto por sala), mantendo `LiveSession` como regra pura.
2. Trocar o polling por WebSocket/SSE (Spring WebSocket + STOMP, ou SSE) para empurrar presença e reações; o heartbeat pode virar ping do socket.
3. Com Redis, o rate limit (`RateLimiter`) e o cache da sessão do login também passam a ser compartilhados.

---

## 11. Cadastro (aceite, idade mínima, e-mail, Google, foto)

O cadastro em 3 passos funciona sem configurar nada. As variáveis abaixo são opcionais; as três "ENABLED" ficam **desligadas** até você decidir os provedores.

| Variável | Padrão | O que faz |
| --- | --- | --- |
| `TERMS_VERSION` / `PRIVACY_VERSION` | `2026-11-30` | Versão (data AAAA-MM-DD) gravada no aceite de cada conta. Quem aceitou outra versão precisa aceitar a vigente para continuar (Fase 23, seção 18). Igual à dos arquivos `frontend/src/content/legal/*.md` (páginas `/termos` e `/privacidade`); mude junto com o texto (ver CLAUDE.md, "Documentos legais"). |
| `MIN_AGE` | `18` | Idade mínima gravada com a confirmação ("Tenho 18 anos ou mais"). O serviço é só para maiores de 18. O app não pede data de nascimento. |
| `APP_URL` | `http://localhost:5173` | Endereço do frontend (ex.: `https://<app>.vercel.app`), usado nos links do e-mail e no retorno do Google. |
| `EMAIL_VERIFICATION_ENABLED` | `false` | Liga a confirmação de e-mail: o cadastro responde "confira seu e-mail" (igual para e-mail novo e já cadastrado, sem enumeração) e o login só entra depois do link. **Em `prod` o boot falha** se estiver ligada sem um `EmailSender` real: hoje só existe o `LogEmailSender` (escreve no log, para desenvolvimento). Escolher e configurar o provedor fica para você. |
| `PROFILE_PHOTO_ENABLED` | `false` | Upload de foto (JPEG/PNG até 2 MB, conferida pelo conteúdo e regravada sem metadados). **O boot falha** se estiver ligada sem um `ProfilePhotoStorage`: o plano grátis não tem onde guardar arquivos (o disco do Render some a cada deploy). Avatar = iniciais. |
| `AUTH_GOOGLE_ENABLED` | `false` | Login e cadastro com Google (Fase 21). Ligado **sem** as três variáveis abaixo, o app sobe normal, o botão não aparece e o log de inicialização diz quais nomes faltam. Desligado, `/api/auth/google/*` responde 404. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `GOOGLE_REDIRECT_URI` | vazio | Cliente OAuth do Google. Passo a passo na **seção 16**. Os nomes antigos `AUTH_GOOGLE_*` continuam valendo. |

O login com Google (regras de vínculo, cadastro com 18+ e aceite, desvincular) está na seção 16.

**Enumeração de contas**: com a verificação de e-mail desligada (padrão), e-mail já cadastrado recebe 409 com mensagem neutra (não dá para esconder totalmente, porque o cadastro abre sessão na hora). Mitigação: o BCrypt roda sempre (mesmo tempo), limite por IP (5 cadastros/10 min) e por e-mail. Ligar `EMAIL_VERIFICATION_ENABLED` resolve de vez.

---

## 12. Cadernos (notas no banco; anexos e IA desligados)

O texto das notas fica **no Postgres** (`notes.body_md`), nunca em arquivo no servidor: o disco do
Render free é apagado a cada deploy. Não há variável obrigatória.

- **Tamanho**: até 200 mil caracteres por nota e 2000 notas por usuário (`stackstudy.notes.*` no
  `application.yml`). No pior caso (todos no limite) isso passaria da cota free do Neon (0,5 GB);
  na prática uma nota de aula tem poucos KB. Acompanhe `pg_database_size` no painel do admin.
- **Busca**: full-text em português (`tsvector` + índice GIN), sem extensão do Postgres (o texto é
  normalizado sem acentos pela aplicação). Nada a configurar no Neon.
- **Exportar**: `.md` por nota e `.zip` com tudo (montado em fluxo, sem guardar no disco).
- **Escritas** (autosave a cada ~1,5 s de pausa): limite de 120 por minuto por usuário, em memória.

### Anexos e imagens (`NOTE_ATTACHMENTS_ENABLED`, padrão `false`)

Só existe o ponto de extensão `note.NoteAttachmentStorage` (guardar, ler, apagar). **O boot falha**
se a flag for ligada sem um bean que implemente a interface. Para ligar no futuro:

1. Escolha um armazenamento de objetos (S3, Cloudflare R2, Supabase Storage...) e crie o bucket
   **privado**; credenciais só por variável de ambiente.
2. Implemente `NoteAttachmentStorage` (com `@Component`), uma tabela de anexos nova (migration) com
   `user_id` (entra na exportação LGPD e é apagada em cascata) e as rotas de envio com limite de
   tamanho e tipo conferido pelo conteúdo (como a foto de perfil).
3. Sirva os arquivos só para o dono (URL assinada curta ou proxy pela API); nunca público.
4. Ligue `NOTE_ATTACHMENTS_ENABLED=true` no Render.

Hoje, imagem por endereço externo no Markdown **não é carregada** na tela (mostra o texto
alternativo), para não revelar o endereço de quem lê.

### IA nos cadernos (`NOTES_AI_ENABLED`, padrão `true`)

Desde a Fase 20 a IA da nota segue a chave geral da IA (`AI_ENABLED` + convidados + pausa +
consentimento + cota; seção 15). `NOTES_AI_ENABLED=false` desliga só a IA dos cadernos: as rotas
`/api/ai/notes/**` respondem 404 e o painel diz que a IA não está disponível.

## 13. IA (provedor trocável, cota e consentimento)

**Tudo nasce desligado.** Com `AI_ENABLED=false` (padrão), toda rota `/api/ai/**` responde 404 e
o frontend não mostra nada. Nenhuma chave fica no repositório; o app nunca grava nem registra em
log o material enviado, as instruções ou a resposta (só metadados: usuário, tipo, plano, modelo,
tokens, duração e resultado).

### Como funciona

- Só o `AiService` chama provedor. O `AiRouter` escolhe provedor e modelo pelo **plano** do usuário
  (hoje todo mundo é FREE; a Fase 22 muda isso no `PlanService`).
- Provedores: `gemini` (projeto do Google **sem faturamento** = nível gratuito, `GEMINI_API_KEY`),
  `gemini-paid` (projeto **com faturamento**, `GEMINI_PAID_API_KEY`), `claude` (esqueleto,
  sempre indisponível) e `fake` (respostas fixas, para testes e desenvolvimento; recusado em prod).
  Sem chave, o provedor fica indisponível e a geração responde `AI_UNAVAILABLE` sem cobrar.
- Saída sempre em JSON conferido por esquema; fora do esquema = uma nova tentativa e, se falhar de
  novo, erro amigável (`AI_INVALID_OUTPUT`) **sem cobrar**. 429/5xx/tempo limite do provedor =
  `AI_BUSY` ("a IA está cheia"), **sem cobrar**. Outro 4xx (chave inválida, API desligada no
  projeto, modelo inexistente, pedido inválido) = `AI_UNAVAILABLE` ("a IA está indisponível"),
  **sem cobrar**: esperar não resolve, é configuração.
- **Diagnóstico pelo log**: cada geração grava uma linha `ai_call ... attempts= httpStatus=
  providerError= result=` (nunca chave, material, instruções nem resposta). Exemplos de
  `result=REJECTED`: `httpStatus=404 providerError=NOT_FOUND` (modelo de `AI_*_MODEL` não existe ou
  saiu do ar), `httpStatus=400 providerError=INVALID_ARGUMENT:API_KEY_INVALID` (chave errada),
  `httpStatus=403 providerError=PERMISSION_DENIED:SERVICE_DISABLED` (Generative Language API
  desligada no projeto da chave), `httpStatus=400 providerError=FAILED_PRECONDITION` (nível
  gratuito sem suporte na região do servidor), `httpStatus=400 providerError=INVALID_ARGUMENT`
  (corpo do pedido recusado, ex.: esquema). `PROVIDER_UNAVAILABLE` = variável da chave vazia.
- Cota: as unidades são **reservadas antes** da chamada (atualização atômica no banco), confirmadas
  no sucesso e devolvidas na falha. Renova no dia 1º às 00:00 no fuso do perfil (sem fuso no
  perfil, o do navegador). Reserva presa por queda do servidor volta depois de 10 min, na próxima
  reserva da mesma pessoa (sem job).
- Teto global do mês (`AI_GLOBAL_MONTHLY_UNITS`, em UTC): estourou, todo mundo recebe `AI_BUSY` e a
  tela avisa. Há também um limite por minuto por usuário (`AI_REQUESTS_PER_MINUTE`).
- **Nunca** contorne limites do provedor criando várias chaves ou projetos. As duas chaves do
  Gemini existem só para separar o nível gratuito (FREE) do pago (quem paga).

### Regra de privacidade: quem paga nunca usa o nível gratuito

No nível gratuito, o provedor pode usar o material para melhorar os modelos. Por isso:

- STUDENT e PRO só podem apontar para modelo com `paid-tier: true`; **o boot falha** se não.
- O nível declarado precisa bater com a credencial: `gemini` é sempre gratuito, `gemini-paid` e
  `claude` sempre pagos. Declarar `paid-tier: true` no `gemini` também **impede o boot**.

### Ligar na fase de teste (convidados)

1. Crie (você) um projeto no Google AI Studio e gere a chave. Coloque em `GEMINI_API_KEY` no Render.
2. `AI_ALLOWED_EMAILS=voce@exemplo.com,...` (contas já criadas ou futuras) e `AI_ENABLED=true`.
3. Redeploy. Só esses e-mails veem o cartão "Uso de IA" no Perfil e o resumo na barra lateral.
4. O texto de consentimento ainda é um **rascunho** (`backend/src/main/resources/ai/consent.pt-BR.md`,
   marcado com `[TEXTO JURÍDICO PENDENTE`). Com convidados o boot só avisa no log; com
   `AI_OPEN_TO_ALL=true` em prod, **o boot falha** até o texto final estar no lugar.
5. Abrir para todos: texto final aprovado, `AI_CONSENT_VERSION` nova e `AI_OPEN_TO_ALL=true`.

### Pausar na hora (kill switch)

- **Sem deploy nem reinício**: no SQL Editor do Neon,
  `UPDATE ai_settings SET kill_switch = true, updated_at = now();` (e `false` para voltar). É lido
  a cada chamada; as gerações respondem `AI_BUSY` e nada é cobrado.
- Pela variável `AI_KILL_SWITCH=true`: vale a partir do próximo boot (o Render reinicia o serviço
  ao salvar a variável).

### Variáveis

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `AI_ENABLED` | `false` | Liga a IA. Desligada = 404 em `/api/ai/**`. |
| `AI_KILL_SWITCH` | `false` | Pausa (ver acima; a tabela `ai_settings` pausa sem reiniciar). |
| `AI_ALLOWED_EMAILS` | vazio | Convidados (vírgula). Vazio = ninguém, a menos que `AI_OPEN_TO_ALL`. |
| `AI_OPEN_TO_ALL` | `false` | Todo usuário enxerga a IA. Em prod exige o texto de consentimento final. |
| `GEMINI_API_KEY` | vazio | Chave do projeto **sem faturamento** (nível gratuito, plano FREE). |
| `GEMINI_PAID_API_KEY` | vazio | Chave do projeto **com faturamento** (STUDENT/PRO; FREE depois da migração). |
| `GEMINI_BASE_URL` | API v1beta do Google | Só para testes. |
| `AI_FREE_PROVIDER` / `AI_FREE_MODEL` / `AI_FREE_PAID_TIER` | `gemini` / `gemini-3.5-flash-lite` / `false` | Rota do plano FREE. |
| `AI_STUDENT_PROVIDER` / `AI_STUDENT_MODEL` / `AI_STUDENT_PAID_TIER` | `gemini-paid` / `gemini-3.6-flash` / `true` | Rota do STUDENT (precisa ser paga). |
| `AI_PRO_PROVIDER` / `AI_PRO_MODEL` / `AI_PRO_PAID_TIER` | `gemini-paid` / `gemini-3.6-flash` / `true` | Rota do PRO (precisa ser paga). |
| `AI_FREE_MONTHLY_UNITS` / `AI_STUDENT_MONTHLY_UNITS` / `AI_PRO_MONTHLY_UNITS` | `10` / `60` / `200` | Unidades por mês em cada plano. |
| `AI_COST_UNITS` | `FLASHCARDS=1,QUIZ=1,NOTE_SUMMARY=1,STUDY_PLAN=3` | Custo de cada tipo (todos obrigatórios, 1–100). |
| `AI_GLOBAL_MONTHLY_UNITS` | `1000` | Teto do mês, todos os usuários juntos. |
| `AI_REQUESTS_PER_MINUTE` | `5` | Gerações por minuto por usuário. |
| `AI_TIMEOUT` / `AI_MAX_INPUT_CHARS` / `AI_MAX_OUTPUT_TOKENS` | `PT30S` / `20000` / `8192` | Tempo limite por chamada, tamanho máximo do material e da resposta. |
| `AI_GEMINI_RETRY_MAX_ATTEMPTS` / `_INITIAL_DELAY` / `_MAX_DELAY` / `_JITTER` / `_TOTAL_BUDGET` | `3` / `PT1S` / `PT8S` / `PT0.25S` / `PT40S` | Nova tentativa do Gemini só para 429, 503 e rede/tempo (400, 401, 403 e 404 não repetem). Mantenha o total abaixo dos 120 s do rewrite da Vercel. |
| `AI_CONSENT_VERSION` / `AI_CONSENT_FILE` | `0.1` / `classpath:ai/consent.pt-BR.md` | Versão e texto do consentimento. Versão nova = todos aceitam de novo. |

Os padrões são modelos atuais do Gemini (dezembro de 2026): `gemini-3.5-flash-lite` no FREE e
`gemini-3.6-flash` no STUDENT e no PRO. Os Gemini 2.5 (padrões anteriores) o Google limita a
projetos antigos: num projeto novo a chamada dá `httpStatus=404 providerError=NOT_FOUND` no log
`ai_call`. O Google aposenta modelos com frequência; se aparecer esse 404, confira a lista de
modelos na documentação dele e troque a variável (trocar modelo é só trocar a variável).

> **PRO usa o mesmo modelo do STUDENT por enquanto**: ainda não há um modelo Pro estável
> confirmado. Quando houver, troque `AI_PRO_MODEL` (e o padrão em `application.yml`) para ele;
> o `AI_PRO_PAID_TIER` continua `true`.

### Gatilhos para migrar o FREE do Gemini gratuito para o pago

Migre quando **qualquer** um acontecer:

1. **Primeiro assinante** (Fase 22): `GEMINI_PAID_API_KEY` precisa existir antes de alguém virar
   STUDENT/PRO.
2. **Cota do Google batendo com frequência**: `AI_BUSY` aparecendo para os usuários (veja as
   devolvidas no card "Uso de IA" do Admin: Status e os logs `result=BUSY`) em vários dias da semana.
3. **Usuários ativos de IA acima de `N`** nos últimos 30 dias (card do Admin). **`N` é decisão
   sua**; anote aqui quando definir: `N = ____`.

Como migrar: `AI_FREE_PROVIDER=gemini-paid`, `AI_FREE_PAID_TIER=true` e, se quiser, remova a
`GEMINI_API_KEY`. Reveja `AI_GLOBAL_MONTHLY_UNITS` (agora cada unidade custa dinheiro) e configure um
alerta de gasto no Google Cloud.

### Claude (esqueleto)

`ai.provider.ClaudeProvider` tem a interface pronta e responde "indisponível". Para implementar:
`POST https://api.anthropic.com/v1/messages` com o `HttpClient` do Java (sem SDK), cabeçalhos
`x-api-key` (nova variável `ANTHROPIC_API_KEY`, nunca no repositório) e `anthropic-version`,
`system` = instruções, `messages` = material, saída JSON conferida pelo mesmo esquema, tokens de
`usage.input_tokens`/`output_tokens`; 429/529/5xx = `BUSY`. Depois aponte um plano para `claude`
(ele é sempre de nível pago). Teste com um servidor local, como o `GeminiProviderTest`.

### Testar localmente sem provedor

`.env`: `AI_ENABLED=true`, `AI_OPEN_TO_ALL=true`, `AI_FREE_PROVIDER=fake`; `docker compose up`.
No Perfil aparece "Uso de IA"; aceite o consentimento e gere pelo Swagger
(`POST /api/ai/flashcards` com `{ "text": "...", "count": 5 }`): volta o rascunho fixo do Fake e o
uso sobe 1.

## 14. IA no material (PDF, slides, documentos) e questionário

Fica atrás da mesma chave da IA (`AI_ENABLED` + convidados + kill switch + consentimento + cota).
Desligada, `/api/ai/material/**` e `/api/ai/quiz/**` respondem 404 e a tela não aparece.

### Retenção do material: `AI_MATERIAL_RETENTION=none`

**Nada do material fica guardado.** É uma regra fixa do código (constante
`MaterialProperties.AI_MATERIAL_RETENTION = "none"`, não é variável):

- O arquivo chega como corpo cru da requisição, vai para um **temporário** do contêiner e é apagado
  no fim da mesma requisição (sucesso ou erro). Não existe tabela, coluna nem disco com o arquivo.
- O texto extraído só existe **na memória** durante a chamada à IA. Nunca vai para log (os logs têm
  só metadados: usuário, tipo, modelo, tokens, duração, resultado).
- Fica salvo só o que o estudante **aprovou**: cartas no deck (tabela `cards`) e questões no banco
  de questões (`quiz_questions`, `quiz_options`), com a fonte (página/slide e nome do arquivo).
- O ticket entre as duas etapas (`ai_material_tickets`) guarda só o SHA-256 do arquivo, o número de
  páginas e os horários; vence em 30 min e é apagado na próxima leitura do mesmo usuário.
- O material tem direitos autorais: não há compartilhamento em nenhuma parte; a tela avisa.

### Como uma geração é cobrada (1 unidade, tipo `QUIZ`)

1. **Ler o material** (`POST /api/ai/material/analyze`): confere visibilidade, pausa,
   consentimento e cota **antes** de receber o arquivo; recusa pelo `Content-Length` (e por contador,
   sem ele) acima do limite do plano; tipo pelo conteúdo; páginas/slides antes de extrair; extrai;
   pede os tópicos. **A unidade é cobrada aqui** e sai um ticket de uso único.
2. **Gerar** (`POST /api/ai/material/generate?ticket=...`): o navegador reenvia o mesmo arquivo
   (conferido pelo hash). **Não cobra de novo.** Se a IA falhar, vier fora do esquema ou sobrar
   pouco item válido, a unidade da etapa 1 **volta**. Ticket vencido/usado = 409, ler de novo.
3. Refazer os erros, criar flashcards dos erros e revisar tentativas antigas **não** usam IA.
   "Novo questionário" = nova leitura = 1 unidade.

### Proteções na leitura

PDFBox (PDF) e Apache POI (PPTX/DOCX), no próprio servidor. Tipo pelo conteúdo (a extensão só
precisa concordar); arquivo com senha recusado (PDF e OOXML criptografado); `.pptm/.docm`/macro
recusados; entradas do zip (3000) e tamanho descompactado **real** (200 MB) limitados (anti zip
bomb); tempo limite de 20 s; no máximo 2 leituras ao mesmo tempo por instância (memória do Render
Free; a terceira recebe `AI_BUSY`); 20 leituras por usuário por hora. PDF escaneado (só imagem) =
`MATERIAL_NO_TEXT` (não há OCR). Nenhum link externo é seguido.

### Limites por plano

| Plano | Tamanho | Páginas/slides | Texto enviado à IA |
| --- | --- | --- | --- |
| FREE | `AI_MATERIAL_FREE_MAX_SIZE` = `5MB` | `AI_MATERIAL_FREE_MAX_PAGES` = `20` | `AI_MATERIAL_FREE_MAX_CHARS` = `60000` |
| STUDENT | `AI_MATERIAL_STUDENT_MAX_SIZE` = `20MB` | `AI_MATERIAL_STUDENT_MAX_PAGES` = `100` | `AI_MATERIAL_STUDENT_MAX_CHARS` = `200000` |
| PRO | `AI_MATERIAL_PRO_MAX_SIZE` = `50MB` | `AI_MATERIAL_PRO_MAX_PAGES` = `300` | `AI_MATERIAL_PRO_MAX_CHARS` = `400000` |

Texto acima do limite: a IA lê até a última página que coube e a tela avisa. `AI_MATERIAL_EXTRACTION_TIMEOUT`
(padrão `PT20S`) muda o tempo limite. DOCX: a página vem das quebras que o Word grava, então é
aproximada para arquivos feitos em outros editores.

**Atenção ao proxy da Vercel**: o envio passa pelo rewrite `/api/(.*)` da Vercel, com tempo máximo
de 120 s e corpo sem limite documentado para rewrite externo (o documentado para Functions é 4,5 MB,
abaixo até do padrão do FREE). Se a Vercel recusar, o navegador recebe um erro da própria Vercel
(não o JSON da API). Recomendação e como medir: **seção 19.5**.

### Testar localmente com o Fake

`.env`: `AI_ENABLED=true`, `AI_OPEN_TO_ALL=true`, `AI_FREE_PROVIDER=fake`; `docker compose up`.
Em Flashcards › **Criar com IA**: aceite o consentimento, envie um PDF/PPTX/DOCX com texto, clique
em "Ler material" (o Fake devolve 3 tópicos fixos; o medidor sobe 1), escolha tópicos, quantidades e
dificuldade e gere (o Fake monta itens válidos nos tópicos escolhidos, com fonte dentro das
páginas). Revise, "Adicionar cartas ao deck", "Salvar questões" e "Fazer questionário". No fim,
"Refazer só as que errei" e "Criar flashcards dos meus erros" não mexem no medidor.

### Admin

O cartão "Uso de IA" do Admin: Status mostra quantas questões foram salvas e quantas foram marcadas
"com erro" nos últimos 30 dias, **só a contagem** (nunca o enunciado). Para ver uma questão marcada
específica, só pelo banco (`quiz_questions.reported_at`).

## 15. IA nos cadernos, tópicos fracos e plano de estudo (Fase 20)

Tudo atrás da mesma chave da IA (`AI_ENABLED` + convidados + kill switch + consentimento + cota).
Desligada, `/api/ai/notes/**`, `/api/ai/quiz/weak-topics` e `/api/ai/study-plans/**` respondem 404,
o painel da nota mostra o aviso, o cartão "Tópicos fracos" não aparece e o botão "Plano de estudo"
some da tela de Flashcards. A migration `V19` cria `study_plans` e `study_plan_items` e aceita a
fonte `SECTION` nas questões; nada para configurar no banco.

### IA na nota (cada ação = 1 unidade do seu tipo)

| Ação | Tipo cobrado | O que acontece |
| --- | --- | --- |
| Resumir em tópicos | `NOTE_SUMMARY` | Proposta na tela (pontos + seções de origem). **A nota só muda se a pessoa clicar em "Inserir" ou "Substituir"**. |
| Gerar flashcards desta nota | `FLASHCARDS` | Abre a revisão da Fase 19 (Flashcards › Criar com IA), com a seção como fonte. |
| Gerar questionário desta nota | `QUIZ` | Idem; "Salvar questões" e "Fazer questionário" são os da Fase 19. |

O servidor lê a nota salva do banco (o pedido leva só a versão e, se houver, as posições do trecho
selecionado); nada do texto vai para log nem fica guardado além da própria nota. Limite de texto
por plano: `AI_NOTES_FREE_MAX_CHARS` (12 000), `AI_NOTES_STUDENT_MAX_CHARS` (40 000),
`AI_NOTES_PRO_MAX_CHARS` (100 000). Passou: `AI_NOTE_TOO_LONG` (413) sem cobrar, e a tela pede um
trecho.

### Tópicos fracos (Cockpit)

Vem das respostas dos questionários (sem IA, sem cota, 3 consultas). Só tópicos com pelo menos
`AI_WEAK_TOPICS_MIN_ANSWERS` (8) respostas e algum erro; os 5 de menor acerto. "Refazer questões
deste tópico" reaproveita as questões já salvas (até 20, as erradas primeiro) sem cota.

### Plano de estudo

- **Custo**: simples = `AI_STUDY_PLAN_SIMPLE_UNITS` (2); completo = `STUDY_PLAN` de `AI_COST_UNITS`
  (3). O `AI_COST_UNITS` já configurado não precisa mudar.
- **Quem usa**: simples no plano Estudante, completa no Pro. Enquanto os planos pagos não existem,
  **os e-mails de `AI_ALLOWED_EMAILS` usam as duas** (o FREE sem convite recebe
  `AI_PLAN_REQUIRED`). Com `AI_OPEN_TO_ALL=true`, quem não está na lista continua sem o plano.
- **Datas**: a IA devolve só ordem e peso dos tópicos; os dias, minutos e horários são calculados
  pelo servidor (`StudyPlanScheduler`). Sem dia ou tempo suficiente = `STUDY_PLAN_NO_TIME` (422),
  conferido **antes** de cobrar.
- **Tarefas**: só com "Criar tarefas" e confirmação, até `AI_STUDY_PLAN_MAX_TASKS` (30) por vez;
  bloco que já virou tarefa não duplica.
- Horários de aula e outras provas do semestre só entram se a pessoa marcar, e nunca vão para a IA.

### Testar localmente com o Fake

`.env`: `AI_ENABLED=true`, `AI_ALLOWED_EMAILS=<seu e-mail de teste>`, `AI_FREE_PROVIDER=fake`;
`docker compose up`. (Use a lista de convidados, não o `AI_OPEN_TO_ALL`, para o plano de estudo
liberar as duas versões.)

1. **Cadernos**: abra uma nota com títulos `##`. No painel "IA nesta nota", aceite o consentimento
   e clique em "Resumir em tópicos" (o Fake devolve 2 pontos; o medidor sobe 1). Confira que a nota
   não mudou; teste "Inserir na nota", "Substituir" (pede confirmação) e "Descartar". Selecione um
   trecho no editor e repita. "Gerar flashcards/questionário desta nota" abre a revisão.
2. **Tópicos fracos**: faça questionários até um tópico ter 8 respostas com erros; o cartão aparece
   no Cockpit. "Refazer questões deste tópico" não mexe no medidor.
3. **Plano de estudo**: Flashcards › Plano de estudo; escolha matéria, data, horas, dias e tópicos;
   gere a versão simples (medidor +2) e a completa (+3). Edite um bloco, salve, marque alguns e
   "Criar tarefas" (confirmação). As tarefas aparecem na The Stack.

## 16. Login e cadastro com Google (Fase 21)

Desligado por padrão (`AUTH_GOOGLE_ENABLED=false`). Ligado **sem** `GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET` e `GOOGLE_REDIRECT_URI`, o app sobe normal, o botão não aparece e o log de
inicialização avisa quais nomes faltam (nunca os valores). Os nomes antigos `AUTH_GOOGLE_CLIENT_ID`,
`AUTH_GOOGLE_CLIENT_SECRET` e `AUTH_GOOGLE_REDIRECT_URI` continuam valendo.

### Como funciona

- Fluxo **Authorization Code + PKCE** no servidor, com `state` e `nonce` num cookie curto (HttpOnly,
  `SameSite=Lax`, 10 min). O `id_token` é validado pelas chaves públicas do Google (assinatura,
  `iss`, `aud`, `exp`, `nonce`) e só vale com `email_verified=true`.
- A identidade é o `sub` do Google (tabela `auth_identities`, migration `V20`), nunca só o e-mail.
  **Nenhum token do Google é guardado**: só o `sub` e o e-mail no momento do vínculo.
- Regras: `sub` já vinculado entra; e-mail de conta **com senha** só vincula depois de confirmar a
  senha da conta (tela no login); e-mail novo vai para `/signup/google`, que pede **18+ e aceite** de
  Termos e Privacidade antes de criar a conta; conta só com Google pode definir uma senha depois
  (Perfil › Conta › Formas de entrar). Desvincular só se sobrar outra forma de entrar.
- Sessão = a de sempre (JWT + cookie de refresh). A foto do Google **não** é importada.
- Limite por IP nas rotas `/api/auth/google/*` (20 a cada 10 min por rota); log de auditoria só com
  ação, resultado e id do usuário (`google_auth action=... user=... result=...`).
- "Exportar meus dados" traz `authIdentities`; a exclusão da conta apaga os vínculos. Conta só com
  Google precisa definir uma senha antes de trocar o e-mail ou excluir a conta (a confirmação pede a
  senha).

### Criar o cliente OAuth no Google Cloud

1. [console.cloud.google.com](https://console.cloud.google.com) › crie um projeto (ex.:
   "stackstudy").
2. **Google Auth Platform › Branding** (tela de consentimento): tipo de usuário **Externo**; nome
   do app, e-mail de suporte, logotipo (opcional); **domínio autorizado** `vercel.app` (ou o seu
   domínio); links da página inicial, da **Política de Privacidade**
   (`https://<app>.vercel.app/privacidade`) e dos **Termos** (`https://<app>.vercel.app/termos`).
3. **Data Access** (escopos): só `openid`, `.../auth/userinfo.email` e `.../auth/userinfo.profile`
   (escopos não sensíveis: não pedem verificação do Google). O app pede exatamente
   `openid email profile`.
4. **Audience**: em "Testing" só os usuários de teste entram; publique (**In production**) quando
   for abrir para todos.
5. **Clients › Create client › Web application**. Em **Authorized redirect URIs** cadastre
   exatamente:
   - produção: `https://<app>.vercel.app/api/auth/google/callback` (passa pelo rewrite da Vercel,
     mesma origem do cookie);
   - local (opcional): `http://localhost:5173/api/auth/google/callback` (proxy do Vite).
   "Authorized JavaScript origins" não é necessário (o fluxo é todo no servidor).
6. Copie o **Client ID** e o **Client secret** (o segredo não volta a aparecer; guarde num
   gerenciador de senhas).

### Configurar no Render

Environment do serviço:

| Variável | Valor |
| --- | --- |
| `AUTH_GOOGLE_ENABLED` | `true` |
| `GOOGLE_CLIENT_ID` | o Client ID |
| `GOOGLE_CLIENT_SECRET` | o Client secret |
| `GOOGLE_REDIRECT_URI` | `https://<app>.vercel.app/api/auth/google/callback` (igual ao cadastrado) |
| `APP_URL` | `https://<app>.vercel.app` (para onde o callback volta) |

Salve (o Render reinicia) e confira no log: `Google login: enabled`. Na Vercel não há nada a mudar
(o rewrite `/api/(.*)` já cobre o callback). Teste: botão "Continuar com o Google" no login,
cadastro novo, conta existente (pede a senha), vincular e desvincular no Perfil.

**Termos e Privacidade**: antes de ligar em produção, o texto precisa citar o Google como provedor
de login (dados recebidos: nome, e-mail e o identificador da conta Google; nenhuma senha nem token
guardado). A revisão do texto e a nova versão (com novo aceite) ficam para a **Fase 23**.

### Testar localmente

- **Sem credencial nenhuma**: os testes automáticos usam um Google falso (`FakeGoogle`, servidor
  HTTP local com endpoint de token, que confere o PKCE, e JWKS com chave gerada no teste):
  `cd backend && ./mvnw test -Dtest=GoogleAuthIntegrationTest`. No frontend, `npm test` cobre o
  botão, os avisos, a confirmação de senha, o cadastro e o Perfil.
- **Com um cliente de teste seu** (opcional): `.env` com `AUTH_GOOGLE_ENABLED=true`,
  `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` e
  `GOOGLE_REDIRECT_URI=http://localhost:5173/api/auth/google/callback`; `docker compose up`.

### Problemas comuns

- **`redirect_uri_mismatch` no Google**: o `GOOGLE_REDIRECT_URI` precisa ser idêntico ao cadastrado
  (protocolo, domínio, caminho, sem barra no fim).
- **Volta com "Não foi possível entrar com o Google"**: cookie do fluxo perdido (outro navegador,
  mais de 10 min) ou `APP_URL`/domínio diferentes entre a ida e a volta. Tente de novo.
- **Botão não aparece**: falta alguma das três variáveis (veja o aviso no log de inicialização).

## 17. Planos e assinatura (Stripe, Fase 22)

Desligado por padrão (`BILLING_ENABLED=false`): todo mundo no Grátis, a página `/planos` mostra os
três planos e o pagamento diz "em breve". Ligado **sem** as chaves e os quatro preços, continua "em
breve" (o app sobe normal). **Preços e limites são provisórios** (configuração
`stackstudy.billing.*`; a tela avisa).

### Como funciona

- **Checkout hospedado pelo Stripe** (modo assinatura): o servidor cria o cliente e a sessão com o
  preço da configuração e devolve a URL. O cartão é digitado só na página do Stripe; o app nunca vê
  dado de cartão. Cupom e período de teste ficam fora desta fase.
- **O webhook é a única fonte de verdade do plano.** A volta do checkout só mostra "processando".
  Cada evento tem a assinatura verificada (`Stripe-Signature`, tolerância de 5 min), é gravado uma
  vez (`billing_events`, por `event.id`) e relê a assinatura atual no Stripe antes de gravar, então
  ordem e repetição não importam. Evento atrasado de uma assinatura antiga não mexe na que vale.
- **Trocar de plano**: upgrade na mesma periodicidade vale já (cobrança proporcional, `always_invoice`);
  downgrade e troca mensal↔anual valem na renovação (Subscription Schedule do Stripe).
  **Cancelar** = no fim do período (sem reembolso automático); **Retomar** desfaz.
- **Pagamento falho**: o plano continua por `BILLING_GRACE_PERIOD` (padrão `P7D`) e depois cai para o
  Grátis (calculado na leitura, sem job). A tela avisa.
- **Queda para o Grátis**: nada é apagado. Cadernos acima do espaço e planos de estudo acima do nível
  do plano ficam **somente leitura** (ver, exportar e apagar continuam); assinar de novo devolve tudo.
- **Exclusão de conta**: o app cancela a assinatura no Stripe **antes** de apagar a conta (se o Stripe
  falhar, a conta não é apagada). A cópia local (`subscriptions`) é apagada; `billing_events` fica só
  com o id do evento (sem usuário).
- **Pix e boleto**: a confirmar com o Stripe (disponibilidade em assinaturas no Brasil); não
  implementado.

### Configurar no Stripe

1. **Produtos e preços** (Dashboard › Product catalog): crie "StackStudy Estudante" e "StackStudy
   Pro", cada um com dois preços **recorrentes em BRL**: mensal (R$ 19,90 / R$ 49,90) e anual
   (R$ 168 / R$ 420), ou os valores finais. Copie os IDs `price_...` para as variáveis
   `STRIPE_PRICE_STUDENT_MONTHLY`, `STRIPE_PRICE_STUDENT_YEARLY`, `STRIPE_PRICE_PRO_MONTHLY` e
   `STRIPE_PRICE_PRO_YEARLY`. Se mudar o valor, crie um preço novo no Stripe, troque o ID e ajuste
   `BILLING_*_CENTS` (o que a tela mostra).
2. **Webhook** (Developers › Webhooks › Add endpoint): URL
   `https://<serviço>.onrender.com/api/billing/webhook` (direto no Render, sem o rewrite da Vercel).
   Eventos: `checkout.session.completed`, `customer.subscription.updated`,
   `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`. Copie o **Signing
   secret** (`whsec_...`) para `STRIPE_WEBHOOK_SECRET`. Com o Render dormindo, a primeira entrega pode
   falhar por tempo; o Stripe reenvia sozinho (por até 3 dias).
3. **Versão da API**: o código fixa `Stripe-Version: 2024-06-20` nas chamadas que faz. Ao criar o
   webhook, escolha a mesma versão (os eventos só servem de gatilho; o estado vem da API).
4. **Portal do Cliente** (Settings › Billing › Customer portal): ative atualizar forma de pagamento e
   ver faturas/recibos. Deixe **desligado** trocar de plano pelo portal (a troca é pelo app, com as
   regras acima); cancelar pelo portal pode ficar ligado (o webhook acompanha).
5. **Cobranças falhas** (Settings › Billing › Subscriptions and emails › Manage failed payments):
   novas tentativas dentro da carência e, se todas falharem, marcar a assinatura como **cancelada** ou
   **não paga**. E-mails de recibo e de falha podem ser os do próprio Stripe.
6. **Chave secreta** (Developers › API keys): use uma **restricted key** com acesso de escrita a
   Customers, Checkout Sessions, Subscriptions, Subscription Schedules e Customer portal. Comece com
   as chaves de **teste** (`sk_test_...`) e um webhook de teste.

### Configurar no Render

`BILLING_ENABLED=true`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, os quatro `STRIPE_PRICE_*` e
`APP_URL` (para a volta do checkout e do portal). Opcionais: `BILLING_GRACE_PERIOD`,
`BILLING_{STUDENT,PRO}_{MONTHLY,YEARLY}_CENTS`, `BILLING_WITHDRAWAL_TEXT` e `BILLING_REFUND_TEXT`.

### Antes de cobrar de verdade

- **Textos legais**: arrependimento (7 dias) e reembolso estão como `[TEXTO JURÍDICO PENDENTE ...]`
  (`BILLING_WITHDRAWAL_TEXT`, `BILLING_REFUND_TEXT`). Os Termos e a Política precisam citar o Stripe
  como processador de pagamento (Fase 23).
- **Retenção fiscal**: faturas, recibos e registros de pagamento ficam no Stripe; o app não guarda
  nota fiscal. O que precisa ser mantido por lei (e por quanto tempo), e a emissão de nota fiscal de
  serviço, **a confirmar com o contador**.
- O Admin: Status mostra assinaturas por plano e status (só contagens).

### Testar localmente com o Stripe falso

Sem conta no Stripe: `cd backend && ./mvnw test -Dtest='Billing*Test'`. O `FakeStripe` é um servidor
HTTP local com clientes, Checkout, assinaturas, agendamentos e portal; os testes assinam os
webhooks como o Stripe faz. No frontend, `npm test` cobre a página de planos, o checkout com aceite,
os estados de "Minha assinatura", o cancelamento com o aviso e o "processando".

## 18. Termos de Uso e Política de Privacidade (Fase 23)

A versão **2026-11-30** dos dois documentos cobre IA, cadernos e material, login com Google,
pagamentos pelo Stripe, operadores e transferência internacional. É uma **minuta**: os pontos que
dependem de advogado, contador ou de fatos do dono estão em `docs/revisao-juridica.md`.

### Ordem de publicação (obrigatória)

1. Revisar os textos com o advogado e preencher todos os campos entre colchetes
   (`[NOME COMPLETO]`, `[CPF/CNPJ]`, `[CIDADE/UF]` e os `[PLACEHOLDER: ...]`).
2. Publicar o frontend com os textos novos. Na Vercel, defina `APP_ENV=production` (Settings ›
   Environment Variables, ambiente Production): com ela, **o build falha** se sobrar qualquer campo
   entre colchetes nos dois arquivos (`legalBuildGuard` no `vite.config.ts`). Para conferir antes:
   `cd frontend && APP_ENV=production npm run build`.
3. No Render, `TERMS_VERSION=2026-11-30` e `PRIVACY_VERSION=2026-11-30` (iguais ao `documents.ts`).
   Quem aceitou a versão anterior passa a ver a tela "Atualizamos os Termos e a Política de
   Privacidade" e só volta a usar o app depois de aceitar (e confirmar 18+). Antes de aceitar, dá
   para baixar os dados; excluir a conta sem aceitar é pelo e-mail de contato.
4. **Só então** ligue `AI_ENABLED`, `BILLING_ENABLED` ou `AUTH_GOOGLE_ENABLED`. Com qualquer um deles
   ligado e `TERMS_VERSION`/`PRIVACY_VERSION` anteriores a `2026-11-30`, **o backend não sobe**
   (`LegalVersionGuard`, mensagem no log).

### Próximas versões

Edite os `.md` (linha de versão e uma linha nova no "Registro de mudanças"), troque `version` em
`frontend/src/content/legal/documents.ts` e `TERMS_VERSION`/`PRIVACY_VERSION` (application.yml,
`.env.example` e Render), sempre com a data no formato AAAA-MM-DD. Todo mundo que aceitou a anterior
aceita de novo. O histórico de aceites (`legal_acceptances`) entra no "Exportar meus dados".

## 19. Checklist de integração das Fases 13.1 a 23

Tudo o que precisa ser configurado **fora do código** para publicar as Fases 13.1 a 23. Nenhum valor
real aparece aqui: chaves e segredos vão só nos painéis do Render e da Vercel (e num gerenciador de
senhas). As Fases 13.1, 14, 15 e 16 **não criaram variável nenhuma** (só visual, telas e migrations
V14–V15, aplicadas sozinhas no boot).

> ⚠️ O `render.yaml` só declara parte destas variáveis. As que não estão lá (ex.:
> `NOTE_ATTACHMENTS_ENABLED`, `AI_COST_UNITS`, `AI_MATERIAL_*`, `AI_NOTES_*`, `BILLING_*_CENTS`)
> são criadas à mão em **Render › Environment**, e só se você quiser mudar o padrão.

### 19.1 Ordem recomendada

- [ ] 1. Deploy do backend com as flags novas **desligadas** (padrão). Logs: migrations até a **V22**
  aplicadas; `/actuator/health/liveness` = `UP`.
- [ ] 2. Textos legais revisados, sem nenhum campo entre colchetes; `APP_ENV=production` na Vercel;
  deploy do frontend (seção 18).
- [ ] 3. Render: `TERMS_VERSION`/`PRIVACY_VERSION` = `2026-11-30` (ou ausentes: é o padrão) e
  `APP_URL` = endereço da Vercel. Conta de teste vê "Atualizamos os Termos…" e aceita.
- [ ] 4. IA (Fases 18–20) só com convidados: chave do Gemini, `AI_ALLOWED_EMAILS`, `AI_ENABLED=true`.
- [ ] 5. Google (Fase 21): cliente OAuth (19.3), três variáveis, `AUTH_GOOGLE_ENABLED=true`.
- [ ] 6. Stripe em **modo de teste** (19.4): preços, webhook, chave restrita, `BILLING_ENABLED=true`.
  Só troque para as chaves de produção depois de um ciclo completo (assinar, trocar, cancelar,
  retomar, pagamento falho) no modo de teste.
- [ ] 7. Upload de material conferido contra o limite do rewrite da Vercel (19.5).

Com IA, cobrança ou Google ligados e versão dos documentos anterior a `2026-11-30`, o backend **não
sobe** (`LegalVersionGuard`): por isso o passo 3 vem antes dos 4–6.

### 19.2 Variáveis novas (Fases 13.1 a 23)

Legenda de **Obrig.**: *sim* = sem ela a função não funciona quando a flag está ligada; *não* =
tem padrão seguro. Nenhuma é obrigatória com as flags desligadas.

#### Vercel (frontend)

| Variável | Fase | Obrig. | Padrão | Flag / efeito | Como testar |
| --- | --- | --- | --- | --- | --- |
| `APP_ENV` | 23 | sim (Production) | vazio | `production` liga o `legalBuildGuard`: o build falha se os `.md` legais tiverem `[...]` | Local: `cd frontend && APP_ENV=production npm run build` falha com campo pendente e passa sem. Na Vercel: o log do build mostra a checagem. Defina **só** no ambiente Production (Preview pode ficar sem). |

Nenhuma `VITE_*` nova: `VITE_API_URL` e `VITE_WAKE_URL` são da Fase 0/7. Login com Google, Stripe
e upload passam todos pelo rewrite `/api/(.*)` que já existe; nada muda no `vercel.json`.

#### Render (backend): Cadernos (Fase 17)

| Variável | Obrig. | Padrão | Flag / efeito | Como testar |
| --- | --- | --- | --- | --- |
| `NOTE_ATTACHMENTS_ENABLED` | não | `false` | Anexos nas notas. **Deixe `false`**: ligar sem `NoteAttachmentStorage` impede o boot | Ausente: Cadernos abre, cria e salva nota normalmente. |
| `NOTES_AI_ENABLED` | não | `true` | IA nas notas (segue o `AI_ENABLED`); `false` desliga só ela (`/api/ai/notes/**` = 404) | Com IA ligada, o painel "IA nesta nota" mostra as três ações; com `false`, mostra o aviso. |

#### Render (backend): IA (Fases 18–20)

| Variável | Fase | Obrig. | Padrão | Flag / efeito | Como testar |
| --- | --- | --- | --- | --- | --- |
| `AI_ENABLED` | 18 | sim (para ligar) | `false` | **Flag principal da IA**; `false` = toda `/api/ai/**` 404 | `GET /api/me` traz `aiEnabled: true` para convidado; Perfil mostra "Uso de IA" (`#ia`). |
| `AI_ALLOWED_EMAILS` | 18 | sim (fase de teste) | vazio | Convidados (vírgula). Vazio = ninguém | Conta na lista vê a IA; conta fora recebe 404 em `/api/ai/usage`. |
| `AI_OPEN_TO_ALL` | 18 | não | `false` | Todos veem a IA. Em prod **impede o boot** enquanto o consentimento for rascunho | Só ligar com o texto final de `ai/consent.pt-BR.md`. |
| `AI_KILL_SWITCH` | 18 | não | `false` | Pausa no boot (a linha `ai_settings.kill_switch` pausa sem reiniciar) | `UPDATE ai_settings SET kill_switch = true;` → gerar responde `AI_BUSY` e o medidor não sobe. |
| `GEMINI_API_KEY` | 18 | sim (FREE) | vazio | Chave do projeto **sem** faturamento (nível gratuito) | Gerar flashcards por texto: log `ai_call ... provider=gemini result=SUCCEEDED`. Sem chave: `AI_BUSY`, nada cobrado. |
| `GEMINI_PAID_API_KEY` | 18 | sim (STUDENT/PRO) | vazio | Chave do projeto **com** faturamento | Precisa existir **antes** do primeiro assinante (seção 13). Teste com uma conta STUDENT em modo de teste do Stripe. |
| `GEMINI_BASE_URL` | 18 | não | API v1beta do Google | Só testes | Não defina em prod. |
| `AI_{FREE,STUDENT,PRO}_PROVIDER` | 18 | não | `gemini` / `gemini-paid` / `gemini-paid` | Provedor por plano (`fake` é recusado em prod) | Boot com STUDENT/PRO num provedor gratuito **falha** (é o esperado). |
| `AI_{FREE,STUDENT,PRO}_MODEL` | 18 | não | `gemini-3.5-flash-lite` / `gemini-3.6-flash` / `gemini-3.6-flash` | Modelo por plano | Log `ai_call ... model=` mostra o modelo usado. PRO = mesmo do STUDENT até haver um Pro estável (troque então). 404 `NOT_FOUND` no log = modelo fora do ar. |
| `AI_{FREE,STUDENT,PRO}_PAID_TIER` | 18 | não | `false` / `true` / `true` | Nível declarado; precisa bater com a credencial | Valor incoerente impede o boot. |
| `AI_{FREE,STUDENT,PRO}_MONTHLY_UNITS` | 18 | não | `10` / `60` / `200` | Cota mensal | Barra lateral: "IA: N de 10 neste mês". |
| `AI_COST_UNITS` | 18 | não | `FLASHCARDS=1,QUIZ=1,NOTE_SUMMARY=1,STUDY_PLAN=3` | Custo por tipo (todos os 4 obrigatórios se definir) | Faltar um tipo impede o boot. Botões mostram "usa N de …". |
| `AI_GLOBAL_MONTHLY_UNITS` | 18 | não | `1000` | Teto do mês somando todos (UTC) | Admin: Status › Uso de IA mostra o consumo. |
| `AI_REQUESTS_PER_MINUTE` | 18 | não | `5` | Gerações por minuto por usuário | 6ª geração no mesmo minuto = 429. |
| `AI_TIMEOUT` / `AI_MAX_INPUT_CHARS` / `AI_MAX_OUTPUT_TOKENS` | 18 | não | `PT30S` / `20000` / `8192` | Tempo e tamanhos da chamada | Mantenha `AI_TIMEOUT` bem abaixo dos 120 s do rewrite da Vercel (19.5). |
| `AI_CONSENT_VERSION` / `AI_CONSENT_FILE` | 18 | não | `0.1` / `classpath:ai/consent.pt-BR.md` | Versão do consentimento (nova = todos aceitam de novo) | Trocar a versão: o diálogo de consentimento volta a aparecer. |
| `AI_MATERIAL_{FREE,STUDENT,PRO}_MAX_SIZE` | 19 | não | `5MB` / `20MB` / `50MB` | Tamanho do arquivo por plano | **Ver 19.5**: o FREE padrão passa do limite documentado da Vercel. |
| `AI_MATERIAL_{FREE,STUDENT,PRO}_MAX_PAGES` | 19 | não | `20` / `100` / `300` | Páginas/slides | PDF de 21 páginas no FREE = recusado antes de cobrar. |
| `AI_MATERIAL_{FREE,STUDENT,PRO}_MAX_CHARS` | 19 | não | `60000` / `200000` / `400000` | Texto enviado à IA | Material maior: a tela avisa até qual página leu. |
| `AI_MATERIAL_EXTRACTION_TIMEOUT` | 19 | não | `PT20S` | Tempo para extrair o texto | Passou: `MATERIAL_TIMEOUT`, nada cobrado. |
| `AI_NOTES_{FREE,STUDENT,PRO}_MAX_CHARS` | 20 | não | `12000` / `40000` / `100000` | Texto da nota por plano | Nota maior = 413 `AI_NOTE_TOO_LONG`, a tela pede um trecho. |
| `AI_WEAK_TOPICS_MIN_ANSWERS` | 20 | não | `8` | Respostas mínimas para "Tópicos fracos" | Cartão aparece no Cockpit depois de 8 respostas com erro num tópico. |
| `AI_STUDY_PLAN_SIMPLE_UNITS` | 20 | não | `2` | Custo do plano simples (o completo é `STUDY_PLAN`) | Medidor sobe 2 no simples e 3 no completo. |
| `AI_STUDY_PLAN_MAX_TASKS` | 20 | não | `30` | Tarefas criadas por confirmação | Marcar 31 blocos: o botão limita. |

#### Render (backend): Google (Fase 21)

| Variável | Obrig. | Padrão | Flag / efeito | Como testar |
| --- | --- | --- | --- | --- |
| `AUTH_GOOGLE_ENABLED` | sim (para ligar) | `false` | **Flag do login com Google**; `false` = `/api/auth/google/*` 404 | Log do boot: `Google login: enabled`. `GET /api/auth/config` traz `googleEnabled: true`. |
| `GOOGLE_CLIENT_ID` | sim | vazio | Client ID do cliente OAuth "Web application" | Faltando: o boot só avisa o **nome** que falta e o botão some. |
| `GOOGLE_CLIENT_SECRET` | sim | vazio | Client secret (segredo) | Idem. |
| `GOOGLE_REDIRECT_URI` | sim | vazio | `https://<app>.vercel.app/api/auth/google/callback`, idêntico ao cadastrado no Google | Diferente = `redirect_uri_mismatch` na tela do Google. |
| `APP_URL` | sim | `http://localhost:5173` | Para onde o callback volta (também usado pelo Stripe) | Depois do Google você cai em `https://<app>.vercel.app/?login=google`. |
| `AUTH_GOOGLE_CLIENT_ID` / `_SECRET` / `_REDIRECT_URI` | não | — | Nomes antigos (Fase 11), ainda aceitos | Use **ou** os novos **ou** os antigos; os novos ganham. |

#### Render (backend): Planos e Stripe (Fase 22)

| Variável | Obrig. | Padrão | Flag / efeito | Como testar |
| --- | --- | --- | --- | --- |
| `BILLING_ENABLED` | sim (para ligar) | `false` | **Flag da cobrança**; `false` = todos FREE, webhook 404, "em breve" | `/plano` mostra "Continuar para o pagamento" em vez de "em breve". |
| `STRIPE_SECRET_KEY` | sim | vazio | Chave **restrita** (comece pela de teste) | Assinar abre o Checkout hospedado do Stripe. |
| `STRIPE_WEBHOOK_SECRET` | sim | vazio | Signing secret do endpoint do webhook | Stripe › Webhooks › "Send test event": resposta 200. Segredo errado = 400. |
| `STRIPE_PRICE_STUDENT_MONTHLY` | sim | vazio | ID do preço recorrente | Checkout do Estudante mensal mostra o valor do Stripe. |
| `STRIPE_PRICE_STUDENT_YEARLY` | sim | vazio | Idem, anual | Idem. |
| `STRIPE_PRICE_PRO_MONTHLY` | sim | vazio | Idem, Pro mensal | Idem. |
| `STRIPE_PRICE_PRO_YEARLY` | sim | vazio | Idem, Pro anual | Idem. Preço desconhecido no webhook = FREE com aviso no log. |
| `BILLING_GRACE_PERIOD` | não | `P7D` | Carência depois de pagamento falho | Cartão de teste que falha na renovação: "Pagamento pendente" e o plano continua até a data. |
| `BILLING_{STUDENT,PRO}_{MONTHLY,YEARLY}_CENTS` | não | `1990` / `16800` / `4990` / `42000` | Só o **valor mostrado** na tela | Precisa bater com o preço cadastrado no Stripe (o Stripe é quem cobra). |
| `BILLING_WITHDRAWAL_TEXT` / `BILLING_REFUND_TEXT` | sim (antes de cobrar) | `[TEXTO JURÍDICO PENDENTE ...]` | Textos de arrependimento e reembolso no cancelamento | Cancelar em `/plano/assinatura`: o diálogo mostra o texto final, sem colchetes. |

#### Render (backend): Documentos legais (Fase 23)

| Variável | Obrig. | Padrão | Flag / efeito | Como testar |
| --- | --- | --- | --- | --- |
| `TERMS_VERSION` | sim (com IA, Google ou cobrança) | `2026-11-30` | Versão vigente dos Termos; abaixo de `2026-11-30` com recurso novo ligado = **boot falha** | Conta que aceitou versão anterior vê "Atualizamos os Termos…"; `GET /api/me/legal` mostra as versões. |
| `PRIVACY_VERSION` | idem | `2026-11-30` | Idem, Política de Privacidade | Idem. Precisa ser igual à `version` de `documents.ts`. |

> Se o Render ainda tiver `TERMS_VERSION=1.0` (ou outra versão antiga) de antes, **apague a
> variável** ou troque para `2026-11-30`: o padrão do código já é o novo.

### 19.3 Google Cloud: origens e redirecionamentos

Passo a passo completo na seção 16. O essencial:

| Campo no Google Cloud | Valor |
| --- | --- |
| **Authorized redirect URIs** (produção) | `https://<app>.vercel.app/api/auth/google/callback` |
| **Authorized redirect URIs** (local, opcional) | `http://localhost:5173/api/auth/google/callback` |
| **Authorized JavaScript origins** | **nenhuma** (o fluxo é todo no servidor; nada de JS do Google no navegador) |
| **Authorized domains** (Branding) | `vercel.app` (ou o seu domínio próprio) |
| Links da tela de consentimento | `https://<app>.vercel.app/privacidade` e `https://<app>.vercel.app/termos` |
| Escopos | `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile` |

- O callback passa pelo **rewrite da Vercel** (não aponte para `onrender.com`): o cookie do fluxo
  (`ss_google_flow`) e o de sessão (`ss_refresh`) precisam ficar no domínio da Vercel.
- `GOOGLE_REDIRECT_URI` = exatamente o URI cadastrado (protocolo, host, caminho, sem barra no fim).
- Domínio próprio no futuro: cadastre o URI novo **antes** de trocar `GOOGLE_REDIRECT_URI` e `APP_URL`.
- **Teste**: janela anônima › "Continuar com o Google" › (a) conta nova → `/signup/google` pede
  nome, 18+ e aceite; (b) e-mail de conta com senha → pede a senha; (c) Perfil › Conta › vincular e
  desvincular. Log: só `google_auth action=... user=... result=...`.

### 19.4 Stripe: webhook e eventos

| Item | Valor |
| --- | --- |
| **URL do endpoint** | `https://<seu-servico>.onrender.com/api/billing/webhook` (direto no Render, **sem** o rewrite da Vercel) |
| **Eventos assinados** (exatamente estes 5) | `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed` |
| Versão da API do endpoint | `2024-06-20` (a mesma fixada no código) |
| Segredo | Signing secret do endpoint → `STRIPE_WEBHOOK_SECRET` |
| Volta do Checkout (montada pelo app com `APP_URL`) | sucesso `…/plano/assinatura?checkout=success`, cancelado `…/plano?checkout=cancelled` |
| Volta do Portal do Cliente | `…/plano/assinatura` |

- Outros eventos são ignorados (respondem 200); não precisa assiná-los.
- Por que direto no Render: a entrega do Stripe não depende da Vercel (tempo limite do proxy e cache
  de rewrite externo) e a assinatura `Stripe-Signature` confere o corpo cru exatamente como saiu.
- Webhook de **teste** e de **produção** são endpoints diferentes no Stripe, cada um com o seu segredo.
- **Teste** (modo de teste do Stripe): assine pelo app com o cartão de teste `4242 4242 4242 4242`.
  A tela fica em "processando" e muda sozinha quando o webhook chega. Em Stripe › Webhooks › o
  endpoint, as entregas aparecem com **200**; no log do Render, `billing_webhook type=...` sem erro.
  Evite o "Send test event" do painel para validar: ele manda IDs fictícios, e o app relê a
  assinatura no Stripe (ID inexistente não vira 200). Segredo errado = **400** em toda entrega. Com o
  Render dormindo, a primeira entrega pode falhar; o Stripe reenvia sozinho.

### 19.5 Upload de material pelo rewrite da Vercel

O envio de PDF/PPTX/DOCX (`POST /api/ai/material/analyze` e `/generate`) sai do navegador para
`<app>.vercel.app/api/...` e a Vercel repassa ao Render pelo rewrite externo. Os limites do lado
da Vercel (consultados em 2026-12-01):

| Limite | Valor | Fonte |
| --- | --- | --- |
| Tempo máximo de uma requisição repassada por rewrite externo | **120 s**, todos os planos (passou: `ROUTER_EXTERNAL_TARGET_ERROR`) | [Limits](https://vercel.com/docs/limits) |
| Corpo da requisição | A Vercel **não documenta** um número próprio para rewrite externo. O limite documentado de corpo é **4,5 MB** (Functions; 413 `FUNCTION_PAYLOAD_TOO_LARGE`). Trate 4,5 MB como teto até medir. | [Functions Limits](https://vercel.com/docs/functions/limitations) |

Consequências e o que fazer:

- **Os padrões atuais passam desse teto**: FREE `5MB`, STUDENT `20MB`, PRO `50MB`. Um arquivo entre
  ~4,5 MB e o limite do plano pode ser recusado pela **Vercel** com um 413 em HTML, antes de chegar
  ao backend (a tela mostra erro genérico, não a mensagem traduzida do código).
- **Recomendado até medir**: `AI_MATERIAL_FREE_MAX_SIZE=4MB` no Render (a tela confere o tamanho
  antes de enviar, então o usuário recebe a mensagem certa). Não abra STUDENT/PRO acima de 4 MB
  enquanto a cobrança não estiver ligada.
- **Como medir** (uma vez, com a IA ligada para um convidado): envie arquivos de ~4 MB, ~5 MB e
  ~10 MB pela tela em produção e olhe o Network. Resposta **JSON** da API (sucesso ou erro com
  `code`) = passou pela Vercel; **413 da Vercel** (corpo HTML/texto, cabeçalho `x-vercel-error`) =
  barrado no proxy. Registre aqui o maior tamanho que passou: `____ MB`.
- **Tempo**: ler + IA precisam terminar em menos de 120 s. O pior caso documentado é extração 20 s +
  IA 30 s (+ 1 nova tentativa); com o Render dormindo, o cold start (90–105 s) **soma** a isso. Abra
  o app (o `VITE_WAKE_URL` acorda o backend) antes de enviar material.
- O multipart global do Spring (2 MB, foto de perfil) **não** vale aqui: o material vai como corpo
  cru e o limite é o do plano.
- Se precisar de arquivos maiores, os caminhos são: enviar direto ao Render (exige CORS e outra
  origem para o cookie: mudança de código), ou upload direto para um armazenamento de objetos com URL
  assinada. Os dois ficam para uma fase própria.

## 20. Tour guiado do primeiro acesso (Fase 28)

Sem variável nova. A migration `V23` acrescenta `users.onboarding_tour_status`: as contas que já
existem entram como `COMPLETED` (não veem o tour) e as novas como `PENDING`. Para conferir depois do
deploy: crie uma conta nova (o tour abre no Cockpit) e entre numa conta antiga (não abre; dá para
refazer em Perfil › Ajuda). Publique o backend antes do frontend (o rewrite da Vercel já cobre
`/api/me/onboarding-tour`).

## O que fazer se…

**O primeiro acesso demora muito (cold start).**
- É esperado no plano free: 1,5–2 min depois de um tempo parado.
- Confira se `VITE_WAKE_URL` está definida na Vercel: ela acorda o backend logo que a página abre.
- Ligue o monitor do passo 7: com ele o backend nem chega a dormir.
- Se incomodar no dia a dia, veja "Quando migrar para sempre ligado".

**Aparece erro 502 ou 504.**
1. Veja os **Logs** do Render. Pode ser deploy em andamento (espere), cold start ou o app ter caído.
2. Os GETs são repetidos sozinhos até 3 vezes. Login e cadastro não repetem: tente de novo.
3. O rewrite da Vercel tem limite de tempo para destinos externos. Num cold start longo, a primeira chamada pode estourar; com o backend já acordado, a próxima funciona.
4. **Falta de memória** (log com `OutOfMemoryError`, ou o Render dizendo que passou do limite): ponha `JVM_MAX_HEAP=256m` no Render.

**A migration falhou (o app não sobe).**
1. O log do Flyway diz qual migration e qual erro.
2. Confira se `DATABASE_DIRECT_URL` é a URL **direta** (sem `-pooler`).
3. No Postgres cada migration roda numa transação, então uma falha não deixa nada pela metade.
4. Corrija criando uma **nova** migration (`V<n+1>__...sql`). **Nunca edite uma migration já aplicada**: o Flyway recusa o checksum diferente.
5. Em último caso, restaure o banco a partir de um branch do Neon ou de um backup.

**O banco está inacessível.**
- Compare os dois health:
  - `/actuator/health/liveness` **UP** e `/actuator/health/readiness` **DOWN** quer dizer que o app está vivo e o problema é o banco.
  - Os dois fora do ar quer dizer que é o backend.
- Veja o status no painel do Neon (o banco dorme e acorda sozinho).
- Confira as URLs e a senha. Se você trocou a senha no Neon, atualize as duas URLs no Render e o secret do GitHub.
- Confira se o limite de armazenamento do plano free não estourou.
- Erro de SSL: a URL precisa ter `sslmode=require`.

**Aparece 403 "Invalid CORS request".**
- Só acontece se `ALLOWED_ORIGINS` estiver preenchida e o domínio não estiver na lista.
- Com o rewrite da Vercel, deixe essa variável **vazia**.

**Login funciona, mas ao recarregar a página volta para o login.**
1. O cookie não foi salvo. As chamadas precisam ir para `<projeto>.vercel.app/api/...` (rewrite), não direto para o Render.
2. Confira `REFRESH_COOKIE_SECURE=true` (padrão em prod) e se o site abre em `https`.

**Como rodar o backup ou o restore.** Veja o passo 6 acima.

**Como atualizar o app.**
1. Faça `git push` na branch principal.
2. O **Render** refaz o deploy sozinho quando algo em `backend/` muda. As migrations novas rodam no boot.
3. A **Vercel** refaz o frontend a cada push.
4. Durante o deploy do backend pode haver alguns segundos de 502: os GETs se recuperam sozinhos.

---

## Quando migrar para sempre ligado

Quando o cold start incomodar, troque o plano do Render: serviço → **Settings → Instance Type** → um plano pago (ex.: Starter). **Não precisa mudar código:**

- O serviço deixa de hibernar e ganha mais CPU, então o boot fica bem mais rápido.
- Se a nova instância tiver mais RAM, suba `JVM_MAX_HEAP` (ex.: `512m` numa instância de 1 GB).
- `VITE_WAKE_URL` pode continuar (é inofensivo) ou ser removida na Vercel.
- O monitor do passo 7 deixa de ser necessário para evitar hibernação. Mantenha-o só se quiser os avisos de queda.
- O Neon free continua servindo. Se o banco crescer, troque o plano no painel do Neon, também sem mudar código.

---

## Variáveis de ambiente por serviço

### Render (backend)

| Variável | Obrigatória | Descrição |
| --- | --- | --- |
| `SPRING_PROFILES_ACTIVE` | sim | `prod` (a imagem já usa por padrão). |
| `DATABASE_URL` | sim | URL **pooled** do Neon; conexão da aplicação. |
| `DATABASE_DIRECT_URL` | sim | URL **direta** do Neon; usada só pelas migrations (Flyway). |
| `DATABASE_USERNAME` | não | Usuário do banco, se não estiver na URL. |
| `DATABASE_PASSWORD` | não | Senha do banco, se não estiver na URL. |
| `JWT_SECRET` | sim | Segredo do JWT, com 32 bytes ou mais (`openssl rand -base64 48`). |
| `ALLOWED_ORIGINS` | não | Origens liberadas no CORS, separadas por vírgula; vazio com o rewrite da Vercel. `*` é recusado (não sobe). |
| `JAVA_TOOL_OPTIONS` | não | Flags extras da JVM, lidas pela própria JVM. |
| `JAVA_OPTS` | não | Flags extras da JVM, aplicadas por último (sobrescrevem as padrão). |
| `JVM_MAX_HEAP` | não | Heap máximo da JVM (padrão `300m`). |
| `DB_POOL_MAX` | não | Máximo de conexões no pool (padrão 5). |
| `SWAGGER_ENABLED` | não | `true` liga o Swagger em prod (padrão `false`). |
| `REFRESH_COOKIE_SECURE` | não | Cookie só em HTTPS (padrão `true`). Em prod, `false` **impede o boot**. |
| `REFRESH_COOKIE_SAME_SITE` | não | SameSite do cookie (padrão `Lax`). Só `Strict`, `Lax` ou `None` (este exige Secure). |
| `ADMIN_EMAILS` | não | E-mails (vírgula) de contas **já criadas** que viram ADMIN ao iniciar. Ver "Painel do admin". |
| `ADMIN_LINK_RENDER` / `_NEON` / `_VERCEL` / `_BACKUP` | não | Links `https://` para os painéis dos provedores no Admin: Status. |
| `NOTE_ATTACHMENTS_ENABLED` | não | `false` (padrão). `true` exige um `NoteAttachmentStorage` (o boot falha sem ele). Ver "Cadernos". |
| `NOTES_AI_ENABLED` | não | `true` (padrão): a IA da nota segue o `AI_ENABLED`. `false` desliga só a IA dos cadernos. **Se estiver `false` no Render, apague a variável** para a Fase 20 aparecer. |
| `AI_NOTES_{FREE,STUDENT,PRO}_MAX_CHARS`, `AI_WEAK_TOPICS_MIN_ANSWERS`, `AI_STUDY_PLAN_SIMPLE_UNITS`, `AI_STUDY_PLAN_MAX_TASKS` | não | Fase 20: texto da nota por plano (12 mil / 40 mil / 100 mil), amostra mínima dos tópicos fracos (8), custo do plano simples (2; o completo é `STUDY_PLAN` de `AI_COST_UNITS`) e tarefas por confirmação (30). Ver "IA nos cadernos, tópicos fracos e plano de estudo". |
| `AI_ENABLED`, `AI_KILL_SWITCH`, `AI_ALLOWED_EMAILS`, `AI_OPEN_TO_ALL` | não | IA desligada por padrão; convidados e pausa. Ver "IA". |
| `GEMINI_API_KEY`, `GEMINI_PAID_API_KEY` | não | Chaves do Gemini (nível gratuito e pago). Sem chave = provedor indisponível. Ver "IA". |
| `AI_*_PROVIDER`, `AI_*_MODEL`, `AI_*_PAID_TIER`, `AI_*_MONTHLY_UNITS`, `AI_COST_UNITS`, `AI_GLOBAL_MONTHLY_UNITS`, `AI_CONSENT_VERSION` | não | Modelos, limites e custos por plano, teto global e versão do consentimento. STUDENT/PRO fora do nível pago **impede o boot**. Ver "IA". |
| `AI_MATERIAL_{FREE,STUDENT,PRO}_MAX_SIZE` / `_MAX_PAGES` / `_MAX_CHARS`, `AI_MATERIAL_EXTRACTION_TIMEOUT` | não | Limites do envio de material por plano (padrão 5/20/50 MB, 20/100/300 páginas). O material nunca é guardado (`AI_MATERIAL_RETENTION=none`, fixo). Ver "IA no material". |
| `ROADMAPS_PREMIUM_ENABLED` | não | `false` (padrão): roadmaps todos grátis. `true` bloqueia as etapas PREMIUM; não ligue antes de existir assinatura. Ver "Roadmaps". |
| `TERMS_VERSION`, `PRIVACY_VERSION`, `MIN_AGE`, `APP_URL` | não | Cadastro: versões do aceite (padrão `2026-11-30`; anterior a isso com IA, Google ou cobrança ligados impede o boot), idade mínima (padrão 18) e endereço do frontend (obrigatório com Google ou Stripe). Ver "Cadastro" e seção 19. |
| `EMAIL_VERIFICATION_ENABLED`, `PROFILE_PHOTO_ENABLED` | não | Desligados por padrão; ligar exige provedor/armazenamento (o boot falha sem eles). Ver "Cadastro". |
| `AUTH_GOOGLE_ENABLED`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | não | Login com Google, desligado por padrão; sem as três credenciais o botão não aparece (o boot não falha). Ver seção 16. |
| `BILLING_ENABLED`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_{STUDENT,PRO}_{MONTHLY,YEARLY}`, `BILLING_GRACE_PERIOD` | não | Planos e cobrança, desligados por padrão (todos no Grátis); sem chaves e preços, assinar fica "em breve". Ver seção 17. |
| `RATE_LIMIT_ENABLED` | não | Limite de tentativas em login/cadastro/refresh (padrão `true`). Em prod, `false` **impede o boot**. |
| `JWT_ACCESS_TTL` / `JWT_REFRESH_TTL` | não | Validade dos tokens (padrão `PT15M` / `P14D`). |
| `PORT` | automática | Porta HTTP, definida pelo próprio Render. |

### Vercel (frontend)

| Variável | Obrigatória | Descrição |
| --- | --- | --- |
| `VITE_API_URL` | não | Base da API no navegador (padrão `/api`, que passa pelo rewrite). |
| `VITE_WAKE_URL` | recomendada | `https://<servico>.onrender.com/actuator/health/liveness`; acorda o backend ao abrir o app sem tocar no banco. |
| `APP_ENV` | sim (Production) | `production`: o build falha se os Termos ou a Política tiverem campos entre colchetes (Fase 23, seção 18). |

### GitHub (Actions)

| Nome | Tipo | Descrição |
| --- | --- | --- |
| `DATABASE_DIRECT_URL` | secret | URL **direta** do Neon (`postgresql://...`) para o `pg_dump`. |
| `BACKUP_PASSPHRASE` | secret | Frase que criptografa o backup; sem ela não dá para restaurar. |
| `BACKUP_RETENTION_DAYS` | variable | Dias que cada backup fica guardado (padrão 30). |
