/**
 * serve-dist.mjs — penyaji `dist/` untuk uji laptop & dokumentasi hosting.
 *
 * Kenapa tidak pakai `vite preview`? Header COOP/COEP WAJIB ada di SEMUA
 * respons agar WASM multithread MediaPipe (SharedArrayBuffer) bisa jalan,
 * dan `preview.headers` Vite ternyata hanya ditempel pada respons fallback
 * SPA — bukan pada file statis. Server mungil ini menempelkannya di semua.
 *
 * Header yang SAMA persis harus dipasang di hosting produksi/Laragon
 * (lihat catatan COOP/COEP di BLUEPRINT-PWA.md §9).
 *
 * Pakai:  npm run serve        (port 4174)
 *         node scripts/serve-dist.mjs [port]
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const PORT = Number(process.argv[2] ?? process.env.PORT ?? 4174);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.task': 'application/octet-stream',
};

function contentType(filePath) {
  return MIME[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
}

function setSecurityHeaders(res) {
  // WAJIB untuk SharedArrayBuffer (WASM threads MediaPipe).
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://localhost');
    let rel = decodeURIComponent(url.pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    let filePath = path.normalize(path.join(ROOT, rel));

    // Cegah path traversal keluar dari dist/.
    if (!filePath.startsWith(ROOT)) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('Forbidden');
      return;
    }

    try {
      const st = await stat(filePath);
      if (st.isDirectory()) filePath = path.join(filePath, 'index.html');
    } catch {
      // SPA fallback: rute tak dikenal -> index.html (router di klien).
      filePath = path.join(ROOT, 'index.html');
    }

    const body = await readFile(filePath);
    setSecurityHeaders(res);
    res.writeHead(200, {
      'Content-Type': contentType(filePath),
      'Content-Length': body.length,
      'Cache-Control': filePath.endsWith('sw.js') ? 'no-cache' : 'public, max-age=3600',
    });
    res.end(body);
  } catch (err) {
    setSecurityHeaders(res);
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end(`Server error: ${err instanceof Error ? err.message : String(err)}`);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[serve-dist] http://localhost:${PORT}  (root: ${ROOT})`);
});
