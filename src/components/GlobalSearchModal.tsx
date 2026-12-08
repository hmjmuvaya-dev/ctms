import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Search, X } from 'lucide-react';
import { apiFetch } from '../lib/apiClient';
import { DASHBOARD_18_CATALOG, MASTER_PROMPT_52_MODULES } from '../config/masterPrompt52Catalog';

interface GlobalSearchResult {
  id: string;
  entityType: 'TRANSACTION' | 'BANK_ACCOUNT' | 'CUSTOMER' | 'VENDOR' | 'COA' | 'DOCUMENT' | 'REPORT';
  title: string;
  subtitle: string;
  meta: string;
  targetTab: string;
}

export const GlobalSearchModal: React.FC<{
  open: boolean;
  onClose: () => void;
  token: string;
  tenantId: string;
  onNavigate: (tab: string) => void;
}> = ({ open, onClose, token, tenantId, onNavigate }) => {
  const [query, setQuery] = useState('');
  const [apiResults, setApiResults] = useState<GlobalSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setTimeout(() => inputRef.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !token || !tenantId) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setApiResults([]);
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      apiFetch<{ results: GlobalSearchResult[] }>(
        `/api/enterprise/global-search?tenantId=${encodeURIComponent(tenantId)}&q=${encodeURIComponent(trimmed)}`,
        { token }
      )
        .then((res) => {
          if (active) setApiResults(res.results || []);
        })
        .catch(() => {
          if (active) setApiResults([]);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, query, token, tenantId]);

  const matchedDashboards = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return DASHBOARD_18_CATALOG.slice(0, 6);
    return DASHBOARD_18_CATALOG.filter((d) => `${d.name} ${d.domain} ${d.metricsSummary}`.toLowerCase().includes(q)).slice(0, 6);
  }, [query]);

  const matchedModules = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return MASTER_PROMPT_52_MODULES.filter((m) => {
      if (`${m.code} ${m.name} ${m.note}`.toLowerCase().includes(q)) return true;
      return m.groups.some((g) => g.title.toLowerCase().includes(q) || g.items.some((it) => it.toLowerCase().includes(q)));
    }).slice(0, 6);
  }, [query]);

  if (!open) return null;

  const go = (tab: string) => {
    onNavigate(tab);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="global-search-title"
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/55 pt-16 px-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] shadow-2xl overflow-hidden">
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[#DCE3EC] dark:border-[#293544]">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            id="global-search-title"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari transaksi, rekening bank, pelanggan, pemasok, COA, dokumen, 52 modul, atau 18 dasbor..."
            className="w-full bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pencarian global"
            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-[#1B2633]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto divide-y divide-[#DCE3EC] dark:divide-[#293544]">
          {loading && (
            <div className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">Mencari di database tenant...</div>
          )}

          {apiResults.length > 0 && (
            <div className="p-2">
              <div className="px-2 py-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Data Aktual Tenant ({apiResults.length})
              </div>
              {apiResults.map((r) => (
                <button
                  key={`${r.entityType}-${r.id}`}
                  type="button"
                  onClick={() => go(r.targetTab)}
                  className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-[#1B2633] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-900 dark:text-white truncate">{r.title}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {r.entityType} · {r.subtitle} · {r.meta}
                    </div>
                  </div>
                  <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          )}

          {matchedDashboards.length > 0 && (
            <div className="p-2">
              <div className="px-2 py-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Dasbor Analitik (18 Tersedia)
              </div>
              {matchedDashboards.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => go(d.tab)}
                  className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-[#1B2633] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-900 dark:text-white">
                      {String(d.number).padStart(2, '0')}. {d.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {d.domain} · {d.metricsSummary}
                    </div>
                  </div>
                  <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          )}

          {matchedModules.length > 0 && (
            <div className="p-2">
              <div className="px-2 py-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Arsitektur 52 Modul Induk
              </div>
              {matchedModules.map((m) => (
                <button
                  key={m.code}
                  type="button"
                  onClick={() => go(m.tab)}
                  className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-[#1B2633] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-900 dark:text-white">
                      {m.code} — {m.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {m.phaseCode} · Gabung: {m.merged.join(', ')} · {m.itemCount} submodul
                    </div>
                  </div>
                  <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          )}

          {query.trim().length >= 2 && !loading && apiResults.length === 0 && matchedDashboards.length === 0 && matchedModules.length === 0 && (
            <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Tidak ditemukan hasil untuk &ldquo;{query}&rdquo;.
            </div>
          )}
        </div>

        <div className="px-4 py-2 bg-slate-50 dark:bg-[#111821] border-t border-[#DCE3EC] dark:border-[#293544] flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span>Esc untuk tutup · Ctrl/Cmd+K untuk buka cepat</span>
          <span>Terisolasi RBAC &amp; Tenant</span>
        </div>
      </div>
    </div>
  );
};
