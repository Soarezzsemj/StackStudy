import { describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import { ApiError } from '@/lib/api/client';
import { errorMessage } from './errorMessage';

// "Cheia" só quando esperar resolve (429/5xx/tempo esgotado); recusa do provedor é "indisponível".
describe('errorMessage da IA', () => {
  const t = i18n.getFixedT('pt-BR');

  it('AI_BUSY diz que a IA está cheia', () => {
    const error = new ApiError(503, { code: 'AI_BUSY', message: 'x', details: [] });
    expect(errorMessage(t, error)).toMatch(/A IA está cheia agora/);
  });

  it('AI_UNAVAILABLE diz que a IA está indisponível, sem falar em "cheia"', () => {
    const error = new ApiError(503, { code: 'AI_UNAVAILABLE', message: 'x', details: [] });
    const message = errorMessage(t, error);
    expect(message).toMatch(/A IA está indisponível agora/);
    expect(message).not.toMatch(/cheia/);
  });

  it('existe nos dois idiomas', () => {
    expect(i18n.exists('errors.AI_UNAVAILABLE', { lng: 'pt-BR' })).toBe(true);
    expect(i18n.exists('errors.AI_UNAVAILABLE', { lng: 'en' })).toBe(true);
    expect(i18n.exists('ai.unavailable.UNAVAILABLE', { lng: 'pt-BR' })).toBe(true);
    expect(i18n.exists('ai.unavailable.UNAVAILABLE', { lng: 'en' })).toBe(true);
  });
});
