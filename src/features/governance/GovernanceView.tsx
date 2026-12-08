import React, { useEffect, useState } from 'react';
import { Lock, Unlock, Plus, Shield, AlertCircle, Database, UserCheck, KeyRound, Activity, Search, Edit3, Power, HardDriveDownload, RefreshCw, PlayCircle, CheckCircle2 } from 'lucide-react';
import { INDUSTRY_TEMPLATES } from '../../config/industryTemplates';
import { RBAC_MATRIX } from '../../config/rbac';
import { FORMULA_REGISTRY } from '../../lib/financial-engine/registry';
import { apiFetch, ApiError, downloadWithAuth } from '../../lib/apiClient';
import {
  ActionCode,
  AuthenticatedUser,
  BankMasterItem,
  CashFlowCategoryItem,
  ChartOfAccountItem,
  Company,
  CorporateGroup,
  CounterpartyItem,
  CurrencyCode,
  CurrencyItem,
  ExchangeRate,
  FiscalPeriod,
  ModuleCode,
  RoleCode,
  Tenant,
} from '../../types/ctms';
import { StatusBadge } from '../../components/UiPrimitives';

const ALL_CURRENCIES: CurrencyCode[] = ['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'CNY', 'AUD', 'GBP'];
const ALL_MODULES: ModuleCode[] = [
  'organization',
  'cash',
  'treasury',
  'planning',
  'budget',
  'forecast',
  'ar',
  'ap',
  'working_capital',
  'analysis',
  'scenarios',
  'macro',
  'ai_analyst',
  'risk',
  'approval',
  'consolidation',
  'reporting',
  'governance',
];
const ALL_ACTIONS: ActionCode[] = [
  'view',
  'create',
  'update',
  'delete',
  'submit',
  'approve',
  'reject',
  'publish',
  'run',
  'export',
  'reconcile',
  'lock',
  'unlock',
  'administer',
];

export const GovernanceView: React.FC<{
  token: string;
  user: AuthenticatedUser;
  tenantId: string;
  activeTenant?: Tenant | null;
  groups: CorporateGroup[];
  companies: Company[];
  fiscalPeriods: FiscalPeriod[];
  onRefresh: () => void;
}> = ({ token, user, tenantId, activeTenant, groups, companies, fiscalPeriods, onRefresh }) => {
  const [subTab, setSubTab] = useState<'ORG' | 'MASTER' | 'RBAC' | 'AUDIT' | 'PROFILE' | 'FORMULAS' | 'CONNECTORS' | 'BACKUP_DR'>('ORG');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [connectors, setConnectors] = useState<Array<Record<string, unknown>>>([]);
  const [connectorLogs, setConnectorLogs] = useState<Array<Record<string, unknown>>>([]);
  const [editingConnectorId, setEditingConnectorId] = useState<string | null>(null);
  const [connEndpointUrl, setConnEndpointUrl] = useState('');
  const [connTransportMode, setConnTransportMode] = useState<'HTTPS_REST' | 'WEBHOOK_HMAC' | 'STRUCTURED_FEED' | 'SMTP_ENV'>('HTTPS_REST');
  const [connAuthEnvVar, setConnAuthEnvVar] = useState('');
  const [busyConnectorId, setBusyConnectorId] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<{
    events: Array<Record<string, unknown>>;
    summary: Array<Record<string, unknown>>;
  } | null>(null);
  const [backupOverview, setBackupOverview] = useState<{
    policy: {
      targetRpoMinutes: number;
      targetRtoMs: number;
      retentionCount: number;
      autoVerifyEnabled: boolean;
    };
    storageMode: string;
    backupDirLabel: string;
    snapshots: Array<Record<string, unknown>>;
    drills: Array<Record<string, unknown>>;
    summary: {
      totalSnapshots: number;
      verifiedSnapshots: number;
      totalDrills: number;
      passedDrills: number;
      slaCompliancePct: number;
      lastRtoMs: number | null;
      lastRpoMinutes: number | null;
    };
  } | null>(null);
  const [policyRpoMin, setPolicyRpoMin] = useState(60);
  const [policyRtoMs, setPolicyRtoMs] = useState(30000);
  const [policyRetention, setPolicyRetention] = useState(10);
  const [policyAutoVerify, setPolicyAutoVerify] = useState(true);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [verifyingBackupId, setVerifyingBackupId] = useState<string | null>(null);

  const [rates, setRates] = useState<ExchangeRate[]>([]);
  const [orgUsers, setOrgUsers] = useState<Array<Record<string, unknown>>>([]);
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>>>([]);

  // Structure & Master Data state
  const [branches, setBranches] = useState<Array<Record<string, unknown>>>([]);
  const [departments, setDepartments] = useState<Array<Record<string, unknown>>>([]);
  const [businessUnits, setBusinessUnits] = useState<Array<Record<string, unknown>>>([]);
  const [costCenters, setCostCenters] = useState<Array<Record<string, unknown>>>([]);
  const [currencies, setCurrencies] = useState<CurrencyItem[]>([]);
  const [bankMaster, setBankMaster] = useState<BankMasterItem[]>([]);
  const [cfCategories, setCfCategories] = useState<CashFlowCategoryItem[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<Array<{ id: string; code: string; name: string; is_active: number }>>([]);
  const [coaList, setCoaList] = useState<ChartOfAccountItem[]>([]);
  const [counterparties, setCounterparties] = useState<CounterpartyItem[]>([]);
  const [readyInfo, setReadyInfo] = useState<Record<string, unknown> | null>(null);

  // Tenant & Corporate Group Forms
  const [tenName, setTenName] = useState(activeTenant?.name || '');
  const [tenTimezone, setTenTimezone] = useState(activeTenant?.timezone || 'Asia/Jakarta');
  const [tenCurrency, setTenCurrency] = useState<CurrencyCode>(activeTenant?.defaultCurrency || 'IDR');
  const [tenFyStart, setTenFyStart] = useState<number>(activeTenant?.fiscalYearStartMonth || 1);
  const [grpName, setGrpName] = useState('');
  const [grpCode, setGrpCode] = useState('');
  const [grpCurrency, setGrpCurrency] = useState<CurrencyCode>('IDR');

  // Edit Company Inline Modal State
  const [editingCompany, setEditingCompany] = useState<Company | null>(null);
  const [editCompName, setEditCompName] = useState('');
  const [editCompLegal, setEditCompLegal] = useState('');
  const [editCompTaxId, setEditCompTaxId] = useState('');

  // Business Unit & Cost Center Forms
  const [buCompanyId, setBuCompanyId] = useState(companies[0]?.id || '');
  const [buCode, setBuCode] = useState('');
  const [buName, setBuName] = useState('');
  const [ccCompanyId, setCcCompanyId] = useState(companies[0]?.id || '');
  const [ccCode, setCcCode] = useState('');
  const [ccName, setCcName] = useState('');

  // Company Form
  const [compName, setCompName] = useState('');
  const [compLegal, setCompLegal] = useState('');
  const [compCode, setCompCode] = useState('');
  const [compIndustry, setCompIndustry] = useState('MANUFACTURING');
  const [compCurrency, setCompCurrency] = useState<CurrencyCode>('IDR');

  // Branch & Dept Forms
  const [branchCompanyId, setBranchCompanyId] = useState(companies[0]?.id || '');
  const [branchName, setBranchName] = useState('');
  const [branchCode, setBranchCode] = useState('');
  const [branchCity, setBranchCity] = useState('');

  const [deptCompanyId, setDeptCompanyId] = useState(companies[0]?.id || '');
  const [deptName, setDeptName] = useState('');
  const [deptCostCenter, setDeptCostCenter] = useState('');

  // Fiscal period creation
  const [fpCompanyId, setFpCompanyId] = useState(companies[0]?.id || '');
  const [fpCode, setFpCode] = useState('2026-12');

  // Master Data Forms (Bank Master, Category, COA, Counterparty)
  const [bmCode, setBmCode] = useState('');
  const [bmName, setBmName] = useState('');
  const [bmSwift, setBmSwift] = useState('');
  const [catCode, setCatCode] = useState('');
  const [catName, setCatName] = useState('');
  const [catSection, setCatSection] = useState<'OPERATING' | 'INVESTING' | 'FINANCING'>('OPERATING');
  const [catRule, setCatRule] = useState<'INFLOW' | 'OUTFLOW' | 'BOTH'>('BOTH');

  const [coaCode, setCoaCode] = useState('');
  const [coaName, setCoaName] = useState('');
  const [coaType, setCoaType] = useState<ChartOfAccountItem['accountType']>('ASSET');
  const [coaSection, setCoaSection] = useState<'OPERATING' | 'INVESTING' | 'FINANCING' | ''>('OPERATING');
  const [coaParentId, setCoaParentId] = useState('');
  const [coaIsHeader, setCoaIsHeader] = useState(false);

  // Counterparty Form
  const [cpCode, setCpCode] = useState('');
  const [cpName, setCpName] = useState('');
  const [cpType, setCpType] = useState<CounterpartyItem['counterpartyType']>('CUSTOMER');

  // FX Rate Form
  const [fxFrom, setFxFrom] = useState<CurrencyCode>('USD');
  const [fxTo, setFxTo] = useState<CurrencyCode>('IDR');
  const [fxRate, setFxRate] = useState('15850.00');

  // User + Role Form (User & PIN first)
  const [newUserName, setNewUserName] = useState('');
  const [newUserUsername, setNewUserUsername] = useState('');
  const [newUserPin, setNewUserPin] = useState('');
  const [newUserRole, setNewUserRole] = useState<RoleCode>('COMPANY_CFO');
  const [newUserScope, setNewUserScope] = useState<'GROUP' | 'COMPANY'>('COMPANY');
  const [newUserCompId, setNewUserCompId] = useState(companies[0]?.id || '');

  // Dynamic RBAC Overrides State
  const [rbacOverrides, setRbacOverrides] = useState<Array<{ roleCode: RoleCode; moduleCode: ModuleCode; actionCode: ActionCode; allowed: boolean }>>([]);
  const [selectedRbacRole, setSelectedRbacRole] = useState<RoleCode>('ACCOUNTANT');

  // Inline Admin Reset PIN state
  const [resetPinUserId, setResetPinUserId] = useState<string | null>(null);
  const [resetPinValue, setResetPinValue] = useState('');

  // Audit Search Filters
  const [auditActorFilter, setAuditActorFilter] = useState('');
  const [auditActionFilter, setAuditActionFilter] = useState('');
  const [auditEntityFilter, setAuditEntityFilter] = useState('');

  // Profile & Change PIN / Password
  const [profileName, setProfileName] = useState(user.fullName);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  useEffect(() => {
    if (activeTenant) {
      setTenName(activeTenant.name);
      setTenTimezone(activeTenant.timezone || 'Asia/Jakarta');
      setTenCurrency(activeTenant.defaultCurrency);
      setTenFyStart(activeTenant.fiscalYearStartMonth || 1);
    }
  }, [activeTenant]);

  const loadGovernanceData = async () => {
    if (!tenantId) return;
    await Promise.all([
      apiFetch<{ rates: ExchangeRate[] }>(`/api/org/exchange-rates?tenantId=${tenantId}`, { token })
        .then((r) => setRates(r.rates))
        .catch(() => undefined),
      apiFetch<{ users: Array<Record<string, unknown>> }>(`/api/governance/users?tenantId=${tenantId}`, { token })
        .then((u) => setOrgUsers(u.users))
        .catch(() => undefined),
      apiFetch<{
        branches: Array<Record<string, unknown>>;
        departments: Array<Record<string, unknown>>;
        businessUnits?: Array<Record<string, unknown>>;
        costCenters?: Array<Record<string, unknown>>;
      }>(
        `/api/org/structure?tenantId=${tenantId}`,
        { token }
      )
        .then((s) => {
          setBranches(s.branches);
          setDepartments(s.departments);
          setBusinessUnits(s.businessUnits ?? []);
          setCostCenters(s.costCenters ?? []);
        })
        .catch(() => undefined),
      apiFetch<{
        currencies: CurrencyItem[];
        banks: BankMasterItem[];
        cashFlowCategories: CashFlowCategoryItem[];
        paymentMethods?: Array<{ id: string; code: string; name: string; is_active: number }>;
      }>(
        '/api/master-data/reference',
        { token }
      )
        .then((m) => {
          setCurrencies(m.currencies);
          setBankMaster(m.banks);
          setCfCategories(m.cashFlowCategories);
          setPaymentMethods(m.paymentMethods ?? []);
        })
        .catch(() => undefined),
      apiFetch<{ accounts: ChartOfAccountItem[] }>(`/api/master-data/coa?tenantId=${tenantId}`, { token })
        .then((c) => setCoaList(c.accounts))
        .catch(() => undefined),
      apiFetch<{ overrides: Array<{ roleCode: RoleCode; moduleCode: ModuleCode; actionCode: ActionCode; allowed: boolean }> }>(
        `/api/governance/rbac?tenantId=${tenantId}`,
        { token }
      )
        .then((r) => setRbacOverrides(r.overrides))
        .catch(() => undefined),
      apiFetch<{ counterparties: Array<Record<string, unknown>> }>(
        `/api/master-data/counterparties?tenantId=${tenantId}`,
        { token }
      )
        .then((c) => {
          setCounterparties(
            c.counterparties.map((r) => ({
              id: String(r.id),
              tenantId: String(r.tenant_id),
              companyId: r.company_id ? String(r.company_id) : null,
              code: String(r.code),
              name: String(r.name),
              counterpartyType: String(r.counterparty_type) as CounterpartyItem['counterpartyType'],
              taxId: String(r.tax_id || ''),
              status: String(r.status || 'ACTIVE') as 'ACTIVE' | 'INACTIVE',
              createdAt: String(r.created_at || ''),
            }))
          );
        })
        .catch(() => undefined),
      apiFetch<Record<string, unknown>>('/api/ready')
        .then((r) => setReadyInfo(r))
        .catch(() => undefined),
      apiFetch<{ connectors: Array<Record<string, unknown>>; logs?: Array<Record<string, unknown>> }>(`/api/phase3/connectors?tenantId=${tenantId}`, { token })
        .then((c) => {
          setConnectors(c.connectors);
          setConnectorLogs(c.logs || []);
        })
        .catch(() => undefined),
      apiFetch<{ events: Array<Record<string, unknown>>; summary: Array<Record<string, unknown>> }>(
        `/api/phase3/telemetry?tenantId=${tenantId}`,
        { token }
      )
        .then((t) => setTelemetry(t))
        .catch(() => undefined),
      apiFetch<{
        policy: { targetRpoMinutes: number; targetRtoMs: number; retentionCount: number; autoVerifyEnabled: boolean };
        storageMode: string;
        backupDirLabel: string;
        snapshots: Array<Record<string, unknown>>;
        drills: Array<Record<string, unknown>>;
        summary: {
          totalSnapshots: number;
          verifiedSnapshots: number;
          totalDrills: number;
          passedDrills: number;
          slaCompliancePct: number;
          lastRtoMs: number | null;
          lastRpoMinutes: number | null;
        };
      }>(`/api/governance/backups/overview?tenantId=${tenantId}`, { token })
        .then((b) => {
          setBackupOverview(b);
          setPolicyRpoMin(b.policy.targetRpoMinutes);
          setPolicyRtoMs(b.policy.targetRtoMs);
          setPolicyRetention(b.policy.retentionCount);
          setPolicyAutoVerify(b.policy.autoVerifyEnabled);
        })
        .catch(() => undefined),
    ]);
    await searchAuditLogs();
  };

  const searchAuditLogs = async () => {
    if (!tenantId) return;
    const qs = new URLSearchParams({ tenantId });
    if (auditActorFilter.trim()) qs.set('actorEmail', auditActorFilter.trim());
    if (auditActionFilter.trim()) qs.set('action', auditActionFilter.trim().toUpperCase());
    if (auditEntityFilter.trim()) qs.set('entity', auditEntityFilter.trim().toLowerCase());
    try {
      const res = await apiFetch<{ logs: Array<Record<string, unknown>> }>(
        `/api/governance/audit-logs/search?${qs.toString()}`,
        { token }
      );
      setAuditLogs(res.logs);
    } catch {
      // ignore if viewer cannot access audit
    }
  };

  useEffect(() => {
    void loadGovernanceData();
  }, [tenantId]);

  const handleCreateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiFetch('/api/org/companies', {
        method: 'POST',
        token,
        body: {
          tenantId,
          groupId: groups[0]?.id,
          name: compName,
          legalEntityName: compLegal || compName,
          code: compCode,
          industryCode: compIndustry,
          baseCurrency: compCurrency,
        },
      });
      setCompName('');
      setCompLegal('');
      setCompCode('');
      setSuccess('Entitas perusahaan baru berhasil ditambahkan.');
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membuat perusahaan.');
    }
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiFetch('/api/org/branches', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: branchCompanyId || companies[0]?.id,
          name: branchName,
          code: branchCode,
          city: branchCity,
        },
      });
      setBranchName('');
      setBranchCode('');
      setBranchCity('');
      setSuccess('Cabang baru berhasil ditambahkan.');
      await loadGovernanceData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membuat cabang.');
    }
  };

  const handleCreateDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiFetch('/api/org/departments', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: deptCompanyId || companies[0]?.id,
          name: deptName,
          costCenterCode: deptCostCenter,
        },
      });
      setDeptName('');
      setDeptCostCenter('');
      setSuccess('Departemen & Cost Center berhasil ditambahkan.');
      await loadGovernanceData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membuat departemen.');
    }
  };

  const handleCreateFiscalPeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    const [yr, mo] = fpCode.split('-');
    const lastDay = new Date(Number(yr), Number(mo), 0).getDate();
    try {
      await apiFetch('/api/org/fiscal-periods', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: fpCompanyId || companies[0]?.id,
          periodCode: fpCode,
          startDate: `${fpCode}-01`,
          endDate: `${fpCode}-${String(lastDay).padStart(2, '0')}`,
        },
      });
      setSuccess(`Periode fiskal ${fpCode} dibuka (OPEN).`);
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membuat periode fiskal.');
    }
  };

  const handleCreateCounterparty = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiFetch('/api/master-data/counterparties', {
        method: 'POST',
        token,
        body: { tenantId, code: cpCode, name: cpName, counterpartyType: cpType },
      });
      setCpCode('');
      setCpName('');
      setSuccess('Mitra / Counterparty master berhasil disimpan.');
      await loadGovernanceData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan counterparty.');
    }
  };

  const handleAddFxRate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/org/exchange-rates', {
        method: 'POST',
        token,
        body: {
          tenantId,
          fromCurrency: fxFrom,
          toCurrency: fxTo,
          rate: fxRate,
          effectiveDate: '2026-11-29',
          source: 'Manual Treasury Rate',
        },
      });
      setSuccess(`Kurs ${fxFrom}/${fxTo} disimpan.`);
      await loadGovernanceData();
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menambah kurs.');
    }
  };

  const handleTogglePeriodLock = async (periodId: string) => {
    setError(null);
    try {
      await apiFetch(`/api/org/fiscal-periods/${periodId}/toggle-lock`, { method: 'POST', token });
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengubah status kunci periode.');
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!/^\d{4,8}$/.test(newUserPin)) {
      setError('PIN harus terdiri dari 4 sampai 8 digit angka.');
      return;
    }
    try {
      await apiFetch('/api/governance/users', {
        method: 'POST',
        token,
        body: {
          tenantId,
          groupId: groups[0]?.id ?? null,
          companyId: newUserScope === 'COMPANY' ? newUserCompId || companies[0]?.id : null,
          fullName: newUserName,
          username: newUserUsername.trim() || undefined,
          pin: newUserPin,
          roleCode: newUserRole,
          scope: newUserScope,
          approvalLimitDecimal: '5000000000.00',
        },
      });
      setNewUserName('');
      setNewUserUsername('');
      setNewUserPin('');
      setSuccess('Pengguna, PIN akses, dan hak RBAC berhasil disimpan.');
      await loadGovernanceData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menambahkan pengguna.');
    }
  };

  const handleAdminResetPin = async (targetUserId: string) => {
    setError(null);
    setSuccess(null);
    if (!/^\d{4,8}$/.test(resetPinValue)) {
      setError('PIN baru harus terdiri dari 4 sampai 8 digit angka.');
      return;
    }
    try {
      await apiFetch(`/api/governance/users/${targetUserId}/reset-pin`, {
        method: 'POST',
        token,
        body: { tenantId, newPin: resetPinValue },
      });
      setResetPinUserId(null);
      setResetPinValue('');
      setSuccess('PIN pengguna berhasil diperbarui.');
      await loadGovernanceData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengatur ulang PIN.');
    }
  };

  const handleUpdateUserStatus = async (userId: string, status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED') => {
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/governance/users/${userId}/status`, {
        method: 'PATCH',
        token,
        body: { tenantId, status },
      });
      setSuccess(`Status pengguna diperbarui menjadi ${status}.`);
      await loadGovernanceData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengubah status pengguna.');
    }
  };

  const handleToggleRbacOverride = async (roleCode: RoleCode, moduleCode: ModuleCode, actionCode: ActionCode, nextAllowed: boolean | null) => {
    setError(null);
    setSuccess(null);
    try {
      await apiFetch('/api/governance/rbac/permission', {
        method: 'PUT',
        token,
        body: { tenantId, roleCode, moduleCode, actionCode, allowed: nextAllowed },
      });
      setSuccess(`Izin RBAC ${roleCode} (${moduleCode}:${actionCode}) diperbarui.`);
      await loadGovernanceData();
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui izin RBAC dinamis.');
    }
  };

  const handleUpdateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiFetch('/api/org/tenant', {
        method: 'PATCH',
        token,
        body: { tenantId, name: tenName, defaultCurrency: tenCurrency, timezone: tenTimezone, fiscalYearStartMonth: tenFyStart },
      });
      setSuccess('Pengaturan Tenant berhasil disimpan.');
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan pengaturan tenant.');
    }
  };

  const handleCreateCorporateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiFetch('/api/org/corporate-groups', {
        method: 'POST',
        token,
        body: { tenantId, name: grpName, code: grpCode, reportingCurrency: grpCurrency },
      });
      setGrpName('');
      setGrpCode('');
      setSuccess('Corporate Group baru berhasil ditambahkan.');
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membuat Corporate Group.');
    }
  };

  const handleUpdateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCompany) return;
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/org/companies/${editingCompany.id}`, {
        method: 'PATCH',
        token,
        body: { name: editCompName, legalEntityName: editCompLegal, taxId: editCompTaxId },
      });
      setEditingCompany(null);
      setSuccess('Profil entitas perusahaan berhasil diperbarui.');
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui perusahaan.');
    }
  };

  const handleCreateBu = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/org/business-units', {
        method: 'POST',
        token,
        body: { tenantId, companyId: buCompanyId || companies[0]?.id, code: buCode, name: buName },
      });
      setBuCode('');
      setBuName('');
      setSuccess('Business Unit berhasil ditambahkan.');
      await loadGovernanceData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menambah Business Unit.');
    }
  };

  const handleCreateCostCenter = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/org/cost-centers', {
        method: 'POST',
        token,
        body: { tenantId, companyId: ccCompanyId || companies[0]?.id, code: ccCode, name: ccName },
      });
      setCcCode('');
      setCcName('');
      setSuccess('Cost Center berhasil ditambahkan.');
      await loadGovernanceData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menambah Cost Center.');
    }
  };

  const handleCreateBankMaster = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/master-data/banks', {
        method: 'POST',
        token,
        body: { tenantId, code: bmCode, name: bmName, swiftCode: bmSwift },
      });
      setBmCode('');
      setBmName('');
      setBmSwift('');
      setSuccess('Bank Master berhasil ditambahkan.');
      await loadGovernanceData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menambah Bank Master.');
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/master-data/transaction-categories', {
        method: 'POST',
        token,
        body: { tenantId, categoryCode: catCode, categoryName: catName, cashFlowSection: catSection, directionRule: catRule },
      });
      setCatCode('');
      setCatName('');
      setSuccess('Kategori arus kas baru berhasil disimpan.');
      await loadGovernanceData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menambah kategori arus kas.');
    }
  };

  const handleCreateCoa = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiFetch('/api/master-data/coa', {
        method: 'POST',
        token,
        body: {
          tenantId,
          code: coaCode,
          name: coaName,
          accountType: coaType,
          cashFlowSection: coaSection || null,
          parentId: coaParentId || null,
          isHeader: coaIsHeader,
        },
      });
      setCoaCode('');
      setCoaName('');
      setCoaParentId('');
      setCoaIsHeader(false);
      setSuccess('Akun Chart of Accounts (COA) berhasil ditambahkan.');
      await loadGovernanceData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menambah akun COA.');
    }
  };

  const handleToggleMasterStatus = async (endpoint: string, label: string) => {
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(endpoint, { method: 'PATCH', token, body: { tenantId } });
      setSuccess(`Status ${label} diperbarui.`);
      await loadGovernanceData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : `Gagal mengubah status ${label}.`);
    }
  };

  const handleUpdateMembershipRole = async (membershipId: string, roleCode: RoleCode, scope: string, companyId: string | null) => {
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/governance/memberships/${membershipId}`, {
        method: 'PATCH',
        token,
        body: { tenantId, roleCode, scope, companyId },
      });
      setSuccess('Role pengguna berhasil diperbarui.');
      await loadGovernanceData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui role pengguna.');
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        token,
        body: { fullName: profileName },
      });
      setSuccess('Profil pengguna berhasil diperbarui.');
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui profil.');
    }
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!/^\d{4,8}$/.test(newPin)) {
      setError('PIN baru harus terdiri dari 4 sampai 8 digit angka.');
      return;
    }
    try {
      await apiFetch('/api/auth/change-pin', {
        method: 'POST',
        token,
        body: {
          currentPin: user.hasPin ? currentPin : undefined,
          newPin,
        },
      });
      setCurrentPin('');
      setNewPin('');
      setSuccess('PIN akses Anda berhasil disimpan dan dicatat di audit trail.');
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui PIN.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        token,
        body: { currentPassword, newPassword },
      });
      setCurrentPassword('');
      setNewPassword('');
      setSuccess('Kata sandi berhasil diperbarui dan tercatat di audit trail.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengubah kata sandi.');
    }
  };

  const handleSeedDemo = async () => {
    setError(null);
    setSuccess(null);
    try {
      await apiFetch('/api/governance/seed-demo', { method: 'POST', token });
      setSuccess('Tenant Sandbox [DEMO] berhasil dibuat/direset ulang.');
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membuat data sandbox demo.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
          {[
            { id: 'ORG', label: 'Organisasi, Cabang & Period Lock' },
            { id: 'MASTER', label: 'Master Data Referensi' },
            { id: 'RBAC', label: 'Pengguna & 15 Role RBAC' },
            { id: 'AUDIT', label: 'Audit Trail' },
            { id: 'PROFILE', label: 'Profil & Kesehatan Sistem' },
            { id: 'FORMULAS', label: 'Formula Registry' },
            { id: 'CONNECTORS', label: 'Konektor & Telemetri' },
            { id: 'BACKUP_DR', label: 'Backup & DR (RPO/RTO)' },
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

        {user.isSuperAdmin && (
          <button
            type="button"
            onClick={handleSeedDemo}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Database className="w-3.5 h-3.5" /> Reset Sandbox [DEMO]
          </button>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/60 p-3 text-xs text-red-700 dark:text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/50 p-3 text-xs text-emerald-800 dark:text-emerald-300">
          {success}
        </div>
      )}

      {/* TAB 1: ORG, TENANT, GROUP, COMPANIES, BRANCHES, BU, COST CENTERS, PERIOD LOCK, FX */}
      {subTab === 'ORG' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Pengaturan Tenant &amp; Corporate Group</h3>
              <form onSubmit={handleUpdateTenant} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <input required placeholder="Nama Tenant" value={tenName} onChange={(e) => setTenName(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2" />
                <input required placeholder="Zona Waktu (Asia/Jakarta)" value={tenTimezone} onChange={(e) => setTenTimezone(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
                <select value={tenCurrency} onChange={(e) => setTenCurrency(e.target.value as CurrencyCode)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2">
                  {ALL_CURRENCIES.map((c) => <option key={c} value={c}>Default: {c}</option>)}
                </select>
                <div className="flex gap-2">
                  <select value={tenFyStart} onChange={(e) => setTenFyStart(Number(e.target.value))} className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-2">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => (
                      <option key={m} value={m}>Awal Fiskal Bln {m}</option>
                    ))}
                  </select>
                  <button type="submit" className="rounded-lg bg-[#0F4C81] px-3 py-2 font-medium text-white shrink-0">Simpan Tenant</button>
                </div>
              </form>

              <div className="pt-3 border-t border-slate-100 dark:border-[#293544] space-y-2.5">
                <h4 className="text-xs font-semibold text-slate-900 dark:text-white">Corporate Group ({groups.length})</h4>
                <form onSubmit={handleCreateCorporateGroup} className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
                  <input required placeholder="Nama Grup" value={grpName} onChange={(e) => setGrpName(e.target.value)} className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5" />
                  <input required placeholder="Kode (GRP-02)" value={grpCode} onChange={(e) => setGrpCode(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 font-mono" />
                  <div className="flex gap-1">
                    <select value={grpCurrency} onChange={(e) => setGrpCurrency(e.target.value as CurrencyCode)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5">
                      {ALL_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                    <button type="submit" className="rounded-lg bg-[#0F4C81] px-2.5 py-1.5 text-white shrink-0">+</button>
                  </div>
                </form>
                <div className="space-y-1 text-xs max-h-24 overflow-y-auto">
                  {groups.map((g) => (
                    <div key={g.id} className="flex justify-between rounded border border-slate-100 dark:border-[#293544] px-2.5 py-1.5">
                      <span className="font-medium">{g.name}</span>
                      <span className="font-mono text-slate-500">{g.code} · {g.reportingCurrency}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Daftar &amp; Tambah Entitas Perusahaan ({companies.length})</h3>
              <form onSubmit={handleCreateCompany} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <input required placeholder="Nama Perusahaan" value={compName} onChange={(e) => setCompName(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2" />
                <input placeholder="Nama Badan Hukum (PT)" value={compLegal} onChange={(e) => setCompLegal(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2" />
                <input required placeholder="Kode Entitas (cth: SUB-02)" value={compCode} onChange={(e) => setCompCode(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
                <select value={compIndustry} onChange={(e) => setCompIndustry(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2">
                  {INDUSTRY_TEMPLATES.map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}
                </select>
                <select value={compCurrency} onChange={(e) => setCompCurrency(e.target.value as CurrencyCode)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2">
                  {ALL_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <button type="submit" className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F4C81] px-4 py-2 font-medium text-white">
                  <Plus className="w-3.5 h-3.5" /> Tambah Perusahaan
                </button>
              </form>
              <div className="max-h-36 overflow-y-auto space-y-1 text-xs">
                {companies.map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-2 rounded border border-slate-100 dark:border-[#293544] px-2.5 py-1.5">
                    <div className="min-w-0">
                      <div className="font-medium truncate">{c.name} <span className="font-mono text-slate-500">({c.code})</span></div>
                      <div className="text-[11px] text-slate-500 truncate">{c.legalEntityName} · NPWP: {c.taxId || '-'}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCompany(c);
                        setEditCompName(c.name);
                        setEditCompLegal(c.legalEntityName);
                        setEditCompTaxId(c.taxId || '');
                      }}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2 py-0.5 text-[11px] hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                    >
                      <Edit3 className="w-3 h-3" /> Edit
                    </button>
                  </div>
                ))}
              </div>
              {editingCompany && (
                <form onSubmit={handleUpdateCompany} className="rounded-lg border border-[#0F4C81]/40 bg-sky-50/40 dark:bg-[#0B0F14] p-3 space-y-2 text-xs">
                  <div className="font-semibold">Edit Perusahaan: {editingCompany.code}</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input required value={editCompName} onChange={(e) => setEditCompName(e.target.value)} placeholder="Nama Perusahaan" className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2 py-1" />
                    <input required value={editCompLegal} onChange={(e) => setEditCompLegal(e.target.value)} placeholder="Badan Hukum" className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2 py-1" />
                    <input value={editCompTaxId} onChange={(e) => setEditCompTaxId(e.target.value)} placeholder="NPWP / Tax ID" className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2 py-1 font-mono" />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setEditingCompany(null)} className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1">Batal</button>
                    <button type="submit" className="rounded bg-[#0F4C81] px-3 py-1 text-white">Simpan</button>
                  </div>
                </form>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-5">
              <div className="space-y-3">
                <h4 className="text-xs font-semibold text-slate-900 dark:text-white">Cabang &amp; Unit Operasional ({branches.length})</h4>
                <form onSubmit={handleCreateBranch} className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
                  <select value={branchCompanyId} onChange={(e) => setBranchCompanyId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5">
                    {companies.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
                  </select>
                  <input required placeholder="Nama Cabang" value={branchName} onChange={(e) => setBranchName(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5" />
                  <input required placeholder="Kode (SBY-01)" value={branchCode} onChange={(e) => setBranchCode(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 font-mono" />
                  <div className="flex gap-1">
                    <input placeholder="Kota" value={branchCity} onChange={(e) => setBranchCity(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5" />
                    <button type="submit" className="rounded-lg bg-[#0F4C81] px-2.5 py-1.5 text-white shrink-0">+</button>
                  </div>
                </form>
                <div className="max-h-28 overflow-y-auto space-y-1 text-xs">
                  {branches.map((b) => (
                    <div key={String(b.id)} className="flex justify-between rounded border border-slate-100 dark:border-[#293544] px-2.5 py-1.5">
                      <span className="font-medium">{String(b.name)}</span>
                      <span className="font-mono text-slate-500">{String(b.code)} · {String(b.city || '-')}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 dark:border-[#293544] space-y-3">
                <h4 className="text-xs font-semibold text-slate-900 dark:text-white">Departemen ({departments.length})</h4>
                <form onSubmit={handleCreateDepartment} className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <select value={deptCompanyId} onChange={(e) => setDeptCompanyId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5">
                    {companies.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
                  </select>
                  <input required placeholder="Nama Departemen" value={deptName} onChange={(e) => setDeptName(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5" />
                  <div className="flex gap-1">
                    <input required placeholder="Cost Center (CC-01)" value={deptCostCenter} onChange={(e) => setDeptCostCenter(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 font-mono" />
                    <button type="submit" className="rounded-lg bg-[#0F4C81] px-2.5 py-1.5 text-white shrink-0">+</button>
                  </div>
                </form>
                <div className="max-h-24 overflow-y-auto space-y-1 text-xs">
                  {departments.map((d) => (
                    <div key={String(d.id)} className="flex justify-between rounded border border-slate-100 dark:border-[#293544] px-2.5 py-1.5">
                      <span className="font-medium">{String(d.name)}</span>
                      <span className="font-mono text-slate-500">{String(d.cost_center_code)}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 dark:border-[#293544] grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-white">Business Unit ({businessUnits.length})</h4>
                  <form onSubmit={handleCreateBu} className="space-y-1.5 text-xs">
                    <select value={buCompanyId} onChange={(e) => setBuCompanyId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1">
                      {companies.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
                    </select>
                    <div className="flex gap-1">
                      <input required placeholder="Kode (BU-01)" value={buCode} onChange={(e) => setBuCode(e.target.value)} className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1 font-mono" />
                      <input required placeholder="Nama BU" value={buName} onChange={(e) => setBuName(e.target.value)} className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1" />
                      <button type="submit" className="rounded-lg bg-[#0F4C81] px-2.5 py-1 text-white">+</button>
                    </div>
                  </form>
                  <div className="max-h-24 overflow-y-auto space-y-1 text-[11px]">
                    {businessUnits.map((bu) => (
                      <div key={String(bu.id)} className="flex justify-between rounded border border-slate-100 dark:border-[#293544] px-2 py-1">
                        <span><strong>{String(bu.code)}</strong> {String(bu.name)}</span>
                        <span className="font-mono text-slate-500">{String(bu.status)}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-white">Cost Center ({costCenters.length})</h4>
                  <form onSubmit={handleCreateCostCenter} className="space-y-1.5 text-xs">
                    <select value={ccCompanyId} onChange={(e) => setCcCompanyId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1">
                      {companies.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
                    </select>
                    <div className="flex gap-1">
                      <input required placeholder="Kode (CC-01)" value={ccCode} onChange={(e) => setCcCode(e.target.value)} className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1 font-mono" />
                      <input required placeholder="Nama CC" value={ccName} onChange={(e) => setCcName(e.target.value)} className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1" />
                      <button type="submit" className="rounded-lg bg-[#0F4C81] px-2.5 py-1 text-white">+</button>
                    </div>
                  </form>
                  <div className="max-h-24 overflow-y-auto space-y-1 text-[11px]">
                    {costCenters.map((cc) => (
                      <div key={String(cc.id)} className="flex justify-between rounded border border-slate-100 dark:border-[#293544] px-2 py-1">
                        <span><strong>{String(cc.code)}</strong> {String(cc.name)}</span>
                        <span className="font-mono text-slate-500">{String(cc.status)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-6">
              <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Kurs Valuta Asing Eksplisit</h3>
                <form onSubmit={handleAddFxRate} className="grid grid-cols-4 gap-2 text-xs">
                  <select value={fxFrom} onChange={(e) => setFxFrom(e.target.value as CurrencyCode)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-2">
                    {ALL_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <select value={fxTo} onChange={(e) => setFxTo(e.target.value as CurrencyCode)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-2">
                    {ALL_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <input required value={fxRate} onChange={(e) => setFxRate(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-2 font-mono" />
                  <button type="submit" className="rounded-lg bg-[#0F4C81] px-3 py-2 font-medium text-white">Simpan Kurs</button>
                </form>
                <div className="overflow-x-auto max-h-48">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                        <th className="py-2 font-medium">Pasangan</th>
                        <th className="py-2 font-medium text-right">Kurs</th>
                        <th className="py-2 font-medium">Tanggal</th>
                        <th className="py-2 font-medium">Sumber</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {rates.map((r) => (
                        <tr key={r.id}>
                          <td className="py-2 font-mono font-medium">{r.fromCurrency}/{r.toCurrency}</td>
                          <td className="py-2 text-right font-mono tabular-nums">{r.rate}</td>
                          <td className="py-2 font-mono text-slate-500">{r.effectiveDate}</td>
                          <td className="py-2 text-slate-500">{r.source}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Kontrol Kunci Periode Fiskal (Period Lock)</h4>
                <form onSubmit={handleCreateFiscalPeriod} className="flex gap-2 text-xs">
                  <select value={fpCompanyId} onChange={(e) => setFpCompanyId(e.target.value)} className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5">
                    {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  <input required placeholder="YYYY-MM" pattern="\d{4}-\d{2}" value={fpCode} onChange={(e) => setFpCode(e.target.value)} className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 font-mono" />
                  <button type="submit" className="rounded-lg bg-[#0F4C81] px-3 py-1.5 font-medium text-white">Buka Periode</button>
                </form>
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {fiscalPeriods.map((p) => {
                    const comp = companies.find((c) => c.id === p.companyId);
                    return (
                      <div key={p.id} className="flex items-center justify-between gap-2 rounded-lg border border-[#DCE3EC] dark:border-[#293544] px-3 py-2 text-xs">
                        <div>
                          <span className="font-medium text-slate-900 dark:text-white">{comp?.name ?? p.companyId}</span>
                          <span className="ml-2 font-mono text-slate-500">{p.periodCode}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleTogglePeriodLock(p.id)}
                          className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium ${
                            p.status === 'LOCKED'
                              ? 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300 border border-red-200 dark:border-red-900'
                              : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900'
                          }`}
                        >
                          {p.status === 'LOCKED' ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                          {p.status}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MASTER DATA & CHART OF ACCOUNTS */}
      {subTab === 'MASTER' && (
        <div className="space-y-6">
          {/* Chart of Accounts Full CRUD */}
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Chart of Accounts (Bagan Akun Akuntansi / COA · {coaList.length})</h3>
                <p className="text-xs text-slate-500">Kode unik per tenant, dukungan hierarki induk, dan pemetaan langsung ke transaksi kas.</p>
              </div>
            </div>
            <form onSubmit={handleCreateCoa} className="grid grid-cols-1 sm:grid-cols-6 gap-2 text-xs">
              <input required placeholder="Kode (cth: 1101)" value={coaCode} onChange={(e) => setCoaCode(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 font-mono" />
              <input required placeholder="Nama Akun" value={coaName} onChange={(e) => setCoaName(e.target.value)} className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5" />
              <select value={coaType} onChange={(e) => setCoaType(e.target.value as ChartOfAccountItem['accountType'])} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5">
                <option value="ASSET">ASSET</option>
                <option value="LIABILITY">LIABILITY</option>
                <option value="EQUITY">EQUITY</option>
                <option value="REVENUE">REVENUE</option>
                <option value="EXPENSE">EXPENSE</option>
              </select>
              <select value={coaSection} onChange={(e) => setCoaSection(e.target.value as typeof coaSection)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5">
                <option value="OPERATING">CF: OPERATING</option>
                <option value="INVESTING">CF: INVESTING</option>
                <option value="FINANCING">CF: FINANCING</option>
                <option value="">Non-Cash</option>
              </select>
              <button type="submit" className="rounded-lg bg-[#0F4C81] px-3 py-1.5 font-medium text-white">+ Tambah COA</button>
              <select value={coaParentId} onChange={(e) => setCoaParentId(e.target.value)} className="sm:col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5">
                <option value="">Akun Induk (Opsional / Root)</option>
                {coaList.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
              </select>
              <label className="sm:col-span-3 flex items-center gap-2 px-2 text-slate-600 dark:text-slate-300 cursor-pointer">
                <input type="checkbox" checked={coaIsHeader} onChange={(e) => setCoaIsHeader(e.target.checked)} />
                <span>Akun Header / Grup (Ringkasan)</span>
              </label>
            </form>
            <div className="max-h-56 overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                    <th className="py-1.5 font-medium">Kode</th>
                    <th className="py-1.5 font-medium">Nama Akun</th>
                    <th className="py-1.5 font-medium">Tipe &amp; Saldo</th>
                    <th className="py-1.5 font-medium">Seksi Arus Kas</th>
                    <th className="py-1.5 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {coaList.map((c) => (
                    <tr key={c.id}>
                      <td className="py-1.5 font-mono font-semibold">{c.code}</td>
                      <td className="py-1.5">{c.name} {c.isHeader ? <span className="text-[10px] font-mono text-slate-500">[HEADER]</span> : null}</td>
                      <td className="py-1.5 font-mono text-slate-500">{c.accountType} ({c.normalBalance})</td>
                      <td className="py-1.5 font-mono text-slate-500">{c.cashFlowSection || '—'}</td>
                      <td className="py-1.5 text-right">
                        <button
                          type="button"
                          onClick={() => void handleToggleMasterStatus(`/api/master-data/coa/${c.id}/status`, `COA ${c.code}`)}
                          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] ${
                            c.isActive ? 'border-emerald-300 text-emerald-700 dark:text-emerald-400' : 'border-slate-300 text-slate-500'
                          }`}
                        >
                          <Power className="w-3 h-3" /> {c.isActive ? 'Aktif' : 'Nonaktif'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Mata Uang ISO ({currencies.length}) &amp; Metode Pembayaran ({paymentMethods.length})</h3>
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                    <th className="py-1.5 font-medium">Kode</th>
                    <th className="py-1.5 font-medium">Nama</th>
                    <th className="py-1.5 font-medium text-right">Desimal</th>
                    <th className="py-1.5 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {currencies.map((c) => (
                    <tr key={c.code}>
                      <td className="py-1.5 font-mono font-semibold">{c.code}</td>
                      <td className="py-1.5">{c.name} ({c.symbol})</td>
                      <td className="py-1.5 text-right font-mono">{c.decimalPlaces}</td>
                      <td className="py-1.5 text-right">
                        <button
                          type="button"
                          onClick={() => void handleToggleMasterStatus(`/api/master-data/currencies/${c.code}/status`, c.code)}
                          className="rounded border border-slate-300 dark:border-slate-700 px-2 py-0.5 text-[11px]"
                        >
                          {c.isActive ? 'Aktif' : 'Nonaktif'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <h4 className="pt-3 text-sm font-semibold text-slate-900 dark:text-white">Bank Master &amp; Kode SWIFT ({bankMaster.length})</h4>
              <form onSubmit={handleCreateBankMaster} className="grid grid-cols-4 gap-1.5 text-xs">
                <input required placeholder="Kode" value={bmCode} onChange={(e) => setBmCode(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1 font-mono" />
                <input required placeholder="Nama Bank" value={bmName} onChange={(e) => setBmName(e.target.value)} className="col-span-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1" />
                <div className="flex gap-1">
                  <input placeholder="SWIFT" value={bmSwift} onChange={(e) => setBmSwift(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1 font-mono" />
                  <button type="submit" className="rounded bg-[#0F4C81] px-2 text-white">+</button>
                </div>
              </form>
              <div className="max-h-40 overflow-y-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {bankMaster.map((b) => (
                      <tr key={b.id}>
                        <td className="py-1.5 font-mono">{b.code}</td>
                        <td className="py-1.5">{b.name}</td>
                        <td className="py-1.5 font-mono text-slate-500">{b.swiftCode}</td>
                        <td className="py-1.5 text-right">
                          <button type="button" onClick={() => void handleToggleMasterStatus(`/api/master-data/banks/${b.id}/status`, b.code)} className="rounded border border-slate-300 dark:border-slate-700 px-2 py-0.5 text-[11px]">
                            {b.isActive ? 'Aktif' : 'Nonaktif'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {paymentMethods.length > 0 && (
                <div className="pt-2 space-y-1 text-xs">
                  <div className="font-semibold text-slate-900 dark:text-white">Metode Pembayaran</div>
                  {paymentMethods.map((pm) => (
                    <div key={pm.id} className="flex items-center justify-between rounded border border-slate-100 dark:border-[#293544] px-2.5 py-1">
                      <span><strong>{pm.code}</strong> · {pm.name}</span>
                      <button type="button" onClick={() => void handleToggleMasterStatus(`/api/master-data/payment-methods/${pm.id}/status`, pm.code)} className="rounded border border-slate-300 dark:border-slate-700 px-2 py-0.5 text-[11px]">
                        {pm.is_active === 1 ? 'Aktif' : 'Nonaktif'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-6">
              <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Master Mitra / Counterparty ({counterparties.length})</h3>
                <form onSubmit={handleCreateCounterparty} className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <input required placeholder="Kode (CUST-01)" value={cpCode} onChange={(e) => setCpCode(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 font-mono" />
                  <input required placeholder="Nama Mitra" value={cpName} onChange={(e) => setCpName(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5" />
                  <div className="flex gap-1.5">
                    <select value={cpType} onChange={(e) => setCpType(e.target.value as CounterpartyItem['counterpartyType'])} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5">
                      <option value="CUSTOMER">CUSTOMER</option>
                      <option value="SUPPLIER">SUPPLIER</option>
                      <option value="BANK">BANK</option>
                      <option value="TAX_AUTHORITY">TAX_AUTHORITY</option>
                      <option value="INTERCOMPANY">INTERCOMPANY</option>
                    </select>
                    <button type="submit" className="rounded-lg bg-[#0F4C81] px-3 py-1.5 text-white shrink-0">+</button>
                  </div>
                </form>
                <div className="max-h-40 overflow-y-auto space-y-1 text-xs">
                  {counterparties.map((cp) => (
                    <div key={cp.id} className="flex items-center justify-between gap-2 rounded border border-slate-100 dark:border-[#293544] px-2.5 py-1.5">
                      <span><strong>{cp.code}</strong> · {cp.name}</span>
                      <div className="flex items-center gap-1.5">
                        <StatusBadge status={cp.counterpartyType} />
                        <button type="button" onClick={() => void handleToggleMasterStatus(`/api/master-data/counterparties/${cp.id}/status`, cp.code)} className="rounded border border-slate-300 dark:border-slate-700 px-2 py-0.5 text-[11px]">
                          {cp.status}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Kategori Arus Kas Standar ({cfCategories.length})</h3>
                <form onSubmit={handleCreateCategory} className="grid grid-cols-4 gap-1.5 text-xs">
                  <input required placeholder="Kode" value={catCode} onChange={(e) => setCatCode(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1 font-mono" />
                  <input required placeholder="Nama Kategori" value={catName} onChange={(e) => setCatName(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1" />
                  <select value={catSection} onChange={(e) => setCatSection(e.target.value as typeof catSection)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-1.5 py-1">
                    <option value="OPERATING">OPERATING</option>
                    <option value="INVESTING">INVESTING</option>
                    <option value="FINANCING">FINANCING</option>
                  </select>
                  <div className="flex gap-1">
                    <select value={catRule} onChange={(e) => setCatRule(e.target.value as typeof catRule)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-1.5 py-1">
                      <option value="BOTH">BOTH</option>
                      <option value="INFLOW">IN</option>
                      <option value="OUTFLOW">OUT</option>
                    </select>
                    <button type="submit" className="rounded bg-[#0F4C81] px-2 text-white">+</button>
                  </div>
                </form>
                <div className="max-h-48 overflow-y-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {cfCategories.map((cat) => (
                        <tr key={cat.id}>
                          <td className="py-1.5 font-mono">{cat.categoryCode}</td>
                          <td className="py-1.5">{cat.categoryName}</td>
                          <td className="py-1.5 font-mono text-slate-500">{cat.cashFlowSection}</td>
                          <td className="py-1.5 text-right">
                            <button type="button" onClick={() => void handleToggleMasterStatus(`/api/master-data/transaction-categories/${cat.id}/status`, cat.categoryCode)} className="rounded border border-slate-300 dark:border-slate-700 px-2 py-0.5 text-[11px]">
                              {cat.isActive ? 'Aktif' : 'Nonaktif'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: RBAC & USERS */}
      {subTab === 'RBAC' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Tambah Pengguna (User &amp; PIN) &amp; Hak Akses RBAC</h3>
            <form onSubmit={handleCreateUser} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <input required placeholder="Nama Lengkap" value={newUserName} onChange={(e) => setNewUserName(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2" />
              <input required placeholder="Username (cth: siska)" value={newUserUsername} onChange={(e) => setNewUserUsername(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
              <input required type="password" inputMode="numeric" pattern="\d{4,8}" maxLength={8} placeholder="PIN Akses (4–8 digit)" value={newUserPin} onChange={(e) => setNewUserPin(e.target.value.replace(/\D/g, '').slice(0, 8))} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
              <select value={newUserRole} onChange={(e) => setNewUserRole(e.target.value as RoleCode)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2">
                {Object.values(RBAC_MATRIX).map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}
              </select>
              <select value={newUserScope} onChange={(e) => setNewUserScope(e.target.value as 'GROUP' | 'COMPANY')} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2">
                <option value="COMPANY">Lingkup Perusahaan (COMPANY)</option>
                <option value="GROUP">Lingkup Grup (GROUP)</option>
              </select>
              {newUserScope === 'COMPANY' ? (
                <select value={newUserCompId} onChange={(e) => setNewUserCompId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2">
                  {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              ) : (
                <div className="flex items-center text-slate-500 px-2">Berlaku untuk seluruh perusahaan di grup</div>
              )}
              <div className="sm:col-span-3 flex justify-end">
                <button type="submit" className="rounded-lg bg-[#0F4C81] px-4 py-2 font-medium text-white">Simpan User &amp; PIN</button>
              </div>
            </form>

            <div className="overflow-x-auto pt-2">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                    <th className="py-2 font-medium">Nama / Username</th>
                    <th className="py-2 font-medium">Role</th>
                    <th className="py-2 font-medium">Scope &amp; Entitas</th>
                    <th className="py-2 font-medium">PIN &amp; Status</th>
                    <th className="py-2 font-medium text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {orgUsers.map((u) => {
                    const comp = companies.find((c) => c.id === u.company_id);
                    const userStatus = String(u.status || (Number(u.is_active) === 1 ? 'ACTIVE' : 'INACTIVE')) as
                      | 'ACTIVE'
                      | 'INACTIVE'
                      | 'SUSPENDED';
                    const hasPin = Number(u.has_pin) === 1;
                    const uid = String(u.user_id);
                    return (
                      <tr key={String(u.membership_id)}>
                        <td className="py-2">
                          <div className="font-medium text-slate-900 dark:text-white">{String(u.full_name)}</div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {u.username ? `@${String(u.username)}` : String(u.email)}
                          </div>
                        </td>
                        <td className="py-2">
                          <select
                            value={String(u.role_code)}
                            disabled={uid === user.id}
                            onChange={(e) =>
                              void handleUpdateMembershipRole(
                                String(u.membership_id),
                                e.target.value as RoleCode,
                                String(u.scope),
                                u.company_id ? String(u.company_id) : null
                              )
                            }
                            className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1 font-mono text-[11px]"
                          >
                            {Object.values(RBAC_MATRIX).map((r) => (
                              <option key={r.code} value={r.code}>{r.code}</option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 text-slate-600 dark:text-slate-300">
                          <div>{String(u.scope)}</div>
                          <div className="text-[11px] text-slate-500">{comp ? comp.name : 'Seluruh Grup'}</div>
                        </td>
                        <td className="py-2 space-y-1">
                          <StatusBadge status={userStatus} />
                          <div className="text-[11px] text-slate-500">
                            {hasPin ? 'PIN Terdaftar' : 'Belum Ada PIN'}
                          </div>
                        </td>
                        <td className="py-2 text-right space-x-1.5 whitespace-nowrap">
                          {resetPinUserId === uid ? (
                            <span className="inline-flex items-center gap-1">
                              <input
                                type="password"
                                inputMode="numeric"
                                maxLength={8}
                                placeholder="PIN baru"
                                value={resetPinValue}
                                onChange={(e) => setResetPinValue(e.target.value.replace(/\D/g, '').slice(0, 8))}
                                className="w-24 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1 text-[11px] font-mono"
                              />
                              <button
                                type="button"
                                onClick={() => void handleAdminResetPin(uid)}
                                className="rounded bg-[#0F4C81] px-2 py-1 text-[11px] text-white"
                              >
                                Simpan
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setResetPinUserId(null);
                                  setResetPinValue('');
                                }}
                                className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px]"
                              >
                                Batal
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setResetPinUserId(uid);
                                setResetPinValue('');
                              }}
                              className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              {hasPin ? 'Reset PIN' : 'Atur PIN'}
                            </button>
                          )}
                          {uid !== user.id && (
                            <select
                              value={userStatus}
                              onChange={(e) =>
                                void handleUpdateUserStatus(uid, e.target.value as 'ACTIVE' | 'INACTIVE' | 'SUSPENDED')
                              }
                              className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1 text-[11px] font-mono"
                            >
                              <option value="ACTIVE">ACTIVE</option>
                              <option value="INACTIVE">INACTIVE</option>
                              <option value="SUSPENDED">SUSPENDED</option>
                            </select>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Dynamic Per-Tenant RBAC Permission Override Editor */}
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#0F4C81]" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Editor Izin RBAC Dinamis Per Tenant</h3>
                  <p className="text-[11px] text-slate-500">Sesuaikan izin modul &amp; aksi untuk setiap role pada tenant aktif (override tersimpan di database).</p>
                </div>
              </div>
              <select
                value={selectedRbacRole}
                onChange={(e) => setSelectedRbacRole(e.target.value as RoleCode)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5 text-xs font-mono"
              >
                {Object.values(RBAC_MATRIX).map((r) => (
                  <option key={r.code} value={r.code}>{r.label} ({r.code})</option>
                ))}
              </select>
            </div>
            <div className="overflow-x-auto max-h-80">
              <table className="w-full text-left text-[11px] border-collapse">
                <thead>
                  <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                    <th className="py-1.5 pr-2 font-medium">Modul</th>
                    {ALL_ACTIONS.map((act) => (
                      <th key={act} className="py-1.5 px-1 text-center font-mono">{act}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {ALL_MODULES.map((mod) => {
                    const defaultActions = RBAC_MATRIX[selectedRbacRole]?.permissions[mod] || [];
                    return (
                      <tr key={mod}>
                        <td className="py-1.5 pr-2 font-mono font-medium">{mod}</td>
                        {ALL_ACTIONS.map((act) => {
                          const ov = rbacOverrides.find(
                            (o) => o.roleCode === selectedRbacRole && o.moduleCode === mod && o.actionCode === act
                          );
                          const effective = ov ? ov.allowed : defaultActions.includes(act);
                          const lockedSuperAdmin =
                            selectedRbacRole === 'SUPER_ADMIN' && mod === 'governance' && act === 'administer';
                          return (
                            <td key={act} className="py-1 px-1 text-center">
                              <button
                                type="button"
                                disabled={lockedSuperAdmin}
                                title={ov ? 'Override aktif (klik untuk toggle)' : 'Bawaan matriks (klik untuk override)'}
                                onClick={() => void handleToggleRbacOverride(selectedRbacRole, mod, act, !effective)}
                                className={`w-6 h-5 rounded font-mono text-[10px] ${
                                  effective
                                    ? ov
                                      ? 'bg-[#0F4C81] text-white'
                                      : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                    : ov
                                      ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                                      : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                                }`}
                              >
                                {effective ? '✓' : '·'}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5">
            <div className="flex items-center gap-2 mb-3">
              <Shield className="w-4 h-4 text-[#0F4C81]" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Referensi 15 Role RBAC Enterprise</h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              {Object.values(RBAC_MATRIX).map((r) => (
                <div key={r.code} className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3">
                  <div className="font-semibold text-slate-900 dark:text-white">{r.label}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Default Scope: {r.defaultScope}</div>
                  <p className="mt-1.5 text-slate-600 dark:text-slate-300">{r.description}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: FILTERABLE AUDIT TRAIL */}
      {subTab === 'AUDIT' && (
        <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Audit Trail Aktivitas Sensitif (Append-Only)</h3>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input
                placeholder="Filter Email Aktor"
                value={auditActorFilter}
                onChange={(e) => setAuditActorFilter(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5"
              />
              <input
                placeholder="Aksi (cth: CREATE_CASH_TRANSACTION)"
                value={auditActionFilter}
                onChange={(e) => setAuditActionFilter(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 font-mono"
              />
              <input
                placeholder="Entitas (cth: cash_transaction)"
                value={auditEntityFilter}
                onChange={(e) => setAuditEntityFilter(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 font-mono"
              />
              <button
                type="button"
                onClick={() => void searchAuditLogs()}
                className="inline-flex items-center gap-1 rounded-lg bg-[#0F4C81] px-3 py-1.5 font-medium text-white"
              >
                <Search className="w-3.5 h-3.5" /> Cari
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                  <th className="py-2 pr-3 font-medium">Waktu</th>
                  <th className="py-2 px-3 font-medium">Aktor</th>
                  <th className="py-2 px-3 font-medium">Aksi &amp; Entitas</th>
                  <th className="py-2 pl-3 font-medium">Correlation ID</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {auditLogs.map((l) => (
                  <tr key={String(l.id)}>
                    <td className="py-2 pr-3 font-mono text-slate-500 whitespace-nowrap">{String(l.created_at)}</td>
                    <td className="py-2 px-3 font-medium text-slate-900 dark:text-white">{String(l.actor_email)}</td>
                    <td className="py-2 px-3">
                      <span className="font-mono font-medium">{String(l.action)}</span> · {String(l.entity)} ({String(l.entity_id).slice(0, 8)})
                    </td>
                    <td className="py-2 pl-3 font-mono text-slate-500">{String(l.correlation_id || '').slice(0, 12)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: PROFILE, PASSWORD CHANGE & ENVIRONMENT READINESS */}
      {subTab === 'PROFILE' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-5">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#0F4C81]" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Profil Pengguna Terautentikasi</h3>
            </div>
            <form onSubmit={handleUpdateProfile} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Username Akses</label>
                <input disabled value={user.username ? `@${user.username}` : user.email} className="w-full rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] px-3 py-2 font-mono text-slate-500" />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Nama Lengkap</label>
                <input required value={profileName} onChange={(e) => setProfileName(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2" />
              </div>
              <button type="submit" className="rounded-lg bg-[#0F4C81] px-4 py-2 font-medium text-white">Simpan Profil</button>
            </form>

            <div className="pt-4 border-t border-slate-100 dark:border-[#293544] space-y-3">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#0F4C81]" />
                <h4 className="text-xs font-semibold text-slate-900 dark:text-white">Atur / Ubah PIN Akses (4–8 Digit)</h4>
              </div>
              <form onSubmit={handleChangePin} className="space-y-3 text-xs">
                {user.hasPin && (
                  <input
                    required
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    placeholder="PIN saat ini"
                    value={currentPin}
                    onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono"
                  />
                )}
                <input
                  required
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4,8}"
                  maxLength={8}
                  placeholder="PIN baru (4–8 digit angka)"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono"
                />
                <button type="submit" className="rounded-lg bg-[#0F4C81] px-4 py-2 font-medium text-white">
                  {user.hasPin ? 'Perbarui PIN' : 'Aktifkan PIN'}
                </button>
              </form>
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-[#293544] space-y-3">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-slate-500" />
                <h4 className="text-xs font-semibold text-slate-900 dark:text-white">Ubah Kata Sandi Opsional</h4>
              </div>
              <form onSubmit={handleChangePassword} className="space-y-3 text-xs">
                <input required type="password" placeholder="Kata sandi saat ini" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2" />
                <input required type="password" minLength={8} placeholder="Kata sandi baru (min. 8 karakter)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2" />
                <button type="submit" className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium hover:bg-slate-50 dark:hover:bg-slate-800">Perbarui Kata Sandi</button>
              </form>
            </div>
          </div>

          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#0F4C81]" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Kesiapan Infrastruktur &amp; Enkripsi</h3>
            </div>
            {readyInfo ? (
              <dl className="space-y-2 text-xs">
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-[#293544]">
                  <dt className="text-slate-500">Status Sistem</dt>
                  <dd><StatusBadge status={String(readyInfo.status || 'unknown')} /></dd>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-[#293544]">
                  <dt className="text-slate-500">Database Engine</dt>
                  <dd className="font-mono">{String(readyInfo.database || '-')}</dd>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-[#293544]">
                  <dt className="text-slate-500">Migrasi Runtime Terpasang</dt>
                  <dd className="font-mono">{String(readyInfo.migrationsApplied || 0)}</dd>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-[#293544]">
                  <dt className="text-slate-500">Enkripsi Rekening Bank</dt>
                  <dd className="font-mono">AES-256-GCM + Masking</dd>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-[#293544]">
                  <dt className="text-slate-500">Mode Rate Limiter</dt>
                  <dd className="font-mono">{readyInfo.rateLimiterMode === 'redis-rest' ? 'Distributed Redis REST' : 'In-Memory (+ Redis Ready)'}</dd>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-[#293544]">
                  <dt className="text-slate-500">Audit Migrasi &amp; Kebijakan RLS PostgreSQL</dt>
                  <dd className="font-mono">
                    {String(readyInfo.supabaseMigrationsCount || 36)} skrip ({String(readyInfo.supabaseRlsPoliciesCount || 0)} RLS policy)
                  </dd>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-[#293544]">
                  <dt className="text-slate-500">Backup &amp; Restore Verification (DR)</dt>
                  <dd><StatusBadge status={readyInfo.backupDrReady ? 'READY' : 'NOT_AVAILABLE'} /></dd>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-[#293544]">
                  <dt className="text-slate-500">Konfigurasi Supabase Cloud</dt>
                  <dd><StatusBadge status={readyInfo.supabaseConfigured ? 'CONFIGURED' : 'NOT_CONFIGURED'} /></dd>
                </div>
                <div className="flex justify-between py-1.5">
                  <dt className="text-slate-500">Gemini AI Server Proxy</dt>
                  <dd><StatusBadge status={readyInfo.geminiConfigured ? 'CONFIGURED' : 'NOT_CONFIGURED'} /></dd>
                </div>
              </dl>
            ) : (
              <div className="text-xs text-slate-500">Memeriksa status /api/ready...</div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: FORMULA REGISTRY */}
      {subTab === 'FORMULAS' && (
        <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Formula Registry Terverifikasi ({FORMULA_REGISTRY.length} Formula)
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {FORMULA_REGISTRY.map((f) => (
              <div key={f.id} className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3.5 space-y-1.5">
                <div className="flex justify-between text-slate-500">
                  <span>{f.category}</span>
                  <span className="font-mono">v{f.version}</span>
                </div>
                <div className="font-semibold text-slate-900 dark:text-white">{f.name}</div>
                <div className="rounded bg-slate-50 dark:bg-[#0B0F14] p-2 font-mono text-[11px]">{f.mathematicalFormula}</div>
                <p className="text-slate-600 dark:text-slate-300">{f.description}</p>
                <p className="text-[11px] text-slate-500">Batasan: {f.assumptionsAndLimitations}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 7: EXTERNAL CONNECTORS & OPERATIONAL TELEMETRY */}
      {subTab === 'CONNECTORS' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Registry Adapter Konektor Eksternal (SSRF-Protected &amp; Audit-Logged)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Konfigurasi endpoint HTTPS eksternal dengan proteksi SSRF, pengujian koneksi real-time, eksekusi sinkronisasi adapter, dan log audit terverifikasi.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {connectors.map((c) => {
                const status = String(c.status);
                const id = String(c.id);
                const cat = String(c.connector_category);
                const isEditing = editingConnectorId === id;
                const isBusy = busyConnectorId === id;
                return (
                  <div key={id} className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="text-[11px] font-mono text-slate-500">{cat}</div>
                        <div className="font-semibold text-slate-900 dark:text-white">{String(c.provider_name)}</div>
                        {c.endpoint_url ? (
                          <div className="text-[11px] font-mono text-slate-500 truncate">{String(c.endpoint_url)}</div>
                        ) : (
                          <div className="text-[11px] text-slate-500">Endpoint belum dikonfigurasi</div>
                        )}
                        {c.last_error ? (
                          <div className="text-[11px] text-rose-600 dark:text-rose-400">{String(c.last_error)}</div>
                        ) : null}
                      </div>
                      <StatusBadge status={status} />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          if (isEditing) {
                            setEditingConnectorId(null);
                          } else {
                            setEditingConnectorId(id);
                            setConnEndpointUrl(String(c.endpoint_url || ''));
                            setConnTransportMode(cat === 'NOTIFICATION' ? 'SMTP_ENV' : cat === 'PAYMENT_GATEWAY' ? 'WEBHOOK_HMAC' : 'HTTPS_REST');
                            setConnAuthEnvVar('');
                          }
                        }}
                        className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        Konfigurasi
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setBusyConnectorId(id);
                          setError(null);
                          setSuccess(null);
                          try {
                            const out = await apiFetch<{ status: string; detail: string; latencyMs: number }>(
                              `/api/phase3/connectors/${id}/test`,
                              { method: 'POST', token }
                            );
                            setSuccess(`Test koneksi (${out.latencyMs} ms): ${out.detail}`);
                            await loadGovernanceData();
                          } catch (err) {
                            setError(err instanceof ApiError ? err.message : 'Pengujian konektor gagal.');
                          } finally {
                            setBusyConnectorId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded bg-[#0F4C81] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#0c3c66]"
                      >
                        <Activity className="w-3 h-3" /> Uji Koneksi
                      </button>
                      {(cat === 'ECONOMIC_DATA' || cat === 'MARKET_DATA' || status === 'CONNECTED') && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyConnectorId(id);
                            setError(null);
                            setSuccess(null);
                            try {
                              const out = await apiFetch<{ detail: string; recordsProcessed: number }>(
                                `/api/phase3/connectors/${id}/sync`,
                                {
                                  method: 'POST',
                                  token,
                                  body: { companyId: companies[0]?.id },
                                }
                              );
                              setSuccess(`Sync berhasil: ${out.detail}`);
                              await loadGovernanceData();
                            } catch (err) {
                              setError(err instanceof ApiError ? err.message : 'Sync konektor gagal.');
                            } finally {
                              setBusyConnectorId(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300"
                        >
                          <RefreshCw className="w-3 h-3" /> Jalankan Sync
                        </button>
                      )}
                      {cat !== 'ECONOMIC_DATA' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            const nextStatus = status === 'DISABLED' ? 'NOT_CONNECTED' : 'DISABLED';
                            try {
                              await apiFetch(`/api/phase3/connectors/${id}`, {
                                method: 'PATCH',
                                token,
                                body: { status: nextStatus },
                              });
                              await loadGovernanceData();
                            } catch (err) {
                              setError(err instanceof ApiError ? err.message : 'Gagal mengubah status konektor.');
                            }
                          }}
                          className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          {status === 'DISABLED' ? 'Aktifkan' : 'Disable'}
                        </button>
                      )}
                    </div>

                    {isEditing && (
                      <div className="pt-2 border-t border-[#DCE3EC] dark:border-[#293544] space-y-2">
                        <input
                          value={connEndpointUrl}
                          onChange={(e) => setConnEndpointUrl(e.target.value)}
                          placeholder="https://api.partner.co.id/v1/feed (HTTPS wajib, non-privat)"
                          className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 text-[11px] font-mono"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <select
                            value={connTransportMode}
                            onChange={(e) => setConnTransportMode(e.target.value as typeof connTransportMode)}
                            className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 text-[11px]"
                          >
                            <option value="HTTPS_REST">HTTPS_REST</option>
                            <option value="WEBHOOK_HMAC">WEBHOOK_HMAC</option>
                            <option value="STRUCTURED_FEED">STRUCTURED_FEED</option>
                            <option value="SMTP_ENV">SMTP_ENV</option>
                          </select>
                          <input
                            value={connAuthEnvVar}
                            onChange={(e) => setConnAuthEnvVar(e.target.value)}
                            placeholder="Nama Env Secret (cth: BANK_API_TOKEN)"
                            className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 text-[11px] font-mono"
                          />
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              setError(null);
                              setSuccess(null);
                              try {
                                await apiFetch(`/api/phase3/connectors/${id}/configure`, {
                                  method: 'POST',
                                  token,
                                  body: {
                                    endpointUrl: connEndpointUrl,
                                    transportMode: connTransportMode,
                                    authEnvVarName: connAuthEnvVar,
                                    companyId: companies[0]?.id,
                                  },
                                });
                                setEditingConnectorId(null);
                                setSuccess('Konfigurasi konektor berhasil disimpan dengan validasi SSRF.');
                                await loadGovernanceData();
                              } catch (err) {
                                setError(err instanceof ApiError ? err.message : 'Gagal menyimpan konfigurasi konektor.');
                              }
                            }}
                            className="rounded bg-[#0F4C81] px-3 py-1 text-[11px] font-medium text-white"
                          >
                            Simpan Konfigurasi
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingConnectorId(null)}
                            className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px]"
                          >
                            Batal
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Log Eksekusi &amp; Sinkronisasi Konektor ({connectorLogs.length})
            </h3>
            {connectorLogs.length === 0 ? (
              <p className="text-xs text-slate-500">Belum ada aktivitas pengujian atau sinkronisasi konektor pada tenant ini.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                      <th className="py-2 pr-3 font-medium">Waktu</th>
                      <th className="py-2 px-3 font-medium">Provider</th>
                      <th className="py-2 px-3 font-medium">Aksi</th>
                      <th className="py-2 px-3 font-medium">Status</th>
                      <th className="py-2 px-3 font-medium text-right">Latensi</th>
                      <th className="py-2 pl-3 font-medium">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {connectorLogs.slice(0, 20).map((log) => (
                      <tr key={String(log.id)}>
                        <td className="py-1.5 pr-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">{String(log.created_at)}</td>
                        <td className="py-1.5 px-3 font-medium">{String(log.provider_name || '-')}</td>
                        <td className="py-1.5 px-3 font-mono">{String(log.action)}</td>
                        <td className="py-1.5 px-3"><StatusBadge status={String(log.status)} /></td>
                        <td className="py-1.5 px-3 font-mono text-right">{String(log.latency_ms)} ms</td>
                        <td className="py-1.5 pl-3 text-slate-600 dark:text-slate-300">{String(log.detail || '')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Telemetri Operasional &amp; Latensi Endpoint
            </h3>
            {telemetry && telemetry.summary.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                {telemetry.summary.map((s) => (
                  <div key={String(s.event_type)} className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3">
                    <div className="text-[11px] text-slate-500 font-mono">{String(s.event_type)}</div>
                    <div className="text-base font-bold font-mono tabular-nums mt-0.5">{String(s.count)} event</div>
                    <div className="text-[11px] text-slate-500 font-mono">Avg: {String(s.avg_latency_ms)} ms</div>
                  </div>
                ))}
              </div>
            )}

            {!telemetry || telemetry.events.length === 0 ? (
              <p className="text-xs text-slate-500">Belum ada catatan insiden atau latensi lambat (seluruh request berjalan normal).</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                      <th className="py-2 pr-3 font-medium">Waktu</th>
                      <th className="py-2 px-3 font-medium">Tipe</th>
                      <th className="py-2 px-3 font-medium">Route</th>
                      <th className="py-2 px-3 font-medium text-right">Status</th>
                      <th className="py-2 pl-3 font-medium text-right">Latensi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {telemetry.events.slice(0, 20).map((ev) => (
                      <tr key={String(ev.id)}>
                        <td className="py-1.5 pr-3 font-mono text-[11px] text-slate-500">{String(ev.created_at)}</td>
                        <td className="py-1.5 px-3"><StatusBadge status={String(ev.event_type)} /></td>
                        <td className="py-1.5 px-3 font-mono">{String(ev.route_path)}</td>
                        <td className="py-1.5 px-3 font-mono text-right">{String(ev.status_code)}</td>
                        <td className="py-1.5 pl-3 font-mono text-right">{String(ev.latency_ms)} ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 8: PHASE 6 BACKUP, SHA-256 VERIFICATION, RESTORE DRILL & RPO/RTO SLA */}
      {subTab === 'BACKUP_DR' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Backup Otomatis, Uji Restore DR &amp; Target SLA RPO/RTO
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Snapshot konsisten SQLite (VACUUM INTO) dengan verifikasi checksum SHA-256 dan uji restore terisolasi (PRAGMA integrity_check).
                </p>
              </div>
              <button
                type="button"
                disabled={creatingBackup}
                onClick={async () => {
                  setCreatingBackup(true);
                  setError(null);
                  setSuccess(null);
                  try {
                    const out = await apiFetch<{
                      snapshot: { file_name: string };
                      drill?: { integrityStatus: string; rtoMs: number } | null;
                    }>('/api/governance/backups', {
                      method: 'POST',
                      token,
                      body: { tenantId, verifyNow: true },
                    });
                    setSuccess(
                      `Snapshot ${out.snapshot.file_name} berhasil dibuat${out.drill ? ` & uji restore ${out.drill.integrityStatus} (${out.drill.rtoMs} ms)` : ''}.`
                    );
                    await loadGovernanceData();
                  } catch (err) {
                    setError(err instanceof ApiError ? err.message : 'Gagal membuat snapshot backup.');
                  } finally {
                    setCreatingBackup(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C81] px-4 py-2 text-xs font-medium text-white hover:bg-[#0c3c66] shrink-0"
              >
                <HardDriveDownload className="w-4 h-4" />
                {creatingBackup ? 'Membuat Snapshot...' : 'Buat Snapshot & Uji Restore'}
              </button>
            </div>

            {backupOverview && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3">
                  <div className="text-slate-500">Snapshot Terverifikasi</div>
                  <div className="text-lg font-bold font-mono tabular-nums mt-0.5 text-slate-900 dark:text-white">
                    {backupOverview.summary.verifiedSnapshots} / {backupOverview.summary.totalSnapshots}
                  </div>
                </div>
                <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3">
                  <div className="text-slate-500">Kepatuhan SLA RPO/RTO</div>
                  <div className="text-lg font-bold font-mono tabular-nums mt-0.5 text-emerald-600 dark:text-emerald-400">
                    {backupOverview.summary.slaCompliancePct}% ({backupOverview.summary.passedDrills}/{backupOverview.summary.totalDrills})
                  </div>
                </div>
                <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3">
                  <div className="text-slate-500">RTO Drill Terakhir</div>
                  <div className="text-lg font-bold font-mono tabular-nums mt-0.5 text-slate-900 dark:text-white">
                    {backupOverview.summary.lastRtoMs !== null ? `${backupOverview.summary.lastRtoMs} ms` : 'Belum diuji'}
                  </div>
                </div>
                <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3">
                  <div className="text-slate-500">Direktori Storage Backup</div>
                  <div className="text-xs font-mono mt-1.5 text-slate-700 dark:text-slate-300">
                    {backupOverview.backupDirLabel} ({backupOverview.storageMode})
                  </div>
                </div>
              </div>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setError(null);
                setSuccess(null);
                try {
                  await apiFetch('/api/governance/backups/policy', {
                    method: 'PUT',
                    token,
                    body: {
                      tenantId,
                      targetRpoMinutes: policyRpoMin,
                      targetRtoMs: policyRtoMs,
                      retentionCount: policyRetention,
                      autoVerifyEnabled: policyAutoVerify,
                    },
                  });
                  setSuccess('Kebijakan RPO/RTO & retensi snapshot diperbarui.');
                  await loadGovernanceData();
                } catch (err) {
                  setError(err instanceof ApiError ? err.message : 'Gagal memperbarui kebijakan DR.');
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 pt-2 border-t border-slate-100 dark:border-[#293544] text-xs items-end"
            >
              <div>
                <label className="block text-slate-500 mb-1">Target RPO (Menit)</label>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={policyRpoMin}
                  onChange={(e) => setPolicyRpoMin(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Target RTO (ms)</label>
                <input
                  type="number"
                  min={500}
                  max={600000}
                  value={policyRtoMs}
                  onChange={(e) => setPolicyRtoMs(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Retensi Snapshot</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={policyRetention}
                  onChange={(e) => setPolicyRetention(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 font-mono"
                />
              </div>
              <label className="flex items-center gap-2 py-2 text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={policyAutoVerify}
                  onChange={(e) => setPolicyAutoVerify(e.target.checked)}
                />
                Auto-Verifikasi Restore
              </label>
              <button type="submit" className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-medium hover:bg-slate-50 dark:hover:bg-slate-800">
                Simpan Kebijakan SLA
              </button>
            </form>
          </div>

          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Daftar Snapshot Backup Database ({backupOverview?.snapshots.length || 0})
            </h3>
            {!backupOverview || backupOverview.snapshots.length === 0 ? (
              <p className="text-xs text-slate-500">Belum ada snapshot backup. Klik &quot;Buat Snapshot &amp; Uji Restore&quot; di atas untuk memulai.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                      <th className="py-2 pr-3 font-medium">Waktu</th>
                      <th className="py-2 px-3 font-medium">Nama File</th>
                      <th className="py-2 px-3 font-medium">SHA-256 Checksum</th>
                      <th className="py-2 px-3 font-medium text-right">Ukuran</th>
                      <th className="py-2 px-3 font-medium">Status</th>
                      <th className="py-2 pl-3 font-medium text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {backupOverview.snapshots.map((s) => {
                      const sid = String(s.id);
                      const status = String(s.status);
                      return (
                        <tr key={sid}>
                          <td className="py-2 pr-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">{String(s.created_at)}</td>
                          <td className="py-2 px-3 font-mono text-[11px]">{String(s.file_name)}</td>
                          <td className="py-2 px-3 font-mono text-[11px] text-slate-500">{String(s.sha256_hash).slice(0, 16)}…</td>
                          <td className="py-2 px-3 font-mono text-right">{(Number(s.size_bytes) / 1024).toFixed(1)} KB</td>
                          <td className="py-2 px-3"><StatusBadge status={status} /></td>
                          <td className="py-2 pl-3 text-right space-x-1.5 whitespace-nowrap">
                            {status !== 'ARCHIVED' && (
                              <>
                                <button
                                  type="button"
                                  disabled={verifyingBackupId === sid}
                                  onClick={async () => {
                                    setVerifyingBackupId(sid);
                                    setError(null);
                                    try {
                                      const resDrill = await apiFetch<{ integrityStatus: string; rtoMs: number }>(
                                        `/api/governance/backups/${sid}/verify-restore`,
                                        { method: 'POST', token, body: { tenantId } }
                                      );
                                      setSuccess(`Restore Drill ${resDrill.integrityStatus} (${resDrill.rtoMs} ms).`);
                                      await loadGovernanceData();
                                    } catch (err) {
                                      setError(err instanceof ApiError ? err.message : 'Uji restore gagal.');
                                    } finally {
                                      setVerifyingBackupId(null);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] hover:bg-slate-50 dark:hover:bg-slate-800"
                                >
                                  <PlayCircle className="w-3 h-3" /> Uji Restore Drill
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await downloadWithAuth(
                                        `/api/governance/backups/${encodeURIComponent(sid)}/download?tenantId=${encodeURIComponent(tenantId)}`,
                                        token,
                                        String(s.file_name),
                                        'Gagal mengunduh file snapshot backup.'
                                      );
                                    } catch (err) {
                                      setError(err instanceof Error ? err.message : 'Gagal mengunduh file snapshot backup.');
                                    }
                                  }}
                                  className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] hover:bg-slate-50 dark:hover:bg-slate-800"
                                >
                                  Unduh (.db)
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Riwayat Uji Restore Disaster Recovery ({backupOverview?.drills.length || 0})
              </h3>
            </div>
            {!backupOverview || backupOverview.drills.length === 0 ? (
              <p className="text-xs text-slate-500">Belum ada eksekusi DR restore drill tercatat.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                      <th className="py-2 pr-3 font-medium">Waktu Uji</th>
                      <th className="py-2 px-3 font-medium">Integritas</th>
                      <th className="py-2 px-3 font-medium text-right">RTO Aktual / Target</th>
                      <th className="py-2 px-3 font-medium text-right">RPO / Target</th>
                      <th className="py-2 px-3 font-medium">SLA</th>
                      <th className="py-2 pl-3 font-medium">Catatan Verifikasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {backupOverview.drills.map((dRow) => (
                      <tr key={String(dRow.id)}>
                        <td className="py-1.5 pr-3 font-mono text-[11px] text-slate-500">{String(dRow.executed_at)}</td>
                        <td className="py-1.5 px-3"><StatusBadge status={String(dRow.integrity_status)} /></td>
                        <td className="py-1.5 px-3 font-mono text-right">{String(dRow.rto_ms)} ms / {String(dRow.target_rto_ms)} ms</td>
                        <td className="py-1.5 px-3 font-mono text-right">{String(dRow.rpo_minutes)} m / {String(dRow.target_rpo_minutes)} m</td>
                        <td className="py-1.5 px-3"><StatusBadge status={Number(dRow.sla_passed) === 1 ? 'PASSED' : 'FAILED'} /></td>
                        <td className="py-1.5 pl-3 text-slate-600 dark:text-slate-300">{String(dRow.notes || '')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
