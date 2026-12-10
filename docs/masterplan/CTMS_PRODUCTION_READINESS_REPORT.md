# CTMS Enterprise — Production Readiness Assessment

**Tanggal:** 2026-12-08  

## 1. Checklist Kesiapan Produksi (17 Kriteria)
| # | Kriteria | Status | Keterangan |
| ---: | :--- | :---: | :--- |
| 1 | Build produksi Vite + PWA bersih | **PASS** | Terverifikasi lewat `compile_applet` |
| 2 | TypeScript strict typecheck 0 error | **PASS** | Terverifikasi lewat `lint_applet` (`tsc --noEmit`) |
| 3 | Automated test suite lulus 100% | **PASS** | **22/22 suite · 150/150 uji lulus** |
| 4 | Presisi desimal keuangan (`Decimal.js`) | **PASS** | Teruji hingga `1000000000000000.00` (0 float drift) |
| 5 | Format Rupiah EYD V konsisten | **PASS** | `Rp1.500.000`, `-Rp1.250.000`, `Rp0` |
| 6 | Migrasi SQLite berurutan tanpa gap | **PASS** | `0001`–`0020` (20 migrasi, 0 gap) |
| 7 | Migrasi Supabase PG berurutan tanpa gap | **PASS** | `0001`–`0043` (43 migrasi, 0 gap) |
| 8 | Cakupan RLS PostgreSQL 100% | **PASS** | **207/207 tabel** terlindungi RLS |
| 9 | Paritas skema SQLite ↔ PG terotomasi | **PASS** | **100% core parity** (0 unexplained gap) |
| 10 | Isolasi multi-tenant & entity ownership | **PASS** | Verifikasi `companies(id, tenant_id)` aktif di semua rute |
| 11 | *Segregation of Duties* (SoD) | **PASS** | Aktif di Approval, Control Tower & Decision Center |
| 12 | Jejak audit *append-only* | **PASS** | 8 trigger SQLite + 6 trigger PostgreSQL |
| 13 | Tidak ada kredensial/API key di klien | **PASS** | Proxy server `/api/*` + `secretRedactor.ts` |
| 14 | Endpoint health & readiness | **PASS** | `GET /api/health` & `GET /api/ready` |
| 15 | Distributed rate limiter (Redis REST) | **CREDENTIAL-GATED** | Opsional via `RATE_LIMIT_REDIS_URL` & `RATE_LIMIT_REDIS_TOKEN` (in-memory aktif) |
| 16 | Bank H2H / SNAP BI & ERP Live | **CREDENTIAL-GATED** | Menunggu kredensial partner & sertifikat mTLS |
| 17 | Backup / DR & Cloud Cutover Supabase | **CREDENTIAL-GATED** | Menunggu kredensial proyek Supabase produksi |

## 2. Daftar Variabel Lingkungan (`.env.example` — Nama Kunci Saja)
- `GEMINI_API_KEY`
- `APP_URL`
- `SHARED_APP_URL`
- `CORS_ALLOWED_ORIGINS`
- `SESSION_SECRET`
- `CTMS_REQUIRE_BOOTSTRAP_PASSCODE`
- `CTMS_ADMIN_BOOTSTRAP_PASSCODE`
- `CTMS_DB_PATH`
- `CTMS_ATTACHMENT_DIR`
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `REQUIRE_SUPABASE_READY`
- `RATE_LIMIT_REDIS_URL`
- `RATE_LIMIT_REDIS_TOKEN`
- `CRON_SECRET`
- `CTMS_PORT`
- `CTMS_BACKUP_DIR`
- `CTMS_REQUIRE_LOGIN`
- `DISABLE_HMR`
- `NEXT_PUBLIC_APP_URL`
- `SMTP_HOST`
- `PG_HMAC_TEST_SECRET`
