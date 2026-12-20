import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import type { AttendanceRecord, SeoDailySheetEntry, Task, TeamMember } from '../types/crm';
import {
  isTeamDailyReportAllowed,
  getMemberSpecialty,
  buildAllTeamDailyReport,
  buildAllTeamDailyWorkbook
} from './teamDailyReportUtils';

const sampleTeam: TeamMember[] = [
  {
    id: 'user-1',
    name: 'هدير سعيد',
    username: 'hadeer.admin',
    role: 'مدير عام النظام والعمليات',
    department: 'الإدارة المالية',
    accessLevel: 'admin',
    employeeCode: 'SM-101',
    email: 'admin@swiftmynd.com',
    avatar: '',
    phone: '',
    password: '',
    isAccountActive: true,
    status: 'online',
    joinedDate: '2025-01-01'
  },
  {
    id: 'user-eman',
    name: 'Eman Ashraf',
    username: 'Eman',
    role: 'SEO',
    department: 'التطوير والتقنية',
    accessLevel: 'member',
    employeeCode: 'SM-104',
    email: 'eman@swiftmynd.com',
    avatar: '',
    phone: '',
    password: '',
    isAccountActive: true,
    status: 'online',
    joinedDate: '2025-01-01'
  },
  {
    id: 'user-aya',
    name: 'Aya Gaber',
    username: 'Aya',
    role: 'Designer',
    department: 'التطوير والتقنية',
    accessLevel: 'member',
    employeeCode: 'SM-103',
    email: 'aya@swiftmynd.com',
    avatar: '',
    phone: '',
    password: '',
    isAccountActive: true,
    status: 'online',
    joinedDate: '2025-01-01'
  },
  {
    id: 'user-islam',
    name: 'Islam',
    username: 'Islam',
    role: 'Video Editor',
    department: 'المبيعات',
    accessLevel: 'member',
    employeeCode: 'SM-108',
    email: 'islam@swiftmynd.com',
    avatar: '',
    phone: '',
    password: '',
    isAccountActive: true,
    status: 'online',
    joinedDate: '2025-01-01'
  }
];

const sampleTasks: Task[] = [
  {
    id: 't-seo-1',
    title: 'تحديث مقالات السيو لسويفت',
    description: 'إضافة روابط داخلية https://swift.example',
    clientName: 'سويفت',
    category: 'تسويق',
    priority: 'high',
    status: 'completed',
    assignedToId: 'user-eman',
    dueDate: '2026-12-17',
    createdAt: '2026-12-17T08:00:00Z',
    subtasks: [],
    timeLogs: [
      {
        id: 'l-1',
        memberId: 'user-eman',
        memberName: 'Eman Ashraf',
        startDate: '2026-12-17',
        startTime: '09:00',
        endDate: '2026-12-17',
        endTime: '10:00',
        durationMinutes: 60,
        note: 'مقالات',
        createdAt: '2026-12-17T09:00:00Z'
      }
    ],
    totalLoggedMinutes: 90
  },
  {
    id: 't-design-1',
    title: 'تصميم بنر حملة الشتاء',
    description: 'بوستات إنستغرام',
    clientName: 'الدرب',
    category: 'تسويق',
    priority: 'medium',
    status: 'in_progress',
    assignedToId: 'user-aya',
    dueDate: '2026-12-17',
    createdAt: '2026-12-17T09:00:00Z',
    subtasks: [],
    timeLogs: [],
    totalLoggedMinutes: 30
  },
  {
    id: 't-video-old',
    title: 'مونتاج ريلز قديم',
    description: 'فيديو قديم',
    clientName: 'النخيل',
    category: 'تقني',
    priority: 'low',
    status: 'todo',
    assignedToId: 'user-islam',
    dueDate: '2026-12-10',
    createdAt: '2026-12-10T09:00:00Z',
    subtasks: [],
    timeLogs: [],
    totalLoggedMinutes: 0
  },
  {
    id: 't-private',
    title: 'مهمة سرية خاصة',
    description: 'لا تظهر بالتقرير',
    category: 'إداري',
    priority: 'high',
    isPrivate: true,
    status: 'completed',
    assignedToId: 'user-aya',
    dueDate: '2026-12-17',
    createdAt: '2026-12-17T09:00:00Z',
    subtasks: [],
    timeLogs: []
  }
];

const sampleAttendance: AttendanceRecord[] = [
  {
    id: 'att-1',
    memberId: 'user-eman',
    memberName: 'Eman Ashraf',
    date: '2026-12-17',
    status: 'present',
    checkInTime: '09:05',
    checkOutTime: '17:00'
  } as AttendanceRecord
];

const sampleSeoEntries: SeoDailySheetEntry[] = [
  {
    id: '2026-12-17__user-eman',
    date: '2026-12-17',
    employeeId: 'user-eman',
    employeeName: 'Eman Ashraf',
    columns: ['العميل', 'المهمة'],
    rows: [['سويفت', 'تحديث مقالات']],
    status: 'submitted',
    updatedAt: '2026-12-17T16:00:00Z'
  }
];

test('isTeamDailyReportAllowed grants access strictly to Admin/Manager only', () => {
  assert.equal(isTeamDailyReportAllowed(true), true);
  assert.equal(isTeamDailyReportAllowed(false), false);
});

test('buildAllTeamDailyReport aggregates every specialty, counts daily minutes accurately, and excludes admins & private tasks', () => {
  const report = buildAllTeamDailyReport({
    team: sampleTeam,
    tasks: sampleTasks,
    seoDailyEntries: sampleSeoEntries,
    attendanceRecords: sampleAttendance,
    selectedDate: '2026-12-17',
    mode: 'day_activity'
  });

  assert.equal(report.stats.totalMembers, 3);
  assert.equal(report.stats.activeMembers, 2);
  assert.equal(report.stats.presentCount, 1);
  assert.equal(report.stats.totalTasks, 2);
  assert.equal(report.stats.completed, 1);
  assert.equal(report.stats.inProgress, 1);
  assert.equal(report.stats.totalMinutes, 90);
  assert.equal(report.stats.seoSubmissions, 1);

  assert.equal(report.specialties.includes('SEO'), true);
  assert.equal(report.specialties.includes(getMemberSpecialty(sampleTeam[2])), true);
  assert.equal(report.taskRows.some(r => r.taskId === 't-private'), false);
  assert.equal(report.taskRows.some(r => r.taskId === 't-video-old'), false);

  const designerOnly = buildAllTeamDailyReport({
    team: sampleTeam,
    tasks: sampleTasks,
    seoDailyEntries: sampleSeoEntries,
    attendanceRecords: sampleAttendance,
    selectedDate: '2026-12-17',
    mode: 'day_activity',
    specialtyFilter: getMemberSpecialty(sampleTeam[2])
  });
  assert.equal(designerOnly.memberReports.length, 1);
  assert.equal(designerOnly.memberReports[0].member.id, 'user-aya');
  assert.equal(designerOnly.taskRows.length, 1);
  assert.equal(designerOnly.taskRows[0].taskId, 't-design-1');

  const allActive = buildAllTeamDailyReport({
    team: sampleTeam,
    tasks: sampleTasks,
    seoDailyEntries: sampleSeoEntries,
    attendanceRecords: sampleAttendance,
    selectedDate: '2026-12-17',
    mode: 'all_active'
  });
  assert.equal(allActive.stats.totalTasks, 3);
  assert.equal(allActive.taskRows.some(r => r.taskId === 't-video-old'), true);
});

test('buildAllTeamDailyWorkbook generates valid 3-sheet RTL Excel workbook', () => {
  const report = buildAllTeamDailyReport({
    team: sampleTeam,
    tasks: sampleTasks,
    seoDailyEntries: sampleSeoEntries,
    attendanceRecords: sampleAttendance,
    selectedDate: '2026-12-17',
    mode: 'day_activity'
  });

  const wb = buildAllTeamDailyWorkbook('2026-12-17', report, ['العميل', 'المهمة']);
  assert.deepEqual(wb.SheetNames, [
    'ملخص التيم والتخصصات',
    'شيت شغل التيم التفصيلي',
    'تقارير شيت السيو'
  ]);

  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const readBack = XLSX.read(buf, { type: 'array' });
  assert.deepEqual(readBack.SheetNames, [
    'ملخص التيم والتخصصات',
    'شيت شغل التيم التفصيلي',
    'تقارير شيت السيو'
  ]);
});
