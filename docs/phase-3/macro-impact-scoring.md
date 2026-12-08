# Mesin Penilaian Dampak Ekonomi Makro (Macro Impact Scoring)

## 1. Formula Bobot Terkonfigurasi
Implementasi: `calculateConfigurableMacroScore()` di `src/lib/financial-engine/phase3Engine.ts`.

Bobot default (wajib berjumlah **100%** saat disimpan lewat `PUT /api/macro/config`):
- **Exposure** (`25%`)
- **Probability** (`20%`)
- **Severity** (`20%`)
- **Urgency** (`10%`)
- **Duration** (`10%`)
- **Industry Relevance** (`15%`)

$$\text{ImpactScore} = \frac{\sum_{i} S_i \cdot W_i}{100}$$

Tingkat dampak (`impactLevel`):
- `VERY_LOW`: $\le 20$
- `LOW`: $21 - 40$
- `MODERATE`: $41 - 60$
- `HIGH`: $61 - 80$
- `CRITICAL`: $> 80$

## 2. Perhitungan Eksposur Bersih & Dampak Finansial
Perusahaan dapat mengonfigurasi profil eksposur melalui `PUT /api/macro/exposure` (`macro_company_exposure`):
- **Eksposur Bersih (Net Exposure)**:
  $$\text{NetExposure} = \text{GrossExposure} \times \left(1 - \min\left(1, \frac{\text{HedgedPct}}{100}\right)\right)$$
- **Estimasi Dampak Finansial**:
  $$\text{EstimatedImpact} = \text{NetExposure} \times \frac{\text{Probability}}{100} \times \frac{\text{SensitivityPct}}{100} \times \frac{\text{Severity}}{100}$$
- Nilai diberi tanda negatif apabila `direction = NEGATIVE`, nol apabila `NEUTRAL`.
- Jika `impactLevel` mencapai `HIGH` atau `CRITICAL`, sistem membuat catatan `macro_alerts` untuk entitas terkait.
