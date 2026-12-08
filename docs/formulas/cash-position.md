# Dokumentasi Formula: Cash Position Engine

Implementasi: `src/lib/financial-engine/cash-position.ts` dan `src/lib/financial-engine/currency-conversion.ts`.
Semua kalkulasi menggunakan `Decimal.js` dengan pembulatan eksplisit ke 2 angka desimal (`ROUND_HALF_UP`).

## 1. Formula Inti
- **Cash On Hand** = $\sum \text{Balance}(\text{accountType} = \text{CASH\_ON\_HAND})$ setelah konversi ke `reportingCurrency`.
- **Bank Balance** = $\sum \text{Balance}(\text{accountType} \neq \text{CASH\_ON\_HAND})$ setelah konversi ke `reportingCurrency`.
- **Total Cash** = $\text{Cash On Hand} + \text{Bank Balance}$.
- **Available Cash** = $\text{Total Cash} - \text{Restricted Cash} - \text{Blocked Cash}$.
- **Excess Cash** = $\text{Available Cash} - \text{Minimum Operating Cash}$.
- **Cash Position Gap**:
  - Jika `requiredLiquidity` dikonfigurasi oleh pengguna: $\text{Available Cash} - \text{Required Liquidity}$ (`gapStatus = 'CONFIGURED'`).
  - Jika `requiredLiquidity` kosong/tidak diisi: bernilai `null` dan menampilkan **`Not Configured`** (`gapStatus = 'NOT_CONFIGURED'`). Sistem **tidak pernah** mengarang angka threshold.

## 2. Konversi Multi-Mata Uang
- `convertCurrencySafe()` memeriksa pasangan kurs langsung, invers (`1 / rate`), atau triangulasi melalui USD/IDR pada atau sebelum tanggal cut-off.
- Jika kurs tidak tersedia: metode dikembalikan sebagai `'UNAVAILABLE'`, saldo masuk ke daftar `unconvertedCurrencies` secara terpisah dan **tidak pernah** dijumlahkan mentah lintas mata uang.

## 3. Saldo Rekening Cut-Off (`calculateBankBalanceAtCutoff`)
- Hanya transaksi berstatus **`APPROVED`** dengan `valueDate <= cutoffDate` (atau `transactionDate <= cutoffDate`) pada rekening & mata uang yang sama yang dimasukkan.
- Transaksi `DRAFT`, `SUBMITTED`, `PENDING_APPROVAL`, `REJECTED`, dan `CANCELLED` diabaikan.
