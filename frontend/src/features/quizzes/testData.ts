import type { QuizAttempt, QuizItem } from '@/lib/api/quiz';
import type { QuizCard } from '@/lib/api/quizzes';

// Dados de teste dos Questionários (Fase 27). Só os testes importam este arquivo.

export const options = (n: number) => [
  { id: `Q${n}-c`, text: `Q${n} certa` },
  { id: `Q${n}-x`, text: `Q${n} errada` },
  { id: `Q${n}-y`, text: `Q${n} outra` },
  { id: `Q${n}-z`, text: `Q${n} mais uma` },
];

export const openItem = (n: number, topic = 'Ética'): QuizItem => ({
  id: `it-${n}`,
  position: n,
  questionId: `q-${n}`,
  statement: `Enunciado ${n}`,
  topic,
  difficulty: 'MEDIUM',
  options: options(n),
  answered: false,
  reported: false,
  flagged: false,
});

export const answeredItem = (item: QuizItem, chosen: string): QuizItem => ({
  ...item,
  answered: true,
  chosenOptionId: chosen,
  correct: chosen.endsWith('-c'),
  correctOptionId: `Q${item.position}-c`,
  explanation: `Explicação ${item.position}`,
});

export const attemptOf = (over: Partial<QuizAttempt> & { items: QuizItem[] }): QuizAttempt => ({
  id: 'a1',
  quizId: 'z1',
  quizTitle: 'Biologia celular',
  createdAt: '2026-12-01T12:00:00Z',
  total: over.items.length,
  answered: over.items.filter((i) => i.answered).length,
  correct: over.items.filter((i) => i.correct).length,
  elapsedSeconds: 0,
  byTopic: [],
  ...over,
});

export const card = (over: Partial<QuizCard> = {}): QuizCard => ({
  id: 'z1',
  title: 'Biologia celular',
  subjectId: 's1',
  subjectName: 'Biologia',
  subjectColor: '#6aa7ff',
  origin: 'AI',
  questionCount: 5,
  createdAt: '2026-12-01T12:00:00Z',
  ...over,
});
