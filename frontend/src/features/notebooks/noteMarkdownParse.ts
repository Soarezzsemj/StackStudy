/*
 * Markdown das notas (Fase 17) → árvore que o <NoteMarkdown> desenha com elementos React. Nada de
 * HTML cru nem innerHTML: tag HTML no texto vira texto. Links só http(s) e mailto (javascript:,
 * data:, vbscript:, file: e relativos viram texto). Imagem por URL nunca é carregada (não vaza o
 * endereço de quem lê): vira o texto alternativo com aviso.
 *
 * Blocos: título (#, ##, ###), parágrafo, lista (- * +) com tarefa ([ ] e [x]), lista numerada,
 * citação (>), bloco de código (```), linha (---). Em linha: **negrito**, *itálico* ou _itálico_,
 * ~~riscado~~, `código`, [texto](url), ![alt](url), [[Título]] / [[Título|apelido]], #tag e
 * endereço http(s) solto.
 */

import { noteKey } from './noteText';

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'strong' | 'em' | 'del'; children: Inline[] }
  | { type: 'code'; text: string }
  | { type: 'link'; href: string; children: Inline[] }
  | { type: 'image'; alt: string }
  | { type: 'wiki'; title: string; label: string; key: string }
  | { type: 'tag'; tag: string }
  | { type: 'br' };

export type Block =
  | { type: 'p'; children: Inline[] }
  | { type: 'h'; level: 1 | 2 | 3; children: Inline[] }
  | { type: 'ul'; items: { checked: boolean | null; children: Inline[] }[] }
  | { type: 'ol'; items: Inline[][] }
  | { type: 'quote'; children: Inline[] }
  | { type: 'pre'; text: string }
  | { type: 'hr' };

/** Endereço seguro para link: só http(s) e mailto, sem espaço nem caractere de controle. */
export function safeHref(raw: string): string | null {
  // "java\tscript:" e afins: tira espaços e controles antes de olhar o esquema.
  // eslint-disable-next-line no-control-regex
  const compact = raw.replace(/[\u0000- \u007f-\u009f]+/g, '');
  if (!/^(https?:\/\/|mailto:)/i.test(compact)) return null;
  try {
    const url = new URL(compact);
    if (!['http:', 'https:', 'mailto:'].includes(url.protocol)) return null;
    return url.href;
  } catch {
    return null;
  }
}

const INLINE = new RegExp(
  [
    '(?<code>`[^`\\n]+`)',
    '(?<image>!\\[(?<imgAlt>[^\\]\\n]*)\\]\\((?<imgSrc>[^)\\n]*)\\))',
    '(?<wiki>\\[\\[(?<wikiTitle>[^[\\]\\n|#]{1,200})(?:#[^\\]|\\n]*)?(?:\\|(?<wikiLabel>[^\\]\\n]*))?\\]\\])',
    '(?<link>\\[(?<linkText>[^\\]\\n]+)\\]\\((?<linkHref>[^)\\s]*)(?:\\s+"[^"\\n]*")?\\))',
    '(?<strong>\\*\\*(?<strongText>[^*\\n]+)\\*\\*)',
    '(?<del>~~(?<delText>[^~\\n]+)~~)',
    '(?<em>\\*(?<emText>[^*\\s][^*\\n]*)\\*|(?<![\\p{L}\\p{N}])_(?<emText2>[^_\\s][^_\\n]*)_(?![\\p{L}\\p{N}]))',
    '(?<url>https?:\\/\\/[^\\s<>()]+[^\\s<>().,;:!?"\'])',
    '(?<tag>(?<![\\p{L}\\p{N}_/#&])#(?<tagName>[\\p{L}\\p{N}][\\p{L}\\p{N}_\\-/]{0,49}))',
  ].join('|'),
  'gu',
);

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    if (i > 0) out.push({ type: 'br' });
    let last = 0;
    for (const m of line.matchAll(INLINE)) {
      const g = m.groups ?? {};
      const at = m.index ?? 0;
      // "#123" não é tag: deixa como texto.
      if (g.tag && /^\d+$/.test(g.tagName ?? '')) continue;
      if (at > last) out.push({ type: 'text', text: line.slice(last, at) });
      last = at + m[0].length;
      if (g.code) out.push({ type: 'code', text: g.code.slice(1, -1) });
      else if (g.image !== undefined) out.push({ type: 'image', alt: g.imgAlt ?? '' });
      else if (g.wiki) {
        const title = (g.wikiTitle ?? '').trim();
        const label = (g.wikiLabel ?? '').trim() || title;
        if (!noteKey(title)) out.push({ type: 'text', text: m[0] });
        else out.push({ type: 'wiki', title, label, key: noteKey(title) });
      } else if (g.link) {
        const href = safeHref(g.linkHref ?? '');
        const children = parseInline(g.linkText ?? '');
        // Esquema perigoso: só o texto, sem link.
        if (href) out.push({ type: 'link', href, children });
        else out.push(...children);
      } else if (g.strong) out.push({ type: 'strong', children: parseInline(g.strongText ?? '') });
      else if (g.del) out.push({ type: 'del', children: parseInline(g.delText ?? '') });
      else if (g.em) {
        out.push({ type: 'em', children: parseInline(g.emText ?? g.emText2 ?? '') });
      } else if (g.url) {
        const href = safeHref(g.url);
        if (href) out.push({ type: 'link', href, children: [{ type: 'text', text: g.url }] });
        else out.push({ type: 'text', text: g.url });
      } else if (g.tag) out.push({ type: 'tag', tag: (g.tagName ?? '').toLowerCase() });
    }
    if (last < line.length) out.push({ type: 'text', text: line.slice(last) });
  });
  return out;
}

const BULLET = /^\s*[-*+]\s+(.*)$/;
const TASK = /^\[( |x|X)\]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;
const HEADING = /^(#{1,6})\s+(.*)$/;
const QUOTE = /^\s*>\s?(.*)$/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;

export function parseNote(source: string): Block[] {
  const blocks: Block[] = [];
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  let paragraph: string[] = [];

  const flush = () => {
    if (paragraph.length > 0) {
      blocks.push({ type: 'p', children: parseInline(paragraph.join('\n')) });
      paragraph = [];
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.trim().startsWith('```')) {
      flush();
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.trim().startsWith('```')) {
        code.push(lines[i]!);
        i++;
      }
      blocks.push({ type: 'pre', text: code.join('\n') });
      continue;
    }
    if (line.trim() === '') {
      flush();
      continue;
    }
    if (RULE.test(line)) {
      flush();
      blocks.push({ type: 'hr' });
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      flush();
      const level = Math.min(3, heading[1]!.length) as 1 | 2 | 3;
      blocks.push({ type: 'h', level, children: parseInline(heading[2]!) });
      continue;
    }
    if (QUOTE.test(line)) {
      flush();
      const quoted: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i]!)) {
        quoted.push(QUOTE.exec(lines[i]!)![1]!);
        i++;
      }
      i--;
      blocks.push({ type: 'quote', children: parseInline(quoted.join('\n')) });
      continue;
    }
    if (BULLET.test(line)) {
      flush();
      const items: { checked: boolean | null; children: Inline[] }[] = [];
      while (i < lines.length && BULLET.test(lines[i]!)) {
        const content = BULLET.exec(lines[i]!)![1]!;
        const task = TASK.exec(content);
        items.push(
          task
            ? { checked: task[1] !== ' ', children: parseInline(task[2]!) }
            : { checked: null, children: parseInline(content) },
        );
        i++;
      }
      i--;
      blocks.push({ type: 'ul', items });
      continue;
    }
    if (NUMBERED.test(line)) {
      flush();
      const items: Inline[][] = [];
      while (i < lines.length && NUMBERED.test(lines[i]!)) {
        items.push(parseInline(NUMBERED.exec(lines[i]!)![1]!));
        i++;
      }
      i--;
      blocks.push({ type: 'ol', items });
      continue;
    }
    paragraph.push(line);
  }
  flush();
  return blocks;
}
