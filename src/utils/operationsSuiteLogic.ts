import type {
  ClientFinancialContract,
  ClientRenewal,
  CompanyExpense,
  CompanySubscription,
  EmployeeLoanAdvance,
  ExpenseBudgetLimit,
  Lead,
  LeavePermissionRequest,
  OffboardingChecklistItem,
  QuoteLineItem,
  Task,
  TeamMember
} from '../types/crm';

export const MS_PER_DAY = 24 * 60 * 60 * 1000;

function parseYmd(dateStr?: string): Date | null {
  if (!dateStr) return null;
  const clean = dateStr.trim().slice(0, 10);
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    const parsed = new Date(dateStr);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  const y = Number(match[1]);
  const m = Number(match[2]) - 1;
  const d = Number(match[3]);
  const dt = new Date(Date.UTC(y, m, d));
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export function formatYmd(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function daysBetween(startIso?: string, endIso?: string): number {
  const start = parseYmd(startIso);
  const end = parseYmd(endIso);
  if (!start || !end) return 0;
  return Math.floor((end.getTime() - start.getTime()) / MS_PER_DAY);
}

// ==================== 1. السُلف والعُهد ====================

export interface EmployeeLoanSummary {
  totalLoans: number;
  totalCustody: number;
  totalApproved: number;
  totalSettled: number;
  outstandingBalance: number;
  pendingCount: number;
  entries: EmployeeLoanAdvance[];
}

export function computeEmployeeLoanSummary(
  loans: EmployeeLoanAdvance[],
  memberId: string
): EmployeeLoanSummary {
  const entries = loans.filter(item => item.memberId === memberId);
  let totalLoans = 0;
  let totalCustody = 0;
  let totalApproved = 0;
  let totalSettled = 0;
  let pendingCount = 0;

  for (const item of entries) {
    const amount = Math.max(0, Number(item.amount) || 0);
    const settled = Math.max(0, Math.min(amount, Number(item.settledAmount) || 0));
    if (item.status === 'pending') {
      pendingCount += 1;
      continue;
    }
    if (item.status === 'rejected') continue;

    if (item.type === 'loan') totalLoans += amount;
    if (item.type === 'custody') totalCustody += amount;
    totalApproved += amount;
    totalSettled += item.status === 'settled' ? amount : settled;
  }

  return {
    totalLoans,
    totalCustody,
    totalApproved,
    totalSettled,
    outstandingBalance: Math.max(0, totalApproved - totalSettled),
    pendingCount,
    entries: [...entries].sort((a, b) => (b.requestDate || '').localeCompare(a.requestDate || ''))
  };
}

export function getMonthlyLoanDeduction(
  loans: EmployeeLoanAdvance[],
  memberId: string,
  month: string
): number {
  return loans.reduce((sum, item) => {
    if (item.memberId !== memberId) return sum;
    if (item.deductMonth !== month) return sum;
    if (item.status !== 'approved') return sum;
    const amount = Math.max(0, Number(item.amount) || 0);
    const settled = Math.max(0, Math.min(amount, Number(item.settledAmount) || 0));
    return sum + Math.max(0, amount - settled);
  }, 0);
}

// ==================== 2. الإجازات والأذونات ====================

export function expandLeaveRequestToDates(request: Pick<LeavePermissionRequest, 'date' | 'endDate'>): string[] {
  const start = parseYmd(request.date);
  if (!start) return [];
  const end = parseYmd(request.endDate || request.date) || start;
  if (end.getTime() < start.getTime()) return [formatYmd(start)];

  const dates: string[] = [];
  const maxDays = 60;
  let cursor = new Date(start.getTime());
  while (cursor.getTime() <= end.getTime() && dates.length < maxDays) {
    dates.push(formatYmd(cursor));
    cursor = new Date(cursor.getTime() + MS_PER_DAY);
  }
  return dates;
}

export function isPermissionRequest(type: LeavePermissionRequest['type']): boolean {
  return type === 'late_permission' || type === 'early_leave';
}

export function getLeaveTypeLabel(type: LeavePermissionRequest['type']): string {
  switch (type) {
    case 'annual_leave':
      return 'إجازة سنوية';
    case 'sick_leave':
      return 'إجازة مرضية';
    case 'emergency_leave':
      return 'إجازة عارضة / طارئة';
    case 'late_permission':
      return 'إذن تأخير';
    case 'early_leave':
      return 'إذن انصراف مبكر';
  }
}

// ==================== 3. عروض الأسعار (Quotes) ====================

export function computeQuoteTotals(items: QuoteLineItem[], discountAmount = 0): {
  subtotal: number;
  discount: number;
  totalAmount: number;
} {
  const subtotal = items.reduce((sum, item) => {
    const qty = Math.max(0, Number(item.quantity) || 0);
    const price = Math.max(0, Number(item.unitPrice) || 0);
    return sum + qty * price;
  }, 0);
  const discount = Math.max(0, Math.min(subtotal, Number(discountAmount) || 0));
  const totalAmount = Math.max(0, Math.round((subtotal - discount) * 100) / 100);
  return {
    subtotal: Math.round(subtotal * 100) / 100,
    discount: Math.round(discount * 100) / 100,
    totalAmount
  };
}

export function buildQuoteInstallments(
  totalAmount: number,
  installmentCount: number,
  startDateIso: string
): Array<{
  id: string;
  installmentNumber: number;
  label: string;
  amount: number;
  dueDate: string;
  status: 'pending';
}> {
  const safeCount = Math.max(1, Math.min(24, Math.floor(installmentCount || 1)));
  const start = parseYmd(startDateIso) || new Date();
  const baseAmount = Math.floor((totalAmount / safeCount) * 100) / 100;
  const remainder = Math.round((totalAmount - baseAmount * safeCount) * 100) / 100;

  return Array.from({ length: safeCount }, (_, idx) => {
    const due = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + idx, start.getUTCDate()));
    const amount = idx === safeCount - 1 ? Math.round((baseAmount + remainder) * 100) / 100 : baseAmount;
    return {
      id: `inst-qt-${Date.now()}-${idx + 1}`,
      installmentNumber: idx + 1,
      label: safeCount === 1 ? 'الدفعة الكاملة' : idx === 0 ? 'الدفعة المقدمة' : `القسط ${idx + 1}`,
      amount,
      dueDate: formatYmd(due),
      status: 'pending' as const
    };
  });
}

// ==================== 4. تقرير الإنجاز الشهري للعميل ====================

export interface MonthlyClientReportData {
  clientName: string;
  month: string;
  totalTasks: number;
  completedTasks: number;
  inProgressTasks: number;
  completionRate: number;
  totalHours: number;
  deliverables: string[];
  whatsAppMessage: string;
}

export function computeMonthlyClientReport(
  tasks: Task[],
  client: Pick<ClientRenewal, 'id' | 'clientName' | 'company' | 'serviceName'>,
  month: string
): MonthlyClientReportData {
  const targetName = (client.clientName || '').trim().toLowerCase();
  const targetCompany = (client.company || '').trim().toLowerCase();

  const matchingTasks = tasks.filter(task => {
    if (task.isPrivate) return false;
    const matchesClient =
      (task.clientRenewalId && task.clientRenewalId === client.id) ||
      (task.relatedTo?.type === 'client' && task.relatedTo.id === client.id) ||
      (targetName && (task.clientName || task.relatedTo?.name || '').trim().toLowerCase() === targetName) ||
      (targetCompany && (task.company || '').trim().toLowerCase() === targetCompany);
    if (!matchesClient) return false;

    const dateRef = task.completedAt || task.actualCompletionDate || task.dueDate || task.createdAt || '';
    return dateRef.startsWith(month);
  });

  const completed = matchingTasks.filter(t => t.status === 'completed');
  const inProgress = matchingTasks.filter(t => t.status === 'in_progress' || t.status === 'review');
  const totalMinutes = matchingTasks.reduce((sum, t) => {
    if (typeof t.totalLoggedMinutes === 'number' && t.totalLoggedMinutes > 0) {
      return sum + t.totalLoggedMinutes;
    }
    const logged = (t.timeLogs || []).reduce((acc, l) => acc + (Number(l.durationMinutes) || 0), 0);
    return sum + logged;
  }, 0);

  const completionRate =
    matchingTasks.length > 0 ? Math.round((completed.length / matchingTasks.length) * 100) : 0;
  const totalHours = Math.round((totalMinutes / 60) * 10) / 10;
  const deliverables = completed.slice(0, 12).map(t => t.title);

  const lines = [
    `مرحباً أستاذ/ة ${client.clientName}،`,
    `يسعدنا مشاركة *تقرير الإنجاز الشهري* (${month}) لخدمة: ${client.serviceName}`,
    ``,
    `• إجمالي المهام: ${matchingTasks.length}`,
    `• المهام المكتملة: ${completed.length} (${completionRate}%)`,
    `• إجمالي ساعات العمل المنفذة: ${totalHours} ساعة`,
    ...(deliverables.length > 0
      ? [``, `أبرز التسليمات المكتملة:`, ...deliverables.slice(0, 6).map(d => `✅ ${d}`)]
      : []),
    ``,
    `شكراً لثقتكم بنا ونتطلع لمواصلة النجاح في الشهر القادم!`
  ];

  return {
    clientName: client.clientName,
    month,
    totalTasks: matchingTasks.length,
    completedTasks: completed.length,
    inProgressTasks: inProgress.length,
    completionRate,
    totalHours,
    deliverables,
    whatsAppMessage: lines.join('\n')
  };
}

// ==================== 5. ميزانية المصروفات والتنبيه عند 80% ====================

export interface BudgetUsageRow {
  category: string;
  monthlyLimit: number;
  spent: number;
  remaining: number;
  usagePercent: number;
  alertThresholdPercent: number;
  currency: string;
  status: 'ok' | 'warning' | 'exceeded' | 'unbounded';
}

export function computeBudgetUsage(
  expenses: CompanyExpense[],
  budgets: ExpenseBudgetLimit[],
  month: string
): BudgetUsageRow[] {
  const spentByCategory = new Map<string, number>();
  for (const exp of expenses) {
    if (!exp.date || !exp.date.startsWith(month)) continue;
    const key = exp.category || 'أخرى';
    spentByCategory.set(key, (spentByCategory.get(key) || 0) + (Number(exp.amount) || 0));
  }

  const budgetByCategory = new Map<string, ExpenseBudgetLimit>();
  for (const b of budgets) {
    budgetByCategory.set(b.category, b);
  }

  const allCategories = new Set<string>([...spentByCategory.keys(), ...budgetByCategory.keys()]);
  const rows: BudgetUsageRow[] = [];

  for (const category of allCategories) {
    const spent = Math.round((spentByCategory.get(category) || 0) * 100) / 100;
    const limitObj = budgetByCategory.get(category);
    const monthlyLimit = limitObj ? Math.max(0, Number(limitObj.monthlyLimit) || 0) : 0;
    const threshold = limitObj?.alertThresholdPercent || 80;
    const currency = limitObj?.currency || 'ج.م';

    if (monthlyLimit <= 0) {
      rows.push({
        category,
        monthlyLimit: 0,
        spent,
        remaining: 0,
        usagePercent: 0,
        alertThresholdPercent: threshold,
        currency,
        status: 'unbounded'
      });
      continue;
    }

    const usagePercent = Math.round((spent / monthlyLimit) * 100);
    const status: BudgetUsageRow['status'] =
      usagePercent >= 100 ? 'exceeded' : usagePercent >= threshold ? 'warning' : 'ok';

    rows.push({
      category,
      monthlyLimit,
      spent,
      remaining: Math.round((monthlyLimit - spent) * 100) / 100,
      usagePercent,
      alertThresholdPercent: threshold,
      currency,
      status
    });
  }

  return rows.sort((a, b) => b.usagePercent - a.usagePercent);
}

// ==================== 6. متابعة أدوات واشتراكات الشركة ====================

export interface SubscriptionsAnalysis {
  activeCount: number;
  unusedCount: number;
  monthlyNormalizedTotal: number;
  wastedMonthlyTotal: number;
  expiringSoon: Array<CompanySubscription & { daysLeft: number }>;
}

export function analyzeSubscriptions(
  subscriptions: CompanySubscription[],
  todayIso: string
): SubscriptionsAnalysis {
  let activeCount = 0;
  let unusedCount = 0;
  let monthlyNormalizedTotal = 0;
  let wastedMonthlyTotal = 0;
  const expiringSoon: Array<CompanySubscription & { daysLeft: number }> = [];

  for (const sub of subscriptions) {
    if (sub.status === 'cancelled') continue;
    const monthlyCost =
      sub.billingCycle === 'yearly' ? (Number(sub.cost) || 0) / 12 : Number(sub.cost) || 0;

    monthlyNormalizedTotal += monthlyCost;
    if (sub.status === 'active') activeCount += 1;
    if (sub.status === 'unused') {
      unusedCount += 1;
      wastedMonthlyTotal += monthlyCost;
    }

    const daysLeft = daysBetween(todayIso, sub.renewalDate);
    if (daysLeft >= -7 && daysLeft <= 14) {
      expiringSoon.push({ ...sub, daysLeft });
    }
  }

  return {
    activeCount,
    unusedCount,
    monthlyNormalizedTotal: Math.round(monthlyNormalizedTotal * 100) / 100,
    wastedMonthlyTotal: Math.round(wastedMonthlyTotal * 100) / 100,
    expiringSoon: expiringSoon.sort((a, b) => a.daysLeft - b.daysLeft)
  };
}

// ==================== 7. فحص صحة التسعير (Price Health Check) ====================

export interface PriceHealthAlert {
  clientId: string;
  clientName: string;
  company: string;
  serviceName: string;
  monthlyValue: number;
  currency: string;
  trackedHours: number;
  estimatedLaborCost: number;
  contractAgeDays: number;
  marginPercent: number;
  flags: Array<'overworked' | 'stale_price'>;
  recommendedMonthlyValue: number;
  reason: string;
}

export function computePriceHealthChecks(
  clients: ClientRenewal[],
  tasks: Task[],
  contracts: ClientFinancialContract[],
  team: TeamMember[],
  todayIso: string,
  defaultHourlyRate = 150
): PriceHealthAlert[] {
  const memberHourlyRate = new Map<string, number>();
  for (const m of team) {
    const monthly = Number(m.salary) || 0;
    const rate = monthly > 0 ? monthly / 160 : defaultHourlyRate;
    memberHourlyRate.set(m.id, rate);
  }

  const alerts: PriceHealthAlert[] = [];

  for (const client of clients) {
    if (client.status === 'cancelled' || client.status === 'suspended') continue;

    const cycleDivisor =
      client.planCycle === 'سنوي'
        ? 12
        : client.planCycle === 'نصف سنوي'
        ? 6
        : client.planCycle === 'ربع سنوي'
        ? 3
        : 1;
    const monthlyValue = Math.round(((Number(client.amount) || 0) / cycleDivisor) * 100) / 100;

    const targetName = (client.clientName || '').trim().toLowerCase();
    const clientTasks = tasks.filter(
      t =>
        (t.clientRenewalId && t.clientRenewalId === client.id) ||
        (targetName && (t.clientName || t.relatedTo?.name || '').trim().toLowerCase() === targetName)
    );

    let totalMinutes = 0;
    let estimatedLaborCost = 0;
    for (const t of clientTasks) {
      const rate = memberHourlyRate.get(t.assignedToId) || defaultHourlyRate;
      const mins =
        typeof t.totalLoggedMinutes === 'number' && t.totalLoggedMinutes > 0
          ? t.totalLoggedMinutes
          : (t.timeLogs || []).reduce((acc, l) => acc + (Number(l.durationMinutes) || 0), 0);
      totalMinutes += mins;
      estimatedLaborCost += (mins / 60) * rate;
    }

    const trackedHours = Math.round((totalMinutes / 60) * 10) / 10;
    estimatedLaborCost = Math.round(estimatedLaborCost);

    const linkedContract = contracts.find(
      c => c.clientId === client.id || (c.clientName || '').trim().toLowerCase() === targetName
    );
    const startRef = client.firstSubscribedAt || client.startDate || linkedContract?.contractStartDate || client.createdAt;
    const contractAgeDays = Math.max(0, daysBetween(startRef, todayIso));

    const flags: Array<'overworked' | 'stale_price'> = [];
    const marginPercent =
      monthlyValue > 0 ? Math.round(((monthlyValue - estimatedLaborCost) / monthlyValue) * 100) : 0;

    if (monthlyValue > 0 && estimatedLaborCost >= monthlyValue * 0.75) {
      flags.push('overworked');
    }
    if (contractAgeDays >= 365) {
      flags.push('stale_price');
    }

    if (flags.length === 0) continue;

    const reasons: string[] = [];
    if (flags.includes('overworked')) {
      reasons.push(`تكلفة الجهد المسجل (${estimatedLaborCost.toLocaleString()}) تعادل ${Math.round((estimatedLaborCost / Math.max(1, monthlyValue)) * 100)}% من قيمة الباقة الشهرية`);
    }
    if (flags.includes('stale_price')) {
      reasons.push(`مضى ${Math.floor(contractAgeDays / 30)} شهراً على التعاقد بدون تعديل السعر`);
    }

    const suggestedByCost = Math.ceil((estimatedLaborCost * 1.45) / 100) * 100;
    const suggestedByAge = Math.ceil((monthlyValue * 1.15) / 100) * 100;
    const recommendedMonthlyValue = Math.max(suggestedByCost, suggestedByAge, monthlyValue);

    alerts.push({
      clientId: client.id,
      clientName: client.clientName,
      company: client.company,
      serviceName: client.serviceName,
      monthlyValue,
      currency: client.currency || 'ج.م',
      trackedHours,
      estimatedLaborCost,
      contractAgeDays,
      marginPercent,
      flags,
      recommendedMonthlyValue,
      reason: reasons.join(' • ')
    });
  }

  return alerts.sort((a, b) => a.marginPercent - b.marginPercent);
}

// ==================== 8. تنبيه الصفقات الراكدة في السيلز ====================

export interface StaleLeadAlert {
  lead: Lead;
  daysIdle: number;
  lastTouchDate: string;
  whatsAppMessage: string;
}

export function findStaleLeads(
  leads: Lead[],
  daysThreshold = 3,
  todayIso: string
): StaleLeadAlert[] {
  const safeThreshold = Math.max(1, Math.floor(daysThreshold));
  const results: StaleLeadAlert[] = [];

  for (const lead of leads) {
    if (lead.isConvertedToClient) continue;
    if (lead.status === 'صفقة ناجحة (Won)' || lead.status === 'غير مؤهل') continue;

    const lastTouchDate = lead.lastContactedAt || lead.updatedAt || lead.createdAt || todayIso;
    const daysIdle = Math.max(0, daysBetween(lastTouchDate, todayIso));
    if (daysIdle < safeThreshold) continue;

    const message = [
      `أهلاً أستاذ/ة ${lead.name}،`,
      `حبيت أطمئن على حضرتك بخصوص العرض الذي تحدثنا عنه${lead.company ? ` لشركة ${lead.company}` : ''}.`,
      `هل في أي استفسارات أو تفاصيل إضافية تساعد حضرتك في اتخاذ القرار؟ يسعدنا نساعدك في أي وقت!`
    ].join('\n');

    results.push({
      lead,
      daysIdle,
      lastTouchDate: lastTouchDate.slice(0, 10),
      whatsAppMessage: message
    });
  }

  return results.sort((a, b) => b.daysIdle - a.daysIdle);
}

// ==================== 9. قائمة تسليم وإغلاق عميل (Offboarding Checklist) ====================

export function buildDefaultOffboardingItems(
  openTasksCount: number,
  remainingBalance: number,
  currency = 'ج.م'
): OffboardingChecklistItem[] {
  return [
    {
      id: 'ob-settle',
      key: 'settle_balance',
      label:
        remainingBalance > 0
          ? `تصفية الحساب المتبقي (${remainingBalance.toLocaleString()} ${currency})`
          : 'التأكد من تصفية الحساب المالي وعدم وجود مستحقات متبقية',
      completed: remainingBalance <= 0
    },
    {
      id: 'ob-invoice',
      key: 'final_invoice',
      label: 'إرسال مخالصة نهائية أو آخر فاتورة رسمية للعميل',
      completed: false
    },
    {
      id: 'ob-access',
      key: 'revoke_access',
      label: 'سحب الصلاحيات وتغيير كلمات المرور وإلغاء ربط الحسابات',
      completed: false
    },
    {
      id: 'ob-files',
      key: 'deliver_files',
      label: 'تسليم كافة الملفات النهائية والتصميمات وروابط الدرايف للعميل',
      completed: false
    },
    {
      id: 'ob-tasks',
      key: 'close_tasks',
      label:
        openTasksCount > 0
          ? `إغلاق المهام المفتوحة المرتبطة بالعميل (${openTasksCount} مهمة)`
          : 'التأكد من إغلاق كافة المهام المفتوحة للعميل',
      completed: openTasksCount === 0
    }
  ];
}

export function cleanWhatsAppPhone(phone?: string): string {
  const digits = (phone || '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('01') && digits.length === 11) return `20${digits.slice(1)}`;
  return digits;
}

export function buildWhatsAppUrl(phone: string | undefined, message: string): string {
  const cleaned = cleanWhatsAppPhone(phone);
  const encoded = encodeURIComponent(message);
  return cleaned ? `https://wa.me/${cleaned}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}
