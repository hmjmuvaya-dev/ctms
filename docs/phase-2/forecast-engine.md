# Mesin Proyeksi Kas 13-Minggu & Hybrid Direct/Indirect

## 1. Sumber Data Otomatis (Database-Driven)
`generateAndSaveHybridForecast` menyusun proyeksi kas dengan menarik data aktual dan komitmen dari database perusahaan:
- Saldo tersedia rekening bank aktif (`bank_accounts`)
- Faktur AR terbuka tertimbang probabilitas penagihan (`customer_invoices`)
- Kewajiban AP terbuka sesuai jatuh tempo (`vendor_invoices`)
- Jadwal cicilan pinjaman (`loan_schedules`) & jatuh tempo deposito (`deposits`)
- Rencana belanja modal berstatus disetujui/diajukan (`capex_plans`)
- Estimasi OPEX dan baseline Indirect OCF (`financial_statement_inputs`)

## 2. Granularitas & Rekonsiliasi
- Mendukung granularitas `DAILY`, `WEEKLY`, `THIRTEEN_WEEK`, `MONTHLY`, `QUARTERLY`, dan `ANNUAL`.
- Membandingkan total Direct OCF sepanjang horizon terhadap baseline Indirect OCF dan menghasilkan status `RECONCILED`, `VARIANCE_DETECTED`, atau `INSUFFICIENT_DATA`.
- Setiap periode mencatat identifikasi `belowMinimumBuffer` serta `shortfallPeriods`.
