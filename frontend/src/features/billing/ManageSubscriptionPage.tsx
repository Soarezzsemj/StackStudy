import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Button,
  buttonClass,
  Card,
  Chip,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  PageTitle,
  ProgressBar,
} from '@/components/ui';
import { errorMessage } from '@/features/auth/errorMessage';
import type { BillingInterval, Catalog, PlanId, Subscription } from '@/lib/api/billing';
import {
  formatBytes,
  formatDate,
  formatMoney,
  hasReadOnlyOnFree,
  isImmediate,
  priceOf,
  signature,
  usagePercent,
} from './billingLogic';
import {
  useCancelSubscription,
  useCatalog,
  useChangePlan,
  usePortal,
  useResumeSubscription,
  useSubscription,
} from './queries';

/** Quanto esperar o webhook antes de dizer "ainda processando" (tentativas × 3 s). */
const POLL_MS = 3000;
const MAX_POLLS = 20;

/**
 * "Minha assinatura" (Fase 22, mockup `gerenciar-assinatura.png`): plano, valor, próxima cobrança,
 * uso do mês, estados (ativo, cancelamento agendado, pagamento pendente, Grátis) e ações. Cada
 * ação só pede ao Stripe: a tela mostra "processando" até o webhook confirmar.
 */
export function ManageSubscriptionPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const fromCheckout = params.get('checkout') === 'success';
  const [waiting, setWaiting] = useState<string | null>(fromCheckout ? 'checkout' : null);
  const [polls, setPolls] = useState(0);
  const sub = useSubscription(waiting && polls < MAX_POLLS ? POLL_MS : false);
  const catalog = useCatalog();
  const baseline = useRef<string | null>(null);

  // Conta as tentativas e para quando o webhook mudou a assinatura.
  useEffect(() => {
    if (!waiting || !sub.data) return;
    const now = signature(sub.data);
    if (baseline.current === null) baseline.current = waiting === 'checkout' ? '' : now;
    const done = waiting === 'checkout' ? sub.data.plan !== 'FREE' : now !== baseline.current;
    if (done) {
      setWaiting(null);
      baseline.current = null;
      setPolls(0);
    } else {
      setPolls((p) => p + 1);
    }
  }, [sub.dataUpdatedAt, waiting]); // eslint-disable-line react-hooks/exhaustive-deps

  function startWaiting() {
    baseline.current = sub.data ? signature(sub.data) : null;
    setPolls(0);
    setWaiting('action');
  }

  return (
    <>
      <PageTitle
        eyebrow={t('billing.eyebrow')}
        title={t('billing.manage.title')}
        actions={
          <Link to="/plano" className={buttonClass('secondary')}>
            {t('billing.manage.allPlans')}
          </Link>
        }
      />
      {waiting && (
        <p
          role="status"
          className="mb-4 rounded-inner border border-border bg-surface-raised px-4 py-3 text-sm"
        >
          {polls >= MAX_POLLS
            ? t('billing.processingSlow')
            : waiting === 'checkout'
              ? t('billing.processingCheckout')
              : t('billing.processing')}
        </p>
      )}
      {sub.isPending || catalog.isPending ? (
        <LoadingState />
      ) : sub.isError || catalog.isError ? (
        <ErrorState
          message={errorMessage(t, sub.error ?? catalog.error)}
          onRetry={() => {
            void sub.refetch();
            void catalog.refetch();
          }}
        />
      ) : (
        <ManageContent sub={sub.data} catalog={catalog.data} onAction={startWaiting} />
      )}
    </>
  );
}

function ManageContent({
  sub,
  catalog,
  onAction,
}: {
  sub: Subscription;
  catalog: Catalog;
  onAction: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [dialog, setDialog] = useState<'change' | 'cancel' | null>(null);
  const portal = usePortal();
  const resume = useResumeSubscription();
  const paid = sub.state !== 'FREE';
  const price = formatMoney(sub.priceCents, sub.currency, lang);
  const end = formatDate(sub.currentPeriodEnd, lang);

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Card className="flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="label text-text-muted">{t('billing.manage.current')}</p>
            <p className="flex items-center gap-3">
              <span className="text-3xl font-bold">{t(`billing.plan.${sub.plan}`)}</span>
              <Chip
                tone={
                  sub.state === 'ACTIVE' ? 'action' : sub.state === 'FREE' ? 'neutral' : 'warning'
                }
              >
                {t(`billing.state.${sub.state}`)}
              </Chip>
            </p>
          </div>
          {paid && sub.interval && (
            <p className="text-right">
              <span className="tabular block text-3xl font-bold">{price}</span>
              <span className="text-sm text-text-secondary">
                {t(`billing.per.${sub.interval}`)}
              </span>
            </p>
          )}
        </div>

        {sub.state === 'CANCELING' && (
          <p role="status" className="rounded-inner bg-warning/10 px-4 py-3 text-sm text-warning">
            {t('billing.manage.cancelingNote', { date: end })}
          </p>
        )}
        {sub.state === 'PAST_DUE' && (
          <p role="alert" className="rounded-inner bg-warning/10 px-4 py-3 text-sm text-warning">
            {t('billing.manage.pastDueNote', { date: formatDate(sub.graceUntil, lang) })}
          </p>
        )}
        {sub.state === 'GRACE_OVER' && (
          <p role="alert" className="rounded-inner bg-danger/10 px-4 py-3 text-sm text-danger">
            {t('billing.manage.graceOverNote')}
          </p>
        )}
        {sub.pendingPlan && sub.pendingInterval && (
          <p className="text-sm text-text-secondary">
            {t('billing.manage.pendingNote', {
              plan: t(`billing.plan.${sub.pendingPlan}`),
              cycle: t(`billing.cycle.${sub.pendingInterval}`),
              date: end,
            })}
          </p>
        )}
        {(sub.readOnly.notes || sub.readOnly.studyPlans > 0) && (
          <ReadOnlyNote info={sub.readOnly} now />
        )}

        {paid ? (
          <dl className="m-0 grid gap-3 sm:grid-cols-3">
            <Tile label={t('billing.manage.since')} value={formatDate(sub.subscribedSince, lang)} />
            <Tile
              label={
                sub.cancelAtPeriodEnd ? t('billing.manage.activeUntil') : t('billing.manage.next')
              }
              value={sub.cancelAtPeriodEnd ? end : `${end} · ${price}`}
            />
            <Tile
              label={t('billing.manage.cycle')}
              value={sub.interval ? t(`billing.cycle.${sub.interval}`) : '—'}
            />
          </dl>
        ) : (
          <p className="text-sm text-text-secondary">{t('billing.manage.freeNote')}</p>
        )}

        {!sub.billingAvailable ? (
          <EmptyState title={t('billing.soonTitle')} body={t('billing.soonBody')} />
        ) : paid ? (
          <div className="flex flex-wrap gap-3">
            {sub.state !== 'CANCELING' && (
              <Button onClick={() => setDialog('change')}>{t('billing.manage.change')}</Button>
            )}
            <Button variant="secondary" disabled={portal.isPending} onClick={() => portal.mutate()}>
              {portal.isPending ? t('billing.redirecting') : t('billing.manage.payment')}
            </Button>
            {sub.state === 'CANCELING' ? (
              <Button
                disabled={resume.isPending}
                onClick={() => resume.mutate(undefined, { onSuccess: onAction })}
              >
                {t('billing.manage.resume')}
              </Button>
            ) : (
              <Button variant="danger" onClick={() => setDialog('cancel')}>
                {t('billing.manage.cancel')}
              </Button>
            )}
          </div>
        ) : (
          <Link to="/plano" className={buttonClass('primary', 'self-start')}>
            {t('billing.manage.seePlans')}
          </Link>
        )}
        {(portal.error ?? resume.error) && (
          <ErrorState message={errorMessage(t, portal.error ?? resume.error)} />
        )}
        <p className="text-xs text-text-muted">{t('billing.manage.stripeNote')}</p>
      </Card>

      <UsageCard sub={sub} />

      {dialog === 'cancel' && (
        <CancelDialog
          sub={sub}
          catalog={catalog}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            onAction();
          }}
        />
      )}
      {dialog === 'change' && (
        <ChangePlanDialog
          sub={sub}
          catalog={catalog}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            onAction();
          }}
        />
      )}
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="card-inner border border-border px-4 py-3">
      <dt className="label text-text-muted">{label}</dt>
      <dd className="m-0 mt-1">{value}</dd>
    </div>
  );
}

function UsageCard({ sub }: { sub: Subscription }) {
  const { t, i18n } = useTranslation();
  const ai = t('billing.usage.of', { used: sub.usage.aiUsed, limit: sub.usage.aiLimit });
  const storage = t('billing.usage.of', {
    used: formatBytes(sub.usage.storageUsed),
    limit: formatBytes(sub.usage.storageLimit),
  });
  return (
    <Card title={t('billing.usage.title')}>
      <div className="flex flex-col gap-5">
        <div>
          <p className="flex justify-between text-sm">
            <span>{t('billing.usage.ai')}</span>
            <span className="tabular">{ai}</span>
          </p>
          <ProgressBar
            value={usagePercent(sub.usage.aiUsed, sub.usage.aiLimit)}
            label={`${t('billing.usage.ai')}: ${ai}`}
          />
          <p className="mt-1 text-xs text-text-secondary">
            {t('billing.usage.renews', { date: formatDate(sub.usage.aiRenewsAt, i18n.language) })}
          </p>
        </div>
        <div>
          <p className="flex justify-between text-sm">
            <span>{t('billing.usage.storage')}</span>
            <span className="tabular">{storage}</span>
          </p>
          <ProgressBar
            value={usagePercent(sub.usage.storageUsed, sub.usage.storageLimit)}
            label={`${t('billing.usage.storage')}: ${storage}`}
          />
        </div>
      </div>
    </Card>
  );
}

/** O que fica somente leitura (nada é apagado; exportar continua). */
function ReadOnlyNote({ info, now = false }: { info: Subscription['onFree']; now?: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="rounded-inner border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
      <p className="font-semibold">
        {now ? t('billing.readOnly.nowTitle') : t('billing.readOnly.onFreeTitle')}
      </p>
      <ul className="m-0 mt-2 list-disc pl-5">
        {info.notes && <li>{t('billing.readOnly.notes')}</li>}
        {info.studyPlans > 0 && (
          <li>{t('billing.readOnly.studyPlans', { count: info.studyPlans })}</li>
        )}
      </ul>
      <p className="mt-2 text-text-secondary">{t('billing.readOnly.keep')}</p>
    </div>
  );
}

function CancelDialog({
  sub,
  catalog,
  onClose,
  onDone,
}: {
  sub: Subscription;
  catalog: Catalog;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t, i18n } = useTranslation();
  const cancel = useCancelSubscription();
  return (
    <Dialog
      title={t('billing.cancelDialog.title')}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('billing.cancelDialog.keep')}
          </Button>
          <Button
            variant="danger"
            disabled={cancel.isPending}
            onClick={() => cancel.mutate(undefined, { onSuccess: onDone })}
          >
            {t('billing.cancelDialog.confirm')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 text-sm">
        <p>
          {t('billing.cancelDialog.body', {
            date: formatDate(sub.currentPeriodEnd, i18n.language),
          })}
        </p>
        {hasReadOnlyOnFree(sub) ? (
          <ReadOnlyNote info={sub.onFree} />
        ) : (
          <p className="text-text-secondary">{t('billing.cancelDialog.nothingReadOnly')}</p>
        )}
        <p className="text-text-secondary">{catalog.refundText}</p>
        {cancel.error && <ErrorState message={errorMessage(t, cancel.error)} />}
      </div>
    </Dialog>
  );
}

function ChangePlanDialog({
  sub,
  catalog,
  onClose,
  onDone,
}: {
  sub: Subscription;
  catalog: Catalog;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t, i18n } = useTranslation();
  const change = useChangePlan();
  const options: { plan: PlanId; interval: BillingInterval }[] = [];
  for (const plan of ['STUDENT', 'PRO'] as PlanId[]) {
    for (const interval of ['MONTH', 'YEAR'] as BillingInterval[]) {
      if (!(plan === sub.plan && interval === sub.interval)) options.push({ plan, interval });
    }
  }
  const [choice, setChoice] = useState(options[0]!);
  const immediate = isImmediate({ plan: sub.plan, interval: sub.interval }, choice);
  return (
    <Dialog
      title={t('billing.changeDialog.title')}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            disabled={change.isPending}
            onClick={() => change.mutate(choice, { onSuccess: onDone })}
          >
            {t('billing.changeDialog.confirm')}
          </Button>
        </>
      }
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="field-label mb-2">{t('billing.changeDialog.choose')}</legend>
        {options.map((o) => {
          const card = catalog.plans.find((p) => p.plan === o.plan)!;
          const id = `${o.plan}-${o.interval}`;
          return (
            <label
              key={id}
              className="card-inner flex min-h-11 cursor-pointer items-center gap-3 border border-border px-4 py-2"
            >
              <input
                type="radio"
                name="change-plan"
                checked={choice.plan === o.plan && choice.interval === o.interval}
                onChange={() => setChoice(o)}
                className="h-5 w-5 accent-[var(--action)]"
              />
              <span className="flex-1">
                {t(`billing.plan.${o.plan}`)} · {t(`billing.cycle.${o.interval}`)}
              </span>
              <span className="tabular text-text-secondary">
                {formatMoney(priceOf(card, o.interval), catalog.currency, i18n.language)}
              </span>
            </label>
          );
        })}
      </fieldset>
      <p role="status" className="mt-4 text-sm text-text-secondary">
        {immediate
          ? t('billing.changeDialog.now')
          : t('billing.changeDialog.atRenewal', {
              date: formatDate(sub.currentPeriodEnd, i18n.language),
            })}
      </p>
      {change.error && <ErrorState className="mt-3" message={errorMessage(t, change.error)} />}
    </Dialog>
  );
}
