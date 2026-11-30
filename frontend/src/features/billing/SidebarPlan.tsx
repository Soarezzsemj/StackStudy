import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Icon } from '@/components/ui';
import { useSubscription } from './queries';

/** "Plano Grátis · Ver planos" na barra lateral (Fase 22). Sem dados (erro/carregando), nada. */
export function SidebarPlan({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useTranslation();
  const sub = useSubscription();
  if (!sub.data) return null;
  const free = sub.data.plan === 'FREE';
  return (
    <Link
      to={free ? '/plano' : '/plano/assinatura'}
      onClick={onNavigate}
      className="flex min-h-11 items-center gap-2 rounded-pill px-3 text-xs font-semibold text-text-secondary hover:bg-surface"
    >
      <Icon name="star" size={16} />
      <span>
        {t('billing.sidebar', { plan: t(`billing.plan.${sub.data.plan}`) })}
        <span className="text-action">
          {' · '}
          {free ? t('billing.seePlans') : t('billing.manageShort')}
        </span>
      </span>
    </Link>
  );
}
