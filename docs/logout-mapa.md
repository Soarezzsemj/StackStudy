# Mapa do logout (tarefa 5.1)

## Antes

| Caminho | Cancela consultas | Revoga no servidor | Limpa o store | Limpa o cache | Navega | Erro da revogação |
| --- | --- | --- | --- | --- | --- | --- |
| `Sidebar.handleLogout` | sim (`cancelQueries`) | `authApi.logout()` | sim (dentro do `logout`, antes do POST) | não | `/login` | engolido (`.catch(() => undefined)`) |
| `CommandPalette` (Sair) | **não** | `authApi.logout()` | sim (idem) | não | `/login` | engolido |
| `LegalUpdatePage.leave` | não | `authApi.logout()` | sim (idem) | não | `/login` | **sem catch** (a promessa rejeita e não navega) |

`authApi.logout()` = `useAuthStore.clear()` + `POST /api/auth/logout` (`auth: false`, só o cookie).

## Refresh (`client.ts` e bootstrap)

- `refreshSession()` deduplica por `refreshInFlight`. Resposta ok → `setSession()`; não ok → `clear('expired')`;
  429 → `null` sem derrubar; erro de rede → `clear()` só se ainda não estava autenticado.
- `authorized()` no 401: um `refreshSession()` e repete a requisição; segundo 401 → `clear('expired')`.
- `useSessionBootstrap`: com `status === 'unknown'` chama `authApi.bootstrap()` (wake-up ping + `refreshSession()`).

## Problemas

1. A falha do `POST /logout` some: o cookie `ss_refresh` e a sessão do servidor continuam vivos, a UI vai ao
   login sem aviso e, ao recarregar, o bootstrap restaura a sessão.
2. Um refresh iniciado antes do logout termina depois do `clear()` e chama `setSession()`: reautentica.
   Uma requisição com 401 em voo também pode abrir um refresh novo depois do logout.
3. O Ctrl K não cancela as consultas em voo (401 à toa, visto no e2e de login).
4. Três caminhos diferentes para a mesma ação.

## Depois

Uma função só: `features/auth/performLogout.ts` (`useLogout()` a envolve com `useQueryClient` e `useNavigate`),
usada pela barra lateral, pelo Ctrl K e pela tela de novo aceite.

1. `invalidateSession()` (`client.ts`): sobe o contador de geração e solta o `refreshInFlight`.
   Um refresh ou uma repetição por 401 iniciados antes **descartam** o resultado (não chamam `setSession`
   nem `clear`).
2. `queryClient.cancelQueries()`.
3. `useAuthStore.clear()`: para novas consultas e o `RequireAuth` já manda ao login. A revogação só usa o
   cookie, então não precisa do token. (Pequeno desvio da ordem do pedido: limpar o store antes da revogação
   evita que a tela autenticada dispare consultas novas durante uma revogação lenta.)
4. `POST /api/auth/logout` com tempo limite de 10 s.
5. `queryClient.clear()` e navegação para `/login`.
6. Falha (rede, 5xx, tempo): grava a marca `stackstudy.logoutPending` no `localStorage` (um booleano, nenhum
   segredo) e `logoutUnconfirmed` no store; o login mostra o aviso com "Tentar de novo".
7. Bootstrap: com a marca presente **não** restaura a sessão. Tenta a revogação de novo; deu certo, apaga a
   marca e fica deslogado; falhou, fica deslogado e mostra o mesmo aviso.
8. Entrar de novo (5.2): `settlePendingLogout()` é uma promise só, usada pelo bootstrap, login, cadastro,
   e-mail verificado, botão do Google e "Tentar de novo"; ninguém dispara um segundo `POST /logout` e a
   autenticação nova só começa depois dela.
   - Revogou: marca e aviso somem na hora.
   - Falhou: marca e aviso ficam até uma autenticação nova ter sucesso; `setSession` apaga a marca sem
     chamar o servidor (revogar depois derrubaria a sessão nova). Login errado, cadastro
     `VERIFICATION_SENT` e Google cancelado/erro mantêm tudo, e o bootstrap segue sem restaurar a sessão.
9. Google com revogação falha: a marca vira `google` antes do desvio. A volta em `/?login=google` com essa
   marca é sessão nova (apaga a marca, não revoga, segue o refresh); qualquer outra volta é o caminho normal.
   Risco residual: a sessão antiga fica viva até expirar (14 dias), sem o cookie antigo para alcançá-la.
