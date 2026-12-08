import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CalendarDays,
  Check,
  Clock,
  Plus,
  RefreshCw,
  Repeat,
  X as XIcon,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch, ApiError } from '../../lib/apiClient';
import { formatCompactNumber } from '../../lib/charts/chartTheme';
import { formatCurrencyDisplay } from '../../lib/financial-engine/decimalUtils';
import { BankAccount, Company, CurrencyCode } from '../../types/ctms';
import { EmptyState, KpiCard, StatusBadge } from '../../components/UiPrimitives';

interface UnifiedCalendarEvent {
  id: string;
  companyId: string;
  title: string;
  eventType: string;
  sourceModule: string;
  sourceRecordId: string | null;
  counterparty: string;
  direction: 'INFLOW' | 'OUTFLOW' | 'TRANSFER';
  category: 'OPERATING' | 'INVESTING' | 'FINANCING';
  currencyCode: CurrencyCode;
  amountDecimal: string;
  amountReportingDecimal: string;
  scheduledDate: string;
  originalDate: string;
  status: string;
  isRecurring: boolean;
  isOverdue: boolean;
  notes: string;
  canTransition: boolean;
}

interface DailyProjectionRow {
  date: string;
  openingBalance: string;
  inflow: string;
  outflow: string;
  netCashFlow: string;
  closingBalance: string;
  belowMinimum: boolean;
  eventCount: number;
}

interface CashCalendarOverviewPayload {
  events: UnifiedCalendarEvent[];
  dailyProjection: DailyProjectionRow[];
  recurringRules: Array<Record<string, unknown>>;
  reminders: Array<Record<string, unknown>>;
  shortageDates: Array<{ date: string; projectedBalance: string; threshold: string; shortfall: string }>;
  minimumCashThreshold: string;
  currentAvailableCash: string;
}

type CalendarGranularityView = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

export const CashCalendarView: React.FC<{
  token: string;
  tenantId: string;
  companies: Company[];
  selectedCompanyId: string | null;
  accounts: BankAccount[];
  reportingCurrency: CurrencyCode;
  onRefreshGlobal: () => void;
}> = ({
  token,
  tenantId,
  companies,
  selectedCompanyId,
  accounts,
  reportingCurrency,
  onRefreshGlobal,
}) => {
  const [viewMode, setViewMode] = useState<CalendarGranularityView>('MONTHLY');
  const [startDate, setStartDate] = useState('2026-11-01');
  const [endDate, setEndDate] = useState('2027-02-28');
  const [focusDate, setFocusDate] = useState('2026-11-29');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [data, setData] = useState<CashCalendarOverviewPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Manual Event Form
  const [showEventForm, setShowEventForm] = useState(false);
  const [evTitle, setEvTitle] = useState('');
  const [evType, setEvType] = useState('MANUAL');
  const [evCounterparty, setEvCounterparty] = useState('');
  const [evDirection, setEvDirection] = useState<'INFLOW' | 'OUTFLOW' | 'TRANSFER'>('OUTFLOW');
  const [evCategory, setEvCategory] = useState<'OPERATING' | 'INVESTING' | 'FINANCING'>('OPERATING');
  const [evCur, setEvCur] = useState<CurrencyCode>(reportingCurrency);
  const [evAmount, setEvAmount] = useState('25000000.00');
  const [evDate, setEvDate] = useState('2026-12-05');
  const [evBankId, setEvBankId] = useState('');
  const [evRemDays, setEvRemDays] = useState(3);
  const [evNotes, setEvNotes] = useState('');

  // Recurring Rule Form
  const [showRecurringForm, setShowRecurringForm] = useState(false);
  const [recName, setRecName] = useState('');
  const [recType, setRecType] = useState<'PAYROLL' | 'TAX' | 'RENT' | 'UTILITY' | 'LOAN_INSTALLMENT' | 'DEPOSIT_INTEREST' | 'SUBSCRIPTION' | 'OTHER'>('RENT');
  const [recDir, setRecDir] = useState<'INFLOW' | 'OUTFLOW'>('OUTFLOW');
  const [recCat, setRecCat] = useState<'OPERATING' | 'INVESTING' | 'FINANCING'>('OPERATING');
  const [recLineType, setRecLineType] = useState('OPERATING_EXPENSE');
  const [recCounterparty, setRecCounterparty] = useState('');
  const [recCur, setRecCur] = useState<CurrencyCode>(reportingCurrency);
  const [recAmount, setRecAmount] = useState('35000000.00');
  const [recFreq, setRecFreq] = useState<'WEEKLY' | 'BIWEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'ANNUAL'>('MONTHLY');
  const [recStartDate, setRecStartDate] = useState('2026-12-01');
  const [recOccurrences, setRecOccurrences] = useState(4);

  // Inline Reschedule Target
  const [rescheduleTargetId, setRescheduleTargetId] = useState<string | null>(null);
  const [rescheduleNewDate, setRescheduleNewDate] = useState('2026-12-10');

  const activeCompanyId = selectedCompanyId || companies[0]?.id || '';
  const companyAccounts = accounts.filter((a) => !selectedCompanyId || a.companyId === selectedCompanyId);

  const loadCalendar = async () => {
    if (!token || !tenantId) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        tenantId,
        startDate,
        endDate,
        currency: reportingCurrency,
        todayDate: focusDate,
      });
      if (selectedCompanyId) qs.set('companyId', selectedCompanyId);
      const res = await apiFetch<CashCalendarOverviewPayload>(
        `/api/phase2/cash-calendar/overview?${qs.toString()}`,
        { token }
      );
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memuat kalender arus kas.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCalendar();
  }, [token, tenantId, selectedCompanyId, startDate, endDate, reportingCurrency, focusDate]);

  useEffect(() => {
    if (!evBankId && companyAccounts[0]) setEvBankId(companyAccounts[0].id);
  }, [companyAccounts.length]);

  const handleCreateManualEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId) return;
    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await apiFetch('/api/phase2/cash-calendar/events', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: activeCompanyId,
          bankAccountId: evBankId || null,
          title: evTitle,
          eventType: evType,
          counterparty: evCounterparty,
          direction: evDirection,
          category: evCategory,
          currencyCode: evCur,
          amountDecimal: evAmount,
          scheduledDate: evDate,
          reminderDaysBefore: evRemDays,
          notes: evNotes,
        },
      });
      setShowEventForm(false);
      setEvTitle('');
      setEvCounterparty('');
      setEvNotes('');
      setSuccessMsg('Agenda kalender kas dan pengingat otomatis berhasil ditambahkan.');
      await loadCalendar();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menambah agenda kalender kas.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateRecurring = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId) return;
    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await apiFetch<{ ruleId: string; generatedEventIds: string[] }>(
        '/api/phase2/cash-calendar/recurring',
        {
          method: 'POST',
          token,
          body: {
            tenantId,
            companyId: activeCompanyId,
            bankAccountId: evBankId || null,
            eventName: recName,
            eventType: recType,
            direction: recDir,
            category: recCat,
            directLineType: recLineType,
            counterparty: recCounterparty,
            currencyCode: recCur,
            amountDecimal: recAmount,
            frequency: recFreq,
            startDate: recStartDate,
            occurrencesCount: recOccurrences,
            reminderDaysBefore: 3,
          },
        }
      );
      setShowRecurringForm(false);
      setRecName('');
      setRecCounterparty('');
      setSuccessMsg(
        `Aturan kas berulang dibuat dan langsung men-generate ${res.generatedEventIds.length} agenda jatuh tempo.`
      );
      await loadCalendar();
      onRefreshGlobal();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membuat aturan kas berulang.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransitionEvent = async (
    eventId: string,
    action: 'COMPLETE' | 'CANCEL' | 'RESCHEDULE',
    newDate?: string
  ) => {
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      await apiFetch(`/api/phase2/cash-calendar/events/${eventId}/transition`, {
        method: 'POST',
        token,
        body: { action, newDate },
      });
      setRescheduleTargetId(null);
      setSuccessMsg(`Status agenda kas diperbarui (${action}).`);
      await loadCalendar();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui status agenda.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateReminder = async (reminderId: string, status: 'ACKNOWLEDGED' | 'DISMISSED') => {
    setError(null);
    try {
      await apiFetch(`/api/phase2/cash-calendar/reminders/${reminderId}`, {
        method: 'PATCH',
        token,
        body: { status },
      });
      await loadCalendar();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui status pengingat.');
    }
  };

  const filteredEvents = useMemo(() => {
    if (!data) return [];
    return data.events.filter((ev) => {
      if (statusFilter !== 'ALL' && ev.status !== statusFilter) return false;
      if (viewMode === 'DAILY') return ev.scheduledDate === focusDate;
      if (viewMode === 'WEEKLY') {
        const start = new Date(`${focusDate}T00:00:00Z`);
        const end = new Date(start);
        end.setUTCDate(end.getUTCDate() + 6);
        const endIso = end.toISOString().slice(0, 10);
        return ev.scheduledDate >= focusDate && ev.scheduledDate <= endIso;
      }
      return true;
    });
  }, [data, statusFilter, viewMode, focusDate]);

  const monthlyMatrix = useMemo(() => {
    if (!data) return [];
    const byMonth = new Map<string, { month: string; inflow: number; outflow: number; count: number }>();
    for (const ev of data.events) {
      if (ev.status === 'CANCELLED' || ev.direction === 'TRANSFER') continue;
      const m = ev.scheduledDate.slice(0, 7);
      const slot = byMonth.get(m) ?? { month: m, inflow: 0, outflow: 0, count: 0 };
      const amt = Number(ev.amountReportingDecimal || 0);
      if (ev.direction === 'INFLOW') slot.inflow += amt;
      else slot.outflow += amt;
      slot.count += 1;
      byMonth.set(m, slot);
    }
    return Array.from(byMonth.values()).sort((a, b) => a.month.localeCompare(b.month));
  }, [data]);

  const monthGridDays = useMemo(() => {
    const ym = focusDate.slice(0, 7);
    const [yStr, mStr] = ym.split('-');
    const year = Number(yStr);
    const month = Number(mStr) - 1;
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const firstWeekday = new Date(Date.UTC(year, month, 1)).getUTCDay();
    const cells: Array<{ iso: string | null; dayNum: number | null; events: UnifiedCalendarEvent[] }> = [];
    for (let i = 0; i < firstWeekday; i += 1) {
      cells.push({ iso: null, dayNum: null, events: [] });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const iso = `${ym}-${String(d).padStart(2, '0')}`;
      const dayEvents = (data?.events ?? []).filter((e) => e.scheduledDate === iso);
      cells.push({ iso, dayNum: d, events: dayEvents });
    }
    return cells;
  }, [focusDate, data]);

  const pendingReminders = useMemo(
    () => (data?.reminders ?? []).filter((r) => String(r.status) === 'PENDING' || String(r.status) === 'SENT'),
    [data]
  );

  const overdueCount = (data?.events ?? []).filter((e) => e.status === 'OVERDUE').length;

  return (
    <div className="space-y-6">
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

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Kas Tersedia Saat Ini"
          value={formatCurrencyDisplay(data?.currentAvailableCash ?? '0.00', reportingCurrency)}
          subtitle={`Tanggal acuan: ${focusDate}`}
          tone="positive"
        />
        <KpiCard
          title="Ambang Minimum Kas"
          value={formatCurrencyDisplay(data?.minimumCashThreshold ?? '0.00', reportingCurrency)}
          subtitle={
            (data?.shortageDates.length ?? 0) > 0
              ? `${data?.shortageDates.length} tanggal proyeksi di bawah minimum`
              : 'Proyeksi harian di atas ambang minimum'
          }
          tone={(data?.shortageDates.length ?? 0) > 0 ? 'danger' : 'neutral'}
        />
        <KpiCard
          title="Total Agenda & Jatuh Tempo"
          value={`${data?.events.length ?? 0} agenda`}
          subtitle={`Jatuh tempo lewat (OVERDUE): ${overdueCount}`}
          tone={overdueCount > 0 ? 'warning' : 'neutral'}
        />
        <KpiCard
          title="Aturan Kas Berulang Aktif"
          value={`${(data?.recurringRules ?? []).filter((r) => String(r.status) === 'ACTIVE').length} aturan`}
          subtitle={`Pengingat aktif: ${pendingReminders.length}`}
        />
      </div>

      {/* Shortage Alert Banner */}
      {data && data.shortageDates.length > 0 && (
        <div className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50/90 dark:bg-red-950/40 p-4 text-xs space-y-2">
          <div className="font-semibold text-red-800 dark:text-red-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>Peringatan Defisit Likuiditas Kalender ({data.shortageDates.length} Tanggal di Bawah Minimum Kas)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {data.shortageDates.slice(0, 6).map((sd) => (
              <div
                key={sd.date}
                className="rounded-lg border border-red-200 dark:border-red-900 bg-white dark:bg-[#151D27] px-3 py-2 flex items-center justify-between font-mono tabular-nums"
              >
                <span>{sd.date}</span>
                <span className="text-red-700 dark:text-red-400 font-semibold">
                  -{formatCurrencyDisplay(sd.shortfall, reportingCurrency)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Pending Cash Event Reminders */}
      {pendingReminders.length > 0 && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-2 text-xs">
          <div className="font-semibold text-amber-900 dark:text-amber-300 flex items-center gap-2">
            <Bell className="w-4 h-4" />
            <span>Pengingat Jatuh Tempo Kas ({pendingReminders.length})</span>
          </div>
          <div className="space-y-1.5">
            {pendingReminders.map((rem) => {
              const remId = String(rem.id);
              return (
                <div
                  key={remId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200/80 dark:border-amber-900/60 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <div>
                    <span className="font-mono text-[11px] text-amber-700 dark:text-amber-400 mr-2">
                      [{String(rem.remind_at)}]
                    </span>
                    <span className="text-slate-800 dark:text-slate-200">{String(rem.message)}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleUpdateReminder(remId, 'ACKNOWLEDGED')}
                      className="rounded border border-emerald-600 px-2 py-0.5 text-[11px] text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50"
                    >
                      Konfirmasi
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleUpdateReminder(remId, 'DISMISSED')}
                      className="rounded border border-slate-300 dark:border-slate-700 px-2 py-0.5 text-[11px]"
                    >
                      Tutup
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Controls & Action Bar */}
      <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            {(
              [
                { id: 'DAILY', label: 'Harian' },
                { id: 'WEEKLY', label: 'Mingguan' },
                { id: 'MONTHLY', label: 'Bulanan (Grid)' },
                { id: 'YEARLY', label: 'Tahunan' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setViewMode(m.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  viewMode === m.id
                    ? 'bg-white dark:bg-[#151D27] text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="date"
              value={focusDate}
              onChange={(e) => setFocusDate(e.target.value)}
              title="Tanggal Fokus Kalender"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 font-mono"
            />
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              title="Rentang Mulai"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 font-mono"
            />
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              title="Rentang Akhir"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 font-mono"
            />
            <button
              type="button"
              onClick={() => void loadCalendar()}
              disabled={loading}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-medium"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Segarkan
            </button>
            <button
              type="button"
              onClick={() => {
                setShowEventForm((v) => !v);
                setShowRecurringForm(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C81] px-3 py-1.5 font-medium text-white"
            >
              <Plus className="w-3.5 h-3.5" /> Agenda Manual
            </button>
            <button
              type="button"
              onClick={() => {
                setShowRecurringForm((v) => !v);
                setShowEventForm(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#0F4C81] text-[#0F4C81] dark:text-sky-400 dark:border-sky-500 px-3 py-1.5 font-medium"
            >
              <Repeat className="w-3.5 h-3.5" /> Jadwal Berulang
            </button>
          </div>
        </div>

        {/* Manual Calendar Event Form */}
        {showEventForm && (
          <form
            onSubmit={handleCreateManualEvent}
            className="p-4 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs"
          >
            <input
              required
              placeholder="Judul Agenda Kas (cth: Pajak PPh 25)"
              value={evTitle}
              onChange={(e) => setEvTitle(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
            />
            <input
              required
              placeholder="Pihak Lawan / Mitra"
              value={evCounterparty}
              onChange={(e) => setEvCounterparty(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
            />
            <select
              value={evDirection}
              onChange={(e) => setEvDirection(e.target.value as typeof evDirection)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
            >
              <option value="OUTFLOW">OUTFLOW (Kas Keluar)</option>
              <option value="INFLOW">INFLOW (Kas Masuk)</option>
              <option value="TRANSFER">TRANSFER</option>
            </select>
            <select
              value={evCategory}
              onChange={(e) => setEvCategory(e.target.value as typeof evCategory)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
            >
              <option value="OPERATING">OPERATING</option>
              <option value="INVESTING">INVESTING</option>
              <option value="FINANCING">FINANCING</option>
            </select>
            <select
              value={evType}
              onChange={(e) => setEvType(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
            >
              <option value="MANUAL">MANUAL</option>
              <option value="CAPEX">CAPEX</option>
              <option value="SCHEDULED_TRANSFER">SCHEDULED_TRANSFER</option>
              <option value="LOAN_MATURITY">LOAN_MATURITY</option>
              <option value="DEPOSIT_INTEREST">DEPOSIT_INTEREST</option>
            </select>
            <select
              value={evCur}
              onChange={(e) => setEvCur(e.target.value as CurrencyCode)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
            >
              {(['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'CNY', 'AUD', 'GBP'] as CurrencyCode[]).map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <input
              required
              placeholder="Nominal"
              value={evAmount}
              onChange={(e) => setEvAmount(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
            />
            <input
              required
              type="date"
              value={evDate}
              onChange={(e) => setEvDate(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
            />
            <input
              type="number"
              min={0}
              max={90}
              value={evRemDays}
              onChange={(e) => setEvRemDays(Number(e.target.value))}
              placeholder="Pengingat H- (hari)"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
            />
            <input
              placeholder="Catatan tambahan (opsional)"
              value={evNotes}
              onChange={(e) => setEvNotes(e.target.value)}
              className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowEventForm(false)} className="rounded-lg border border-slate-300 px-3 py-1.5">
                Batal
              </button>
              <button type="submit" disabled={submitting} className="rounded-lg bg-[#0F4C81] px-4 py-1.5 font-medium text-white">
                {submitting ? 'Menyimpan...' : 'Simpan Agenda'}
              </button>
            </div>
          </form>
        )}

        {/* Recurring Rule Form */}
        {showRecurringForm && (
          <form
            onSubmit={handleCreateRecurring}
            className="p-4 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs"
          >
            <input
              required
              placeholder="Nama Transaksi Berulang (cth: Payroll Bulanan)"
              value={recName}
              onChange={(e) => setRecName(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
            />
            <input
              required
              placeholder="Pihak Lawan / Karyawan / Landlord"
              value={recCounterparty}
              onChange={(e) => setRecCounterparty(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
            />
            <select
              value={recType}
              onChange={(e) => setRecType(e.target.value as typeof recType)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
            >
              <option value="PAYROLL">PAYROLL</option>
              <option value="TAX">TAX</option>
              <option value="RENT">RENT</option>
              <option value="UTILITY">UTILITY</option>
              <option value="SUBSCRIPTION">SUBSCRIPTION</option>
              <option value="LOAN_INSTALLMENT">LOAN_INSTALLMENT</option>
              <option value="DEPOSIT_INTEREST">DEPOSIT_INTEREST</option>
              <option value="OTHER">OTHER</option>
            </select>
            <select
              value={recFreq}
              onChange={(e) => setRecFreq(e.target.value as typeof recFreq)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
            >
              <option value="WEEKLY">WEEKLY</option>
              <option value="BIWEEKLY">BIWEEKLY</option>
              <option value="MONTHLY">MONTHLY</option>
              <option value="QUARTERLY">QUARTERLY</option>
              <option value="ANNUAL">ANNUAL</option>
            </select>
            <select
              value={recDir}
              onChange={(e) => setRecDir(e.target.value as typeof recDir)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
            >
              <option value="OUTFLOW">OUTFLOW</option>
              <option value="INFLOW">INFLOW</option>
            </select>
            <select
              value={recCat}
              onChange={(e) => setRecCat(e.target.value as typeof recCat)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
            >
              <option value="OPERATING">OPERATING</option>
              <option value="INVESTING">INVESTING</option>
              <option value="FINANCING">FINANCING</option>
            </select>
            <select
              value={recCur}
              onChange={(e) => setRecCur(e.target.value as CurrencyCode)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
            >
              {(['IDR', 'USD', 'SGD', 'EUR'] as CurrencyCode[]).map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <input
              required
              placeholder="Nominal per Siklus"
              value={recAmount}
              onChange={(e) => setRecAmount(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
            />
            <input
              required
              type="date"
              value={recStartDate}
              onChange={(e) => setRecStartDate(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
            />
            <input
              type="number"
              min={1}
              max={24}
              value={recOccurrences}
              onChange={(e) => setRecOccurrences(Number(e.target.value))}
              placeholder="Jumlah Periode Generate"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
            />
            <input
              placeholder="Line Type Arus Kas"
              value={recLineType}
              onChange={(e) => setRecLineType(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowRecurringForm(false)} className="rounded-lg border border-slate-300 px-3 py-1.5">
                Batal
              </button>
              <button type="submit" disabled={submitting} className="rounded-lg bg-[#0F4C81] px-4 py-1.5 font-medium text-white">
                {submitting ? 'Membuat...' : 'Generate Jadwal'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* MONTHLY CALENDAR GRID */}
      {viewMode === 'MONTHLY' && (
        <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-[#0F4C81]" />
              <span>Kalender Pergerakan Kas Bulanan ({focusDate.slice(0, 7)})</span>
            </h3>
            <span className="text-[11px] text-slate-500">Klik tanggal untuk fokus agenda harian</span>
          </div>
          <div className="grid grid-cols-7 gap-1.5 text-[11px] font-medium text-slate-500 text-center">
            {['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'].map((d) => (
              <div key={d} className="py-1">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {monthGridDays.map((cell, idx) => {
              if (!cell.iso || cell.dayNum === null) {
                return <div key={`empty-${idx}`} className="min-h-[82px] rounded-lg bg-slate-50/60 dark:bg-[#0B0F14]/40" />;
              }
              const isFocus = cell.iso === focusDate;
              const isShortage = data?.shortageDates.some((s) => s.date === cell.iso);
              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => setFocusDate(cell.iso!)}
                  className={`min-h-[82px] rounded-lg border p-1.5 text-left transition-colors flex flex-col justify-between ${
                    isShortage
                      ? 'border-red-400 bg-red-50/70 dark:bg-red-950/30'
                      : isFocus
                        ? 'border-[#0F4C81] bg-sky-50/70 dark:bg-sky-950/30'
                        : 'border-[#DCE3EC] dark:border-[#293544] hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] font-mono">
                    <span className={`font-semibold ${isFocus ? 'text-[#0F4C81] dark:text-sky-400' : 'text-slate-700 dark:text-slate-300'}`}>
                      {cell.dayNum}
                    </span>
                    {cell.events.length > 0 && (
                      <span className="text-[10px] text-slate-500">{cell.events.length} ev</span>
                    )}
                  </div>
                  <div className="space-y-0.5 mt-1">
                    {cell.events.slice(0, 2).map((ev) => (
                      <div
                        key={ev.id}
                        className={`truncate rounded px-1 py-0.5 text-[10px] font-mono ${
                          ev.status === 'OVERDUE'
                            ? 'bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-300'
                            : ev.direction === 'INFLOW'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300'
                        }`}
                      >
                        {ev.direction === 'INFLOW' ? '+' : '-'}{ev.title}
                      </div>
                    ))}
                    {cell.events.length > 2 && (
                      <div className="text-[10px] text-slate-500">+{cell.events.length - 2} lainnya</div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* YEARLY AGGREGATION */}
      {viewMode === 'YEARLY' && (
        <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Ringkasan Kalender Kas Tahunan Per Bulan</h3>
          {monthlyMatrix.length === 0 ? (
            <EmptyState title="Belum Ada Agenda Tahunan" description="Ubah rentang tanggal atau tambahkan agenda kas." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                    <th className="py-2 pr-3">Bulan</th>
                    <th className="py-2 px-3 text-right">Proyeksi Inflow</th>
                    <th className="py-2 px-3 text-right">Proyeksi Outflow</th>
                    <th className="py-2 px-3 text-right">Net Cash Flow</th>
                    <th className="py-2 pl-3 text-right">Jumlah Agenda</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                  {monthlyMatrix.map((m) => {
                    const net = m.inflow - m.outflow;
                    return (
                      <tr key={m.month}>
                        <td className="py-2.5 pr-3 font-medium">{m.month}</td>
                        <td className="py-2.5 px-3 text-right text-emerald-700 dark:text-emerald-400">
                          {formatCurrencyDisplay(String(m.inflow), reportingCurrency)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-red-700 dark:text-red-400">
                          {formatCurrencyDisplay(String(m.outflow), reportingCurrency)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold">
                          {formatCurrencyDisplay(String(net), reportingCurrency)}
                        </td>
                        <td className="py-2.5 pl-3 text-right">{m.count}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* DAILY PROJECTED BALANCE CURVE */}
      {data && data.dailyProjection.length > 0 && (
        <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Kurva Proyeksi Saldo Kas Harian ({reportingCurrency})
            </h3>
            <span className="text-[11px] font-mono text-slate-500">
              Minimum Threshold: {formatCurrencyDisplay(data.minimumCashThreshold, reportingCurrency)}
            </span>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={data.dailyProjection.map((row) => ({
                  date: row.date,
                  ClosingBalance: Number(row.closingBalance),
                }))}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => formatCompactNumber(Number(v), reportingCurrency)} />
                <Tooltip formatter={(val) => formatCurrencyDisplay(String(val ?? 0), reportingCurrency)} />
                <Area type="monotone" dataKey="ClosingBalance" stroke="#0F4C81" fill="#0F4C81" fillOpacity={0.14} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* UNIFIED CASH EVENTS TABLE */}
      <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Daftar Terkonsolidasi Agenda & Jatuh Tempo Kas ({filteredEvents.length})
            </h3>
            <p className="text-xs text-slate-500">
              Menggabungkan tagihan AR, kewajiban AP &amp; Payment Plan, cicilan pinjaman, deposito, transaksi berulang, dan agenda manual. Item lewat jatuh tempo tetap berstatus OVERDUE.
            </p>
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5 text-xs"
          >
            <option value="ALL">Semua Status</option>
            <option value="OVERDUE">OVERDUE (Terlambat)</option>
            <option value="DUE_TODAY">DUE_TODAY</option>
            <option value="UPCOMING">UPCOMING</option>
            <option value="PLANNED">PLANNED</option>
            <option value="RESCHEDULED">RESCHEDULED</option>
            <option value="COMPLETED">COMPLETED</option>
            <option value="CANCELLED">CANCELLED</option>
          </select>
        </div>

        {filteredEvents.length === 0 ? (
          <EmptyState
            title="Tidak Ada Agenda Kas Pada Tampilan Ini"
            description="Ubah filter tanggal/status atau tambahkan agenda manual dan jadwal transaksi berulang."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                  <th className="py-2 pr-3">Tanggal</th>
                  <th className="py-2 px-3">Agenda &amp; Sumber</th>
                  <th className="py-2 px-3">Pihak Lawan</th>
                  <th className="py-2 px-3 text-right">Nominal ({reportingCurrency})</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 pl-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredEvents.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 pr-3 font-mono tabular-nums whitespace-nowrap">
                      <div>{ev.scheduledDate}</div>
                      {ev.originalDate !== ev.scheduledDate && (
                        <div className="text-[10px] text-slate-500">Asal: {ev.originalDate}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900 dark:text-white flex items-center gap-1.5">
                        <span>{ev.title}</span>
                        {ev.isRecurring && <Repeat className="w-3 h-3 text-sky-600" />}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {ev.sourceModule} · {ev.eventType} · {ev.category}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">{ev.counterparty}</td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                        ev.direction === 'INFLOW'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : ev.direction === 'OUTFLOW'
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {ev.direction === 'INFLOW' ? '+' : ev.direction === 'OUTFLOW' ? '-' : ''}
                      {formatCurrencyDisplay(ev.amountReportingDecimal, reportingCurrency)}
                    </td>
                    <td className="py-2.5 px-3">
                      <StatusBadge status={ev.status} />
                    </td>
                    <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                      {ev.canTransition && !['COMPLETED', 'CANCELLED'].includes(ev.status) ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => void handleTransitionEvent(ev.id, 'COMPLETE')}
                            title="Tandai Selesai"
                            className="inline-flex items-center gap-1 rounded border border-emerald-600 px-2 py-0.5 text-[11px] text-emerald-700 dark:text-emerald-400"
                          >
                            <Check className="w-3 h-3" /> Selesai
                          </button>
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => {
                              setRescheduleTargetId(ev.id);
                              setRescheduleNewDate(ev.scheduledDate);
                            }}
                            title="Jadwalkan Ulang"
                            className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2 py-0.5 text-[11px]"
                          >
                            <Clock className="w-3 h-3" /> Geser
                          </button>
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => void handleTransitionEvent(ev.id, 'CANCEL')}
                            title="Batalkan Agenda"
                            className="inline-flex items-center gap-1 rounded border border-red-300 dark:border-red-800 px-2 py-0.5 text-[11px] text-red-700 dark:text-red-400"
                          >
                            <XIcon className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-500">{ev.sourceModule}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {rescheduleTargetId && (
          <div className="p-3 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] flex flex-wrap items-center gap-3 text-xs">
            <span className="font-medium">Pilih Tanggal Penjadwalan Ulang:</span>
            <input
              type="date"
              value={rescheduleNewDate}
              onChange={(e) => setRescheduleNewDate(e.target.value)}
              className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2.5 py-1 font-mono"
            />
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleTransitionEvent(rescheduleTargetId, 'RESCHEDULE', rescheduleNewDate)}
              className="rounded bg-[#0F4C81] px-3 py-1 text-white font-medium"
            >
              Simpan Jadwal Baru
            </button>
            <button
              type="button"
              onClick={() => setRescheduleTargetId(null)}
              className="rounded border border-slate-300 px-3 py-1"
            >
              Batal
            </button>
          </div>
        )}
      </div>

      {/* RECURRING RULES TABLE */}
      {data && data.recurringRules.length > 0 && (
        <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
            Daftar Aturan Transaksi Kas Berulang ({data.recurringRules.length})
          </h4>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                  <th className="py-2 pr-3">Nama Aturan &amp; Tipe</th>
                  <th className="py-2 px-3">Frekuensi</th>
                  <th className="py-2 px-3">Jadwal Berikutnya</th>
                  <th className="py-2 px-3 text-right">Nominal</th>
                  <th className="py-2 pl-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.recurringRules.map((rr) => {
                  const rCur = String(rr.currency_code) as CurrencyCode;
                  return (
                    <tr key={String(rr.id)}>
                      <td className="py-2 pr-3">
                        <div className="font-medium text-slate-900 dark:text-white">{String(rr.event_name)}</div>
                        <div className="text-[11px] text-slate-500">{String(rr.event_type)} · {String(rr.counterparty)}</div>
                      </td>
                      <td className="py-2 px-3 font-mono">{String(rr.frequency)} ({String(rr.direction)})</td>
                      <td className="py-2 px-3 font-mono">{String(rr.next_run_date)}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                        {formatCurrencyDisplay(String(rr.amount_decimal), rCur)}
                      </td>
                      <td className="py-2 pl-3 text-right"><StatusBadge status={String(rr.status)} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
