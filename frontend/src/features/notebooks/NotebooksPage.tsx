import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { errorMessage } from '@/features/auth/errorMessage';
import { useCurrentSubjects } from '@/features/stack/queries';
import { cn } from '@/lib/cn';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { useAiEnabled } from '@/features/ai/queries';
import { foldersOf } from './folders';
import { NoteEditor } from './NoteEditor';
import { NoteSidePanel } from './NoteSidePanel';
import { NotesSidebar } from './NotesSidebar';
import { noteKey } from './noteText';
import { useBacklinks, useCreateNote, useNote, useNotesConfig, useNotesList } from './queries';

type Tab = 'notes' | 'editor' | 'links';

/**
 * Cadernos (Fase 17): notas por matéria à esquerda, editor no centro e IA + ligações à direita.
 * Em telas estreitas as colunas viram abas. A nota aberta fica na URL (/notebooks/:noteId).
 */
export function NotebooksPage() {
  const { t } = useTranslation();
  const { noteId } = useParams();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const q = useDebouncedValue(search, 250);
  const [tab, setTab] = useState<Tab>(noteId ? 'editor' : 'notes');
  const list = useNotesList(q.trim());
  const note = useNote(noteId);
  const backlinks = useBacklinks(noteId);
  const config = useNotesConfig();
  const create = useCreateNote();
  const { subjects, list: current } = useCurrentSubjects();
  const userAi = useAiEnabled();
  // Coluna da direita onde o editor desenha o painel de IA (Fase 20).
  const [aiSlot, setAiSlot] = useState<HTMLDivElement | null>(null);
  const aiOn = userAi && (config.data?.aiEnabled ?? false);

  const notes = useMemo(() => list.data?.pages.flatMap((p) => p.items) ?? [], [list.data]);
  const allSubjects = useMemo(() => subjects.data ?? [], [subjects.data]);
  const folders = useMemo(
    () =>
      foldersOf(notes, allSubjects, new Set(current.map((s) => s.id)), t('notebooks.noSubject')),
    [notes, allSubjects, current, t],
  );
  // Pastas do editor: o semestre atual + a da nota (se for de outro).
  const folderOptions = useMemo(() => {
    const own = allSubjects.find((s) => s.id === note.data?.subjectId);
    return own && !current.some((s) => s.id === own.id) ? [...current, own] : current;
  }, [allSubjects, current, note.data?.subjectId]);

  // Destino de [[links]]: o que o servidor resolveu e os títulos da lista já carregada.
  const titleIndex = useMemo(() => {
    const map = new Map<string, string>();
    for (const n of notes) if (!map.has(noteKey(n.title))) map.set(noteKey(n.title), n.id);
    for (const l of note.data?.links ?? []) if (l.noteId) map.set(l.key, l.noteId);
    return map;
  }, [notes, note.data?.links]);

  function open(id: string) {
    navigate(`/notebooks/${id}`);
    setTab('editor');
  }

  function newNote(title = t('notebooks.untitled'), subjectId: string | null = null) {
    create.mutate({ title, bodyMd: '', subjectId }, { onSuccess: (n) => open(n.id) });
  }

  const total = list.data?.pages[0]?.totalElements ?? 0;
  const tabs: Tab[] = ['notes', 'editor', 'links'];

  return (
    <div className="notebooks-page flex min-w-0 flex-col gap-4">
      {/* Telas estreitas: abas no lugar das três colunas. */}
      <div
        role="tablist"
        aria-label={t('notebooks.tabsLabel')}
        className="segmented grid grid-cols-3 xl:hidden print:hidden"
      >
        {tabs.map((v) => (
          <button
            key={v}
            type="button"
            role="tab"
            id={`notebooks-tab-${v}`}
            aria-selected={tab === v}
            aria-controls={`notebooks-panel-${v}`}
            onClick={() => setTab(v)}
            className="segmented-item aria-selected:bg-surface-raised aria-selected:text-text"
          >
            {t(`notebooks.tabs.${v}`)}
          </button>
        ))}
      </div>

      <div className="grid min-w-0 gap-6 xl:grid-cols-[300px_minmax(0,1fr)_300px]">
        <section
          id="notebooks-panel-notes"
          aria-label={t('notebooks.tabs.notes')}
          className={cn('min-w-0 print:hidden', tab === 'notes' ? 'block' : 'hidden', 'xl:block')}
        >
          <NotesSidebar
            search={search}
            onSearch={setSearch}
            notes={notes}
            loading={list.isPending}
            error={list.isError}
            onRetry={() => void list.refetch()}
            hasMore={!!list.hasNextPage}
            onLoadMore={() => void list.fetchNextPage()}
            folders={folders}
            selectedId={noteId}
            onNew={() => newNote()}
            creating={create.isPending}
            total={total}
          />
          {create.error && <ErrorState className="mt-3" message={errorMessage(t, create.error)} />}
        </section>

        <section
          id="notebooks-panel-editor"
          aria-label={t('notebooks.tabs.editor')}
          className={cn('min-w-0', tab === 'editor' ? 'block' : 'hidden', 'xl:block print:block')}
        >
          {!noteId ? (
            <EmptyState title={t('notebooks.pickTitle')} body={t('notebooks.pickBody')} />
          ) : note.isPending ? (
            <LoadingState />
          ) : note.isError ? (
            <ErrorState message={t('notebooks.noteError')} onRetry={() => void note.refetch()} />
          ) : (
            <NoteEditor
              // Outra nota = outro editor (estado e autosave novos).
              key={note.data.id}
              note={note.data}
              subjects={folderOptions}
              resolve={(key) => titleIndex.get(key)}
              onWikiLink={(title, id, subjectId) => (id ? open(id) : newNote(title, subjectId))}
              aiSlot={aiOn ? aiSlot : null}
              onDeleted={() => {
                navigate('/notebooks');
                setTab('notes');
              }}
            />
          )}
        </section>

        <aside
          id="notebooks-panel-links"
          aria-label={t('notebooks.tabs.links')}
          className={cn('min-w-0 print:hidden', tab === 'links' ? 'block' : 'hidden', 'xl:block')}
        >
          <NoteSidePanel
            aiEnabled={aiOn}
            hasNote={!!noteId && note.isSuccess}
            aiSlotRef={setAiSlot}
            backlinks={noteId ? backlinks.data : []}
            loading={!!noteId && backlinks.isPending}
            error={backlinks.isError}
          />
        </aside>
      </div>
    </div>
  );
}
