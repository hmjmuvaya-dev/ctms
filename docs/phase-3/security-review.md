# Reviu Keamanan Tahap 3 (CTMS Enterprise Security Audit)

## 1. Ringkasan Kontrol Keamanan
| Area | Mekanisme Implementasi | Lokasi Kode |
|---|---|---|
| Autentikasi User & PIN | Username + PIN 4–8 digit (PBKDF2-SHA512 + per-user salt, brute-force lockout, HMAC session token) | `src/server/security/auth.ts` |
| Isolasi Penyimpanan Token | Bearer token hanya disimpan di memori React (`useState`), tanpa `localStorage`/`sessionStorage` | `src/App.tsx` |
| Proteksi Rahasia Server | `GEMINI_API_KEY`, `SESSION_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET` hanya diakses server-side (`process.env`). Tidak ada form UI untuk secret. | `src/server/services/aiAnalystService.ts`, `src/server/routes/phase3Routes.ts` |
| Strict CORS Whitelist | Mengizinkan hanya `APP_URL`, `http://localhost:3000`, `http://127.0.0.1:3000`, dan same-host; Origin asing ditolak `HTTP 403` | `src/server/appFactory.ts` |
| Security HTTP Headers | `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, HSTS (`vercel.json`) | `src/server/appFactory.ts`, `vercel.json` |
| Prompt Injection Guard | `sanitizePromptInput()` menyaring control characters, code fence, dan direktif override sebelum memanggil Google Gemini | `src/lib/financial-engine/phase3Engine.ts` |
| Anti-SSRF External Fetch | `validateExternalMacroUrl()` hanya mengizinkan `https://` ke host whitelist (`api.worldbank.org`, `www.antaranews.com`) | `src/server/services/macroFeedService.ts` |
| Maker ≠ Checker & Limit Otoritas | Pengaju tidak bisa menyetujui workflow sendiri (`403`); nominal di atas `approvalLimitDecimal` ditolak (`403`) | `src/server/services/phase3EnterpriseService.ts` |
| Audit Trail & Approval History | Append-only audit log dengan redaksi PIN/password dan trigger immutable pada Supabase PostgreSQL | `src/server/db/database.ts`, `supabase/migrations/0031_*.sql` |

## 2. Catatan Audit Dependensi
- Proyek menggunakan `bun.lock`. Seluruh paket runtime (`@google/genai`, `@supabase/supabase-js`, `decimal.js`, `exceljs`, `express`, `zod`, `react`) terpasang pada versi terkini tanpa rahasia tertanam dalam repositori.
