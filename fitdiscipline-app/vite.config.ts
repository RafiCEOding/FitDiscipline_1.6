import { defineConfig } from 'vite';

/**
 * COOP/COEP WAJIB untuk MediaPipe WASM multithread (SharedArrayBuffer).
 * Tanpa header ini, PoseLandmarker gagal init dan skeleton tidak muncul.
 * Berlaku di dev, preview, DAN hosting produksi/Laragon (§9).
 */
const coopCoepHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  // Di-host sebagai subfolder Laragon: http://localhost/fitdiscipline-app/
  // (dan http://<LAN-IP>/fitdiscipline-app/ untuk HP). Base absolut ini
  // membuat asset JS/CSS otomatis berprefix benar. Lihat juga index.html,
  // manifest, sw.js, dan APP_BASE di kode src.
  base: '/fitdiscipline-app/',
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
});
