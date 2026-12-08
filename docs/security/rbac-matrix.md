# Matriks Kontrol Akses 15 Role RBAC (`src/config/rbac.ts`)

| No | Role Code | Default Scope | Hak Akses Utama |
|---|---|---|---|
| 1 | `SUPER_ADMIN` | `GROUP` | Akses penuh seluruh tenant, organisasi, transaksi, governance, dan lock/unlock |
| 2 | `GROUP_ADMIN` | `GROUP` | Administrasi organisasi, entitas, pengguna, dan peran; baca laporan |
| 3 | `GROUP_CFO` | `GROUP` | Pengawasan grup, approve/reject transaksi, skenario, dan lock/unlock periode |
| 4 | `COMPANY_CFO` | `COMPANY` | Persetujuan kas/treasury/planning & lock periode pada entitas perusahaan |
| 5 | `FINANCE_DIRECTOR` | `COMPANY` | Direktur operasional; persetujuan transaksi kas, AP/AR, dan proyeksi |
| 6 | `TREASURY_MANAGER` | `COMPANY` | Kelola rekening bank, input/submit transaksi kas & instrumen treasury (tanpa self-approve) |
| 7 | `FINANCE_MANAGER` | `COMPANY` | Kelola kas harian, AR/AP, modal kerja, dan rekonsiliasi |
| 8 | `FINANCIAL_CONTROLLER` | `COMPANY` | Rekonsiliasi, validasi kepatuhan, approval, dan period lock |
| 9 | `ACCOUNTANT` | `BRANCH` | Input/update/submit transaksi kas, buku kas, dan laporan keuangan dasar |
| 10 | `AP_OFFICER` | `BRANCH` | Faktur pemasok & pengajuan pembayaran kas |
| 11 | `AR_OFFICER` | `BRANCH` | Faktur pelanggan & pencatatan penerimaan |
| 12 | `BUDGET_ANALYST` | `COMPANY` | Penyusunan anggaran, asumsi, dan laporan varians |
| 13 | `RISK_MANAGER` | `GROUP` | Pemantauan risiko likuiditas, FX, stress test, dan makro |
| 14 | `AUDITOR` | `GROUP` | Akses baca & ekspor penuh termasuk audit trail; **nol izin tulis** |
| 15 | `EXECUTIVE_VIEWER` | `GROUP` | Akses baca dashboard, laporan kas, dan eksekutif; **nol izin tulis** |

## Kontrol Pemisahan Tugas (Maker-Checker)
- Pembuat transaksi (`maker_id`) non-Super-Admin **diblokir (`403 FORBIDDEN`)** saat mencoba menyetujui transaksinya sendiri pada endpoint `POST /api/cash/transactions/:id/decision`.
- `ACCOUNTANT`, `TREASURY_MANAGER`, `AUDITOR`, dan `EXECUTIVE_VIEWER` tidak memiliki izin `cash.approve`.
