# CTMS Enterprise — Independent Technical Due Diligence Audit

**Tanggal Audit:** 2026-12-08  
**Status:** Verified (berbasis inspeksi langsung kode sumber, skema SQL, dan eksekusi test suite)  
**Sumber Metrik Otoritatif:** `src/server/services/schemaParityService.ts` (`GET /api/intelligence/system-metadata`)

## 1. Ringkasan Eksekutif
CTMS Enterprise merupakan platform *Corporate Treasury, Cash Flow & Financial Intelligence* multi-tenant berbasis **React 19 + Vite 8.3 + Express 4.21 + TypeScript 7 + Decimal.js + node:sqlite (WAL)** dengan paritas skema penuh ke **Supabase PostgreSQL (100% RLS)**. Audit dilakukan secara independen langsung terhadap berkas aktual tanpa asumsi berbasis dokumen lama.

| Dimensi | Nilai Terverifikasi | Status |
| :--- | :--- | :--- |
| Berkas TypeScript / TSX (`src/`) | **155** file (**125,702** LOC) | Verified |
| Direktori Fitur UI (`src/features/`) | **20** direktori | Verified |
| Modul Layanan Backend (`src/server/services/`) | **20** layanan | Verified |
| File Rute & Endpoint Express | **12** file rute · **316** endpoint | Verified |
| Migrasi SQLite Runtime | **20** file (`0001`–`0020`, 0 gap) · **217** tabel unik | Verified |
| Migrasi Supabase PostgreSQL | **43** file (`0001`–`0043`, 0 gap) · **207** tabel unik · **100% RLS** | Verified |
| Formula Keuangan Terdaftar | **31** formula (`FORMULA_REGISTRY`) | Verified |
| Peran RBAC | **15** peran (`RBAC_MATRIX`) | Verified |
| Katalog Audit Master | **8** phase · **66** modul · **998** submodul | Verified |
| Katalog Master Prompt 52 | **52** modul · **193** grup · **1,353** submodul · **18** dashboard · **40** grafik ECharts | Verified |
| Automated Test Suite (Vitest) | **22** suite · **150** kasus uji lulus | Verified |

## 2. Kondisi Repositori Git
- **Direktori `.git`:** **Tidak ditemukan** pada lingkungan sandbox ini (`fatal: not a git repository`). Riwayat commit dan branch terdahulu tidak dapat diaudit secara forensik dan dicatat apa adanya sesuai prinsip transparansi.

## 3. Investigasi Artefak Database Runtime (Read-Only, Tanpa Modifikasi Destruktif)
| Berkas | Ukuran (bytes) | Peran | Status |
| :--- | ---: | :--- | :--- |
| `/11111` | 2,809,856 | Database runtime SQLite aktif (dikonfigurasi via `CTMS_DB_PATH=11111`, mode WAL). Berisi 2 tenant: `PT Nusantara Holding Tbk` (`TEN-40B323`, non-demo) dan `Grup Nusantara Mandiri [DEMO]` (`DEMO-NUSANTARA`, demo). | **Utuh / Tidak Dihapus** |
| `/11111-wal` | 597,432 | Write-Ahead Log aktif untuk `11111`. | **Utuh / Tidak Dihapus** |
| `/11111-shm` | 32,768 | Shared-memory index WAL untuk `11111`. | **Utuh / Tidak Dihapus** |
| `/data/ctms.db` | 2,637,824 | Database fallback default lokal dari boot awal. | **Utuh / Tidak Dihapus** |

## 4. Audit Dependensi (`package.json`)
Seluruh dependensi utama telah diverifikasi terpakai dalam kode sumber (0 *unused bloat*, 0 paket baru ditambahkan pada rilis ini):
- `@google/genai`: `^3.6.1`
- `@supabase/supabase-js`: `^2.119.2`
- `@tailwindcss/vite`: `^4.3.3`
- `@vitejs/plugin-react`: `^6.1.1`
- `decimal.js`: `^10.6.0`
- `dotenv`: `^17.2.3`
- `echarts`: `^6.1.0`
- `exceljs`: `^4.4.0`
- `express`: `^4.21.2`
- `lucide-react`: `^0.546.0`
- `motion`: `^12.23.24`
- `react`: `^19.0.1`
- `react-dom`: `^19.0.1`
- `recharts`: `^3.11.3`
- `vite`: `^8.3.0`
- `vite-plugin-pwa`: `^2.0.0`
- `vitest`: `^5.1.2`
- `zod`: `^4.6.7`

## 5. Matriks Rekonsiliasi *Documentation Drift* (Telah Diselesaikan)
| Dokumen | Klaim Lama (Stale) | Fakta Terverifikasi (Kini Disinkronkan) | Status |
| :--- | :--- | :--- | :--- |
| `README.md` | 3 migrasi SQLite, 18 PG, 2 file rute (Phase 1) | 20 migrasi SQLite, 43 PG, 12 file rute / 316 endpoint, 22 suite / 150 tes | Resolved |
| `PRODUCT.md` | 17 SQLite, 40 PG, 193 tabel, 139 RLS, Vite 6, 14 dashboard, kode peran lama (`TENANT_ADMIN`, `CFO`) | 20 SQLite, 43 PG, 207 tabel PG, 100% RLS (167 explicit policy + FOREACH), Vite 8.3, 18 dashboard, 15 kode peran aktual `RBAC_MATRIX` | Resolved |
| `AGENTS.md` | 19 test files / 119+ tests | 22 test files / 150 tests | Resolved |
| `DESIGN.md` | 14 dashboard visual | 18 dashboard visual ECharts | Resolved |

## 6. Temuan & Perbaikan Kritis Pada Siklus Audit Ini
1. **Hardening Isolasi Entitas Lintas-Tenant (`src/server/routes/coreRoutes.ts`):** Ditemukan bahwa `resolveScopeCompanyIds` sebelumnya memvalidasi izin peran `GROUP` pada `tenantId` tanpa memverifikasi ke tabel `companies` bahwa `companyId` yang dikirim benar-benar milik `tenantId` tersebut. **Telah diperbaiki** dengan query kepemilikan `SELECT id FROM companies WHERE id = ? AND tenant_id = ?` sehingga seluruh 316 endpoint menolak referensi `companyId` lintas tenant dengan HTTP `403` serta mencatat `ACCESS_DENIED` pada `audit_logs`.
2. **Deteksi RLS Dinamis PL/pgSQL (`src/server/services/schemaParityService.ts`):** Parser awal hanya membaca `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` langsung (53,14%). **Telah ditingkatkan** untuk mem-parsing blok `DO $$ FOREACH ... IN ARRAY` pada migrasi `0027`, `0032`, `0035`, `0036`, `0039`, sehingga memverifikasi cakupan **100% (207/207 tabel)**.
