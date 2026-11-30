import { apiRequest } from './client';

// Planos e assinatura (Fase 22). O plano nunca é decidido aqui: o servidor escolhe o preço, o
// Stripe cobra (na página dele) e o webhook confirma. A tela só mostra e pede.

export type PlanId = 'FREE' | 'STUDENT' | 'PRO';
export type BillingInterval = 'MONTH' | 'YEAR';
export type StudyPlanLevel = 'NONE' | 'SIMPLE' | 'FULL';
export type SubscriptionState = 'FREE' | 'ACTIVE' | 'CANCELING' | 'PAST_DUE' | 'GRACE_OVER';

export interface PlanCard {
  plan: PlanId;
  monthlyCents: number;
  yearlyCents: number;
  aiGenerations: number;
  maxFileBytes: number;
  maxPages: number;
  storageBytes: number;
  /** 0 = histórico completo. */
  historyDays: number;
  studyPlan: StudyPlanLevel;
  aiModel: string;
  earlyAccess: boolean;
}

export interface Catalog {
  /** Dá para assinar agora (false = "em breve"). */
  billingAvailable: boolean;
  /** Valores de exemplo. */
  provisional: boolean;
  currency: string;
  gracePeriodDays: number;
  plans: PlanCard[];
  withdrawalText: string;
  refundText: string;
}

export interface ReadOnlyInfo {
  notes: boolean;
  studyPlans: number;
}

export interface Subscription {
  billingEnabled: boolean;
  billingAvailable: boolean;
  plan: PlanId;
  state: SubscriptionState;
  interval?: BillingInterval;
  priceCents: number;
  currency: string;
  subscribedSince?: string;
  currentPeriodEnd?: string;
  cancelAtPeriodEnd: boolean;
  graceUntil?: string;
  pendingPlan?: PlanId;
  pendingInterval?: BillingInterval;
  usage: {
    aiUsed: number;
    aiLimit: number;
    aiRenewsAt: string;
    storageUsed: number;
    storageLimit: number;
  };
  readOnly: ReadOnlyInfo;
  /** O que ficaria somente leitura no Grátis (mostrado antes de cancelar). */
  onFree: ReadOnlyInfo;
}

export interface PlanChoice {
  plan: PlanId;
  interval: BillingInterval;
}

export const billingApi = {
  plans: () => apiRequest<Catalog>('/billing/plans', { auth: false }),
  subscription: () => apiRequest<Subscription>('/billing/subscription'),
  checkout: (choice: PlanChoice) =>
    apiRequest<{ url: string }>('/billing/checkout', { method: 'POST', body: choice }),
  change: (choice: PlanChoice) =>
    apiRequest<{ immediate: boolean; effectiveAt?: string }>('/billing/change', {
      method: 'POST',
      body: choice,
    }),
  cancel: () => apiRequest<void>('/billing/cancel', { method: 'POST' }),
  resume: () => apiRequest<void>('/billing/resume', { method: 'POST' }),
  portal: () => apiRequest<{ url: string }>('/billing/portal', { method: 'POST' }),
};
