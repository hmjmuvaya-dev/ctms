import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Plus,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { apiFetch, ApiError } from '../../lib/apiClient';
import { formatCurrencyDisplay } from '../../lib/financial-engine/decimalUtils';
import { Company, CurrencyCode } from '../../types/ctms';
import { EmptyState, ErrorState, LoadingSkeleton, StatusBadge } from '../../components/UiPrimitives';

interface RiskOverviewPayload {
  reportingCurrency: CurrencyCode;
  liquidityRisk: {
    availableCash?: string;
    minimumOperatingCash?: string;
    excessCash?: string;
    cashPositionGap?: string;
    cashRunwayMonths?: string | null;
    cashRunwayStatus?: string;
    currentRatio?: string | null;
  };
  fxRisk: {
    totalNetExposureReporting?: string;
    unhedgedShock10PctImpact?: string;
  };
  interestRateRisk: {
    fixedPrincipal: string;
    floatingPrincipal: string;
    floatingSharePct: string;
    currentAnnualInterest: string;
    scenarios: Array<{
      shockBps: number;
      incrementalAnnualExpense: string;
      projectedAnnualExpense: string;
      monthlyImpact: string;
    }>;
  };
  concentrationRisk: {
    banks?: { topCounterpartyName: string | null; topSharePct: string; hhiScore: string; concentrationRisk: string; breakdown: Array<{ name: string; amount: string; sharePct: string }> };
    customers?: { topCounterpartyName: string | null; topSharePct: string; hhiScore: string; concentrationRisk: string };
    suppliers?: { topCounterpartyName: string | null; topSharePct: string; hhiScore: string; concentrationRisk: string };
  };
  debtMaturityCalendar: Array<{ bucket: string; amountDecimal: string; currencyCode: CurrencyCode }>;
  covenants: Array<{
    covenantId: string;
    covenantName: string;
    metricCode: string;
    operator: 'GTE' | 'LTE';
    thresholdDecimal: string;
    actualDecimal: string | null;
    headroomPct: string | null;
    complianceStatus: string;
  }>;
  riskRegister: Array<Record<string, unknown>>;
  heatmapMatrix: number[][];
  reviewHistory: Array<Record<string, unknown>>;
}

interface CommodityOverviewPayload {
  commodities: Array<Record<string, unknown>>;
  prices: Array<Record<string, unknown>>;
  exposures: Array<Record<string, unknown>>;
  summaries: Array<{
    commodityCode: string;
    commodityName: string;
    standardUnit: string;
    latestPriceDecimal: string | null;
    latestPriceCurrency: CurrencyCode;
    physicalVolume: string;
    contractedVolume: string;
    forecastVolume: string;
    hedgedVolume: string;
    netExposureVolume: string;
    netExposureValueReporting: string;
    unhedgedRatioPct: string;
    sensitivityPlus10Pct: string;
    sensitivityMinus10Pct: string;
  }>;
}

export const RiskManagementView: React.FC<{
  token: string;
  tenantId: string;
  companies: Company[];
  selectedCompanyId: string | null;
  reportingCurrency: CurrencyCode;
}> = ({ token, tenantId, companies, selectedCompanyId, reportingCurrency }) => {
  const [subTab, setSubTab] = useState<'OVERVIEW' | 'COVENANTS' | 'REGISTER' | 'EWS' | 'COMMODITIES' | 'SENSITIVITY_4D'>('OVERVIEW');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [riskData, setRiskData] = useState<RiskOverviewPayload | null>(null);
  const [ewsAlerts, setEwsAlerts] = useState<Array<Record<string, unknown>>>([]);
  const [ewsRules, setEwsRules] = useState<Array<Record<string, unknown>>>([]);
  const [scanningEws, setScanningEws] = useState(false);

  // Commodity & 4-Domain Sensitivity state
  const [cmdOverview, setCmdOverview] = useState<CommodityOverviewPayload | null>(null);
  const [sensAnalyses, setSensAnalyses] = useState<Array<Record<string, unknown>>>([]);
  const [cmdId, setCmdId] = useState('');
  const [cmdLayer, setCmdLayer] = useState<'PHYSICAL' | 'CONTRACTED' | 'FORECAST' | 'HEDGED'>('PHYSICAL');
  const [cmdDir, setCmdDir] = useState<'PURCHASE' | 'SALES' | 'INVENTORY'>('PURCHASE');
  const [cmdVol, setCmdVol] = useState('1200');
  const [cmdPrice, setCmdPrice] = useState('125');
  const [cmdCur, setCmdCur] = useState<CurrencyCode>('USD');
  const [cmdPeriod, setCmdPeriod] = useState('2026-Q4');
  const [cmdSpotPrice, setCmdSpotPrice] = useState('128.50');

  const [sensDomain, setSensDomain] = useState<'FX' | 'INTEREST_RATE' | 'COMMODITY' | 'INFLATION'>('FX');
  const [sensName, setSensName] = useState('Uji Sensitivitas Kurs +10%');
  const [sensShockVal, setSensShockVal] = useState('10');
  const [sensPassThrough, setSensPassThrough] = useState('40');

  const targetCompanyId = selectedCompanyId || companies[0]?.id || '';

  // Covenant form
  const [covName, setCovName] = useState('DSCR Fasilitas Kredit Investasi');
  const [covMetric, setCovMetric] = useState<'DSCR' | 'NET_DEBT_TO_EBITDA' | 'DEBT_TO_EQUITY' | 'INTEREST_COVERAGE' | 'CURRENT_RATIO'>('DSCR');
  const [covOp, setCovOp] = useState<'GTE' | 'LTE'>('GTE');
  const [covThresh, setCovThresh] = useState('1.25');

  // Risk Register form
  const [riskCode, setRiskCode] = useState('');
  const [riskCat, setRiskCat] = useState<'LIQUIDITY' | 'FX' | 'INTEREST_RATE' | 'COUNTERPARTY' | 'DEBT_COVENANT' | 'MACRO' | 'OPERATIONAL'>('FX');
  const [riskTitle, setRiskTitle] = useState('');
  const [riskDesc, setRiskDesc] = useState('');
  const [riskProb, setRiskProb] = useState(4);
  const [riskImp, setRiskImp] = useState(4);
  const [riskMitigation, setRiskMitigation] = useState('');

  // EWS resolution note map
  const [noteByAlert, setNoteByAlert] = useState<Record<string, string>>({});

  const loadAll = async () => {
    if (!token || !tenantId) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ tenantId, currency: reportingCurrency });
      if (selectedCompanyId) qs.set('companyId', selectedCompanyId);
      const [rRes, eRes, cRes, sRes] = await Promise.all([
        apiFetch<RiskOverviewPayload>(`/api/phase3/risk/overview?${qs.toString()}`, { token }),
        apiFetch<{ rules: Array<Record<string, unknown>>; alerts: Array<Record<string, unknown>> }>(
          `/api/phase3/ews/overview?${qs.toString()}`,
          { token }
        ),
        apiFetch<CommodityOverviewPayload>(`/api/phase3/commodities/overview?${qs.toString()}`, { token }).catch(() => null),
        apiFetch<{ analyses: Array<Record<string, unknown>> }>(`/api/phase3/sensitivity/analyses?${qs.toString()}`, { token }).catch(() => ({ analyses: [] })),
      ]);
      setRiskData(rRes);
      setEwsRules(eRes.rules);
      setEwsAlerts(eRes.alerts);
      if (cRes) {
        setCmdOverview(cRes);
        if (!cmdId && cRes.commodities[0]) setCmdId(String(cRes.commodities[0].id));
      }
      setSensAnalyses(sRes.analyses);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memuat data risiko & early warning.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [token, tenantId, selectedCompanyId, reportingCurrency]);

  const handleRunEwsScan = async () => {
    setError(null);
    setSuccess(null);
    setScanningEws(true);
    try {
      const res = await apiFetch<{ scannedCandidates: number; createdCount: number; deduplicatedCount: number; alerts: Array<Record<string, unknown>> }>(
        '/api/phase3/ews/scan',
        {
          method: 'POST',
          token,
          body: { tenantId, companyId: selectedCompanyId, currencyCode: reportingCurrency },
        }
      );
      setEwsAlerts(res.alerts);
      setSuccess(`Pemindaian EWS selesai: ${res.createdCount} peringatan baru, ${res.deduplicatedCount} deduplikasi cooldown.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menjalankan pemindaian EWS.');
    } finally {
      setScanningEws(false);
    }
  };

  const handleAlertTransition = async (alertId: string, status: 'ACKNOWLEDGED' | 'IN_PROGRESS' | 'RESOLVED' | 'DISMISSED') => {
    setError(null);
    try {
      await apiFetch(`/api/phase3/ews/alerts/${alertId}`, {
        method: 'PATCH',
        token,
        body: { status, resolutionNote: noteByAlert[alertId] || `Diubah ke ${status}` },
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui status peringatan.');
    }
  };

  const handleCreateCovenant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetCompanyId) return;
    setError(null);
    try {
      await apiFetch('/api/phase3/risk/covenants', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: targetCompanyId,
          covenantName: covName,
          metricCode: covMetric,
          operator: covOp,
          thresholdDecimal: covThresh,
          warningBufferPct: '10.00',
        },
      });
      setSuccess('Debt covenant berhasil didaftarkan & dievaluasi.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menambah debt covenant.');
    }
  };

  const handleCreateRisk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetCompanyId) return;
    setError(null);
    try {
      await apiFetch('/api/phase3/risk/register', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: targetCompanyId,
          riskCode,
          category: riskCat,
          title: riskTitle,
          description: riskDesc,
          probabilityScore: riskProb,
          impactScore: riskImp,
          mitigationPlan: riskMitigation,
          residualProbability: Math.max(1, riskProb - 1),
          residualImpact: Math.max(1, riskImp - 1),
        },
      });
      setRiskCode('');
      setRiskTitle('');
      setRiskDesc('');
      setRiskMitigation('');
      setSuccess('Risiko keuangan baru dicatat ke Risk Register.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan item Risk Register.');
    }
  };

  const handleReviewRiskStatus = async (riskId: string, newStatus: 'OPEN' | 'MITIGATING' | 'MONITORED' | 'CLOSED') => {
    setError(null);
    try {
      await apiFetch(`/api/phase3/risk/register/${riskId}/status`, {
        method: 'PATCH',
        token,
        body: { newStatus, notes: `Status diperbarui menjadi ${newStatus}` },
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui status risiko.');
    }
  };

  const handleRecordCommodityPrice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cmdId || !cmdOverview) return;
    const item = cmdOverview.commodities.find((c) => String(c.id) === cmdId);
    if (!item) return;
    setError(null);
    try {
      await apiFetch('/api/phase3/commodities/prices', {
        method: 'POST',
        token,
        body: {
          tenantId,
          commodityId: cmdId,
          priceDate: new Date().toISOString().slice(0, 10),
          priceDecimal: cmdSpotPrice,
          unit: String(item.standard_unit),
          currencyCode: cmdCur,
          sourceName: 'Treasury Desk Reference',
        },
      });
      setSuccess(`Harga referensi ${String(item.name)} berhasil diperbarui.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan harga komoditas.');
    }
  };

  const handleCreateCommodityExposure = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetCompanyId || !cmdId || !cmdOverview) return;
    const item = cmdOverview.commodities.find((c) => String(c.id) === cmdId);
    if (!item) return;
    setError(null);
    try {
      await apiFetch('/api/phase3/commodities/exposures', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: targetCompanyId,
          commodityId: cmdId,
          exposureLayer: cmdLayer,
          direction: cmdDir,
          volumeDecimal: cmdVol,
          unit: String(item.standard_unit),
          priceAssumptionDecimal: cmdPrice,
          currencyCode: cmdCur,
          exposurePeriod: cmdPeriod,
          hedgedRatioPct: cmdLayer === 'HEDGED' ? '100.00' : '0.00',
        },
      });
      setSuccess(`Eksposur komoditas (${cmdLayer} · ${cmdDir}) tersimpan tanpa tumpang tindih.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan eksposur komoditas.');
    }
  };

  const handleDeleteCommodityExposure = async (expId: string) => {
    setError(null);
    try {
      await apiFetch(`/api/phase3/commodities/exposures/${expId}`, { method: 'DELETE', token });
      setSuccess('Baris eksposur komoditas dihapus.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menghapus eksposur komoditas.');
    }
  };

  const handleRunFourDomainSensitivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetCompanyId) return;
    setError(null);
    const shockOverrides: Record<string, string> = {};
    if (sensDomain === 'FX') shockOverrides.fxMovementPct = sensShockVal;
    if (sensDomain === 'INTEREST_RATE') shockOverrides.rateShockBps = sensShockVal;
    if (sensDomain === 'COMMODITY') shockOverrides.commodityPriceChangePct = sensShockVal;
    if (sensDomain === 'INFLATION') {
      shockOverrides.inflationShockPct = sensShockVal;
      shockOverrides.sellingPricePassThroughPct = sensPassThrough;
    }
    try {
      await apiFetch('/api/phase3/sensitivity/analyses', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: targetCompanyId,
          domain: sensDomain,
          analysisName: sensName,
          currencyCode: reportingCurrency,
          shockOverrides,
        },
      });
      setSuccess(`Analisis sensitivitas domain ${sensDomain} berhasil dijalankan & disimpan.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menjalankan analisis sensitivitas 4-domain.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
          {[
            { id: 'OVERVIEW', label: 'Dasbor Risiko & Suku Bunga' },
            { id: 'COVENANTS', label: `Debt Covenants (${riskData?.covenants.length ?? 0})` },
            { id: 'REGISTER', label: `Risk Register & Heatmap (${riskData?.riskRegister.length ?? 0})` },
            { id: 'EWS', label: `Early Warning System (${ewsAlerts.filter((a) => a.status === 'OPEN').length} Open)` },
            { id: 'COMMODITIES', label: `Komoditas & Eksposur (${cmdOverview?.summaries.length ?? 0})` },
            { id: 'SENSITIVITY_4D', label: `Sensitivitas 4-Domain (${sensAnalyses.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as typeof subTab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                subTab === t.id ? 'bg-white dark:bg-[#151D27] text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void handleRunEwsScan()}
          disabled={scanningEws}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C81] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0c3c66] whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${scanningEws ? 'animate-spin' : ''}`} />
          {scanningEws ? 'Memindai Kondisi Keuangan...' : 'Jalankan Pemindaian EWS'}
        </button>
      </div>

      {error && <ErrorState message={error} onRetry={() => void loadAll()} />}
      {success && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/50 p-3 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {loading && !riskData ? (
        <LoadingSkeleton rows={6} />
      ) : (
        riskData && (
          <>
            {subTab === 'OVERVIEW' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-4">
                    <div className="text-xs text-slate-500">Liquidity Buffer (Excess Cash)</div>
                    <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                      {formatCurrencyDisplay(riskData.liquidityRisk.excessCash || '0.00', reportingCurrency)}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      Runway: {riskData.liquidityRisk.cashRunwayMonths ? `${riskData.liquidityRisk.cashRunwayMonths} Bln` : riskData.liquidityRisk.cashRunwayStatus}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-4">
                    <div className="text-xs text-slate-500">Dampak Valas Unhedged (+10% FX)</div>
                    <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                      {formatCurrencyDisplay(riskData.fxRisk.unhedgedShock10PctImpact || '0.00', reportingCurrency)}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      Net Eksposur: {formatCurrencyDisplay(riskData.fxRisk.totalNetExposureReporting || '0.00', reportingCurrency)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-4">
                    <div className="text-xs text-slate-500">Porsi Utang Floating Rate</div>
                    <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                      {riskData.interestRateRisk.floatingSharePct}%
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      Floating: {formatCurrencyDisplay(riskData.interestRateRisk.floatingPrincipal, reportingCurrency)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-4">
                    <div className="text-xs text-slate-500">Konsentrasi Bank Tertinggi</div>
                    <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                      {riskData.concentrationRisk.banks?.topSharePct ?? '0.00'}%
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500 truncate">
                      {riskData.concentrationRisk.banks?.topCounterpartyName ?? 'Tidak ada rekening'} (HHI {riskData.concentrationRisk.banks?.hhiScore ?? '0'})
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Sensitivitas Suku Bunga (Interest Rate Shock Simulation)
                    </h3>
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                          <th className="py-2 font-medium">Skenario Kenaikan</th>
                          <th className="py-2 text-right font-medium">Tambahan Biaya/Thn</th>
                          <th className="py-2 text-right font-medium">Total Bunga Tahunan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {riskData.interestRateRisk.scenarios.map((s) => (
                          <tr key={s.shockBps}>
                            <td className="py-2 font-mono font-medium">+{s.shockBps} bps</td>
                            <td className="py-2 text-right font-mono tabular-nums text-red-700 dark:text-red-400">
                              {formatCurrencyDisplay(s.incrementalAnnualExpense, reportingCurrency)}
                            </td>
                            <td className="py-2 text-right font-mono tabular-nums">
                              {formatCurrencyDisplay(s.projectedAnnualExpense, reportingCurrency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Kalender Jatuh Tempo Utang (Debt Maturity Ladder)
                    </h3>
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                          <th className="py-2 font-medium">Horizon Jatuh Tempo</th>
                          <th className="py-2 text-right font-medium">Nominal Pokok Outstanding</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {riskData.debtMaturityCalendar.map((b) => (
                          <tr key={b.bucket}>
                            <td className="py-2 font-medium">{b.bucket}</td>
                            <td className="py-2 text-right font-mono tabular-nums">
                              {formatCurrencyDisplay(b.amountDecimal, b.currencyCode)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {subTab === 'COVENANTS' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <form onSubmit={handleCreateCovenant} className="lg:col-span-4 rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3 text-xs h-fit">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Daftarkan Debt Covenant Pinjaman</h3>
                  <input required placeholder="Nama Covenant (cth: DSCR Bank Mandiri)" value={covName} onChange={(e) => setCovName(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2" />
                  <select value={covMetric} onChange={(e) => setCovMetric(e.target.value as typeof covMetric)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono">
                    <option value="DSCR">DSCR (Debt Service Coverage)</option>
                    <option value="NET_DEBT_TO_EBITDA">NET_DEBT_TO_EBITDA</option>
                    <option value="DEBT_TO_EQUITY">DEBT_TO_EQUITY</option>
                    <option value="INTEREST_COVERAGE">INTEREST_COVERAGE</option>
                    <option value="CURRENT_RATIO">CURRENT_RATIO</option>
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <select value={covOp} onChange={(e) => setCovOp(e.target.value as 'GTE' | 'LTE')} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono">
                      <option value="GTE">Minimal (&gt;=)</option>
                      <option value="LTE">Maksimal (&lt;=)</option>
                    </select>
                    <input required placeholder="Batas Rasio (cth: 1.25)" value={covThresh} onChange={(e) => setCovThresh(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
                  </div>
                  <button type="submit" className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F4C81] py-2 font-medium text-white">
                    <Plus className="w-3.5 h-3.5" /> Simpan Covenant
                  </button>
                </form>

                <div className="lg:col-span-8 rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                    Pemantauan Kepatuhan &amp; Headroom Debt Covenant
                  </h3>
                  {riskData.covenants.length === 0 ? (
                    <EmptyState title="Belum Ada Debt Covenant Terdaftar" description="Tambahkan covenant dari perjanjian kredit untuk menghitung headroom kepatuhan otomatis." />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                            <th className="py-2 font-medium">Covenant</th>
                            <th className="py-2 font-medium">Metrik</th>
                            <th className="py-2 text-right font-medium">Batas</th>
                            <th className="py-2 text-right font-medium">Aktual</th>
                            <th className="py-2 text-right font-medium">Headroom</th>
                            <th className="py-2 font-medium">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {riskData.covenants.map((c) => (
                            <tr key={c.covenantId}>
                              <td className="py-2.5 font-medium">{c.covenantName}</td>
                              <td className="py-2.5 font-mono text-slate-500">{c.metricCode}</td>
                              <td className="py-2.5 text-right font-mono tabular-nums">{c.operator === 'GTE' ? '>=' : '<='} {c.thresholdDecimal}x</td>
                              <td className="py-2.5 text-right font-mono tabular-nums font-semibold">{c.actualDecimal ? `${c.actualDecimal}x` : 'N/A'}</td>
                              <td className="py-2.5 text-right font-mono tabular-nums">{c.headroomPct ? `${c.headroomPct}%` : '—'}</td>
                              <td className="py-2.5"><StatusBadge status={c.complianceStatus} /></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {subTab === 'REGISTER' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <form onSubmit={handleCreateRisk} className="lg:col-span-5 rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3 text-xs">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Catat Risiko Keuangan Baru</h3>
                    <div className="grid grid-cols-2 gap-2">
                      <input required placeholder="Kode (RSK-FX-01)" value={riskCode} onChange={(e) => setRiskCode(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
                      <select value={riskCat} onChange={(e) => setRiskCat(e.target.value as typeof riskCat)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2">
                        <option value="LIQUIDITY">LIQUIDITY</option>
                        <option value="FX">FX</option>
                        <option value="INTEREST_RATE">INTEREST_RATE</option>
                        <option value="COUNTERPARTY">COUNTERPARTY</option>
                        <option value="DEBT_COVENANT">DEBT_COVENANT</option>
                        <option value="MACRO">MACRO</option>
                      </select>
                    </div>
                    <input required placeholder="Judul Risiko" value={riskTitle} onChange={(e) => setRiskTitle(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2" />
                    <textarea required rows={2} placeholder="Deskripsi & Dampak Keuangan" value={riskDesc} onChange={(e) => setRiskDesc(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2" />
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-slate-500 mb-1">Probabilitas (1-5)</label>
                        <input type="number" min={1} max={5} value={riskProb} onChange={(e) => setRiskProb(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
                      </div>
                      <div>
                        <label className="block text-slate-500 mb-1">Dampak (1-5)</label>
                        <input type="number" min={1} max={5} value={riskImp} onChange={(e) => setRiskImp(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
                      </div>
                    </div>
                    <input placeholder="Rencana Mitigasi" value={riskMitigation} onChange={(e) => setRiskMitigation(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2" />
                    <button type="submit" className="w-full rounded-lg bg-[#0F4C81] py-2 font-medium text-white">Simpan ke Risk Register</button>
                  </form>

                  <div className="lg:col-span-7 rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Matriks Peta Risiko 5×5 (Probabilitas vs Dampak)</h3>
                    <div className="grid grid-cols-5 gap-1.5 max-w-md">
                      {riskData.heatmapMatrix.map((row, rIdx) =>
                        row.map((count, cIdx) => {
                          const score = (5 - rIdx) * (cIdx + 1);
                          const tone =
                            score >= 15
                              ? 'bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200 border-red-200 dark:border-red-900'
                              : score >= 8
                                ? 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200 border-amber-200 dark:border-amber-900'
                                : 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200 border-emerald-200 dark:border-emerald-900';
                          return (
                            <div
                              key={`${rIdx}-${cIdx}`}
                              title={`Prob ${5 - rIdx} × Impact ${cIdx + 1} = ${score}`}
                              className={`h-12 rounded border flex flex-col items-center justify-center font-mono text-xs ${tone}`}
                            >
                              <span className="font-bold text-sm">{count}</span>
                              <span className="text-[10px] opacity-70">S:{score}</span>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Daftar Risk Register</h3>
                  {riskData.riskRegister.length === 0 ? (
                    <EmptyState title="Risk Register Kosong" description="Tambahkan item risiko keuangan di atas untuk pemantauan mitigasi berkala." />
                  ) : (
                    <div className="space-y-2.5">
                      {riskData.riskRegister.map((r) => (
                        <div key={String(r.id)} className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                          <div className="space-y-1">
                            <div className="font-mono text-slate-500">{String(r.risk_code)} · {String(r.category)} · Skor Inheren {String(r.inherent_risk_score)}/25</div>
                            <div className="font-semibold text-slate-900 dark:text-white">{String(r.title)}</div>
                            <div className="text-slate-600 dark:text-slate-300">{String(r.mitigation_plan || r.description)}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <StatusBadge status={String(r.status)} />
                            <select
                              value={String(r.status)}
                              onChange={(e) => void handleReviewRiskStatus(String(r.id), e.target.value as 'OPEN' | 'MITIGATING' | 'MONITORED' | 'CLOSED')}
                              className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1 text-xs"
                            >
                              <option value="OPEN">OPEN</option>
                              <option value="MITIGATING">MITIGATING</option>
                              <option value="MONITORED">MONITORED</option>
                              <option value="CLOSED">CLOSED</option>
                            </select>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {subTab === 'EWS' && (
              <div className="space-y-6">
                <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <BellRing className="w-4 h-4 text-[#0F4C81]" />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Daftar Peringatan Dini (Early Warning Alerts)</h3>
                  </div>
                  {ewsAlerts.length === 0 ? (
                    <EmptyState
                      title="Tidak Ada Peringatan Aktif"
                      description="Klik Jalankan Pemindaian EWS di kanan atas untuk mengevaluasi posisi kas, covenant, AR overdue, konsentrasi bank, dan dampak makro."
                      actionLabel="Pindai Sekarang"
                      onAction={() => void handleRunEwsScan()}
                    />
                  ) : (
                    <div className="space-y-3">
                      {ewsAlerts.map((a) => {
                        const aid = String(a.id);
                        return (
                          <div key={aid} className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
                                <span className="font-mono font-semibold">{String(a.alert_type)}</span>
                                <StatusBadge status={String(a.severity)} />
                                <StatusBadge status={String(a.status)} />
                              </div>
                              <p className="text-slate-800 dark:text-slate-200 font-medium">{String(a.trigger_condition)}</p>
                              <div className="font-mono text-[11px] text-slate-500">
                                Aktual: {String(a.trigger_value_decimal)} | Ambang: {String(a.threshold_decimal)}
                                {a.resolution_note ? ` · Catatan: ${String(a.resolution_note)}` : ''}
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <input
                                placeholder="Catatan tindak lanjut..."
                                value={noteByAlert[aid] || ''}
                                onChange={(e) => setNoteByAlert((p) => ({ ...p, [aid]: e.target.value }))}
                                className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1 text-xs"
                              />
                              <button type="button" onClick={() => void handleAlertTransition(aid, 'ACKNOWLEDGED')} className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 hover:bg-slate-50 dark:hover:bg-slate-800">Acknowledge</button>
                              <button type="button" onClick={() => void handleAlertTransition(aid, 'RESOLVED')} className="rounded bg-[#0F4C81] px-2.5 py-1 text-white">Resolve</button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-slate-500" />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Aturan &amp; Ambang Batas EWS ({ewsRules.length})</h3>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                    {ewsRules.map((r) => (
                      <div key={String(r.id)} className="flex items-center justify-between rounded-lg border border-[#DCE3EC] dark:border-[#293544] px-3 py-2">
                        <div>
                          <div className="font-medium text-slate-900 dark:text-white">{String(r.label)}</div>
                          <div className="font-mono text-[11px] text-slate-500">{String(r.alert_type)} ({String(r.comparison_op)} {String(r.threshold_decimal)})</div>
                        </div>
                        <StatusBadge status={String(r.severity)} />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {subTab === 'COMMODITIES' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <form onSubmit={handleCreateCommodityExposure} className="lg:col-span-5 rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3 text-xs">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Catat Eksposur Komoditas (Layer Non-Overlapping)
                    </h3>
                    <p className="text-slate-500">
                      Net Exposure = Physical + Contracted + Forecast − Hedged dalam satuan standar komoditas.
                    </p>
                    <select value={cmdId} onChange={(e) => setCmdId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2">
                      {(cmdOverview?.commodities ?? []).map((c) => (
                        <option key={String(c.id)} value={String(c.id)}>
                          {String(c.code)} — {String(c.name)} ({String(c.standard_unit)})
                        </option>
                      ))}
                    </select>
                    <div className="grid grid-cols-2 gap-2">
                      <select value={cmdLayer} onChange={(e) => setCmdLayer(e.target.value as typeof cmdLayer)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2">
                        <option value="PHYSICAL">PHYSICAL (Inventori/Spot)</option>
                        <option value="CONTRACTED">CONTRACTED (Kontrak)</option>
                        <option value="FORECAST">FORECAST (Proyeksi)</option>
                        <option value="HEDGED">HEDGED (Lindung Nilai)</option>
                      </select>
                      <select value={cmdDir} onChange={(e) => setCmdDir(e.target.value as typeof cmdDir)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2">
                        <option value="PURCHASE">PURCHASE (Pembelian)</option>
                        <option value="SALES">SALES (Penjualan)</option>
                        <option value="INVENTORY">INVENTORY (Persediaan)</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <input required placeholder="Volume" value={cmdVol} onChange={(e) => setCmdVol(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
                      <input required placeholder="Harga Asumsi" value={cmdPrice} onChange={(e) => setCmdPrice(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
                      <select value={cmdCur} onChange={(e) => setCmdCur(e.target.value as CurrencyCode)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-2 font-mono">
                        <option value="USD">USD</option><option value="IDR">IDR</option><option value="EUR">EUR</option><option value="SGD">SGD</option>
                      </select>
                    </div>
                    <input required placeholder="Periode (cth: 2026-Q4)" value={cmdPeriod} onChange={(e) => setCmdPeriod(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
                    <button type="submit" className="w-full rounded-lg bg-[#0F4C81] py-2 font-medium text-white">Simpan Eksposur Komoditas</button>

                    <div className="pt-3 border-t border-slate-100 dark:border-[#293544] flex gap-2">
                      <input value={cmdSpotPrice} onChange={(e) => setCmdSpotPrice(e.target.value)} placeholder="Harga Spot Terbaru" className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5 font-mono" />
                      <button type="button" onClick={handleRecordCommodityPrice} className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-medium">
                        Update Harga Spot
                      </button>
                    </div>
                  </form>

                  <div className="lg:col-span-7 rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Ringkasan Eksposur Bersih &amp; Sensitivitas Harga (±10%)</h3>
                    {!cmdOverview || cmdOverview.summaries.length === 0 ? (
                      <EmptyState title="Belum Ada Eksposur Komoditas" description="Catat eksposur Physical, Contracted, Forecast, atau Hedged di sebelah kiri untuk menghitung posisi bersih." />
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead>
                            <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                              <th className="py-2 font-medium">Komoditas</th>
                              <th className="py-2 text-right font-medium">Net Vol</th>
                              <th className="py-2 text-right font-medium">Unhedged</th>
                              <th className="py-2 text-right font-medium">Nilai Bersih</th>
                              <th className="py-2 text-right font-medium">Dampak +10%</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                            {cmdOverview.summaries.map((s) => (
                              <tr key={s.commodityCode}>
                                <td className="py-2 font-sans">
                                  <div className="font-medium text-slate-900 dark:text-white">{s.commodityName}</div>
                                  <div className="text-[11px] font-mono text-slate-500">
                                    P:{s.physicalVolume} · C:{s.contractedVolume} · F:{s.forecastVolume} · H:{s.hedgedVolume} {s.standardUnit}
                                  </div>
                                </td>
                                <td className="py-2 text-right">{s.netExposureVolume} {s.standardUnit}</td>
                                <td className="py-2 text-right">{s.unhedgedRatioPct}%</td>
                                <td className="py-2 text-right font-semibold">{formatCurrencyDisplay(s.netExposureValueReporting, reportingCurrency)}</td>
                                <td className="py-2 text-right text-amber-700 dark:text-amber-400">{formatCurrencyDisplay(s.sensitivityPlus10Pct, reportingCurrency)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>

                {cmdOverview && cmdOverview.exposures.length > 0 && (
                  <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Daftar Detail Baris Eksposur Komoditas</h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                            <th className="py-2">Komoditas</th>
                            <th className="py-2">Layer</th>
                            <th className="py-2">Arah</th>
                            <th className="py-2 text-right">Volume</th>
                            <th className="py-2 text-right">Harga Asumsi</th>
                            <th className="py-2">Periode</th>
                            <th className="py-2 text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {cmdOverview.exposures.map((ex) => (
                            <tr key={String(ex.id)}>
                              <td className="py-2 font-medium">{String(ex.commodity_name)}</td>
                              <td className="py-2 font-mono">{String(ex.exposure_layer)}</td>
                              <td className="py-2 font-mono">{String(ex.direction)}</td>
                              <td className="py-2 text-right font-mono tabular-nums">{String(ex.volume_decimal)} {String(ex.unit)}</td>
                              <td className="py-2 text-right font-mono tabular-nums">{String(ex.price_assumption_decimal)} {String(ex.currency_code)}</td>
                              <td className="py-2 font-mono">{String(ex.exposure_period)}</td>
                              <td className="py-2 text-right">
                                <button type="button" onClick={() => void handleDeleteCommodityExposure(String(ex.id))} className="rounded border border-red-300 px-2 py-0.5 text-[11px] text-red-700">
                                  Hapus
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {subTab === 'SENSITIVITY_4D' && (
              <div className="space-y-6">
                <form onSubmit={handleRunFourDomainSensitivity} className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Unified 4-Domain Sensitivity Engine (FX, Suku Bunga, Komoditas, Inflasi)
                      </h3>
                      <p className="text-slate-500">
                        Menghitung estimasi dampak finansial berbasis eksposur bersih perusahaan (ditandai eksplisit sebagai ESTIMATE_ONLY beserta keterbatasannya).
                      </p>
                    </div>
                    <button type="submit" className="rounded-lg bg-[#0F4C81] px-4 py-2 font-medium text-white whitespace-nowrap shrink-0">
                      Jalankan Analisis Sensitivitas
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <select
                      value={sensDomain}
                      onChange={(e) => {
                        const dom = e.target.value as typeof sensDomain;
                        setSensDomain(dom);
                        if (dom === 'FX') { setSensName('Uji Sensitivitas Kurs +10%'); setSensShockVal('10'); }
                        if (dom === 'INTEREST_RATE') { setSensName('Uji Kenaikan Suku Bunga +200 bps'); setSensShockVal('200'); }
                        if (dom === 'COMMODITY') { setSensName('Kejutan Harga Komoditas +15%'); setSensShockVal('15'); }
                        if (dom === 'INFLATION') { setSensName('Tekanan Inflasi Biaya +5%'); setSensShockVal('5'); }
                      }}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2"
                    >
                      <option value="FX">FX (Nilai Tukar %)</option>
                      <option value="INTEREST_RATE">INTEREST_RATE (bps)</option>
                      <option value="COMMODITY">COMMODITY (Harga %)</option>
                      <option value="INFLATION">INFLATION (Inflasi %)</option>
                    </select>
                    <input required value={sensName} onChange={(e) => setSensName(e.target.value)} placeholder="Nama Analisis" className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2" />
                    <div className="flex gap-2">
                      <input required value={sensShockVal} onChange={(e) => setSensShockVal(e.target.value)} placeholder="Nilai Shock" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
                      {sensDomain === 'INFLATION' && (
                        <input value={sensPassThrough} onChange={(e) => setSensPassThrough(e.target.value)} placeholder="Pass-through %" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
                      )}
                    </div>
                  </div>
                </form>

                <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Riwayat Analisis Sensitivitas 4-Domain</h3>
                  {sensAnalyses.length === 0 ? (
                    <EmptyState title="Belum Ada Analisis Sensitivitas" description="Pilih domain FX, Suku Bunga, Komoditas, atau Inflasi di atas untuk menghitung estimasi dampak." />
                  ) : (
                    <div className="space-y-3">
                      {sensAnalyses.map((sa) => (
                        <div key={String(sa.id)} className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-4 text-xs space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {String(sa.analysis_name)} · <span className="font-mono text-[#0F4C81] dark:text-sky-400">{String(sa.domain)}</span>
                            </div>
                            <div className="flex items-center gap-2 font-mono">
                              <StatusBadge status={String(sa.calculation_mode || 'ESTIMATE_ONLY')} />
                              <span className="text-slate-500">{String(sa.created_at).slice(0, 16)}</span>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums pt-1">
                            <div>
                              <div className="font-sans text-slate-500">Baseline</div>
                              <div className="font-semibold">{formatCurrencyDisplay(String(sa.baseline_value_decimal), reportingCurrency)}</div>
                            </div>
                            <div>
                              <div className="font-sans text-slate-500">Nilai Setelah Shock</div>
                              <div className="font-semibold">{formatCurrencyDisplay(String(sa.shocked_value_decimal), reportingCurrency)}</div>
                            </div>
                            <div>
                              <div className="font-sans text-slate-500">Eksposur Terdampak</div>
                              <div className="font-semibold">{formatCurrencyDisplay(String(sa.affected_exposure_decimal), reportingCurrency)}</div>
                            </div>
                            <div>
                              <div className="font-sans text-slate-500">Estimasi Dampak Bersih</div>
                              <div className={`font-semibold ${Number(sa.estimated_financial_impact_decimal) < 0 ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                                {formatCurrencyDisplay(String(sa.estimated_financial_impact_decimal), reportingCurrency)}
                              </div>
                            </div>
                          </div>
                          <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-100 dark:border-[#293544]">
                            Metodologi: {String(sa.methodology_note)} · Keterbatasan: {String(sa.limitations_note)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )
      )}
    </div>
  );
};
