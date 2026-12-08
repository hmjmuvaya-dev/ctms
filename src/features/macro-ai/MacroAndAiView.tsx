import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clipboard,
  ExternalLink,
  Globe,
  ListTodo,
  RefreshCw,
  Sliders,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Plus,
} from 'lucide-react';
import { apiFetch, ApiError } from '../../lib/apiClient';
import { formatCurrencyDisplay } from '../../lib/financial-engine/decimalUtils';
import {
  AiActionItem,
  Company,
  CurrencyCode,
  MacroIntelligenceItem,
  Phase3AiAnalysisLog,
} from '../../types/ctms';
import { EmptyState, StatusBadge } from '../../components/UiPrimitives';

interface AiStatusInfo {
  configured: boolean;
  model: string;
  promptVersion: string;
  userAgent: string;
}

interface MacroDashboardPayload {
  config: {
    weights: {
      exposure: number;
      probability: number;
      severity: number;
      urgency: number;
      duration: number;
      industryRelevance: number;
    };
    thresholds: {
      veryLow: number;
      low: number;
      moderate: number;
      high: number;
    };
    updatedAt: string;
  };
  sources: Array<Record<string, unknown>>;
  indicators: Array<Record<string, unknown>>;
  staleIndicatorCount?: number;
  revisions?: Array<Record<string, unknown>>;
  newsCategories?: string[];
  items: Array<Record<string, unknown>>;
  news: Array<Record<string, unknown>>;
  exposures: Array<Record<string, unknown>>;
  assessments: Array<Record<string, unknown>>;
  syncLogs: Array<Record<string, unknown>>;
}

const SUGGESTED_PROMPTS: Array<{ label: string; type: string; question: string }> = [
  {
    label: 'Likuiditas & Runway',
    type: 'LIQUIDITY_RISK',
    question: 'Evaluasi kecukupan posisi kas tersedia, gap terhadap batas kas minimum operasional, dan estimasi runway kas saat ini.',
  },
  {
    label: 'Ringkasan Eksekutif',
    type: 'EXECUTIVE_SUMMARY',
    question: 'Berikan ringkasan eksekutif posisi likuiditas, arus kas operasi, kewajiban treasury, dan rekomendasi strategis periode ini.',
  },
  {
    label: 'Risiko Suku Bunga & FX',
    type: 'SCENARIO_COMPARISON',
    question: 'Jelaskan eksposur pinjaman mengambang serta mata uang asing terhadap potensi tekanan arus kas dan skenario stres.',
  },
  {
    label: 'Dampak Ekonomi Makro',
    type: 'MACRO_IMPACT',
    question: 'Analisis bagaimana indikator inflasi, pertumbuhan PDB, dan suku bunga terkini memengaruhi proyeksi kas dan margin entitas.',
  },
];

export const MacroAndAiView: React.FC<{
  token: string;
  tenantId: string;
  companies: Company[];
  selectedCompanyId: string | null;
  initialSubTab?: 'MACRO' | 'AI';
}> = ({ token, tenantId, companies, selectedCompanyId, initialSubTab = 'AI' }) => {
  const [subTab, setSubTab] = useState<'AI' | 'MACRO'>(initialSubTab);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const activeCompanyId = selectedCompanyId || companies[0]?.id || '';
  const activeCompany = companies.find((c) => c.id === activeCompanyId);
  const repCur: CurrencyCode = activeCompany?.baseCurrency || 'IDR';

  // AI Analyst state
  const [analysisType, setAnalysisType] = useState('EXECUTIVE_SUMMARY');
  const [question, setQuestion] = useState(SUGGESTED_PROMPTS[1].question);
  const [aiStatus, setAiStatus] = useState<AiStatusInfo | null>(null);
  const [aiHistory, setAiHistory] = useState<Phase3AiAnalysisLog[]>([]);
  const [actionItems, setActionItems] = useState<AiActionItem[]>([]);
  const [analyzingAi, setAnalyzingAi] = useState(false);
  const [actionDraftByAnalysis, setActionDraftByAnalysis] = useState<Record<string, string>>({});

  // Macro state
  const [macroDash, setMacroDash] = useState<MacroDashboardPayload | null>(null);
  const [macroItems, setMacroItems] = useState<MacroIntelligenceItem[]>([]);
  const [syncingMacro, setSyncingMacro] = useState(false);
  const [showMacroForm, setShowMacroForm] = useState(false);
  const [topicFilter, setTopicFilter] = useState<string>('ALL');

  // Manual macro item form
  const [source, setSource] = useState('Bank Indonesia');
  const [originalUrl, setOriginalUrl] = useState('https://www.bi.go.id');
  const [headline, setHeadline] = useState('');
  const [summary, setSummary] = useState('');
  const [topic, setTopic] = useState<MacroIntelligenceItem['topic']>('INTEREST_RATE');
  const [impactDirection, setImpactDirection] = useState<MacroIntelligenceItem['impactDirection']>('NEGATIVE');
  const [driver, setDriver] = useState('Biaya Bunga Pinjaman Mengambang');
  const [exposureBase, setExposureBase] = useState('42000000000');
  const [expScore, setExpScore] = useState(75);
  const [probScore, setProbScore] = useState(80);
  const [sevScore, setSevScore] = useState(65);

  // Company Exposure Editor
  const [expTopic, setExpTopic] = useState<'INFLATION' | 'INTEREST_RATE' | 'FX' | 'COMMODITY' | 'REGULATION' | 'MACRO_OUTLOOK'>('FX');
  const [expGross, setExpGross] = useState('25000000000.00');
  const [expHedgedPct, setExpHedgedPct] = useState('35.00');
  const [expSensPct, setExpSensPct] = useState('8.00');

  // Macro Scoring Config Editor
  const [wExp, setWExp] = useState(25);
  const [wProb, setWProb] = useState(20);
  const [wSev, setWSev] = useState(20);
  const [wUrg, setWUrg] = useState(10);
  const [wDur, setWDur] = useState(10);
  const [wInd, setWInd] = useState(15);

  // Frankfurter FX & Assessment Override states
  const [syncingFx, setSyncingFx] = useState(false);
  const [overrideId, setOverrideId] = useState<string | null>(null);
  const [overrideScore, setOverrideScore] = useState('72.0');
  const [overrideLevel, setOverrideLevel] = useState<'VERY_LOW' | 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL'>('HIGH');
  const [overrideReason, setOverrideReason] = useState('');

  const loadMacroAndAi = async () => {
    if (!tenantId) return;
    try {
      const dash = await apiFetch<MacroDashboardPayload>(
        `/api/macro/dashboard?tenantId=${tenantId}${selectedCompanyId ? `&companyId=${selectedCompanyId}` : ''}`,
        { token }
      );
      setMacroDash(dash);
      setWExp(dash.config.weights.exposure);
      setWProb(dash.config.weights.probability);
      setWSev(dash.config.weights.severity);
      setWUrg(dash.config.weights.urgency);
      setWDur(dash.config.weights.duration);
      setWInd(dash.config.weights.industryRelevance);

      setMacroItems(
        dash.items.map((r) => ({
          id: String(r.id),
          tenantId: String(r.tenant_id),
          companyId: r.company_id ? String(r.company_id) : null,
          source: String(r.source),
          originalUrl: String(r.original_url),
          publicationDate: String(r.publication_date),
          retrievalDate: String(r.retrieval_date),
          headline: String(r.headline),
          summary: String(r.summary),
          topic: String(r.topic) as MacroIntelligenceItem['topic'],
          industryRelevanceCode: String(r.industry_relevance_code),
          reliability: String(r.reliability) as MacroIntelligenceItem['reliability'],
          verificationStatus: String(r.verification_status) as MacroIntelligenceItem['verificationStatus'],
          exposureScore: Number(r.exposure_score),
          probabilityScore: Number(r.probability_score),
          severityScore: Number(r.severity_score),
          urgencyScore: Number(r.urgency_score),
          durationScore: Number(r.duration_score),
          industryRelevanceScore: Number(r.industry_relevance_score),
          impactScore: String(r.impact_score),
          impactDirection: String(r.impact_direction) as MacroIntelligenceItem['impactDirection'],
          affectedFinancialDriver: String(r.affected_financial_driver),
          exposureBaseDecimal: String(r.exposure_base_decimal),
          estimatedFinancialImpactDecimal: String(r.estimated_financial_impact_decimal),
          currencyCode: String(r.currency_code) as CurrencyCode,
          confidence: String(r.confidence) as MacroIntelligenceItem['confidence'],
          evidence: String(r.evidence),
          recommendedAction: String(r.recommended_action),
          createdAt: String(r.created_at),
        }))
      );
    } catch {
      // fallback silently if empty
    }

    if (activeCompanyId) {
      try {
        const aRes = await apiFetch<{
          status?: AiStatusInfo;
          actionItems?: Array<Record<string, unknown>>;
          history: Phase3AiAnalysisLog[];
        }>(`/api/ai/history?tenantId=${tenantId}&companyId=${activeCompanyId}`, { token });
        if (aRes.status) setAiStatus(aRes.status);
        setAiHistory(aRes.history);
        if (aRes.actionItems) {
          setActionItems(
            aRes.actionItems.map((it) => ({
              id: String(it.id),
              tenantId: String(it.tenant_id),
              companyId: String(it.company_id),
              analysisId: String(it.analysis_id),
              title: String(it.title),
              description: String(it.description),
              priority: String(it.priority) as AiActionItem['priority'],
              status: String(it.status) as AiActionItem['status'],
              dueDate: it.due_date ? String(it.due_date) : null,
              createdBy: String(it.created_by),
              createdAt: String(it.created_at),
            }))
          );
        }
      } catch {
        // ignore empty
      }
    }
  };

  useEffect(() => {
    void loadMacroAndAi();
  }, [tenantId, activeCompanyId]);

  const handleRunGemini = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeCompanyId) return;
    setError(null);
    setSuccess(null);
    setAnalyzingAi(true);
    try {
      await apiFetch('/api/ai/analyze', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: activeCompanyId,
          analysisType,
          question,
          reportingCurrency: repCur,
        },
      });
      setSuccess('Analisis Google Gemini tervalidasi skema berhasil dihasilkan dan diaudit.');
      await loadMacroAndAi();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menjalankan Google Gemini AI Financial Analyst.');
    } finally {
      setAnalyzingAi(false);
    }
  };

  const handleReviewAnalysis = async (id: string, reviewStatus: 'REVIEWED' | 'FLAGGED') => {
    setError(null);
    try {
      await apiFetch(`/api/ai/${id}/review`, {
        method: 'PATCH',
        token,
        body: { reviewStatus },
      });
      await loadMacroAndAi();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui status review AI.');
    }
  };

  const handleFeedbackAnalysis = async (id: string, feedback: 'HELPFUL' | 'NEEDS_REVISION') => {
    setError(null);
    try {
      await apiFetch(`/api/ai/${id}/feedback`, {
        method: 'POST',
        token,
        body: { feedback },
      });
      await loadMacroAndAi();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan feedback analisis AI.');
    }
  };

  const handleCreateActionItem = async (analysisId: string) => {
    const title = (actionDraftByAnalysis[analysisId] || '').trim();
    if (title.length < 3) return;
    setError(null);
    try {
      await apiFetch(`/api/ai/${analysisId}/action-items`, {
        method: 'POST',
        token,
        body: {
          title,
          description: `Tindak lanjut rekomendasi analisis AI (${analysisId.slice(0, 8)})`,
          priority: 'HIGH',
        },
      });
      setActionDraftByAnalysis((prev) => ({ ...prev, [analysisId]: '' }));
      setSuccess('Action item tindak lanjut AI berhasil dicatat.');
      await loadMacroAndAi();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menambahkan action item.');
    }
  };

  const handleCopySummary = (item: Phase3AiAnalysisLog) => {
    const text = `[${item.analysisType}] ${item.ringkasan}\n\nRekomendasi:\n- ${item.rekomendasi.join('\n- ')}`;
    void navigator.clipboard?.writeText(text);
    setSuccess('Ringkasan & rekomendasi disalin ke clipboard.');
  };

  const handleSyncWorldBank = async () => {
    setError(null);
    setSuccess(null);
    setSyncingMacro(true);
    try {
      const res = await apiFetch<{ syncedCount: number }>('/api/macro/sync-official', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: activeCompanyId || null,
          industryCode: activeCompany?.industryCode || 'MANUFACTURING',
          exposureBaseDecimal: expGross || '25000000000.00',
          currencyCode: repCur,
        },
      });
      setSuccess(`Sinkronisasi data makro selesai (${res.syncedCount} item baru ditambahkan, duplikasi dilewati otomatis).`);
      await loadMacroAndAi();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyinkronkan data World Bank Open Data API.');
    } finally {
      setSyncingMacro(false);
    }
  };

  const handleSyncFrankfurterFx = async () => {
    setError(null);
    setSuccess(null);
    setSyncingFx(true);
    try {
      const res = await apiFetch<{ date: string; updatedPairs: number }>('/api/macro/sync-fx-frankfurter', {
        method: 'POST',
        token,
        body: { tenantId, companyId: activeCompanyId || null },
      });
      setSuccess(`Kurs live ECB/Frankfurter (${res.date}) berhasil disinkronkan (${res.updatedPairs} pasangan valas diperbarui).`);
      await loadMacroAndAi();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyinkronkan kurs valas live (Frankfurter/ECB).');
    } finally {
      setSyncingFx(false);
    }
  };

  const handleOverrideAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideId) return;
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/macro/assessments/${overrideId}/override`, {
        method: 'PATCH',
        token,
        body: {
          newImpactScore: overrideScore,
          newImpactLevel: overrideLevel,
          overrideReason,
        },
      });
      setOverrideId(null);
      setOverrideReason('');
      setSuccess('Skor dampak makro berhasil di-override dengan catatan audit wajib.');
      await loadMacroAndAi();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan override skor dampak makro.');
    }
  };

  const handleAddMacro = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiFetch('/api/macro/items', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: activeCompanyId || null,
          source,
          originalUrl,
          publicationDate: '2026-11-29',
          headline,
          summary,
          topic,
          industryRelevanceCode: activeCompany?.industryCode || 'MANUFACTURING',
          reliability: 'OFFICIAL',
          exposureScore: expScore,
          probabilityScore: probScore,
          severityScore: sevScore,
          urgencyScore: 70,
          durationScore: 65,
          industryRelevanceScore: 80,
          impactDirection,
          affectedFinancialDriver: driver,
          exposureBaseDecimal: exposureBase,
          currencyCode: repCur,
          confidence: 'HIGH',
          recommendedAction: 'Sesuaikan asumsi suku bunga & FX pada Scenario Engine.',
        },
      });
      setShowMacroForm(false);
      setHeadline('');
      setSummary('');
      setSuccess('Indikator makro eksternal berhasil dicatat & dinilai.');
      await loadMacroAndAi();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan indikator makro.');
    }
  };

  const handleSaveWeights = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    const total = wExp + wProb + wSev + wUrg + wDur + wInd;
    if (total !== 100) {
      setError(`Total bobot penilaian dampak makro harus berjumlah tepat 100% (saat ini: ${total}%).`);
      return;
    }
    try {
      await apiFetch('/api/macro/config', {
        method: 'PUT',
        token,
        body: {
          tenantId,
          weights: {
            exposure: wExp,
            probability: wProb,
            severity: wSev,
            urgency: wUrg,
            duration: wDur,
            industryRelevance: wInd,
          },
          thresholds: macroDash?.config.thresholds ?? { veryLow: 20, low: 40, moderate: 60, high: 80 },
        },
      });
      setSuccess('Konfigurasi bobot scoring dampak makro diperbarui.');
      await loadMacroAndAi();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan konfigurasi bobot makro.');
    }
  };

  const handleSaveExposure = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId) return;
    setError(null);
    setSuccess(null);
    try {
      await apiFetch('/api/macro/exposure', {
        method: 'PUT',
        token,
        body: {
          tenantId,
          companyId: activeCompanyId,
          topic: expTopic,
          currencyCode: repCur,
          grossExposureDecimal: expGross,
          hedgedPct: expHedgedPct,
          sensitivityPct: expSensPct,
          paymentTimingDays: 30,
        },
      });
      setSuccess(`Eksposur makro perusahaan (${expTopic}) berhasil disimpan untuk perhitungan dampak bersih.`);
      await loadMacroAndAi();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui eksposur makro perusahaan.');
    }
  };

  const filteredMacroItems = topicFilter === 'ALL' ? macroItems : macroItems.filter((m) => m.topic === topicFilter);
  const weightSum = wExp + wProb + wSev + wUrg + wDur + wInd;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 w-fit">
        <button
          type="button"
          onClick={() => setSubTab('AI')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
            subTab === 'AI' ? 'bg-white dark:bg-[#151D27] text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" /> Analis AI Google Gemini
        </button>
        <button
          type="button"
          onClick={() => setSubTab('MACRO')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
            subTab === 'MACRO' ? 'bg-white dark:bg-[#151D27] text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <Globe className="w-3.5 h-3.5" /> Intelijen Ekonomi Makro &amp; Skor Dampak
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/60 p-3 text-xs text-red-700 dark:text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/50 p-3 text-xs text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{success}</span>
        </div>
      )}

      {subTab === 'AI' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-4">
            <form onSubmit={handleRunGemini} className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Gemini Financial Intelligence ({activeCompany?.name ?? 'Pilih Entitas'})
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Seluruh angka berasal dari calculation engine &amp; database perusahaan terotorisasi (server-side proxy, skema JSON tervalidasi Zod).
                  </p>
                </div>
                {aiStatus && (
                  <StatusBadge status={aiStatus.configured ? 'CONNECTED' : 'NOT_CONFIGURED'} />
                )}
              </div>

              {aiStatus && !aiStatus.configured && (
                <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/50 p-3 text-[11px] text-amber-900 dark:text-amber-200">
                  <strong>GEMINI_API_KEY</strong> belum terpasang pada server environment. Konfigurasikan di server Secrets agar model <span className="font-mono">{aiStatus.model}</span> aktif secara penuh.
                </div>
              )}

              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">Prompt Cepat Terstruktur:</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {SUGGESTED_PROMPTS.map((sp) => (
                    <button
                      key={sp.label}
                      type="button"
                      onClick={() => {
                        setAnalysisType(sp.type);
                        setQuestion(sp.question);
                      }}
                      className="text-left rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      {sp.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Fokus Analisis</label>
                <select
                  value={analysisType}
                  onChange={(e) => setAnalysisType(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 text-xs"
                >
                  <option value="EXECUTIVE_SUMMARY">Executive Financial Summary</option>
                  <option value="CASH_FLOW_ANALYSIS">Analisis Arus Kas Hybrid (Direct vs Indirect)</option>
                  <option value="LIQUIDITY_RISK">Penjelasan Risiko Likuiditas &amp; Runway</option>
                  <option value="SCENARIO_COMPARISON">Perbandingan Skenario &amp; Sensitivitas</option>
                  <option value="MACRO_IMPACT">Analisis Dampak Ekonomi Makro</option>
                  <option value="FINANCIAL_QA">Tanya Jawab Keuangan Terverifikasi</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Pertanyaan / Arahan Analisis</label>
                <textarea
                  required
                  rows={4}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 text-xs"
                />
              </div>

              <button
                type="submit"
                disabled={analyzingAi || !activeCompanyId}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0F4C81] py-2.5 px-4 text-xs font-semibold text-white hover:bg-[#0c3c66] disabled:opacity-60"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {analyzingAi ? 'Menganalisis Data Terverifikasi...' : 'Jalankan Analisis Gemini'}
              </button>
            </form>

            {/* Action Items Tracker */}
            <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
              <div className="flex items-center gap-2">
                <ListTodo className="w-4 h-4 text-[#0F4C81]" />
                <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                  Action Items Tindak Lanjut AI ({actionItems.length})
                </h4>
              </div>
              {actionItems.length === 0 ? (
                <p className="text-xs text-slate-500">Belum ada action item yang diturunkan dari rekomendasi AI.</p>
              ) : (
                <ul className="space-y-2 text-xs">
                  {actionItems.slice(0, 8).map((ai) => (
                    <li key={ai.id} className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-2.5 flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">{ai.title}</div>
                        <div className="text-[11px] text-slate-500">{ai.description}</div>
                      </div>
                      <StatusBadge status={ai.priority} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            {aiHistory.length === 0 ? (
              <EmptyState
                title="Belum Ada Riwayat Analisis AI"
                description="Jalankan analisis pada panel kiri untuk menghasilkan ringkasan eksekutif terverifikasi dari data perusahaan aktif."
              />
            ) : (
              aiHistory.map((item) => (
                <div key={item.id} className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white">{item.analysisType}</span>
                      <span>· Keyakinan: <strong>{item.tingkatKeyakinan}</strong></span>
                      {item.reviewStatus && <StatusBadge status={item.reviewStatus} />}
                    </div>
                    <span className="font-mono">{new Date(item.waktuAnalisis).toLocaleString('id-ID')}</span>
                  </div>

                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Pertanyaan: {item.promptQuestion}
                  </div>
                  <p className="text-sm text-slate-900 dark:text-slate-100 leading-relaxed">{item.ringkasan}</p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-100 dark:border-[#293544]">
                    <div>
                      <div className="font-semibold text-slate-800 dark:text-slate-200 mb-1">Bukti Data Terverifikasi</div>
                      <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                        {item.buktiData.map((b, i) => <li key={i}>{b}</li>)}
                      </ul>
                    </div>
                    <div>
                      <div className="font-semibold text-slate-800 dark:text-slate-200 mb-1">Rekomendasi</div>
                      <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                        {item.rekomendasi.map((r, i) => <li key={i}>{r}</li>)}
                      </ul>
                    </div>
                    {item.findings && item.findings.length > 0 && (
                      <div>
                        <div className="font-semibold text-slate-800 dark:text-slate-200 mb-1">Temuan Utama</div>
                        <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                          {item.findings.map((f, i) => <li key={i}>{f}</li>)}
                        </ul>
                      </div>
                    )}
                    {item.risks && item.risks.length > 0 && (
                      <div>
                        <div className="font-semibold text-red-700 dark:text-red-400 mb-1">Risiko Teridentifikasi</div>
                        <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                          {item.risks.map((rk, i) => <li key={i}>{rk}</li>)}
                        </ul>
                      </div>
                    )}
                    <div>
                      <div className="font-semibold text-slate-800 dark:text-slate-200 mb-1">Asumsi</div>
                      <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                        {item.asumsi.map((a, i) => <li key={i}>{a}</li>)}
                      </ul>
                    </div>
                    <div>
                      <div className="font-semibold text-slate-800 dark:text-slate-200 mb-1">Keterbatasan</div>
                      <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                        {item.keterbatasan.map((k, i) => <li key={i}>{k}</li>)}
                      </ul>
                    </div>
                  </div>

                  {/* Governance Controls: Copy, Regenerate, Review, Feedback, Action Item */}
                  <div className="pt-3 border-t border-slate-100 dark:border-[#293544] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCopySummary(item)}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Clipboard className="w-3 h-3" /> Salin
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAnalysisType(item.analysisType);
                          setQuestion(item.promptQuestion);
                        }}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <RefreshCw className="w-3 h-3" /> Muat ke Prompt
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleReviewAnalysis(item.id, 'REVIEWED')}
                        className="inline-flex items-center gap-1 rounded border border-emerald-300 dark:border-emerald-800 px-2.5 py-1 text-emerald-700 dark:text-emerald-300"
                      >
                        <CheckCircle2 className="w-3 h-3" /> Tandai Reviewed
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleFeedbackAnalysis(item.id, 'HELPFUL')}
                        className={`inline-flex items-center gap-1 rounded border px-2 py-1 ${item.userFeedback === 'HELPFUL' ? 'border-[#0F4C81] bg-[#0F4C81]/10' : 'border-slate-300 dark:border-slate-700'}`}
                      >
                        <ThumbsUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleFeedbackAnalysis(item.id, 'NEEDS_REVISION')}
                        className={`inline-flex items-center gap-1 rounded border px-2 py-1 ${item.userFeedback === 'NEEDS_REVISION' ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/40' : 'border-slate-300 dark:border-slate-700'}`}
                      >
                        <ThumbsDown className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <input
                        placeholder="Buat Action Item baru..."
                        value={actionDraftByAnalysis[item.id] || ''}
                        onChange={(e) => setActionDraftByAnalysis((p) => ({ ...p, [item.id]: e.target.value }))}
                        className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1 text-xs w-44"
                      />
                      <button
                        type="button"
                        onClick={() => void handleCreateActionItem(item.id)}
                        className="rounded bg-[#0F4C81] px-2.5 py-1 text-white"
                      >
                        + Action
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {subTab === 'MACRO' && (
        <div className="space-y-6">
          {/* Normalized Official Indicators + Sync Controls */}
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Indikator Resmi &amp; Intelijen Ekonomi Makro Eksternal
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Skor Dampak terkonfigurasi ({wExp}% Exposure, {wProb}% Probability, {wSev}% Severity, {wUrg}% Urgency, {wDur}% Duration, {wInd}% Industry Relevance).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSyncFrankfurterFx}
                  disabled={syncingFx}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingFx ? 'animate-spin' : ''}`} />
                  {syncingFx ? 'Mengambil ECB/FX...' : 'Sync Kurs Live (Frankfurter ECB)'}
                </button>
                <button
                  type="button"
                  onClick={handleSyncWorldBank}
                  disabled={syncingMacro}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingMacro ? 'animate-spin' : ''}`} />
                  {syncingMacro ? 'Mengambil API Resmi...' : 'Sync World Bank & ANTARA'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowMacroForm((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C81] px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" /> Catat Indikator Manual
                </button>
              </div>
            </div>

            {macroDash && (macroDash.staleIndicatorCount ?? 0) > 0 && (
              <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
                <strong>Peringatan Kesegaran Data:</strong> {macroDash.staleIndicatorCount} indikator makro melebihi ambang kesegaran (DAILY &gt; 7 hari / lainnya &gt; 30 hari). Jalankan sinkronisasi resmi untuk pembaruan.
              </div>
            )}

            {showMacroForm && (
              <form onSubmit={handleAddMacro} className="p-4 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <input required placeholder="Sumber Resmi (cth: Bank Indonesia)" value={source} onChange={(e) => setSource(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2" />
                <input required type="url" placeholder="URL Sumber HTTPS" value={originalUrl} onChange={(e) => setOriginalUrl(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2" />
                <select value={topic} onChange={(e) => setTopic(e.target.value as MacroIntelligenceItem['topic'])} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2">
                  <option value="INTEREST_RATE">INTEREST_RATE</option>
                  <option value="INFLATION">INFLATION</option>
                  <option value="FX">FX</option>
                  <option value="COMMODITY">COMMODITY</option>
                  <option value="ENERGY">ENERGY</option>
                  <option value="TRADE">TRADE</option>
                  <option value="SUPPLY_CHAIN">SUPPLY_CHAIN</option>
                  <option value="REGULATION">REGULATION</option>
                  <option value="GEOPOLITICAL">GEOPOLITICAL</option>
                  <option value="MONETARY">MONETARY</option>
                  <option value="FISCAL">FISCAL</option>
                  <option value="INDUSTRY">INDUSTRY</option>
                  <option value="MACRO_OUTLOOK">MACRO_OUTLOOK</option>
                </select>
                <input required placeholder="Headline" value={headline} onChange={(e) => setHeadline(e.target.value)} className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2" />
                <select value={impactDirection} onChange={(e) => setImpactDirection(e.target.value as MacroIntelligenceItem['impactDirection'])} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2">
                  <option value="NEGATIVE">NEGATIVE</option>
                  <option value="POSITIVE">POSITIVE</option>
                  <option value="NEUTRAL">NEUTRAL</option>
                  <option value="UNCERTAIN">UNCERTAIN</option>
                </select>
                <input required placeholder="Ringkasan Fakta" value={summary} onChange={(e) => setSummary(e.target.value)} className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2" />
                <input required placeholder="Driver Terdampak" value={driver} onChange={(e) => setDriver(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2" />
                <input required placeholder="Basis Eksposur Nominal" value={exposureBase} onChange={(e) => setExposureBase(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono" />
                <div className="flex gap-2">
                  <input type="number" min={0} max={100} value={expScore} onChange={(e) => setExpScore(Number(e.target.value))} title="Exposure Score" className="w-1/3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2 py-2 font-mono" />
                  <input type="number" min={0} max={100} value={probScore} onChange={(e) => setProbScore(Number(e.target.value))} title="Probability Score" className="w-1/3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2 py-2 font-mono" />
                  <input type="number" min={0} max={100} value={sevScore} onChange={(e) => setSevScore(Number(e.target.value))} title="Severity Score" className="w-1/3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2 py-2 font-mono" />
                </div>
                <div className="flex justify-end gap-2 items-center">
                  <button type="button" onClick={() => setShowMacroForm(false)} className="rounded-lg border border-slate-300 px-3 py-1.5">Batal</button>
                  <button type="submit" className="rounded-lg bg-[#0F4C81] px-4 py-1.5 text-white">Simpan &amp; Hitung</button>
                </div>
              </form>
            )}

            {/* Official Normalized Indicators Table */}
            {macroDash && macroDash.indicators.length > 0 && (
              <div className="overflow-x-auto border-t border-slate-100 dark:border-[#293544] pt-3">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2">
                  Indikator Makro Resmi Terstruktur (World Bank / BI / BPS / Frankfurter ECB)
                </div>
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                      <th className="py-2 pr-3 font-medium">Indikator</th>
                      <th className="py-2 px-3 font-medium">Topik</th>
                      <th className="py-2 px-3 font-medium">Sumber</th>
                      <th className="py-2 px-3 font-medium text-right">Nilai Terbaru</th>
                      <th className="py-2 px-3 font-medium text-right">Sebelumnya</th>
                      <th className="py-2 pl-3 font-medium">Observasi &amp; Kesegaran</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {macroDash.indicators.map((ind) => (
                      <tr key={String(ind.id)}>
                        <td className="py-2 pr-3 font-medium text-slate-900 dark:text-white">{String(ind.name)}</td>
                        <td className="py-2 px-3 font-mono text-[11px]">{String(ind.topic)}</td>
                        <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{String(ind.source_name)}</td>
                        <td className="py-2 px-3 font-mono tabular-nums text-right font-semibold">
                          {ind.latest_value ? `${String(ind.latest_value)} ${String(ind.unit || '')}` : 'Belum disinkronkan'}
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-500">
                          {ind.previous_value ? `${String(ind.previous_value)} ${String(ind.unit || '')}` : '—'}
                        </td>
                        <td className="py-2 pl-3 font-mono text-slate-500">
                          <span>{ind.latest_date ? String(ind.latest_date) : '—'}</span>
                          {Boolean(ind.is_stale) && (
                            <span className="ml-2 text-amber-700 dark:text-amber-400 font-semibold">
                              (STALE · {String(ind.age_days ?? '>')}h)
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Exposure Mapping + Scoring Weights Config */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={handleSaveExposure} className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3 text-xs">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[#0F4C81]" />
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Profil Eksposur &amp; Hedging Makro ({activeCompany?.name ?? 'Entitas'})
                </h4>
              </div>
              <p className="text-slate-500 dark:text-slate-400">
                Dampak finansial dihitung berbasis eksposur bersih = Eksposur Bruto × (1 − Hedged%).
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">Topik Risiko Makro</label>
                  <select value={expTopic} onChange={(e) => setExpTopic(e.target.value as typeof expTopic)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2">
                    <option value="FX">FX (Nilai Tukar)</option>
                    <option value="INTEREST_RATE">INTEREST_RATE</option>
                    <option value="INFLATION">INFLATION</option>
                    <option value="COMMODITY">COMMODITY</option>
                    <option value="REGULATION">REGULATION</option>
                    <option value="MACRO_OUTLOOK">MACRO_OUTLOOK</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Eksposur Bruto ({repCur})</label>
                  <input value={expGross} onChange={(e) => setExpGross(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Cakupan Hedging (%)</label>
                  <input value={expHedgedPct} onChange={(e) => setExpHedgedPct(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Sensitivitas Dampak (%)</label>
                  <input value={expSensPct} onChange={(e) => setExpSensPct(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
                </div>
              </div>
              <button type="submit" disabled={!activeCompanyId} className="rounded-lg bg-[#0F4C81] px-4 py-2 font-medium text-white">
                Simpan Eksposur Perusahaan
              </button>
            </form>

            <form onSubmit={handleSaveWeights} className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Konfigurasi Bobot Scoring Makro</h4>
                <span className={`font-mono font-semibold ${weightSum === 100 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
                  Total: {weightSum}% / 100%
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-slate-500 mb-1">Exposure %</label>
                  <input type="number" min={0} max={100} value={wExp} onChange={(e) => setWExp(Number(e.target.value))} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 font-mono" />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Probability %</label>
                  <input type="number" min={0} max={100} value={wProb} onChange={(e) => setWProb(Number(e.target.value))} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 font-mono" />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Severity %</label>
                  <input type="number" min={0} max={100} value={wSev} onChange={(e) => setWSev(Number(e.target.value))} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 font-mono" />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Urgency %</label>
                  <input type="number" min={0} max={100} value={wUrg} onChange={(e) => setWUrg(Number(e.target.value))} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 font-mono" />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Duration %</label>
                  <input type="number" min={0} max={100} value={wDur} onChange={(e) => setWDur(Number(e.target.value))} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 font-mono" />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Industry Rel %</label>
                  <input type="number" min={0} max={100} value={wInd} onChange={(e) => setWInd(Number(e.target.value))} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 font-mono" />
                </div>
              </div>
              <button type="submit" disabled={weightSum !== 100} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50">
                Simpan Bobot Scoring
              </button>
            </form>
          </div>

          {/* Macro Assessment Items & Topic Filter */}
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                Penilaian Dampak Ekonomi Makro ({filteredMacroItems.length})
              </h4>
              <select
                value={topicFilter}
                onChange={(e) => setTopicFilter(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5 text-xs"
              >
                <option value="ALL">Semua Topik</option>
                <option value="INTEREST_RATE">INTEREST_RATE</option>
                <option value="INFLATION">INFLATION</option>
                <option value="FX">FX</option>
                <option value="COMMODITY">COMMODITY</option>
                <option value="ENERGY">ENERGY</option>
                <option value="TRADE">TRADE</option>
                <option value="SUPPLY_CHAIN">SUPPLY_CHAIN</option>
                <option value="REGULATION">REGULATION</option>
                <option value="GEOPOLITICAL">GEOPOLITICAL</option>
                <option value="MONETARY">MONETARY</option>
                <option value="FISCAL">FISCAL</option>
                <option value="INDUSTRY">INDUSTRY</option>
                <option value="MACRO_OUTLOOK">MACRO_OUTLOOK</option>
              </select>
            </div>

            {filteredMacroItems.length === 0 ? (
              <EmptyState
                title="Belum Ada Data Intelijen Makro"
                description="Klik Sync World Bank & ANTARA untuk menarik indikator resmi secara legal, atau catat rilis Bank Indonesia/BPS."
                actionLabel="Sinkronkan Data Resmi"
                onAction={handleSyncWorldBank}
              />
            ) : (
              <div className="space-y-3">
                {filteredMacroItems.map((m) => (
                  <div key={m.id} className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>{m.source}</span>
                        <span>·</span>
                        <span>{m.topic}</span>
                        <span>·</span>
                        <span>{m.publicationDate}</span>
                        <span>·</span>
                        <a href={m.originalUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#0F4C81] dark:text-sky-400 hover:underline">
                          Sumber <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-white">{m.headline}</h4>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{m.summary}</p>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Driver: {m.affectedFinancialDriver} · Rekomendasi: {m.recommendedAction}
                      </div>
                    </div>
                    <div className="sm:text-right shrink-0 font-mono tabular-nums text-xs">
                      <div className="text-slate-500 dark:text-slate-400">Impact Score</div>
                      <div className="text-lg font-bold text-slate-900 dark:text-white">{m.impactScore} / 100</div>
                      <div className={m.impactDirection === 'NEGATIVE' ? 'text-red-700 dark:text-red-400' : m.impactDirection === 'POSITIVE' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500'}>
                        {m.impactDirection} · Est: {formatCurrencyDisplay(m.estimatedFinancialImpactDecimal, m.currencyCode)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Macro Impact Assessments with Confidence & Manual Override Audit */}
          {macroDash && macroDash.assessments.length > 0 && (
            <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Penilaian Dampak Makro Perusahaan &amp; Audit Override
                </h4>
                <p className="text-xs text-slate-500">
                  Skor eksposur bersih mempertimbangkan tingkat kepercayaan data dan mendukung override manajemen dengan alasan audit wajib.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                      <th className="py-2 pr-3 font-medium">Driver &amp; Sumber</th>
                      <th className="py-2 px-3 font-medium text-right">Eksposur Bersih</th>
                      <th className="py-2 px-3 font-medium text-right">Confidence</th>
                      <th className="py-2 px-3 font-medium text-right">Skor &amp; Level</th>
                      <th className="py-2 px-3 font-medium">Status Override</th>
                      <th className="py-2 pl-3 text-right font-medium">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {macroDash.assessments.slice(0, 15).map((a) => {
                      const aid = String(a.id);
                      const isOv = Number(a.is_manual_override) === 1;
                      return (
                        <tr key={aid}>
                          <td className="py-2 pr-3">
                            <div className="font-medium text-slate-900 dark:text-white">{String(a.affected_driver)}</div>
                            <div className="text-[11px] text-slate-500">{String(a.explanation || '')}</div>
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {formatCurrencyDisplay(String(a.net_exposure_decimal || '0'), String(a.currency_code || repCur) as CurrencyCode)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {a.confidence_score ? `${String(a.confidence_score)}%` : '—'} · {String(a.data_completeness_status || 'COMPLETE')}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            <span className="font-semibold">{String(a.impact_score)}</span> · <StatusBadge status={String(a.impact_level)} />
                          </td>
                          <td className="py-2 px-3 text-[11px] text-slate-500">
                            {isOv ? `Override: ${String(a.override_reason || '-')}` : 'Kalkulasi Engine'}
                          </td>
                          <td className="py-2 pl-3 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setOverrideId(aid);
                                setOverrideScore(String(a.impact_score));
                                setOverrideLevel((String(a.impact_level) as typeof overrideLevel) || 'MODERATE');
                              }}
                              className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              Override Skor
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {overrideId && (
                <form onSubmit={handleOverrideAssessment} className="p-3.5 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs items-center">
                  <input
                    required
                    value={overrideScore}
                    onChange={(e) => setOverrideScore(e.target.value)}
                    placeholder="Skor Baru (0-100)"
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2.5 py-1.5 font-mono"
                  />
                  <select
                    value={overrideLevel}
                    onChange={(e) => setOverrideLevel(e.target.value as typeof overrideLevel)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2.5 py-1.5"
                  >
                    <option value="VERY_LOW">VERY_LOW</option>
                    <option value="LOW">LOW</option>
                    <option value="MODERATE">MODERATE</option>
                    <option value="HIGH">HIGH</option>
                    <option value="CRITICAL">CRITICAL</option>
                  </select>
                  <input
                    required
                    minLength={5}
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="Alasan override wajib (min 5 karakter)..."
                    className="sm:col-span-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2.5 py-1.5"
                  />
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setOverrideId(null)} className="rounded border px-2.5 py-1.5">Batal</button>
                    <button type="submit" className="rounded bg-[#0F4C81] px-3 py-1.5 text-white">Simpan Override</button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* ANTARA News, Revisions & Sync Logs */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Berita Ekonomi Resmi (ANTARA RSS &amp; Klasifikasi Topik)</h4>
                <span className="text-[11px] font-mono text-slate-500">{macroDash?.news.length ?? 0} artikel</span>
              </div>
              {!macroDash || macroDash.news.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Belum ada berita RSS tersimpan (feed ANTARA otomatis ditarik saat sinkronisasi makro bila koneksi keluar tersedia).
                </p>
              ) : (
                <ul className="space-y-2.5 text-xs">
                  {macroDash.news.slice(0, 8).map((n) => (
                    <li key={String(n.id)} className="border-b border-slate-100 dark:border-[#293544] pb-2">
                      <a href={String(n.original_url)} target="_blank" rel="noreferrer" className="font-medium text-[#0F4C81] dark:text-sky-400 hover:underline">
                        {String(n.headline)}
                      </a>
                      <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                        {String(n.source_name)} · {String(n.publication_date)} · Topik: {String(n.topic_tag || 'MACRO_OUTLOOK')} · Relevansi: {String(n.relevance_score || '-')}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
              <div className="space-y-2">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Riwayat Sinkronisasi Data Makro</h4>
                {!macroDash || macroDash.syncLogs.length === 0 ? (
                  <p className="text-xs text-slate-500">Belum ada log eksekusi sinkronisasi makro.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                          <th className="py-1.5 pr-2 font-medium">Waktu</th>
                          <th className="py-1.5 px-2 font-medium">Mode</th>
                          <th className="py-1.5 px-2 font-medium">Status</th>
                          <th className="py-1.5 pl-2 font-medium text-right">Baru / Skip</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {macroDash.syncLogs.slice(0, 6).map((l) => (
                          <tr key={String(l.id)}>
                            <td className="py-1.5 pr-2 font-mono text-[11px] text-slate-500">{String(l.started_at).slice(0, 16)}</td>
                            <td className="py-1.5 px-2">{String(l.sync_mode)}</td>
                            <td className="py-1.5 px-2"><StatusBadge status={String(l.status)} /></td>
                            <td className="py-1.5 pl-2 font-mono tabular-nums text-right">
                              {String(l.records_inserted)} / {String(l.duplicates_skipped)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {macroDash && macroDash.revisions && macroDash.revisions.length > 0 && (
                <div className="pt-3 border-t border-slate-100 dark:border-[#293544] space-y-2">
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-white">Riwayat Revisi Nilai Indikator Makro</h4>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                          <th className="py-1.5 pr-2 font-medium">Indikator</th>
                          <th className="py-1.5 px-2 font-medium">Tipe</th>
                          <th className="py-1.5 px-2 text-right font-medium">Nilai Lama → Baru</th>
                          <th className="py-1.5 pl-2 font-medium">Catatan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums text-[11px]">
                        {macroDash.revisions.slice(0, 8).map((rv) => (
                          <tr key={String(rv.id)}>
                            <td className="py-1.5 pr-2">{String(rv.indicator_code || rv.indicator_name)}</td>
                            <td className="py-1.5 px-2">{String(rv.revision_type)}</td>
                            <td className="py-1.5 px-2 text-right">
                              {String(rv.previous_value_decimal ?? '—')} → {String(rv.new_value_decimal)}
                            </td>
                            <td className="py-1.5 pl-2 font-sans text-slate-500">{String(rv.change_notes || '-')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
