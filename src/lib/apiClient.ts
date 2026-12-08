export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type SessionRefresher = () => Promise<string | null>;

// Strictly in-memory session coordination (never persisted to localStorage/sessionStorage)
let activeSessionToken: string | null = null;
const invalidatedTokens = new Set<string>();
let sessionRefresher: SessionRefresher | null = null;
let inFlightRefresh: Promise<string | null> | null = null;

function rememberInvalidatedToken(token: string): void {
  if (invalidatedTokens.size >= 16) {
    const oldest = invalidatedTokens.values().next().value;
    if (oldest) invalidatedTokens.delete(oldest);
  }
  invalidatedTokens.add(token);
}

export function setActiveSessionToken(token: string | null): void {
  activeSessionToken = token;
  if (token) {
    invalidatedTokens.delete(token);
  }
}

export function getActiveSessionToken(): string | null {
  return activeSessionToken;
}

export function registerSessionRefresher(fn: SessionRefresher | null): void {
  sessionRefresher = fn;
}

function resolveRequestToken(providedToken?: string | null, skipAuthRetry?: boolean): string | null {
  if (!providedToken) return null;
  if (!skipAuthRetry && activeSessionToken && providedToken !== activeSessionToken && invalidatedTokens.has(providedToken)) {
    return activeSessionToken;
  }
  return providedToken;
}

function shouldRetryUnauthorized(path: string, sentToken: string | null, skipAuthRetry?: boolean): boolean {
  if (skipAuthRetry || !sentToken || !sessionRefresher) return false;
  if (path.startsWith('/api/auth/')) {
    return path === '/api/auth/me' || path.startsWith('/api/auth/me?');
  }
  return true;
}

async function refreshSessionSingleFlight(failedToken: string): Promise<string | null> {
  if (!sessionRefresher) return null;
  rememberInvalidatedToken(failedToken);

  if (activeSessionToken && activeSessionToken !== failedToken && !invalidatedTokens.has(activeSessionToken)) {
    return activeSessionToken;
  }

  if (!inFlightRefresh) {
    const refresher = sessionRefresher;
    inFlightRefresh = (async () => {
      try {
        const freshToken = await refresher();
        if (freshToken) {
          activeSessionToken = freshToken;
          invalidatedTokens.delete(freshToken);
        }
        return freshToken;
      } catch {
        return null;
      } finally {
        inFlightRefresh = null;
      }
    })();
  }

  return inFlightRefresh;
}

async function parseErrorResponse(res: Response, fallbackMessage: string): Promise<ApiError> {
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      const json = (await res.json()) as { error?: string; code?: string };
      return new ApiError(res.status, json.error || fallbackMessage, json.code);
    } catch {
      return new ApiError(res.status, fallbackMessage);
    }
  }
  try {
    const text = (await res.text()).trim();
    if (text && !text.startsWith('<')) {
      return new ApiError(res.status, text.slice(0, 220));
    }
  } catch {
    // ignore read failure
  }
  return new ApiError(res.status, fallbackMessage);
}

export async function authorizedFetch(
  path: string,
  token: string | null | undefined,
  init: RequestInit = {},
  skipAuthRetry = false
): Promise<Response> {
  const sentToken = resolveRequestToken(token, skipAuthRetry);
  const buildHeaders = (authToken: string | null): Headers => {
    const headers = new Headers(init.headers);
    if (authToken) {
      headers.set('Authorization', `Bearer ${authToken}`);
    }
    return headers;
  };

  let res = await fetch(path, {
    ...init,
    headers: buildHeaders(sentToken),
  });

  if (res.status === 401 && shouldRetryUnauthorized(path, sentToken, skipAuthRetry)) {
    const freshToken = await refreshSessionSingleFlight(sentToken!);
    if (freshToken && freshToken !== sentToken) {
      res = await fetch(path, {
        ...init,
        headers: buildHeaders(freshToken),
      });
    }
  }

  return res;
}

export async function apiFetch<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    token?: string | null;
    body?: unknown;
    skipAuthRetry?: boolean;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };

  const res = await authorizedFetch(
    path,
    options.token,
    {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    },
    Boolean(options.skipAuthRetry)
  );

  if (!res.ok) {
    throw await parseErrorResponse(res, `HTTP ${res.status}`);
  }

  return (await res.json()) as T;
}

export async function downloadWithAuth(
  path: string,
  token: string,
  filename: string,
  fallbackMessage = 'Gagal mengunduh berkas.'
): Promise<void> {
  const res = await authorizedFetch(path, token, { method: 'GET' });
  if (!res.ok) {
    throw await parseErrorResponse(res, fallbackMessage);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function downloadCsvWithAuth(path: string, token: string, filename: string): Promise<void> {
  await downloadWithAuth(path, token, filename, 'Gagal mengunduh berkas CSV.');
}
