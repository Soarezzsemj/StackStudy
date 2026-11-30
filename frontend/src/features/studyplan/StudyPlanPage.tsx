import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  PageTitle,
  SelectField,
} from '@/components/ui';
import { AiConsentPanel } from '@/features/ai/AiConsent';
import { useAiConsent, useAiEnabled, useAiUsage } from '@/features/ai/queries';
import { errorMessage } from '@/features/auth/errorMessage';
import { useCurrentSubjects } from '@/features/stack/queries';
import { UsageMeter } from '@/features/studyai/StudyAiSteps';
import { useTimeZone } from '@/lib/useTimeZone';
import { useCreatePlan, useStudyPlan, useStudyPlanConfig, useStudyPlans } from './queries';
import { StudyPlanForm } from './StudyPlanForm';
import { StudyPlanPreview } from './StudyPlanPreview';
import {
  EMPTY_FORM,
  localToday,
  toCreateInput,
  validatePlanForm,
  type FormErrors,
  type PlanForm,
} from './studyPlanLogic';

/**
 * Plano de estudo (Fase 20): formulário à esquerda e prévia por dia à direita (o plano aberto fica
 * na URL). Só gerar usa a IA; as datas vêm do servidor.
 */
export function StudyPlanPage() {
  const { t } = useTranslation();
  const aiEnabled = useAiEnabled();
  const consent = useAiConsent();
  const config = useStudyPlanConfig();
  const usage = useAiUsage();

  const header = (
    <PageTitle
      eyebrow={t('studyPlan.eyebrow')}
      title={t('studyPlan.title')}
      description={t('studyPlan.description')}
      actions={usage.data ? <UsageMeter usage={usage.data} /> : undefined}
    />
  );

  if (!aiEnabled) {
    return (
      <>
        {header}
        <EmptyState title={t('studyAi.unavailableTitle')} body={t('studyAi.unavailableBody')} />
      </>
    );
  }
  if (consent.isPending || config.isPending) {
    return (
      <>
        {header}
        <LoadingState />
      </>
    );
  }
  if (consent.isError || config.isError) {
    return (
      <>
        {header}
        <ErrorState
          message={errorMessage(t, consent.error ?? config.error)}
          onRetry={() => {
            void consent.refetch();
            void config.refetch();
          }}
        />
      </>
    );
  }
  if (!consent.data.status.accepted) {
    return (
      <>
        {header}
        <Card title={t('studyAi.consentTitle')} className="max-w-3xl">
          <AiConsentPanel />
        </Card>
      </>
    );
  }
  return (
    <>
      {header}
      <StudyPlanFlow config={config.data} />
    </>
  );
}

function StudyPlanFlow({
  config,
}: {
  config: NonNullable<ReturnType<typeof useStudyPlanConfig>['data']>;
}) {
  const { t } = useTranslation();
  const tz = useTimeZone();
  const navigate = useNavigate();
  const { planId } = useParams();
  const { list: subjects } = useCurrentSubjects();
  const plans = useStudyPlans();
  // Sem plano na URL: o mais recente.
  const openId = planId ?? plans.data?.[0]?.id;
  const plan = useStudyPlan(openId);
  const create = useCreatePlan();
  const [form, setForm] = useState<PlanForm>(() => ({
    ...EMPTY_FORM,
    version: config.simpleAllowed || !config.fullAllowed ? 'SIMPLE' : 'FULL',
  }));
  const [errors, setErrors] = useState<FormErrors>({});
  const [tried, setTried] = useState(false);

  function onForm(next: PlanForm) {
    setForm(next);
    if (tried) setErrors(validatePlanForm(next, localToday(), config));
  }

  function submit() {
    setTried(true);
    const found = validatePlanForm(form, localToday(), config);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    create.mutate(
      { input: toCreateInput(form), tz },
      { onSuccess: (p) => navigate(`/flashcards/plan/${p.id}`) },
    );
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="min-w-0">
        <StudyPlanForm
          config={config}
          subjects={subjects}
          form={form}
          onForm={onForm}
          errors={errors}
          generating={create.isPending}
          error={create.error}
          onSubmit={submit}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        {(plans.data?.length ?? 0) > 1 && (
          <SelectField
            label={t('studyPlan.saved')}
            value={openId ?? ''}
            onChange={(e) => navigate(`/flashcards/plan/${e.target.value}`)}
          >
            {plans.data!.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} · {p.examDate}
              </option>
            ))}
          </SelectField>
        )}
        {plans.isPending || (openId && plan.isPending) ? (
          <LoadingState />
        ) : plans.isError || plan.isError ? (
          <ErrorState
            message={errorMessage(t, plans.error ?? plan.error)}
            onRetry={() => {
              void plans.refetch();
              void plan.refetch();
            }}
          />
        ) : !plan.data ? (
          <EmptyState title={t('studyPlan.emptyTitle')} body={t('studyPlan.emptyBody')} />
        ) : (
          <StudyPlanPreview
            plan={plan.data}
            maxTasks={config.maxTasksPerRequest}
            onDeleted={() => navigate('/flashcards/plan')}
          />
        )}
      </div>
    </div>
  );
}
