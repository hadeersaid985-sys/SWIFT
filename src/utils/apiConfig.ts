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

export function getApiBaseUrl(): string {
  try {
    const envVal = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env
      ?.VITE_API_BASE_URL;
    return normalizeApiBaseUrl(envVal);
  } catch {
    return '';
  }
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
