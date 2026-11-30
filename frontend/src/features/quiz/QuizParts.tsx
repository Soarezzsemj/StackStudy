import { useTranslation } from 'react-i18next';
import { Button, Chip, Icon } from '@/components/ui';
import type { QuizItem } from '@/lib/api/quiz';

/** Fonte do item (arquivo e página/slide), como na revisão do material. */
export function SourceChip({ source }: { source: NonNullable<QuizItem['source']> }) {
  const { t } = useTranslation();
  return (
    <div>
      <Chip tone="neutral" className="normal-case tracking-normal">
        {t('studyAi.step3.source', {
          name: source.materialName || t('studyAi.step3.material'),
          unit: t(`studyAi.unit.${source.kind}`),
          number: source.number,
        })}
      </Chip>
    </div>
  );
}

export function ReportButton({
  reported,
  pending,
  onReport,
}: {
  reported: boolean;
  pending: boolean;
  onReport: () => void;
}) {
  const { t } = useTranslation();
  if (reported) {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-text-secondary">
        <Icon name="flag" size={16} aria-hidden />
        {t('quiz.reported')}
      </p>
    );
  }
  return (
    <Button variant="ghost" onClick={onReport} disabled={pending}>
      <Icon name="flag" size={16} />
      {t('quiz.report')}
    </Button>
  );
}
