# Batasan Sistem Diketahui (Known Limitations — Jujur & Terdokumentasi)

1. **Runtime Database Lokal vs Cloud Supabase**:
   - Aplikasi runtime lokal (`server.ts`) mengeksekusi query pada **SQLite (`node:sqlite`, 10 migrasi)** untuk memastikan portabilitas dan uji otomatis terisolasi tanpa ketergantungan jaringan cloud.
   - Seluruh **32 file migrasi PostgreSQL Supabase** (`0001`–`0032`) beserta policy RLS telah dibuat dan terverifikasi keberadaannya, namun penerapan eksekusi `psql`/`supabase db push` ke instans PostgreSQL eksternal memerlukan kredensial proyek target saat deployment.
2. **Konektor Bank, ERP & Payment Gateway**:
   - Adapter konektor bank (`BCA KlikBisnis / SNAP`, `Mandiri Kopra`), ERP (`Accurate Online / Mekari Jurnal`), payment gateway (`Xendit / Midtrans`), dan market feed berstatus **`NOT_CONNECTED`** secara default di `external_connectors`. Tidak ada saldo bank atau transaksi eksternal palsu yang disimulasikan dari endpoint tersebut; pemasukan data massal saat ini melalui **Wizard Impor CSV/XLSX** atau input manual teraudit.
3. **Ketersediaan Feed Makro Eksternal di Lingkungan Terbatas**:
   - Pengambilan feed World Bank Open Data API dan ANTARA RSS (`https://www.antaranews.com/rss/ekonomi.xml`) bergantung pada akses keluar HTTPS dari host tempat aplikasi berjalan. Kegagalan sementara RSS ANTARA dicatat secara non-fatal di `macro_data_sync_logs` tanpa menghentikan aplikasi.
4. **Google Gemini AI Live Inference**:
   - `phase3IntegrationSecurityE2E.test.ts` menguji validasi skema Zod Gemini, sanitasi prompt-injection, dan endpoint `/api/ai/status` secara deterministik tanpa melakukan panggilan API eksternal berbayar selama tes otomatis.
5. **Audit Dependensi Bun**:
   - Proyek menggunakan `bun.lock` (`bun 1.4.4`). `npm audit` memerlukan `package-lock.json` dan `bun pm scan` memerlukan konfigurasi scanner eksternal di `bunfig.toml`.
