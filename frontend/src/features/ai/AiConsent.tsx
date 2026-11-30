import { useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Chip, Dialog, ErrorState, Icon, LoadingState } from '@/components/ui';
import { parseLegalMarkdown } from '@/content/legal/legalMarkdown';
import { errorMessage } from '@/features/auth/errorMessage';
import { cn } from '@/lib/cn';
import { LegalBlocks } from '@/pages/LegalPage';
import { formatMoment } from './aiLogic';
import { useAcceptAiConsent, useAiConsent } from './queries';

/**
 * Aviso fixo da tela de envio de material (Fase 19) e do consentimento: o material vai para um
 * serviço de IA de terceiros.
 */
export function AiThirdPartyNotice({ className }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <p
      className={cn(
        'flex items-start gap-2 rounded-inner border border-warning/40 bg-warning/10 p-3 text-sm text-text',
        className,
      )}
    >
      <Icon name="alert" size={18} className="mt-0.5 shrink-0 text-warning" />
      <span>{t('ai.notice')}</span>
    </p>
  );
}

/**
 * Texto do consentimento (Markdown vindo do servidor, desenhado sem HTML) e o aceite. Reaproveitado
 * pela tela de envio da Fase 19 antes do primeiro uso.
 */
export function AiConsentPanel({ onAccepted }: { onAccepted?: () => void }) {
  const { t, i18n } = useTranslation();
  const consent = useAiConsent();
  const accept = useAcceptAiConsent();
  const [checked, setChecked] = useState(false);
  const checkboxId = useId();
  const blocks = useMemo(
    () => (consent.data ? parseLegalMarkdown(consent.data.text) : []),
    [consent.data],
  );

  if (consent.isPending) return <LoadingState />;
  if (consent.isError) {
    return (
      <ErrorState message={errorMessage(t, consent.error)} onRetry={() => void consent.refetch()} />
    );
  }
  const { status, version, draft } = consent.data;

  return (
    <div className="flex flex-col gap-4">
      <AiThirdPartyNotice />
      {draft && (
        <div>
          <Chip tone="warning">{t('ai.consent.draft')}</Chip>
        </div>
      )}
      <div
        role="region"
        className="rounded-inner border border-border p-4 text-sm"
        aria-label={t('ai.consent.textLabel')}
      >
        <LegalBlocks blocks={blocks} />
      </div>
      {status.accepted && status.acceptedAt ? (
        <p className="text-sm text-text-secondary" role="status">
          {t('ai.consent.acceptedOn', {
            date: formatMoment(status.acceptedAt, i18n.language),
            version: status.acceptedVersion,
          })}
        </p>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!checked) return;
            accept.mutate(version, { onSuccess: () => onAccepted?.() });
          }}
        >
          <label
            htmlFor={checkboxId}
            className="flex min-h-11 cursor-pointer items-center gap-3 text-sm"
          >
            <input
              id={checkboxId}
              type="checkbox"
              className="h-5 w-5 shrink-0 accent-[var(--action)]"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
            />
            {t('ai.consent.checkbox', { version })}
          </label>
          {accept.error && <ErrorState message={errorMessage(t, accept.error)} />}
          <div>
            <Button type="submit" disabled={!checked || accept.isPending}>
              <Icon name="check" size={18} />
              {accept.isPending ? t('ai.consent.accepting') : t('ai.consent.accept')}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

/** O mesmo painel num diálogo (Perfil e, na Fase 19, antes da primeira geração). */
export function AiConsentDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog title={t('ai.consent.title')} onClose={onClose} className="max-w-2xl">
      <AiConsentPanel onAccepted={onClose} />
    </Dialog>
  );
}
