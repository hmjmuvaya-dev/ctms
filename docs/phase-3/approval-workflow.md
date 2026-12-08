# Enterprise Approval Workflow Center & Otoritas Persetujuan

## 1. 11 Jenis Workflow yang Didukung
- `PAYMENT_PROPOSAL`
- `TREASURY_PLACEMENT`
- `BUDGET_APPROVAL`
- `FORECAST_APPROVAL`
- `SCENARIO_PUBLICATION`
- `LOAN_APPROVAL`
- `JOURNAL_ADJUSTMENT`
- `MASTER_DATA`
- `PERIOD_LOCK`
- `REPORT_PUBLICATION`
- `RISK_MITIGATION`

## 2. Kontrol Keamanan & Tata Kelola (`phase3EnterpriseService.ts`)
1. **Strict Maker ≠ Checker**: Pengaju (`initiator_id`) diblokir (`HTTP 403`) apabila mencoba melakukan `START_REVIEW`, `APPROVE`, `REJECT`, atau `RETURN_FOR_REVISION` pada pengajuannya sendiri.
2. **Validasi Batas Wewenang Nominal (`approvalLimitDecimal`)**: Ketika pengguna menyetujui (`APPROVE`), sistem membandingkan `amount_decimal` terhadap `approval_limit_decimal` pada keanggotaan RBAC pengguna (kecuali `SUPER_ADMIN`/`GROUP_CFO` tanpa batas). Pengajuan di atas batas wewenang ditolak (`HTTP 403`).
3. **Riwayat Persetujuan Immutable**: Setiap transisi status (`DRAFT` → `SUBMITTED` → `UNDER_REVIEW` → `APPROVED` / `REJECTED` / `RETURNED_FOR_REVISION` → `EXECUTED` / `CANCELLED`) disimpan ke tabel `enterprise_approval_history` beserta aktor, level, waktu, dan komentar. Pada Supabase PostgreSQL, trigger mencegah `UPDATE`/`DELETE` pada tabel riwayat.
