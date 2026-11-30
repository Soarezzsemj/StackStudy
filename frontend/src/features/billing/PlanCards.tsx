import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '@/components/ui';
import type { BillingInterval, Catalog, PlanCard, PlanId } from '@/lib/api/billing';
import { cn } from '@/lib/cn';
import { bestSavings, featuresOf, formatMoney, priceOf } from './billingLogic';

/** Mensal | Anual (economia), com `aria-pressed`. */
export function IntervalToggle({
  catalog,
  value,
  onChange,
}: {
  catalog: Catalog;
  value: BillingInterval;
  onChange: (v: BillingInterval) => void;
}) {
  const { t } = useTranslation();
  const savings = bestSavings(catalog.plans);
  return (
    <div role="group" aria-label={t('billing.interval.label')} className="segmented">
      {(['MONTH', 'YEAR'] as const).map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className="segmented-item aria-pressed:!bg-action aria-pressed:!text-action-ink"
        >
          {v === 'YEAR' && savings > 0
            ? t('billing.interval.yearSave', { percent: savings })
            : t(`billing.interval.${v}`)}
        </button>
      ))}
    </div>
  );
}

/**
 * Três cartões (Grátis, Estudante, Pro), com o "Mais escolhido" no Estudante. A ação de cada
 * cartão vem de quem usa (página pública ou do app).
 */
export function PlanCards({
  catalog,
  interval,
  highlight = 'STUDENT',
  action,
}: {
  catalog: Catalog;
  interval: BillingInterval;
  highlight?: PlanId;
  action: (card: PlanCard) => ReactNode;
}) {
  const { t, i18n } = useTranslation();
  return (
    <ul className="m-0 grid list-none gap-4 p-0 lg:grid-cols-3" aria-label={t('billing.cards')}>
      {catalog.plans.map((card) => {
        const price = priceOf(card, interval);
        const featured = card.plan === highlight;
        return (
          <li
            key={card.plan}
            aria-labelledby={`plan-${card.plan}`}
            className={cn('card relative flex flex-col gap-4 p-6', featured && 'border-action')}
          >
            {featured && (
              <span className="absolute -top-3 left-6 rounded-pill bg-action px-3 py-0.5 text-xs font-bold uppercase tracking-wide text-action-ink">
                {t('billing.mostChosen')}
              </span>
            )}
            <div>
              <h2 id={`plan-${card.plan}`} className="card-title">
                {t(`billing.plan.${card.plan}`)}
              </h2>
              <p className="text-sm text-text-secondary">{t(`billing.tagline.${card.plan}`)}</p>
            </div>
            <p className="flex items-baseline gap-2">
              <span className="tabular text-4xl font-bold">
                {formatMoney(price, catalog.currency, i18n.language)}
              </span>
              <span className="text-sm text-text-secondary">
                {card.plan === 'FREE' ? t('billing.forever') : t(`billing.per.${interval}`)}
              </span>
            </p>
            <div>{action(card)}</div>
            <ul className="m-0 flex list-none flex-col gap-2 border-t border-border p-0 pt-4 text-sm">
              {card.plan !== 'FREE' && (
                <li className="flex gap-2">
                  <Icon name="check" size={16} className="mt-0.5 shrink-0 text-action" />
                  {t(
                    card.plan === 'STUDENT'
                      ? 'billing.feature.allFree'
                      : 'billing.feature.allStudent',
                  )}
                </li>
              )}
              {featuresOf(card).map((f) => (
                <li key={f.key} className="flex gap-2">
                  <Icon name="check" size={16} className="mt-0.5 shrink-0 text-action" />
                  {t(`billing.feature.${f.key}`, f.values)}
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}

/** Perguntas frequentes (mesmas na página pública e no app). */
export function PlansFaq() {
  const { t } = useTranslation();
  const keys = ['cancel', 'export', 'limit', 'payment'] as const;
  return (
    <section aria-labelledby="faq-title" className="flex flex-col gap-4">
      <h2 id="faq-title" className="card-title">
        {t('billing.faq.title')}
      </h2>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {keys.map((k) => (
          <div key={k} className="card p-5">
            <h3 className="font-semibold">{t(`billing.faq.${k}.q`)}</h3>
            <p className="mt-2 text-sm text-text-secondary">{t(`billing.faq.${k}.a`)}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
