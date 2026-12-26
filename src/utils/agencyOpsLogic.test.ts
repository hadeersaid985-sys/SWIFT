import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeKeywordRankDelta,
  summarizeBacklinks,
  computeLaunchQaProgress,
  DEFAULT_LAUNCH_QA_ITEMS,
  evaluateSslBackupStatus,
  computeOnboardingProgress,
  DEFAULT_ONBOARDING_ITEMS,
  computeClientHealthScores,
  buildCompanyPulseSnapshot
} from './agencyOpsLogic.js';
import type { ClientFinancialContract, ClientRenewal, Task, TeamMember } from '../types/crm.js';

test('keyword rank delta recognizes improvement when rank number drops', () => {
  assert.deepEqual(computeKeywordRankDelta({ rankStart: 15, rankEnd: 6 }), { delta: 9, direction: 'up' });
  assert.deepEqual(computeKeywordRankDelta({ rankStart: 4, rankEnd: 10 }), { delta: -6, direction: 'down' });
  assert.deepEqual(computeKeywordRankDelta({ rankStart: 3, rankEnd: 3 }), { delta: 0, direction: 'flat' });
  assert.deepEqual(computeKeywordRankDelta({ rankStart: undefined, rankEnd: 5 }), { delta: null, direction: 'unknown' });
});

test('backlinks summary counts active, pending, and lost cleanly', () => {
  const s = summarizeBacklinks([
    { id: '1', clientId: 'c1', clientName: 'a', month: '2026-12', sourceDomain: 'x.com', backlinkUrl: 'https://x.com', status: 'active', updatedAt: '' },
    { id: '2', clientId: 'c1', clientName: 'a', month: '2026-12', sourceDomain: 'y.com', backlinkUrl: 'https://y.com', status: 'pending', updatedAt: '' },
    { id: '3', clientId: 'c1', clientName: 'a', month: '2026-12', sourceDomain: 'z.com', backlinkUrl: 'https://z.com', status: 'lost', updatedAt: '' }
  ]);
  assert.deepEqual(s, { total: 3, active: 1, pending: 1, lost: 1 });
});

test('launch QA and onboarding calculate progress accurately', () => {
  const qaItems = DEFAULT_LAUNCH_QA_ITEMS.map((i, idx) => ({ ...i, done: idx < 4 }));
  const qa = computeLaunchQaProgress({ items: qaItems });
  assert.equal(qa.percent, 50);
  assert.equal(qa.readyToLaunch, false);

  const obItems = DEFAULT_ONBOARDING_ITEMS.map(i => ({ ...i, done: true }));
  const ob = computeOnboardingProgress({ items: obItems });
  assert.equal(ob.percent, 100);
  assert.equal(ob.complete, true);
});

test('SSL and backup evaluator flags expiring certificates and overdue backups', () => {
  const st = evaluateSslBackupStatus(
    {
      id: 's1', clientId: 'c1', clientName: 'عميل', domain: 'example.com',
      sslExpiryDate: '2026-12-30', backupFrequency: 'monthly', lastBackupDate: '2026-11-10', updatedAt: ''
    },
    '2026-12-26'
  );
  assert.equal(st.sslDaysLeft, 4);
  assert.equal(st.sslStatus, 'warning');
  assert.equal(st.backupStatus, 'overdue');
  assert.equal(st.needsAttention, true);
});

test('client health score ranks overdue/risky clients as red and healthy clients as green', () => {
  const clients: ClientRenewal[] = [
    { id: 'c-good', clientName: 'سليم', company: 'شركة سليم', serviceName: 'سوشيال', amount: 5000, currency: 'ج.م', planCycle: 'شهري', renewalDate: '2027-02-01', status: 'active' } as unknown as ClientRenewal,
    { id: 'c-risk', clientName: 'خطر', company: 'شركة خطر', serviceName: 'سيو', amount: 8000, currency: 'ج.م', planCycle: 'شهري', renewalDate: '2026-12-20', status: 'active' } as unknown as ClientRenewal
  ];
  const contracts: ClientFinancialContract[] = [
    {
      id: 'ct1', clientId: 'c-risk', clientName: 'خطر', companyName: 'شركة خطر', serviceTitle: 'سيو',
      contractTotalValue: 8000, currency: 'ج.م', totalPaidAmount: 0, remainingBalance: 8000,
      contractStartDate: '2026-11-01', paymentPlan: 'أقساط شهرية', paymentStatus: 'متأخر في السداد',
      installments: [{ id: 'i1', installmentNumber: 1, label: 'قسط 1', dueDate: '2026-12-01', amount: 4000, status: 'overdue' }],
      payments: [], createdAt: ''
    } as unknown as ClientFinancialContract
  ];
  const tasks: Task[] = [
    { id: 't1', title: 'مهمة متأخرة', company: 'شركة خطر', status: 'in_progress', dueDate: '2026-12-10', assignedToId: 'u1' } as unknown as Task
  ];
  const scores = computeClientHealthScores({
    clients, contracts, tasks, posts: [], sslBackups: [], todayIso: '2026-12-26'
  });
  assert.equal(scores[0].clientId, 'c-risk');
  assert.equal(scores[0].level, 'red');
  assert.equal(scores[1].clientId, 'c-good');
  assert.equal(scores[1].level, 'green');
});

test('company pulse aggregates cash, overdue installments, deliveries, and team workload', () => {
  const pulse = buildCompanyPulseSnapshot({
    month: '2026-12',
    todayIso: '2026-12-26',
    clients: [{ id: 'c1', clientName: 'ع1', company: 'شركة 1', renewalDate: '2027-01-20' } as unknown as ClientRenewal],
    contracts: [
      {
        id: 'ct1', clientId: 'c1',
        payments: [{ id: 'p1', paymentDate: '2026-12-05', amount: 15000 }],
        installments: [{ id: 'i1', dueDate: '2026-12-10', amount: 5000, status: 'overdue' }]
      } as unknown as ClientFinancialContract
    ],
    expenses: [{ id: 'e1', date: '2026-12-08', amount: 3000 } as unknown as any],
    payrolls: [{ id: 'pr1', month: '2026-12', netPayable: 7000 } as unknown as any],
    tasks: [
      { id: 't1', assignedToId: 'u1', status: 'in_progress', dueDate: '2026-12-26', timeLogs: [{ memberId: 'u1', startDate: '2026-12-12', durationMinutes: 120 }] } as unknown as Task,
      { id: 't2', assignedToId: 'u1', status: 'in_progress', dueDate: '2026-12-20', timeLogs: [] } as unknown as Task
    ],
    team: [{ id: 'u1', name: 'محمود', role: 'مصمم', salary: 7000 } as unknown as TeamMember],
    posts: [{ id: 'po1', clientId: 'c1', publishDate: '2026-12-26', workflowStage: 'scheduled', status: 'approved' } as unknown as any],
    sslBackups: []
  });

  assert.equal(pulse.collectedThisMonth, 15000);
  assert.equal(pulse.expensesThisMonth, 3000);
  assert.equal(pulse.salariesThisMonth, 7000);
  assert.equal(pulse.netCashThisMonth, 5000);
  assert.equal(pulse.overdueInstallmentsCount, 1);
  assert.equal(pulse.overdueInstallmentsTotal, 5000);
  assert.equal(pulse.tasksDueTodayCount, 1);
  assert.equal(pulse.tasksOverdueCount, 1);
  assert.equal(pulse.postsDueTodayCount, 1);
  assert.equal(pulse.teamWorkload[0].loggedHoursThisMonth, 2);
});
