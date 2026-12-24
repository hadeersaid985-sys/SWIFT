import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateClientProfitabilityList,
  getInstallmentAlerts,
  buildInstallmentWhatsAppUrl,
  calculateCashSalesCommissionsForMonth,
  computeAttendancePayrollAdjustment
} from './swiftFinanceExtras';
import { calculateSwiftProfitLossForMonth } from './swiftFinanceLogic';
import type {
  AttendanceRecord,
  ClientFinancialContract,
  CompanyExpense,
  Task,
  TeamMember
} from '../types/crm';

const makeMember = (id: string, name: string, salary: number, joinedDate = '2026-01-01'): TeamMember => ({
  id,
  name,
  employeeCode: id,
  role: 'Staff',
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

test('calculateClientProfitabilityList computes revenue minus labor, direct expenses, and cash commission', () => {
  const team = [makeMember('u1', 'آية', 16000)]; // 100 EGP/hour at 160h/month
  const contracts: ClientFinancialContract[] = [
    {
      id: 'fc-1',
      clientId: 'cl-1',
      clientName: 'عميل رابح',
      companyName: 'شركة أ',
      serviceTitle: 'SEO',
      contractTotalValue: 30000,
      currency: 'ج.م',
      totalPaidAmount: 20000,
      remainingBalance: 10000,
      contractStartDate: '2026-12-01',
      paymentPlan: 'أقساط شهرية',
      paymentStatus: 'متبقي مبالغ',
      salesOwnerName: 'محمد',
      commissionRatePercent: 10, // 10% of 20000 collected = 2000
      payments: [
        { id: 'p1', clientContractId: 'fc-1', clientName: 'عميل رابح', amount: 20000, currency: 'ج.م', paymentDate: '2026-12-05', paymentMethod: 'تحويل بنكي', createdAt: '' }
      ],
      createdAt: '2026-12-01'
    }
  ];
  const tasks: Task[] = [
    {
      id: 't1',
      title: 'مقالات سيو',
      description: '',
      assignedToId: 'u1',
      priority: 'medium',
      status: 'completed',
      dueDate: '2026-12-10',
      category: 'تسويق',
      clientRenewalId: 'cl-1',
      clientName: 'عميل رابح',
      subtasks: [],
      timeLogs: [
        { id: 'l1', memberId: 'u1', memberName: 'آية', startDate: '2026-12-06', startTime: '09:00', endDate: '2026-12-06', endTime: '19:00', durationMinutes: 600, createdAt: '' } // 10h = 1000 EGP
      ],
      createdAt: '2026-12-01'
    }
  ];
  const expenses: CompanyExpense[] = [
    { id: 'e1', title: 'باك لينكس للعميل', amount: 3000, currency: 'ج.م', category: 'تسويق وإعلانات', date: '2026-12-08', expenseScope: 'client', clientId: 'cl-1', clientName: 'عميل رابح' },
    { id: 'e2', title: 'إيجار عام', amount: 5000, currency: 'ج.م', category: 'إيجار ومقر', date: '2026-12-01', expenseScope: 'general' }
  ];

  const rows = calculateClientProfitabilityList({ contracts, tasks, team, companyExpenses: expenses });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].collectedRevenue, 20000);
  assert.equal(rows[0].totalHours, 10);
  assert.equal(rows[0].laborCost, 1000);
  assert.equal(rows[0].directExpenses, 3000);
  assert.equal(rows[0].salesCommission, 2000);
  assert.equal(rows[0].netProfit, 14000);
  assert.equal(rows[0].status, 'profit');
});

test('getInstallmentAlerts detects overdue and due-soon installments and builds WhatsApp URL', () => {
  const contracts: ClientFinancialContract[] = [
    {
      id: 'fc-1',
      clientId: 'cl-1',
      clientName: 'عميل 1',
      companyName: 'شركة 1',
      serviceTitle: 'سوشيال',
      contractTotalValue: 30000,
      currency: 'ج.م',
      totalPaidAmount: 10000,
      remainingBalance: 20000,
      contractStartDate: '2026-11-01',
      paymentPlan: 'أقساط شهرية',
      paymentStatus: 'متأخر في السداد',
      whatsappNumber: '+201012345678',
      installments: [
        { id: 'i1', installmentNumber: 1, label: 'القسط 1', amount: 10000, dueDate: '2026-11-01', status: 'paid', paidDate: '2026-11-01' },
        { id: 'i2', installmentNumber: 2, label: 'القسط 2', amount: 10000, dueDate: '2026-12-20', status: 'overdue' },
        { id: 'i3', installmentNumber: 3, label: 'القسط 3', amount: 10000, dueDate: '2026-12-26', status: 'pending' },
        { id: 'i4', installmentNumber: 4, label: 'القسط 4', amount: 10000, dueDate: '2027-01-20', status: 'pending' }
      ],
      payments: [],
      createdAt: '2026-11-01'
    }
  ];

  const alerts = getInstallmentAlerts(contracts, '2026-12-24', 3);
  assert.equal(alerts.overdue.length, 1);
  assert.equal(alerts.overdue[0].label, 'القسط 2');
  assert.equal(alerts.overdue[0].daysDiff, -4);
  assert.equal(alerts.dueSoon.length, 1);
  assert.equal(alerts.dueSoon[0].label, 'القسط 3');
  assert.equal(alerts.dueSoon[0].daysDiff, 2);

  const waUrl = buildInstallmentWhatsAppUrl(alerts.overdue[0], 'سويفت');
  assert.ok(waUrl.startsWith('https://wa.me/201012345678?text='));
});

test('cash-basis sales commission flows into Swift Profit & Loss', () => {
  const team = [makeMember('u1', 'هدير', 10000)];
  const contracts: ClientFinancialContract[] = [
    {
      id: 'fc-2',
      clientId: 'cl-2',
      clientName: 'عميل سيلز',
      companyName: 'شركة س',
      serviceTitle: 'موقع',
      contractTotalValue: 50000,
      currency: 'ج.م',
      totalPaidAmount: 20000,
      remainingBalance: 30000,
      contractStartDate: '2026-12-01',
      paymentPlan: 'دفعتين',
      paymentStatus: 'متبقي مبالغ',
      salesOwnerName: 'سارة',
      commissionRatePercent: 10,
      payments: [
        { id: 'p1', clientContractId: 'fc-2', clientName: 'عميل سيلز', amount: 20000, currency: 'ج.م', paymentDate: '2026-12-10', paymentMethod: 'كاش نقدياً', createdAt: '' }
      ],
      createdAt: '2026-12-01'
    }
  ];

  const comm = calculateCashSalesCommissionsForMonth(contracts, '2026-12');
  assert.equal(comm.total, 2000); // 10% of 20000 collected, NOT 50000 contract!

  const pnl = calculateSwiftProfitLossForMonth({
    monthKey: '2026-12',
    team,
    clientFinancialContracts: contracts,
    companyExpenses: []
  });
  assert.equal(pnl.collectedRevenue, 20000);
  assert.equal(pnl.salesCommissionsExpense, 2000);
  assert.equal(pnl.salariesExpense, 10000);
  assert.equal(pnl.netProfit, 8000);
});

test('computeAttendancePayrollAdjustment deducts unexcused absences and late minutes while preserving bonus', () => {
  const member = makeMember('u2', 'خالد', 22000); // 1000 EGP/day at 22 days
  const attendance: AttendanceRecord[] = [
    { id: 'a1', memberId: 'u2', memberName: 'خالد', date: '2026-12-01', status: 'absent', isExcused: false },
    { id: 'a2', memberId: 'u2', memberName: 'خالد', date: '2026-12-02', status: 'absent', isExcused: true }, // excused -> no deduction
    { id: 'a3', memberId: 'u2', memberName: 'خالد', date: '2026-12-03', status: 'late', lateMinutes: 48, isExcused: false }, // 48/480 = 0.1 day = 100 EGP
    { id: 'a4', memberId: 'u2', memberName: 'خالد', date: '2026-12-04', status: 'present' }
  ];

  const rec = computeAttendancePayrollAdjustment({
    member,
    monthKey: '2026-12',
    attendanceRecords: attendance,
    existingPayroll: {
      id: 'pay-u2-2026-12',
      memberId: 'u2',
      memberName: 'خالد',
      month: '2026-12',
      baseSalary: 22000,
      salaryCurrency: 'ج.م',
      allowances: 0,
      bonus: 500,
      attendedDays: 0,
      absentDays: 0,
      lateMinutes: 0,
      absenceDeduction: 0,
      delayDeduction: 0,
      otherDeductions: 0,
      totalDeductions: 0,
      netPayable: 22500,
      paymentStatus: 'pending'
    }
  });

  assert.equal(rec.attendedDays, 2);
  assert.equal(rec.absentDays, 1);
  assert.equal(rec.lateMinutes, 48);
  assert.equal(rec.absenceDeduction, 1000);
  assert.equal(rec.delayDeduction, 100);
  assert.equal(rec.bonus, 500);
  assert.equal(rec.netPayable, 21400); // 22000 + 500 - 1100
});
