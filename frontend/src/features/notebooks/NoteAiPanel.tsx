import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Button, ErrorState, Icon, LoadingState } from '@/components/ui';
import { AiConsentPanel } from '@/features/ai/AiConsent';
import { useAiConsent } from '@/features/ai/queries';
import { errorMessage } from '@/features/auth/errorMessage';
import type { NoteItems, NoteSummary } from '@/lib/api/noteAi';
import { useTimeZone } from '@/lib/useTimeZone';
import {
  insertSnippet,
  replaceRange,
  scopeOf,
  sourceHeadings,
  summarySnippet,
  type TextRange,
} from './noteAiLogic';
import { useNoteAiConfig, useNoteItems, useNoteSummary } from './noteAiQueries';

/** Estado que a tela de revisão (/flashcards/ia) recebe quando os itens vêm de uma nota. */
export interface FromNoteState {
  fromNote: NoteItems;
}

export interface NoteAiPanelProps {
  noteId: string;
  /** Texto atual do editor (pode ter mudança ainda não salva). */
  body: string;
  /** Seleção do editor (null = nota inteira). */
  selection: TextRange | null;
  /** Salva o que falta e devolve a versão salva (null = não deu: título vazio ou conflito). */
  prepare: () => Promise<number | null>;
  /** Troca o texto da nota (só com o clique em Inserir/Substituir). */
  onApply: (nextBody: string) => void;
}

interface Proposal {
  summary: NoteSummary;
  range: TextRange | null;
  /** Texto da nota no pedido: se mudar, "Substituir" deixa de valer (o trecho mudou de lugar). */
  bodyAtRequest: string;
}

/**
 * IA no caderno (Fase 20): resumo em tópicos (proposta que a pessoa insere, substitui ou descarta),
 * flashcards e questionário da nota (revisados na tela da Fase 19). Cada ação usa 1 geração. A IA
 * nunca altera a nota sozinha. Sem consentimento: o aceite no lugar das ações.
 */
export function NoteAiPanel({ noteId, body, selection, prepare, onApply }: NoteAiPanelProps) {
  const { t } = useTranslation();
  const tz = useTimeZone();
  const navigate = useNavigate();
  const consent = useAiConsent();
  const config = useNoteAiConfig(true);
  const summary = useNoteSummary();
  const items = useNoteItems();
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [unsaved, setUnsaved] = useState(false);

  if (consent.isPending || config.isPending) return <LoadingState />;
  if (consent.isError || config.isError) {
    return (
      <ErrorState
        message={errorMessage(t, consent.error ?? config.error)}
        onRetry={() => {
          void consent.refetch();
          void config.refetch();
        }}
      />
    );
  }
  if (!consent.data.status.accepted) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-text-secondary">{t('noteAi.consentIntro')}</p>
        <AiConsentPanel />
      </div>
    );
  }

  const scope = scopeOf(body, selection, config.data.maxChars);
  const busy = summary.isPending || items.isPending;
  const disabled = busy || scope.blank || scope.tooLong;

  async function request() {
    setNotice(null);
    setUnsaved(false);
    const version = await prepare();
    if (version === null) {
      setUnsaved(true);
      return null;
    }
    return {
      version,
      ...(scope.range ? { selectionStart: scope.range.start, selectionEnd: scope.range.end } : {}),
    };
  }

  async function runSummary() {
    const req = await request();
    if (!req) return;
    const range = scope.range;
    summary.mutate(
      { noteId, body: req, tz },
      {
        onSuccess: (data) => {
          setProposal({ summary: data, range, bodyAtRequest: body });
          setConfirmReplace(false);
        },
      },
    );
  }

  async function runItems(kind: 'flashcards' | 'quiz') {
    const req = await request();
    if (!req) return;
    items.mutate(
      { kind, noteId, body: req, tz },
      {
        onSuccess: (data) => {
          const state: FromNoteState = { fromNote: data };
          navigate('/flashcards/ia', { state });
        },
      },
    );
  }

  function snippet() {
    return proposal ? summarySnippet(t('noteAi.summary.heading'), proposal.summary.points) : '';
  }

  function insert() {
    if (!proposal) return;
    const at = proposal.range && body === proposal.bodyAtRequest ? proposal.range.end : undefined;
    onApply(insertSnippet(body, snippet(), at).text);
    setProposal(null);
    setNotice(t('noteAi.summary.inserted'));
  }

  function replace() {
    if (!proposal) return;
    if (!confirmReplace) {
      setConfirmReplace(true);
      return;
    }
    onApply(replaceRange(body, proposal.range, snippet()));
    setProposal(null);
    setConfirmReplace(false);
    setNotice(t('noteAi.summary.replaced'));
  }

  function discard() {
    setProposal(null);
    setConfirmReplace(false);
    setNotice(t('noteAi.summary.discarded'));
  }

  const canReplace = !!proposal && body === proposal.bodyAtRequest;
  const error = summary.error ?? items.error;
  const cost = (n: number) => t('noteAi.cost', { count: n });

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-text-secondary" data-testid="note-ai-scope">
        {scope.range
          ? t('noteAi.scope.selection', { count: scope.length })
          : t('noteAi.scope.whole', { count: scope.length })}
      </p>
      {scope.tooLong && (
        <p role="alert" className="rounded-inner bg-warning/10 p-3 text-sm text-warning">
          {t('noteAi.tooLong', { max: config.data.maxChars, count: scope.length })}
        </p>
      )}
      {scope.blank && <p className="text-sm text-text-muted">{t('noteAi.blank')}</p>}

      <div className="flex flex-col gap-2">
        <Button variant="secondary" disabled={disabled} onClick={() => void runSummary()}>
          <Icon name="list" size={16} />
          <span className="flex-1 text-left">{t('noteAi.actions.summary')}</span>
          <span className="text-xs text-text-muted">{cost(config.data.summaryCost)}</span>
        </Button>
        <Button variant="secondary" disabled={disabled} onClick={() => void runItems('flashcards')}>
          <Icon name="flashcards" size={16} />
          <span className="flex-1 text-left">{t('noteAi.actions.flashcards')}</span>
          <span className="text-xs text-text-muted">{cost(config.data.flashcardsCost)}</span>
        </Button>
        <Button variant="secondary" disabled={disabled} onClick={() => void runItems('quiz')}>
          <Icon name="check" size={16} />
          <span className="flex-1 text-left">{t('noteAi.actions.quiz')}</span>
          <span className="text-xs text-text-muted">{cost(config.data.quizCost)}</span>
        </Button>
      </div>

      {busy && (
        <p role="status" className="text-sm text-text-secondary">
          {t('noteAi.working')}
        </p>
      )}
      {unsaved && (
        <p role="alert" className="text-sm text-warning">
          {t('noteAi.unsaved')}
        </p>
      )}
      {error !== null && <ErrorState message={errorMessage(t, error)} />}
      {notice && (
        <p role="status" className="text-sm text-text-secondary">
          {notice}
        </p>
      )}

      {proposal && (
        <section
          aria-labelledby="note-ai-proposal"
          className="card-inner flex flex-col gap-3 border border-border p-4"
        >
          <h3 id="note-ai-proposal" className="text-sm font-semibold">
            {t('noteAi.summary.title')}
          </h3>
          <p className="text-xs text-warning">{t('noteAi.mayBeWrong')}</p>
          <ul className="m-0 flex list-disc flex-col gap-2 pl-5 text-sm">
            {proposal.summary.points.map((p, i) => (
              <li key={i}>
                {p.text}
                <span className="mt-0.5 block text-xs text-text-muted">
                  {t('noteAi.summary.source', {
                    sections: sourceHeadings(p.sources, proposal.summary.sections).join(' · '),
                  })}
                </span>
              </li>
            ))}
          </ul>
          <details className="text-xs text-text-secondary">
            <summary className="min-h-11 cursor-pointer py-3">
              {t('noteAi.summary.sections', { count: proposal.summary.sections.length })}
            </summary>
            <ol className="m-0 flex flex-col gap-2 pl-5">
              {proposal.summary.sections.map((s) => (
                <li key={s.number}>
                  <span className="font-semibold text-text">{s.heading}</span>
                  {s.excerpt && <span className="block">{s.excerpt}</span>}
                </li>
              ))}
            </ol>
          </details>
          <div className="flex flex-wrap gap-2">
            <Button onClick={insert}>{t('noteAi.summary.insert')}</Button>
            <Button
              variant={confirmReplace ? 'danger' : 'secondary'}
              onClick={replace}
              disabled={!canReplace}
            >
              {confirmReplace
                ? t('noteAi.summary.confirmReplace')
                : proposal.range
                  ? t('noteAi.summary.replaceSelection')
                  : t('noteAi.summary.replaceNote')}
            </Button>
            <Button variant="ghost" onClick={discard}>
              {t('noteAi.summary.discard')}
            </Button>
          </div>
          {!canReplace && (
            <p className="text-xs text-text-muted">{t('noteAi.summary.changedSince')}</p>
          )}
        </section>
      )}
    </div>
  );
}
