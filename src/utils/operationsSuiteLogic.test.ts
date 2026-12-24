import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeSubscriptions,
  buildDefaultOffboardingItems,
  computeBudgetUsage,
  computeEmployeeLoanSummary,
  computeMonthlyClientReport,
  computePriceHealthChecks,
  computeQuoteTotals,
  expandLeaveRequestToDates,
  findStaleLeads,
  getMonthlyLoanDeduction,
  buildQuoteInstallments
} from './operationsSuiteLogic.js';

test('loans summary and monthly payroll deduction ignore pending and rejected items', () => {
  const loans = [
    {
      id: 'l1',
      memberId: 'u1',
      memberName: 'Ahmed',
      type: 'loan' as const,
      amount: 1000,
      settledAmount: 200,
      currency: 'ج.م',
      deductMonth: '2026-12',
      requestDate: '2026-12-01',
      reason: 'سلفة',
      status: 'approved' as const,
      createdAt: '2026-12-01'
    },
    {
      id: 'l2',
      memberId: 'u1',
      memberName: 'Ahmed',
      type: 'custody' as const,
      amount: 500,
      settledAmount: 0,
      currency: 'ج.م',
      deductMonth: '2026-12',
      requestDate: '2026-12-02',
      reason: 'عهدة',
      status: 'pending' as const,
      createdAt: '2026-12-02'
    },
    {
      id: 'l3',
      memberId: 'u1',
      memberName: 'Ahmed',
      type: 'loan' as const,
      amount: 400,
      settledAmount: 0,
      currency: 'ج.م',
      deductMonth: '2026-12',
      requestDate: '2026-12-03',
      reason: 'مرفوضة',
      status: 'rejected' as const,
      createdAt: '2026-12-03'
    }
  ];

  const summary = computeEmployeeLoanSummary(loans, 'u1');
  assert.equal(summary.totalApproved, 1000);
  assert.equal(summary.outstandingBalance, 800);
  assert.equal(summary.pendingCount, 1);
  assert.equal(getMonthlyLoanDeduction(loans, 'u1', '2026-12'), 800);
  assert.equal(getMonthlyLoanDeduction(loans, 'u1', '2027-01'), 0);
});

test('expandLeaveRequestToDates expands multi-day leave inclusively', () => {
  const dates = expandLeaveRequestToDates({ date: '2026-12-10', endDate: '2026-12-12' });
  assert.deepEqual(dates, ['2026-12-10', '2026-12-11', '2026-12-12']);
});

test('computeQuoteTotals and buildQuoteInstallments handle discounts and rounding accurately', () => {
  const totals = computeQuoteTotals(
    [
      { id: '1', title: 'إدارة سوشيال ميديا', quantity: 1, unitPrice: 5000 },
      { id: '2', title: 'حملات إعلانية', quantity: 2, unitPrice: 2500 }
    ],
    500
  );
  assert.equal(totals.subtotal, 10000);
  assert.equal(totals.discount, 500);
  assert.equal(totals.totalAmount, 9500);

  const installments = buildQuoteInstallments(9500, 3, '2026-12-01');
  assert.equal(installments.length, 3);
  const sum = installments.reduce((s, i) => s + i.amount, 0);
  assert.equal(Math.round(sum * 100) / 100, 9500);
});

test('computeMonthlyClientReport aggregates completion rate, hours, and deliverables', () => {
  const report = computeMonthlyClientReport(
    [
      {
        id: 't1',
        title: 'تصميم 10 بوستات',
        description: '',
        assignedToId: 'u1',
        priority: 'medium',
        status: 'completed',
        dueDate: '2026-12-10',
        completedAt: '2026-12-09',
        category: 'تسويق',
        totalLoggedMinutes: 180,
        timeLogs: [],
        subtasks: [],
        clientRenewalId: 'c1',
        clientName: 'شركة النور',
        createdAt: '2026-12-01'
      },
      {
        id: 't2',
        title: 'تقرير الأداء',
        description: '',
        assignedToId: 'u1',
        priority: 'medium',
        status: 'in_progress',
        dueDate: '2026-12-20',
        category: 'تسويق',
        totalLoggedMinutes: 60,
        timeLogs: [],
        subtasks: [],
        clientRenewalId: 'c1',
        clientName: 'شركة النور',
        createdAt: '2026-12-05'
      }
    ],
    { id: 'c1', clientName: 'شركة النور', company: 'النور', serviceName: 'سوشيال ميديا' },
    '2026-12'
  );
  assert.equal(report.totalTasks, 2);
  assert.equal(report.completedTasks, 1);
  assert.equal(report.completionRate, 50);
  assert.equal(report.totalHours, 4);
  assert.ok(report.whatsAppMessage.includes('شركة النور'));
});

test('computeBudgetUsage flags 80% warning and 100% exceeded', () => {
  const rows = computeBudgetUsage(
    [
      { id: 'e1', title: 'إعلانات', amount: 8500, currency: 'ج.م', category: 'تسويق وإعلانات', date: '2026-12-05' },
      { id: 'e2', title: 'سيرفر', amount: 2200, currency: 'ج.م', category: 'سيرفرات وأدوات تقنية', date: '2026-12-06' }
    ],
    [
      { id: 'b1', category: 'تسويق وإعلانات', monthlyLimit: 10000, currency: 'ج.م', alertThresholdPercent: 80, updatedAt: '' },
      { id: 'b2', category: 'سيرفرات وأدوات تقنية', monthlyLimit: 2000, currency: 'ج.م', alertThresholdPercent: 80, updatedAt: '' }
    ],
    '2026-12'
  );
  const ads = rows.find(r => r.category === 'تسويق وإعلانات');
  const tech = rows.find(r => r.category === 'سيرفرات وأدوات تقنية');
  assert.equal(ads?.status, 'warning');
  assert.equal(tech?.status, 'exceeded');
});

test('analyzeSubscriptions normalizes yearly cost and detects unused waste & expiring soon', () => {
  const result = analyzeSubscriptions(
    [
      {
        id: 's1',
        toolName: 'Canva Pro',
        category: 'أدوات التصميم',
        cost: 1200,
        currency: 'ج.م',
        billingCycle: 'yearly',
        renewalDate: '2026-12-30',
        linkedClientIds: [],
        status: 'unused',
        createdAt: '2026-01-01'
      },
      {
        id: 's2',
        toolName: 'ChatGPT Plus',
        category: 'ذكاء اصطناعي',
        cost: 1000,
        currency: 'ج.م',
        billingCycle: 'monthly',
        renewalDate: '2027-02-01',
        linkedClientIds: ['c1'],
        status: 'active',
        createdAt: '2026-01-01'
      }
    ],
    '2026-12-24'
  );
  assert.equal(result.monthlyNormalizedTotal, 1100);
  assert.equal(result.wastedMonthlyTotal, 100);
  assert.equal(result.expiringSoon.length, 1);
  assert.equal(result.expiringSoon[0].toolName, 'Canva Pro');
});

test('computePriceHealthChecks flags stale 1-year contract and overworked client', () => {
  const alerts = computePriceHealthChecks(
    [
      {
        id: 'c1',
        clientName: 'متجر الأمل',
        company: 'الأمل',
        phone: '',
        whatsappNumber: '',
        serviceName: 'إدارة حسابات',
        planCycle: 'شهري',
        amount: 3000,
        currency: 'ج.م',
        renewalDate: '2027-01-01',
        startDate: '2025-10-01',
        status: 'active',
        createdAt: '2025-10-01'
      }
    ],
    [
      {
        id: 't1',
        title: 'حملات مكثفة',
        description: '',
        assignedToId: 'u1',
        priority: 'high',
        status: 'completed',
        dueDate: '2026-12-10',
        category: 'تسويق',
        totalLoggedMinutes: 1200, // 20 hours * 150 = 3000 labor cost
        timeLogs: [],
        subtasks: [],
        clientRenewalId: 'c1',
        clientName: 'متجر الأمل',
        createdAt: '2026-12-01'
      }
    ],
    [],
    [
      {
        id: 'u1',
        name: 'Ali',
        employeeCode: '1',
        role: 'Marketer',
        department: 'التسويق',
        email: '',
        phone: '',
        username: 'ali',
        password: '123',
        accessLevel: 'member',
        isAccountActive: true,
        avatar: '',
        status: 'online',
        joinedDate: '2025-01-01',
        salary: 24000 // 150/hr
      }
    ],
    '2026-12-24'
  );
  assert.equal(alerts.length, 1);
  assert.ok(alerts[0].flags.includes('overworked'));
  assert.ok(alerts[0].flags.includes('stale_price'));
});

test('findStaleLeads excludes won/unqualified/converted and flags idle leads', () => {
  const stale = findStaleLeads(
    [
      {
        id: 'l1',
        name: 'سارة',
        company: 'شركة سارة',
        title: '',
        email: '',
        phone: '01001234567',
        status: 'مهتم',
        source: 'فيسبوك',
        leadScore: 70,
        assignedToId: 'u1',
        estimatedValue: 5000,
        createdAt: '2026-12-15',
        lastContactedAt: '2026-12-18'
      },
      {
        id: 'l2',
        name: 'كريم',
        company: '',
        title: '',
        email: '',
        phone: '',
        status: 'صفقة ناجحة (Won)',
        source: 'واتساب',
        leadScore: 95,
        assignedToId: 'u1',
        estimatedValue: 8000,
        createdAt: '2026-12-01'
      }
    ],
    3,
    '2026-12-24'
  );
  assert.equal(stale.length, 1);
  assert.equal(stale[0].daysIdle, 6);
  assert.ok(stale[0].whatsAppMessage.includes('سارة'));
});

test('buildDefaultOffboardingItems auto-reflects open tasks and unpaid balance', () => {
  const items = buildDefaultOffboardingItems(4, 2500, 'ج.م');
  assert.equal(items.length, 5);
  assert.equal(items.find(i => i.key === 'settle_balance')?.completed, false);
  assert.equal(items.find(i => i.key === 'close_tasks')?.completed, false);
});
