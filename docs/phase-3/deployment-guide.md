# Panduan Deployment Produksi (Vercel + Supabase PostgreSQL)

## 1. Konfigurasi `vercel.json`
File `/vercel.json` telah dikonfigurasi dengan:
- Build Vite SPA (`npm run build` -> `dist/`)
- Security headers (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`, `Cache-Control: no-store` untuk `/api/*`)
- Cron harian sinkronisasi makro: `0 1 * * *` -> `/api/phase3/macro/sync-cron` (memerlukan header `Authorization: Bearer <CRON_SECRET>`).

## 2. Environment Variables Wajib di Produksi
Lihat `/.env.example` untuk daftar lengkap tanpa nilai rahasia:
- `GEMINI_API_KEY` — Kunci Google Gemini server-side.
- `APP_URL` — Domain produksi utama (untuk whitelist CORS).
- `SESSION_SECRET` — Rahasia penanda tangan token sesi HMAC.
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `REQUIRE_SUPABASE_READY=true`.
- `CRON_SECRET` — Rahasia otorisasi cron Vercel untuk `/api/phase3/macro/sync-cron`.

## 3. Langkah Migrasi Database Supabase Cloud
Jalankan seluruh **32 file migrasi** secara berurutan di `/supabase/migrations/` (`0001_init_core_extensions_and_tenants.sql` hingga `0032_phase3_reporting_import_connectors_rls.sql`) melalui Supabase CLI (`supabase db push`) sebelum membuka trafik produksi.
