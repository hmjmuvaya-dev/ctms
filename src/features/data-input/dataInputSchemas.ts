import { BatchImportDomain, CoreCurrencyCode, DataInputDomain } from '../../types/dataInput';

export const CORE_CURRENCIES: CoreCurrencyCode[] = ['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'AUD'];
export const EXTENDED_CURRENCIES = ['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'CNY', 'AUD', 'GBP'] as const;

export const DIRECT_LINE_OPTIONS: Array<{ value: string; label: string; defaultCategory: 'OPERATING' | 'INVESTING' | 'FINANCING' }> = [
  { value: 'CUSTOMER_COLLECTION', label: 'Penerimaan Pelanggan', defaultCategory: 'OPERATING' },
  { value: 'SUPPLIER_PAYMENT', label: 'Pembayaran Pemasok', defaultCategory: 'OPERATING' },
  { value: 'PAYROLL', label: 'Gaji & Tunjangan Karyawan', defaultCategory: 'OPERATING' },
  { value: 'TAX_PAYMENT', label: 'Pembayaran Pajak', defaultCategory: 'OPERATING' },
  { value: 'OPERATING_EXPENSE', label: 'Beban Operasional Lainnya', defaultCategory: 'OPERATING' },
  { value: 'CAPEX', label: 'Belanja Modal (Capex)', defaultCategory: 'INVESTING' },
  { value: 'DEBT_SERVICE', label: 'Cicilan / Pelunasan Utang', defaultCategory: 'FINANCING' },
  { value: 'INTEREST_INCOME', label: 'Pendapatan Bunga', defaultCategory: 'OPERATING' },
  { value: 'INTEREST_EXPENSE', label: 'Beban Bunga Pinjaman', defaultCategory: 'FINANCING' },
  { value: 'OTHER_CASH', label: 'Arus Kas Lainnya', defaultCategory: 'OPERATING' },
];

export interface DomainCatalogItem {
  id: DataInputDomain;
  label: string;
  shortLabel: string;
  description: string;
  supportsBatch: boolean;
  defaultBatchDomain?: BatchImportDomain;
  requiresCompany: boolean;
  impacts: string;
}

export const DATA_INPUT_DOMAINS: DomainCatalogItem[] = [
  {
    id: 'cash_transactions',
    label: 'Transaksi Kas',
    shortLabel: 'Kas & Mutasi',
    description: 'Catat arus kas masuk/keluar, update saldo bank, dan alur persetujuan maker-checker.',
    supportsBatch: true,
    defaultBatchDomain: 'cash_transactions',
    requiresCompany: true,
    impacts: 'Cash Position · Cash Flow Analytics · Executive Overview',
  },
  {
    id: 'bank_accounts',
    label: 'Rekening Bank',
    shortLabel: 'Rekening',
    description: 'Tambah rekening giro, kas tunai, escrow, dan treasury pool lintas mata uang.',
    supportsBatch: true,
    defaultBatchDomain: 'bank_accounts',
    requiresCompany: true,
    impacts: 'Cash Position · Treasury Pooling · Likuiditas Grup',
  },
  {
    id: 'ar_ap_items',
    label: 'Faktur AR / AP',
    shortLabel: 'AR / AP',
    description: 'Input piutang pelanggan (AR) dan utang pemasok (AP) untuk analisis aging & CCC.',
    supportsBatch: true,
    defaultBatchDomain: 'ar_ap_items',
    requiresCompany: true,
    impacts: 'Working Capital · Aging DSO/DPO · Forecast',
  },
  {
    id: 'treasury_instruments',
    label: 'Instrumen Treasury',
    shortLabel: 'Treasury',
    description: 'Catat deposito berjangka, investasi pasar uang, pinjaman bank, dan fasilitas kredit.',
    supportsBatch: true,
    defaultBatchDomain: 'treasury_instruments',
    requiresCompany: true,
    impacts: 'Treasury Management · DSCR Covenant · Risiko Bunga',
  },
  {
    id: 'budgets',
    label: 'Anggaran (Budget)',
    shortLabel: 'Anggaran',
    description: 'Tetapkan target pendapatan, biaya operasional, capex, dan realisasi per periode.',
    supportsBatch: true,
    defaultBatchDomain: 'budgets',
    requiresCompany: true,
    impacts: 'Budget & Performance · Analisis Varians',
  },
  {
    id: 'statement_inputs',
    label: 'Laporan Keuangan',
    shortLabel: 'Lap. Keuangan',
    description: 'Input Laba Rugi, Neraca & Arus Kas tidak langsung per periode untuk 16 rasio keuangan.',
    supportsBatch: false,
    requiresCompany: true,
    impacts: 'Financial Ratios (16) · Indirect Cash Flow · Stress Testing',
  },
  {
    id: 'exchange_rates',
    label: 'Kurs Valas (FX)',
    shortLabel: 'Kurs FX',
    description: 'Perbarui nilai tukar referensi (JISDOR / spot) untuk konsolidasi multi-mata uang.',
    supportsBatch: true,
    defaultBatchDomain: 'exchange_rates',
    requiresCompany: false,
    impacts: 'Konsolidasi Grup · Sensitivitas Kurs · Seluruh Grafik',
  },
  {
    id: 'organization',
    label: 'Entitas & Cabang',
    shortLabel: 'Organisasi',
    description: 'Daftarkan perusahaan anak baru, cabang operasional, dan departemen / cost center.',
    supportsBatch: true,
    defaultBatchDomain: 'branches',
    requiresCompany: false,
    impacts: 'Struktur Grup · Filter Global · Template Industri',
  },
];

export interface BatchColumnDef {
  key: string;
  label: string;
  required?: boolean;
  type: 'text' | 'number' | 'date' | 'period' | 'select' | 'bank';
  options?: string[];
  placeholder?: string;
  widthClass?: string;
  defaultValue?: string;
  aliases: string[];
}

export const BATCH_COLUMN_SPECS: Record<BatchImportDomain, BatchColumnDef[]> = {
  cash_transactions: [
    { key: 'transactionDate', label: 'Tanggal', required: true, type: 'date', widthClass: 'w-32', aliases: ['tanggal', 'date', 'tx_date', 'tgl', 'transaction_date', 'transactiondate'] },
    { key: 'bankAccountName', label: 'Rekening Bank', required: true, type: 'bank', widthClass: 'w-44', aliases: ['rekening', 'bank', 'bank_account', 'account_name', 'bankaccountname', 'nama_rekening'] },
    { key: 'direction', label: 'Arah', required: true, type: 'select', options: ['INFLOW', 'OUTFLOW'], defaultValue: 'INFLOW', widthClass: 'w-26', aliases: ['arah', 'direction', 'tipe', 'type', 'masuk_keluar'] },
    { key: 'category', label: 'Kategori', required: true, type: 'select', options: ['OPERATING', 'INVESTING', 'FINANCING'], defaultValue: 'OPERATING', widthClass: 'w-28', aliases: ['kategori', 'category', 'aktivitas'] },
    {
      key: 'directLineType',
      label: 'Pos Arus Kas',
      required: true,
      type: 'select',
      options: DIRECT_LINE_OPTIONS.map((o) => o.value),
      defaultValue: 'CUSTOMER_COLLECTION',
      widthClass: 'w-40',
      aliases: ['pos', 'line_type', 'direct_line_type', 'directlinetype', 'pos_arus_kas'],
    },
    { key: 'description', label: 'Deskripsi', required: true, type: 'text', placeholder: 'Uraian transaksi', widthClass: 'w-52', aliases: ['deskripsi', 'description', 'uraian', 'keterangan', 'memo', 'notes'] },
    { key: 'counterparty', label: 'Pihak Lawan', required: true, type: 'text', placeholder: 'PT Mitra...', widthClass: 'w-40', aliases: ['counterparty', 'pihak_lawan', 'vendor', 'customer', 'pelanggan', 'pemasok', 'mitra'] },
    { key: 'currencyCode', label: 'Mata Uang', required: true, type: 'select', options: [...EXTENDED_CURRENCIES], defaultValue: 'IDR', widthClass: 'w-22', aliases: ['currency', 'mata_uang', 'kurs', 'ccy', 'currency_code', 'currencycode'] },
    { key: 'amountDecimal', label: 'Nominal', required: true, type: 'number', placeholder: '0.00', widthClass: 'w-36', aliases: ['nominal', 'amount', 'nilai', 'jumlah', 'amount_decimal', 'amountdecimal', 'total'] },
    { key: 'referenceNumber', label: 'No. Referensi', type: 'text', placeholder: 'INV/PO-...', widthClass: 'w-32', aliases: ['referensi', 'reference', 'ref', 'no_ref', 'reference_number', 'referencenumber', 'invoice'] },
  ],
  bank_accounts: [
    { key: 'accountName', label: 'Nama Rekening', required: true, type: 'text', placeholder: 'Giro Utama IDR', widthClass: 'w-44', aliases: ['nama_rekening', 'account_name', 'accountname', 'nama'] },
    { key: 'bankName', label: 'Nama Bank', required: true, type: 'text', placeholder: 'Bank Mandiri', widthClass: 'w-36', aliases: ['bank', 'nama_bank', 'bank_name', 'bankname'] },
    { key: 'accountHolder', label: 'Pemegang Rekening', type: 'text', placeholder: 'PT ...', widthClass: 'w-40', aliases: ['pemegang', 'holder', 'account_holder', 'accountholder', 'atas_nama'] },
    { key: 'accountNumber', label: 'No. Rekening', required: true, type: 'text', placeholder: '124000...', widthClass: 'w-36', aliases: ['no_rekening', 'nomor_rekening', 'account_number', 'accountnumber', 'rekening'] },
    { key: 'accountType', label: 'Tipe', required: true, type: 'select', options: ['OPERATING', 'CASH_ON_HAND', 'ESCROW', 'TREASURY_POOL'], defaultValue: 'OPERATING', widthClass: 'w-32', aliases: ['tipe', 'type', 'account_type', 'accounttype'] },
    { key: 'currencyCode', label: 'Mata Uang', required: true, type: 'select', options: [...CORE_CURRENCIES], defaultValue: 'IDR', widthClass: 'w-22', aliases: ['currency', 'mata_uang', 'ccy', 'currency_code', 'currencycode'] },
    { key: 'balanceDecimal', label: 'Saldo Awal', required: true, type: 'number', placeholder: '0.00', widthClass: 'w-36', aliases: ['saldo', 'balance', 'saldo_awal', 'balance_decimal', 'balancedecimal'] },
    { key: 'restrictedDecimal', label: 'Dana Terbatas', type: 'number', placeholder: '0.00', defaultValue: '0', widthClass: 'w-32', aliases: ['restricted', 'terbatas', 'restricted_decimal', 'restricteddecimal'] },
    { key: 'minimumOperatingDecimal', label: 'Saldo Minimum', type: 'number', placeholder: '0.00', defaultValue: '0', widthClass: 'w-32', aliases: ['minimum', 'min_saldo', 'minimum_operating_decimal', 'minimumoperatingdecimal'] },
    { key: 'openingBalanceDate', label: 'Tgl Saldo', type: 'date', widthClass: 'w-32', aliases: ['tanggal', 'tgl_saldo', 'opening_balance_date', 'openingbalancedate'] },
  ],
  treasury_instruments: [
    { key: 'instrumentType', label: 'Tipe', required: true, type: 'select', options: ['DEPOSIT', 'INVESTMENT', 'LOAN', 'CREDIT_FACILITY'], defaultValue: 'DEPOSIT', widthClass: 'w-32', aliases: ['tipe', 'type', 'instrument_type', 'instrumenttype'] },
    { key: 'name', label: 'Nama Instrumen', required: true, type: 'text', placeholder: 'Deposito 3B...', widthClass: 'w-48', aliases: ['nama', 'name', 'instrumen', 'fasilitas'] },
    { key: 'counterpartyBank', label: 'Bank Mitra', required: true, type: 'text', placeholder: 'Bank Mandiri', widthClass: 'w-36', aliases: ['bank', 'mitra', 'counterparty_bank', 'counterpartybank'] },
    { key: 'currencyCode', label: 'Mata Uang', required: true, type: 'select', options: [...CORE_CURRENCIES], defaultValue: 'IDR', widthClass: 'w-22', aliases: ['currency', 'mata_uang', 'ccy', 'currency_code', 'currencycode'] },
    { key: 'principalDecimal', label: 'Pokok', required: true, type: 'number', placeholder: '0.00', widthClass: 'w-36', aliases: ['pokok', 'principal', 'plafon', 'principal_decimal', 'principaldecimal'] },
    { key: 'outstandingDecimal', label: 'Outstanding', required: true, type: 'number', placeholder: '0.00', widthClass: 'w-36', aliases: ['outstanding', 'sisa', 'outstanding_decimal', 'outstandingdecimal'] },
    { key: 'annualInterestRatePct', label: 'Bunga (%/thn)', required: true, type: 'number', placeholder: '6.50', widthClass: 'w-28', aliases: ['bunga', 'rate', 'interest', 'annual_interest_rate_pct', 'annualinterestratepct'] },
    { key: 'dayCountBasis', label: 'Basis Hari', required: true, type: 'select', options: ['365', '360'], defaultValue: '365', widthClass: 'w-22', aliases: ['basis', 'day_count', 'day_count_basis', 'daycountbasis'] },
    { key: 'startDate', label: 'Tgl Mulai', required: true, type: 'date', widthClass: 'w-32', aliases: ['mulai', 'start', 'start_date', 'startdate'] },
    { key: 'maturityDate', label: 'Jatuh Tempo', required: true, type: 'date', widthClass: 'w-32', aliases: ['jatuh_tempo', 'maturity', 'maturity_date', 'maturitydate'] },
    { key: 'covenantMinDscr', label: 'Min DSCR', type: 'number', placeholder: '1.25', widthClass: 'w-24', aliases: ['dscr', 'covenant', 'covenant_min_dscr', 'covenantmindscr'] },
  ],
  ar_ap_items: [
    { key: 'ledgerType', label: 'Buku', required: true, type: 'select', options: ['AR', 'AP'], defaultValue: 'AR', widthClass: 'w-22', aliases: ['buku', 'ledger', 'tipe', 'ledger_type', 'ledgertype', 'ar_ap'] },
    { key: 'invoiceNumber', label: 'No. Faktur', required: true, type: 'text', placeholder: 'INV-2026-...', widthClass: 'w-36', aliases: ['invoice', 'no_faktur', 'faktur', 'invoice_number', 'invoicenumber'] },
    { key: 'counterpartyName', label: 'Pelanggan / Pemasok', required: true, type: 'text', placeholder: 'PT ...', widthClass: 'w-44', aliases: ['counterparty', 'pelanggan', 'pemasok', 'vendor', 'customer', 'counterparty_name', 'counterpartyname', 'nama'] },
    { key: 'issueDate', label: 'Tgl Faktur', required: true, type: 'date', widthClass: 'w-32', aliases: ['tgl_faktur', 'issue_date', 'issuedate', 'tanggal'] },
    { key: 'dueDate', label: 'Jatuh Tempo', required: true, type: 'date', widthClass: 'w-32', aliases: ['jatuh_tempo', 'due_date', 'duedate', 'tempo'] },
    { key: 'currencyCode', label: 'Mata Uang', required: true, type: 'select', options: [...CORE_CURRENCIES], defaultValue: 'IDR', widthClass: 'w-22', aliases: ['currency', 'mata_uang', 'ccy', 'currency_code', 'currencycode'] },
    { key: 'amountDecimal', label: 'Nominal', required: true, type: 'number', placeholder: '0.00', widthClass: 'w-36', aliases: ['nominal', 'amount', 'nilai', 'total', 'amount_decimal', 'amountdecimal'] },
    { key: 'paidDecimal', label: 'Terbayar', type: 'number', placeholder: '0.00', defaultValue: '0', widthClass: 'w-32', aliases: ['terbayar', 'paid', 'dibayar', 'paid_decimal', 'paiddecimal'] },
    { key: 'creditRiskRating', label: 'Risiko', type: 'select', options: ['LOW', 'MEDIUM', 'HIGH'], defaultValue: 'LOW', widthClass: 'w-26', aliases: ['risiko', 'risk', 'rating', 'credit_risk_rating', 'creditriskrating'] },
    { key: 'status', label: 'Status', type: 'select', options: ['OPEN', 'PARTIAL', 'PAID', 'OVERDUE', 'DISPUTED'], defaultValue: 'OPEN', widthClass: 'w-26', aliases: ['status', 'state'] },
  ],
  budgets: [
    { key: 'periodCode', label: 'Periode (YYYY-MM)', required: true, type: 'period', placeholder: '2026-12', widthClass: 'w-30', aliases: ['periode', 'period', 'bulan', 'period_code', 'periodcode'] },
    { key: 'categoryName', label: 'Kategori / Pos', required: true, type: 'text', placeholder: 'Pendapatan...', widthClass: 'w-56', aliases: ['kategori', 'category', 'pos', 'nama', 'category_name', 'categoryname'] },
    { key: 'accountNature', label: 'Sifat Akun', required: true, type: 'select', options: ['REVENUE', 'EXPENSE', 'CAPEX'], defaultValue: 'EXPENSE', widthClass: 'w-28', aliases: ['sifat', 'nature', 'tipe', 'account_nature', 'accountnature'] },
    { key: 'currencyCode', label: 'Mata Uang', required: true, type: 'select', options: [...EXTENDED_CURRENCIES], defaultValue: 'IDR', widthClass: 'w-22', aliases: ['currency', 'mata_uang', 'ccy', 'currency_code', 'currencycode'] },
    { key: 'budgetDecimal', label: 'Anggaran', required: true, type: 'number', placeholder: '0.00', widthClass: 'w-36', aliases: ['anggaran', 'budget', 'target', 'budget_decimal', 'budgetdecimal'] },
    { key: 'actualDecimal', label: 'Realisasi Aktual', required: true, type: 'number', placeholder: '0.00', defaultValue: '0', widthClass: 'w-36', aliases: ['aktual', 'actual', 'realisasi', 'actual_decimal', 'actualdecimal'] },
  ],
  exchange_rates: [
    { key: 'fromCurrency', label: 'Dari', required: true, type: 'select', options: [...CORE_CURRENCIES], defaultValue: 'USD', widthClass: 'w-24', aliases: ['dari', 'from', 'base', 'from_currency', 'fromcurrency'] },
    { key: 'toCurrency', label: 'Ke', required: true, type: 'select', options: [...CORE_CURRENCIES], defaultValue: 'IDR', widthClass: 'w-24', aliases: ['ke', 'to', 'quote', 'to_currency', 'tocurrency'] },
    { key: 'rate', label: 'Nilai Kurs', required: true, type: 'number', placeholder: '15900.00', widthClass: 'w-36', aliases: ['kurs', 'rate', 'nilai', 'exchange_rate'] },
    { key: 'effectiveDate', label: 'Tgl Efektif', required: true, type: 'date', widthClass: 'w-32', aliases: ['tanggal', 'date', 'effective_date', 'effectivedate'] },
    { key: 'source', label: 'Sumber Referensi', type: 'text', placeholder: 'Bank Indonesia JISDOR', defaultValue: 'Bank Indonesia JISDOR', widthClass: 'w-52', aliases: ['sumber', 'source', 'referensi'] },
  ],
  branches: [
    { key: 'code', label: 'Kode Cabang', required: true, type: 'text', placeholder: 'JKT-HQ', widthClass: 'w-32', aliases: ['kode', 'code', 'branch_code', 'kode_cabang'] },
    { key: 'name', label: 'Nama Cabang', required: true, type: 'text', placeholder: 'Kantor Pusat Jakarta', widthClass: 'w-60', aliases: ['nama', 'name', 'branch_name', 'nama_cabang'] },
    { key: 'city', label: 'Kota', type: 'text', placeholder: 'Jakarta Selatan', widthClass: 'w-44', aliases: ['kota', 'city', 'lokasi'] },
  ],
  departments: [
    { key: 'costCenterCode', label: 'Cost Center', required: true, type: 'text', placeholder: 'CC-FIN01', widthClass: 'w-32', aliases: ['cost_center', 'costcenter', 'cost_center_code', 'costcentercode', 'kode'] },
    { key: 'name', label: 'Nama Departemen', required: true, type: 'text', placeholder: 'Corporate Finance', widthClass: 'w-56', aliases: ['nama', 'name', 'departemen', 'department'] },
    { key: 'profitCenterCode', label: 'Profit Center', type: 'text', placeholder: 'PC-HQ', widthClass: 'w-32', aliases: ['profit_center', 'profitcenter', 'profit_center_code', 'profitcentercode'] },
    { key: 'branchCode', label: 'Kode Cabang', type: 'text', placeholder: 'JKT-HQ', widthClass: 'w-32', aliases: ['branch', 'cabang', 'branch_code', 'branchcode', 'kode_cabang'] },
  ],
};

/**
 * Normalizes both Indonesian ("1.500.000,50" / "Rp 250.000") and international ("1,500,000.50")
 * numeric inputs into clean dot-decimal strings acceptable by Decimal.js and backend Zod validators.
 */
export function normalizeNumericInput(raw: string): string {
  const trimmed = raw
    .trim()
    .replace(/^(rp|idr|usd|sgd|eur|jpy|aud|cny|gbp)\s*/i, '')
    .replace(/\s+/g, '');
  if (!trimmed) return '';

  const hasDot = trimmed.includes('.');
  const hasComma = trimmed.includes(',');

  if (hasDot && hasComma) {
    // Whichever separator appears last is the decimal mark
    if (trimmed.lastIndexOf(',') > trimmed.lastIndexOf('.')) {
      return trimmed.replace(/\./g, '').replace(',', '.');
    }
    return trimmed.replace(/,/g, '');
  }

  if (hasComma && !hasDot) {
    const parts = trimmed.split(',');
    // e.g. "1,500,000" -> thousand separators; "1500,50" -> decimal comma
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3 && parts[0].replace('-', '').length >= 1)) {
      return parts.join('');
    }
    return trimmed.replace(',', '.');
  }

  if (hasDot && !hasComma) {
    const parts = trimmed.split('.');
    // e.g. "1.500.000" -> thousand separators; "1500.50" -> decimal dot
    if (parts.length > 2) {
      return parts.join('');
    }
  }

  return trimmed;
}

export function formatMoneyPreview(raw: string, currency = 'IDR'): string {
  const normalized = normalizeNumericInput(raw);
  if (!normalized || !/^-?\d+(\.\d+)?$/.test(normalized)) return '—';
  const num = Number(normalized);
  if (!Number.isFinite(num)) return '—';
  try {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: currency === 'IDR' ? 'IDR' : currency,
      maximumFractionDigits: currency === 'IDR' || currency === 'JPY' ? 0 : 2,
    }).format(num);
  } catch {
    return `${currency} ${num.toLocaleString('id-ID')}`;
  }
}

export function detectDelimiter(sample: string): ',' | ';' | '\t' {
  const firstLine = sample.split(/\r?\n/)[0] ?? '';
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  if (tabCount >= semiCount && tabCount >= commaCount && tabCount > 0) return '\t';
  if (semiCount > commaCount) return ';';
  return ',';
}

/**
 * RFC-4180 compliant CSV / TSV parser supporting UTF-8 BOM, quoted commas/newlines, and escaped quotes.
 */
export function parseDelimitedText(rawText: string, explicitDelimiter?: ',' | ';' | '\t'): string[][] {
  const cleaned = rawText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) return [];
  const delim = explicitDelimiter ?? detectDelimiter(cleaned);

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

export function autoMapCsvHeaders(
  headers: string[],
  domain: BatchImportDomain
): Record<string, string> {
  const specs = BATCH_COLUMN_SPECS[domain];
  const mapping: Record<string, string> = {};
  const normalizedHeaders = headers.map((h) => ({
    raw: h,
    norm: h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''),
  }));

  for (const col of specs) {
    const exactKey = col.key.toLowerCase();
    const match = normalizedHeaders.find(
      (h) =>
        h.norm === exactKey ||
        h.norm.replace(/_/g, '') === exactKey ||
        col.aliases.some((alias) => h.norm === alias || h.norm.replace(/_/g, '') === alias.replace(/_/g, ''))
    );
    if (match) {
      mapping[col.key] = match.raw;
    }
  }
  return mapping;
}

export function createEmptyBatchRow(
  domain: BatchImportDomain,
  ctx: { defaultBankName: string; defaultCurrency: string; today: string; period: string }
): Record<string, string> {
  const row: Record<string, string> = {};
  for (const col of BATCH_COLUMN_SPECS[domain]) {
    if (col.type === 'date') {
      row[col.key] = ctx.today;
    } else if (col.type === 'period') {
      row[col.key] = ctx.period;
    } else if (col.type === 'bank') {
      row[col.key] = ctx.defaultBankName;
    } else if (col.key === 'currencyCode') {
      row[col.key] = col.options?.includes(ctx.defaultCurrency) ? ctx.defaultCurrency : col.defaultValue ?? 'IDR';
    } else {
      row[col.key] = col.defaultValue ?? '';
    }
  }
  return row;
}

export function createSampleBatchRows(
  domain: BatchImportDomain,
  ctx: { defaultBankName: string; defaultCurrency: string; today: string; period: string }
): Array<Record<string, string>> {
  const ccy = CORE_CURRENCIES.includes(ctx.defaultCurrency as CoreCurrencyCode) ? ctx.defaultCurrency : 'IDR';
  const rand = String(Math.floor(1000 + Math.random() * 8999));
  switch (domain) {
    case 'cash_transactions':
      return [
        {
          transactionDate: ctx.today,
          bankAccountName: ctx.defaultBankName,
          direction: 'INFLOW',
          category: 'OPERATING',
          directLineType: 'CUSTOMER_COLLECTION',
          description: 'Penerimaan pelunasan kontrak distribusi Q4',
          counterparty: 'PT Mitra Niaga Sentosa',
          currencyCode: ccy,
          amountDecimal: ccy === 'IDR' ? '185000000' : '12500',
          referenceNumber: `IN-${rand}-1`,
        },
        {
          transactionDate: ctx.today,
          bankAccountName: ctx.defaultBankName,
          direction: 'OUTFLOW',
          category: 'OPERATING',
          directLineType: 'SUPPLIER_PAYMENT',
          description: 'Pembayaran pengadaan bahan baku utama',
          counterparty: 'PT Prima Material Industri',
          currencyCode: ccy,
          amountDecimal: ccy === 'IDR' ? '92500000' : '6400',
          referenceNumber: `OUT-${rand}-2`,
        },
      ];
    case 'bank_accounts':
      return [
        {
          accountName: `Giro Operasional ${rand}`,
          bankName: 'Bank Mandiri',
          accountHolder: 'PT Nusantara Enterprise',
          accountNumber: `12400088${rand}`,
          accountType: 'OPERATING',
          currencyCode: ccy,
          balanceDecimal: ccy === 'IDR' ? '1250000000' : '85000',
          restrictedDecimal: '0',
          minimumOperatingDecimal: ccy === 'IDR' ? '250000000' : '15000',
          openingBalanceDate: ctx.today,
        },
      ];
    case 'treasury_instruments':
      return [
        {
          instrumentType: 'DEPOSIT',
          name: `Deposito Berjangka 3B #${rand}`,
          counterpartyBank: 'Bank BCA',
          currencyCode: ccy,
          principalDecimal: ccy === 'IDR' ? '1500000000' : '100000',
          outstandingDecimal: ccy === 'IDR' ? '1500000000' : '100000',
          annualInterestRatePct: '5.65',
          dayCountBasis: '365',
          startDate: ctx.today,
          maturityDate: '2027-03-05',
          covenantMinDscr: '',
        },
      ];
    case 'ar_ap_items':
      return [
        {
          ledgerType: 'AR',
          invoiceNumber: `INV-AR-${rand}`,
          counterpartyName: 'PT Retail Makmur Tbk',
          issueDate: ctx.today,
          dueDate: '2027-01-15',
          currencyCode: ccy,
          amountDecimal: ccy === 'IDR' ? '310000000' : '21000',
          paidDecimal: '0',
          creditRiskRating: 'LOW',
          status: 'OPEN',
        },
        {
          ledgerType: 'AP',
          invoiceNumber: `INV-AP-${rand}`,
          counterpartyName: 'PT Logistik Samudra Jaya',
          issueDate: ctx.today,
          dueDate: '2026-12-30',
          currencyCode: ccy,
          amountDecimal: ccy === 'IDR' ? '125000000' : '8200',
          paidDecimal: ccy === 'IDR' ? '25000000' : '2000',
          creditRiskRating: 'MEDIUM',
          status: 'PARTIAL',
        },
      ];
    case 'budgets':
      return [
        {
          periodCode: ctx.period,
          categoryName: 'Pendapatan Penjualan Korporasi',
          accountNature: 'REVENUE',
          currencyCode: ccy,
          budgetDecimal: ccy === 'IDR' ? '3200000000' : '210000',
          actualDecimal: ccy === 'IDR' ? '2980000000' : '195000',
        },
        {
          periodCode: ctx.period,
          categoryName: 'Biaya Operasional & Energi',
          accountNature: 'EXPENSE',
          currencyCode: ccy,
          budgetDecimal: ccy === 'IDR' ? '950000000' : '62000',
          actualDecimal: ccy === 'IDR' ? '890000000' : '58500',
        },
      ];
    case 'exchange_rates':
      return [
        {
          fromCurrency: 'USD',
          toCurrency: 'IDR',
          rate: '15940.00',
          effectiveDate: ctx.today,
          source: 'Bank Indonesia JISDOR',
        },
        {
          fromCurrency: 'SGD',
          toCurrency: 'IDR',
          rate: '11910.00',
          effectiveDate: ctx.today,
          source: 'Bank Indonesia JISDOR',
        },
      ];
    case 'branches':
      return [
        { code: `JKT-${rand.slice(0, 2)}`, name: 'Cabang Jakarta Selatan', city: 'Jakarta' },
        { code: `SBY-${rand.slice(2, 4)}`, name: 'Cabang Surabaya Timur', city: 'Surabaya' },
      ];
    case 'departments':
      return [
        { costCenterCode: `CC-${rand.slice(0, 3)}`, name: 'Treasury & Likuiditas', profitCenterCode: 'PC-HQ', branchCode: '' },
      ];
  }
}
