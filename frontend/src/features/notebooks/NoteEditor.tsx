import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Button, ErrorState, Icon, SelectField } from '@/components/ui';
import { errorMessage } from '@/features/auth/errorMessage';
import { saveBlob } from '@/lib/api/client';
import { notesApi, type Note } from '@/lib/api/notes';
import type { Subject } from '@/lib/api/stack';
import { cn } from '@/lib/cn';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { NoteAiPanel } from './NoteAiPanel';
import { selectionOf, type TextRange } from './noteAiLogic';
import { NoteMarkdown } from './NoteMarkdown';
import { appendTag, extractTags, insertWikiLink, wikiQueryAt, wordCount } from './noteText';
import { useDeleteNote, useTitleSuggestions } from './queries';
import { useNoteAutosave, type SaveStatus } from './useNoteAutosave';

type Mode = 'edit' | 'view';

interface NoteEditorProps {
  note: Note;
  /** Pastas possíveis (matérias); a da nota entra mesmo se for de outro semestre. */
  subjects: Subject[];
  /** Nota de destino de um [[link]] pela chave (do servidor ou da lista já carregada). */
  resolve: (key: string) => string | undefined;
  onWikiLink: (title: string, noteId: string | undefined, subjectId: string | null) => void;
  onDeleted: () => void;
  /** Onde o painel de IA aparece (coluna da direita); null = sem IA nos cadernos. */
  aiSlot?: HTMLElement | null;
}

/**
 * Editor da nota: título, pasta, tags (vivem no texto), Editar (Markdown em fonte monoespaçada,
 * com autocompletar de `[[`) e Visualizar (renderizado com segurança). Autosave com versão;
 * conflito entre abas aparece como aviso com "Recarregar" e "Manter minha versão".
 */
export function NoteEditor({
  note,
  subjects,
  resolve,
  onWikiLink,
  onDeleted,
  aiSlot,
}: NoteEditorProps) {
  const { t, i18n } = useTranslation();
  const { draft, change, status, savedAt, error, flush, reload, keepMine, savedVersion } =
    useNoteAutosave(note);
  const [selection, setSelection] = useState<TextRange | null>(null);
  const [mode, setMode] = useState<Mode>('edit');
  const [wiki, setWiki] = useState<{ start: number; query: string } | null>(null);
  const [active, setActive] = useState(0);
  const [addingTag, setAddingTag] = useState(false);
  const [tagText, setTagText] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [exportError, setExportError] = useState<unknown>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const titleId = useId();
  const bodyId = useId();
  const listId = useId();
  const remove = useDeleteNote();

  const wikiQuery = useDebouncedValue(wiki?.query ?? null, 150);
  const suggestions = useTitleSuggestions(wiki ? wikiQuery : null);
  const options = wiki ? (suggestions.data ?? []).filter((s) => s.id !== note.id) : [];
  const tags = extractTags(draft.bodyMd);
  const subjectName = subjects.find((s) => s.id === draft.subjectId)?.name;

  function onBodyChange(value: string, caret: number) {
    change({ bodyMd: value });
    const found = wikiQueryAt(value, caret);
    setWiki(found);
    setActive(0);
  }

  function choose(title: string) {
    if (!wiki || !textarea.current) return;
    const caret = textarea.current.selectionStart;
    const next = insertWikiLink(draft.bodyMd, wiki.start, caret, title);
    change({ bodyMd: next.text });
    setWiki(null);
    requestAnimationFrame(() => {
      textarea.current?.focus();
      textarea.current?.setSelectionRange(next.caret, next.caret);
    });
  }

  function onBodyKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (!wiki || options.length === 0) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => (i + step + options.length) % options.length);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      const option = options[active];
      if (option) choose(option.title);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setWiki(null);
    }
  }

  function addTag() {
    if (tagText.trim()) change({ bodyMd: appendTag(draft.bodyMd, tagText) });
    setTagText('');
    setAddingTag(false);
  }

  async function downloadMd() {
    setExportError(null);
    try {
      await flush();
      const file = await notesApi.exportOne(note.id);
      saveBlob(file.blob, file.fileName ?? `${draft.title}.md`);
    } catch (err) {
      setExportError(err);
    }
  }

  function onDelete() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    remove.mutate(note.id, { onSuccess: onDeleted });
  }

  const today = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'long' }).format(new Date());

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {/* Tela */}
      <div className="flex min-w-0 flex-col gap-4 print:hidden">
        <nav aria-label={t('notebooks.editor.breadcrumb')} className="text-sm text-text-muted">
          {subjectName ?? t('notebooks.noSubject')} /{' '}
          <span className="text-text">{draft.title || t('notebooks.untitled')}</span>
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label={t('notebooks.editor.modeLabel')} className="segmented">
            {(['edit', 'view'] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
                className="segmented-item aria-pressed:!bg-action aria-pressed:!text-action-ink"
              >
                {t(`notebooks.editor.mode.${m}`)}
              </button>
            ))}
          </div>
          <Button variant="secondary" onClick={() => window.print()}>
            {t('notebooks.editor.exportPdf')}
          </Button>
          <Button variant="secondary" onClick={() => void downloadMd()}>
            {t('notebooks.editor.exportMd')}
          </Button>
          <Button
            variant={confirmDelete ? 'danger' : 'ghost'}
            onClick={onDelete}
            disabled={remove.isPending}
            className="ml-auto"
          >
            <Icon name="trash" size={16} />
            {confirmDelete ? t('common.confirmDelete') : t('common.delete')}
          </Button>
        </div>

        {status === 'conflict' && (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-inner border border-warning/50 bg-warning/10 p-4 text-sm"
          >
            <p className="text-warning">{t('notebooks.editor.conflict')}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => void reload()}>
                {t('notebooks.editor.reload')}
              </Button>
              <Button onClick={() => void keepMine()}>{t('notebooks.editor.keepMine')}</Button>
            </div>
          </div>
        )}
        {status === 'error' && (
          <ErrorState message={errorMessage(t, error)} onRetry={() => void flush()} />
        )}
        {exportError !== null && <ErrorState message={errorMessage(t, exportError)} />}
        {remove.error && <ErrorState message={errorMessage(t, remove.error)} />}

        <label htmlFor={titleId} className="sr-only">
          {t('notebooks.editor.title')}
        </label>
        <input
          id={titleId}
          value={draft.title}
          maxLength={200}
          onChange={(e) => change({ title: e.target.value })}
          placeholder={t('notebooks.untitled')}
          className="w-full border-0 bg-transparent p-0 text-[clamp(1.75rem,4vw,2.75rem)] font-[650] leading-tight tracking-[-0.03em] text-text outline-none focus-visible:outline-2 focus-visible:outline-action"
        />

        <div className="flex flex-wrap items-center gap-2">
          <ul
            className="m-0 flex list-none flex-wrap gap-2 p-0"
            aria-label={t('notebooks.editor.tags')}
          >
            {tags.map((tag) => (
              <li
                key={tag}
                className="rounded-pill bg-surface-raised px-3 py-1 text-sm text-text-secondary"
              >
                #{tag}
              </li>
            ))}
          </ul>
          {addingTag ? (
            <input
              aria-label={t('notebooks.editor.newTag')}
              value={tagText}
              onChange={(e) => setTagText(e.target.value)}
              onBlur={addTag}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addTag();
                } else if (e.key === 'Escape') {
                  setTagText('');
                  setAddingTag(false);
                }
              }}
              maxLength={50}
              // Aparece porque a pessoa pediu para adicionar.
              ref={(el) => el?.focus()}
              className="input h-9 w-40"
            />
          ) : (
            <button
              type="button"
              onClick={() => setAddingTag(true)}
              className="min-h-9 rounded-pill border border-dashed border-border-control px-3 text-sm text-text-secondary hover:text-text"
            >
              {t('notebooks.editor.addTag')}
            </button>
          )}
          <div className="ml-auto w-48">
            <SelectField
              label={t('notebooks.editor.folder')}
              value={draft.subjectId ?? ''}
              onChange={(e) => change({ subjectId: e.target.value || null })}
            >
              <option value="">{t('notebooks.noSubject')}</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </SelectField>
          </div>
        </div>

        {mode === 'edit' ? (
          <div className="relative">
            <label htmlFor={bodyId} className="sr-only">
              {t('notebooks.editor.body')}
            </label>
            <textarea
              id={bodyId}
              ref={textarea}
              value={draft.bodyMd}
              onChange={(e) => onBodyChange(e.target.value, e.target.selectionStart)}
              onSelect={(e) =>
                setSelection(
                  selectionOf(e.currentTarget.selectionStart, e.currentTarget.selectionEnd),
                )
              }
              onKeyDown={onBodyKeyDown}
              onBlur={() => setWiki(null)}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={wiki !== null && options.length > 0}
              aria-controls={listId}
              aria-activedescendant={
                wiki && options[active] ? `${listId}-${options[active]!.id}` : undefined
              }
              spellCheck
              className="input input-area min-h-[24rem] w-full resize-y font-mono text-sm leading-relaxed"
              placeholder={t('notebooks.editor.bodyPlaceholder')}
            />
            {wiki && options.length > 0 && (
              <ul
                id={listId}
                role="listbox"
                aria-label={t('notebooks.editor.suggestions')}
                className="card absolute left-4 right-4 top-12 z-20 m-0 flex max-h-64 list-none flex-col overflow-y-auto p-1 shadow-dialog"
              >
                {options.map((o, i) => (
                  <li
                    key={o.id}
                    id={`${listId}-${o.id}`}
                    role="option"
                    aria-selected={i === active}
                    // Sem perder o foco do texto ao clicar.
                    onMouseDown={(e) => {
                      e.preventDefault();
                      choose(o.title);
                    }}
                    className={cn(
                      'flex min-h-11 cursor-pointer items-center rounded-small px-3 text-sm',
                      i === active ? 'bg-surface-raised text-text' : 'text-text-secondary',
                    )}
                  >
                    {o.title}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <NoteMarkdown
            source={draft.bodyMd}
            resolve={resolve}
            onWikiLink={(title, id) => onWikiLink(title, id, draft.subjectId)}
            className="min-h-[24rem] text-[1.0625rem]"
          />
        )}

        <p className="flex flex-wrap gap-x-3 text-xs text-text-muted">
          <span role="status" aria-live="polite">
            <StatusText status={status} savedAt={savedAt} />
          </span>
          <span>{t('notebooks.editor.words', { count: wordCount(draft.bodyMd) })}</span>
        </p>
      </div>

      {/* IA na nota (Fase 20): desenhada na coluna da direita, ligada ao texto deste editor. */}
      {aiSlot &&
        createPortal(
          <NoteAiPanel
            noteId={note.id}
            body={draft.bodyMd}
            selection={mode === 'edit' ? selection : null}
            prepare={async () => {
              await flush();
              return savedVersion();
            }}
            onApply={(next) => {
              change({ bodyMd: next });
              setSelection(null);
            }}
          />,
          aiSlot,
        )}

      {/* Impressão ("Exportar PDF"): só o texto renderizado, com cabeçalho e rodapé. */}
      <article className="note-print hidden print:block" aria-hidden="true">
        <div className="note-print-header">
          {[subjectName ?? t('notebooks.noSubject'), today].join(' · ')}
        </div>
        <h1 className="note-print-title">{draft.title}</h1>
        <NoteMarkdown source={draft.bodyMd} resolve={resolve} />
        <div className="note-print-footer">{t('notebooks.print.footer')}</div>
      </article>
    </div>
  );
}

function StatusText({ status, savedAt }: { status: SaveStatus; savedAt: number | null }) {
  const { t } = useTranslation();
  if (status === 'saving') return <>{t('notebooks.status.saving')}</>;
  if (status === 'dirty') return <>{t('notebooks.status.dirty')}</>;
  if (status === 'untitled') return <>{t('notebooks.status.untitled')}</>;
  if (status === 'error') return <>{t('notebooks.status.error')}</>;
  if (status === 'conflict') return <>{t('notebooks.status.conflict')}</>;
  return <>{savedAt ? t('notebooks.status.savedNow') : t('notebooks.status.saved')}</>;
}
