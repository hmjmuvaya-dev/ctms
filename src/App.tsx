import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  BarChart3,
  Bell,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Factory,
  FilePlus2,
  FileSpreadsheet,
  Flame,
  FlaskConical,
  FolderKanban,
  Gauge,
  GitBranch,
  GitMerge,
  Globe2,
  Landmark,
  Layers,
  LayoutDashboard,
  LineChart,
  ListChecks,
  Menu,
  Moon,
  Package,
  Radar,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Star,
  Sun,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { OfflineIndicator, PWAInstallButton, useOnlineStatus } from './components/PWAInstallButton';
import { FormulaInspectorModal } from './components/UiPrimitives';
import { ApprovalCenterView } from './features/approval/ApprovalCenterView';
import { CashManagementView } from './features/cash-management/CashManagementView';
import { ConsolidationView } from './features/consolidation/ConsolidationView';
import { AnalyticsPayload } from './features/dashboard/ExecutiveDashboardView';
import { GovernanceView } from './features/governance/GovernanceView';
import { IndustryTemplatesView } from './features/industries/IndustryTemplatesView';
import { MacroAndAiView } from './features/macro-ai/MacroAndAiView';
import { PlanningAndScenariosView } from './features/planning/PlanningAndScenariosView';
import { ReportsCenterView } from './features/reports/ReportsCenterView';
import { RiskManagementView } from './features/risk/RiskManagementView';
import { TreasuryView } from './features/treasury/TreasuryView';
import { WorkingCapitalView } from './features/working-capital/WorkingCapitalView';
import { hasRolePermission } from './config/rbac';
import {
  apiFetch,
  ApiError,
  registerSessionRefresher,
  setActiveSessionToken,
} from './lib/apiClient';
import { FORMULA_REGISTRY, FormulaDefinition } from './lib/financial-engine/registry';
import {
  ArApItem,
  AuthenticatedUser,
  BankAccount,
  BudgetLine,
  CashTransaction,
  Company,
  CorporateGroup,
  CurrencyCode,
  FiscalPeriod,
  ModuleCode,
  Tenant,
  TenantPermissionOverrides,
  TreasuryInstrument,
} from './types/ctms';
import {
  DashboardLayoutPreference,
  DataViewMode,
  VisualDashboardBundle,
  VisualDashboardKey,
  WidgetSize,
} from './types/visualDashboard';

// Lazy-loaded Apache ECharts Visual Analytics Dashboards (all 14)
const ExecutiveOverviewVisual = React.lazy(() =>
  import('./features/visual-analytics/ExecutiveOverviewVisual').then((m) => ({ default: m.ExecutiveOverviewVisual }))
);
const CashPositionVisual = React.lazy(() =>
  import('./features/visual-analytics/CashAndTreasuryVisuals').then((m) => ({ default: m.CashPositionVisual }))
);
const CashFlowAnalyticsVisual = React.lazy(() =>
  import('./features/visual-analytics/CashAndTreasuryVisuals').then((m) => ({ default: m.CashFlowAnalyticsVisual }))
);
const TreasuryVisual = React.lazy(() =>
  import('./features/visual-analytics/CashAndTreasuryVisuals').then((m) => ({ default: m.TreasuryVisual }))
);
const BudgetPerformanceVisual = React.lazy(() =>
  import('./features/visual-analytics/BudgetWcRatiosVisuals').then((m) => ({ default: m.BudgetPerformanceVisual }))
);
const WorkingCapitalVisual = React.lazy(() =>
  import('./features/visual-analytics/BudgetWcRatiosVisuals').then((m) => ({ default: m.WorkingCapitalVisual }))
);
const FinancialRatiosVisual = React.lazy(() =>
  import('./features/visual-analytics/BudgetWcRatiosVisuals').then((m) => ({ default: m.FinancialRatiosVisual }))
);
const FinancialForecastVisual = React.lazy(() =>
  import('./features/visual-analytics/ForecastScenarioStressVisuals').then((m) => ({
    default: m.FinancialForecastVisual,
  }))
);
const ScenarioAnalysisVisual = React.lazy(() =>
  import('./features/visual-analytics/ForecastScenarioStressVisuals').then((m) => ({
    default: m.ScenarioAnalysisVisual,
  }))
);
const StressTestingVisual = React.lazy(() =>
  import('./features/visual-analytics/ForecastScenarioStressVisuals').then((m) => ({
    default: m.StressTestingVisual,
  }))
);
const MacroIntelligenceVisual = React.lazy(() =>
  import('./features/visual-analytics/MacroIndustryCommodityVisuals').then((m) => ({
    default: m.MacroIntelligenceVisual,
  }))
);
const IndustryIntelligenceVisual = React.lazy(() =>
  import('./features/visual-analytics/MacroIndustryCommodityVisuals').then((m) => ({
    default: m.IndustryIntelligenceVisual,
  }))
);
const CommodityExposureVisual = React.lazy(() =>
  import('./features/visual-analytics/MacroIndustryCommodityVisuals').then((m) => ({
    default: m.CommodityExposureVisual,
  }))
);
const FinancialSensitivityVisual = React.lazy(() =>
  import('./features/visual-analytics/MacroIndustryCommodityVisuals').then((m) => ({
    default: m.FinancialSensitivityVisual,
  }))
);
const UwsaeDashboardView = React.lazy(() =>
  import('./features/audit-engine/UwsaeDashboardView').then((m) => ({
    default: m.UwsaeDashboardView,
  }))
);
const EnterpriseDataInputView = React.lazy(() =>
  import('./features/data-input/EnterpriseDataInputView').then((m) => ({
    default: m.EnterpriseDataInputView,
  }))
);
const ModuleAuditHubView = React.lazy(() =>
  import('./features/module-audit/ModuleAuditHubView').then((m) => ({
    default: m.ModuleAuditHubView,
  }))
);
const AiIntelligenceVisual = React.lazy(() =>
  import('./features/visual-analytics/EnterpriseExtendedVisuals').then((m) => ({
    default: m.AiIntelligenceVisual,
  }))
);
const GroupConsolidationVisual = React.lazy(() =>
  import('./features/visual-analytics/EnterpriseExtendedVisuals').then((m) => ({
    default: m.GroupConsolidationVisual,
  }))
);
const ApprovalGovernanceVisual = React.lazy(() =>
  import('./features/visual-analytics/EnterpriseExtendedVisuals').then((m) => ({
    default: m.ApprovalGovernanceVisual,
  }))
);
const SystemMonitoringVisual = React.lazy(() =>
  import('./features/visual-analytics/EnterpriseExtendedVisuals').then((m) => ({
    default: m.SystemMonitoringVisual,
  }))
);
const EnterpriseSharedModulesView = React.lazy(() =>
  import('./features/enterprise-hub/EnterpriseSharedModulesView').then((m) => ({
    default: m.EnterpriseSharedModulesView,
  }))
);
const ModuleInventoryView = React.lazy(() =>
  import('./features/system-readiness/ModuleInventoryView').then((m) => ({
    default: m.ModuleInventoryView,
  }))
);
const GlobalSearchModal = React.lazy(() =>
  import('./components/GlobalSearchModal').then((m) => ({
    default: m.GlobalSearchModal,
  }))
);
const FinancialControlTowerView = React.lazy(() =>
  import('./features/control-tower/FinancialControlTowerView').then((m) => ({
    default: m.FinancialControlTowerView,
  }))
);
const FinancialIntelligenceSuiteView = React.lazy(() =>
  import('./features/intelligence-suite/FinancialIntelligenceSuiteView').then((m) => ({
    default: m.FinancialIntelligenceSuiteView,
  }))
);

type NavTab =
  | VisualDashboardKey
  | 'control-tower'
  | 'intelligence-suite'
  | 'dashboard'
  | 'data-input'
  | 'enterprise-hub'
  | 'cash'
  | 'treasury-ops'
  | 'wc-ops'
  | 'planning'
  | 'risk'
  | 'approval'
  | 'consolidation'
  | 'industries'
  | 'reports'
  | 'macro-ai'
  | 'module-inventory'
  | 'module-audit'
  | 'governance'
  | 'audit-engine';

interface NavGroup {
  section: string;
  items: Array<{
    id: NavTab;
    label: string;
    module?: ModuleCode;
    icon: React.ComponentType<{ className?: string }>;
    isVisual?: boolean;
  }>;
}

const THEME_STORAGE_KEY = 'ctms_theme_mode';

const VisualFallbackSkeleton: React.FC = () => (
  <div className="space-y-4">
    <div className="h-14 rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]" />
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-24 rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]" />
      ))}
    </div>
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="h-72 rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]" />
      <div className="h-72 rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]" />
    </div>
  </div>
);

export default function App() {
  // In-memory bearer token only (acquired automatically via loginless workspace session)
  const [token, setToken] = useState<string | null>(null);
  const [workspaceInitError, setWorkspaceInitError] = useState<string | null>(null);
  const [enteringWorkspace, setEnteringWorkspace] = useState<boolean>(true);

  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [groups, setGroups] = useState<CorporateGroup[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [fiscalPeriods, setFiscalPeriods] = useState<FiscalPeriod[]>([]);

  // Global Filters
  const [selectedTenantId, setSelectedTenantId] = useState<string>('');
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(null);
  const [reportingCurrency, setReportingCurrency] = useState<CurrencyCode>('IDR');
  const [excludeIntercompany, setExcludeIntercompany] = useState(true);
  const [periodCode, setPeriodCode] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [industryFilter, setIndustryFilter] = useState<string>('ALL');
  const [dataMode, setDataMode] = useState<DataViewMode>('COMBINED');

  const [activeTab, setActiveTab] = useState<NavTab>('executive');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onGlobalShortcut = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setGlobalSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onGlobalShortcut);
    return () => window.removeEventListener('keydown', onGlobalShortcut);
  }, []);

  useEffect(() => {
    if (!notifOpen && !sidebarOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (notifOpen) setNotifOpen(false);
        if (sidebarOpen) setSidebarOpen(false);
      }
    };
    const handlePointerDown = (e: MouseEvent) => {
      if (notifOpen && notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [notifOpen, sidebarOpen]);

  // Dark Mode Primary default, persisted in localStorage
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
        if (stored === 'light') return false;
        if (stored === 'dark') return true;
      } catch {
        // ignore storage restrictions
      }
    }
    return true;
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [inspectedFormula, setInspectedFormula] = useState<FormulaDefinition | null>(null);

  // Operational Domain Data
  const [loadingData, setLoadingData] = useState(false);
  const [seedingSimulation, setSeedingSimulation] = useState(false);
  const [simulationNotice, setSimulationNotice] = useState<string | null>(null);
  const [simulationError, setSimulationError] = useState<string | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [transactions, setTransactions] = useState<CashTransaction[]>([]);
  const [instruments, setInstruments] = useState<TreasuryInstrument[]>([]);
  const [arApItems, setArApItems] = useState<ArApItem[]>([]);
  const [budgets, setBudgets] = useState<BudgetLine[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  // Visual Analytics Aggregated Bundle & User Personalization
  const [visualBundle, setVisualBundle] = useState<VisualDashboardBundle | null>(null);
  const [visualLoading, setVisualLoading] = useState(false);
  const [visualError, setVisualError] = useState<string | null>(null);
  const [layoutPresets, setLayoutPresets] = useState<DashboardLayoutPreference[]>([]);
  const [favoriteDashboards, setFavoriteDashboards] = useState<string[]>([]);

  const isOnline = useOnlineStatus();

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    document.documentElement.style.colorScheme = darkMode ? 'dark' : 'light';
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    if (notifOpen) document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [notifOpen]);

  const refreshWorkspaceSession = useCallback(async (): Promise<string | null> => {
    try {
      const res = await apiFetch<{ token: string }>('/api/auth/auto-enter', {
        method: 'POST',
        skipAuthRetry: true,
      });
      setActiveSessionToken(res.token);
      setToken(res.token);
      return res.token;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    registerSessionRefresher(refreshWorkspaceSession);
    return () => registerSessionRefresher(null);
  }, [refreshWorkspaceSession]);

  const enterWorkspaceDirectly = async () => {
    setEnteringWorkspace(true);
    setWorkspaceInitError(null);
    try {
      const res = await apiFetch<{ token: string }>('/api/auth/auto-enter', {
        method: 'POST',
        skipAuthRetry: true,
      });
      setActiveSessionToken(res.token);
      setToken(res.token);
    } catch (err) {
      setWorkspaceInitError(
        err instanceof ApiError ? err.message : 'Gagal membuka ruang kerja CTMS Enterprise.'
      );
    } finally {
      setEnteringWorkspace(false);
    }
  };

  useEffect(() => {
    void enterWorkspaceDirectly();
  }, []);

  const resolveActiveMembership = (
    u: AuthenticatedUser | null,
    tenantId: string,
    companyId: string | null
  ) => {
    if (!u) return undefined;
    return (
      u.memberships.find(
        (m) => m.tenantId === tenantId && (m.companyId === companyId || m.scope === 'GROUP')
      ) ||
      u.memberships.find((m) => m.tenantId === tenantId) ||
      u.memberships[0]
    );
  };

  const canUserViewModule = (
    u: AuthenticatedUser | null,
    tenantId: string,
    companyId: string | null,
    mod?: ModuleCode
  ): boolean => {
    if (!mod) return true;
    if (!u) return false;
    if (u.isSuperAdmin) return true;
    const membership = resolveActiveMembership(u, tenantId, companyId);
    if (!membership) return false;
    const key = `${tenantId}:${membership.roleCode}`;
    const overrides = u.customPermissions?.[key];
    return hasRolePermission(membership.roleCode, mod, 'view', overrides);
  };

  const loadOrgAndUser = async (activeToken: string) => {
    try {
      const [meRes, orgRes] = await Promise.all([
        apiFetch<{ user: AuthenticatedUser }>('/api/auth/me', { token: activeToken }),
        apiFetch<{
          tenants: Tenant[];
          groups: CorporateGroup[];
          companies: Company[];
          fiscalPeriods: FiscalPeriod[];
          tenantRolePermissions?: TenantPermissionOverrides;
        }>('/api/org/context', { token: activeToken }),
      ]);
      setUser({
        ...meRes.user,
        customPermissions: orgRes.tenantRolePermissions ?? meRes.user.customPermissions,
      });
      setTenants(orgRes.tenants);
      setGroups(orgRes.groups);
      setCompanies(orgRes.companies);
      setFiscalPeriods(orgRes.fiscalPeriods);

      if (orgRes.tenants.length > 0) {
        setSelectedTenantId((prev) => {
          if (prev && orgRes.tenants.some((t) => t.id === prev)) return prev;
          return orgRes.tenants[0].id;
        });
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setToken(null);
        setUser(null);
        void enterWorkspaceDirectly();
      }
    }
  };

  useEffect(() => {
    if (token) {
      void loadOrgAndUser(token);
    }
  }, [token]);

  const tenantCompanies = companies.filter((c) => c.tenantId === selectedTenantId);
  const tenantGroups = groups.filter((g) => g.tenantId === selectedTenantId);
  const tenantPeriods = fiscalPeriods.filter((p) => p.tenantId === selectedTenantId);
  const activeTenant = tenants.find((t) => t.id === selectedTenantId) ?? null;
  const activeCompany = selectedCompanyId
    ? tenantCompanies.find((c) => c.id === selectedCompanyId) ?? null
    : null;
  const uniqueIndustries = useMemo(
    () => Array.from(new Set(tenantCompanies.map((c) => c.industryCode).filter(Boolean))).sort(),
    [tenantCompanies]
  );

  const loadPreferences = useCallback(async () => {
    if (!token || !selectedTenantId) return;
    try {
      const res = await apiFetch<{
        layouts: DashboardLayoutPreference[];
        favorites: string[];
      }>(`/api/dashboard/preferences?tenantId=${encodeURIComponent(selectedTenantId)}`, { token });
      setLayoutPresets(res.layouts);
      setFavoriteDashboards(res.favorites);
    } catch {
      // non-fatal personalization failure
    }
  }, [token, selectedTenantId]);

  const refreshVisualBundle = useCallback(async () => {
    if (!token || !selectedTenantId || !user) return;
    if (!canUserViewModule(user, selectedTenantId, selectedCompanyId, 'analysis')) {
      setVisualBundle(null);
      return;
    }
    setVisualLoading(true);
    setVisualError(null);
    try {
      const qs = new URLSearchParams({
        tenantId: selectedTenantId,
        currency: reportingCurrency,
        excludeIntercompany: String(excludeIntercompany),
      });
      if (selectedCompanyId) qs.set('companyId', selectedCompanyId);
      if (dateFrom) qs.set('dateFrom', dateFrom);
      if (dateTo) qs.set('dateTo', dateTo);
      if (periodCode && periodCode !== 'ALL') qs.set('periodCode', periodCode);
      if (industryFilter && industryFilter !== 'ALL') qs.set('industry', industryFilter);

      const data = await apiFetch<VisualDashboardBundle>(
        `/api/dashboard/visual-bundle?${qs.toString()}`,
        { token }
      );
      setVisualBundle(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setToken(null);
        setUser(null);
        void enterWorkspaceDirectly();
        return;
      }
      setVisualError(err instanceof Error ? err.message : 'Gagal memuat visual bundle analitik.');
    } finally {
      setVisualLoading(false);
    }
  }, [
    token,
    user,
    selectedTenantId,
    selectedCompanyId,
    reportingCurrency,
    excludeIntercompany,
    dateFrom,
    dateTo,
    periodCode,
    industryFilter,
  ]);

  const refreshDomainData = async () => {
    if (!token || !selectedTenantId || !user) return;
    setLoadingData(true);
    try {
      const qs = new URLSearchParams({
        tenantId: selectedTenantId,
        currency: reportingCurrency,
        excludeIntercompany: String(excludeIntercompany),
      });
      if (selectedCompanyId) qs.set('companyId', selectedCompanyId);

      const scopeQs = new URLSearchParams({ tenantId: selectedTenantId });
      if (selectedCompanyId) scopeQs.set('companyId', selectedCompanyId);

      const allowCash = canUserViewModule(user, selectedTenantId, selectedCompanyId, 'cash');
      const allowTreasury = canUserViewModule(user, selectedTenantId, selectedCompanyId, 'treasury');
      const allowWc = canUserViewModule(user, selectedTenantId, selectedCompanyId, 'working_capital');
      const allowPlanning = canUserViewModule(user, selectedTenantId, selectedCompanyId, 'planning');

      const results = await Promise.allSettled([
        allowCash
          ? apiFetch<AnalyticsPayload>(`/api/analytics/overview?${qs.toString()}`, { token })
          : Promise.resolve(null),
        allowCash
          ? apiFetch<{ accounts: BankAccount[] }>(`/api/cash/accounts?${scopeQs.toString()}`, { token })
          : Promise.resolve({ accounts: [] }),
        allowCash
          ? apiFetch<{ transactions: CashTransaction[] }>(
              `/api/cash/transactions?${scopeQs.toString()}`,
              { token }
            )
          : Promise.resolve({ transactions: [] }),
        allowTreasury
          ? apiFetch<{ instruments: TreasuryInstrument[] }>(
              `/api/treasury/instruments?${scopeQs.toString()}`,
              { token }
            )
          : Promise.resolve({ instruments: [] }),
        allowWc
          ? apiFetch<{ items: ArApItem[] }>(`/api/working-capital/items?${scopeQs.toString()}`, { token })
          : Promise.resolve({ items: [] }),
        allowPlanning
          ? apiFetch<{ budgets: BudgetLine[] }>(`/api/planning/budgets?${scopeQs.toString()}`, { token })
          : Promise.resolve({ budgets: [] }),
      ]);

      const unauthorized = results.some(
        (r) => r.status === 'rejected' && r.reason instanceof ApiError && r.reason.status === 401
      );
      if (unauthorized) {
        setToken(null);
        setUser(null);
        void enterWorkspaceDirectly();
        return;
      }

      if (results[0].status === 'fulfilled') setAnalytics(results[0].value);
      else setAnalytics(null);
      if (results[1].status === 'fulfilled') setAccounts(results[1].value.accounts);
      else setAccounts([]);
      if (results[2].status === 'fulfilled') setTransactions(results[2].value.transactions);
      else setTransactions([]);
      if (results[3].status === 'fulfilled') setInstruments(results[3].value.instruments);
      else setInstruments([]);
      if (results[4].status === 'fulfilled') setArApItems(results[4].value.items);
      else setArApItems([]);
      if (results[5].status === 'fulfilled') setBudgets(results[5].value.budgets);
      else setBudgets([]);

      setLastSyncedAt(new Date().toISOString());
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    if (token && selectedTenantId && user) {
      void refreshDomainData();
      void loadPreferences();
    }
  }, [token, user, selectedTenantId, selectedCompanyId, reportingCurrency, excludeIntercompany]);

  // Debounced refresh for visual bundle when date/industry/period filters change
  useEffect(() => {
    if (!token || !selectedTenantId || !user) return;
    const t = window.setTimeout(() => {
      void refreshVisualBundle();
    }, 140);
    return () => window.clearTimeout(t);
  }, [refreshVisualBundle, token, selectedTenantId, user]);

  const toggleFavorite = async (dashboardKey: VisualDashboardKey) => {
    if (!token || !selectedTenantId) return;
    const currentlyFav = favoriteDashboards.includes(dashboardKey);
    const existing = layoutPresets.find((l) => l.dashboardKey === dashboardKey && l.isActive);
    try {
      await apiFetch('/api/dashboard/preferences', {
        method: 'PUT',
        token,
        body: {
          tenantId: selectedTenantId,
          dashboardKey,
          presetName: existing?.presetName || 'DEFAULT',
          isFavorite: !currentlyFav,
          roleTemplate: existing?.roleTemplate || 'CFO',
          widgetOrder: existing?.widgetOrder || [],
          hiddenWidgets: existing?.hiddenWidgets || [],
          widgetSizes: existing?.widgetSizes || {},
          filterPreset: {},
        },
      });
      await loadPreferences();
    } catch {
      // ignore error silently
    }
  };

  const handleSaveExecutiveLayout = async (payload: {
    presetName: string;
    roleTemplate: string;
    widgetOrder: string[];
    hiddenWidgets: string[];
    widgetSizes: Record<string, WidgetSize>;
  }) => {
    if (!token || !selectedTenantId) return;
    await apiFetch('/api/dashboard/preferences', {
      method: 'PUT',
      token,
      body: {
        tenantId: selectedTenantId,
        dashboardKey: 'executive',
        presetName: payload.presetName,
        isFavorite: favoriteDashboards.includes('executive'),
        roleTemplate: payload.roleTemplate,
        widgetOrder: payload.widgetOrder,
        hiddenWidgets: payload.hiddenWidgets,
        widgetSizes: payload.widgetSizes,
        filterPreset: {
          currency: reportingCurrency,
          mode: dataMode,
          excludeIntercompany,
        },
      },
    });
    await loadPreferences();
  };

  const handleDeletePreset = async (id: string) => {
    if (!token) return;
    await apiFetch(`/api/dashboard/preferences/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      token,
    });
    await loadPreferences();
  };

  const handleLoadFullSimulation = async () => {
    if (!token || seedingSimulation) return;
    setSeedingSimulation(true);
    setSimulationError(null);
    setSimulationNotice(null);
    try {
      const res = await apiFetch<{
        tenantId: string;
        summary?: {
          companies: number;
          bankAccounts: number;
          transactions: number;
          scenarios: number;
          stressTests: number;
          commodityExposures: number;
          sensitivities: number;
          covenants: number;
          ewsAlerts: number;
        };
      }>('/api/demo/seed-full-simulation', {
        method: 'POST',
        token,
      });
      await loadOrgAndUser(token);
      setSelectedCompanyId(null);
      setIndustryFilter('ALL');
      setPeriodCode('ALL');
      setDateFrom('');
      setDateTo('');
      setSelectedTenantId(res.tenantId);
      const s = res.summary;
      setSimulationNotice(
        s
          ? `Simulasi Full Data [DEMO] aktif: ${s.companies} entitas, ${s.bankAccounts} rekening, ${s.transactions} transaksi, ${s.scenarios} skenario, ${s.stressTests} stress test, ${s.sensitivities} sensitivitas, ${s.commodityExposures} eksposur komoditas & ${s.ewsAlerts} EWS alert.`
          : 'Simulasi Full Data [DEMO] berhasil dimuat ke sandbox [DEMO].'
      );
      window.setTimeout(() => {
        void refreshVisualBundle();
      }, 200);
    } catch (err) {
      setSimulationError(
        err instanceof ApiError ? err.message : 'Gagal memuat simulasi full data dummy [DEMO].'
      );
    } finally {
      setSeedingSimulation(false);
    }
  };

  const handleNavigate = (tab: string) => {
    const normalized = tab === 'dashboard' ? 'executive' : tab;
    setActiveTab(normalized as NavTab);
    setSidebarOpen(false);
    setNotifOpen(false);
  };

  const handleInspectFormula = (id: string) => {
    const found = FORMULA_REGISTRY.find((f) => f.id === id);
    if (found) setInspectedFormula(found);
  };

  if (workspaceInitError && !token) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F6F9] p-6 dark:bg-[#0B0F14]">
        <div className="w-full max-w-md space-y-4 rounded-xl border border-[#DCE3EC] bg-white p-8 text-center dark:border-[#293544] dark:bg-[#151D27]">
          <ShieldCheck className="mx-auto h-8 w-8 text-[#28C7D9]" />
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-[#F4F7FB]">
            Koneksi Ruang Kerja
          </h2>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-[#A6B1BF]">
            {workspaceInitError}
          </p>
          <button
            type="button"
            onClick={() => void enterWorkspaceDirectly()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#28C7D9] px-4 py-2 text-xs font-semibold text-[#0B0F14]"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Buka Ruang Kerja
          </button>
        </div>
      </div>
    );
  }

  if (enteringWorkspace || !token || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F6F9] text-xs text-slate-500 dark:bg-[#0B0F14] dark:text-[#A6B1BF]">
        Membuka ruang kerja CTMS Enterprise...
      </div>
    );
  }

  const activeMembership = resolveActiveMembership(user, selectedTenantId, selectedCompanyId);
  const canViewModule = (mod?: ModuleCode): boolean =>
    canUserViewModule(user, selectedTenantId, selectedCompanyId, mod);

  const navGroups: NavGroup[] = [
    {
      section: 'Eksekutif',
      items: [
        { id: 'executive', label: 'Executive Overview', module: 'analysis', icon: LayoutDashboard, isVisual: true },
        { id: 'control-tower', label: 'Financial Control Tower', module: 'analysis', icon: Radar },
        { id: 'intelligence-suite', label: 'Intelligence Lab & Twin', module: 'analysis', icon: FlaskConical },
      ],
    },
    {
      section: 'Input Data',
      items: [
        { id: 'data-input', label: 'Pusat Input Data', icon: FilePlus2 },
      ],
    },
    {
      section: 'Kas & Treasury',
      items: [
        { id: 'cash-position', label: 'Cash Position', module: 'cash', icon: Wallet, isVisual: true },
        { id: 'cash-flow', label: 'Cash Flow Analytics', module: 'cash', icon: Activity, isVisual: true },
        { id: 'treasury', label: 'Treasury Management', module: 'treasury', icon: Landmark, isVisual: true },
      ],
    },
    {
      section: 'Kinerja & Rasio',
      items: [
        { id: 'budget', label: 'Budget & Performance', module: 'planning', icon: BarChart3, isVisual: true },
        { id: 'working-capital', label: 'Working Capital', module: 'working_capital', icon: ArrowLeftRight, isVisual: true },
        { id: 'financial-ratios', label: 'Financial Ratios (16)', module: 'analysis', icon: Gauge, isVisual: true },
      ],
    },
    {
      section: 'Proyeksi & Risiko',
      items: [
        { id: 'forecast', label: 'Financial Forecast', module: 'planning', icon: LineChart, isVisual: true },
        { id: 'scenarios', label: 'Scenario Analysis', module: 'scenarios', icon: GitBranch, isVisual: true },
        { id: 'stress-testing', label: 'Stress Testing', module: 'risk', icon: Flame, isVisual: true },
      ],
    },
    {
      section: 'Intelijen Pasar',
      items: [
        { id: 'macro-intelligence', label: 'Macro Intelligence', module: 'macro', icon: Globe2, isVisual: true },
        { id: 'industry-intelligence', label: 'Industry Intelligence', module: 'analysis', icon: Factory, isVisual: true },
        { id: 'commodity-exposure', label: 'Commodity Exposure', module: 'macro', icon: Package, isVisual: true },
        { id: 'sensitivity', label: 'Financial Sensitivity', module: 'risk', icon: Sliders, isVisual: true },
      ],
    },
    {
      section: 'Analitik Lanjutan',
      items: [
        { id: 'ai-intelligence', label: 'AI Intelligence', module: 'macro', icon: Sparkles, isVisual: true },
        { id: 'group-consolidation', label: 'Group Consolidation', module: 'consolidation', icon: GitMerge, isVisual: true },
        { id: 'approval-governance', label: 'Approval & Governance', module: 'approval', icon: ClipboardCheck, isVisual: true },
        { id: 'system-monitoring', label: 'System Monitoring', module: 'governance', icon: Server, isVisual: true },
      ],
    },
    {
      section: 'Operasional & CRUD',
      items: [
        { id: 'cash', label: 'Ledger Kas & Rekon', module: 'cash', icon: Layers },
        { id: 'treasury-ops', label: 'Pinjaman & Pooling', module: 'treasury', icon: Landmark },
        { id: 'wc-ops', label: 'Invoice AR/AP & Stok', module: 'working_capital', icon: ArrowLeftRight },
        { id: 'planning', label: 'Kelola Budget & Skenario', module: 'planning', icon: TrendingUp },
        { id: 'risk', label: 'Covenant, EWS & Risiko', module: 'risk', icon: ShieldAlert },
        { id: 'approval', label: 'Pusat Persetujuan', module: 'approval', icon: ClipboardCheck },
        { id: 'consolidation', label: 'Konsolidasi Grup', module: 'consolidation', icon: GitMerge },
        { id: 'industries', label: 'Template 19 Industri', module: 'analysis', icon: Factory },
        { id: 'reports', label: 'Laporan & Impor (30)', module: 'reporting', icon: FileSpreadsheet },
        { id: 'macro-ai', label: 'Macro Feed & Analis AI', module: 'macro', icon: Sparkles },
        { id: 'enterprise-hub', label: 'Enterprise Hub (IC, Dok, Auto)', icon: FolderKanban },
        { id: 'module-inventory', label: 'Inventaris Modul', icon: ListChecks },
        { id: 'governance', label: 'Tata Kelola & RBAC', module: 'governance', icon: ShieldCheck },
      ],
    },
    {
      section: 'System Administration / Audit',
      items: [
        { id: 'module-audit', label: 'Module Inventory & Audit', icon: ClipboardCheck },
        { id: 'audit-engine', label: 'Audit Sistem (UWSAE)', icon: Activity },
      ],
    },
  ];

  const allFlatNav = navGroups.flatMap((g) => g.items);
  const filteredNavGroups = navGroups
    .map((g) => ({
      ...g,
      items: g.items.filter((it) => {
        if (!canViewModule(it.module)) return false;
        if (!searchQuery.trim()) return true;
        return it.label.toLowerCase().includes(searchQuery.trim().toLowerCase());
      }),
    }))
    .filter((g) => g.items.length > 0);

  const activeNavLabel = allFlatNav.find((n) => n.id === activeTab)?.label ?? 'Executive Overview';
  const scopeLabel = activeCompany
    ? `${activeCompany.name} (${activeCompany.baseCurrency})`
    : `Konsolidasi (${tenantCompanies.length} entitas)`;
  const tenantName = activeTenant?.name ?? 'Tenant';
  const notifications = visualBundle?.notifications || [];
  const notifCount = notifications.length || (analytics?.counts.pendingApprovals ?? 0);

  const filteredTransactions = searchQuery.trim()
    ? transactions.filter(
        (t) =>
          t.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
          t.counterparty.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : transactions;

  const commonVisualProps = {
    bundle: visualBundle,
    loading: visualLoading,
    error: visualError,
    isDark: darkMode,
    tenantName,
    scopeLabel,
    dataMode,
    token,
    onRefreshBundle: async () => {
      await Promise.all([refreshVisualBundle(), refreshDomainData()]);
    },
  };

  const activeFilterCount = [
    Boolean(selectedCompanyId),
    reportingCurrency !== 'IDR',
    periodCode !== 'ALL',
    Boolean(dateFrom),
    Boolean(dateTo),
    industryFilter !== 'ALL',
    dataMode !== 'COMBINED',
    !excludeIntercompany,
  ].filter(Boolean).length;

  return (
    <div className="ctms-app-shell flex bg-[#F4F6F9] text-slate-900 dark:bg-[#0B0F14] dark:text-[#F4F7FB]">
      <a href="#main-content" className="skip-to-content">
        Loncat ke konten utama
      </a>

      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          aria-hidden="true"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-[1px] lg:hidden"
        />
      )}

      {/* Categorized Executive Left Sidebar */}
      <aside
        aria-label="Sidebar navigasi"
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-[#DCE3EC] bg-white transition-transform duration-200 dark:border-[#293544] dark:bg-[#111821] lg:static lg:translate-x-0 print:hidden ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-14 items-center justify-between border-b border-[#DCE3EC] px-4 dark:border-[#293544]">
          <div className="min-w-0">
            <span className="font-display text-[15px] font-bold tracking-tight text-slate-900 dark:text-[#F4F7FB]">
              CTMS <span className="text-cyan-700 dark:text-[#28C7D9]">Enterprise</span>
            </span>
            <p className="text-[11px] font-medium text-slate-500 dark:text-[#8C9AB0]">
              Financial Intelligence
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Tutup menu navigasi"
            className="rounded-md p-1.5 text-slate-600 transition-colors hover:bg-slate-100 lg:hidden dark:text-[#A6B1BF] dark:hover:bg-[#1B2633]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav aria-label="Navigasi utama" className="flex-1 space-y-4 overflow-y-auto px-3 py-3">
          {filteredNavGroups.map((group) => (
            <div key={group.section}>
              <p className="mb-1 px-2 text-[11px] font-semibold text-slate-500 dark:text-[#8C9AB0]">
                {group.section}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  const isFav = item.isVisual && favoriteDashboards.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => handleNavigate(item.id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-[12px] font-medium transition-colors duration-150 ${
                        active
                          ? 'bg-cyan-600/12 text-cyan-800 dark:bg-[#28C7D9]/15 dark:text-[#28C7D9]'
                          : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-[#A6B1BF] dark:hover:bg-[#1B2633] dark:hover:text-[#F4F7FB]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {isFav && (
                        <Star className="h-3 w-3 shrink-0 fill-amber-400 text-amber-400 dark:fill-[#F4C95D] dark:text-[#F4C95D]" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="space-y-2 border-t border-[#DCE3EC] p-3.5 text-xs dark:border-[#293544]">
          <div className="truncate font-semibold text-slate-900 dark:text-[#F4F7FB]">
            {user.fullName}
          </div>
          <div className="truncate font-mono text-[10.5px] text-emerald-600 dark:text-[#35C78A]">
            Akses Langsung · {activeMembership?.roleCode || 'ADMIN'}
          </div>
          <button
            type="button"
            onClick={() => void enterWorkspaceDirectly()}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#DCE3EC] py-1.5 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50 dark:border-[#293544] dark:text-[#A6B1BF] dark:hover:bg-[#1B2633] dark:hover:text-[#F4F7FB]"
          >
            <RefreshCw className="h-3 w-3" /> Segarkan Sesi
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="flex h-14 items-center justify-between gap-3 border-b border-[#DCE3EC] bg-white px-4 dark:border-[#293544] dark:bg-[#111821] lg:px-6 print:hidden">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Buka menu navigasi"
              aria-expanded={sidebarOpen}
              className="shrink-0 rounded-lg border border-[#DCE3EC] p-1.5 text-slate-700 transition-colors hover:bg-slate-100 lg:hidden dark:border-[#293544] dark:text-[#F4F7FB] dark:hover:bg-[#1B2633]"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0 truncate text-xs text-slate-600 dark:text-[#8C9AB0]">
              <span>{tenantName}</span>
              <span className="mx-1.5" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 dark:text-[#F4F7FB]">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <div className="hidden items-center gap-1.5 rounded-lg border border-[#DCE3EC] bg-[#F8FAFC] px-2.5 py-1.5 dark:border-[#293544] dark:bg-[#0B0F14] md:flex">
              <Search className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-[#8C9AB0]" aria-hidden="true" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Cari menu atau transaksi"
                placeholder="Cari menu / transaksi..."
                className="w-36 bg-transparent text-xs text-slate-900 placeholder:text-slate-500 focus:outline-none dark:text-[#F4F7FB] dark:placeholder:text-[#8C9AB0]"
              />
              <button
                type="button"
                onClick={() => setGlobalSearchOpen(true)}
                title="Pencarian Global Enterprise (Ctrl/Cmd+K)"
                aria-label="Buka pencarian global enterprise"
                className="rounded border border-[#DCE3EC] bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600 transition-colors hover:border-cyan-600 hover:text-cyan-700 dark:border-[#293544] dark:bg-[#151D27] dark:text-[#A6B1BF] dark:hover:border-[#28C7D9] dark:hover:text-[#28C7D9]"
              >
                ⌘K
              </button>
            </div>
            <button
              type="button"
              onClick={() => setGlobalSearchOpen(true)}
              title="Pencarian Global (Ctrl/Cmd+K)"
              aria-label="Buka pencarian global"
              className="shrink-0 rounded-lg border border-[#DCE3EC] p-1.5 text-slate-600 transition-colors hover:bg-slate-100 md:hidden dark:border-[#293544] dark:text-[#A6B1BF] dark:hover:bg-[#1B2633] dark:hover:text-[#F4F7FB]"
            >
              <Search className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                void refreshVisualBundle();
                void refreshDomainData();
              }}
              title="Muat ulang data analitik"
              aria-label="Muat ulang data analitik"
              className="shrink-0 rounded-lg border border-[#DCE3EC] p-1.5 text-slate-600 transition-colors hover:bg-slate-100 dark:border-[#293544] dark:text-[#A6B1BF] dark:hover:bg-[#1B2633] dark:hover:text-[#F4F7FB]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${visualLoading || loadingData ? 'animate-spin' : ''}`} />
            </button>

            {/* Real Notification Center Popover */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                title="Pusat Notifikasi (Approval, EWS & Likuiditas)"
                aria-label={`Pusat notifikasi, ${notifCount} pemberitahuan`}
                aria-expanded={notifOpen}
                aria-haspopup="dialog"
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#DCE3EC] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-700 transition-colors hover:bg-slate-100 dark:border-[#293544] dark:text-[#F4F7FB] dark:hover:bg-[#1B2633]"
              >
                <Bell className="h-3.5 w-3.5 text-cyan-700 dark:text-[#28C7D9]" />
                <span>{notifCount}</span>
              </button>
              {notifOpen && (
                <div
                  role="dialog"
                  aria-label="Pusat Notifikasi"
                  className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border border-[#DCE3EC] bg-white shadow-2xl dark:border-[#293544] dark:bg-[#151D27]"
                >
                  <div className="flex items-center justify-between border-b border-[#DCE3EC] px-4 py-2.5 dark:border-[#293544]">
                    <span className="font-display text-xs font-semibold text-slate-900 dark:text-[#F4F7FB]">
                      Pusat Notifikasi ({notifications.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      aria-label="Tutup pusat notifikasi"
                      className="rounded p-0.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-[#8C9AB0] dark:hover:bg-[#1B2633] dark:hover:text-[#F4F7FB]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="max-h-72 divide-y divide-[#DCE3EC]/70 overflow-y-auto dark:divide-[#293544]/70">
                    {notifications.length === 0 ? (
                      <p className="px-4 py-6 text-center text-xs text-slate-600 dark:text-[#8C9AB0]">
                        Tidak ada persetujuan tertunda atau peringatan aktif.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => handleNavigate(n.targetTab)}
                          className="block w-full px-4 py-2.5 text-left text-xs transition-colors hover:bg-slate-50 dark:hover:bg-[#1B2633]"
                        >
                          <p
                            className={`text-[11px] font-semibold ${
                              n.severity === 'CRITICAL'
                                ? 'text-rose-700 dark:text-[#F06470]'
                                : 'text-amber-700 dark:text-[#F4C95D]'
                            }`}
                          >
                            {n.type} · {n.severity === 'CRITICAL' ? 'Kritis' : 'Peringatan'}
                          </p>
                          <p className="mt-0.5 font-semibold text-slate-900 dark:text-[#F4F7FB]">
                            {n.title}
                          </p>
                          {n.detail && (
                            <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-600 dark:text-[#A6B1BF]">
                              {n.detail}
                            </p>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <PWAInstallButton />

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label={darkMode ? 'Aktifkan Mode Terang' : 'Aktifkan Mode Gelap'}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#DCE3EC] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-[#293544] dark:bg-[#151D27] dark:text-[#F4F7FB] dark:hover:bg-[#1B2633]"
            >
              {darkMode ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-[#F4C95D]" />
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-slate-600" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              )}
            </button>
          </div>
        </header>

        {/* Global Analytical Filter Bar (collapsible on mobile < md to protect viewport height) */}
        <div className="border-b border-[#DCE3EC] bg-white px-4 py-2 text-[11.5px] dark:border-[#293544] dark:bg-[#111821] lg:px-6 print:hidden">
          <div className="flex items-center justify-between gap-2 md:hidden">
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((v) => !v)}
              aria-expanded={mobileFiltersOpen}
              aria-controls="global-filter-controls"
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#DCE3EC] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-[#293544] dark:bg-[#151D27] dark:text-[#F4F7FB] dark:hover:bg-[#1B2633]"
            >
              <Sliders className="h-3.5 w-3.5 text-cyan-700 dark:text-[#28C7D9]" />
              <span>Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
            </button>
            <span className="min-w-0 truncate font-mono text-[11px] text-slate-600 dark:text-[#8C9AB0]">
              {reportingCurrency} · {periodCode === 'ALL' ? 'Semua' : periodCode}
            </span>
            <button
              type="button"
              disabled={seedingSimulation || !isOnline}
              onClick={() => void handleLoadFullSimulation()}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#28C7D9] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#0B0F14] transition hover:brightness-110 disabled:opacity-50"
            >
              <Database className={`h-3.5 w-3.5 shrink-0 ${seedingSimulation ? 'animate-spin' : ''}`} />
              <span>{seedingSimulation ? 'Memuat...' : 'Demo'}</span>
            </button>
          </div>

          <div
            id="global-filter-controls"
            className={`${
              mobileFiltersOpen ? 'mt-2 flex' : 'hidden'
            } flex-wrap items-center justify-between gap-2 md:mt-0 md:flex`}
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <select
                value={selectedTenantId}
                onChange={(e) => {
                  setSelectedTenantId(e.target.value);
                  setSelectedCompanyId(null);
                  setIndustryFilter('ALL');
                }}
                aria-label="Organisasi / Tenant"
                className="rounded-lg border border-[#DCE3EC] bg-[#F8FAFC] px-2 py-1 font-medium text-slate-800 dark:border-[#293544] dark:bg-[#151D27] dark:text-[#F4F7FB]"
              >
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>

              <select
                value={selectedCompanyId ?? ''}
                onChange={(e) => setSelectedCompanyId(e.target.value || null)}
                aria-label="Entitas Perusahaan"
                className="rounded-lg border border-[#DCE3EC] bg-[#F8FAFC] px-2 py-1 font-medium text-slate-800 dark:border-[#293544] dark:bg-[#151D27] dark:text-[#F4F7FB]"
              >
                <option value="">Konsolidasi ({tenantCompanies.length} Entitas)</option>
                {tenantCompanies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.baseCurrency})
                  </option>
                ))}
              </select>

              <select
                value={reportingCurrency}
                onChange={(e) => setReportingCurrency(e.target.value as CurrencyCode)}
                aria-label="Mata Uang Pelaporan"
                className="rounded-lg border border-[#DCE3EC] bg-[#F8FAFC] px-2 py-1 font-mono text-slate-800 dark:border-[#293544] dark:bg-[#151D27] dark:text-[#28C7D9]"
              >
                {(['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'CNY', 'AUD', 'GBP'] as CurrencyCode[]).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={periodCode}
                onChange={(e) => setPeriodCode(e.target.value)}
                aria-label="Periode Fiskal"
                className="rounded-lg border border-[#DCE3EC] bg-[#F8FAFC] px-2 py-1 font-mono text-slate-700 dark:border-[#293544] dark:bg-[#151D27] dark:text-[#A6B1BF]"
              >
                <option value="ALL">Semua Periode</option>
                {tenantPeriods.map((fp) => (
                  <option key={fp.id} value={fp.periodCode}>
                    {fp.periodCode}
                  </option>
                ))}
              </select>

              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                aria-label="Tanggal mulai"
                title="Tanggal mulai"
                className="hidden rounded-lg border border-[#DCE3EC] bg-[#F8FAFC] px-2 py-1 font-mono text-[11px] text-slate-700 dark:border-[#293544] dark:bg-[#151D27] dark:text-[#A6B1BF] xl:inline-block"
              />
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                aria-label="Tanggal akhir"
                title="Tanggal akhir"
                className="hidden rounded-lg border border-[#DCE3EC] bg-[#F8FAFC] px-2 py-1 font-mono text-[11px] text-slate-700 dark:border-[#293544] dark:bg-[#151D27] dark:text-[#A6B1BF] xl:inline-block"
              />

              {uniqueIndustries.length > 1 && (
                <select
                  value={industryFilter}
                  onChange={(e) => setIndustryFilter(e.target.value)}
                  aria-label="Filter Sektor Industri"
                  className="rounded-lg border border-[#DCE3EC] bg-[#F8FAFC] px-2 py-1 text-slate-700 dark:border-[#293544] dark:bg-[#151D27] dark:text-[#A6B1BF]"
                >
                  <option value="ALL">Semua Industri</option>
                  {uniqueIndustries.map((ind) => (
                    <option key={ind} value={ind}>
                      {ind}
                    </option>
                  ))}
                </select>
              )}

              <select
                value={dataMode}
                onChange={(e) => setDataMode(e.target.value as DataViewMode)}
                aria-label="Mode Aktual atau Forecast"
                className="rounded-lg border border-[#DCE3EC] bg-[#F8FAFC] px-2 py-1 text-slate-700 dark:border-[#293544] dark:bg-[#151D27] dark:text-[#A6B1BF]"
              >
                <option value="COMBINED">Actual + Forecast</option>
                <option value="ACTUAL">Actual Only</option>
                <option value="FORECAST">Forecast Only</option>
              </select>

              <label className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#DCE3EC] bg-[#F8FAFC] px-2 py-1 text-[11px] text-slate-700 dark:border-[#293544] dark:bg-[#151D27] dark:text-[#A6B1BF]">
                <input
                  type="checkbox"
                  checked={excludeIntercompany}
                  onChange={(e) => setExcludeIntercompany(e.target.checked)}
                  className="accent-[#28C7D9]"
                />
                <span>Elim. IC</span>
              </label>
            </div>

            <button
              type="button"
              disabled={seedingSimulation || !isOnline}
              onClick={() => void handleLoadFullSimulation()}
              className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#28C7D9] px-3 py-1.5 text-[11.5px] font-semibold text-[#0B0F14] transition hover:brightness-110 disabled:opacity-50 md:inline-flex"
            >
              <Database className={`h-3.5 w-3.5 shrink-0 ${seedingSimulation ? 'animate-spin' : ''}`} />
              <span>{seedingSimulation ? 'Memuat...' : 'Simulasi Full Data [DEMO]'}</span>
            </button>
          </div>
        </div>

        {/* Feedback Banners */}
        {simulationNotice && (
          <div className="flex items-center justify-between gap-3 border-b border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-700 dark:text-[#35C78A] lg:px-6 print:hidden">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{simulationNotice}</span>
            </span>
            <button
              type="button"
              onClick={() => setSimulationNotice(null)}
              className="shrink-0 font-semibold hover:underline"
            >
              Tutup
            </button>
          </div>
        )}

        {simulationError && (
          <div className="flex items-center justify-between gap-3 border-b border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs text-rose-700 dark:text-[#F06470] lg:px-6 print:hidden">
            <span>{simulationError}</span>
            <button
              type="button"
              onClick={() => setSimulationError(null)}
              className="shrink-0 font-semibold hover:underline"
            >
              Tutup
            </button>
          </div>
        )}

        {activeTenant?.isDemo && (
          <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-[11px] text-amber-800 dark:text-[#F4C95D] lg:px-6">
            <strong>SANDBOX [DEMO]:</strong> Data simulasi lengkap (3 entitas multi-mata uang, 16 rasio, stress test, makro, komoditas & konsolidasi) terpisah dari tenant produksi.
          </div>
        )}

        {!isOnline && (
          <div className="border-b border-amber-500/40 bg-amber-500/15 px-4 py-1.5 text-[11px] text-amber-900 dark:text-[#F4C95D] lg:px-6">
            <strong>KONEKSI LURING:</strong> Menampilkan data cache terakhir; mutasi transaksi dinonaktifkan sementara.
          </div>
        )}

        {/* Viewport Content */}
        <main
          id="main-content"
          tabIndex={-1}
          className="ctms-safe-bottom mx-auto w-full max-w-[1600px] flex-1 p-4 focus:outline-none lg:p-6"
        >
          <Suspense fallback={<VisualFallbackSkeleton />}>
            {(activeTab === 'executive' || activeTab === 'dashboard') && (
              <ExecutiveOverviewVisual
                {...commonVisualProps}
                isFavorite={favoriteDashboards.includes('executive')}
                savedPresets={layoutPresets.filter((l) => l.dashboardKey === 'executive')}
                onToggleFavorite={() => void toggleFavorite('executive')}
                onSaveLayout={handleSaveExecutiveLayout}
                onDeletePreset={handleDeletePreset}
                onNavigate={handleNavigate}
              />
            )}

            {activeTab === 'control-tower' && (
              <FinancialControlTowerView
                token={token}
                tenantId={selectedTenantId}
                companyId={selectedCompanyId}
                companies={tenantCompanies}
                currency={reportingCurrency}
                isSuperAdmin={Boolean(user.isSuperAdmin)}
                currentUserId={user.id}
                onNavigate={handleNavigate}
              />
            )}

            {activeTab === 'intelligence-suite' && (
              <FinancialIntelligenceSuiteView
                token={token}
                tenantId={selectedTenantId}
                companyId={selectedCompanyId}
                companies={tenantCompanies}
                currency={reportingCurrency}
                isSuperAdmin={Boolean(user.isSuperAdmin)}
                currentUserId={user.id}
              />
            )}

            {activeTab === 'cash-position' && (
              <CashPositionVisual
                {...commonVisualProps}
                isFavorite={favoriteDashboards.includes('cash-position')}
                onToggleFavorite={() => void toggleFavorite('cash-position')}
                onOpenOperational={() => handleNavigate('cash')}
              />
            )}

            {activeTab === 'cash-flow' && (
              <CashFlowAnalyticsVisual
                {...commonVisualProps}
                isFavorite={favoriteDashboards.includes('cash-flow')}
                onToggleFavorite={() => void toggleFavorite('cash-flow')}
                onOpenOperational={() => handleNavigate('cash')}
              />
            )}

            {activeTab === 'treasury' && (
              <TreasuryVisual
                {...commonVisualProps}
                isFavorite={favoriteDashboards.includes('treasury')}
                onToggleFavorite={() => void toggleFavorite('treasury')}
                onOpenOperational={() => handleNavigate('treasury-ops')}
              />
            )}

            {activeTab === 'budget' && (
              <BudgetPerformanceVisual
                {...commonVisualProps}
                isFavorite={favoriteDashboards.includes('budget')}
                onToggleFavorite={() => void toggleFavorite('budget')}
                onOpenOperational={() => handleNavigate('planning')}
              />
            )}

            {activeTab === 'working-capital' && (
              <WorkingCapitalVisual
                {...commonVisualProps}
                isFavorite={favoriteDashboards.includes('working-capital')}
                onToggleFavorite={() => void toggleFavorite('working-capital')}
                onOpenOperational={() => handleNavigate('wc-ops')}
              />
            )}

            {activeTab === 'financial-ratios' && (
              <FinancialRatiosVisual
                {...commonVisualProps}
                isFavorite={favoriteDashboards.includes('financial-ratios')}
                onToggleFavorite={() => void toggleFavorite('financial-ratios')}
              />
            )}

            {activeTab === 'forecast' && (
              <FinancialForecastVisual
                {...commonVisualProps}
                isFavorite={favoriteDashboards.includes('forecast')}
                onToggleFavorite={() => void toggleFavorite('forecast')}
                onOpenOperational={() => handleNavigate('planning')}
              />
            )}

            {activeTab === 'scenarios' && (
              <ScenarioAnalysisVisual
                {...commonVisualProps}
                isFavorite={favoriteDashboards.includes('scenarios')}
                onToggleFavorite={() => void toggleFavorite('scenarios')}
                onOpenOperational={() => handleNavigate('planning')}
              />
            )}

            {activeTab === 'stress-testing' && (
              <StressTestingVisual
                {...commonVisualProps}
                isFavorite={favoriteDashboards.includes('stress-testing')}
                onToggleFavorite={() => void toggleFavorite('stress-testing')}
                onOpenOperational={() => handleNavigate('risk')}
              />
            )}

            {activeTab === 'macro-intelligence' && (
              <MacroIntelligenceVisual
                {...commonVisualProps}
                isFavorite={favoriteDashboards.includes('macro-intelligence')}
                onToggleFavorite={() => void toggleFavorite('macro-intelligence')}
                onOpenOperational={() => handleNavigate('macro-ai')}
              />
            )}

            {activeTab === 'industry-intelligence' && (
              <IndustryIntelligenceVisual
                {...commonVisualProps}
                isFavorite={favoriteDashboards.includes('industry-intelligence')}
                onToggleFavorite={() => void toggleFavorite('industry-intelligence')}
                onOpenOperational={() => handleNavigate('industries')}
              />
            )}

            {activeTab === 'commodity-exposure' && (
              <CommodityExposureVisual
                {...commonVisualProps}
                isFavorite={favoriteDashboards.includes('commodity-exposure')}
                onToggleFavorite={() => void toggleFavorite('commodity-exposure')}
                onOpenOperational={() => handleNavigate('macro-ai')}
              />
            )}

            {activeTab === 'sensitivity' && (
              <FinancialSensitivityVisual
                {...commonVisualProps}
                isFavorite={favoriteDashboards.includes('sensitivity')}
                onToggleFavorite={() => void toggleFavorite('sensitivity')}
                onOpenOperational={() => handleNavigate('risk')}
              />
            )}

            {activeTab === 'ai-intelligence' && (
              <AiIntelligenceVisual
                token={token}
                tenantId={selectedTenantId}
                currency={reportingCurrency}
                isDark={darkMode}
                bundle={visualBundle}
                onNavigate={handleNavigate}
              />
            )}

            {activeTab === 'group-consolidation' && (
              <GroupConsolidationVisual
                token={token}
                tenantId={selectedTenantId}
                currency={reportingCurrency}
                isDark={darkMode}
                bundle={visualBundle}
                onNavigate={handleNavigate}
              />
            )}

            {activeTab === 'approval-governance' && (
              <ApprovalGovernanceVisual
                token={token}
                tenantId={selectedTenantId}
                currency={reportingCurrency}
                isDark={darkMode}
                bundle={visualBundle}
                onNavigate={handleNavigate}
              />
            )}

            {activeTab === 'system-monitoring' && (
              <SystemMonitoringVisual
                token={token}
                tenantId={selectedTenantId}
                currency={reportingCurrency}
                isDark={darkMode}
                bundle={visualBundle}
                onNavigate={handleNavigate}
              />
            )}
          </Suspense>

          {/* Preserved Full Operational CRUD Modules */}
          {activeTab === 'cash' && (
            <CashManagementView
              token={token}
              tenantId={selectedTenantId}
              companies={tenantCompanies}
              selectedCompanyId={selectedCompanyId}
              accounts={accounts}
              transactions={filteredTransactions}
              analytics={analytics}
              onRefresh={() => {
                void refreshDomainData();
                void refreshVisualBundle();
              }}
              onInspectFormula={handleInspectFormula}
            />
          )}

          {activeTab === 'treasury-ops' && (
            <TreasuryView
              token={token}
              tenantId={selectedTenantId}
              companies={tenantCompanies}
              selectedCompanyId={selectedCompanyId}
              accounts={accounts}
              instruments={instruments}
              analytics={analytics}
              onRefresh={() => {
                void refreshDomainData();
                void refreshVisualBundle();
              }}
              onInspectFormula={handleInspectFormula}
            />
          )}

          {activeTab === 'planning' && (
            <PlanningAndScenariosView
              token={token}
              tenantId={selectedTenantId}
              companies={tenantCompanies}
              selectedCompanyId={selectedCompanyId}
              budgets={budgets}
              analytics={analytics}
              onRefresh={() => {
                void refreshDomainData();
                void refreshVisualBundle();
              }}
            />
          )}

          {activeTab === 'wc-ops' && (
            <WorkingCapitalView
              token={token}
              tenantId={selectedTenantId}
              companies={tenantCompanies}
              selectedCompanyId={selectedCompanyId}
              items={arApItems}
              analytics={analytics}
              onRefresh={() => {
                void refreshDomainData();
                void refreshVisualBundle();
              }}
              onInspectFormula={handleInspectFormula}
            />
          )}

          {activeTab === 'risk' && (
            <RiskManagementView
              token={token}
              tenantId={selectedTenantId}
              companies={tenantCompanies}
              selectedCompanyId={selectedCompanyId}
              reportingCurrency={reportingCurrency}
            />
          )}

          {activeTab === 'approval' && (
            <ApprovalCenterView
              token={token}
              tenantId={selectedTenantId}
              companies={tenantCompanies}
              selectedCompanyId={selectedCompanyId}
              reportingCurrency={reportingCurrency}
            />
          )}

          {activeTab === 'consolidation' && (
            <ConsolidationView
              token={token}
              tenantId={selectedTenantId}
              groups={tenantGroups}
              companies={tenantCompanies}
              reportingCurrency={reportingCurrency}
            />
          )}

          {activeTab === 'industries' && (
            <IndustryTemplatesView
              token={token}
              tenantId={selectedTenantId}
              selectedCompany={activeCompany}
              companies={tenantCompanies}
              analytics={analytics}
              onRefresh={() => {
                void loadOrgAndUser(token);
                void refreshDomainData();
                void refreshVisualBundle();
              }}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsCenterView
              token={token}
              tenantId={selectedTenantId}
              companies={tenantCompanies}
              selectedCompanyId={selectedCompanyId}
              reportingCurrency={reportingCurrency}
            />
          )}

          {activeTab === 'macro-ai' && (
            <MacroAndAiView
              token={token}
              tenantId={selectedTenantId}
              companies={tenantCompanies}
              selectedCompanyId={selectedCompanyId}
            />
          )}

          {activeTab === 'enterprise-hub' && (
            <Suspense fallback={<VisualFallbackSkeleton />}>
              <EnterpriseSharedModulesView
                token={token}
                tenantId={selectedTenantId}
                currency={reportingCurrency}
              />
            </Suspense>
          )}

          {activeTab === 'module-inventory' && (
            <Suspense fallback={<VisualFallbackSkeleton />}>
              <ModuleInventoryView
                token={token}
                tenantId={selectedTenantId}
                user={user}
                activeRoleCode={activeMembership?.roleCode}
                isDark={darkMode}
                onNavigate={handleNavigate}
              />
            </Suspense>
          )}

          {activeTab === 'governance' && (
            <GovernanceView
              token={token}
              user={user}
              tenantId={selectedTenantId}
              activeTenant={activeTenant}
              groups={tenantGroups}
              companies={tenantCompanies}
              fiscalPeriods={tenantPeriods}
              onRefresh={() => {
                void loadOrgAndUser(token);
                void refreshDomainData();
                void refreshVisualBundle();
              }}
            />
          )}

          {activeTab === 'data-input' && (
            <Suspense fallback={<VisualFallbackSkeleton />}>
              <EnterpriseDataInputView
                token={token}
                tenantId={selectedTenantId}
                groups={tenantGroups}
                companies={tenantCompanies}
                selectedCompanyId={selectedCompanyId}
                accounts={accounts}
                onDataChanged={() => {
                  void loadOrgAndUser(token);
                  void refreshDomainData();
                  void refreshVisualBundle();
                }}
              />
            </Suspense>
          )}

          {activeTab === 'module-audit' && (
            <Suspense fallback={<VisualFallbackSkeleton />}>
              <ModuleAuditHubView
                token={token}
                tenantId={selectedTenantId}
                isDark={darkMode}
              />
            </Suspense>
          )}

          {activeTab === 'audit-engine' && (
            <Suspense fallback={<VisualFallbackSkeleton />}>
              <UwsaeDashboardView
                token={token}
                tenantId={selectedTenantId}
                isDark={darkMode}
              />
            </Suspense>
          )}
        </main>
      </div>

      {globalSearchOpen && (
        <Suspense fallback={null}>
          <GlobalSearchModal
            open={globalSearchOpen}
            onClose={() => setGlobalSearchOpen(false)}
            token={token}
            tenantId={selectedTenantId}
            onNavigate={handleNavigate}
          />
        </Suspense>
      )}
      <FormulaInspectorModal formula={inspectedFormula} onClose={() => setInspectedFormula(null)} />
      <OfflineIndicator lastSyncedAt={lastSyncedAt} />
    </div>
  );
}
