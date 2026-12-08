import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Play, Plus, AlertCircle, Grid3X3, CalendarRange } from 'lucide-react';
import { apiFetch, ApiError } from '../../lib/apiClient';
import { formatCompactNumber } from '../../lib/charts/chartTheme';
import { formatCurrencyDisplay } from '../../lib/financial-engine/decimalUtils';
import { ScenarioSimulationResult } from '../../lib/financial-engine/calculations';
import { BudgetLine, Company, CurrencyCode, ForecastSnapshot, ScenarioType } from '../../types/ctms';
import { AnalyticsPayload } from '../dashboard/ExecutiveDashboardView';
import { EmptyState, KpiCard, StatusBadge } from '../../components/UiPrimitives';

interface Phase2BudgetForecastOverview {
  budgetVersions: Array<Record<string, unknown>>;
  budgetLines: Array<Record<string, unknown>>;
  budgetAllocations?: Array<Record<string, unknown>>;
  budgetRevisions?: Array<Record<string, unknown>>;
  utilizationSummary?: {
    totalExpenseBudget: string;
    totalExpenseActual: string;
    expenseUtilizationPct: string | null;
    totalRevenueBudget: string;
    totalRevenueActual: string;
    revenueAchievementPct: string | null;
    overspendingAlerts: Array<Record<string, unknown>>;
  };
  assumptions?: Array<Record<string, unknown>>;
  capexPlans: Array<Record<string, unknown>>;
  opexPlans?: Array<Record<string, unknown>>;
  revenuePlans?: Array<Record<string, unknown>>;
  forecastModels: Array<Record<string, unknown>>;
  forecastVersions: Array<Record<string, unknown>>;
  forecastPeriods: Array<Record<string, unknown>>;
  forecastComparisons: Array<Record<string, unknown>>;
  stressTestRuns?: Array<Record<string, unknown>>;
  scenarioComparisons?: Array<Record<string, unknown>>;
  coaMappings?: Array<Record<string, unknown>>;
}

interface SensitivityPoint {
  xValue: string;
  yValue: string | null;
  endingCash: string;
  minimumCash: string;
  liquidityGap: string;
  ebitda: string;
  shortfallPeriod: string | null;
}

export const PlanningAndScenariosView: React.FC<{
  token: string;
  tenantId: string;
  companies: Company[];
  selectedCompanyId: string | null;
  budgets: BudgetLine[];
  analytics: AnalyticsPayload | null;
  onRefresh: () => void;
}> = ({ token, tenantId, companies, selectedCompanyId, analytics, onRefresh }) => {
  const [subTab, setSubTab] = useState<'SCENARIOS' | 'FORECAST_13W' | 'BUDGET' | 'STRESS_TEST' | 'RATIOS_COA' | 'STATEMENTS'>('SCENARIOS');
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const activeCompanyId = selectedCompanyId || companies[0]?.id || '';
  const activeCompany = companies.find((c) => c.id === activeCompanyId);
  const repCur = activeCompany?.baseCurrency || analytics?.reportingCurrency || 'IDR';

  // Phase 2 Overview state
  const [p2Overview, setP2Overview] = useState<Phase2BudgetForecastOverview | null>(null);

  const loadPhase2Overview = async () => {
    if (!token || !tenantId) return;
    try {
      const qs = new URLSearchParams({ tenantId });
      if (selectedCompanyId) qs.set('companyId', selectedCompanyId);
      const res = await apiFetch<Phase2BudgetForecastOverview>(`/api/phase2/budgeting/overview?${qs.toString()}`, { token });
      setP2Overview(res);
    } catch {
      // handled per view
    }
  };

  // Scenario Engine state (13 extended assumptions + Phase 4 driver pull + compare + revise)
  const [snapshots, setSnapshots] = useState<ForecastSnapshot[]>([]);
  const [rawScenarios, setRawScenarios] = useState<Array<Record<string, unknown>>>([]);
  const [simName, setSimName] = useState('Simulasi Rolling 12 Bulan');
  const [scenarioType, setScenarioType] = useState<ScenarioType | 'MANAGEMENT'>('BASE');
  const [horizonMonths, setHorizonMonths] = useState(12);
  const [revGrowthPct, setRevGrowthPct] = useState('8.5');
  const [salesVolPct, setSalesVolPct] = useState('0');
  const [sellPricePct, setSellPricePct] = useState('0');
  const [cogsPct, setCogsPct] = useState('64.5');
  const [opexInfPct, setOpexInfPct] = useState('3.0');
  const [fxShockPct, setFxShockPct] = useState('0.0');
  const [rateShockBps, setRateShockBps] = useState('0');
  const [cmdShockPct, setCmdShockPct] = useState('0');
  const [inflationPct, setInflationPct] = useState('3.0');
  const [dsoDays, setDsoDays] = useState('45');
  const [dpoDays, setDpoDays] = useState('42');
  const [dioDays, setDioDays] = useState('48');
  const [colDelayDays, setColDelayDays] = useState('0');
  const [payDelayDays, setPayDelayDays] = useState('0');
  const [showExtendedDrivers, setShowExtendedDrivers] = useState(false);
  const [publishSnapshot, setPublishSnapshot] = useState(false);
  const [simOutput, setSimOutput] = useState<ScenarioSimulationResult | null>(null);
  const [runningSim, setRunningSim] = useState(false);
  const [pullingMacroDrivers, setPullingMacroDrivers] = useState(false);
  const [baseCompareId, setBaseCompareId] = useState('');
  const [targetCompareIds, setTargetCompareIds] = useState<string[]>([]);
  const [compareMatrixOut, setCompareMatrixOut] = useState<Array<Record<string, unknown>>>([]);

  // Sensitivity Matrix (7x7) state
  const [sensXVar, setSensXVar] = useState<'revenueGrowthPct' | 'cogsPct' | 'dsoDays' | 'fxShockPct' | 'interestRateShockBps'>('revenueGrowthPct');
  const [sensYVar, setSensYVar] = useState<'dsoDays' | 'cogsPct' | 'fxShockPct' | 'interestRateShockBps'>('dsoDays');
  const [sensPoints, setSensPoints] = useState<SensitivityPoint[]>([]);
  const [runningSens, setRunningSens] = useState(false);

  // 13-Week & Multi-Horizon Forecast state
  const [fcModelName, setFcModelName] = useState('Rolling 13-Week Cash Model');
  const [fcGranularity, setFcGranularity] = useState<
    'DAILY' | 'WEEKLY' | 'THIRTEEN_WEEK' | 'MONTHLY' | 'QUARTERLY' | 'ANNUAL'
  >('THIRTEEN_WEEK');
  const [fcMethod, setFcMethod] = useState<'HYBRID' | 'DIRECT' | 'INDIRECT'>('HYBRID');
  const [fcForecastMethod, setFcForecastMethod] = useState('DRIVER_BASED');
  const [fcCategory, setFcCategory] = useState('HYBRID_CASH_FLOW');
  const [fcHorizon, setFcHorizon] = useState(13);
  const [fcScenarioType, setFcScenarioType] = useState<
    'BASE' | 'OPTIMISTIC' | 'PESSIMISTIC' | 'MANUAL' | 'MANAGEMENT_ADJUSTED'
  >('BASE');
  const [fcInflowFactor, setFcInflowFactor] = useState('1.00');
  const [fcOutflowFactor, setFcOutflowFactor] = useState('1.00');
  const [fcOwner, setFcOwner] = useState('Corporate Treasury');
  const [fcNotes, setFcNotes] = useState('');
  const [selectedFcVersionId, setSelectedFcVersionId] = useState('');
  const [generatingFc, setGeneratingFc] = useState(false);

  // Versioned Budget creation + Draft Edit + Allocation + CAPEX/OPEX/Revenue Plans state
  const [showBudgetForm, setShowBudgetForm] = useState(false);
  const [bvCode, setBvCode] = useState('OPEX-Q4');
  const [bvName, setBvName] = useState('Anggaran Operasional Q4');
  const [catName, setCatName] = useState('');
  const [accNature, setAccNature] = useState<'REVENUE' | 'EXPENSE' | 'CAPEX'>('EXPENSE');
  const [periodCode, setPeriodCode] = useState('2026-11');
  const [budAmount, setBudAmount] = useState('');
  const [actAmount, setActAmount] = useState('');
  const [editingBvId, setEditingBvId] = useState<string | null>(null);
  const [editBvName, setEditBvName] = useState('');
  const [editLineCat, setEditLineCat] = useState('');
  const [editLineNature, setEditLineNature] = useState<'REVENUE' | 'EXPENSE' | 'CAPEX'>('EXPENSE');
  const [editLineAmt, setEditLineAmt] = useState('');
  const [editReason, setEditReason] = useState('Revisi asumsi draft');
  const [allocCostCenter, setAllocCostCenter] = useState('CC-OPS-01');
  const [allocPct, setAllocPct] = useState('100');
  const [allocAmt, setAllocAmt] = useState('50000000');
  const [planSubKind, setPlanSubKind] = useState<'CAPEX' | 'OPEX' | 'REVENUE'>('CAPEX');
  const [planLabel, setPlanLabel] = useState('');
  const [planAmountInput, setPlanAmountInput] = useState('');
  const [planPeriodOrDate, setPlanPeriodOrDate] = useState('2026-12-15');

  // 12-Scenario Stress Test state
  const [stressType, setStressType] = useState('COMBINED_STRESS');
  const [stressName, setStressName] = useState('Uji Tekanan Likuiditas Terpadu Q4');
  const [stressRevDecline, setStressRevDecline] = useState('15');
  const [stressColDelay, setStressColDelay] = useState(25);
  const [stressRateBps, setStressRateBps] = useState('200');
  const [stressFxDep, setStressFxDep] = useState('10');
  const [stressCmdPct, setStressCmdPct] = useState('12');
  const [stressResult, setStressResult] = useState<Record<string, unknown> | null>(null);
  const [runningStress, setRunningStress] = useState(false);

  // 16 Ratios, COA Mappings & Formula Governance state
  const [compRatios, setCompRatios] = useState<Record<string, unknown> | null>(null);
  const [coaList, setCoaList] = useState<Array<Record<string, unknown>>>([]);
  const [govFormulas, setGovFormulas] = useState<Array<Record<string, unknown>>>([]);
  const [selectedCoaId, setSelectedCoaId] = useState('');
  const [selectedBucket, setSelectedBucket] = useState('REVENUE');

  // Financial Statement input state
  const [stmtRev, setStmtRev] = useState('25057000000.00');
  const [stmtCogs, setStmtCogs] = useState('16150000000.00');
  const [stmtOpex, setStmtOpex] = useState('3980000000.00');
  const [stmtDep, setStmtDep] = useState('850000000.00');
  const [stmtNetInc, setStmtNetInc] = useState('3677000000.00');
  const [stmtChgOwc, setStmtChgOwc] = useState('-6640000000.00');
  const [stmtCurAssets, setStmtCurAssets] = useState('98500000000.00');
  const [stmtInv, setStmtInv] = useState('22400000000.00');
  const [stmtAr, setStmtAr] = useState('13300000000.00');
  const [stmtAp, setStmtAp] = useState('9038000000.00');
  const [stmtCurLiab, setStmtCurLiab] = useState('42500000000.00');
  const [stmtDebt, setStmtDebt] = useState('49132500000.00');
  const [stmtEquity, setStmtEquity] = useState('118000000000.00');
  const [stmtCapex, setStmtCapex] = useState('2800000000.00');

  const loadScenarios = async () => {
    if (!tenantId) return;
    try {
      const qs = new URLSearchParams({ tenantId });
      if (selectedCompanyId) qs.set('companyId', selectedCompanyId);
      const res = await apiFetch<{ scenarios: Array<Record<string, unknown>>; snapshots: Array<Record<string, unknown>> }>(`/api/scenarios?${qs.toString()}`, { token });
      setRawScenarios(res.scenarios ?? []);
      if (res.scenarios?.[0] && !baseCompareId) {
        setBaseCompareId(String(res.scenarios[0].id));
      }
      setSnapshots(
        res.snapshots.map((s) => ({
          id: String(s.id),
          tenantId: String(s.tenant_id),
          companyId: String(s.company_id),
          scenarioId: String(s.scenario_id),
          scenarioName: String(s.scenario_name),
          version: Number(s.version),
          currencyCode: String(s.currency_code) as CurrencyCode,
          reconciliationStatus: String(s.reconciliation_status) as ForecastSnapshot['reconciliationStatus'],
          directOcfTotal: String(s.direct_ocf_total),
          indirectOcfTotal: String(s.indirect_ocf_total),
          varianceDecimal: String(s.variance_decimal),
          endingCashDecimal: String(s.ending_cash_decimal),
          minimumCashDecimal: String(s.minimum_cash_decimal),
          liquidityGapDecimal: String(s.liquidity_gap_decimal),
          cashRunwayMonths: s.cash_runway_months ? String(s.cash_runway_months) : null,
          cashRunwayStatus: String(s.cash_runway_status) as ForecastSnapshot['cashRunwayStatus'],
          monthlyProjectionJson: String(s.monthly_projection_json),
          isPublished: Number(s.is_published) === 1,
          createdBy: String(s.created_by),
          createdAt: String(s.created_at),
        }))
      );
    } catch {
      // handled via empty snapshots
    }
  };

  const loadPhase3RatiosAndGov = async () => {
    if (!token || !tenantId) return;
    try {
      const qs = new URLSearchParams({ tenantId, currency: repCur });
      if (selectedCompanyId) qs.set('companyId', selectedCompanyId);
      const [rRes, cRes, gRes] = await Promise.all([
        apiFetch<{ comprehensiveRatios: Record<string, unknown> }>(`/api/phase3/ratios/comprehensive?${qs.toString()}`, { token }).catch(() => null),
        apiFetch<{ coas: Array<Record<string, unknown>> }>(`/api/phase3/coa-mappings?${qs.toString()}`, { token }).catch(() => null),
        apiFetch<{ registry: Array<Record<string, unknown>> }>(`/api/phase3/governance/formulas`, { token }).catch(() => null),
      ]);
      if (rRes) setCompRatios(rRes.comprehensiveRatios);
      if (cRes) {
        setCoaList(cRes.coas ?? []);
        if (!selectedCoaId && cRes.coas?.[0]) setSelectedCoaId(String(cRes.coas[0].id));
      }
      if (gRes) setGovFormulas(gRes.registry ?? []);
    } catch {
      // silent
    }
  };

  useEffect(() => {
    void loadScenarios();
    void loadPhase2Overview();
    void loadPhase3RatiosAndGov();
  }, [tenantId, selectedCompanyId, repCur]);

  const applyPreset = (type: ScenarioType | 'MANAGEMENT') => {
    setScenarioType(type);
    if (type === 'BASE') {
      setSimName('Base Case FY2027');
      setRevGrowthPct('8.5');
      setCogsPct('64.5');
      setFxShockPct('0.0');
      setRateShockBps('0');
      setDsoDays('45');
    } else if (type === 'OPTIMISTIC') {
      setSimName('Optimistic Case');
      setRevGrowthPct('15.0');
      setCogsPct('61.5');
      setFxShockPct('-2.0');
      setRateShockBps('-50');
      setDsoDays('36');
    } else if (type === 'PESSIMISTIC') {
      setSimName('Pessimistic Case');
      setRevGrowthPct('-3.0');
      setCogsPct('69.0');
      setFxShockPct('5.0');
      setRateShockBps('125');
      setDsoDays('60');
    } else if (type === 'MANAGEMENT') {
      setSimName('Management Plan Case');
      setRevGrowthPct('11.5');
      setCogsPct('63.0');
      setFxShockPct('1.5');
      setRateShockBps('25');
      setDsoDays('40');
    } else if (type === 'STRESS') {
      setSimName('Stress Test Likuiditas & Kurs');
      setRevGrowthPct('-12.0');
      setCogsPct('73.5');
      setFxShockPct('12.0');
      setRateShockBps('250');
      setDsoDays('78');
    }
  };

  const handlePullPhase4Drivers = async () => {
    if (!activeCompanyId) return;
    setPullingMacroDrivers(true);
    setError(null);
    try {
      const res = await apiFetch<{
        industryName: string;
        recommendedAssumptions: Record<string, string>;
        staleWarnings: string[];
      }>('/api/phase3/integration/apply-macro-drivers', {
        method: 'POST',
        token,
        body: { tenantId, companyId: activeCompanyId, currencyCode: repCur },
      });
      const rec = res.recommendedAssumptions;
      if (rec.revenueGrowthPct) setRevGrowthPct(rec.revenueGrowthPct);
      if (rec.cogsPct) setCogsPct(rec.cogsPct);
      if (rec.dsoDays) setDsoDays(rec.dsoDays);
      if (rec.dpoDays) setDpoDays(rec.dpoDays);
      if (rec.dioDays) setDioDays(rec.dioDays);
      if (rec.fxShockPct) setFxShockPct(rec.fxShockPct);
      if (rec.interestRateShockBps) setRateShockBps(rec.interestRateShockBps);
      if (rec.inflationPct) setInflationPct(rec.inflationPct);
      if (rec.opexInflationPct) setOpexInfPct(rec.opexInflationPct);
      if (rec.commodityPriceShockPct) setCmdShockPct(rec.commodityPriceShockPct);
      setShowExtendedDrivers(true);
      setSuccessMsg(
        `Driver Makro & Industri (${res.industryName}) berhasil diterapkan ke asumsi skenario.${res.staleWarnings.length > 0 ? ` Catatan: ${res.staleWarnings[0]}` : ''}`
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menarik driver Phase 4.');
    } finally {
      setPullingMacroDrivers(false);
    }
  };

  const handleRunSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId) return;
    setError(null);
    setSuccessMsg(null);
    setRunningSim(true);
    try {
      const res = await apiFetch<{ result: ScenarioSimulationResult; version: number; scenarioId: string }>(
        '/api/scenarios/simulate',
        {
          method: 'POST',
          token,
          body: {
            tenantId,
            companyId: activeCompanyId,
            name: simName,
            scenarioType,
            horizonMonths,
            publishSnapshot,
            assumptions: {
              revenueGrowthPct: revGrowthPct,
              salesVolumePct: salesVolPct,
              sellingPricePct: sellPricePct,
              cogsPct,
              opexInflationPct: opexInfPct,
              fxShockPct,
              interestRateShockBps: rateShockBps,
              commodityPriceShockPct: cmdShockPct,
              inflationPct,
              dsoDays,
              dpoDays,
              dioDays,
              collectionDelayDays: colDelayDays,
              paymentDelayDays: payDelayDays,
            },
          },
        }
      );
      setSimOutput(res.result);
      setSuccessMsg(`Simulasi tersimpan sebagai Snapshot v${res.version} (${simName}).`);
      await loadScenarios();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menjalankan simulasi skenario.');
    } finally {
      setRunningSim(false);
    }
  };

  const handleCompareScenarios = async () => {
    if (!activeCompanyId || !baseCompareId || targetCompareIds.length === 0) {
      setError('Pilih 1 skenario Base dan minimal 1 skenario pembanding.');
      return;
    }
    setError(null);
    try {
      const res = await apiFetch<{ matrix: Array<Record<string, unknown>> }>('/api/scenarios/compare', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: activeCompanyId,
          comparisonName: `Perbandingan Skenario (${new Date().toISOString().slice(0, 10)})`,
          baseScenarioId: baseCompareId,
          targetScenarioIds: targetCompareIds,
        },
      });
      setCompareMatrixOut(res.matrix ?? []);
      setSuccessMsg('Perbandingan skenario side-by-side berhasil dihitung & disimpan.');
      await loadPhase2Overview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membandingkan skenario.');
    }
  };

  const handleRunSensitivityMatrix = async () => {
    if (!activeCompanyId) return;
    const baseScenarioId = snapshots[0]?.scenarioId;
    if (!baseScenarioId) {
      setError('Jalankan minimal 1 simulasi skenario terlebih dahulu sebelum menjalankan matriks sensitivitas.');
      return;
    }
    setError(null);
    setRunningSens(true);
    const axisPresets: Record<string, string[]> = {
      revenueGrowthPct: ['-15', '-5', '0', '5', '12'],
      cogsPct: ['58', '62', '65', '70', '75'],
      dsoDays: ['30', '45', '60', '75', '90'],
      fxShockPct: ['-5', '0', '5', '10', '15'],
      interestRateShockBps: ['-100', '0', '100', '200', '350'],
    };
    try {
      const res = await apiFetch<{ points: SensitivityPoint[]; combinationCount: number }>('/api/phase2/scenarios/sensitivity', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: activeCompanyId,
          baseScenarioId,
          currencyCode: repCur,
          analysisMode: 'TWO_VARIABLE',
          variableX: sensXVar,
          xValues: axisPresets[sensXVar],
          variableY: sensYVar,
          yValues: axisPresets[sensYVar],
        },
      });
      setSensPoints(res.points);
      setSuccessMsg(`Matriks sensitivitas 2-variabel (${res.combinationCount} sel) berhasil dihitung oleh server.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menjalankan sensitivity matrix.');
    } finally {
      setRunningSens(false);
    }
  };

  const handleGenerate13Week = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId) return;
    setError(null);
    setGeneratingFc(true);
    try {
      const res = await apiFetch<{ versionId?: string }>('/api/phase2/forecasting/generate', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: activeCompanyId,
          modelName: fcModelName,
          granularity: fcGranularity,
          cashFlowMethod: fcMethod,
          forecastMethod: fcForecastMethod,
          forecastCategory: fcCategory,
          currencyCode: repCur,
          startDate: '2026-12-01',
          horizonCount: fcHorizon,
          scenarioType: fcScenarioType,
          inflowFactorOverride: fcInflowFactor || '1.00',
          outflowFactorOverride: fcOutflowFactor || '1.00',
          ownerName: fcOwner || undefined,
          notes: fcNotes || undefined,
        },
      });
      if (res.versionId) setSelectedFcVersionId(res.versionId);
      setSuccessMsg(`Proyeksi ${fcModelName} (${fcForecastMethod}, ${fcHorizon} periode) tersimpan dengan pemisahan data aktual/proyeksi.`);
      await loadPhase2Overview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyusun proyeksi arus kas.');
    } finally {
      setGeneratingFc(false);
    }
  };

  const handleTransitionForecast = async (versionId: string, action: 'APPROVE' | 'PUBLISH' | 'LOCK' | 'UNLOCK') => {
    setError(null);
    try {
      await apiFetch(`/api/phase2/forecasting/versions/${versionId}/transition`, {
        method: 'POST',
        token,
        body: { action },
      });
      setSuccessMsg(`Status versi forecast berhasil diubah via aksi ${action}.`);
      await loadPhase2Overview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengubah status versi forecast.');
    }
  };

  const handleCompareForecastActual = async (versionId: string) => {
    setError(null);
    try {
      await apiFetch(`/api/phase2/forecasting/versions/${versionId}/compare-actual`, {
        method: 'POST',
        token,
        body: {},
      });
      setSuccessMsg('Perhitungan akurasi Forecast vs Actual (Variance, Accuracy, MAE, WAPE) selesai.');
      await loadPhase2Overview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menghitung perbandingan Forecast vs Actual.');
    }
  };

  const handleCreateBudgetVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId) return;
    setError(null);
    try {
      await apiFetch('/api/phase2/budgeting/versions', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: activeCompanyId,
          budgetCode: bvCode,
          budgetName: bvName,
          budgetType: accNature === 'CAPEX' ? 'CAPEX' : accNature === 'REVENUE' ? 'REVENUE' : 'OPEX',
          fiscalYear: periodCode.slice(0, 4),
          periodCode,
          currencyCode: repCur,
          lines: [
            {
              categoryName: catName,
              accountNature: accNature,
              budgetDecimal: budAmount,
              actualDecimal: actAmount || '0.00',
            },
          ],
        },
      });
      setShowBudgetForm(false);
      setCatName('');
      setBudAmount('');
      setActAmount('');
      setSuccessMsg('Versi anggaran baru dibuat dalam status DRAFT.');
      await loadPhase2Overview();
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membuat versi anggaran.');
    }
  };

  const handleTransitionBudget = async (id: string, action: string) => {
    setError(null);
    try {
      await apiFetch(`/api/phase2/budgeting/versions/${id}/transition`, {
        method: 'POST',
        token,
        body: { action },
      });
      setSuccessMsg(`Aksi lifecycle anggaran (${action}) berhasil dijalankan.`);
      await loadPhase2Overview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengubah status versi anggaran.');
    }
  };

  const handleSaveDraftEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBvId) return;
    setError(null);
    try {
      await apiFetch(`/api/phase2/budgeting/versions/${editingBvId}`, {
        method: 'PUT',
        token,
        body: {
          budgetName: editBvName,
          reason: editReason,
          lines: [
            {
              categoryName: editLineCat,
              accountNature: editLineNature,
              budgetDecimal: editLineAmt,
            },
          ],
        },
      });
      setEditingBvId(null);
      setSuccessMsg('Draft anggaran berhasil diperbarui dan dicatat dalam riwayat revisi.');
      await loadPhase2Overview();
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengubah draft anggaran.');
    }
  };

  const handleSyncBudgetActuals = async (bvId: string) => {
    setError(null);
    try {
      const res = await apiFetch<{ totalActual: string; transactionsEvaluated: number }>(
        `/api/phase2/budgeting/versions/${bvId}/sync-actuals`,
        { method: 'POST', token, body: {} }
      );
      setSuccessMsg(`Aktual anggaran tersinkronisasi (${res.transactionsEvaluated} transaksi kas dievaluasi, total ${formatCurrencyDisplay(res.totalActual, repCur)}).`);
      await loadPhase2Overview();
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyinkronkan realisasi kas ke anggaran.');
    }
  };

  const handleCreateBudgetAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetBvId = p2Overview?.budgetVersions[0]?.id ? String(p2Overview.budgetVersions[0].id) : '';
    if (!activeCompanyId || !targetBvId) return;
    setError(null);
    try {
      await apiFetch('/api/phase2/budgeting/allocations', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: activeCompanyId,
          budgetVersionId: targetBvId,
          periodCode,
          costCenterCode: allocCostCenter,
          allocationPct: allocPct,
          allocatedDecimal: allocAmt,
          currencyCode: repCur,
        },
      });
      setSuccessMsg('Alokasi anggaran cost center berhasil disimpan.');
      await loadPhase2Overview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan alokasi anggaran.');
    }
  };

  const handleCreateSubPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId || !planLabel || !planAmountInput) return;
    setError(null);
    try {
      if (planSubKind === 'CAPEX') {
        await apiFetch('/api/phase2/budgeting/capex', {
          method: 'POST',
          token,
          body: {
            tenantId,
            companyId: activeCompanyId,
            projectName: planLabel,
            assetCategory: 'MACHINERY',
            currencyCode: repCur,
            plannedAmountDecimal: planAmountInput,
            investmentDate: planPeriodOrDate.length >= 10 ? planPeriodOrDate : '2026-12-15',
          },
        });
      } else if (planSubKind === 'OPEX') {
        await apiFetch('/api/phase2/budgeting/opex', {
          method: 'POST',
          token,
          body: {
            tenantId,
            companyId: activeCompanyId,
            expenseCategory: planLabel,
            periodCode: planPeriodOrDate.slice(0, 7) || periodCode,
            currencyCode: repCur,
            plannedAmountDecimal: planAmountInput,
          },
        });
      } else {
        await apiFetch('/api/phase2/budgeting/revenue', {
          method: 'POST',
          token,
          body: {
            tenantId,
            companyId: activeCompanyId,
            streamName: planLabel,
            periodCode: planPeriodOrDate.slice(0, 7) || periodCode,
            currencyCode: repCur,
            volumeDecimal: '1',
            unitPriceDecimal: planAmountInput,
            plannedRevenueDecimal: planAmountInput,
          },
        });
      }
      setPlanLabel('');
      setPlanAmountInput('');
      setSuccessMsg(`Rencana ${planSubKind} baru tersimpan.`);
      await loadPhase2Overview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : `Gagal menyimpan rencana ${planSubKind}.`);
    }
  };

  const handleRunStressTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId) return;
    setRunningStress(true);
    setError(null);
    try {
      const res = await apiFetch<Record<string, unknown>>('/api/phase3/stress-tests/run', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: activeCompanyId,
          currencyCode: repCur,
          stressType,
          scenarioName: stressName,
          revenueDeclinePct: stressRevDecline,
          collectionDelayDays: stressColDelay,
          interestRateHikeBps: stressRateBps,
          fxDepreciationPct: stressFxDep,
          commodityShockPct: stressCmdPct,
        },
      });
      setStressResult(res);
      setSuccessMsg(`Stress test "${stressName}" (${stressType}) selesai dengan tingkat risiko ${String(res.riskSeverity)}.`);
      await loadPhase2Overview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menjalankan stress test.');
    } finally {
      setRunningStress(false);
    }
  };

  const handleSaveCoaMapping = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId || !selectedCoaId) return;
    setError(null);
    try {
      await apiFetch('/api/phase3/coa-mappings', {
        method: 'PUT',
        token,
        body: {
          tenantId,
          companyId: activeCompanyId,
          coaId: selectedCoaId,
          statementBucket: selectedBucket,
          signMultiplier: 1,
          isOperatingWc: ['TRADE_RECEIVABLES', 'INVENTORY', 'TRADE_PAYABLES'].includes(selectedBucket),
        },
      });
      setSuccessMsg('Pemetaan COA ke akun laporan keuangan berhasil diperbarui.');
      await loadPhase3RatiosAndGov();
      await loadPhase2Overview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan pemetaan COA.');
    }
  };

  const handleSaveStatement = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    try {
      await apiFetch('/api/planning/statement-inputs', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: activeCompanyId,
          periodCode: '2026-11',
          currencyCode: repCur,
          revenue: stmtRev,
          cogs: stmtCogs,
          opex: stmtOpex,
          depreciation: stmtDep,
          amortization: '0.00',
          interestExpense: '345000000.00',
          taxExpense: '980000000.00',
          netIncome: stmtNetInc,
          nonCashExpenses: stmtDep,
          nonCashGains: '0.00',
          changeInOperatingWorkingCapital: stmtChgOwc,
          currentAssets: stmtCurAssets,
          inventory: stmtInv,
          prepaidExpenses: '0.00',
          tradeReceivables: stmtAr,
          tradePayables: stmtAp,
          currentLiabilities: stmtCurLiab,
          totalDebt: stmtDebt,
          totalEquity: stmtEquity,
          capex: stmtCapex,
          periodDays: 30,
        },
      });
      setSuccessMsg('Input laporan keuangan diperbarui. OCF Indirect dan rasio dihitung ulang.');
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan input laporan keuangan.');
    }
  };

  const latestForecastVersion =
    (selectedFcVersionId && p2Overview?.forecastVersions.find((v) => String(v.id) === selectedFcVersionId)) ||
    p2Overview?.forecastVersions[0];
  const latestForecastPeriods = latestForecastVersion
    ? (p2Overview?.forecastPeriods.filter((p) => String(p.forecast_version_id) === String(latestForecastVersion.id)) ?? [])
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 w-fit">
        {[
          { id: 'SCENARIOS', label: 'Skenario & Sensitivitas (7x7)' },
          { id: 'FORECAST_13W', label: '13-Week & Hybrid Cash Forecast' },
          { id: 'BUDGET', label: 'Anggaran, Alokasi & CAPEX/OPEX' },
          { id: 'STRESS_TEST', label: 'Stress Testing (12 Skenario)' },
          { id: 'RATIOS_COA', label: '16 Rasio Keuangan & COA Mapping' },
          { id: 'STATEMENTS', label: 'Input Neraca & Laba Rugi' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id as typeof subTab)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              subTab === t.id
                ? 'bg-white dark:bg-[#151D27] text-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/60 p-3 text-xs text-red-700 dark:text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {successMsg && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/50 p-3 text-xs text-emerald-800 dark:text-emerald-300">
          {successMsg}
        </div>
      )}

      {/* 1. SCENARIOS + SENSITIVITY MATRIX */}
      {subTab === 'SCENARIOS' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleRunSimulation}
              className="lg:col-span-5 rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Parameter Asumsi & Simulasi What-If
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Perubahan asumsi menghitung ulang proyeksi Direct & Indirect secara langsung
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handlePullPhase4Drivers()}
                  disabled={pullingMacroDrivers}
                  className="rounded-lg border border-[#0F4C81] text-[#0F4C81] dark:border-sky-400 dark:text-sky-400 px-2.5 py-1 text-[11px] font-medium hover:bg-sky-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  {pullingMacroDrivers ? 'Menarik Driver...' : 'Tarik Driver Makro & Industri (Phase 4)'}
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(['BASE', 'OPTIMISTIC', 'PESSIMISTIC', 'MANAGEMENT', 'STRESS', 'CUSTOM'] as Array<ScenarioType | 'MANAGEMENT'>).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => applyPreset(st)}
                    className={`px-2.5 py-1 rounded border text-[11px] font-medium whitespace-nowrap ${
                      scenarioType === st
                        ? 'border-[#0F4C81] bg-[#0F4C81] text-white'
                        : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="col-span-2">
                  <label className="block text-slate-600 dark:text-slate-400 mb-1">Nama Skenario</label>
                  <input required value={simName} onChange={(e) => setSimName(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5" />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 mb-1">Horizon (Bulan)</label>
                  <input type="number" min={1} max={36} value={horizonMonths} onChange={(e) => setHorizonMonths(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5 font-mono" />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 mb-1">Pertumbuhan Rev (%)</label>
                  <input value={revGrowthPct} onChange={(e) => setRevGrowthPct(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5 font-mono" />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 mb-1">Rasio COGS (%)</label>
                  <input value={cogsPct} onChange={(e) => setCogsPct(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5 font-mono" />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 mb-1">FX Shock (%)</label>
                  <input value={fxShockPct} onChange={(e) => setFxShockPct(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5 font-mono" />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 mb-1">Interest Shock (bps)</label>
                  <input value={rateShockBps} onChange={(e) => setRateShockBps(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5 font-mono" />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 mb-1">DSO / DPO / DIO (hari)</label>
                  <div className="flex gap-1">
                    <input value={dsoDays} onChange={(e) => setDsoDays(e.target.value)} className="w-1/3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 font-mono" />
                    <input value={dpoDays} onChange={(e) => setDpoDays(e.target.value)} className="w-1/3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 font-mono" />
                    <input value={dioDays} onChange={(e) => setDioDays(e.target.value)} className="w-1/3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 font-mono" />
                  </div>
                </div>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setShowExtendedDrivers((v) => !v)}
                  className="text-[11px] font-medium text-[#0F4C81] dark:text-sky-400 hover:underline"
                >
                  {showExtendedDrivers ? 'Sembunyikan Driver Lanjutan (7 Driver)' : 'Tampilkan Driver Lanjutan (Volume, Harga, Inflasi, Komoditas, Delay)'}
                </button>
                {showExtendedDrivers && (
                  <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div>
                      <label className="block text-[11px] text-slate-500">Vol Sales (%)</label>
                      <input value={salesVolPct} onChange={(e) => setSalesVolPct(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1 font-mono" />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500">Harga Jual (%)</label>
                      <input value={sellPricePct} onChange={(e) => setSellPricePct(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1 font-mono" />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500">Inflasi OPEX (%)</label>
                      <input value={opexInfPct} onChange={(e) => setOpexInfPct(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1 font-mono" />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500">Komoditas (%)</label>
                      <input value={cmdShockPct} onChange={(e) => setCmdShockPct(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1 font-mono" />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500">Inflasi Umum (%)</label>
                      <input value={inflationPct} onChange={(e) => setInflationPct(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1 font-mono" />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500">Delay AR (hr)</label>
                      <input value={colDelayDays} onChange={(e) => setColDelayDays(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1 font-mono" />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500">Delay AP (hr)</label>
                      <input value={payDelayDays} onChange={(e) => setPayDelayDays(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1 font-mono" />
                    </div>
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input type="checkbox" checked={publishSnapshot} onChange={(e) => setPublishSnapshot(e.target.checked)} />
                <span>Publikasikan sebagai Snapshot Terkunci (Immutable)</span>
              </label>

              <button
                type="submit"
                disabled={runningSim}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0F4C81] py-2.5 px-4 text-xs font-semibold text-white hover:bg-[#0c3c66]"
              >
                <Play className="w-3.5 h-3.5" />
                {runningSim ? 'Menghitung Proyeksi...' : 'Jalankan Simulasi & Simpan Snapshot'}
              </button>
            </form>

            <div className="lg:col-span-7 rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5">
              {!simOutput ? (
                <EmptyState
                  title="Jalankan Simulasi untuk Melihat Proyeksi Kas"
                  description="Pilih preset Base, Optimistic, Pessimistic, atau Stress Test di sebelah kiri untuk menghasilkan proyeksi Direct vs Indirect."
                />
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <KpiCard title="Ending Cash Proyeksi" value={formatCurrencyDisplay(simOutput.endingCash, repCur)} subtitle={`Min Cash: ${formatCurrencyDisplay(simOutput.minimumCash, repCur)}`} />
                    <KpiCard title="Liquidity Gap Terburuk" value={formatCurrencyDisplay(simOutput.liquidityGap, repCur)} subtitle={`Status: ${simOutput.reconciliationStatus}`} tone={Number(simOutput.liquidityGap) < 0 ? 'danger' : 'positive'} />
                    <KpiCard title="Total OCF Direct" value={formatCurrencyDisplay(simOutput.totalOcfDirect, repCur)} subtitle={`Indirect: ${formatCurrencyDisplay(simOutput.totalOcfIndirect, repCur)}`} />
                    <KpiCard title="Cash Runway" value={simOutput.cashRunwayStatus === 'CASH_GENERATING' ? 'Cash Generating' : `${simOutput.cashRunwayMonths} bln`} subtitle={`Debt Service: ${formatCurrencyDisplay(simOutput.totalDebtService, repCur)}`} tone={simOutput.cashRunwayStatus === 'CASH_GENERATING' ? 'positive' : 'warning'} />
                  </div>

                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={simOutput.monthlySeries.map((m) => ({ name: m.periodLabel, EndingCash: Number(m.endingCash) }))}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => formatCompactNumber(Number(v), repCur)} />
                        <Tooltip formatter={(val) => formatCurrencyDisplay(String(val ?? 0), repCur)} />
                        <Area type="monotone" dataKey="EndingCash" stroke="#0F4C81" fill="#0F4C81" fillOpacity={0.14} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 2-Variable Sensitivity Matrix Card */}
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Grid3X3 className="w-4 h-4 text-[#0F4C81]" />
                  Matriks Sensitivitas 2-Variabel Server-Executed (Maks 7x7 = 49 Sel)
                </h3>
                <p className="text-xs text-slate-500">Menampilkan Ending Cash & identifikasi titik shortfall terhadap batas minimum kas</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select value={sensXVar} onChange={(e) => setSensXVar(e.target.value as typeof sensXVar)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5">
                  <option value="revenueGrowthPct">Sumbu X: Pertumbuhan Rev (%)</option>
                  <option value="cogsPct">Sumbu X: Rasio COGS (%)</option>
                  <option value="fxShockPct">Sumbu X: FX Shock (%)</option>
                </select>
                <select value={sensYVar} onChange={(e) => setSensYVar(e.target.value as typeof sensYVar)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5">
                  <option value="dsoDays">Sumbu Y: DSO (Hari)</option>
                  <option value="cogsPct">Sumbu Y: Rasio COGS (%)</option>
                  <option value="interestRateShockBps">Sumbu Y: Bunga (bps)</option>
                </select>
                <button
                  type="button"
                  disabled={runningSens}
                  onClick={() => void handleRunSensitivityMatrix()}
                  className="rounded-lg bg-[#0F4C81] px-3.5 py-1.5 font-medium text-white whitespace-nowrap shrink-0"
                >
                  {runningSens ? 'Menghitung...' : 'Hitung Matriks 5x5'}
                </button>
              </div>
            </div>

            {sensPoints.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                      <th className="py-2 pr-3">{sensYVar} \ {sensXVar}</th>
                      {Array.from(new Set(sensPoints.map((p) => p.xValue))).map((xv) => (
                        <th key={xv} className="py-2 px-3 text-right">{xv}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {Array.from(new Set(sensPoints.map((p) => p.yValue))).map((yv) => (
                      <tr key={String(yv)}>
                        <td className="py-2 pr-3 font-semibold text-slate-700 dark:text-slate-300">{yv}</td>
                        {Array.from(new Set(sensPoints.map((p) => p.xValue))).map((xv) => {
                          const cell = sensPoints.find((p) => p.xValue === xv && p.yValue === yv);
                          const isGap = cell && Number(cell.liquidityGap) < 0;
                          return (
                            <td
                              key={`${xv}-${yv}`}
                              className={`py-2 px-3 text-right ${
                                isGap
                                  ? 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 font-semibold'
                                  : 'text-slate-800 dark:text-slate-200'
                              }`}
                            >
                              {cell ? formatCurrencyDisplay(cell.endingCash, repCur) : '—'}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Side-by-Side Scenario Comparison */}
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Perbandingan Skenario Side-by-Side &amp; Selisih Terhadap Base
                </h3>
                <p className="text-slate-500">Pilih skenario dasar dan skenario pembanding tersimpan untuk membandingkan Ending Cash, Min Cash, OCF, dan Gap.</p>
              </div>
              <button
                type="button"
                onClick={() => void handleCompareScenarios()}
                className="rounded-lg bg-[#0F4C81] px-3.5 py-1.5 font-medium text-white whitespace-nowrap shrink-0"
              >
                Bandingkan &amp; Simpan Matriks
              </button>
            </div>

            {rawScenarios.length > 0 && (
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Skenario Dasar (Base)</label>
                  <select value={baseCompareId} onChange={(e) => setBaseCompareId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5">
                    {rawScenarios.map((sc) => (
                      <option key={String(sc.id)} value={String(sc.id)}>{String(sc.name)} ({String(sc.scenario_type)})</option>
                    ))}
                  </select>
                </div>
                <div className="flex-1">
                  <div className="text-[11px] text-slate-500 mb-1">Skenario Pembanding</div>
                  <div className="flex flex-wrap gap-2">
                    {rawScenarios.filter((sc) => String(sc.id) !== baseCompareId).map((sc) => {
                      const sid = String(sc.id);
                      const checked = targetCompareIds.includes(sid);
                      return (
                        <label key={sid} className="inline-flex items-center gap-1.5 rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setTargetCompareIds((prev) => (checked ? prev.filter((x) => x !== sid) : [...prev, sid]))
                            }
                          />
                          <span>{String(sc.name)}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {compareMatrixOut.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                      <th className="py-2 font-medium">Skenario</th>
                      <th className="py-2 text-right font-medium">Ending Cash</th>
                      <th className="py-2 text-right font-medium">Minimum Cash</th>
                      <th className="py-2 text-right font-medium">Direct OCF</th>
                      <th className="py-2 text-right font-medium">Delta vs Base</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                    {compareMatrixOut.map((m) => (
                      <tr key={String(m.scenarioId)}>
                        <td className="py-2 font-sans font-medium">{String(m.scenarioName)} ({String(m.scenarioType)})</td>
                        <td className="py-2 text-right">{formatCurrencyDisplay(String(m.endingCash), repCur)}</td>
                        <td className="py-2 text-right">{formatCurrencyDisplay(String(m.minimumCash), repCur)}</td>
                        <td className="py-2 text-right">{formatCurrencyDisplay(String(m.directOcf), repCur)}</td>
                        <td className={`py-2 text-right font-semibold ${Number(m.deltaEndingCashVsBase) < 0 ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                          {formatCurrencyDisplay(String(m.deltaEndingCashVsBase), repCur)} ({m.deltaPctVsBase ? `${String(m.deltaPctVsBase)}%` : '0%'})
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. 13-WEEK & MULTI-HORIZON HYBRID CASH FORECAST */}
      {subTab === 'FORECAST_13W' && (
        <div className="space-y-6">
          <form onSubmit={handleGenerate13Week} className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <CalendarRange className="w-4 h-4 text-[#0F4C81]" />
                  Generator Proyeksi Kas Multi-Horizon (Daily 1-90 / Weekly 1-52 / 13-Week / Monthly 1-36 / Hybrid)
                </h3>
                <p className="text-xs text-slate-500">
                  Menarik AR jatuh tempo, jadwal AP, cicilan pinjaman, deposito, CAPEX, & recurring events dengan dukungan factor override & penguncian versi
                </p>
              </div>
              <button
                type="submit"
                disabled={generatingFc}
                className="rounded-lg bg-[#0F4C81] px-4 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0"
              >
                {generatingFc ? 'Menyusun...' : 'Generate & Simpan Versi'}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
              <input
                required
                value={fcModelName}
                onChange={(e) => setFcModelName(e.target.value)}
                placeholder="Nama Model Forecast"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2"
              />
              <select
                value={fcGranularity}
                onChange={(e) => setFcGranularity(e.target.value as typeof fcGranularity)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2"
              >
                <option value="THIRTEEN_WEEK">13-Week Rolling (1-26)</option>
                <option value="DAILY">Daily Liquidity (1-90)</option>
                <option value="WEEKLY">Weekly Rolling (1-52)</option>
                <option value="MONTHLY">Monthly Rolling (1-36)</option>
                <option value="QUARTERLY">Quarterly</option>
                <option value="ANNUAL">Annual</option>
              </select>
              <select
                value={fcMethod}
                onChange={(e) => setFcMethod(e.target.value as typeof fcMethod)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2"
              >
                <option value="HYBRID">Hybrid (Direct + Indirect)</option>
                <option value="DIRECT">Direct Only</option>
                <option value="INDIRECT">Indirect Only</option>
              </select>
              <select
                value={fcForecastMethod}
                onChange={(e) => setFcForecastMethod(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2"
              >
                <option value="DRIVER_BASED">Metode: Driver-Based</option>
                <option value="HISTORICAL_TREND">Metode: Historical Trend</option>
                <option value="MOVING_AVERAGE">Metode: Moving Average</option>
                <option value="GROWTH_RATE">Metode: Growth Rate</option>
                <option value="SEASONAL_PATTERN">Metode: Seasonal Pattern</option>
                <option value="CONTRACT_BASED">Metode: Contract-Based</option>
                <option value="RECEIVABLE_MATURITY">Metode: Receivable Maturity</option>
                <option value="PAYABLE_MATURITY">Metode: Payable Maturity</option>
                <option value="MANUAL_ASSUMPTION">Metode: Manual Assumption</option>
              </select>
              <select
                value={fcCategory}
                onChange={(e) => setFcCategory(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2"
              >
                <option value="HYBRID_CASH_FLOW">Kategori: Hybrid Cash Flow</option>
                <option value="DIRECT_CASH_FLOW">Kategori: Direct Cash Flow</option>
                <option value="INDIRECT_CASH_FLOW">Kategori: Indirect Cash Flow</option>
                <option value="REVENUE">Kategori: Revenue</option>
                <option value="EXPENSE">Kategori: Expense</option>
                <option value="AR_COLLECTION">Kategori: AR Collection</option>
                <option value="AP_PAYMENT">Kategori: AP Payment</option>
                <option value="DEBT_REPAYMENT">Kategori: Debt Repayment</option>
                <option value="INTEREST_EXPENSE">Kategori: Interest Expense</option>
                <option value="WORKING_CAPITAL">Kategori: Working Capital</option>
                <option value="LIQUIDITY">Kategori: Liquidity</option>
              </select>
              <input
                type="number"
                min={1}
                max={90}
                value={fcHorizon}
                onChange={(e) => setFcHorizon(Number(e.target.value))}
                placeholder="Horizon (1-90)"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono"
              />
              <select
                value={fcScenarioType}
                onChange={(e) => setFcScenarioType(e.target.value as typeof fcScenarioType)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2"
              >
                <option value="BASE">Skenario BASE</option>
                <option value="OPTIMISTIC">Skenario OPTIMISTIC</option>
                <option value="PESSIMISTIC">Skenario PESSIMISTIC</option>
                <option value="MANUAL">Skenario MANUAL</option>
                <option value="MANAGEMENT_ADJUSTED">MANAGEMENT_ADJUSTED</option>
              </select>
              <input
                value={fcInflowFactor}
                onChange={(e) => setFcInflowFactor(e.target.value)}
                placeholder="Faktor Inflow (1.00)"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono"
              />
              <input
                value={fcOutflowFactor}
                onChange={(e) => setFcOutflowFactor(e.target.value)}
                placeholder="Faktor Outflow (1.00)"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono"
              />
              <input
                value={fcOwner}
                onChange={(e) => setFcOwner(e.target.value)}
                placeholder="Owner / Penanggung Jawab"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2"
              />
            </div>
            <input
              value={fcNotes}
              onChange={(e) => setFcNotes(e.target.value)}
              placeholder="Catatan asumsi forecast (opsional)..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 text-xs"
            />
          </form>

          {p2Overview && p2Overview.forecastVersions.length > 0 && latestForecastVersion && (
            <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={String(latestForecastVersion.id)}
                      onChange={(e) => setSelectedFcVersionId(e.target.value)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5 font-semibold text-slate-900 dark:text-white"
                    >
                      {p2Overview.forecastVersions.map((fv) => (
                        <option key={String(fv.id)} value={String(fv.id)}>
                          {String(fv.version_label)} · {String(fv.scenario_type || 'BASE')} ({String(fv.approval_status || 'DRAFT')})
                        </option>
                      ))}
                    </select>
                    <StatusBadge status={Number(latestForecastVersion.is_locked) === 1 ? 'LOCKED' : String(latestForecastVersion.approval_status || 'DRAFT')} />
                    <StatusBadge status={String(latestForecastVersion.reconciliation_status)} />
                  </div>
                  <div className="text-slate-500">
                    Kas Awal: {formatCurrencyDisplay(String(latestForecastVersion.beginning_cash_decimal), repCur)} → Kas Akhir:{' '}
                    {formatCurrencyDisplay(String(latestForecastVersion.ending_cash_decimal), repCur)} · Owner:{' '}
                    {String(latestForecastVersion.owner_name || 'Treasury')}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCompareForecastActual(String(latestForecastVersion.id))}
                    className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 font-medium"
                  >
                    Hitung Forecast vs Actual
                  </button>
                  {Number(latestForecastVersion.is_locked) !== 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleTransitionForecast(String(latestForecastVersion.id), 'APPROVE')}
                        className="rounded border border-emerald-600 px-2.5 py-1 text-emerald-700 dark:text-emerald-400"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleTransitionForecast(String(latestForecastVersion.id), 'PUBLISH')}
                        className="rounded bg-[#0F4C81] px-2.5 py-1 text-white"
                      >
                        Publish
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleTransitionForecast(String(latestForecastVersion.id), 'LOCK')}
                        className="rounded bg-slate-800 px-2.5 py-1 text-white"
                      >
                        Lock
                      </button>
                    </>
                  )}
                  {Number(latestForecastVersion.is_locked) === 1 && (
                    <button
                      type="button"
                      onClick={() => void handleTransitionForecast(String(latestForecastVersion.id), 'UNLOCK')}
                      className="rounded border border-amber-600 px-2.5 py-1 text-amber-700"
                    >
                      Unlock
                    </button>
                  )}
                </div>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={latestForecastPeriods.map((p) => ({ name: String(p.period_label), EndingCash: Number(p.ending_cash_decimal) }))}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => formatCompactNumber(Number(v), repCur)} />
                    <Tooltip formatter={(val) => formatCurrencyDisplay(String(val ?? 0), repCur)} />
                    <Bar dataKey="EndingCash" fill="#0F4C81" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {Boolean(latestForecastVersion.confidence_breakdown_json) && (
                <div className="pt-3 border-t border-slate-100 dark:border-[#293544] text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong>Komposisi Kepercayaan Proyeksi (Non-Double-Counting):</strong>{' '}
                    <span className="font-mono">{String(latestForecastVersion.confidence_breakdown_json)}</span>
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">
                    Metode: {String(latestForecastVersion.forecast_method || 'DRIVER_BASED')} · Kategori: {String(latestForecastVersion.forecast_category || 'HYBRID_CASH_FLOW')}
                  </span>
                </div>
              )}
            </div>
          )}

          {p2Overview && p2Overview.forecastComparisons.length > 0 && (
            <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Akurasi Forecast vs Realisasi Aktual (Variance, Accuracy, MAE & WAPE)
                </h4>
                <span className="text-xs font-mono text-slate-500">
                  MAE: {formatCurrencyDisplay(String(p2Overview.forecastComparisons[0]?.mae_decimal || '0.00'), repCur)} · WAPE:{' '}
                  {p2Overview.forecastComparisons[0]?.wape_pct ? `${String(p2Overview.forecastComparisons[0].wape_pct)}%` : 'N/A'}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                      <th className="py-2 pr-3">Periode</th>
                      <th className="py-2 px-3 text-right">Proyeksi</th>
                      <th className="py-2 px-3 text-right">Aktual</th>
                      <th className="py-2 px-3 text-right">Selisih (Actual - Forecast)</th>
                      <th className="py-2 px-3 text-right">Akurasi (%)</th>
                      <th className="py-2 pl-3">Metodologi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                    {p2Overview.forecastComparisons.map((c) => (
                      <tr key={String(c.id)}>
                        <td className="py-2 pr-3 font-medium">{String(c.period_label)}</td>
                        <td className="py-2 px-3 text-right">{formatCurrencyDisplay(String(c.forecast_cash_flow_decimal), repCur)}</td>
                        <td className="py-2 px-3 text-right">{formatCurrencyDisplay(String(c.actual_cash_flow_decimal), repCur)}</td>
                        <td className="py-2 px-3 text-right">{formatCurrencyDisplay(String(c.variance_decimal), repCur)}</td>
                        <td className="py-2 px-3 text-right font-semibold">
                          {c.accuracy_pct !== null && c.accuracy_pct !== undefined ? `${String(c.accuracy_pct)}%` : 'N/A'}
                        </td>
                        <td className="py-2 pl-3 font-sans text-[11px] text-slate-500">{String(c.methodology_note || '-')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. VERSIONED BUDGETING, ALLOCATIONS, CAPEX/OPEX/REVENUE & SYNC ACTUALS */}
      {subTab === 'BUDGET' && (
        <div className="space-y-6">
          {p2Overview?.utilizationSummary && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard
                title="Utilisasi Anggaran Beban"
                value={p2Overview.utilizationSummary.expenseUtilizationPct ? `${p2Overview.utilizationSummary.expenseUtilizationPct}%` : 'N/A'}
                subtitle={`Aktual: ${formatCurrencyDisplay(p2Overview.utilizationSummary.totalExpenseActual, repCur)}`}
              />
              <KpiCard
                title="Total Anggaran Beban & CAPEX"
                value={formatCurrencyDisplay(p2Overview.utilizationSummary.totalExpenseBudget, repCur)}
                subtitle={`Total Pendapatan Dianggarkan: ${formatCurrencyDisplay(p2Overview.utilizationSummary.totalRevenueBudget, repCur)}`}
              />
              <KpiCard
                title="Pencapaian Anggaran Pendapatan"
                value={p2Overview.utilizationSummary.revenueAchievementPct ? `${p2Overview.utilizationSummary.revenueAchievementPct}%` : 'N/A'}
                subtitle={`Aktual: ${formatCurrencyDisplay(p2Overview.utilizationSummary.totalRevenueActual, repCur)}`}
                tone="positive"
              />
              <KpiCard
                title="Peringatan Overspending (>= 90%)"
                value={String(p2Overview.utilizationSummary.overspendingAlerts.length)}
                subtitle={p2Overview.utilizationSummary.overspendingAlerts.length > 0 ? 'Terdapat pos mendekati/melebihi pagu' : 'Seluruh pos dalam batas aman'}
                tone={p2Overview.utilizationSummary.overspendingAlerts.length > 0 ? 'danger' : 'positive'}
              />
            </div>
          )}

          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Tata Kelola Versi Anggaran (Draft → Review → Approve → Publish → Lock)</h3>
                <p className="text-xs text-slate-500">Versi DRAFT dapat diedit dan disinkronkan dengan transaksi kas aktual; versi LOCKED bersifat immutable.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowBudgetForm((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C81] px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> Buat Versi Anggaran
              </button>
            </div>

            {showBudgetForm && (
              <form onSubmit={handleCreateBudgetVersion} className="p-4 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] grid grid-cols-1 sm:grid-cols-6 gap-3 text-xs">
                <input required placeholder="Kode (cth: OPEX-Q4)" value={bvCode} onChange={(e) => setBvCode(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono" />
                <input required placeholder="Nama Versi Anggaran" value={bvName} onChange={(e) => setBvName(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2" />
                <input required placeholder="Pos Kategori" value={catName} onChange={(e) => setCatName(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2" />
                <select value={accNature} onChange={(e) => setAccNature(e.target.value as 'REVENUE' | 'EXPENSE' | 'CAPEX')} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2">
                  <option value="REVENUE">REVENUE</option><option value="EXPENSE">EXPENSE</option><option value="CAPEX">CAPEX</option>
                </select>
                <input required placeholder="Budget" value={budAmount} onChange={(e) => setBudAmount(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono" />
                <input placeholder="Actual (opsional)" value={actAmount} onChange={(e) => setActAmount(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono" />
                <div className="sm:col-span-6 flex justify-end gap-2">
                  <button type="button" onClick={() => setShowBudgetForm(false)} className="rounded-lg border border-slate-300 px-3 py-1.5">Batal</button>
                  <button type="submit" className="rounded-lg bg-[#0F4C81] px-4 py-1.5 text-white">Simpan Versi Baru</button>
                </div>
              </form>
            )}

            {editingBvId && (
              <form onSubmit={handleSaveDraftEdit} className="p-4 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs">
                <input required value={editBvName} onChange={(e) => setEditBvName(e.target.value)} placeholder="Nama Anggaran" className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-1.5" />
                <input required value={editLineCat} onChange={(e) => setEditLineCat(e.target.value)} placeholder="Kategori Pos" className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-1.5" />
                <select value={editLineNature} onChange={(e) => setEditLineNature(e.target.value as 'REVENUE' | 'EXPENSE' | 'CAPEX')} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-1.5">
                  <option value="EXPENSE">EXPENSE</option><option value="REVENUE">REVENUE</option><option value="CAPEX">CAPEX</option>
                </select>
                <input required value={editLineAmt} onChange={(e) => setEditLineAmt(e.target.value)} placeholder="Nominal Baru" className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-1.5 font-mono" />
                <input required value={editReason} onChange={(e) => setEditReason(e.target.value)} placeholder="Alasan Revisi" className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-1.5" />
                <div className="sm:col-span-5 flex justify-end gap-2">
                  <button type="button" onClick={() => setEditingBvId(null)} className="rounded border px-3 py-1">Batal</button>
                  <button type="submit" className="rounded bg-[#0F4C81] px-4 py-1 text-white">Simpan Edit Draft</button>
                </div>
              </form>
            )}

            {p2Overview && p2Overview.budgetVersions.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                      <th className="py-2 pr-3">Kode &amp; Nama Versi</th>
                      <th className="py-2 px-3">Periode / Versi</th>
                      <th className="py-2 px-3 text-right">Total Budget</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 pl-3 text-right">Transisi &amp; Sync</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {p2Overview.budgetVersions.map((bv) => {
                      const st = String(bv.status);
                      const id = String(bv.id);
                      const matchingLine = p2Overview.budgetLines.find((bl) => String(bl.budget_version_id) === id);
                      return (
                        <tr key={id}>
                          <td className="py-2.5 pr-3">
                            <div className="font-mono font-medium text-slate-900 dark:text-white">{String(bv.budget_code)}</div>
                            <div className="text-[11px] text-slate-500">{String(bv.budget_name)}</div>
                          </td>
                          <td className="py-2.5 px-3 font-mono">{String(bv.period_code)} · v{String(bv.version_number)}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                            {formatCurrencyDisplay(String(bv.total_budget_decimal), String(bv.currency_code) as CurrencyCode)}
                          </td>
                          <td className="py-2.5 px-3"><StatusBadge status={st} /></td>
                          <td className="py-2.5 pl-3 text-right space-x-1">
                            <button type="button" onClick={() => void handleSyncBudgetActuals(id)} className="rounded border border-slate-300 px-2 py-0.5 text-[11px]">Sync Kas Aktual</button>
                            {(st === 'DRAFT' || st === 'REJECTED') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingBvId(id);
                                  setEditBvName(String(bv.budget_name));
                                  setEditLineCat(matchingLine ? String(matchingLine.category_name) : 'Operasional Umum');
                                  setEditLineNature((matchingLine ? String(matchingLine.account_nature) : 'EXPENSE') as 'REVENUE' | 'EXPENSE' | 'CAPEX');
                                  setEditLineAmt(matchingLine ? String(matchingLine.budget_decimal) : String(bv.total_budget_decimal));
                                }}
                                className="rounded border border-slate-300 px-2 py-0.5 text-[11px]"
                              >
                                Edit Draft
                              </button>
                            )}
                            {st === 'DRAFT' && <button type="button" onClick={() => void handleTransitionBudget(id, 'SUBMIT')} className="rounded border border-[#DCE3EC] dark:border-[#293544] px-2 py-0.5 text-[11px] whitespace-nowrap shrink-0 hover:bg-slate-50 dark:hover:bg-[#1B2633]">Ajukan</button>}
                            {(st === 'SUBMITTED' || st === 'IN_REVIEW') && <button type="button" onClick={() => void handleTransitionBudget(id, 'APPROVE')} className="rounded border border-emerald-600 text-emerald-700 dark:text-[#35C78A] px-2 py-0.5 text-[11px] whitespace-nowrap shrink-0 hover:bg-emerald-50 dark:hover:bg-emerald-500/10">Setujui</button>}
                            {st === 'APPROVED' && <button type="button" onClick={() => void handleTransitionBudget(id, 'PUBLISH')} className="rounded bg-[#0F4C81] text-white px-2 py-0.5 text-[11px] whitespace-nowrap shrink-0 hover:bg-[#0c3c66]">Terbitkan</button>}
                            {st === 'PUBLISHED' && <button type="button" onClick={() => void handleTransitionBudget(id, 'LOCK')} className="rounded bg-rose-700 text-white px-2 py-0.5 text-[11px] whitespace-nowrap shrink-0 hover:bg-rose-800">Kunci</button>}
                            <button type="button" onClick={() => void handleTransitionBudget(id, 'COPY')} className="rounded border border-[#DCE3EC] dark:border-[#293544] px-2 py-0.5 text-[11px] whitespace-nowrap shrink-0 hover:bg-slate-50 dark:hover:bg-[#1B2633]">Salin Revisi</button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">Baris Anggaran vs Aktual, Utilisasi &amp; Varians</h4>
            {(!p2Overview || p2Overview.budgetLines.length === 0) ? (
              <EmptyState title="Belum Ada Baris Anggaran" description="Buat versi anggaran di atas untuk menganalisis varians." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                      <th className="py-2 pr-3">Kategori / Kode</th>
                      <th className="py-2 px-3 text-right">Budget</th>
                      <th className="py-2 px-3 text-right">Actual</th>
                      <th className="py-2 px-3 text-right">Utilisasi</th>
                      <th className="py-2 px-3 text-right">Variance</th>
                      <th className="py-2 pl-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {p2Overview.budgetLines.map((b) => (
                      <tr key={String(b.id)}>
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-slate-900 dark:text-white">{String(b.category_name)}</div>
                          <div className="text-[11px] text-slate-500">{String(b.budget_code)} · {String(b.account_nature)}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrencyDisplay(String(b.budget_decimal), repCur)}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrencyDisplay(String(b.actual_decimal), repCur)}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{b.utilization_pct ? `${String(b.utilization_pct)}%` : 'N/A'}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatCurrencyDisplay(String(b.variance_decimal), repCur)} ({b.variance_pct === null ? 'N/A' : `${String(b.variance_pct)}%`})
                        </td>
                        <td className={`py-2.5 pl-3 text-right font-semibold ${String(b.favorability) === 'FAVORABLE' ? 'text-emerald-700 dark:text-emerald-400' : String(b.favorability) === 'UNFAVORABLE' ? 'text-red-700 dark:text-red-400' : 'text-slate-500'}`}>
                          {String(b.favorability)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={handleCreateBudgetAllocation} className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3 text-xs">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                Alokasi Anggaran Cost Center ({p2Overview?.budgetAllocations?.length ?? 0})
              </h4>
              <div className="grid grid-cols-3 gap-2">
                <input required value={allocCostCenter} onChange={(e) => setAllocCostCenter(e.target.value)} placeholder="Cost Center" className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 font-mono" />
                <input required value={allocPct} onChange={(e) => setAllocPct(e.target.value)} placeholder="Alokasi %" className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 font-mono" />
                <input required value={allocAmt} onChange={(e) => setAllocAmt(e.target.value)} placeholder="Nominal" className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 font-mono" />
              </div>
              <button type="submit" className="rounded-lg bg-[#0F4C81] px-3 py-1.5 text-white font-medium">Simpan Alokasi</button>
              {p2Overview?.budgetAllocations && p2Overview.budgetAllocations.length > 0 && (
                <div className="pt-2 border-t border-slate-100 dark:border-[#293544] space-y-1 font-mono text-[11px]">
                  {p2Overview.budgetAllocations.slice(0, 6).map((ba) => (
                    <div key={String(ba.id)} className="flex justify-between">
                      <span>{String(ba.cost_center_code || 'CC')} · {String(ba.period_code)} ({String(ba.allocation_pct)}%)</span>
                      <span>{formatCurrencyDisplay(String(ba.allocated_decimal), repCur)}</span>
                    </div>
                  ))}
                </div>
              )}
            </form>

            <form onSubmit={handleCreateSubPlan} className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3 text-xs">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                Rencana CAPEX ({p2Overview?.capexPlans.length ?? 0}), OPEX ({p2Overview?.opexPlans?.length ?? 0}) &amp; Revenue ({p2Overview?.revenuePlans?.length ?? 0})
              </h4>
              <div className="grid grid-cols-4 gap-2">
                <select value={planSubKind} onChange={(e) => setPlanSubKind(e.target.value as typeof planSubKind)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5">
                  <option value="CAPEX">CAPEX Plan</option>
                  <option value="OPEX">OPEX Plan</option>
                  <option value="REVENUE">Revenue Plan</option>
                </select>
                <input required value={planLabel} onChange={(e) => setPlanLabel(e.target.value)} placeholder="Proyek / Pos" className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5" />
                <input required value={planAmountInput} onChange={(e) => setPlanAmountInput(e.target.value)} placeholder="Nominal" className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 font-mono" />
                <input value={planPeriodOrDate} onChange={(e) => setPlanPeriodOrDate(e.target.value)} placeholder="2026-12-15" className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 font-mono" />
              </div>
              <button type="submit" className="rounded-lg bg-[#0F4C81] px-3 py-1.5 text-white font-medium">Tambah Rencana</button>
              {p2Overview?.budgetRevisions && p2Overview.budgetRevisions.length > 0 && (
                <div className="pt-2 border-t border-slate-100 dark:border-[#293544] space-y-1 text-[11px] text-slate-500">
                  <div className="font-semibold text-slate-700 dark:text-slate-300">Riwayat Revisi Anggaran Terkini:</div>
                  {p2Overview.budgetRevisions.slice(0, 4).map((rv) => (
                    <div key={String(rv.id)} className="font-mono">
                      v{String(rv.revision_number)} · {String(rv.change_type)} — <span className="font-sans">{String(rv.reason)}</span>
                    </div>
                  ))}
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {/* 4. STRESS TESTING (12 SCENARIOS) */}
      {subTab === 'STRESS_TEST' && (
        <div className="space-y-6">
          <form onSubmit={handleRunStressTest} className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Uji Tekanan Keuangan &amp; Likuiditas (12 Skenario Terstruktur)
                </h3>
                <p className="text-slate-500">Menghitung Liquidity Impact, Cash Runway Impact, Pelanggaran Covenant, serta Opsi Mitigasi.</p>
              </div>
              <button type="submit" disabled={runningStress} className="rounded-lg bg-[#0F4C81] px-4 py-2 font-medium text-white whitespace-nowrap shrink-0">
                {runningStress ? 'Menguji Tekanan...' : 'Jalankan Stress Test'}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select value={stressType} onChange={(e) => setStressType(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2">
                <option value="REVENUE_DECLINE">1. Revenue Decline</option>
                <option value="COLLECTION_DELAY">2. Collection Delay (AR)</option>
                <option value="CUSTOMER_DEFAULT">3. Customer Default</option>
                <option value="OP_COST_INCREASE">4. Operating Cost Increase</option>
                <option value="SUPPLIER_PRICE_INCREASE">5. Supplier Price Increase</option>
                <option value="INTEREST_RATE_HIKE">6. Interest Rate Hike</option>
                <option value="FX_DEPRECIATION">7. FX Depreciation</option>
                <option value="FX_APPRECIATION">8. FX Appreciation</option>
                <option value="COMMODITY_PRICE_SHOCK">9. Commodity Price Shock</option>
                <option value="DEBT_REFINANCING_FAILURE">10. Debt Refinancing Failure</option>
                <option value="LIQUIDITY_SHORTAGE">11. Liquidity Shortage</option>
                <option value="COMBINED_STRESS">12. Combined Multi-Factor Stress</option>
              </select>
              <input required value={stressName} onChange={(e) => setStressName(e.target.value)} placeholder="Nama Skenario Uji Tekanan" className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2" />
              <div>
                <label className="block text-slate-500 mb-1">Penurunan Pendapatan (%)</label>
                <input value={stressRevDecline} onChange={(e) => setStressRevDecline(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 font-mono" />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Penundaan Tagih AR (Hari)</label>
                <input type="number" min={0} max={365} value={stressColDelay} onChange={(e) => setStressColDelay(Number(e.target.value))} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 font-mono" />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Kenaikan Bunga (bps) / FX (%) / Cmd (%)</label>
                <div className="flex gap-1.5">
                  <input value={stressRateBps} onChange={(e) => setStressRateBps(e.target.value)} title="Bunga bps" className="w-1/3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 font-mono" />
                  <input value={stressFxDep} onChange={(e) => setStressFxDep(e.target.value)} title="FX %" className="w-1/3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 font-mono" />
                  <input value={stressCmdPct} onChange={(e) => setStressCmdPct(e.target.value)} title="Komoditas %" className="w-1/3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 font-mono" />
                </div>
              </div>
            </div>
          </form>

          {stressResult && (
            <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Hasil Stress Test: {String(stressResult.scenarioName)} ({String(stressResult.stressType)})
                </h4>
                <StatusBadge status={String(stressResult.riskSeverity)} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono tabular-nums">
                <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3">
                  <div className="font-sans text-slate-500">Dampak Likuiditas Bersih</div>
                  <div className="mt-1 text-base font-bold text-red-700 dark:text-red-400">
                    {formatCurrencyDisplay(String(stressResult.liquidityImpact), repCur)}
                  </div>
                </div>
                <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3">
                  <div className="font-sans text-slate-500">Cash Runway Setelah Stress</div>
                  <div className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                    {stressResult.cashRunwayImpactMonths ? `${String(stressResult.cashRunwayImpactMonths)} bulan` : 'Terdampak / Negatif'}
                  </div>
                </div>
                <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3">
                  <div className="font-sans text-slate-500">Pelanggaran Covenant</div>
                  <div className="mt-1 font-semibold">
                    {(stressResult.ratioImpact as Record<string, unknown>)?.covenantBreached ? 'BREACH TERDETEKSI' : 'AMAN (Tidak Breach)'}
                  </div>
                </div>
              </div>
              {Array.isArray(stressResult.mitigationOptions) && (
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200 mb-1">Opsi Mitigasi Likuiditas:</div>
                  <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                    {(stressResult.mitigationOptions as string[]).map((m, i) => <li key={i}>{m}</li>)}
                  </ul>
                </div>
              )}
            </div>
          )}

          {p2Overview?.stressTestRuns && p2Overview.stressTestRuns.length > 0 && (
            <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Riwayat Stress Test Tersimpan ({p2Overview.stressTestRuns.length})</h4>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                      <th className="py-2">Skenario &amp; Tipe</th>
                      <th className="py-2 text-right">Dampak Likuiditas</th>
                      <th className="py-2 text-right">Runway</th>
                      <th className="py-2">Severity</th>
                      <th className="py-2 text-right">Waktu Uji</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {p2Overview.stressTestRuns.slice(0, 10).map((sr) => (
                      <tr key={String(sr.id)}>
                        <td className="py-2 font-medium">{String(sr.scenario_name)} · <span className="font-mono text-[11px] text-slate-500">{String(sr.stress_type)}</span></td>
                        <td className="py-2 text-right font-mono tabular-nums text-red-700 dark:text-red-400">{formatCurrencyDisplay(String(sr.liquidity_impact_decimal), repCur)}</td>
                        <td className="py-2 text-right font-mono">{sr.cash_runway_impact_months ? `${String(sr.cash_runway_impact_months)} bln` : '—'}</td>
                        <td className="py-2"><StatusBadge status={String(sr.risk_severity)} /></td>
                        <td className="py-2 text-right font-mono text-[11px] text-slate-500">{String(sr.tested_at).slice(0, 16)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 5. 16 COMPREHENSIVE FINANCIAL RATIOS, COA STATEMENT MAPPING & FORMULA GOVERNANCE */}
      {subTab === 'RATIOS_COA' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  16 Rasio Keuangan Komprehensif (Likuiditas, Solvabilitas, Profitabilitas, Efisiensi)
                </h3>
                <p className="text-xs text-slate-500">
                  Menampilkan rumus baku, pembilang &amp; penyebut, selisih periode sebelumnya, dan alasan N/A secara jujur bila data penyebut nol atau belum tersedia.
                </p>
              </div>
              {compRatios && (
                <span className="text-xs font-mono text-slate-600 dark:text-slate-300">
                  Tersedia: {String((compRatios.summaryCounts as Record<string, unknown>)?.available ?? 0)} / 16
                </span>
              )}
            </div>

            {Array.isArray(compRatios?.ratios) && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                      <th className="py-2 pr-3">Kategori &amp; Rasio</th>
                      <th className="py-2 px-3">Rumus Matematis</th>
                      <th className="py-2 px-3 text-right">Nilai Aktual</th>
                      <th className="py-2 px-3 text-right">Periode Sblm</th>
                      <th className="py-2 pl-3">Kualitas &amp; Catatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(compRatios.ratios as Array<Record<string, unknown>>).map((rt) => (
                      <tr key={String(rt.key)}>
                        <td className="py-2 pr-3">
                          <div className="font-medium text-slate-900 dark:text-white">{String(rt.name)}</div>
                          <div className="font-mono text-[10px] text-slate-500">{String(rt.category)}</div>
                        </td>
                        <td className="py-2 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">{String(rt.formula)}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                          {rt.value !== null && rt.value !== undefined ? `${String(rt.value)} ${String(rt.unit)}` : 'N/A'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-500">
                          {rt.previousValue !== null && rt.previousValue !== undefined ? `${String(rt.previousValue)} ${String(rt.unit)}` : '—'}
                        </td>
                        <td className="py-2 pl-3 text-[11px] text-slate-500">
                          <StatusBadge status={String(rt.dataQuality)} />
                          {rt.naReason ? <span className="ml-2">{String(rt.naReason)}</span> : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={handleSaveCoaMapping} className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3 text-xs">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Pemetaan Chart of Accounts → Akun Laporan Keuangan</h4>
              <div className="grid grid-cols-2 gap-2">
                <select value={selectedCoaId} onChange={(e) => setSelectedCoaId(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5">
                  {coaList.map((c) => (
                    <option key={String(c.id)} value={String(c.id)}>
                      {String(c.account_code)} — {String(c.account_name)} ({String(c.statement_bucket || 'Unmapped')})
                    </option>
                  ))}
                </select>
                <select value={selectedBucket} onChange={(e) => setSelectedBucket(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 font-mono">
                  <option value="REVENUE">REVENUE</option>
                  <option value="COGS">COGS</option>
                  <option value="OPEX">OPEX</option>
                  <option value="LABOR_EXPENSE">LABOR_EXPENSE</option>
                  <option value="CASH_AND_EQUIVALENTS">CASH_AND_EQUIVALENTS</option>
                  <option value="TRADE_RECEIVABLES">TRADE_RECEIVABLES</option>
                  <option value="INVENTORY">INVENTORY</option>
                  <option value="TRADE_PAYABLES">TRADE_PAYABLES</option>
                  <option value="CURRENT_ASSETS">CURRENT_ASSETS</option>
                  <option value="CURRENT_LIABILITIES">CURRENT_LIABILITIES</option>
                  <option value="SHORT_TERM_DEBT">SHORT_TERM_DEBT</option>
                  <option value="LONG_TERM_DEBT">LONG_TERM_DEBT</option>
                  <option value="TOTAL_EQUITY">TOTAL_EQUITY</option>
                  <option value="CAPEX">CAPEX</option>
                </select>
              </div>
              <button type="submit" disabled={!selectedCoaId} className="rounded-lg bg-[#0F4C81] px-3.5 py-1.5 text-white font-medium">
                Simpan Pemetaan COA
              </button>
              <div className="text-[11px] text-slate-500">
                Total COA terpetakan aktif: {p2Overview?.coaMappings?.length ?? 0} akun.
              </div>
            </form>

            <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3 text-xs">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                Calculation Governance Registry ({govFormulas.length} Formula Resmi)
              </h4>
              <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {govFormulas.slice(0, 12).map((gf) => (
                  <div key={String(gf.id)} className="py-1.5 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-semibold text-slate-900 dark:text-white">{String(gf.id)}</span>
                      <span className="text-slate-500"> · v{String(gf.version)} · {String(gf.roundingPolicy)}</span>
                    </div>
                    <span className="font-mono text-[10px] text-slate-500">{String(gf.zeroDenominatorHandling)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. STATEMENTS */}
      {subTab === 'STATEMENTS' && (
        <form onSubmit={handleSaveStatement} className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Input Laba Rugi & Neraca Periode (Untuk OCF Metode Indirect & Rasio)</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Mata uang entitas aktif: {repCur} · Periode: 2026-11</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            {[
              ['Pendapatan (Revenue)', stmtRev, setStmtRev],
              ['Harga Pokok Penjualan (COGS)', stmtCogs, setStmtCogs],
              ['Beban Operasional (OPEX)', stmtOpex, setStmtOpex],
              ['Depresiasi & Non-Cash Expense', stmtDep, setStmtDep],
              ['Laba Bersih (Net Income)', stmtNetInc, setStmtNetInc],
              ['Perubahan Modal Kerja Ops (Delta OWC)', stmtChgOwc, setStmtChgOwc],
              ['Aset Lancar (Current Assets)', stmtCurAssets, setStmtCurAssets],
              ['Persediaan (Inventory)', stmtInv, setStmtInv],
              ['Piutang Dagang (Trade AR)', stmtAr, setStmtAr],
              ['Utang Dagang (Trade AP)', stmtAp, setStmtAp],
              ['Liabilitas Jangka Pendek', stmtCurLiab, setStmtCurLiab],
              ['Total Utang (Total Debt)', stmtDebt, setStmtDebt],
              ['Total Ekuitas (Total Equity)', stmtEquity, setStmtEquity],
              ['Belanja Modal (CAPEX)', stmtCapex, setStmtCapex],
            ].map(([label, val, setter]) => (
              <div key={String(label)}>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">{String(label)}</label>
                <input
                  value={String(val)}
                  onChange={(e) => (setter as React.Dispatch<React.SetStateAction<string>>)(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono"
                />
              </div>
            ))}
          </div>
          <div className="flex justify-end">
            <button type="submit" className="rounded-lg bg-[#0F4C81] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0c3c66]">
              Simpan & Hitung Ulang Indirect CF + Rasio
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
