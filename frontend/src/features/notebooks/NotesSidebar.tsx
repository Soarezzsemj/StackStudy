import { useId, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button, ErrorState, Icon, LoadingState } from '@/components/ui';
import type { NoteSummary } from '@/lib/api/notes';
import { cn } from '@/lib/cn';
import type { Folder } from './folders';

interface NotesSidebarProps {
  search: string;
  onSearch: (value: string) => void;
  notes: NoteSummary[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  hasMore: boolean;
  onLoadMore: () => void;
  folders: Folder[];
  selectedId?: string;
  onNew: () => void;
  creating: boolean;
  total: number;
}

/** Coluna da esquerda: busca, "+ Nota" e as notas por pasta (ou os resultados da busca). */
export function NotesSidebar({
  search,
  onSearch,
  notes,
  loading,
  error,
  onRetry,
  hasMore,
  onLoadMore,
  folders,
  selectedId,
  onNew,
  creating,
  total,
}: NotesSidebarProps) {
  const { t } = useTranslation();
  const searchId = useId();
  const searching = search.trim() !== '';

  return (
    <div className="flex min-h-0 flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="page-title text-[2rem]">{t('notebooks.title')}</h1>
        <Button onClick={onNew} disabled={creating}>
          <Icon name="plus" size={18} />
          {t('notebooks.newNote')}
        </Button>
      </div>
      <div role="search" className="relative">
        <label htmlFor={searchId} className="sr-only">
          {t('notebooks.search')}
        </label>
        <Icon
          name="search"
          size={18}
          className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-text-muted"
        />
        <input
          id={searchId}
          type="search"
          className="input pl-11"
          placeholder={t('notebooks.searchPlaceholder')}
          value={search}
          maxLength={100}
          onChange={(e) => onSearch(e.target.value)}
        />
      </div>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={t('notebooks.loadError')} onRetry={onRetry} />
      ) : searching ? (
        notes.length === 0 ? (
          <p className="text-sm text-text-muted">{t('notebooks.noResults')}</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label={t('notebooks.results')}>
            {notes.map((n) => (
              <li key={n.id}>
                <Link
                  to={`/notebooks/${n.id}`}
                  aria-current={n.id === selectedId ? 'page' : undefined}
                  className={cn(
                    'block rounded-inner px-3 py-2 hover:bg-surface-raised',
                    n.id === selectedId && 'bg-surface-raised',
                  )}
                >
                  <span className="block font-semibold text-text">{n.title}</span>
                  {n.snippet && (
                    <span className="mt-1 block text-sm text-text-secondary">
                      <Highlighted text={n.snippet} ranges={n.highlights} />
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )
      ) : notes.length === 0 ? (
        <p className="text-sm text-text-muted">{t('notebooks.empty')}</p>
      ) : (
        <nav aria-label={t('notebooks.foldersLabel')} className="flex flex-col gap-3">
          {folders.map((f) => (
            <section key={f.key} aria-labelledby={`folder-${f.key}`}>
              <h2
                id={`folder-${f.key}`}
                className="flex items-center gap-2 px-3 py-1 text-sm font-semibold text-text"
              >
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-[3px]"
                  style={{ backgroundColor: f.color ?? 'var(--border-control)' }}
                />
                <span className="min-w-0 flex-1 truncate">{f.name}</span>
                <span className="tabular text-xs text-text-muted">{f.notes.length}</span>
              </h2>
              <ul className="m-0 flex list-none flex-col p-0">
                {f.notes.map((n) => (
                  <li key={n.id}>
                    <Link
                      to={`/notebooks/${n.id}`}
                      aria-current={n.id === selectedId ? 'page' : undefined}
                      className={cn(
                        'flex min-h-11 items-center gap-2 rounded-inner px-3 pl-6 text-sm text-text-secondary hover:bg-surface-raised hover:text-text',
                        n.id === selectedId && 'bg-surface-raised font-semibold text-text',
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'h-1.5 w-1.5 shrink-0 rounded-full',
                          n.id === selectedId ? 'bg-action' : 'bg-border-control',
                        )}
                      />
                      <span className="truncate">{n.title}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </nav>
      )}
      {hasMore && (
        <Button variant="secondary" onClick={onLoadMore}>
          {t('notebooks.loadMore')}
        </Button>
      )}
      <p className="mt-auto text-xs text-text-muted">
        {t('notebooks.footer', {
          count: total,
          folders: folders.filter((f) => f.notes.length > 0).length,
        })}
      </p>
    </div>
  );
}

/** Trecho da busca com as partes encontradas em <mark> (texto puro, sem HTML). */
function Highlighted({
  text,
  ranges,
}: {
  text: string;
  ranges: { start: number; length: number }[];
}) {
  const parts: ReactNode[] = [];
  let last = 0;
  ranges.forEach((r, i) => {
    if (r.start > last) parts.push(text.slice(last, r.start));
    parts.push(
      <mark key={i} className="rounded-sm bg-action/25 text-text">
        {text.slice(r.start, r.start + r.length)}
      </mark>,
    );
    last = r.start + r.length;
  });
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}
