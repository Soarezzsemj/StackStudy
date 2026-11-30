import { findPlaceholders } from './legalMarkdown';

// Trava de produção dos documentos legais (Fases 13 e 23): com APP_ENV=production, o build falha
// enquanto houver campos pendentes entre colchetes ([NOME COMPLETO], [CPF/CNPJ], [CIDADE/UF],
// [PLACEHOLDER: ...]) nos Termos ou na Política. Fora de produção o build passa (minuta).

/** Arquivos verificados, relativos à pasta do frontend. */
export const LEGAL_FILES = [
  'src/content/legal/termos.pt-BR.md',
  'src/content/legal/privacidade.pt-BR.md',
] as const;

/** Pendências "arquivo: [campo]" (vazio = pode publicar). */
export function legalPending(sources: Record<string, string>): string[] {
  return Object.entries(sources).flatMap(([file, text]) =>
    findPlaceholders(text).map((p) => `${file}: ${p}`),
  );
}

/** O mínimo de um plugin do Vite usado aqui (sem depender dos tipos do Vite no app). */
export interface GuardPlugin {
  name: string;
  buildStart(this: { error(message: string): never }): void;
}

/**
 * Plugin do Vite: em produção, falha o build com a lista de pendências. {@code read} lê o arquivo
 * (o vite.config passa o fs do Node; os testes passam um falso).
 */
export function legalBuildGuard(
  env: Record<string, string | undefined>,
  read: (file: string) => string,
): GuardPlugin {
  return {
    name: 'stackstudy-legal-placeholder-guard',
    buildStart() {
      if (env.APP_ENV !== 'production') return;
      const pending = legalPending(Object.fromEntries(LEGAL_FILES.map((f) => [f, read(f)])));
      if (pending.length > 0) {
        this.error(
          'Documentos legais com campos pendentes (preencha antes de publicar em produção):\n' +
            pending.map((p) => `  - ${p}`).join('\n'),
        );
      }
    },
  };
}
