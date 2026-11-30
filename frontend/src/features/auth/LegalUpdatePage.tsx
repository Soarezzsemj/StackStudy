import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Trans, useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui';
import { LEGAL_DOCUMENTS } from '@/content/legal/documents';
import { slugify } from '@/content/legal/legalMarkdown';
import { authApi } from '@/lib/api/auth';
import { ApiError } from '@/lib/api/client';
import { legalApi } from '@/lib/api/legal';
import { accountApi } from '@/lib/api/account';
import { downloadJson, exportFileName } from '@/features/profile/helpers';
import { CONTACT_EMAIL } from '@/lib/site';
import { AuthLayout } from './AuthLayout';
import { errorMessage } from './errorMessage';
import { Consent } from './signup/SignupFields';

/** Âncora do "Registro de mudanças" nos dois documentos. */
const CHANGES = `#${slugify('Registro de mudanças')}`;
const TOPICS = ['ai', 'notebooks', 'google', 'payments', 'transfers'] as const;

/**
 * Novo aceite (Fase 23): quem aceitou uma versão anterior dos Termos ou da Política (ou nenhuma)
 * vê o que mudou e precisa aceitar a versão vigente (e confirmar 18+) para continuar. Os links
 * abrem em nova aba; "Sair" encerra a sessão sem aceitar.
 */
export function LegalUpdatePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [confirmAge, setConfirmAge] = useState(false);
  const [tried, setTried] = useState(false);
  const accept = useMutation({ mutationFn: legalApi.accept });
  // Os direitos do titular não dependem do aceite: dá para baixar os dados antes de decidir.
  const exportData = useMutation({
    mutationFn: accountApi.exportData,
    onSuccess: (data) => downloadJson(data, exportFileName()),
  });
  const outdated =
    accept.error instanceof ApiError && accept.error.code === 'LEGAL_VERSION_OUTDATED';

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!acceptTerms || !confirmAge) return;
    accept.mutate({
      termsVersion: LEGAL_DOCUMENTS.terms.version,
      privacyVersion: LEGAL_DOCUMENTS.privacy.version,
      acceptTerms,
      confirmAge,
    });
  }

  async function leave() {
    await authApi.logout();
    navigate('/login', { replace: true });
  }

  const link = (to: string) => (
    <Link
      to={to}
      target="_blank"
      rel="noopener noreferrer"
      className="font-semibold text-action underline underline-offset-4"
    />
  );

  return (
    <AuthLayout
      eyebrow={t('legalUpdate.eyebrow')}
      title={t('legalUpdate.title')}
      subtitle={t('legalUpdate.subtitle')}
    >
      <form className="flex flex-col gap-5" onSubmit={onSubmit} noValidate>
        <section aria-labelledby="legal-changes" className="flex flex-col gap-2">
          <h2 id="legal-changes" className="text-sm font-semibold">
            {t('legalUpdate.changesTitle')}
          </h2>
          <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-sm text-text-secondary">
            {TOPICS.map((topic) => (
              <li key={topic}>{t(`legalUpdate.topic.${topic}`)}</li>
            ))}
          </ul>
          <p className="text-sm">
            <Trans
              i18nKey="legalUpdate.read"
              components={{
                terms: link(LEGAL_DOCUMENTS.terms.path + CHANGES),
                privacy: link(LEGAL_DOCUMENTS.privacy.path + CHANGES),
              }}
              values={{
                termsVersion: LEGAL_DOCUMENTS.terms.version,
                privacyVersion: LEGAL_DOCUMENTS.privacy.version,
              }}
            />
          </p>
        </section>
        <div className="flex flex-col gap-2">
          <Consent
            id="legal-acceptTerms"
            checked={acceptTerms}
            onChange={setAcceptTerms}
            error={tried && !acceptTerms ? t('legalUpdate.termsRequired') : undefined}
          >
            <Trans
              i18nKey="signup.routine.terms"
              components={{
                terms: link(LEGAL_DOCUMENTS.terms.path),
                privacy: link(LEGAL_DOCUMENTS.privacy.path),
              }}
            />
          </Consent>
          <Consent
            id="legal-confirmAge"
            checked={confirmAge}
            onChange={setConfirmAge}
            error={tried && !confirmAge ? t('legalUpdate.ageRequired') : undefined}
          >
            {t('signup.routine.age')}
          </Consent>
        </div>
        {accept.isError && (
          <p role="alert" className="text-sm text-danger">
            {outdated ? t('legalUpdate.outdated') : errorMessage(t, accept.error)}
          </p>
        )}
        <Button type="submit" className="btn-lg w-full" disabled={accept.isPending}>
          {accept.isPending ? t('common.loading') : t('legalUpdate.submit')}
        </Button>
        <div className="flex flex-col gap-2 border-t border-border pt-4 text-sm text-text-secondary">
          <p>{t('legalUpdate.rights', { email: CONTACT_EMAIL })}</p>
          <Button
            variant="secondary"
            disabled={exportData.isPending}
            onClick={() => exportData.mutate()}
          >
            {exportData.isPending ? t('profile.privacy.exporting') : t('legalUpdate.export')}
          </Button>
          {exportData.isError && (
            <p role="alert" className="text-danger">
              {errorMessage(t, exportData.error)}
            </p>
          )}
        </div>
        <Button variant="ghost" onClick={() => void leave()}>
          {t('legalUpdate.leave')}
        </Button>
      </form>
    </AuthLayout>
  );
}
