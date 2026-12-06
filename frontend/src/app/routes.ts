import type { IconName } from '@/components/ui';

export interface NavItem {
  /** Caminho da rota. */
  to: string;
  /** Chave de tradução do nome. */
  labelKey: string;
  /** Último trecho do breadcrumb (`~/stackstudy / <slug>`). */
  slug: string;
  icon: IconName;
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/', labelKey: 'nav.cockpit', slug: 'cockpit', icon: 'cockpit' },
  { to: '/stack', labelKey: 'nav.stack', slug: 'stack', icon: 'stack' },
  { to: '/schedule', labelKey: 'nav.schedule', slug: 'horarios', icon: 'calendar' },
  { to: '/deep-work', labelKey: 'nav.deepWork', slug: 'deep-work', icon: 'deepWork' },
  { to: '/flashcards', labelKey: 'nav.flashcards', slug: 'flashcards', icon: 'flashcards' },
  { to: '/quizzes', labelKey: 'nav.quizzes', slug: 'questionarios', icon: 'checklist' },
  { to: '/notebooks', labelKey: 'nav.notebooks', slug: 'cadernos', icon: 'notebook' },
  { to: '/grades', labelKey: 'nav.grades', slug: 'grades', icon: 'grades' },
  { to: '/roadmaps', labelKey: 'nav.roadmaps', slug: 'roadmaps', icon: 'roadmap' },
  { to: '/rooms', labelKey: 'nav.rooms', slug: 'rooms', icon: 'users' },
];

/** Perfil: fora do menu principal (fica no bloco do usuário, na barra lateral). */
export const PROFILE_ITEM: NavItem = {
  to: '/profile',
  labelKey: 'nav.profile',
  slug: 'profile',
  icon: 'user',
};

/** Planos e assinatura (Fase 22): fora do menu principal (cartão na barra lateral). */
export const PLAN_ITEM: NavItem = {
  to: '/plano',
  labelKey: 'nav.plan',
  slug: 'plano',
  icon: 'star',
};

/** Painel do admin: o link só aparece para quem tem papel ADMIN. */
export const ADMIN_ITEM: NavItem = {
  to: '/admin/status',
  labelKey: 'nav.admin',
  slug: 'admin/status',
  icon: 'globe',
};

export function findNavItem(pathname: string): NavItem | undefined {
  return [...NAV_ITEMS, PROFILE_ITEM, PLAN_ITEM, ADMIN_ITEM].find((item) =>
    item.to === '/' ? pathname === '/' : pathname === item.to || pathname.startsWith(`${item.to}/`),
  );
}
