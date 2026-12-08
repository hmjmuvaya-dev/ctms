import React, { useEffect, useState } from 'react';
import {
  Bell,
  CalendarClock,
  Download,
  FileText,
  GitMerge,
  Play,
  Plus,
  Settings2,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { apiFetch } from '../../lib/apiClient';
import { formatCurrencyDisplay } from '../../lib/financial-engine/decimalUtils';
import { CurrencyCode } from '../../types/ctms';

type HubTab = 'schedules' | 'intercompany' | 'documents' | 'automation' | 'delegations' | 'preferences';

const REPORT_OPTIONS = [
  { code: 'DAILY_CASH_POSITION', label: 'Posisi Kas Harian' },
  { code: 'GROUP_CASH_POSITION', label: 'Posisi Kas Konsolidasi Grup' },
  { code: 'MONTHLY_CASH_FLOW', label: 'Arus Kas Bulanan' },
  { code: 'DIRECT_CASH_FLOW', label: 'Arus Kas Metode Langsung' },
  { code: 'INDIRECT_CASH_FLOW', label: 'Arus Kas Metode Tidak Langsung' },
  { code: 'THIRTEEN_WEEK_CASH_FLOW', label: 'Proyeksi Kas 13 Minggu' },
  { code: 'TREASURY_POSITION', label: 'Posisi Treasury & Likuiditas' },
  { code: 'LOAN_SCHEDULE', label: 'Jadwal Pinjaman & Amortisasi' },
  { code: 'AR_AGING', label: 'Aging Piutang (AR)' },
  { code: 'AP_AGING', label: 'Aging Utang (AP)' },
  { code: 'WORKING_CAPITAL_REPORT', label: 'Laporan Modal Kerja (CCC)' },
  { code: 'BUDGET_VS_ACTUAL', label: 'Budget vs Actual' },
  { code: 'FORECAST_VS_ACTUAL', label: 'Forecast vs Actual' },
  { code: 'FINANCIAL_RATIOS', label: '16 Rasio Keuangan' },
  { code: 'MACRO_INTELLIGENCE_REPORT', label: 'Laporan Intelijen Makro' },
  { code: 'GROUP_CONSOLIDATION_REPORT', label: 'Laporan Konsolidasi Grup' },
  { code: 'AUDIT_TRAIL_REPORT', label: 'Laporan Jejak Audit' },
  { code: 'APPROVAL_HISTORY_REPORT', label: 'Riwayat Persetujuan' },
];

export const EnterpriseSharedModulesView: React.FC<{
  token: string;
  tenantId: string;
  currency: CurrencyCode;
  initialTab?: HubTab;
}> = ({ token, tenantId, currency, initialTab = 'schedules' }) => {
  const [tab, setTab] = useState<HubTab>(initialTab);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  // Mod 37: Scheduled Reports
  const [schedules, setSchedules] = useState<Array<Record<string, unknown>>>([]);
  const [runs, setRuns] = useState<Array<Record<string, unknown>>>([]);
  const [schedTitle, setSchedTitle] = useState('Laporan Posisi Kas Mingguan Eksekutif');
  const [schedCode, setSchedCode] = useState('DAILY_CASH_POSITION');
  const [schedFreq, setSchedFreq] = useState<'DAILY' | 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'ANNUAL'>('WEEKLY');
  const [schedFmt, setSchedFmt] = useState<'PDF' | 'XLSX' | 'CSV'>('PDF');
  const [schedRecipients, setSchedRecipients] = useState('');

  // Mod 46: Intercompany Matrix
  const [icRows, setIcRows] = useState<Array<Record<string, unknown>>>([]);
  const [companies, setCompanies] = useState<Array<{ id: string; code: string; name: string }>>([]);
  const [icParent, setIcParent] = useState('');
  const [icChild, setIcChild] = useState('');
  const [icType, setIcType] = useState('HOLDING_SUBSIDIARY');
  const [icPct, setIcPct] = useState('100');
  const [icElim, setIcElim] = useState('FULL');
  const [icLimit, setIcLimit] = useState('0');

  // Mod 50: Documents
  const [docs, setDocs] = useState<Array<Record<string, unknown>>>([]);
  const [txAttachments, setTxAttachments] = useState<Array<Record<string, unknown>>>([]);
  const [docTitle, setDocTitle] = useState('');
  const [docFileName, setDocFileName] = useState('');
  const [docCategory, setDocCategory] = useState('CONTRACT');
  const [docAccess, setDocAccess] = useState('COMPANY');
  const [docVersion, setDocVersion] = useState('1');
  const [docNotes, setDocNotes] = useState('');

  // Mod 38: Automation Rules
  const [rules, setRules] = useState<Array<Record<string, unknown>>>([]);
  const [ruleName, setRuleName] = useState('');
  const [ruleChannel, setRuleChannel] = useState<'IN_APP' | 'EMAIL' | 'WEBHOOK'>('IN_APP');
  const [ruleEvent, setRuleEvent] = useState('CASH_WARNING');
  const [ruleThreshold, setRuleThreshold] = useState('Saldo < minimum operating cash');
  const [ruleRole, setRuleRole] = useState('TREASURY_MANAGER');
  const [ruleWebhook, setRuleWebhook] = useState('');

  // Mod 45: Delegations
  const [delegations, setDelegations] = useState<Array<Record<string, unknown>>>([]);
  const [tenantUsers, setTenantUsers] = useState<Array<{ id: string; full_name: string; email: string }>>([]);
  const [delUser, setDelUser] = useState('');
  const [delScope, setDelScope] = useState('ALL');
  const [delMaxAmt, setDelMaxAmt] = useState('500000000');
  const [delSla, setDelSla] = useState('24');
  const [delFrom, setDelFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [delTo, setDelTo] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });
  const [delReason, setDelReason] = useState('');

  // Mod 52 & 29: System Preferences + Macro Scoring Weights
  const [prefCurrency, setPrefCurrency] = useState<CurrencyCode>('IDR');
  const [prefFiscalMonth, setPrefFiscalMonth] = useState(1);
  const [prefTz, setPrefTz] = useState('Asia/Jakarta');
  const [prefLocale, setPrefLocale] = useState<'id-ID' | 'en-US' | 'en-SG'>('id-ID');
  const [prefDateFmt, setPrefDateFmt] = useState<'DD/MM/YYYY' | 'YYYY-MM-DD' | 'MM/DD/YYYY'>('DD/MM/YYYY');
  const [prefSlaHours, setPrefSlaHours] = useState(24);
  const [weights, setWeights] = useState({
    exposure: 25,
    probability: 20,
    severity: 20,
    urgency: 10,
    duration: 10,
    industryRelevance: 15,
  });

  const weightSum =
    weights.exposure +
    weights.probability +
    weights.severity +
    weights.urgency +
    weights.duration +
    weights.industryRelevance;

  const showMsg = (tone: 'ok' | 'err', text: string) => {
    setNotice({ tone, text });
  };

  const loadActiveTab = async (target: HubTab = tab) => {
    if (!token || !tenantId) return;
    setLoading(true);
    try {
      const q = `tenantId=${encodeURIComponent(tenantId)}`;
      if (target === 'schedules') {
        const res = await apiFetch<{ schedules: Array<Record<string, unknown>>; runs: Array<Record<string, unknown>> }>(
          `/api/enterprise/scheduled-reports?${q}`,
          { token }
        );
        setSchedules(res.schedules);
        setRuns(res.runs);
      } else if (target === 'intercompany') {
        const res = await apiFetch<{
          relationships: Array<Record<string, unknown>>;
          companies: Array<{ id: string; code: string; name: string }>;
        }>(`/api/enterprise/intercompany-matrix?${q}`, { token });
        setIcRows(res.relationships);
        setCompanies(res.companies);
        if (!icParent && res.companies[0]) setIcParent(res.companies[0].id);
        if (!icChild && res.companies[1]) setIcChild(res.companies[1].id);
      } else if (target === 'documents') {
        const res = await apiFetch<{
          documents: Array<Record<string, unknown>>;
          transactionAttachments: Array<Record<string, unknown>>;
        }>(`/api/enterprise/documents?${q}`, { token });
        setDocs(res.documents);
        setTxAttachments(res.transactionAttachments);
      } else if (target === 'automation') {
        const res = await apiFetch<{ rules: Array<Record<string, unknown>> }>(
          `/api/enterprise/automation-rules?${q}`,
          { token }
        );
        setRules(res.rules);
      } else if (target === 'delegations') {
        const res = await apiFetch<{
          delegations: Array<Record<string, unknown>>;
          users: Array<{ id: string; full_name: string; email: string }>;
        }>(`/api/enterprise/approval-delegations?${q}`, { token });
        setDelegations(res.delegations);
        setTenantUsers(res.users);
        if (!delUser && res.users[0]) setDelUser(res.users[0].id);
      } else if (target === 'preferences') {
        const res = await apiFetch<{
          preferences: {
            defaultBaseCurrency: CurrencyCode;
            fiscalYearStartMonth: number;
            timezone: string;
            locale: 'id-ID' | 'en-US' | 'en-SG';
            dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD' | 'MM/DD/YYYY';
            approvalSlaDefaultHours: number;
            macroWeights: typeof weights;
          };
        }>(`/api/enterprise/preferences?${q}`, { token });
        const p = res.preferences;
        setPrefCurrency(p.defaultBaseCurrency);
        setPrefFiscalMonth(p.fiscalYearStartMonth);
        setPrefTz(p.timezone);
        setPrefLocale(p.locale);
        setPrefDateFmt(p.dateFormat);
        setPrefSlaHours(p.approvalSlaDefaultHours);
        if (p.macroWeights) setWeights(p.macroWeights);
      }
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Gagal memuat data modul.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setNotice(null);
    loadActiveTab(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, tenantId, token]);

  const downloadOfficialReport = async (reportCode: string, format: 'pdf' | 'xlsx' | 'csv') => {
    try {
      const period = new Date().toISOString().slice(0, 7);
      const url = `/api/phase2/reports/export?tenantId=${encodeURIComponent(tenantId)}&reportCode=${encodeURIComponent(
        reportCode
      )}&format=${format}&currency=${encodeURIComponent(currency)}&periodCode=${encodeURIComponent(period)}`;
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error('Gagal mengunduh laporan.');
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = `${reportCode.toLowerCase()}_${period}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
      showMsg('ok', `Berhasil mengunduh ${reportCode} (${format.toUpperCase()}).`);
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Unduhan gagal.');
    }
  };

  const tabs: Array<{ id: HubTab; label: string; mod: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'schedules', label: 'Laporan Terjadwal & PDF', mod: 'Mod 37', icon: CalendarClock },
    { id: 'intercompany', label: 'Matriks Intercompany', mod: 'Mod 46', icon: GitMerge },
    { id: 'documents', label: 'Dokumen Enterprise', mod: 'Mod 50', icon: FileText },
    { id: 'automation', label: 'Notifikasi & Otomasi', mod: 'Mod 38', icon: Bell },
    { id: 'delegations', label: 'Delegasi & SLA', mod: 'Mod 45', icon: UserCheck },
    { id: 'preferences', label: 'Preferensi & Bobot Makro', mod: 'Mod 52/29', icon: Settings2 },
  ];

  const inputCls =
    'w-full px-3 py-2 text-xs rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#0B0F14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0D6EFD]/40';

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
              Enterprise Shared Modules Hub
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Pusat terpadu untuk pelaporan terjadwal &amp; PDF resmi, matriks kepemilikan intercompany, registri dokumen, otomasi notifikasi, delegasi approval, dan konfigurasi bobot makro.
            </p>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
            Terintegrasi penuh · Audit Trail Append-Only · Multi-Tenant
          </span>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0F14] border border-[#DCE3EC] dark:border-[#293544]">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white dark:bg-[#151D27] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-lg border px-4 py-2.5 text-xs ${
            notice.tone === 'ok'
              ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* TAB 1: SCHEDULED REPORTS (MODULE 37) */}
      {tab === 'schedules' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Buat Jadwal Laporan Otomatis</h3>
              <button
                type="button"
                onClick={() => downloadOfficialReport(schedCode, 'pdf')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#DCE3EC] dark:border-[#293544] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1B2633]"
              >
                <Download className="w-3.5 h-3.5" />
                Unduh PDF 1.4 Sekarang
              </button>
            </div>
            <form
              className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-3"
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const recipients = schedRecipients
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean);
                  await apiFetch(`/api/enterprise/scheduled-reports?tenantId=${encodeURIComponent(tenantId)}`, {
                    method: 'POST',
                    token,
                    body: JSON.stringify({
                      title: schedTitle,
                      reportCode: schedCode,
                      frequency: schedFreq,
                      outputFormat: schedFmt,
                      currencyCode: currency,
                      recipients,
                    }),
                  });
                  showMsg('ok', 'Jadwal laporan berhasil dibuat.');
                  setSchedRecipients('');
                  loadActiveTab('schedules');
                } catch (err) {
                  showMsg('err', err instanceof Error ? err.message : 'Gagal membuat jadwal.');
                }
              }}
            >
              <div className="xl:col-span-2">
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Nama Jadwal</label>
                <input className={inputCls} value={schedTitle} onChange={(e) => setSchedTitle(e.target.value)} required />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Laporan</label>
                <select className={inputCls} value={schedCode} onChange={(e) => setSchedCode(e.target.value)}>
                  {REPORT_OPTIONS.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Frekuensi</label>
                <select
                  className={inputCls}
                  value={schedFreq}
                  onChange={(e) => setSchedFreq(e.target.value as typeof schedFreq)}
                >
                  <option value="DAILY">Harian</option>
                  <option value="WEEKLY">Mingguan</option>
                  <option value="MONTHLY">Bulanan</option>
                  <option value="QUARTERLY">Kuartalan</option>
                  <option value="ANNUAL">Tahunan</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Format</label>
                <select
                  className={inputCls}
                  value={schedFmt}
                  onChange={(e) => setSchedFmt(e.target.value as typeof schedFmt)}
                >
                  <option value="PDF">PDF (.pdf)</option>
                  <option value="XLSX">Excel (.xlsx)</option>
                  <option value="CSV">CSV (.csv)</option>
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#0D6EFD] text-white hover:bg-[#0B5ED7]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Simpan Jadwal
                </button>
              </div>
              <div className="md:col-span-2 xl:col-span-6">
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  Email Penerima (opsional, pisahkan koma)
                </label>
                <input
                  className={inputCls}
                  placeholder="cfo@perusahaan.co.id, treasury@perusahaan.co.id"
                  value={schedRecipients}
                  onChange={(e) => setSchedRecipients(e.target.value)}
                />
              </div>
            </form>
          </div>

          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#DCE3EC] dark:border-[#293544] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Daftar Jadwal Aktif ({schedules.length})</h3>
              {loading && <span className="text-xs text-slate-400">Memuat...</span>}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-[#111821] text-slate-600 dark:text-slate-300 border-b border-[#DCE3EC] dark:border-[#293544]">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-medium">Judul</th>
                    <th className="text-left px-4 py-2.5 font-medium">Laporan</th>
                    <th className="text-left px-4 py-2.5 font-medium">Frekuensi · Format</th>
                    <th className="text-left px-4 py-2.5 font-medium">Eksekusi Berikutnya</th>
                    <th className="text-left px-4 py-2.5 font-medium">Status</th>
                    <th className="text-right px-4 py-2.5 font-medium">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3EC] dark:divide-[#293544]">
                  {schedules.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-slate-500 dark:text-slate-400">
                        Belum ada jadwal laporan. Tambahkan jadwal pertama di formulir atas.
                      </td>
                    </tr>
                  ) : (
                    schedules.map((s) => (
                      <tr key={String(s.id)} className="hover:bg-slate-50 dark:hover:bg-[#1B2633]">
                        <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">{String(s.title)}</td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">{String(s.report_code)}</td>
                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                          {String(s.frequency)} · {String(s.output_format)} · {String(s.currency_code)}
                        </td>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {String(s.next_run_at || '-').slice(0, 16)}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className={s.is_active ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-500'}>
                            {s.is_active ? 'Aktif' : 'Dijeda'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const r = await apiFetch<{ rowCount: number; checksumSha256: string; deliveryNote: string }>(
                                  `/api/enterprise/scheduled-reports/${String(s.id)}/run?tenantId=${encodeURIComponent(tenantId)}`,
                                  { method: 'POST', token }
                                );
                                showMsg('ok', `Eksekusi sukses (${r.rowCount} baris, SHA-256: ${r.checksumSha256.slice(0, 12)}…). ${r.deliveryNote}`);
                                loadActiveTab('schedules');
                              } catch (err) {
                                showMsg('err', err instanceof Error ? err.message : 'Gagal menjalankan jadwal.');
                              }
                            }}
                            className="inline-flex items-center gap-1 text-[#0D6EFD] hover:underline"
                          >
                            <Play className="w-3 h-3" />
                            Jalankan
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              downloadOfficialReport(
                                String(s.report_code),
                                String(s.output_format).toLowerCase() as 'pdf' | 'xlsx' | 'csv'
                              )
                            }
                            className="text-slate-600 dark:text-slate-300 hover:underline"
                          >
                            Unduh
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(
                                `/api/enterprise/scheduled-reports/${String(s.id)}?tenantId=${encodeURIComponent(tenantId)}`,
                                { method: 'DELETE', token }
                              );
                              showMsg('ok', 'Jadwal laporan dihapus.');
                              loadActiveTab('schedules');
                            }}
                            className="text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center"
                            aria-label="Hapus jadwal"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {runs.length > 0 && (
            <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] overflow-hidden">
              <div className="px-5 py-3 border-b border-[#DCE3EC] dark:border-[#293544]">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Riwayat Eksekusi Terbaru</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-[#111821] text-slate-600 dark:text-slate-300 border-b border-[#DCE3EC] dark:border-[#293544]">
                    <tr>
                      <th className="text-left px-4 py-2 font-medium">Waktu</th>
                      <th className="text-left px-4 py-2 font-medium">Laporan</th>
                      <th className="text-right px-4 py-2 font-medium">Baris</th>
                      <th className="text-left px-4 py-2 font-medium">Checksum SHA-256</th>
                      <th className="text-left px-4 py-2 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE3EC] dark:divide-[#293544]">
                    {runs.slice(0, 10).map((r) => (
                      <tr key={String(r.id)}>
                        <td className="px-4 py-2 font-mono tabular-nums text-slate-500">{String(r.executed_at).slice(0, 19)}</td>
                        <td className="px-4 py-2">{String(r.report_code)} · {String(r.output_format)}</td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums">{Number(r.row_count ?? 0)}</td>
                        <td className="px-4 py-2 font-mono text-[11px] text-slate-500">{String(r.checksum_sha256 || '-').slice(0, 18)}</td>
                        <td className="px-4 py-2 text-emerald-600 dark:text-emerald-400 font-medium">{String(r.status)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: INTERCOMPANY OWNERSHIP MATRIX (MODULE 46) */}
      {tab === 'intercompany' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Tambah Relasi Kepemilikan Intercompany</h3>
            <form
              className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-3"
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await apiFetch(`/api/enterprise/intercompany-matrix?tenantId=${encodeURIComponent(tenantId)}`, {
                    method: 'POST',
                    token,
                    body: JSON.stringify({
                      parentCompanyId: icParent,
                      childCompanyId: icChild,
                      relationshipType: icType,
                      ownershipPct: Number(icPct),
                      eliminationMethod: icElim,
                      defaultSettlementCurrency: currency,
                      creditLimitDecimal: icLimit || '0',
                    }),
                  });
                  showMsg('ok', 'Relasi kepemilikan intercompany tersimpan.');
                  loadActiveTab('intercompany');
                } catch (err) {
                  showMsg('err', err instanceof Error ? err.message : 'Gagal menyimpan relasi.');
                }
              }}
            >
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Entitas Induk</label>
                <select className={inputCls} value={icParent} onChange={(e) => setIcParent(e.target.value)} required>
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Entitas Anak / Terkait</label>
                <select className={inputCls} value={icChild} onChange={(e) => setIcChild(e.target.value)} required>
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Jenis Relasi</label>
                <select className={inputCls} value={icType} onChange={(e) => setIcType(e.target.value)}>
                  <option value="HOLDING_SUBSIDIARY">Holding – Anak</option>
                  <option value="FELLOW_SUBSIDIARY">Sesama Anak</option>
                  <option value="JOINT_VENTURE">Joint Venture</option>
                  <option value="ASSOCIATE">Entitas Asosiasi</option>
                  <option value="BRANCH_ALLOCATION">Alokasi Cabang</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Kepemilikan (%)</label>
                <input type="number" min={0} max={100} step="0.01" className={inputCls} value={icPct} onChange={(e) => setIcPct(e.target.value)} required />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Metode Eliminasi</label>
                <select className={inputCls} value={icElim} onChange={(e) => setIcElim(e.target.value)}>
                  <option value="FULL">Eliminasi Penuh</option>
                  <option value="PROPORTIONAL">Proporsional</option>
                  <option value="EQUITY">Metode Ekuitas</option>
                  <option value="NONE">Tanpa Eliminasi</option>
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#0D6EFD] text-white hover:bg-[#0B5ED7]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Relasi
                </button>
              </div>
              <div className="md:col-span-2">
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Batas Kredit IC ({currency})</label>
                <input className={inputCls} value={icLimit} onChange={(e) => setIcLimit(e.target.value)} placeholder="0" />
              </div>
            </form>
          </div>

          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-[#111821] text-slate-600 dark:text-slate-300 border-b border-[#DCE3EC] dark:border-[#293544]">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-medium">Entitas Induk</th>
                    <th className="text-left px-4 py-2.5 font-medium">Entitas Anak / Terkait</th>
                    <th className="text-left px-4 py-2.5 font-medium">Jenis</th>
                    <th className="text-right px-4 py-2.5 font-medium">Kepemilikan</th>
                    <th className="text-left px-4 py-2.5 font-medium">Eliminasi</th>
                    <th className="text-right px-4 py-2.5 font-medium">Limit Kredit</th>
                    <th className="text-right px-4 py-2.5 font-medium">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3EC] dark:divide-[#293544]">
                  {icRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-6 text-center text-slate-500 dark:text-slate-400">
                        Belum ada relasi kepemilikan terdaftar.
                      </td>
                    </tr>
                  ) : (
                    icRows.map((r) => (
                      <tr key={String(r.id)}>
                        <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">{String(r.parent_company_name)}</td>
                        <td className="px-4 py-2.5 text-slate-700 dark:text-slate-200">{String(r.child_company_name)}</td>
                        <td className="px-4 py-2.5 text-slate-500 dark:text-slate-400">{String(r.relationship_type)}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">{Number(r.ownership_pct).toFixed(2)}%</td>
                        <td className="px-4 py-2.5">{String(r.elimination_method)}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {formatCurrencyDisplay(String(r.credit_limit_decimal || '0'), String(r.default_settlement_currency || currency))}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(
                                `/api/enterprise/intercompany-matrix/${String(r.id)}?tenantId=${encodeURIComponent(tenantId)}`,
                                { method: 'DELETE', token }
                              );
                              showMsg('ok', 'Relasi intercompany dihapus.');
                              loadActiveTab('intercompany');
                            }}
                            className="text-rose-600 dark:text-rose-400 hover:underline"
                          >
                            Hapus
                          </button>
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

      {/* TAB 3: DOCUMENT MANAGEMENT (MODULE 50) */}
      {tab === 'documents' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Daftarkan Dokumen Korporasi</h3>
            <form
              className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-3"
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await apiFetch(`/api/enterprise/documents?tenantId=${encodeURIComponent(tenantId)}`, {
                    method: 'POST',
                    token,
                    body: JSON.stringify({
                      title: docTitle,
                      fileName: docFileName,
                      category: docCategory,
                      accessLevel: docAccess,
                      versionNumber: Number(docVersion) || 1,
                      notes: docNotes,
                    }),
                  });
                  setDocTitle('');
                  setDocFileName('');
                  setDocNotes('');
                  showMsg('ok', 'Dokumen terdaftar dengan checksum SHA-256.');
                  loadActiveTab('documents');
                } catch (err) {
                  showMsg('err', err instanceof Error ? err.message : 'Gagal mendaftarkan dokumen.');
                }
              }}
            >
              <div className="xl:col-span-2">
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Judul Dokumen</label>
                <input className={inputCls} value={docTitle} onChange={(e) => setDocTitle(e.target.value)} placeholder="Perjanjian Fasilitas Kredit 2026" required />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Nama File</label>
                <input className={inputCls} value={docFileName} onChange={(e) => setDocFileName(e.target.value)} placeholder="facility-agreement-v1.pdf" required />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Kategori</label>
                <select className={inputCls} value={docCategory} onChange={(e) => setDocCategory(e.target.value)}>
                  <option value="CONTRACT">Kontrak</option>
                  <option value="INVOICE">Faktur</option>
                  <option value="BANK_STATEMENT">Rekening Koran</option>
                  <option value="APPROVAL">Dokumen Persetujuan</option>
                  <option value="LOAN_AGREEMENT">Perjanjian Pinjaman</option>
                  <option value="POLICY">Kebijakan Treasury</option>
                  <option value="REPORT">Laporan Resmi</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Akses · Versi</label>
                <div className="flex gap-1.5">
                  <select className={inputCls} value={docAccess} onChange={(e) => setDocAccess(e.target.value)}>
                    <option value="COMPANY">Company</option>
                    <option value="TENANT">Tenant</option>
                    <option value="RESTRICTED">Restricted</option>
                    <option value="CONFIDENTIAL">Confidential</option>
                  </select>
                  <input type="number" min={1} className="w-16 px-2 py-2 text-xs rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#0B0F14]" value={docVersion} onChange={(e) => setDocVersion(e.target.value)} />
                </div>
              </div>
              <div className="flex items-end">
                <button type="submit" className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#0D6EFD] text-white hover:bg-[#0B5ED7]">
                  <Plus className="w-3.5 h-3.5" />
                  Simpan
                </button>
              </div>
            </form>
          </div>

          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] overflow-hidden">
            <div className="px-5 py-3 border-b border-[#DCE3EC] dark:border-[#293544] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Registri Dokumen ({docs.length}) · Lampiran Transaksi Kas ({txAttachments.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-[#111821] text-slate-600 dark:text-slate-300 border-b border-[#DCE3EC] dark:border-[#293544]">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-medium">Judul</th>
                    <th className="text-left px-4 py-2.5 font-medium">File</th>
                    <th className="text-left px-4 py-2.5 font-medium">Kategori · Akses</th>
                    <th className="text-left px-4 py-2.5 font-medium">Versi</th>
                    <th className="text-left px-4 py-2.5 font-medium">Status</th>
                    <th className="text-right px-4 py-2.5 font-medium">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3EC] dark:divide-[#293544]">
                  {docs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-slate-500 dark:text-slate-400">
                        Belum ada dokumen korporasi terdaftar.
                      </td>
                    </tr>
                  ) : (
                    docs.map((d) => (
                      <tr key={String(d.id)}>
                        <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">{String(d.title)}</td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">{String(d.file_name)}</td>
                        <td className="px-4 py-2.5 text-slate-500 dark:text-slate-400">{String(d.category)} · {String(d.access_level)}</td>
                        <td className="px-4 py-2.5 font-mono tabular-nums">v{Number(d.version_number ?? 1)}</td>
                        <td className="px-4 py-2.5">{String(d.status)}</td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              const nextStatus = d.status === 'ACTIVE' ? 'ARCHIVED' : 'ACTIVE';
                              await apiFetch(
                                `/api/enterprise/documents/${String(d.id)}/status?tenantId=${encodeURIComponent(tenantId)}`,
                                { method: 'PATCH', token, body: JSON.stringify({ status: nextStatus }) }
                              );
                              loadActiveTab('documents');
                            }}
                            className="text-[#0D6EFD] hover:underline"
                          >
                            {d.status === 'ACTIVE' ? 'Arsipkan' : 'Aktifkan'}
                          </button>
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

      {/* TAB 4: NOTIFICATION & AUTOMATION RULES (MODULE 38) */}
      {tab === 'automation' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Tambah Aturan Notifikasi &amp; Eskalasi</h3>
            <form
              className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-3"
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await apiFetch(`/api/enterprise/automation-rules?tenantId=${encodeURIComponent(tenantId)}`, {
                    method: 'POST',
                    token,
                    body: JSON.stringify({
                      name: ruleName,
                      channel: ruleChannel,
                      eventType: ruleEvent,
                      thresholdValue: ruleThreshold,
                      escalationRole: ruleRole,
                      webhookUrl: ruleWebhook,
                    }),
                  });
                  setRuleName('');
                  setRuleWebhook('');
                  showMsg('ok', 'Aturan otomasi notifikasi berhasil disimpan.');
                  loadActiveTab('automation');
                } catch (err) {
                  showMsg('err', err instanceof Error ? err.message : 'Gagal menyimpan aturan.');
                }
              }}
            >
              <div className="xl:col-span-2">
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Nama Aturan</label>
                <input className={inputCls} value={ruleName} onChange={(e) => setRuleName(e.target.value)} placeholder="Alert Defisit Kas Harian" required />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Kanal</label>
                <select className={inputCls} value={ruleChannel} onChange={(e) => setRuleChannel(e.target.value as typeof ruleChannel)}>
                  <option value="IN_APP">In-App</option>
                  <option value="EMAIL">Email (SMTP)</option>
                  <option value="WEBHOOK">Webhook HTTPS</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Jenis Kejadian</label>
                <select className={inputCls} value={ruleEvent} onChange={(e) => setRuleEvent(e.target.value)}>
                  <option value="CASH_WARNING">Cash Warning</option>
                  <option value="LIQUIDITY_ALERT">Liquidity Alert</option>
                  <option value="APPROVAL_REQUEST">Approval Request</option>
                  <option value="APPROVAL_RESULT">Approval Result</option>
                  <option value="PAYMENT_REMINDER">Payment Reminder</option>
                  <option value="COLLECTION_REMINDER">Collection Reminder</option>
                  <option value="DEBT_MATURITY">Debt Maturity</option>
                  <option value="FORECAST_DEVIATION">Forecast Deviation</option>
                  <option value="MACRO_RISK">Macro Risk Alert</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Role Eskalasi</label>
                <input className={inputCls} value={ruleRole} onChange={(e) => setRuleRole(e.target.value)} />
              </div>
              <div className="flex items-end">
                <button type="submit" className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#0D6EFD] text-white hover:bg-[#0B5ED7]">
                  <Plus className="w-3.5 h-3.5" />
                  Simpan
                </button>
              </div>
              {ruleChannel === 'WEBHOOK' && (
                <div className="xl:col-span-4">
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">URL Webhook (HTTPS publik, dilindungi SSRF guard)</label>
                  <input className={inputCls} value={ruleWebhook} onChange={(e) => setRuleWebhook(e.target.value)} placeholder="https://hooks.example.com/ctms-alerts" required />
                </div>
              )}
              <div className="xl:col-span-2">
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Kondisi Ambang</label>
                <input className={inputCls} value={ruleThreshold} onChange={(e) => setRuleThreshold(e.target.value)} />
              </div>
            </form>
          </div>

          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-[#111821] text-slate-600 dark:text-slate-300 border-b border-[#DCE3EC] dark:border-[#293544]">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-medium">Nama Aturan</th>
                    <th className="text-left px-4 py-2.5 font-medium">Kanal · Event</th>
                    <th className="text-left px-4 py-2.5 font-medium">Eskalasi</th>
                    <th className="text-right px-4 py-2.5 font-medium">Dipicu</th>
                    <th className="text-right px-4 py-2.5 font-medium">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3EC] dark:divide-[#293544]">
                  {rules.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-slate-500 dark:text-slate-400">
                        Belum ada aturan otomasi notifikasi.
                      </td>
                    </tr>
                  ) : (
                    rules.map((r) => (
                      <tr key={String(r.id)}>
                        <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">{String(r.name)}</td>
                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{String(r.channel)} · {String(r.event_type)}</td>
                        <td className="px-4 py-2.5 text-slate-500 dark:text-slate-400">{String(r.escalation_role)}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">{Number(r.trigger_count ?? 0)}x</td>
                        <td className="px-4 py-2.5 text-right space-x-2">
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await apiFetch<{ note: string }>(
                                `/api/enterprise/automation-rules/${String(r.id)}/test?tenantId=${encodeURIComponent(tenantId)}`,
                                { method: 'POST', token }
                              );
                              showMsg('ok', res.note);
                              loadActiveTab('automation');
                            }}
                            className="text-[#0D6EFD] hover:underline"
                          >
                            Uji
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(
                                `/api/enterprise/automation-rules/${String(r.id)}?tenantId=${encodeURIComponent(tenantId)}`,
                                { method: 'DELETE', token }
                              );
                              loadActiveTab('automation');
                            }}
                            className="text-rose-600 dark:text-rose-400 hover:underline"
                          >
                            Hapus
                          </button>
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

      {/* TAB 5: APPROVAL DELEGATIONS & SLA (MODULE 45) */}
      {tab === 'delegations' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Atur Delegasi Persetujuan &amp; SLA</h3>
            <form
              className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-3"
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await apiFetch(`/api/enterprise/approval-delegations?tenantId=${encodeURIComponent(tenantId)}`, {
                    method: 'POST',
                    token,
                    body: JSON.stringify({
                      delegateUserId: delUser,
                      moduleScope: delScope,
                      maxAmountDecimal: delMaxAmt || '0',
                      slaHours: Number(delSla) || 24,
                      validFrom: delFrom,
                      validTo: delTo,
                      reason: delReason,
                    }),
                  });
                  setDelReason('');
                  showMsg('ok', 'Delegasi persetujuan berhasil diaktifkan.');
                  loadActiveTab('delegations');
                } catch (err) {
                  showMsg('err', err instanceof Error ? err.message : 'Gagal membuat delegasi.');
                }
              }}
            >
              <div className="xl:col-span-2">
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Penerima Delegasi</label>
                <select className={inputCls} value={delUser} onChange={(e) => setDelUser(e.target.value)} required>
                  {tenantUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name} ({u.email})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Cakupan Modul</label>
                <select className={inputCls} value={delScope} onChange={(e) => setDelScope(e.target.value)}>
                  <option value="ALL">Semua Modul</option>
                  <option value="CASH">Manajemen Kas</option>
                  <option value="TREASURY">Treasury</option>
                  <option value="BUDGET">Anggaran</option>
                  <option value="PAYMENT">Pembayaran AP</option>
                  <option value="CONSOLIDATION">Konsolidasi</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">SLA (Jam)</label>
                <input type="number" min={1} max={720} className={inputCls} value={delSla} onChange={(e) => setDelSla(e.target.value)} />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Mulai – Selesai</label>
                <div className="flex gap-1">
                  <input type="date" className={inputCls} value={delFrom} onChange={(e) => setDelFrom(e.target.value)} required />
                  <input type="date" className={inputCls} value={delTo} onChange={(e) => setDelTo(e.target.value)} required />
                </div>
              </div>
              <div className="flex items-end">
                <button type="submit" className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#0D6EFD] text-white hover:bg-[#0B5ED7]">
                  <Plus className="w-3.5 h-3.5" />
                  Aktifkan
                </button>
              </div>
              <div className="xl:col-span-2">
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Limit Nominal Maks ({currency})</label>
                <input className={inputCls} value={delMaxAmt} onChange={(e) => setDelMaxAmt(e.target.value)} />
              </div>
              <div className="xl:col-span-4">
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Alasan Delegasi</label>
                <input className={inputCls} value={delReason} onChange={(e) => setDelReason(e.target.value)} placeholder="Perjalanan dinas / cuti tahunan" required />
              </div>
            </form>
          </div>

          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-[#111821] text-slate-600 dark:text-slate-300 border-b border-[#DCE3EC] dark:border-[#293544]">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-medium">Pemberi -&gt; Penerima</th>
                    <th className="text-left px-4 py-2.5 font-medium">Modul · SLA</th>
                    <th className="text-left px-4 py-2.5 font-medium">Masa Berlaku</th>
                    <th className="text-left px-4 py-2.5 font-medium">Alasan</th>
                    <th className="text-right px-4 py-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3EC] dark:divide-[#293544]">
                  {delegations.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-slate-500 dark:text-slate-400">
                        Belum ada delegasi persetujuan terdaftar.
                      </td>
                    </tr>
                  ) : (
                    delegations.map((d) => (
                      <tr key={String(d.id)}>
                        <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">
                          {String(d.delegator_name)} -&gt; {String(d.delegate_name)}
                        </td>
                        <td className="px-4 py-2.5 font-mono tabular-nums">{String(d.module_scope)} · {Number(d.sla_hours)} jam</td>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-slate-500">{String(d.valid_from)} s/d {String(d.valid_to)}</td>
                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{String(d.reason)}</td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(
                                `/api/enterprise/approval-delegations/${String(d.id)}?tenantId=${encodeURIComponent(tenantId)}`,
                                { method: 'PATCH', token, body: JSON.stringify({ isActive: !d.is_active }) }
                              );
                              loadActiveTab('delegations');
                            }}
                            className={d.is_active ? 'text-emerald-600 dark:text-emerald-400 hover:underline' : 'text-slate-500 hover:underline'}
                          >
                            {d.is_active ? 'Aktif (Cabut)' : 'Nonaktif'}
                          </button>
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

      {/* TAB 6: SYSTEM PREFERENCES & MACRO IMPACT WEIGHTS (MODULE 52 & 29) */}
      {tab === 'preferences' && (
        <form
          className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-5"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await apiFetch(`/api/enterprise/preferences?tenantId=${encodeURIComponent(tenantId)}`, {
                method: 'PUT',
                token,
                body: JSON.stringify({
                  defaultBaseCurrency: prefCurrency,
                  fiscalYearStartMonth: Number(prefFiscalMonth),
                  timezone: prefTz,
                  locale: prefLocale,
                  dateFormat: prefDateFmt,
                  approvalSlaDefaultHours: Number(prefSlaHours),
                  macroWeights: weights,
                  featureFlags: {
                    scheduledReports: true,
                    pdfExport: true,
                    globalSearch: true,
                    aiRecommendations: true,
                    extendedDashboards: true,
                  },
                }),
              });
              showMsg('ok', 'Preferensi sistem & bobot Macro Impact Scoring berhasil disimpan.');
            } catch (err) {
              showMsg('err', err instanceof Error ? err.message : 'Gagal menyimpan preferensi.');
            }
          }}
        >
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Konfigurasi Organisasi &amp; Lokalisasi</h3>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Base Currency Default</label>
                <select className={inputCls} value={prefCurrency} onChange={(e) => setPrefCurrency(e.target.value as CurrencyCode)}>
                  {(['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'GBP', 'AUD', 'CNY'] as CurrencyCode[]).map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Awal Tahun Fiskal (Bulan)</label>
                <input type="number" min={1} max={12} className={inputCls} value={prefFiscalMonth} onChange={(e) => setPrefFiscalMonth(Number(e.target.value))} />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Zona Waktu</label>
                <input className={inputCls} value={prefTz} onChange={(e) => setPrefTz(e.target.value)} />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Locale</label>
                <select className={inputCls} value={prefLocale} onChange={(e) => setPrefLocale(e.target.value as typeof prefLocale)}>
                  <option value="id-ID">Indonesia (id-ID)</option>
                  <option value="en-US">English US (en-US)</option>
                  <option value="en-SG">English SG (en-SG)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Format Tanggal</label>
                <select className={inputCls} value={prefDateFmt} onChange={(e) => setPrefDateFmt(e.target.value as typeof prefDateFmt)}>
                  <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                  <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                  <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">SLA Persetujuan Default (Jam)</label>
                <input type="number" min={1} max={720} className={inputCls} value={prefSlaHours} onChange={(e) => setPrefSlaHours(Number(e.target.value))} />
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-[#DCE3EC] dark:border-[#293544]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Bobot Model Macro Impact Scoring (Module 29)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Total bobot wajib tepat 100% (default: 25 / 20 / 20 / 10 / 10 / 15).
                </p>
              </div>
              <span
                className={`text-xs font-mono font-semibold tabular-nums ${
                  weightSum === 100 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                Total: {weightSum}%
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {(
                [
                  ['exposure', 'Exposure (%)'],
                  ['probability', 'Probability (%)'],
                  ['severity', 'Severity (%)'],
                  ['urgency', 'Urgency (%)'],
                  ['duration', 'Duration (%)'],
                  ['industryRelevance', 'Industry Rel. (%)'],
                ] as const
              ).map(([key, label]) => (
                <div key={key}>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">{label}</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    className={`${inputCls} font-mono tabular-nums`}
                    value={weights[key]}
                    onChange={(e) => setWeights((prev) => ({ ...prev, [key]: Number(e.target.value) || 0 }))}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() =>
                setWeights({ exposure: 25, probability: 20, severity: 20, urgency: 10, duration: 10, industryRelevance: 15 })
              }
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[#DCE3EC] dark:border-[#293544] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1B2633]"
            >
              Reset Bobot Default
            </button>
            <button
              type="submit"
              disabled={weightSum !== 100}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-[#0D6EFD] text-white hover:bg-[#0B5ED7] disabled:opacity-50"
            >
              Simpan Preferensi
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
