# Panduan Setup Supabase & Vercel Production

## 1. Setup Proyek Supabase Cloud
1. Buat proyek baru di [Supabase Dashboard](https://supabase.com/dashboard).
2. Terapkan 18 file migrasi SQL secara berurutan dari folder `supabase/migrations/0001_*.sql` hingga `0018_*.sql` menggunakan CLI (`supabase db push`) atau SQL Editor.
3. Ambil nilai berikut dari **Project Settings -> API**:
   - `SUPABASE_URL` & `VITE_SUPABASE_URL`
   - `SUPABASE_ANON_KEY` & `VITE_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (**Hanya simpan di server environment variable, jangan pernah diawali `VITE_`**).

## 2. Validasi Kesiapan Server (`/api/ready`)
Set `REQUIRE_SUPABASE_READY=true` di environment production apabila deployment mewajibkan verifikasi keberadaan `SUPABASE_URL`, `SUPABASE_ANON_KEY`, dan `SUPABASE_SERVICE_ROLE_KEY`. Endpoint `/api/ready` akan mengembalikan HTTP `503` jika ada variabel wajib yang hilang.

## 3. Build & Start Production Node.js
```bash
npm run build
npm start
```
(`npm start` menjalankan `server.ts` pada port `3000` yang melayani Express API dan file statis `dist/`).
Untuk target Vercel + Supabase penuh di Phase 2, endpoint backend Express perlu dipetakan ke Vercel Serverless Functions atau Cloud Run container Node.js.
