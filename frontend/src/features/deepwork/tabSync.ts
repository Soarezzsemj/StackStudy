import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useDeepWorkStore } from '@/stores/deepWorkStore';
import { deepWorkKeys } from './queries';
import { STORE_KEY, SYNC_KEY } from './tabSignals';

/**
 * Várias abas, uma só verdade: o `deepWorkStore` (pausa e ciclo) é reidratado quando outra aba o
 * grava, e uma mudança na sessão do servidor feita em outra aba refaz a consulta da sessão ativa.
 * Montado uma vez, no motor do Deep Work.
 */
export function useTabSync() {
  const qc = useQueryClient();
  useEffect(() => {
    function onStorage(e: StorageEvent) {
      if (e.key === STORE_KEY) void useDeepWorkStore.persist.rehydrate();
      else if (e.key === SYNC_KEY) void qc.invalidateQueries({ queryKey: deepWorkKeys.active });
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [qc]);
}
