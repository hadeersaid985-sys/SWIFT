import * as XLSX from 'xlsx';
import type {
  AttendanceRecord,
  SeoDailySheetEntry,
  Task,
  TeamMember
} from '../types/crm';
import {
  getCanonicalUserId,
  isTaskAssignedToUserStrict,
  resolveMemberPrimaryCanonicalId
} from './userIdentity';
import { extractClientFromTask, isDemoWorkItem } from './workQueueUtils';
import { DEFAULT_SEO_DAILY_COLUMNS, normalizeSheetRows } from './seoExcelUtils';

export const TEAM_DAILY_SUMMARY_COLUMNS: string[] = [
  'الموظف',
  'كود الموظف',
  'التخصص',
  'القسم',
  'حالة الحضور',
  'وقت الدخول',
  'وقت الخروج',
  'إجمالي التاسكات',
  'مكتمل',
  'قيد التنفيذ / مراجعة',
  'معلق',
  'الدقائق المسجلة',
  'الساعات',
  'حالة شيت السيو',
  'صفوف شيت السيو',
  'ملخص / آخر مهمة'
];

export const TEAM_DAILY_TASKS_COLUMNS: string[] = [
  'الموظف',
  'كود الموظف',
  'التخصص',
  'القسم',
  'نوع الربط',
  'عنوان التاسك / المهمة',
  'العميل / المشروع',
  'التصنيف',
  'الأولوية',
  'الحالة',
  'الوقت المسجل (دقيقة)',
  'تاريخ الاستحقاق',
  'رابط / مرجع',
  'ملاحظات / تفاصيل'
];

export const isTeamDailyReportAllowed = (isManager: boolean): boolean => Boolean(isManager);

const SPECIALTY_ARABIC_LABELS: Record<string, string> = {
  seo: 'SEO',
  designer: 'تصميم (Designer)',
  'graphic designer': 'تصميم (Designer)',
  'video editor': 'مونتاج فيديو (Video Editor)',
  'content creator': 'صناعة محتوى (Content Creator)',
  'web developer': 'تطوير ويب (Web Developer)',
  developer: 'تطوير ويب (Developer)',
  sales: 'مبيعات (Sales)',
  'account manager': 'أكونت مانجر (Account Manager)',
  'social media': 'سوشيال ميديا (Social Media)',
  marketing: 'تسويق (Marketing)'
};

export const getMemberSpecialty = (member: Partial<TeamMember> | null | undefined): string => {
  if (!member) return 'غير محدد';
  const rawRole = String(member.role || '').trim();
  const normalizedRole = rawRole.toLowerCase();
  if (SPECIALTY_ARABIC_LABELS[normalizedRole]) {
    return SPECIALTY_ARABIC_LABELS[normalizedRole];
  }
  if (rawRole) return rawRole;
  const rawDept = String(member.department || '').trim();
  return rawDept || 'عام';
};

export const isMemberAdminAccount = (member: Partial<TeamMember> | null | undefined): boolean => {
  if (!member) return false;
  return member.accessLevel === 'admin' || member.id === 'user-1';
};

const mapTaskStatusLabel = (status: Task['status']): string => {
  switch (status) {
    case 'completed':
      return 'مكتمل ✅';
    case 'in_progress':
      return 'قيد التنفيذ ⏳';
    case 'review':
      return 'بانتظار المراجعة 👀';
    case 'todo':
    default:
      return 'معلق / قيد الانتظار ⏸';
  }
};

const mapTaskPriorityLabel = (priority?: Task['priority']): string => {
  switch (priority) {
    case 'urgent':
      return 'عاجل';
    case 'high':
      return 'عالية';
    case 'medium':
      return 'متوسطة';
    case 'low':
      return 'منخفضة';
    default:
      return 'متوسطة';
  }
};

const mapAttendanceStatusLabel = (status?: AttendanceRecord['status']): string => {
  switch (status) {
    case 'present':
      return 'حاضر ✅';
    case 'late':
      return 'متأخر ⏰';
    case 'absent':
      return 'غائب ❌';
    case 'leave':
      return 'إجازة 🌴';
    default:
      return 'لم يسجل';
  }
};

const doesLogMatchDate = (
  log: { startDate?: string; startTime?: string; createdAt?: string },
  date: string
): boolean => {
  if (!log || !date) return false;
  if (log.startDate === date) return true;
  if (typeof log.startTime === 'string' && log.startTime.startsWith(date)) return true;
  if (typeof log.createdAt === 'string' && log.createdAt.startsWith(date)) return true;
  return false;
};

const doesTaskTouchDate = (task: Task, date: string): boolean => {
  if (!date) return true;
  if (
    task.dueDate === date ||
    task.startDate === date ||
    task.actualCompletionDate === date
  ) {
    return true;
  }
  if (typeof task.completedAt === 'string' && task.completedAt.startsWith(date)) return true;
  if (typeof task.updatedAt === 'string' && task.updatedAt.startsWith(date)) return true;
  if (typeof task.createdAt === 'string' && task.createdAt.startsWith(date)) return true;
  if (Array.isArray(task.timeLogs) && task.timeLogs.some(l => doesLogMatchDate(l, date))) {
    return true;
  }
  if (task.isTimerRunning) return true;
  return false;
};

const computeTaskMinutes = (
  task: Task,
  date: string,
  mode: 'day_activity' | 'all_active'
): number => {
  const logs = Array.isArray(task.timeLogs) ? task.timeLogs : [];
  if (mode === 'day_activity' && date) {
    const dayLogs = logs.filter(l => doesLogMatchDate(l, date));
    if (dayLogs.length > 0) {
      return Math.max(
        0,
        Math.round(dayLogs.reduce((sum, l) => sum + (Number(l.durationMinutes) || 0), 0))
      );
    }
    if (logs.length > 0) {
      return 0;
    }
  }
  return Math.max(0, Math.round(Number(task.totalLoggedMinutes) || 0));
};

const isMemberMentionedInTask = (task: Task, member: TeamMember): boolean => {
  if (!Array.isArray(task.mentionedUserIds) || task.mentionedUserIds.length === 0) {
    return false;
  }
  const memberCanon = resolveMemberPrimaryCanonicalId(member);
  const memberIdLower = (member.id || '').trim().toLowerCase();
  const memberUserLower = (member.username || '').trim().toLowerCase();

  return task.mentionedUserIds.some(mid => {
    const cleanMid = (mid || '').trim().toLowerCase();
    if (!cleanMid) return false;
    if (memberIdLower && cleanMid === memberIdLower) return true;
    if (memberUserLower && cleanMid === memberUserLower) return true;
    const midCanon = getCanonicalUserId(mid);
    return Boolean(memberCanon && midCanon && memberCanon === midCanon);
  });
};

const doesRecordBelongToMember = (
  recordUserId: string | undefined,
  member: TeamMember
): boolean => {
  if (!recordUserId) return false;
  const cleanRec = recordUserId.trim().toLowerCase();
  const memberIdLower = (member.id || '').trim().toLowerCase();
  const memberUserLower = (member.username || '').trim().toLowerCase();
  if (memberIdLower && cleanRec === memberIdLower) return true;
  if (memberUserLower && cleanRec === memberUserLower) return true;
  const recCanon = resolveMemberPrimaryCanonicalId({ id: recordUserId });
  const memCanon = resolveMemberPrimaryCanonicalId(member);
  return Boolean(recCanon && memCanon && recCanon === memCanon);
};

const extractFirstUrl = (task: Task): string => {
  const descMatch = String(task.description || '').match(/https?:\/\/[^\s)]+/i);
  if (descMatch?.[0]) return descMatch[0];
  const titleMatch = String(task.title || '').match(/https?:\/\/[^\s)]+/i);
  if (titleMatch?.[0]) return titleMatch[0];
  return '-';
};

const normalizeDateToken = (value?: string): string => {
  if (!value || typeof value !== 'string') return '';
  const match = value.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
};

export interface TeamDailyTaskRow {
  taskId: string;
  memberId: string;
  memberName: string;
  employeeCode: string;
  specialty: string;
  department: string;
  assignmentType: 'مسند' | 'منشن';
  title: string;
  clientName: string;
  category: string;
  priorityLabel: string;
  status: Task['status'];
  statusLabel: string;
  loggedMinutes: number;
  dueDate: string;
  externalUrl: string;
  description: string;
}

export interface TeamMemberDailyReport {
  member: TeamMember;
  specialty: string;
  department: string;
  attendance?: AttendanceRecord;
  attendanceLabel: string;
  seoEntry?: SeoDailySheetEntry;
  seoStatusLabel: string;
  seoRowsCount: number;
  tasks: TeamDailyTaskRow[];
  stats: {
    totalTasks: number;
    completed: number;
    inProgress: number;
    pending: number;
    loggedMinutes: number;
    hasActivity: boolean;
  };
}

export interface SpecialtyDailyBreakdown {
  specialty: string;
  memberCount: number;
  activeMembers: number;
  totalTasks: number;
  completed: number;
  inProgress: number;
  pending: number;
  loggedMinutes: number;
}

export interface AllTeamDailyReportResult {
  specialties: string[];
  specialtyStats: SpecialtyDailyBreakdown[];
  memberReports: TeamMemberDailyReport[];
  taskRows: TeamDailyTaskRow[];
  seoEntriesForDate: SeoDailySheetEntry[];
  recentActiveDates: string[];
  stats: {
    totalMembers: number;
    activeMembers: number;
    presentCount: number;
    totalTasks: number;
    completed: number;
    inProgress: number;
    pending: number;
    totalMinutes: number;
    seoSubmissions: number;
  };
}

export interface BuildAllTeamDailyOptions {
  team: TeamMember[];
  tasks: Task[];
  seoDailyEntries?: SeoDailySheetEntry[];
  attendanceRecords?: AttendanceRecord[];
  selectedDate: string;
  mode?: 'day_activity' | 'all_active';
  specialtyFilter?: string;
  memberFilter?: string;
  searchQuery?: string;
  includeAdmins?: boolean;
}

export const collectRecentTeamActiveDates = (
  tasks: Task[],
  seoDailyEntries: SeoDailySheetEntry[] = [],
  attendanceRecords: AttendanceRecord[] = [],
  limit = 8
): string[] => {
  const dateCounts = new Map<string, number>();
  const bump = (raw?: string) => {
    const d = normalizeDateToken(raw);
    if (!d) return;
    dateCounts.set(d, (dateCounts.get(d) || 0) + 1);
  };

  for (const e of seoDailyEntries || []) bump(e?.date);
  for (const a of attendanceRecords || []) bump(a?.date);
  for (const t of tasks || []) {
    if (!t || t.isPrivate || isDemoWorkItem(t.id, t.title, t.clientName || t.relatedTo?.name || '')) {
      continue;
    }
    bump(t.actualCompletionDate);
    bump(t.completedAt);
    bump(t.updatedAt);
    bump(t.dueDate);
    for (const l of t.timeLogs || []) {
      bump(l?.startDate);
      bump(l?.createdAt);
    }
  }

  return Array.from(dateCounts.keys())
    .sort((a, b) => b.localeCompare(a))
    .slice(0, limit);
};

export const buildAllTeamDailyReport = ({
  team,
  tasks,
  seoDailyEntries = [],
  attendanceRecords = [],
  selectedDate,
  mode = 'day_activity',
  specialtyFilter = 'all',
  memberFilter = 'all',
  searchQuery = '',
  includeAdmins = false
}: BuildAllTeamDailyOptions): AllTeamDailyReportResult => {
  const cleanTeam = (team || []).filter(m => m && (includeAdmins || !isMemberAdminAccount(m)));
  const cleanTasks = (tasks || []).filter(
    t => t && !t.isPrivate && !isDemoWorkItem(t.id, t.title, t.clientName || t.relatedTo?.name || '')
  );
  const query = searchQuery.trim().toLowerCase();

  const allMemberReports: TeamMemberDailyReport[] = cleanTeam.map(member => {
    const specialty = getMemberSpecialty(member);
    const department = String(member.department || 'عام').trim() || 'عام';

    const attendance = (attendanceRecords || []).find(
      r => r && r.date === selectedDate && doesRecordBelongToMember(r.memberId, member)
    );
    const attendanceLabel = mapAttendanceStatusLabel(attendance?.status);

    const seoEntry = (seoDailyEntries || []).find(
      e => e && e.date === selectedDate && doesRecordBelongToMember(e.employeeId, member)
    );
    const seoCols = seoEntry?.columns?.length ? seoEntry.columns : DEFAULT_SEO_DAILY_COLUMNS;
    const seoRowsCount = seoEntry
      ? normalizeSheetRows(seoEntry.rows || [], seoCols.length).length
      : 0;
    const seoStatusLabel = seoEntry
      ? seoEntry.status === 'reviewed'
        ? 'تمت المراجعة ✅'
        : seoEntry.status === 'submitted'
        ? 'تم التسليم ✅'
        : 'مسودة'
      : '-';

    const memberTasks: TeamDailyTaskRow[] = [];
    const seenTaskIds = new Set<string>();

    for (const task of cleanTasks) {
      const assigned = isTaskAssignedToUserStrict(task, member);
      const mentioned = !assigned && isMemberMentionedInTask(task, member);
      if (!assigned && !mentioned) continue;
      if (mode === 'day_activity' && !doesTaskTouchDate(task, selectedDate)) continue;
      if (seenTaskIds.has(task.id)) continue;
      seenTaskIds.add(task.id);

      const loggedMinutes = computeTaskMinutes(task, selectedDate, mode);
      const clientName = (extractClientFromTask(task) || '-').trim() || '-';
      const cleanDesc = String(task.description || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 180);

      memberTasks.push({
        taskId: task.id,
        memberId: member.id,
        memberName: member.name,
        employeeCode: member.employeeCode || '-',
        specialty,
        department,
        assignmentType: assigned ? 'مسند' : 'منشن',
        title: task.title || '-',
        clientName,
        category: task.category || department,
        priorityLabel: mapTaskPriorityLabel(task.priority),
        status: task.status,
        statusLabel: mapTaskStatusLabel(task.status),
        loggedMinutes,
        dueDate: task.dueDate || '-',
        externalUrl: extractFirstUrl(task),
        description: cleanDesc || '-'
      });
    }

    const completed = memberTasks.filter(t => t.status === 'completed').length;
    const inProgress = memberTasks.filter(
      t => t.status === 'in_progress' || t.status === 'review'
    ).length;
    const pending = memberTasks.filter(t => t.status === 'todo').length;
    const loggedMinutes = memberTasks.reduce((sum, t) => sum + t.loggedMinutes, 0);
    const hasActivity = Boolean(
      memberTasks.length > 0 ||
        (seoEntry && seoRowsCount > 0) ||
        attendance?.status === 'present' ||
        attendance?.status === 'late'
    );

    return {
      member,
      specialty,
      department,
      attendance,
      attendanceLabel,
      seoEntry,
      seoStatusLabel,
      seoRowsCount,
      tasks: memberTasks,
      stats: {
        totalTasks: memberTasks.length,
        completed,
        inProgress,
        pending,
        loggedMinutes,
        hasActivity
      }
    };
  });

  const specialtyMap = new Map<string, SpecialtyDailyBreakdown>();
  for (const mr of allMemberReports) {
    const existing = specialtyMap.get(mr.specialty) || {
      specialty: mr.specialty,
      memberCount: 0,
      activeMembers: 0,
      totalTasks: 0,
      completed: 0,
      inProgress: 0,
      pending: 0,
      loggedMinutes: 0
    };
    existing.memberCount += 1;
    if (mr.stats.hasActivity) existing.activeMembers += 1;
    existing.totalTasks += mr.stats.totalTasks;
    existing.completed += mr.stats.completed;
    existing.inProgress += mr.stats.inProgress;
    existing.pending += mr.stats.pending;
    existing.loggedMinutes += mr.stats.loggedMinutes;
    specialtyMap.set(mr.specialty, existing);
  }

  const specialtyStats = Array.from(specialtyMap.values()).sort((a, b) =>
    b.totalTasks !== a.totalTasks
      ? b.totalTasks - a.totalTasks
      : a.specialty.localeCompare(b.specialty)
  );
  const specialties = specialtyStats.map(s => s.specialty);

  const filteredMemberReports = allMemberReports
    .filter(mr => {
      if (specialtyFilter !== 'all' && mr.specialty !== specialtyFilter) return false;
      if (memberFilter !== 'all' && mr.member.id !== memberFilter) return false;
      if (!query) return true;
      const memberHit =
        mr.member.name.toLowerCase().includes(query) ||
        (mr.member.employeeCode || '').toLowerCase().includes(query) ||
        mr.specialty.toLowerCase().includes(query) ||
        mr.department.toLowerCase().includes(query);
      const taskHit = mr.tasks.some(
        t =>
          t.title.toLowerCase().includes(query) ||
          t.clientName.toLowerCase().includes(query) ||
          t.description.toLowerCase().includes(query)
      );
      const seoHit = Boolean(
        mr.seoEntry &&
          (mr.seoEntry.notes || '').toLowerCase().includes(query)
      );
      return memberHit || taskHit || seoHit;
    })
    .map(mr => {
      if (!query) return mr;
      const memberSelfMatch =
        mr.member.name.toLowerCase().includes(query) ||
        mr.specialty.toLowerCase().includes(query) ||
        mr.department.toLowerCase().includes(query);
      if (memberSelfMatch) return mr;
      const matchingTasks = mr.tasks.filter(
        t =>
          t.title.toLowerCase().includes(query) ||
          t.clientName.toLowerCase().includes(query) ||
          t.description.toLowerCase().includes(query)
      );
      return {
        ...mr,
        tasks: matchingTasks,
        stats: {
          ...mr.stats,
          totalTasks: matchingTasks.length,
          completed: matchingTasks.filter(t => t.status === 'completed').length,
          inProgress: matchingTasks.filter(
            t => t.status === 'in_progress' || t.status === 'review'
          ).length,
          pending: matchingTasks.filter(t => t.status === 'todo').length,
          loggedMinutes: matchingTasks.reduce((sum, t) => sum + t.loggedMinutes, 0)
        }
      };
    });

  const taskRows = filteredMemberReports.flatMap(mr => mr.tasks);
  const seoEntriesForDate = filteredMemberReports
    .map(mr => mr.seoEntry)
    .filter((e): e is SeoDailySheetEntry => Boolean(e));

  const presentCount = filteredMemberReports.filter(
    mr =>
      mr.attendance?.status === 'present' ||
      mr.attendance?.status === 'late'
  ).length;

  return {
    specialties,
    specialtyStats,
    memberReports: filteredMemberReports,
    taskRows,
    seoEntriesForDate,
    recentActiveDates: collectRecentTeamActiveDates(cleanTasks, seoDailyEntries, attendanceRecords),
    stats: {
      totalMembers: filteredMemberReports.length,
      activeMembers: filteredMemberReports.filter(mr => mr.stats.hasActivity).length,
      presentCount,
      totalTasks: taskRows.length,
      completed: taskRows.filter(t => t.status === 'completed').length,
      inProgress: taskRows.filter(
        t => t.status === 'in_progress' || t.status === 'review'
      ).length,
      pending: taskRows.filter(t => t.status === 'todo').length,
      totalMinutes: taskRows.reduce((sum, t) => sum + t.loggedMinutes, 0),
      seoSubmissions: seoEntriesForDate.filter(e => e.status !== 'draft').length
    }
  };
};

const addRtlSheet = (wb: XLSX.WorkBook, aoa: string[][], sheetName: string) => {
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  if (!ws['!views']) ws['!views'] = [];
  ws['!views'].push({ rightToLeft: true });
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
};

export const buildAllTeamDailyWorkbook = (
  date: string,
  report: AllTeamDailyReportResult,
  seoTemplateColumns: string[] = DEFAULT_SEO_DAILY_COLUMNS
): XLSX.WorkBook => {
  const wb = XLSX.utils.book_new();

  const summaryAoa: string[][] = [
    TEAM_DAILY_SUMMARY_COLUMNS,
    ...(report.memberReports.length > 0
      ? report.memberReports.map(mr => [
          mr.member.name,
          mr.member.employeeCode || '-',
          mr.specialty,
          mr.department,
          mr.attendanceLabel,
          mr.attendance?.checkInTime || '-',
          mr.attendance?.checkOutTime || '-',
          String(mr.stats.totalTasks),
          String(mr.stats.completed),
          String(mr.stats.inProgress),
          String(mr.stats.pending),
          String(mr.stats.loggedMinutes),
          (mr.stats.loggedMinutes / 60).toFixed(2),
          mr.seoStatusLabel,
          String(mr.seoRowsCount),
          mr.tasks[0]?.title || mr.seoEntry?.notes || '-'
        ])
      : [TEAM_DAILY_SUMMARY_COLUMNS.map(() => '')])
  ];
  addRtlSheet(wb, summaryAoa, 'ملخص التيم والتخصصات');

  const tasksAoa: string[][] = [
    TEAM_DAILY_TASKS_COLUMNS,
    ...(report.taskRows.length > 0
      ? report.taskRows.map(r => [
          r.memberName,
          r.employeeCode,
          r.specialty,
          r.department,
          r.assignmentType,
          r.title,
          r.clientName,
          r.category,
          r.priorityLabel,
          r.statusLabel,
          String(r.loggedMinutes),
          r.dueDate,
          r.externalUrl,
          r.description
        ])
      : [TEAM_DAILY_TASKS_COLUMNS.map(() => '')])
  ];
  addRtlSheet(wb, tasksAoa, 'شيت شغل التيم التفصيلي');

  const seoCols = seoTemplateColumns.length > 0 ? seoTemplateColumns : DEFAULT_SEO_DAILY_COLUMNS;
  const seoHeader = ['الموظف', 'التاريخ', 'الحالة', ...seoCols];
  const seoAoa: string[][] = [seoHeader];
  for (const entry of report.seoEntriesForDate) {
    const statusLabel =
      entry.status === 'reviewed'
        ? 'تمت المراجعة'
        : entry.status === 'submitted'
        ? 'تم التسليم'
        : 'مسودة';
    const rows = normalizeSheetRows(entry.rows || [], seoCols.length);
    if (rows.length === 0) {
      seoAoa.push([entry.employeeName, entry.date || date, statusLabel, ...seoCols.map(() => '')]);
    } else {
      for (const r of rows) {
        seoAoa.push([entry.employeeName, entry.date || date, statusLabel, ...r]);
      }
    }
  }
  if (seoAoa.length === 1) {
    seoAoa.push(seoHeader.map(() => ''));
  }
  addRtlSheet(wb, seoAoa, 'تقارير شيت السيو');

  return wb;
};

export const exportAllTeamDailyToExcel = (
  date: string,
  report: AllTeamDailyReportResult,
  brandName: string = 'سويفت مايند',
  seoTemplateColumns: string[] = DEFAULT_SEO_DAILY_COLUMNS
) => {
  const wb = buildAllTeamDailyWorkbook(date, report, seoTemplateColumns);
  XLSX.writeFile(wb, `${brandName}-تقرير-وشيت-التيم-اليومي-الشامل-${date}.xlsx`);
};

export const exportAllTeamDailySheetOnlyToExcel = (
  date: string,
  taskRows: TeamDailyTaskRow[],
  brandName: string = 'سويفت مايند'
) => {
  const wb = XLSX.utils.book_new();
  const tasksAoa: string[][] = [
    TEAM_DAILY_TASKS_COLUMNS,
    ...(taskRows.length > 0
      ? taskRows.map(r => [
          r.memberName,
          r.employeeCode,
          r.specialty,
          r.department,
          r.assignmentType,
          r.title,
          r.clientName,
          r.category,
          r.priorityLabel,
          r.statusLabel,
          String(r.loggedMinutes),
          r.dueDate,
          r.externalUrl,
          r.description
        ])
      : [TEAM_DAILY_TASKS_COLUMNS.map(() => '')])
  ];
  addRtlSheet(wb, tasksAoa, `شيت التيم ${date}`);
  XLSX.writeFile(wb, `${brandName}-شيت-شغل-التيم-${date}.xlsx`);
};

export const exportSingleMemberDailyToExcel = (
  date: string,
  memberReport: TeamMemberDailyReport,
  brandName: string = 'سويفت مايند'
) => {
  const wb = XLSX.utils.book_new();
  const aoa: string[][] = [
    TEAM_DAILY_TASKS_COLUMNS,
    ...(memberReport.tasks.length > 0
      ? memberReport.tasks.map(r => [
          r.memberName,
          r.employeeCode,
          r.specialty,
          r.department,
          r.assignmentType,
          r.title,
          r.clientName,
          r.category,
          r.priorityLabel,
          r.statusLabel,
          String(r.loggedMinutes),
          r.dueDate,
          r.externalUrl,
          r.description
        ])
      : [TEAM_DAILY_TASKS_COLUMNS.map(() => '')])
  ];
  addRtlSheet(wb, aoa, `تقرير ${memberReport.member.name}`);
  const safeName = (memberReport.member.name || 'member').replace(/\s+/g, '_');
  XLSX.writeFile(wb, `${brandName}-تقرير-${safeName}-${date}.xlsx`);
};
