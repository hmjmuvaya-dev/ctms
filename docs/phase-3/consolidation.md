# Konsolidasi Grup & Eliminasi Intercompany Non-Destruktif

## 1. Kebijakan Translasi Mata Uang (`currency_translation_policies`)
Setiap tenant memiliki kebijakan translasi standar per kelas akun:
- `ASSET` & `LIABILITY`: **CLOSING** rate
- `EQUITY`: **HISTORICAL** rate
- `REVENUE`, `EXPENSE`, `CASH_FLOW`: **AVERAGE** rate
Dapat diperbarui oleh role berwenang melalui `PUT /api/phase3/consolidation/policies`.

## 2. Pencocokan Transaksi Intercompany (`POST /api/phase3/consolidation/intercompany`)
- Mendukung tipe `RECEIVABLE`, `PAYABLE`, `LOAN`, `INTEREST`, `CASH_TRANSFER`.
- Membandingkan nilai pelaporan pengirim (`amountDecimal`) dengan pihak lawan (`counterpartyReportedDecimal`).
- Jika selisih absolut melebihi `0.01`, status otomatis ditandai `DISCREPANCY`; jika cocok, status ditandai `MATCHED`.

## 3. Eksekusi Konsolidasi & Eliminasi Non-Destruktif
- `POST /api/phase3/consolidation/runs` menghitung kas pra-eliminasi seluruh entitas dalam grup, menjumlahkan eliminasi intercompany terkonfirmasi pada `elimination_entries`, dan menghasilkan kas konsolidasi (`totalCashBeforeElim - totalCashElim`).
- Data transaksi perusahaan individual tidak diubah atau dihapus (prinsip *non-destructive*).
- **Guardrail Publikasi**: Jika terdapat diskrepansi intercompany (`status === 'EXCEPTIONS'`), `POST /api/phase3/consolidation/runs/:id/transition` menolak aksi `APPROVE`/`PUBLISH` (`HTTP 400`) sampai selisih diselesaikan.
