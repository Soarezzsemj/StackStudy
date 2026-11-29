import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, ErrorState, Icon } from '@/components/ui';
import { errorMessage } from '@/features/auth/errorMessage';
import { saveBlob } from '@/lib/api/client';
import { notesApi } from '@/lib/api/notes';

/**
 * "Exportar cadernos" (Perfil › Privacidade e dados): todas as notas num .zip, uma pasta por
 * matéria e um .md por nota. O servidor monta o arquivo em fluxo.
 */
export function NotebooksExport() {
  const { t } = useTranslation();
  const exportAll = useMutation({
    mutationFn: () => notesApi.exportAll(),
    onSuccess: (file) =>
      saveBlob(
        file.blob,
        file.fileName ?? `stackstudy-cadernos-${new Date().toISOString().slice(0, 10)}.zip`,
      ),
  });
  return (
    <div className="flex flex-col gap-3">
      <h3 className="label text-text-secondary">{t('notebooks.export.title')}</h3>
      <p className="text-sm text-text-secondary">{t('notebooks.export.hint')}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="secondary"
          disabled={exportAll.isPending}
          onClick={() => exportAll.mutate()}
        >
          <Icon name="notebook" size={18} />
          {exportAll.isPending ? t('notebooks.export.exporting') : t('notebooks.export.button')}
        </Button>
        {exportAll.isSuccess && (
          <p role="status" className="text-sm text-action">
            {t('notebooks.export.done')}
          </p>
        )}
      </div>
      {exportAll.error && <ErrorState message={errorMessage(t, exportAll.error)} />}
    </div>
  );
}
