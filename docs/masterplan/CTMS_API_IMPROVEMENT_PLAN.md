# CTMS Enterprise — API Inventory & Improvement Plan

**Tanggal:** 2026-12-08  
**Total File Rute:** **12** · **Total Endpoint Terverifikasi:** **316**

## 1. Inventaris 12 Modul Rute Express (`src/server/routes/`)
| Modul Rute | Total | GET | POST | PUT | PATCH | DELETE |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `controlTowerRoutes.ts` | **10** | 5 | 5 | 0 | 0 | 0 |
| `coreRoutes.ts` | **38** | 17 | 20 | 1 | 0 | 0 |
| `dashboardVisualRoutes.ts` | **4** | 2 | 0 | 1 | 0 | 1 |
| `dataInputRoutes.ts` | **6** | 3 | 3 | 0 | 0 | 0 |
| `enterpriseMasterRoutes.ts` | **23** | 8 | 7 | 1 | 4 | 3 |
| `financialIntelligenceRoutes.ts` | **12** | 7 | 5 | 0 | 0 | 0 |
| `moduleAuditRoutes.ts` | **24** | 14 | 7 | 1 | 2 | 0 |
| `phase1Routes.ts` | **58** | 14 | 23 | 1 | 19 | 1 |
| `phase2Routes.ts` | **68** | 9 | 52 | 2 | 5 | 0 |
| `phase3Routes.ts` | **44** | 18 | 19 | 2 | 4 | 1 |
| `planningAndAiRoutes.ts` | **19** | 6 | 8 | 3 | 2 | 0 |
| `uwsaeRoutes.ts` | **10** | 5 | 4 | 0 | 1 | 0 |
| **TOTAL** | **316** | 108 | 153 | 12 | 37 | 6 |

## 2. 12 Endpoint Baru — Financial Intelligence 2.0 (`financialIntelligenceRoutes.ts`)
- `GET /api/intelligence/schema-parity` — Pemeriksaan paritas skema SQLite ↔ Supabase PG & RLS real-time
- `GET /api/intelligence/system-metadata` — Sumber tunggal metrik repositori otoritatif
- `GET /api/intelligence/formula-lab` — Katalog 31 formula + 30 bukti eksekusi terakhir
- `POST /api/intelligence/formula-lab/evaluate` — Eksekusi formula `Decimal.js` + deteksi varians + persistensi audit
- `GET /api/intelligence/cash-pooling/analyze` — Analisis surplus/defisit/idle cash & rekomendasi transfer *greedy*
- `POST /api/intelligence/cash-pooling/simulate` — Simpan proposal simulasi *cash pooling* (`status: SIMULATED`)
- `POST /api/intelligence/digital-twin/simulate` — Simulasi *what-if* 9 tuas (7 node + 3 covenant)
- `GET /api/intelligence/connectors` — Status jujur 10 konektor integrasi
- `GET /api/intelligence/decisions` — Daftar memo keputusan eksekutif terurut skor berbobot
- `POST /api/intelligence/decisions` — Buat memo keputusan dengan skor otomatis Part 20
- `GET /api/intelligence/decisions/:id/events` — Riwayat transisi *append-only*
- `POST /api/intelligence/decisions/:id/transition` — Transisi siklus hidup dengan *state machine* & SoD

## 3. Rencana Penyempurnaan API Bertahap
1. **Standardisasi Kode Error & Envelope:** Pertahankan format `{ code, error, details? }` pada semua endpoint baru dan migrasi bertahap endpoint lama.
2. **Idempotency Keys untuk Operasi Batch/Pembayaran:** Disiapkan sebelum aktivasi konektor bank H2H live.
3. **OpenAPI 3.1 Spec Export:** Rencana generasi spesifikasi OpenAPI otomatis dari skema Zod v4.
