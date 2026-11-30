# Pontos para revisão do advogado (Termos de Uso e Política de Privacidade)

Versão revisada: **2026-11-30** (`frontend/src/content/legal/termos.pt-BR.md` e
`privacidade.pt-BR.md`). Os textos são uma **minuta** escrita para explicar o funcionamento real do
app; eles não foram revisados por advogado e **não afirmam conformidade legal**.

Cada item diz onde está o trecho e o que falta: **decisão jurídica** (o advogado decide) ou **fato do
dono** (só o responsável pelo projeto sabe). Enquanto houver campos entre colchetes nos dois
arquivos, o build com `APP_ENV=production` falha (ver DEPLOY.md).

## Campos entre colchetes (precisam ser preenchidos antes de produção)

| # | Onde | Campo | Tipo |
| --- | --- | --- | --- |
| 1 | Termos §1, Privacidade §1 | `[NOME COMPLETO]`, `[CPF/CNPJ]`, `[CIDADE/UF]` do responsável (controlador) | Fato do dono |
| 2 | Termos §19 | `[CIDADE/UF]` do foro para questões que não são de consumo | Fato do dono + decisão jurídica |
| 3 | Termos §9 | `[PLACEHOLDER: ...]` responsabilidade por direitos autorais do material enviado e política de remoção mediante notificação | Decisão jurídica |
| 4 | Termos §13 | `[PLACEHOLDER: ...]` texto do direito de arrependimento (7 dias, art. 49 do CDC): prazo, como pedir, forma de devolução | Decisão jurídica |
| 5 | Termos §13 | `[PLACEHOLDER: ...]` política de reembolso fora do prazo de arrependimento, inclusive por falha do serviço | Decisão jurídica (e comercial) |
| 6 | Privacidade §2 | `[PLACEHOLDER: ...]` base legal de cada finalidade, em especial IA (consentimento ou execução de contrato) e cobrança | Decisão jurídica |
| 7 | Privacidade §3 | `[PLACEHOLDER: ...]` descrição do uso de dados no nível gratuito e no nível pago do provedor de IA e prazo de retenção do provedor | Decisão jurídica com base nos termos vigentes do Google |
| 8 | Privacidade §6 | `[PLACEHOLDER: ...]` dados de cobrança guardados por obrigação legal/fiscal, por quanto tempo e por quem (nós ou o Stripe) | Decisão jurídica + contador |
| 9 | Privacidade §8 | `[PLACEHOLDER: ...]` regiões contratadas de cada provedor e mecanismo de transferência internacional (ex.: cláusulas-padrão da ANPD) | Fato do dono + decisão jurídica |

Os textos de arrependimento e reembolso também aparecem nas telas de cobrança, vindos das variáveis
`BILLING_WITHDRAWAL_TEXT` e `BILLING_REFUND_TEXT` (hoje com `[TEXTO JURÍDICO PENDENTE ...]`). Depois
da revisão, use o mesmo texto nos dois lugares.

## Pontos sem colchete que dependem de decisão ou confirmação

10. **Encarregado (DPO)** (Privacidade §1): o texto indica só o e-mail de contato. Confirmar se é
    preciso nomear um encarregado ou se o projeto se enquadra na dispensa para agentes de pequeno
    porte, e como isso deve aparecer.
11. **Stripe: operador ou controlador** (Privacidade §6): o texto diz "operador (e, para os próprios
    fins regulatórios, controlador, conforme a política dele)". Confirmar a qualificação.
12. **Google no login** (Privacidade §5 e §8): confirmar a qualificação do Google no login (o Google
    trata os dados da conta dele como controlador) e se o texto basta.
13. **Revisão humana no nível gratuito da IA** (Privacidade §3): o texto diz que o conteúdo "pode ser
    revisado por pessoas" no nível gratuito do provedor. Confirmar com os termos vigentes da Gemini
    API na data da publicação.
14. **Texto do consentimento de IA** (`backend/src/main/resources/ai/consent.pt-BR.md`): ainda é um
    rascunho com `[TEXTO JURÍDICO PENDENTE ...]` e versão `0.1`. Precisa da redação final, coerente
    com a Privacidade §3, e de nova `AI_CONSENT_VERSION` (quem aceitou a anterior aceita de novo).
15. **Idade mínima de 18 anos sem verificação** (Termos §4, Privacidade §13): o app só pede a
    declaração ("Tenho 18 anos ou mais"), inclusive no login com Google. Confirmar se basta.
16. **Prazos de retenção** (Privacidade §9): exclusão em até 30 dias; cópias de segurança "em até 90
    dias" (o backup hoje expira em 30 dias por padrão, `BACKUP_RETENTION_DAYS`); erros 7 dias;
    acessos ao painel 90 dias; atividade 400 dias; registro de aceites e de uso de IA enquanto a
    conta existir. Confirmar se os prazos e a lista estão adequados.
17. **Prazo de resposta ao titular** (Privacidade §10): o texto promete 15 dias. Confirmar.
18. **Limitação de responsabilidade** (Termos §16): inclui erros de conteúdo gerado por IA.
    Confirmar a validade frente ao CDC.
19. **Renovação automática e mudança de preço** (Termos §13): "avisaremos antes da renovação", sem
    prazo definido. Definir o prazo de aviso.
20. **Volta ao plano gratuito e dados só leitura** (Termos §13): confirmar a redação sobre carência de
    pagamento e dados acima do limite.
21. **Alteração ou encerramento de funções pagas** (Termos §15): "avisando com antecedência
    razoável". Confirmar se é preciso definir prazo ou direito a reembolso proporcional.
22. **Nota fiscal**: o app não emite nota fiscal de serviço. Definir com o contador como será feita a
    emissão e se precisa constar nos Termos.
23. **Pix e boleto**: não implementados (a confirmar com o Stripe). Se entrarem, revisar os Termos §13.
24. **Versão em inglês**: os documentos existem só em pt-BR (a tela em inglês avisa). Decidir se é
    preciso uma tradução.
25. **Novo aceite**: quem aceitou a versão 1.0 precisa aceitar a 2026-11-30 para continuar usando o
    app (tela de aceite com o resumo das mudanças). Confirmar se o mecanismo e o resumo bastam, e o
    que fazer com quem não aceitar (hoje: não usa o app até aceitar; pode sair, exportar e excluir a
    conta ao aceitar ou pedindo por e-mail).

## Depois da revisão

1. Edite os dois `.md` (e a linha de versão), troque `version` em `frontend/src/content/legal/documents.ts`
   e `TERMS_VERSION`/`PRIVACY_VERSION` (application.yml, `.env.example` e Render), todos com a nova data.
2. Acrescente a nova versão no "Registro de mudanças" no início de cada documento.
3. Rode `APP_ENV=production npm run build` no frontend: só passa sem nenhum campo entre colchetes.
