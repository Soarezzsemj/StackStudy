# Mapa do timer de foco (Fase 30)

## Como o Deep Work funciona hoje (antes da Fase 30)

| Peça | Onde vive | Detalhe |
| --- | --- | --- |
| Sessão de foco | **servidor** (`study_sessions`, uma ativa por usuário) | `POST /api/deepwork/sessions`, `pause`, `resume`, `complete`, `cancel`; resposta traz `serverTime` (diferença do relógio em `offsetMs`) |
| Fase de foco (Pomodoro) | derivada: `startedAt`, `pausedSeconds`, `plannedMinutes` | `clock.ts` calcula tudo por timestamps; `isFocusOver` |
| Pausa curta/longa | **navegador**: `deepWorkStore.breakState` (`startedAt` em ms, `durationSeconds`), persistido no `localStorage` (`stackstudy.deepwork`) | não vira registro no servidor (Decisão 35); sem pausar a pausa |
| Ciclo | `deepWorkStore.completedFocus`; posição = `cyclePosition(completedFocus, longBreakEvery)` | pausa longa a cada `longBreakEvery` focos (`nextBreak`) |
| Durações | `GET/PUT /api/deepwork/settings` (25/5/15, longa a cada 4, som e notificações) | `useDeepWorkSettings`, `DEFAULT_SETTINGS` em `pomodoro.ts` |
| Motor global | `DeepWorkEngine`, montado no `AppShell` (vale em qualquer tela) | conclui o Pomodoro ao fim (também ao reabrir), encerra a pausa, toca alertas, título da aba |
| Tela | `TimerCard` (relógio grande, controles) | usa `useNow` (setInterval de 1 s só para redesenhar) |
| Salvar sessão | `useSessionActions` / `useCompleteFocus` | `complete` já invalida estatísticas, heatmap, histórico e roadmaps |

Ou seja: **a "fonte da verdade" do timer já existe** (servidor + `breakState`). Um provedor novo com estado próprio
duplicaria isso e criaria duas verdades. A Fase 30 só **deriva** uma visão desse estado e acrescenta chip, painel,
avisos e sincronia entre abas.

## O que a Fase 30 acrescenta

- `timerView.ts` (puro, testado): do que já existe (`active`, `breakState`, `completedFocus`, `settings`, `now`)
  tira fase (`focus`, `paused`, `shortBreak`, `longBreak`), segundos, progresso, ciclo e instante do fim da fase.
- `useTimerClock`: relógio de 1 s só com a aba visível; oculta, um único `setTimeout` até o fim da fase e
  recalculo ao voltar (o tempo sempre vem de timestamps).
- `DeepWorkChip` + painel no `Topbar` (à esquerda da busca). Mobile: só bolinha e tempo; painel de baixo.
- `phaseEvents.ts`: fim de fase = uma vez só. A aba que vence a corrida (`claimPhaseEnd`, chave no
  `localStorage`) publica o aviso LOCAL do sino (`publishLocalNotice`), o toast, o som (se ligado nas
  configurações do Deep Work) e o aviso do navegador (só se ligado em Perfil › Avisos).
- `tabSync.ts`: `storage` event. `deepWorkStore` é reidratado quando outra aba o altera e uma mudança na sessão
  do servidor (iniciar, pausar, concluir…) invalida a consulta da sessão ativa nas outras abas.
- Falha ao salvar: a sessão **continua ativa no servidor** (o tempo não se perde). O motor repete a conclusão
  automática a cada 15 s e o painel mostra "Não foi possível salvar" com "Tentar de novo".

## Fase vencida com o app fechado (catch-up)

`catchUpBreak` (`pomodoro.ts`, puro): a pausa conta do **fim planejado do foco** (`startedAt + pausas + planejado − offset`), não de "agora". Foco vencido no meio da pausa = pausa em andamento com o que falta. Foco e pausa vencidos = sem pausa: o ciclo é contado e sai UM aviso ("Pausa encerrada, pronto para o próximo foco"). O Deep Work existente não inicia um novo foco sozinho; por isso o chip some e o aviso explica. Transições vencidas são aplicadas uma vez (`claimPhaseEnd`).

## Estado guardado

Nada novo no servidor nem migration. No navegador: `stackstudy.deepwork` (já existia) e duas chaves pequenas de
coordenação entre abas (`stackstudy.deepwork.announced`, `stackstudy.deepwork.sync`).
