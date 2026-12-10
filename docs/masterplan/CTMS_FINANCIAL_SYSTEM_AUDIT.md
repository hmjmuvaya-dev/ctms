# CTMS Enterprise — Financial System & Domain Integrity Audit

**Tanggal Audit:** 2026-12-08  
**Status:** Verified  

## 1. Standar Presisi & Akuntansi
- **Mesin Desimal:** `Decimal.js` (`src/lib/financial-engine/decimalUtils.ts`) pada seluruh kalkulasi posisi kas, arus kas hybrid, bunga treasury, deposito, konversi FX, modal kerja, valuasi rasio, *Cash Pooling*, dan *Financial Digital Twin*. Tidak ada `eval()` atau `new Function()`.
- **Kebijakan Pembulatan:** `ROUND_HALF_UP` (2 digit mata uang standar, 4–6 digit kurs/rasio internal).
- **Konvensi PSAK / IFRS:** EBIT mengasumsikan beban depresiasi & amortisasi (D&A) sudah terinklusi dalam `opex`; `EBITDA = EBIT + Depreciation + Amortization`. Eliminasi *intercompany* didukung lewat filter global.
- **Standar Penulisan Rupiah (EYD V):** Tanpa spasi dan tanpa titik setelah `Rp`, tanda minus di depan `Rp`, pemisah ribuan titik (`.`), pemisah desimal koma (`,`) — contoh terverifikasi: `Rp1.500.000`, `-Rp1.250.000`, `Rp0`, `Rp999.999.999.999.999`.

## 2. Integritas Siklus Keuangan & Pemisahan Data
| Domain | Mekanisme Pengendalian | Status |
| :--- | :--- | :--- |
| Pemisahan Produksi vs Demo | Kolom `is_demo` pada tenant & perusahaan; badge eksplisit `[DEMO]` untuk sandbox | Verified |
| Pemisahan Aktual vs Simulasi | Digital Twin wajib tag `SIMULATION`; Cash Pooling wajib tag `SIMULATION_ADVISORY` & tidak pernah memutasi saldo rekening | Verified |
| Jejak Audit *Append-Only* | **8 trigger SQLite** & **6 trigger PostgreSQL** memblokir `UPDATE`/`DELETE` pada `audit_logs`, `audit_history`, `financial_exception_events`, dan `executive_decision_events` | Verified |
| *Segregation of Duties* (SoD) | Pembuat eksepsi (Module 11) dan pembuat memo keputusan eksekutif (Module 14.3) diblokir menyetujui/menutup item miliknya sendiri (`403 SOD_VIOLATION`) tanpa approver independen | Verified |
| Uji Performa Volume | 1.000 transaksi multi-mata uang: Executive Overview **35,4 ms**, Hybrid Forecast **8,6 ms**, Scenario Compare **4,1 ms** (< 2.000 ms SLA) | Verified |

## 3. Catatan Kepatuhan Regulasi Indonesia
- **Cash Pooling Intercompany:** Setiap rekomendasi sweep menyertakan *checklist* wajib: perjanjian antar-entitas (UU PT & AD), kewajaran bunga afiliasi (*arm’s-length transfer pricing* **PMK 172/2023**), pemotongan **PPh Pasal 23** atas bunga intercompany, bebas pembatasan *negative pledge* / covenant bank, dan *cut-off* RTGS/BI-FAST.
- **Deposito Berjangka:** Perhitungan jatuh tempo mencakup pemotongan pajak bunga deposito final **20%**.
- **Digital Twin PPh Badan:** Estimasi pajak simulasi menggunakan tarif PPh Badan **22%** (dinyatakan eksplisit pada *disclaimer* simulasi).
