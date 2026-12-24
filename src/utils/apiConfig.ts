/**
 * Resolves backend API URLs so the same frontend build works seamlessly:
 * - On AI Studio / local dev (no VITE_API_BASE_URL): uses relative "/api/..."
 * - On Vercel + Hostinger PHP API (VITE_API_BASE_URL=https://api.tazkoraio.com):
 *   routes all fetches, EventSource, and uploaded chat assets to Hostinger.
 */
export function normalizeApiBaseUrl(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  return trimmed.replace(/\/+$/, '');
}

const PRODUCTION_API_BY_HOST: Record<string, string> = {
  'tazkoraio.com': 'https://api.tazkoraio.com',
  'www.tazkoraio.com': 'https://api.tazkoraio.com',
};

export function resolveApiBaseUrl(envVal?: string | null, hostname?: string | null): string {
  const configured = normalizeApiBaseUrl(envVal);
  if (configured) return configured;

  const normalizedHost = String(hostname || '').trim().toLowerCase();
  if (normalizedHost && PRODUCTION_API_BY_HOST[normalizedHost]) {
    return PRODUCTION_API_BY_HOST[normalizedHost];
  }
  return '';
}

export function getApiBaseUrl(): string {
  try {
    const envVal = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env
      ?.VITE_API_BASE_URL;
    const hostname = typeof window !== 'undefined' ? window.location?.hostname : '';
    return resolveApiBaseUrl(envVal, hostname);
  } catch {
    return '';
  }
}

export function isExternalApiConfigured(envVal?: string | null, hostname?: string | null): boolean {
  if (envVal !== undefined || hostname !== undefined) {
    return Boolean(resolveApiBaseUrl(envVal, hostname));
  }
  return Boolean(getApiBaseUrl());
}

export function apiUrl(path: string, baseOverride?: string): string {
  const base =
    baseOverride !== undefined ? normalizeApiBaseUrl(baseOverride) : getApiBaseUrl();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return base ? `${base}${normalizedPath}` : normalizedPath;
}

export function resolveApiAssetUrl(url: string, baseOverride?: string): string {
  const raw = String(url || '').trim();
  if (!raw) return '';
  if (
    raw.startsWith('http://') ||
    raw.startsWith('https://') ||
    raw.startsWith('data:') ||
    raw.startsWith('blob:')
  ) {
    return raw;
  }
  if (raw.startsWith('/api/')) {
    return apiUrl(raw, baseOverride);
  }
  return raw;
}

export function isJsonResponse(res: Pick<Response, 'headers'> | null | undefined): boolean {
  if (!res || !res.headers || typeof res.headers.get !== 'function') return false;
  const contentType = String(res.headers.get('content-type') || '').toLowerCase();
  return contentType.includes('application/json') || contentType.includes('+json');
}

let sseSupportedState = true;
const sseSupportedListeners = new Set<(supported: boolean) => void>();

export function isSseSupported(): boolean {
  return sseSupportedState;
}

export function setSseSupported(supported: boolean): void {
  const next = Boolean(supported);
  if (sseSupportedState === next) return;
  sseSupportedState = next;
  sseSupportedListeners.forEach(listener => {
    try {
      listener(next);
    } catch {}
  });
}

export function subscribeSseSupported(listener: (supported: boolean) => void): () => void {
  sseSupportedListeners.add(listener);
  return () => {
    sseSupportedListeners.delete(listener);
  };
}

export function detectEngineFromPayload(payload: unknown): void {
  if (!payload || typeof payload !== 'object') return;
  const record = payload as Record<string, unknown>;
  if (record.sseSupported === false || record.engine === 'hostinger-php-mysql') {
    setSseSupported(false);
  } else if (record.sseSupported === true) {
    setSseSupported(true);
  }
}

