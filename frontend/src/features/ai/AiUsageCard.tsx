import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  Button,
  Card,
  Chip,
  Dialog,
  ErrorState,
  Icon,
  LoadingState,
  ProgressBar,
} from '@/components/ui';
import { errorMessage } from '@/features/auth/errorMessage';
import { cn } from '@/lib/cn';
import { AiConsentDialog } from './AiConsent';
import { formatMoment, formatRenewal, usageLevel } from './aiLogic';
import { useAiEnabled, useAiUsage, useRevokeAiConsent } from './queries';

/** Cartão "Uso de IA" do Perfil: gerações do mês, limite, renovação e consentimento. */
export function AiUsageCard() {
  const { t, i18n } = useTranslation();
  const usage = useAiUsage();
  const revoke = useRevokeAiConsent();
  const [consentOpen, setConsentOpen] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);

  return (
    <Card title={t('ai.usage.title')} aria-label={t('ai.usage.title')} id="ia">
      {usage.isPending ? (
        <LoadingState />
      ) : usage.isError ? (
        <ErrorState message={errorMessage(t, usage.error)} onRetry={() => void usage.refetch()} />
      ) : (
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm text-text-secondary">
                <span className="tabular text-2xl font-semibold text-text">{usage.data.used}</span>{' '}
                {t('ai.usage.ofLimit', { limit: usage.data.limit })}
              </p>
              <Chip tone="neutral">{t(`ai.plan.${usage.data.plan}`)}</Chip>
            </div>
            <ProgressBar
              value={usage.data.used}
              max={Math.max(1, usage.data.limit)}
              label={t('ai.usage.progress', { used: usage.data.used, limit: usage.data.limit })}
              color={usageLevel(usage.data) === 'ok' ? undefined : 'var(--warning)'}
            />
            <p className="text-sm text-text-secondary">
              {t('ai.usage.renews', {
                date: formatRenewal(usage.data.renewsAt, i18n.language, usage.data.timeZone),
              })}
              {' · '}
              {t('ai.usage.costs', { plan: usage.data.costs.STUDY_PLAN })}
            </p>
            {!usage.data.available && (
              <p role="status" className="flex items-center gap-2 text-sm text-warning">
                <Icon name="alert" size={16} />
                {t(`ai.unavailable.${usage.data.unavailableReason ?? 'BUSY'}`)}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-3 border-t border-border pt-6">
            <h3 className="label text-text-secondary">{t('ai.consent.title')}</h3>
            {usage.data.consent.accepted && usage.data.consent.acceptedAt ? (
              <>
                <p className="text-sm text-text-secondary">
                  {t('ai.consent.acceptedOn', {
                    date: formatMoment(usage.data.consent.acceptedAt, i18n.language),
                    version: usage.data.consent.acceptedVersion,
                  })}
                </p>
                <div className="flex flex-wrap gap-3">
                  <Button variant="secondary" onClick={() => setConsentOpen(true)}>
                    {t('ai.consent.read')}
                  </Button>
                  <Button
                    variant="ghost"
                    className="text-danger"
                    onClick={() => setConfirmRevoke(true)}
                  >
                    {t('ai.consent.revoke')}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p className="text-sm text-text-secondary">
                  {usage.data.consent.acceptedVersion
                    ? usage.data.consent.revokedAt
                      ? t('ai.consent.revoked')
                      : t('ai.consent.outdated')
                    : t('ai.consent.missing')}
                </p>
                <div>
                  <Button onClick={() => setConsentOpen(true)}>{t('ai.consent.open')}</Button>
                </div>
              </>
            )}
            {revoke.error && <ErrorState message={errorMessage(t, revoke.error)} />}
          </div>
        </div>
      )}

      {consentOpen && <AiConsentDialog onClose={() => setConsentOpen(false)} />}
      {confirmRevoke && (
        <Dialog
          title={t('ai.consent.revokeTitle')}
          onClose={() => setConfirmRevoke(false)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setConfirmRevoke(false)}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="danger"
                disabled={revoke.isPending}
                onClick={() =>
                  revoke.mutate(undefined, { onSuccess: () => setConfirmRevoke(false) })
                }
              >
                {t('ai.consent.revoke')}
              </Button>
            </>
          }
        >
          <p className="text-sm text-text-secondary">{t('ai.consent.revokeHint')}</p>
        </Dialog>
      )}
    </Card>
  );
}

/**
 * Resumo na barra lateral ("IA: 7 de 10 neste mês"), só com a IA ligada para o usuário. Leva ao
 * cartão do Perfil.
 */
export function SidebarAiUsage({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useTranslation();
  const enabled = useAiEnabled();
  const usage = useAiUsage();
  if (!enabled || !usage.data) return null;
  const level = usageLevel(usage.data);
  return (
    <Link
      to="/profile#ia"
      onClick={onNavigate}
      className={cn(
        'flex min-h-11 items-center gap-2 rounded-pill px-3 text-xs font-semibold hover:bg-surface',
        level === 'ok' ? 'text-text-secondary' : 'text-warning',
      )}
    >
      <Icon name="star" size={16} />
      <span className="tabular">
        {t('ai.sidebar', { used: usage.data.used, limit: usage.data.limit })}
      </span>
    </Link>
  );
}
