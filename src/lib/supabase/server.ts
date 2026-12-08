import { createClient, SupabaseClient } from '@supabase/supabase-js';

export function getSupabaseServerConfig(): {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
  configured: boolean;
  serviceRoleConfigured: boolean;
} {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return {
    url,
    anonKey,
    serviceRoleKey,
    configured: Boolean(url && anonKey),
    serviceRoleConfigured: Boolean(url && serviceRoleKey),
  };
}

export function createSupabaseAnonServerClient(accessToken?: string): SupabaseClient {
  const cfg = getSupabaseServerConfig();
  if (!cfg.configured) {
    throw new Error(
      'Konfigurasi Supabase server belum lengkap (SUPABASE_URL / SUPABASE_ANON_KEY). Operasi database dihentikan.'
    );
  }
  return createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : undefined,
  });
}

export function createSupabaseServiceRoleClient(): SupabaseClient {
  const cfg = getSupabaseServerConfig();
  if (!cfg.serviceRoleConfigured) {
    throw new Error(
      'SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi pada server. Tidak dapat menjalankan privileged admin client.'
    );
  }
  return createClient(cfg.url, cfg.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
