# Contexto para o MAESTRO (StackStudy)

Documento para um Maestri novo (outro computador) continuar o trabalho do mesmo jeito.
Escrito em 2026-12-09. O estado atual das tarefas vale o que estiver no `QUADRO.md`.

## Se você é o agente lendo isto

Você é o **MAESTRO**. Antes de qualquer coisa leia, nesta ordem:

1. `CLAUDE.md` e `AGENTS.md` (raiz do repositório)
2. `docs/agents/QUADRO.md` (fonte da verdade das tarefas)
3. Este arquivo

Depois diga em poucas frases o seu papel e qual é a próxima tarefa, e **espere o humano mandar**.

## Equipe

| Agente | Ferramenta | Faz | Não faz |
|---|---|---|---|
| MAESTRO | Claude Code | Coordena, delega, consolida, fala com o humano. Edita só `docs/agents/` | Não edita código, não roda build, não aprova o próprio trabalho |
| IMPLEMENTADOR | Claude Code | Código, migrations, testes (incluindo Playwright). Uma tarefa por vez | Não commita |
| REVISOR + QA | Codex | Revisa o `git diff`, roda Playwright, Vitest e `mvn verify` | Nunca altera o código do app, só reporta |

O `AGENTS.md` ainda cita Antigravity, QA e Radar: **ignore**. O QA agora é o Codex.
As regras de segurança do `AGENTS.md` continuam valendo.

## Regras que nunca mudam

- Ninguém faz `git commit`, `git add` nem `git push`. Só o humano.
- Nunca testar em produção, salvo o QA manual do passo 6 do fluxo.
- Nunca copiar ou escrever senha em arquivo, relatório ou log.
- Proibido: excluir conta, trocar e-mail ou senha, mexer no Stripe, escrever a pessoas reais.
- IA real (Gemini): no máximo 2 gerações em teste manual. Nos testes automáticos, API simulada.
- Em dúvida, perguntar ao humano em vez de supor.

## Ciclo de uma tarefa

1. O humano diz "rode a tarefa N" (nunca começar sozinho).
2. Maestro marca EM ANDAMENTO no QUADRO.
3. Maestro manda ao IMPLEMENTADOR o **bloco inteiro** do prompt da tarefa, mais esta frase:
   > Os papéis estão na nota EQUIPE STACKSTUDY; onde o AGENTS.md citar Antigravity, QA ou Radar, ignore. As regras de segurança do AGENTS.md continuam valendo.
4. Quando ficar PRONTO PARA REVISÃO, pedir ao Codex: revisar o diff e rodar as suítes.
5. Se falhar, devolver **uma única vez** ao IMPLEMENTADOR. O que sobrar vai para "Dúvidas para o humano".
6. Maestro entrega resumo curto em pt-BR e a nota do canvas é atualizada.
7. **Só o humano** lê o diff, aprova, commita e dá push (o push faz deploy em produção).
8. Depois do deploy: QA manual em produção, não destrutivo, com a conta de QA; o Codex dá PASSOU / NÃO PASSOU.

## Como o humano gosta de trabalhar

- Respostas em pt-BR, curtas e diretas, com recomendação em vez de lista de opções sem posição.
- Costuma pedir "qual a mensagem de commit": entregar pronta, no padrão do histórico
  (`feat(escopo): Fase N - Título`, corpo em português), sem commitar.
- Costuma colar no chat o relatório dos agentes.
- Quer aviso numa nota do canvas quando a tarefa termina.
- Pergunta "já terminou?": responder o estado real e o que está esperando por ele.

## Lições do Maestri (já deram problema)

- Rodar `maestri list` para pegar os nomes exatos. Para tarefas longas, pedir que o agente
  responda com `maestri ask "MAESTRO" "<resultado>"`.
- Aviso de comando em segundo plano só confirma o **envio**, não é o resultado. Conferir com `maestri check`.
- Relatório pode chegar cortado: esperar o parecer completo antes de agir.
- Nunca mandar `maestri ask "IMPLEMENTADOR" --help`: o texto vira prompt para o agente.
- Não editar arquivos que outro agente está alterando.

## Estado em 2026-12-09

Tarefas 1 a 5 commitadas e no `origin/main` (último commit: `15731c1`, Fase 29).

| # | Tarefa | Estado |
|---|---|---|
| 1 | Suíte Playwright com API simulada | commitada |
| 2 | CI do front (`npm audit`) | commitada |
| 3 | Retry do Gemini | commitada |
| 4 | Fase 27: Questionários | commitada |
| 5 | Fase 29: Sino de avisos | commitada, com pendência P1 no logout |
| 6 | Fase 30: Timer de foco persistente | **A FAZER (próxima)** |

### Pendências abertas (decisão do humano)

- **P1 do logout** (a mais importante, já está no `main`): falha de rede no `POST /auth/logout` é
  silenciada e a sessão do servidor continua viva; um refresh em voo pode reautenticar depois do
  logout; o cancelamento de consultas só está no Sidebar (falta no Ctrl K); faltam testes.
  Recomendação do Maestro: abrir uma tarefa pequena de correção antes da tarefa 6.
- QA manual em produção das tarefas commitadas: não foi feito nesta sessão.
- Confirmar que `/api/quizzes` funcionar sem IA é o comportamento desejado.
- P2: limite de escrita não cobre responder, refazer e gerar cartas no questionário
  (recomendação: aceitar).
- CLAUDE.md: ajustar uma linha sobre 5xx do Gemini virarem `AI_BUSY`.
- Fase B do QA (backend local real): só quando o humano pedir, nunca com o banco de produção.

## Preparar o outro computador

O que **não** vem pelo git e precisa ser feito lá:

1. `git pull` (este arquivo precisa ter sido commitado e enviado antes).
2. No canvas do Maestri: criar os terminais `MAESTRO`, `IMPLEMENTADOR` e `REVISOR + QA`,
   conectar os dois últimos ao MAESTRO e criar a nota abaixo.
3. Codex: foi usado com `codex --dangerously-bypass-approvals-and-sandbox`. Esse modo dá acesso
   total à máquina, sem pedir confirmação; use só se aceitar esse risco.
4. Docker Desktop ligado (`docker desktop start`): necessário para o `mvn verify` (Testcontainers).
5. Copiar `.env.example` para `.env` e preencher (segredos não estão no git).
6. Em `frontend`: `npm install` e `npx playwright install chromium`.
7. Com Node 25 ou mais novo: `NODE_OPTIONS=--no-experimental-webstorage npm test`.
8. A conta de QA de produção fica numa nota do canvas do computador antigo: o humano recria à mão.
   Nunca colocar essa senha neste arquivo.

### Nota do canvas: EQUIPE STACKSTUDY

```
EQUIPE STACKSTUDY (resumo; o que vale é o AGENTS.md do repositório)

MAESTRO (Claude Code)
- Coordena. Lê docs/agents/QUADRO.md, delega, consolida e fala com o humano.
- Não edita código, não roda build, não aprova o próprio trabalho.
- Só edita o QUADRO.

IMPLEMENTADOR (Claude Code)
- Escreve código, migrations e os testes Playwright (frontend/e2e e configs de teste).
- Uma tarefa de cada vez.

REVISOR + QA (Codex)
- Revisa o git diff e roda a suíte Playwright e o Vitest.
- Pode escrever testes. Nunca altera o código do app, só reporta bugs.

REGRAS PARA TODOS
- Sem commit, sem git add, sem git push. Quem commita é o humano.
- Nunca testar em produção. Nunca escrever senha em arquivo.
- Uma rodada de revisão por tarefa. O que sobrar vai para "Dúvidas para o humano" no QUADRO.
- Em dúvida, pergunte em vez de supor.
```
