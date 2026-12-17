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
  limit,
  getDocs,
  writeBatch,
  getDocFromServer,
  deleteField
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { Task, AppNotification, ClientRenewal, ChatMessage, TeamMember, AttendanceRecord, Meeting, Lead, SeoExcelSheetTemplate, SeoDailySheetEntry } from './types/crm';
import {
  OperationType,
  buildFirestoreErrorInfo,
  getFirestoreInitSettings,
  hasSeedSentinel,
  isOfflineOrTransientFirestoreError,
  isPermissionDeniedError,
  isQuotaExceededFirestoreError,
  markSeedSentinel
} from './utils/firestoreResilience';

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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): void {
  if (isOfflineOrTransientFirestoreError(error) || isQuotaExceededFirestoreError(error)) {
    console.warn(`[Firebase] Fallback mode (${operationType} on ${path ?? 'root'}):`, error instanceof Error ? error.message : String(error));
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

// Validate Connection to Firestore on boot
async function testConnection() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (isOfflineOrTransientFirestoreError(error)) {
      console.warn('[Firebase] Firestore backend currently unreachable; operating with local & server sync fallback.');
    }
  }
}
testConnection();

// Collection references
const TASKS_COLLECTION = 'tasks';
const DELETED_TASKS_COLLECTION = 'deletedTasks';
const NOTIFICATIONS_COLLECTION = 'notifications';
const CLIENT_RENEWALS_COLLECTION = 'clientRenewals';
const DEFAULT_COLLECTION_LIMIT = 500;
const SMALL_COLLECTION_LIMIT = 150;

/**
 * Save / Update a task in Firestore in real-time
 */
export async function saveTaskToFirestore(task: Task): Promise<void> {
  if (!task || !task.id) return;
  try {
    const taskRef = doc(db, TASKS_COLLECTION, task.id);
    const cleanPayload: any = { ...task };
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

    // Also remove from deletedTasks if present
    try {
      const delRef = doc(db, DELETED_TASKS_COLLECTION, task.id);
      await deleteDoc(delRef);
    } catch {}
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${TASKS_COLLECTION}/${task.id}`);
  }
}

/**
 * Delete a task in Firestore and move to deletedTasks
 */
export async function deleteTaskFromFirestore(taskId: string, taskData?: Task): Promise<void> {
  if (!taskId) return;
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
  if (!Array.isArray(taskIds) || taskIds.length === 0) return;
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
  if (!taskId) return;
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
  try {
    const q = query(collection(db, TASKS_COLLECTION), limit(DEFAULT_COLLECTION_LIMIT));
    return onSnapshot(
      q,
      snapshot => {
        const tasks: Task[] = [];
        snapshot.forEach(docSnap => {
          tasks.push(docSnap.data() as Task);
        });
        onUpdate(tasks);
      },
      err => {
        handleFirestoreError(err, OperationType.LIST, TASKS_COLLECTION);
        if (onError) onError(err);
      }
    );
  } catch (err) {
    console.error('[Firebase] Failed to bind tasks listener:', err);
    return () => {};
  }
}

/**
 * Real-time listener for deleted tasks
 */
export function onDeletedTasksSnapshot(onUpdate: (tasks: Task[]) => void) {
  try {
    const q = query(collection(db, DELETED_TASKS_COLLECTION), limit(DEFAULT_COLLECTION_LIMIT));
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
  } catch {
    return () => {};
  }
}

/**
 * Save notification to Firestore
 */
export async function saveNotificationToFirestore(notification: AppNotification): Promise<void> {
  if (!notification || !notification.id) return;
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
  try {
    const q = query(collection(db, NOTIFICATIONS_COLLECTION), limit(SMALL_COLLECTION_LIMIT));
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
  } catch {
    return () => {};
  }
}

/**
 * Seed initial tasks to Firestore if collection is empty
 */
export async function seedInitialTasksIfEmpty(initialTasks: Task[]): Promise<void> {
  const sentinelKey = 'swiftmynd_fs_seeded_tasks_v1';
  if (hasSeedSentinel(sentinelKey, safeLocalStorage)) return;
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
  if (!renewal || !renewal.id) return;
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
  if (!renewalId) return;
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
  try {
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
  } catch {
    return () => {};
  }
}

const CHAT_MESSAGES_COLLECTION = 'teamChatMessages';

/**
 * Save / Send a chat message to Firestore in real-time
 */
export async function saveChatMessageToFirestore(msg: ChatMessage): Promise<void> {
  if (!msg || !msg.id) return;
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
  if (!msgId) return;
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
  try {
    const q = query(collection(db, CHAT_MESSAGES_COLLECTION), limit(DEFAULT_COLLECTION_LIMIT));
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
  } catch {
    return () => {};
  }
}

/**
 * Seed initial chat messages if Firestore collection is empty
 */
export async function seedInitialChatMessagesIfEmpty(initialMsgs: ChatMessage[]): Promise<void> {
  const sentinelKey = 'swiftmynd_fs_seeded_chat_v1';
  if (hasSeedSentinel(sentinelKey, safeLocalStorage)) return;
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
  if (hasSeedSentinel(sentinelKey, safeLocalStorage)) return;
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

const TEAM_COLLECTION = 'teamMembers';

/**
 * Save / Update a Team Member in Firestore database in real-time
 */
export async function saveTeamMemberToFirestore(member: TeamMember): Promise<void> {
  if (!member || !member.id) return;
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
  if (!memberId || !newPassword) return;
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
  if (!memberId) return;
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
  try {
    const q = query(collection(db, TEAM_COLLECTION), limit(SMALL_COLLECTION_LIMIT));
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
  } catch {
    return () => {};
  }
}

/**
 * Seed initial team members to Firestore if collection is empty
 */
export async function seedInitialTeamIfEmpty(initialTeam: TeamMember[]): Promise<void> {
  const sentinelKey = 'swiftmynd_fs_seeded_team_v1';
  if (hasSeedSentinel(sentinelKey, safeLocalStorage)) return;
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
  if (!record || !record.id) return;
  try {
    const recordRef = doc(db, ATTENDANCE_COLLECTION, record.id);
    const cleanPayload: any = { ...record };
    Object.keys(cleanPayload).forEach(key => {
      if (cleanPayload[key] === undefined) {
        delete cleanPayload[key];
      }
    });
    cleanPayload.updatedAt = new Date().toISOString();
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
  if (!recordId) return;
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
  try {
    const q = query(collection(db, ATTENDANCE_COLLECTION), limit(DEFAULT_COLLECTION_LIMIT));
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
  } catch {
    return () => {};
  }
}

const MEETINGS_COLLECTION = 'meetings';

/**
 * Save / Update a Meeting in Firestore database in real-time
 */
export async function saveMeetingToFirestore(meeting: Meeting): Promise<void> {
  if (!meeting || !meeting.id) return;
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
  if (!meetingId) return;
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
  try {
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
  } catch {
    return () => {};
  }
}

/**
 * Seed initial meetings to Firestore if collection is empty
 */
export async function seedInitialMeetingsIfEmpty(initialMeetings: Meeting[]): Promise<void> {
  const sentinelKey = 'swiftmynd_fs_seeded_meetings_v1';
  if (hasSeedSentinel(sentinelKey, safeLocalStorage)) return;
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
  if (!lead || !lead.id) return;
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
  if (!leadId) return;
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
  try {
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
  } catch {
    return () => {};
  }
}

/**
 * Real-time listener for deleted leads
 */
export function onDeletedLeadsSnapshot(onUpdate: (deletedIds: string[]) => void) {
  try {
    const q = query(collection(db, DELETED_LEADS_COLLECTION), limit(DEFAULT_COLLECTION_LIMIT));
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
  } catch {
    return () => {};
  }
}

/**
 * Seed initial leads to Firestore if collection is empty
 */
export async function seedInitialLeadsIfEmpty(initialLeads: Lead[]): Promise<void> {
  const sentinelKey = 'swiftmynd_fs_seeded_leads_v1';
  if (hasSeedSentinel(sentinelKey, safeLocalStorage)) return;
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
  try {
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
  } catch {
    return () => {};
  }
}

export async function saveSeoDailyReportToFirestore(entry: SeoDailySheetEntry): Promise<void> {
  if (!entry || !entry.id) return;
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
  try {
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
  } catch {
    return () => {};
  }
}




