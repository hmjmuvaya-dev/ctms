import crypto from 'crypto';
import express, { Express, NextFunction, Request, Response } from 'express';
import { DatabaseSync } from 'node:sqlite';
import { attachCorrelationId } from './security/auth';
import { createCoreRoutes } from './routes/coreRoutes';
import { createPlanningAndAiRoutes } from './routes/planningAndAiRoutes';
import { createPhase1Routes } from './routes/phase1Routes';
import { createPhase2Routes } from './routes/phase2Routes';
import { createPhase3Routes } from './routes/phase3Routes';
import { createDashboardVisualRoutes } from './routes/dashboardVisualRoutes';
import { createUwsaeRoutes } from './routes/uwsaeRoutes';
import { createDataInputRoutes } from './routes/dataInputRoutes';
import { createModuleAuditRoutes } from './routes/moduleAuditRoutes';
import { createEnterpriseMasterRoutes } from './routes/enterpriseMasterRoutes';
import { createControlTowerRoutes } from './routes/controlTowerRoutes';
import { createFinancialIntelligenceRoutes } from './routes/financialIntelligenceRoutes';

function addOriginWithCloudRunPair(allowed: Set<string>, rawUrl: string): void {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('MY_')) return;
  const candidate = trimmed.includes('://') ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
    allowed.add(parsed.origin);

    // Pair AI Studio dev (`ais-dev-*`) and shared (`ais-pre-*`) Cloud Run hosts
    if (parsed.hostname.startsWith('ais-dev-')) {
      const paired = new URL(parsed.origin);
      paired.hostname = `ais-pre-${parsed.hostname.slice('ais-dev-'.length)}`;
      allowed.add(paired.origin);
    } else if (parsed.hostname.startsWith('ais-pre-')) {
      const paired = new URL(parsed.origin);
      paired.hostname = `ais-dev-${parsed.hostname.slice('ais-pre-'.length)}`;
      allowed.add(paired.origin);
    }
  } catch {
    // Ignore malformed URL entries
  }
}

function buildAllowedOrigins(): Set<string> {
  const allowed = new Set<string>(['http://localhost:3000', 'http://127.0.0.1:3000']);
  const envOrigins = [
    process.env.APP_URL,
    process.env.SHARED_APP_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ];
  for (const val of envOrigins) {
    if (val) addOriginWithCloudRunPair(allowed, val);
  }
  if (process.env.CORS_ALLOWED_ORIGINS) {
    for (const part of process.env.CORS_ALLOWED_ORIGINS.split(',')) {
      addOriginWithCloudRunPair(allowed, part);
    }
  }
  return allowed;
}

function isOriginMatchingProxyHost(origin: string, req: Request): boolean {
  const candidates = new Set<string>();
  const addHost = (raw: unknown) => {
    if (typeof raw !== 'string') return;
    const first = raw.split(',')[0]?.trim();
    if (!first || /[\s/\\]/.test(first)) return;
    candidates.add(first);
  };
  addHost(req.headers.host);
  addHost(req.headers['x-forwarded-host']);
  addHost(req.hostname);

  for (const host of candidates) {
    if (origin === `https://${host}` || origin === `http://${host}`) {
      return true;
    }
  }
  return false;
}

export function createExpressApp(db: DatabaseSync): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers compatible with AI Studio iframe & PWA
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('X-XSS-Protection', '0');
    res.setHeader('Content-Security-Policy', "base-uri 'self'; object-src 'none'; form-action 'self'");
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Strict CORS enforcement on /api (never allow wildcard '*' on authenticated endpoints)
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      const allowedOrigins = buildAllowedOrigins();
      const sameHost = isOriginMatchingProxyHost(origin, req);
      if (sameHost || allowedOrigins.has(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Correlation-Id,Accept');
        res.setHeader('Access-Control-Expose-Headers', 'X-Correlation-Id,Content-Disposition');
      } else {
        res.status(403).json({
          code: 'FORBIDDEN',
          error: 'Origin tidak diizinkan oleh kebijakan CORS.',
        });
        return;
      }
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Operational Telemetry & Latency Monitor (never breaks primary request if DB busy)
  app.use('/api', (req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      const latency = Date.now() - start;
      const status = res.statusCode;
      if (status >= 400 || latency > 800) {
        const eventType =
          status === 401 || status === 403
            ? 'AUTH_ERROR'
            : status >= 500
              ? 'DB_ERROR'
              : 'API_REQUEST';
        try {
          db.prepare(
            `INSERT INTO operational_telemetry (id, event_type, route_path, status_code, latency_ms, detail)
             VALUES (?, ?, ?, ?, ?, ?)`
          ).run(crypto.randomUUID(), eventType, req.path.slice(0, 120), status, latency, `${req.method} ${status}`);
        } catch {
          // Non-blocking telemetry
        }
      }
    });
    next();
  });

  app.use(express.json({ limit: '10mb' }));
  app.use(attachCorrelationId);

  app.use('/api', createCoreRoutes(db));
  app.use('/api', createDashboardVisualRoutes(db));
  app.use('/api', createPhase1Routes(db));
  app.use('/api', createPhase2Routes(db));
  app.use('/api', createPhase3Routes(db));
  app.use('/api', createPlanningAndAiRoutes(db));
  app.use('/api', createUwsaeRoutes(db));
  app.use('/api', createDataInputRoutes(db));
  app.use('/api', createModuleAuditRoutes(db));
  app.use('/api', createEnterpriseMasterRoutes(db));
  app.use('/api', createControlTowerRoutes(db));
  app.use('/api', createFinancialIntelligenceRoutes(db));

  // Ensure unknown /api/* routes always return structured JSON 404 rather than HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ code: 'NOT_FOUND', error: 'Endpoint API tidak ditemukan.' });
  });

  // Express JSON error boundary for malformed bodies or unexpected errors on /api/*
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Format JSON pada request body tidak valid.' });
      return;
    }
    res.status(500).json({
      code: 'INTERNAL_ERROR',
      error: 'Terjadi kesalahan internal pada server API.',
    });
  });

  return app;
}
