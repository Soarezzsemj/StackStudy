import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { Card, EmptyState, ErrorState, LoadingState, PageTitle } from '@/components/ui';
import { AiConsentPanel } from '@/features/ai/AiConsent';
import { useAiConsent, useAiEnabled, useAiUsage } from '@/features/ai/queries';
import { errorMessage } from '@/features/auth/errorMessage';
import { FlashcardDialogHost } from '@/features/flashcards/FlashcardDialogs';
import { useDecks } from '@/features/flashcards/queries';
import { useStartAttempt } from '@/features/quizzes/queries';
import type { QuizPreset } from '@/features/quizzes/quizzesLogic';
import { ApiError } from '@/lib/api/client';
import type { AnalyzeResult, CardDraft, GenerateResult, QuestionDraft } from '@/lib/api/material';
import { useTimeZone } from '@/lib/useTimeZone';
import {
  useAddCardsToDeck,
  useAnalyzeMaterial,
  useGenerateMaterial,
  useMaterialConfig,
  useSaveQuestions,
} from './queries';
import type { FromNoteState } from '@/features/notebooks/NoteAiPanel';
import { NoteOriginCard } from './StudyAiNoteOrigin';
import { ReviewStep } from './StudyAiReview';
import { OptionsStep, UploadStep, UsageMeter } from './StudyAiSteps';
import {
  cardsToSave,
  questionsToSave,
  selectAll,
  selectedItems,
  type GenerateChoice,
  type Selectable,
} from './studyAiLogic';

const DEFAULT_CHOICE: GenerateChoice = {
  flashcards: true,
  flashcardCount: 10,
  questions: true,
  questionCount: 5,
  difficulty: 'MEDIUM',
};

/**
 * "Estudo com IA" (Fase 19): 1. enviar material, 2. o que gerar (deck, tipos, dificuldade,
 * tópicos), 3. revisar e salvar. O arquivo fica só na memória da aba (para a etapa B) e nunca é
 * guardado no servidor.
 */
export function StudyAiPage() {
  const { t } = useTranslation();
  const aiEnabled = useAiEnabled();
  const consent = useAiConsent();
  const config = useMaterialConfig();
  const usage = useAiUsage();

  if (!aiEnabled) {
    return (
      <>
        <Header />
        <EmptyState title={t('studyAi.unavailableTitle')} body={t('studyAi.unavailableBody')} />
      </>
    );
  }
  if (consent.isPending || config.isPending) {
    return (
      <>
        <Header />
        <LoadingState />
      </>
    );
  }
  if (config.isError || consent.isError) {
    return (
      <>
        <Header />
        <ErrorState
          message={errorMessage(t, config.error ?? consent.error)}
          onRetry={() => {
            void config.refetch();
            void consent.refetch();
          }}
        />
      </>
    );
  }
  if (!consent.data.status.accepted) {
    return (
      <>
        <Header usage={usage.data} />
        <Card title={t('studyAi.consentTitle')} className="max-w-3xl">
          <AiConsentPanel />
        </Card>
      </>
    );
  }
  return <StudyAiFlow config={config.data} usage={usage.data} />;
}

function Header({ usage }: { usage?: Parameters<typeof UsageMeter>[0]['usage'] }) {
  const { t } = useTranslation();
  return (
    <PageTitle
      eyebrow={t('studyAi.eyebrow')}
      title={t('studyAi.title')}
      description={t('studyAi.description')}
      actions={usage ? <UsageMeter usage={usage} /> : undefined}
    />
  );
}

function StudyAiFlow({
  config,
  usage,
}: {
  config: NonNullable<ReturnType<typeof useMaterialConfig>['data']>;
  usage: ReturnType<typeof useAiUsage>['data'];
}) {
  const { t } = useTranslation();
  const tz = useTimeZone();
  const navigate = useNavigate();
  const decks = useDecks();
  const analyze = useAnalyzeMaterial();
  const generate = useGenerateMaterial();
  const addCards = useAddCardsToDeck();
  const saveQuestions = useSaveQuestions();
  const startQuiz = useStartAttempt();
  // Fase 20: flashcards ou questões gerados de uma nota chegam prontos para revisar.
  const location = useLocation();
  const fromNote = (location.state as Partial<FromNoteState> | null)?.fromNote;
  // Fase 27: "Novo questionário › com IA" chega com matéria, quantidade e dificuldade escolhidas.
  const preset = (location.state as { quizPreset?: QuizPreset } | null)?.quizPreset;

  const [file, setFile] = useState<File | null>(null);
  const [analysis, setAnalysis] = useState<AnalyzeResult | null>(null);
  const [topics, setTopics] = useState<string[]>([]);
  const [choice, setChoice] = useState<GenerateChoice>(() =>
    preset
      ? {
          ...DEFAULT_CHOICE,
          flashcards: false,
          questions: true,
          questionCount: preset.count,
          difficulty: preset.difficulty,
        }
      : DEFAULT_CHOICE,
  );
  const [deckId, setDeckId] = useState('');
  const [result, setResult] = useState<GenerateResult | null>(fromNote ?? null);
  const [cards, setCards] = useState<Selectable<CardDraft>[]>(() =>
    fromNote ? selectAll(fromNote.flashcards) : [],
  );
  const [questions, setQuestions] = useState<Selectable<QuestionDraft>[]>(() =>
    fromNote ? selectAll(fromNote.questions) : [],
  );
  // Questões salvas: o questionário que elas formam (Fase 27).
  const [savedQuiz, setSavedQuiz] = useState<{ quizId: string | null } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const deck = useMemo(() => decks.data?.find((d) => d.id === deckId), [decks.data, deckId]);

  function reset(next: File | null) {
    setFile(next);
    setAnalysis(null);
    setTopics([]);
    setResult(null);
    setCards([]);
    setQuestions([]);
    setSavedQuiz(null);
    setNotice(null);
    analyze.reset();
    generate.reset();
  }

  function read() {
    if (!file) return;
    setNotice(null);
    analyze.mutate(
      { file, tz },
      {
        onSuccess: (data) => {
          setAnalysis(data);
          setTopics(data.topics);
        },
      },
    );
  }

  function runGenerate() {
    if (!file || !analysis) return;
    setNotice(null);
    generate.mutate(
      {
        file,
        params: {
          ticket: analysis.ticket,
          topics,
          flashcards: choice.flashcards ? choice.flashcardCount : 0,
          questions: choice.questions ? choice.questionCount : 0,
          difficulty: choice.difficulty,
          tz,
        },
      },
      {
        onSuccess: (data) => {
          setResult(data);
          setCards(selectAll(data.flashcards));
          setQuestions(selectAll(data.questions));
          setSavedQuiz(null);
          // O ticket vale uma vez: outra geração precisa de nova leitura.
          setAnalysis((a) => (a ? { ...a, ticket: '' } : a));
        },
      },
    );
  }

  const sourceLine = (number: number) =>
    t('studyAi.step3.source', {
      name: result?.fileName || t('studyAi.step3.material'),
      unit: t(`studyAi.unit.${result?.sourceKind ?? 'PAGE'}`),
      number,
    });

  function addToDeck() {
    const chosen = selectedItems(cards);
    if (!deckId || chosen.length === 0) return;
    addCards.mutate(
      { deckId, cards: cardsToSave(chosen, (c) => sourceLine(c.source)) },
      {
        onSuccess: (r) => {
          setNotice(t('studyAi.step3.cardsAdded', { count: r.created }));
          setCards((list) => list.map((s) => ({ ...s, selected: false })));
        },
      },
    );
  }

  async function persistQuestions(): Promise<string | null> {
    if (savedQuiz) return savedQuiz.quizId;
    const chosen = selectedItems(questions);
    const saved = await saveQuestions.mutateAsync({
      questions: questionsToSave(chosen, result?.sourceKind ?? 'PAGE'),
      materialName: result?.fileName || undefined,
      subjectId: fromNote?.subjectId ?? preset?.subjectId ?? deck?.subjectId,
    });
    const quizId = saved[0]?.quizId ?? null;
    setSavedQuiz({ quizId });
    return quizId;
  }

  function onSaveQuestions() {
    persistQuestions().then(
      () => setNotice(t('studyAi.step3.saved')),
      () => undefined,
    );
  }

  function onStartQuiz() {
    persistQuestions().then(
      (quizId) => {
        if (!quizId) return;
        startQuiz.mutate(quizId, {
          onSuccess: (attempt) => navigate(`/quizzes/${quizId}/play?attempt=${attempt.id}`),
        });
      },
      () => undefined,
    );
  }

  const ticketExpired =
    generate.error instanceof ApiError && generate.error.code === 'MATERIAL_TICKET_INVALID';
  const actionError = addCards.error ?? saveQuestions.error ?? startQuiz.error;

  return (
    <>
      <Header usage={usage} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          {fromNote ? (
            <NoteOriginCard
              note={fromNote}
              decks={decks.data ?? []}
              deckId={deckId}
              onDeck={setDeckId}
            />
          ) : (
            <>
              <UploadStep
                config={config}
                usage={usage}
                file={file}
                analysis={analysis}
                reading={analyze.isPending}
                error={analyze.error}
                onFile={reset}
                onRead={read}
              />
              <OptionsStep
                config={config}
                cost={config.cost}
                usage={usage}
                analysis={analysis}
                decks={decks.data ?? []}
                deckId={deckId}
                onDeck={setDeckId}
                choice={choice}
                onChoice={setChoice}
                topics={topics}
                onTopics={setTopics}
                generating={generate.isPending}
                error={generate.error}
                ticketExpired={ticketExpired}
                onGenerate={runGenerate}
                onReadAgain={() => {
                  generate.reset();
                  read();
                }}
              />
            </>
          )}
        </div>
        <ReviewStep
          result={result}
          cards={cards}
          onCards={setCards}
          questions={questions}
          onQuestions={(next) => {
            setQuestions(next);
            setSavedQuiz(null);
          }}
          sourceLine={sourceLine}
          hasDeck={!!deckId}
          busy={addCards.isPending || saveQuestions.isPending || startQuiz.isPending}
          saved={savedQuiz !== null}
          notice={notice}
          error={actionError}
          onAddCards={addToDeck}
          onSaveQuestions={onSaveQuestions}
          onStartQuiz={onStartQuiz}
        />
      </div>
      <FlashcardDialogHost />
    </>
  );
}
