import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isStrictAdminUser,
  isEmployeeActiveInMonth,
  calculatePayrollForMonth,
  generateInstallmentSchedule,
  recalculateContractFinancials,
  calculateSwiftProfitLossForMonth,
  buildSwiftProfitLossSeries
} from './swiftFinanceLogic';
import type { TeamMember, ClientFinancialContract, CompanyExpense } from '../types/crm';

const makeMember = (id: string, name: string, joinedDate: string, salary: number, allowances = 0, accessLevel: TeamMember['accessLevel'] = 'member'): TeamMember => ({
  id,
  name,
  employeeCode: id,
  role: 'Staff',
  department: 'التسويق',
  email: `${id}@swift.com`,
  phone: '',
  username: id,
  password: '',
  accessLevel,
  isAccountActive: true,
  avatar: '',
  status: 'online',
  joinedDate,
  salary,
  salaryCurrency: 'ج.م',
  allowances
});

test('isStrictAdminUser allows only admin role or root admin IDs', () => {
  assert.equal(isStrictAdminUser({ id: 'user-1', accessLevel: 'admin' }), true);
  assert.equal(isStrictAdminUser({ id: 'user-x', accessLevel: 'admin' }), true);
  assert.equal(isStrictAdminUser({ id: 'user-mgr', accessLevel: 'manager' }), false);
  assert.equal(isStrictAdminUser({ id: 'user-amira', accessLevel: 'member' }), false);
  assert.equal(isStrictAdminUser(null), false);
});

test('calculatePayrollForMonth only counts employees who started on or before that month', () => {
  const team = [
    makeMember('u1', 'هدير', '2026-01-15', 15000, 0, 'admin'),
    makeMember('u2', 'آية', '2026-09-01', 7000, 500),
    makeMember('u3', 'إسلام', '2026-11-10', 8000, 0)
  ];

  assert.equal(isEmployeeActiveInMonth(team[2], '2026-10'), false);
  assert.equal(isEmployeeActiveInMonth(team[2], '2026-11'), true);

  const oct = calculatePayrollForMonth(team, '2026-10');
  assert.equal(oct.activeCount, 2);
  assert.equal(oct.inactiveCount, 1);
  assert.equal(oct.totalActiveNet, 22500);

  const nov = calculatePayrollForMonth(team, '2026-11');
  assert.equal(nov.activeCount, 3);
  assert.equal(nov.totalActiveNet, 30500);
});

test('generateInstallmentSchedule splits contract value accurately with upfront payment', () => {
  const schedule = generateInstallmentSchedule({
    contractId: 'fc-1',
    totalValue: 30000,
    paidUpfront: 10000,
    installmentCount: 3,
    startDate: '2026-10-01',
    firstDueDate: '2026-11-01',
    todayStr: '2026-12-01'
  });

  assert.equal(schedule.length, 3);
  assert.equal(schedule[0].amount, 10000);
  assert.equal(schedule[0].status, 'paid');
  assert.equal(schedule[0].paidDate, '2026-10-01');
  assert.equal(schedule[1].amount, 10000);
  assert.equal(schedule[1].dueDate, '2026-11-01');
  assert.equal(schedule[1].status, 'overdue');
  assert.equal(schedule[2].amount, 10000);
  assert.equal(schedule[2].dueDate, '2026-12-01');
  assert.equal(schedule[2].status, 'pending');
});

test('recalculateContractFinancials updates installment paidDate, remainingBalance, and status', () => {
  const contract: ClientFinancialContract = {
    id: 'fc-9',
    clientId: 'c-9',
    clientName: 'عميل تجريبي',
    companyName: 'شركة النور',
    serviceTitle: 'SEO',
    contractTotalValue: 20000,
    currency: 'ج.م',
    totalPaidAmount: 0,
    remainingBalance: 20000,
    contractStartDate: '2026-10-01',
    paymentPlan: 'دفعتين',
    paymentStatus: 'متبقي مبالغ',
    installments: [
      { id: 'i1', installmentNumber: 1, label: 'القسط 1', amount: 10000, dueDate: '2026-10-01', status: 'pending' },
      { id: 'i2', installmentNumber: 2, label: 'القسط 2', amount: 10000, dueDate: '2026-11-01', status: 'pending' }
    ],
    payments: [
      {
        id: 'p1',
        clientContractId: 'fc-9',
        clientName: 'عميل تجريبي',
        amount: 10000,
        currency: 'ج.م',
        paymentDate: '2026-10-05',
        paymentMethod: 'تحويل بنكي',
        installmentId: 'i1',
        installmentNumber: 1,
        createdAt: '2026-10-05T10:00:00Z'
      }
    ],
    createdAt: '2026-10-01'
  };

  const recalc = recalculateContractFinancials(contract, '2026-10-20');
  assert.equal(recalc.totalPaidAmount, 10000);
  assert.equal(recalc.remainingBalance, 10000);
  assert.equal(recalc.installments?.[0].status, 'paid');
  assert.equal(recalc.installments?.[0].paidDate, '2026-10-05');
  assert.equal(recalc.installments?.[1].status, 'pending');
  assert.equal(recalc.nextPaymentDueDate, '2026-11-01');
  assert.equal(recalc.paymentStatus, 'متبقي مبالغ');
});

test('Swift Profit & Loss calculates exact profit and loss using active salaries by month', () => {
  const team = [
    makeMember('u1', 'هدير', '2026-01-01', 15000),
    makeMember('u2', 'أحمد', '2026-11-01', 10000)
  ];
  const contracts: ClientFinancialContract[] = [
    {
      id: 'fc-1',
      clientId: 'c1',
      clientName: 'عميل 1',
      companyName: 'شركة 1',
      serviceTitle: 'تسويق',
      contractTotalValue: 40000,
      currency: 'ج.م',
      totalPaidAmount: 40000,
      remainingBalance: 0,
      contractStartDate: '2026-10-01',
      paymentPlan: 'دفعتين',
      paymentStatus: 'خالص بالكامل',
      payments: [
        { id: 'p1', clientContractId: 'fc-1', clientName: 'عميل 1', amount: 25000, currency: 'ج.م', paymentDate: '2026-10-10', paymentMethod: 'تحويل بنكي', createdAt: '' },
        { id: 'p2', clientContractId: 'fc-1', clientName: 'عميل 1', amount: 15000, currency: 'ج.م', paymentDate: '2026-11-10', paymentMethod: 'فودافون كاش', createdAt: '' }
      ],
      createdAt: '2026-10-01'
    }
  ];
  const expenses: CompanyExpense[] = [
    { id: 'e1', title: 'إيجار', category: 'إيجار ومقر', amount: 5000, currency: 'ج.م', date: '2026-10-01' },
    { id: 'e2', title: 'إيجار', category: 'إيجار ومقر', amount: 5000, currency: 'ج.م', date: '2026-11-01' }
  ];

  // October: Rev 25000 - (Sal 15000 + Exp 5000) = +5000 profit
  const oct = calculateSwiftProfitLossForMonth({
    monthKey: '2026-10',
    team,
    clientFinancialContracts: contracts,
    companyExpenses: expenses
  });
  assert.equal(oct.collectedRevenue, 25000);
  assert.equal(oct.salariesExpense, 15000);
  assert.equal(oct.operatingExpenses, 5000);
  assert.equal(oct.netProfit, 5000);
  assert.equal(oct.status, 'profit');

  // November: Rev 15000 - (Sal 25000 + Exp 5000) = -15000 loss
  const series = buildSwiftProfitLossSeries({
    months: ['2026-10', '2026-11'],
    team,
    clientFinancialContracts: contracts,
    companyExpenses: expenses
  });
  assert.equal(series.rows[1].salariesExpense, 25000);
  assert.equal(series.rows[1].netProfit, -15000);
  assert.equal(series.rows[1].status, 'loss');
  assert.equal(series.totals.collectedRevenue, 40000);
  assert.equal(series.totals.salariesExpense, 40000);
  assert.equal(series.totals.operatingExpenses, 10000);
  assert.equal(series.totals.netProfit, -10000);
  assert.equal(series.totals.status, 'loss');
});

test('calculatePayrollForMonth respects saved MonthlyPayrollRecord bonus, allowances, deductions, and paid status', () => {
  const team = [
    makeMember('u1', 'هدير', '2026-01-01', 15000, 0, 'admin'),
    makeMember('u2', 'آية', '2026-06-01', 8000, 500)
  ];
  const saved = [
    {
      id: 'pay-u2-2026-12',
      memberId: 'u2',
      memberName: 'آية',
      month: '2026-12',
      baseSalary: 8000,
      salaryCurrency: 'ج.م',
      allowances: 500,
      bonus: 1000,
      attendedDays: 22,
      absentDays: 0,
      lateMinutes: 0,
      absenceDeduction: 0,
      delayDeduction: 0,
      otherDeductions: 300,
      totalDeductions: 300,
      netPayable: 9200,
      paymentStatus: 'paid' as const,
      paidAt: '2026-12-28',
      paymentMethod: 'تحويل بنكي'
    }
  ];

  const dec = calculatePayrollForMonth(team, '2026-12', saved);
  const ayaRow = dec.rows.find(r => r.member.id === 'u2');
  assert.ok(ayaRow);
  assert.equal(ayaRow.bonuses, 1000);
  assert.equal(ayaRow.allowances, 500);
  assert.equal(ayaRow.deductions, 300);
  assert.equal(ayaRow.netSalary, 9200);
  assert.equal(ayaRow.isPaid, true);
  assert.equal(ayaRow.paidAt, '2026-12-28');
  assert.equal(dec.totalPaidNet, 9200);
  assert.equal(dec.totalActiveNet, 24200);
  assert.equal(dec.totalUnpaidNet, 15000);
});
