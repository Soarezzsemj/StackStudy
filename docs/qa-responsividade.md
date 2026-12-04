# QA de responsividade (Fase 26)

Correções dos achados do QA em produção (`qa-reports/RELATORIO.md`, 2026-12-04, capturas em
`qa-reports/`). Nenhuma funcionalidade nova. Este documento registra a medição **antes** e
**depois**, com o mesmo script, e como repetir.

## Como medir

`frontend/scripts/qa-responsive.mjs` (Playwright, só `devDependency`, navegador sem tela):

```bash
# 1. backend com dados de demonstração (usuário fictício demo@stackstudy.local)
SEED_DEMO=true docker compose up -d postgres backend
# 2. frontend: dev (npm run dev) ou o build de produção, sempre na porta 5173 (CORS do dev)
cd frontend && npm run build && npx vite preview --port 5173 --strictPort
# 3. auditoria (QA_CSP=1 aplica a CSP do vercel.json; QA_CHANNEL=msedge|chrome, vazio = Chromium
#    do Playwright, que pede `npx playwright install chromium`)
QA_CSP=1 node scripts/qa-responsive.mjs resultado.json
```

O script:

- Prepara a conta de demonstração com **10+ matérias** (de áreas diferentes), **20+ tarefas** em
  "A fazer", o deck "Cálculo II: Integrais duplas" e o roadmap principal seguido (é onde os bugs
  pioram, como o QA avisou). Não apaga nada: use só na conta local de demonstração.
- Larguras: 360x800, 390x844, 768x1024 com `isMobile: true` e `hasTouch: true`; 1024x768,
  1280x720, 1366x768, 1440x900 e 1920x1080 sem toque.
- Por tela mede quatro números (`rolagem · alvos · fontes · cortados`):
  - **rolagem**: `scrollWidth − clientWidth` do documento **e** do `<main>` (o app rola dentro do
    `main`, limitação apontada pelo QA), o maior dos dois;
  - **alvos**: clicáveis visíveis com menos de 44x44 px (caixa de seleção conta pelo `<label>`;
    fora: "Pular para o conteúdo" e links no meio de uma frase, exceção da WCAG 2.5.8);
  - **fontes**: `input`, `select` e `textarea` com fonte < 16 px;
  - **cortados**: recortados por `overflow` escondido sem rolagem no caminho, fora da tela sem
    rolagem horizontal, títulos com reticências e clicáveis cobertos por outro elemento
    (`elementFromPoint` no centro).
- Cenários: barra lateral (≥ 1024) ou gaveta (< 1024) com as matérias visíveis, tocáveis e sem
  nada por cima, e Esc devolvendo o foco; menu "Mover para" do **último** cartão de "A fazer" com
  o cartão no fim da tela, pelo toque e pelo teclado (`M`); diálogo "Nova tarefa" com Salvar e
  Cancelar visíveis, foco dentro e de volta no botão; título do roadmap; cartões de deck.
- Console: erros de CSP ou de fonte.

Antes: código do início da fase no `vite dev`. Depois: **build de produção** no `vite preview`
com a CSP do `vercel.json` (sem `upgrade-insecure-requests`, que quebraria o `http://` local).

Leitura das células: `rolagem px · alvos < 44 · campos < 16 px · cortados` (em negrito o que
falha). As larguras pedidas são 360, 390, 768, 1024, 1366 e 1440; 1280x720 e 1920x1080 entraram
porque o QA pediu 1280x720 e mediu 1920x1080.

## ANTES

| Tela | 360x800 | 390x844 | 768x1024 | 1024x768 | 1280x720 | 1366x768 | 1440x900 | 1920x1080 |
|---|---|---|---|---|---|---|---|---|
| `/` | 0 · **1** · 0 · 0 | 0 · **1** · 0 · 0 | 0 · **1** · 0 · 0 | 0 · **6** · 0 · **4** | 0 · **6** · 0 · **8** | 0 · **6** · 0 · **4** | 0 · **6** · 0 · 0 | 0 · **6** · 0 · 0 |
| `/stack` | **264** · 0 · **4** · 0 | **284** · 0 · **4** · 0 | **9** · 0 · **4** · 0 | 0 · **5** · **4** · **4** | 0 · **5** · **4** · **8** | 0 · **5** · **4** · **4** | 0 · **5** · **4** · 0 | 0 · **5** · **4** · 0 |
| `/schedule` | 0 · 0 · **4** · 0 | 0 · 0 · **4** · 0 | 0 · 0 · **4** · 0 | 0 · **5** · **4** · **4** | 0 · **5** · **4** · **8** | 0 · **5** · **4** · **4** | 0 · **5** · **4** · 0 | 0 · **5** · **4** · 0 |
| `/deep-work` | 0 · 0 · **2** · 0 | 0 · 0 · **2** · 0 | 0 · 0 · **2** · 0 | 0 · **5** · **2** · **4** | 0 · **5** · **2** · **8** | 0 · **5** · **2** · **4** | 0 · **5** · **2** · 0 | 0 · **5** · **2** · 0 |
| `/flashcards` | **4** · 0 · **1** · 0 | 0 · 0 · **1** · 0 | 0 · **1** · **1** · **1** | 0 · **6** · **1** · **5** | 0 · **7** · **1** · **10** | 0 · **6** · **1** · **5** | 0 · **5** · **1** · 0 | 0 · **5** · **1** · 0 |
| `/notebooks` | 0 · 0 · **1** · 0 | 0 · 0 · **1** · 0 | 0 · 0 · **1** · 0 | 0 · **5** · **1** · **4** | 0 · **5** · **1** · **8** | 0 · **5** · **1** · **4** | 0 · **5** · **1** · 0 | 0 · **5** · **1** · 0 |
| `/grades` | 0 · 0 · **1** · 0 | 0 · 0 · **1** · 0 | 0 · 0 · **1** · 0 | 0 · **5** · **1** · **4** | 0 · **5** · **1** · **8** | 0 · **5** · **1** · **4** | 0 · **5** · **1** · 0 | 0 · **5** · **1** · 0 |
| `/roadmaps` | 0 · **2** · **6** · 0 | 0 · **2** · **6** · 0 | 0 · **2** · **6** · 0 | 0 · **7** · **6** · **4** | 0 · **7** · **6** · **8** | 0 · **7** · **6** · **4** | 0 · **7** · **6** · 0 | 0 · **7** · **6** · 0 |
| `/rooms` | 0 · 0 · **1** · 0 | 0 · 0 · **1** · 0 | 0 · 0 · **1** · 0 | 0 · **5** · **1** · **4** | 0 · **5** · **1** · **8** | 0 · **5** · **1** · **4** | 0 · **5** · **1** · 0 | 0 · **5** · **1** · 0 |
| `/plano` | 0 · **1** · 0 · 0 | 0 · **1** · 0 · 0 | 0 · **1** · 0 · 0 | 0 · **6** · 0 · **4** | 0 · **6** · 0 · **8** | 0 · **6** · 0 · **4** | 0 · **6** · 0 · 0 | 0 · **6** · 0 · 0 |
| `/profile` | 0 · **3** · **23** · 0 | 0 · **3** · **23** · 0 | 0 · **3** · **23** · 0 | 0 · **8** · **23** · **4** | 0 · **8** · **23** · **8** | 0 · **8** · **23** · **4** | 0 · **8** · **23** · 0 | 0 · **8** · **23** · 0 |
| `/login` | 0 · **3** · **2** · 0 | 0 · **3** · **2** · 0 | 0 · **3** · **2** · 0 | 0 · **3** · **2** · 0 | 0 · **3** · **2** · 0 | 0 · **3** · **2** · 0 | 0 · **3** · **2** · 0 | 0 · **3** · **2** · 0 |
| `/termos` | 0 · **26** · 0 · 0 | 0 · **26** · 0 · 0 | 0 · **26** · 0 · 0 | 0 · **26** · 0 · 0 | 0 · **26** · 0 · 0 | 0 · **26** · 0 · 0 | 0 · **26** · 0 · 0 | 0 · **26** · 0 · 0 |
| `/privacidade` | 0 · **21** · 0 · 0 | 0 · **21** · 0 · 0 | 0 · **21** · 0 · 0 | 0 · **21** · 0 · 0 | 0 · **21** · 0 · 0 | 0 · **21** · 0 · 0 | 0 · **21** · 0 · 0 | 0 · **21** · 0 · 0 |
| `/planos` | 0 · **5** · 0 · 0 | 0 · **5** · 0 · 0 | 0 · **5** · 0 · 0 | 0 · **5** · 0 · 0 | 0 · **5** · 0 · 0 | 0 · **5** · 0 · 0 | 0 · **5** · 0 · 0 | 0 · **5** · 0 · 0 |

| Cenário | 360x800 | 390x844 | 768x1024 | 1024x768 | 1280x720 | 1366x768 | 1440x900 | 1920x1080 |
|---|---|---|---|---|---|---|---|---|
| Barra lateral / gaveta | ❌ 5 | ❌ 5 | ✅ | ❌ 6 | ❌ 5 | ❌ 6 | ❌ 5 | ✅ |
| "Mover para" (toque) | ❌ 1 | ❌ 2 | ❌ 4 | ✅ | ❌ 4 | ❌ 4 | ❌ 4 | ❌ 4 |
| "Mover para" (teclado) | ❌ 1 | ❌ 2 | ❌ 4 | ✅ | ❌ 4 | ❌ 4 | ❌ 4 | ❌ 4 |
| Diálogo "Nova tarefa" | ✅ | ✅ | ✅ | ❌ 1 | ❌ 3 | ❌ 1 | ✅ | ✅ |
| Título do roadmap | ❌ 1 | ❌ 1 | ✅ | ✅ | ❌ 1 | ✅ | ✅ | ✅ |
| Cartões de deck | ❌ 3 | ✅ | ❌ 2 | ❌ 2 | ❌ 4 | ❌ 2 | ✅ | ✅ |

## DEPOIS

| Tela | 360x800 | 390x844 | 768x1024 | 1024x768 | 1280x720 | 1366x768 | 1440x900 | 1920x1080 |
|---|---|---|---|---|---|---|---|---|
| `/` | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 |
| `/stack` | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 |
| `/schedule` | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 |
| `/deep-work` | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 |
| `/flashcards` | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 |
| `/notebooks` | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 |
| `/grades` | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 |
| `/roadmaps` | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 |
| `/rooms` | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 |
| `/plano` | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 |
| `/profile` | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 |
| `/login` | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 |
| `/termos` | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 |
| `/privacidade` | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 |
| `/planos` | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 |

| Cenário | 360x800 | 390x844 | 768x1024 | 1024x768 | 1280x720 | 1366x768 | 1440x900 | 1920x1080 |
|---|---|---|---|---|---|---|---|---|
| Barra lateral / gaveta | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| "Mover para" (toque) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| "Mover para" (teclado) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Diálogo "Nova tarefa" | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Título do roadmap | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Cartões de deck | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

Console: depois, **sem erro de CSP** em nenhuma tela com a CSP de produção; o CSS do build não tem
mais nenhum `data:font` (eram 1) e as 6 fontes `.woff2` saem como arquivo.

Outros números (antes → depois): altura da seção "Matérias" na barra lateral 0 px em 360x800,
1024x768, 1280x720 e 1366x768 → 394 px (376 em 1280x720), com a barra inteira rolável; largura do
título do roadmap em relação ao cartão 23% em 360 px → 85% (o resto é o respiro do cartão).

## O que foi corrigido (item do pedido → causa → correção)

| Item | Causa medida | Correção |
|---|---|---|
| 10a, 6 e 7: página rola na horizontal no `/stack` (`stack_360x800_scrolled-right.png`, `stack_390x844.png`, `stack_768x1024_scrolled-right.png`) | O `main` não vazava (360 = 360): quem alargava o **documento** (623 px) eram os `span.sr-only` das colunas ("0 tarefa"). O `.sr-only` é absoluto e, sem ancestral posicionado, tinha o bloco inicial como contêiner: escapava do recorte do quadro | `.sr-only { left: 0 }` em `index.css` (texto oculto preso à esquerda do bloco que o contém, nunca cria rolagem; com `not-sr-only` a posição é static e não muda nada); quadro e colunas com `relative`; quadro com `overflow-x: auto`, `min-width: 0`, `max-width: 100%`, `overscroll-x-contain`; grades da página com trilha `minmax(0,1fr)` |
| 6: coluna "Feita" escondida em 768 | Duas colunas de 320 px enchiam exatamente a área | Colunas com `w-[85%]` (celular) e `sm:w-[44%]`: sempre aparece um pedaço da seguinte, com `scroll-snap`. Por teclado as colunas seguintes recebem foco pelo Tab (cartões e "+ Tarefa") e o navegador rola até elas |
| 5: "Mover para" cortado | Menu `absolute` dentro da coluna/quadro que rola | Menu num **portal** (`document.body`) com `position: fixed`, posição calculada por `placeMenu` (`lib/popover.ts`, puro e testado): abre para cima quando não cabe embaixo, nunca sai pela lateral, rola por dentro se for maior que o espaço; reposiciona ao rolar/redimensionar. Tab fecha e volta ao botão do cartão (sem sair para o fim da página) |
| 2: Salvar fora da tela em diálogos | Painel sem altura máxima; a sobreposição rolava | `Dialog`: altura máxima `calc(100dvh − 2rem)` (`vh` de reserva), cabeçalho e **rodapé fixos**, só o corpo rola. Vale para os 27 diálogos com `footer` |
| 10b, 10c: matérias espremidas na barra lateral e na gaveta (`cockpit_1366x768.png`, `cockpit_360x800_menu.png`) | `section.min-h-0.flex-1` encolhia até 0 px e a barra (781 px em 738) passava por baixo da barra de status | Barra lateral inteira com `overflow-y: auto`; seção de matérias `shrink-0`, `grow` e `min-h-[9rem]`; a gaveta rola por inteiro. Menu recolhido do tablet: itens sem encolher e pontos das matérias até 30vh |
| 3: campos com 15 px | `.input` usava `--text-base` (15 px) | Token `--text-input: 16px` em todos os campos (`.input`), em todas as larguras (o iPad também dá zoom) |
| 4: deck passando 20 px em 360 e título cortado em 768+ | Grade com trilha `auto` e título com `truncate` | Grade `minmax(0,1fr)`, cartão `min-w-0 max-w-full`, título em até duas linhas (`line-clamp-2`, nome inteiro no `title`), "Editar deck" `shrink-0` (44x44) |
| 1: título do roadmap esmagado | Título e selos na mesma linha flex | Selos numa linha própria abaixo do título |
| 8 e 10d: alvos pequenos | Links soltos só com a altura do texto | Classe `.link-target` (`inline-flex`, mín. 44x44, texto igual): rodapé legal (login, barra lateral, gaveta, Perfil, páginas públicas), "Abrir trilha" e os outros links de ação nos cabeçalhos de cartão, logo, "Voltar ao app"/"Entrar" e índice dos Termos/Privacidade (em duas colunas a partir de 768). Mapa/Lista 36 → 44 px; PT/EN com largura mínima de 44 |
| 9: teclado e foco na gaveta | Foco não entrava nem voltava; Tab saía da gaveta | A gaveta foca o "Fechar menu" ao abrir, prende o Tab, fecha com Esc e devolve o foco ao botão de menu |
| 10e: fonte bloqueada pela CSP | O Vite embute arquivos < 4 KB: o subconjunto `cyrillic-ext` da Manrope (2,5 KB) virava `data:font/woff2` | `build.assetsInlineLimit` nunca embute fontes (`FONT_FILE` em `vite.config.ts`); a CSP continua `font-src 'self'` |
| 10f: links do aceite em `/plano` 390x844 | Medido: "Política de Privacidade" quebra em duas linhas (duas caixas separadas), sem sobreposição; o `<label>` tem 44 px | Nada a corrigir (falso positivo do detector) |
| 10d: caixa de seleção de 20x20 em `/plano` | O `<label>` inteiro é clicável e tem `min-h-11` | Nada a corrigir (medido pelo `<label>`) |

## Testes de componente (Vitest)

- `components/ui/Dialog.test.tsx`: altura máxima, corpo rolável, rodapé fora da rolagem, foco
  entra, Esc fecha e devolve o foco, Tab preso.
- `components/shell/ResponsiveShell.test.tsx`: barra lateral rolável com 12 matérias, seção que
  não encolhe, quadradinhos tocáveis, links legais com `.link-target`; gaveta com foco, Tab preso
  e Esc devolvendo o foco ao botão de menu.
- `features/stack/StackBoard.test.tsx` (bloco "quadro em telas estreitas"): quadro rola por dentro
  e a grade não cresce; "Mover para" em portal abre para cima com o cartão no fim da tela e para
  baixo com espaço; Tab e Esc voltam ao botão.
- `lib/popover.test.ts`: regras do `placeMenu`.
- `features/roadmaps/RoadmapsPage.test.tsx`: selos em linha separada do título.
- `features/flashcards/FlashcardsPage.test.tsx`: título do deck em até duas linhas, cartão sem
  passar da largura, "Editar deck" 44x44.

O jsdom não calcula layout: os testes guardam a estrutura (classes e portal) e o script acima mede
o layout de verdade.

## Limitações

- A medida foi feita com Edge (Chromium) sem tela. Safari/iOS real não foi testado: o zoom ao focar
  campos foi tratado pela regra dos 16 px, não verificado num iPhone.
- O script cobre a primeira tela de cada rota com os dados da demonstração; telas internas (ex.:
  revisão de flashcards, editor de nota aberto, questionário) não entram na matriz.
- Diálogos sem `footer` (consentimento da IA, detalhe do nó do roadmap, "Ainda está estudando?",
  aviso de "crie um deck") têm as ações no próprio conteúdo: o corpo rola e o cabeçalho fica fixo.
