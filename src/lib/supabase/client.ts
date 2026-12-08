import { createClient, SupabaseClient } from '@supabase/supabase-js';

let browserClient: SupabaseClient | null = null;

export function getSupabaseBrowserConfig(): { url: string; anonKey: string; configured: boolean } {
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  const url = metaEnv.VITE_SUPABASE_URL || metaEnv.NEXT_PUBLIC_SUPABASE_URL || '';
  const anonKey = metaEnv.VITE_SUPABASE_ANON_KEY || metaEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  return {
    url: url.trim(),
    anonKey: anonKey.trim(),
    configured: Boolean(url.trim() && anonKey.trim()),
  };
}

export function createSupabaseBrowserClient(): SupabaseClient {
  if (browserClient) return browserClient;
  const cfg = getSupabaseBrowserConfig();
  if (!cfg.configured) {
    throw new Error(
      'Konfigurasi Supabase client belum diatur (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY). Tidak ada fallback data palsu.'
    );
  }
  browserClient = createClient(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: true,
    },
  });
  return browserClient;
}
