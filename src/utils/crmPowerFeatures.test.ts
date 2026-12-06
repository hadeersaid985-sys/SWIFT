import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildClientActivityTimeline,
  buildEndOfDaySnapshot,
  buildMonthlyTasksForPackage,
  buildPublicClientPortalPayload,
  calculateLeadConversionCommission,
  evaluateLeadStaleness,
  formatEndOfDayWhatsAppText,
  generatePortalShareToken,
  getStaleLeadsSummary,
  isValidPortalShareToken
} from './crmPowerFeatures.ts';
import { ClientRenewal, Lead, Task, TeamMember } from '../types/crm.ts';

const sampleTeam: TeamMember[] = [
  {
    id: 'user-1',
    name: 'هدير سعيد',
    employeeCode: 'SM-001',
    role: 'CEO & Admin',
    department: 'الإدارة المالية',
    email: 'hadeer@swiftmynd.com',
    phone: '01000000001',
    username: 'admin',
    password: 'secret-password-never-leak',
    accessLevel: 'admin',
    isAccountActive: true,
    avatar: '',
    status: 'online',
    joinedDate: '2025-01-01',
    salary: 25000
  },
  {
    id: 'user-roaa',
    name: 'رواء',
    employeeCode: 'SM-109',
    role: 'Content Creator',
    department: 'التسويق',
    email: 'roaa@swiftmynd.com',
    phone: '01000000002',
    username: 'roaa',
    password: 'secret',
    accessLevel: 'member',
    isAccountActive: true,
    avatar: '',
    status: 'online',
    joinedDate: '2026-01-01'
  },
  {
    id: 'user-islam',
    name: 'إسلام',
    employeeCode: 'SM-108',
    role: 'Video Editor',
    department: 'التسويق',
    email: 'islam@swiftmynd.com',
    phone: '01000000003',
    username: 'islam',
    password: 'secret',
    accessLevel: 'member',
    isAccountActive: true,
    avatar: '',
    status: 'online',
    joinedDate: '2026-01-01'
  },
  {
    id: 'user-amira',
    name: 'أميرة',
    employeeCode: 'SM-104',
    role: 'Account Manager',
    department: 'خدمة العملاء',
    email: 'amira@swiftmynd.com',
    phone: '01000000004',
    username: 'amira',
    password: 'secret',
    accessLevel: 'member',
    isAccountActive: true,
    isAccountManager: true,
    avatar: '',
    status: 'online',
    joinedDate: '2026-01-01'
  }
];

const sampleLead: Lead = {
  id: 'lead-100',
  name: 'د. هشام النادي',
  company: 'أبحاث علمية بلس',
  title: 'مدير',
  email: 'hesham@example.com',
  phone: '+20 12 23818350',
  status: 'مهتم',
  source: 'إعلان ممول',
  leadScore: 80,
  assignedToId: 'user-maibel',
  estimatedValue: 15000,
  finalPrice: 12000,
  currency: 'ج.م',
  createdAt: '2026-11-28',
  negotiationEntries: [
    {
      id: 'neg-1',
      date: '2026-12-01',
      type: 'محادثة واتساب',
      summary: 'أرسلنا عرض الباقة الشهرية وتفاصيل الإعلانات',
      offeredPrice: 15000,
      authorName: 'Maibel Emad'
    }
  ]
};

test('evaluateLeadStaleness flags 3-4 day cold leads and 5+ day critical leads, and ignores Won leads', () => {
  const now = new Date(2026, 11, 6, 12, 0, 0); // 2026-12-06
  const critical = evaluateLeadStaleness(sampleLead, [], now);
  assert.equal(critical.level, 'critical');
  assert.equal(critical.daysSinceLastTouch, 5);
  assert.equal(critical.isStale, true);

  const coldLead: Lead = { ...sampleLead, id: 'lead-cold', lastContactedAt: '2026-12-03' };
  const cold = evaluateLeadStaleness(coldLead, [], now);
  assert.equal(cold.level, 'cold');
  assert.equal(cold.daysSinceLastTouch, 3);

  const freshLead: Lead = { ...sampleLead, id: 'lead-fresh', lastContactedAt: '2026-12-05' };
  const fresh = evaluateLeadStaleness(freshLead, [], now);
  assert.equal(fresh.level, 'fresh');
  assert.equal(fresh.isStale, false);

  const wonLead: Lead = { ...sampleLead, id: 'lead-won', status: 'صفقة ناجحة (Won)' };
  assert.equal(evaluateLeadStaleness(wonLead, [], now).isStale, false);

  const summary = getStaleLeadsSummary([sampleLead, coldLead, freshLead, wonLead], [], now);
  assert.equal(summary.staleCount, 2);
  assert.equal(summary.criticalCount, 1);
  assert.equal(summary.coldCount, 1);
});

test('buildClientActivityTimeline merges lead negotiations, calls, meetings, and non-private tasks chronologically', () => {
  const timeline = buildClientActivityTimeline({
    lead: sampleLead,
    client: null,
    callLogs: [
      {
        id: 'call-1',
        clientName: 'د. هشام النادي',
        contactPhone: '01223818350',
        employeeId: 'user-maibel',
        employeeName: 'Maibel Emad',
        date: '2026-12-02',
        time: '15:30',
        durationMinutes: 12,
        type: 'outgoing',
        purpose: 'متابعة عرض السعر',
        summary: 'العميل وافق مبدئياً على 12000 ج.م',
        outcome: 'deal_agreed',
        createdAt: '2026-12-02T15:30:00Z'
      }
    ],
    meetings: [
      {
        id: 'meet-1',
        title: 'اجتماع أبحاث علمية بلس',
        date: '2026-12-04',
        time: '11:00',
        duration: '30 دقيقة',
        location: 'Google Meet',
        attendees: ['user-1'],
        clientName: 'د. هشام النادي',
        status: 'مكتمل'
      }
    ],
    tasks: [
      {
        id: 'task-public',
        title: 'تجهيز بريف أبحاث علمية بلس',
        description: 'مهمة عامة',
        assignedToId: 'user-amira',
        priority: 'high',
        status: 'in_progress',
        dueDate: '2026-12-06',
        category: 'تسويق',
        timeLogs: [],
        subtasks: [],
        createdAt: '2026-12-05',
        relatedTo: { type: 'lead', id: 'lead-100', name: 'أبحاث علمية بلس' }
      },
      {
        id: 'task-secret',
        title: 'مهمة سرية أبحاث علمية بلس',
        description: 'سرية للمدير',
        assignedToId: 'user-1',
        priority: 'urgent',
        status: 'todo',
        dueDate: '2026-12-06',
        category: 'إداري',
        isPrivate: true,
        timeLogs: [],
        subtasks: [],
        createdAt: '2026-12-05',
        relatedTo: { type: 'lead', id: 'lead-100', name: 'أبحاث علمية بلس' }
      }
    ],
    includePrivateTasks: false
  });

  assert.ok(timeline.some(e => e.kind === 'whatsapp'));
  assert.ok(timeline.some(e => e.kind === 'call'));
  assert.ok(timeline.some(e => e.kind === 'meeting'));
  assert.ok(timeline.some(e => e.kind === 'price'));
  assert.ok(timeline.some(e => e.id === 'task-task-public'));
  assert.ok(!timeline.some(e => e.id === 'task-task-secret'), 'Private task must be hidden when includePrivateTasks is false');
  // Chronological descending order
  for (let i = 1; i < timeline.length; i++) {
    assert.ok(timeline[i - 1].sortKey >= timeline[i].sortKey);
  }
});

test('buildMonthlyTasksForPackage & calculateLeadConversionCommission auto-assign team and calculate commission', () => {
  const result = buildMonthlyTasksForPackage({
    packageKey: 'social_full',
    clientRenewalId: 'ren-999',
    clientName: 'د. هشام النادي',
    companyName: 'أبحاث علمية بلس',
    team: sampleTeam,
    accountManagerId: 'user-amira',
    accountManagerName: 'أميرة',
    now: new Date(2026, 11, 6, 12, 0, 0)
  });

  assert.equal(result.monthlyTasks.length, 5);
  assert.equal(result.boardTasks.length, 5);
  assert.equal(result.monthlyTasks[0].assignedToId, 'user-roaa', 'Content task assigned to Content Creator');
  assert.equal(result.monthlyTasks[2].assignedToId, 'user-islam', 'Reels task assigned to Video Editor');
  assert.equal(result.monthlyTasks[4].assignedToId, 'user-amira', 'Monthly report assigned to Account Manager');

  const comm = calculateLeadConversionCommission({ dealAmount: 12000, commissionRatePercent: 10 });
  assert.equal(comm.rate, 10);
  assert.equal(comm.amount, 1200);
});

test('buildPublicClientPortalPayload returns progress safely and strips all private/internal secrets', () => {
  const token = generatePortalShareToken();
  assert.equal(isValidPortalShareToken(token), true);
  assert.equal(isValidPortalShareToken('../etc/passwd'), false);

  const renewal: ClientRenewal = {
    id: 'ren-portal-1',
    clientName: 'د. هشام النادي',
    company: 'أبحاث علمية بلس',
    phone: '01223818350',
    whatsappNumber: '201223818350',
    serviceName: 'باقة سوشيال ميديا + إعلانات',
    planCycle: 'شهري',
    amount: 12000,
    currency: 'ج.م',
    renewalDate: '2027-01-06',
    status: 'active',
    createdAt: '2026-12-06',
    portalShareToken: token,
    portalEnabled: true,
    websiteUrl: 'javascript:alert(1)',
    clientNotes: [{ id: 'n1', text: 'ملاحظة داخلية سرية لا تظهر للعميل', authorName: 'هدير', date: '2026-12-06' }],
    monthlyTasks: [
      {
        id: 'mt-1',
        title: 'خطة المحتوى الشهرية',
        month: '2026-12',
        category: 'محتوى وبوستات',
        completed: true,
        completedAt: '2026-12-04',
        dueDate: '2026-12-05',
        createdAt: '2026-12-01'
      },
      {
        id: 'mt-2',
        title: '4 فيديوهات ريلز',
        month: '2026-12',
        category: 'ريلز ومونتاج',
        completed: false,
        dueDate: '2026-12-15',
        createdAt: '2026-12-01'
      }
    ]
  };

  const tasks: Task[] = [
    {
      id: 't-pub',
      title: 'إطلاق حملة ديسمبر',
      description: 'حملة عامة',
      assignedToId: 'user-amira',
      priority: 'high',
      status: 'in_progress',
      dueDate: '2026-12-10',
      category: 'تسويق',
      clientRenewalId: 'ren-portal-1',
      timeLogs: [],
      subtasks: [{ id: 's1', title: 'تجهيز الجمهور', completed: true }],
      createdAt: '2026-12-01'
    },
    {
      id: 't-priv',
      title: 'خصم داخلي سري جداً',
      description: 'لا يجب أن يراه العميل',
      assignedToId: 'user-1',
      priority: 'urgent',
      status: 'todo',
      dueDate: '2026-12-08',
      category: 'إداري',
      clientRenewalId: 'ren-portal-1',
      isPrivate: true,
      timeLogs: [],
      subtasks: [],
      createdAt: '2026-12-01'
    }
  ];

  const payload = buildPublicClientPortalPayload({
    token,
    clientRenewals: [renewal],
    tasks,
    brandConfig: { brandName: 'SWIFTMYND', adminPin: '8899' }
  });

  assert.ok(payload);
  assert.equal(payload!.stats.totalDeliverables, 3);
  assert.equal(payload!.stats.completedDeliverables, 1);
  assert.equal(payload!.stats.completionPercent, 33);
  assert.equal(payload!.client.websiteUrl, undefined, 'javascript: URLs must be stripped');
  const serialized = JSON.stringify(payload);
  assert.ok(!serialized.includes('8899'), 'adminPin must never leak');
  assert.ok(!serialized.includes('ملاحظة داخلية سرية'), 'Internal clientNotes must never leak');
  assert.ok(!serialized.includes('خصم داخلي سري'), 'Private tasks must never leak');
});

test('buildEndOfDaySnapshot aggregates contacted leads, tasks, team hours, and daily collections', () => {
  const snapshot = buildEndOfDaySnapshot({
    dateKey: '2026-12-06',
    leads: [
      { ...sampleLead, id: 'l-today', lastContactedAt: '2026-12-06', createdAt: '2026-12-06' },
      sampleLead // stale 5 days
    ],
    callLogs: [],
    tasks: [
      {
        id: 't-done-today',
        title: 'مهمة مكتملة اليوم',
        description: '',
        assignedToId: 'user-roaa',
        priority: 'high',
        status: 'completed',
        dueDate: '2026-12-06',
        completedAt: '2026-12-06',
        category: 'تسويق',
        timeLogs: [
          {
            id: 'tl-1',
            memberId: 'user-roaa',
            memberName: 'رواء',
            startDate: '2026-12-06',
            startTime: '10:00',
            endDate: '2026-12-06',
            endTime: '12:30',
            durationMinutes: 150,
            createdAt: '2026-12-06T12:30:00Z'
          }
        ],
        subtasks: [],
        createdAt: '2026-12-05'
      },
      {
        id: 't-overdue',
        title: 'مهمة متأخرة',
        description: '',
        assignedToId: 'user-islam',
        priority: 'urgent',
        status: 'in_progress',
        dueDate: '2026-12-04',
        category: 'تسويق',
        timeLogs: [],
        subtasks: [],
        createdAt: '2026-12-01'
      }
    ],
    team: sampleTeam,
    attendanceRecords: [
      {
        id: 'att-1',
        memberId: 'user-roaa',
        memberName: 'رواء',
        date: '2026-12-06',
        status: 'present',
        checkInTime: '09:55'
      }
    ],
    financialTransactions: [
      {
        id: 'trx-1',
        transactionNumber: 'REC-001',
        type: 'revenue',
        status: 'paid',
        category: 'إيراد عميل',
        amount: 8500,
        currency: 'ج.م',
        date: '2026-12-06',
        paidAt: '2026-12-06',
        isPaid: true,
        paymentMethod: 'تحويل بنكي',
        description: 'دفعة اشتراك ديسمبر',
        createdById: 'user-1',
        createdByName: 'هدير سعيد',
        createdAt: '2026-12-06'
      }
    ]
  });

  assert.equal(snapshot.leadsContactedTodayCount, 1);
  assert.equal(snapshot.staleLeadsCount, 1);
  assert.equal(snapshot.tasksCompletedTodayCount, 1);
  assert.equal(snapshot.tasksOverdueCount, 1);
  assert.equal(snapshot.totalLoggedMinutesToday, 150);
  assert.equal(snapshot.totalCollectionsToday, 8500);

  const waText = formatEndOfDayWhatsAppText(snapshot, 'SWIFTMYND');
  assert.ok(waText.includes('8,500') || waText.includes('8500'));
  assert.ok(waText.includes('رواء'));
});
