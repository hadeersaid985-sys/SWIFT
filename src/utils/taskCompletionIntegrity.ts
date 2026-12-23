import type { Task, TaskStatus, TimeLogEntry } from '../types/crm';

/**
 * Maximum continuous single timer session allowed without user interaction (e.g. 10 hours).
 * Prevents run-away timers counting up to 14, 24, 48 hours overnight when an employee forgets to stop or closes the tab.
 */
export const MAX_UNATTENDED_TIMER_HOURS = 10;
export const MAX_UNATTENDED_TIMER_MS = MAX_UNATTENDED_TIMER_HOURS * 60 * 60 * 1000;

/**
 * Returns true if a task ID belongs to initial demo/template seed data that must not
 * pollute live team views or resurrect across devices.
 */
export function isDemoTaskId(id?: string | null): boolean {
  const normId = String(id || '').toLowerCase().trim();
  if (!normId) return false;
  return (
    /^task-(10[1-9]|11[0-9]|120|[1-9])$/.test(normId) ||
    normId === 'task-mgr-private-1'
  );
}

/**
 * Strips heavy inline base64 data: image URLs from duplicated task fields
 * (assigneeAvatar, timeLogs[].memberAvatar, comments[].authorAvatar).
 * Avatars live once on each TeamMember record and are resolved in the UI.
 * Prevents tasks from exceeding browser 5MB localStorage quota and Firestore 1MB doc limit.
 */
export function stripHeavyAvatarDataFromTask(task: Task): Task {
  if (!task || typeof task !== 'object') return task;
  const cleaned: Task = { ...task };

  const cleanObj = cleaned as unknown as Record<string, unknown>;
  if (typeof cleanObj.assigneeAvatar === 'string' && cleanObj.assigneeAvatar.startsWith('data:')) {
    delete cleanObj.assigneeAvatar;
  }

  if (Array.isArray(cleaned.timeLogs)) {
    cleaned.timeLogs = cleaned.timeLogs.map(log => {
      if (!log || typeof log !== 'object') return log;
      if (typeof log.memberAvatar === 'string' && log.memberAvatar.startsWith('data:')) {
        const nextLog = { ...log };
        delete nextLog.memberAvatar;
        return nextLog;
      }
      return log;
    });
  }

  if (Array.isArray(cleaned.comments)) {
    cleaned.comments = cleaned.comments.map(comment => {
      if (!comment || typeof comment !== 'object') return comment;
      if (typeof comment.authorAvatar === 'string' && comment.authorAvatar.startsWith('data:')) {
        const nextComment = { ...comment };
        delete (nextComment as { authorAvatar?: string }).authorAvatar;
        return nextComment;
      }
      return comment;
    });
  }

  return cleaned;
}

/**
 * Collapses duplicate auto-generated cap/auto time logs (e.g. `log-cap-*` or `log-auto-*`)
 * created for the same member + startDate + durationMinutes so concurrent syncs never
 * accumulate hundreds of identical entries on a single task.
 */
export function deduplicateAutoTimeLogs(timeLogs?: TimeLogEntry[]): {
  logs: TimeLogEntry[];
  removedMinutes: number;
  changed: boolean;
} {
  if (!Array.isArray(timeLogs) || timeLogs.length === 0) {
    return { logs: Array.isArray(timeLogs) ? timeLogs : [], removedMinutes: 0, changed: false };
  }

  const seenIds = new Set<string>();
  const seenAutoKeys = new Set<string>();
  const result: TimeLogEntry[] = [];
  let removedMinutes = 0;
  let changed = false;

  for (const log of timeLogs) {
    if (!log || typeof log !== 'object') {
      changed = true;
      continue;
    }
    const id = String(log.id || '');
    if (id && seenIds.has(id)) {
      removedMinutes += Math.max(0, Number(log.durationMinutes || 0));
      changed = true;
      continue;
    }

    const isAutoLog = id.startsWith('log-cap-') || id.startsWith('log-auto-');
    if (isAutoLog) {
      const kind = id.startsWith('log-cap-') ? 'cap' : 'auto';
      const autoKey = `${kind}|${log.memberId || ''}|${log.startDate || ''}|${log.endDate || ''}|${log.durationMinutes || 0}`;
      if (seenAutoKeys.has(autoKey)) {
        removedMinutes += Math.max(0, Number(log.durationMinutes || 0));
        changed = true;
        continue;
      }
      seenAutoKeys.add(autoKey);
    }

    if (id) seenIds.add(id);
    result.push(log);
  }

  return { logs: result, removedMinutes, changed };
}

/**
 * Pure function to sanitize and enforce integrity on any task:
 * 1. ZERO-DANGLING-TIMER RULE: A completed task MUST NEVER have a running or paused timer.
 * 2. OVERNIGHT / MIDNIGHT CAP: Dangling timers started on previous days are capped and finalized.
 * 3. CONSISTENT TIME LOGS: Deterministic IDs + deduplication prevent duplicate log-cap spam.
 * 4. COMPACT PAYLOAD: Strips duplicated inline base64 avatar images from tasks/logs/comments.
 */
export function sanitizeTaskIntegrity(task: Task): Task {
  if (!task || !task.id) return task;

  let sanitized: Task = stripHeavyAvatarDataFromTask(task);

  if (Array.isArray(sanitized.timeLogs) && sanitized.timeLogs.length > 0) {
    const dedup = deduplicateAutoTimeLogs(sanitized.timeLogs);
    if (dedup.changed) {
      sanitized.timeLogs = dedup.logs;
      const sumMinutes = dedup.logs.reduce((sum, l) => sum + Math.max(0, Number(l?.durationMinutes || 0)), 0);
      sanitized.totalLoggedMinutes = sumMinutes;
    }
  }

  const isCompleted = sanitized.status === 'completed' || Boolean(sanitized.completedAt);

  // 1. RULE: Completed tasks MUST NEVER have an active or paused timer
  if (isCompleted) {
    // If the task was marked completed but had an active timer that wasn't finalized
    if (sanitized.isTimerRunning || sanitized.isTimerPaused || sanitized.timerStartedAt) {
      const nowMs = Date.now();
      const segmentStart = sanitized.timerLastResumedAt || sanitized.timerStartedAt || nowMs;
      const currentSegmentWorkedMs = sanitized.isTimerRunning ? Math.max(0, nowMs - segmentStart) : 0;
      const totalActiveWorkedMs = (sanitized.timerAccumulatedMs || 0) + currentSegmentWorkedMs;
      const elapsedMinutes = Math.min(
        MAX_UNATTENDED_TIMER_HOURS * 60,
        Math.max(1, Math.round(totalActiveWorkedMs / 60000))
      );

      // If no timeLog entry exists for this session yet, add one with a deterministic ID
      const todayStr = sanitized.completedAt || new Date().toISOString().split('T')[0];
      const hasRecentLog = (sanitized.timeLogs || []).some(
        log => log.createdAt === todayStr || log.endDate === todayStr || log.id === `log-auto-${sanitized.id}-${todayStr}`
      );
      if (!hasRecentLog && elapsedMinutes > 0) {
        const autoLog: TimeLogEntry = {
          id: `log-auto-${sanitized.id}-${todayStr}`,
          memberId: sanitized.assignedToId || 'system',
          memberName: 'المكلف بالمهمة',
          startDate: todayStr,
          startTime: '09:00',
          endDate: todayStr,
          endTime: '17:00',
          durationMinutes: elapsedMinutes,
          note: 'إنجاز المهمة وتسجيل وقت العمل الفعلي الصافي',
          createdAt: todayStr
        };
        sanitized.timeLogs = [autoLog, ...(sanitized.timeLogs || [])];
        sanitized.totalLoggedMinutes = (sanitized.totalLoggedMinutes || 0) + elapsedMinutes;
      }
    }

    sanitized.status = 'completed';
    sanitized.completedAt = sanitized.completedAt || new Date().toISOString().split('T')[0];
    sanitized.isTimerRunning = false;
    sanitized.isTimerPaused = false;
    delete sanitized.timerStartedAt;
    delete sanitized.timerLastResumedAt;
    sanitized.timerAccumulatedMs = 0;
    sanitized.explicitStatusRevert = false;
    return sanitized;
  }

  // 2. RULE: Running or paused timers on ACTIVE tasks:
  // Check for runaway / dangling overnight timers (> 10 hours or from a previous calendar day without interaction)
  if (sanitized.isTimerRunning && sanitized.timerStartedAt) {
    const nowMs = Date.now();
    const sessionDurationMs = nowMs - sanitized.timerStartedAt;

    // Check if the timer started before today's 00:00:00 UTC day OR exceeded maximum unattended hours
    const timerDate = new Date(sanitized.timerStartedAt).toISOString().split('T')[0];
    const todayDate = new Date(nowMs).toISOString().split('T')[0];
    const isFromPreviousDay = timerDate < todayDate;

    if (isFromPreviousDay || sessionDurationMs > MAX_UNATTENDED_TIMER_MS) {
      const cappedMinutes = Math.round(Math.min(sessionDurationMs, MAX_UNATTENDED_TIMER_MS) / 60000);
      const deterministicCapId = `log-cap-${sanitized.id}-${timerDate}`;
      const alreadyHasCap = (sanitized.timeLogs || []).some(
        log => log.id === deterministicCapId || (String(log.id || '').startsWith('log-cap-') && log.startDate === timerDate)
      );

      if (!alreadyHasCap) {
        const cappedLog: TimeLogEntry = {
          id: deterministicCapId,
          memberId: sanitized.assignedToId || 'system',
          memberName: 'المكلف بالمهمة',
          startDate: timerDate,
          startTime: '10:00',
          endDate: timerDate,
          endTime: '18:00',
          durationMinutes: cappedMinutes,
          note: 'جلسة عمل مسجلة حتى نهاية اليوم (تم إيقاف المؤقت تلقائياً عند منتصف الليل)',
          createdAt: timerDate
        };
        sanitized.timeLogs = [cappedLog, ...(sanitized.timeLogs || [])];
        sanitized.totalLoggedMinutes = (sanitized.totalLoggedMinutes || 0) + cappedMinutes;
      }

      sanitized.isTimerRunning = false;
      sanitized.isTimerPaused = false;
      delete sanitized.timerStartedAt;
      delete sanitized.timerLastResumedAt;
      sanitized.timerAccumulatedMs = 0;
    }
  }

  return sanitized;
}

/**
 * Pure function to merge an incoming task update with an existing task cleanly,
 * preserving completion integrity and preventing accidental reverts or timer resurrection.
 */
export function mergeTaskIntegrity(existing: Task, incoming: Partial<Task>): Task {
  if (!existing && incoming) return sanitizeTaskIntegrity(incoming as Task);
  if (existing && !incoming) return sanitizeTaskIntegrity(existing);

  const isExistingCompleted = existing.status === 'completed' || Boolean(existing.completedAt);
  const isIncomingCompleted = incoming.status === 'completed' || Boolean(incoming.completedAt);
  const isExplicitRevert = Boolean(incoming.explicitStatusRevert);

  const getTaskUpdatedMs = (taskObj?: Partial<Task>): number => {
    if (!taskObj?.updatedAt) return 0;
    const ms = new Date(taskObj.updatedAt).getTime();
    return Number.isFinite(ms) ? ms : 0;
  };

  const unionById = <T extends { id?: string }>(first?: T[], second?: T[]): T[] | undefined => {
    if (!Array.isArray(first) && !Array.isArray(second)) return undefined;
    const map = new Map<string, T>();
    (first || []).forEach(item => {
      if (item?.id) map.set(item.id, item);
    });
    (second || []).forEach(item => {
      if (item?.id) map.set(item.id, { ...(map.get(item.id) || {}), ...item } as T);
    });
    return Array.from(map.values());
  };

  const existingMs = getTaskUpdatedMs(existing);
  const incomingMs = getTaskUpdatedMs(incoming);
  const incomingIsNewerOrEqual = incomingMs >= existingMs;

  // Deep clone preferring newer updatedAt when both sides carry timestamps
  const merged: Task = incomingIsNewerOrEqual
    ? { ...existing, ...incoming }
    : { ...incoming, ...existing };

  // Preserve union of timeLogs and comments so simultaneous edits from mobile & PC never drop entries
  const mergedLogs = unionById(existing.timeLogs, incoming.timeLogs);
  if (mergedLogs) {
    merged.timeLogs = mergedLogs;
  }
  const mergedComments = unionById(existing.comments, incoming.comments);
  if (mergedComments) {
    merged.comments = mergedComments;
  }

  // 1. If incoming or existing is completed, and NOT explicitly reverted:
  if ((isIncomingCompleted || isExistingCompleted) && !isExplicitRevert) {
    merged.status = 'completed';
    merged.completedAt = incoming.completedAt || existing.completedAt || new Date().toISOString().split('T')[0];
    merged.explicitStatusRevert = false;

    // Strict invariant: Completed task has NO running timer
    merged.isTimerRunning = false;
    merged.isTimerPaused = false;
    delete merged.timerStartedAt;
    delete merged.timerLastResumedAt;
    merged.timerAccumulatedMs = 0;

    return sanitizeTaskIntegrity(merged);
  }

  // 2. If user explicitly clicked to un-check / revert completion (respecting timestamp ordering)
  if (isExplicitRevert && (!isExistingCompleted || incomingMs === 0 || incomingMs >= existingMs)) {
    merged.status = (incoming.status && incoming.status !== 'completed' ? incoming.status : 'todo') as TaskStatus;
    delete merged.completedAt;
    merged.explicitStatusRevert = true;
    merged.isTimerRunning = false;
    merged.isTimerPaused = false;
    delete merged.timerStartedAt;
    delete merged.timerLastResumedAt;
    merged.timerAccumulatedMs = 0;
    return sanitizeTaskIntegrity(merged);
  }

  // 3. Normal active task merge (preserve newer timer/status/details)
  return sanitizeTaskIntegrity(merged);
}

/**
 * Merges a list of tasks with a remote / server list, guaranteeing:
 * - Completed tasks are NEVER downgraded by stale server or local items.
 * - Completed tasks NEVER carry a ghost timer.
 * - Deleted tasks are excluded.
 */
export function mergeTasksListIntegrity(
  currentTasks: Task[],
  incomingTasks: Task[],
  deletedTaskIds: Set<string> = new Set()
): Task[] {
  const taskMap = new Map<string, Task>();

  // Seed with current tasks (sanitized)
  (currentTasks || []).forEach(t => {
    if (t && t.id && !deletedTaskIds.has(t.id)) {
      taskMap.set(t.id, sanitizeTaskIntegrity(t));
    }
  });

  // Merge incoming tasks
  (incomingTasks || []).forEach(t => {
    if (!t || !t.id || deletedTaskIds.has(t.id)) return;

    const existing = taskMap.get(t.id);
    if (!existing) {
      taskMap.set(t.id, sanitizeTaskIntegrity(t));
    } else {
      taskMap.set(t.id, mergeTaskIntegrity(existing, t));
    }
  });

  return Array.from(taskMap.values());
}

/**
 * Reconciles local device tasks against the authoritative full task list from the server.
 * Unlike mergeTasksListIntegrity (which unions forever and causes stale mobile/PC divergence),
 * this function:
 * 1. Drops demo tasks and any ID in deletedTaskIds.
 * 2. Drops stale local tasks that no longer exist on the server UNLESS their ID is in
 *    pendingLocalUpsertIds (queued offline outbox mutations not yet acknowledged by server).
 * 3. Preserves completion integrity and newer local edits for tasks that exist on both sides.
 */
export function reconcileAuthoritativeTasks(
  localTasks: Task[],
  authoritativeServerTasks: Task[],
  deletedTaskIds: Set<string> = new Set(),
  pendingLocalUpsertIds: Set<string> = new Set()
): Task[] {
  const localById = new Map<string, Task>();
  (localTasks || []).forEach(t => {
    if (t && t.id && !deletedTaskIds.has(t.id) && !isDemoTaskId(t.id)) {
      localById.set(t.id, sanitizeTaskIntegrity(t));
    }
  });

  const resultMap = new Map<string, Task>();

  (authoritativeServerTasks || []).forEach(serverTask => {
    if (!serverTask || !serverTask.id || deletedTaskIds.has(serverTask.id) || isDemoTaskId(serverTask.id)) {
      return;
    }
    const cleanServerTask = sanitizeTaskIntegrity(serverTask);
    const localMatch = localById.get(serverTask.id);
    if (localMatch && pendingLocalUpsertIds.has(serverTask.id)) {
      // Unsynced offline mutation on this device takes precedence via safe merge
      resultMap.set(serverTask.id, mergeTaskIntegrity(cleanServerTask, localMatch));
    } else if (localMatch) {
      resultMap.set(serverTask.id, mergeTaskIntegrity(localMatch, cleanServerTask));
    } else {
      resultMap.set(serverTask.id, cleanServerTask);
    }
  });

  // Preserve ONLY tasks created/edited locally that are still pending upload in the outbox
  pendingLocalUpsertIds.forEach(pendingId => {
    if (deletedTaskIds.has(pendingId) || isDemoTaskId(pendingId)) return;
    if (!resultMap.has(pendingId) && localById.has(pendingId)) {
      resultMap.set(pendingId, localById.get(pendingId)!);
    }
  });

  return Array.from(resultMap.values());
}

