import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  CheckCircle2,
  Cpu,
  Database,
  Download,
  FlaskConical,
  GitBranch,
  History,
  Landmark,
  Plug,
  Plus,
  RefreshCw,
  Scale,
  Search,
  ShieldCheck,
  Sliders,
  X,
} from 'lucide-react';
import { authorizedFetch } from '../../lib/apiClient';
import { formatCurrencyDisplay } from '../../lib/financial-engine/decimalUtils';
import { Company, CurrencyCode } from '../../types/ctms';

type IntelTab = 'formula-lab' | 'cash-pooling' | 'digital-twin' | 'decisions' | 'schema-parity' | 'connectors';

interface FormulaLabSpec {
  id: string;
  name: string;
  version: string;
  category: string;
  mathematicalFormula: string;
  description: string;
  outputUnit: string;
  roundingPolicy: string;
  zeroDenominatorHandling: string;
  assumptionsAndLimitations: string;
  dependencies: string[];
  interactiveFields: Array<{ key: string; label: string; defaultValue: string; unitHint?: string }>;
  isInteractiveSupported: boolean;
}

interface FormulaLabRun {
  id: string;
  formula_id: string;
  formula_version: string;
  output_decimal: string;
  output_unit: string;
  expected_decimal: string | null;
  variance_decimal: string | null;
  validation_status: 'COMPUTED' | 'PASSED' | 'VARIANCE' | 'EDGE_GUARD';
  actor_email: string;
  created_at: string;
  notes: string;
  inputs: Record<string, string>;
  secondaryOutputs: Record<string, string>;
}

interface FormulaEvalResult {
  runId: string | null;
  formulaId: string;
  formulaVersion: string;
  formulaName: string;
  outputDecimal: string;
  outputUnit: string;
  secondaryOutputs: Record<string, string>;
  expectedDecimal: string | null;
  varianceDecimal: string | null;
  validationStatus: 'COMPUTED' | 'PASSED' | 'VARIANCE' | 'EDGE_GUARD';
  roundingPolicy: string;
  guardMessage: string | null;
}

interface CashPoolPayload {
  asOf: string;
  dataTag: string;
  reportingCurrency: CurrencyCode;
  safetyBufferPct: string;
  disclaimer: string;
  summary: {
    entityCount: number;
    surplusEntities: number;
    deficitEntities: number;
    totalSurplusDecimal: string;
    totalDeficitDecimal: string;
    totalIdleCashDecimal: string;
    proposedTransferTotalDecimal: string;
    unfundedGapDecimal: string;
    transferCount: number;
  };
  entities: Array<{
    companyId: string;
    companyName: string;
    companyCode: string;
    accountCount: number;
    totalCashDecimal: string;
    restrictedCashDecimal: string;
    availableCashDecimal: string;
    minimumRequiredDecimal: string;
    effectiveBufferDecimal: string;
    netPositionDecimal: string;
    classification: 'SURPLUS' | 'DEFICIT' | 'BALANCED';
    idleCashDecimal: string;
  }>;
  proposedTransfers: Array<{
    sequence: number;
    fromCompanyName: string;
    toCompanyName: string;
    amountDecimal: string;
    amountFormatted: string;
    approvalRequired: string;
    constraintsChecklist: string[];
  }>;
  savedSimulations: Array<{
    id: string;
    simulation_code: string;
    reporting_currency: string;
    safety_buffer_pct: string;
    proposed_transfer_total_decimal: string;
    unfunded_gap_decimal: string;
    transfer_count: number;
    status: string;
    created_by_email: string;
    created_at: string;
  }>;
}

interface DigitalTwinPayload {
  generatedAt: string;
  dataTag: string;
  reportingCurrency: CurrencyCode;
  baselineSource: string;
  disclaimer: string;
  baseline: { cccDays: string; effectiveInterestRatePct: string; netDebtDecimal: string };
  simulated: { cccDays: string; effectiveInterestRatePct: string; netDebtDecimal: string };
  chainNodes: Array<{ step: string; baseline: string; simulated: string; deltaDecimal: string }>;
  covenantChecks: Array<{
    metric: string;
    threshold: string;
    baselineValue: string;
    simulatedValue: string;
    status: 'COMPLIANT' | 'WARNING' | 'BREACH' | 'CRITICAL';
  }>;
}

interface DecisionRow {
  id: string;
  decision_code: string;
  company_name?: string;
  category: string;
  priority: 'P0' | 'P1' | 'P2' | 'P3' | 'P4';
  weighted_score: string;
  title: string;
  problem_statement: string;
  supporting_evidence: string;
  financial_exposure_decimal: string;
  currency_code: string;
  root_cause_analysis: string;
  alternatives_summary: string;
  recommendation: string;
  approval_requirement: string;
  owner_name: string;
  expected_outcome: string;
  followup_monitoring: string;
  target_date: string | null;
  status: string;
  created_by: string;
  created_by_email: string;
  created_at: string;
}

interface DecisionEventRow {
  id: string;
  from_status: string | null;
  to_status: string;
  actor_email: string;
  note: string;
  sod_override_reason: string;
  created_at: string;
}

interface SchemaParityPayload {
  checkedAt: string;
  sqlite: {
    migrationCount: number;
    latestMigration: string;
    sequenceGaps: string[];
    uniqueTableCount: number;
    indexCount: number;
    triggerCount: number;
    triggers: string[];
  };
  postgres: {
    migrationCount: number;
    latestMigration: string;
    sequenceGaps: string[];
    uniqueTableCount: number;
    indexCount: number;
    triggerCount: number;
    triggers: string[];
    rlsEnabledTableCount: number;
    rlsPolicyCount: number;
    rlsCoveragePct: number;
    missingRlsTables: string[];
  };
  parity: {
    sharedTableCount: number;
    coreParityPct: number;
    sqliteOnlyCount: number;
    postgresOnlyCount: number;
    unexplainedGapCount: number;
    status: string;
    differences: Array<{
      tableName: string;
      presentIn: 'SQLITE_ONLY' | 'POSTGRES_ONLY';
      sourceFile: string;
      classification: 'INTENTIONAL_PLATFORM_DIFF' | 'LEGACY_COMPAT_TABLE' | 'PARITY_GAP';
      rationale: string;
    }>;
  };
}

interface ConnectorPayload {
  asOf: string;
  honestyNotice: string;
  connectors: Array<{
    code: string;
    name: string;
    category: string;
    status: string;
    credentialState: string;
    lastSuccessAt: string | null;
    mode: string;
    note: string;
  }>;
}

interface FinancialIntelligenceSuiteViewProps {
  token: string;
  tenantId: string;
  companyId: string | null;
  companies: Company[];
  currency: CurrencyCode;
  isSuperAdmin: boolean;
  currentUserId: string;
}

function fmtDateId(iso?: string | null): string {
  if (!iso) return '—';
  const norm = iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z';
  const dt = new Date(norm);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatFormulaValue(val: string, unit: string, cur: CurrencyCode): string {
  if (/currency/i.test(unit) && !/%|rasio|hari|unit/i.test(unit)) {
    return formatCurrencyDisplay(val, cur);
  }
  const n = Number(val);
  if (!Number.isFinite(n)) return val;
  if (unit.toLowerCase().includes('hari')) return `${n.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} hari`;
  if (unit.includes('%')) return `${n.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
  return n.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

async function parseJson<T>(res: Response): Promise<T & { error?: string }> {
  try {
    return (await res.json()) as T & { error?: string };
  } catch {
    return {} as T & { error?: string };
  }
}

export const FinancialIntelligenceSuiteView: React.FC<FinancialIntelligenceSuiteViewProps> = ({
  token,
  tenantId,
  companyId,
  companies,
  currency,
  isSuperAdmin,
  currentUserId,
}) => {
  const [tab, setTab] = useState<IntelTab>('formula-lab');
  const [banner, setBanner] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(null);

  // Formula Lab state
  const [formulas, setFormulas] = useState<FormulaLabSpec[]>([]);
  const [recentRuns, setRecentRuns] = useState<FormulaLabRun[]>([]);
  const [formulaSearch, setFormulaSearch] = useState('');
  const [selectedFormulaId, setSelectedFormulaId] = useState('WORKING_CAPITAL_CYCLE');
  const [formulaInputs, setFormulaInputs] = useState<Record<string, string>>({});
  const [expectedVal, setExpectedVal] = useState('');
  const [formulaNote, setFormulaNote] = useState('');
  const [evalResult, setEvalResult] = useState<FormulaEvalResult | null>(null);
  const [evalBusy, setEvalBusy] = useState(false);

  // Cash Pooling state
  const [safetyBufferPct, setSafetyBufferPct] = useState(10);
  const [poolData, setPoolData] = useState<CashPoolPayload | null>(null);
  const [poolLoading, setPoolLoading] = useState(false);
  const [poolSaveBusy, setPoolSaveBusy] = useState(false);
  const [poolNote, setPoolNote] = useState('');

  // Digital Twin state
  const [twinShocks, setTwinShocks] = useState({
    revenueShockPct: 0,
    cogsShockPct: 0,
    opexShockPct: 0,
    dsoDeltaDays: 0,
    dioDeltaDays: 0,
    dpoDeltaDays: 0,
    interestRateShockBps: 0,
    fxShockPct: 0,
    capexDeltaPct: 0,
  });
  const [twinData, setTwinData] = useState<DigitalTwinPayload | null>(null);
  const [twinBusy, setTwinBusy] = useState(false);

  // Executive Decision Center state
  const [decisions, setDecisions] = useState<DecisionRow[]>([]);
  const [allowedTransitions, setAllowedTransitions] = useState<Record<string, string[]>>({});
  const [decLoading, setDecLoading] = useState(false);
  const [showNewDec, setShowNewDec] = useState(false);
  const [newDecBusy, setNewDecBusy] = useState(false);
  const [newDec, setNewDec] = useState({
    companyId: companyId ?? '',
    category: 'LIQUIDITY',
    title: '',
    problemStatement: '',
    supportingEvidence: '',
    financialExposureDecimal: '0.00',
    rootCauseAnalysis: '',
    alternativesSummary: '',
    recommendation: '',
    expectedOutcome: '',
    followupMonitoring: '',
    targetDate: '',
    businessImpact: 80,
    riskReduction: 75,
    userValue: 70,
    securityGovernance: 80,
    technicalFeasibility: 75,
    costEfficiency: 70,
  });
  const [activeDec, setActiveDec] = useState<DecisionRow | null>(null);
  const [decEvents, setDecEvents] = useState<DecisionEventRow[]>([]);
  const [decToStatus, setDecToStatus] = useState('');
  const [decTransNote, setDecTransNote] = useState('');
  const [decSodOverride, setDecSodOverride] = useState('');
  const [decTransBusy, setDecTransBusy] = useState(false);

  // Schema Parity & Connectors state
  const [parityData, setParityData] = useState<SchemaParityPayload | null>(null);
  const [parityLoading, setParityLoading] = useState(false);
  const [connData, setConnData] = useState<ConnectorPayload | null>(null);
  const [connLoading, setConnLoading] = useState(false);

  const selectedFormula = useMemo(
    () => formulas.find((f) => f.id === selectedFormulaId) ?? formulas[0] ?? null,
    [formulas, selectedFormulaId]
  );

  const filteredFormulas = useMemo(() => {
    const q = formulaSearch.trim().toLowerCase();
    if (!q) return formulas;
    return formulas.filter(
      (f) =>
        f.id.toLowerCase().includes(q) ||
        f.name.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q)
    );
  }, [formulas, formulaSearch]);

  const previewWeightedScore = useMemo(() => {
    const score =
      newDec.businessImpact * 0.25 +
      newDec.riskReduction * 0.2 +
      newDec.userValue * 0.2 +
      newDec.securityGovernance * 0.15 +
      newDec.technicalFeasibility * 0.1 +
      newDec.costEfficiency * 0.1;
    const prio = score >= 88 ? 'P0' : score >= 75 ? 'P1' : score >= 58 ? 'P2' : score >= 40 ? 'P3' : 'P4';
    return { score: score.toFixed(2), prio };
  }, [newDec]);

  const scopeQs = useMemo(() => {
    const p = new URLSearchParams({ tenantId, currency });
    if (companyId) p.set('companyId', companyId);
    return p.toString();
  }, [tenantId, companyId, currency]);

  const loadFormulaLab = useCallback(async () => {
    if (!token || !tenantId) return;
    const res = await authorizedFetch(`/api/intelligence/formula-lab?${scopeQs}`, token);
    const data = await parseJson<{ formulas: FormulaLabSpec[]; recentRuns: FormulaLabRun[] }>(res);
    if (!res.ok) {
      setBanner({ kind: 'error', text: data.error || 'Gagal memuat Formula Laboratory.' });
      return;
    }
    setFormulas(data.formulas ?? []);
    setRecentRuns(data.recentRuns ?? []);
  }, [token, tenantId, scopeQs]);

  const loadCashPooling = useCallback(async () => {
    if (!token || !tenantId) return;
    setPoolLoading(true);
    try {
      const res = await authorizedFetch(
        `/api/intelligence/cash-pooling/analyze?${scopeQs}&safetyBufferPct=${encodeURIComponent(String(safetyBufferPct))}`,
        token
      );
      const data = await parseJson<CashPoolPayload>(res);
      if (!res.ok) throw new Error(data.error || 'Gagal menganalisis cash pooling.');
      setPoolData(data);
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Gagal memuat cash pooling.' });
    } finally {
      setPoolLoading(false);
    }
  }, [token, tenantId, scopeQs, safetyBufferPct]);

  const runDigitalTwin = useCallback(
    async (overrides = twinShocks) => {
      if (!token || !tenantId) return;
      setTwinBusy(true);
      try {
        const res = await authorizedFetch(`/api/intelligence/digital-twin/simulate?${scopeQs}`, token, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tenantId, companyId, currency, ...overrides }),
        });
        const data = await parseJson<DigitalTwinPayload>(res);
        if (!res.ok) throw new Error(data.error || 'Gagal menjalankan simulasi Digital Twin.');
        setTwinData(data);
      } catch (err) {
        setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Gagal simulasi.' });
      } finally {
        setTwinBusy(false);
      }
    },
    [token, tenantId, companyId, currency, scopeQs, twinShocks]
  );

  const loadDecisions = useCallback(async () => {
    if (!token || !tenantId) return;
    setDecLoading(true);
    try {
      const res = await authorizedFetch(`/api/intelligence/decisions?${scopeQs}`, token);
      const data = await parseJson<{ decisions: DecisionRow[]; allowedTransitions: Record<string, string[]> }>(res);
      if (!res.ok) throw new Error(data.error || 'Gagal memuat memo keputusan.');
      setDecisions(data.decisions ?? []);
      setAllowedTransitions(data.allowedTransitions ?? {});
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Gagal memuat keputusan.' });
    } finally {
      setDecLoading(false);
    }
  }, [token, tenantId, scopeQs]);

  const loadParity = useCallback(async () => {
    if (!token || !tenantId) return;
    setParityLoading(true);
    try {
      const res = await authorizedFetch(`/api/intelligence/schema-parity?tenantId=${encodeURIComponent(tenantId)}`, token);
      const data = await parseJson<SchemaParityPayload>(res);
      if (!res.ok) throw new Error(data.error || 'Gagal memeriksa paritas skema.');
      setParityData(data);
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Gagal cek paritas.' });
    } finally {
      setParityLoading(false);
    }
  }, [token, tenantId]);

  const loadConnectors = useCallback(async () => {
    if (!token || !tenantId) return;
    setConnLoading(true);
    try {
      const res = await authorizedFetch(`/api/intelligence/connectors?tenantId=${encodeURIComponent(tenantId)}`, token);
      const data = await parseJson<ConnectorPayload>(res);
      if (!res.ok) throw new Error(data.error || 'Gagal memuat status konektor.');
      setConnData(data);
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Gagal memuat konektor.' });
    } finally {
      setConnLoading(false);
    }
  }, [token, tenantId]);

  useEffect(() => {
    if (tab === 'formula-lab') void loadFormulaLab();
    if (tab === 'cash-pooling') void loadCashPooling();
    if (tab === 'digital-twin' && !twinData) void runDigitalTwin(twinShocks);
    if (tab === 'decisions') void loadDecisions();
    if (tab === 'schema-parity') void loadParity();
    if (tab === 'connectors') void loadConnectors();
  }, [tab, loadFormulaLab, loadCashPooling, loadDecisions, loadParity, loadConnectors]);

  // Populate default input values when selected formula changes
  useEffect(() => {
    if (!selectedFormula) return;
    const defaults: Record<string, string> = {};
    for (const field of selectedFormula.interactiveFields) {
      defaults[field.key] = field.defaultValue;
    }
    setFormulaInputs(defaults);
    setExpectedVal('');
    setEvalResult(null);
  }, [selectedFormula?.id]);

  // Escape closes drawer/modal
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeDec) setActiveDec(null);
        else if (showNewDec) setShowNewDec(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeDec, showNewDec]);

  const handleEvaluateFormula = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFormula) return;
    setEvalBusy(true);
    setBanner(null);
    try {
      const res = await authorizedFetch(`/api/intelligence/formula-lab/evaluate?${scopeQs}`, token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          companyId,
          formulaId: selectedFormula.id,
          inputs: formulaInputs,
          expectedDecimal: expectedVal.trim() || null,
          notes: formulaNote.trim(),
          persistEvidence: true,
        }),
      });
      const data = await parseJson<FormulaEvalResult>(res);
      if (!res.ok) throw new Error(data.error || 'Gagal mengeksekusi formula.');
      setEvalResult(data);
      setBanner({
        kind: data.validationStatus === 'VARIANCE' ? 'info' : 'success',
        text: `Formula ${data.formulaId} v${data.formulaVersion} dieksekusi (${data.validationStatus}) dan bukti disimpan ke formula_lab_runs.`,
      });
      void loadFormulaLab();
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Gagal menghitung formula.' });
    } finally {
      setEvalBusy(false);
    }
  };

  const handleExportEvidenceJson = () => {
    if (!evalResult) return;
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), inputs: formulaInputs, result: evalResult }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `formula-evidence-${evalResult.formulaId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSavePoolSim = async () => {
    setPoolSaveBusy(true);
    setBanner(null);
    try {
      const res = await authorizedFetch(`/api/intelligence/cash-pooling/simulate?${scopeQs}`, token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenantId, currency, safetyBufferPct, constraintsNote: poolNote.trim() }),
      });
      const data = await parseJson<{ simulationCode: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan proposal cash pooling.');
      setBanner({
        kind: 'success',
        text: `Proposal simulasi ${data.simulationCode} berhasil disimpan (status SIMULATED — menunggu persetujuan manual).`,
      });
      setPoolNote('');
      await loadCashPooling();
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Gagal menyimpan simulasi.' });
    } finally {
      setPoolSaveBusy(false);
    }
  };

  const handleCreateDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    setNewDecBusy(true);
    setBanner(null);
    try {
      const res = await authorizedFetch(`/api/intelligence/decisions?tenantId=${encodeURIComponent(tenantId)}`, token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          companyId: newDec.companyId || null,
          category: newDec.category,
          title: newDec.title,
          problemStatement: newDec.problemStatement,
          supportingEvidence: newDec.supportingEvidence,
          financialExposureDecimal: newDec.financialExposureDecimal || '0.00',
          currencyCode: currency,
          rootCauseAnalysis: newDec.rootCauseAnalysis,
          alternativesSummary: newDec.alternativesSummary,
          recommendation: newDec.recommendation,
          expectedOutcome: newDec.expectedOutcome,
          followupMonitoring: newDec.followupMonitoring,
          targetDate: newDec.targetDate || null,
          weights: {
            businessImpact: newDec.businessImpact,
            riskReduction: newDec.riskReduction,
            userValue: newDec.userValue,
            securityGovernance: newDec.securityGovernance,
            technicalFeasibility: newDec.technicalFeasibility,
            costEfficiency: newDec.costEfficiency,
          },
        }),
      });
      const data = await parseJson<{ decisionCode: string; priority: string; weightedScore: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Gagal membuat memo keputusan.');
      setBanner({
        kind: 'success',
        text: `Memo ${data.decisionCode} dibuat dengan skor tertimbang ${data.weightedScore} (${data.priority}).`,
      });
      setShowNewDec(false);
      await loadDecisions();
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Gagal membuat memo.' });
    } finally {
      setNewDecBusy(false);
    }
  };

  const openDecisionDrawer = async (row: DecisionRow) => {
    setActiveDec(row);
    const nexts = allowedTransitions[row.status] ?? [];
    setDecToStatus(nexts[0] ?? '');
    setDecTransNote('');
    setDecSodOverride('');
    const res = await authorizedFetch(
      `/api/intelligence/decisions/${row.id}/events?tenantId=${encodeURIComponent(tenantId)}`,
      token
    );
    const data = await parseJson<{ events: DecisionEventRow[] }>(res);
    setDecEvents(res.ok ? data.events ?? [] : []);
  };

  const isDecSelfApproveBlocked =
    Boolean(activeDec) && decToStatus === 'APPROVED' && activeDec?.created_by === currentUserId;

  const handleDecisionTransition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDec || !decToStatus) return;
    setDecTransBusy(true);
    setBanner(null);
    try {
      const res = await authorizedFetch(
        `/api/intelligence/decisions/${activeDec.id}/transition?tenantId=${encodeURIComponent(tenantId)}`,
        token,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tenantId,
            toStatus: decToStatus,
            note: decTransNote.trim(),
            sodOverrideReason: decSodOverride.trim(),
          }),
        }
      );
      const data = await parseJson<{ fromStatus: string; toStatus: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Transisi memo keputusan ditolak.');
      setBanner({ kind: 'success', text: `${activeDec.decision_code}: ${data.fromStatus} → ${data.toStatus}.` });
      await loadDecisions();
      const refresh = await authorizedFetch(`/api/intelligence/decisions?${scopeQs}`, token);
      const refData = await parseJson<{ decisions: DecisionRow[] }>(refresh);
      const updated = (refData.decisions ?? []).find((x) => x.id === activeDec.id);
      if (updated) await openDecisionDrawer(updated);
      else setActiveDec(null);
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Gagal memperbarui status.' });
    } finally {
      setDecTransBusy(false);
    }
  };

  const applyTwinPreset = (preset: 'base' | 'optimistic' | 'stress' | 'wc') => {
    const map = {
      base: { revenueShockPct: 0, cogsShockPct: 0, opexShockPct: 0, dsoDeltaDays: 0, dioDeltaDays: 0, dpoDeltaDays: 0, interestRateShockBps: 0, fxShockPct: 0, capexDeltaPct: 0 },
      optimistic: { revenueShockPct: 12, cogsShockPct: 6, opexShockPct: 3, dsoDeltaDays: -5, dioDeltaDays: -4, dpoDeltaDays: 4, interestRateShockBps: -50, fxShockPct: 2, capexDeltaPct: 10 },
      stress: { revenueShockPct: -18, cogsShockPct: 5, opexShockPct: 2, dsoDeltaDays: 14, dioDeltaDays: 10, dpoDeltaDays: -7, interestRateShockBps: 250, fxShockPct: -12, capexDeltaPct: -20 },
      wc: { revenueShockPct: 0, cogsShockPct: 0, opexShockPct: 0, dsoDeltaDays: -10, dioDeltaDays: -8, dpoDeltaDays: 10, interestRateShockBps: 0, fxShockPct: 0, capexDeltaPct: 0 },
    };
    const next = map[preset];
    setTwinShocks(next);
    void runDigitalTwin(next);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#DCE3EC] bg-white p-5 dark:border-[#293544] dark:bg-[#151D27] lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="text-xs font-medium text-[#0E7490] dark:text-[#28C7D9]">
            Next-Gen Intelligence Suite · Presisi Decimal.js &amp; Tata Kelola Audit
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-[#0F172A] dark:text-[#F4F7FB]">
            Financial Intelligence Lab &amp; Decision Center
          </h1>
          <p className="text-sm text-[#475569] dark:text-[#A6B1BF]">
            Formula Laboratory tervalidasi, Cash Pooling Optimizer, Financial Digital Twin, Executive Decision Workspace, Schema Parity Checker, dan Integration Ops Center.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (tab === 'formula-lab') void loadFormulaLab();
            if (tab === 'cash-pooling') void loadCashPooling();
            if (tab === 'digital-twin') void runDigitalTwin(twinShocks);
            if (tab === 'decisions') void loadDecisions();
            if (tab === 'schema-parity') void loadParity();
            if (tab === 'connectors') void loadConnectors();
          }}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#DCE3EC] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC] dark:border-[#293544] dark:bg-[#1B2633] dark:text-[#F4F7FB] dark:hover:bg-[#223041]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Muat Ulang
        </button>
      </div>

      {banner && (
        <div
          role={banner.kind === 'error' ? 'alert' : 'status'}
          className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${
            banner.kind === 'error'
              ? 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200'
              : banner.kind === 'success'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
                : 'border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" aria-label="Tutup pesan" onClick={() => setBanner(null)} className="shrink-0 opacity-75 hover:opacity-100">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Horizontal Sub-tabs */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#DCE3EC] dark:border-[#293544]">
        {(
          [
            { id: 'formula-lab', label: `Formula Lab (${formulas.length || 31})`, icon: FlaskConical },
            { id: 'cash-pooling', label: 'Cash Pooling', icon: Landmark },
            { id: 'digital-twin', label: 'Digital Twin', icon: Cpu },
            { id: 'decisions', label: 'Decision Center', icon: Scale },
            { id: 'schema-parity', label: 'Schema Parity', icon: Database },
            { id: 'connectors', label: 'Integration Ops', icon: Plug },
          ] as Array<{ id: IntelTab; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`-mb-px inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors ${
                active
                  ? 'border-[#0F4C81] text-[#0F4C81] dark:border-[#28C7D9] dark:text-[#28C7D9]'
                  : 'border-transparent text-[#475569] hover:text-[#0F172A] dark:text-[#A6B1BF] dark:hover:text-[#F4F7FB]'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: ADVANCED FORMULA LABORATORY */}
      {tab === 'formula-lab' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-3 rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27] lg:col-span-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#526074] dark:text-[#8C9AB0]" />
              <input
                type="text"
                value={formulaSearch}
                onChange={(e) => setFormulaSearch(e.target.value)}
                placeholder="Cari 31 rumus terdaftar..."
                className="w-full rounded-lg border border-[#DCE3EC] bg-[#F8FAFC] py-2 pl-9 pr-3 text-xs text-[#0F172A] dark:border-[#293544] dark:bg-[#0B0F14] dark:text-[#F4F7FB]"
              />
            </div>
            <div className="max-h-[540px] divide-y divide-[#EDF1F7] overflow-y-auto dark:divide-[#243040]">
              {filteredFormulas.map((f) => {
                const isSel = selectedFormula?.id === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSelectedFormulaId(f.id)}
                    className={`w-full px-3 py-2.5 text-left transition-colors ${
                      isSel
                        ? 'bg-[#0F4C81]/10 text-[#0F4C81] dark:bg-[#28C7D9]/10 dark:text-[#28C7D9]'
                        : 'hover:bg-[#F8FAFC] dark:hover:bg-[#1B2633]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                      <span className="min-w-0 truncate">{f.name}</span>
                      <span className="shrink-0 font-mono text-[11px] font-normal text-[#526074] dark:text-[#8C9AB0]">
                        v{f.version}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-[#526074] dark:text-[#8C9AB0]">
                      {f.category} · {f.isInteractiveSupported ? 'Interaktif' : 'Batch Dataset'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-4 lg:col-span-8">
            {selectedFormula && (
              <div className="space-y-4 rounded-xl border border-[#DCE3EC] bg-white p-5 dark:border-[#293544] dark:bg-[#151D27]">
                <div className="border-b border-[#EDF1F7] pb-3 dark:border-[#243040]">
                  <div className="text-xs text-[#526074] dark:text-[#8C9AB0]">
                    <span className="font-mono">{selectedFormula.id}</span> · v{selectedFormula.version} · {selectedFormula.category} · {selectedFormula.roundingPolicy}
                  </div>
                  <h2 className="mt-1 text-base font-semibold text-[#0F172A] dark:text-[#F4F7FB]">
                    {selectedFormula.name}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#475569] dark:text-[#A6B1BF]">
                    {selectedFormula.description}
                  </p>
                  <div className="mt-2.5 rounded-lg border border-[#DCE3EC] bg-[#F8FAFC] px-3 py-2 font-mono text-xs text-[#0F172A] dark:border-[#293544] dark:bg-[#0B0F14] dark:text-[#28C7D9]">
                    {selectedFormula.mathematicalFormula}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#526074] dark:text-[#8C9AB0]">
                    <span>Satuan output: <strong>{selectedFormula.outputUnit}</strong></span>
                    <span>Guard nol: {selectedFormula.zeroDenominatorHandling}</span>
                  </div>
                  {selectedFormula.dependencies.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-[#526074] dark:text-[#8C9AB0]">
                      <GitBranch className="h-3.5 w-3.5" />
                      <span>Dependensi rumus:</span>
                      {selectedFormula.dependencies.map((dep) => (
                        <button
                          key={dep}
                          type="button"
                          onClick={() => setSelectedFormulaId(dep)}
                          className="font-mono font-medium text-[#0F4C81] hover:underline dark:text-[#28C7D9]"
                        >
                          {dep}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {selectedFormula.isInteractiveSupported ? (
                  <form onSubmit={handleEvaluateFormula} className="space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {selectedFormula.interactiveFields.map((fld) => (
                        <div key={fld.key}>
                          <label className="mb-1 block text-xs font-medium text-[#475569] dark:text-[#A6B1BF]">
                            {fld.label} {fld.unitHint ? `(${fld.unitHint})` : ''}
                          </label>
                          <input
                            type="text"
                            value={formulaInputs[fld.key] ?? ''}
                            onChange={(e) => setFormulaInputs((p) => ({ ...p, [fld.key]: e.target.value }))}
                            className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 font-mono text-xs tabular-nums text-[#0F172A] dark:border-[#293544] dark:bg-[#0B0F14] dark:text-[#F4F7FB]"
                          />
                        </div>
                      ))}
                      <div>
                        <label className="mb-1 block text-xs font-medium text-[#475569] dark:text-[#A6B1BF]">
                          Nilai Ekspektasi (Opsional · Validasi Presisi)
                        </label>
                        <input
                          type="text"
                          value={expectedVal}
                          onChange={(e) => setExpectedVal(e.target.value)}
                          placeholder="Kosongkan jika hanya hitung"
                          className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 font-mono text-xs tabular-nums text-[#0F172A] dark:border-[#293544] dark:bg-[#0B0F14] dark:text-[#F4F7FB]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-[#475569] dark:text-[#A6B1BF]">
                          Catatan Audit Pengujian
                        </label>
                        <input
                          type="text"
                          value={formulaNote}
                          onChange={(e) => setFormulaNote(e.target.value)}
                          placeholder="Contoh: Validasi golden test Q4"
                          className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-xs text-[#0F172A] dark:border-[#293544] dark:bg-[#0B0F14] dark:text-[#F4F7FB]"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-[#526074] dark:text-[#8C9AB0]">
                        {selectedFormula.assumptionsAndLimitations}
                      </span>
                      <div className="flex items-center gap-2">
                        {evalResult && (
                          <button
                            type="button"
                            onClick={handleExportEvidenceJson}
                            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#DCE3EC] px-3 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC] dark:border-[#293544] dark:text-[#F4F7FB] dark:hover:bg-[#1B2633]"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Ekspor Bukti JSON
                          </button>
                        )}
                        <button
                          type="submit"
                          disabled={evalBusy}
                          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0F4C81] px-4 py-2 text-xs font-medium text-white hover:bg-[#0B3B66] disabled:opacity-60 dark:bg-[#28C7D9] dark:text-[#0B0F14] dark:hover:bg-[#1EB2C3]"
                        >
                          <Calculator className="h-3.5 w-3.5" />
                          {evalBusy ? 'Menghitung...' : 'Hitung & Simpan Bukti'}
                        </button>
                      </div>
                    </div>
                  </form>
                ) : (
                  <div className="rounded-lg border border-[#DCE3EC] bg-[#F8FAFC] p-4 text-xs text-[#475569] dark:border-[#293544] dark:bg-[#0B0F14] dark:text-[#A6B1BF]">
                    Formula ini memerlukan dataset array terstruktur (jadwal amortisasi, daftar invoice aging, atau proyeksi 13-minggu) dan divalidasi secara otomatis melalui dashboard operasional serta suite uji keuangan (`npm test`).
                  </div>
                )}

                {evalResult && (
                  <div className="space-y-2 rounded-lg border border-[#DCE3EC] bg-[#F8FAFC] p-4 dark:border-[#293544] dark:bg-[#0B0F14]">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#0F172A] dark:text-[#F4F7FB]">
                        Hasil Kalkulasi Presisi (Decimal.js)
                      </span>
                      <span
                        className={`font-semibold ${
                          evalResult.validationStatus === 'PASSED'
                            ? 'text-emerald-700 dark:text-[#35C78A]'
                            : evalResult.validationStatus === 'VARIANCE'
                              ? 'text-amber-700 dark:text-[#F4C95D]'
                              : evalResult.validationStatus === 'EDGE_GUARD'
                                ? 'text-rose-700 dark:text-[#F06470]'
                                : 'text-[#0E7490] dark:text-[#28C7D9]'
                        }`}
                      >
                        {evalResult.validationStatus}
                      </span>
                    </div>
                    <div className="font-mono text-2xl font-semibold tabular-nums text-[#0F172A] dark:text-[#F4F7FB]">
                      {formatFormulaValue(evalResult.outputDecimal, evalResult.outputUnit, currency)}
                    </div>
                    <div className="font-mono text-[11px] tabular-nums text-[#526074] dark:text-[#8C9AB0]">
                      Exact raw decimal: {evalResult.outputDecimal}
                      {evalResult.expectedDecimal !== null && ` · Expected: ${evalResult.expectedDecimal} · Variance: ${evalResult.varianceDecimal}`}
                    </div>
                    {evalResult.guardMessage && (
                      <div className="text-xs text-amber-800 dark:text-[#F4C95D]">{evalResult.guardMessage}</div>
                    )}
                    {Object.keys(evalResult.secondaryOutputs).length > 0 && (
                      <div className="grid grid-cols-2 gap-2 border-t border-[#DCE3EC] pt-2.5 text-xs dark:border-[#293544] sm:grid-cols-3">
                        {Object.entries(evalResult.secondaryOutputs).map(([k, v]) => (
                          <div key={k}>
                            <div className="text-[11px] text-[#526074] dark:text-[#8C9AB0]">{k}</div>
                            <div className="font-mono font-medium tabular-nums text-[#0F172A] dark:text-[#F4F7FB]">{v}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Recent Formula Evidence Runs */}
            <div className="overflow-x-auto rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]">
              <div className="border-b border-[#EDF1F7] px-4 py-3 text-xs font-semibold text-[#0F172A] dark:border-[#243040] dark:text-[#F4F7FB]">
                Riwayat Bukti Pengujian Formula ({recentRuns.length})
              </div>
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#DCE3EC] bg-[#F8FAFC] text-[11px] text-[#526074] dark:border-[#293544] dark:bg-[#0B0F14] dark:text-[#8C9AB0]">
                    <th className="px-4 py-2">Formula</th>
                    <th className="px-4 py-2 text-right">Output</th>
                    <th className="px-4 py-2 text-right">Varians</th>
                    <th className="px-4 py-2">Status</th>
                    <th className="px-4 py-2">Pemeriksa</th>
                    <th className="px-4 py-2">Waktu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF1F7] dark:divide-[#243040]">
                  {recentRuns.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-[#526074] dark:text-[#8C9AB0]">
                        Belum ada riwayat eksekusi formula tersimpan.
                      </td>
                    </tr>
                  ) : (
                    recentRuns.map((r) => (
                      <tr key={r.id}>
                        <td className="px-4 py-2 font-mono text-[11px] text-[#0F172A] dark:text-[#F4F7FB]">
                          {r.formula_id} <span className="text-[#526074] dark:text-[#8C9AB0]">v{r.formula_version}</span>
                        </td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums text-[#0F172A] dark:text-[#F4F7FB]">
                          {r.output_decimal}
                        </td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums text-[#526074] dark:text-[#8C9AB0]">
                          {r.variance_decimal ?? '—'}
                        </td>
                        <td className="px-4 py-2 font-medium">{r.validation_status}</td>
                        <td className="px-4 py-2 text-[#475569] dark:text-[#A6B1BF]">{r.actor_email}</td>
                        <td className="px-4 py-2 font-mono text-[11px] tabular-nums text-[#526074] dark:text-[#8C9AB0]">
                          {fmtDateId(r.created_at)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CASH POOLING OPTIMIZER */}
      {tab === 'cash-pooling' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-300/70 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-[#F4C95D]">
            {poolData?.disclaimer ??
              'Simulasi penasihat cash pooling — tidak mengeksekusi transfer bank otomatis. Wajib melalui persetujuan legal, pajak, transfer pricing, dan covenant.'}
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27] lg:flex-row lg:items-end lg:justify-between">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#475569] dark:text-[#A6B1BF]">
                  Cadangan Buffer Tambahan di Atas Saldo Minimum (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={5}
                  value={safetyBufferPct}
                  onChange={(e) => setSafetyBufferPct(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                  className="w-32 rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 font-mono text-xs tabular-nums text-[#0F172A] dark:border-[#293544] dark:bg-[#0B0F14] dark:text-[#F4F7FB]"
                />
              </div>
              <div className="min-w-[240px]">
                <label className="mb-1 block text-xs font-medium text-[#475569] dark:text-[#A6B1BF]">
                  Catatan Kepatuhan / Transfer Pricing
                </label>
                <input
                  type="text"
                  value={poolNote}
                  onChange={(e) => setPoolNote(e.target.value)}
                  placeholder="Ref perjanjian cash pool & bunga afiliasi..."
                  className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-xs text-[#0F172A] dark:border-[#293544] dark:bg-[#0B0F14] dark:text-[#F4F7FB]"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleSavePoolSim()}
              disabled={poolSaveBusy || poolLoading}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0F4C81] px-4 py-2 text-xs font-medium text-white hover:bg-[#0B3B66] disabled:opacity-60 dark:bg-[#28C7D9] dark:text-[#0B0F14]"
            >
              <Plus className="h-3.5 w-3.5" />
              {poolSaveBusy ? 'Menyimpan...' : 'Simpan Proposal Simulasi'}
            </button>
          </div>

          {poolData && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
                  <div className="text-xs text-[#526074] dark:text-[#8C9AB0]">Total Surplus Entitas</div>
                  <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-emerald-700 dark:text-[#35C78A]">
                    {formatCurrencyDisplay(poolData.summary.totalSurplusDecimal, poolData.reportingCurrency)}
                  </div>
                  <div className="mt-0.5 text-xs text-[#526074] dark:text-[#8C9AB0]">
                    {poolData.summary.surplusEntities} entitas surplus · Kas idle {formatCurrencyDisplay(poolData.summary.totalIdleCashDecimal, poolData.reportingCurrency)}
                  </div>
                </div>
                <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
                  <div className="text-xs text-[#526074] dark:text-[#8C9AB0]">Total Defisit Buffer</div>
                  <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-rose-700 dark:text-[#F06470]">
                    {formatCurrencyDisplay(poolData.summary.totalDeficitDecimal, poolData.reportingCurrency)}
                  </div>
                  <div className="mt-0.5 text-xs text-[#526074] dark:text-[#8C9AB0]">
                    {poolData.summary.deficitEntities} entitas butuh likuiditas
                  </div>
                </div>
                <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
                  <div className="text-xs text-[#526074] dark:text-[#8C9AB0]">Usulan Transfer Intercompany</div>
                  <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#0F172A] dark:text-[#F4F7FB]">
                    {formatCurrencyDisplay(poolData.summary.proposedTransferTotalDecimal, poolData.reportingCurrency)}
                  </div>
                  <div className="mt-0.5 text-xs text-[#526074] dark:text-[#8C9AB0]">
                    {poolData.summary.transferCount} rekomendasi sweep
                  </div>
                </div>
                <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
                  <div className="text-xs text-[#526074] dark:text-[#8C9AB0]">Gap Belum Tertutup</div>
                  <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#0F172A] dark:text-[#F4F7FB]">
                    {formatCurrencyDisplay(poolData.summary.unfundedGapDecimal, poolData.reportingCurrency)}
                  </div>
                  <div className="mt-0.5 text-xs text-[#526074] dark:text-[#8C9AB0]">
                    Butuh fasilitas kredit eksternal jika &gt; Rp0
                  </div>
                </div>
              </div>

              {/* Per-entity positions */}
              <div className="overflow-x-auto rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]">
                <div className="border-b border-[#EDF1F7] px-4 py-3 text-xs font-semibold text-[#0F172A] dark:border-[#243040] dark:text-[#F4F7FB]">
                  Posisi Likuiditas per Entitas ({poolData.entities.length})
                </div>
                <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] bg-[#F8FAFC] text-[11px] text-[#526074] dark:border-[#293544] dark:bg-[#0B0F14] dark:text-[#8C9AB0]">
                      <th className="px-4 py-2.5">Entitas</th>
                      <th className="px-4 py-2.5 text-right">Kas Tersedia</th>
                      <th className="px-4 py-2.5 text-right">Buffer Efektif (+{poolData.safetyBufferPct}%)</th>
                      <th className="px-4 py-2.5 text-right">Surplus / (Defisit)</th>
                      <th className="px-4 py-2.5 text-right">Indikasi Kas Idle</th>
                      <th className="px-4 py-2.5">Klasifikasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF1F7] dark:divide-[#243040]">
                    {poolData.entities.map((ent) => (
                      <tr key={ent.companyId}>
                        <td className="px-4 py-2.5 font-medium text-[#0F172A] dark:text-[#F4F7FB]">
                          {ent.companyName}{' '}
                          <span className="font-mono text-[11px] font-normal text-[#526074] dark:text-[#8C9AB0]">
                            · {ent.companyCode} ({ent.accountCount} rek)
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {formatCurrencyDisplay(ent.availableCashDecimal, poolData.reportingCurrency)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#526074] dark:text-[#8C9AB0]">
                          {formatCurrencyDisplay(ent.effectiveBufferDecimal, poolData.reportingCurrency)}
                        </td>
                        <td
                          className={`px-4 py-2.5 text-right font-mono font-semibold tabular-nums ${
                            ent.classification === 'DEFICIT'
                              ? 'text-rose-700 dark:text-[#F06470]'
                              : ent.classification === 'SURPLUS'
                                ? 'text-emerald-700 dark:text-[#35C78A]'
                                : ''
                          }`}
                        >
                          {formatCurrencyDisplay(ent.netPositionDecimal, poolData.reportingCurrency)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {formatCurrencyDisplay(ent.idleCashDecimal, poolData.reportingCurrency)}
                        </td>
                        <td className="px-4 py-2.5 font-medium">{ent.classification}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Proposed Transfers */}
              <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
                <h3 className="text-xs font-semibold text-[#0F172A] dark:text-[#F4F7FB]">
                  Rekomendasi Transfer Intercompany ({poolData.proposedTransfers.length})
                </h3>
                {poolData.proposedTransfers.length === 0 ? (
                  <p className="mt-2 text-xs text-[#526074] dark:text-[#8C9AB0]">
                    Tidak ada transfer sweep yang dibutuhkan saat ini (seluruh entitas memenuhi buffer minimum atau belum ada entitas surplus/defisit berpasangan).
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-[#EDF1F7] dark:divide-[#243040]">
                    {poolData.proposedTransfers.map((tr) => (
                      <div key={tr.sequence} className="space-y-1.5 py-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 font-semibold text-[#0F172A] dark:text-[#F4F7FB]">
                            <span className="font-mono text-[#526074] dark:text-[#8C9AB0]">#{tr.sequence}</span>
                            <span>{tr.fromCompanyName}</span>
                            <ArrowRight className="h-3.5 w-3.5 text-[#0E7490] dark:text-[#28C7D9]" />
                            <span>{tr.toCompanyName}</span>
                          </div>
                          <div className="font-mono text-sm font-semibold tabular-nums text-[#0F4C81] dark:text-[#28C7D9]">
                            {tr.amountFormatted}
                          </div>
                        </div>
                        <div className="text-[11px] text-[#526074] dark:text-[#8C9AB0]">
                          Persetujuan wajib: {tr.approvalRequired} · Checklist: {tr.constraintsChecklist.join(' · ')}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: FINANCIAL DIGITAL TWIN */}
      {tab === 'digital-twin' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
            <div className="flex items-center gap-2 text-xs font-medium text-[#475569] dark:text-[#A6B1BF]">
              <Sliders className="h-4 w-4 text-[#0E7490] dark:text-[#28C7D9]" />
              <span>Preset Skenario Cepat (SIMULATION):</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'base', label: 'Baseline (0%)' },
                  { id: 'optimistic', label: 'Optimis (+12% Rev)' },
                  { id: 'stress', label: 'Stress Makro (-18% Rev, +250 bps)' },
                  { id: 'wc', label: 'Optimasi Modal Kerja (-10 DSO / +10 DPO)' },
                ] as const
              ).map((pr) => (
                <button
                  key={pr.id}
                  type="button"
                  onClick={() => applyTwinPreset(pr.id)}
                  className="shrink-0 whitespace-nowrap rounded-lg border border-[#DCE3EC] bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:border-[#0F4C81] dark:border-[#293544] dark:bg-[#0B0F14] dark:text-[#F4F7FB] dark:hover:border-[#28C7D9]"
                >
                  {pr.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Levers */}
            <div className="space-y-3 rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27] lg:col-span-4">
              <h2 className="text-xs font-semibold text-[#0F172A] dark:text-[#F4F7FB]">
                9 Tuas Asumsi Digital Twin
              </h2>
              {(
                [
                  { key: 'revenueShockPct', label: 'Perubahan Pendapatan (%)', min: -50, max: 60, step: 1 },
                  { key: 'cogsShockPct', label: 'Perubahan HPP / COGS (%)', min: -40, max: 60, step: 1 },
                  { key: 'opexShockPct', label: 'Perubahan Opex (%)', min: -40, max: 60, step: 1 },
                  { key: 'dsoDeltaDays', label: 'Delta DSO (Hari)', min: -30, max: 60, step: 1 },
                  { key: 'dioDeltaDays', label: 'Delta DIO (Hari)', min: -30, max: 60, step: 1 },
                  { key: 'dpoDeltaDays', label: 'Delta DPO (Hari)', min: -30, max: 60, step: 1 },
                  { key: 'interestRateShockBps', label: 'Shock Suku Bunga (bps)', min: -300, max: 600, step: 25 },
                  { key: 'fxShockPct', label: 'Shock Kurs FX (%)', min: -30, max: 40, step: 1 },
                  { key: 'capexDeltaPct', label: 'Perubahan Capex (%)', min: -60, max: 100, step: 5 },
                ] as const
              ).map((lv) => (
                <div key={lv.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#475569] dark:text-[#A6B1BF]">{lv.label}</span>
                    <span className="font-mono font-semibold tabular-nums text-[#0F172A] dark:text-[#F4F7FB]">
                      {twinShocks[lv.key] > 0 ? `+${twinShocks[lv.key]}` : twinShocks[lv.key]}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={lv.min}
                    max={lv.max}
                    step={lv.step}
                    value={twinShocks[lv.key]}
                    onChange={(e) => setTwinShocks((p) => ({ ...p, [lv.key]: Number(e.target.value) }))}
                    className="w-full accent-[#0F4C81] dark:accent-[#28C7D9]"
                  />
                </div>
              ))}
              <button
                type="button"
                disabled={twinBusy}
                onClick={() => void runDigitalTwin(twinShocks)}
                className="w-full rounded-lg bg-[#0F4C81] py-2 text-xs font-medium text-white hover:bg-[#0B3B66] disabled:opacity-60 dark:bg-[#28C7D9] dark:text-[#0B0F14]"
              >
                {twinBusy ? 'Menghitung...' : 'Jalankan Simulasi Digital Twin'}
              </button>
            </div>

            {/* Chain Output + Covenants */}
            <div className="space-y-4 lg:col-span-8">
              {twinData && (
                <>
                  <div className="rounded-xl border border-sky-300/70 bg-sky-50/70 px-4 py-2.5 text-xs text-sky-900 dark:border-sky-800/60 dark:bg-sky-950/30 dark:text-sky-200">
                    <strong>{twinData.dataTag}:</strong> {twinData.disclaimer} ({twinData.baselineSource})
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EDF1F7] px-4 py-3 text-xs dark:border-[#243040]">
                      <span className="font-semibold text-[#0F172A] dark:text-[#F4F7FB]">
                        Rantai Transmisi: Revenue → EBITDA → Modal Kerja → OCF → FCF → Ending Cash
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-[#526074] dark:text-[#8C9AB0]">
                        CCC: {twinData.baseline.cccDays}h → {twinData.simulated.cccDays}h · Bunga: {twinData.simulated.effectiveInterestRatePct}%
                      </span>
                    </div>
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#DCE3EC] bg-[#F8FAFC] text-[11px] text-[#526074] dark:border-[#293544] dark:bg-[#0B0F14] dark:text-[#8C9AB0]">
                          <th className="px-4 py-2.5">Tahap Rantai Keuangan</th>
                          <th className="px-4 py-2.5 text-right">Baseline</th>
                          <th className="px-4 py-2.5 text-right">Simulasi</th>
                          <th className="px-4 py-2.5 text-right">Dampak (Delta)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EDF1F7] dark:divide-[#243040]">
                        {twinData.chainNodes.map((n) => {
                          const neg = Number(n.deltaDecimal) < 0;
                          const pos = Number(n.deltaDecimal) > 0;
                          return (
                            <tr key={n.step}>
                              <td className="px-4 py-2.5 font-medium text-[#0F172A] dark:text-[#F4F7FB]">{n.step}</td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#475569] dark:text-[#A6B1BF]">
                                {formatCurrencyDisplay(n.baseline, twinData.reportingCurrency)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-[#0F172A] dark:text-[#F4F7FB]">
                                {formatCurrencyDisplay(n.simulated, twinData.reportingCurrency)}
                              </td>
                              <td
                                className={`px-4 py-2.5 text-right font-mono font-semibold tabular-nums ${
                                  neg
                                    ? 'text-rose-700 dark:text-[#F06470]'
                                    : pos
                                      ? 'text-emerald-700 dark:text-[#35C78A]'
                                      : 'text-[#526074] dark:text-[#8C9AB0]'
                                }`}
                              >
                                {pos ? '+' : ''}
                                {formatCurrencyDisplay(n.deltaDecimal, twinData.reportingCurrency)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {twinData.covenantChecks.map((cov) => (
                      <div key={cov.metric} className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#0F172A] dark:text-[#F4F7FB]">{cov.metric}</span>
                          <span
                            className={`font-semibold ${
                              cov.status === 'COMPLIANT'
                                ? 'text-emerald-700 dark:text-[#35C78A]'
                                : cov.status === 'WARNING'
                                  ? 'text-amber-700 dark:text-[#F4C95D]'
                                  : 'text-rose-700 dark:text-[#F06470]'
                            }`}
                          >
                            {cov.status}
                          </span>
                        </div>
                        <div className="mt-2 font-mono text-xl font-semibold tabular-nums text-[#0F172A] dark:text-[#F4F7FB]">
                          {cov.simulatedValue}
                        </div>
                        <div className="mt-1 font-mono text-[11px] tabular-nums text-[#526074] dark:text-[#8C9AB0]">
                          Baseline {cov.baselineValue} · Batas {cov.threshold}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: EXECUTIVE DECISION CENTER (PART 14.3 + PART 20) */}
      {tab === 'decisions' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
            <div className="text-xs text-[#475569] dark:text-[#A6B1BF]">
              Prioritisasi tertimbang: <strong>Impact 25% · Risk 20% · Value 20% · Security 15% · Feasibility 10% · Cost 10%</strong> · Persetujuan menerapkan Segregation of Duties.
            </div>
            <button
              type="button"
              onClick={() => setShowNewDec((v) => !v)}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0F4C81] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0B3B66] dark:bg-[#28C7D9] dark:text-[#0B0F14]"
            >
              <Plus className="h-3.5 w-3.5" />
              Buat Memo Keputusan
            </button>
          </div>

          {showNewDec && (
            <form
              onSubmit={handleCreateDecision}
              className="space-y-3 rounded-xl border border-[#0F4C81]/40 bg-white p-5 dark:border-[#28C7D9]/40 dark:bg-[#151D27]"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F4F7FB]">
                  Memo Keputusan Eksekutif Baru · Skor Preview: <span className="font-mono">{previewWeightedScore.score} ({previewWeightedScore.prio})</span>
                </h3>
                <button type="button" aria-label="Tutup form" onClick={() => setShowNewDec(false)}>
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div className="md:col-span-2">
                  <label className="mb-1 block text-xs font-medium">Judul Keputusan *</label>
                  <input
                    required
                    minLength={3}
                    value={newDec.title}
                    onChange={(e) => setNewDec((p) => ({ ...p, title: e.target.value }))}
                    placeholder="Contoh: Refinancing Term Loan USD sebelum kenaikan suku bunga"
                    className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-xs dark:border-[#293544] dark:bg-[#0B0F14]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Kategori</label>
                  <select
                    value={newDec.category}
                    onChange={(e) => setNewDec((p) => ({ ...p, category: e.target.value }))}
                    className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-xs dark:border-[#293544] dark:bg-[#0B0F14]"
                  >
                    {['LIQUIDITY', 'CAPITAL_ALLOCATION', 'DEBT_COVENANT', 'WORKING_CAPITAL', 'FX_RISK', 'CASH_POOLING', 'COST_OPTIMIZATION', 'GOVERNANCE'].map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Entitas</label>
                  <select
                    value={newDec.companyId}
                    onChange={(e) => setNewDec((p) => ({ ...p, companyId: e.target.value }))}
                    className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-xs dark:border-[#293544] dark:bg-[#0B0F14]"
                  >
                    <option value="">Grup / Lintas Entitas</option>
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Eksposur Keuangan ({currency})</label>
                  <input
                    type="text"
                    value={newDec.financialExposureDecimal}
                    onChange={(e) => setNewDec((p) => ({ ...p, financialExposureDecimal: e.target.value }))}
                    className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 font-mono text-xs tabular-nums dark:border-[#293544] dark:bg-[#0B0F14]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Target Keputusan</label>
                  <input
                    type="date"
                    value={newDec.targetDate}
                    onChange={(e) => setNewDec((p) => ({ ...p, targetDate: e.target.value }))}
                    className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-xs dark:border-[#293544] dark:bg-[#0B0F14]"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="mb-1 block text-xs font-medium">Pernyataan Masalah *</label>
                  <textarea
                    required
                    minLength={5}
                    rows={2}
                    value={newDec.problemStatement}
                    onChange={(e) => setNewDec((p) => ({ ...p, problemStatement: e.target.value }))}
                    className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-xs dark:border-[#293544] dark:bg-[#0B0F14]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Akar Masalah</label>
                  <textarea rows={2} value={newDec.rootCauseAnalysis} onChange={(e) => setNewDec((p) => ({ ...p, rootCauseAnalysis: e.target.value }))} className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-xs dark:border-[#293544] dark:bg-[#0B0F14]" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Alternatif &amp; Opsi</label>
                  <textarea rows={2} value={newDec.alternativesSummary} onChange={(e) => setNewDec((p) => ({ ...p, alternativesSummary: e.target.value }))} className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-xs dark:border-[#293544] dark:bg-[#0B0F14]" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Rekomendasi Manajemen</label>
                  <textarea rows={2} value={newDec.recommendation} onChange={(e) => setNewDec((p) => ({ ...p, recommendation: e.target.value }))} className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-xs dark:border-[#293544] dark:bg-[#0B0F14]" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 border-t border-[#EDF1F7] pt-3 text-xs dark:border-[#243040] sm:grid-cols-6">
                {(
                  [
                    ['businessImpact', 'Impact 25%'],
                    ['riskReduction', 'Risk 20%'],
                    ['userValue', 'Value 20%'],
                    ['securityGovernance', 'Security 15%'],
                    ['technicalFeasibility', 'Feasib 10%'],
                    ['costEfficiency', 'Cost 10%'],
                  ] as const
                ).map(([k, lbl]) => (
                  <div key={k}>
                    <label className="mb-1 block text-[11px] text-[#526074] dark:text-[#8C9AB0]">{lbl}</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={newDec[k]}
                      onChange={(e) => setNewDec((p) => ({ ...p, [k]: Math.max(0, Math.min(100, Number(e.target.value) || 0)) }))}
                      className="w-full rounded border border-[#DCE3EC] bg-[#F8FAFC] px-2 py-1 font-mono text-xs tabular-nums dark:border-[#293544] dark:bg-[#0B0F14]"
                    />
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowNewDec(false)} className="rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs dark:border-[#293544]">
                  Batal
                </button>
                <button type="submit" disabled={newDecBusy} className="rounded-lg bg-[#0F4C81] px-4 py-1.5 text-xs font-medium text-white dark:bg-[#28C7D9] dark:text-[#0B0F14]">
                  {newDecBusy ? 'Menyimpan...' : 'Simpan Memo'}
                </button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]">
            <table className="w-full min-w-[820px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#DCE3EC] bg-[#F8FAFC] text-[11px] text-[#526074] dark:border-[#293544] dark:bg-[#0B0F14] dark:text-[#8C9AB0]">
                  <th className="px-4 py-2.5">Kode</th>
                  <th className="px-4 py-2.5">Judul &amp; Kategori</th>
                  <th className="px-4 py-2.5">Prioritas · Skor</th>
                  <th className="px-4 py-2.5 text-right">Eksposur</th>
                  <th className="px-4 py-2.5">Owner</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF1F7] dark:divide-[#243040]">
                {decLoading ? (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-[#526074] dark:text-[#8C9AB0]">Memuat memo keputusan...</td></tr>
                ) : decisions.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-[#526074] dark:text-[#8C9AB0]">Belum ada memo keputusan eksekutif. Klik Buat Memo Keputusan untuk memulai.</td></tr>
                ) : (
                  decisions.map((row) => (
                    <tr key={row.id} onClick={() => void openDecisionDrawer(row)} className="cursor-pointer hover:bg-[#F8FAFC] dark:hover:bg-[#1B2633]">
                      <td className="px-4 py-2.5 font-mono text-[11px]">{row.decision_code}</td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-[#0F172A] dark:text-[#F4F7FB]">{row.title}</div>
                        <div className="text-[11px] text-[#526074] dark:text-[#8C9AB0]">{row.category} · {row.company_name}</div>
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums font-semibold">{row.priority} · {row.weighted_score}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {formatCurrencyDisplay(row.financial_exposure_decimal, row.currency_code)}
                      </td>
                      <td className="px-4 py-2.5 text-[#475569] dark:text-[#A6B1BF]">{row.owner_name}</td>
                      <td className="px-4 py-2.5 font-medium">{row.status}</td>
                      <td className="px-4 py-2.5 text-right">
                        <button type="button" onClick={(e) => { e.stopPropagation(); void openDecisionDrawer(row); }} className="font-medium text-[#0F4C81] hover:underline dark:text-[#28C7D9]">
                          Tinjau
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: AUTOMATED SCHEMA PARITY CHECKER (PART 4.3) */}
      {tab === 'schema-parity' && (
        <div className="space-y-4">
          {parityLoading && !parityData ? (
            <div className="rounded-xl border border-[#DCE3EC] bg-white p-8 text-center text-xs text-[#526074] dark:border-[#293544] dark:bg-[#151D27] dark:text-[#8C9AB0]">
              Memindai file migrasi SQLite dan Supabase PostgreSQL...
            </div>
          ) : parityData ? (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
                  <div className="text-xs text-[#526074] dark:text-[#8C9AB0]">SQLite Runtime</div>
                  <div className="mt-1 font-mono text-lg font-semibold tabular-nums">{parityData.sqlite.uniqueTableCount} tabel</div>
                  <div className="text-xs text-[#526074] dark:text-[#8C9AB0]">
                    {parityData.sqlite.migrationCount} migrasi · {parityData.sqlite.indexCount} indeks · {parityData.sqlite.triggerCount} trigger
                  </div>
                </div>
                <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
                  <div className="text-xs text-[#526074] dark:text-[#8C9AB0]">Supabase PostgreSQL</div>
                  <div className="mt-1 font-mono text-lg font-semibold tabular-nums">{parityData.postgres.uniqueTableCount} tabel</div>
                  <div className="text-xs text-[#526074] dark:text-[#8C9AB0]">
                    {parityData.postgres.migrationCount} migrasi · {parityData.postgres.rlsPolicyCount} policy RLS
                  </div>
                </div>
                <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
                  <div className="text-xs text-[#526074] dark:text-[#8C9AB0]">Paritas Inti &amp; RLS</div>
                  <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-emerald-700 dark:text-[#35C78A]">
                    {parityData.parity.coreParityPct}% · RLS {parityData.postgres.rlsCoveragePct}%
                  </div>
                  <div className="text-xs text-[#526074] dark:text-[#8C9AB0]">
                    {parityData.parity.sharedTableCount} tabel bersama · {parityData.parity.unexplainedGapCount} gap tak terjelaskan
                  </div>
                </div>
                <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
                  <div className="text-xs text-[#526074] dark:text-[#8C9AB0]">Status Urutan Migrasi</div>
                  <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-emerald-700 dark:text-[#35C78A]">
                    <CheckCircle2 className="h-4 w-4" />
                    {parityData.sqlite.sequenceGaps.length === 0 && parityData.postgres.sequenceGaps.length === 0 ? 'Kontinu (0 gap)' : 'Ada gap'}
                  </div>
                  <div className="truncate font-mono text-[11px] text-[#526074] dark:text-[#8C9AB0]">
                    {parityData.postgres.latestMigration}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]">
                <div className="border-b border-[#EDF1F7] px-4 py-3 text-xs font-semibold dark:border-[#243040]">
                  Klasifikasi Perbedaan Tabel SQLite ↔ PostgreSQL ({parityData.parity.differences.length})
                </div>
                <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] bg-[#F8FAFC] text-[11px] text-[#526074] dark:border-[#293544] dark:bg-[#0B0F14] dark:text-[#8C9AB0]">
                      <th className="px-4 py-2">Tabel</th>
                      <th className="px-4 py-2">Track</th>
                      <th className="px-4 py-2">Klasifikasi</th>
                      <th className="px-4 py-2">File Sumber</th>
                      <th className="px-4 py-2">Justifikasi Arsitektur</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF1F7] dark:divide-[#243040]">
                    {parityData.parity.differences.map((diff) => (
                      <tr key={`${diff.presentIn}-${diff.tableName}`}>
                        <td className="px-4 py-2 font-mono font-medium">{diff.tableName}</td>
                        <td className="px-4 py-2 text-[11px]">{diff.presentIn}</td>
                        <td
                          className={`px-4 py-2 text-[11px] font-semibold ${
                            diff.classification === 'PARITY_GAP'
                              ? 'text-rose-700 dark:text-[#F06470]'
                              : diff.classification === 'INTENTIONAL_PLATFORM_DIFF'
                                ? 'text-emerald-700 dark:text-[#35C78A]'
                                : 'text-[#475569] dark:text-[#A6B1BF]'
                          }`}
                        >
                          {diff.classification}
                        </td>
                        <td className="px-4 py-2 font-mono text-[11px] text-[#526074] dark:text-[#8C9AB0]">{diff.sourceFile}</td>
                        <td className="px-4 py-2 text-[#475569] dark:text-[#A6B1BF]">{diff.rationale}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
        </div>
      )}

      {/* TAB 6: INTEGRATION OPERATIONS CENTER (PART 13.3) */}
      {tab === 'connectors' && (
        <div className="space-y-4">
          {connData && (
            <div className="rounded-xl border border-[#DCE3EC] bg-[#F8FAFC] px-4 py-3 text-xs text-[#475569] dark:border-[#293544] dark:bg-[#111821] dark:text-[#A6B1BF]">
              {connData.honestyNotice}
            </div>
          )}
          <div className="overflow-x-auto rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]">
            <table className="w-full min-w-[820px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#DCE3EC] bg-[#F8FAFC] text-[11px] text-[#526074] dark:border-[#293544] dark:bg-[#0B0F14] dark:text-[#8C9AB0]">
                  <th className="px-4 py-2.5">Konektor</th>
                  <th className="px-4 py-2.5">Kategori</th>
                  <th className="px-4 py-2.5">Status Aktual</th>
                  <th className="px-4 py-2.5">Kredensial</th>
                  <th className="px-4 py-2.5">Sinkronisasi Terakhir</th>
                  <th className="px-4 py-2.5">Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF1F7] dark:divide-[#243040]">
                {connLoading ? (
                  <tr><td colSpan={6} className="px-4 py-8 text-center text-[#526074] dark:text-[#8C9AB0]">Memuat konektor...</td></tr>
                ) : (
                  (connData?.connectors ?? []).map((c) => (
                    <tr key={c.code}>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-[#0F172A] dark:text-[#F4F7FB]">{c.name}</div>
                        <div className="font-mono text-[11px] text-[#526074] dark:text-[#8C9AB0]">{c.mode}</div>
                      </td>
                      <td className="px-4 py-2.5 text-[#475569] dark:text-[#A6B1BF]">{c.category}</td>
                      <td
                        className={`px-4 py-2.5 font-semibold ${
                          c.status === 'CONNECTED'
                            ? 'text-emerald-700 dark:text-[#35C78A]'
                            : c.status === 'CREDENTIAL_GATED'
                              ? 'text-amber-700 dark:text-[#F4C95D]'
                              : 'text-[#0E7490] dark:text-[#28C7D9]'
                        }`}
                      >
                        {c.status}
                      </td>
                      <td className="px-4 py-2.5 text-[#475569] dark:text-[#A6B1BF]">{c.credentialState}</td>
                      <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums text-[#526074] dark:text-[#8C9AB0]">
                        {fmtDateId(c.lastSuccessAt)}
                      </td>
                      <td className="px-4 py-2.5 text-[#475569] dark:text-[#A6B1BF]">{c.note}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* EXECUTIVE DECISION DRAWER */}
      {activeDec && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/50"
          role="dialog"
          aria-modal="true"
          aria-label={`Detail keputusan ${activeDec.decision_code}`}
          onClick={() => setActiveDec(null)}
        >
          <div
            className="flex h-full w-full max-w-xl flex-col overflow-y-auto border-l border-[#DCE3EC] bg-white p-6 dark:border-[#293544] dark:bg-[#151D27]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#EDF1F7] pb-4 dark:border-[#243040]">
              <div>
                <div className="font-mono text-xs text-[#526074] dark:text-[#8C9AB0]">
                  {activeDec.decision_code} · {activeDec.priority} ({activeDec.weighted_score}) · {activeDec.status}
                </div>
                <h2 className="mt-1 text-base font-semibold text-[#0F172A] dark:text-[#F4F7FB]">{activeDec.title}</h2>
                <div className="mt-0.5 text-xs text-[#475569] dark:text-[#A6B1BF]">
                  Eksposur: <span className="font-mono font-semibold tabular-nums">{formatCurrencyDisplay(activeDec.financial_exposure_decimal, activeDec.currency_code)}</span>
                </div>
              </div>
              <button type="button" aria-label="Tutup panel" onClick={() => setActiveDec(null)} className="p-1">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-2 rounded-lg border border-[#DCE3EC] bg-[#F8FAFC] p-3.5 text-xs dark:border-[#293544] dark:bg-[#0B0F14]">
              <div><strong>Masalah:</strong> {activeDec.problem_statement}</div>
              {activeDec.root_cause_analysis && <div><strong>Akar Masalah:</strong> {activeDec.root_cause_analysis}</div>}
              {activeDec.alternatives_summary && <div><strong>Alternatif:</strong> {activeDec.alternatives_summary}</div>}
              {activeDec.recommendation && <div><strong>Rekomendasi:</strong> {activeDec.recommendation}</div>}
            </div>

            {(allowedTransitions[activeDec.status] ?? []).length > 0 && (
              <form onSubmit={handleDecisionTransition} className="mt-5 space-y-3 border-b border-[#EDF1F7] pb-5 dark:border-[#243040]">
                <h3 className="text-xs font-semibold">Transisi Status Keputusan</h3>
                <select
                  value={decToStatus}
                  onChange={(e) => setDecToStatus(e.target.value)}
                  className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-xs dark:border-[#293544] dark:bg-[#0B0F14]"
                >
                  {(allowedTransitions[activeDec.status] ?? []).map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
                <textarea
                  required
                  minLength={2}
                  rows={2}
                  value={decTransNote}
                  onChange={(e) => setDecTransNote(e.target.value)}
                  placeholder="Catatan audit keputusan (append-only)..."
                  className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-xs dark:border-[#293544] dark:bg-[#0B0F14]"
                />
                {isDecSelfApproveBlocked && (
                  <div className="space-y-1.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-[#F4C95D]">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <ShieldCheck className="h-4 w-4" />
                      Segregation of Duties: Pembuat memo tidak boleh menyetujui sendiri
                    </div>
                    {isSuperAdmin && (
                      <input
                        type="text"
                        value={decSodOverride}
                        onChange={(e) => setDecSodOverride(e.target.value)}
                        placeholder="Alasan override darurat Super Admin (min. 10 karakter)..."
                        className="w-full rounded border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A] dark:border-amber-700 dark:bg-[#0B0F14] dark:text-[#F4F7FB]"
                      />
                    )}
                  </div>
                )}
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={decTransBusy || (isDecSelfApproveBlocked && (!isSuperAdmin || decSodOverride.trim().length < 10))}
                    className="rounded-lg bg-[#0F4C81] px-4 py-2 text-xs font-medium text-white disabled:opacity-50 dark:bg-[#28C7D9] dark:text-[#0B0F14]"
                  >
                    {decTransBusy ? 'Memproses...' : `Pindahkan ke ${decToStatus}`}
                  </button>
                </div>
              </form>
            )}

            <div className="mt-4 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#475569] dark:text-[#A6B1BF]">
                <History className="h-3.5 w-3.5" />
                Jejak Riwayat Permanen ({decEvents.length})
              </div>
              {decEvents.map((ev) => (
                <div key={ev.id} className="rounded-lg border border-[#DCE3EC] bg-[#F8FAFC] p-3 text-xs dark:border-[#293544] dark:bg-[#0B0F14]">
                  <div className="flex justify-between text-[11px]">
                    <span className="font-semibold">{ev.from_status ? `${ev.from_status} → ${ev.to_status}` : ev.to_status}</span>
                    <span className="font-mono tabular-nums text-[#526074] dark:text-[#8C9AB0]">{fmtDateId(ev.created_at)}</span>
                  </div>
                  <div className="text-[11px] text-[#526074] dark:text-[#8C9AB0]">{ev.actor_email}</div>
                  {ev.note && <p className="mt-1">{ev.note}</p>}
                  {ev.sod_override_reason && <div className="mt-1 text-[11px] text-amber-700 dark:text-[#F4C95D]">SoD Override: {ev.sod_override_reason}</div>}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
