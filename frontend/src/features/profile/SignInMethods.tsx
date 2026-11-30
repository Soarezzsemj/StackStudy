import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { Button, Chip, ErrorState, LoadingState, TextField } from '@/components/ui';
import { errorMessage, fieldErrors } from '@/features/auth/errorMessage';
import { googleStartUrl } from '@/lib/api/google';
import { goTo } from '@/lib/navigation';
import { SavedNote } from './SavedNote';
import {
  useGoogleLinkTicket,
  useSetInitialPassword,
  useSignInMethods,
  useUnlinkIdentity,
} from './signInQueries';

const NOTICES = ['linked', 'conflict', 'error'] as const;

/**
 * Formas de entrar (Fase 21): Google vinculado (vincular, desvincular) e senha. Desvincular só se
 * sobrar outra forma de entrar; conta só com Google pode definir uma senha (opcional).
 */
export function SignInMethods() {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const methods = useSignInMethods();
  const unlink = useUnlinkIdentity();
  const ticket = useGoogleLinkTicket();
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const back = new URLSearchParams(location.search).get('google');
  const notice = NOTICES.find((n) => n === back);

  if (methods.isPending) return <LoadingState />;
  if (methods.isError) {
    return (
      <ErrorState message={errorMessage(t, methods.error)} onRetry={() => void methods.refetch()} />
    );
  }
  const { hasPassword, googleAvailable, identities } = methods.data;
  const google = identities.find((i) => i.provider === 'GOOGLE');
  const onlyMethod = !!google && !hasPassword && identities.length === 1;
  const date = (iso: string) =>
    new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' }).format(new Date(iso));

  return (
    <section
      aria-labelledby="signin-title"
      className="flex flex-col gap-4 border-t border-border pt-6"
    >
      <h3 id="signin-title" className="label text-text-secondary">
        {t('google.methods.title')}
      </h3>
      {notice && (
        <p
          role="status"
          className={
            notice === 'linked'
              ? 'text-sm text-text'
              : 'rounded-inner bg-warning/10 px-4 py-3 text-sm text-warning'
          }
        >
          {t(`google.methods.notice.${notice}`)}
        </p>
      )}

      <div className="card-inner flex flex-wrap items-center gap-3 px-4 py-3">
        <span className="font-semibold">Google</span>
        {google ? (
          <>
            <Chip tone="action">{t('google.methods.linked')}</Chip>
            <span className="text-sm text-text-secondary">
              {t('google.methods.linkedAs', { email: google.email, date: date(google.createdAt) })}
            </span>
            <Button
              variant={confirmUnlink ? 'danger' : 'ghost'}
              className="ml-auto"
              disabled={onlyMethod || unlink.isPending}
              aria-describedby={onlyMethod ? 'unlink-blocked' : undefined}
              onClick={() => {
                if (!confirmUnlink) {
                  setConfirmUnlink(true);
                  return;
                }
                unlink.mutate(google.id, { onSettled: () => setConfirmUnlink(false) });
              }}
            >
              {confirmUnlink ? t('google.methods.confirmUnlink') : t('google.methods.unlink')}
            </Button>
          </>
        ) : googleAvailable ? (
          <Button
            variant="secondary"
            className="ml-auto"
            disabled={ticket.isPending}
            onClick={() =>
              ticket.mutate(undefined, { onSuccess: (r) => goTo(googleStartUrl(r.ticket)) })
            }
          >
            {ticket.isPending ? t('google.redirecting') : t('google.methods.link')}
          </Button>
        ) : (
          <span className="text-sm text-text-muted">{t('google.methods.unavailable')}</span>
        )}
      </div>
      {onlyMethod && (
        <p id="unlink-blocked" className="text-sm text-text-secondary">
          {t('google.methods.onlyMethod')}
        </p>
      )}
      {unlink.error && <ErrorState message={errorMessage(t, unlink.error)} />}
      {ticket.error && <ErrorState message={errorMessage(t, ticket.error)} />}
      {!hasPassword && <SetPasswordForm />}
    </section>
  );
}

/** Primeira senha (conta criada pelo Google). */
function SetPasswordForm() {
  const { t } = useTranslation();
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [local, setLocal] = useState<{ next?: string; confirm?: string }>({});
  const set = useSetInitialPassword();
  const errors = fieldErrors(set.error);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const problems: { next?: string; confirm?: string } = {};
    if (next.length < 10 || next.length > 72) problems.next = t('google.methods.passwordLength');
    if (confirm !== next) problems.confirm = t('profile.account.passwordMismatch');
    setLocal(problems);
    if (problems.next || problems.confirm) return;
    set.mutate(next);
  }

  return (
    <form
      noValidate
      onSubmit={onSubmit}
      className="flex flex-col gap-3"
      aria-labelledby="setpw-title"
    >
      <h4 id="setpw-title" className="text-sm font-semibold">
        {t('google.methods.setPasswordTitle')}
      </h4>
      <p className="text-sm text-text-secondary">{t('google.methods.setPasswordHint')}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          type="password"
          autoComplete="new-password"
          label={t('profile.account.newPassword')}
          value={next}
          error={local.next ?? (errors.newPassword && t('profile.account.passwordInvalid'))}
          onChange={(e) => setNext(e.target.value)}
        />
        <TextField
          type="password"
          autoComplete="new-password"
          label={t('profile.account.confirmPassword')}
          value={confirm}
          error={local.confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="secondary" disabled={set.isPending}>
          {t('google.methods.setPassword')}
        </Button>
        <SavedNote show={set.isSuccess}>{t('google.methods.passwordSet')}</SavedNote>
      </div>
      {set.error && !errors.newPassword && <ErrorState message={errorMessage(t, set.error)} />}
    </form>
  );
}
