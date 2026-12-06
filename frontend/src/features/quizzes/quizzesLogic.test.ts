import { describe, expect, it } from 'vitest';
import {
  blankCount,
  deltaFromPrevious,
  draftProblems,
  emptyDraft,
  firstOpenIndex,
  formatDuration,
  moveItem,
  nextIndex,
  optionIndexFromKey,
  reviewVerdict,
  skipIndex,
  wrongCount,
} from './quizzesLogic';
import { answeredItem, attemptOf, openItem } from './testData';

describe('quizzesLogic', () => {
  const attempt = attemptOf({
    items: [answeredItem(openItem(1), 'Q1-x'), openItem(2), answeredItem(openItem(3), 'Q3-c')],
  });

  it('acha a primeira questão sem resposta e conta em branco e erros', () => {
    expect(firstOpenIndex(attempt)).toBe(1);
    expect(blankCount(attempt)).toBe(1);
    expect(wrongCount(attempt)).toBe(1);
    expect(reviewVerdict(attempt.items[0]!)).toBe('WRONG');
    expect(reviewVerdict(attempt.items[1]!)).toBe('BLANK');
    expect(reviewVerdict(attempt.items[2]!)).toBe('RIGHT');
  });

  it('próxima e pular: seguem a ordem, voltam às em branco e terminam no resultado', () => {
    expect(nextIndex(attempt, 0)).toBe(1);
    expect(nextIndex(attempt, 2)).toBe(1); // depois da última, a em branco
    const done = attemptOf({ items: [answeredItem(openItem(1), 'Q1-c')] });
    expect(nextIndex(done, 0)).toBeNull();
    const twoOpen = attemptOf({ items: [openItem(1), openItem(2), openItem(3)] });
    expect(skipIndex(twoOpen, 0)).toBe(1);
    expect(skipIndex(twoOpen, 2)).toBe(0);
  });

  it('teclas A–D e 1–4 viram o índice da alternativa', () => {
    expect(optionIndexFromKey('a')).toBe(0);
    expect(optionIndexFromKey('D')).toBe(3);
    expect(optionIndexFromKey('1')).toBe(0);
    expect(optionIndexFromKey('4')).toBe(3);
    expect(optionIndexFromKey('e')).toBe(-1);
    expect(optionIndexFromKey('5')).toBe(-1);
    expect(optionIndexFromKey('Enter')).toBe(-1);
  });

  it('formata a duração e compara com a tentativa anterior', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(75)).toBe('1:15');
    expect(formatDuration(3725)).toBe('1:02:05');
    expect(deltaFromPrevious({ ...attempt, scorePercent: 80, previousScorePercent: 60 })).toBe(20);
    expect(deltaFromPrevious({ ...attempt, scorePercent: 50 })).toBeNull();
  });

  it('valida a questão manual e reordena a lista', () => {
    const q = emptyDraft('k');
    expect(draftProblems(q).sort()).toEqual(['correct', 'options', 'statement']);
    const ok = {
      ...q,
      statement: 'Pergunta',
      options: ['A', 'B', 'C', 'D'],
      correctIndex: 2,
    };
    expect(draftProblems(ok)).toEqual([]);
    expect(draftProblems({ ...ok, options: ['A', 'a ', 'C', 'D'] })).toEqual(['options']);
    expect(moveItem([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    expect(moveItem([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
  });
});
