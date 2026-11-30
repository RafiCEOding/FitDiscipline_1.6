
import { defineConfig } from 'vite';

const coopCoepHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig(({ mode }) => {
  const isGitHubPages = mode === 'github';

  return {
    base: isGitHubPages
      ? '/FitDiscipline_1.6/'
      : '/fitdiscipline-app/',
    build: {
      target: 'es2022',
      outDir: 'dist',
      sourcemap: true,
    },
    server: {
      port: 5173,
      strictPort: false,
      headers: coopCoepHeaders,
    },
    preview: {
      port: 4174,
      strictPort: true,
      headers: coopCoepHeaders,
    },
    worker: {
      format: 'es',
    },
  };
});
