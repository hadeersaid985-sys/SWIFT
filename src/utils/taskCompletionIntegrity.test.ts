import test from 'node:test';
import assert from 'node:assert/strict';
import { Task } from '../types/crm';
import {
  sanitizeTaskIntegrity,
  mergeTaskIntegrity,
  mergeTasksListIntegrity,
  reconcileAuthoritativeTasks,
  stripHeavyAvatarDataFromTask,
  deduplicateAutoTimeLogs,
  isDemoTaskId,
  MAX_UNATTENDED_TIMER_MS
} from './taskCompletionIntegrity';

test('Task Completion Integrity - completed tasks are preserved and never downgraded by stale sync', () => {
  const existingCompletedTask: Task = {
    id: 'task-test-1',
    title: 'تصميم بوستات السوشيال ميديا',
    description: 'تنفيذ التصاميم كاملة',
    assignedToId: 'user-aya',
    priority: 'high',
    status: 'completed',
    completedAt: '2026-11-01',
    updatedAt: '2026-11-01T23:30:00.000Z',
    dueDate: '2026-11-01',
    category: 'إداري',
    subtasks: [],
    timeLogs: [],
    createdAt: '2026-10-30'
  };

  const staleIncomingTask: Task = {
    id: 'task-test-1',
    title: 'تصميم بوستات السوشيال ميديا',
    description: 'تنفيذ التصاميم كاملة',
    assignedToId: 'user-aya',
    priority: 'high',
    status: 'in_progress', // Stale client tab sent older in_progress status with running timer!
    isTimerRunning: true,
    timerStartedAt: 1793794520797,
    updatedAt: '2026-11-01T10:00:00.000Z',
    dueDate: '2026-11-01',
    category: 'إداري',
    subtasks: [],
    timeLogs: [],
    createdAt: '2026-10-30'
  };

  const merged = mergeTaskIntegrity(existingCompletedTask, staleIncomingTask);

  assert.equal(merged.status, 'completed', 'Task must remain completed despite stale incoming in_progress sync');
  assert.equal(merged.completedAt, '2026-11-01', 'Task completedAt must be preserved');
  assert.equal(merged.isTimerRunning, false, 'Completed task MUST NOT have isTimerRunning true');
  assert.equal(merged.timerStartedAt, undefined, 'Completed task MUST NOT have timerStartedAt');
});

test('Task Completion Integrity - completed task strips running timer and records time log', () => {
  const taskMarkedDoneWhileTimerRunning: Task = {
    id: 'task-test-roaa',
    title: '3 مقالات الكشفيه',
    description: 'مهمة مضافة عبر بورد وقائمة الفريق',
    assignedToId: 'user-roaa',
    priority: 'medium',
    status: 'completed',
    completedAt: '2026-11-04',
    isTimerRunning: true,
    timerStartedAt: Date.now() - 60 * 60 * 1000, // 1 hour ago
    timerAccumulatedMs: 30 * 60 * 1000,
    dueDate: '2026-11-04',
    category: 'إداري',
    subtasks: [],
    timeLogs: [],
    createdAt: '2026-10-31'
  };

  const sanitized = sanitizeTaskIntegrity(taskMarkedDoneWhileTimerRunning);

  assert.equal(sanitized.status, 'completed');
  assert.equal(sanitized.isTimerRunning, false);
  assert.equal(sanitized.isTimerPaused, false);
  assert.equal(sanitized.timerStartedAt, undefined);
  assert.equal(sanitized.timerAccumulatedMs, 0);
  assert.ok(sanitized.totalLoggedMinutes! >= 90, 'Total logged minutes includes accumulated and active worked time');
  assert.ok(sanitized.timeLogs && sanitized.timeLogs.length > 0, 'Auto time log created for completed session');
});

test('Task Completion Integrity - explicit user revert is permitted when user deliberately unchecks', () => {
  const existingCompletedTask: Task = {
    id: 'task-test-2',
    title: 'مراجعة التقرير المالي',
    description: 'مراجعة التدقيق المالي',
    assignedToId: 'user-amira',
    priority: 'medium',
    status: 'completed',
    completedAt: '2026-11-01',
    updatedAt: '2026-11-01T22:00:00.000Z',
    dueDate: '2026-11-01',
    category: 'إداري',
    subtasks: [],
    timeLogs: [],
    createdAt: '2026-10-30'
  };

  const intentionalUserRevert: Partial<Task> = {
    status: 'todo',
    explicitStatusRevert: true,
    completedAt: undefined,
    updatedAt: '2026-11-02T01:30:00.000Z'
  };

  const merged = mergeTaskIntegrity(existingCompletedTask, intentionalUserRevert);

  assert.equal(merged.status, 'todo', 'Task can be reverted when explicitStatusRevert is true');
  assert.equal(merged.completedAt, undefined, 'completedAt is cleared on explicit revert');
  assert.equal(merged.isTimerRunning, false, 'Reverted task does not magically start running');
});

test('Task Completion Integrity - dangling overnight timer from previous day is auto-capped', () => {
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const taskWithOvernightTimer: Task = {
    id: 'task-test-overnight',
    title: 'مهمة من الأمس بمؤقت معلق',
    description: 'ترك اللابتوب شغال',
    assignedToId: 'user-islam',
    priority: 'urgent',
    status: 'in_progress',
    isTimerRunning: true,
    timerStartedAt: yesterday.getTime(),
    dueDate: yesterday.toISOString().split('T')[0],
    category: 'إداري',
    subtasks: [],
    timeLogs: [],
    createdAt: yesterday.toISOString().split('T')[0]
  };

  const sanitized = sanitizeTaskIntegrity(taskWithOvernightTimer);

  assert.equal(sanitized.isTimerRunning, false, 'Overnight dangling timer must be stopped');
  assert.equal(sanitized.timerStartedAt, undefined);
  assert.ok(sanitized.totalLoggedMinutes! > 0, 'Capped session recorded into totalLoggedMinutes');
  assert.ok(sanitized.timeLogs && sanitized.timeLogs.length > 0, 'Capped time log recorded');
  assert.ok(sanitized.timeLogs![0].id.startsWith('log-cap-task-test-overnight-'), 'Cap log ID must be deterministic');
});

test('Task Completion Integrity - mergeTasksListIntegrity protects entire list', () => {
  const current: Task[] = [
    {
      id: 't-1',
      title: 'مهمة 1',
      description: 'وصف المهمة',
      dueDate: '2026-11-04',
      assignedToId: 'user-roaa',
      priority: 'high',
      status: 'completed',
      completedAt: '2026-11-04',
      category: 'إداري',
      subtasks: [],
      timeLogs: [],
      createdAt: '2026-11-04'
    }
  ];

  const incomingFromStaleServer: Task[] = [
    {
      id: 't-1',
      title: 'مهمة 1',
      description: 'وصف المهمة',
      dueDate: '2026-11-04',
      assignedToId: 'user-roaa',
      priority: 'high',
      status: 'in_progress',
      isTimerRunning: true,
      timerStartedAt: 1793794520797,
      category: 'إداري',
      subtasks: [],
      timeLogs: [],
      createdAt: '2026-11-04'
    }
  ];

  const result = mergeTasksListIntegrity(current, incomingFromStaleServer);
  assert.equal(result.length, 1);
  assert.equal(result[0].status, 'completed');
  assert.equal(result[0].isTimerRunning, false);
});

test('Task Completion Integrity - stale remote update never overwrites newer active task edits and unions comments/logs', () => {
  const newerLocal: Task = {
    id: 't-active-1',
    title: 'عنوان محدث من الموبايل',
    description: 'وصف',
    dueDate: '2026-12-25',
    assignedToId: 'user-islam',
    priority: 'urgent',
    status: 'in_progress',
    isTimerRunning: true,
    timerStartedAt: 1798000000000,
    updatedAt: '2026-12-22T15:00:00.000Z',
    category: 'تسويق',
    subtasks: [],
    comments: [
      { id: 'c-mobile', taskId: 't-active-1', authorId: 'user-islam', authorName: 'Islam', authorAvatar: '', content: 'من الموبايل', mentionedUserIds: [], createdAt: 'الآن' }
    ],
    timeLogs: [
      { id: 'l-1', memberId: 'user-islam', memberName: 'Islam', startDate: '2026-12-22', startTime: '10:00', endDate: '2026-12-22', endTime: '11:00', durationMinutes: 60, note: '', createdAt: '2026-12-22' }
    ],
    createdAt: '2026-12-20'
  };

  const staleRemote: Task = {
    id: 't-active-1',
    title: 'عنوان قديم من الكمبيوتر',
    description: 'وصف',
    dueDate: '2026-12-25',
    assignedToId: 'user-islam',
    priority: 'low',
    status: 'todo',
    isTimerRunning: false,
    updatedAt: '2026-12-22T12:00:00.000Z',
    category: 'تسويق',
    subtasks: [],
    comments: [
      { id: 'c-pc', taskId: 't-active-1', authorId: 'user-1', authorName: 'هدير', authorAvatar: '', content: 'من الكمبيوتر', mentionedUserIds: [], createdAt: 'أمس' }
    ],
    timeLogs: [
      { id: 'l-2', memberId: 'user-1', memberName: 'هدير', startDate: '2026-12-21', startTime: '09:00', endDate: '2026-12-21', endTime: '09:30', durationMinutes: 30, note: '', createdAt: '2026-12-21' }
    ],
    createdAt: '2026-12-20'
  };

  const merged = mergeTaskIntegrity(newerLocal, staleRemote);
  assert.equal(merged.title, 'عنوان محدث من الموبايل');
  assert.equal(merged.priority, 'urgent');
  assert.equal(merged.status, 'in_progress');
  assert.equal(merged.isTimerRunning, true);
  assert.equal(merged.comments?.length, 2);
  assert.equal(merged.timeLogs?.length, 2);
});

test('Task Completion Integrity - deletedTaskIds drops deleted tasks from both local and incoming lists', () => {
  const local: Task[] = [
    { id: 'keep', title: 'keep', description: '', dueDate: '2026-12-22', assignedToId: 'user-1', priority: 'low', status: 'todo', category: 'إداري', subtasks: [], timeLogs: [], createdAt: '2026-12-22' },
    { id: 'gone', title: 'gone', description: '', dueDate: '2026-12-22', assignedToId: 'user-1', priority: 'low', status: 'todo', category: 'إداري', subtasks: [], timeLogs: [], createdAt: '2026-12-22' }
  ];
  const merged = mergeTasksListIntegrity(local, [], new Set(['gone']));
  assert.deepEqual(merged.map(t => t.id), ['keep']);
});

test('stripHeavyAvatarDataFromTask removes data: base64 blobs while preserving http URLs', () => {
  const task: any = {
    id: 'task-1799999999999',
    title: 'Test',
    description: '',
    dueDate: '2026-12-23',
    assignedToId: 'user-yomna',
    assigneeAvatar: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
    priority: 'medium',
    status: 'todo',
    category: 'إداري',
    subtasks: [],
    timeLogs: [
      { id: 'l1', memberId: 'user-yomna', memberName: 'Yomna', memberAvatar: 'data:image/png;base64,iVBOR', startDate: '2026-12-23', startTime: '09:00', endDate: '2026-12-23', endTime: '10:00', durationMinutes: 60, note: '', createdAt: '2026-12-23' },
      { id: 'l2', memberId: 'user-1', memberName: 'Hadeer', memberAvatar: 'https://example.com/a.png', startDate: '2026-12-23', startTime: '10:00', endDate: '2026-12-23', endTime: '10:30', durationMinutes: 30, note: '', createdAt: '2026-12-23' }
    ],
    comments: [
      { id: 'c1', taskId: 'task-1799999999999', authorId: 'user-yomna', authorName: 'Yomna', authorAvatar: 'data:image/jpeg;base64,abc', content: 'hi', mentionedUserIds: [], createdAt: 'الآن' }
    ],
    createdAt: '2026-12-23'
  };

  const cleaned: any = stripHeavyAvatarDataFromTask(task);
  assert.equal(cleaned.assigneeAvatar, undefined);
  assert.equal(cleaned.timeLogs[0].memberAvatar, undefined);
  assert.equal(cleaned.timeLogs[1].memberAvatar, 'https://example.com/a.png');
  assert.equal(cleaned.comments[0].authorAvatar, undefined);
});

test('deduplicateAutoTimeLogs collapses repeated log-cap spam entries', () => {
  const logs = [
    { id: 'log-cap-1', memberId: 'user-maibel', memberName: 'M', startDate: '2026-11-09', startTime: '10:00', endDate: '2026-11-09', endTime: '18:00', durationMinutes: 600, note: 'cap', createdAt: '2026-11-09' },
    { id: 'log-cap-2', memberId: 'user-maibel', memberName: 'M', startDate: '2026-11-09', startTime: '10:00', endDate: '2026-11-09', endTime: '18:00', durationMinutes: 600, note: 'cap', createdAt: '2026-11-09' },
    { id: 'log-cap-3', memberId: 'user-maibel', memberName: 'M', startDate: '2026-11-08', startTime: '10:00', endDate: '2026-11-08', endTime: '18:00', durationMinutes: 600, note: 'cap', createdAt: '2026-11-08' },
    { id: 'log-manual-1', memberId: 'user-maibel', memberName: 'M', startDate: '2026-11-09', startTime: '12:00', endDate: '2026-11-09', endTime: '13:00', durationMinutes: 60, note: 'manual', createdAt: '2026-11-09' }
  ];

  const { logs: deduped, changed } = deduplicateAutoTimeLogs(logs);
  assert.equal(changed, true);
  assert.equal(deduped.length, 3);
});

test('isDemoTaskId identifies seed/template tasks only', () => {
  assert.equal(isDemoTaskId('task-102'), true);
  assert.equal(isDemoTaskId('task-115'), true);
  assert.equal(isDemoTaskId('task-mgr-private-1'), true);
  assert.equal(isDemoTaskId('task-1797870770794'), false);
});

test('reconcileAuthoritativeTasks removes stale/demo local tasks and keeps pending outbox tasks', () => {
  const local: Task[] = [
    { id: 'task-102', title: 'demo', description: '', dueDate: '2026-12-01', assignedToId: 'user-2', priority: 'low', status: 'completed', category: 'إداري', subtasks: [], timeLogs: [], createdAt: '2026-12-01' },
    { id: 'task-1790000000001', title: 'old removed on pc', description: '', dueDate: '2026-11-01', assignedToId: 'user-1', priority: 'low', status: 'todo', category: 'إداري', subtasks: [], timeLogs: [], createdAt: '2026-11-01' },
    { id: 'task-1790000000002', title: 'queued offline on mobile', description: '', dueDate: '2026-12-23', assignedToId: 'user-1', priority: 'high', status: 'todo', category: 'إداري', subtasks: [], timeLogs: [], createdAt: '2026-12-23' },
    { id: 'task-1790000000003', title: 'shared', description: '', dueDate: '2026-12-23', assignedToId: 'user-1', priority: 'medium', status: 'todo', updatedAt: '2026-12-20T10:00:00.000Z', category: 'إداري', subtasks: [], timeLogs: [], createdAt: '2026-12-20' }
  ];
  const server: Task[] = [
    { id: 'task-1790000000003', title: 'shared updated on pc', description: '', dueDate: '2026-12-23', assignedToId: 'user-1', priority: 'urgent', status: 'in_progress', updatedAt: '2026-12-23T08:00:00.000Z', category: 'إداري', subtasks: [], timeLogs: [], createdAt: '2026-12-20' },
    { id: 'task-1790000000004', title: 'new from pc', description: '', dueDate: '2026-12-24', assignedToId: 'user-yomna', priority: 'high', status: 'todo', category: 'تسويق', subtasks: [], timeLogs: [], createdAt: '2026-12-23' }
  ];

  const reconciled = reconcileAuthoritativeTasks(local, server, new Set(), new Set(['task-1790000000002']));
  assert.deepEqual(
    reconciled.map(t => t.id).sort(),
    ['task-1790000000002', 'task-1790000000003', 'task-1790000000004']
  );
  const shared = reconciled.find(t => t.id === 'task-1790000000003')!;
  assert.equal(shared.title, 'shared updated on pc');
  assert.equal(shared.status, 'in_progress');
});

test('Task Completion Integrity - newer updatedAt allows updating startDate and dueDate on active and completed tasks', () => {
  const existingActive: Task = {
    id: 't-date-active',
    title: 'تعديل موعد المهمة',
    description: 'تفاصيل',
    startDate: '2026-12-24',
    dueDate: '2026-12-26',
    assignedToId: 'user-aya',
    priority: 'medium',
    status: 'todo',
    updatedAt: '2026-12-24T08:00:00.000Z',
    category: 'تسويق',
    subtasks: [],
    timeLogs: [],
    createdAt: '2026-12-24'
  };

  const editedActive = mergeTaskIntegrity(existingActive, {
    startDate: '2026-12-25',
    dueDate: '2026-12-30',
    updatedAt: '2026-12-24T08:05:00.000Z'
  });

  assert.equal(editedActive.startDate, '2026-12-25');
  assert.equal(editedActive.dueDate, '2026-12-30');
  assert.equal(editedActive.title, 'تعديل موعد المهمة');

  const existingDone: Task = {
    ...existingActive,
    id: 't-date-done',
    status: 'completed',
    completedAt: '2026-12-24'
  };

  const editedDone = mergeTaskIntegrity(existingDone, {
    startDate: '2026-12-20',
    dueDate: '2026-12-28',
    updatedAt: '2026-12-24T08:10:00.000Z'
  });

  assert.equal(editedDone.startDate, '2026-12-20');
  assert.equal(editedDone.dueDate, '2026-12-28');
  assert.equal(editedDone.status, 'completed');
  assert.equal(editedDone.isTimerRunning, false);
});
