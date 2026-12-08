# Modul Treasury Fase 2

## 1. Posisi Saldo Bank
- Memisahkan `ledger_balance_decimal`, `available_balance_decimal`, `restricted_balance_decimal`, `blocked_balance_decimal`, dan `pending_inflow/outflow`.
- Mendukung perubahan status rekening (`ACTIVE` / `INACTIVE`) melalui `PATCH /api/phase2/treasury/bank-accounts/:id` dengan audit trail.

## 2. Import Statement CSV & Rekonsiliasi Bank
- Endpoint `POST /api/phase2/treasury/statements/import` menyediakan mode `previewOnly` dan commit persisten.
- Duplikasi dicegah melalui `dedup_hash` SHA-256 per rekening; mutasi baru otomatis dicocokkan dengan `cash_transactions` yang memiliki nominal dan tanggal identik (`AUTO_MATCHED`).
- Persetujuan rekonsiliasi (`POST /api/phase2/treasury/reconciliations/:id/approve`) menolak persetujuan apabila `|reconciled_difference| > 0.01` dan catatan penjelasan selisih (`explained_variance_notes`) kosong.

## 3. Deposito Berjangka & Pinjaman (5 Metode Amortisasi)
- Deposito mendukung konvensi bunga `SIMPLE`, `MONTHLY`, `QUARTERLY`, `ANNUAL`, basis 360/365 hari, pajak bunga (default 20%), dan penalti pencairan dini.
- Pinjaman mendukung `EQUAL_PRINCIPAL`, `ANNUITY`, `BULLET`, `INTEREST_ONLY`, dan `CUSTOM` beserta grace period. Angsuran terakhir otomatis menihilkan `closing_principal_decimal` ke `0.00`.
- Setiap pembayaran (`POST /api/phase2/treasury/loans/:id/repayment`) menghitung Debt Roll-Forward dan memperbarui status cicilan.
