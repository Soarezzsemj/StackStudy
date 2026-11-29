import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ErrorState, LoadingState } from '@/components/ui';
import type { NoteRef } from '@/lib/api/notes';

/**
 * Coluna da direita: painel de IA (desligado até existir a IA: só "em breve") e as notas que
 * apontam para esta.
 */
export function NoteSidePanel({
  aiEnabled,
  backlinks,
  loading,
  error,
}: {
  aiEnabled: boolean;
  backlinks: NoteRef[] | undefined;
  loading: boolean;
  error: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="note-ai-title" className="card p-5">
        <h2 id="note-ai-title" className="card-title mb-2">
          {t('notebooks.ai.title')}
        </h2>
        {/* A IA ainda não existe: com ou sem a flag, só o aviso (nada é enviado a provedor). */}
        <p
          className="text-sm text-text-secondary"
          data-testid="ai-disabled"
          data-ai-flag={aiEnabled}
        >
          {t('notebooks.ai.soon')}
        </p>
      </section>

      <section aria-labelledby="note-backlinks-title">
        <h2 id="note-backlinks-title" className="label mb-2 text-text-muted">
          {t('notebooks.backlinks.title')}
        </h2>
        {loading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={t('notebooks.backlinks.loadError')} />
        ) : !backlinks || backlinks.length === 0 ? (
          <p className="text-sm text-text-muted">{t('notebooks.backlinks.none')}</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {backlinks.map((b) => (
              <li key={b.id}>
                <Link
                  to={`/notebooks/${b.id}`}
                  className="inline-flex min-h-11 items-center text-action hover:underline"
                >
                  {b.title}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
