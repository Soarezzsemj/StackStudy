import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button, Card, Icon, SelectField } from '@/components/ui';
import { useFlashcardStore } from '@/stores/flashcardStore';
import type { Deck } from '@/lib/api/flashcards';
import type { NoteItems } from '@/lib/api/noteAi';

/**
 * Itens gerados de uma nota (Fase 20): no lugar do envio de material, a origem (a nota) e o deck
 * para as cartas. A revisão, o salvamento e o questionário são os da Fase 19.
 */
export function NoteOriginCard({
  note,
  decks,
  deckId,
  onDeck,
}: {
  note: NoteItems;
  decks: Deck[];
  deckId: string;
  onDeck: (id: string) => void;
}) {
  const { t } = useTranslation();
  const openDialog = useFlashcardStore((s) => s.openDialog);
  return (
    <Card title={t('studyAi.fromNote.title')}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-text-secondary">
          {t('studyAi.fromNote.body', { title: note.fileName })}
        </p>
        <p className="text-sm text-text-secondary">
          {t('studyAi.fromNote.topics', { topics: note.topics.join(' · ') })}
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1">
            <SelectField
              label={t('studyAi.step2.deck')}
              value={deckId}
              onChange={(e) => onDeck(e.target.value)}
              hint={t('studyAi.step2.deckHint')}
            >
              <option value="">{t('studyAi.step2.noDeck')}</option>
              {decks.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </SelectField>
          </div>
          <Button variant="secondary" onClick={() => openDialog({ kind: 'deck' })}>
            <Icon name="plus" size={18} />
            {t('studyAi.step2.createDeck')}
          </Button>
        </div>
        <Link
          to={`/notebooks/${note.noteId}`}
          className="inline-flex min-h-11 items-center text-sm text-action hover:underline"
        >
          {t('studyAi.fromNote.back')}
        </Link>
      </div>
    </Card>
  );
}
