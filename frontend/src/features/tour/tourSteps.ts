import { NAV_ITEMS } from '@/app/routes';

/*
 * Passos do tour guiado (Fase 28), puros. Cada passo destaca um elemento real marcado com
 * `data-tour="<target>"`; os textos ficam em `tour.steps.<key>` nos dois idiomas.
 */

interface TourItem {
  id: string;
  /** Só aparece com a IA ligada para a conta. */
  ai?: boolean;
  /** Só aparece com a IA desligada (para a lista não ficar curta). */
  noAi?: boolean;
}

export interface TourStep {
  id: string;
  /** Valor do `data-tour` do elemento destacado. */
  target: string;
  kind: 'what' | 'screen';
  /** Chave em `tour.steps`. */
  key: string;
  /** Lista do que a pessoa encontra (passos "Na tela" das seções). */
  items: string[];
  /** Usa o texto `bodyAi` (há menção à IA). */
  aiText: boolean;
}

export function navTarget(slug: string): string {
  return `nav-${slug}`;
}

export function isNavStep(step: TourStep): boolean {
  return step.target.startsWith('nav-');
}

/** Blocos do Cockpit, na ordem do mockup. */
const COCKPIT_BLOCKS = ['today', 'deadlines', 'start', 'week'] as const;

interface Section {
  key: string;
  to: string;
  items: TourItem[];
  /** A seção tem textos próprios para quem tem IA. */
  aiWhat?: boolean;
}

/** Seções do menu, na ordem da barra lateral: um passo "o que é" e um "na tela". */
const SECTIONS: Section[] = [
  {
    key: 'stack',
    to: '/stack',
    items: [{ id: 'views' }, { id: 'subjects' }, { id: 'types' }, { id: 'due' }],
  },
  {
    key: 'schedule',
    to: '/schedule',
    items: [{ id: 'grid' }, { id: 'today' }, { id: 'conflicts' }, { id: 'export' }],
  },
  {
    key: 'deepWork',
    to: '/deep-work',
    items: [{ id: 'subject' }, { id: 'modes' }, { id: 'finish' }, { id: 'history' }],
  },
  {
    key: 'flashcards',
    to: '/flashcards',
    items: [
      { id: 'decks' },
      { id: 'review' },
      { id: 'csv', noAi: true },
      { id: 'ai', ai: true },
      { id: 'quiz', ai: true },
    ],
    aiWhat: true,
  },
  {
    key: 'quizzes',
    to: '/quizzes',
    items: [{ id: 'create' }, { id: 'play' }, { id: 'result' }],
  },
  {
    key: 'notebooks',
    to: '/notebooks',
    items: [{ id: 'editor' }, { id: 'links' }, { id: 'export' }, { id: 'ai', ai: true }],
  },
  {
    key: 'grades',
    to: '/grades',
    items: [{ id: 'rules' }, { id: 'needed' }, { id: 'whatIf' }, { id: 'absences' }],
  },
  {
    key: 'roadmaps',
    to: '/roadmaps',
    items: [{ id: 'views' }, { id: 'progress' }, { id: 'goal' }, { id: 'topic' }],
  },
  {
    key: 'rooms',
    to: '/rooms',
    items: [{ id: 'join' }, { id: 'timer' }, { id: 'ranking' }, { id: 'safety' }],
  },
];

export function tourSteps({ aiEnabled }: { aiEnabled: boolean }): TourStep[] {
  const plain = { items: [], aiText: false };
  const steps: TourStep[] = [
    { ...plain, id: 'cockpit', target: navTarget('cockpit'), kind: 'what', key: 'cockpit' },
    ...COCKPIT_BLOCKS.map(
      (block): TourStep => ({
        ...plain,
        id: block,
        target: `cockpit-${block}`,
        kind: 'screen',
        key: block,
      }),
    ),
  ];
  for (const section of SECTIONS) {
    const nav = NAV_ITEMS.find((item) => item.to === section.to);
    if (!nav) continue;
    const target = navTarget(nav.slug);
    steps.push(
      {
        id: `${section.key}-what`,
        target,
        kind: 'what',
        key: `${section.key}.what`,
        items: [],
        aiText: aiEnabled && !!section.aiWhat,
      },
      {
        id: `${section.key}-screen`,
        target,
        kind: 'screen',
        key: `${section.key}.screen`,
        items: section.items.filter((i) => (aiEnabled ? !i.noAi : !i.ai)).map((i) => i.id),
        aiText: false,
      },
    );
  }
  return steps;
}
