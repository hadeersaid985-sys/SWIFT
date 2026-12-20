import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import type { SeoDailySheetEntry, Task, TeamMember } from '../types/crm';
import {
  DEFAULT_SEO_DAILY_COLUMNS,
  parseExcelWorkbookBuffer,
  buildSeoDailyEntryWorkbook,
  buildConsolidatedSeoDayWorkbook,
  isUserInSeoTeam,
  buildSeoDailySystemTaskRows,
  mapSystemTasksToTemplateRows,
  buildSeoSystemTasksWorkbook,
  buildFullSeoDualWorkbook,
  isSeoTeamLeader,
  resolveSeoViewRole,
  getSeoRolePermissions,
  buildConsolidatedDailyRows
} from './seoExcelUtils';

test('parseExcelWorkbookBuffer parses .xlsx header columns and data rows accurately', () => {
  const aoa = [
    ['اسم العميل', 'الرابط', 'عدد الباك لينك', 'ملاحظات'],
    ['شركة النور', 'https://alnoor.com', '15', 'تم التنفيذ بالكامل'],
    ['متجر الأفق', 'https://alofoq.com', '10', 'قيد المراجعة']
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'SEO Daily');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  const parsed = parseExcelWorkbookBuffer(buf, 'seo-report.xlsx');
  assert.equal(parsed.sheetName, 'SEO Daily');
  assert.deepEqual(parsed.columns, ['اسم العميل', 'الرابط', 'عدد الباك لينك', 'ملاحظات']);
  assert.equal(parsed.rows.length, 2);
  assert.deepEqual(parsed.rows[0], ['شركة النور', 'https://alnoor.com', '15', 'تم التنفيذ بالكامل']);
});

test('buildSeoDailyEntryWorkbook and buildConsolidatedSeoDayWorkbook round-trip cleanly via XLSX', () => {
  const entry: SeoDailySheetEntry = {
    id: '2026-12-16__user-1797259121122',
    date: '2026-12-16',
    employeeId: 'user-1797259121122',
    employeeName: 'abdullatif',
    columns: ['اسم العميل', 'المهمة', 'الرابط'],
    rows: [['شركة الخليج', 'بناء روابط', 'https://khaleej.example']],
    status: 'submitted',
    updatedAt: '2026-12-16T10:00:00Z'
  };

  const singleWb = buildSeoDailyEntryWorkbook(entry);
  const singleBuf = XLSX.write(singleWb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const parsedSingle = parseExcelWorkbookBuffer(singleBuf);
  assert.deepEqual(parsedSingle.columns, ['اسم العميل', 'المهمة', 'الرابط']);
  assert.deepEqual(parsedSingle.rows, [['شركة الخليج', 'بناء روابط', 'https://khaleej.example']]);

  const consolidatedWb = buildConsolidatedSeoDayWorkbook('2026-12-16', [entry], DEFAULT_SEO_DAILY_COLUMNS);
  const consBuf = XLSX.write(consolidatedWb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const parsedCons = parseExcelWorkbookBuffer(consBuf);
  assert.equal(parsedCons.columns[0], 'الموظف');
  assert.equal(parsedCons.rows[0][0], 'abdullatif');
  assert.equal(parsedCons.rows[0][2], 'تم التسليم');
});

test('isUserInSeoTeam strictly isolates members selected by admin even with stale codes', () => {
  const abdullatif = {
    id: 'user-1797259121122',
    name: 'abdullatif',
    username: 'abdullatif',
    employeeCode: 'SM-110'
  } as TeamMember;

  const amira = {
    id: 'user-amira',
    name: 'Amira',
    username: 'Amira2',
    employeeCode: 'SM-110'
  } as TeamMember;

  assert.equal(isUserInSeoTeam(abdullatif, ['user-1797259121122', 'user-eman']), true);
  assert.equal(isUserInSeoTeam(amira, ['user-1797259121122', 'user-eman']), false);
  assert.equal(isUserInSeoTeam(abdullatif, ['user-amira']), false);
});

test('buildSeoDailySystemTaskRows aggregates SEO members system tasks strictly and computes minutes/stats', () => {
  const abdullatif = {
    id: 'user-1797259121122',
    name: 'abdullatif',
    username: 'abdullatif',
    employeeCode: 'SM-112'
  } as TeamMember;

  const amira = {
    id: 'user-amira',
    name: 'Amira',
    username: 'Amira2',
    employeeCode: 'SM-110'
  } as TeamMember;

  const tasks: Task[] = [
    {
      id: 'task-seo-1',
      title: 'تحسين مقالات السيو لمتجر النور',
      description: 'مراجعة الكلمات المفتاحية والروابط الداخلية https://alnoor.example/blog',
      clientName: 'متجر النور',
      category: 'تسويق',
      priority: 'high',
      status: 'completed',
      assignedToId: 'user-1797259121122',
      dueDate: '2026-12-17',
      createdAt: '2026-12-17T08:00:00Z',
      subtasks: [],
      timeLogs: [
        {
          id: 'log-1',
          memberId: 'user-1797259121122',
          memberName: 'abdullatif',
          startDate: '2026-12-17',
          startTime: '09:00',
          endDate: '2026-12-17',
          endTime: '09:45',
          durationMinutes: 45,
          note: 'On-page',
          createdAt: '2026-12-17T09:00:00Z'
        },
        {
          id: 'log-2',
          memberId: 'user-1797259121122',
          memberName: 'abdullatif',
          startDate: '2026-12-16',
          startTime: '09:00',
          endDate: '2026-12-16',
          endTime: '09:30',
          durationMinutes: 30,
          note: 'Prev day',
          createdAt: '2026-12-16T09:00:00Z'
        }
      ],
      totalLoggedMinutes: 75
    },
    {
      id: 'task-seo-2',
      title: 'بناء باك لينك لموقع الرواد',
      description: 'خطة أسبوعية',
      clientName: 'الرواد',
      category: 'تسويق',
      priority: 'medium',
      status: 'in_progress',
      assignedToId: 'user-1797259121122',
      dueDate: '2026-12-25',
      createdAt: '2026-12-10T08:00:00Z',
      subtasks: [],
      timeLogs: [],
      totalLoggedMinutes: 20
    },
    {
      id: 'task-amira-1',
      title: 'تصميم ريلز أميرة',
      description: 'تصميم ريلز',
      category: 'تسويق',
      priority: 'medium',
      status: 'completed',
      assignedToId: 'user-amira',
      dueDate: '2026-12-17',
      createdAt: '2026-12-17T08:00:00Z',
      subtasks: [],
      timeLogs: []
    },
    {
      id: 'task-private',
      title: 'مهمة خاصة',
      description: 'مهمة خاصة',
      category: 'إداري',
      priority: 'low',
      isPrivate: true,
      status: 'completed',
      assignedToId: 'user-1797259121122',
      dueDate: '2026-12-17',
      createdAt: '2026-12-17T08:00:00Z',
      subtasks: [],
      timeLogs: []
    },
    {
      id: 'demo-task-1',
      title: 'تسليم تقرير الحملة',
      description: 'نموذج تجريبي',
      category: 'تسويق',
      priority: 'low',
      status: 'completed',
      assignedToId: 'user-1797259121122',
      dueDate: '2026-12-17',
      createdAt: '2026-12-17T08:00:00Z',
      subtasks: [],
      timeLogs: []
    }
  ];

  // Day activity mode: only task-seo-1 touches 2026-12-17
  const daySummary = buildSeoDailySystemTaskRows(tasks, [abdullatif], '2026-12-17', 'day_activity');
  assert.equal(daySummary.rows.length, 1);
  assert.equal(daySummary.rows[0].taskId, 'task-seo-1');
  assert.equal(daySummary.rows[0].loggedMinutes, 45);
  assert.equal(daySummary.rows[0].statusLabel, 'مكتمل ✅');
  assert.equal(daySummary.stats.completed, 1);
  assert.equal(daySummary.stats.totalMinutes, 45);

  // All active mode: both task-seo-1 and task-seo-2 (never amira, private, or demo)
  const allSummary = buildSeoDailySystemTaskRows(tasks, [abdullatif], '2026-12-17', 'all_active');
  assert.equal(allSummary.rows.length, 2);
  assert.equal(allSummary.stats.total, 2);
  assert.equal(allSummary.stats.completed, 1);
  assert.equal(allSummary.stats.inProgress, 1);
  assert.equal(allSummary.stats.totalMinutes, 65);

  // Ensure Amira's task never leaks into abdullatif even with shared SM-110 code
  assert.equal(allSummary.rows.some(r => r.taskId === 'task-amira-1'), false);
  void amira;

  // Template row mapping
  const mappedRows = mapSystemTasksToTemplateRows(daySummary.rows, DEFAULT_SEO_DAILY_COLUMNS);
  assert.equal(mappedRows.length, 1);
  assert.equal(mappedRows[0][0], 'متجر النور');
  assert.equal(mappedRows[0][1], 'تحسين مقالات السيو لمتجر النور');
  assert.equal(mappedRows[0][2], 'https://alnoor.example/blog');
  assert.equal(mappedRows[0][3], '45 د');
  assert.equal(mappedRows[0][4], 'مكتمل ✅');
});

test('buildSeoSystemTasksWorkbook and buildFullSeoDualWorkbook generate valid multi-sheet Excel workbooks', () => {
  const entry: SeoDailySheetEntry = {
    id: '2026-12-17__user-1797259121122',
    date: '2026-12-17',
    employeeId: 'user-1797259121122',
    employeeName: 'abdullatif',
    columns: ['اسم العميل', 'المهمة', 'الحالة'],
    rows: [['متجر النور', 'تحسين مقالات', 'مكتمل']],
    status: 'submitted',
    updatedAt: '2026-12-17T10:00:00Z'
  };

  const systemRows = [
    {
      taskId: 'task-1',
      memberId: 'user-1797259121122',
      memberName: 'abdullatif',
      employeeCode: 'SM-112',
      title: 'تحسين سيو',
      clientName: 'متجر النور',
      category: 'SEO',
      priorityLabel: 'عالية',
      status: 'completed' as const,
      statusLabel: 'مكتمل ✅',
      loggedMinutes: 40,
      dueDate: '2026-12-17',
      externalUrl: 'https://alnoor.example',
      description: 'تفاصيل التاسك'
    }
  ];

  const sysWb = buildSeoSystemTasksWorkbook('2026-12-17', systemRows);
  const sysBuf = XLSX.write(sysWb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const parsedSys = parseExcelWorkbookBuffer(sysBuf);
  assert.equal(parsedSys.columns[0], 'الموظف');
  assert.equal(parsedSys.rows[0][2], 'تحسين سيو');

  const dualWb = buildFullSeoDualWorkbook('2026-12-17', [entry], ['اسم العميل', 'المهمة', 'الحالة'], systemRows);
  assert.deepEqual(dualWb.SheetNames, ['الشيت المعتمد وتقارير السيو', 'تجميع التاسكات اليومية']);
  const dualBuf = XLSX.write(dualWb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const readBack = XLSX.read(dualBuf, { type: 'array' });
  assert.deepEqual(readBack.SheetNames, ['الشيت المعتمد وتقارير السيو', 'تجميع التاسكات اليومية']);
});

test('SEO leader role strictly grants consolidated team view to Yomna and restricts Eman/Abdullatif to personal sheet only', () => {
  const seoIds = ['user-eman', 'user-yomna', 'user-1797259121122'];

  const yomna = {
    id: 'user-yomna',
    name: 'Yomna',
    username: 'Yomna',
    employeeCode: 'SM-107',
    role: 'SEO',
    accessLevel: 'member'
  } as TeamMember;

  const eman = {
    id: 'user-eman',
    name: 'Eman Ashraf',
    username: 'Eman',
    employeeCode: 'SM-104',
    role: 'SEO',
    accessLevel: 'member'
  } as TeamMember;

  const abdullatif = {
    id: 'user-1797259121122',
    name: 'abdullatif',
    username: 'abdullatif',
    employeeCode: 'SM-112',
    role: 'SEO',
    accessLevel: 'member'
  } as TeamMember;

  const admin = {
    id: 'user-1',
    name: 'هدير سعيد',
    username: 'hadeer.admin',
    accessLevel: 'admin'
  } as TeamMember;

  const fakeStaleCodeUser = {
    id: 'user-other',
    name: 'Other User',
    username: 'other',
    employeeCode: 'SM-107',
    accessLevel: 'member'
  } as TeamMember;

  assert.equal(isSeoTeamLeader(yomna), true);
  assert.equal(isSeoTeamLeader(eman), false);
  assert.equal(isSeoTeamLeader(abdullatif), false);
  assert.equal(isSeoTeamLeader(fakeStaleCodeUser), false);

  assert.equal(resolveSeoViewRole(admin, true, seoIds), 'admin');
  assert.equal(resolveSeoViewRole(yomna, false, seoIds), 'seo_leader');
  assert.equal(resolveSeoViewRole(eman, false, seoIds), 'seo_member');
  assert.equal(resolveSeoViewRole(abdullatif, false, seoIds), 'seo_member');
  assert.equal(resolveSeoViewRole(yomna, false, ['user-eman']), 'none');
  assert.equal(resolveSeoViewRole(fakeStaleCodeUser, false, seoIds), 'none');

  const leaderPerms = getSeoRolePermissions('seo_leader');
  assert.equal(leaderPerms.canAccessModule, true);
  assert.equal(leaderPerms.canViewConsolidatedTeamSheet, true);
  assert.equal(leaderPerms.canViewTeamSystemTasks, true);
  assert.equal(leaderPerms.canExportConsolidatedTeam, true);
  assert.equal(leaderPerms.canEditOwnDailySheet, true);
  assert.equal(leaderPerms.canManageTeamAndTemplate, false);
  assert.equal(leaderPerms.canReviewEntries, false);

  const memberPerms = getSeoRolePermissions('seo_member');
  assert.equal(memberPerms.canAccessModule, true);
  assert.equal(memberPerms.canViewConsolidatedTeamSheet, false);
  assert.equal(memberPerms.canViewTeamSystemTasks, false);
  assert.equal(memberPerms.canExportConsolidatedTeam, false);
  assert.equal(memberPerms.canManageTeamAndTemplate, false);
  assert.equal(memberPerms.canReviewEntries, false);
  assert.equal(memberPerms.canEditOwnDailySheet, true);
});

test('buildConsolidatedDailyRows combines all SEO team member entries cleanly including missing rows', () => {
  const eman = { id: 'user-eman', name: 'Eman Ashraf', employeeCode: 'SM-104' } as TeamMember;
  const yomna = { id: 'user-yomna', name: 'Yomna', employeeCode: 'SM-107' } as TeamMember;
  const abdullatif = { id: 'user-1797259121122', name: 'abdullatif', employeeCode: 'SM-112' } as TeamMember;

  const entries = [
    {
      member: eman,
      entry: {
        id: '2026-12-17__user-eman',
        date: '2026-12-17',
        employeeId: 'user-eman',
        employeeName: 'Eman Ashraf',
        columns: ['العميل', 'المهمة'],
        rows: [
          ['سويفت', 'تحديث مقالات'],
          ['الدرب', 'باك لينك']
        ],
        status: 'submitted' as const,
        updatedAt: '2026-12-17T16:00:00Z'
      }
    },
    { member: yomna },
    {
      member: abdullatif,
      entry: {
        id: '2026-12-17__user-1797259121122',
        date: '2026-12-17',
        employeeId: 'user-1797259121122',
        employeeName: 'abdullatif',
        columns: ['العميل', 'المهمة'],
        rows: [['المتميزون', 'سكيما']],
        status: 'reviewed' as const,
        updatedAt: '2026-12-17T17:00:00Z'
      }
    }
  ];

  const rows = buildConsolidatedDailyRows('2026-12-17', entries, ['العميل', 'المهمة']);
  assert.equal(rows.length, 4);
  assert.equal(rows[0].memberName, 'Eman Ashraf');
  assert.equal(rows[0].statusLabel, 'تم التسليم');
  assert.deepEqual(rows[0].cells, ['سويفت', 'تحديث مقالات']);
  assert.equal(rows[1].memberName, 'Eman Ashraf');
  assert.deepEqual(rows[1].cells, ['الدرب', 'باك لينك']);
  assert.equal(rows[2].memberName, 'Yomna');
  assert.equal(rows[2].status, 'missing');
  assert.equal(rows[2].statusLabel, 'لم يُسلم');
  assert.deepEqual(rows[2].cells, ['-', '-']);
  assert.equal(rows[3].memberName, 'abdullatif');
  assert.equal(rows[3].statusLabel, 'تمت المراجعة');
  assert.deepEqual(rows[3].cells, ['المتميزون', 'سكيما']);
});
