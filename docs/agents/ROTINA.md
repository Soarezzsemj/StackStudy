# Rotina semanal (somente leitura; gerar relatório em docs/agents/relatorios/AAAA-MM-DD.md)

1. Dependências: `npm audit` no front e dependências Maven desatualizadas/vulneráveis na API. Listar pacote, severidade, versão corrigida. NÃO atualizar sozinho.
2. CI: ler a última execução do GitHub Actions; se falhou, resumir a causa provável.
3. Deploy: conferir se as variáveis citadas em DEPLOY.md existem no código e vice-versa (sem imprimir valores).
4. Textos legais: conferir se Termos e Privacidade descrevem o que o código realmente faz (provedores, retenção, cookies).
5. Qualidade: lista de TODO/FIXME novos e arquivos grandes demais.
6. Responsividade: apontar telas que quebram em 360, 768 e 1366 px com base nos testes existentes.
7. Fechar o relatório com no máximo 5 ações priorizadas, cada uma com esforço (P/M/G) e risco.