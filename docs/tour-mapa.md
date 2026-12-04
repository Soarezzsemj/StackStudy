# Tour guiado (Fase 28): o que já existia

- Aceite dos Termos: `users.terms_version`/`privacy_version`/`consent_at` (V13) + histórico `legal_acceptances` (V22); não havia nenhum campo de onboarding no usuário.
- `UserResponse.legalUpdateRequired` + `RequireAuth` já barram o app antes do aceite, então tudo que fica dentro do `AppShell` só aparece depois dos Termos.
- O "primeiros passos" do Cockpit é calculado dos dados (`/api/cockpit`, campo `onboarding`) e é independente do tour.
- Usuário novo vê no Cockpit só "Primeiro passo sugerido", ações rápidas e "Primeiros passos"; os outros blocos aparecem enquanto o tour está aberto.
- Decisão: coluna `users.onboarding_tour_status` (V23), entregue no perfil (`/api/me`) e gravada por `PUT /api/me/onboarding-tour`.
