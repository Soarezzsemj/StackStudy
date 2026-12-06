import { describe, expect, it } from 'vitest';
import type { QuestionDraft } from '@/lib/api/material';
import type { QuizAttempt, QuizItem } from '@/lib/api/quiz';
import {
  currentItem,
  isFinished,
  optionText,
  percent,
  topicsByAccuracy,
  wrongItems,
} from '@/features/quiz/quizLogic';
import {
  acceptAttribute,
  backWithSource,
  canGenerate,
  clampCount,
  extensionOf,
  questionIsValid,
  questionsToSave,
  validateFile,
} from './studyAiLogic';

const config = { types: ['pdf', 'pptx', 'docx'], maxBytes: 5 * 1024 * 1024 };

describe('validateFile', () => {
  it('aceita os três tipos (e .ppsx) dentro do limite', () => {
    expect(validateFile({ name: 'Aula 07.PDF', size: 1000 }, config)).toBeNull();
    expect(validateFile({ name: 'slides.pptx', size: 1000 }, config)).toBeNull();
    expect(validateFile({ name: 'show.ppsx', size: 1000 }, config)).toBeNull();
    expect(validateFile({ name: 'texto.docx', size: 1000 }, config)).toBeNull();
  });

  it('recusa tipo, tamanho e arquivo vazio antes de enviar', () => {
    expect(validateFile({ name: 'foto.png', size: 10 }, config)).toBe('type');
    expect(validateFile({ name: 'sem-extensao', size: 10 }, config)).toBe('type');
    expect(validateFile({ name: 'grande.pdf', size: 5 * 1024 * 1024 + 1 }, config)).toBe('size');
    expect(validateFile({ name: 'vazio.pdf', size: 0 }, config)).toBe('empty');
  });

  it('extensão e accept', () => {
    expect(extensionOf('a.b.DOCX')).toBe('docx');
    expect(extensionOf('nada')).toBe('');
    expect(acceptAttribute(config.types)).toBe('.pdf,.pptx,.docx');
  });
});

const question = (over: Partial<QuestionDraft> = {}): QuestionDraft => ({
  statement: 'Qual?',
  options: ['A', 'B', 'C', 'D'],
  correctIndex: 1,
  explanation: 'Porque B.',
  topic: 'Tópico',
  source: 3,
  difficulty: 'MEDIUM',
  ...over,
});

describe('revisão', () => {
  it('questão editada precisa de 4 alternativas distintas e preenchidas', () => {
    expect(questionIsValid(question())).toBe(true);
    expect(questionIsValid(question({ options: ['A', 'a ', 'C', 'D'] }))).toBe(false);
    expect(questionIsValid(question({ options: ['A', '', 'C', 'D'] }))).toBe(false);
    expect(questionIsValid(question({ statement: '  ' }))).toBe(false);
    expect(questionIsValid(question({ explanation: '' }))).toBe(false);
  });

  it('questões vão para o banco com a fonte e o tipo de fonte', () => {
    const [saved] = questionsToSave([question({ statement: ' Qual? ' })], 'SLIDE');
    expect(saved).toEqual({
      statement: 'Qual?',
      options: ['A', 'B', 'C', 'D'],
      correctIndex: 1,
      explanation: 'Porque B.',
      topic: 'Tópico',
      sourceKind: 'SLIDE',
      sourceNumber: 3,
      difficulty: 'MEDIUM',
    });
  });

  it('o verso da carta leva a fonte numa linha própria', () => {
    expect(backWithSource(' Resposta ', 'Fonte: aula.pdf · pág. 2')).toBe(
      'Resposta\n\nFonte: aula.pdf · pág. 2',
    );
  });

  it('só gera com algum tipo, quantidades na faixa e pelo menos um tópico', () => {
    const limits = { maxFlashcards: 30, maxQuestions: 20 };
    const choice = {
      flashcards: true,
      flashcardCount: 10,
      questions: false,
      questionCount: 5,
      difficulty: 'MEDIUM' as const,
    };
    expect(canGenerate(choice, ['T'], limits)).toBe(true);
    expect(canGenerate(choice, [], limits)).toBe(false);
    expect(canGenerate({ ...choice, flashcards: false }, ['T'], limits)).toBe(false);
    expect(canGenerate({ ...choice, flashcardCount: 31 }, ['T'], limits)).toBe(false);
    expect(clampCount('50', 30)).toBe(30);
    expect(clampCount('', 30)).toBe(1);
    expect(clampCount('-3', 30)).toBe(1);
  });
});

const item = (over: Partial<QuizItem>): QuizItem => ({
  id: 'i',
  position: 1,
  questionId: 'q',
  statement: 'S',
  topic: 'T',
  difficulty: 'MEDIUM',
  options: [
    { id: 'o1', text: 'Um' },
    { id: 'o2', text: 'Dois' },
  ],
  answered: false,
  reported: false,
  flagged: false,
  ...over,
});

describe('questionário', () => {
  const attempt: QuizAttempt = {
    id: 'a',
    createdAt: '2026-11-30T10:00:00Z',
    total: 3,
    answered: 2,
    correct: 1,
    elapsedSeconds: 0,
    items: [
      item({ id: 'i1', answered: true, correct: true, topic: 'Leis' }),
      item({ id: 'i2', answered: true, correct: false, topic: 'Ética' }),
      item({ id: 'i3' }),
    ],
    byTopic: [],
  };

  it('uma questão por vez: a primeira sem resposta', () => {
    expect(currentItem(attempt)?.id).toBe('i3');
    expect(isFinished(attempt)).toBe(false);
    expect(isFinished({ ...attempt, answered: 3 })).toBe(true);
    expect(wrongItems(attempt).map((i) => i.id)).toEqual(['i2']);
  });

  it('texto da alternativa pelo id e percentual como o servidor', () => {
    expect(optionText(attempt.items[0]!, 'o2')).toBe('Dois');
    expect(optionText(attempt.items[0]!, undefined)).toBe('');
    expect(percent(2, 3)).toBe(67);
    expect(percent(0, 0)).toBe(0);
  });

  it('tópicos do pior para o melhor', () => {
    const rows = topicsByAccuracy([
      { topic: 'Bom', answered: 2, correct: 2 },
      { topic: 'Fraco', answered: 4, correct: 1 },
      { topic: 'Médio', answered: 2, correct: 1 },
    ]);
    expect(rows.map((r) => r.topic)).toEqual(['Fraco', 'Médio', 'Bom']);
    expect(rows[0]!.percent).toBe(25);
  });
});
