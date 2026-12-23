export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreAuthSnapshot {
  userId?: string | null;
  email?: string | null;
  emailVerified?: boolean | null;
  isAnonymous?: boolean | null;
  tenantId?: string | null;
  providerInfo?: {
    providerId?: string | null;
    email?: string | null;
  }[];
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: FirestoreAuthSnapshot;
}

/**
 * Determines whether a Firestore error is caused by transient network/offline conditions
 * rather than a permissions or schema violation.
 */
export function isOfflineOrTransientFirestoreError(error: unknown): boolean {
  if (!error) return false;
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '').toLowerCase()
      : '';
  const message =
    error instanceof Error
      ? error.message.toLowerCase()
      : String(error).toLowerCase();

  if (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'cancelled' ||
    code === 'aborted' ||
    code === 'failed-precondition'
  ) {
    return true;
  }

  return (
    message.includes('client is offline') ||
    message.includes('could not reach cloud firestore backend') ||
    message.includes('backend didn\'t respond') ||
    message.includes('network error') ||
    message.includes('failed to fetch') ||
    message.includes('transport errored') ||
    message.includes('unavailable')
  );
}

/**
 * Determines whether a Firestore error is caused by project quota exhaustion
 * so callers can degrade gracefully to server/local sync without console error noise.
 */
export function isQuotaExceededFirestoreError(error: unknown): boolean {
  if (!error) return false;
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '').toLowerCase()
      : '';
  const message =
    error instanceof Error
      ? error.message.toLowerCase()
      : String(error).toLowerCase();

  return (
    code === 'resource-exhausted' ||
    message.includes('quota limit exceeded') ||
    message.includes('quota exceeded')
  );
}

/**
 * Determines whether a Firestore error is a security-rule permission denial.
 */
export function isPermissionDeniedError(error: unknown): boolean {
  if (!error) return false;
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '').toLowerCase()
      : '';
  const message =
    error instanceof Error
      ? error.message.toLowerCase()
      : String(error).toLowerCase();

  return (
    code === 'permission-denied' ||
    message.includes('missing or insufficient permissions') ||
    message.includes('permission_denied')
  );
}

/**
 * Builds the structured FirestoreErrorInfo payload for diagnostics.
 */
export function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  authInfo: FirestoreAuthSnapshot = {}
): FirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: authInfo.userId ?? null,
      email: authInfo.email ?? null,
      emailVerified: authInfo.emailVerified ?? null,
      isAnonymous: authInfo.isAnonymous ?? null,
      tenantId: authInfo.tenantId ?? null,
      providerInfo: authInfo.providerInfo ?? [],
    },
  };
}

/**
 * Returns optimal Firestore transport settings for browser vs server environments.
 * Auto-detecting long-polling lets healthy WebChannel streams succeed first and
 * falls back cleanly behind proxies, VPNs, or embedded iframes without forcing
 * every request through stalled long-poll connections.
 */
export function getFirestoreInitSettings(isBrowser: boolean): {
  experimentalAutoDetectLongPolling?: boolean;
  experimentalLongPollingOptions?: { timeoutSeconds: number };
  ignoreUndefinedProperties: boolean;
} {
  if (!isBrowser) {
    return {
      ignoreUndefinedProperties: true,
    };
  }
  return {
    experimentalAutoDetectLongPolling: true,
    experimentalLongPollingOptions: {
      timeoutSeconds: 15,
    },
    ignoreUndefinedProperties: true,
  };
}

export const FIRESTORE_CIRCUIT_STORAGE_KEY = 'swiftmynd_fs_circuit_state_v2';
export const FIRESTORE_QUOTA_COOLDOWN_MS = 6 * 60 * 60 * 1000;
export const FIRESTORE_OFFLINE_COOLDOWN_MS = 5 * 60 * 1000;
const MIN_QUOTA_COOLDOWN_MS = 15 * 60 * 1000;
const MAX_QUOTA_COOLDOWN_MS = 24 * 60 * 60 * 1000 + 2 * 60 * 1000;

export type FirestoreCircuitReason = 'quota' | 'offline';

export interface FirestoreCircuitState {
  reason: FirestoreCircuitReason;
  until: number;
}

/**
 * Computes the cooldown duration until the next midnight Pacific (when Firestore
 * daily free-tier quotas reset), clamped safely across DST transitions.
 */
export function getQuotaCooldownMs(now: number = Date.now()): number {
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(new Date(now));
    const hourRaw = Number(parts.find(p => p.type === 'hour')?.value ?? 'NaN');
    const minute = Number(parts.find(p => p.type === 'minute')?.value ?? 'NaN');
    const second = Number(parts.find(p => p.type === 'second')?.value ?? 'NaN');
    if (Number.isFinite(hourRaw) && Number.isFinite(minute) && Number.isFinite(second)) {
      const hour = hourRaw % 24;
      const elapsedMs = (hour * 3600 + minute * 60 + second) * 1000;
      const remainingMs = 24 * 60 * 60 * 1000 - elapsedMs + 2 * 60 * 1000;
      return Math.min(MAX_QUOTA_COOLDOWN_MS, Math.max(MIN_QUOTA_COOLDOWN_MS, remainingMs));
    }
  } catch {
    // Fallback when Intl timezone formatting is unavailable
  }
  return FIRESTORE_QUOTA_COOLDOWN_MS;
}

/**
 * Reads the persisted Firestore circuit breaker state if still active.
 */
export function getFirestoreCircuitState(
  storage?: Pick<Storage, 'getItem' | 'removeItem'> | null,
  now: number = Date.now()
): FirestoreCircuitState | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(FIRESTORE_CIRCUIT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FirestoreCircuitState>;
    if (
      (parsed.reason === 'quota' || parsed.reason === 'offline') &&
      typeof parsed.until === 'number' &&
      parsed.until > now
    ) {
      return { reason: parsed.reason, until: parsed.until };
    }
    storage.removeItem?.(FIRESTORE_CIRCUIT_STORAGE_KEY);
    return null;
  } catch {
    return null;
  }
}

/**
 * Returns true when Firestore should stay paused to avoid repeated 10s backend
 * timeout errors or hammering a quota-exhausted database.
 */
export function isFirestoreCircuitOpen(
  storage?: Pick<Storage, 'getItem' | 'removeItem'> | null,
  now: number = Date.now()
): boolean {
  return getFirestoreCircuitState(storage, now) !== null;
}

/**
 * Trips the Firestore circuit breaker for a bounded cooldown window.
 */
export function tripFirestoreCircuit(
  reason: FirestoreCircuitReason,
  storage?: Pick<Storage, 'setItem'> | null,
  now: number = Date.now()
): FirestoreCircuitState {
  const cooldownMs =
    reason === 'quota' ? getQuotaCooldownMs(now) : FIRESTORE_OFFLINE_COOLDOWN_MS;
  const state: FirestoreCircuitState = {
    reason,
    until: now + cooldownMs,
  };
  if (storage) {
    try {
      storage.setItem(FIRESTORE_CIRCUIT_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }
  return state;
}

/**
 * Clears the Firestore circuit breaker so subsequent operations reconnect cleanly.
 */
export function clearFirestoreCircuit(
  storage?: Pick<Storage, 'removeItem'> | null
): void {
  if (!storage) return;
  try {
    storage.removeItem(FIRESTORE_CIRCUIT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Checks whether an initial one-time seed sentinel has already been recorded.
 */
export function hasSeedSentinel(
  key: string,
  storage?: Pick<Storage, 'getItem'> | null
): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(key) === '1';
  } catch {
    return false;
  }
}

/**
 * Marks a one-time seed sentinel as completed so subsequent page loads skip redundant full scans.
 */
export function markSeedSentinel(
  key: string,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  if (!storage) return;
  try {
    storage.setItem(key, '1');
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}
