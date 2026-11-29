import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NoteMarkdown } from './NoteMarkdown';
import { parseInline, parseNote, safeHref } from './noteMarkdownParse';

// Segurança do renderizador das notas: nada de HTML cru, script, evento inline, SVG, data: ou
// imagem externa carregada. Cargas de XSS conhecidas viram texto (ou link nenhum).

const PAYLOADS = [
  '<script>window.__xss = 1</script>',
  '<img src=x onerror="window.__xss = 1">',
  '<svg onload="window.__xss = 1"><circle r="1"/></svg>',
  '<iframe src="javascript:window.__xss = 1"></iframe>',
  '<a href="javascript:window.__xss = 1">clique</a>',
  '[clique](javascript:window.__xss=1)',
  '[clique](JaVaScRiPt:window.__xss=1)',
  '[clique](java\tscript:window.__xss=1)',
  '[clique]( javascript:window.__xss=1)',
  '[dados](data:text/html;base64,PHNjcmlwdD53aW5kb3cuX194c3M9MTwvc2NyaXB0Pg==)',
  '[vb](vbscript:msgbox(1))',
  '[arquivo](file:///etc/passwd)',
  '![x](javascript:window.__xss=1)',
  '![foto](https://rastreador.example/pixel.png)',
  '![svg](data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+)',
  '<div style="background:url(javascript:window.__xss=1)">x</div>',
  '**<b onmouseover="window.__xss=1">negrito</b>**',
  '`<script>window.__xss = 1</script>`',
  '```\n<script>window.__xss = 1</script>\n```',
  '[[<img src=x onerror=window.__xss=1>]]',
  '#<script>',
  '<math><mtext><table><mglyph><style><img src=x onerror=window.__xss=1>',
].join('\n\n');

describe('renderizador das notas: XSS', () => {
  it('nenhuma carga conhecida vira elemento ativo', () => {
    const w = window as unknown as { __xss?: number };
    delete w.__xss;
    const { container } = render(<NoteMarkdown source={PAYLOADS} />);

    // Nenhum elemento perigoso foi criado.
    for (const tag of ['script', 'img', 'svg', 'iframe', 'object', 'embed', 'style', 'math', 'b']) {
      expect(container.querySelector(tag), tag).toBeNull();
    }
    // Nenhum atributo de evento nem estilo vindo do texto.
    for (const el of Array.from(container.querySelectorAll('*'))) {
      for (const attr of Array.from(el.attributes)) {
        expect(attr.name.startsWith('on'), `${el.tagName} ${attr.name}`).toBe(false);
      }
      expect(el.getAttribute('style')).toBeNull();
    }
    // Links: nenhum (todas as cargas eram de esquema proibido).
    expect(container.querySelectorAll('a')).toHaveLength(0);
    // O texto das tags HTML aparece como texto.
    expect(container.textContent).toContain('<script>window.__xss = 1</script>');
    expect(w.__xss).toBeUndefined();
  });

  it('imagem externa não é carregada: texto alternativo e aviso', () => {
    const { container } = render(
      <NoteMarkdown source="![Gráfico da aula](https://exemplo.com/g.png)" />,
    );
    expect(container.querySelector('img')).toBeNull();
    const blocked = screen.getByText('Imagem não carregada: Gráfico da aula');
    expect(blocked).toHaveClass('note-image-blocked');
    expect(blocked).toHaveAttribute('title', expect.stringContaining('não são carregadas'));
  });

  it('links externos seguros abrem em outra aba sem passar a origem', () => {
    render(
      <NoteMarkdown source="Veja [o artigo](https://exemplo.com/a?b=1) e https://outro.org/x." />,
    );
    const links = screen.getAllByRole('link');
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      'https://exemplo.com/a?b=1',
      'https://outro.org/x',
    ]);
    for (const a of links) {
      expect(a).toHaveAttribute('target', '_blank');
      expect(a).toHaveAttribute('rel', 'noopener noreferrer nofollow');
    }
  });

  it('safeHref só aceita http(s) e mailto', () => {
    expect(safeHref('https://a.com')).toBe('https://a.com/');
    expect(safeHref('mailto:a@b.com')).toBe('mailto:a@b.com');
    for (const bad of [
      'javascript:alert(1)',
      ' javascript:alert(1)',
      'java\nscript:alert(1)',
      'data:text/html,x',
      'vbscript:x',
      '/relativo',
      '//sem-esquema.com',
      'http://',
    ]) {
      expect(safeHref(bad), bad).toBeNull();
    }
  });
});

describe('renderizador das notas: Markdown', () => {
  it('blocos: títulos, listas com tarefa, citação, código e linha', () => {
    const blocks = parseNote(
      '# Teorema\n\n- [x] feito\n- [ ] falta\n- item\n\n1. um\n2. dois\n\n> Cai na prova\n\n---\n\n```\ncódigo\n```',
    );
    expect(blocks.map((b) => b.type)).toEqual(['h', 'ul', 'ol', 'quote', 'hr', 'pre']);
    const ul = blocks[1] as Extract<(typeof blocks)[number], { type: 'ul' }>;
    expect(ul.items.map((i) => i.checked)).toEqual([true, false, null]);
  });

  it('em linha: negrito, itálico, riscado, código, wiki-link, tag', () => {
    const inline = parseInline('**forte** *leve* ~~não~~ `x` [[Lista 4|a lista]] #prova #123');
    expect(inline.filter((i) => i.type !== 'text').map((i) => i.type)).toEqual([
      'strong',
      'em',
      'del',
      'code',
      'wiki',
      'tag',
    ]);
    const wiki = inline.find((i) => i.type === 'wiki');
    expect(wiki).toMatchObject({ title: 'Lista 4', label: 'a lista', key: 'lista 4' });
  });

  it('wiki-link: existente abre; inexistente fica tracejado e cria', async () => {
    const onWikiLink = vi.fn();
    render(
      <NoteMarkdown
        source="Veja [[Coordenadas Polares]] e [[Nova nota]]."
        resolve={(key) => (key === 'coordenadas polares' ? 'n1' : undefined)}
        onWikiLink={onWikiLink}
      />,
    );
    const existing = screen.getByRole('button', { name: 'Abrir a nota "Coordenadas Polares"' });
    const missing = screen.getByRole('button', { name: 'Criar a nota "Nova nota"' });
    expect(existing).toHaveAttribute('data-resolved', 'true');
    expect(missing).toHaveAttribute('data-resolved', 'false');
    expect(missing).toHaveClass('decoration-dashed');
    await userEvent.click(missing);
    expect(onWikiLink).toHaveBeenCalledWith('Nova nota', undefined);
    await userEvent.click(existing);
    expect(onWikiLink).toHaveBeenCalledWith('Coordenadas Polares', 'n1');
  });
});
