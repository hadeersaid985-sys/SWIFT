import type {
  AccountMonthlyTask,
  AccountMonthlyTaskCategory,
  AttendanceRecord,
  BrandConfig,
  CallLog,
  ClientContentCalendarItem,
  ClientFinancialContract,
  ClientInvoice,
  ClientRenewal,
  FinancialTransaction,
  Lead,
  Meeting,
  PublicPortalContentItem,
  Task,
  TeamMember
} from '../types/crm';

// ============================================================================
// 1. STALE / COLD LEAD DETECTION (مؤشر العميل البارد وتنبيه ركود السيلز)
// ============================================================================

export type LeadStalenessLevel = 'fresh' | 'cold' | 'critical';

export interface LeadStalenessInfo {
  level: LeadStalenessLevel;
  daysSinceLastTouch: number;
  lastActivityDate: string; // YYYY-MM-DD
  label: string;
  shortLabel: string;
  isStale: boolean;
}

export function extractDateOnly(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const isoMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function diffDaysBetweenDateKeys(olderKey: string, newerKey: string): number {
  const [y1, m1, d1] = olderKey.split('-').map(Number);
  const [y2, m2, d2] = newerKey.split('-').map(Number);
  if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) return 0;
  const t1 = new Date(y1, m1 - 1, d1).getTime();
  const t2 = new Date(y2, m2 - 1, d2).getTime();
  return Math.max(0, Math.round((t2 - t1) / (1000 * 60 * 60 * 24)));
}

function normalizePhoneDigits(phone?: string | null): string {
  if (!phone) return '';
  const digits = phone.replace(/[^\d]/g, '');
  return digits.length >= 8 ? digits.slice(-9) : digits;
}

export function evaluateLeadStaleness(
  lead: Lead,
  callLogs: CallLog[] = [],
  now: Date = new Date()
): LeadStalenessInfo {
  const todayKey = toLocalDateKey(now);
  // Closed or converted leads are never stale
  if (
    lead.status === 'صفقة ناجحة (Won)' ||
    lead.status === 'غير مؤهل' ||
    lead.isConvertedToClient
  ) {
    const refDate = extractDateOnly(lead.convertedAt || lead.updatedAt || lead.createdAt) || todayKey;
    return {
      level: 'fresh',
      daysSinceLastTouch: 0,
      lastActivityDate: refDate,
      label: 'صفقة مغلقة',
      shortLabel: 'مغلق',
      isStale: false
    };
  }

  const candidateDates: string[] = [];
  const pushDate = (val?: string | null) => {
    const dk = extractDateOnly(val);
    if (dk) candidateDates.push(dk);
  };

  pushDate(lead.lastContactedAt);
  pushDate(lead.updatedAt);
  pushDate(lead.createdAt);

  if (Array.isArray(lead.negotiationEntries)) {
    for (const entry of lead.negotiationEntries) {
      pushDate(entry.date);
      pushDate(entry.createdAt);
    }
  }

  const leadPhoneTail = normalizePhoneDigits(lead.phone);
  const leadNameLower = (lead.name || '').trim().toLowerCase();
  const leadCompanyLower = (lead.company || '').trim().toLowerCase();

  for (const call of callLogs) {
    if (!call) continue;
    const callPhoneTail = normalizePhoneDigits(call.contactPhone);
    const matches =
      call.clientId === lead.id ||
      (leadPhoneTail && callPhoneTail && leadPhoneTail === callPhoneTail) ||
      (leadNameLower && (call.clientName || '').trim().toLowerCase() === leadNameLower) ||
      (leadCompanyLower && (call.companyName || call.company || '').trim().toLowerCase() === leadCompanyLower);
    if (matches) {
      pushDate(call.date);
    }
  }

  const validPastDates = candidateDates.filter(d => d <= todayKey).sort();
  const lastActivityDate = validPastDates.length > 0 ? validPastDates[validPastDates.length - 1] : todayKey;
  const days = diffDaysBetweenDateKeys(lastActivityDate, todayKey);

  if (days >= 5) {
    return {
      level: 'critical',
      daysSinceLastTouch: days,
      lastActivityDate,
      label: `عميل راكد جداً (${days} يوم بدون تواصل)`,
      shortLabel: `راكد ${days} يوم ❄️`,
      isStale: true
    };
  }

  if (days >= 3) {
    return {
      level: 'cold',
      daysSinceLastTouch: days,
      lastActivityDate,
      label: `عميل بارد (${days} أيام بدون تحديث)`,
      shortLabel: `بارد ${days} أيام ⚠️`,
      isStale: true
    };
  }

  return {
    level: 'fresh',
    daysSinceLastTouch: days,
    lastActivityDate,
    label: days === 0 ? 'تم التفاعل اليوم' : `نشط (منذ ${days} يوم)`,
    shortLabel: 'نشط',
    isStale: false
  };
}

export interface StaleLeadsSummary {
  totalActiveLeads: number;
  staleCount: number;
  coldCount: number; // 3-4 days
  criticalCount: number; // 5+ days
  staleItems: Array<{ lead: Lead; staleness: LeadStalenessInfo }>;
}

export function getStaleLeadsSummary(
  leads: Lead[],
  callLogs: CallLog[] = [],
  now: Date = new Date()
): StaleLeadsSummary {
  const activeLeads = leads.filter(
    l => l.status !== 'صفقة ناجحة (Won)' && l.status !== 'غير مؤهل' && !l.isConvertedToClient
  );
  const staleItems: Array<{ lead: Lead; staleness: LeadStalenessInfo }> = [];
  let coldCount = 0;
  let criticalCount = 0;

  for (const lead of activeLeads) {
    const staleness = evaluateLeadStaleness(lead, callLogs, now);
    if (staleness.isStale) {
      staleItems.push({ lead, staleness });
      if (staleness.level === 'critical') criticalCount += 1;
      else coldCount += 1;
    }
  }

  staleItems.sort((a, b) => b.staleness.daysSinceLastTouch - a.staleness.daysSinceLastTouch);

  return {
    totalActiveLeads: activeLeads.length,
    staleCount: staleItems.length,
    coldCount,
    criticalCount,
    staleItems
  };
}

// ============================================================================
// 2. UNIFIED CLIENT / LEAD ACTIVITY TIMELINE (السجل الزمني الكامل للعميل)
// ============================================================================

export type TimelineEventKind =
  | 'call'
  | 'whatsapp'
  | 'price'
  | 'meeting'
  | 'task'
  | 'renewal'
  | 'note'
  | 'milestone';

export interface TimelineEventItem {
  id: string;
  kind: TimelineEventKind;
  date: string; // YYYY-MM-DD
  time?: string;
  sortKey: string; // ISO-ish descending sort key
  title: string;
  description: string;
  authorName?: string;
  badgeText?: string;
  amountText?: string;
  statusText?: string;
  sourceLabel: string;
}

export function buildClientActivityTimeline(params: {
  lead?: Lead | null;
  client?: ClientRenewal | null;
  callLogs: CallLog[];
  meetings: Meeting[];
  tasks: Task[];
  includePrivateTasks?: boolean;
}): TimelineEventItem[] {
  const { lead, client, callLogs, meetings, tasks, includePrivateTasks = false } = params;
  const events: TimelineEventItem[] = [];

  const targetIds = new Set<string>();
  if (lead?.id) targetIds.add(lead.id);
  if (lead?.convertedClientId) targetIds.add(lead.convertedClientId);
  if (client?.id) targetIds.add(client.id);
  if (client?.leadSourceId) targetIds.add(client.leadSourceId);

  const targetNames = new Set<string>();
  const addName = (v?: string) => {
    const n = (v || '').trim().toLowerCase();
    if (n.length >= 2) targetNames.add(n);
  };
  addName(lead?.name);
  addName(lead?.company);
  addName(client?.clientName);
  addName(client?.company);

  const phoneTails = new Set<string>();
  const addPhone = (p?: string) => {
    const t = normalizePhoneDigits(p);
    if (t.length >= 8) phoneTails.add(t);
  };
  addPhone(lead?.phone);
  addPhone(client?.phone);
  addPhone(client?.whatsappNumber);

  const matchesText = (text?: string): boolean => {
    if (!text) return false;
    const lower = text.trim().toLowerCase();
    if (!lower) return false;
    for (const name of targetNames) {
      if (lower === name || (name.length >= 4 && lower.includes(name))) {
        return true;
      }
    }
    return false;
  };

  // A. Lead creation, negotiation entries, price updates, conversion milestone
  if (lead) {
    const createdDate = extractDateOnly(lead.createdAt) || toLocalDateKey(new Date());
    events.push({
      id: `lead-created-${lead.id}`,
      kind: 'milestone',
      date: createdDate,
      time: '09:00',
      sortKey: `${createdDate}T09:00:00`,
      title: `تسجيل العميل المحتمل (${lead.name})`,
      description: `المصدر: ${lead.source}${lead.detailedDescription ? ` — ${lead.detailedDescription}` : ''}`,
      authorName: lead.creatorName || 'فريق المبيعات',
      badgeText: lead.status,
      amountText: lead.estimatedValue ? `${lead.estimatedValue.toLocaleString()} ${lead.currency || 'ج.م'}` : undefined,
      sourceLabel: 'ملف السيلز'
    });

    if (lead.finalPrice && lead.finalPrice > 0) {
      const priceDate = extractDateOnly(lead.updatedAt || lead.convertedAt || lead.createdAt) || createdDate;
      events.push({
        id: `lead-final-price-${lead.id}`,
        kind: 'price',
        date: priceDate,
        time: '12:00',
        sortKey: `${priceDate}T12:00:00`,
        title: 'اعتماد السعر النهائي المتفق عليه',
        description: `تم تحديد السعر النهائي للعرض بقيمة ${lead.finalPrice.toLocaleString()} ${lead.currency || 'ج.م'}${lead.estimatedValue ? ` (بدلاً من التقديري ${lead.estimatedValue.toLocaleString()})` : ''}.`,
        authorName: lead.creatorName || 'المبيعات',
        badgeText: 'تغيير سعر',
        amountText: `${lead.finalPrice.toLocaleString()} ${lead.currency || 'ج.م'}`,
        sourceLabel: 'التفاوض والتسعير'
      });
    }

    (lead.negotiationEntries || []).forEach((entry, idx) => {
      const dateStr = extractDateOnly(entry.date || entry.createdAt) || createdDate;
      const tLower = (entry.type || '').toLowerCase();
      let kind: TimelineEventKind = 'note';
      if (tLower.includes('واتساب') || tLower.includes('whatsapp')) kind = 'whatsapp';
      else if (tLower.includes('مكالم') || tLower.includes('اتصال') || tLower.includes('هاتف')) kind = 'call';
      else if (tLower.includes('سعر') || entry.offeredPrice || entry.finalPrice) kind = 'price';
      else if (tLower.includes('اجتماع') || tLower.includes('زوم') || tLower.includes('ميتنج')) kind = 'meeting';

      const priceVal = entry.finalPrice || entry.offeredPrice;
      events.push({
        id: `neg-${entry.id || idx}`,
        kind,
        date: dateStr,
        time: '14:00',
        sortKey: `${dateStr}T14:${String(idx % 60).padStart(2, '0')}:00`,
        title: `${entry.type || 'جولة تفاوض'}${entry.outcome ? ` — ${entry.outcome}` : ''}`,
        description: entry.summary || 'تحديث مسجل في جولة المتابعة.',
        authorName: entry.authorName || 'فريق المبيعات',
        badgeText: entry.outcome || entry.type,
        amountText: priceVal ? `${priceVal.toLocaleString()} ${entry.currency || lead.currency || 'ج.م'}` : undefined,
        sourceLabel: 'سجل التفاوض'
      });
    });

    if (lead.isConvertedToClient && lead.convertedAt) {
      const convDate = extractDateOnly(lead.convertedAt) || createdDate;
      events.push({
        id: `lead-converted-${lead.id}`,
        kind: 'milestone',
        date: convDate,
        time: '16:00',
        sortKey: `${convDate}T16:00:00`,
        title: 'تحويل الصفقة إلى عميل رسمي وتسليمها للفريق (Won)',
        description: `تم إغلاق الصفقة بنجاح وتحويل كامل البيانات إلى ملف العميل الرسمي وإدارة الحسابات.`,
        authorName: lead.creatorName || 'السيلز',
        badgeText: 'صفقة ناجحة',
        sourceLabel: 'تسليم السيلز'
      });
    }
  }

  // B. Client renewal contract, notes, renewal history, and monthly task completions
  if (client) {
    const clientStartDate = extractDateOnly(client.startDate || client.firstSubscribedAt || client.createdAt) || toLocalDateKey(new Date());
    events.push({
      id: `client-contract-${client.id}`,
      kind: 'renewal',
      date: clientStartDate,
      time: '10:00',
      sortKey: `${clientStartDate}T10:00:00`,
      title: `تفعيل عقد العميل: ${client.serviceName}`,
      description: `دورة التعاقد: ${client.planCycle} • التجديد القادم: ${client.renewalDate}${client.accountManagerName ? ` • الأكونت مانجر: ${client.accountManagerName}` : ''}`,
      authorName: client.managedBy || client.accountManagerName || 'الإدارة',
      badgeText: client.onboardingStage || 'عقد نشط',
      amountText: client.amount ? `${client.amount.toLocaleString()} ${client.currency || 'ج.م'}` : undefined,
      sourceLabel: 'ملف العميل والتجديدات'
    });

    (client.renewalHistory || []).forEach((rh, idx) => {
      const rhDate = extractDateOnly(rh.date) || clientStartDate;
      events.push({
        id: `ren-hist-${rh.id || idx}`,
        kind: 'renewal',
        date: rhDate,
        time: '11:30',
        sortKey: `${rhDate}T11:30:${String(idx % 60).padStart(2, '0')}`,
        title: `تجديد اشتراك / تحصيل دفعة (${rh.cycle})`,
        description: `${rh.note || 'تم توثيق تجديد الاشتراك بنجاح'}${rh.receiptNumber ? ` — إيصال رقم ${rh.receiptNumber}` : ''}`,
        badgeText: 'تحصيل وتجديد',
        amountText: `${rh.amount.toLocaleString()} ${client.currency || 'ج.م'}`,
        sourceLabel: 'التجديدات والتحصيل'
      });
    });

    (client.clientNotes || []).forEach((cn, idx) => {
      const cnDate = extractDateOnly(cn.date) || clientStartDate;
      const textLower = (cn.text || '').toLowerCase();
      const kind: TimelineEventKind = textLower.includes('واتساب')
        ? 'whatsapp'
        : textLower.includes('مكالم') || textLower.includes('اتصال')
        ? 'call'
        : 'note';
      events.push({
        id: `cnote-${cn.id || idx}`,
        kind,
        date: cnDate,
        time: '15:00',
        sortKey: `${cnDate}T15:${String(idx % 60).padStart(2, '0')}:00`,
        title: kind === 'whatsapp' ? 'تواصل واتساب مسجل' : kind === 'call' ? 'مكالمة مسجلة' : 'ملاحظة متابعة العميل',
        description: cn.text,
        authorName: cn.authorName || 'الفريق',
        sourceLabel: 'ملاحظات الحساب'
      });
    });

    (client.monthlyTasks || []).forEach((mt) => {
      const mtDate = extractDateOnly(mt.completedAt || mt.dueDate || mt.createdAt) || clientStartDate;
      events.push({
        id: `mtask-${mt.id}`,
        kind: 'task',
        date: mtDate,
        time: mt.completed ? '17:00' : '12:30',
        sortKey: `${mtDate}T${mt.completed ? '17:00' : '12:30'}:00`,
        title: `${mt.completed ? '✅ تم تسليم: ' : '📌 مخرج شهري: '}${mt.title}`,
        description: `${mt.category}${mt.deliverableCount ? ` (${mt.deliverableCount})` : ''}${mt.assignedToName ? ` • المكلف: ${mt.assignedToName}` : ''}`,
        authorName: mt.completedByName || mt.assignedToName || 'فريق التنفيذ',
        statusText: mt.completed ? 'مكتمل' : 'قيد التنفيذ',
        badgeText: mt.category,
        sourceLabel: 'باقة التاسكات الشهرية'
      });
    });
  }

  // C. Matching Call Logs
  (callLogs || []).forEach((call) => {
    const callTail = normalizePhoneDigits(call.contactPhone);
    const matched =
      (call.clientId && targetIds.has(call.clientId)) ||
      (call.clientRenewalId && targetIds.has(call.clientRenewalId)) ||
      (callTail && phoneTails.has(callTail)) ||
      matchesText(call.clientName) ||
      matchesText(call.companyName) ||
      matchesText(call.company);

    if (!matched) return;
    const callDate = extractDateOnly(call.date || call.createdAt) || toLocalDateKey(new Date());
    const callTime = call.time || '13:00';
    events.push({
      id: `call-${call.id}`,
      kind: 'call',
      date: callDate,
      time: callTime,
      sortKey: `${callDate}T${callTime}:00`,
      title: `مكالمة ${call.type === 'incoming' ? 'واردة' : 'صادرة'}: ${call.purpose || 'متابعة عميل'}`,
      description: `${call.summary || call.notes || 'تم تسجيل المكالمة.'}${call.durationMinutes ? ` (${call.durationMinutes} دقيقة)` : ''}`,
      authorName: call.employeeName,
      badgeText: call.outcome,
      sourceLabel: 'سجل المكالمات'
    });
  });

  // D. Matching Meetings
  (meetings || []).forEach((meet) => {
    const matched =
      (meet.clientId && targetIds.has(meet.clientId)) ||
      (meet.clientRenewalId && targetIds.has(meet.clientRenewalId)) ||
      matchesText(meet.clientName) ||
      matchesText(meet.companyName) ||
      matchesText(meet.company) ||
      matchesText(meet.title);

    if (!matched) return;
    const mDate = extractDateOnly(meet.date || meet.createdAt) || toLocalDateKey(new Date());
    const mTime = meet.startTime || meet.time || '11:00';
    events.push({
      id: `meet-${meet.id}`,
      kind: 'meeting',
      date: mDate,
      time: mTime,
      sortKey: `${mDate}T${mTime}:00`,
      title: `اجتماع: ${meet.title}`,
      description: meet.summary || (typeof meet.agenda === 'string' ? meet.agenda : '') || `المكان: ${meet.location || 'أونلاين'}`,
      authorName: meet.hostName || meet.createdBy,
      statusText: String(meet.status),
      badgeText: meet.location || 'اجتماع',
      sourceLabel: 'الاجتماعات'
    });
  });

  // E. Matching Team Tasks
  (tasks || []).forEach((task) => {
    if (!includePrivateTasks && task.isPrivate) return;
    const matched =
      (task.relatedTo?.id && targetIds.has(task.relatedTo.id)) ||
      (task.clientRenewalId && targetIds.has(task.clientRenewalId)) ||
      matchesText(task.relatedTo?.name) ||
      matchesText(task.clientName) ||
      matchesText(task.company) ||
      matchesText(task.title);

    if (!matched) return;
    const tDate = extractDateOnly(task.completedAt || task.dueDate || task.createdAt) || toLocalDateKey(new Date());
    const statusLabel =
      task.status === 'completed'
        ? 'مكتملة'
        : task.status === 'in_progress'
        ? 'قيد التنفيذ'
        : task.status === 'review'
        ? 'بانتظار المراجعة'
        : 'جديدة';

    events.push({
      id: `task-${task.id}`,
      kind: 'task',
      date: tDate,
      time: task.dueTime || '16:00',
      sortKey: `${tDate}T${task.dueTime || '16:00'}:00`,
      title: `تاسك: ${task.title}`,
      description: task.description ? task.description.slice(0, 180) : `القسم: ${task.category}`,
      authorName: task.accountManagerName || task.createdByName,
      statusText: statusLabel,
      badgeText: task.category,
      sourceLabel: 'مهام الفريق'
    });
  });

  // Sort newest first
  events.sort((a, b) => b.sortKey.localeCompare(a.sortKey));
  return events;
}

// ============================================================================
// 3. ONE-CLICK LEAD WON -> CONTRACT + MONTHLY TASKS + SALES COMMISSION
// ============================================================================

export type ServicePackageKey = 'social_full' | 'seo_geo' | 'web_dev' | 'ads_growth';

export interface PackageDeliverableBlueprint {
  title: string;
  category: AccountMonthlyTaskCategory;
  taskCategory: Task['category'];
  deliverableCount: string;
  roleHints: string[];
  dayOffset: number;
  estimatedHours: number;
}

export interface ServicePackagePreset {
  key: ServicePackageKey;
  label: string;
  shortLabel: string;
  defaultCycle: ClientRenewal['planCycle'];
  description: string;
  deliverables: PackageDeliverableBlueprint[];
}

export const SERVICE_PACKAGE_PRESETS: ServicePackagePreset[] = [
  {
    key: 'social_full',
    label: 'باقة سوشيال ميديا + تصميمات + إعلانات ممولة',
    shortLabel: 'سوشيال + تصميم + إعلانات',
    defaultCycle: 'شهري',
    description: 'توليد خطة محتوى، تصميمات جرافيك، ريلز ومونتاج، حملات إعلانية، وتقرير أداء شهري.',
    deliverables: [
      {
        title: 'إعداد خطة المحتوى والجدول الشهري',
        category: 'محتوى وبوستات',
        taskCategory: 'تسويق',
        deliverableCount: '12 بوست + كابشن',
        roleHints: ['content', 'محتوى', 'copy', 'كاتب', 'account'],
        dayOffset: 4,
        estimatedHours: 6
      },
      {
        title: 'تصميم البوستات والهوية البصرية للشهر',
        category: 'تصميم جرافيك',
        taskCategory: 'تسويق',
        deliverableCount: '12 تصميم احترافي',
        roleHints: ['design', 'graphic', 'مصمم', 'جرافيك'],
        dayOffset: 8,
        estimatedHours: 10
      },
      {
        title: 'مونتاج وإخراج فيديوهات الريلز الشهرية',
        category: 'ريلز ومونتاج',
        taskCategory: 'تسويق',
        deliverableCount: '4 فيديوهات ريلز',
        roleHints: ['video', 'editor', 'مونتاج', 'فيديو', 'motion'],
        dayOffset: 12,
        estimatedHours: 8
      },
      {
        title: 'إطلاق وإدارة الحملات الإعلانية الممولة',
        category: 'إعلانات ممولة',
        taskCategory: 'تسويق',
        deliverableCount: 'حملات مبيعات + ريتارجت',
        roleHints: ['media', 'ads', 'ميديا', 'إعلانات', 'marketing', 'تسويق'],
        dayOffset: 10,
        estimatedHours: 6
      },
      {
        title: 'تقرير الأداء الشهري واجتماع مراجعة النتائج',
        category: 'تقارير وتحليلات',
        taskCategory: 'إداري',
        deliverableCount: 'تقرير KPIs شهري',
        roleHints: ['account', 'أكونت', 'manager', 'مدير'],
        dayOffset: 26,
        estimatedHours: 3
      }
    ]
  },
  {
    key: 'seo_geo',
    label: 'باقة سيو (SEO) + ذكاء اصطناعي GEO ومقالات',
    shortLabel: 'SEO + GEO ومقالات',
    defaultCycle: 'شهري',
    description: 'فحص تقني للموقع، خطة كلمات مفتاحية وGEO، كتابة مقالات متصدرة، وتقرير ترتيب شهري.',
    deliverables: [
      {
        title: 'الفحص التقني الشامل وتهيئة الموقع لمحركات البحث والـ GEO',
        category: 'سيو ومقالات',
        taskCategory: 'تقني',
        deliverableCount: 'تقرير فني + إصلاحات',
        roleHints: ['seo', 'سيو', 'web', 'developer', 'مطور'],
        dayOffset: 5,
        estimatedHours: 6
      },
      {
        title: 'كتابة ونشر المقالات المتوافقة مع السيو وGEO',
        category: 'سيو ومقالات',
        taskCategory: 'تسويق',
        deliverableCount: '8 مقالات متخصصة',
        roleHints: ['content', 'محتوى', 'كاتب', 'seo', 'سيو'],
        dayOffset: 15,
        estimatedHours: 10
      },
      {
        title: 'بناء الروابط الخارجية (Backlinks) وتحسين الظهور',
        category: 'سيو ومقالات',
        taskCategory: 'تسويق',
        deliverableCount: 'حزمة باكلينكس شهرية',
        roleHints: ['seo', 'سيو', 'marketing', 'تسويق'],
        dayOffset: 22,
        estimatedHours: 5
      },
      {
        title: 'تقرير الترتيب والزيارات الشهرية للعميل',
        category: 'تقارير وتحليلات',
        taskCategory: 'إداري',
        deliverableCount: 'تقرير Search Console',
        roleHints: ['account', 'أكونت', 'seo', 'manager'],
        dayOffset: 27,
        estimatedHours: 3
      }
    ]
  },
  {
    key: 'web_dev',
    label: 'تطوير موقع إلكتروني / سيستم واستضافة',
    shortLabel: 'موقع / سيستم برمجي',
    defaultCycle: 'سنوي',
    description: 'تحليل المتطلبات وتصميم الواجهات، التطوير والبرمجة، اختبار الجودة والإطلاق، والتدريب.',
    deliverables: [
      {
        title: 'تحليل المتطلبات وتصميم واجهات المستخدم (UI/UX)',
        category: 'تصميم جرافيك',
        taskCategory: 'تقني',
        deliverableCount: 'نموذج واجهات كامل',
        roleHints: ['ui', 'ux', 'design', 'مصمم', 'web', 'developer'],
        dayOffset: 5,
        estimatedHours: 8
      },
      {
        title: 'البرمجة والتطوير وربط قواعد البيانات والدومين',
        category: 'إداري ومتابعة',
        taskCategory: 'تقني',
        deliverableCount: 'نسخة تشغيل كاملة',
        roleHints: ['web', 'developer', 'برمجة', 'مطور', 'tech'],
        dayOffset: 14,
        estimatedHours: 20
      },
      {
        title: 'اختبار الجودة والأداء وإطلاق الموقع الرسمي',
        category: 'تقارير وتحليلات',
        taskCategory: 'تقني',
        deliverableCount: 'إطلاق + فحص سرعة',
        roleHints: ['web', 'developer', 'qa', 'مطور'],
        dayOffset: 20,
        estimatedHours: 5
      }
    ]
  },
  {
    key: 'ads_growth',
    label: 'إدارة حملات إعلانية ممولة ونمو المبيعات',
    shortLabel: 'حملات إعلانية ممولة',
    defaultCycle: 'شهري',
    description: 'تجهيز البكسل والحساب الإعلاني، تصميم كريتفز الإعلانات، إدارة وتحسين يومي، وتقرير عائد.',
    deliverables: [
      {
        title: 'تجهيز البيكسل وربط التتبع وهيكل الحملات الإعلانية',
        category: 'إعلانات ممولة',
        taskCategory: 'تسويق',
        deliverableCount: 'إعداد كامل للحساب',
        roleHints: ['media', 'ads', 'ميديا', 'إعلانات', 'marketing'],
        dayOffset: 3,
        estimatedHours: 4
      },
      {
        title: 'إنتاج تصاميم وفيديوهات الإعلانات (Ad Creatives)',
        category: 'تصميم جرافيك',
        taskCategory: 'تسويق',
        deliverableCount: '6 إعلانات جاهزة',
        roleHints: ['design', 'graphic', 'video', 'مصمم', 'مونتاج'],
        dayOffset: 7,
        estimatedHours: 8
      },
      {
        title: 'تحسين الحملات وتقرير العائد الأسبوعي والشهري (ROAS)',
        category: 'تقارير وتحليلات',
        taskCategory: 'تسويق',
        deliverableCount: 'تقرير مبيعات وعائد',
        roleHints: ['media', 'account', 'أكونت', 'marketing'],
        dayOffset: 25,
        estimatedHours: 4
      }
    ]
  }
];

export function matchBestTeamMemberForRole(
  roleHints: string[],
  team: TeamMember[],
  preferredIds: string[] = [],
  fallbackMemberId: string = 'user-1'
): TeamMember | null {
  const activePool = team.filter(m => m && m.isAccountActive !== false);
  const preferredPool = preferredIds.length > 0
    ? activePool.filter(m => preferredIds.includes(m.id))
    : [];

  const findInPool = (pool: TeamMember[]): TeamMember | null => {
    for (const hint of roleHints) {
      const h = hint.toLowerCase();
      const found = pool.find(
        m =>
          (m.role || '').toLowerCase().includes(h) ||
          (m.department || '').toLowerCase().includes(h) ||
          (m.name || '').toLowerCase().includes(h) ||
          (h === 'account' && m.isAccountManager)
      );
      if (found) return found;
    }
    return null;
  };

  return (
    findInPool(preferredPool) ||
    findInPool(activePool) ||
    preferredPool[0] ||
    activePool.find(m => m.id === fallbackMemberId) ||
    activePool[0] ||
    null
  );
}

export function buildMonthlyTasksForPackage(params: {
  packageKey: ServicePackageKey;
  clientRenewalId: string;
  clientName: string;
  companyName: string;
  team: TeamMember[];
  preferredTeamIds?: string[];
  accountManagerId?: string;
  accountManagerName?: string;
  fallbackAssigneeId?: string;
  now?: Date;
}): {
  monthlyTasks: AccountMonthlyTask[];
  boardTasks: Omit<Task, 'id' | 'createdAt'>[];
  assignedMemberIds: string[];
} {
  const {
    packageKey,
    clientRenewalId,
    clientName,
    companyName,
    team,
    preferredTeamIds = [],
    accountManagerId,
    accountManagerName,
    fallbackAssigneeId = 'user-1',
    now = new Date()
  } = params;

  const preset = SERVICE_PACKAGE_PRESETS.find(p => p.key === packageKey) || SERVICE_PACKAGE_PRESETS[0];
  const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const todayKey = toLocalDateKey(now);
  const monthlyTasks: AccountMonthlyTask[] = [];
  const boardTasks: Omit<Task, 'id' | 'createdAt'>[] = [];
  const assignedSet = new Set<string>(preferredTeamIds);
  if (accountManagerId) assignedSet.add(accountManagerId);

  preset.deliverables.forEach((item, idx) => {
    const dueDateObj = new Date(now.getTime() + item.dayOffset * 24 * 60 * 60 * 1000);
    const dueDateKey = toLocalDateKey(dueDateObj);
    const matchedMember = matchBestTeamMemberForRole(
      item.roleHints,
      team,
      preferredTeamIds,
      accountManagerId || fallbackAssigneeId
    );
    const assigneeId = matchedMember?.id || accountManagerId || fallbackAssigneeId;
    const assigneeName = matchedMember?.name || accountManagerName || 'فريق التنفيذ';
    const assigneeRole = matchedMember?.role || item.category;
    assignedSet.add(assigneeId);

    monthlyTasks.push({
      id: `mt-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      title: item.title,
      month: monthKey,
      assignedToId: assigneeId,
      assignedToName: assigneeName,
      assignedToRole: assigneeRole,
      category: item.category,
      completed: false,
      dueDate: dueDateKey,
      deliverableCount: item.deliverableCount,
      notes: `مخرج تلقائي ضمن ${preset.shortLabel} لعميل ${companyName || clientName}`,
      createdAt: todayKey
    });

    boardTasks.push({
      title: `${item.title} — ${companyName || clientName}`,
      description: `مهمة مولدة تلقائياً بعد إغلاق الصفقة (Won) ضمن ${preset.label}.\nالمخرج المطلوب: ${item.deliverableCount}\nالعميل: ${clientName} (${companyName})`,
      assignedToId: assigneeId,
      priority: idx === 0 ? 'urgent' : 'high',
      status: 'todo',
      startDate: todayKey,
      dueDate: dueDateKey,
      dueTime: '14:00',
      category: item.taskCategory,
      estimatedHours: item.estimatedHours,
      totalLoggedMinutes: 0,
      isTimerRunning: false,
      relatedTo: {
        type: 'client',
        id: clientRenewalId,
        name: companyName || clientName
      },
      clientRenewalId,
      clientName,
      company: companyName,
      accountManagerId,
      accountManagerName,
      subtasks: [
        {
          id: `sub-auto-${idx}-1-${Date.now()}`,
          title: `مراجعة بريف العميل وتجهيز ${item.deliverableCount}`,
          completed: false
        },
        {
          id: `sub-auto-${idx}-2-${Date.now()}`,
          title: 'مراجعة الجودة واعتماد التسليم مع الأكونت مانجر',
          completed: false
        }
      ],
      timeLogs: []
    });
  });

  return {
    monthlyTasks,
    boardTasks,
    assignedMemberIds: Array.from(assignedSet).filter(Boolean)
  };
}

export function calculateLeadConversionCommission(params: {
  dealAmount: number;
  commissionRatePercent?: number;
}): { rate: number; amount: number } {
  const safeDeal = Math.max(0, Number(params.dealAmount) || 0);
  const rate =
    params.commissionRatePercent !== undefined && Number.isFinite(params.commissionRatePercent)
      ? Math.max(0, Math.min(50, params.commissionRatePercent))
      : 5;
  const amount = Math.round((safeDeal * rate) / 100);
  return { rate, amount };
}

// ============================================================================
// 4. PUBLIC CLIENT SHAREABLE PORTAL PAYLOAD (بوابة متابعة العميل - عرض فقط وآمنة)
// ============================================================================

export interface PublicPortalDeliverable {
  id: string;
  title: string;
  category: string;
  status: 'completed' | 'in_progress' | 'review' | 'todo';
  statusLabel: string;
  dueDate: string;
  completedAt?: string;
  deliverableCount?: string;
  month?: string;
  roleLabel?: string;
  subtasksTotal: number;
  subtasksCompleted: number;
}

export interface PublicClientPortalPayload {
  brand: {
    brandName: string;
    brandSubtitle: string;
    logoType: 'default' | 'custom_image';
    customLogoUrl?: string;
  };
  client: {
    clientName: string;
    company: string;
    serviceName: string;
    planCycle: string;
    status: string;
    onboardingStage?: string;
    renewalDate: string;
    monthlyDeliveryDate?: string;
    accountManagerName?: string;
    websiteUrl?: string;
    logoUrl?: string;
  };
  stats: {
    totalDeliverables: number;
    completedDeliverables: number;
    inProgressDeliverables: number;
    completionPercent: number;
    nextDeliveryDate: string | null;
    currentMonthLabel: string;
  };
  deliverables: PublicPortalDeliverable[];
  contentCalendar?: PublicPortalContentItem[];
  generatedAt: string;
}

export function generatePortalShareToken(): string {
  const randomPart =
    typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}${Math.random().toString(36).slice(2, 14)}`;
  return `sm_cl_${randomPart.slice(0, 24)}`;
}

export function isValidPortalShareToken(token?: string | null): boolean {
  if (!token || typeof token !== 'string') return false;
  return /^[A-Za-z0-9_-]{12,80}$/.test(token.trim());
}

function sanitizeSafePublicUrl(url?: string): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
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

/**
 * Builds a strictly allowlisted public read-only payload for a client portal token.
 * Strips all private tasks, internal notes, team credentials, salaries, adminPin, and other clients' records.
 */
export function buildPublicClientPortalPayload(params: {
  token: string;
  clientRenewals: ClientRenewal[];
  tasks: Task[];
  contentCalendar?: ClientContentCalendarItem[];
  brandConfig?: Partial<BrandConfig> | null;
  now?: Date;
}): PublicClientPortalPayload | null {
  const { token, clientRenewals, tasks, contentCalendar = [], brandConfig, now = new Date() } = params;
  if (!isValidPortalShareToken(token)) return null;

  const client = (clientRenewals || []).find(
    r => r && r.portalShareToken === token.trim() && r.portalEnabled !== false
  );
  if (!client) return null;

  const deliverables: PublicPortalDeliverable[] = [];
  const seenTitles = new Set<string>();

  // 1. Account Monthly Tasks (primary client-facing checklist)
  (client.monthlyTasks || []).forEach(mt => {
    seenTitles.add((mt.title || '').trim().toLowerCase());
    deliverables.push({
      id: mt.id,
      title: mt.title,
      category: mt.category,
      status: mt.completed ? 'completed' : 'in_progress',
      statusLabel: mt.completed ? 'تم التسليم' : 'جاري العمل',
      dueDate: mt.dueDate || client.monthlyDeliveryDate || client.renewalDate,
      completedAt: mt.completedAt,
      deliverableCount: mt.deliverableCount,
      month: mt.month,
      roleLabel: mt.assignedToRole,
      subtasksTotal: 0,
      subtasksCompleted: 0
    });
  });

  // 2. Non-private team tasks explicitly linked to this client
  const companyLower = (client.company || '').trim().toLowerCase();
  const clientNameLower = (client.clientName || '').trim().toLowerCase();

  (tasks || []).forEach(t => {
    if (!t || t.isPrivate === true) return;
    const isLinked =
      t.clientRenewalId === client.id ||
      t.relatedTo?.id === client.id ||
      (companyLower.length >= 3 && (t.company || '').trim().toLowerCase() === companyLower) ||
      (clientNameLower.length >= 3 && (t.clientName || '').trim().toLowerCase() === clientNameLower);

    if (!isLinked) return;
    const titleLower = (t.title || '').trim().toLowerCase();
    // Avoid exact duplicates with monthlyTasks
    if (seenTitles.has(titleLower)) return;

    const statusLabel =
      t.status === 'completed'
        ? 'تم التسليم'
        : t.status === 'review'
        ? 'قيد المراجعة النهائية'
        : t.status === 'in_progress'
        ? 'جاري التنفيذ'
        : 'مجدول للعمل';

    const subtasks = Array.isArray(t.subtasks) ? t.subtasks : [];
    deliverables.push({
      id: t.id,
      title: t.title,
      category: t.category,
      status: t.status,
      statusLabel,
      dueDate: t.dueDate,
      completedAt: t.completedAt,
      subtasksTotal: subtasks.length,
      subtasksCompleted: subtasks.filter(s => s.completed).length
    });
  });

  // Sort: incomplete upcoming first by dueDate, then completed
  deliverables.sort((a, b) => {
    if (a.status === 'completed' && b.status !== 'completed') return 1;
    if (a.status !== 'completed' && b.status === 'completed') return -1;
    return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
  });

  const totalDeliverables = deliverables.length;
  const completedDeliverables = deliverables.filter(d => d.status === 'completed').length;
  const inProgressDeliverables = totalDeliverables - completedDeliverables;
  const completionPercent =
    totalDeliverables > 0 ? Math.round((completedDeliverables / totalDeliverables) * 100) : 0;

  const upcomingDates = deliverables
    .filter(d => d.status !== 'completed' && d.dueDate)
    .map(d => d.dueDate)
    .sort();
  const nextDeliveryDate = upcomingDates[0] || client.monthlyDeliveryDate || client.renewalDate || null;

  const monthFormatter = new Intl.DateTimeFormat('ar-EG', { month: 'long', year: 'numeric' });
  const currentMonthLabel = monthFormatter.format(now);

  return {
    brand: {
      brandName: brandConfig?.brandName || 'SWIFTMYND',
      brandSubtitle: brandConfig?.brandSubtitle || 'بوابة متابعة تقدم العمل للعملاء',
      logoType: brandConfig?.logoType === 'custom_image' ? 'custom_image' : 'default',
      customLogoUrl: brandConfig?.logoType === 'custom_image' ? brandConfig.customLogoUrl : undefined
    },
    client: {
      clientName: client.clientName,
      company: client.company,
      serviceName: client.serviceName,
      planCycle: client.planCycle,
      status: client.status,
      onboardingStage: client.onboardingStage,
      renewalDate: client.renewalDate,
      monthlyDeliveryDate: client.monthlyDeliveryDate,
      accountManagerName: client.accountManagerName || client.managedBy,
      websiteUrl: sanitizeSafePublicUrl(client.websiteUrl),
      logoUrl: client.logoUrl
    },
    stats: {
      totalDeliverables,
      completedDeliverables,
      inProgressDeliverables,
      completionPercent,
      nextDeliveryDate,
      currentMonthLabel
    },
    deliverables,
    contentCalendar: (contentCalendar || [])
      .filter(item => item && item.clientId === client.id && item.status !== 'draft')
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
        mediaUrl: sanitizeSafePublicUrl(item.mediaUrl),
        carouselSlides: Array.isArray(item.carouselSlides)
          ? item.carouselSlides.map(u => sanitizeSafePublicUrl(u)).filter((u): u is string => Boolean(u))
          : undefined,
        publishedUrl: sanitizeSafePublicUrl(item.publishedUrl),
        workflowStage: item.workflowStage,
        status: item.status as Exclude<ClientContentCalendarItem['status'], 'draft'>,
        clientNote: item.clientNote,
        clientRespondedAt: item.clientRespondedAt
      }))
      .sort((a, b) => a.publishDate.localeCompare(b.publishDate)),
    generatedAt: now.toISOString()
  };
}

// ============================================================================
// 5. END-OF-DAY EXECUTIVE SNAPSHOT (لوحة ملخص نهاية اليوم للمدير)
// ============================================================================

export interface EmployeeDailyWorkload {
  memberId: string;
  memberName: string;
  role: string;
  avatar?: string;
  attendanceStatus: 'present' | 'late' | 'absent' | 'leave' | 'unlogged';
  checkInTime?: string;
  checkOutTime?: string;
  loggedMinutesToday: number;
  completedTasksToday: number;
  overdueTasksCount: number;
}

export interface DailyCollectionItem {
  id: string;
  title: string;
  clientName?: string;
  amount: number;
  currency: string;
  source: 'معاملة مالية' | 'فاتورة عميل' | 'تجديد اشتراك';
}

export interface EndOfDayExecutiveSnapshot {
  dateKey: string;
  dateArabicLabel: string;
  leadsContactedTodayCount: number;
  leadsContactedTodayNames: string[];
  newLeadsTodayCount: number;
  staleLeadsCount: number;
  criticalStaleLeadsCount: number;
  tasksCompletedTodayCount: number;
  tasksInProgressCount: number;
  tasksOverdueCount: number;
  totalLoggedMinutesToday: number;
  totalCollectionsToday: number;
  currency: string;
  collectionItems: DailyCollectionItem[];
  employeeWorkloads: EmployeeDailyWorkload[];
}

export function buildEndOfDaySnapshot(params: {
  dateKey?: string;
  leads: Lead[];
  callLogs: CallLog[];
  tasks: Task[];
  team: TeamMember[];
  attendanceRecords: AttendanceRecord[];
  financialTransactions?: FinancialTransaction[];
  clientInvoices?: ClientInvoice[];
  clientFinancialContracts?: ClientFinancialContract[];
  clientRenewals?: ClientRenewal[];
  currency?: string;
}): EndOfDayExecutiveSnapshot {
  const now = new Date();
  const dateKey = params.dateKey || toLocalDateKey(now);
  const [y, m, d] = dateKey.split('-').map(Number);
  const targetDate = y && m && d ? new Date(y, m - 1, d) : now;

  const dateArabicLabel = new Intl.DateTimeFormat('ar-EG', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).format(targetDate);

  const currency = params.currency || 'ج.م';

  // 1. Leads contacted today
  const contactedLeadIds = new Set<string>();
  const contactedNames: string[] = [];
  let newLeadsTodayCount = 0;

  for (const lead of params.leads || []) {
    const createdDate = extractDateOnly(lead.createdAt);
    if (createdDate === dateKey) newLeadsTodayCount += 1;

    const touchedViaLastContact = extractDateOnly(lead.lastContactedAt) === dateKey;
    const touchedViaNeg = (lead.negotiationEntries || []).some(
      e => extractDateOnly(e.date || e.createdAt) === dateKey
    );

    if (touchedViaLastContact || touchedViaNeg) {
      contactedLeadIds.add(lead.id);
      contactedNames.push(lead.company ? `${lead.name} (${lead.company})` : lead.name);
    }
  }

  for (const call of params.callLogs || []) {
    if (extractDateOnly(call.date) === dateKey) {
      const key = call.clientId || call.clientName || call.id;
      if (!contactedLeadIds.has(key)) {
        contactedLeadIds.add(key);
        contactedNames.push(call.clientName || 'عميل');
      }
    }
  }

  const staleSummary = getStaleLeadsSummary(params.leads || [], params.callLogs || [], targetDate);

  // 2. Tasks summary
  let tasksCompletedTodayCount = 0;
  let tasksInProgressCount = 0;
  let tasksOverdueCount = 0;

  for (const task of params.tasks || []) {
    if (task.status === 'completed') {
      const compDate = extractDateOnly(task.completedAt || task.actualCompletionDate || task.updatedAt);
      if (compDate === dateKey) tasksCompletedTodayCount += 1;
    } else {
      if (task.status === 'in_progress' || task.status === 'review') {
        tasksInProgressCount += 1;
      }
      const dueKey = extractDateOnly(task.dueDate);
      if (dueKey && dueKey < dateKey) {
        tasksOverdueCount += 1;
      }
    }
  }

  // 3. Per-employee hours & output today
  let totalLoggedMinutesToday = 0;
  const activeMembers = (params.team || []).filter(m => m && m.isAccountActive !== false);
  const employeeWorkloads: EmployeeDailyWorkload[] = activeMembers.map(member => {
    const att = (params.attendanceRecords || []).find(
      a => a.memberId === member.id && extractDateOnly(a.date) === dateKey
    );

    let loggedMinutesToday = 0;
    let completedTasksToday = 0;
    let overdueTasksCount = 0;

    for (const task of params.tasks || []) {
      // Time logs specifically recorded on dateKey by this member
      for (const log of task.timeLogs || []) {
        if (log.memberId === member.id && extractDateOnly(log.startDate || log.createdAt) === dateKey) {
          loggedMinutesToday += Number(log.durationMinutes) || 0;
        }
      }

      if (task.assignedToId === member.id) {
        if (task.status === 'completed') {
          const compDate = extractDateOnly(task.completedAt || task.actualCompletionDate || task.updatedAt);
          if (compDate === dateKey) {
            completedTasksToday += 1;
            // Fallback if task completed today has totalLoggedMinutes but no dated timeLog
            const hasDatedLog = (task.timeLogs || []).some(
              l => l.memberId === member.id && extractDateOnly(l.startDate || l.createdAt) === dateKey
            );
            if (!hasDatedLog && (task.totalLoggedMinutes || 0) > 0) {
              loggedMinutesToday += Number(task.totalLoggedMinutes) || 0;
            }
          }
        } else {
          const dueKey = extractDateOnly(task.dueDate);
          if (dueKey && dueKey < dateKey) overdueTasksCount += 1;
        }
      }
    }

    totalLoggedMinutesToday += loggedMinutesToday;

    return {
      memberId: member.id,
      memberName: member.name,
      role: member.role,
      avatar: member.avatar,
      attendanceStatus: att?.status || 'unlogged',
      checkInTime: att?.checkInTime,
      checkOutTime: att?.checkOutTime,
      loggedMinutesToday,
      completedTasksToday,
      overdueTasksCount
    };
  });

  employeeWorkloads.sort(
    (a, b) =>
      b.loggedMinutesToday - a.loggedMinutesToday ||
      b.completedTasksToday - a.completedTasksToday
  );

  // 4. Daily Collections (Revenue paid today)
  const collectionItems: DailyCollectionItem[] = [];
  const seenCollectionKeys = new Set<string>();

  for (const trx of params.financialTransactions || []) {
    if (trx.type !== 'revenue' || trx.status === 'cancelled' || !trx.isPaid) continue;
    const paidDate = extractDateOnly(trx.paidAt || trx.date);
    if (paidDate !== dateKey) continue;
    const key = `trx-${trx.id}`;
    if (seenCollectionKeys.has(key)) continue;
    seenCollectionKeys.add(key);
    collectionItems.push({
      id: key,
      title: trx.description || trx.category || 'تحصيل إيراد',
      clientName: trx.clientName || trx.companyName,
      amount: Number(trx.amount) || 0,
      currency: trx.currency || currency,
      source: 'معاملة مالية'
    });
  }

  for (const inv of params.clientInvoices || []) {
    for (const p of inv.payments || []) {
      if (extractDateOnly(p.paymentDate) !== dateKey) continue;
      const key = `inv-${inv.id}-${p.id}`;
      if (seenCollectionKeys.has(key)) continue;
      seenCollectionKeys.add(key);
      collectionItems.push({
        id: key,
        title: `دفعة فاتورة ${inv.invoiceNumber || ''} — ${inv.serviceTitle}`,
        clientName: inv.clientName || inv.companyName,
        amount: Number(p.amount) || 0,
        currency,
        source: 'فاتورة عميل'
      });
    }
  }

  for (const contract of params.clientFinancialContracts || []) {
    for (const p of contract.payments || []) {
      if (extractDateOnly(p.paymentDate) !== dateKey) continue;
      const key = `fin-contract-${contract.id}-${p.id}`;
      if (seenCollectionKeys.has(key)) continue;
      seenCollectionKeys.add(key);
      collectionItems.push({
        id: key,
        title: `دفعة عقد — ${contract.serviceTitle}${p.paymentMethod ? ` (${p.paymentMethod})` : ''}`,
        clientName: contract.clientName || contract.companyName,
        amount: Number(p.amount) || 0,
        currency: p.currency || contract.currency || currency,
        source: 'فاتورة عميل'
      });
    }
  }

  for (const ren of params.clientRenewals || []) {
    for (const rh of ren.renewalHistory || []) {
      if (extractDateOnly(rh.date) !== dateKey) continue;
      const key = `ren-${ren.id}-${rh.id}`;
      if (seenCollectionKeys.has(key)) continue;
      seenCollectionKeys.add(key);
      collectionItems.push({
        id: key,
        title: `تجديد اشتراك (${ren.serviceName})`,
        clientName: ren.clientName || ren.company,
        amount: Number(rh.amount) || 0,
        currency: ren.currency || currency,
        source: 'تجديد اشتراك'
      });
    }
  }

  const totalCollectionsToday = collectionItems.reduce((sum, item) => sum + item.amount, 0);

  return {
    dateKey,
    dateArabicLabel,
    leadsContactedTodayCount: contactedLeadIds.size,
    leadsContactedTodayNames: contactedNames.slice(0, 8),
    newLeadsTodayCount,
    staleLeadsCount: staleSummary.staleCount,
    criticalStaleLeadsCount: staleSummary.criticalCount,
    tasksCompletedTodayCount,
    tasksInProgressCount,
    tasksOverdueCount,
    totalLoggedMinutesToday,
    totalCollectionsToday,
    currency,
    collectionItems,
    employeeWorkloads
  };
}

export function formatMinutesAsHoursArabic(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} د`;
  if (m === 0) return `${h} س`;
  return `${h} س ${m} د`;
}

export function formatEndOfDayWhatsAppText(
  snapshot: EndOfDayExecutiveSnapshot,
  brandName: string = 'SWIFTMYND'
): string {
  const lines: string[] = [
    `📊 *ملخص نهاية اليوم التنفيذي — ${brandName}*`,
    `📅 ${snapshot.dateArabicLabel} (${snapshot.dateKey})`,
    `────────────────────`,
    `📞 *المبيعات والعملاء المحتملين:*`,
    `• عملاء تم التواصل معهم اليوم: *${snapshot.leadsContactedTodayCount}*`,
    `• عملاء جدد مسجلين اليوم: *${snapshot.newLeadsTodayCount}*`,
    `• عملاء باردون/راكدون (+3 أيام بدون تواصل): *${snapshot.staleLeadsCount}*${snapshot.criticalStaleLeadsCount > 0 ? ` (منهم ${snapshot.criticalStaleLeadsCount} راكد +5 أيام ❄️)` : ''}`,
    ``,
    `✅ *المهام والإنتاجية:*`,
    `• مهام منجزة اليوم: *${snapshot.tasksCompletedTodayCount}*`,
    `• مهام جارية حالياً: *${snapshot.tasksInProgressCount}*`,
    `• مهام متأخرة: *${snapshot.tasksOverdueCount}*`,
    `• إجمالي وقت العمل المسجل اليوم: *${formatMinutesAsHoursArabic(snapshot.totalLoggedMinutesToday)}*`,
    ``,
    `💰 *التحصيلات المالية اليوم:*`,
    `• إجمالي المحصّل: *${snapshot.totalCollectionsToday.toLocaleString()} ${snapshot.currency}*${snapshot.collectionItems.length > 0 ? ` (${snapshot.collectionItems.length} عملية)` : ''}`
  ];

  const activeWorkloads = snapshot.employeeWorkloads.filter(
    e => e.loggedMinutesToday > 0 || e.completedTasksToday > 0 || e.attendanceStatus === 'present' || e.attendanceStatus === 'late'
  );

  if (activeWorkloads.length > 0) {
    lines.push(``, `👥 *ملخص الفريق اليوم:*`);
    activeWorkloads.slice(0, 10).forEach(emp => {
      const checkInfo = emp.checkInTime ? ` | حضور ${emp.checkInTime}` : '';
      lines.push(
        `• ${emp.memberName}: ${emp.completedTasksToday} مهمة منجزة • ${formatMinutesAsHoursArabic(emp.loggedMinutesToday)}${checkInfo}`
      );
    });
  }

  lines.push(`────────────────────`, `تم الإنشاء تلقائياً عبر نظام ${brandName}`);
  return lines.join('\n');
}
