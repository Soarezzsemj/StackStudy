import { describe, expect, it } from 'vitest';
import type { NoteSummary } from '@/lib/api/notes';
import type { Subject } from '@/lib/api/stack';
import { foldersOf } from './folders';
import {
  appendTag,
  extractLinks,
  extractTags,
  insertWikiLink,
  noteKey,
  wikiQueryAt,
  wordCount,
} from './noteText';

describe('texto das notas', () => {
  it('chave sem acentos, maiúsculas e espaços (igual ao backend)', () => {
    expect(noteKey('  Integração   Dupla ')).toBe('integracao dupla');
    expect(noteKey('ÁRVORE')).toBe(noteKey('arvore'));
  });

  it('tags e links fora de código', () => {
    const body =
      'Revisar #prova-p2 e #Revisão, não C# nem #123.\n`#codigo` [[Lista 4]] e [[lista 4|de novo]]';
    expect(extractTags(body)).toEqual(['prova-p2', 'revisão']);
    expect([...extractLinks(body).entries()]).toEqual([['lista 4', 'Lista 4']]);
  });

  it('autocompletar de [[: acha o título em digitação e completa', () => {
    const text = 'Veja [[Coord';
    const found = wikiQueryAt(text, text.length);
    expect(found).toEqual({ start: 7, query: 'Coord' });
    expect(wikiQueryAt('Veja [[Coord]] fim', 18)).toBeNull();
    expect(wikiQueryAt('sem link', 8)).toBeNull();
    const done = insertWikiLink(text, 7, text.length, 'Coordenadas polares');
    expect(done.text).toBe('Veja [[Coordenadas polares]]');
    expect(done.caret).toBe(done.text.length);
    // Já fechado: não duplica o ]].
    expect(insertWikiLink('a [[Co]] b', 4, 6, 'Coisa').text).toBe('a [[Coisa]] b');
  });

  it('"+ tag" acrescenta ao texto sem repetir', () => {
    expect(appendTag('Texto', 'prova p2')).toBe('Texto\n#prova-p2');
    expect(appendTag('Texto #prova', '#Prova')).toBe('Texto #prova');
    expect(appendTag('', 'nova')).toBe('#nova');
  });

  it('conta palavras sem a marcação', () => {
    expect(wordCount('# Título\n\n- **um** dois [[três]]')).toBe(4);
  });

  it('pastas: matérias do semestre, as que têm nota e "Sem matéria"', () => {
    const subject = (id: string, name: string): Subject => ({
      id,
      semesterId: 's',
      name,
      credits: 0,
      color: '#6aa7ff',
      status: 'IN_PROGRESS',
      pendingTasks: 0,
    });
    const note = (id: string, subjectId?: string): NoteSummary => ({
      id,
      subjectId,
      title: id,
      tags: [],
      version: 0,
      createdAt: '',
      updatedAt: '',
      highlights: [],
    });
    const folders = foldersOf(
      [note('a', 'old'), note('b', 'cur'), note('c')],
      [subject('cur', 'Atual'), subject('old', 'Antiga'), subject('empty-old', 'Vazia antiga')],
      new Set(['cur']),
      'Sem matéria',
    );
    expect(folders.map((f) => [f.name, f.notes.length])).toEqual([
      ['Atual', 1],
      ['Antiga', 1],
      ['Sem matéria', 1],
    ]);
  });
});
