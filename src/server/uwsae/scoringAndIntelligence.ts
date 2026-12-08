import {
  ALL_DIMENSIONS,
  AuditDimensionId,
  AuditFindingRecord,
  AuditTestRecord,
  classifyScore,
  DIMENSION_LABELS,
  DIMENSION_WEIGHTS,
  DimensionIntelligence,
  DimensionScore,
  ExecutiveIntelligence,
  RepoSummary,
  ScoreClassification,
  StrategicOption,
  ToolAvailabilityEntry,
} from './types';

export interface ScoringResult {
  overallScore: number | null;
  classification: ScoreClassification;
  coveragePct: number;
  confidencePct: number;
  productionReady: boolean;
  readinessReason: string;
  criticalGateTriggered: boolean;
  criticalGateReasons: string[];
  dimensionScores: DimensionScore[];
  counts: {
    critical: number;
    high: number;
    medium: number;
    low: number;
    info: number;
    passed: number;
    failed: number;
    warning: number;
    blocked: number;
    notTested: number;
    notApplicable: number;
    totalTests: number;
    totalFindings: number;
  };
}

/**
 * V. Evidence-based Weighted Scoring Engine
 * - Dimensions with zero executed tests stay `null` (NOT_TESTED) — NEVER fabricated as 0 or 100.
 * - Overall score weights ONLY tested dimensions; Coverage % and Confidence % are reported separately.
 * - Critical Gate: Any OPEN CRITICAL finding OR Security score < 60 blocks `productionReady`.
 */
export function computeWeightedScores(
  tests: AuditTestRecord[],
  findings: AuditFindingRecord[]
): ScoringResult {
  const dimensionScores: DimensionScore[] = [];

  for (const dim of ALL_DIMENSIONS) {
    const dimTests = tests.filter((t) => t.dimension === dim);
    const dimFindings = findings.filter((f) => f.dimension === dim && f.remediationStatus !== 'RESOLVED');
    const passed = dimTests.filter((t) => t.status === 'PASS').length;
    const failed = dimTests.filter((t) => t.status === 'FAIL').length;
    const warning = dimTests.filter((t) => t.status === 'WARNING').length;
    const blocked = dimTests.filter((t) => t.status === 'BLOCKED').length;
    const notTested = dimTests.filter((t) => t.status === 'NOT_TESTED').length;
    const notApplicable = dimTests.filter((t) => t.status === 'NOT_APPLICABLE').length;

    const executed = passed + failed + warning;
    const applicable = dimTests.length - notApplicable;
    const coveragePct = applicable > 0 ? Number(((executed / applicable) * 100).toFixed(1)) : 0;

    const criticalCount = dimFindings.filter((f) => f.severity === 'CRITICAL').length;
    const highCount = dimFindings.filter((f) => f.severity === 'HIGH').length;
    const mediumCount = dimFindings.filter((f) => f.severity === 'MEDIUM').length;

    let score: number | null = null;
    let status: DimensionScore['status'] = 'NOT_TESTED';

    if (executed > 0) {
      // Base score from executed test outcomes: PASS=1.0, WARNING=0.72, FAIL=0.0
      const base = ((passed * 1.0 + warning * 0.72) / executed) * 100;
      // Severity penalty calibrated to avoid double-crushing already-failed checks while respecting severe risks
      const penalty = Math.min(40, criticalCount * 18 + highCount * 7 + mediumCount * 2.5);
      score = Number(Math.max(0, Math.min(100, base - penalty)).toFixed(1));
      status = blocked > 0 || notTested > 0 ? 'PARTIAL' : 'TESTED';
    } else if (blocked > 0) {
      status = 'BLOCKED';
    } else {
      status = 'NOT_TESTED';
    }

    const weightPct = DIMENSION_WEIGHTS[dim];
    dimensionScores.push({
      dimension: dim,
      name: DIMENSION_LABELS[dim].name,
      labelId: DIMENSION_LABELS[dim].labelId,
      weightPct,
      score,
      classification: classifyScore(score),
      status,
      coveragePct,
      totalChecks: dimTests.length,
      passed,
      failed,
      warning,
      blocked,
      notTested,
      notApplicable,
      findingsCount: dimFindings.length,
      criticalCount,
      highCount,
      weightedContribution: score !== null ? Number(((score * weightPct) / 100).toFixed(2)) : null,
    });
  }

  const testedDims = dimensionScores.filter((d) => d.score !== null);
  const testedWeightSum = testedDims.reduce((acc, d) => acc + d.weightPct, 0);

  const overallScore =
    testedWeightSum > 0
      ? Number(
          (
            testedDims.reduce((acc, d) => acc + (d.score ?? 0) * d.weightPct, 0) / testedWeightSum
          ).toFixed(1)
        )
      : null;

  const passedTotal = tests.filter((t) => t.status === 'PASS').length;
  const failedTotal = tests.filter((t) => t.status === 'FAIL').length;
  const warningTotal = tests.filter((t) => t.status === 'WARNING').length;
  const blockedTotal = tests.filter((t) => t.status === 'BLOCKED').length;
  const notTestedTotal = tests.filter((t) => t.status === 'NOT_TESTED').length;
  const notApplicableTotal = tests.filter((t) => t.status === 'NOT_APPLICABLE').length;
  const executedTotal = passedTotal + failedTotal + warningTotal;
  const applicableTotal = tests.length - notApplicableTotal;

  const coveragePct = applicableTotal > 0 ? Number(((executedTotal / applicableTotal) * 100).toFixed(1)) : 0;
  // Confidence blends weighted dimension participation (60%) + test execution coverage (40%)
  const confidencePct = Number(((testedWeightSum * 0.6) + (coveragePct * 0.4)).toFixed(1));

  const openFindings = findings.filter((f) => f.remediationStatus !== 'RESOLVED');
  const criticalOpen = openFindings.filter((f) => f.severity === 'CRITICAL').length;
  const highOpen = openFindings.filter((f) => f.severity === 'HIGH').length;
  const mediumOpen = openFindings.filter((f) => f.severity === 'MEDIUM').length;
  const lowOpen = openFindings.filter((f) => f.severity === 'LOW').length;
  const infoOpen = openFindings.filter((f) => f.severity === 'INFO').length;

  const secScore = dimensionScores.find((d) => d.dimension === 'security')?.score ?? null;
  const criticalGateReasons: string[] = [];
  if (criticalOpen > 0) {
    criticalGateReasons.push(`Terdapat ${criticalOpen} temuan CRITICAL berstatus terbuka.`);
  }
  if (secScore !== null && secScore < 60) {
    criticalGateReasons.push(`Skor dimensi Keamanan (${secScore}/100) berada di bawah ambang minimum 60.`);
  }
  if (testedWeightSum < 50) {
    criticalGateReasons.push(`Bobot dimensi teruji baru ${testedWeightSum}% (minimal 50% untuk klaim kesiapan rilis).`);
  }
  if (overallScore === null || overallScore < 75) {
    criticalGateReasons.push(
      overallScore === null
        ? 'Belum ada dimensi yang dieksekusi.'
        : `Skor keseluruhan (${overallScore}/100) belum mencapai ambang rilis produksi (>= 75).`
    );
  }
  if (highOpen >= 3) {
    criticalGateReasons.push(`Terdapat ${highOpen} temuan HIGH terbuka (maksimal 2 untuk rilis produksi).`);
  }

  const criticalGateTriggered = criticalOpen > 0 || (secScore !== null && secScore < 60);
  const productionReady = criticalGateReasons.length === 0 && overallScore !== null && overallScore >= 75 && !criticalGateTriggered;

  const readinessReason = productionReady
    ? `Layak produksi berbasis bukti teruji (skor ${overallScore}/100, cakupan ${coveragePct}%, 0 temuan CRITICAL, keamanan ${secScore ?? 'N/A'}/100). Catatan: uji berstatus BLOCKED/MANUAL tetap disarankan sebelum go-live skala besar.`
    : criticalGateReasons.join(' ');

  return {
    overallScore,
    classification: classifyScore(overallScore),
    coveragePct,
    confidencePct,
    productionReady,
    readinessReason,
    criticalGateTriggered,
    criticalGateReasons,
    dimensionScores,
    counts: {
      critical: criticalOpen,
      high: highOpen,
      medium: mediumOpen,
      low: lowOpen,
      info: infoOpen,
      passed: passedTotal,
      failed: failedTotal,
      warning: warningTotal,
      blocked: blockedTotal,
      notTested: notTestedTotal,
      notApplicable: notApplicableTotal,
      totalTests: tests.length,
      totalFindings: findings.length,
    },
  };
}

function buildStrategicOptions(dim: AuditDimensionId, hasIssues: boolean): StrategicOption[] {
  const map: Record<AuditDimensionId, StrategicOption[]> = {
    functional: [
      {
        tier: 'QUICK_FIX',
        title: 'Tambal Validasi & Jalankan Vitest Terarah',
        summary: 'Perbaiki endpoint atau asersi yang gagal/warning beserta validasi Zod pada payload bermasalah.',
        pros: ['Cepat dieksekusi (< 1 jam)', 'Risiko perubahan luas sangat rendah'],
        cons: ['Tidak menutup celah arsitektur skema bila berulang'],
        riskLevel: 'LOW',
        effortEstimate: '1–2 jam',
        whenToUse: 'Saat terdapat kegagalan lokal atau warning migrasi/validasi minor.',
      },
      {
        tier: 'STANDARD_FIX',
        title: 'Otomasi Suite Integrasi & Paritas RLS',
        summary: 'Aktifkan eksekusi Vitest penuh di CI/CD serta pastikan setiap migrasi SQLite memiliki padanan RLS PostgreSQL.',
        pros: ['Mencegah regresi lintas rilis', 'Menjaga isolasi multi-tenant tetap konsisten'],
        cons: ['Menambah waktu pipeline CI ~30–60 detik'],
        riskLevel: 'LOW',
        effortEstimate: '0.5–1 hari',
        whenToUse: 'Standar wajib sebelum rilis ke staging/produksi.',
      },
      {
        tier: 'STRUCTURAL_REFACTOR',
        title: 'Contract Testing OpenAPI + Zod End-to-End',
        summary: 'Hasilkan skema OpenAPI tunggal dari validator Zod sehingga kontrak frontend-backend diverifikasi otomatis.',
        pros: ['Menghilangkan drift tipe API', 'Dokumentasi API selalu mutakhir'],
        cons: ['Perlu refaktor bertahap pada seluruh route handler'],
        riskLevel: 'MEDIUM',
        effortEstimate: '3–5 hari',
        whenToUse: 'Saat jumlah endpoint melebihi 50 route atau mulai diintegrasikan tim eksternal.',
      },
      {
        tier: 'LONG_TERM_ARCHITECTURE',
        title: 'Dual-DB Parity Runner & Synthetic Monitoring',
        summary: 'Jalankan suite pengujian terhadap PostgreSQL nyata (Supabase/Docker) plus synthetic probe terjadwal 24/7.',
        pros: ['Jaminan paritas SQLite vs PostgreSQL 100%', 'Deteksi dini kegagalan produksi'],
        cons: ['Membutuhkan infrastruktur container CI & biaya observabilitas'],
        riskLevel: 'MEDIUM',
        effortEstimate: '1–2 minggu',
        whenToUse: 'Untuk operasional enterprise multi-entitas dengan SLA tinggi.',
      },
    ],
    security: [
      {
        tier: 'QUICK_FIX',
        title: 'Aktifkan Header Pengerasan & Sembunyikan X-Powered-By',
        summary: 'Matikan X-Powered-By di Express, perketat CSP iframe-safe, dan tutup warning route minor.',
        pros: ['Dampak langsung pada skor OWASP A05', 'Tanpa breaking change API'],
        cons: ['Tidak menggantikan audit penetrasi DAST'],
        riskLevel: 'LOW',
        effortEstimate: '30–60 menit',
        whenToUse: 'Direkomendasikan segera untuk setiap deployment web.',
      },
      {
        tier: 'STANDARD_FIX',
        title: 'Integrasi Audit Dependensi & Secret Gate di CI',
        summary: 'Pasang `bun audit`, Gitleaks pre-commit, dan aturan RBAC negative test pada setiap PR.',
        pros: ['Mencegah kebocoran kredensial sebelum masuk Git', 'Deteksi CVE lebih dini'],
        cons: ['Perlu triase rutin untuk advisory transitif'],
        riskLevel: 'LOW',
        effortEstimate: '1 hari',
        whenToUse: 'Untuk tim aktif yang sering memperbarui dependensi.',
      },
      {
        tier: 'STRUCTURAL_REFACTOR',
        title: 'Centralized Policy Engine & SAST Semgrep Ruleset',
        summary: 'Sentralisasi guard RBAC/tenant di layer middleware deklaratif plus custom rule Semgrep.',
        pros: ['Mengurangi risiko endpoint lupa dipasangi auth', 'Auditabilitas kepatuhan tinggi'],
        cons: ['Memerlukan penyesuaian beberapa file route'],
        riskLevel: 'MEDIUM',
        effortEstimate: '3–5 hari',
        whenToUse: 'Saat standar kepatuhan internal menuntut ASVS Level 2.',
      },
      {
        tier: 'LONG_TERM_ARCHITECTURE',
        title: 'Automated DAST (OWASP ZAP) & WAF + KMS Secret Rotation',
        summary: 'Jadwalkan pemindaian DAST berkala terhadap staging, WAF di edge, serta rotasi secret otomatis via KMS.',
        pros: ['Perlindungan berlapis tingkat enterprise', 'Siap audit eksternal/SOC2'],
        cons: ['Biaya infrastruktur dan tata kelola keamanan berkelanjutan'],
        riskLevel: 'HIGH',
        effortEstimate: '2–4 minggu',
        whenToUse: 'Wajib sebelum memproses dana riil atau data finansial regulasi ketat.',
      },
    ],
    performance: [
      {
        tier: 'QUICK_FIX',
        title: 'Pecah Vendor Chunk & Aktifkan Kompresi Brotli/Gzip',
        summary: 'Pisahkan library besar (ECharts, ExcelJS) dengan manualChunks/React.lazy dan aktifkan kompresi respon.',
        pros: ['Payload transfer awal turun 55–70%', 'Implementasi ringan di Vite/proxy'],
        cons: ['Tidak mengurangi beban query DB jika data sangat besar'],
        riskLevel: 'LOW',
        effortEstimate: '2–3 jam',
        whenToUse: 'Saat chunk JS terbesar melewati 500–1500 KB raw.',
      },
      {
        tier: 'STANDARD_FIX',
        title: 'Indeks Komposit SQLite/PostgreSQL & Caching Agregasi',
        summary: 'Audit query dashboard dengan EXPLAIN QUERY PLAN dan tambahkan indeks komposit `(tenant_id, period_date)`.',
        pros: ['Latensi P95 stabil meski baris transaksi tumbuh', 'Mengurangi beban CPU server'],
        cons: ['Sedikit overhead saat operasi write masif'],
        riskLevel: 'LOW',
        effortEstimate: '1 hari',
        whenToUse: 'Ketika volume transaksi mulai menembus puluhan ribu baris.',
      },
      {
        tier: 'STRUCTURAL_REFACTOR',
        title: 'Pipeline Lighthouse CI & k6 Load Testing di Staging',
        summary: 'Tambahkan runner Lighthouse (Core Web Vitals) dan skrip k6 (100–500 VU) untuk menghilangkan status BLOCKED.',
        pros: ['Menghasilkan metrik LCP/INP/CLS & stress test nyata', 'Deteksi regresi performa tiap rilis'],
        cons: ['Membutuhkan runner CI dengan Chromium & k6'],
        riskLevel: 'MEDIUM',
        effortEstimate: '2–4 hari',
        whenToUse: 'Saat membutuhkan verifikasi kapasitas pengguna puncak.',
      },
      {
        tier: 'LONG_TERM_ARCHITECTURE',
        title: 'Materialized Read Models & Edge CDN Caching',
        summary: 'Sajikan KPI analitik dari materialized view terjadwal/incremental serta aset statis lewat CDN global.',
        pros: ['P95 dashboard konsisten < 50ms di skala besar', 'Efisiensi biaya DB'],
        cons: ['Menambah kompleksitas invalidasi cache (eventual consistency)'],
        riskLevel: 'MEDIUM',
        effortEstimate: '2–3 minggu',
        whenToUse: 'Saat melayani ratusan perusahaan/tenant secara bersamaan.',
      },
    ],
    code_quality: [
      {
        tier: 'QUICK_FIX',
        title: 'Bersihkan Warning Hygiene & Orphan Import',
        summary: 'Hapus `console.log` debug, isi komentar/handler pada `catch` kosong, dan rapikan `any` eksplisit.',
        pros: ['Meningkatkan keterbacaan segera', 'Zero risiko fungsional'],
        cons: ['Tidak mengubah ukuran file monolitik'],
        riskLevel: 'LOW',
        effortEstimate: '1–2 jam',
        whenToUse: 'Pemeliharaan rutin setiap akhir sprint.',
      },
      {
        tier: 'STANDARD_FIX',
        title: 'Pecah File > 900 Baris Menjadi Sub-Modul Kohesif',
        summary: 'Ekstrak bagian UI/service besar ke komponen kecil (300–500 baris) dengan tipe kontrak ketat.',
        pros: ['Review PR jauh lebih cepat', 'Unit test lebih mudah ditulis'],
        cons: ['Perlu pengujian regresi pasca pemecahan'],
        riskLevel: 'LOW',
        effortEstimate: '1–2 hari',
        whenToUse: 'Saat berkas mulai sulit dinavigasi atau sering memicu konflik merge.',
      },
      {
        tier: 'STRUCTURAL_REFACTOR',
        title: 'Aktifkan Strict TypeScript & Dependency Boundary Rules',
        summary: 'Terapkan `strict: true`, ESLint import boundaries, dan larangan circular dependency otomatis.',
        pros: ['Mencegah bug null/undefined sejak kompilasi', 'Arsitektur tetap bersih'],
        cons: ['Perlu perbaikan awal sejumlah anotasi tipe'],
        riskLevel: 'MEDIUM',
        effortEstimate: '2–4 hari',
        whenToUse: 'Saat basis kode berkembang melewati 50+ modul.',
      },
      {
        tier: 'LONG_TERM_ARCHITECTURE',
        title: 'Modular Monolith / Workspace Packages',
        summary: 'Pisahkan domain inti (`treasury`, `accounting`, `audit-engine`, `ui-kit`) sebagai paket internal terversi.',
        pros: ['Isolasi perubahan maksimal', 'Tim dapat bekerja paralel tanpa saling ganggu'],
        cons: ['Overhead tooling monorepo'],
        riskLevel: 'HIGH',
        effortEstimate: '2–4 minggu',
        whenToUse: 'Untuk organisasi dengan banyak squad engineer.',
      },
    ],
    reliability: [
      {
        tier: 'QUICK_FIX',
        title: 'Lengkapi ErrorBoundary UI & Timeout Fetch',
        summary: 'Bungkus setiap modul lazy dengan React ErrorBoundary dan tombol muat ulang aman.',
        pros: ['Mencegah layar putih menyeluruh', 'Implementasi singkat'],
        cons: ['Belum mencakup retry terdistribusi'],
        riskLevel: 'LOW',
        effortEstimate: '1–2 jam',
        whenToUse: 'Segera jika ErrorBoundary belum merata.',
      },
      {
        tier: 'STANDARD_FIX',
        title: 'Idempotency Key & Latihan Restore Backup Berkala',
        summary: 'Uji otomatis prosedur backup/restore (RTO/RPO) dan idempotensi pada seluruh mutasi finansial.',
        pros: ['Menjamin data aman saat insiden server', 'Mencegah double-posting saat retry'],
        cons: ['Perlu jadwal uji berkala'],
        riskLevel: 'LOW',
        effortEstimate: '1–2 hari',
        whenToUse: 'Standar operasional sistem treasury/keuangan.',
      },
      {
        tier: 'STRUCTURAL_REFACTOR',
        title: 'Structured Logging & OpenTelemetry Tracing',
        summary: 'Ekspor `X-Correlation-Id`, latensi, dan error terstruktur ke platform observabilitas terpusat.',
        pros: ['MTTR turun drastis saat insiden produksi', 'Jejak audit lintas request jelas'],
        cons: ['Perlu setup kolektor log/metric'],
        riskLevel: 'MEDIUM',
        effortEstimate: '3–5 hari',
        whenToUse: 'Saat aplikasi dipindahkan ke environment multi-instance.',
      },
      {
        tier: 'LONG_TERM_ARCHITECTURE',
        title: 'Multi-AZ HA Database & Automated Chaos Testing',
        summary: 'Replika DB otomatis dengan failover, circuit breaker untuk layanan eksternal, dan uji fault-injection.',
        pros: ['Ketahanan tinggi terhadap kegagalan zona/jaringan', 'SLA > 99.9%'],
        cons: ['Biaya cloud lebih tinggi'],
        riskLevel: 'HIGH',
        effortEstimate: '2–4 minggu',
        whenToUse: 'Untuk layanan mission-critical skala nasional/regional.',
      },
    ],
    accessibility: [
      {
        tier: 'QUICK_FIX',
        title: 'Tambahkan aria-label pada Tombol Ikon & Role Semantik',
        summary: 'Lengkapi `aria-label` berbahasa Indonesia pada seluruh tombol ikon-saja dan pastikan modal memakai `aria-modal="true"`.',
        pros: ['Perbaikan cepat dengan dampak langsung bagi screen reader', 'Zero perubahan visual'],
        cons: ['Tidak menggantikan uji pembaca layar manual'],
        riskLevel: 'LOW',
        effortEstimate: '1–2 jam',
        whenToUse: 'Segera bila scanner mendeteksi tombol ikon tanpa label.',
      },
      {
        tier: 'STANDARD_FIX',
        title: 'Otomasi axe-core + Dukungan prefers-reduced-motion',
        summary: 'Tambahkan aturan `prefers-reduced-motion` global dan jalankan `axe-core` di pipeline browser.',
        pros: ['Deteksi dini pelanggaran WCAG otomatis', 'Nyaman bagi pengguna sensitif gerak'],
        cons: ['Hanya mencakup ~40–55% kriteria WCAG'],
        riskLevel: 'LOW',
        effortEstimate: '1 hari',
        whenToUse: 'Bagian dari standar QA rilis frontend.',
      },
      {
        tier: 'STRUCTURAL_REFACTOR',
        title: 'Focus Trap & Navigasi Keyboard Penuh pada Tabel/Modal',
        summary: 'Standarkan dialog, dropdown, dan tabel interaktif dengan focus management dan skip-link.',
        pros: ['Pengalaman power-user keyboard sangat efisien', 'Kepatuhan WCAG 2.2 AA lebih matang'],
        cons: ['Perlu uji cermat pada komponen kustom'],
        riskLevel: 'MEDIUM',
        effortEstimate: '2–4 hari',
        whenToUse: 'Untuk aplikasi enterprise dengan pengguna intensif.',
      },
      {
        tier: 'LONG_TERM_ARCHITECTURE',
        title: 'Audit Manual Assistive Tech & Sertifikasi WCAG 2.2 AA',
        summary: 'Lakukan walkthrough manual dengan NVDA, JAWS, dan VoiceOver serta sediakan alternatif tabel untuk semua grafik.',
        pros: ['Kepatuhan inklusif nyata yang terverifikasi manusia', 'Siap tender BUMN/enterprise'],
        cons: ['Membutuhkan waktu dan spesialis a11y'],
        riskLevel: 'LOW',
        effortEstimate: '1–2 minggu',
        whenToUse: 'Sebelum rilis publik luas atau kepatuhan regulasi aksesibilitas.',
      },
    ],
    compatibility: [
      {
        tier: 'QUICK_FIX',
        title: 'Bungkus Tabel & Chart Lebar dengan overflow-x-auto',
        summary: 'Pastikan setiap tabel finansial dan strip tab dapat digulir horizontal rapi pada viewport 320–430px.',
        pros: ['Mencegah horizontal page overflow di ponsel kecil', 'Mudah diterapkan'],
        cons: ['Belum terverifikasi screenshot piksel nyata'],
        riskLevel: 'LOW',
        effortEstimate: '1–2 jam',
        whenToUse: 'Saat menambah tabel/dashboard baru.',
      },
      {
        tier: 'STANDARD_FIX',
        title: 'Pasang Playwright CI (Chromium, Firefox, WebKit)',
        summary: 'Jalankan smoke test render lintas 9 viewport (320px–1920px) untuk mengganti status BLOCKED menjadi teruji nyata.',
        pros: ['Bukti screenshot & deteksi console error otomatis', 'Menangkap bug Safari/WebKit'],
        cons: ['Image CI lebih besar (~1 GB browser binary)'],
        riskLevel: 'LOW',
        effortEstimate: '1–2 hari',
        whenToUse: 'Rekomendasi utama untuk menaikkan Confidence Score kompatibilitas.',
      },
      {
        tier: 'STRUCTURAL_REFACTOR',
        title: 'Visual Regression Testing Berbasis Baseline Snapshot',
        summary: 'Bandingkan snapshot piksel Dark & Light Mode pada setiap PR terhadap branch utama.',
        pros: ['Mencegah pergeseran layout tak sengaja', 'Menjaga konsistensi tipografi & grafik'],
        cons: ['Perlu pembaruan baseline saat UI sengaja diubah'],
        riskLevel: 'MEDIUM',
        effortEstimate: '3–4 hari',
        whenToUse: 'Ketika jumlah dashboard visual terus bertambah.',
      },
      {
        tier: 'LONG_TERM_ARCHITECTURE',
        title: 'Real-Device Cloud Matrix (iOS Safari & Android Chrome)',
        summary: 'Integrasikan device farm untuk menguji perangkat fisik nyata, touch gesture, dan performa mobile GPU.',
        pros: ['Akurasi dunia nyata tertinggi', 'Menangkap bug font/safe-area perangkat'],
        cons: ['Membutuhkan lisensi layanan device cloud'],
        riskLevel: 'LOW',
        effortEstimate: '1–2 minggu',
        whenToUse: 'Saat trafik pengguna mobile eksekutif signifikan.',
      },
    ],
    deployment: [
      {
        tier: 'QUICK_FIX',
        title: 'Lengkapi .env.example & Verifikasi Build Artifact',
        summary: 'Dokumentasikan semua env key (tanpa nilai secret) dan pastikan `npm run build` berjalan bersih.',
        pros: ['Deployment ulang konsisten & bebas tebak-tebakan', 'Sangat cepat'],
        cons: ['Hanya menyentuh konfigurasi dasar'],
        riskLevel: 'LOW',
        effortEstimate: '30 menit',
        whenToUse: 'Sebelum menyerahkan repositori atau deploy ke environment baru.',
      },
      {
        tier: 'STANDARD_FIX',
        title: 'CI/CD Pipeline dengan Release Gate UWSAE',
        summary: 'Jalankan `tsc --noEmit`, `vitest run`, `npm run build`, dan audit UWSAE otomatis sebelum deploy.',
        pros: ['Menahan rilis jika Critical Gate terpicu', 'Jejak audit rilis tersimpan rapi'],
        cons: ['Perlu konfigurasi workflow YAML'],
        riskLevel: 'LOW',
        effortEstimate: '0.5–1 hari',
        whenToUse: 'Standar minimum tim produksi.',
      },
      {
        tier: 'STRUCTURAL_REFACTOR',
        title: 'Container Hardening & Blue-Green / Canary Rollout',
        summary: 'Gunakan multi-stage Dockerfile non-root, healthcheck `/api/ready`, dan strategi rollback otomatis.',
        pros: ['Zero-downtime deployment', 'Rollback < 1 menit jika anomali'],
        cons: ['Kompleksitas orkestrasi container'],
        riskLevel: 'MEDIUM',
        effortEstimate: '2–4 hari',
        whenToUse: 'Untuk rilis produksi rutin tanpa mengganggu jam operasional.',
      },
      {
        tier: 'LONG_TERM_ARCHITECTURE',
        title: 'Infrastructure-as-Code (IaC) & Multi-Environment Parity',
        summary: 'Kelola LOCAL/STAGING/PRODUCTION secara deklaratif dengan Terraform/Pulumi dan migrasi zero-downtime.',
        pros: ['Reproduksibilitas infrastruktur 100%', 'Audit kepatuhan perubahan infra'],
        cons: ['Investasi awal DevOps'],
        riskLevel: 'MEDIUM',
        effortEstimate: '2–3 minggu',
        whenToUse: 'Untuk operasional enterprise multi-region.',
      },
    ],
  };

  return hasIssues ? map[dim] : map[dim].slice(0, 4);
}

/**
 * VIII. Automated Audit Intelligence Engine (Indonesian, evidence-grounded, zero fabricated numbers)
 */
export function buildAuditIntelligence(
  scoring: ScoringResult,
  tests: AuditTestRecord[],
  findings: AuditFindingRecord[],
  repoSummary: RepoSummary | null,
  tools: ToolAvailabilityEntry[]
): ExecutiveIntelligence {
  const dimensions: Record<string, DimensionIntelligence> = {};

  for (const ds of scoring.dimensionScores) {
    const dimTests = tests.filter((t) => t.dimension === ds.dimension);
    const dimFindings = findings.filter((f) => f.dimension === ds.dimension && f.remediationStatus !== 'RESOLVED');
    const failedTests = dimTests.filter((t) => t.status === 'FAIL');
    const warnTests = dimTests.filter((t) => t.status === 'WARNING');
    const blockedTests = dimTests.filter((t) => t.status === 'BLOCKED');

    const descriptive =
      ds.score === null
        ? `Dimensi ${ds.labelId} (bobot ${ds.weightPct}%) belum memiliki kasus uji yang berhasil dieksekusi (status: ${ds.status}; ${blockedTests.length} diblokir, ${ds.notTested} belum diuji). Skor tidak difabrikasi.`
        : `Dimensi ${ds.labelId} (bobot ${ds.weightPct}%) meraih skor terukur ${ds.score}/100 (${ds.classification}) dengan cakupan eksekusi ${ds.coveragePct}%. Dari ${ds.totalChecks} pemeriksaan: ${ds.passed} PASS, ${ds.warning} WARNING, ${ds.failed} FAIL, ${ds.blocked} BLOCKED, dan ${ds.notTested} NOT_TESTED. Terdapat ${ds.findingsCount} temuan terbuka (${ds.criticalCount} CRITICAL, ${ds.highCount} HIGH).`;

    let diagnostic = '';
    if (ds.score === null) {
      diagnostic =
        blockedTests.length > 0
          ? `Eksekusi terhambat karena tool atau akses runtime belum tersedia: ${blockedTests.map((t) => t.testCode).join(', ')}.`
          : 'Modul tidak dipilih pada konfigurasi audit saat ini atau memerlukan eksekusi manual/khusus.';
    } else if (failedTests.length > 0 || dimFindings.length > 0) {
      const topReasons = [
        ...failedTests.slice(0, 2).map((t) => `[FAIL ${t.testCode}] ${t.actualResult}`),
        ...dimFindings.slice(0, 2).map((f) => `[${f.severity} ${f.findingCode}] ${f.title}`),
      ];
      diagnostic = `Penurunan skor dipicu langsung oleh bukti temuan nyata: ${topReasons.join('; ')}.`;
    } else if (warnTests.length > 0) {
      diagnostic = `Tidak ada kegagalan kritis, namun ${warnTests.length} pemeriksaan berstatus WARNING (${warnTests.map((t) => t.testCode).join(', ')}) yang menurunkan skor dari nilai sempurna.`;
    } else {
      diagnostic = `Seluruh pemeriksaan yang dieksekusi pada dimensi ${ds.labelId} lulus tanpa pelanggaran.${blockedTests.length > 0 ? ` Namun ${blockedTests.length} uji lanjutan (${blockedTests.map((t) => t.testCode).join(', ')}) masih berstatus BLOCKED karena tool eksternal belum terpasang.` : ''}`;
    }

    let impact = '';
    if (ds.criticalCount > 0) {
      impact = `Dampak tinggi/kritis: ${ds.criticalCount} temuan CRITICAL pada ${ds.labelId} langsung memicu Critical Gate sehingga sistem TIDAK layak dinyatakan siap produksi sebelum ditangani.`;
    } else if (ds.highCount > 0 || failedTests.length > 0) {
      impact = `Dampak operasional signifikan: kegagalan pada ${ds.labelId} berpotensi memunculkan insiden fungsional, risiko keamanan, atau hambatan rilis apabila dibiarkan.`;
    } else if (ds.warning > 0 || dimFindings.length > 0) {
      impact = `Dampak terkendali (rendah–menengah): sistem dapat beroperasi normal, namun perbaikan terarah disarankan untuk menekan utang teknis dan meningkatkan margin keamanan.`;
    } else if (ds.score === null) {
      impact = `Dampak ketidakpastian: tanpa bukti uji pada ${ds.labelId}, risiko aktual di area ini belum terkonfirmasi.`;
    } else {
      impact = `Dampak positif: dimensi ${ds.labelId} berkontribusi ${ds.weightedContribution ?? 0} poin terhadap skor bobot keseluruhan dengan risiko residual rendah pada cakupan yang teruji.`;
    }

    const prescriptive: string[] = [];
    for (const f of dimFindings.slice(0, 3)) {
      prescriptive.push(`[${f.remediationPriority}] ${f.proposedSolution} (Validasi: ${f.validationCriteria})`);
    }
    if (blockedTests.length > 0) {
      prescriptive.push(
        `Pasang tool eksternal yang belum tersedia untuk membuka ${blockedTests.length} uji berstatus BLOCKED (${blockedTests.map((t) => t.testCode).join(', ')}).`
      );
    }
    if (prescriptive.length === 0) {
      prescriptive.push(`Pertahankan kualitas ${ds.labelId} dengan menjalankan audit ulang otomatis pada setiap perubahan kode besar.`);
    }

    dimensions[ds.dimension] = {
      dimension: ds.dimension,
      labelId: ds.labelId,
      score: ds.score,
      classification: ds.classification,
      descriptive,
      diagnostic,
      impact,
      prescriptive,
      strategicOptions: buildStrategicOptions(ds.dimension, dimFindings.length > 0 || failedTests.length > 0 || warnTests.length > 0),
    };
  }

  const testedDims = scoring.dimensionScores.filter((d) => d.score !== null);
  const topStrengths = [...testedDims]
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .slice(0, 3)
    .filter((d) => (d.score ?? 0) >= 80)
    .map((d) => `${d.labelId}: ${d.score}/100 (${d.passed} PASS, cakupan ${d.coveragePct}%)`);

  const openFindings = findings.filter((f) => f.remediationStatus !== 'RESOLVED');
  const topRisks = [...openFindings]
    .sort((a, b) => b.riskScore - a.riskScore)
    .slice(0, 5)
    .map((f) => `[${f.severity} · Risiko ${f.riskScore}/25] ${f.title} (${f.affectedFile ?? f.module})`);

  const missingTools = tools.filter((t) => !t.available);
  const limitationsAndManualNeeds = [
    ...missingTools.map((t) => `${t.tool}: tidak terpasang — ${t.impactWhenMissing}`),
    'Pengujian aksesibilitas pembaca layar (NVDA/VoiceOver), UX kognitif, dan uji penerimaan bisnis (UAT) tetap memerlukan verifikasi manual manusia.',
  ];

  let readinessVerdict: ExecutiveIntelligence['readinessVerdict'] = 'INSUFFICIENT_EVIDENCE';
  let readinessHeadline = 'Bukti Pengujian Belum Mencukupi';
  if (scoring.overallScore !== null) {
    if (scoring.productionReady) {
      readinessVerdict = 'PRODUCTION_READY';
      readinessHeadline = `Siap Produksi (Skor ${scoring.overallScore}/100 · ${scoring.classification})`;
    } else if (!scoring.criticalGateTriggered && scoring.overallScore >= 65) {
      readinessVerdict = 'CONDITIONAL_RELEASE';
      readinessHeadline = `Rilis Bersyarat — Perlu Tindak Lanjut (${scoring.overallScore}/100)`;
    } else {
      readinessVerdict = 'NOT_READY';
      readinessHeadline = `Belum Siap Produksi — Gate Kualitas Terpicu (${scoring.overallScore}/100)`;
    }
  }

  const repoNote = repoSummary
    ? `Pemindaian mencakup ${repoSummary.totalFiles} berkas (${repoSummary.totalLines.toLocaleString('id-ID')} baris kode), ${repoSummary.apiRoutes.length} route API, dan ${repoSummary.migrationFiles.sqlite} migrasi SQLite / ${repoSummary.migrationFiles.supabase} migrasi Supabase.`
    : '';

  const summaryParagraph =
    scoring.overallScore === null
      ? `Audit belum menghasilkan skor karena tidak ada pemeriksaan yang tereksekusi. ${repoNote}`
      : `Berdasarkan bukti eksekusi nyata pada ${scoring.counts.passed + scoring.counts.warning + scoring.counts.failed} pemeriksaan aktif (${scoring.counts.passed} PASS, ${scoring.counts.warning} WARNING, ${scoring.counts.failed} FAIL; ditambah ${scoring.counts.blocked} BLOCKED & ${scoring.counts.notTested} NOT_TESTED yang tidak dipalsukan), sistem memperoleh skor berbobot ${scoring.overallScore}/100 (${scoring.classification}) dengan cakupan ${scoring.coveragePct}% dan tingkat keyakinan bukti ${scoring.confidencePct}%. ${repoNote} Status kesiapan: ${scoring.readinessReason}`;

  return {
    summaryParagraph,
    readinessVerdict,
    readinessHeadline,
    criticalGateTriggered: scoring.criticalGateTriggered,
    criticalGateReasons: scoring.criticalGateReasons,
    topStrengths,
    topRisks,
    limitationsAndManualNeeds,
    dimensions,
  };
}
