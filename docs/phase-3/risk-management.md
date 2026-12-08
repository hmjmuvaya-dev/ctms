# Manajemen Risiko Keuangan, Debt Covenants & Early Warning System

## 1. Cakupan Analisis Risiko (`GET /api/phase3/risk/overview`)
1. **Risiko Likuiditas**: Posisi kas tersedia, minimum operating cash, selisih/excess cash, runway kas, dan current ratio.
2. **Risiko Suku Bunga (`calculateInterestRateSensitivity`)**: Memisahkan pinjaman `FIXED` dan `FLOATING`, menghitung sensitivitas beban bunga tahunan/bulanan untuk skenario kenaikan `+50`, `+100`, `+200`, dan `+300 bps` hanya pada porsi mengambang.
3. **Risiko Konsentrasi (`calculateConcentrationMetrics`)**: Menghitung pangsa pihak mitra terbesar (`topSharePct`) dan indeks konsentrasi Herfindahl-Hirschman (`HHI`) pada kas bank, piutang pelanggan, dan utang pemasok (`LOW`, `MEDIUM`, `HIGH`).
4. **Debt Covenant Monitor (`evaluateDebtCovenants`)**: Mengevaluasi `DSCR`, `NET_DEBT_TO_EBITDA`, `DEBT_TO_EQUITY`, `INTEREST_COVERAGE`, dan `CURRENT_RATIO` dengan status `COMPLIANT`, `WARNING` (dalam batas buffer peringatan), `BREACH`, atau `DATA_MISSING` serta persentase *headroom*.
5. **Risk Register & Matriks Heatmap 5×5**: Pencatatan risiko (`financial_risk_register`), perhitungan otomatis skor inheren (`probability * impact`) dan skor residual, serta riwayat perubahan status (`risk_review_history`).

## 2. Early Warning System (`POST /api/phase3/ews/scan`)
- Terdapat 8 aturan default (`early_warning_rules`) per tenant.
- Pemindaian mengevaluasi kas di bawah batas minimum, runway kritis, debt covenant warning/breach, piutang terlambat jatuh tempo, dan dampak makro kritis.
- **Deduplikasi**: Setiap kandidat menghasilkan hash `fingerprint` SHA-256 `(tenantId | alertType | relatedEntity | relatedRecordId)` sehingga pemindaian berulang tidak menciptakan duplikat alert.
- Status alert (`OPEN` → `ACKNOWLEDGED` → `IN_PROGRESS` → `RESOLVED` / `DISMISSED`) dicatat dengan audit trail.
