# Arsitektur Intelijen Ekonomi Makro Eksternal (Tahap 3)

## 1. Sumber Data Resmi & Kebijakan Keamanan Fetch
- Implementasi: `src/server/services/macroFeedService.ts`
- Host resmi yang diizinkan (`ALLOWED_EXTERNAL_HOSTS`):
  1. `api.worldbank.org` (World Bank Open Data API — inflasi CPI, pertumbuhan PDB, suku bunga riil Indonesia)
  2. `www.antaranews.com` / `antaranews.com` (ANTARA News RSS Ekonomi)
- Setiap URL eksternal divalidasi dengan `validateExternalMacroUrl()`: wajib `https://`, menolak IP internal (`localhost`, `127.0.0.1`, `10.*`, `192.168.*`, `169.254.*`) guna mencegah SSRF.

## 2. Normalisasi Skema & Deduplikasi
- Tabel `macro_sources` menyimpan metadata sumber (`World Bank`, `ANTARA`, `Bank Indonesia`, `BPS`).
- Tabel `macro_indicators` menyimpan definisi indikator terstandarisasi.
- Tabel `macro_observations` memakai kunci unik `UNIQUE(indicator_id, observation_date)` agar sinkronisasi ulang bersifat idempoten.
- Tabel `macro_news` memakai `fingerprint` SHA-256 (`link + headline`) untuk mencegah duplikasi berita.
- Eksekusi sinkronisasi otomatis dicatat pada `macro_data_sync_logs` (`MANUAL` maupun `SCHEDULED` via Vercel Cron `/api/phase3/macro/sync-cron` yang dilindungi `CRON_SECRET`).
