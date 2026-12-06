import test from 'node:test';
import assert from 'node:assert/strict';
import { Lead } from '../types/crm';
import {
  getDueLeadsForUser,
  computeDailyReminderSlots,
  evaluateLeadFollowUpAlarm,
  buildLeadWhatsAppUrl,
  LeadAlarmSlot,
} from './leadFollowUpAlarm';

const maibelUser = {
  id: 'user-maibel',
  name: 'Maibel Emad',
  username: 'maibel',
  role: 'Sales Specialist',
  department: 'المبيعات',
  isSales: true,
};

const developerUser = {
  id: 'user-mariam',
  name: 'Mariam',
  username: 'Mariam',
  role: 'Web Developer',
  department: 'التطوير والتقنية',
};

const adminUser = {
  id: 'user-1',
  name: 'هدير سعيد',
  username: 'hadeer.admin',
  role: 'Admin',
};

function makeLead(overrides: Partial<Lead> = {}): Lead {
  return {
    id: 'lead-1',
    name: 'دكتور هشام',
    company: 'عيادة الأبحاث',
    title: 'مدير',
    email: 'test@example.com',
    phone: '01012345678',
    status: 'جديد',
    source: 'إعلان',
    leadScore: 85,
    assignedToId: 'user-maibel',
    estimatedValue: 15000,
    createdAt: '2026-12-01',
    followUpDate: '2026-12-06',
    followUpTime: '11:00',
    ...overrides,
  };
}

test('getDueLeadsForUser returns today and overdue leads for Maibel and hides closed/future/non-sales', () => {
  const now = new Date(2026, 11, 6, 11, 0, 0); // 2026-12-06 11:00
  const leads: Lead[] = [
    makeLead({ id: 'due-today', followUpDate: '2026-12-06', followUpTime: '11:00' }),
    makeLead({ id: 'overdue-1', followUpDate: '2026-12-04', followUpTime: '10:00' }),
    makeLead({ id: 'future-1', followUpDate: '2026-12-09' }),
    makeLead({ id: 'won-1', followUpDate: '2026-12-06', status: 'صفقة ناجحة (Won)' }),
    makeLead({ id: 'admin-only', assignedToId: 'user-1', followUpDate: '2026-12-06' }),
  ];

  const maibelDue = getDueLeadsForUser(leads, maibelUser, false, now);
  assert.deepEqual(
    maibelDue.map(d => d.lead.id),
    ['due-today', 'overdue-1']
  );
  assert.equal(maibelDue[0].isToday, true);
  assert.equal(maibelDue[1].isOverdue, true);
  assert.equal(maibelDue[1].overdueDays, 2);

  const devDue = getDueLeadsForUser(leads, developerUser, false, now);
  assert.equal(devDue.length, 0);

  const adminDue = getDueLeadsForUser(leads, adminUser, true, now);
  assert.equal(adminDue.length, 3);
});

test('computeDailyReminderSlots calculates 3 same-day reminder times around today followUpTime', () => {
  const now = new Date(2026, 11, 6, 9, 0, 0);
  const dueToday = getDueLeadsForUser(
    [makeLead({ followUpDate: '2026-12-06', followUpTime: '11:00' })],
    maibelUser,
    false,
    now
  );
  const slots = computeDailyReminderSlots(dueToday);
  // 10:00 (600), 11:00 (660), 16:00 (960)
  assert.deepEqual(slots, [600, 660, 960]);

  // Overdue-only fallback: 10:00, 13:30, 16:30
  const overdueOnly = getDueLeadsForUser(
    [makeLead({ followUpDate: '2026-12-04', followUpTime: undefined })],
    maibelUser,
    false,
    now
  );
  assert.deepEqual(computeDailyReminderSlots(overdueOnly), [600, 810, 990]);
});

test('evaluateLeadFollowUpAlarm triggers 3 separate slots across the day and respects dismissals & snooze', () => {
  const leads = [makeLead({ followUpDate: '2026-12-06', followUpTime: '11:00' })];
  const dismissed = new Set<LeadAlarmSlot>();

  // 09:30 -> before slot 1 (10:00)
  const beforeSlot1 = evaluateLeadFollowUpAlarm({
    leads,
    user: maibelUser,
    isManager: false,
    now: new Date(2026, 11, 6, 9, 30, 0),
    dismissedSlots: dismissed,
  });
  assert.equal(beforeSlot1, null);

  // 10:05 -> slot 1 triggers
  const atSlot1 = evaluateLeadFollowUpAlarm({
    leads,
    user: maibelUser,
    isManager: false,
    now: new Date(2026, 11, 6, 10, 5, 0),
    dismissedSlots: dismissed,
  });
  assert.ok(atSlot1);
  assert.equal(atSlot1.slot, 1);
  assert.equal(atSlot1.shouldTrigger, true);

  // Dismiss slot 1 -> stays quiet at 10:30
  dismissed.add(1);
  const afterSlot1Dismissed = evaluateLeadFollowUpAlarm({
    leads,
    user: maibelUser,
    isManager: false,
    now: new Date(2026, 11, 6, 10, 30, 0),
    dismissedSlots: dismissed,
  });
  assert.equal(afterSlot1Dismissed, null);

  // 11:00 -> slot 2 triggers!
  const atSlot2 = evaluateLeadFollowUpAlarm({
    leads,
    user: maibelUser,
    isManager: false,
    now: new Date(2026, 11, 6, 11, 0, 0),
    dismissedSlots: dismissed,
  });
  assert.ok(atSlot2);
  assert.equal(atSlot2.slot, 2);

  // Snooze until 11:15 -> quiet at 11:05, rings again at 11:16
  const snoozeUntil = new Date(2026, 11, 6, 11, 15, 0).getTime();
  assert.equal(
    evaluateLeadFollowUpAlarm({
      leads,
      user: maibelUser,
      isManager: false,
      now: new Date(2026, 11, 6, 11, 5, 0),
      dismissedSlots: dismissed,
      snoozeUntilMs: snoozeUntil,
    }),
    null
  );
  const afterSnooze = evaluateLeadFollowUpAlarm({
    leads,
    user: maibelUser,
    isManager: false,
    now: new Date(2026, 11, 6, 11, 16, 0),
    dismissedSlots: dismissed,
    snoozeUntilMs: snoozeUntil,
  });
  assert.ok(afterSnooze);
  assert.equal(afterSnooze.slot, 2);

  // Dismiss slot 2 -> 16:05 triggers slot 3!
  dismissed.add(2);
  const atSlot3 = evaluateLeadFollowUpAlarm({
    leads,
    user: maibelUser,
    isManager: false,
    now: new Date(2026, 11, 6, 16, 5, 0),
    dismissedSlots: dismissed,
  });
  assert.ok(atSlot3);
  assert.equal(atSlot3.slot, 3);
  assert.equal(atSlot3.isUrgent, true);
});

test('buildLeadWhatsAppUrl normalizes Egyptian mobile numbers cleanly', () => {
  const url = buildLeadWhatsAppUrl('010-1234-5678', 'أحمد');
  assert.ok(url);
  assert.ok(url.startsWith('https://wa.me/201012345678?text='));
  assert.equal(buildLeadWhatsAppUrl('123'), null);
});
