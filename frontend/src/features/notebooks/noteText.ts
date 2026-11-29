// Regras do texto das notas no navegador (espelho do NoteText do backend): chave sem acentos,
// #tags, [[links]], autocompletar e contagem de palavras. Puro e testado.

const MARKS = /\p{M}+/gu;

/** Chave de comparação: sem acentos, minúsculas e espaços simples ("Cálculo  II" = "calculo ii"). */
export function noteKey(text: string): string {
  return text.normalize('NFD').replace(MARKS, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Blocos de código e código em linha não têm tags nem links. */
function withoutCode(body: string): string {
  return body.replace(/```[\s\S]*?(```|$)|`[^`\n]*`/g, ' ');
}

const TAG = /(?<![\p{L}\p{N}_/#&])#([\p{L}\p{N}][\p{L}\p{N}_\-/]{0,49})/gu;
const LINK = /\[\[([^[\]\n|#]{1,200})(?:[|#][^\]\n]*)?]]/g;

/** #tags do texto, em minúsculas, sem repetir (só número não é tag). */
export function extractTags(body: string): string[] {
  const out = new Set<string>();
  for (const m of withoutCode(body).matchAll(TAG)) {
    const tag = m[1]!.toLowerCase();
    if (!/^\d+$/.test(tag)) out.add(tag);
  }
  return [...out];
}

/** [[links]]: chave → título como foi escrito (o primeiro). */
export function extractLinks(body: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of withoutCode(body).matchAll(LINK)) {
    const title = m[1]!.trim();
    const key = noteKey(title);
    if (key && !out.has(key)) out.set(key, title);
  }
  return out;
}

/**
 * Autocompletar: o cursor está logo depois de um `[[` ainda aberto na mesma linha? Devolve onde
 * o título começa e o que já foi digitado.
 */
export function wikiQueryAt(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const open = before.lastIndexOf('[[');
  if (open < 0) return null;
  const typed = before.slice(open + 2);
  if (/[\]\n|#[]/.test(typed) || typed.length > 200) return null;
  return { start: open + 2, query: typed };
}

/** Completa o `[[` com o título escolhido e fecha com `]]` (sem duplicar se já estiver fechado). */
export function insertWikiLink(
  text: string,
  start: number,
  caret: number,
  title: string,
): { text: string; caret: number } {
  const after = text.slice(caret);
  const closing = after.startsWith(']]') ? '' : ']]';
  const next = text.slice(0, start) + title + closing + after;
  return { text: next, caret: start + title.length + 2 };
}

/** Acrescenta `#tag` ao fim do texto (as tags vivem no texto, como no Obsidian). */
export function appendTag(body: string, tag: string): string {
  const clean = tag.trim().replace(/^#+/, '').replace(/\s+/g, '-');
  if (!clean) return body;
  if (extractTags(body).includes(clean.toLowerCase())) return body;
  const sep = body === '' ? '' : body.endsWith('\n') ? '' : '\n';
  return `${body}${sep}#${clean}`;
}

export function wordCount(body: string): number {
  const words = body.replace(/[#*_`>[\]()~-]/g, ' ').match(/[\p{L}\p{N}]+/gu);
  return words?.length ?? 0;
}
