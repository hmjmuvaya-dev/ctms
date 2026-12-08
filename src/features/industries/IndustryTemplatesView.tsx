import React, { useEffect, useState } from 'react';
import { Save, AlertCircle } from 'lucide-react';
import { INDUSTRY_TEMPLATES } from '../../config/industryTemplates';
import { apiFetch, ApiError } from '../../lib/apiClient';
import { calculateBreakEven } from '../../lib/financial-engine/calculations';
import { formatCurrencyDisplay } from '../../lib/financial-engine/decimalUtils';
import { Company } from '../../types/ctms';
import { AnalyticsPayload } from '../dashboard/ExecutiveDashboardView';
import { StatusBadge } from '../../components/UiPrimitives';

interface EvaluatedKpiRow {
  key: string;
  label: string;
  unit: string;
  actualValue: string | null;
  benchmarkTarget: string;
  alertThreshold: string;
  status: 'ON_TRACK' | 'WATCH' | 'ALERT' | 'DATA_MISSING';
}

interface IndustryIntelligencePayload {
  companyId: string;
  companyName: string;
  industryCode: string;
  savedProfileName?: string | null;
  enabledIndicators?: string[];
  exposureParams?: Record<string, string>;
  customDrivers: Record<string, string>;
  kpiEvaluations: EvaluatedKpiRow[];
}

const AVAILABLE_MACRO_INDICATORS = [
  { code: 'BI_7DRR', label: 'BI Rate (7-Day Reverse Repo)' },
  { code: 'FP.CPI.TOTL.ZG', label: 'Inflasi IHK Tahunan (World Bank)' },
  { code: 'NY.GDP.MKTP.KD.ZG', label: 'Pertumbuhan PDB Riil (World Bank)' },
  { code: 'ECB_USD_IDR', label: 'Kurs Referensi USD/IDR (Frankfurter ECB)' },
  { code: 'CMD_COAL', label: 'Batubara (Newcastle)' },
  { code: 'CMD_CRUDE_OIL', label: 'Minyak Mentah (Brent)' },
  { code: 'CMD_NICKEL', label: 'Nikel (LME)' },
  { code: 'CMD_CPO', label: 'CPO (Kelapa Sawit)' },
];

export const IndustryTemplatesView: React.FC<{
  token: string;
  tenantId: string;
  selectedCompany: Company | null;
  companies: Company[];
  analytics: AnalyticsPayload | null;
  onRefresh: () => void;
}> = ({ token, tenantId, selectedCompany, companies, analytics, onRefresh }) => {
  const targetCompanyId = selectedCompany?.id || companies[0]?.id || '';
  const [selectedCode, setSelectedCode] = useState(selectedCompany?.industryCode || INDUSTRY_TEMPLATES[0].code);
  const template = INDUSTRY_TEMPLATES.find((t) => t.code === selectedCode) ?? INDUSTRY_TEMPLATES[0];

  const [intel, setIntel] = useState<IndustryIntelligencePayload | null>(null);
  const [capUtil, setCapUtil] = useState('78.5');
  const [customKpiDriver, setCustomKpiDriver] = useState('');
  const [profileName, setProfileName] = useState('Profil Industri Operasional Utama');
  const [enabledIndicators, setEnabledIndicators] = useState<string[]>(['BI_7DRR', 'FP.CPI.TOTL.ZG', 'ECB_USD_IDR']);
  const [fxSensPct, setFxSensPct] = useState('8.0');
  const [cmdSensPct, setCmdSensPct] = useState('12.0');
  const [rateSensPct, setRateSensPct] = useState('5.0');
  const [saving, setSaving] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Live Break-Even Calculator
  const [fixedCost, setFixedCost] = useState('4800000000');
  const [unitPrice, setUnitPrice] = useState('250000');
  const [unitVarCost, setUnitVarCost] = useState('160000');
  const be = calculateBreakEven(fixedCost, unitPrice, unitVarCost);
  const cur = analytics?.reportingCurrency ?? 'IDR';

  useEffect(() => {
    if (!token || !tenantId || !targetCompanyId) return;
    const qs = new URLSearchParams({ tenantId, companyId: targetCompanyId, currency: cur });
    apiFetch<IndustryIntelligencePayload>(`/api/phase2/industries/company?${qs.toString()}`, { token })
      .then((res) => {
        setIntel(res);
        setSelectedCode(res.industryCode);
        if (res.customDrivers?.capacity_utilization) {
          setCapUtil(res.customDrivers.capacity_utilization);
        }
        if (res.savedProfileName) setProfileName(res.savedProfileName);
        if (res.enabledIndicators && res.enabledIndicators.length > 0) setEnabledIndicators(res.enabledIndicators);
        if (res.exposureParams?.fxSensitivityPct) setFxSensPct(res.exposureParams.fxSensitivityPct);
        if (res.exposureParams?.commoditySensitivityPct) setCmdSensPct(res.exposureParams.commoditySensitivityPct);
        if (res.exposureParams?.interestSensitivityPct) setRateSensPct(res.exposureParams.interestSensitivityPct);
      })
      .catch(() => undefined);
  }, [token, tenantId, targetCompanyId, cur]);

  const handleSaveIndustryConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetCompanyId) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const drivers: Record<string, string> = {
        capacity_utilization: capUtil,
      };
      if (customKpiDriver.trim()) {
        drivers[template.kpis[0]?.key || 'primary_driver'] = customKpiDriver.trim();
      }
      const res = await apiFetch<IndustryIntelligencePayload>('/api/phase2/industries/company/drivers', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: targetCompanyId,
          industryCode: template.code,
          customDrivers: drivers,
        },
      });
      setIntel(res);
      setMessage(`Template industri ${template.name} dan parameter driver berhasil disimpan.`);
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui template & driver industri.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveIndustryProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetCompanyId) return;
    setSavingProfile(true);
    setError(null);
    setMessage(null);
    try {
      await apiFetch('/api/phase2/industries/company/profile', {
        method: 'PUT',
        token,
        body: {
          tenantId,
          companyId: targetCompanyId,
          industryCode: template.code,
          profileName,
          enabledIndicators,
          exposureParams: {
            fxSensitivityPct: fxSensPct,
            commoditySensitivityPct: cmdSensPct,
            interestSensitivityPct: rateSensPct,
          },
        },
      });
      setMessage(`Profil industri & langganan indikator (${enabledIndicators.length} indikator) berhasil disimpan.`);
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan profil industri perusahaan.');
    } finally {
      setSavingProfile(false);
    }
  };

  const toggleIndicator = (code: string) => {
    setEnabledIndicators((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/60 p-3 text-xs text-red-700 dark:text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {message && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/50 p-3 text-xs text-emerald-800 dark:text-emerald-300">
          {message}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
            {INDUSTRY_TEMPLATES.length} Template Industri Terkonfigurasi
          </h3>
          <div className="space-y-1 max-h-[580px] overflow-y-auto pr-1">
            {INDUSTRY_TEMPLATES.map((t) => (
              <button
                key={t.code}
                type="button"
                onClick={() => setSelectedCode(t.code)}
                className={`w-full text-left px-3 py-2 rounded-lg text-xs transition-colors flex items-center justify-between ${
                  t.code === template.code
                    ? 'bg-[#0F4C81] text-white font-medium'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span className="truncate">{t.name}</span>
                <span className={`text-[10px] shrink-0 ${t.code === template.code ? 'text-sky-200' : 'text-slate-500'}`}>
                  {t.sectorGroup}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-8 space-y-6">
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {template.sectorGroup} · Entitas Aktif: {intel?.companyName || selectedCompany?.name || 'Default'}
                </div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">{template.name}</h2>
              </div>
              {intel?.industryCode === template.code && (
                <StatusBadge status="ACTIVE" />
              )}
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{template.profile}</p>

            {/* Assignment & Custom Driver Form */}
            <form onSubmit={handleSaveIndustryConfig} className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end text-xs">
              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">Utilisasi Kapasitas / Load (%)</label>
                <input
                  value={capUtil}
                  onChange={(e) => setCapUtil(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">
                  Override {template.kpis[0]?.label || 'Driver'} ({template.kpis[0]?.unit || ''})
                </label>
                <input
                  value={customKpiDriver}
                  onChange={(e) => setCustomKpiDriver(e.target.value)}
                  placeholder={`Target: ${template.kpis[0]?.benchmarkTarget ?? ''}`}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-1.5 font-mono"
                />
              </div>
              <button
                type="submit"
                disabled={saving || !targetCompanyId}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F4C81] px-4 py-2 text-xs font-medium text-white hover:bg-[#0c3c66] whitespace-nowrap shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Menyimpan...' : 'Terapkan Industri & Driver'}
              </button>
            </form>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3.5">
                <div className="font-semibold text-slate-900 dark:text-white mb-1.5">Revenue & Cost Drivers</div>
                <ul className="space-y-1 text-slate-600 dark:text-slate-300 list-disc pl-4">
                  {template.revenueDrivers.map((d) => <li key={d}>{d}</li>)}
                  {template.costDrivers.map((d) => <li key={d}>{d}</li>)}
                </ul>
              </div>
              <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3.5">
                <div className="font-semibold text-slate-900 dark:text-white mb-1.5">Working Capital & Treasury Drivers</div>
                <ul className="space-y-1 text-slate-600 dark:text-slate-300 list-disc pl-4">
                  {template.workingCapitalDrivers.map((d) => <li key={d}>{d}</li>)}
                  {template.treasuryDrivers.map((d) => <li key={d}>{d}</li>)}
                </ul>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                Evaluasi KPI Aktual vs Benchmark Industri
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {template.kpis.map((k) => {
                  const evaluated = intel?.kpiEvaluations.find((ev) => ev.key === k.key);
                  return (
                    <div key={k.key} className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400 truncate">{k.label}</span>
                        {evaluated && <StatusBadge status={evaluated.status} />}
                      </div>
                      <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        Aktual: {evaluated?.actualValue ? `${evaluated.actualValue} ${k.unit}` : 'Menunggu Data'}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        Target: {k.benchmarkTarget} {k.unit} · Alert ({k.direction === 'HIGHER_BETTER' ? '<' : '>'}): {k.alertThreshold} {k.unit}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-[#293544] text-xs text-slate-600 dark:text-slate-300">
              <strong>Asumsi Default Template:</strong> Pertumbuhan Rev {template.defaultAssumptions.revenueGrowthPct}% ·
              COGS {template.defaultAssumptions.cogsPct}% · DSO {template.defaultAssumptions.dsoDays}h · DPO{' '}
              {template.defaultAssumptions.dpoDays}h · DIO {template.defaultAssumptions.dioDays}h · CAPEX{' '}
              {template.defaultAssumptions.capexPctOfRevenue}%
            </div>
          </div>

          {/* Company Industry Profile & Macro Indicator Subscriptions */}
          <form onSubmit={handleSaveIndustryProfile} className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Profil Industri Perusahaan &amp; Indikator Makro Terkait
                </h3>
                <p className="text-slate-500">Tentukan nama profil sektor, indikator yang dipantau aktif, serta sensitivitas FX/Komoditas/Bunga.</p>
              </div>
              <button
                type="submit"
                disabled={savingProfile || !targetCompanyId}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C81] px-3.5 py-2 font-medium text-white hover:bg-[#0c3c66] whitespace-nowrap shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                {savingProfile ? 'Menyimpan...' : 'Simpan Profil Industri Perusahaan'}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-slate-500 mb-1">Nama Profil Industri</label>
                <input required value={profileName} onChange={(e) => setProfileName(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5" />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Sensitivitas FX (%)</label>
                <input value={fxSensPct} onChange={(e) => setFxSensPct(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5 font-mono" />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Sensitivitas Komoditas (%)</label>
                <input value={cmdSensPct} onChange={(e) => setCmdSensPct(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5 font-mono" />
              </div>
            </div>
            <div>
              <div className="font-medium text-slate-700 dark:text-slate-300 mb-2">Indikator Makro &amp; Komoditas Aktif ({enabledIndicators.length} dipilih):</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {AVAILABLE_MACRO_INDICATORS.map((ind) => (
                  <label key={ind.code} className="flex items-center gap-2 rounded-lg border border-[#DCE3EC] dark:border-[#293544] px-3 py-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enabledIndicators.includes(ind.code)}
                      onChange={() => toggleIndicator(ind.code)}
                    />
                    <span className="font-mono text-[11px] text-slate-500">{ind.code}</span>
                    <span className="truncate">{ind.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </form>

          {/* Break-Even Calculator */}
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
              Kalkulator Break-Even (Engine Terverifikasi)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Biaya Tetap (Fixed Cost)</label>
                <input value={fixedCost} onChange={(e) => setFixedCost(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Harga Jual / Unit</label>
                <input value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Biaya Variabel / Unit</label>
                <input value={unitVarCost} onChange={(e) => setUnitVarCost(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-[#293544] flex flex-wrap gap-6 text-xs font-mono tabular-nums">
              {be.status === 'VALID' ? (
                <>
                  <div>
                    <span className="text-slate-500">Break-Even Quantity: </span>
                    <strong className="text-slate-900 dark:text-white">{be.breakEvenQuantity} unit</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Break-Even Revenue: </span>
                    <strong className="text-slate-900 dark:text-white">
                      {formatCurrencyDisplay(be.breakEvenRevenue ?? '0', cur)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Contribution Margin Ratio: </span>
                    <strong className="text-slate-900 dark:text-white">{(Number(be.contributionMarginRatio) * 100).toFixed(2)}%</strong>
                  </div>
                </>
              ) : (
                <div className="text-red-600">Margin kontribusi nol atau negatif — titik impas tidak terdefinisi.</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
