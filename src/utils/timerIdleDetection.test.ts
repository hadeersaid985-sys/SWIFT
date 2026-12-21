import test from 'node:test';
import assert from 'node:assert/strict';
import type { Task, TeamMember } from '../types/crm';
import {
  DEFAULT_IDLE_CONFIG,
  normalizeIdleConfig,
  evaluateIdleState,
  calculateActivePauseTimestamp,
  findCurrentUserRunningTasks,
  formatIdleDurationArabic
} from './timerIdleDetection';

test('normalizeIdleConfig clamps invalid thresholds and keeps defaults', () => {
  const clean = normalizeIdleConfig({ warnAfterMinutes: -5, autoPauseAfterSeconds: 9999 });
  assert.equal(clean.enabled, false);
  assert.equal(clean.warnAfterMinutes, 1);
  assert.equal(clean.autoPauseAfterSeconds, 300);

  const fallback = normalizeIdleConfig(undefined);
  assert.deepEqual(fallback, DEFAULT_IDLE_CONFIG);
});

test('evaluateIdleState transitions cleanly from active -> warning -> auto_pause', () => {
  const start = 1_000_000;
  const cfg = { ...DEFAULT_IDLE_CONFIG, enabled: true, warnAfterMinutes: 10, autoPauseAfterSeconds: 60 };

  assert.equal(
    evaluateIdleState({ hasActiveTimer: false, lastActivityAt: start, now: start + 999_999, config: cfg }).status,
    'inactive'
  );
  assert.equal(
    evaluateIdleState({ hasActiveTimer: true, lastActivityAt: start, now: start + 999_999, config: { ...cfg, enabled: false } }).status,
    'inactive'
  );

  // 5 minutes idle -> active
  const at5 = evaluateIdleState({ hasActiveTimer: true, lastActivityAt: start, now: start + 5 * 60_000, config: cfg });
  assert.equal(at5.status, 'active');

  // 10 minutes 15 seconds idle -> warning with 45s left
  const atWarn = evaluateIdleState({
    hasActiveTimer: true,
    lastActivityAt: start,
    now: start + 10 * 60_000 + 15_000,
    config: cfg
  });
  assert.equal(atWarn.status, 'warning');
  assert.equal(atWarn.remainingSeconds, 45);

  // 11 minutes idle -> auto_pause with 0s left
  const atPause = evaluateIdleState({
    hasActiveTimer: true,
    lastActivityAt: start,
    now: start + 11 * 60_000,
    config: cfg
  });
  assert.equal(atPause.status, 'auto_pause');
  assert.equal(atPause.remainingSeconds, 0);
});

test('calculateActivePauseTimestamp excludes idle minutes and clamps safely to segment start', () => {
  const segmentStart = 1_000_000;
  const lastActivity = segmentStart + 20 * 60_000; // worked 20 min
  const now = lastActivity + 11 * 60_000; // idle for 11 min

  const excluded = calculateActivePauseTimestamp({
    timerLastResumedAt: segmentStart,
    lastActivityAt: lastActivity,
    now,
    excludeIdleTime: true
  });
  assert.equal(excluded.effectivePausedAt, lastActivity);
  assert.equal(excluded.idleMinutesExcluded, 11);

  const clamped = calculateActivePauseTimestamp({
    timerLastResumedAt: segmentStart,
    lastActivityAt: segmentStart - 5 * 60_000,
    now,
    excludeIdleTime: true
  });
  assert.equal(clamped.effectivePausedAt, segmentStart);

  const included = calculateActivePauseTimestamp({
    timerLastResumedAt: segmentStart,
    lastActivityAt: lastActivity,
    now,
    excludeIdleTime: false
  });
  assert.equal(included.effectivePausedAt, now);
  assert.equal(included.idleMinutesExcluded, 0);
});

test('findCurrentUserRunningTasks isolates only the logged-in user running tasks', () => {
  const eman: TeamMember = {
    id: 'user-eman',
    name: 'Eman Ashraf',
    username: 'Eman',
    role: 'SEO',
    department: 'التطوير والتقنية',
    accessLevel: 'member',
    employeeCode: 'SM-104',
    email: 'eman@swiftmynd.com',
    avatar: '',
    phone: '',
    password: '',
    isAccountActive: true,
    status: 'online',
    joinedDate: '2025-01-01'
  };

  const tasks: Task[] = [
    {
      id: 't1',
      title: 'مهمة إيمان الجارية',
      description: '',
      assignedToId: 'user-eman',
      priority: 'medium',
      status: 'in_progress',
      dueDate: '2026-12-20',
      category: 'تسويق',
      isTimerRunning: true,
      subtasks: [],
      timeLogs: [],
      createdAt: '2026-12-20'
    },
    {
      id: 't2',
      title: 'مهمة يمنى الجارية',
      description: '',
      assignedToId: 'user-yomna',
      priority: 'medium',
      status: 'in_progress',
      dueDate: '2026-12-20',
      category: 'تسويق',
      isTimerRunning: true,
      subtasks: [],
      timeLogs: [],
      createdAt: '2026-12-20'
    },
    {
      id: 't3',
      title: 'مهمة إيمان المتوقفة',
      description: '',
      assignedToId: 'user-eman',
      priority: 'low',
      status: 'todo',
      dueDate: '2026-12-20',
      category: 'تسويق',
      isTimerRunning: false,
      subtasks: [],
      timeLogs: [],
      createdAt: '2026-12-20'
    }
  ];

  const found = findCurrentUserRunningTasks(tasks, eman);
  assert.deepEqual(found.map(t => t.id), ['t1']);
});

test('formatIdleDurationArabic formats minutes and seconds clearly', () => {
  assert.equal(formatIdleDurationArabic(45_000), '45 ثانية');
  assert.equal(formatIdleDurationArabic(10 * 60_000), '10 دقائق');
  assert.equal(formatIdleDurationArabic(11 * 60_000), '11 دقيقة');
  assert.equal(formatIdleDurationArabic(10 * 60_000 + 30_000), '10 د و 30 ث');
});
