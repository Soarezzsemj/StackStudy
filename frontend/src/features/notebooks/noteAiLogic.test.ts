import { describe, expect, it } from 'vitest';
import {
  insertSnippet,
  replaceRange,
  scopeOf,
  selectionOf,
  sourceHeadings,
  summarySnippet,
} from './noteAiLogic';

describe('noteAiLogic', () => {
  it('seleção vazia = nota inteira; limite do plano', () => {
    expect(selectionOf(3, 3)).toBeNull();
    expect(selectionOf(2, 5)).toEqual({ start: 2, end: 5 });
    expect(scopeOf('abcdef', null, 10)).toMatchObject({ length: 6, tooLong: false, blank: false });
    expect(scopeOf('abcdef', { start: 1, end: 3 }, 1)).toMatchObject({ length: 2, tooLong: true });
    expect(scopeOf('  \n', null, 10).blank).toBe(true);
  });

  it('monta o trecho em Markdown, um ponto por linha', () => {
    expect(
      summarySnippet('Resumo', [
        { text: 'Um  ponto\n quebrado', sources: [1] },
        { text: 'Outro', sources: [2] },
      ]),
    ).toBe('## Resumo\n\n- Um ponto quebrado\n- Outro\n');
  });

  it('insere no fim ou depois do trecho, com linha em branco', () => {
    expect(insertSnippet('Texto\n\n\n', 'X\n').text).toBe('Texto\n\nX\n');
    expect(insertSnippet('', 'X\n')).toEqual({ text: 'X\n', start: 0 });
    expect(insertSnippet('A\nB', 'X\n', 1).text).toBe('A\n\nX\n\nB');
  });

  it('substitui só o trecho, ou a nota inteira sem seleção', () => {
    expect(replaceRange('abcdef', { start: 1, end: 3 }, 'X')).toBe('aXdef');
    expect(replaceRange('abcdef', null, 'X')).toBe('X');
  });

  it('fonte: títulos das seções, sem repetir', () => {
    const sections = [
      { number: 1, heading: 'Intro', excerpt: '' },
      { number: 2, heading: 'Parte', excerpt: '' },
    ];
    expect(sourceHeadings([2, 1, 2, 9], sections)).toEqual(['Parte', 'Intro']);
  });
});
