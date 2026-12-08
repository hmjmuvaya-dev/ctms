# Modul Anggaran Berversi (Versioned Budgeting & Governance)

## 1. Siklus Hidup Anggaran (Budget Lifecycle)
Setiap versi anggaran pada tabel `budget_versions` mengikuti transisi tata kelola teraudit (`POST /api/phase2/budgeting/versions/:id/transition`):
- `DRAFT` → `SUBMITTED` (`budget.submit`)
- `SUBMITTED` → `IN_REVIEW` (`budget.update`)
- `IN_REVIEW` / `SUBMITTED` → `APPROVED` (`budget.approve`) atau `REJECTED` (`budget.reject`)
- `APPROVED` → `PUBLISHED` (`budget.publish`)
- `PUBLISHED` → `LOCKED` (`budget.lock`)

## 2. Perlindungan Immutabilitas & Revisi
- Versi yang berstatus `LOCKED` menolak mutasi transisi langsung selain `REOPEN` (memerlukan izin `budget.lock`) atau `COPY` (membuat versi revisi baru `version_number + 1` berstatus `DRAFT`).

## 3. Analisis Varians Budget vs Actual
- Akun `REVENUE`: Realisasi di atas anggaran berstatus `FAVORABLE`.
- Akun `EXPENSE` / `CAPEX`: Realisasi di bawah anggaran berstatus `FAVORABLE`; di atas anggaran berstatus `UNFAVORABLE`.
- **Budget = 0 Guard**: Apabila `budget_decimal = 0`, `variance_pct` bernilai `null` (`N/A` pada tampilan) untuk mencegah pembagian nol.
