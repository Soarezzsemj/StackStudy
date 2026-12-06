/// <reference types="vitest" />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import { legalBuildGuard } from './src/content/legal/legalBuildGuard';
import { configDefaults } from 'vitest/config';

/** Arquivos de fonte: servidos como arquivo do próprio domínio, nunca embutidos. */
export const FONT_FILE = /\.(woff2?|ttf|otf|eot)$/i;

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env };
  const apiTarget = env.VITE_API_PROXY_TARGET || 'http://localhost:8080';

  return {
    // APP_ENV=production: o build falha se os Termos ou a Política tiverem campos pendentes.
    plugins: [react(), legalBuildGuard(env, (file) => readFileSync(file, 'utf-8'))],
    build: {
      // Fontes nunca viram data: URI no CSS (o Vite embute arquivos < 4 KB, como o subconjunto
      // cyrillic-ext da Manrope): a CSP de produção tem font-src 'self' e bloqueava (Fase 26).
      assetsInlineLimit: (file: string) => (FONT_FILE.test(file) ? false : undefined),
      rollupOptions: {
        output: {
          // Bibliotecas em arquivos próprios: mudam pouco, então ficam no cache do navegador entre
          // deploys (as telas já são separadas pelo lazy() do router).
          manualChunks: {
            react: ['react', 'react-dom', 'react-router-dom'],
            query: ['@tanstack/react-query', 'zustand'],
            i18n: ['i18next', 'react-i18next'],
            palette: ['cmdk'],
          },
        },
      },
    },
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: {
      host: true,
      port: 5173,
      strictPort: true,
      watch: env.VITE_USE_POLLING === 'true' ? { usePolling: true, interval: 300 } : undefined,
      proxy: {
        '/api': { target: apiTarget, changeOrigin: true },
      },
    },
    test: {
      exclude: [...configDefaults.exclude, 'e2e/**'],
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/test/setup.ts'],
      css: false,
      restoreMocks: true,
      unstubGlobals: true,
      // Telas inteiras digitando com userEvent no jsdom levam 2–3 s sozinhas; com todos os
      // arquivos em paralelo passavam dos 5 s padrão. Travamento de verdade ainda falha.
      testTimeout: 15_000,
    },
  };
});
