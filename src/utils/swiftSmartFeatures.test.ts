import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCashFlowForecast,
  buildPaymentReceiptData,
  buildPaymentReceiptWhatsAppUrl,
  calculateTeamEfficiencyMetrics,
  getOverdueClientServiceFlags,
  calculateMonthOverMonthPnL,
  getDomainHostingAlerts,
  buildDailyChatDigestMessage,
  evaluateKpiTargetsAndBonuses,
  applyKpiBonusToPayroll
} from './swiftSmartFeatures';
import type {
  AttendanceRecord,
  ClientFinancialContract,
  ClientRenewal,
  CompanyExpense,
  RecurringObligation,
  Task,
  TeamMember
} from '../types/crm';

const makeMember = (id: string, name: string, salary = 10000, joinedDate = '2026-01-01'): TeamMember => ({
  id,
  name,
  employeeCode: id,
  role: 'Specialist',
  department: 'التسويق',
  email: `${id}@swift.com`,
  phone: '',
  username: id,
  password: '',
  accessLevel: 'member',
  isAccountActive: true,
  avatar: '',
  status: 'online',
  joinedDate,
  salary,
  salaryCurrency: 'ج.م',
  allowances: 0
});

test('calculateCashFlowForecast aggregates 3-month inflows vs outflows and flags deficit months', () => {
  const team = [makeMember('u1', 'سارة', 20000)];
  const contracts: ClientFinancialContract[] = [
    {
      id: 'c1',
      clientId: 'cl-1',
      clientName: 'عميل أ',
      companyName: 'شركة أ',
      serviceTitle: 'SEO',
      contractTotalValue: 60000,
      currency: 'ج.م',
      totalPaidAmount: 20000,
      remainingBalance: 40000,
      contractStartDate: '2026-12-01',
      paymentPlan: 'أقساط شهرية',
      paymentStatus: 'متبقي مبالغ',
      payments: [],
      installments: [
        { id: 'i1', installmentNumber: 1, label: 'قسط يناير', amount: 30000, dueDate: '2027-01-10', status: 'pending' },
        { id: 'i2', installmentNumber: 2, label: 'قسط مارس', amount: 10000, dueDate: '2027-03-10', status: 'pending' }
      ],
      createdAt: '2026-12-01'
    }
  ];
  const obligations: RecurringObligation[] = [
    {
      id: 'ob1',
      title: 'إيجار',
      category: 'إيجار ومقر',
      beneficiary: 'المالك',
      periodicAmount: 6000,
      currency: 'ج.م',
      frequency: 'monthly',
      startDate: '2026-01-01',
      nextDueDate: '2027-01-01',
      paidThisPeriod: false,
      paidAmountThisPeriod: 0,
      status: 'active'
    }
  ];

  const forecast = calculateCashFlowForecast({
    startMonth: '2027-01',
    monthsAhead: 3,
    openingBalance: 10000,
    contracts,
    team,
    recurringObligations: obligations
  });

  assert.equal(forecast.months.length, 3);
  assert.equal(forecast.months[0].totalInflow, 30000);
  assert.equal(forecast.months[0].totalOutflow, 26000);
  assert.equal(forecast.months[0].netCashFlow, 4000);
  assert.equal(forecast.months[1].totalInflow, 0);
  assert.equal(forecast.months[1].hasDeficit, true);
  assert.equal(forecast.earliestDeficitMonth?.monthKey, '2027-02');
});

test('buildPaymentReceiptData and WhatsApp URL contain exact paid/total/remaining', () => {
  const contract: ClientFinancialContract = {
    id: 'c1',
    clientId: 'cl-1',
    clientName: 'خالد',
    companyName: 'شركة خالد',
    serviceTitle: 'حملات تسويق',
    contractTotalValue: 30000,
    currency: 'ج.م',
    totalPaidAmount: 15000,
    remainingBalance: 15000,
    contractStartDate: '2026-12-01',
    paymentPlan: 'دفعتين',
    paymentStatus: 'متبقي مبالغ',
    whatsappNumber: '+201001234567',
    payments: [
      { id: 'p1', clientContractId: 'c1', clientName: 'خالد', amount: 10000, currency: 'ج.م', paymentDate: '2026-12-01', paymentMethod: 'تحويل بنكي', createdAt: '' },
      { id: 'p2', clientContractId: 'c1', clientName: 'خالد', amount: 5000, currency: 'ج.م', paymentDate: '2026-12-26', paymentMethod: 'فودافون كاش', createdAt: '' }
    ],
    createdAt: '2026-12-01'
  };

  const receipt = buildPaymentReceiptData(contract, contract.payments[1]);
  assert.equal(receipt.paidToday, 5000);
  assert.equal(receipt.totalPaidToDate, 15000);
  assert.equal(receipt.remainingBalance, 15000);

  const url = buildPaymentReceiptWhatsAppUrl(receipt, 'سويفت مايند');
  assert.ok(url.startsWith('https://wa.me/201001234567?text='));
  const decoded = decodeURIComponent(url);
  assert.ok(decoded.includes('5,000'));
  assert.ok(decoded.includes('15,000'));
});

test('calculateTeamEfficiencyMetrics classifies overloaded, high_roi, and underutilized accurately', () => {
  const team = [
    makeMember('u1', 'مضغوط', 10000),
    makeMember('u2', 'نجم', 10000),
    makeMember('u3', 'متاح', 10000)
  ];
  const tasks: Task[] = [
    {
      id: 't1',
      title: 'شغل مكثف',
      description: '',
      assignedToId: 'u1',
      priority: 'high',
      status: 'in_progress',
      dueDate: '2026-12-28',
      category: 'تسويق',
      subtasks: [],
      timeLogs: [
        { id: 'l1', memberId: 'u1', memberName: 'مضغوط', startDate: '2026-12-10', startTime: '09:00', endDate: '2026-12-10', endTime: '20:00', durationMinutes: 175 * 60, createdAt: '' }
      ],
      createdAt: '2026-12-01'
    },
    {
      id: 't2',
      title: 'عقد كبير',
      description: '',
      assignedToId: 'u2',
      priority: 'medium',
      status: 'completed',
      dueDate: '2026-12-20',
      category: 'تسويق',
      clientRenewalId: 'cl-big',
      subtasks: [],
      timeLogs: [
        { id: 'l2', memberId: 'u2', memberName: 'نجم', startDate: '2026-12-05', startTime: '09:00', endDate: '2026-12-05', endTime: '17:00', durationMinutes: 100 * 60, createdAt: '' }
      ],
      createdAt: '2026-12-01'
    }
  ];
  const contracts: ClientFinancialContract[] = [
    {
      id: 'fc-big',
      clientId: 'cl-big',
      clientName: 'عميل كبير',
      companyName: 'شركة كبرى',
      serviceTitle: 'SEO',
      contractTotalValue: 40000,
      currency: 'ج.م',
      totalPaidAmount: 40000,
      remainingBalance: 0,
      contractStartDate: '2026-12-01',
      paymentPlan: 'دفعة واحدة',
      paymentStatus: 'خالص بالكامل',
      payments: [],
      createdAt: '2026-12-01'
    }
  ];

  const rows = calculateTeamEfficiencyMetrics({ team, tasks, contracts, monthFilter: '2026-12', targetMonthlyHours: 160 });
  const byId = new Map(rows.map(r => [r.member.id, r]));
  assert.equal(byId.get('u1')?.status, 'overloaded');
  assert.equal(byId.get('u2')?.status, 'high_roi');
  assert.equal(byId.get('u3')?.status, 'underutilized');
});

test('getOverdueClientServiceFlags marks >10 days overdue without leaking amounts to teamSafeMessage', () => {
  const contracts: ClientFinancialContract[] = [
    {
      id: 'c1',
      clientId: 'cl-1',
      clientName: 'عميل متأخر',
      companyName: 'شركة',
      serviceTitle: 'باقة',
      contractTotalValue: 50000,
      currency: 'ج.م',
      totalPaidAmount: 10000,
      remainingBalance: 40000,
      contractStartDate: '2026-11-01',
      paymentPlan: 'أقساط شهرية',
      paymentStatus: 'متأخر في السداد',
      freezeNewTasks: true,
      installments: [
        { id: 'i1', installmentNumber: 1, label: 'القسط 1', amount: 15000, dueDate: '2026-12-10', status: 'overdue' }
      ],
      payments: [],
      createdAt: '2026-11-01'
    }
  ];

  const flags = getOverdueClientServiceFlags({ contracts, thresholdDays: 10, todayStr: '2026-12-26' });
  const flag = flags.get('cl-1');
  assert.ok(flag);
  assert.equal(flag.isDelayedOverThreshold, true);
  assert.equal(flag.isFrozen, true);
  assert.equal(flag.maxOverdueDaysAdminOnly, 16);
  assert.ok(!flag.teamSafeMessage.includes('40000') && !flag.teamSafeMessage.includes('15000'));
});

test('calculateMonthOverMonthPnL compares profit delta and detects top expense surge category', () => {
  const team = [makeMember('u1', 'علي', 10000)];
  const contracts: ClientFinancialContract[] = [
    {
      id: 'c1',
      clientId: 'cl-1',
      clientName: 'عميل',
      companyName: 'شركة',
      serviceTitle: 'باقة',
      contractTotalValue: 100000,
      currency: 'ج.م',
      totalPaidAmount: 70000,
      remainingBalance: 30000,
      contractStartDate: '2026-11-01',
      paymentPlan: 'أقساط شهرية',
      paymentStatus: 'متبقي مبالغ',
      payments: [
        { id: 'p1', clientContractId: 'c1', clientName: 'عميل', amount: 40000, currency: 'ج.م', paymentDate: '2026-11-10', paymentMethod: 'تحويل بنكي', createdAt: '' },
        { id: 'p2', clientContractId: 'c1', clientName: 'عميل', amount: 30000, currency: 'ج.م', paymentDate: '2026-12-10', paymentMethod: 'تحويل بنكي', createdAt: '' }
      ],
      createdAt: '2026-11-01'
    }
  ];
  const expenses: CompanyExpense[] = [
    { id: 'e1', title: 'إعلانات نوفمبر', amount: 2000, currency: 'ج.م', category: 'تسويق وإعلانات', date: '2026-11-05' },
    { id: 'e2', title: 'إعلانات ديسمبر', amount: 9000, currency: 'ج.م', category: 'تسويق وإعلانات', date: '2026-12-05' }
  ];

  const mom = calculateMonthOverMonthPnL({
    monthKey: '2026-12',
    team,
    clientFinancialContracts: contracts,
    companyExpenses: expenses
  });

  assert.equal(mom.alertType, 'profit_down');
  assert.equal(mom.revenue.diff, -10000);
  assert.equal(mom.topExpenseSurge?.category, 'تسويق وإعلانات');
  assert.equal(mom.topExpenseSurge?.diff, 7000);
});

test('getDomainHostingAlerts catches items expiring within 15 days and expired items', () => {
  const renewals: ClientRenewal[] = [
    {
      id: 'r1',
      clientName: 'عميل 1',
      company: 'شركة 1',
      phone: '',
      whatsappNumber: '',
      serviceName: 'موقع',
      planCycle: 'سنوي',
      amount: 5000,
      currency: 'ج.م',
      renewalDate: '2027-01-10',
      domainName: 'example.com',
      domainExpiryDate: '2027-01-05',
      hostingProvider: 'Hostinger',
      hostingExpiryDate: '2027-02-20',
      status: 'active',
      createdAt: '2026-01-01'
    }
  ];

  const alerts = getDomainHostingAlerts(renewals, '2026-12-26', 15);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].assetType, 'domain');
  assert.equal(alerts[0].daysRemaining, 10);
});

test('buildDailyChatDigestMessage includes top 3 overdue tasks and missing attendance/reports', () => {
  const team = [makeMember('u1', 'أحمد'), makeMember('u2', 'منى')];
  const tasks: Task[] = [
    { id: 't1', title: 'مهمة 1', description: '', assignedToId: 'u1', priority: 'urgent', status: 'in_progress', dueDate: '2026-12-20', category: 'تقني', subtasks: [], timeLogs: [], createdAt: '' },
    { id: 't2', title: 'مهمة سرية', description: '', assignedToId: 'u1', priority: 'urgent', status: 'todo', dueDate: '2026-12-19', category: 'إداري', isPrivate: true, subtasks: [], timeLogs: [], createdAt: '' },
    { id: 't3', title: 'مهمة 3', description: '', assignedToId: 'u2', priority: 'high', status: 'todo', dueDate: '2026-12-22', category: 'تسويق', subtasks: [], timeLogs: [{ id: 'l1', memberId: 'u2', memberName: 'منى', startDate: '2026-12-26', startTime: '09:00', endDate: '2026-12-26', endTime: '11:00', durationMinutes: 120, createdAt: '' }], createdAt: '' }
  ];
  const attendance: AttendanceRecord[] = [
    { id: 'a1', memberId: 'u2', memberName: 'منى', date: '2026-12-26', status: 'present' }
  ];

  const digest = buildDailyChatDigestMessage({
    slot: 'morning',
    tasks,
    team,
    attendanceRecords: attendance,
    todayStr: '2026-12-26',
    includePrivateTasks: false
  });

  assert.equal(digest.topOverdueTasks.length, 2);
  assert.ok(!digest.formattedMessage.includes('مهمة سرية'));
  assert.deepEqual(digest.missingAttendanceMembers.map(m => m.name), ['أحمد']);
  assert.deepEqual(digest.missingDailyReportMembers.map(m => m.name), ['أحمد']);
});

test('evaluateKpiTargetsAndBonuses + applyKpiBonusToPayroll work end-to-end', () => {
  const sales = makeMember('s1', 'ميبل', 8000);
  const contracts: ClientFinancialContract[] = [
    {
      id: 'c1',
      clientId: 'cl-1',
      clientName: 'عميل',
      companyName: 'شركة',
      serviceTitle: 'باقة',
      contractTotalValue: 60000,
      currency: 'ج.م',
      totalPaidAmount: 55000,
      remainingBalance: 5000,
      contractStartDate: '2026-12-01',
      paymentPlan: 'دفعة واحدة',
      paymentStatus: 'متبقي مبالغ',
      salesOwnerId: 's1',
      payments: [
        { id: 'p1', clientContractId: 'c1', clientName: 'عميل', amount: 55000, currency: 'ج.م', paymentDate: '2026-12-15', paymentMethod: 'تحويل بنكي', createdAt: '' }
      ],
      createdAt: '2026-12-01'
    }
  ];

  const evals = evaluateKpiTargetsAndBonuses({
    targets: [
      { id: 'kpi-1', memberId: 's1', targetType: 'sales_collection', month: '2026-12', targetValue: 50000, bonusAmount: 2500, currency: 'ج.م' }
    ],
    monthKey: '2026-12',
    team: [sales],
    contracts,
    tasks: [],
    monthlyPayrolls: []
  });

  assert.equal(evals[0].achieved, true);
  assert.equal(evals[0].actualValue, 55000);

  const payroll = applyKpiBonusToPayroll({
    member: sales,
    monthKey: '2026-12',
    bonusAmount: 2500,
    reason: 'بونص تحقيق تارجت تحصيل ديسمبر'
  });
  assert.equal(payroll.bonus, 2500);
  assert.equal(payroll.netPayable, 10500);
});
