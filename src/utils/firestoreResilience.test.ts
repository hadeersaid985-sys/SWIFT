import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OperationType,
  isOfflineOrTransientFirestoreError,
  isPermissionDeniedError,
  isQuotaExceededFirestoreError,
  buildFirestoreErrorInfo,
  getFirestoreInitSettings,
  getFirestoreCircuitState,
  getQuotaCooldownMs,
  isFirestoreCircuitOpen,
  tripFirestoreCircuit,
  clearFirestoreCircuit,
  hasSeedSentinel,
  markSeedSentinel,
} from './firestoreResilience';

test('isOfflineOrTransientFirestoreError recognizes 10s backend timeout and offline errors', () => {
  assert.equal(
    isOfflineOrTransientFirestoreError(
      new Error(
        "Could not reach Cloud Firestore backend. Backend didn't respond within 10 seconds."
      )
    ),
    true
  );
  assert.equal(
    isOfflineOrTransientFirestoreError(
      new Error('Failed to get document because the client is offline.')
    ),
    true
  );
  assert.equal(
    isOfflineOrTransientFirestoreError({ code: 'unavailable', message: 'Network unavailable' }),
    true
  );
  assert.equal(
    isOfflineOrTransientFirestoreError({ code: 'permission-denied', message: 'Missing or insufficient permissions' }),
    false
  );
});

test('isPermissionDeniedError distinguishes permission denials from offline errors', () => {
  assert.equal(
    isPermissionDeniedError({ code: 'permission-denied', message: 'Missing or insufficient permissions.' }),
    true
  );
  assert.equal(
    isPermissionDeniedError(new Error('Missing or insufficient permissions')),
    true
  );
  assert.equal(
    isPermissionDeniedError(new Error('the client is offline')),
    false
  );
});

test('buildFirestoreErrorInfo produces complete structured diagnostic payload', () => {
  const info = buildFirestoreErrorInfo(
    new Error('Missing or insufficient permissions'),
    OperationType.LIST,
    'tasks',
    { userId: 'uid-1', email: 'admin@swiftmynd.com', emailVerified: true }
  );
  assert.equal(info.operationType, OperationType.LIST);
  assert.equal(info.path, 'tasks');
  assert.equal(info.error, 'Missing or insufficient permissions');
  assert.equal(info.authInfo.userId, 'uid-1');
  assert.equal(info.authInfo.email, 'admin@swiftmynd.com');
  assert.deepEqual(info.authInfo.providerInfo, []);
});

test('getFirestoreInitSettings enables auto-detect long-polling in browser and omits it in Node', () => {
  const browserSettings = getFirestoreInitSettings(true);
  assert.equal(browserSettings.experimentalAutoDetectLongPolling, true);
  assert.equal(browserSettings.experimentalLongPollingOptions?.timeoutSeconds, 15);
  assert.equal(browserSettings.ignoreUndefinedProperties, true);

  const nodeSettings = getFirestoreInitSettings(false);
  assert.equal('experimentalAutoDetectLongPolling' in nodeSettings, false);
  assert.equal(nodeSettings.ignoreUndefinedProperties, true);
});

test('Firestore circuit breaker opens on quota/offline trips and expires cleanly', () => {
  const store = new Map<string, string>();
  const fakeStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };

  const now = 1_000_000;
  assert.equal(isFirestoreCircuitOpen(fakeStorage, now), false);

  const quotaState = tripFirestoreCircuit('quota', fakeStorage, now);
  assert.equal(quotaState.reason, 'quota');
  assert.equal(isFirestoreCircuitOpen(fakeStorage, now + 60_000), true);
  assert.equal(getFirestoreCircuitState(fakeStorage, now + 60_000)?.reason, 'quota');
  // Auto-closes after cooldown elapses
  assert.equal(isFirestoreCircuitOpen(fakeStorage, quotaState.until + 1), false);

  tripFirestoreCircuit('offline', fakeStorage, now);
  assert.equal(getFirestoreCircuitState(fakeStorage, now + 1000)?.reason, 'offline');
  clearFirestoreCircuit(fakeStorage);
  assert.equal(isFirestoreCircuitOpen(fakeStorage, now + 1000), false);
});

test('seed sentinel helpers persist and read completion flags safely', () => {
  const store = new Map<string, string>();
  const fakeStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };

  assert.equal(hasSeedSentinel('seed_team', fakeStorage), false);
  markSeedSentinel('seed_team', fakeStorage);
  assert.equal(hasSeedSentinel('seed_team', fakeStorage), true);
  assert.equal(hasSeedSentinel('seed_team', null), false);
});

test('isQuotaExceededFirestoreError detects resource-exhausted and quota messages', () => {
  assert.equal(
    isQuotaExceededFirestoreError({ code: 'resource-exhausted', message: 'Quota limit exceeded' }),
    true
  );
  assert.equal(
    isQuotaExceededFirestoreError(new Error('Free daily read units per project Quota exceeded')),
    true
  );
  assert.equal(
    isQuotaExceededFirestoreError({ code: 'permission-denied', message: 'Denied' }),
    false
  );
});

test('getQuotaCooldownMs stays paused until next Pacific midnight instead of 10 minutes', () => {
  // 2026-12-23T00:49:00-08:00 (49 minutes past Pacific midnight, PST = UTC-8)
  const shortlyAfterMidnight = Date.parse('2026-12-23T08:49:00Z');
  const cooldownAfterMidnight = getQuotaCooldownMs(shortlyAfterMidnight);
  const expectedAfterMidnightMs = (23 * 60 + 13) * 60 * 1000; // 23h 11m + 2m buffer
  assert.equal(cooldownAfterMidnight, expectedAfterMidnightMs);

  // 2026-12-23T23:55:00-08:00 (5 minutes before Pacific midnight -> clamped to 15m min)
  const rightBeforeMidnight = Date.parse('2026-12-24T07:55:00Z');
  const cooldownBeforeMidnight = getQuotaCooldownMs(rightBeforeMidnight);
  assert.equal(cooldownBeforeMidnight, 15 * 60 * 1000);
});
