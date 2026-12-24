import type {
  TeamMember,
  ClientFinancialContract,
  ClientInstallmentItem,
  ClientPaymentEntry,
  CompanyExpense,
  MonthlyPayrollRecord,
  RecurringObligation
} from '../types/crm';

export const ARABIC_MONTH_NAMES: Record<string, string> = {
  '01': 'يناير',
  '02': 'فبراير',
  '03': 'مارس',
  '04': 'أبريل',
  '05': 'مايو',
  '06': 'يونيو',
  '07': 'يوليو',
  '08': 'أغسطس',
  '09': 'سبتمبر',
  '10': 'أكتوبر',
  '11': 'نوفمبر',
  '12': 'ديسمبر'
};

/**
 * Strict Admin check: only system Admin (accessLevel === 'admin' or root admin ID)
 * can view/edit employee start months, salaries, client payments/installments,
 * and Swift profit/loss reports.
 */
export function isStrictAdminUser(user?: Partial<TeamMember> | null): boolean {
  if (!user) return false;
  return (
    user.accessLevel === 'admin' ||
    user.id === 'user-1' ||
    user.id === 'user-admin'
  );
}

/**
 * Extracts YYYY-MM from a YYYY-MM-DD or YYYY-MM string.
 */
export function normalizeMonthKey(dateOrMonth?: string | null): string {
  const raw = String(dateOrMonth || '').trim();
  const match = /^(\d{4})-(\d{2})/.exec(raw);
  return match ? `${match[1]}-${match[2]}` : '';
}

/**
 * Formats YYYY-MM as a clear Arabic month label (e.g. "ديسمبر 2026").
 */
export function formatMonthArabic(monthKey?: string | null): string {
  const norm = normalizeMonthKey(monthKey);
  if (!norm) return 'غير محدد';
  const [year, month] = norm.split('-');
  return `${ARABIC_MONTH_NAMES[month] || month} ${year}`;
}

/**
 * Adds N months to a YYYY-MM-DD date string safely (clamping day to month end).
 */
export function addMonthsToDate(isoDate: string, monthsToAdd: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate || '').trim());
  if (!match) {
    const d = new Date();
    d.setMonth(d.getMonth() + monthsToAdd);
    return d.toISOString().split('T')[0];
  }
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const targetMonthTotal = year * 12 + monthIdx + monthsToAdd;
  const targetYear = Math.floor(targetMonthTotal / 12);
  const targetMonthIdx = ((targetMonthTotal % 12) + 12) % 12;
  const maxDay = new Date(targetYear, targetMonthIdx + 1, 0).getDate();
  const clampedDay = Math.min(day, maxDay);
  return `${targetYear}-${String(targetMonthIdx + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

/**
 * Returns true if the employee had started working on or before the target month.
 */
export function isEmployeeActiveInMonth(member: Partial<TeamMember>, monthKey: string): boolean {
  const targetMonth = normalizeMonthKey(monthKey);
  if (!targetMonth) return true;
  const startMonth = normalizeMonthKey(member.joinedDate);
  if (!startMonth) return true;
  return startMonth <= targetMonth;
}

export interface MonthlyEmployeePayrollRow {
  member: TeamMember;
  startMonth: string;
  isActiveInMonth: boolean;
  baseSalary: number;
  allowances: number;
  bonuses: number;
  deductions: number;
  netSalary: number;
  currency: string;
  isPaid: boolean;
  paidAt?: string;
  notes?: string;
}

export interface MonthlyPayrollSummary {
  monthKey: string;
  rows: MonthlyEmployeePayrollRow[];
  activeCount: number;
  inactiveCount: number;
  totalActiveNet: number;
  totalPaidNet: number;
  totalUnpaidNet: number;
}

/**
 * Calculates payroll rows & totals for a specific month, strictly excluding
 * employees whose start month is after `monthKey`.
 */
export function calculatePayrollForMonth(
  team: TeamMember[],
  monthKey: string,
  monthlyPayrolls: MonthlyPayrollRecord[] = []
): MonthlyPayrollSummary {
  const normMonth = normalizeMonthKey(monthKey) || new Date().toISOString().slice(0, 7);
  const payrollByMember = new Map<string, MonthlyPayrollRecord>();
  (monthlyPayrolls || []).forEach(rec => {
    if (rec && normalizeMonthKey(rec.month) === normMonth) {
      payrollByMember.set(rec.memberId, rec);
    }
  });

  const rows: MonthlyEmployeePayrollRow[] = (team || []).map(member => {
    const startMonth = normalizeMonthKey(member.joinedDate);
    const active = isEmployeeActiveInMonth(member, normMonth);
    const saved = payrollByMember.get(member.id);

    const baseSalary = saved ? Number(saved.baseSalary ?? member.salary ?? 0) : Number(member.salary || 0);
    const allowances = saved ? Number(saved.allowances ?? member.allowances ?? 0) : Number(member.allowances || 0);
    const bonuses = saved ? Number(saved.bonus || 0) : 0;
    const deductions = saved ? Number(saved.totalDeductions || 0) : 0;
    const netSalary = active ? Math.max(0, baseSalary + allowances + bonuses - deductions) : 0;

    return {
      member,
      startMonth,
      isActiveInMonth: active,
      baseSalary,
      allowances,
      bonuses,
      deductions,
      netSalary,
      currency: saved?.salaryCurrency || member.salaryCurrency || 'ج.م',
      isPaid: Boolean(active && saved?.paymentStatus === 'paid'),
      paidAt: saved?.paidAt,
      notes: saved?.notes
    };
  });

  const activeRows = rows.filter(r => r.isActiveInMonth);
  const totalActiveNet = activeRows.reduce((s, r) => s + r.netSalary, 0);
  const totalPaidNet = activeRows.filter(r => r.isPaid).reduce((s, r) => s + r.netSalary, 0);

  return {
    monthKey: normMonth,
    rows,
    activeCount: activeRows.length,
    inactiveCount: rows.length - activeRows.length,
    totalActiveNet,
    totalPaidNet,
    totalUnpaidNet: Math.max(0, totalActiveNet - totalPaidNet)
  };
}

/**
 * Generates an installment schedule for a client contract.
 * If `paidUpfront > 0`, installment #1 records the upfront payment with `startDate` as its paidDate.
 */
export function generateInstallmentSchedule(params: {
  contractId: string;
  totalValue: number;
  paidUpfront: number;
  installmentCount: number;
  startDate: string;
  firstDueDate?: string;
  stepMonths?: number;
  paymentMethod?: ClientPaymentEntry['paymentMethod'];
  todayStr?: string;
}): ClientInstallmentItem[] {
  const total = Math.max(0, Number(params.totalValue || 0));
  const upfront = Math.max(0, Math.min(total, Number(params.paidUpfront || 0)));
  const count = Math.max(1, Math.min(36, Math.round(Number(params.installmentCount || 1))));
  const stepMonths = Math.max(1, Math.round(Number(params.stepMonths || 1)));
  const startDate = params.startDate || new Date().toISOString().split('T')[0];
  const todayStr = params.todayStr || new Date().toISOString().split('T')[0];

  if (count === 1) {
    const isPaid = upfront >= total && total > 0;
    return [
      {
        id: `inst-${params.contractId}-1`,
        installmentNumber: 1,
        label: 'دفعة واحدة كاملة',
        amount: total,
        dueDate: startDate,
        status: isPaid ? 'paid' : startDate < todayStr ? 'overdue' : 'pending',
        paidDate: isPaid ? startDate : undefined,
        paidAmount: upfront > 0 ? upfront : undefined,
        paymentMethod: isPaid ? (params.paymentMethod || 'تحويل بنكي') : undefined
      }
    ];
  }

  const items: ClientInstallmentItem[] = [];
  if (upfront > 0) {
    items.push({
      id: `inst-${params.contractId}-1`,
      installmentNumber: 1,
      label: 'القسط 1 (مقدم)',
      amount: upfront,
      dueDate: startDate,
      status: 'paid',
      paidDate: startDate,
      paidAmount: upfront,
      paymentMethod: params.paymentMethod || 'تحويل بنكي'
    });

    const remainingCount = count - 1;
    const remainingTotal = Math.max(0, total - upfront);
    const basePart = remainingCount > 0 ? Math.floor(remainingTotal / remainingCount) : 0;
    const firstNextDue = params.firstDueDate || addMonthsToDate(startDate, stepMonths);

    for (let i = 0; i < remainingCount; i++) {
      const num = i + 2;
      const isLast = i === remainingCount - 1;
      const amt = isLast ? remainingTotal - basePart * (remainingCount - 1) : basePart;
      const dueDate = addMonthsToDate(firstNextDue, i * stepMonths);
      items.push({
        id: `inst-${params.contractId}-${num}`,
        installmentNumber: num,
        label: `القسط ${num}`,
        amount: Math.max(0, amt),
        dueDate,
        status: amt <= 0 ? 'paid' : dueDate < todayStr ? 'overdue' : 'pending'
      });
    }
    return items;
  }

  const basePart = Math.floor(total / count);
  const firstDue = params.firstDueDate || startDate;
  for (let i = 0; i < count; i++) {
    const num = i + 1;
    const isLast = i === count - 1;
    const amt = isLast ? total - basePart * (count - 1) : basePart;
    const dueDate = addMonthsToDate(firstDue, i * stepMonths);
    items.push({
      id: `inst-${params.contractId}-${num}`,
      installmentNumber: num,
      label: `القسط ${num}`,
      amount: Math.max(0, amt),
      dueDate,
      status: amt <= 0 ? 'paid' : dueDate < todayStr ? 'overdue' : 'pending'
    });
  }
  return items;
}

/**
 * Recalculates a client contract's totals, remaining balance, installment statuses,
 * nextPaymentDueDate, and overall paymentStatus cleanly after any payment or edit.
 */
export function recalculateContractFinancials(
  contract: ClientFinancialContract,
  todayStr: string = new Date().toISOString().split('T')[0]
): ClientFinancialContract {
  const payments = Array.isArray(contract.payments) ? contract.payments : [];
  const totalPaid = payments.reduce((sum, p) => sum + Math.max(0, Number(p.amount || 0)), 0);
  const totalVal = Math.max(0, Number(contract.contractTotalValue || 0));
  const remaining = Math.max(0, totalVal - totalPaid);

  const rawInstallments = Array.isArray(contract.installments) ? contract.installments : [];
  const installments: ClientInstallmentItem[] = rawInstallments.map(inst => {
    const linkedPayments = payments.filter(
      p => p.installmentId === inst.id || (inst.paymentEntryId && p.id === inst.paymentEntryId)
    );
    const linkedSum = linkedPayments.reduce((s, p) => s + Math.max(0, Number(p.amount || 0)), 0);

    if (linkedPayments.length > 0) {
      const latest = [...linkedPayments].sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || ''))[0];
      const fullyPaid = linkedSum >= Number(inst.amount || 0);
      return {
        ...inst,
        status: fullyPaid ? 'paid' : (inst.dueDate && inst.dueDate < todayStr ? 'overdue' : 'pending'),
        paidAmount: linkedSum,
        paidDate: latest.paymentDate || inst.paidDate,
        paymentMethod: latest.paymentMethod || inst.paymentMethod,
        referenceNumber: latest.referenceNumber || inst.referenceNumber,
        paymentEntryId: latest.id
      };
    }

    // Preserve explicit paid status when no separate payment record was deleted
    const isPaid = inst.status === 'paid' && Boolean(inst.paidDate);
    if (isPaid) {
      return { ...inst, status: 'paid' };
    }
    return {
      ...inst,
      status: inst.dueDate && inst.dueDate < todayStr ? 'overdue' : 'pending',
      paidAmount: undefined
    };
  });

  const unpaidInstallments = installments
    .filter(i => i.status !== 'paid')
    .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));

  const nextPaymentDueDate =
    remaining <= 0
      ? undefined
      : unpaidInstallments[0]?.dueDate || contract.nextPaymentDueDate;

  const hasOverdueInstallment = unpaidInstallments.some(i => i.dueDate && i.dueDate < todayStr);
  const isDueDateOverdue = Boolean(
    remaining > 0 && nextPaymentDueDate && nextPaymentDueDate < todayStr
  );

  const paymentStatus: ClientFinancialContract['paymentStatus'] =
    remaining <= 0
      ? 'خالص بالكامل'
      : hasOverdueInstallment || isDueDateOverdue
      ? 'متأخر في السداد'
      : 'متبقي مبالغ';

  return {
    ...contract,
    payments,
    installments: installments.length > 0 ? installments : contract.installments,
    installmentCount: installments.length > 0 ? installments.length : contract.installmentCount,
    totalPaidAmount: totalPaid,
    remainingBalance: remaining,
    nextPaymentDueDate,
    paymentStatus,
    updatedAt: new Date().toISOString()
  };
}

export interface SwiftProfitLossRow {
  monthKey: string;
  label: string;
  collectedRevenue: number;
  activeEmployeesCount: number;
  salariesExpense: number;
  salesCommissionsExpense: number;
  operatingExpenses: number;
  recurringExpenses: number;
  totalCosts: number;
  netProfit: number;
  marginPercent: number;
  status: 'profit' | 'loss' | 'breakeven';
  paymentsCount: number;
  expensesCount: number;
}

/**
 * Computes exact cash-basis Profit & Loss for Swift in a single month (YYYY-MM).
 * Salaries ONLY count employees who joined on or before that month.
 * Sales commissions are strictly cash-basis on actual collected payments.
 */
export function calculateSwiftProfitLossForMonth(params: {
  monthKey: string;
  team: TeamMember[];
  clientFinancialContracts: ClientFinancialContract[];
  companyExpenses: CompanyExpense[];
  monthlyPayrolls?: MonthlyPayrollRecord[];
  recurringObligations?: RecurringObligation[];
}): SwiftProfitLossRow {
  const monthKey = normalizeMonthKey(params.monthKey) || new Date().toISOString().slice(0, 7);

  // 1. Actual collected revenue & cash-basis sales commissions in this month (by paymentDate)
  let collectedRevenue = 0;
  let salesCommissionsExpense = 0;
  let paymentsCount = 0;
  (params.clientFinancialContracts || []).forEach(c => {
    const rate = Math.max(0, Number(c.commissionRatePercent || 0));
    (c.payments || []).forEach(p => {
      if (normalizeMonthKey(p.paymentDate) === monthKey) {
        const amt = Math.max(0, Number(p.amount || 0));
        collectedRevenue += amt;
        if (rate > 0) {
          salesCommissionsExpense += Math.round((amt * rate) / 100);
        }
        paymentsCount++;
      }
    });
  });

  // 2. Active employee salaries for this month
  const payroll = calculatePayrollForMonth(
    params.team || [],
    monthKey,
    params.monthlyPayrolls || []
  );

  // 3. Operating expenses in this month
  let operatingExpenses = 0;
  let expensesCount = 0;
  (params.companyExpenses || []).forEach(exp => {
    if (normalizeMonthKey(exp.date) === monthKey) {
      operatingExpenses += Math.max(0, Number(exp.amount || 0));
      expensesCount++;
    }
  });

  // 4. Paid recurring obligations in this month
  let recurringExpenses = 0;
  (params.recurringObligations || []).forEach(rec => {
    if (rec.paidThisPeriod && rec.lastPaidDate && normalizeMonthKey(rec.lastPaidDate) === monthKey) {
      recurringExpenses += Math.max(0, Number(rec.paidAmountThisPeriod || rec.periodicAmount || 0));
    }
  });

  const totalCosts = payroll.totalActiveNet + salesCommissionsExpense + operatingExpenses + recurringExpenses;
  const netProfit = collectedRevenue - totalCosts;
  const marginPercent = collectedRevenue > 0 ? Math.round((netProfit / collectedRevenue) * 1000) / 10 : 0;
  const status: SwiftProfitLossRow['status'] =
    netProfit > 0 ? 'profit' : netProfit < 0 ? 'loss' : 'breakeven';

  return {
    monthKey,
    label: formatMonthArabic(monthKey),
    collectedRevenue,
    activeEmployeesCount: payroll.activeCount,
    salariesExpense: payroll.totalActiveNet,
    salesCommissionsExpense,
    operatingExpenses,
    recurringExpenses,
    totalCosts,
    netProfit,
    marginPercent,
    status,
    paymentsCount,
    expensesCount
  };
}

/**
 * Generates an ordered list of month keys (YYYY-MM) from all recorded payments,
 * expenses, recurring payments, payroll records, plus optional anchor months.
 */
export function collectRelevantMonths(params: {
  clientFinancialContracts: ClientFinancialContract[];
  companyExpenses: CompanyExpense[];
  monthlyPayrolls?: MonthlyPayrollRecord[];
  recurringObligations?: RecurringObligation[];
  extraMonths?: string[];
  yearFilter?: string;
}): string[] {
  const monthSet = new Set<string>();
  const add = (val?: string | null) => {
    const k = normalizeMonthKey(val);
    if (!k) return;
    if (params.yearFilter && params.yearFilter !== 'all' && !k.startsWith(params.yearFilter)) {
      return;
    }
    monthSet.add(k);
  };

  (params.clientFinancialContracts || []).forEach(c => {
    (c.payments || []).forEach(p => add(p.paymentDate));
  });
  (params.companyExpenses || []).forEach(e => add(e.date));
  (params.monthlyPayrolls || []).forEach(p => add(p.month));
  (params.recurringObligations || []).forEach(r => {
    if (r.paidThisPeriod && r.lastPaidDate) add(r.lastPaidDate);
  });
  (params.extraMonths || []).forEach(add);

  return Array.from(monthSet).sort((a, b) => a.localeCompare(b));
}

/**
 * Computes multi-month Profit & Loss rows and cumulative totals for Swift.
 */
export function buildSwiftProfitLossSeries(params: {
  months: string[];
  team: TeamMember[];
  clientFinancialContracts: ClientFinancialContract[];
  companyExpenses: CompanyExpense[];
  monthlyPayrolls?: MonthlyPayrollRecord[];
  recurringObligations?: RecurringObligation[];
}): {
  rows: SwiftProfitLossRow[];
  totals: Omit<SwiftProfitLossRow, 'monthKey' | 'label' | 'activeEmployeesCount'>;
} {
  const rows = (params.months || []).map(monthKey =>
    calculateSwiftProfitLossForMonth({
      monthKey,
      team: params.team,
      clientFinancialContracts: params.clientFinancialContracts,
      companyExpenses: params.companyExpenses,
      monthlyPayrolls: params.monthlyPayrolls,
      recurringObligations: params.recurringObligations
    })
  );

  const collectedRevenue = rows.reduce((s, r) => s + r.collectedRevenue, 0);
  const salariesExpense = rows.reduce((s, r) => s + r.salariesExpense, 0);
  const salesCommissionsExpense = rows.reduce((s, r) => s + r.salesCommissionsExpense, 0);
  const operatingExpenses = rows.reduce((s, r) => s + r.operatingExpenses, 0);
  const recurringExpenses = rows.reduce((s, r) => s + r.recurringExpenses, 0);
  const totalCosts = salariesExpense + salesCommissionsExpense + operatingExpenses + recurringExpenses;
  const netProfit = collectedRevenue - totalCosts;
  const marginPercent = collectedRevenue > 0 ? Math.round((netProfit / collectedRevenue) * 1000) / 10 : 0;
  const status: SwiftProfitLossRow['status'] =
    netProfit > 0 ? 'profit' : netProfit < 0 ? 'loss' : 'breakeven';

  return {
    rows,
    totals: {
      collectedRevenue,
      salariesExpense,
      salesCommissionsExpense,
      operatingExpenses,
      recurringExpenses,
      totalCosts,
      netProfit,
      marginPercent,
      status,
      paymentsCount: rows.reduce((s, r) => s + r.paymentsCount, 0),
      expensesCount: rows.reduce((s, r) => s + r.expensesCount, 0)
    }
  };
}
