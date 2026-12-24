import type {
  AttendanceRecord,
  ClientFinancialContract,
  CompanyExpense,
  MonthlyPayrollRecord,
  Task,
  TeamMember
} from '../types/crm';
import { isEmployeeActiveInMonth, normalizeMonthKey } from './swiftFinanceLogic';

const normalizeText = (val?: string | null): string =>
  String(val || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

/**
 * Checks whether a Task belongs to a given client contract (by ID or name/company match).
 */
export function taskMatchesClientContract(
  task: Partial<Task>,
  contract: Pick<ClientFinancialContract, 'clientId' | 'clientName' | 'companyName'>
): boolean {
  if (!task) return false;
  if (contract.clientId && task.clientRenewalId && task.clientRenewalId === contract.clientId) {
    return true;
  }
  if (
    contract.clientId &&
    task.relatedTo?.type === 'client' &&
    task.relatedTo?.id === contract.clientId
  ) {
    return true;
  }

  const targetNames = new Set(
    [normalizeText(contract.clientName), normalizeText(contract.companyName)].filter(Boolean)
  );
  if (targetNames.size === 0) return false;

  const taskCandidates = [
    normalizeText(task.clientName),
    normalizeText(task.company),
    task.relatedTo?.type === 'client' ? normalizeText(task.relatedTo?.name) : ''
  ].filter(Boolean);

  return taskCandidates.some(name => targetNames.has(name));
}

/**
 * Checks whether a CompanyExpense belongs to a given client contract.
 */
export function expenseMatchesClientContract(
  expense: Partial<CompanyExpense>,
  contract: Pick<ClientFinancialContract, 'clientId' | 'clientName' | 'companyName'>
): boolean {
  if (!expense) return false;
  if (contract.clientId && expense.clientId && expense.clientId === contract.clientId) {
    return true;
  }
  const expName = normalizeText(expense.clientName);
  if (!expName) return false;
  return (
    expName === normalizeText(contract.clientName) ||
    expName === normalizeText(contract.companyName)
  );
}

/**
 * Computes hourly labor cost of an employee based on monthly salary + allowances.
 */
export function getMemberHourlyCost(
  member: Partial<TeamMember>,
  monthlyHours = 160
): number {
  const safeHours = monthlyHours > 0 ? monthlyHours : 160;
  const totalComp = Math.max(0, Number(member.salary || 0)) + Math.max(0, Number(member.allowances || 0));
  return totalComp / safeHours;
}

export interface ClientProfitabilityRow {
  contract: ClientFinancialContract;
  collectedRevenue: number;
  remainingBalance: number;
  totalMinutes: number;
  totalHours: number;
  laborCost: number;
  directExpenses: number;
  salesCommission: number;
  totalCosts: number;
  netProfit: number;
  marginPercent: number;
  status: 'profit' | 'loss' | 'breakeven';
  matchedTasksCount: number;
  directExpensesCount: number;
}

/**
 * Computes exact per-client profitability from:
 * - Collected cash payments
 * - Team logged task minutes × member hourly salary cost
 * - Direct expenses tagged to the client
 * - Cash-basis sales commission on collected payments
 */
export function calculateClientProfitabilityList(params: {
  contracts: ClientFinancialContract[];
  tasks: Task[];
  team: TeamMember[];
  companyExpenses: CompanyExpense[];
  monthlyHours?: number;
  monthFilter?: string; // optional YYYY-MM; empty/'all' means lifetime
}): ClientProfitabilityRow[] {
  const monthlyHours = params.monthlyHours && params.monthlyHours > 0 ? params.monthlyHours : 160;
  const monthKey =
    params.monthFilter && params.monthFilter !== 'all'
      ? normalizeMonthKey(params.monthFilter)
      : '';

  const teamById = new Map<string, TeamMember>();
  (params.team || []).forEach(m => {
    if (m && m.id) teamById.set(m.id, m);
  });

  return (params.contracts || [])
    .map(contract => {
      // 1. Collected Revenue in scope
      const relevantPayments = (contract.payments || []).filter(p =>
        monthKey ? normalizeMonthKey(p.paymentDate) === monthKey : true
      );
      const collectedRevenue = relevantPayments.reduce(
        (sum, p) => sum + Math.max(0, Number(p.amount || 0)),
        0
      );

      // 2. Sales Commission (strictly cash-basis on collected payments)
      const commRate = Math.max(0, Number(contract.commissionRatePercent || 0));
      const salesCommission =
        commRate > 0 ? Math.round((collectedRevenue * commRate) / 100) : 0;

      // 3. Direct Client Expenses in scope
      const matchedExpenses = (params.companyExpenses || []).filter(
        exp =>
          expenseMatchesClientContract(exp, contract) &&
          (monthKey ? normalizeMonthKey(exp.date) === monthKey : true)
      );
      const directExpenses = matchedExpenses.reduce(
        (sum, e) => sum + Math.max(0, Number(e.amount || 0)),
        0
      );

      // 4. Labor Cost from task timeLogs (or fallback totalLoggedMinutes)
      let totalMinutes = 0;
      let laborCost = 0;
      let matchedTasksCount = 0;

      (params.tasks || []).forEach(task => {
        if (!taskMatchesClientContract(task, contract)) return;
        const logs = Array.isArray(task.timeLogs) ? task.timeLogs : [];
        let taskHasTime = false;

        if (logs.length > 0) {
          logs.forEach(log => {
            if (monthKey && normalizeMonthKey(log.startDate) !== monthKey) return;
            const mins = Math.max(0, Number(log.durationMinutes || 0));
            if (mins <= 0) return;
            taskHasTime = true;
            totalMinutes += mins;
            const member = teamById.get(log.memberId) || teamById.get(task.assignedToId);
            if (member) {
              laborCost += (mins / 60) * getMemberHourlyCost(member, monthlyHours);
            }
          });
        } else if (Number(task.totalLoggedMinutes || 0) > 0) {
          const refMonth = normalizeMonthKey(task.completedAt || task.dueDate || task.createdAt);
          if (!monthKey || refMonth === monthKey) {
            const mins = Math.max(0, Number(task.totalLoggedMinutes || 0));
            taskHasTime = true;
            totalMinutes += mins;
            const member = teamById.get(task.assignedToId);
            if (member) {
              laborCost += (mins / 60) * getMemberHourlyCost(member, monthlyHours);
            }
          }
        }

        if (taskHasTime) matchedTasksCount++;
      });

      const roundedLaborCost = Math.round(laborCost);
      const totalCosts = roundedLaborCost + directExpenses + salesCommission;
      const netProfit = collectedRevenue - totalCosts;
      const marginPercent =
        collectedRevenue > 0 ? Math.round((netProfit / collectedRevenue) * 1000) / 10 : 0;

      return {
        contract,
        collectedRevenue,
        remainingBalance: Math.max(0, Number(contract.remainingBalance || 0)),
        totalMinutes: Math.round(totalMinutes),
        totalHours: Math.round((totalMinutes / 60) * 10) / 10,
        laborCost: roundedLaborCost,
        directExpenses,
        salesCommission,
        totalCosts,
        netProfit,
        marginPercent,
        status: netProfit > 0 ? 'profit' : netProfit < 0 ? 'loss' : 'breakeven',
        matchedTasksCount,
        directExpensesCount: matchedExpenses.length
      } as ClientProfitabilityRow;
    })
    .sort((a, b) => a.netProfit - b.netProfit);
}

export interface InstallmentAlertItem {
  id: string;
  contractId: string;
  clientName: string;
  companyName: string;
  serviceTitle: string;
  installmentId?: string;
  label: string;
  amount: number;
  currency: string;
  dueDate: string;
  daysDiff: number; // negative = overdue, 0 = today, positive = upcoming days
  severity: 'overdue' | 'due_soon';
  phone?: string;
  whatsappNumber?: string;
}

const daysBetweenIso = (fromIso: string, toIso: string): number => {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  if (!fy || !fm || !fd || !ty || !tm || !td) return 999;
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / (24 * 60 * 60 * 1000));
};

/**
 * Returns unpaid client installments (or contract due dates) that are overdue or due within `daysAhead` days.
 */
export function getInstallmentAlerts(
  contracts: ClientFinancialContract[],
  todayStr: string = new Date().toISOString().split('T')[0],
  daysAhead = 3
): {
  overdue: InstallmentAlertItem[];
  dueSoon: InstallmentAlertItem[];
  all: InstallmentAlertItem[];
} {
  const items: InstallmentAlertItem[] = [];

  (contracts || []).forEach(c => {
    if (!c || Number(c.remainingBalance || 0) <= 0) return;
    const installments = Array.isArray(c.installments) ? c.installments : [];

    if (installments.length > 0) {
      installments.forEach(inst => {
        if (inst.status === 'paid' || !inst.dueDate) return;
        const diff = daysBetweenIso(todayStr, inst.dueDate.slice(0, 10));
        if (diff <= daysAhead) {
          const remainingForInst = Math.max(0, Number(inst.amount || 0) - Number(inst.paidAmount || 0));
          if (remainingForInst <= 0) return;
          items.push({
            id: `${c.id}-${inst.id}`,
            contractId: c.id,
            clientName: c.clientName,
            companyName: c.companyName,
            serviceTitle: c.serviceTitle,
            installmentId: inst.id,
            label: inst.label,
            amount: remainingForInst,
            currency: c.currency || 'ج.م',
            dueDate: inst.dueDate.slice(0, 10),
            daysDiff: diff,
            severity: diff < 0 ? 'overdue' : 'due_soon',
            phone: c.phone,
            whatsappNumber: c.whatsappNumber || c.phone
          });
        }
      });
    } else if (c.nextPaymentDueDate) {
      const diff = daysBetweenIso(todayStr, c.nextPaymentDueDate.slice(0, 10));
      if (diff <= daysAhead) {
        items.push({
          id: `${c.id}-next`,
          contractId: c.id,
          clientName: c.clientName,
          companyName: c.companyName,
          serviceTitle: c.serviceTitle,
          label: 'الدفعة المستحقة',
          amount: Number(c.remainingBalance || 0),
          currency: c.currency || 'ج.م',
          dueDate: c.nextPaymentDueDate.slice(0, 10),
          daysDiff: diff,
          severity: diff < 0 ? 'overdue' : 'due_soon',
          phone: c.phone,
          whatsappNumber: c.whatsappNumber || c.phone
        });
      }
    }
  });

  items.sort((a, b) => a.daysDiff - b.daysDiff);
  return {
    overdue: items.filter(i => i.severity === 'overdue'),
    dueSoon: items.filter(i => i.severity === 'due_soon'),
    all: items
  };
}

/**
 * Generates a ready-to-send WhatsApp reminder URL for a due/overdue installment.
 */
export function buildInstallmentWhatsAppUrl(
  alert: InstallmentAlertItem,
  brandName = 'سويفت مايند'
): string {
  const phone = String(alert.whatsappNumber || alert.phone || '').replace(/[^0-9]/g, '');
  const timingText =
    alert.daysDiff < 0
      ? `متأخر منذ ${Math.abs(alert.daysDiff)} يوم (تاريخ الاستحقاق: ${alert.dueDate})`
      : alert.daysDiff === 0
      ? `مستحق اليوم (${alert.dueDate})`
      : `مستحق خلال ${alert.daysDiff} يوم (${alert.dueDate})`;

  const message =
    `مرحباً أستاذ ${alert.clientName} 👋\n` +
    `تذكير لطيف بخصوص ${alert.label} لعقد (${alert.serviceTitle}).\n` +
    `القيمة المطلوبة: ${alert.amount.toLocaleString()} ${alert.currency}\n` +
    `الموعد: ${timingText}\n` +
    `شاكرين تعاونكم المستمر معنا.\n` +
    `— إدارة ${brandName}`;

  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

/**
 * Computes cash-basis sales commissions strictly from actual collected payments in a month.
 */
export function calculateCashSalesCommissionsForMonth(
  contracts: ClientFinancialContract[],
  monthKey: string
): {
  total: number;
  items: Array<{
    paymentId: string;
    contractId: string;
    clientName: string;
    salesOwnerId?: string;
    salesOwnerName: string;
    paymentDate: string;
    paymentAmount: number;
    ratePercent: number;
    commissionAmount: number;
    currency: string;
  }>;
} {
  const normMonth = normalizeMonthKey(monthKey);
  const items: Array<{
    paymentId: string;
    contractId: string;
    clientName: string;
    salesOwnerId?: string;
    salesOwnerName: string;
    paymentDate: string;
    paymentAmount: number;
    ratePercent: number;
    commissionAmount: number;
    currency: string;
  }> = [];

  (contracts || []).forEach(c => {
    const rate = Math.max(0, Number(c.commissionRatePercent || 0));
    if (rate <= 0) return;
    (c.payments || []).forEach(p => {
      if (normMonth && normalizeMonthKey(p.paymentDate) !== normMonth) return;
      const amt = Math.max(0, Number(p.amount || 0));
      const comm = Math.round((amt * rate) / 100);
      items.push({
        paymentId: p.id,
        contractId: c.id,
        clientName: c.clientName,
        salesOwnerId: c.salesOwnerId,
        salesOwnerName: c.salesOwnerName || 'مسؤول المبيعات',
        paymentDate: p.paymentDate,
        paymentAmount: amt,
        ratePercent: rate,
        commissionAmount: comm,
        currency: p.currency || c.currency || 'ج.م'
      });
    });
  });

  return {
    total: items.reduce((s, i) => s + i.commissionAmount, 0),
    items
  };
}

/**
 * Pulls unexcused absences and late minutes from attendanceRecords to build an updated
 * MonthlyPayrollRecord for an employee in a specific month (preserving bonus/otherDeductions/paid state).
 */
export function computeAttendancePayrollAdjustment(params: {
  member: TeamMember;
  monthKey: string;
  attendanceRecords: AttendanceRecord[];
  existingPayroll?: MonthlyPayrollRecord;
  workingDaysPerMonth?: number;
  dailyHours?: number;
  currencyFallback?: string;
}): MonthlyPayrollRecord {
  const normMonth = normalizeMonthKey(params.monthKey) || new Date().toISOString().slice(0, 7);
  const workingDays = params.workingDaysPerMonth && params.workingDaysPerMonth > 0 ? params.workingDaysPerMonth : 22;
  const dailyHours = params.dailyHours && params.dailyHours > 0 ? params.dailyHours : 8;
  const active = isEmployeeActiveInMonth(params.member, normMonth);

  const memberRecords = (params.attendanceRecords || []).filter(
    r => r && r.memberId === params.member.id && normalizeMonthKey(r.date) === normMonth
  );

  let attendedDays = 0;
  let absentDays = 0;
  let lateMinutes = 0;

  memberRecords.forEach(r => {
    if (r.status === 'present' || r.status === 'late') {
      attendedDays++;
    }
    if (r.status === 'absent' && !r.isExcused) {
      absentDays++;
    }
    if (!r.isExcused && Number(r.lateMinutes || 0) > 0) {
      lateMinutes += Math.max(0, Number(r.lateMinutes || 0));
    }
  });

  const baseSalary = Math.max(0, Number(params.existingPayroll?.baseSalary ?? params.member.salary ?? 0));
  const allowances = Math.max(0, Number(params.existingPayroll?.allowances ?? params.member.allowances ?? 0));
  const bonus = Math.max(0, Number(params.existingPayroll?.bonus ?? 0));
  const otherDeductions = Math.max(0, Number(params.existingPayroll?.otherDeductions ?? 0));

  const dailyRate = baseSalary / workingDays;
  const minuteRate = dailyRate / (dailyHours * 60);

  const absenceDeduction = active ? Math.round(absentDays * dailyRate) : 0;
  const delayDeduction = active ? Math.round(lateMinutes * minuteRate) : 0;
  const totalDeductions = absenceDeduction + delayDeduction + otherDeductions;
  const netPayable = active ? Math.max(0, baseSalary + allowances + bonus - totalDeductions) : 0;

  return {
    id: params.existingPayroll?.id || `pay-${params.member.id}-${normMonth}`,
    memberId: params.member.id,
    memberName: params.member.name,
    month: normMonth,
    baseSalary,
    salaryCurrency: params.existingPayroll?.salaryCurrency || params.member.salaryCurrency || params.currencyFallback || 'ج.م',
    allowances,
    bonus,
    attendedDays,
    absentDays,
    lateMinutes,
    absenceDeduction,
    delayDeduction,
    otherDeductions,
    totalDeductions,
    netPayable,
    paymentStatus: params.existingPayroll?.paymentStatus || 'pending',
    paidAt: params.existingPayroll?.paidAt,
    paymentMethod: params.existingPayroll?.paymentMethod,
    notes: `تم سحب الحضور تلقائياً (${absentDays} يوم غياب غير بعذر، ${lateMinutes} دقيقة تأخير)`
  };
}
