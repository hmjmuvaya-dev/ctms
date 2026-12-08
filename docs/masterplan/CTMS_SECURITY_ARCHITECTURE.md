# CTMS Enterprise — Security Architecture & Controls

- **Last Verified Against Repository:** 2026-12-08

## 1. Security Layers
1. **HTTP Security Headers (`src/server/appFactory.ts`):**
   - `x-powered-by` disabled
   - `X-Content-Type-Options: nosniff`
   - `Referrer-Policy: strict-origin-when-cross-origin`
   - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
   - `Content-Security-Policy: base-uri 'self'; object-src 'none'; form-action 'self'`
   - `Strict-Transport-Security: max-age=31536000; includeSubDomains` on HTTPS requests
2. **CORS Policy:** Strict origin allowlist plus same-host reverse-proxy pairing; non-allowlisted origins receive HTTP `403 FORBIDDEN`.
3. **Authentication & Password Hygiene:**
   - Passwords hashed with strong cryptographic hashing (`scrypt` / random salt in `src/server/security/auth.ts`).
   - Session tokens stored strictly in memory on the frontend (`src/lib/apiClient.ts`), with single-flight refresh handling.
   - Server-side session token validation via `requireAuth(db)` on protected endpoints.
4. **Tenant & Entity Isolation:**
   - Every operational API verifies tenant membership and allowed `companyIds` via `resolveScopeCompanyIds`.
   - Unauthorized entity access is rejected with `403` and logged to `audit_logs` (`ACCESS_DENIED`).
   - All 42 Supabase PostgreSQL migrations enforce 100% RLS coverage (159 policies).
5. **Input Validation & Parameterized Persistence:**
   - Strict `zod` schema validation on POST/PUT/PATCH payloads.
   - 100% parameterized SQL statements (`?` bound parameters) across route and service layers.
   - Request payload limit capped at `10mb` (`express.json({ limit: '10mb' })`).
6. **Segregation of Duties (SoD):**
   - Payment approval prevents maker self-approval.
   - Financial Control Tower Exception Center blocks resolver self-verification (`resolved_by === currentUserId` → `403 SOD_VIOLATION`), requiring an independent verifier (or documented Super-Admin emergency override ≥10 characters captured permanently in `financial_exception_events`).
7. **Immutable Audit Trail & Secret Redaction:**
   - Append-only triggers block `UPDATE` and `DELETE` on audit history tables and `financial_exception_events`.
   - `src/server/module-audit/secretRedactor.ts` masks tokens, credentials, and private keys before persistence or export.
8. **AI Governance & Prompt Safety:**
   - `sanitizePromptInput` strips control characters and normalizes length (max 1,000 chars) before intent classification or optional Gemini invocation.
   - Server-side `GEMINI_API_KEY` is never exposed to the client bundle.
   - AI commentary is strictly bounded by verified database JSON payloads and never mutates database balances.

## 2. Static Sink Verification Summary
- `dangerouslySetInnerHTML`: **0** occurrences in `src/` (excluding tests)
- `innerHTML`: **0** occurrences in `src/` (excluding tests)
- `eval(`: **0** occurrences in `src/` (excluding tests)
- `new Function`: **0** occurrences in `src/` (excluding tests)
- `execSync(`: **0** occurrences in `src/` (excluding tests)
