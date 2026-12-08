import React, { useEffect, useState } from 'react';
import { Lock, Building2, ShieldCheck, AlertCircle, Delete, User, KeyRound } from 'lucide-react';
import { INDUSTRY_TEMPLATES } from '../config/industryTemplates';
import { apiFetch, ApiError } from '../lib/apiClient';
import { CurrencyCode } from '../types/ctms';

interface AuthGateProps {
  needsBootstrap: boolean;
  hasEnvPasscode: boolean;
  onAuthenticated: (token: string) => void;
}

interface PinUserSummary {
  id: string;
  username: string;
  fullName: string;
  roleCode: string;
}

export const AuthGate: React.FC<AuthGateProps> = ({ needsBootstrap, hasEnvPasscode, onAuthenticated }) => {
  // Fast User & PIN state
  const [pinUsers, setPinUsers] = useState<PinUserSummary[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(!needsBootstrap);
  const [identifier, setIdentifier] = useState('');
  const [manualUserMode, setManualUserMode] = useState(false);
  const [pin, setPin] = useState('');

  // Optional legacy fallback toggle (for pre-PIN email/password accounts only)
  const [legacyMode, setLegacyMode] = useState(false);
  const [legacyEmail, setLegacyEmail] = useState('');
  const [legacyPassword, setLegacyPassword] = useState('');
  const [resetMode, setResetMode] = useState(false);
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [devResetTokenHint, setDevResetTokenHint] = useState<string | null>(null);
  const [resetSuccessMsg, setResetSuccessMsg] = useState<string | null>(null);

  // Bootstrap state (User & PIN only — no email/complex password required)
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [tenantName, setTenantName] = useState('');
  const [groupName, setGroupName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [industryCode, setIndustryCode] = useState('MANUFACTURING');
  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>('IDR');
  const [passcode, setPasscode] = useState('');
  const [seedDemo, setSeedDemo] = useState(true);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (needsBootstrap) return;
    let active = true;
    setLoadingUsers(true);
    apiFetch<{ users: PinUserSummary[] }>('/api/auth/pin-users')
      .then((res) => {
        if (!active) return;
        setPinUsers(res.users);
        if (res.users.length > 0) {
          setIdentifier(res.users[0].username);
          setManualUserMode(false);
        } else {
          setManualUserMode(true);
        }
      })
      .catch(() => {
        if (active) setManualUserMode(true);
      })
      .finally(() => {
        if (active) setLoadingUsers(false);
      });
    return () => {
      active = false;
    };
  }, [needsBootstrap]);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!/^\d{4,8}$/.test(pin)) {
      setError('PIN harus terdiri dari 4 sampai 8 digit angka.');
      return;
    }
    if (pin !== confirmPin) {
      setError('Konfirmasi PIN tidak cocok.');
      return;
    }

    const effectiveCompany = companyName.trim() || 'PT Utama';
    const effectiveTenant = tenantName.trim() || effectiveCompany;
    const effectiveGroup = groupName.trim() || `Grup ${effectiveCompany}`;

    setLoading(true);
    try {
      const res = await apiFetch<{ token: string }>('/api/auth/bootstrap-admin', {
        method: 'POST',
        body: {
          fullName: fullName.trim(),
          username: username.trim() || undefined,
          pin,
          tenantName: effectiveTenant,
          groupName: effectiveGroup,
          companyName: effectiveCompany,
          industryCode,
          baseCurrency,
          seedDemo,
          passcode: hasEnvPasscode ? passcode : undefined,
        },
      });
      onAuthenticated(res.token);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyelesaikan setup awal User & PIN.');
    } finally {
      setLoading(false);
    }
  };

  const handlePinLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!identifier.trim()) {
      setError('Pilih atau masukkan nama User terlebih dahulu.');
      return;
    }
    if (!/^\d{4,8}$/.test(pin)) {
      setError('PIN harus 4 sampai 8 digit angka.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string }>('/api/auth/pin-login', {
        method: 'POST',
        body: { identifier: identifier.trim(), pin },
      });
      onAuthenticated(res.token);
    } catch (err) {
      setPin('');
      setError(err instanceof ApiError ? err.message : 'User atau PIN tidak sesuai.');
    } finally {
      setLoading(false);
    }
  };

  const handleLegacyLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string }>('/api/auth/login', {
        method: 'POST',
        body: { email: legacyEmail, password: legacyPassword },
      });
      onAuthenticated(res.token);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResetSuccessMsg(null);
    setDevResetTokenHint(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string; devResetToken?: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: { identifier: resetIdentifier.trim() },
      });
      setResetSuccessMsg(res.message);
      if (res.devResetToken) {
        setDevResetTokenHint(res.devResetToken);
        setResetToken(res.devResetToken);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal meminta token reset password.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResetSuccessMsg(null);
    setLoading(true);
    try {
      await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        body: { token: resetToken.trim(), newPassword: resetNewPassword },
      });
      setResetSuccessMsg('Kata sandi berhasil diperbarui. Silakan masuk menggunakan kata sandi baru.');
      setResetToken('');
      setResetNewPassword('');
      setDevResetTokenHint(null);
      setResetMode(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Token tidak valid atau gagal mereset kata sandi.');
    } finally {
      setLoading(false);
    }
  };

  const appendDigit = (digit: string) => {
    setError(null);
    setPin((prev) => (prev.length < 8 ? `${prev}${digit}` : prev));
  };

  const selectedPinUser = pinUsers.find((u) => u.username === identifier || u.id === identifier);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B0F14] flex items-center justify-center p-6">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 border border-[#DCE3EC] dark:border-[#293544] rounded-xl bg-white dark:bg-[#151D27] overflow-hidden">
        <div className="lg:col-span-5 bg-[#0F4C81] text-white p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2.5 text-sm font-semibold tracking-tight text-sky-200">
              <Building2 className="w-5 h-5" />
              <span>CTMS ENTERPRISE</span>
            </div>
            <h1 className="mt-6 text-2xl font-bold tracking-tight text-balance">
              Corporate Treasury &amp; Financial Intelligence Platform
            </h1>
            <p className="mt-3 text-sm text-sky-100/90 leading-relaxed">
              Akses cepat ruang kerja kas, treasury, modal kerja, anggaran 13-minggu, simulasi skenario, dan 18 laporan keuangan cukup dengan User &amp; PIN.
            </p>
          </div>
          <div className="mt-8 pt-6 border-t border-white/15 space-y-2.5 text-xs text-sky-100">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 shrink-0 text-sky-300" />
              <span>Akses Cepat User &amp; PIN Terenkripsi (scrypt)</span>
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 text-sky-300" />
              <span>Isolasi Multi-Tenant · Kontrol Akses 15 Role RBAC</span>
            </div>
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0 text-sky-300" />
              <span>Aritmetika Presisi Decimal.js · Audit Trail Terlacak</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 p-8">
          {needsBootstrap ? (
            <form onSubmit={handleBootstrap} className="space-y-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                  Buat User &amp; PIN Awal
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Tanpa registrasi email atau kata sandi panjang. Cukup tetapkan User Admin, PIN (4–8 digit angka), dan nama entitas perusahaan Anda.
                </p>
              </div>

              {error && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/60 p-3 text-xs text-red-700 dark:text-red-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nama Lengkap Admin
                  </label>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Budi Santoso"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Username (opsional)
                  </label>
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="budi"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    PIN Akses (4–8 digit angka)
                  </label>
                  <input
                    required
                    type="password"
                    inputMode="numeric"
                    pattern="\d{4,8}"
                    maxLength={8}
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                    placeholder="••••••"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 text-sm font-mono tracking-widest text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Ulangi PIN
                  </label>
                  <input
                    required
                    type="password"
                    inputMode="numeric"
                    pattern="\d{4,8}"
                    maxLength={8}
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                    placeholder="••••••"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 text-sm font-mono tracking-widest text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nama Perusahaan
                  </label>
                  <input
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="PT Operasional Utama"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nama Grup / Tenant (opsional)
                  </label>
                  <input
                    value={tenantName}
                    onChange={(e) => {
                      setTenantName(e.target.value);
                      setGroupName(e.target.value);
                    }}
                    placeholder="PT Holding Indonesia"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Template Industri</label>
                  <select
                    value={industryCode}
                    onChange={(e) => setIndustryCode(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 text-sm text-slate-900 dark:text-white"
                  >
                    {INDUSTRY_TEMPLATES.map((t) => (
                      <option key={t.code} value={t.code}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Mata Uang Dasar</label>
                  <select
                    value={baseCurrency}
                    onChange={(e) => setBaseCurrency(e.target.value as CurrencyCode)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 text-sm text-slate-900 dark:text-white"
                  >
                    <option value="IDR">IDR (Rupiah Indonesia)</option>
                    <option value="USD">USD (US Dollar)</option>
                    <option value="SGD">SGD (Singapore Dollar)</option>
                    <option value="EUR">EUR (Euro)</option>
                    <option value="JPY">JPY (Japanese Yen)</option>
                    <option value="CNY">CNY (Chinese Yuan)</option>
                    <option value="AUD">AUD (Australian Dollar)</option>
                    <option value="GBP">GBP (British Pound)</option>
                  </select>
                </div>
              </div>

              {hasEnvPasscode && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Passcode Bootstrap Server</label>
                  <input
                    required
                    type="password"
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 text-sm"
                  />
                </div>
              )}

              <label className="flex items-start gap-2.5 pt-1 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={seedDemo}
                  onChange={(e) => setSeedDemo(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-[#0F4C81]"
                />
                <span>
                  Sertakan Tenant Sandbox terpisah berlabel <strong>[DEMO]</strong> (PT Nusantara Holding Tbk [DEMO]) untuk eksplorasi simulasi &amp; laporan tanpa mencampuri data perusahaan produksi Anda.
                </span>
              </label>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-[#0F4C81] py-2.5 px-4 text-sm font-semibold text-white hover:bg-[#0c3c66] disabled:opacity-60 transition-colors"
              >
                {loading ? 'Menyimpan Konfigurasi...' : 'Simpan User & PIN lalu Masuk'}
              </button>
            </form>
          ) : legacyMode ? (
            resetMode ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Lupa / Reset Kata Sandi</h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Minta token satu kali pakai (30 menit) untuk mengatur ulang kata sandi akun Anda.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setResetSuccessMsg(null);
                      setResetMode(false);
                    }}
                    className="text-xs font-medium text-[#0F4C81] dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
                  >
                    Kembali ke Login Email
                  </button>
                </div>

                {error && (
                  <div className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/60 p-3 text-xs text-red-700 dark:text-red-300">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                {resetSuccessMsg && (
                  <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/50 p-3 text-xs text-emerald-800 dark:text-emerald-300 space-y-1">
                    <div>{resetSuccessMsg}</div>
                    {devResetTokenHint && (
                      <div className="font-mono text-[11px] break-all">
                        Token Pengembangan (Non-Produksi): <strong>{devResetTokenHint}</strong>
                      </div>
                    )}
                  </div>
                )}

                <form onSubmit={handleRequestPasswordReset} className="space-y-2.5 border-b border-[#DCE3EC] dark:border-[#293544] pb-4">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    1. Minta Token Reset (Email atau Username)
                  </label>
                  <div className="flex gap-2">
                    <input
                      required
                      value={resetIdentifier}
                      onChange={(e) => setResetIdentifier(e.target.value)}
                      placeholder="nama@perusahaan.co.id atau username"
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 text-xs text-slate-900 dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={loading}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      Kirim Token
                    </button>
                  </div>
                </form>

                <form onSubmit={handleConfirmPasswordReset} className="space-y-3">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    2. Konfirmasi Token &amp; Kata Sandi Baru
                  </label>
                  <input
                    required
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    placeholder="Tempel token reset kata sandi"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
                  />
                  <input
                    required
                    type="password"
                    minLength={8}
                    value={resetNewPassword}
                    onChange={(e) => setResetNewPassword(e.target.value)}
                    placeholder="Kata sandi baru (minimal 8 karakter)"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-lg bg-[#0F4C81] py-2.5 px-4 text-sm font-semibold text-white hover:bg-[#0c3c66] disabled:opacity-60 transition-colors"
                  >
                    {loading ? 'Memproses...' : 'Reset Kata Sandi'}
                  </button>
                </form>
              </div>
            ) : (
              <form onSubmit={handleLegacyLogin} className="space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Akses Email &amp; Kata Sandi</h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Untuk akun lama sebelum aktivasi PIN.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setResetSuccessMsg(null);
                      setLegacyMode(false);
                    }}
                    className="text-xs font-medium text-[#0F4C81] dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
                  >
                    Kembali ke User &amp; PIN
                  </button>
                </div>

                {error && (
                  <div className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/60 p-3 text-xs text-red-700 dark:text-red-300">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                {resetSuccessMsg && (
                  <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/50 p-3 text-xs text-emerald-800 dark:text-emerald-300">
                    {resetSuccessMsg}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Email</label>
                  <input
                    required
                    type="email"
                    value={legacyEmail}
                    onChange={(e) => setLegacyEmail(e.target.value)}
                    placeholder="nama@perusahaan.co.id"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Kata Sandi</label>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setResetIdentifier(legacyEmail);
                        setResetMode(true);
                      }}
                      className="text-[11px] font-medium text-[#0F4C81] dark:text-sky-400 hover:underline"
                    >
                      Lupa / Reset Password?
                    </button>
                  </div>
                  <input
                    required
                    type="password"
                    value={legacyPassword}
                    onChange={(e) => setLegacyPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-lg bg-[#0F4C81] py-2.5 px-4 text-sm font-semibold text-white hover:bg-[#0c3c66] disabled:opacity-60 transition-colors"
                >
                  {loading ? 'Memverifikasi...' : 'Masuk'}
                </button>
              </form>
            )
          ) : (
            <form onSubmit={handlePinLogin} className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                    Buka Ruang Kerja (User &amp; PIN)
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Pilih user Anda dan masukkan PIN akses 4–8 digit tanpa form login panjang.
                  </p>
                </div>
                {pinUsers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setManualUserMode((v) => !v);
                      setError(null);
                    }}
                    className="text-xs font-medium text-[#0F4C81] dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
                  >
                    {manualUserMode ? 'Pilih dari Daftar' : 'Ketik User Manual'}
                  </button>
                )}
              </div>

              {error && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/60 p-3 text-xs text-red-700 dark:text-red-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {loadingUsers ? (
                <div className="py-6 text-center text-xs text-slate-500">Memuat daftar user aktif...</div>
              ) : !manualUserMode && pinUsers.length > 0 ? (
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Pilih User ({pinUsers.length})
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto pr-1">
                    {pinUsers.map((u) => {
                      const active = identifier === u.username || identifier === u.id;
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => {
                            setIdentifier(u.username);
                            setError(null);
                          }}
                          className={`flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                            active
                              ? 'border-[#0F4C81] bg-[#0F4C81]/5 dark:bg-sky-950/40 text-slate-900 dark:text-white'
                              : 'border-[#DCE3EC] dark:border-[#293544] hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <User className={`w-4 h-4 shrink-0 ${active ? 'text-[#0F4C81] dark:text-sky-400' : 'text-slate-500'}`} />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{u.fullName}</div>
                            <div className="text-[11px] font-mono text-slate-500 truncate">
                              @{u.username} · {u.roleCode}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Username atau Nama User
                  </label>
                  <input
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="cth: budi"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                  />
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    PIN Akses {selectedPinUser ? `(${selectedPinUser.fullName})` : ''}
                  </label>
                  <span className="text-[11px] font-mono text-slate-500 tabular-nums">{pin.length}/8 digit</span>
                </div>
                <input
                  required
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4,8}"
                  maxLength={8}
                  value={pin}
                  onChange={(e) => {
                    setError(null);
                    setPin(e.target.value.replace(/\D/g, '').slice(0, 8));
                  }}
                  placeholder="Masukkan 4–8 digit PIN"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2.5 text-center text-base font-mono tracking-[0.4em] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                />
              </div>

              {/* Tactile Keypad 0-9 */}
              <div className="grid grid-cols-3 gap-2 pt-1">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => appendDigit(d)}
                    className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] py-2.5 text-sm font-mono font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setPin('')}
                  className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] py-2.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  Hapus Semua
                </button>
                <button
                  type="button"
                  onClick={() => appendDigit('0')}
                  className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] py-2.5 text-sm font-mono font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={() => setPin((p) => p.slice(0, -1))}
                  aria-label="Hapus 1 digit"
                  className="inline-flex items-center justify-center rounded-lg border border-[#DCE3EC] dark:border-[#293544] py-2.5 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <Delete className="w-4 h-4" />
                </button>
              </div>

              <button
                type="submit"
                disabled={loading || pin.length < 4}
                className="w-full rounded-lg bg-[#0F4C81] py-2.5 px-4 text-sm font-semibold text-white hover:bg-[#0c3c66] disabled:opacity-60 transition-colors"
              >
                {loading ? 'Memverifikasi PIN...' : 'Masuk ke Ruang Kerja'}
              </button>

              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setLegacyMode(true);
                  }}
                  className="text-[11px] text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 hover:underline"
                >
                  Gunakan Email &amp; Kata Sandi (Akun Lama)
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
