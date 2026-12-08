# Arsitektur Fase 2 — CTMS Enterprise (Financial Intelligence & Simulation)

## 1. Gambaran Umum
Fase 2 memperluas pondasi Fase 1 (Multi-Tenant, Multi-Company, Auth Session, RBAC, Audit Trail, dan Manajemen Kas Dasar) menjadi platform Treasury, Working Capital, Budgeting & 13-Week Forecasting, Sensitivity Simulation, Industry Intelligence (18 sektor), serta Pusat 18 Laporan Keuangan Resmi.

## 2. Pemisahan Lapisan (Layered Architecture)
1. **Lapisan Skema & Migrasi Ganda**:
   - **SQLite Runtime (`src/server/db/migrations/0001..0008`)**: Menjamin seluruh aplikasi berjalan mandiri tanpa ketergantungan eksternal pada runtime lokal.
   - **Supabase PostgreSQL (`supabase/migrations/0001..0028`)**: Skema produksi lengkap beserta `ROW LEVEL SECURITY` (`0027_rls_policies_phase2.sql`) dan indeks performa (`0028_indexes_constraints_phase2.sql`).
2. **Lapisan Mesin Keuangan Deterministik (`src/lib/financial-engine/`)**:
   - `decimalUtils.ts`: Aritmetika presisi tinggi berbasis `decimal.js` (zero floating-point drift).
   - `treasuryEngine.ts`: Deposito (Simple, Monthly, Quarterly, Annual, pajak, penalti early withdrawal), Amortisasi Pinjaman 5 metode (`EQUAL_PRINCIPAL`, `ANNUITY`, `BULLET`, `INTEREST_ONLY`, `CUSTOM`) + grace period, Debt Roll-Forward, dan FX Exposure + 10% shock.
   - `arApInventoryEngine.ts`: Reference-date Aging 6 bucket, Collection Forecast terkalibrasi, Payment Date-Shift Simulator, Valuasi Persediaan (`FIFO` & `WEIGHTED_AVERAGE`), dan Simulator Kebutuhan Modal Kerja.
   - `forecastScenarioEngine.ts`: Model Arus Kas Hybrid 13-Minggu, Simulasi Skenario 12–24 Bulan, Bounded Sensitivity Matrix 2-Variabel (maks 7×7 = 49 sel), dan Evaluasi KPI 18 Industri.
3. **Lapisan Layanan Backend & Rute API (`src/server/services/` & `src/server/routes/phase2Routes.ts`)**:
   - Seluruh operasi mutasi dibungkus dalam transaksi `BEGIN IMMEDIATE ... COMMIT`, menegakkan validasi Zod, pemeriksaan RBAC berbasis tenant & entitas (`checkTenantCompanyPermission`), dan audit logging otomatis (`recordAuditLog`).
4. **Lapisan Presentasi SaaS (`src/features/`)**:
   - Dasbor Eksekutif 8 Lensa (termasuk Scenario Lens & KPI Drill-Down Modal), Treasury Workspace, Working Capital Workspace, Planning & Sensitivity Heatmap, Industry Intelligence, dan Pusat 18 Laporan (Pratinjau + Ekspor CSV/XLSX).
