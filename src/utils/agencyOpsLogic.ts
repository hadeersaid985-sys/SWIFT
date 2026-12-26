import type {
  ClientContentCalendarItem,
  ClientFinancialContract,
  ClientOnboardingRecord,
  ClientRenewal,
  CompanyExpense,
  MonthlyPayrollRecord,
  OnboardingChecklistItem,
  SeoBacklinkEntry,
  SeoKeywordEntry,
  SiteLaunchQaRecord,
  SiteSslBackupRecord,
  LaunchQaCheckItem,
  Task,
  TeamMember
} from '../types/crm.js';
import { taskMatchesClientContract } from './swiftFinanceExtras.js';

export function sanitizeAgencyUrl(raw?: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  return '';
}

function parseIsoDay(dateStr?: string): number | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}/.test(dateStr)) return null;
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

export function daysUntilDate(targetDate?: string, todayIso?: string): number | null {
  const t = parseIsoDay(targetDate);
  const now = parseIsoDay(todayIso || new Date().toISOString().slice(0, 10));
  if (t === null || now === null) return null;
  return t - now;
}

// ============================================================================
// 1. SEO KEYWORDS & BACKLINKS
// ============================================================================

export function computeKeywordRankDelta(entry: Pick<SeoKeywordEntry, 'rankStart' | 'rankEnd'>): {
  delta: number | null;
  direction: 'up' | 'down' | 'flat' | 'unknown';
} {
  const start = Number(entry.rankStart);
  const end = Number(entry.rankEnd);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start <= 0 || end <= 0) {
    return { delta: null, direction: 'unknown' };
  }
  // Lower rank number is better (e.g., 12 -> 5 = +7 positions gained)
  const delta = start - end;
  if (delta > 0) return { delta, direction: 'up' };
  if (delta < 0) return { delta, direction: 'down' };
  return { delta: 0, direction: 'flat' };
}

export function summarizeBacklinks(links: SeoBacklinkEntry[]): {
  total: number;
  active: number;
  pending: number;
  lost: number;
} {
  const list = links || [];
  return {
    total: list.length,
    active: list.filter(l => l.status === 'active').length,
    pending: list.filter(l => l.status === 'pending').length,
    lost: list.filter(l => l.status === 'lost').length
  };
}

// ============================================================================
// 2. LAUNCH QA CHECKLIST
// ============================================================================

export const DEFAULT_LAUNCH_QA_ITEMS: LaunchQaCheckItem[] = [
  { id: 'qa-speed', label: 'فحص سرعة الموقع (PageSpeed ≥ 80)', category: 'الأداء', done: false },
  { id: 'qa-mobile', label: 'توافق كامل مع الموبايل والتابلت (Responsive)', category: 'الموبايل', done: false },
  { id: 'qa-ssl', label: 'تفعيل شهادة SSL وتحويل HTTP إلى HTTPS', category: 'الأمان', done: false },
  { id: 'qa-pixel', label: 'ربط Meta Pixel / Google Analytics / Tag Manager', category: 'التتبع', done: false },
  { id: 'qa-forms', label: 'تجربة نماذج التواصل وزر الواتساب واستلام الرسائل', category: 'التتبع', done: false },
  { id: 'qa-seo', label: 'مراجعة عناوين SEO والوصف وملف sitemap.xml', category: 'المحتوى', done: false },
  { id: 'qa-links', label: 'فحص الروابط المكسورة والصفحات 404 وتحويلاتها', category: 'المحتوى', done: false },
  { id: 'qa-backup', label: 'أخذ نسخة احتياطية كاملة قبل الإطلاق', category: 'الأمان', done: false }
];

export function computeLaunchQaProgress(record: Pick<SiteLaunchQaRecord, 'items'>): {
  done: number;
  total: number;
  percent: number;
  readyToLaunch: boolean;
} {
  const items = Array.isArray(record.items) ? record.items : [];
  const total = items.length;
  const done = items.filter(i => i.done).length;
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  return { done, total, percent, readyToLaunch: total > 0 && done === total };
}

// ============================================================================
// 3. SSL & BACKUP ALERTS
// ============================================================================

export interface SslBackupAlertStatus {
  sslDaysLeft: number | null;
  sslStatus: 'expired' | 'warning' | 'ok' | 'unknown';
  backupDaysLeft: number | null;
  backupStatus: 'overdue' | 'due_soon' | 'ok' | 'unknown';
  needsAttention: boolean;
}

export function computeNextBackupDate(lastBackupDate?: string, frequency: SiteSslBackupRecord['backupFrequency'] = 'monthly'): string {
  const dayNum = parseIsoDay(lastBackupDate);
  if (dayNum === null) return '';
  const addDays = frequency === 'weekly' ? 7 : frequency === 'biweekly' ? 14 : 30;
  const dt = new Date((dayNum + addDays) * 86400000);
  return dt.toISOString().slice(0, 10);
}

export function evaluateSslBackupStatus(record: SiteSslBackupRecord, todayIso?: string): SslBackupAlertStatus {
  const sslDaysLeft = daysUntilDate(record.sslExpiryDate, todayIso);
  let sslStatus: SslBackupAlertStatus['sslStatus'] = 'unknown';
  if (sslDaysLeft !== null) {
    if (sslDaysLeft < 0) sslStatus = 'expired';
    else if (sslDaysLeft <= 15) sslStatus = 'warning';
    else sslStatus = 'ok';
  }

  const nextBackup = record.nextBackupDate || computeNextBackupDate(record.lastBackupDate, record.backupFrequency);
  const backupDaysLeft = daysUntilDate(nextBackup, todayIso);
  let backupStatus: SslBackupAlertStatus['backupStatus'] = 'unknown';
  if (backupDaysLeft !== null) {
    if (backupDaysLeft < 0) backupStatus = 'overdue';
    else if (backupDaysLeft <= 5) backupStatus = 'due_soon';
    else backupStatus = 'ok';
  }

  return {
    sslDaysLeft,
    sslStatus,
    backupDaysLeft,
    backupStatus,
    needsAttention: sslStatus === 'expired' || sslStatus === 'warning' || backupStatus === 'overdue' || backupStatus === 'due_soon'
  };
}

// ============================================================================
// 4. CLIENT ONBOARDING CHECKLIST
// ============================================================================

export const DEFAULT_ONBOARDING_ITEMS: OnboardingChecklistItem[] = [
  { id: 'ob-contract', label: 'تأكيد العقد وتحصيل الدفعة الأولى', done: false },
  { id: 'ob-brief', label: 'استلام البريف الكامل وتفاصيل الجمهور المستهدف', done: false },
  { id: 'ob-brand', label: 'استلام اللوجو والألوان والخطوط ورفعها في Brand Kit', done: false },
  { id: 'ob-access', label: 'استلام صلاحيات السوشيال والموقع والاستضافة', done: false },
  { id: 'ob-ads', label: 'ربط حساب الإعلانات والبيكسل (Meta / Google / TikTok)', done: false },
  { id: 'ob-group', label: 'إنشاء جروب التواصل وتفعيل رابط بوابة العميل', done: false },
  { id: 'ob-kickoff', label: 'عقد اجتماع الانطلاق (Kickoff Meeting)', done: false }
];

export function computeOnboardingProgress(record: Pick<ClientOnboardingRecord, 'items'>): {
  done: number;
  total: number;
  percent: number;
  complete: boolean;
} {
  const items = Array.isArray(record.items) ? record.items : [];
  const total = items.length;
  const done = items.filter(i => i.done).length;
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  return { done, total, percent, complete: total > 0 && done === total };
}

// ============================================================================
// 5. AUTOMATIC CLIENT HEALTH SCORE (GREEN / YELLOW / RED)
// ============================================================================

export interface ClientHealthResult {
  clientId: string;
  clientName: string;
  companyName: string;
  score: number; // 0-100
  level: 'green' | 'yellow' | 'red';
  label: string;
  reasons: string[];
  overdueInstallmentsCount: number;
  overdueTasksCount: number;
  staleApprovalsCount: number;
  sslIssuesCount: number;
}

export function computeClientHealthScores(params: {
  clients: ClientRenewal[];
  contracts: ClientFinancialContract[];
  tasks: Task[];
  posts: ClientContentCalendarItem[];
  sslBackups: SiteSslBackupRecord[];
  todayIso?: string;
}): ClientHealthResult[] {
  const todayIso = params.todayIso || new Date().toISOString().slice(0, 10);
  const todayNum = parseIsoDay(todayIso) || 0;
  const clients = params.clients || [];
  const contracts = params.contracts || [];
  const tasks = params.tasks || [];
  const posts = params.posts || [];
  const sslBackups = params.sslBackups || [];

  return clients.map(client => {
    const clientName = client.clientName || client.company || '-';
    const companyName = client.company || client.clientName || '-';
    const clientContract = contracts.find(c => c.clientId === client.id);

    let score = 100;
    const reasons: string[] = [];

    // 1. Payment regularity
    let overdueInstallmentsCount = 0;
    if (clientContract) {
      if (Array.isArray(clientContract.installments)) {
        overdueInstallmentsCount = clientContract.installments.filter(inst => {
          if (inst.status === 'paid') return false;
          const d = daysUntilDate(inst.dueDate, todayIso);
          return d !== null && d < 0;
        }).length;
      }
      if (clientContract.paymentStatus === 'متأخر في السداد' || overdueInstallmentsCount > 0) {
        const penalty = Math.min(45, Math.max(25, overdueInstallmentsCount * 20));
        score -= penalty;
        reasons.push(
          overdueInstallmentsCount > 0
            ? `${overdueInstallmentsCount} قسط متأخر عن موعده`
            : 'العميل متأخر في السداد'
        );
      }
    }

    // 2. Overdue tasks for this client
    const overdueTasksCount = tasks.filter(t => {
      if (!t || t.status === 'completed') return false;
      const d = daysUntilDate(t.dueDate, todayIso);
      if (d === null || d >= 0) return false;
      if (clientContract && taskMatchesClientContract(t, clientContract)) return true;
      const hay = `${t.clientName || ''} ${t.company || ''}`.trim().toLowerCase();
      const needleA = String(client.company || '').trim().toLowerCase();
      const needleB = String(client.clientName || '').trim().toLowerCase();
      return Boolean(hay && ((needleA && hay.includes(needleA)) || (needleB && hay.includes(needleB))));
    }).length;
    if (overdueTasksCount > 0) {
      score -= Math.min(30, overdueTasksCount * 10);
      reasons.push(`${overdueTasksCount} مهمة متأخرة عن التسليم`);
    }

    // 3. Stale client approvals (> 3 days waiting)
    const staleApprovalsCount = posts.filter(p => {
      if (!p || p.clientId !== client.id) return false;
      const waiting = p.workflowStage === 'client_approval' || p.status === 'awaiting_approval';
      if (!waiting) return false;
      const refDate = parseIsoDay(p.publishDate);
      if (refDate === null) return false;
      return refDate - todayNum <= 1;
    }).length;
    if (staleApprovalsCount > 0) {
      score -= Math.min(20, staleApprovalsCount * 8);
      reasons.push(`${staleApprovalsCount} بوست بانتظار موافقة العميل وموعده قريب/متأخر`);
    }

    // 4. SSL/Backup alerts
    const sslIssuesCount = sslBackups
      .filter(s => s && s.clientId === client.id)
      .filter(s => evaluateSslBackupStatus(s, todayIso).needsAttention).length;
    if (sslIssuesCount > 0) {
      score -= Math.min(15, sslIssuesCount * 10);
      reasons.push(`${sslIssuesCount} تنبيه SSL أو نسخة احتياطية`);
    }

    // 5. Renewal proximity
    const renewalDays = daysUntilDate(client.renewalDate, todayIso);
    if (renewalDays !== null && renewalDays < 0) {
      score -= 20;
      reasons.push('موعد التجديد فات ولم يُغلق بعد');
    } else if (renewalDays !== null && renewalDays <= 5) {
      score -= 8;
      reasons.push(`تجديد الاشتراك خلال ${renewalDays} أيام`);
    }

    score = Math.max(0, Math.min(100, score));
    const level: ClientHealthResult['level'] = score >= 75 ? 'green' : score >= 50 ? 'yellow' : 'red';
    const label = level === 'green' ? 'سليم' : level === 'yellow' ? 'يحتاج متابعة' : 'في خطر';
    if (reasons.length === 0) reasons.push('السداد والتسليم والموافقات منتظمة');

    return {
      clientId: client.id,
      clientName,
      companyName,
      score,
      level,
      label,
      reasons,
      overdueInstallmentsCount,
      overdueTasksCount,
      staleApprovalsCount,
      sslIssuesCount
    };
  }).sort((a, b) => a.score - b.score);
}

// ============================================================================
// 6. COMPANY PULSE EXECUTIVE SNAPSHOT (ADMIN / MANAGER)
// ============================================================================

export interface CompanyPulseSnapshot {
  month: string;
  collectedThisMonth: number;
  expensesThisMonth: number;
  salariesThisMonth: number;
  netCashThisMonth: number;
  overdueInstallmentsCount: number;
  overdueInstallmentsTotal: number;
  redClientsCount: number;
  yellowClientsCount: number;
  greenClientsCount: number;
  tasksDueTodayCount: number;
  tasksOverdueCount: number;
  postsDueTodayCount: number;
  postsOverdueCount: number;
  sslBackupAlertsCount: number;
  teamWorkload: Array<{
    memberId: string;
    name: string;
    role: string;
    activeTasks: number;
    overdueTasks: number;
    loggedHoursThisMonth: number;
    loadLevel: 'high' | 'balanced' | 'light';
  }>;
}

export function buildCompanyPulseSnapshot(params: {
  month: string;
  todayIso?: string;
  clients: ClientRenewal[];
  contracts: ClientFinancialContract[];
  expenses: CompanyExpense[];
  payrolls: MonthlyPayrollRecord[];
  tasks: Task[];
  team: TeamMember[];
  posts: ClientContentCalendarItem[];
  sslBackups: SiteSslBackupRecord[];
}): CompanyPulseSnapshot {
  const todayIso = params.todayIso || new Date().toISOString().slice(0, 10);
  const month = params.month || todayIso.slice(0, 7);

  // Cash collections this month from contracts' payments
  let collectedThisMonth = 0;
  let overdueInstallmentsCount = 0;
  let overdueInstallmentsTotal = 0;

  (params.contracts || []).forEach(c => {
    (c.payments || []).forEach(p => {
      if (String(p.paymentDate || '').slice(0, 7) === month) {
        collectedThisMonth += Number(p.amount) || 0;
      }
    });
    (c.installments || []).forEach(inst => {
      if (inst.status === 'paid') return;
      const d = daysUntilDate(inst.dueDate, todayIso);
      if (d !== null && d < 0) {
        overdueInstallmentsCount += 1;
        overdueInstallmentsTotal += Number(inst.amount) || 0;
      }
    });
  });

  // Expenses this month
  const expensesThisMonth = (params.expenses || []).reduce((sum, e) => {
    if (String(e.date || '').slice(0, 7) !== month) return sum;
    return sum + (Number(e.amount) || 0);
  }, 0);

  // Salaries this month (from payroll records if present, else fallback to active team salaries sum)
  const monthPayrolls = (params.payrolls || []).filter(p => String(p.month || '').slice(0, 7) === month);
  const salariesThisMonth =
    monthPayrolls.length > 0
      ? monthPayrolls.reduce((s, p) => s + (Number(p.netPayable ?? p.baseSalary) || 0), 0)
      : (params.team || []).reduce((s, m) => s + (Number(m.salary) || 0), 0);

  const netCashThisMonth = Math.round((collectedThisMonth - expensesThisMonth - salariesThisMonth) * 100) / 100;

  // Client Health
  const healthList = computeClientHealthScores({
    clients: params.clients,
    contracts: params.contracts,
    tasks: params.tasks,
    posts: params.posts,
    sslBackups: params.sslBackups,
    todayIso
  });

  // Tasks due today / overdue
  const activeTasks = (params.tasks || []).filter(t => t && t.status !== 'completed');
  const tasksDueTodayCount = activeTasks.filter(t => String(t.dueDate || '').slice(0, 10) === todayIso).length;
  const tasksOverdueCount = activeTasks.filter(t => {
    const d = daysUntilDate(t.dueDate, todayIso);
    return d !== null && d < 0;
  }).length;

  // Posts due today / overdue
  const activePosts = (params.posts || []).filter(
    p => p && p.workflowStage !== 'published' && p.status !== 'published'
  );
  const postsDueTodayCount = activePosts.filter(p => String(p.publishDate || '').slice(0, 10) === todayIso).length;
  const postsOverdueCount = activePosts.filter(p => {
    const d = daysUntilDate(p.publishDate, todayIso);
    return d !== null && d < 0;
  }).length;

  // SSL / Backup alerts
  const sslBackupAlertsCount = (params.sslBackups || []).filter(
    s => evaluateSslBackupStatus(s, todayIso).needsAttention
  ).length;

  // Team workload
  const teamWorkload = (params.team || []).map(member => {
    const memberActive = activeTasks.filter(t => t.assignedToId === member.id);
    const memberOverdue = memberActive.filter(t => {
      const d = daysUntilDate(t.dueDate, todayIso);
      return d !== null && d < 0;
    });
    let minutes = 0;
    (params.tasks || []).forEach(t => {
      (t.timeLogs || []).forEach(log => {
        if (log.memberId === member.id && String(log.startDate || log.createdAt || '').slice(0, 7) === month) {
          minutes += Number(log.durationMinutes) || 0;
        }
      });
    });
    const loadLevel: 'high' | 'balanced' | 'light' =
      memberActive.length >= 6 || memberOverdue.length >= 2
        ? 'high'
        : memberActive.length >= 2
        ? 'balanced'
        : 'light';

    return {
      memberId: member.id,
      name: member.name,
      role: member.role,
      activeTasks: memberActive.length,
      overdueTasks: memberOverdue.length,
      loggedHoursThisMonth: Math.round((minutes / 60) * 10) / 10,
      loadLevel
    };
  }).sort((a, b) => b.activeTasks - a.activeTasks);

  return {
    month,
    collectedThisMonth,
    expensesThisMonth,
    salariesThisMonth,
    netCashThisMonth,
    overdueInstallmentsCount,
    overdueInstallmentsTotal,
    redClientsCount: healthList.filter(h => h.level === 'red').length,
    yellowClientsCount: healthList.filter(h => h.level === 'yellow').length,
    greenClientsCount: healthList.filter(h => h.level === 'green').length,
    tasksDueTodayCount,
    tasksOverdueCount,
    postsDueTodayCount,
    postsOverdueCount,
    sslBackupAlertsCount,
    teamWorkload
  };
}
