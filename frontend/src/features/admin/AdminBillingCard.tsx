import type { UseQueryResult } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Card, ErrorState, LoadingState } from '@/components/ui';
import type { AdminBilling } from '@/lib/api/admin';

/** Assinaturas por plano e status (Fase 22): só contagens, nenhum dado pessoal de cobrança. */
export function AdminBillingCard({ query }: { query: UseQueryResult<AdminBilling> }) {
  const { t } = useTranslation();
  return (
    <Card title={t('admin.billing.title')} aria-label={t('admin.billing.title')}>
      {query.isPending ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState message={t('admin.billing.error')} onRetry={() => void query.refetch()} />
      ) : (
        <div className="flex flex-col gap-3 text-sm">
          <p className="text-text-secondary">
            {query.data.configured
              ? t('admin.billing.on')
              : query.data.enabled
                ? t('admin.billing.noKeys')
                : t('admin.billing.off')}
          </p>
          {query.data.counts.length === 0 ? (
            <p className="text-text-muted">{t('admin.billing.none')}</p>
          ) : (
            <table className="w-full text-left">
              <thead className="text-text-muted">
                <tr>
                  <th className="py-1 font-medium">{t('admin.billing.plan')}</th>
                  <th className="py-1 font-medium">{t('admin.billing.status')}</th>
                  <th className="py-1 text-right font-medium">{t('admin.billing.users')}</th>
                </tr>
              </thead>
              <tbody>
                {query.data.counts.map((c) => (
                  <tr key={`${c.plan}-${c.status}`} className="border-t border-border">
                    <td className="py-1">{t(`billing.plan.${c.plan}`)}</td>
                    <td className="py-1">{c.status}</td>
                    <td className="tabular py-1 text-right">{c.users}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </Card>
  );
}
