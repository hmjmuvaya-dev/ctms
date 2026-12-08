# Multi-Currency, FX Translation & Exposure Management

## 1. Mata Uang yang Didukung
Sistem CTMS Enterprise mendukung 8 mata uang utama secara deterministik pada validasi API, database SQLite & Supabase PostgreSQL, serta seluruh laporan:
`IDR`, `USD`, `SGD`, `EUR`, `JPY`, `CNY`, `AUD`, `GBP`.

## 2. Konvensi Penyimpanan & Kurs Eksplisit
- Seluruh nominal disimpan bersama `currency_code` asli transaksi (`bank_accounts`, `deposits`, `loans`, `customer_invoices`, `vendor_invoices`, `budgets`, `cash_transactions`).
- **Tidak ada konversi siluman (silent auto-conversion)**: Setiap konsolidasi laporan keuangan mengonversi nominal antar mata uang melalui tabel `exchange_rates` dan `fx_conversion_logs`.
- Jenis kurs yang didukung pada ekstensi Phase 2 (`0024_phase2_currency_extensions.sql` & `0007_phase2_budgeting_forecasting_currency.sql`):
  - `SPOT`: Kurs transaksi berjalan / nilai wajar tanggal laporan.
  - `CLOSING`: Kurs penutupan neraca akhir periode.
  - `AVERAGE`: Kurs rata-rata periode berjalan untuk pos arus kas & laba rugi.
  - `BUDGET`: Kurs patokan rencana anggaran tahunan.

## 3. Mesin Eksposur & Sensitivitas Valuta Asing (`calculateFxExposureAndImpact`)
- **Net FX Exposure**: `Foreign Assets - Foreign Liabilities` per mata uang asing.
- **Net Reporting Exposure**: `Net FX Exposure * Spot Rate`.
- **Unhedged Exposure**: `Net FX Exposure * (1 - HedgeCoveragePct / 100)`.
- **Sensitivitas Shock Kurs (`+10%` default & custom shock)**:
  - `Gross Impact = Net Reporting Exposure * (ShockPct / 100)`
  - `Net Impact After Hedge = Net Exposure After Hedge (Reporting) * (ShockPct / 100)`
- Hasil disimpan ke tabel `fx_exposures` via `POST /api/phase2/treasury/fx-exposures` dan diekspor pada laporan `FX_EXPOSURE`.
