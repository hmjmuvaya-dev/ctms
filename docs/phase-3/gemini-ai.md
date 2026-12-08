# Integrasi Google Gemini AI Financial Analyst (Tahap 3)

## 1. Implementasi Proxy Server-Side
- Lokasi layanan: `src/server/services/aiAnalystService.ts`
- Rute API:
  - `GET /api/ai/status` — memeriksa kesiapan `GEMINI_API_KEY` server-side tanpa membocorkan kunci.
  - `POST /api/ai/analyze` — menjalankan analisis berbasis data keuangan terverifikasi (rate-limited 15 req/menit per pengguna/IP).
  - `GET /api/ai/history` — menampilkan riwayat analisis, `status`, dan daftar `actionItems`.
  - `PATCH /api/ai/:id/review` — menandai analisis `REVIEWED` atau `FLAGGED`.
  - `POST /api/ai/:id/feedback` — mencatat umpan balik pengguna (`HELPFUL` / `NEEDS_REVISION`).
  - `POST /api/ai/:id/action-items` — menurunkan rekomendasi AI menjadi action item operasional.

## 2. Konfigurasi SDK & Keamanan Prompt
- Menggunakan `@google/genai` dengan model `gemini-4-hydrogen` dan header `User-Agent: 'aistudio-build'`.
- `GEMINI_API_KEY` hanya dibaca dari `process.env.GEMINI_API_KEY` di sisi server. Tidak ada form input API key pada UI maupun penyimpanan token di klien.
- Fungsi `sanitizePromptInput()` membersihkan karakter kontrol, delimiter markdown triple backtick, serta direktif injeksi (`ignore previous instructions`, `system prompt`) sebelum dikirim ke model.

## 3. Validasi Skema Terstruktur & Ketahanan Error
- Output AI wajib memenuhi `GeminiStructuredAnalysisSchema` (Zod) di `src/lib/financial-engine/phase3Engine.ts`:
  `summary`, `period`, `entity_scope`, `findings[]`, `evidence[]`, `risks[]`, `assumptions[]`, `recommendations[]`, `confidence` (`HIGH|MEDIUM|LOW|INSUFFICIENT_DATA`), `limitations[]`, `generated_at`.
- Jika respons JSON Gemini tidak valid pada percobaan pertama, layanan melakukan **1x repair retry** dengan instruksi perbaikan skema secara eksplisit.
- Jika data perusahaan belum cukup atau API key server belum dikonfigurasi, sistem gagal secara aman dengan pesan terstruktur tanpa mengarang angka palsu.
