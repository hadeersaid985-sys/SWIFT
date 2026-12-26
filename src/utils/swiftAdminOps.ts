import type {
  ClientContentCalendarItem,
  ClientFinancialContract,
  ClientInvoice,
  ClientRenewal,
  ClientRevisionConfig,
  ClientRevisionRequest,
  ClientRevisionSummary,
  CompanyExpense,
  MonthlyPayrollRecord,
  PublicPortalContentItem,
  QuarterlyAccountantExpenseRow,
  QuarterlyAccountantPackage,
  QuarterlyAccountantPaymentRow,
  QuarterlyAccountantPayrollRow,
  QuarterlyPaymentMethodSummary
} from '../types/crm';

export function sanitizeSafeExternalUrl(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function getQuarterDateRange(
  year: number,
  quarter: 1 | 2 | 3 | 4
): { startDate: string; endDate: string; months: string[]; label: string } {
  const safeYear = Math.max(2020, Math.min(2100, Math.floor(year) || new Date().getFullYear()));
  const startMonth = (quarter - 1) * 3 + 1;
  const endMonth = startMonth + 2;
  const lastDay = new Date(safeYear, endMonth, 0).getDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  const months = [
    `${safeYear}-${pad(startMonth)}`,
    `${safeYear}-${pad(startMonth + 1)}`,
    `${safeYear}-${pad(endMonth)}`
  ];
  const quarterNames: Record<1 | 2 | 3 | 4, string> = {
    1: 'الربع الأول (يناير - مارس)',
    2: 'الربع الثاني (أبريل - يونيو)',
    3: 'الربع الثالث (يوليو - سبتمبر)',
    4: 'الربع الرابع (أكتوبر - ديسمبر)'
  };
  return {
    startDate: `${safeYear}-${pad(startMonth)}-01`,
    endDate: `${safeYear}-${pad(endMonth)}-${pad(lastDay)}`,
    months,
    label: `${quarterNames[quarter]} ${safeYear}`
  };
}

function isDateInRange(dateStr: string | undefined, startDate: string, endDate: string): boolean {
  if (!dateStr || typeof dateStr !== 'string') return false;
  const day = dateStr.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  return day >= startDate && day <= endDate;
}

function normalizeMethodBucket(method?: string): string {
  const m = String(method || '').trim().toLowerCase();
  if (!m) return 'غير محدد';
  if (m.includes('بنك') || m.includes('تحويل') || m.includes('شيك') || m.includes('bank') || m.includes('instapay') || m.includes('إنستاباي')) {
    return 'تحويل بنكي / إنستاباي';
  }
  if (m.includes('فودافون') || m.includes('محفظ') || m.includes('wallet')) {
    return 'محافظ إلكترونية';
  }
  if (m.includes('فيزا') || m.includes('بطاق') || m.includes('card') || m.includes('visa')) {
    return 'بطاقة بنكية / فيزا';
  }
  if (m.includes('كاش') || m.includes('نقد') || m.includes('cash')) {
    return 'كاش نقدياً';
  }
  return method!.trim();
}

export function buildQuarterlyAccountantPackage(params: {
  year: number;
  quarter: 1 | 2 | 3 | 4;
  contracts: ClientFinancialContract[];
  invoices?: ClientInvoice[];
  companyExpenses: CompanyExpense[];
  monthlyPayrolls: MonthlyPayrollRecord[];
  clientRenewals?: ClientRenewal[];
  vatRatePercent?: number;
  withholdingRatePercent?: number;
  currency?: string;
}): QuarterlyAccountantPackage {
  const {
    year,
    quarter,
    contracts = [],
    invoices = [],
    companyExpenses = [],
    monthlyPayrolls = [],
    clientRenewals = [],
    currency = 'ج.م'
  } = params;

  const vatRatePercent = Math.max(0, Math.min(30, Number(params.vatRatePercent ?? 14) || 0));
  const withholdingRatePercent = Math.max(0, Math.min(15, Number(params.withholdingRatePercent ?? 1) || 0));
  const { startDate, endDate, months, label } = getQuarterDateRange(year, quarter);
  const monthSet = new Set(months);

  const revenueRows: QuarterlyAccountantPaymentRow[] = [];
  const seenPaymentKeys = new Set<string>();

  // 1. Contract payments collected in quarter
  contracts.forEach(contract => {
    (contract.payments || []).forEach(p => {
      if (!isDateInRange(p.paymentDate, startDate, endDate)) return;
      const amt = Number(p.amount || 0);
      if (amt <= 0) return;
      seenPaymentKeys.add(`${p.id}`);
      revenueRows.push({
        id: p.id,
        date: p.paymentDate.slice(0, 10),
        clientName: contract.clientName || p.clientName,
        companyName: contract.companyName || '-',
        serviceTitle: contract.serviceTitle || '-',
        amount: amt,
        currency: p.currency || contract.currency || currency,
        paymentMethod: p.paymentMethod || 'تحويل بنكي',
        referenceNumber: p.referenceNumber,
        source: 'دفعة عقد'
      });
    });
  });

  // 2. Paid invoices in quarter (avoid duplicate if already linked to a payment)
  invoices.forEach(inv => {
    if (!inv || inv.status !== 'paid') return;
    const lastPayment = Array.isArray(inv.payments) && inv.payments.length > 0
      ? inv.payments[inv.payments.length - 1]
      : undefined;
    const invDate = (lastPayment?.paymentDate || inv.issueDate || inv.createdAt || '').slice(0, 10);
    if (!isDateInRange(invDate, startDate, endDate)) return;
    if (seenPaymentKeys.has(inv.id)) return;
    const amt = Number(inv.totalAmount || 0);
    if (amt <= 0) return;
    revenueRows.push({
      id: inv.id,
      date: invDate,
      clientName: inv.clientName || '-',
      companyName: inv.companyName || '-',
      serviceTitle: inv.invoiceNumber ? `فاتورة ${inv.invoiceNumber}` : 'فاتورة عميل',
      amount: amt,
      currency,
      paymentMethod: lastPayment?.paymentMethod || 'تحويل بنكي',
      referenceNumber: lastPayment?.referenceNumber || inv.invoiceNumber,
      source: 'فاتورة'
    });
  });

  // 3. Renewal history paid in quarter (only if not duplicated by contract payment of same client/date/amount)
  clientRenewals.forEach(ren => {
    (ren.renewalHistory || []).forEach(h => {
      const hDate = String(h.date || '').slice(0, 10);
      if (!isDateInRange(hDate, startDate, endDate)) return;
      const amt = Number(h.amount || 0);
      if (amt <= 0) return;
      const dup = revenueRows.some(
        r => r.date === hDate && r.amount === amt && r.clientName === ren.clientName
      );
      if (dup) return;
      revenueRows.push({
        id: h.id,
        date: hDate,
        clientName: ren.clientName,
        companyName: ren.company || '-',
        serviceTitle: `${ren.serviceName || 'تجديد اشتراك'} (${h.cycle || ren.planCycle})`,
        amount: amt,
        currency: ren.currency || currency,
        paymentMethod: 'تحويل بنكي',
        referenceNumber: h.receiptNumber,
        source: 'تجديد اشتراك'
      });
    });
  });

  revenueRows.sort((a, b) => a.date.localeCompare(b.date));

  // Expenses in quarter
  const expenseRows: QuarterlyAccountantExpenseRow[] = companyExpenses
    .filter(e => isDateInRange(e.date, startDate, endDate) && Number(e.amount || 0) > 0)
    .map(e => ({
      id: e.id,
      date: e.date.slice(0, 10),
      category: e.category || 'مصروفات عامة',
      description: e.title || e.notes || '-',
      vendorName: e.notes || undefined,
      amount: Number(e.amount || 0),
      currency: e.currency || currency,
      paymentMethod: 'كاش نقدياً',
      referenceNumber: undefined
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  // Payrolls in quarter (only months inside quarter)
  const payrollEntries = monthlyPayrolls
    .filter(p => monthSet.has(String(p.month || '').slice(0, 7)));

  const payrollRows: QuarterlyAccountantPayrollRow[] = payrollEntries
    .map(p => ({
      id: p.id,
      month: String(p.month || '').slice(0, 7),
      memberName: p.memberName,
      baseSalary: Number(p.baseSalary || 0) + Number(p.allowances || 0),
      bonuses: Number(p.bonus || 0),
      deductions: Number(p.totalDeductions || 0),
      netPaid: Number(p.netPayable || 0),
      status: p.paymentStatus === 'paid' ? 'تم الصرف' : 'مسودة',
      currency: p.salaryCurrency || currency
    }))
    .sort((a, b) => a.month.localeCompare(b.month) || a.memberName.localeCompare(b.memberName));

  // Payment Method Breakdown (Bank vs Cash vs Wallet vs Card)
  const methodMap = new Map<string, QuarterlyPaymentMethodSummary>();
  const ensureBucket = (rawMethod?: string) => {
    const bucket = normalizeMethodBucket(rawMethod);
    let item = methodMap.get(bucket);
    if (!item) {
      item = { method: bucket, inflow: 0, outflow: 0, net: 0, transactionsCount: 0 };
      methodMap.set(bucket, item);
    }
    return item;
  };

  revenueRows.forEach(r => {
    const b = ensureBucket(r.paymentMethod);
    b.inflow += r.amount;
    b.net += r.amount;
    b.transactionsCount += 1;
  });
  expenseRows.forEach(e => {
    const b = ensureBucket(e.paymentMethod);
    b.outflow += e.amount;
    b.net -= e.amount;
    b.transactionsCount += 1;
  });
  payrollEntries.forEach(pr => {
    const net = Number(pr.netPayable || 0);
    if (net <= 0) return;
    const b = ensureBucket(pr.paymentMethod || 'تحويل بنكي');
    b.outflow += net;
    b.net -= net;
    b.transactionsCount += 1;
  });

  const round2 = (n: number) => Math.round(n * 100) / 100;

  const totalCollectedRevenue = round2(revenueRows.reduce((s, r) => s + r.amount, 0));
  const totalExpenses = round2(expenseRows.reduce((s, e) => s + e.amount, 0));
  const totalPayroll = round2(payrollRows.reduce((s, p) => s + p.netPaid, 0));
  const totalOutflow = round2(totalExpenses + totalPayroll);
  const netBeforeTax = round2(totalCollectedRevenue - totalOutflow);

  const estimatedVatOutput = round2((totalCollectedRevenue * vatRatePercent) / 100);
  const estimatedVatInput = round2((totalExpenses * vatRatePercent) / 100);
  const netVatPayable = round2(Math.max(0, estimatedVatOutput - estimatedVatInput));
  const estimatedWithholdingTax = round2((totalCollectedRevenue * withholdingRatePercent) / 100);
  const netAfterTax = round2(netBeforeTax - netVatPayable - estimatedWithholdingTax);

  return {
    year,
    quarter,
    label,
    startDate,
    endDate,
    currency,
    vatRatePercent,
    withholdingRatePercent,
    totals: {
      totalCollectedRevenue,
      totalExpenses,
      totalPayroll,
      totalOutflow,
      netBeforeTax,
      estimatedVatOutput,
      estimatedVatInput,
      netVatPayable,
      estimatedWithholdingTax,
      netAfterTax
    },
    revenueRows,
    expenseRows,
    payrollRows,
    paymentMethodBreakdown: Array.from(methodMap.values()).sort((a, b) => b.inflow + b.outflow - (a.inflow + a.outflow))
  };
}

export function summarizeClientRevisions(params: {
  clientId: string;
  month: string;
  config?: Partial<ClientRevisionConfig> | null;
  requests: ClientRevisionRequest[];
  defaultCurrency?: string;
}): ClientRevisionSummary {
  const { clientId, month, config, requests, defaultCurrency = 'ج.م' } = params;
  const monthKey = String(month || '').slice(0, 7);
  const monthlyLimit = Math.max(0, Math.floor(Number(config?.monthlyLimit ?? 3)));
  const extraRevisionFee = Math.max(0, Number(config?.extraRevisionFee ?? 0));
  const currency = config?.currency || defaultCurrency;

  const matching = (requests || []).filter(
    r => r && r.clientId === clientId && String(r.month || r.date || '').slice(0, 7) === monthKey
  );

  // Waived requests do not count toward billable extras, still tracked in usedCount unless waived?
  // Business rule: usedCount counts all non-waived revision requests against the monthly package.
  const counted = matching.filter(r => r.status !== 'waived');
  const usedCount = counted.length;
  const remainingCount = Math.max(0, monthlyLimit - usedCount);
  const extraCount = Math.max(0, usedCount - monthlyLimit);

  // Explicitly billed revisions use their custom fee or default fee; remaining extras beyond limit are suggested billable.
  const billedItems = matching.filter(r => r.status === 'billed');
  const explicitBilledSum = billedItems.reduce(
    (s, r) => s + Number(r.extraFeeAmount !== undefined ? r.extraFeeAmount : extraRevisionFee),
    0
  );
  const unbilledExtraCount = Math.max(0, extraCount - billedItems.length);
  const billableExtraCount = Math.max(billedItems.length, extraCount);
  const suggestedExtraFeeTotal = Math.round((explicitBilledSum + unbilledExtraCount * extraRevisionFee) * 100) / 100;

  return {
    clientId,
    month: monthKey,
    monthlyLimit,
    usedCount,
    remainingCount,
    extraCount,
    isNearLimit: monthlyLimit > 0 && remainingCount === 1,
    isOverLimit: usedCount > monthlyLimit,
    extraRevisionFee,
    billableExtraCount,
    suggestedExtraFeeTotal,
    currency
  };
}

export function buildPublicPortalContentItems(
  items: ClientContentCalendarItem[] | undefined,
  clientId: string
): PublicPortalContentItem[] {
  if (!Array.isArray(items) || !clientId) return [];
  return items
    .filter(item => item && item.clientId === clientId && item.status !== 'draft')
    .map(item => ({
      id: item.id,
      month: item.month,
      publishDate: item.publishDate,
      publishTime: item.publishTime,
      contentType: item.contentType,
      format: item.format,
      platform: item.platform,
      title: item.title,
      captionOrBrief: item.captionOrBrief,
      hashtags: item.hashtags,
      mediaUrl: sanitizeSafeExternalUrl(item.mediaUrl),
      carouselSlides: Array.isArray(item.carouselSlides)
        ? item.carouselSlides.map(u => sanitizeSafeExternalUrl(u)).filter((u): u is string => Boolean(u))
        : undefined,
      publishedUrl: sanitizeSafeExternalUrl(item.publishedUrl),
      workflowStage: item.workflowStage,
      status: item.status as Exclude<ClientContentCalendarItem['status'], 'draft'>,
      clientNote: item.clientNote,
      clientRespondedAt: item.clientRespondedAt
    }))
    .sort((a, b) => a.publishDate.localeCompare(b.publishDate));
}

export function buildContentCalendarSummary(items: ClientContentCalendarItem[]) {
  const list = Array.isArray(items) ? items : [];
  return {
    total: list.length,
    draft: list.filter(i => i.status === 'draft').length,
    awaitingApproval: list.filter(i => i.status === 'awaiting_approval').length,
    approved: list.filter(i => i.status === 'approved').length,
    revisionRequested: list.filter(i => i.status === 'revision_requested').length,
    published: list.filter(i => i.status === 'published').length
  };
}
