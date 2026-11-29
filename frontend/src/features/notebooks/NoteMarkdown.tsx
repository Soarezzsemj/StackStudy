import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/cn';
import { parseNote, type Inline } from './noteMarkdownParse';

interface NoteMarkdownProps {
  source: string;
  /** Nota de destino de um [[link]] pela chave (sem acentos); undefined = ainda não existe. */
  resolve?: (key: string) => string | undefined;
  /** Clique num [[link]]: abre a nota ou cria uma com esse título. */
  onWikiLink?: (title: string, noteId: string | undefined) => void;
  className?: string;
}

/**
 * Desenha o Markdown da nota só com elementos React (sem HTML cru): ver noteMarkdown.ts para o que
 * é aceito. Links externos abrem em outra aba sem passar a página de origem; imagens por URL não
 * são carregadas.
 */
export function NoteMarkdown({ source, resolve, onWikiLink, className }: NoteMarkdownProps) {
  const { t } = useTranslation();
  const blocks = useMemo(() => parseNote(source), [source]);
  const inlines = (items: Inline[]) => (
    <Inlines items={items} resolve={resolve} onWikiLink={onWikiLink} />
  );

  return (
    <div className={cn('note-body flex flex-col gap-4 break-words leading-relaxed', className)}>
      {blocks.map((b, i) => {
        switch (b.type) {
          case 'pre':
            return (
              <pre
                key={i}
                className="overflow-x-auto rounded-inner border border-border bg-surface-raised p-4 text-sm"
              >
                <code>{b.text}</code>
              </pre>
            );
          case 'h': {
            // O título da nota é o h1 da tela: # vira h2, ## vira h3, ### vira h4.
            const Tag = (['h2', 'h3', 'h4'] as const)[b.level - 1]!;
            return (
              <Tag
                key={i}
                className={cn(
                  'font-[650] tracking-[-0.02em] text-text',
                  b.level === 1 ? 'mt-2 text-2xl' : b.level === 2 ? 'text-xl' : 'text-lg',
                )}
              >
                {inlines(b.children)}
              </Tag>
            );
          }
          case 'ul':
            return (
              <ul key={i} className="m-0 flex list-disc flex-col gap-1 pl-6">
                {b.items.map((item, j) => (
                  <li key={j} className={cn(item.checked !== null && '-ml-6 list-none')}>
                    {item.checked !== null && (
                      <input
                        type="checkbox"
                        checked={item.checked}
                        readOnly
                        disabled
                        className="mr-2 align-[-2px]"
                        aria-label={t(
                          item.checked ? 'notebooks.render.taskDone' : 'notebooks.render.taskOpen',
                        )}
                      />
                    )}
                    {inlines(item.children)}
                  </li>
                ))}
              </ul>
            );
          case 'ol':
            return (
              <ol key={i} className="m-0 flex list-decimal flex-col gap-1 pl-6">
                {b.items.map((item, j) => (
                  <li key={j}>{inlines(item)}</li>
                ))}
              </ol>
            );
          case 'quote':
            return (
              <blockquote
                key={i}
                className="m-0 rounded-inner border-l-[3px] border-warning bg-warning/10 px-4 py-3 text-warning"
              >
                {inlines(b.children)}
              </blockquote>
            );
          case 'hr':
            return <hr key={i} className="border-border" />;
          default:
            return <p key={i}>{inlines(b.children)}</p>;
        }
      })}
    </div>
  );
}

function Inlines({
  items,
  resolve,
  onWikiLink,
}: {
  items: Inline[];
  resolve?: (key: string) => string | undefined;
  onWikiLink?: (title: string, noteId: string | undefined) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      {items.map((item, i) => {
        switch (item.type) {
          case 'br':
            return <br key={i} />;
          case 'strong':
            return (
              <strong key={i}>
                <Inlines items={item.children} resolve={resolve} onWikiLink={onWikiLink} />
              </strong>
            );
          case 'em':
            return (
              <em key={i}>
                <Inlines items={item.children} resolve={resolve} onWikiLink={onWikiLink} />
              </em>
            );
          case 'del':
            return (
              <del key={i}>
                <Inlines items={item.children} resolve={resolve} onWikiLink={onWikiLink} />
              </del>
            );
          case 'code':
            return (
              <code key={i} className="rounded bg-surface-raised px-1.5 py-0.5 text-[0.9em]">
                {item.text}
              </code>
            );
          case 'link':
            return (
              <a
                key={i}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="text-action underline underline-offset-2"
              >
                <Inlines items={item.children} resolve={resolve} onWikiLink={onWikiLink} />
              </a>
            );
          case 'image':
            // Não carrega a imagem: buscar a URL revelaria o endereço de quem lê.
            return (
              <span
                key={i}
                className="note-image-blocked inline-flex items-center gap-1 rounded-small border border-dashed border-border-control px-2 py-0.5 text-sm text-text-secondary"
                title={t('notebooks.render.imageBlockedHint')}
              >
                {t('notebooks.render.imageBlocked', {
                  alt: item.alt || t('notebooks.render.imageNoAlt'),
                })}
              </span>
            );
          case 'wiki': {
            const noteId = resolve?.(item.key);
            return (
              <button
                key={i}
                type="button"
                data-wikilink={item.key}
                data-resolved={noteId ? 'true' : 'false'}
                onClick={() => onWikiLink?.(item.title, noteId)}
                aria-label={
                  noteId
                    ? t('notebooks.render.openLink', { title: item.title })
                    : t('notebooks.render.createLink', { title: item.title })
                }
                className={cn(
                  'note-wikilink inline cursor-pointer rounded-sm text-action underline decoration-1 underline-offset-4',
                  noteId ? 'decoration-solid' : 'decoration-dashed opacity-80',
                )}
              >
                {item.label}
              </button>
            );
          }
          case 'tag':
            return (
              <span
                key={i}
                className="note-tag rounded-pill bg-surface-raised px-2 py-0.5 text-sm text-text-secondary"
              >
                #{item.tag}
              </span>
            );
          default:
            return <span key={i}>{item.text}</span>;
        }
      })}
    </>
  );
}
