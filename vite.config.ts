import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));

const PROXY_PATH = '/zili-proxy';

/**
 * Small same-origin fetch bridge for browser preview / Playwright.
 * Packaged Electron uses its IPC bridge, and Capacitor uses native HTTP.
 */
function devHttpBridge(): Plugin {
  const middleware = async (req: any, res: any) => {
    const target = new URL(req.url ?? '', 'http://localhost').searchParams.get('url');
    if (!target) {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: 'Missing url' }));
      return;
    }
    let parsed: URL;
    try {
      parsed = new URL(target);
    } catch {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: 'Invalid url' }));
      return;
    }
    const isLocal = ['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname);
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocal)) {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: 'Only https (or localhost http) is allowed' }));
      return;
    }
    try {
      const upstream = await fetch(parsed, {
        method: req.method === 'POST' ? 'POST' : 'GET',
        headers: { 'User-Agent': 'ZiliReader/0.1 (+https://github.com/Lyyist-am/zili-reader)' },
        signal: AbortSignal.timeout(20_000),
      });
      const body = Buffer.from(await upstream.arrayBuffer());
      res.statusCode = upstream.status;
      res.setHeader('Content-Type', upstream.headers.get('content-type') ?? 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(body);
    } catch (error) {
      res.statusCode = 502;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: error instanceof Error ? error.message : 'Upstream fetch failed' }));
    }
  };

  return {
    name: 'zili-dev-http-bridge',
    configureServer(server) {
      server.middlewares.use(PROXY_PATH, middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(PROXY_PATH, middleware);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), devHttpBridge()],
  build: {
    outDir: 'dist/renderer',
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      input: {
        main: path.resolve(root, 'index.html'),
        overlay: path.resolve(root, 'overlay.html'),
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
});
