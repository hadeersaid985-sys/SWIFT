import type {
  AttendanceRecord,
  ClientFinancialContract,
  ClientPaymentEntry,
  ClientRenewal,
  CompanyExpense,
  MonthlyPayrollRecord,
  RecurringObligation,
  SeoDailySheetEntry,
  Task,
  TeamMember
} from '../types/crm';
import {
  ARABIC_MONTH_NAMES,
  addMonthsToDate,
  calculatePayrollForMonth,
  calculateSwiftProfitLossForMonth,
  formatMonthArabic,
  normalizeMonthKey
} from './swiftFinanceLogic';
import { getMemberHourlyCost, taskMatchesClientContract } from './swiftFinanceExtras';

export function getTodayIsoDate(): string {
  return new Date().toISOString().split('T')[0];
}

export function daysBetweenIsoDates(fromIso: string, toIso: string): number {
  const from = String(fromIso || '').slice(0, 10);
  const to = String(toIso || '').slice(0, 10);
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  if (!fy || !fm || !fd || !ty || !tm || !td) return 999;
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / (24 * 60 * 60 * 1000));
}

export function addMonthsToMonthKey(monthKey: string, delta: number): string {
  const norm = normalizeMonthKey(monthKey) || getTodayIsoDate().slice(0, 7);
  const [y, m] = norm.split('-').map(Number);
  const total = y * 12 + (m - 1) + delta;
  const nextY = Math.floor(total / 12);
  const nextM = ((total % 12) + 12) % 12 + 1;
  return `${nextY}-${String(nextM).padStart(2, '0')}`;
}

export function getPreviousMonthKey(monthKey: string): string {
  return addMonthsToMonthKey(monthKey, -1);
}

// ============================================================================
// 1. Cash Flow Forecast (توقعات السيولة لـ 3 شهور قادمة)
// ============================================================================

export interface CashFlowMonthDetailItem {
  id: string;
  label: string;
  amount: number;
  date?: string;
  source: 'installment' | 'renewal' | 'salary' | 'obligation' | 'avg_expense';
}

export interface CashFlowForecastMonth {
  monthKey: string;
  label: string;
  expectedInstallments: number;
  expectedRenewals: number;
  totalInflow: number;
  salariesOutflow: number;
  recurringOutflow: number;
  estimatedOperatingOutflow: number;
  totalOutflow: number;
  netCashFlow: number;
  projectedClosingBalance: number;
  hasDeficit: boolean;
  isTightLiquidity: boolean;
  inflowItems: CashFlowMonthDetailItem[];
  outflowItems: CashFlowMonthDetailItem[];
}

export interface CashFlowForecastResult {
  months: CashFlowForecastMonth[];
  openingBalance: number;
  totalExpectedInflow: number;
  totalExpectedOutflow: number;
  totalNetForecast: number;
  deficitMonths: CashFlowForecastMonth[];
  earliestDeficitMonth: CashFlowForecastMonth | null;
}

function obligationHitsMonth(ob: RecurringObligation, monthKey: string): boolean {
  if (ob.status && ob.status !== 'active') return false;
  const amt = Math.max(0, Number(ob.periodicAmount || 0));
  if (amt <= 0) return false;
  if (ob.frequency === 'monthly') return true;
  const dueMonth = normalizeMonthKey(ob.nextDueDate || ob.startDate);
  if (!dueMonth) return false;
  const [dy, dm] = dueMonth.split('-').map(Number);
  const [ty, tm] = monthKey.split('-').map(Number);
  const diff = (ty - dy) * 12 + (tm - dm);
  if (diff < 0) return false;
  if (ob.frequency === 'quarterly') return diff % 3 === 0;
  if (ob.frequency === 'semi_annual') return diff % 6 === 0;
  if (ob.frequency === 'annual') return diff % 12 === 0;
  return true;
}

function renewalProjectedInMonth(renewal: ClientRenewal, monthKey: string): boolean {
  if (!renewal || renewal.status === 'cancelled' || renewal.status === 'suspended') return false;
  if (Number(renewal.amount || 0) <= 0) return false;
  const baseDate = (renewal.renewalDate || '').slice(0, 10);
  const baseMonth = normalizeMonthKey(baseDate);
  if (!baseMonth) return false;
  if (baseMonth === monthKey) return true;

  const [by, bm] = baseMonth.split('-').map(Number);
  const [ty, tm] = monthKey.split('-').map(Number);
  const diff = (ty - by) * 12 + (tm - bm);
  if (diff <= 0) return false;

  if (renewal.planCycle === 'شهري') return true;
  if (renewal.planCycle === 'ربع سنوي') return diff % 3 === 0;
  if (renewal.planCycle === 'نصف سنوي') return diff % 6 === 0;
  if (renewal.planCycle === 'سنوي') return diff % 12 === 0;
  return false;
}

export function calculateCashFlowForecast(params: {
  startMonth?: string;
  monthsAhead?: number;
  openingBalance?: number;
  contracts: ClientFinancialContract[];
  clientRenewals?: ClientRenewal[];
  team: TeamMember[];
  recurringObligations: RecurringObligation[];
  monthlyPayrolls?: MonthlyPayrollRecord[];
  companyExpenses?: CompanyExpense[];
  includeEstimatedOperatingExpenses?: boolean;
}): CashFlowForecastResult {
  const startMonth = normalizeMonthKey(params.startMonth) || getTodayIsoDate().slice(0, 7);
  const monthsAhead = Math.max(1, Math.min(12, params.monthsAhead ?? 3));
  const openingBalance = Number(params.openingBalance || 0);

  // Average monthly non-client general operating expense from last 3 months (optional)
  let avgOperatingExpense = 0;
  if (params.includeEstimatedOperatingExpenses && (params.companyExpenses || []).length > 0) {
    const byMonth = new Map<string, number>();
    (params.companyExpenses || []).forEach(exp => {
      if (exp.expenseScope === 'client') return;
      const k = normalizeMonthKey(exp.date);
      if (!k || k >= startMonth) return;
      byMonth.set(k, (byMonth.get(k) || 0) + Math.max(0, Number(exp.amount || 0)));
    });
    const vals = Array.from(byMonth.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .slice(0, 3)
      .map(e => e[1]);
    if (vals.length > 0) {
      avgOperatingExpense = Math.round(vals.reduce((s, v) => s + v, 0) / vals.length);
    }
  }

  let runningBalance = openingBalance;
  const months: CashFlowForecastMonth[] = [];

  for (let i = 0; i < monthsAhead; i++) {
    const monthKey = addMonthsToMonthKey(startMonth, i);
    const inflowItems: CashFlowMonthDetailItem[] = [];
    const outflowItems: CashFlowMonthDetailItem[] = [];

    const clientsWithContractInstallments = new Set<string>();
    let expectedInstallments = 0;

    (params.contracts || []).forEach(c => {
      if (!c || Number(c.remainingBalance || 0) <= 0) return;
      const insts = Array.isArray(c.installments) ? c.installments : [];
      if (insts.length > 0) {
        insts.forEach(inst => {
          if (inst.status === 'paid' || !inst.dueDate) return;
          const dueMonth = normalizeMonthKey(inst.dueDate);
          const rem = Math.max(0, Number(inst.amount || 0) - Number(inst.paidAmount || 0));
          if (rem <= 0) return;
          // Roll past-due installments into the first forecast month so liquidity shows real receivables due
          const landsHere = dueMonth === monthKey || (i === 0 && dueMonth && dueMonth < monthKey);
          if (landsHere) {
            expectedInstallments += rem;
            clientsWithContractInstallments.add(String(c.clientId || '').trim().toLowerCase());
            clientsWithContractInstallments.add(String(c.clientName || '').trim().toLowerCase());
            inflowItems.push({
              id: `inst-${c.id}-${inst.id}`,
              label: `${c.clientName} — ${inst.label}${dueMonth < monthKey ? ' (متأخر مرحّل)' : ''}`,
              amount: rem,
              date: inst.dueDate.slice(0, 10),
              source: 'installment'
            });
          }
        });
      } else if (c.nextPaymentDueDate) {
        const dueMonth = normalizeMonthKey(c.nextPaymentDueDate);
        const landsHere = dueMonth === monthKey || (i === 0 && dueMonth && dueMonth < monthKey);
        if (landsHere) {
          const rem = Math.max(0, Number(c.remainingBalance || 0));
          expectedInstallments += rem;
          clientsWithContractInstallments.add(String(c.clientId || '').trim().toLowerCase());
          clientsWithContractInstallments.add(String(c.clientName || '').trim().toLowerCase());
          inflowItems.push({
            id: `due-${c.id}-${monthKey}`,
            label: `${c.clientName} — دفعة متبقية${dueMonth < monthKey ? ' (متأخر مرحّل)' : ''}`,
            amount: rem,
            date: c.nextPaymentDueDate.slice(0, 10),
            source: 'installment'
          });
        }
      }
    });

    let expectedRenewals = 0;
    (params.clientRenewals || []).forEach(r => {
      if (!renewalProjectedInMonth(r, monthKey)) return;
      const rId = String(r.id || '').trim().toLowerCase();
      const rName = String(r.clientName || '').trim().toLowerCase();
      // Avoid double counting a client who already has an installment landing this exact month
      if (clientsWithContractInstallments.has(rId) || clientsWithContractInstallments.has(rName)) {
        return;
      }
      const amt = Math.max(0, Number(r.amount || 0));
      expectedRenewals += amt;
      inflowItems.push({
        id: `ren-${r.id}-${monthKey}`,
        label: `تجديد: ${r.clientName} (${r.planCycle})`,
        amount: amt,
        date: r.renewalDate?.slice(0, 10),
        source: 'renewal'
      });
    });

    const payroll = calculatePayrollForMonth(params.team || [], monthKey, params.monthlyPayrolls || []);
    const salariesOutflow = payroll.totalActiveNet;
    if (salariesOutflow > 0) {
      outflowItems.push({
        id: `sal-${monthKey}`,
        label: `مرتبات الفريق النشط (${payroll.activeCount} موظف)`,
        amount: salariesOutflow,
        source: 'salary'
      });
    }

    let recurringOutflow = 0;
    (params.recurringObligations || []).forEach(ob => {
      if (!obligationHitsMonth(ob, monthKey)) return;
      const amt = Math.max(0, Number(ob.periodicAmount || 0));
      recurringOutflow += amt;
      outflowItems.push({
        id: `ob-${ob.id}-${monthKey}`,
        label: `${ob.title} (${ob.category})`,
        amount: amt,
        date: ob.nextDueDate?.slice(0, 10),
        source: 'obligation'
      });
    });

    const estimatedOperatingOutflow = avgOperatingExpense;
    if (estimatedOperatingOutflow > 0) {
      outflowItems.push({
        id: `avg-op-${monthKey}`,
        label: 'متوسط مصروفات تشغيلية متغيرة (تقديري)',
        amount: estimatedOperatingOutflow,
        source: 'avg_expense'
      });
    }

    const totalInflow = expectedInstallments + expectedRenewals;
    const totalOutflow = salariesOutflow + recurringOutflow + estimatedOperatingOutflow;
    const netCashFlow = totalInflow - totalOutflow;
    runningBalance += netCashFlow;

    const hasDeficit = netCashFlow < 0 || runningBalance < 0;
    const isTightLiquidity = !hasDeficit && totalOutflow > 0 && netCashFlow < totalOutflow * 0.15;

    months.push({
      monthKey,
      label: formatMonthArabic(monthKey),
      expectedInstallments,
      expectedRenewals,
      totalInflow,
      salariesOutflow,
      recurringOutflow,
      estimatedOperatingOutflow,
      totalOutflow,
      netCashFlow,
      projectedClosingBalance: runningBalance,
      hasDeficit,
      isTightLiquidity,
      inflowItems,
      outflowItems
    });
  }

  const totalExpectedInflow = months.reduce((s, m) => s + m.totalInflow, 0);
  const totalExpectedOutflow = months.reduce((s, m) => s + m.totalOutflow, 0);
  const deficitMonths = months.filter(m => m.hasDeficit);

  return {
    months,
    openingBalance,
    totalExpectedInflow,
    totalExpectedOutflow,
    totalNetForecast: totalExpectedInflow - totalExpectedOutflow,
    deficitMonths,
    earliestDeficitMonth: deficitMonths[0] || null
  };
}

// ============================================================================
// 2. Official Payment Receipt PDF + Auto WhatsApp Link
// ============================================================================

export interface PaymentReceiptData {
  receiptNumber: string;
  clientName: string;
  companyName: string;
  serviceTitle: string;
  paymentDate: string;
  paymentMethod: string;
  referenceNumber?: string;
  note?: string;
  receivedBy: string;
  currency: string;
  paidToday: number;
  contractTotalValue: number;
  totalPaidToDate: number;
  remainingBalance: number;
  phone?: string;
  whatsappNumber?: string;
}

export function buildPaymentReceiptData(
  contract: ClientFinancialContract,
  payment: ClientPaymentEntry
): PaymentReceiptData {
  const allPayments = Array.isArray(contract.payments) ? contract.payments : [];
  const totalPaidToDate = allPayments.some(p => p.id === payment.id)
    ? allPayments.reduce((s, p) => s + Math.max(0, Number(p.amount || 0)), 0)
    : allPayments.reduce((s, p) => s + Math.max(0, Number(p.amount || 0)), 0) + Math.max(0, Number(payment.amount || 0));

  const contractTotalValue = Math.max(0, Number(contract.contractTotalValue || 0));
  const remainingBalance = Math.max(0, contractTotalValue - totalPaidToDate);
  const suffix = String(payment.id || Date.now()).replace(/[^0-9A-Za-z]/g, '').slice(-5).toUpperCase();
  const receiptNumber = payment.referenceNumber?.trim() || `SW-RCP-${(payment.paymentDate || getTodayIsoDate()).replace(/-/g, '')}-${suffix}`;

  return {
    receiptNumber,
    clientName: contract.clientName,
    companyName: contract.companyName || contract.clientName,
    serviceTitle: contract.serviceTitle || 'خدمات سويفت مايند',
    paymentDate: payment.paymentDate || getTodayIsoDate(),
    paymentMethod: payment.paymentMethod || 'تحويل بنكي',
    referenceNumber: payment.referenceNumber,
    note: payment.note,
    receivedBy: payment.receivedBy || 'الإدارة المالية',
    currency: payment.currency || contract.currency || 'ج.م',
    paidToday: Math.max(0, Number(payment.amount || 0)),
    contractTotalValue,
    totalPaidToDate,
    remainingBalance,
    phone: contract.phone,
    whatsappNumber: contract.whatsappNumber || contract.phone
  };
}

export function buildPaymentReceiptWhatsAppUrl(
  receipt: PaymentReceiptData,
  brandName = 'سويفت مايند'
): string {
  const cleanPhone = String(receipt.whatsappNumber || receipt.phone || '').replace(/[^0-9]/g, '');
  const message =
    `إيصال استلام رسمي — ${brandName} ✅\n` +
    `رقم الإيصال: ${receipt.receiptNumber}\n` +
    `مرحباً أستاذ ${receipt.clientName}،\n` +
    `تم استلام دفعتكم بنجاح بتاريخ ${receipt.paymentDate} عبر (${receipt.paymentMethod}):\n` +
    `• الخدمة / العقد: ${receipt.serviceTitle}\n` +
    `• المدفوع اليوم: ${receipt.paidToday.toLocaleString()} ${receipt.currency}\n` +
    `• إجمالي المدفوع حتى الآن: ${receipt.totalPaidToDate.toLocaleString()} ${receipt.currency}\n` +
    `• المتبقي: ${receipt.remainingBalance.toLocaleString()} ${receipt.currency}\n` +
    (receipt.remainingBalance === 0
      ? `🎉 تم سداد قيمة العقد بالكامل. شكراً لثقتكم!`
      : `شكراً لتعاونكم المستمر معنا.`) +
    `\n— إدارة ${brandName}`;

  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
}

// ============================================================================
// 3. Team Efficiency Dashboard (ساعات الشغل مقابل الراتب وقيمة العملاء)
// ============================================================================

export type EfficiencyStatus = 'overloaded' | 'high_roi' | 'balanced' | 'underutilized';

export interface TeamEfficiencyRow {
  member: TeamMember;
  salary: number;
  allowances: number;
  totalCompensation: number;
  currency: string;
  loggedMinutes: number;
  loggedHours: number;
  targetMonthlyHours: number;
  utilizationPercent: number;
  hourlyCost: number;
  costPerLoggedHour: number;
  linkedClientsCount: number;
  linkedClientsValue: number;
  roiRatio: number; // linkedClientsValue / totalCompensation
  tasksCompleted: number;
  tasksTotal: number;
  status: EfficiencyStatus;
  recommendationLabel: string;
}

export function calculateTeamEfficiencyMetrics(params: {
  team: TeamMember[];
  tasks: Task[];
  contracts: ClientFinancialContract[];
  clientRenewals?: ClientRenewal[];
  monthFilter?: string; // YYYY-MM or 'all'
  targetMonthlyHours?: number;
}): TeamEfficiencyRow[] {
  const targetMonthlyHours = params.targetMonthlyHours && params.targetMonthlyHours > 0 ? params.targetMonthlyHours : 160;
  const monthKey = params.monthFilter && params.monthFilter !== 'all' ? normalizeMonthKey(params.monthFilter) : '';

  return (params.team || [])
    .filter(m => m && m.isAccountActive !== false)
    .map(member => {
      const salary = Math.max(0, Number(member.salary || 0));
      const allowances = Math.max(0, Number(member.allowances || 0));
      const totalCompensation = salary + allowances;
      const hourlyCost = getMemberHourlyCost(member, targetMonthlyHours);

      let loggedMinutes = 0;
      const assignedClientIds = new Set<string>();
      const assignedClientNames = new Set<string>();
      let tasksTotal = 0;
      let tasksCompleted = 0;

      (params.tasks || []).forEach(task => {
        if (!task) return;
        const isAssignee = task.assignedToId === member.id;
        const logs = Array.isArray(task.timeLogs) ? task.timeLogs : [];
        let contributedToTask = false;

        if (logs.length > 0) {
          logs.forEach(log => {
            if (log.memberId !== member.id) return;
            if (monthKey && normalizeMonthKey(log.startDate) !== monthKey) return;
            const mins = Math.max(0, Number(log.durationMinutes || 0));
            if (mins > 0) {
              loggedMinutes += mins;
              contributedToTask = true;
            }
          });
        } else if (isAssignee && Number(task.totalLoggedMinutes || 0) > 0) {
          const refMonth = normalizeMonthKey(task.completedAt || task.dueDate || task.createdAt);
          if (!monthKey || refMonth === monthKey) {
            loggedMinutes += Math.max(0, Number(task.totalLoggedMinutes || 0));
            contributedToTask = true;
          }
        }

        if (isAssignee) {
          const taskMonth = normalizeMonthKey(task.dueDate || task.createdAt);
          if (!monthKey || taskMonth === monthKey) {
            tasksTotal++;
            if (task.status === 'completed') tasksCompleted++;
          }
        }

        if (isAssignee || contributedToTask) {
          if (task.clientRenewalId) assignedClientIds.add(String(task.clientRenewalId));
          if (task.relatedTo?.type === 'client' && task.relatedTo.id) assignedClientIds.add(String(task.relatedTo.id));
          if (task.clientName) assignedClientNames.add(String(task.clientName).trim().toLowerCase());
          if (task.company) assignedClientNames.add(String(task.company).trim().toLowerCase());
        }
      });

      // Also include clients explicitly assigned to the member or managed by them
      (params.clientRenewals || []).forEach(r => {
        if (
          r.accountManagerId === member.id ||
          (Array.isArray(r.assignedTeamMemberIds) && r.assignedTeamMemberIds.includes(member.id))
        ) {
          assignedClientIds.add(r.id);
          if (r.clientName) assignedClientNames.add(r.clientName.trim().toLowerCase());
        }
      });

      // Compute linked client value from contracts (or fall back to clientRenewals amount)
      const matchedContractKeys = new Set<string>();
      let linkedClientsValue = 0;
      let linkedClientsCount = 0;

      (params.contracts || []).forEach(c => {
        const cid = String(c.clientId || '');
        const cname = String(c.clientName || '').trim().toLowerCase();
        const isMatchedByTask = (params.tasks || []).some(
          t => (t.assignedToId === member.id || (t.timeLogs || []).some(l => l.memberId === member.id)) && taskMatchesClientContract(t, c)
        );
        if (
          c.salesOwnerId === member.id ||
          (cid && assignedClientIds.has(cid)) ||
          (cname && assignedClientNames.has(cname)) ||
          isMatchedByTask
        ) {
          matchedContractKeys.add(cid || cname || c.id);
          linkedClientsValue += Math.max(0, Number(c.contractTotalValue || 0));
          linkedClientsCount++;
        }
      });

      // Add any assigned renewals that don't have a contract entry yet
      (params.clientRenewals || []).forEach(r => {
        if (r.status === 'cancelled' || r.status === 'suspended') return;
        const rName = String(r.clientName || '').trim().toLowerCase();
        if (matchedContractKeys.has(r.id) || (rName && matchedContractKeys.has(rName))) return;
        if (assignedClientIds.has(r.id) || (rName && assignedClientNames.has(rName))) {
          linkedClientsValue += Math.max(0, Number(r.amount || 0));
          linkedClientsCount++;
        }
      });

      const loggedHours = Math.round((loggedMinutes / 60) * 10) / 10;
      const utilizationPercent = Math.round((loggedHours / targetMonthlyHours) * 100);
      const costPerLoggedHour = loggedHours > 0 ? Math.round(totalCompensation / loggedHours) : 0;
      const roiRatio = totalCompensation > 0 ? Math.round((linkedClientsValue / totalCompensation) * 100) / 100 : 0;

      let status: EfficiencyStatus = 'balanced';
      let recommendationLabel = 'أداء متوازن';
      if (utilizationPercent >= 105) {
        status = 'overloaded';
        recommendationLabel = 'مضغوط جداً — يحتاج تخفيف';
      } else if (roiRatio >= 2.5 && utilizationPercent >= 50) {
        status = 'high_roi';
        recommendationLabel = 'يستاهل مكافأة 🌟';
      } else if (utilizationPercent < 40) {
        status = 'underutilized';
        recommendationLabel = 'لديه طاقة متاحة';
      }

      return {
        member,
        salary,
        allowances,
        totalCompensation,
        currency: member.salaryCurrency || 'ج.م',
        loggedMinutes: Math.round(loggedMinutes),
        loggedHours,
        targetMonthlyHours,
        utilizationPercent,
        hourlyCost: Math.round(hourlyCost),
        costPerLoggedHour,
        linkedClientsCount,
        linkedClientsValue,
        roiRatio,
        tasksCompleted,
        tasksTotal,
        status,
        recommendationLabel
      };
    })
    .sort((a, b) => b.utilizationPercent - a.utilizationPercent);
}

// ============================================================================
// 4. Overdue Client Service Warning / Freeze (بدون كشف المبالغ للتيم)
// ============================================================================

export interface ClientServiceHoldFlag {
  clientId?: string;
  clientName: string;
  isDelayedOverThreshold: boolean;
  isFrozen: boolean;
  /** Admin-only field — NEVER render this number to non-admin team members */
  maxOverdueDaysAdminOnly: number;
  /** Non-financial safe label visible to the team */
  teamSafeMessage: string;
  /** Admin label including overdue duration */
  adminAlertLabel: string;
}

export function getOverdueClientServiceFlags(params: {
  contracts: ClientFinancialContract[];
  clientRenewals?: ClientRenewal[];
  thresholdDays?: number;
  todayStr?: string;
}): Map<string, ClientServiceHoldFlag> {
  const thresholdDays = params.thresholdDays ?? 10;
  const todayStr = params.todayStr || getTodayIsoDate();
  const map = new Map<string, ClientServiceHoldFlag>();

  (params.contracts || []).forEach(c => {
    if (!c) return;
    const clientThreshold = c.overdueFreezeThresholdDays ?? thresholdDays;
    let maxOverdueDays = 0;

    if (Number(c.remainingBalance || 0) > 0) {
      const insts = Array.isArray(c.installments) ? c.installments : [];
      if (insts.length > 0) {
        insts.forEach(inst => {
          if (inst.status === 'paid' || !inst.dueDate) return;
          const diff = daysBetweenIsoDates(inst.dueDate, todayStr);
          if (diff > maxOverdueDays) maxOverdueDays = diff;
        });
      } else if (c.nextPaymentDueDate) {
        const diff = daysBetweenIsoDates(c.nextPaymentDueDate, todayStr);
        if (diff > maxOverdueDays) maxOverdueDays = diff;
      }
    }

    const isDelayedOverThreshold = maxOverdueDays >= clientThreshold;
    const isFrozen = Boolean(c.freezeNewTasks);

    if (!isDelayedOverThreshold && !isFrozen) return;

    const flag: ClientServiceHoldFlag = {
      clientId: c.clientId,
      clientName: c.clientName,
      isDelayedOverThreshold,
      isFrozen,
      maxOverdueDaysAdminOnly: maxOverdueDays,
      teamSafeMessage: isFrozen
        ? 'تم تعليق إضافة مهام جديدة لهذا العميل مؤقتاً — يُرجى مراجعة الإدارة.'
        : 'ملاحظة إدارية: الحساب قيد المراجعة مع الإدارة قبل بدء مهام إضافية.',
      adminAlertLabel: isFrozen
        ? `مهام جديدة مجمّدة${maxOverdueDays > 0 ? ` (تأخير ${maxOverdueDays} يوم)` : ''}`
        : `تأخير سداد ${maxOverdueDays} يوم`
    };

    if (c.clientId) map.set(c.clientId, flag);
    if (c.id) map.set(c.id, flag);
    if (c.clientName) map.set(c.clientName.trim().toLowerCase(), flag);
  });

  // Also honor synced non-financial flags directly stored on ClientRenewal (for non-admin sessions)
  (params.clientRenewals || []).forEach(r => {
    if (!r || (!r.freezeNewTasks && !r.serviceHoldWarning)) return;
    if (map.has(r.id)) return;
    const flag: ClientServiceHoldFlag = {
      clientId: r.id,
      clientName: r.clientName,
      isDelayedOverThreshold: Boolean(r.serviceHoldWarning),
      isFrozen: Boolean(r.freezeNewTasks),
      maxOverdueDaysAdminOnly: 0,
      teamSafeMessage: r.freezeNewTasks
        ? 'تم تعليق إضافة مهام جديدة لهذا العميل مؤقتاً — يُرجى مراجعة الإدارة.'
        : 'ملاحظة إدارية: الحساب قيد المراجعة مع الإدارة قبل بدء مهام إضافية.',
      adminAlertLabel: r.freezeNewTasks ? 'مهام جديدة مجمّدة' : 'تحذير تأخير إداري'
    };
    map.set(r.id, flag);
    if (r.clientName) map.set(r.clientName.trim().toLowerCase(), flag);
  });

  return map;
}

// ============================================================================
// 5. Month-over-Month P&L Comparison + Top Expense Surge Alert
// ============================================================================

export interface MoMMetricDelta {
  current: number;
  previous: number;
  diff: number;
  percentChange: number; // null-safe numeric %
  direction: 'up' | 'down' | 'flat';
}

export interface ExpenseCategorySurge {
  category: string;
  currentAmount: number;
  previousAmount: number;
  diff: number;
  percentChange: number;
}

export interface MonthOverMonthPnLComparison {
  currentMonthKey: string;
  previousMonthKey: string;
  currentLabel: string;
  previousLabel: string;
  revenue: MoMMetricDelta;
  salaries: MoMMetricDelta;
  expenses: MoMMetricDelta; // operating + recurring + commissions
  netProfit: MoMMetricDelta;
  topExpenseSurge: ExpenseCategorySurge | null;
  categoryBreakdown: ExpenseCategorySurge[];
  alertType: 'profit_up' | 'profit_down' | 'stable';
  alertMessage: string;
}

function buildDelta(current: number, previous: number): MoMMetricDelta {
  const diff = current - previous;
  const percentChange =
    previous === 0
      ? current === 0
        ? 0
        : 100
      : Math.round((diff / Math.abs(previous)) * 1000) / 10;
  return {
    current,
    previous,
    diff,
    percentChange,
    direction: diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat'
  };
}

export function calculateMonthOverMonthPnL(params: {
  monthKey: string;
  team: TeamMember[];
  clientFinancialContracts: ClientFinancialContract[];
  companyExpenses: CompanyExpense[];
  monthlyPayrolls?: MonthlyPayrollRecord[];
  recurringObligations?: RecurringObligation[];
}): MonthOverMonthPnLComparison {
  const currentMonthKey = normalizeMonthKey(params.monthKey) || getTodayIsoDate().slice(0, 7);
  const previousMonthKey = getPreviousMonthKey(currentMonthKey);

  const cur = calculateSwiftProfitLossForMonth({
    monthKey: currentMonthKey,
    team: params.team,
    clientFinancialContracts: params.clientFinancialContracts,
    companyExpenses: params.companyExpenses,
    monthlyPayrolls: params.monthlyPayrolls,
    recurringObligations: params.recurringObligations
  });
  const prev = calculateSwiftProfitLossForMonth({
    monthKey: previousMonthKey,
    team: params.team,
    clientFinancialContracts: params.clientFinancialContracts,
    companyExpenses: params.companyExpenses,
    monthlyPayrolls: params.monthlyPayrolls,
    recurringObligations: params.recurringObligations
  });

  const curExpenses = cur.operatingExpenses + cur.recurringExpenses + cur.salesCommissionsExpense;
  const prevExpenses = prev.operatingExpenses + prev.recurringExpenses + prev.salesCommissionsExpense;

  const revenue = buildDelta(cur.collectedRevenue, prev.collectedRevenue);
  const salaries = buildDelta(cur.salariesExpense, prev.salariesExpense);
  const expenses = buildDelta(curExpenses, prevExpenses);
  const netProfit = buildDelta(cur.netProfit, prev.netProfit);

  // Category-level surge detection (operating + recurring obligations)
  const curCats = new Map<string, number>();
  const prevCats = new Map<string, number>();

  (params.companyExpenses || []).forEach(exp => {
    const mk = normalizeMonthKey(exp.date);
    const cat = exp.category || 'أخرى';
    if (mk === currentMonthKey) curCats.set(cat, (curCats.get(cat) || 0) + Math.max(0, Number(exp.amount || 0)));
    if (mk === previousMonthKey) prevCats.set(cat, (prevCats.get(cat) || 0) + Math.max(0, Number(exp.amount || 0)));
  });

  (params.recurringObligations || []).forEach(rec => {
    if (!rec.paidThisPeriod || !rec.lastPaidDate) return;
    const mk = normalizeMonthKey(rec.lastPaidDate);
    const cat = rec.category || 'التزامات متكررة';
    const amt = Math.max(0, Number(rec.paidAmountThisPeriod || rec.periodicAmount || 0));
    if (mk === currentMonthKey) curCats.set(cat, (curCats.get(cat) || 0) + amt);
    if (mk === previousMonthKey) prevCats.set(cat, (prevCats.get(cat) || 0) + amt);
  });

  const allCats = new Set<string>([...curCats.keys(), ...prevCats.keys()]);
  const categoryBreakdown: ExpenseCategorySurge[] = Array.from(allCats)
    .map(category => {
      const currentAmount = curCats.get(category) || 0;
      const previousAmount = prevCats.get(category) || 0;
      const diff = currentAmount - previousAmount;
      const percentChange =
        previousAmount === 0
          ? currentAmount > 0
            ? 100
            : 0
          : Math.round((diff / previousAmount) * 1000) / 10;
      return { category, currentAmount, previousAmount, diff, percentChange };
    })
    .sort((a, b) => b.diff - a.diff);

  const topExpenseSurge = categoryBreakdown.find(c => c.diff > 0) || null;

  const curLabel = formatMonthArabic(currentMonthKey);
  const prevLabel = formatMonthArabic(previousMonthKey);

  let alertType: MonthOverMonthPnLComparison['alertType'] = 'stable';
  let alertMessage = `صافي الربح في ${curLabel} متقارب مع ${prevLabel}.`;

  if (netProfit.diff > 0) {
    alertType = 'profit_up';
    alertMessage = `ارتفاع صافي الربح في ${curLabel} بمقدار +${netProfit.diff.toLocaleString()} عن ${prevLabel} (${netProfit.percentChange > 0 ? '+' : ''}${netProfit.percentChange}%).`;
  } else if (netProfit.diff < 0) {
    alertType = 'profit_down';
    alertMessage = `هبوط صافي الربح في ${curLabel} بمقدار ${netProfit.diff.toLocaleString()} عن ${prevLabel} (${netProfit.percentChange}%).`;
  }

  return {
    currentMonthKey,
    previousMonthKey,
    currentLabel: curLabel,
    previousLabel: prevLabel,
    revenue,
    salaries,
    expenses,
    netProfit,
    topExpenseSurge,
    categoryBreakdown,
    alertType,
    alertMessage
  };
}

// ============================================================================
// 6. Client Contracts Archive + 15-Day Domain/Hosting Renewal Alerts
// ============================================================================

export interface DomainHostingAlertItem {
  id: string;
  renewalId: string;
  clientName: string;
  company: string;
  assetType: 'domain' | 'hosting';
  assetName: string;
  expiryDate: string;
  daysRemaining: number; // negative = expired
  severity: 'expired' | 'urgent';
}

export function getDomainHostingAlerts(
  clientRenewals: ClientRenewal[],
  todayStr: string = getTodayIsoDate(),
  daysAhead = 15
): DomainHostingAlertItem[] {
  const alerts: DomainHostingAlertItem[] = [];

  (clientRenewals || []).forEach(r => {
    if (!r || r.status === 'cancelled') return;

    if (r.domainExpiryDate) {
      const days = daysBetweenIsoDates(todayStr, r.domainExpiryDate);
      if (days <= daysAhead) {
        alerts.push({
          id: `${r.id}-domain`,
          renewalId: r.id,
          clientName: r.clientName,
          company: r.company || r.clientName,
          assetType: 'domain',
          assetName: r.domainName || r.websiteUrl || 'الدومين الرئيسي',
          expiryDate: r.domainExpiryDate.slice(0, 10),
          daysRemaining: days,
          severity: days < 0 ? 'expired' : 'urgent'
        });
      }
    }

    if (r.hostingExpiryDate) {
      const days = daysBetweenIsoDates(todayStr, r.hostingExpiryDate);
      if (days <= daysAhead) {
        alerts.push({
          id: `${r.id}-hosting`,
          renewalId: r.id,
          clientName: r.clientName,
          company: r.company || r.clientName,
          assetType: 'hosting',
          assetName: r.hostingProvider || 'الاستضافة / السيرفر',
          expiryDate: r.hostingExpiryDate.slice(0, 10),
          daysRemaining: days,
          severity: days < 0 ? 'expired' : 'urgent'
        });
      }
    }
  });

  return alerts.sort((a, b) => a.daysRemaining - b.daysRemaining);
}

// ============================================================================
// 7. Automated Morning / Evening Chat Digest (Top 3 Overdue + Missing Reports)
// ============================================================================

export interface DailyChatDigestData {
  slot: 'morning' | 'evening';
  dateStr: string;
  topOverdueTasks: Array<{
    id: string;
    title: string;
    assigneeName: string;
    dueDate: string;
    daysOverdue: number;
  }>;
  missingAttendanceMembers: Array<{ id: string; name: string }>;
  missingDailyReportMembers: Array<{ id: string; name: string }>;
  formattedMessage: string;
}

export function buildDailyChatDigestMessage(params: {
  slot: 'morning' | 'evening';
  tasks: Task[];
  team: TeamMember[];
  attendanceRecords: AttendanceRecord[];
  seoDailyEntries?: SeoDailySheetEntry[];
  seoTeamMemberIds?: string[];
  todayStr?: string;
  includePrivateTasks?: boolean;
}): DailyChatDigestData {
  const todayStr = params.todayStr || getTodayIsoDate();
  const activeTeam = (params.team || []).filter(m => m && m.isAccountActive !== false && m.accessLevel !== 'admin');
  const teamById = new Map((params.team || []).map(m => [m.id, m]));

  // Top 3 overdue tasks sorted by priority then oldest due date
  const prioRank: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
  const topOverdueTasks = (params.tasks || [])
    .filter(t => {
      if (!t || t.status === 'completed') return false;
      if (!params.includePrivateTasks && t.isPrivate) return false;
      if (!t.dueDate) return false;
      return t.dueDate.slice(0, 10) < todayStr;
    })
    .sort((a, b) => {
      const pDiff = (prioRank[a.priority] ?? 9) - (prioRank[b.priority] ?? 9);
      if (pDiff !== 0) return pDiff;
      return a.dueDate.localeCompare(b.dueDate);
    })
    .slice(0, 3)
    .map(t => ({
      id: t.id,
      title: t.title,
      assigneeName: teamById.get(t.assignedToId)?.name || 'غير معين',
      dueDate: t.dueDate.slice(0, 10),
      daysOverdue: Math.max(1, daysBetweenIsoDates(t.dueDate, todayStr))
    }));

  // Members missing attendance check-in today
  const checkedInIds = new Set(
    (params.attendanceRecords || [])
      .filter(r => r && r.date?.slice(0, 10) === todayStr && (r.status === 'present' || r.status === 'late' || r.status === 'leave'))
      .map(r => r.memberId)
  );
  const missingAttendanceMembers = activeTeam
    .filter(m => !checkedInIds.has(m.id))
    .map(m => ({ id: m.id, name: m.name }));

  // Members missing daily report (SEO daily entry OR completed task/timeLog today)
  const seoIds = new Set(params.seoTeamMemberIds || []);
  const submittedSeoIds = new Set(
    (params.seoDailyEntries || [])
      .filter(e => e && e.date?.slice(0, 10) === todayStr && e.status !== 'draft')
      .map(e => e.employeeId)
  );
  const loggedWorkTodayIds = new Set<string>();
  (params.tasks || []).forEach(t => {
    if (t.completedAt?.slice(0, 10) === todayStr) loggedWorkTodayIds.add(t.assignedToId);
    (t.timeLogs || []).forEach(l => {
      if (l.startDate?.slice(0, 10) === todayStr) loggedWorkTodayIds.add(l.memberId);
    });
  });

  const missingDailyReportMembers = activeTeam
    .filter(m => {
      if (seoIds.has(m.id)) return !submittedSeoIds.has(m.id);
      return !loggedWorkTodayIds.has(m.id);
    })
    .map(m => ({ id: m.id, name: m.name }));

  const header =
    params.slot === 'morning'
      ? `☀️ ملخص الصباح التلقائي — ${todayStr}`
      : `🌙 ملخص المساء التلقائي — ${todayStr}`;

  const lines: string[] = [header, ''];

  lines.push('📌 أهم 3 مهام متأخرة:');
  if (topOverdueTasks.length === 0) {
    lines.push('• ✅ لا توجد مهام متأخرة اليوم — أداء ممتاز!');
  } else {
    topOverdueTasks.forEach((t, idx) => {
      lines.push(`${idx + 1}. ${t.title} — (${t.assigneeName}) • متأخرة ${t.daysOverdue} يوم`);
    });
  }

  lines.push('');
  lines.push(`🕒 لم يسجلوا حضور اليوم (${missingAttendanceMembers.length}):`);
  if (missingAttendanceMembers.length === 0) {
    lines.push('• ✅ الجميع مسجل حضور.');
  } else {
    lines.push(`• ${missingAttendanceMembers.map(m => m.name).join('، ')}`);
  }

  lines.push('');
  lines.push(`📝 لم يسجلوا تقرير / إنجاز يومي (${missingDailyReportMembers.length}):`);
  if (missingDailyReportMembers.length === 0) {
    lines.push('• ✅ جميع التقارير اليومية مكتملة.');
  } else {
    lines.push(`• ${missingDailyReportMembers.map(m => m.name).join('، ')}`);
  }

  return {
    slot: params.slot,
    dateStr: todayStr,
    topOverdueTasks,
    missingAttendanceMembers,
    missingDailyReportMembers,
    formattedMessage: lines.join('\n')
  };
}

// ============================================================================
// 8. Automatic KPI Target Bonus -> Payroll (بونص تلقائي بناءً على التارجت)
// ============================================================================

export interface KpiBonusTargetConfig {
  id: string;
  memberId: string;
  targetType: 'sales_collection' | 'team_ontime';
  month: string; // YYYY-MM
  targetValue: number; // EGP for sales_collection, % (e.g. 90) for team_ontime
  bonusAmount: number;
  currency: string;
  appliedAt?: string;
}

export interface KpiBonusEvaluationResult {
  config: KpiBonusTargetConfig;
  memberName: string;
  memberAvatar: string;
  memberRole: string;
  actualValue: number;
  progressPercent: number;
  achieved: boolean;
  detailsLabel: string;
  alreadyAppliedInPayroll: boolean;
  currentPayrollBonus: number;
}

export function evaluateKpiTargetsAndBonuses(params: {
  targets: KpiBonusTargetConfig[];
  monthKey: string;
  team: TeamMember[];
  contracts: ClientFinancialContract[];
  tasks: Task[];
  monthlyPayrolls: MonthlyPayrollRecord[];
}): KpiBonusEvaluationResult[] {
  const monthKey = normalizeMonthKey(params.monthKey) || getTodayIsoDate().slice(0, 7);
  const teamById = new Map((params.team || []).map(m => [m.id, m]));

  return (params.targets || [])
    .filter(t => t && normalizeMonthKey(t.month) === monthKey && teamById.has(t.memberId))
    .map(config => {
      const member = teamById.get(config.memberId)!;
      let actualValue = 0;
      let detailsLabel = '';

      if (config.targetType === 'sales_collection') {
        let collected = 0;
        let paymentsCount = 0;
        (params.contracts || []).forEach(c => {
          if (c.salesOwnerId !== member.id) return;
          (c.payments || []).forEach(p => {
            if (normalizeMonthKey(p.paymentDate) === monthKey) {
              collected += Math.max(0, Number(p.amount || 0));
              paymentsCount++;
            }
          });
        });
        actualValue = collected;
        detailsLabel = `تحصيل فعلي من ${paymentsCount} دفعة`;
      } else {
        const dueTasks = (params.tasks || []).filter(
          t => t && t.assignedToId === member.id && normalizeMonthKey(t.dueDate) === monthKey
        );
        const onTimeTasks = dueTasks.filter(t => {
          if (t.status !== 'completed') return false;
          const compDate = (t.actualCompletionDate || t.completedAt || '').slice(0, 10);
          return !compDate || compDate <= t.dueDate.slice(0, 10);
        });
        actualValue = dueTasks.length > 0 ? Math.round((onTimeTasks.length / dueTasks.length) * 100) : 0;
        detailsLabel = `${onTimeTasks.length} من ${dueTasks.length} مهمة في معادها`;
      }

      const progressPercent =
        config.targetValue > 0 ? Math.min(200, Math.round((actualValue / config.targetValue) * 100)) : 0;
      const achieved = config.targetValue > 0 && actualValue >= config.targetValue;

      const existingPayroll = (params.monthlyPayrolls || []).find(
        p => p.memberId === member.id && normalizeMonthKey(p.month) === monthKey
      );
      const currentPayrollBonus = Number(existingPayroll?.bonus || 0);
      const alreadyAppliedInPayroll = Boolean(config.appliedAt && currentPayrollBonus >= config.bonusAmount);

      return {
        config,
        memberName: member.name,
        memberAvatar: member.avatar || '',
        memberRole: member.role || '',
        actualValue,
        progressPercent,
        achieved,
        detailsLabel,
        alreadyAppliedInPayroll,
        currentPayrollBonus
      };
    });
}

export function applyKpiBonusToPayroll(params: {
  member: TeamMember;
  monthKey: string;
  bonusAmount: number;
  reason: string;
  existingPayroll?: MonthlyPayrollRecord;
  currencyFallback?: string;
}): MonthlyPayrollRecord {
  const monthKey = normalizeMonthKey(params.monthKey) || getTodayIsoDate().slice(0, 7);
  const existing = params.existingPayroll;
  const baseSalary = Math.max(0, Number(existing?.baseSalary ?? params.member.salary ?? 0));
  const allowances = Math.max(0, Number(existing?.allowances ?? params.member.allowances ?? 0));
  const nextBonus = Math.max(0, Number(existing?.bonus || 0) + Math.max(0, Number(params.bonusAmount || 0)));
  const totalDeductions = Math.max(0, Number(existing?.totalDeductions || 0));
  const netPayable = Math.max(0, baseSalary + allowances + nextBonus - totalDeductions);

  return {
    id: existing?.id || `pay-${params.member.id}-${monthKey}`,
    memberId: params.member.id,
    memberName: params.member.name,
    month: monthKey,
    baseSalary,
    salaryCurrency: existing?.salaryCurrency || params.member.salaryCurrency || params.currencyFallback || 'ج.م',
    allowances,
    bonus: nextBonus,
    attendedDays: existing?.attendedDays ?? 22,
    absentDays: existing?.absentDays ?? 0,
    lateMinutes: existing?.lateMinutes ?? 0,
    absenceDeduction: existing?.absenceDeduction ?? 0,
    delayDeduction: existing?.delayDeduction ?? 0,
    otherDeductions: existing?.otherDeductions ?? 0,
    totalDeductions,
    netPayable,
    paymentStatus: existing?.paymentStatus || 'pending',
    paidAt: existing?.paidAt,
    paymentMethod: existing?.paymentMethod,
    notes: existing?.notes ? `${existing.notes} | ${params.reason}` : params.reason
  };
}

export { ARABIC_MONTH_NAMES, addMonthsToDate };
