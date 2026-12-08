import { Request, Response, NextFunction } from 'express';

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

export interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
  message?: string;
}

export function isDistributedRedisConfigured(): boolean {
  return Boolean(
    process.env.RATE_LIMIT_REDIS_URL &&
      process.env.RATE_LIMIT_REDIS_URL.trim().length > 0 &&
      process.env.RATE_LIMIT_REDIS_TOKEN &&
      process.env.RATE_LIMIT_REDIS_TOKEN.trim().length > 0
  );
}

export function getRateLimiterMode(): 'redis-rest' | 'in-memory' {
  return isDistributedRedisConfigured() ? 'redis-rest' : 'in-memory';
}

export function resetInMemoryRateLimitsForTesting(): void {
  buckets.clear();
}

async function incrementRedisRestCounter(
  redisUrl: string,
  redisToken: string,
  key: string,
  windowMs: number
): Promise<{ count: number; resetAt: number }> {
  const endpoint = `${redisUrl.replace(/\/+$/, '')}/pipeline`;
  const commands = [
    ['INCR', key],
    ['PEXPIRE', key, String(windowMs), 'NX'],
    ['PTTL', key],
  ];

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${redisToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(commands),
    signal: AbortSignal.timeout(1500),
  });

  if (!resp.ok) {
    throw new Error(`Redis REST HTTP ${resp.status}`);
  }

  const results = (await resp.json()) as Array<{ result?: number | string; error?: string }>;
  if (!Array.isArray(results) || results[0]?.error) {
    throw new Error(results?.[0]?.error || 'Invalid Redis REST pipeline response');
  }

  const count = Number(results[0]?.result ?? 1);
  const ttlRaw = Number(results[2]?.result ?? windowMs);
  const ttlMs = ttlRaw > 0 ? ttlRaw : windowMs;
  return { count, resetAt: Date.now() + ttlMs };
}

function incrementInMemoryCounter(key: string, windowMs: number): { count: number; resetAt: number } {
  const now = Date.now();
  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    const fresh = { count: 1, resetAt: now + windowMs };
    buckets.set(key, fresh);
    return fresh;
  }
  existing.count += 1;
  return existing;
}

export function createRateLimiter(options: RateLimitOptions) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const execute = async () => {
      const ip = req.ip || req.socket.remoteAddress || 'unknown';
      const key = `ctms:rl:${options.keyPrefix}:${ip}`;
      const now = Date.now();

      // Periodic cleanup of expired in-memory entries
      if (buckets.size > 5000) {
        for (const [k, v] of buckets.entries()) {
          if (v.resetAt <= now) buckets.delete(k);
        }
      }

      let count: number;
      let resetAt: number;
      let storeMode: 'redis-rest' | 'in-memory' = 'in-memory';

      const redisUrl = process.env.RATE_LIMIT_REDIS_URL?.trim();
      const redisToken = process.env.RATE_LIMIT_REDIS_TOKEN?.trim();

      if (redisUrl && redisToken) {
        try {
          const dist = await incrementRedisRestCounter(redisUrl, redisToken, key, options.windowMs);
          count = dist.count;
          resetAt = dist.resetAt;
          storeMode = 'redis-rest';
        } catch {
          // Circuit-breaker fallback: never fail requests closed if Redis has a transient blip
          const local = incrementInMemoryCounter(key, options.windowMs);
          count = local.count;
          resetAt = local.resetAt;
          storeMode = 'in-memory';
        }
      } else {
        const local = incrementInMemoryCounter(key, options.windowMs);
        count = local.count;
        resetAt = local.resetAt;
      }

      const remaining = Math.max(0, options.maxRequests - count);
      const resetSeconds = Math.ceil(resetAt / 1000);
      res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(remaining));
      res.setHeader('X-RateLimit-Reset', String(resetSeconds));
      res.setHeader('X-RateLimit-Store', storeMode);

      if (count > options.maxRequests) {
        const retryAfterSec = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
        res.setHeader('Retry-After', String(retryAfterSec));
        res.status(429).json({
          code: 'RATE_LIMITED',
          error:
            options.message ||
            'Terlalu banyak permintaan dalam waktu singkat. Silakan tunggu beberapa saat sebelum mencoba lagi.',
          retryAfterSeconds: retryAfterSec,
          store: storeMode,
        });
        return;
      }

      next();
    };

    execute().catch(next);
  };
}
