// Secret redaction & spreadsheet formula-injection guard for CTMS Module Audit
// Guarantees API keys, bearer tokens, passwords, and private keys are NEVER stored
// inside audit_evidence, audit_findings, remediation_notes, or audit_history.

const SECRET_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'BEARER_TOKEN', regex: /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi },
  { label: 'GOOGLE_API_KEY', regex: /\bAIza[0-9A-Za-z\-_]{20,}\b/g },
  { label: 'OPENAI_OR_STRIPE_KEY', regex: /\b(?:sk|pk|rk)_(?:live|test|proj)?_[0-9A-Za-z\-_]{16,}\b/g },
  { label: 'GENERIC_SK_KEY', regex: /\bsk-[A-Za-z0-9]{20,}\b/g },
  { label: 'JWT_TOKEN', regex: /\beyJ[A-Za-z0-9\-_]{10,}\.[A-Za-z0-9\-_]{10,}\.[A-Za-z0-9\-_]{10,}\b/g },
  { label: 'PRIVATE_KEY_BLOCK', regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g },
  { label: 'KV_SECRET', regex: /(\b(?:password|passwd|pwd|secret|api[_-]?key|access[_-]?token|refresh[_-]?token|session[_-]?token|auth[_-]?token|token|client[_-]?secret|supabase[_-]?service[_-]?role)\b\s*[:=]\s*["']?)([^\s"',;}\n]{4,})/gi },
];

export function redactSecrets(input: string): { text: string; redacted: boolean } {
  if (!input) return { text: '', redacted: false };
  let text = input;
  let redacted = false;
  for (const { label, regex } of SECRET_PATTERNS) {
    regex.lastIndex = 0;
    if (label === 'KV_SECRET') {
      const next = text.replace(regex, (_m, prefix: string) => {
        redacted = true;
        return `${prefix}[REDACTED_SECRET]`;
      });
      text = next;
    } else if (regex.test(text)) {
      regex.lastIndex = 0;
      text = text.replace(regex, `[REDACTED_${label}]`);
      redacted = true;
    }
  }
  return { text, redacted };
}

export function sanitizeSpreadsheetCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function escapeCsvCell(value: unknown): string {
  const safe = sanitizeSpreadsheetCell(value);
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function escapeHtml(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
