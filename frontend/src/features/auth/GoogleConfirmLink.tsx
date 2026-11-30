import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Button, ErrorState, LoadingState, TextField } from '@/components/ui';
import { ApiError } from '@/lib/api/client';
import { googleApi } from '@/lib/api/google';
import { errorMessage } from './errorMessage';
import { useGooglePending } from './googleQueries';

/**
 * Login com Google num e-mail que já tem conta com senha (Fase 21): o vínculo só acontece depois
 * de confirmar a senha da conta (evita tomada de conta por quem controla outro Google com o mesmo
 * e-mail).
 */
export function GoogleConfirmLink({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const pending = useGooglePending(true);
  const [password, setPassword] = useState('');
  const confirm = useMutation({
    mutationFn: googleApi.confirmLink,
    onSuccess: () => navigate('/', { replace: true }),
  });
  const cancel = useMutation({ mutationFn: googleApi.cancel, onSettled: onDone });

  if (pending.isPending) return <LoadingState />;
  const expired =
    pending.isError ||
    pending.data?.purpose !== 'LINK' ||
    (confirm.error instanceof ApiError && confirm.error.code === 'GOOGLE_PENDING_EXPIRED');
  if (expired) {
    return (
      <div className="flex flex-col gap-4">
        <ErrorState message={t('google.expired')} />
        <Button variant="secondary" onClick={onDone}>
          {t('google.backToLogin')}
        </Button>
      </div>
    );
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    confirm.mutate(password);
  }

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={onSubmit}
      noValidate
      aria-labelledby="google-link-title"
    >
      <h2 id="google-link-title" className="card-title">
        {t('google.confirm.title')}
      </h2>
      <p className="text-sm text-text-secondary">
        {t('google.confirm.body', { email: pending.data?.email ?? '' })}
      </p>
      <TextField
        label={t('google.confirm.password')}
        type="password"
        className="input-lg"
        autoComplete="current-password"
        required
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      {confirm.isError && (
        <p role="alert" className="text-sm text-danger">
          {errorMessage(t, confirm.error)}
        </p>
      )}
      <Button type="submit" className="btn-lg w-full" disabled={!password || confirm.isPending}>
        {confirm.isPending ? t('common.loading') : t('google.confirm.submit')}
      </Button>
      <Button variant="ghost" onClick={() => cancel.mutate()} disabled={cancel.isPending}>
        {t('google.confirm.cancel')}
      </Button>
    </form>
  );
}
