# Security Checklist — Phase 1 CTMS Enterprise

1. **Autentikasi & Manajemen Sesi**
   - Kata sandi di-hash menggunakan Node `crypto.scrypt` dengan salt acak (`src/server/security/auth.ts`) — **VERIFIED**.
   - Session token ditukar melalui SHA-256 hash di tabel `user_sessions` dan disimpan **hanya di memori client** (tanpa `localStorage`/`sessionStorage`) — **VERIFIED**.
   - Pengguna non-aktif (`is_active = 0`) ditolak saat login dan seluruh sesinya dicabut otomatis — **VERIFIED**.
2. **Isolasi Multi-Tenant & RBAC**
   - Setiap endpoint terproteksi memvalidasi bearer token + scope `(tenantId, companyId, module, action)` di server — **VERIFIED**.
   - Cross-company read/write oleh user terbatasi mengembalikan HTTP `403` — **VERIFIED (`apiSecurityIntegration.test.ts`)**.
3. **Perlindungan Data Bank & Audit Trail**
   - Nomor rekening dienkripsi AES-256-GCM (`account_number_encrypted`) dan di-mask (`******7890`) di `account_number_masked` serta payload UI untuk role tanpa hak penuh — **VERIFIED (`e2eWorkflow.test.ts`)**.
   - `recordAuditLog()` menyensor field sensitif (`password`, `token`, `secret`, `accountNumberEncrypted`, `passcode`) menjadi `"[REDACTED]"` — **VERIFIED (`databaseSchema.test.ts`)**.
4. **Anti-SSRF & Rate Limiting**
   - Rate limiter aktif di `/api/auth/*` dan endpoint mutasi sensitif — **VERIFIED**.
   - Validator URL eksternal memblokir IP metadata cloud (`169.254.169.254`), `localhost`, dan skema non-HTTPS — **VERIFIED (`apiSecurityIntegration.test.ts`)**.
5. **Kredensial & Environment**
   - Tidak ada hardcoded secret atau `SUPABASE_SERVICE_ROLE_KEY` pada kode client (`src/lib/supabase/client.ts` hanya membaca `VITE_SUPABASE_ANON_KEY`) — **VERIFIED (grep scan clean)**.
6. **Dependency Audit (`bun audit`)**
   - Terdeteksi 2 advisori moderate transitif pada dependensi dev/build `vite-plugin-pwa > workbox-build > glob@11.1.0 & minimatch`. Tidak memengaruhi runtime backend produksi.
