import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OperationType,
  isOfflineOrTransientFirestoreError,
  isPermissionDeniedError,
  isQuotaExceededFirestoreError,
  buildFirestoreErrorInfo,
  getFirestoreInitSettings,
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

test('getFirestoreInitSettings enables long-polling in browser and omits it in Node', () => {
  const browserSettings = getFirestoreInitSettings(true);
  assert.equal(browserSettings.experimentalForceLongPolling, true);
  assert.equal(browserSettings.experimentalLongPollingOptions?.timeoutSeconds, 20);
  assert.equal(browserSettings.ignoreUndefinedProperties, true);

  const nodeSettings = getFirestoreInitSettings(false);
  assert.equal('experimentalForceLongPolling' in nodeSettings, false);
  assert.equal(nodeSettings.ignoreUndefinedProperties, true);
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
