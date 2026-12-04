import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Button, Card } from '@/components/ui';
import { useTourStore } from '@/stores/tourStore';

/** Perfil › Ajuda: refazer o tour guiado (Fase 28). */
export function HelpSection() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const request = useTourStore((s) => s.request);
  return (
    <Card id="ajuda" title={t('profile.help.title')} aria-label={t('profile.help.title')}>
      <p className="mb-4 text-sm text-text-secondary">{t('profile.help.hint')}</p>
      <Button
        variant="secondary"
        onClick={() => {
          request();
          navigate('/');
        }}
      >
        {t('profile.help.redo')}
      </Button>
    </Card>
  );
}
