import { useEffect, useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Trans, useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { Button, ErrorState, LoadingState, TextField } from '@/components/ui';
import { LEGAL_DOCUMENTS } from '@/content/legal/documents';
import { ApiError } from '@/lib/api/client';
import { googleApi } from '@/lib/api/google';
import { AuthCorner, AuthLayout } from './AuthLayout';
import { errorMessage } from './errorMessage';
import { useGooglePending } from './googleQueries';
import { Consent } from './signup/SignupFields';

/**
 * Cadastro pelo Google (Fase 21): o Google confirmou o e-mail, mas a conta só nasce depois do
 * aceite dos Termos e da Política e da confirmação de idade mínima (os mesmos da Fase 11). O perfil
 * (curso, rotina) fica para depois, no Perfil.
 */
export function GoogleSignupPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const pending = useGooglePending(true);
  const [name, setName] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [confirmAge, setConfirmAge] = useState(false);
  const [tried, setTried] = useState(false);
  const complete = useMutation({
    mutationFn: googleApi.completeSignup,
    onSuccess: () => navigate('/', { replace: true }),
  });

  // Nome vindo do Google como sugestão (a pessoa pode trocar).
  useEffect(() => {
    if (pending.data?.name) setName((n) => n || pending.data.name || '');
  }, [pending.data?.name]);

  const nameError = tried && !name.trim() ? t('google.signup.nameRequired') : undefined;
  const termsError = tried && !acceptTerms ? t('google.signup.termsRequired') : undefined;
  const ageError = tried && !confirmAge ? t('google.signup.ageRequired') : undefined;
  const expired =
    pending.isError ||
    (pending.data && pending.data.purpose !== 'SIGNUP') ||
    (complete.error instanceof ApiError && complete.error.code === 'GOOGLE_PENDING_EXPIRED');

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!name.trim() || !acceptTerms || !confirmAge) return;
    complete.mutate({
      name: name.trim(),
      acceptTerms,
      confirmAge,
      locale: i18n.language === 'en' ? 'en' : 'pt-BR',
    });
  }

  return (
    <AuthLayout
      eyebrow={t('google.signup.eyebrow')}
      title={t('google.signup.title')}
      subtitle={t('google.signup.subtitle')}
      corner={
        <AuthCorner
          prompt={t('auth.register.haveAccount')}
          to="/login"
          label={t('auth.register.toLogin')}
        />
      }
    >
      {pending.isPending ? (
        <LoadingState />
      ) : expired ? (
        <div className="flex flex-col gap-4">
          <ErrorState message={t('google.expired')} />
          <Link to="/signup" className="inline-flex min-h-11 items-center text-action underline">
            {t('google.backToSignup')}
          </Link>
        </div>
      ) : (
        <form className="flex flex-col gap-5" onSubmit={onSubmit} noValidate>
          <p className="text-sm text-text-secondary">
            {t('google.signup.email', { email: pending.data?.email ?? '' })}
          </p>
          <TextField
            label={t('google.signup.name')}
            className="input-lg"
            autoComplete="name"
            maxLength={120}
            required
            value={name}
            error={nameError}
            onChange={(e) => setName(e.target.value)}
          />
          <div className="flex flex-col gap-2">
            <Consent
              id="google-acceptTerms"
              checked={acceptTerms}
              onChange={setAcceptTerms}
              error={termsError}
            >
              <Trans
                i18nKey="signup.routine.terms"
                components={{
                  terms: (
                    <Link
                      to={LEGAL_DOCUMENTS.terms.path}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-action underline underline-offset-4"
                    />
                  ),
                  privacy: (
                    <Link
                      to={LEGAL_DOCUMENTS.privacy.path}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-action underline underline-offset-4"
                    />
                  ),
                }}
              />
            </Consent>
            <Consent
              id="google-confirmAge"
              checked={confirmAge}
              onChange={setConfirmAge}
              error={ageError}
            >
              {t('signup.routine.age')}
            </Consent>
          </div>
          {complete.isError && !expired && (
            <p role="alert" className="text-sm text-danger">
              {errorMessage(t, complete.error)}
            </p>
          )}
          <Button type="submit" className="btn-lg w-full" disabled={complete.isPending}>
            {complete.isPending ? t('common.loading') : t('google.signup.submit')}
          </Button>
          <p className="text-xs text-text-muted">{t('google.signup.later')}</p>
        </form>
      )}
    </AuthLayout>
  );
}
