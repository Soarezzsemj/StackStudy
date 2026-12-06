import { lazy } from 'react';

/*
 * Code splitting por rota: cada tela vira um arquivo .js próprio, baixado ao abrir a tela.
 * Login e cadastro ficam no pacote inicial (são a primeira coisa que aparece). Enquanto a tela
 * carrega, o AppShell mostra um esqueleto (Suspense em volta do Outlet).
 */
export const CockpitPage = lazy(() =>
  import('@/features/cockpit/CockpitPage').then((m) => ({ default: m.CockpitPage })),
);
export const StackPage = lazy(() =>
  import('@/features/stack/StackPage').then((m) => ({ default: m.StackPage })),
);
export const SchedulePage = lazy(() =>
  import('@/features/schedule/SchedulePage').then((m) => ({ default: m.SchedulePage })),
);
export const NotebooksPage = lazy(() =>
  import('@/features/notebooks/NotebooksPage').then((m) => ({ default: m.NotebooksPage })),
);
export const DeepWorkPage = lazy(() =>
  import('@/features/deepwork/DeepWorkPage').then((m) => ({ default: m.DeepWorkPage })),
);
export const FlashcardsPage = lazy(() =>
  import('@/features/flashcards/FlashcardsPage').then((m) => ({ default: m.FlashcardsPage })),
);
export const DeckPage = lazy(() =>
  import('@/features/flashcards/DeckPage').then((m) => ({ default: m.DeckPage })),
);
export const ReviewPage = lazy(() =>
  import('@/features/flashcards/ReviewPage').then((m) => ({ default: m.ReviewPage })),
);
export const GradesPage = lazy(() =>
  import('@/features/grades/GradesPage').then((m) => ({ default: m.GradesPage })),
);
export const ProfilePage = lazy(() =>
  import('@/features/profile/ProfilePage').then((m) => ({ default: m.ProfilePage })),
);
export const NotFoundPage = lazy(() =>
  import('@/pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })),
);
export const DesignPage = lazy(() =>
  import('@/pages/DesignPage').then((m) => ({ default: m.DesignPage })),
);
export const SignupPage = lazy(() =>
  import('@/features/auth/signup/SignupPage').then((m) => ({ default: m.SignupPage })),
);
export const RoomsPage = lazy(() =>
  import('@/features/rooms/RoomsPage').then((m) => ({ default: m.RoomsPage })),
);
export const RoadmapsPage = lazy(() =>
  import('@/features/roadmaps/RoadmapsPage').then((m) => ({ default: m.RoadmapsPage })),
);
export const AdminStatusPage = lazy(() =>
  import('@/features/admin/AdminStatusPage').then((m) => ({ default: m.AdminStatusPage })),
);
export const LegalPage = lazy(() =>
  import('@/pages/LegalPage').then((m) => ({ default: m.LegalPage })),
);
// Fase 19: estudo com IA (envio de material) e questionário.
export const StudyAiPage = lazy(() =>
  import('@/features/studyai/StudyAiPage').then((m) => ({ default: m.StudyAiPage })),
);
// Fase 27: Questionários como área própria.
export const QuizzesPage = lazy(() =>
  import('@/features/quizzes/QuizzesPage').then((m) => ({ default: m.QuizzesPage })),
);
export const QuizNewPage = lazy(() =>
  import('@/features/quizzes/QuizNewPage').then((m) => ({ default: m.QuizNewPage })),
);
export const QuizDetailPage = lazy(() =>
  import('@/features/quizzes/QuizDetailPage').then((m) => ({ default: m.QuizDetailPage })),
);
export const LegacyQuizAttemptRedirect = lazy(() =>
  import('@/features/quizzes/QuizDetailPage').then((m) => ({
    default: m.LegacyQuizAttemptRedirect,
  })),
);
export const QuizPlayPage = lazy(() =>
  import('@/features/quizzes/QuizPlayPage').then((m) => ({ default: m.QuizPlayPage })),
);
export const QuizResultPage = lazy(() =>
  import('@/features/quizzes/QuizResultPage').then((m) => ({ default: m.QuizResultPage })),
);
export const StudyPlanPage = lazy(() =>
  import('@/features/studyplan/StudyPlanPage').then((m) => ({ default: m.StudyPlanPage })),
);
export const PlansPage = lazy(() =>
  import('@/features/billing/PlansPage').then((m) => ({ default: m.PlansPage })),
);
export const PublicPlansPage = lazy(() =>
  import('@/features/billing/PlansPage').then((m) => ({ default: m.PublicPlansPage })),
);
export const ManageSubscriptionPage = lazy(() =>
  import('@/features/billing/ManageSubscriptionPage').then((m) => ({
    default: m.ManageSubscriptionPage,
  })),
);
