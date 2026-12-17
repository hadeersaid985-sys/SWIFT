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
 * Forcing long-polling in browsers prevents WebChannel streaming stalls behind proxies,
 * VPNs, antivirus HTTPS scanners, and embedded iframes that cause 10s backend timeouts.
 */
export function getFirestoreInitSettings(isBrowser: boolean): {
  experimentalForceLongPolling?: boolean;
  experimentalLongPollingOptions?: { timeoutSeconds: number };
  ignoreUndefinedProperties: boolean;
} {
  if (!isBrowser) {
    return {
      ignoreUndefinedProperties: true,
    };
  }
  return {
    experimentalForceLongPolling: true,
    experimentalLongPollingOptions: {
      timeoutSeconds: 20,
    },
    ignoreUndefinedProperties: true,
  };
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
