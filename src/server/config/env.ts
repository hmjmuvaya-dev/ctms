import crypto from 'crypto';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.string().optional(),
  APP_URL: z.string().optional(),
  SHARED_APP_URL: z.string().optional(),
  NEXT_PUBLIC_APP_URL: z.string().optional(),
  CORS_ALLOWED_ORIGINS: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  SESSION_SECRET: z.string().optional(),
  CTMS_ADMIN_BOOTSTRAP_PASSCODE: z.string().optional(),
  CTMS_REQUIRE_BOOTSTRAP_PASSCODE: z.string().optional(),
  CTMS_DB_PATH: z.string().optional(),
  CTMS_ATTACHMENT_DIR: z.string().optional(),
  VERCEL: z.string().optional(),
  VERCEL_URL: z.string().optional(),
  VERCEL_BRANCH_URL: z.string().optional(),
  VERCEL_PROJECT_PRODUCTION_URL: z.string().optional(),
  NEXT_PUBLIC_SUPABASE_URL: z.string().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional(),
  SUPABASE_URL: z.string().optional(),
  SUPABASE_ANON_KEY: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  REQUIRE_SUPABASE_READY: z.string().optional(),
  RATE_LIMIT_REDIS_URL: z.string().optional(),
  RATE_LIMIT_REDIS_TOKEN: z.string().optional(),
});

export interface ServerEnvironmentStatus {
  nodeEnv: 'development' | 'production' | 'test';
  runtime: 'vercel_serverless' | 'node_server';
  ephemeralStorage: boolean;
  requireBootstrapPasscode: boolean;
  supabaseConfigured: boolean;
  supabaseServiceRoleConfigured: boolean;
  requireSupabaseReady: boolean;
  sessionSecretConfigured: boolean;
  geminiConfigured: boolean;
  redisConfigured: boolean;
  missingRequired: string[];
}

export function isBootstrapPasscodeRequired(): boolean {
  if (process.env.CTMS_REQUIRE_BOOTSTRAP_PASSCODE !== 'true') {
    return false;
  }
  const passcode = process.env.CTMS_ADMIN_BOOTSTRAP_PASSCODE?.trim();
  return Boolean(passcode && !passcode.startsWith('MY_'));
}

export function validateServerEnvironment(): ServerEnvironmentStatus {
  const parsed = envSchema.parse(process.env);
  const supabaseUrl = parsed.SUPABASE_URL || parsed.NEXT_PUBLIC_SUPABASE_URL || '';
  const supabaseAnon = parsed.SUPABASE_ANON_KEY || parsed.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  const serviceRole = parsed.SUPABASE_SERVICE_ROLE_KEY || '';
  const requireSupabaseReady = parsed.REQUIRE_SUPABASE_READY === 'true';
  const isVercel = parsed.VERCEL === '1';

  const supabaseConfigured = Boolean(supabaseUrl.trim() && supabaseAnon.trim());
  const supabaseServiceRoleConfigured = Boolean(supabaseUrl.trim() && serviceRole.trim());
  const sessionSecretConfigured = Boolean(parsed.SESSION_SECRET && parsed.SESSION_SECRET.trim().length >= 16);
  const geminiConfigured = Boolean(parsed.GEMINI_API_KEY && parsed.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');
  const redisConfigured = Boolean(parsed.RATE_LIMIT_REDIS_URL?.trim() && parsed.RATE_LIMIT_REDIS_TOKEN?.trim());

  const missingRequired: string[] = [];
  if (requireSupabaseReady) {
    if (!supabaseUrl.trim()) missingRequired.push('SUPABASE_URL');
    if (!supabaseAnon.trim()) missingRequired.push('SUPABASE_ANON_KEY');
    if (!serviceRole.trim()) missingRequired.push('SUPABASE_SERVICE_ROLE_KEY');
  }

  return {
    nodeEnv: parsed.NODE_ENV,
    runtime: isVercel ? 'vercel_serverless' : 'node_server',
    ephemeralStorage: isVercel && !supabaseConfigured,
    requireBootstrapPasscode: isBootstrapPasscodeRequired(),
    supabaseConfigured,
    supabaseServiceRoleConfigured,
    requireSupabaseReady,
    sessionSecretConfigured,
    geminiConfigured,
    redisConfigured,
    missingRequired,
  };
}

const EPHEMERAL_ENCRYPTION_KEY = crypto.randomBytes(32);

function getBankEncryptionKey(): Buffer {
  const secret = process.env.SESSION_SECRET?.trim();
  if (secret && secret.length >= 16) {
    return crypto.createHash('sha256').update(`ctms-bank-key:${secret}`).digest();
  }
  return EPHEMERAL_ENCRYPTION_KEY;
}

export function maskAccountNumber(accountNumber: string): string {
  const clean = accountNumber.trim();
  if (clean.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

export function encryptAccountNumber(accountNumber: string): string {
  const key = getBankEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(accountNumber, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${authTag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptAccountNumber(payload: string): string | null {
  try {
    const [ivB64, tagB64, dataB64] = payload.split('.');
    if (!ivB64 || !tagB64 || !dataB64) return null;
    const key = getBankEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64url')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}
