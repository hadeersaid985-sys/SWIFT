import type {
  ClientContentCalendarItem,
  ClientFinancialContract,
  ClientRenewal,
  ContentCalendarStatus,
  SocialAdCampaign,
  SocialMonthlyMetrics,
  SocialPackageQuota,
  SocialPostFormat,
  SocialPostStage,
  Task,
  TeamMember
} from '../types/crm';
import { getMemberHourlyCost, taskMatchesClientContract } from './swiftFinanceExtras.js';

export interface WorkflowStageMeta {
  key: SocialPostStage;
  order: number;
  label: string;
  shortLabel: string;
  badgeClass: string;
  headerClass: string;
  dotClass: string;
}

export const SOCIAL_WORKFLOW_STAGES: WorkflowStageMeta[] = [
  {
    key: 'idea',
    order: 0,
    label: 'فكرة',
    shortLabel: 'فكرة',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    headerClass: 'bg-slate-100 border-slate-200 text-slate-800',
    dotClass: 'bg-slate-400'
  },
  {
    key: 'copy',
    order: 1,
    label: 'كابشن',
    shortLabel: 'كابشن',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    headerClass: 'bg-sky-50 border-sky-200 text-sky-900',
    dotClass: 'bg-sky-500'
  },
  {
    key: 'design',
    order: 2,
    label: 'تصميم / مونتاج',
    shortLabel: 'تصميم',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
    headerClass: 'bg-violet-50 border-violet-200 text-violet-900',
    dotClass: 'bg-violet-500'
  },
  {
    key: 'internal_review',
    order: 3,
    label: 'مراجعة داخلية',
    shortLabel: 'مراجعة',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    headerClass: 'bg-indigo-50 border-indigo-200 text-indigo-900',
    dotClass: 'bg-indigo-500'
  },
  {
    key: 'client_approval',
    order: 4,
    label: 'موافقة العميل',
    shortLabel: 'موافقة العميل',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    headerClass: 'bg-amber-50 border-amber-200 text-amber-900',
    dotClass: 'bg-amber-500'
  },
  {
    key: 'scheduled',
    order: 5,
    label: 'مجدول',
    shortLabel: 'مجدول',
    badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-200',
    headerClass: 'bg-cyan-50 border-cyan-200 text-cyan-900',
    dotClass: 'bg-cyan-500'
  },
  {
    key: 'published',
    order: 6,
    label: 'اتنشر',
    shortLabel: 'اتنشر',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    headerClass: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    dotClass: 'bg-emerald-500'
  }
];

export const STAGE_INDEX_MAP: Record<SocialPostStage, number> = SOCIAL_WORKFLOW_STAGES.reduce(
  (acc, s) => {
    acc[s.key] = s.order;
    return acc;
  },
  {} as Record<SocialPostStage, number>
);

export function getWorkflowStageMeta(stage: SocialPostStage): WorkflowStageMeta {
  return SOCIAL_WORKFLOW_STAGES.find(s => s.key === stage) || SOCIAL_WORKFLOW_STAGES[0];
}

export function getAdjacentWorkflowStage(
  stage: SocialPostStage,
  direction: 'next' | 'prev'
): SocialPostStage | null {
  const idx = STAGE_INDEX_MAP[stage] ?? 0;
  const targetIdx = direction === 'next' ? idx + 1 : idx - 1;
  if (targetIdx < 0 || targetIdx >= SOCIAL_WORKFLOW_STAGES.length) return null;
  return SOCIAL_WORKFLOW_STAGES[targetIdx].key;
}

/**
 * Safely maps legacy ClientContentCalendarItem status <-> 7-stage workflow.
 */
export function resolveEffectiveWorkflowStage(item: Pick<ClientContentCalendarItem, 'workflowStage' | 'status'>): SocialPostStage {
  if (item.workflowStage && STAGE_INDEX_MAP[item.workflowStage] !== undefined) {
    return item.workflowStage;
  }
  switch (item.status) {
    case 'published':
      return 'published';
    case 'approved':
      return 'scheduled';
    case 'awaiting_approval':
      return 'client_approval';
    case 'revision_requested':
      return 'design';
    case 'draft':
    default:
      return 'idea';
  }
}

export function statusFromWorkflowStage(
  stage: SocialPostStage,
  currentStatus?: ContentCalendarStatus
): ContentCalendarStatus {
  switch (stage) {
    case 'published':
      return 'published';
    case 'scheduled':
      return 'approved';
    case 'client_approval':
      return 'awaiting_approval';
    case 'idea':
    case 'copy':
    case 'design':
    case 'internal_review':
      return currentStatus === 'revision_requested' && (stage === 'copy' || stage === 'design')
        ? 'revision_requested'
        : 'draft';
    default:
      return 'draft';
  }
}

export function resolveEffectivePostFormat(item: Pick<ClientContentCalendarItem, 'format' | 'contentType'>): SocialPostFormat {
  if (item.format) return item.format;
  if (item.contentType === 'reel') return 'reel';
  if (item.contentType === 'story') return 'story';
  if (item.contentType === 'article') return 'article';
  return 'image';
}

export function sanitizeSocialUrl(url?: string | null): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/api/')) return trimmed;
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

export function getPreviousMonthKey(monthKey: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(String(monthKey || '').trim());
  if (!m) return monthKey;
  let year = Number(m[1]);
  let month = Number(m[2]) - 1;
  if (month < 1) {
    month = 12;
    year -= 1;
  }
  return `${year}-${String(month).padStart(2, '0')}`;
}

// ============================================================================
// 1. MONTHLY SOCIAL PACKAGE QUOTA TRACKER
// ============================================================================

export interface SocialQuotaUsage {
  clientId: string;
  month: string;
  postsTarget: number;
  reelsTarget: number;
  storiesTarget: number;
  carouselsTarget: number;
  postsCount: number;
  reelsCount: number;
  storiesCount: number;
  carouselsCount: number;
  deliveredTotal: number; // scheduled + published + client approved
  plannedTotal: number; // all items in month
  targetTotal: number;
  postsRemaining: number;
  reelsRemaining: number;
  storiesRemaining: number;
  carouselsRemaining: number;
  isOverPosts: boolean;
  isOverReels: boolean;
  isOverStories: boolean;
  isOverCarousels: boolean;
  isAnyExceeded: boolean;
  percentUsed: number;
}

export function computeMonthlyQuotaUsage(
  items: ClientContentCalendarItem[],
  pkg: SocialPackageQuota | undefined,
  clientId: string,
  month: string
): SocialQuotaUsage {
  const postsTarget = Math.max(0, Number(pkg?.postsTarget) || 0);
  const reelsTarget = Math.max(0, Number(pkg?.reelsTarget) || 0);
  const storiesTarget = Math.max(0, Number(pkg?.storiesTarget) || 0);
  const carouselsTarget = Math.max(0, Number(pkg?.carouselsTarget) || 0);

  const clientMonthItems = (items || []).filter(
    i => i && i.clientId === clientId && String(i.month || i.publishDate || '').slice(0, 7) === month
  );

  let postsCount = 0;
  let reelsCount = 0;
  let storiesCount = 0;
  let carouselsCount = 0;
  let deliveredTotal = 0;

  clientMonthItems.forEach(item => {
    const stage = resolveEffectiveWorkflowStage(item);
    if (stage === 'published' || stage === 'scheduled' || item.status === 'approved') {
      deliveredTotal += 1;
    }
    const fmt = resolveEffectivePostFormat(item);
    if (item.contentType === 'reel' || fmt === 'reel' || fmt === 'video') {
      reelsCount += 1;
    } else if (item.contentType === 'story' || fmt === 'story') {
      storiesCount += 1;
    } else if (fmt === 'carousel' && carouselsTarget > 0) {
      carouselsCount += 1;
    } else {
      postsCount += 1;
    }
  });

  const targetTotal = postsTarget + reelsTarget + storiesTarget + carouselsTarget;
  const plannedTotal = clientMonthItems.length;
  const percentUsed = targetTotal > 0 ? Math.min(200, Math.round((plannedTotal / targetTotal) * 100)) : 0;

  const isOverPosts = postsTarget > 0 && postsCount > postsTarget;
  const isOverReels = reelsTarget > 0 && reelsCount > reelsTarget;
  const isOverStories = storiesTarget > 0 && storiesCount > storiesTarget;
  const isOverCarousels = carouselsTarget > 0 && carouselsCount > carouselsTarget;

  return {
    clientId,
    month,
    postsTarget,
    reelsTarget,
    storiesTarget,
    carouselsTarget,
    postsCount,
    reelsCount,
    storiesCount,
    carouselsCount,
    deliveredTotal,
    plannedTotal,
    targetTotal,
    postsRemaining: Math.max(0, postsTarget - postsCount),
    reelsRemaining: Math.max(0, reelsTarget - reelsCount),
    storiesRemaining: Math.max(0, storiesTarget - storiesCount),
    carouselsRemaining: Math.max(0, carouselsTarget - carouselsCount),
    isOverPosts,
    isOverReels,
    isOverStories,
    isOverCarousels,
    isAnyExceeded: isOverPosts || isOverReels || isOverStories || isOverCarousels,
    percentUsed
  };
}

// ============================================================================
// 2. INSTAGRAM GRID PREVIEW ORDERING
// ============================================================================

export function buildInstagramGridPreview(
  items: ClientContentCalendarItem[],
  clientId?: string
): ClientContentCalendarItem[] {
  const filtered = (items || []).filter(item => {
    if (!item) return false;
    if (clientId && clientId !== 'all' && item.clientId !== clientId) return false;
    const platform = String(item.platform || '').toLowerCase();
    const fmt = resolveEffectivePostFormat(item);
    if (fmt === 'story' || item.contentType === 'story') return false;
    return !platform || platform.includes('insta') || platform.includes('انست') || platform === 'all';
  });

  return [...filtered].sort((a, b) => {
    const hasOrderA = typeof a.gridOrder === 'number';
    const hasOrderB = typeof b.gridOrder === 'number';
    if (hasOrderA && hasOrderB && a.gridOrder !== b.gridOrder) {
      return (a.gridOrder as number) - (b.gridOrder as number);
    }
    if (hasOrderA !== hasOrderB) {
      return hasOrderA ? -1 : 1;
    }
    return String(b.publishDate || '').localeCompare(String(a.publishDate || ''));
  });
}

// ============================================================================
// 3. DAILY PUBLISHING QUEUE & DELAY ALERTS + WHATSAPP LINK
// ============================================================================

export interface DailySocialQueue {
  dueToday: ClientContentCalendarItem[];
  overduePublish: ClientContentCalendarItem[];
  overdueWork: ClientContentCalendarItem[];
  awaitingClient: ClientContentCalendarItem[];
  publishedToday: ClientContentCalendarItem[];
}

export function computeDailyQueueAndDelays(
  items: ClientContentCalendarItem[],
  todayIso: string
): DailySocialQueue {
  const dueToday: ClientContentCalendarItem[] = [];
  const overduePublish: ClientContentCalendarItem[] = [];
  const overdueWork: ClientContentCalendarItem[] = [];
  const awaitingClient: ClientContentCalendarItem[] = [];
  const publishedToday: ClientContentCalendarItem[] = [];

  (items || []).forEach(item => {
    if (!item) return;
    const stage = resolveEffectiveWorkflowStage(item);
    const pubDate = String(item.publishDate || '').slice(0, 10);
    const workDue = String(item.dueDate || '').slice(0, 10);

    if (stage === 'published') {
      if (pubDate === todayIso) publishedToday.push(item);
      return;
    }

    if (stage === 'client_approval' || item.status === 'awaiting_approval') {
      awaitingClient.push(item);
    }

    if (pubDate === todayIso) {
      dueToday.push(item);
    } else if (pubDate && pubDate < todayIso) {
      overduePublish.push(item);
    }

    if (
      workDue &&
      workDue < todayIso &&
      (stage === 'idea' || stage === 'copy' || stage === 'design' || stage === 'internal_review')
    ) {
      overdueWork.push(item);
    }
  });

  const byDateAsc = (a: ClientContentCalendarItem, b: ClientContentCalendarItem) =>
    String(a.publishDate || '').localeCompare(String(b.publishDate || ''));

  return {
    dueToday: dueToday.sort((a, b) => String(a.publishTime || '').localeCompare(String(b.publishTime || ''))),
    overduePublish: overduePublish.sort(byDateAsc),
    overdueWork: overdueWork.sort((a, b) => String(a.dueDate || '').localeCompare(String(b.dueDate || ''))),
    awaitingClient: awaitingClient.sort(byDateAsc),
    publishedToday
  };
}

export function normalizeWhatsAppDigits(rawPhone?: string | null): string {
  const digits = String(rawPhone || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('01') && digits.length === 11) return `2${digits}`;
  if (digits.startsWith('05') && digits.length === 10) return `966${digits.slice(1)}`;
  return digits;
}

export function buildPostWhatsAppUrl(params: {
  item: ClientContentCalendarItem;
  phone?: string;
  mode: 'reminder' | 'published' | 'approval';
  portalUrl?: string;
}): string {
  const { item, phone, mode, portalUrl } = params;
  const stageMeta = getWorkflowStageMeta(resolveEffectiveWorkflowStage(item));
  let message = '';

  if (mode === 'published') {
    const linkPart = item.publishedUrl ? `\nرابط البوست: ${item.publishedUrl}` : '';
    message = `أهلاً بحضرتك 🌟\nتم نشر محتوى "${item.title}" على منصة ${item.platform} (${item.clientName}).${linkPart}`;
  } else if (mode === 'approval') {
    const linkPart = portalUrl ? `\nرابط المراجعة والموافقة: ${portalUrl}` : '';
    message = `أهلاً أ/ ${item.clientName} 🌟\nمحتوى "${item.title}" (موعد النشر: ${item.publishDate}) جاهز لمراجعتكم وموافقتكم.${linkPart}`;
  } else {
    message = `تذكير سريع 📌\nالبوست: "${item.title}" (${item.clientName})\nالمرحلة الحالية: ${stageMeta.label}\nموعد النشر: ${item.publishDate}${item.dueDate ? ` | التسليم الداخلي: ${item.dueDate}` : ''}`;
  }

  const digits = normalizeWhatsAppDigits(phone);
  const encoded = encodeURIComponent(message);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

// ============================================================================
// 4. PAID ADS (AD SPEND & CPL) WITH MONTH-OVER-MONTH COMPARISON
// ============================================================================

export interface AdCampaignSummary {
  month: string;
  previousMonth: string;
  totalBudget: number;
  totalSpend: number;
  totalLeads: number;
  cpl: number;
  budgetUsagePercent: number;
  prevSpend: number;
  prevLeads: number;
  prevCpl: number;
  cplDeltaPercent: number | null;
  leadsDeltaPercent: number | null;
  spendDeltaPercent: number | null;
  byPlatform: Array<{ platform: string; budget: number; spend: number; leads: number; cpl: number }>;
  currency: string;
}

export function computeAdCampaignStats(
  campaigns: SocialAdCampaign[],
  clientId: string,
  month: string
): AdCampaignSummary {
  const prevMonth = getPreviousMonthKey(month);
  const matchClient = (c: SocialAdCampaign) => clientId === 'all' || c.clientId === clientId;

  const curr = (campaigns || []).filter(c => c && matchClient(c) && c.month === month);
  const prev = (campaigns || []).filter(c => c && matchClient(c) && c.month === prevMonth);

  const totalBudget = curr.reduce((s, c) => s + (Number(c.budget) || 0), 0);
  const totalSpend = curr.reduce((s, c) => s + (Number(c.actualSpend) || 0), 0);
  const totalLeads = curr.reduce((s, c) => s + (Number(c.leadsCount) || 0), 0);
  const cpl = totalLeads > 0 ? totalSpend / totalLeads : 0;

  const prevSpend = prev.reduce((s, c) => s + (Number(c.actualSpend) || 0), 0);
  const prevLeads = prev.reduce((s, c) => s + (Number(c.leadsCount) || 0), 0);
  const prevCpl = prevLeads > 0 ? prevSpend / prevLeads : 0;

  const pctDelta = (cur: number, old: number): number | null => {
    if (old <= 0) return null;
    return Math.round(((cur - old) / old) * 100);
  };

  const platMap = new Map<string, { platform: string; budget: number; spend: number; leads: number }>();
  curr.forEach(c => {
    const key = String(c.platform || 'أخرى').trim();
    const existing = platMap.get(key) || { platform: key, budget: 0, spend: 0, leads: 0 };
    existing.budget += Number(c.budget) || 0;
    existing.spend += Number(c.actualSpend) || 0;
    existing.leads += Number(c.leadsCount) || 0;
    platMap.set(key, existing);
  });

  const byPlatform = Array.from(platMap.values()).map(p => ({
    ...p,
    cpl: p.leads > 0 ? p.spend / p.leads : 0
  }));

  return {
    month,
    previousMonth: prevMonth,
    totalBudget,
    totalSpend,
    totalLeads,
    cpl,
    budgetUsagePercent: totalBudget > 0 ? Math.round((totalSpend / totalBudget) * 100) : 0,
    prevSpend,
    prevLeads,
    prevCpl,
    cplDeltaPercent: pctDelta(cpl, prevCpl),
    leadsDeltaPercent: pctDelta(totalLeads, prevLeads),
    spendDeltaPercent: pctDelta(totalSpend, prevSpend),
    byPlatform,
    currency: curr[0]?.currency || prev[0]?.currency || 'ج.م'
  };
}

// ============================================================================
// 5. MONTHLY SOCIAL PERFORMANCE REPORT & TOP 3 POSTS
// ============================================================================

export function computePostEngagementScore(item: ClientContentCalendarItem): number {
  const m = item.metrics;
  if (!m) return 0;
  return (
    (Number(m.likes) || 0) +
    (Number(m.comments) || 0) * 2 +
    (Number(m.shares) || 0) * 3 +
    (Number(m.saves) || 0) * 2.5 +
    (Number(m.clicks) || 0) * 1.5
  );
}

export interface MonthlyPerformanceReport {
  month: string;
  previousMonth: string;
  followersStart: number;
  followersEnd: number;
  followersGrowth: number;
  followersGrowthPercent: number | null;
  reach: number;
  engagement: number;
  engagementRate: number;
  profileVisits: number;
  prevReach: number;
  prevEngagement: number;
  reachDeltaPercent: number | null;
  engagementDeltaPercent: number | null;
  publishedCount: number;
  totalPostsInMonth: number;
  topPosts: Array<ClientContentCalendarItem & { engagementScore: number }>;
  highlights: string;
}

export function computeMonthlyPerformanceReport(
  items: ClientContentCalendarItem[],
  metricsList: SocialMonthlyMetrics[],
  clientId: string,
  month: string
): MonthlyPerformanceReport {
  const prevMonth = getPreviousMonthKey(month);
  const matchClient = (m: SocialMonthlyMetrics) => clientId === 'all' || m.clientId === clientId;

  const currMetrics = (metricsList || []).filter(m => m && matchClient(m) && m.month === month);
  const prevMetrics = (metricsList || []).filter(m => m && matchClient(m) && m.month === prevMonth);

  const followersStart = currMetrics.reduce((s, m) => s + (Number(m.followersStart) || 0), 0);
  const followersEnd = currMetrics.reduce((s, m) => s + (Number(m.followersEnd) || 0), 0);
  const followersGrowth = followersEnd - followersStart;
  const followersGrowthPercent = followersStart > 0 ? Math.round((followersGrowth / followersStart) * 1000) / 10 : null;

  const reach = currMetrics.reduce((s, m) => s + (Number(m.reach) || 0), 0);
  const engagement = currMetrics.reduce((s, m) => s + (Number(m.engagement) || 0), 0);
  const profileVisits = currMetrics.reduce((s, m) => s + (Number(m.profileVisits) || 0), 0);

  const prevReach = prevMetrics.reduce((s, m) => s + (Number(m.reach) || 0), 0);
  const prevEngagement = prevMetrics.reduce((s, m) => s + (Number(m.engagement) || 0), 0);

  const pctDelta = (cur: number, old: number): number | null => {
    if (old <= 0) return null;
    return Math.round(((cur - old) / old) * 100);
  };

  const monthItems = (items || []).filter(
    i => i && (clientId === 'all' || i.clientId === clientId) && String(i.month || i.publishDate || '').slice(0, 7) === month
  );
  const publishedCount = monthItems.filter(i => resolveEffectiveWorkflowStage(i) === 'published').length;

  const topPosts = monthItems
    .map(i => ({ ...i, engagementScore: computePostEngagementScore(i) }))
    .filter(i => i.engagementScore > 0 || (i.metrics?.reach || 0) > 0)
    .sort((a, b) => {
      if (b.engagementScore !== a.engagementScore) return b.engagementScore - a.engagementScore;
      return (Number(b.metrics?.reach) || 0) - (Number(a.metrics?.reach) || 0);
    })
    .slice(0, 3);

  return {
    month,
    previousMonth: prevMonth,
    followersStart,
    followersEnd,
    followersGrowth,
    followersGrowthPercent,
    reach,
    engagement,
    engagementRate: reach > 0 ? Math.round((engagement / reach) * 1000) / 10 : 0,
    profileVisits,
    prevReach,
    prevEngagement,
    reachDeltaPercent: pctDelta(reach, prevReach),
    engagementDeltaPercent: pctDelta(engagement, prevEngagement),
    publishedCount,
    totalPostsInMonth: monthItems.length,
    topPosts,
    highlights: currMetrics.map(m => m.highlights).filter(Boolean).join(' • ')
  };
}

// ============================================================================
// 6. SOCIAL CLIENT PROFITABILITY (TIME TRACKED ON POSTS VS PACKAGE FEE)
// ============================================================================

export interface SocialClientProfitabilityRow {
  clientId: string;
  clientName: string;
  currency: string;
  packageFee: number;
  postsCount: number;
  linkedTasksCount: number;
  totalMinutes: number;
  totalHours: number;
  laborCost: number;
  netProfit: number;
  marginPercent: number;
  avgMinutesPerPost: number;
  verdict: 'profitable' | 'tight' | 'loss';
}

function getTaskDurationMinutesForMonth(task: Task, month?: string): number {
  if (Array.isArray(task.timeLogs) && task.timeLogs.length > 0) {
    const filteredLogs = month
      ? task.timeLogs.filter(l => String(l.startDate || l.createdAt || '').slice(0, 7) === month)
      : task.timeLogs;
    const sumLogs = filteredLogs.reduce((acc, log) => acc + (Number(log.durationMinutes) || 0), 0);
    if (sumLogs > 0) return sumLogs;
  }
  if (task.timerAccumulatedMs && task.timerAccumulatedMs > 0) {
    return task.timerAccumulatedMs / 60000;
  }
  return 0;
}

export function computeSocialClientProfitability(params: {
  clients: ClientRenewal[];
  contracts: ClientFinancialContract[];
  packages: SocialPackageQuota[];
  items: ClientContentCalendarItem[];
  tasks: Task[];
  team: TeamMember[];
  month: string;
}): SocialClientProfitabilityRow[] {
  const { clients, contracts, packages, items, tasks, team, month } = params;
  const teamById = new Map((team || []).map(m => [m.id, m]));
  const pkgByClientId = new Map((packages || []).map(p => [p.clientId, p]));
  const contractByClientId = new Map((contracts || []).map(c => [c.clientId, c]));

  const relevantClientIds = new Set<string>();
  (items || []).forEach(i => {
    if (i?.clientId && String(i.month || i.publishDate || '').slice(0, 7) === month) {
      relevantClientIds.add(i.clientId);
    }
  });
  (packages || []).forEach(p => {
    if (p?.clientId) relevantClientIds.add(p.clientId);
  });
  (clients || []).forEach(c => {
    if (c?.id && c.clientCategories?.some(cat => String(cat).includes('سوش'))) {
      relevantClientIds.add(c.id);
    }
  });

  const rows: SocialClientProfitabilityRow[] = [];

  relevantClientIds.forEach(clientId => {
    const client = (clients || []).find(c => c.id === clientId);
    const pkg = pkgByClientId.get(clientId);
    const contract = contractByClientId.get(clientId);
    const clientName = client?.company || client?.clientName || pkg?.clientName || contract?.clientName || clientId;

    const cycleDivisor =
      client?.planCycle === 'سنوي'
        ? 12
        : client?.planCycle === 'نصف سنوي'
        ? 6
        : client?.planCycle === 'ربع سنوي'
        ? 3
        : 1;

    const contractMonthlyValue = (() => {
      if (!contract || !(Number(contract.contractTotalValue) > 0)) return 0;
      const total = Number(contract.contractTotalValue);
      if (contract.installmentCount && contract.installmentCount > 0) {
        return Math.round((total / contract.installmentCount) * 100) / 100;
      }
      if (contract.paymentPlan === 'اشتراك ربع سنوي') {
        return Math.round((total / 3) * 100) / 100;
      }
      if (contract.paymentPlan === 'دفعتين') {
        return Math.round((total / 2) * 100) / 100;
      }
      return total;
    })();

    const packageFee =
      Number(pkg?.monthlyPackageFee) > 0
        ? Number(pkg!.monthlyPackageFee)
        : Number(client?.amount) > 0
        ? Math.round((Number(client!.amount) / cycleDivisor) * 100) / 100
        : contractMonthlyValue;

    const currency = pkg?.currency || contract?.currency || client?.currency || 'ج.م';

    const monthItems = (items || []).filter(
      i => i && i.clientId === clientId && String(i.month || i.publishDate || '').slice(0, 7) === month
    );

    const explicitlyLinkedTaskIds = new Set<string>();
    let manualMinutes = 0;
    let manualCost = 0;

    monthItems.forEach(item => {
      (item.linkedTaskIds || []).forEach(tid => {
        if (tid) explicitlyLinkedTaskIds.add(tid);
      });
      const mins = Math.max(0, Number(item.manualMinutes) || 0);
      if (mins > 0) {
        manualMinutes += mins;
        const primaryMember =
          (item.designerId && teamById.get(item.designerId)) ||
          (item.writerId && teamById.get(item.writerId));
        const hourlyRate = primaryMember ? getMemberHourlyCost(primaryMember) : 0;
        manualCost += (mins / 60) * hourlyRate;
      }
    });

    const matchedTasks = (tasks || []).filter(task => {
      if (!task) return false;
      if (explicitlyLinkedTaskIds.has(task.id)) return true;
      if (contract && taskMatchesClientContract(task, contract)) return true;
      if (client) {
        const hay = `${task.clientName || ''} ${task.company || ''}`.trim().toLowerCase();
        const needle = (client.company || client.clientName || '').trim().toLowerCase();
        if (needle && needle.length >= 2 && hay.includes(needle)) return true;
      }
      return false;
    });

    let taskMinutes = 0;
    let taskCost = 0;
    const seenTasks = new Set<string>();

    matchedTasks.forEach(task => {
      if (seenTasks.has(task.id)) return;
      seenTasks.add(task.id);
      const mins = getTaskDurationMinutesForMonth(task, month);
      if (mins <= 0) return;
      taskMinutes += mins;
      const member = task.assignedToId ? teamById.get(task.assignedToId) : undefined;
      const hourlyRate = member ? getMemberHourlyCost(member) : 0;
      taskCost += (mins / 60) * hourlyRate;
    });

    const totalMinutes = Math.round(taskMinutes + manualMinutes);
    const totalHours = Math.round((totalMinutes / 60) * 10) / 10;
    const laborCost = Math.round(taskCost + manualCost);
    const netProfit = Math.round(packageFee - laborCost);
    const marginPercent = packageFee > 0 ? Math.round((netProfit / packageFee) * 100) : laborCost > 0 ? -100 : 0;
    const avgMinutesPerPost = monthItems.length > 0 ? Math.round(totalMinutes / monthItems.length) : 0;

    let verdict: SocialClientProfitabilityRow['verdict'] = 'profitable';
    if (netProfit < 0) verdict = 'loss';
    else if (packageFee > 0 && marginPercent < 25) verdict = 'tight';

    rows.push({
      clientId,
      clientName,
      currency,
      packageFee,
      postsCount: monthItems.length,
      linkedTasksCount: seenTasks.size,
      totalMinutes,
      totalHours,
      laborCost,
      netProfit,
      marginPercent,
      avgMinutesPerPost,
      verdict
    });
  });

  return rows.sort((a, b) => a.marginPercent - b.marginPercent);
}
