import * as XLSX from 'xlsx';
import type { SeoDailySheetEntry, SeoExcelSheetTemplate, Task, TeamMember } from '../types/crm';
import {
  CANONICAL_CODE_OWNERS,
  getCanonicalUserId,
  isTaskAssignedToUserStrict,
  resolveMemberPrimaryCanonicalId
} from './userIdentity.ts';
import { extractClientFromTask, isDemoWorkItem } from './workQueueUtils.ts';

export const DEFAULT_SEO_DAILY_COLUMNS: string[] = [
  'اسم العميل / الموقع',
  'نوع المهمة (أون بيج / باك لينك / مقال / تقني)',
  'الرابط / الكلمات المفتاحية',
  'العدد / الكمية',
  'حالة التنفيذ',
  'ملاحظات اليوم'
];

export const createDefaultSeoExcelTemplate = (): SeoExcelSheetTemplate => ({
  id: 'seo-template-default',
  title: 'شيت التقرير اليومي لتيم السيو',
  columns: [...DEFAULT_SEO_DAILY_COLUMNS],
  sampleRows: [['', '', '', '', 'تم التنفيذ', '']],
  updatedAt: new Date().toISOString(),
  updatedBy: 'الإدارة'
});

export interface ParsedExcelSheetResult {
  sheetName: string;
  columns: string[];
  rows: string[][];
}

export const normalizeSheetRows = (rows: unknown[][], colCount: number): string[][] => {
  if (!Array.isArray(rows) || colCount <= 0) return [];
  const normalized: string[][] = [];
  for (const rawRow of rows) {
    if (!Array.isArray(rawRow)) continue;
    const cells: string[] = [];
    let hasValue = false;
    for (let c = 0; c < colCount; c++) {
      const cell = rawRow[c];
      const str = cell === null || cell === undefined ? '' : String(cell).trim();
      if (str !== '') hasValue = true;
      cells.push(str);
    }
    if (hasValue) {
      normalized.push(cells);
    }
  }
  return normalized;
};

export const parseExcelWorkbookBuffer = (
  buffer: ArrayBuffer | Uint8Array,
  _fileName?: string
): ParsedExcelSheetResult => {
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetNames = workbook.SheetNames || [];
  if (sheetNames.length === 0) {
    throw new Error('ملف الإكسيل لا يحتوي على أي أوراق عمل (Sheets)');
  }

  for (const name of sheetNames) {
    const sheet = workbook.Sheets[name];
    if (!sheet) continue;
    const rawGrid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
    // Find first non-empty row as header
    const headerRowIndex = rawGrid.findIndex(
      row => Array.isArray(row) && row.some(cell => String(cell ?? '').trim() !== '')
    );
    if (headerRowIndex < 0) continue;

    const rawHeader = rawGrid[headerRowIndex] || [];
    // Trim trailing empty columns
    let lastNonEmptyCol = -1;
    for (let i = 0; i < rawHeader.length; i++) {
      if (String(rawHeader[i] ?? '').trim() !== '') {
        lastNonEmptyCol = i;
      }
    }
    // Check body rows in case header row is shorter than data columns
    const bodyRaw = rawGrid.slice(headerRowIndex + 1);
    for (const r of bodyRaw) {
      if (!Array.isArray(r)) continue;
      for (let i = 0; i < r.length; i++) {
        if (String(r[i] ?? '').trim() !== '' && i > lastNonEmptyCol) {
          lastNonEmptyCol = i;
        }
      }
    }

    if (lastNonEmptyCol < 0) continue;

    const columns: string[] = [];
    for (let i = 0; i <= lastNonEmptyCol; i++) {
      const val = String(rawHeader[i] ?? '').trim();
      columns.push(val || `عمود ${i + 1}`);
    }

    const rows = normalizeSheetRows(bodyRaw, columns.length);
    return {
      sheetName: name,
      columns,
      rows
    };
  }

  throw new Error('شيت الإكسيل فارغ ولا يحتوي على أعمدة أو بيانات');
};

export const isUserInSeoTeam = (
  user: Partial<TeamMember> | null | undefined,
  seoTeamMemberIds: string[]
): boolean => {
  if (!user || !Array.isArray(seoTeamMemberIds) || seoTeamMemberIds.length === 0) {
    return false;
  }

  const uid = (user.id || '').trim().toLowerCase();
  const uname = (user.username || '').trim().toLowerCase();
  const primaryCanon = resolveMemberPrimaryCanonicalId(user);

  for (const selectedId of seoTeamMemberIds) {
    const cleanSel = (selectedId || '').trim().toLowerCase();
    if (!cleanSel) continue;

    if (uid && cleanSel === uid) return true;
    if (uname && cleanSel === uname) return true;
    if (primaryCanon && cleanSel === primaryCanon) return true;

    // Only match by canonical owner if member actually owns that canonical ID
    const owner = CANONICAL_CODE_OWNERS[cleanSel.toUpperCase()];
    if (owner && owner === primaryCanon) return true;
  }

  return false;
};

export const SEO_LEADER_CANONICAL_ID = 'user-yomna';

export type SeoViewRole = 'admin' | 'seo_leader' | 'seo_member' | 'none';

export interface SeoRolePermissions {
  canAccessModule: boolean;
  canViewConsolidatedTeamSheet: boolean;
  canViewTeamSystemTasks: boolean;
  canExportConsolidatedTeam: boolean;
  canManageTeamAndTemplate: boolean;
  canReviewEntries: boolean;
  canEditOwnDailySheet: boolean;
}

export const isSeoTeamLeader = (
  user: Partial<TeamMember> | null | undefined,
  seoLeaderIds: string[] = [SEO_LEADER_CANONICAL_ID]
): boolean => {
  if (!user || !Array.isArray(seoLeaderIds) || seoLeaderIds.length === 0) {
    return false;
  }

  const uid = (user.id || '').trim().toLowerCase();
  const uname = (user.username || '').trim().toLowerCase();
  const primaryCanon = resolveMemberPrimaryCanonicalId(user);

  for (const leaderId of seoLeaderIds) {
    const cleanLeader = (leaderId || '').trim().toLowerCase();
    if (!cleanLeader) continue;

    if (uid && cleanLeader === uid) return true;
    if (uname && cleanLeader === uname) return true;
    if (primaryCanon && cleanLeader === primaryCanon) return true;

    const owner = CANONICAL_CODE_OWNERS[cleanLeader.toUpperCase()];
    if (owner && owner === primaryCanon) return true;
  }

  return false;
};

export const resolveSeoViewRole = (
  user: Partial<TeamMember> | null | undefined,
  isManager: boolean,
  seoTeamMemberIds: string[],
  seoLeaderIds: string[] = [SEO_LEADER_CANONICAL_ID]
): SeoViewRole => {
  if (isManager) return 'admin';
  if (!user) return 'none';
  if (!isUserInSeoTeam(user, seoTeamMemberIds)) return 'none';
  if (isSeoTeamLeader(user, seoLeaderIds)) return 'seo_leader';
  return 'seo_member';
};

export const getSeoRolePermissions = (role: SeoViewRole): SeoRolePermissions => {
  switch (role) {
    case 'admin':
      return {
        canAccessModule: true,
        canViewConsolidatedTeamSheet: true,
        canViewTeamSystemTasks: true,
        canExportConsolidatedTeam: true,
        canManageTeamAndTemplate: true,
        canReviewEntries: true,
        canEditOwnDailySheet: true
      };
    case 'seo_leader':
      return {
        canAccessModule: true,
        canViewConsolidatedTeamSheet: true,
        canViewTeamSystemTasks: true,
        canExportConsolidatedTeam: true,
        canManageTeamAndTemplate: false,
        canReviewEntries: false,
        canEditOwnDailySheet: true
      };
    case 'seo_member':
      return {
        canAccessModule: true,
        canViewConsolidatedTeamSheet: false,
        canViewTeamSystemTasks: false,
        canExportConsolidatedTeam: false,
        canManageTeamAndTemplate: false,
        canReviewEntries: false,
        canEditOwnDailySheet: true
      };
    case 'none':
    default:
      return {
        canAccessModule: false,
        canViewConsolidatedTeamSheet: false,
        canViewTeamSystemTasks: false,
        canExportConsolidatedTeam: false,
        canManageTeamAndTemplate: false,
        canReviewEntries: false,
        canEditOwnDailySheet: false
      };
  }
};

export interface ConsolidatedDailyTableRow {
  rowKey: string;
  memberId: string;
  memberName: string;
  employeeCode: string;
  date: string;
  status: 'reviewed' | 'submitted' | 'draft' | 'missing';
  statusLabel: string;
  cells: string[];
}

export const buildConsolidatedDailyRows = (
  date: string,
  items: Array<{ member: TeamMember; entry?: SeoDailySheetEntry }>,
  activeColumns: string[]
): ConsolidatedDailyTableRow[] => {
  const cols = activeColumns && activeColumns.length > 0 ? activeColumns : DEFAULT_SEO_DAILY_COLUMNS;
  const rows: ConsolidatedDailyTableRow[] = [];

  for (const { member, entry } of items || []) {
    const status: ConsolidatedDailyTableRow['status'] = entry?.status || 'missing';
    const statusLabel =
      status === 'reviewed'
        ? 'تمت المراجعة'
        : status === 'submitted'
        ? 'تم التسليم'
        : status === 'draft'
        ? 'مسودة'
        : 'لم يُسلم';

    const entryCols = entry?.columns && entry.columns.length > 0 ? entry.columns : cols;
    const normalized = normalizeSheetRows(entry?.rows || [], Math.max(cols.length, entryCols.length));

    if (normalized.length === 0) {
      rows.push({
        rowKey: `${member.id}__empty`,
        memberId: member.id,
        memberName: member.name,
        employeeCode: member.employeeCode || '-',
        date: entry?.date || date,
        status,
        statusLabel,
        cells: cols.map(() => '-')
      });
    } else {
      normalized.forEach((r, idx) => {
        rows.push({
          rowKey: `${member.id}__${idx}`,
          memberId: member.id,
          memberName: member.name,
          employeeCode: member.employeeCode || '-',
          date: entry?.date || date,
          status,
          statusLabel,
          cells: cols.map((_, cIdx) => r[cIdx] || '-')
        });
      });
    }
  }

  return rows;
};

export const buildSeoDailyEntryWorkbook = (
  entry: Pick<SeoDailySheetEntry, 'date' | 'employeeName' | 'columns' | 'rows' | 'notes'>,
  _brandName: string = 'سويفت مايند'
): XLSX.WorkBook => {
  const cols = entry.columns && entry.columns.length > 0 ? entry.columns : DEFAULT_SEO_DAILY_COLUMNS;
  const rows = normalizeSheetRows(entry.rows || [], cols.length);
  const aoa: string[][] = [cols, ...(rows.length > 0 ? rows : [cols.map(() => '')])];

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  if (!ws['!views']) ws['!views'] = [];
  ws['!views'].push({ rightToLeft: true });

  const wb = XLSX.utils.book_new();
  const safeSheetName = `تقرير ${entry.employeeName}`.slice(0, 30);
  XLSX.utils.book_append_sheet(wb, ws, safeSheetName || 'تقرير السيو');
  return wb;
};

export const buildConsolidatedSeoDayWorkbook = (
  date: string,
  entries: SeoDailySheetEntry[],
  templateColumns: string[]
): XLSX.WorkBook => {
  const cols = templateColumns && templateColumns.length > 0 ? templateColumns : DEFAULT_SEO_DAILY_COLUMNS;
  const header = ['الموظف', 'التاريخ', 'الحالة', ...cols];
  const aoa: string[][] = [header];

  for (const entry of entries) {
    const statusLabel =
      entry.status === 'reviewed'
        ? 'تمت المراجعة'
        : entry.status === 'submitted'
        ? 'تم التسليم'
        : 'مسودة';
    const entryRows = normalizeSheetRows(entry.rows || [], cols.length);
    if (entryRows.length === 0) {
      aoa.push([entry.employeeName, entry.date || date, statusLabel, ...cols.map(() => '')]);
    } else {
      for (const r of entryRows) {
        aoa.push([entry.employeeName, entry.date || date, statusLabel, ...r]);
      }
    }
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  if (!ws['!views']) ws['!views'] = [];
  ws['!views'].push({ rightToLeft: true });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, `تقرير تيم السيو ${date}`.slice(0, 31));
  return wb;
};

export const exportSeoDailyEntryToExcel = (
  entry: SeoDailySheetEntry,
  brandName: string = 'سويفت مايند'
) => {
  const wb = buildSeoDailyEntryWorkbook(entry, brandName);
  const safeName = (entry.employeeName || 'seo').replace(/\s+/g, '_');
  XLSX.writeFile(wb, `${brandName}-تقرير-سيو-${safeName}-${entry.date}.xlsx`);
};

export const exportConsolidatedSeoDayToExcel = (
  date: string,
  entries: SeoDailySheetEntry[],
  templateColumns: string[],
  brandName: string = 'سويفت مايند'
) => {
  const wb = buildConsolidatedSeoDayWorkbook(date, entries, templateColumns);
  XLSX.writeFile(wb, `${brandName}-التقرير-اليومي-تيم-السيو-${date}.xlsx`);
};

export const exportSeoTemplateToExcel = (
  template: SeoExcelSheetTemplate,
  brandName: string = 'سويفت مايند'
) => {
  const cols = template.columns && template.columns.length > 0 ? template.columns : DEFAULT_SEO_DAILY_COLUMNS;
  const rows = normalizeSheetRows(template.sampleRows || [], cols.length);
  const aoa = [cols, ...(rows.length > 0 ? rows : [cols.map(() => '')])];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  if (!ws['!views']) ws['!views'] = [];
  ws['!views'].push({ rightToLeft: true });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'نموذج التقرير اليومي للسيو');
  XLSX.writeFile(wb, template.fileName || `${brandName}-نموذج-شيت-تيم-السيو.xlsx`);
};

export const SEO_SYSTEM_TASKS_COLUMNS: string[] = [
  'الموظف',
  'كود الموظف',
  'عنوان التاسك / المهمة',
  'العميل / المشروع',
  'القسم / التصنيف',
  'الأولوية',
  'الحالة',
  'الوقت المسجل (دقيقة)',
  'تاريخ الاستحقاق',
  'رابط / مرجع',
  'ملاحظات / تفاصيل التاسك'
];

export interface SeoDailySystemTaskRow {
  taskId: string;
  memberId: string;
  memberName: string;
  employeeCode: string;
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

export interface SeoDailySystemTasksSummary {
  rows: SeoDailySystemTaskRow[];
  aoaRows: string[][];
  stats: {
    total: number;
    completed: number;
    inProgress: number;
    pending: number;
    totalMinutes: number;
  };
}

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
      return 'قائمة الانتظار / معلق ⏸';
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

const computeTaskMinutesForDate = (task: Task, date: string): number => {
  const logs = Array.isArray(task.timeLogs) ? task.timeLogs : [];
  const dayLogs = logs.filter(l => doesLogMatchDate(l, date));
  if (dayLogs.length > 0) {
    return dayLogs.reduce((sum, l) => sum + (Number(l.durationMinutes) || 0), 0);
  }
  return Math.max(0, Math.round(Number(task.totalLoggedMinutes) || 0));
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

const extractFirstUrlFromTask = (task: Task): string => {
  const descMatch = String(task.description || '').match(/https?:\/\/[^\s)]+/i);
  if (descMatch?.[0]) return descMatch[0];
  const titleMatch = String(task.title || '').match(/https?:\/\/[^\s)]+/i);
  if (titleMatch?.[0]) return titleMatch[0];
  return '-';
};

export const buildSeoDailySystemTaskRows = (
  tasks: Task[],
  seoMembers: TeamMember[],
  selectedDate: string,
  mode: 'day_activity' | 'all_active' = 'day_activity'
): SeoDailySystemTasksSummary => {
  const cleanTasks = (tasks || []).filter(
    t => t && !t.isPrivate && !isDemoWorkItem(t.id, t.title, t.clientName || t.relatedTo?.name || '')
  );
  const rows: SeoDailySystemTaskRow[] = [];
  const seenPairs = new Set<string>();

  for (const member of seoMembers || []) {
    for (const task of cleanTasks) {
      const belongsToMember =
        isTaskAssignedToUserStrict(task, member) || isMemberMentionedInTask(task, member);
      if (!belongsToMember) continue;
      if (mode === 'day_activity' && !doesTaskTouchDate(task, selectedDate)) continue;

      const pairKey = `${member.id}__${task.id}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);

      const clientName = (extractClientFromTask(task) || '-').trim() || '-';
      const loggedMinutes = computeTaskMinutesForDate(task, selectedDate);
      const cleanDesc = String(task.description || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 180);

      rows.push({
        taskId: task.id,
        memberId: member.id,
        memberName: member.name,
        employeeCode: member.employeeCode || '-',
        title: task.title || '-',
        clientName,
        category: task.category || 'تسويق',
        priorityLabel: mapTaskPriorityLabel(task.priority),
        status: task.status,
        statusLabel: mapTaskStatusLabel(task.status),
        loggedMinutes,
        dueDate: task.dueDate || '-',
        externalUrl: extractFirstUrlFromTask(task),
        description: cleanDesc || '-'
      });
    }
  }

  const aoaRows = rows.map(r => [
    r.memberName,
    r.employeeCode,
    r.title,
    r.clientName,
    r.category,
    r.priorityLabel,
    r.statusLabel,
    String(r.loggedMinutes),
    r.dueDate,
    r.externalUrl,
    r.description
  ]);

  const completed = rows.filter(r => r.status === 'completed').length;
  const inProgress = rows.filter(r => r.status === 'in_progress' || r.status === 'review').length;
  const pending = rows.filter(r => r.status === 'todo').length;
  const totalMinutes = rows.reduce((sum, r) => sum + r.loggedMinutes, 0);

  return {
    rows,
    aoaRows,
    stats: {
      total: rows.length,
      completed,
      inProgress,
      pending,
      totalMinutes
    }
  };
};

export const mapSystemTasksToTemplateRows = (
  systemRows: SeoDailySystemTaskRow[],
  templateColumns: string[]
): string[][] => {
  const cols = templateColumns && templateColumns.length > 0 ? templateColumns : DEFAULT_SEO_DAILY_COLUMNS;
  return systemRows.map(item =>
    cols.map((col, idx) => {
      const h = col.trim().toLowerCase();
      if (h.includes('عميل') || h.includes('موقع') || h.includes('شركة') || h.includes('مشروع')) {
        return item.clientName !== '-' ? item.clientName : item.title;
      }
      if (h.includes('موظف') || h.includes('مسؤول')) {
        return item.memberName;
      }
      if (h.includes('مهمة') || h.includes('تاسك') || h.includes('نوع') || h.includes('عمل') || h.includes('عنوان')) {
        return item.title;
      }
      if (h.includes('رابط') || h.includes('كلمة') || h.includes('مقال') || h.includes('صفحة') || h.includes('لينك')) {
        return item.externalUrl !== '-' ? item.externalUrl : item.title;
      }
      if (h.includes('عدد') || h.includes('كمية') || h.includes('وقت') || h.includes('دقيقة')) {
        return String(item.loggedMinutes > 0 ? `${item.loggedMinutes} د` : 1);
      }
      if (h.includes('حالة') || h.includes('تنفيذ') || h.includes('وضع')) {
        return item.statusLabel;
      }
      if (h.includes('تاريخ') || h.includes('استحقاق') || h.includes('موعد')) {
        return item.dueDate;
      }
      if (h.includes('ملاحظ') || h.includes('تفاصيل') || h.includes('وصف')) {
        return item.description !== '-' ? item.description : item.title;
      }
      // Fallback positional mapping
      if (idx === 0) return item.clientName !== '-' ? item.clientName : item.title;
      if (idx === 1) return item.title;
      if (idx === 2) return item.externalUrl !== '-' ? item.externalUrl : '';
      if (idx === cols.length - 1) return item.description !== '-' ? item.description : '';
      return '';
    })
  );
};

export const buildSeoSystemTasksWorkbook = (
  date: string,
  systemRows: SeoDailySystemTaskRow[]
): XLSX.WorkBook => {
  const aoa: string[][] = [
    SEO_SYSTEM_TASKS_COLUMNS,
    ...(systemRows.length > 0
      ? systemRows.map(r => [
          r.memberName,
          r.employeeCode,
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
      : [SEO_SYSTEM_TASKS_COLUMNS.map(() => '')])
  ];

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  if (!ws['!views']) ws['!views'] = [];
  ws['!views'].push({ rightToLeft: true });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, `تاسكات السيو ${date}`.slice(0, 31));
  return wb;
};

export const exportSeoSystemTasksToExcel = (
  date: string,
  systemRows: SeoDailySystemTaskRow[],
  brandName: string = 'سويفت مايند'
) => {
  const wb = buildSeoSystemTasksWorkbook(date, systemRows);
  XLSX.writeFile(wb, `${brandName}-تجميع-تاسكات-السيو-من-السيستم-${date}.xlsx`);
};

export const buildFullSeoDualWorkbook = (
  date: string,
  entries: SeoDailySheetEntry[],
  templateColumns: string[],
  systemRows: SeoDailySystemTaskRow[]
): XLSX.WorkBook => {
  const sheet1Wb = buildConsolidatedSeoDayWorkbook(date, entries, templateColumns);
  const sheet2Wb = buildSeoSystemTasksWorkbook(date, systemRows);

  const wb = XLSX.utils.book_new();
  const s1Name = sheet1Wb.SheetNames[0];
  const s2Name = sheet2Wb.SheetNames[0];
  XLSX.utils.book_append_sheet(wb, sheet1Wb.Sheets[s1Name], 'الشيت المعتمد وتقارير السيو');
  XLSX.utils.book_append_sheet(wb, sheet2Wb.Sheets[s2Name], 'تجميع التاسكات اليومية');
  return wb;
};

export const exportFullSeoDualWorkbook = (
  date: string,
  entries: SeoDailySheetEntry[],
  templateColumns: string[],
  systemRows: SeoDailySystemTaskRow[],
  brandName: string = 'سويفت مايند'
) => {
  const wb = buildFullSeoDualWorkbook(date, entries, templateColumns, systemRows);
  XLSX.writeFile(wb, `${brandName}-شيتات-تيم-السيو-الشاملة-${date}.xlsx`);
};
