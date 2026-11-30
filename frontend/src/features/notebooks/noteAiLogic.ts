import type { SectionRef, SummaryPoint } from '@/lib/api/noteAi';

// IA nos cadernos (Fase 20): lógica pura do painel. A IA nunca altera a nota: estas funções só
// montam o texto novo quando a pessoa escolhe "Inserir" ou "Substituir".

export interface TextRange {
  start: number;
  end: number;
}

/** Seleção útil do editor (vazia = nota inteira). */
export function selectionOf(start: number, end: number): TextRange | null {
  return end > start ? { start, end } : null;
}

export interface Scope {
  /** Trecho selecionado ou a nota inteira. */
  range: TextRange | null;
  length: number;
  blank: boolean;
  tooLong: boolean;
}

/** O que vai para a IA e se cabe no limite do plano. */
export function scopeOf(body: string, selection: TextRange | null, maxChars: number): Scope {
  const text = selection ? body.slice(selection.start, selection.end) : body;
  return {
    range: selection,
    length: text.length,
    blank: text.trim().length === 0,
    tooLong: text.length > maxChars,
  };
}

/** Trecho proposto em Markdown: título curto e um item por ponto. */
export function summarySnippet(heading: string, points: SummaryPoint[]): string {
  const lines = points.map((p) => `- ${p.text.replace(/\s+/g, ' ').trim()}`);
  return `## ${heading}\n\n${lines.join('\n')}\n`;
}

/**
 * Insere o trecho no ponto `at` (fim da seleção) ou no fim da nota, separado por uma linha em
 * branco. Devolve o texto novo e onde o trecho começa.
 */
export function insertSnippet(
  body: string,
  snippet: string,
  at?: number,
): { text: string; start: number } {
  if (at === undefined || at >= body.length) {
    const head = body.replace(/\s+$/, '');
    const sep = head.length > 0 ? '\n\n' : '';
    return { text: head + sep + snippet, start: head.length + sep.length };
  }
  const before = body.slice(0, at).replace(/\s+$/, '');
  const after = body.slice(at).replace(/^\s+/, '');
  const sep = before.length > 0 ? '\n\n' : '';
  return {
    text: before + sep + snippet + (after ? `\n${after}` : ''),
    start: before.length + sep.length,
  };
}

/** Troca o trecho [start, end) pelo resumo (ou a nota inteira, sem seleção). */
export function replaceRange(body: string, range: TextRange | null, snippet: string): string {
  if (!range) return snippet;
  return body.slice(0, range.start) + snippet + body.slice(range.end);
}

/** Títulos das seções de origem de um ponto (na ordem e sem repetir). */
export function sourceHeadings(sources: number[], sections: SectionRef[]): string[] {
  const byNumber = new Map(sections.map((s) => [s.number, s.heading]));
  const out: string[] = [];
  for (const n of sources) {
    const h = byNumber.get(n);
    if (h && !out.includes(h)) out.push(h);
  }
  return out;
}
