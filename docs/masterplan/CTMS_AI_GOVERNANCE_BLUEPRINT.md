# CTMS Enterprise — AI Governance & Responsible Copilot Blueprint

**Tanggal:** 2026-12-08  

## 1. Prinsip Tata Kelola AI Treasury Copilot
1. **Server-Side Proxy Only:** Seluruh permintaan ke Google Gemini melewati rute backend `/api/*`. Kunci `GEMINI_API_KEY` tidak pernah dikirim ke browser.
2. **No Hallucinated Numbers:** Angka finansial dihitung terlebih dahulu secara deterministik dari database menggunakan `Decimal.js`; AI hanya menarasikan, merangkum, dan memberi saran tindakan yang wajib dikonfirmasi manusia.
3. **Fallback Deterministik Terverifikasi:** Saat `GEMINI_API_KEY` tidak dikonfigurasi, Copilot tetap beroperasi dalam mode *deterministic grounded fallback* tanpa angka fiktif dan melabeli status secara transparan.
4. **Bahasa Anomali Non-Akusatif:** 6 aturan anomali statistik memberi peringatan berbasis deviasi historis dengan *disclaimer* eksplisit bahwa anomali **bukan** bukti fraud dan memerlukan verifikasi manusia.
5. **Audit Trail Lengkap:** Setiap kueri dan respons dicatat pada `ai_copilot_queries` (terisolasi per `tenant_id`, dilindungi RLS di Supabase `0042`).
6. **Human-in-the-Loop:** AI tidak pernah mengeksekusi transfer bank, memposting jurnal otomatis, atau menyetujui keputusan eksekutif.
