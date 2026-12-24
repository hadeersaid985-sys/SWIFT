import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  Firestore,
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  limit,
  getDocs,
  writeBatch,
  getDocFromServer,
  disableNetwork,
  enableNetwork,
  deleteField
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { Task, AppNotification, ClientRenewal, ChatMessage, ChatChannel, TeamMember, AttendanceRecord, Meeting, Lead, SeoExcelSheetTemplate, SeoDailySheetEntry } from './types/crm';
import {
  OperationType,
  FirestoreCircuitReason,
  buildFirestoreErrorInfo,
  clearFirestoreCircuit,
  getFirestoreCircuitState,
  getFirestoreInitSettings,
  hasSeedSentinel,
  isFirestoreCircuitOpen,
  isOfflineOrTransientFirestoreError,
  isPermissionDeniedError,
  isQuotaExceededFirestoreError,
  markSeedSentinel,
  tripFirestoreCircuit
} from './utils/firestoreResilience';
import { isDemoTaskId, sanitizeTaskIntegrity } from './utils/taskCompletionIntegrity';
import { isExternalApiConfigured } from './utils/apiConfig';

// Initialize Firebase App
const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// Initialize Firestore with custom database ID and resilient long-polling transport in browsers
// to prevent WebChannel streaming stalls behind proxies, VPNs, firewalls, or embedded iframes.
function createResilientFirestore(): Firestore {
  const isBrowser = typeof window !== 'undefined';
  try {
    return initializeFirestore(
      app,
      getFirestoreInitSettings(isBrowser),
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createResilientFirestore();
export const auth = getAuth(app);

const safeLocalStorage = typeof window !== 'undefined' ? window.localStorage : null;

const FIRESTORE_CONSOLE_UPGRADE_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;
const CONNECTION_CHECK_TIMEOUT_MS = 6000;

export type ServerSyncMode = 'unknown' | 'active' | 'fallback';

let serverSyncMode: ServerSyncMode = 'unknown';
const serverSyncModeListeners = new Set<(mode: ServerSyncMode) => void>();
let isFirestorePaused = false;
let onlineListenerRegistered = false;
let loggedQuotaNotice = false;
let loggedOfflineNotice = false;
let loggedServerSyncNotice = false;
const activeSnapshotUnsubscribers = new Set<() => void>();
let connectionReadyPromise: Promise<boolean> = Promise.resolve(false);

function notifyServerSyncModeListeners(): void {
  serverSyncModeListeners.forEach(listener => {
    try {
      listener(serverSyncMode);
    } catch {}
  });
}

export function getServerSyncMode(): ServerSyncMode {
  return serverSyncMode;
}

export function subscribeServerSyncMode(listener: (mode: ServerSyncMode) => void): () => void {
  serverSyncModeListeners.add(listener);
  return () => {
    serverSyncModeListeners.delete(listener);
  };
}

/**
 * Coordinates Firestore fallback with the primary Express + SSE server sync.
 * - When the Node server API is reachable (`active === true`), Firestore is kept
 *   completely paused so zero daily read/write/update quota units are consumed.
 * - Only when the server API is unavailable (`active === false`, e.g., static host)
 *   does Firestore fallback initialize (still honoring localStorage quota cooldown).
 */
export function setServerSyncActive(active: boolean): void {
  // When connected to an external Hostinger MySQL API backend, never fall back to Firebase Firestore
  const forceHostBackend = isExternalApiConfigured();
  const nextMode: ServerSyncMode = active || forceHostBackend ? 'active' : 'fallback';
  if (serverSyncMode === nextMode) return;
  serverSyncMode = nextMode;

  if (nextMode === 'active') {
    teardownActiveSnapshots();
    if (!isFirestorePaused) {
      isFirestorePaused = true;
      void disableNetwork(db).catch(() => {});
    }
    if (!loggedServerSyncNotice) {
      loggedServerSyncNotice = true;
      console.info(
        forceHostBackend
          ? '[Sync] Hostinger API mode active; Firebase Firestore is disabled.'
          : '[Sync] Live server API + SSE active; Firestore kept idle to preserve daily quota.'
      );
    }
    connectionReadyPromise = Promise.resolve(false);
  } else {
    if (!isFirestoreCircuitOpen(safeLocalStorage)) {
      isFirestorePaused = false;
      void enableNetwork(db).catch(() => {});
      connectionReadyPromise = testConnection();
    } else {
      isFirestorePaused = true;
      void disableNetwork(db).catch(() => {});
      connectionReadyPromise = Promise.resolve(false);
    }
  }

  notifyServerSyncModeListeners();
}

function teardownActiveSnapshots(): void {
  activeSnapshotUnsubscribers.forEach(unsub => {
    try {
      unsub();
    } catch {}
  });
  activeSnapshotUnsubscribers.clear();
}

function pauseFirestoreNetwork(reason: FirestoreCircuitReason, detail?: string): void {
  tripFirestoreCircuit(reason, safeLocalStorage);
  teardownActiveSnapshots();

  if (!isFirestorePaused) {
    isFirestorePaused = true;
    void disableNetwork(db).catch(() => {});
  }

  if (reason === 'quota' && !loggedQuotaNotice) {
    loggedQuotaNotice = true;
    console.warn(
      `[Firebase] Daily Firestore free-tier quota exceeded; switching cleanly to local & server sync fallback. Quota resets at midnight Pacific. Upgrade or inspect: ${FIRESTORE_CONSOLE_UPGRADE_URL}`
    );
  } else if (reason === 'offline' && !loggedOfflineNotice) {
    loggedOfflineNotice = true;
    console.warn(
      `[Firebase] Cloud Firestore backend currently unreachable; switching cleanly to local & server sync fallback.${detail ? ` (${detail})` : ''}`
    );
  }

  if (reason === 'offline' && !onlineListenerRegistered && typeof window !== 'undefined') {
    onlineListenerRegistered = true;
    window.addEventListener('online', () => {
      if (serverSyncMode !== 'fallback') return;
      const state = getFirestoreCircuitState(safeLocalStorage);
      if (state?.reason === 'quota') return;
      clearFirestoreCircuit(safeLocalStorage);
      isFirestorePaused = false;
      loggedOfflineNotice = false;
      void enableNetwork(db).catch(() => {});
      connectionReadyPromise = testConnection();
    });
  }
}

function canUseFirestoreNow(): boolean {
  if (isExternalApiConfigured()) return false;
  if (serverSyncMode !== 'fallback') return false;
  if (isFirestorePaused) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  if (isFirestoreCircuitOpen(safeLocalStorage)) {
    const state = getFirestoreCircuitState(safeLocalStorage);
    if (!isFirestorePaused) {
      isFirestorePaused = true;
      void disableNetwork(db).catch(() => {});
    }
    if (state?.reason === 'quota' && !loggedQuotaNotice) {
      loggedQuotaNotice = true;
      console.warn(
        `[Firebase] Firestore paused until next Pacific midnight reset (quota cooldown active); using local & server sync fallback. ${FIRESTORE_CONSOLE_UPGRADE_URL}`
      );
    }
    return false;
  }
  return true;
}

function subscribeWhenReady(attach: () => () => void): () => void {
  let cancelled = false;
  let innerUnsub: (() => void) | null = null;

  const cleanup = () => {
    cancelled = true;
    if (innerUnsub) {
      activeSnapshotUnsubscribers.delete(innerUnsub);
      try {
        innerUnsub();
      } catch {}
      innerUnsub = null;
    }
  };

  if (!canUseFirestoreNow()) {
    return cleanup;
  }

  void connectionReadyPromise.then(ready => {
    if (cancelled || !ready || !canUseFirestoreNow()) return;
    try {
      const unsub = attach();
      if (cancelled) {
        unsub();
        return;
      }
      innerUnsub = unsub;
      activeSnapshotUnsubscribers.add(unsub);
    } catch {}
  });

  return cleanup;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): void {
  if (isQuotaExceededFirestoreError(error)) {
    pauseFirestoreNetwork('quota');
    return;
  }

  if (isOfflineOrTransientFirestoreError(error)) {
    pauseFirestoreNetwork('offline', `${operationType} on ${path ?? 'root'}`);
    return;
  }

  const errInfo = buildFirestoreErrorInfo(error, operationType, path, {
    userId: auth.currentUser?.uid,
    email: auth.currentUser?.email,
    emailVerified: auth.currentUser?.emailVerified,
    isAnonymous: auth.currentUser?.isAnonymous,
    tenantId: auth.currentUser?.tenantId,
    providerInfo: auth.currentUser?.providerData?.map(provider => ({
      providerId: provider.providerId,
      email: provider.email,
    })) || [],
  });

  console.error('Firestore Error: ', JSON.stringify(errInfo));
  if (isPermissionDeniedError(error)) {
    throw new Error(JSON.stringify(errInfo));
  }
}

// Validate Connection to Firestore lazily (only when server sync API is unavailable)
// so quota/offline states immediately pause the SDK instead of triggering 10s timeouts.
async function testConnection(): Promise<boolean> {
  if (!canUseFirestoreNow()) {
    return false;
  }

  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<'timeout'>(resolve => {
    timeoutId = setTimeout(() => resolve('timeout'), CONNECTION_CHECK_TIMEOUT_MS);
  });

  try {
    const result = await Promise.race([
      getDocFromServer(doc(db, 'test', 'connection')).then(() => 'ok' as const),
      timeoutPromise
    ]);
    if (timeoutId) clearTimeout(timeoutId);
    if (result === 'timeout') {
      pauseFirestoreNetwork('offline', 'boot check timed out');
      return false;
    }
    clearFirestoreCircuit(safeLocalStorage);
    return true;
  } catch (error) {
    if (timeoutId) clearTimeout(timeoutId);
    if (isQuotaExceededFirestoreError(error)) {
      pauseFirestoreNetwork('quota');
      return false;
    }
    if (isOfflineOrTransientFirestoreError(error)) {
      pauseFirestoreNetwork('offline', 'boot check failed');
      return false;
    }
    return true;
  }
}

// Collection references
const TASKS_COLLECTION = 'tasks';
const DELETED_TASKS_COLLECTION = 'deletedTasks';
const NOTIFICATIONS_COLLECTION = 'notifications';
const CLIENT_RENEWALS_COLLECTION = 'clientRenewals';
const DEFAULT_COLLECTION_LIMIT = 200;
const SMALL_COLLECTION_LIMIT = 60;
const CHAT_MESSAGES_LIMIT = 120;
const ATTENDANCE_LIMIT = 150;
const TASKS_LIMIT = 500;
const DELETED_ITEMS_LIMIT = 150;
const NOTIFICATIONS_LIMIT = 50;
const TEAM_LIMIT = 50;

/**
 * Save / Update a task in Firestore in real-time
 */
export async function saveTaskToFirestore(task: Task): Promise<void> {
  if (!task || !task.id || isDemoTaskId(task.id) || !canUseFirestoreNow()) return;
  try {
    const taskRef = doc(db, TASKS_COLLECTION, task.id);
    const cleanPayload: any = { ...sanitizeTaskIntegrity(task) };
    const isCompleted = cleanPayload.status === 'completed' || Boolean(cleanPayload.completedAt);
    if (isCompleted) {
      cleanPayload.isTimerRunning = false;
      cleanPayload.isTimerPaused = false;
      cleanPayload.timerAccumulatedMs = 0;
      cleanPayload.timerStartedAt = deleteField();
      cleanPayload.timerLastResumedAt = deleteField();
    }
    // Remove undefined values to avoid Firestore errors
    Object.keys(cleanPayload).forEach(key => {
      if (cleanPayload[key] === undefined) {
        delete cleanPayload[key];
      }
    });
    cleanPayload.updatedAt = new Date().toISOString();
    await setDoc(taskRef, cleanPayload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${TASKS_COLLECTION}/${task.id}`);
  }
}

/**
 * Delete a task in Firestore and move to deletedTasks
 */
export async function deleteTaskFromFirestore(taskId: string, taskData?: Task): Promise<void> {
  if (!taskId || !canUseFirestoreNow()) return;
  try {
    const taskRef = doc(db, TASKS_COLLECTION, taskId);
    await deleteDoc(taskRef);

    if (taskData) {
      const delRef = doc(db, DELETED_TASKS_COLLECTION, taskId);
      const cleanPayload: any = {
        ...taskData,
        completedAt: taskData.completedAt || new Date().toISOString(),
        deletedAt: new Date().toISOString()
      };
      Object.keys(cleanPayload).forEach(key => {
        if (cleanPayload[key] === undefined) {
          delete cleanPayload[key];
        }
      });
      await setDoc(delRef, cleanPayload, { merge: true });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${TASKS_COLLECTION}/${taskId}`);
  }
}

/**
 * Bulk delete tasks
 */
export async function bulkDeleteTasksFromFirestore(taskIds: string[], tasksList: Task[]): Promise<void> {
  if (!Array.isArray(taskIds) || taskIds.length === 0 || !canUseFirestoreNow()) return;
  try {
    const batch = writeBatch(db);
    taskIds.forEach(id => {
      const tRef = doc(db, TASKS_COLLECTION, id);
      batch.delete(tRef);
      const existing = tasksList.find(t => t.id === id);
      if (existing) {
        const dRef = doc(db, DELETED_TASKS_COLLECTION, id);
        batch.set(dRef, { ...existing, deletedAt: new Date().toISOString() }, { merge: true });
      }
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, TASKS_COLLECTION);
  }
}

/**
 * Restore a task from trash
 */
export async function restoreTaskInFirestore(taskId: string, taskData: Task): Promise<void> {
  if (!taskId || !canUseFirestoreNow()) return;
  try {
    const delRef = doc(db, DELETED_TASKS_COLLECTION, taskId);
    await deleteDoc(delRef);

    const taskRef = doc(db, TASKS_COLLECTION, taskId);
    await setDoc(taskRef, { ...taskData, updatedAt: new Date().toISOString() }, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${TASKS_COLLECTION}/${taskId}`);
  }
}

/**
 * Real-time listener for tasks across all devices
 */
export function onTasksSnapshot(onUpdate: (tasks: Task[]) => void, onError?: (err: any) => void) {
  return subscribeWhenReady(() => {
    const q = query(collection(db, TASKS_COLLECTION), limit(TASKS_LIMIT));
    return onSnapshot(
      q,
      snapshot => {
        const tasks: Task[] = [];
        snapshot.forEach(docSnap => {
          const data = docSnap.data() as Task;
          if (data && data.id && !isDemoTaskId(data.id)) {
            tasks.push(sanitizeTaskIntegrity(data));
          }
        });
        onUpdate(tasks);
      },
      err => {
        handleFirestoreError(err, OperationType.LIST, TASKS_COLLECTION);
        if (onError) onError(err);
      }
    );
  });
}

/**
 * Real-time listener for deleted tasks
 */
export function onDeletedTasksSnapshot(onUpdate: (tasks: Task[]) => void) {
  return subscribeWhenReady(() => {
    const q = query(collection(db, DELETED_TASKS_COLLECTION), limit(DELETED_ITEMS_LIMIT));
    return onSnapshot(
      q,
      snapshot => {
        const delTasks: Task[] = [];
        snapshot.forEach(docSnap => {
          delTasks.push(docSnap.data() as Task);
        });
        onUpdate(delTasks);
      },
      err => {
        handleFirestoreError(err, OperationType.LIST, DELETED_TASKS_COLLECTION);
      }
    );
  });
}

/**
 * Save notification to Firestore
 */
export async function saveNotificationToFirestore(notification: AppNotification): Promise<void> {
  if (!notification || !notification.id || !canUseFirestoreNow()) return;
  try {
    const notifRef = doc(db, NOTIFICATIONS_COLLECTION, notification.id);
    const cleanPayload: any = { ...notification };
    Object.keys(cleanPayload).forEach(key => {
      if (cleanPayload[key] === undefined) delete cleanPayload[key];
    });
    await setDoc(notifRef, cleanPayload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${NOTIFICATIONS_COLLECTION}/${notification.id}`);
  }
}

/**
 * Real-time listener for notifications
 */
export function onNotificationsSnapshot(onUpdate: (notifications: AppNotification[]) => void) {
  return subscribeWhenReady(() => {
    const q = query(collection(db, NOTIFICATIONS_COLLECTION), limit(NOTIFICATIONS_LIMIT));
    return onSnapshot(
      q,
      snapshot => {
        const notifs: AppNotification[] = [];
        snapshot.forEach(docSnap => {
          notifs.push(docSnap.data() as AppNotification);
        });
        onUpdate(notifs);
      },
      err => handleFirestoreError(err, OperationType.LIST, NOTIFICATIONS_COLLECTION)
    );
  });
}

/**
 * Seed initial tasks to Firestore if collection is empty
 */
export async function seedInitialTasksIfEmpty(initialTasks: Task[]): Promise<void> {
  const sentinelKey = 'swiftmynd_fs_seeded_tasks_v1';
  if (hasSeedSentinel(sentinelKey, safeLocalStorage) || !canUseFirestoreNow()) return;
  if (!(await connectionReadyPromise) || !canUseFirestoreNow()) return;
  try {
    const colRef = collection(db, TASKS_COLLECTION);
    const snap = await getDocs(query(colRef, limit(1)));
    if (snap.empty && Array.isArray(initialTasks) && initialTasks.length > 0) {
      const batch = writeBatch(db);
      initialTasks.slice(0, 400).forEach(task => {
        const tRef = doc(db, TASKS_COLLECTION, task.id);
        const clean: any = { ...task };
        Object.keys(clean).forEach(k => {
          if (clean[k] === undefined) delete clean[k];
        });
        batch.set(tRef, clean);
      });
      await batch.commit();
    }
    markSeedSentinel(sentinelKey, safeLocalStorage);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, TASKS_COLLECTION);
  }
}

/**
 * Save / Update a ClientRenewal in Firestore in real-time
 */
export async function saveClientRenewalToFirestore(renewal: ClientRenewal): Promise<void> {
  if (!renewal || !renewal.id || !canUseFirestoreNow()) return;
  try {
    const renRef = doc(db, CLIENT_RENEWALS_COLLECTION, renewal.id);
    const cleanPayload: any = { ...renewal };
    Object.keys(cleanPayload).forEach(key => {
      if (cleanPayload[key] === undefined) {
        delete cleanPayload[key];
      }
    });
    cleanPayload.updatedAt = new Date().toISOString();
    await setDoc(renRef, cleanPayload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${CLIENT_RENEWALS_COLLECTION}/${renewal.id}`);
  }
}

/**
 * Delete a ClientRenewal in Firestore
 */
export async function deleteClientRenewalFromFirestore(renewalId: string): Promise<void> {
  if (!renewalId || !canUseFirestoreNow()) return;
  try {
    const renRef = doc(db, CLIENT_RENEWALS_COLLECTION, renewalId);
    await deleteDoc(renRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${CLIENT_RENEWALS_COLLECTION}/${renewalId}`);
  }
}

/**
 * Real-time listener for ClientRenewals across all devices
 */
export function onClientRenewalsSnapshot(onUpdate: (renewals: ClientRenewal[]) => void) {
  return subscribeWhenReady(() => {
    const q = query(collection(db, CLIENT_RENEWALS_COLLECTION), limit(DEFAULT_COLLECTION_LIMIT));
    return onSnapshot(
      q,
      snapshot => {
        const list: ClientRenewal[] = [];
        snapshot.forEach(docSnap => {
          list.push(docSnap.data() as ClientRenewal);
        });
        if (list.length > 0) {
          onUpdate(list);
        }
      },
      err => handleFirestoreError(err, OperationType.LIST, CLIENT_RENEWALS_COLLECTION)
    );
  });
}

const CHAT_MESSAGES_COLLECTION = 'teamChatMessages';

/**
 * Save / Send a chat message to Firestore in real-time
 */
export async function saveChatMessageToFirestore(msg: ChatMessage): Promise<void> {
  if (!msg || !msg.id || !canUseFirestoreNow()) return;
  try {
    const msgRef = doc(db, CHAT_MESSAGES_COLLECTION, msg.id);
    const cleanPayload: any = { ...msg };
    Object.keys(cleanPayload).forEach(key => {
      if (cleanPayload[key] === undefined) {
        delete cleanPayload[key];
      }
    });
    cleanPayload.updatedAt = new Date().toISOString();
    await setDoc(msgRef, cleanPayload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${CHAT_MESSAGES_COLLECTION}/${msg.id}`);
  }
}

/**
 * Delete a chat message in Firestore
 */
export async function deleteChatMessageFromFirestore(msgId: string): Promise<void> {
  if (!msgId || !canUseFirestoreNow()) return;
  try {
    const msgRef = doc(db, CHAT_MESSAGES_COLLECTION, msgId);
    await deleteDoc(msgRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${CHAT_MESSAGES_COLLECTION}/${msgId}`);
  }
}

/**
 * Real-time listener for Chat Messages across all team members & devices
 */
export function onChatMessagesSnapshot(onUpdate: (messages: ChatMessage[]) => void) {
  return subscribeWhenReady(() => {
    const q = query(collection(db, CHAT_MESSAGES_COLLECTION), orderBy('timestamp', 'desc'), limit(CHAT_MESSAGES_LIMIT));
    return onSnapshot(
      q,
      snapshot => {
        const list: ChatMessage[] = [];
        snapshot.forEach(docSnap => {
          list.push(docSnap.data() as ChatMessage);
        });
        // Sort chronologically
        list.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
        onUpdate(list);
      },
      err => handleFirestoreError(err, OperationType.LIST, CHAT_MESSAGES_COLLECTION)
    );
  });
}

/**
 * Seed initial chat messages if Firestore collection is empty
 */
export async function seedInitialChatMessagesIfEmpty(initialMsgs: ChatMessage[]): Promise<void> {
  const sentinelKey = 'swiftmynd_fs_seeded_chat_v1';
  if (hasSeedSentinel(sentinelKey, safeLocalStorage) || !canUseFirestoreNow()) return;
  if (!(await connectionReadyPromise) || !canUseFirestoreNow()) return;
  try {
    if (!initialMsgs || initialMsgs.length === 0) return;
    const q = query(collection(db, CHAT_MESSAGES_COLLECTION), limit(1));
    const snap = await getDocs(q);
    if (snap.empty) {
      const batch = writeBatch(db);
      initialMsgs.forEach(m => {
        const mRef = doc(db, CHAT_MESSAGES_COLLECTION, m.id);
        const clean: any = { ...m };
        Object.keys(clean).forEach(k => {
          if (clean[k] === undefined) delete clean[k];
        });
        batch.set(mRef, clean);
      });
      await batch.commit();
    }
    markSeedSentinel(sentinelKey, safeLocalStorage);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, CHAT_MESSAGES_COLLECTION);
  }
}

/**
 * Purge any demo chat messages (pre-seeded placeholders) from Firestore
 */
export async function purgeDemoChatMessagesFromFirestore(): Promise<void> {
  const sentinelKey = 'swiftmynd_fs_purged_demo_chat_v1';
  if (hasSeedSentinel(sentinelKey, safeLocalStorage) || !canUseFirestoreNow()) return;
  if (!(await connectionReadyPromise) || !canUseFirestoreNow()) return;
  try {
    const q = query(collection(db, CHAT_MESSAGES_COLLECTION), limit(DEFAULT_COLLECTION_LIMIT));
    const snap = await getDocs(q);
    if (!snap.empty) {
      const demoMsgIds = new Set([
        'msg-gen-1', 'msg-gen-2', 'msg-gen-3', 'msg-gen-4',
        'msg-sal-1', 'msg-sal-2',
        'msg-tech-1',
        'msg-ann-1',
        'dm-1', 'dm-2', 'dm-3', 'dm-4'
      ]);

      const batch = writeBatch(db);
      let count = 0;
      snap.forEach(docSnap => {
        const id = docSnap.id;
        const isDemo =
          demoMsgIds.has(id) ||
          id.startsWith('msg-gen-') ||
          id.startsWith('msg-sal-') ||
          id.startsWith('msg-tech-') ||
          id.startsWith('msg-ann-') ||
          (id.startsWith('dm-') && id.length <= 8);

        if (isDemo) {
          batch.delete(docSnap.ref);
          count++;
        }
      });
      if (count > 0) {
        await batch.commit();
      }
    }
    markSeedSentinel(sentinelKey, safeLocalStorage);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, CHAT_MESSAGES_COLLECTION);
  }
}

/**
 * Clear all chat messages from Firestore (for Admin chat reset)
 */
export async function clearAllChatMessagesFromFirestore(): Promise<void> {
  if (!canUseFirestoreNow()) return;
  try {
    const q = collection(db, CHAT_MESSAGES_COLLECTION);
    const snap = await getDocs(q);
    if (!snap.empty) {
      const batch = writeBatch(db);
      snap.forEach(docSnap => {
        batch.delete(docSnap.ref);
      });
      await batch.commit();
      console.log('[Firebase] Cleared all chat messages from Firestore.');
    }
  } catch (err) {
    console.warn('[Firebase] Clear all chat messages notice:', err);
  }
}

/**
 * Mark multiple chat messages as read in Firestore (readBy + readByDetails + status)
 */
export async function markChatMessagesReadInFirestore(
  messagesToUpdate: ChatMessage[],
  readerId: string,
  readAt: string
): Promise<void> {
  if (!readerId || !Array.isArray(messagesToUpdate) || messagesToUpdate.length === 0 || !canUseFirestoreNow()) return;
  try {
    const batch = writeBatch(db);
    messagesToUpdate.slice(0, 400).forEach(msg => {
      if (!msg?.id) return;
      const msgRef = doc(db, CHAT_MESSAGES_COLLECTION, msg.id);
      const nextReadBy = Array.isArray(msg.readBy)
        ? (msg.readBy.includes(readerId) ? msg.readBy : [...msg.readBy, readerId])
        : [msg.senderId, readerId].filter(Boolean);
      const nextDetails = { ...(msg.readByDetails || {}), [readerId]: readAt };
      batch.set(
        msgRef,
        {
          readBy: nextReadBy,
          readByDetails: nextDetails,
          status: 'read',
          readAt: msg.readAt || readAt,
          updatedAt: new Date().toISOString()
        },
        { merge: true }
      );
    });
    await batch.commit();
  } catch (error) {
    console.warn('[Firebase] Mark chat read notice:', error);
  }
}

const CHAT_CHANNELS_COLLECTION = 'teamChatChannels';

/**
 * Save / Update a chat channel, team group, or private self-chat channel in Firestore
 */
export async function saveChatChannelToFirestore(channel: ChatChannel): Promise<void> {
  if (!channel || !channel.id || !canUseFirestoreNow()) return;
  try {
    const chRef = doc(db, CHAT_CHANNELS_COLLECTION, channel.id);
    const cleanPayload: any = { ...channel };
    Object.keys(cleanPayload).forEach(key => {
      if (cleanPayload[key] === undefined) delete cleanPayload[key];
    });
    cleanPayload.updatedAt = new Date().toISOString();
    await setDoc(chRef, cleanPayload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${CHAT_CHANNELS_COLLECTION}/${channel.id}`);
  }
}

/**
 * Delete a chat channel or group from Firestore
 */
export async function deleteChatChannelFromFirestore(channelId: string): Promise<void> {
  if (!channelId || !canUseFirestoreNow()) return;
  try {
    const chRef = doc(db, CHAT_CHANNELS_COLLECTION, channelId);
    await deleteDoc(chRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${CHAT_CHANNELS_COLLECTION}/${channelId}`);
  }
}

/**
 * Real-time listener for chat channels / custom team groups / private self-chats
 */
export function onChatChannelsSnapshot(onUpdate: (channels: ChatChannel[]) => void) {
  return subscribeWhenReady(() => {
    const q = query(collection(db, CHAT_CHANNELS_COLLECTION), limit(SMALL_COLLECTION_LIMIT));
    return onSnapshot(
      q,
      snapshot => {
        const list: ChatChannel[] = [];
        snapshot.forEach(docSnap => {
          list.push(docSnap.data() as ChatChannel);
        });
        onUpdate(list);
      },
      err => handleFirestoreError(err, OperationType.LIST, CHAT_CHANNELS_COLLECTION)
    );
  });
}


const TEAM_COLLECTION = 'teamMembers';

/**
 * Save / Update a Team Member in Firestore database in real-time
 */
export async function saveTeamMemberToFirestore(member: TeamMember): Promise<void> {
  if (!member || !member.id || !canUseFirestoreNow()) return;
  try {
    const memberRef = doc(db, TEAM_COLLECTION, member.id);
    const cleanPayload: any = { ...member };
    Object.keys(cleanPayload).forEach(key => {
      if (cleanPayload[key] === undefined) {
        delete cleanPayload[key];
      }
    });
    cleanPayload.updatedAt = new Date().toISOString();
    await setDoc(memberRef, cleanPayload, { merge: true });
    console.log(`[Firebase] Team member ${member.name} (${member.id}) saved to Firestore successfully with updated password`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${TEAM_COLLECTION}/${member.id}`);
  }
}

/**
 * Specifically save new password to Firestore database
 */
export async function saveTeamPasswordToFirestore(memberId: string, newPassword: string): Promise<void> {
  if (!memberId || !newPassword || !canUseFirestoreNow()) return;
  try {
    const memberRef = doc(db, TEAM_COLLECTION, memberId);
    await setDoc(
      memberRef,
      {
        id: memberId,
        password: newPassword.trim(),
        passwordUpdatedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${TEAM_COLLECTION}/${memberId}`);
  }
}

/**
 * Delete a Team Member from Firestore database
 */
export async function deleteTeamMemberFromFirestore(memberId: string): Promise<void> {
  if (!memberId || !canUseFirestoreNow()) return;
  try {
    const memberRef = doc(db, TEAM_COLLECTION, memberId);
    await deleteDoc(memberRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${TEAM_COLLECTION}/${memberId}`);
  }
}

/**
 * Real-time listener for Team Members and Passwords across all devices
 */
export function onTeamMembersSnapshot(onUpdate: (team: TeamMember[]) => void) {
  return subscribeWhenReady(() => {
    const q = query(collection(db, TEAM_COLLECTION), limit(TEAM_LIMIT));
    return onSnapshot(
      q,
      snapshot => {
        const list: TeamMember[] = [];
        snapshot.forEach(docSnap => {
          list.push(docSnap.data() as TeamMember);
        });
        if (list.length > 0) {
          onUpdate(list);
        }
      },
      err => handleFirestoreError(err, OperationType.LIST, TEAM_COLLECTION)
    );
  });
}

/**
 * Seed initial team members to Firestore if collection is empty
 */
export async function seedInitialTeamIfEmpty(initialTeam: TeamMember[]): Promise<void> {
  const sentinelKey = 'swiftmynd_fs_seeded_team_v1';
  if (hasSeedSentinel(sentinelKey, safeLocalStorage) || !canUseFirestoreNow()) return;
  if (!(await connectionReadyPromise) || !canUseFirestoreNow()) return;
  try {
    const colRef = collection(db, TEAM_COLLECTION);
    const snap = await getDocs(query(colRef, limit(1)));
    if (snap.empty && Array.isArray(initialTeam) && initialTeam.length > 0) {
      const batch = writeBatch(db);
      initialTeam.forEach(m => {
        const mRef = doc(db, TEAM_COLLECTION, m.id);
        const clean: any = { ...m };
        Object.keys(clean).forEach(k => {
          if (clean[k] === undefined) delete clean[k];
        });
        clean.updatedAt = new Date().toISOString();
        batch.set(mRef, clean);
      });
      await batch.commit();
    }
    markSeedSentinel(sentinelKey, safeLocalStorage);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, TEAM_COLLECTION);
  }
}

const ATTENDANCE_COLLECTION = 'attendance';

/**
 * Save / Update an Attendance record in Firestore database in real-time
 */
export async function saveAttendanceToFirestore(record: AttendanceRecord): Promise<void> {
  if (!record || !record.id || !canUseFirestoreNow()) return;
  try {
    const recordRef = doc(db, ATTENDANCE_COLLECTION, record.id);
    const cleanPayload: any = { ...record };
    if (cleanPayload.checkOutTime === null || cleanPayload.clearCheckOutTime === true) {
      cleanPayload.checkOutTime = deleteField();
    }
    delete cleanPayload.clearCheckOutTime;
    Object.keys(cleanPayload).forEach(key => {
      if (cleanPayload[key] === undefined) {
        delete cleanPayload[key];
      }
    });
    cleanPayload.updatedAt = record.updatedAt || new Date().toISOString();
    await setDoc(recordRef, cleanPayload, { merge: true });
    console.log(`[Firebase] Attendance record for ${record.memberName} (${record.date}) synced to Firestore`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${ATTENDANCE_COLLECTION}/${record.id}`);
  }
}

/**
 * Delete an Attendance record in Firestore
 */
export async function deleteAttendanceFromFirestore(recordId: string): Promise<void> {
  if (!recordId || !canUseFirestoreNow()) return;
  try {
    const recordRef = doc(db, ATTENDANCE_COLLECTION, recordId);
    await deleteDoc(recordRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${ATTENDANCE_COLLECTION}/${recordId}`);
  }
}

/**
 * Real-time listener for Attendance records across all devices (Mobile & Desktop)
 */
export function onAttendanceSnapshot(onUpdate: (records: AttendanceRecord[]) => void) {
  return subscribeWhenReady(() => {
    const q = query(collection(db, ATTENDANCE_COLLECTION), orderBy('date', 'desc'), limit(ATTENDANCE_LIMIT));
    return onSnapshot(
      q,
      snapshot => {
        const list: AttendanceRecord[] = [];
        snapshot.forEach(docSnap => {
          list.push(docSnap.data() as AttendanceRecord);
        });
        if (list.length > 0) {
          onUpdate(list);
        }
      },
      err => handleFirestoreError(err, OperationType.LIST, ATTENDANCE_COLLECTION)
    );
  });
}

const MEETINGS_COLLECTION = 'meetings';

/**
 * Save / Update a Meeting in Firestore database in real-time
 */
export async function saveMeetingToFirestore(meeting: Meeting): Promise<void> {
  if (!meeting || !meeting.id || !canUseFirestoreNow()) return;
  try {
    const meetingRef = doc(db, MEETINGS_COLLECTION, meeting.id);
    const cleanPayload: any = { ...meeting };
    Object.keys(cleanPayload).forEach(key => {
      if (cleanPayload[key] === undefined) {
        delete cleanPayload[key];
      }
    });
    cleanPayload.updatedAt = new Date().toISOString();
    await setDoc(meetingRef, cleanPayload, { merge: true });
    console.log(`[Firebase] Meeting "${meeting.title}" synced to Firestore across all accounts & devices`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${MEETINGS_COLLECTION}/${meeting.id}`);
  }
}

/**
 * Delete a Meeting in Firestore
 */
export async function deleteMeetingFromFirestore(meetingId: string): Promise<void> {
  if (!meetingId || !canUseFirestoreNow()) return;
  try {
    const meetingRef = doc(db, MEETINGS_COLLECTION, meetingId);
    await deleteDoc(meetingRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${MEETINGS_COLLECTION}/${meetingId}`);
  }
}

/**
 * Real-time listener for Meetings across all devices (Admin and all team members)
 */
export function onMeetingsSnapshot(onUpdate: (meetings: Meeting[]) => void) {
  return subscribeWhenReady(() => {
    const q = query(collection(db, MEETINGS_COLLECTION), limit(SMALL_COLLECTION_LIMIT));
    return onSnapshot(
      q,
      snapshot => {
        const list: Meeting[] = [];
        snapshot.forEach(docSnap => {
          list.push(docSnap.data() as Meeting);
        });
        if (list.length > 0) {
          onUpdate(list);
        }
      },
      err => handleFirestoreError(err, OperationType.LIST, MEETINGS_COLLECTION)
    );
  });
}

/**
 * Seed initial meetings to Firestore if collection is empty
 */
export async function seedInitialMeetingsIfEmpty(initialMeetings: Meeting[]): Promise<void> {
  const sentinelKey = 'swiftmynd_fs_seeded_meetings_v1';
  if (hasSeedSentinel(sentinelKey, safeLocalStorage) || !canUseFirestoreNow()) return;
  if (!(await connectionReadyPromise) || !canUseFirestoreNow()) return;
  try {
    const colRef = collection(db, MEETINGS_COLLECTION);
    const snap = await getDocs(query(colRef, limit(1)));
    if (snap.empty && Array.isArray(initialMeetings) && initialMeetings.length > 0) {
      const batch = writeBatch(db);
      initialMeetings.forEach(m => {
        const mRef = doc(db, MEETINGS_COLLECTION, m.id);
        const clean: any = { ...m };
        Object.keys(clean).forEach(k => {
          if (clean[k] === undefined) delete clean[k];
        });
        clean.updatedAt = new Date().toISOString();
        batch.set(mRef, clean);
      });
      await batch.commit();
    }
    markSeedSentinel(sentinelKey, safeLocalStorage);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, MEETINGS_COLLECTION);
  }
}

const LEADS_COLLECTION = 'leads';

/**
 * Save / Update a Lead in Firestore in real-time
 */
export async function saveLeadToFirestore(lead: Lead): Promise<void> {
  if (!lead || !lead.id || !canUseFirestoreNow()) return;
  try {
    const leadRef = doc(db, LEADS_COLLECTION, lead.id);
    const cleanPayload: any = { ...lead };
    Object.keys(cleanPayload).forEach(key => {
      if (cleanPayload[key] === undefined) {
        delete cleanPayload[key];
      }
    });
    cleanPayload.updatedAt = new Date().toISOString();
    await setDoc(leadRef, cleanPayload, { merge: true });
    console.log(`[Firebase] Lead "${lead.name}" (${lead.company}) synced to Firestore in real-time`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${LEADS_COLLECTION}/${lead.id}`);
  }
}

const DELETED_LEADS_COLLECTION = 'deletedLeads';

/**
 * Delete a Lead in Firestore and record in deletedLeads
 */
export async function deleteLeadFromFirestore(leadId: string): Promise<void> {
  if (!leadId || !canUseFirestoreNow()) return;
  try {
    const leadRef = doc(db, LEADS_COLLECTION, leadId);
    await deleteDoc(leadRef);

    try {
      const delRef = doc(db, DELETED_LEADS_COLLECTION, leadId);
      await setDoc(delRef, { id: leadId, deletedAt: new Date().toISOString() }, { merge: true });
    } catch {}
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${LEADS_COLLECTION}/${leadId}`);
  }
}

/**
 * Real-time listener for Leads across all sales members & admin devices
 */
export function onLeadsSnapshot(onUpdate: (leads: Lead[]) => void) {
  return subscribeWhenReady(() => {
    const q = query(collection(db, LEADS_COLLECTION), limit(DEFAULT_COLLECTION_LIMIT));
    return onSnapshot(
      q,
      snapshot => {
        const list: Lead[] = [];
        snapshot.forEach(docSnap => {
          list.push(docSnap.data() as Lead);
        });
        onUpdate(list);
      },
      err => handleFirestoreError(err, OperationType.LIST, LEADS_COLLECTION)
    );
  });
}

/**
 * Real-time listener for deleted leads
 */
export function onDeletedLeadsSnapshot(onUpdate: (deletedIds: string[]) => void) {
  return subscribeWhenReady(() => {
    const q = query(collection(db, DELETED_LEADS_COLLECTION), limit(DELETED_ITEMS_LIMIT));
    return onSnapshot(
      q,
      snapshot => {
        const ids: string[] = [];
        snapshot.forEach(docSnap => {
          ids.push(docSnap.id);
        });
        onUpdate(ids);
      },
      err => handleFirestoreError(err, OperationType.LIST, DELETED_LEADS_COLLECTION)
    );
  });
}

/**
 * Seed initial leads to Firestore if collection is empty
 */
export async function seedInitialLeadsIfEmpty(initialLeads: Lead[]): Promise<void> {
  const sentinelKey = 'swiftmynd_fs_seeded_leads_v1';
  if (hasSeedSentinel(sentinelKey, safeLocalStorage) || !canUseFirestoreNow()) return;
  if (!(await connectionReadyPromise) || !canUseFirestoreNow()) return;
  try {
    const colRef = collection(db, LEADS_COLLECTION);
    const snap = await getDocs(query(colRef, limit(1)));
    if (snap.empty && Array.isArray(initialLeads) && initialLeads.length > 0) {
      const batch = writeBatch(db);
      initialLeads.forEach(lead => {
        const lRef = doc(db, LEADS_COLLECTION, lead.id);
        const clean: any = { ...lead };
        Object.keys(clean).forEach(k => {
          if (clean[k] === undefined) delete clean[k];
        });
        clean.updatedAt = new Date().toISOString();
        batch.set(lRef, clean);
      });
      await batch.commit();
    }
    markSeedSentinel(sentinelKey, safeLocalStorage);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, LEADS_COLLECTION);
  }
}

const SEO_CONFIG_COLLECTION = 'seoConfig';
const SEO_DAILY_REPORTS_COLLECTION = 'seoDailyReports';

const encodeRowsForFirestore = (rows?: string[][]): Array<{ cells: string[] }> => {
  if (!Array.isArray(rows)) return [];
  return rows.map(r => ({ cells: Array.isArray(r) ? r.map(c => String(c ?? '')) : [] }));
};

const decodeRowsFromFirestore = (rowItems?: Array<{ cells?: string[] }> | string[][]): string[][] => {
  if (!Array.isArray(rowItems)) return [];
  return rowItems.map(item => {
    if (Array.isArray(item)) return item.map(c => String(c ?? ''));
    if (item && Array.isArray(item.cells)) return item.cells.map(c => String(c ?? ''));
    return [];
  });
};

export async function saveSeoConfigToFirestore(
  seoTeamMemberIds: string[],
  template?: SeoExcelSheetTemplate
): Promise<void> {
  if (!canUseFirestoreNow()) return;
  try {
    const configRef = doc(db, SEO_CONFIG_COLLECTION, 'default');
    const cleanTemplate = template
      ? {
          id: template.id || 'seo-template-default',
          title: template.title || 'شيت التقرير اليومي لتيم السيو',
          fileName: template.fileName || '',
          sheetUrl: template.sheetUrl || '',
          columns: Array.isArray(template.columns) ? template.columns : [],
          sampleRowItems: encodeRowsForFirestore(template.sampleRows),
          memberSheetLinks: template.memberSheetLinks || {},
          updatedAt: template.updatedAt || new Date().toISOString(),
          updatedBy: template.updatedBy || ''
        }
      : undefined;

    const payload: Record<string, any> = {
      id: 'default',
      seoTeamMemberIds: Array.isArray(seoTeamMemberIds) ? seoTeamMemberIds : [],
      updatedAt: new Date().toISOString()
    };
    if (cleanTemplate) payload.template = cleanTemplate;

    await setDoc(configRef, payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${SEO_CONFIG_COLLECTION}/default`);
  }
}

export function onSeoConfigSnapshot(
  onUpdate: (config: { seoTeamMemberIds?: string[]; template?: SeoExcelSheetTemplate }) => void
) {
  return subscribeWhenReady(() => {
    const configRef = doc(db, SEO_CONFIG_COLLECTION, 'default');
    return onSnapshot(
      configRef,
      docSnap => {
        if (!docSnap.exists()) return;
        const data = docSnap.data() as any;
        const tpl = data.template
          ? ({
              id: data.template.id || 'seo-template-default',
              title: data.template.title || 'شيت التقرير اليومي لتيم السيو',
              fileName: data.template.fileName || undefined,
              sheetUrl: data.template.sheetUrl || undefined,
              columns: Array.isArray(data.template.columns) ? data.template.columns : [],
              sampleRows: decodeRowsFromFirestore(data.template.sampleRowItems || data.template.sampleRows),
              memberSheetLinks: data.template.memberSheetLinks || undefined,
              updatedAt: data.template.updatedAt || data.updatedAt || new Date().toISOString(),
              updatedBy: data.template.updatedBy || undefined
            } as SeoExcelSheetTemplate)
          : undefined;
        onUpdate({
          seoTeamMemberIds: Array.isArray(data.seoTeamMemberIds) ? data.seoTeamMemberIds : undefined,
          template: tpl
        });
      },
      err => handleFirestoreError(err, OperationType.GET, `${SEO_CONFIG_COLLECTION}/default`)
    );
  });
}

export async function saveSeoDailyReportToFirestore(entry: SeoDailySheetEntry): Promise<void> {
  if (!entry || !entry.id || !canUseFirestoreNow()) return;
  try {
    const reportRef = doc(db, SEO_DAILY_REPORTS_COLLECTION, entry.id);
    const payload: Record<string, any> = {
      id: entry.id,
      date: entry.date,
      employeeId: entry.employeeId,
      employeeName: entry.employeeName,
      employeeAvatar: entry.employeeAvatar || '',
      columns: Array.isArray(entry.columns) ? entry.columns : [],
      rowItems: encodeRowsForFirestore(entry.rows),
      fileName: entry.fileName || '',
      notes: entry.notes || '',
      adminComment: entry.adminComment || '',
      status: entry.status || 'draft',
      submittedAt: entry.submittedAt || '',
      reviewedBy: entry.reviewedBy || '',
      reviewedAt: entry.reviewedAt || '',
      updatedAt: entry.updatedAt || new Date().toISOString()
    };
    await setDoc(reportRef, payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${SEO_DAILY_REPORTS_COLLECTION}/${entry.id}`);
  }
}

export function onSeoDailyReportsSnapshot(onUpdate: (entries: SeoDailySheetEntry[]) => void) {
  return subscribeWhenReady(() => {
    const q = query(collection(db, SEO_DAILY_REPORTS_COLLECTION), limit(DEFAULT_COLLECTION_LIMIT));
    return onSnapshot(
      q,
      snapshot => {
        const list: SeoDailySheetEntry[] = [];
        snapshot.forEach(docSnap => {
          const d = docSnap.data() as any;
          list.push({
            id: d.id || docSnap.id,
            date: d.date || '',
            employeeId: d.employeeId || '',
            employeeName: d.employeeName || '',
            employeeAvatar: d.employeeAvatar || undefined,
            columns: Array.isArray(d.columns) ? d.columns : [],
            rows: decodeRowsFromFirestore(d.rowItems || d.rows),
            fileName: d.fileName || undefined,
            notes: d.notes || undefined,
            adminComment: d.adminComment || undefined,
            status: d.status || 'draft',
            submittedAt: d.submittedAt || undefined,
            reviewedBy: d.reviewedBy || undefined,
            reviewedAt: d.reviewedAt || undefined,
            updatedAt: d.updatedAt || new Date().toISOString()
          });
        });
        onUpdate(list);
      },
      err => handleFirestoreError(err, OperationType.LIST, SEO_DAILY_REPORTS_COLLECTION)
    );
  });
}




