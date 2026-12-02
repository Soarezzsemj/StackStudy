import { api } from './client';

// IA (Fase 18): uso do mês, consentimento e geração. Toda rota responde 404 quando a IA está
// desligada para o usuário; o frontend só chama com `user.aiEnabled`.

export type AiKind = 'FLASHCARDS' | 'QUIZ' | 'NOTE_SUMMARY' | 'STUDY_PLAN';
export type AiPlan = 'FREE' | 'STUDENT' | 'PRO';

export interface AiConsentStatus {
  /** Versão atual do texto. */
  version: string;
  /** Aceite vigente (versão atual e não revogado). */
  accepted: boolean;
  acceptedVersion?: string;
  acceptedAt?: string;
  revokedAt?: string;
}

export interface AiUsage {
  enabled: boolean;
  /** Dá para gerar agora. */
  available: boolean;
  /** PAUSED = interrompida pela equipe; BUSY = cheia (teto global); UNAVAILABLE = provedor sem chave. */
  unavailableReason?: 'PAUSED' | 'BUSY' | 'UNAVAILABLE';
  plan: AiPlan;
  used: number;
  limit: number;
  remaining: number;
  /** Dia 1º do mês corrente (AAAA-MM-DD). */
  periodStart: string;
  /** Instante da renovação (dia 1º às 00:00 no fuso `timeZone`). */
  renewsAt: string;
  timeZone: string;
  costs: Record<AiKind, number>;
  consent: AiConsentStatus;
}

export interface AiConsent {
  version: string;
  /** Markdown (títulos, listas, negrito). */
  text: string;
  /** Texto ainda sem a redação jurídica final. */
  draft: boolean;
  status: AiConsentStatus;
}

export interface AiCardDraft {
  front: string;
  back: string;
}

export interface AiFlashcardsResult {
  cards: AiCardDraft[];
  usage: { used: number; limit: number; remaining: number; renewsAt: string };
}

export const aiApi = {
  usage: (tz: string) => api.get<AiUsage>(`/ai/usage?tz=${encodeURIComponent(tz)}`),
  consent: () => api.get<AiConsent>('/ai/consent'),
  accept: (version: string) => api.post<AiConsentStatus>('/ai/consent', { version }),
  revoke: () => api.delete<void>('/ai/consent'),
  /** Rascunho de flashcards (nada é salvo); a tela de envio chega na Fase 19. */
  flashcards: (text: string, count: number, tz: string) =>
    api.post<AiFlashcardsResult>(`/ai/flashcards?tz=${encodeURIComponent(tz)}`, { text, count }),
};
