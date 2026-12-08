# Deployment & Operations Notes (Phase 2)

## 1. Migrasi Database
- **Runtime Lokal (`node:sqlite`)**: Otomatis mengeksekusi `src/server/db/migrations/0001` hingga `0008` saat `initDatabase()` dijalankan (`data/ctms.db`), tercatat di tabel `schema_migrations`.
- **Supabase PostgreSQL**: Terapkan seluruh file migrasi `supabase/migrations/0001_*.sql` hingga `0028_*.sql` secara berurutan melalui Supabase CLI (`supabase db push`) atau pipeline migrasi CI sebelum mengaktifkan `REQUIRE_SUPABASE_READY=true`.

## 2. Variabel Lingkungan (`.env`)
- Pastikan kunci rahasia (`BANK_ENCRYPTION_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`) hanya dikonfigurasi di server environment — **jangan** pernah mengekspos prefix `VITE_` untuk rahasia tersebut.
- Saat `NODE_ENV=production`, konfigurasi SSL/TLS dan `CTMS_ADMIN_BOOTSTRAP_PASSCODE` direkomendasikan aktif.

## 3. Build, Audit & Runtime Verification
- `npm run build`: Mengompilasi bundle SPA React/Vite ke `dist/`.
- `npm run lint`: Menjalankan TypeScript & ESLint check.
- `npm start`: Menjalankan `tsx server.ts` pada port `3000`.
- Endpoint pemantauan operasional:
  - `GET /api/health` -> `200 OK`
  - `GET /api/ready` -> memverifikasi koneksi SQLite, jumlah migrasi terpasang (`migrationsApplied`), dan kesiapan environment.
