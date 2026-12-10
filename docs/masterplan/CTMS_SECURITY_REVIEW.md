# CTMS Enterprise — Security & Access Control Review

**Tanggal Review:** 2026-12-08  
**Status:** Verified (Static scan bersih + uji integrasi keamanan lulus)

## 1. Lapisan Kontrol Keamanan Terverifikasi
| Kontrol | Implementasi Aktual | Status |
| :--- | :--- | :--- |
| Autentikasi & Sesi | Password hashing `crypto.scryptSync` + salt acak 16-byte + `crypto.timingSafeEqual`; sesi opaque 288-bit CSPRNG disimpan sebagai digest SHA-256 / HMAC-SHA256 | Verified |
| RBAC 15 Peran | `src/config/rbac.ts` (`SUPER_ADMIN`, `GROUP_ADMIN`, `GROUP_CFO`, `COMPANY_CFO`, `FINANCE_DIRECTOR`, `TREASURY_MANAGER`, `FINANCE_MANAGER`, `FINANCIAL_CONTROLLER`, `ACCOUNTANT`, `AP_OFFICER`, `AR_OFFICER`, `BUDGET_ANALYST`, `RISK_MANAGER`, `AUDITOR`, `EXECUTIVE_VIEWER`) | Verified |
| Isolasi Multi-Tenant & Kepemilikan Entitas | `resolveScopeCompanyIds` (`src/server/routes/coreRoutes.ts`) mewajibkan `tenantId` valid **dan** memverifikasi `companies(id, tenant_id)` di database | Verified (Diperkeras 2026-12-08) |
| Row Level Security (Cloud) | **207 / 207 tabel (100%)** pada Supabase PostgreSQL menggunakan helper `SECURITY DEFINER` non-rekursif (`current_user_tenant_ids()`) | Verified |
| *Segregation of Duties* (SoD) | Pembuat tidak dapat menyetujui sendiri pada persetujuan transaksi, penutupan eksepsi Control Tower, dan persetujuan memo Executive Decision Center | Verified |
| Validasi Input & Query | Validasi skema `zod` v4 pada payload API; seluruh query SQL memakai *parameterized prepared statements* (`?`) | Verified |
| Manajemen Rahasia | Zero API key di bundle klien; Gemini AI wajib lewat proxy server `/api/*`; `secretRedactor.ts` menyensor token pada bukti audit | Verified |
| *Rate Limiting* | Token bucket per rute auth/PIN; mendukung Redis REST opsional via `RATE_LIMIT_REDIS_URL` & `RATE_LIMIT_REDIS_TOKEN` (fallback aman in-memory) | Verified |
| Jejak Audit Tidak Dapat Diubah | Trigger `BEFORE UPDATE` & `BEFORE DELETE` menolak mutasi log audit dan riwayat keputusan/eksepsi | Verified |

## 2. Hasil Pemindaian Statis Kode Baru (2026-12-08)
- Berkas dipindai: `schemaParityService.ts`, `financialIntelligenceService.ts`, `financialIntelligenceRoutes.ts`, `FinancialIntelligenceSuiteView.tsx`.
- Pola berbahaya (`dangerouslySetInnerHTML`, `innerHTML`, `eval()`, `new Function`, `execSync`, `window.alert/confirm/open`, pola kredensial hardcoded): **0 temuan aktif**.

## 3. Penguatan Tambahan yang Diselesaikan
- **Penutupan Celah Referensi Entitas Lintas-Tenant:** Pengguna berizin `GROUP` di Tenant B tidak lagi dapat mengirim `companyId` milik Tenant A pada payload `POST`/`GET` (ditolak `403` dan dicatat ke `audit_logs`). Teruji otomatis di `src/tests/financialIntelligenceAndGolden.test.ts`.
