import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Button,
  buttonClass,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  PageTitle,
  ProgressBar,
} from '@/components/ui';
import { LEGAL_DOCUMENTS } from '@/content/legal/documents';
import { errorMessage } from '@/features/auth/errorMessage';
import type { BillingInterval, Catalog, PlanId, Subscription } from '@/lib/api/billing';
import { useAuthStore } from '@/stores/authStore';
import { formatBytes, formatMoney, priceOf, usagePercent } from './billingLogic';
import { IntervalToggle, PlanCards, PlansFaq } from './PlanCards';
import { useCatalog, useCheckout, useSubscription } from './queries';

const PAID: PlanId[] = ['STUDENT', 'PRO'];

/**
 * "Planos" dentro do app (Fase 22, mockup `planos.png`): seu plano e uso, os três cartões, o
 * resumo com o aceite e "Continuar para o pagamento" (Checkout do Stripe), e as perguntas.
 */
export function PlansPage() {
  const { t } = useTranslation();
  const catalog = useCatalog();
  const sub = useSubscription();

  return (
    <>
      <PageTitle
        eyebrow={t('billing.eyebrow')}
        title={t('billing.title')}
        description={t('billing.description')}
      />
      {catalog.isPending || sub.isPending ? (
        <LoadingState />
      ) : catalog.isError || sub.isError ? (
        <ErrorState
          message={errorMessage(t, catalog.error ?? sub.error)}
          onRetry={() => {
            void catalog.refetch();
            void sub.refetch();
          }}
        />
      ) : (
        <PlansContent catalog={catalog.data} sub={sub.data} />
      )}
    </>
  );
}

function PlansContent({ catalog, sub }: { catalog: Catalog; sub: Subscription }) {
  const { t, i18n } = useTranslation();
  const [params] = useSearchParams();
  const wanted = params.get('plano');
  const [interval, setPeriod] = useState<BillingInterval>('MONTH');
  const [selected, setSelected] = useState<PlanId>(
    wanted === 'PRO' || wanted === 'STUDENT' ? wanted : 'STUDENT',
  );
  const subscribed = sub.state !== 'FREE';

  return (
    <div className="flex flex-col gap-6">
      {params.get('checkout') === 'cancelled' && (
        <p role="status" className="rounded-inner bg-warning/10 px-4 py-3 text-sm text-warning">
          {t('billing.checkoutCancelled')}
        </p>
      )}
      <section
        aria-label={t('billing.yourPlan')}
        className="card flex flex-wrap items-center gap-6 p-5"
      >
        <div>
          <p className="label text-text-muted">{t('billing.yourPlan')}</p>
          <p className="card-title">{t(`billing.plan.${sub.plan}`)}</p>
        </div>
        <UsageBar
          label={t('billing.usage.ai')}
          value={t('billing.usage.of', { used: sub.usage.aiUsed, limit: sub.usage.aiLimit })}
          percent={usagePercent(sub.usage.aiUsed, sub.usage.aiLimit)}
        />
        <UsageBar
          label={t('billing.usage.storage')}
          value={t('billing.usage.of', {
            used: formatBytes(sub.usage.storageUsed),
            limit: formatBytes(sub.usage.storageLimit),
          })}
          percent={usagePercent(sub.usage.storageUsed, sub.usage.storageLimit)}
        />
        <Link
          to="/plano/assinatura"
          className="link-target text-sm font-semibold text-action hover:underline"
        >
          {t('billing.manageLink')}
        </Link>
      </section>

      <div className="flex justify-end">
        <IntervalToggle catalog={catalog} value={interval} onChange={setPeriod} />
      </div>

      <PlanCards
        catalog={catalog}
        interval={interval}
        highlight={selected}
        action={(card) =>
          card.plan === sub.plan ? (
            <span className={buttonClass('secondary', 'w-full opacity-70')} aria-disabled="true">
              {t('billing.currentPlan')}
            </span>
          ) : card.plan === 'FREE' ? null : subscribed ? (
            <Link to="/plano/assinatura" className={buttonClass('secondary', 'w-full')}>
              {t('billing.changeHere')}
            </Link>
          ) : (
            <Button
              variant={selected === card.plan ? 'primary' : 'secondary'}
              className="w-full"
              aria-pressed={selected === card.plan}
              onClick={() => setSelected(card.plan)}
            >
              {selected === card.plan
                ? t('billing.selected')
                : t('billing.choose', { plan: t(`billing.plan.${card.plan}`) })}
            </Button>
          )
        }
      />

      {!subscribed && PAID.includes(selected) && (
        <CheckoutSummary
          catalog={catalog}
          plan={selected}
          interval={interval}
          locale={i18n.language}
        />
      )}
      <PlansFaq />
      {catalog.provisional && <p className="text-xs text-text-muted">{t('billing.provisional')}</p>}
    </div>
  );
}

function UsageBar({ label, value, percent }: { label: string; value: string; percent: number }) {
  return (
    <div className="min-w-[200px] flex-1">
      <p className="flex justify-between text-sm">
        <span>{label}</span>
        <span className="tabular text-text-secondary">{value}</span>
      </p>
      <ProgressBar value={percent} label={`${label}: ${value}`} />
    </div>
  );
}

/** Resumo e "Continuar para o pagamento": aceite obrigatório; o cartão só na página do Stripe. */
function CheckoutSummary({
  catalog,
  plan,
  interval,
  locale,
}: {
  catalog: Catalog;
  plan: PlanId;
  interval: BillingInterval;
  locale: string;
}) {
  const { t } = useTranslation();
  const [accepted, setAccepted] = useState(false);
  const [tried, setTried] = useState(false);
  const checkout = useCheckout();
  const card = catalog.plans.find((p) => p.plan === plan)!;
  const price = formatMoney(priceOf(card, interval), catalog.currency, locale);

  return (
    <Card
      variant="hero"
      title={t('billing.summary.title', { plan: t(`billing.plan.${plan}`) })}
      actions={
        <span className="text-sm text-text-secondary">{t(`billing.cycle.${interval}`)}</span>
      }
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <dl className="m-0 flex flex-col gap-2 text-sm">
          <div className="flex justify-between">
            <dt>{t('billing.summary.plan', { plan: t(`billing.plan.${plan}`) })}</dt>
            <dd className="tabular">{price}</dd>
          </div>
          <div className="flex justify-between">
            <dt>{t('billing.summary.renewal')}</dt>
            <dd>{t(`billing.summary.renewsEvery.${interval}`)}</dd>
          </div>
          <div className="flex justify-between border-t border-border pt-2 font-semibold">
            <dt>{t('billing.summary.today')}</dt>
            <dd className="tabular text-action">{price}</dd>
          </div>
        </dl>
        <div className="flex flex-col gap-3 text-sm text-text-secondary">
          <p>{t('billing.summary.cancelAnytime')}</p>
          <p>{catalog.withdrawalText}</p>
          <label className="flex min-h-11 cursor-pointer items-start gap-3 text-text">
            <input
              type="checkbox"
              checked={accepted}
              onChange={(e) => setAccepted(e.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--action)]"
              aria-invalid={tried && !accepted ? true : undefined}
            />
            <span>
              <Trans
                i18nKey="billing.summary.terms"
                components={{
                  terms: (
                    <Link
                      to={LEGAL_DOCUMENTS.terms.path}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-action underline"
                    />
                  ),
                  privacy: (
                    <Link
                      to={LEGAL_DOCUMENTS.privacy.path}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-action underline"
                    />
                  ),
                }}
              />
            </span>
          </label>
          {tried && !accepted && (
            <p role="alert" className="text-danger">
              {t('billing.summary.acceptRequired')}
            </p>
          )}
        </div>
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-4">
        {catalog.billingAvailable ? (
          <Button
            className="btn-lg"
            disabled={checkout.isPending}
            onClick={() => {
              setTried(true);
              if (accepted) checkout.mutate({ plan, interval });
            }}
          >
            {checkout.isPending ? t('billing.redirecting') : t('billing.summary.pay')}
          </Button>
        ) : (
          <EmptyState title={t('billing.soonTitle')} body={t('billing.soonBody')} />
        )}
        <p className="text-xs text-text-muted">{t('billing.summary.stripeNote')}</p>
      </div>
      {checkout.error && <ErrorState className="mt-4" message={errorMessage(t, checkout.error)} />}
    </Card>
  );
}

/**
 * "Planos" pública (sem login): cartões, comparação e perguntas. Escolher leva ao cadastro (ou,
 * logado, aos planos do app).
 */
export function PublicPlansPage() {
  const { t } = useTranslation();
  const catalog = useCatalog();
  const authenticated = useAuthStore((s) => s.status === 'authenticated');
  const [interval, setPeriod] = useState<BillingInterval>('MONTH');

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10">
      <PageTitle
        eyebrow={t('billing.eyebrow')}
        title={t('billing.title')}
        description={t('billing.description')}
      />
      {catalog.isPending ? (
        <LoadingState />
      ) : catalog.isError ? (
        <ErrorState
          message={errorMessage(t, catalog.error)}
          onRetry={() => void catalog.refetch()}
        />
      ) : (
        <>
          <div className="flex justify-end">
            <IntervalToggle catalog={catalog.data} value={interval} onChange={setPeriod} />
          </div>
          <PlanCards
            catalog={catalog.data}
            interval={interval}
            action={(card) => (
              <Link
                to={
                  authenticated
                    ? `/plano?plano=${card.plan}`
                    : `/signup${card.plan === 'FREE' ? '' : `?plano=${card.plan}`}`
                }
                className={buttonClass(card.plan === 'STUDENT' ? 'primary' : 'secondary', 'w-full')}
              >
                {card.plan === 'FREE'
                  ? t('billing.startFree')
                  : t('billing.choose', { plan: t(`billing.plan.${card.plan}`) })}
              </Link>
            )}
          />
          {!catalog.data.billingAvailable && (
            <p className="text-sm text-text-secondary">{t('billing.soonBody')}</p>
          )}
          <PlansFaq />
          {catalog.data.provisional && (
            <p className="text-xs text-text-muted">{t('billing.provisional')}</p>
          )}
        </>
      )}
    </div>
  );
}
