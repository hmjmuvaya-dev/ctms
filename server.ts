import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { createServer as createViteServer } from 'vite';
import { initDatabase } from './src/server/db/database';
import { createExpressApp } from './src/server/appFactory';

function resolveWritableViteCacheDir(): string {
  const defaultCache = path.resolve(process.cwd(), 'node_modules/.vite');
  try {
    const parent = path.dirname(defaultCache);
    if (fs.existsSync(defaultCache)) {
      fs.accessSync(defaultCache, fs.constants.W_OK | fs.constants.R_OK);
      return defaultCache;
    }
    if (fs.existsSync(parent)) {
      fs.accessSync(parent, fs.constants.W_OK | fs.constants.R_OK);
      return defaultCache;
    }
  } catch {
    // Fallback when node_modules is owned by root (e.g. non-root appuser pre-warming)
  }
  const uid = typeof process.getuid === 'function' ? String(process.getuid()) : 'user';
  const fallback = path.join(os.tmpdir(), `ctms-vite-cache-${uid}`);
  if (!fs.existsSync(fallback)) {
    fs.mkdirSync(fallback, { recursive: true });
  }
  return fallback;
}

function parseValidPort(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535) return parsed;
  return null;
}

function resolveServerPort(): number {
  const portEqArg = process.argv.find((arg) => arg.startsWith('--port='));
  if (portEqArg) {
    const parsed = parseValidPort(portEqArg.slice('--port='.length));
    if (parsed !== null) return parsed;
  }
  const portFlagIdx = process.argv.indexOf('--port');
  if (portFlagIdx !== -1) {
    const parsed = parseValidPort(process.argv[portFlagIdx + 1]);
    if (parsed !== null) return parsed;
  }
  const defaultAppPort = parseValidPort(process.env.DEFAULT_APP_PORT);
  if (defaultAppPort !== null) {
    // Behind the container reverse proxy, nginx routes traffic to DEFAULT_APP_PORT (3000)
    return defaultAppPort;
  }
  const ctmsPort = parseValidPort(process.env.CTMS_PORT);
  if (ctmsPort !== null) return ctmsPort;
  if (process.env.NODE_ENV === 'production') {
    const envPort = parseValidPort(process.env.PORT);
    if (envPort !== null) return envPort;
  }
  return 3000;
}

async function startServer() {
  const db = initDatabase();
  const app = createExpressApp(db);
  const httpServer = http.createServer(app);
  const port = resolveServerPort();
  const hmrDisabled = process.env.DISABLE_HMR === 'true';

  let viteServer: Awaited<ReturnType<typeof createViteServer>> | null = null;

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    // Avoid bundling vite.config.ts into node_modules/.vite-temp (EACCES when node_modules is read-only for appuser)
    viteServer = await createViteServer({
      configFile: false,
      root: process.cwd(),
      cacheDir: resolveWritableViteCacheDir(),
      plugins: [react(), tailwindcss()],
      resolve: {
        alias: {
          '@': path.resolve(process.cwd()),
        },
      },
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: false,
        hmr: false,
        watch: hmrDisabled ? null : undefined,
      },
      appType: 'spa',
    });

    // HMR is disabled in this runtime; provide a WebSocket-free /@vite/client shim
    // preserving style injection and no-op import.meta.hot context without failed WS connections.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
import "/@vite/env";
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== "." && url[0] !== "/") return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return pathname + "?" + queryToInject + (search ? "&" + search.slice(1) : "") + (hash || "");
}
export class ErrorOverlay extends HTMLElement {}
`.trimStart());
    });

    app.use(viteServer.middlewares);
  }

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`CTMS Enterprise server received ${signal}, shutting down cleanly...`);
    const forceTimer = setTimeout(() => {
      process.exit(0);
    }, 3000);
    forceTimer.unref();

    httpServer.close(async () => {
      try {
        if (viteServer) {
          await viteServer.close();
        }
      } catch (closeErr) {
        console.warn('Error while closing Vite middleware:', closeErr);
      }
      try {
        db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      } catch {
        // Ignore checkpoint failures on read-only or :memory: handles
      }
      try {
        db.close();
      } catch {
        // Ignore already-closed SQLite handle
      }
      clearTimeout(forceTimer);
      process.exit(0);
    });
    httpServer.closeIdleConnections?.();
  };

  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));

  httpServer.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`Port ${port} is already in use. Cannot bind CTMS Enterprise server.`);
    } else {
      console.error('CTMS Enterprise HTTP server error:', err);
    }
    process.exit(1);
  });

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`CTMS Enterprise server listening on http://0.0.0.0:${port}`);
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection in CTMS Enterprise server:', reason);
});

process.on('uncaughtException', (err: NodeJS.ErrnoException) => {
  // Ignore transient socket resets from pre-warming probes
  if (err && (err.code === 'ECONNRESET' || err.code === 'EPIPE' || err.code === 'ECANCELED')) {
    return;
  }
  console.error('Uncaught exception in CTMS Enterprise server:', err);
  process.exit(1);
});

startServer().catch((err) => {
  console.error('Failed to start CTMS Enterprise server:', err);
  process.exit(1);
});
