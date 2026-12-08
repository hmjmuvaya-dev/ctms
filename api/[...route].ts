import type { IncomingMessage, ServerResponse } from 'http';
import type { Express } from 'express';
import { createExpressApp } from '../src/server/appFactory';
import { getDb } from '../src/server/db/database';

let cachedApp: Express | null = null;

function getExpressHandler(): Express {
  if (!cachedApp) {
    const db = getDb();
    cachedApp = createExpressApp(db);
  }
  return cachedApp;
}

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  try {
    if (req.url && !req.url.startsWith('/api')) {
      req.url = `/api${req.url.startsWith('/') ? '' : '/'}${req.url}`;
    } else if (!req.url) {
      req.url = '/api/health';
    }

    // Prevent express.json() from hanging if the serverless runtime pre-parsed req.body
    const maybeParsed = req as IncomingMessage & { body?: unknown; _body?: boolean };
    if (maybeParsed.body !== undefined && maybeParsed._body === undefined) {
      maybeParsed._body = true;
    }

    const app = getExpressHandler();
    app(req as never, res as never);
  } catch (err) {
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          code: 'SERVERLESS_INIT_ERROR',
          error: 'Gagal menginisialisasi runtime API serverless.',
          detail: err instanceof Error ? err.message : String(err),
        })
      );
    }
  }
}
