import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom';
import { useStackStore } from '@/stores/stackStore';

// Filtro por matéria da The Stack (Fase 15). A URL (`?materia=<id>`) é a fonte da verdade na tela:
// o link funciona e o "voltar" do navegador desfaz o filtro. O store guarda uma cópia só em
// memória: voltar à tela na mesma sessão mantém o filtro; uma sessão nova começa no geral.

export const SUBJECT_PARAM = 'materia';

/** Caminho da The Stack com o filtro de matéria ("all" = geral). */
export function stackPathFor(subject: string, search = ''): string {
  const params = new URLSearchParams(search);
  if (subject === 'all') params.delete(SUBJECT_PARAM);
  else params.set(SUBJECT_PARAM, subject);
  const query = params.toString();
  return query ? `/stack?${query}` : '/stack';
}

/**
 * Usado uma vez pela tela: lê o filtro da URL e espelha no store. Entrando na tela sem o
 * parâmetro (link do menu), restaura o filtro da sessão trocando a URL no lugar (sem criar
 * entrada no histórico); pelo "voltar" (POP) vale o que a URL diz.
 */
export function useSubjectFilterSync(): string {
  const [params, setParams] = useSearchParams();
  const navigationType = useNavigationType();
  const param = params.get(SUBJECT_PARAM);
  const [restore, setRestore] = useState<string | null>(() => {
    const remembered = useStackStore.getState().filters.subject;
    return param === null && navigationType !== 'POP' && remembered !== 'all' ? remembered : null;
  });
  const subject = param ?? restore ?? 'all';

  useEffect(() => {
    if (restore === null) return;
    if (param === null) {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set(SUBJECT_PARAM, restore);
          return next;
        },
        { replace: true },
      );
    } else {
      setRestore(null);
    }
  }, [restore, param, setParams]);

  useEffect(() => {
    const { filters, setFilters } = useStackStore.getState();
    if (filters.subject !== subject) setFilters({ subject });
  }, [subject]);

  return subject;
}

/** Aplica (ou limpa, com "all") o filtro de matéria: nova entrada no histórico. */
export function useSetSubjectFilter(): (subject: string) => void {
  const navigate = useNavigate();
  const location = useLocation();
  return useCallback(
    (subject: string) => {
      useStackStore.getState().setFilters({ subject });
      const onStack = location.pathname === '/stack';
      const target = stackPathFor(subject, onStack ? location.search : '');
      if (onStack && target === `${location.pathname}${location.search}`) return;
      navigate(target);
    },
    [navigate, location.pathname, location.search],
  );
}
