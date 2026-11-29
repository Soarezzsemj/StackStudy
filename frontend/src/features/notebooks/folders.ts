import type { NoteSummary } from '@/lib/api/notes';
import type { Subject } from '@/lib/api/stack';

export interface Folder {
  key: string;
  name: string;
  color?: string;
  notes: NoteSummary[];
}

/**
 * Pastas = matérias (as do semestre atual e qualquer outra que já tenha nota) + "Sem matéria",
 * na ordem das matérias. Puro, para a lista e os testes.
 */
export function foldersOf(
  notes: NoteSummary[],
  subjects: Subject[],
  currentSubjectIds: Set<string>,
  noSubjectLabel: string,
): Folder[] {
  const bySubject = new Map<string, NoteSummary[]>();
  const loose: NoteSummary[] = [];
  for (const n of notes) {
    if (n.subjectId) {
      const list = bySubject.get(n.subjectId) ?? [];
      list.push(n);
      bySubject.set(n.subjectId, list);
    } else loose.push(n);
  }
  const folders: Folder[] = subjects
    .filter((s) => currentSubjectIds.has(s.id) || bySubject.has(s.id))
    .map((s) => ({ key: s.id, name: s.name, color: s.color, notes: bySubject.get(s.id) ?? [] }));
  folders.push({ key: 'none', name: noSubjectLabel, notes: loose });
  return folders;
}
