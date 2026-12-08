# Panduan Migrasi Database

## 1. Runtime Lokal (SQLite)
Migrasi runtime berjalan otomatis saat server start melalui `initDatabase()` (`src/server/db/database.ts`):
1. Membaca seluruh file `.sql` di `src/server/db/migrations/` secara alfabetis (`0001`, `0002`, `0003`).
2. Memeriksa tabel `schema_migrations(version, applied_at)`.
3. Menjalankan file yang belum tercatat dan mencatat versinya di `schema_migrations`.

## 2. Supabase PostgreSQL (`supabase/migrations/0001`–`0018`)
Untuk menerapkan skema PostgreSQL pada proyek Supabase live:
```bash
supabase link --project-ref <PROJECT_REF>
supabase db push
```
Atau jalankan `0001_*.sql` hingga `0018_*.sql` secara berurutan di SQL Editor Supabase.

## 3. Aturan Keamanan Migrasi
- Dilarang mengubah file migrasi yang sudah diterapkan di database berjalan; selalu tambahkan nomor urut baru (`0004_...` untuk SQLite atau `0019_...` untuk Supabase).
- Seluruh constraint (`CHECK`, `FOREIGN KEY`, `UNIQUE`) harus diverifikasi melalui `npm test` (`src/tests/databaseSchema.test.ts`).
