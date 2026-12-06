import { Suspense } from 'react';
import { createBrowserRouter, Navigate, Outlet, type RouteObject } from 'react-router-dom';
import { AppShell } from '@/components/shell/AppShell';
import { RouteFallback } from '@/components/shell/RouteFallback';
import { RedirectIfAuthenticated, RequireAuth } from '@/features/auth/RequireAuth';
import { LoginPage } from '@/features/auth/LoginPage';
import { VerifyEmailPage } from '@/features/auth/VerifyEmailPage';
import { GoogleSignupPage } from '@/features/auth/GoogleSignupPage';
import { RouteErrorPage } from '@/pages/RouteErrorPage';
import { PublicPage } from '@/pages/PublicPage';
import { LEGAL_DOCUMENTS } from '@/content/legal/documents';
import { LegacyRedirect } from '@/pages/LegacyRedirect';
import {
  AdminStatusPage,
  RoadmapsPage,
  RoomsPage,
  SignupPage,
  CockpitPage,
  DeckPage,
  DeepWorkPage,
  DesignPage,
  FlashcardsPage,
  GradesPage,
  LegalPage,
  NotFoundPage,
  ProfilePage,
  ReviewPage,
  NotebooksPage,
  LegacyQuizAttemptRedirect,
  QuizDetailPage,
  QuizNewPage,
  QuizPlayPage,
  QuizResultPage,
  QuizzesPage,
  StudyAiPage,
  StudyPlanPage,
  PlansPage,
  PublicPlansPage,
  ManageSubscriptionPage,
  SchedulePage,
  StackPage,
} from './lazyPages';

export const routes: RouteObject[] = [
  {
    // Raiz só para a página de erro valer em todas as rotas (erro de render ou de chunk).
    element: <Outlet />,
    errorElement: <RouteErrorPage />,
    children: [
      {
        element: <RedirectIfAuthenticated />,
        children: [
          { path: '/login', element: <LoginPage /> },
          // Cadastro em 3 passos (Fase 11); o endereço antigo continua valendo.
          {
            path: '/signup',
            element: (
              <Suspense fallback={<RouteFallback />}>
                <SignupPage />
              </Suspense>
            ),
          },
          { path: '/register', element: <Navigate to="/signup" replace /> },
          { path: '/verify-email', element: <VerifyEmailPage /> },
          // Cadastro pelo Google (Fase 21): 18+ e aceite antes de a conta existir.
          { path: '/signup/google', element: <GoogleSignupPage /> },
        ],
      },
      // Endereços antigos dos documentos legais (Fase 7) continuam valendo.
      { path: LEGAL_DOCUMENTS.terms.legacyPath, element: <LegacyRedirect to="terms" /> },
      { path: LEGAL_DOCUMENTS.privacy.legacyPath, element: <LegacyRedirect to="privacy" /> },
      // Públicas, com ou sem login.
      {
        element: <PublicPage />,
        children: [
          { path: LEGAL_DOCUMENTS.terms.path, element: <LegalPage kind="terms" /> },
          { path: LEGAL_DOCUMENTS.privacy.path, element: <LegalPage kind="privacy" /> },
          // Rota interna para conferir o design system (sem login e sem dados).
          { path: '/_design', element: <DesignPage /> },
          // Planos (Fase 22): pública, sem login.
          { path: '/planos', element: <PublicPlansPage /> },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AppShell />,
            children: [
              { path: '/', element: <CockpitPage /> },
              { path: '/stack', element: <StackPage /> },
              { path: '/schedule', element: <SchedulePage /> },
              { path: '/notebooks', element: <NotebooksPage /> },
              { path: '/notebooks/:noteId', element: <NotebooksPage /> },
              { path: '/deep-work', element: <DeepWorkPage /> },
              { path: '/flashcards', element: <FlashcardsPage /> },
              { path: '/flashcards/decks/:deckId', element: <DeckPage /> },
              { path: '/flashcards/review', element: <ReviewPage /> },
              { path: '/flashcards/ia', element: <StudyAiPage /> },
              // Questionários (Fase 27): área própria; os endereços antigos redirecionam.
              { path: '/flashcards/quiz', element: <Navigate to="/quizzes" replace /> },
              {
                path: '/flashcards/quiz/:attemptId',
                element: <LegacyQuizAttemptRedirect />,
              },
              { path: '/quizzes', element: <QuizzesPage /> },
              { path: '/quizzes/new', element: <QuizNewPage /> },
              { path: '/quizzes/:id', element: <QuizDetailPage /> },
              { path: '/quizzes/:id/play', element: <QuizPlayPage /> },
              { path: '/quizzes/:id/result', element: <QuizResultPage /> },
              // Plano de estudo (Fase 20), só com a IA ligada para o usuário.
              { path: '/flashcards/plan', element: <StudyPlanPage /> },
              { path: '/flashcards/plan/:planId', element: <StudyPlanPage /> },
              // Planos e assinatura (Fase 22).
              { path: '/plano', element: <PlansPage /> },
              { path: '/plano/assinatura', element: <ManageSubscriptionPage /> },
              { path: '/grades', element: <GradesPage /> },
              { path: '/profile', element: <ProfilePage /> },
              { path: '/roadmaps', element: <RoadmapsPage /> },
              { path: '/rooms', element: <RoomsPage /> },
              { path: '/rooms/:id', element: <RoomsPage /> },
              { path: '/roadmaps/:slug', element: <RoadmapsPage /> },
              // A página confere o papel (403 sem piscar); o servidor confere de novo.
              { path: '/admin/status', element: <AdminStatusPage /> },
              { path: '*', element: <NotFoundPage /> },
            ],
          },
        ],
      },
    ],
  },
];

export const createRouter = () => createBrowserRouter(routes);
