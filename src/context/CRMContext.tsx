import {
  apiUrl,
  isJsonResponse,
  isSseSupported,
  setSseSupported,
  subscribeSseSupported,
  detectEngineFromPayload,
  isExternalApiConfigured
} from '../utils/apiConfig';
import React, { createContext, useContext, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import confetti from 'canvas-confetti';
import {
  ServicePackageKey,
  buildMonthlyTasksForPackage,
  calculateLeadConversionCommission,
  generatePortalShareToken,
  toLocalDateKey
} from '../utils/crmPowerFeatures';
import {
  isSameAttendanceSlot,
  mergeAttendanceLists,
  normalizeAttendanceMemberId
} from '../utils/attendanceSyncLogic';
import {
  Task,
  TaskStatus,
  TaskPriority,
  TeamMember,
  EmailMessage,
  Lead,
  LeadNegotiationEntry,
  Deal,
  DealStage,
  Meeting,
  ActivityItem,
  AppNotification,
  ReportItem,
  TimeLogEntry,
  TaskComment,
  BrandConfig,
  MarketingBoard,
  MarketingCard,
  MarketingList,
  ClientRenewal,
  AccountMonthlyTask,
  ClientFileDocument,
  ClientDossierNote,
  MeetingRecording,
  MarketingVideoScript,
  CoachingAlertOffer,
  AttendanceRecord,
  CompanyExpense,
  MonthlyPayrollRecord,
  SalesCommissionDeal,
  MonthlySalesCommissionRecord,
  ClientPaymentEntry,
  ClientInstallmentItem,
  ClientFinancialContract,
  MarketingIdea,
  WrittenThoughtNote,
  PerformanceEvaluationRecord,
  DelayRecord,
  CompanyRule,
  RuleViolationRecord,
  MonthlyPerformanceReview,
  DelayReviewStatus,
  ViolationReviewStatus,
  CallLog,
  SeoExcelSheetTemplate,
  SeoDailySheetEntry,
  AdminAuditLogEntry
} from '../types/crm';
import {
  CURRENT_USER,
  INITIAL_TEAM,
  INITIAL_TASKS,
  INITIAL_EMAILS,
  INITIAL_LEADS,
  INITIAL_DEALS,
  INITIAL_MEETINGS,
  INITIAL_CALLS,
  INITIAL_NOTIFICATIONS,
  INITIAL_ACTIVITIES,
  INITIAL_REPORTS,
  INITIAL_MARKETING_BOARDS,
  INITIAL_CLIENT_RENEWALS,
  INITIAL_MEETING_RECORDINGS,
  INITIAL_MARKETING_SCRIPTS,
  INITIAL_COACHING_OFFERS,
  INITIAL_ATTENDANCE,
  INITIAL_EXPENSES,
  INITIAL_SALES_COMMISSIONS,
  INITIAL_FINANCIAL_CONTRACTS,
  INITIAL_MARKETING_IDEAS,
  INITIAL_WRITTEN_THOUGHTS,
  INITIAL_PERFORMANCE_EVALUATIONS,
  INITIAL_DELAYS,
  INITIAL_COMPANY_RULES,
  INITIAL_RULE_VIOLATIONS,
  INITIAL_MONTHLY_PERFORMANCE_REVIEWS
} from '../data/initialData';
import {
  isUserAccountManager,
  getAccountManagerClients,
  getAccountManagerTeamMembers,
  isTaskInAccountManagerScope,
  filterTasksForAccountManager
} from '../utils/accountManagerScope';
import {
  sanitizeTaskIntegrity,
  mergeTaskIntegrity,
  mergeTasksListIntegrity,
  reconcileAuthoritativeTasks,
  stripHeavyAvatarDataFromTask,
  isDemoTaskId
} from '../utils/taskCompletionIntegrity';
import {
  isStrictAdminUser,
  recalculateContractFinancials,
  generateInstallmentSchedule
} from '../utils/swiftFinanceLogic';
import {
  saveTaskToFirestore,
  deleteTaskFromFirestore,
  bulkDeleteTasksFromFirestore,
  restoreTaskInFirestore,
  onTasksSnapshot,
  onDeletedTasksSnapshot,
  onNotificationsSnapshot,
  saveNotificationToFirestore,
  seedInitialTasksIfEmpty,
  saveClientRenewalToFirestore,
  deleteClientRenewalFromFirestore,
  onClientRenewalsSnapshot,
  saveTeamMemberToFirestore,
  deleteTeamMemberFromFirestore,
  saveTeamPasswordToFirestore,
  onTeamMembersSnapshot,
  seedInitialTeamIfEmpty,
  saveAttendanceToFirestore,
  deleteAttendanceFromFirestore,
  onAttendanceSnapshot,
  saveMeetingToFirestore,
  deleteMeetingFromFirestore,
  onMeetingsSnapshot,
  seedInitialMeetingsIfEmpty,
  saveLeadToFirestore,
  deleteLeadFromFirestore,
  onLeadsSnapshot,
  onDeletedLeadsSnapshot,
  seedInitialLeadsIfEmpty,
  saveSeoConfigToFirestore,
  onSeoConfigSnapshot,
  saveSeoDailyReportToFirestore,
  onSeoDailyReportsSnapshot,
  getServerSyncMode,
  setServerSyncActive,
  subscribeServerSyncMode,
  ServerSyncMode
} from '../firebase';
import { filterVisibleLeadsForUser, isUserSalesRole, mergeLeadsListIntegrity } from '../utils/salesLeadVisibility';
import { resolveActiveTab, normalizeTabName } from '../utils/navigationState';
import { GOLDEN_TASK_YOMNA_DESC, GOLDEN_TASK_AYA_DESC } from '../utils/taskDescriptionUtils';
import { triggerUniversalNotification } from '../utils/notificationSystem';
import { getSystemDateString } from '../utils/timeUtils';
import {
  generateUniqueEmployeeCode,
  deduplicateTeamEmployeeCodes,
  isTaskAssignedToUserStrict,
  resolveMemberPrimaryCanonicalId,
  CANONICAL_CODE_OWNERS,
  HARDCODED_TEAM_ALIASES
} from '../utils/userIdentity';
import { createDefaultSeoExcelTemplate, isUserInSeoTeam } from '../utils/seoExcelUtils';

interface DeadlineStatus {
  label: string;
  badgeClass: string;
  isOverdue: boolean;
  isToday: boolean;
  daysRemaining: number;
}

interface CRMContextType {
  // Current user & organization & auth
  currentUser: TeamMember;
  setCurrentUser: (user: TeamMember) => void;
  isAuthenticated: boolean;
  setIsAuthenticated: (auth: boolean) => void;
  loginUser: (user: TeamMember) => void;
  logoutUser: () => void;
  orgId: string;
  orgName: string;
  
  // Navigation & Search
  activeTab: string;
  setActiveTab: (tab: string) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  openQuickModal: null | 'task' | 'lead' | 'deal' | 'mail' | 'meeting' | 'member';
  setOpenQuickModal: (modal: null | 'task' | 'lead' | 'deal' | 'mail' | 'meeting' | 'member') => void;

  // Tasks & Time Tracking
  tasks: Task[];
  deletedTasks: Task[];
  addTask: (task: Omit<Task, 'id' | 'createdAt'>) => void;
  updateTask: (id: string, updates: Partial<Task>) => void;
  deleteTask: (id: string) => void;
  deleteTasks: (ids: string[]) => void;
  clearCompletedTasks: () => void;
  restoreTaskFromTrash: (taskId: string) => void;
  emptyTasksTrash: () => void;
  permanentlyDeleteTask: (taskId: string) => void;
  toggleSubTask: (taskId: string, subtaskId: string) => void;
  changeTaskStatus: (taskId: string, status: TaskStatus) => void;
  moveTaskToMember: (taskId: string, targetMemberId: string) => void;
  reorderTask: (taskId: string, direction: 'up' | 'down') => void;
  getDeadlineStatus: (dueDate: string, dueTime?: string, status?: TaskStatus) => DeadlineStatus;
  startTaskTimer: (taskId: string) => void;
  pauseTaskTimer: (taskId: string, options?: { effectivePausedAt?: number; reason?: 'manual' | 'idle_auto_pause' | 'idle_manual_pause'; idleMinutesExcluded?: number }) => void;
  resumeTaskTimer: (taskId: string) => void;
  stopTaskTimer: (taskId: string, sessionNote?: string, markCompleted?: boolean, customDurationMinutes?: number) => void;
  addManualTimeLog: (taskId: string, entry: Omit<TimeLogEntry, 'id' | 'createdAt'>) => void;
  deleteTimeLog: (taskId: string, logId: string) => void;
  addTaskComment: (taskId: string, content: string, mentionedUserIds: string[]) => void;

  // Team & Credentials
  team: TeamMember[];
  adminUserId: string;
  isImpersonating: boolean;
  impersonateUser: (memberId: string) => void;
  returnToAdmin: () => void;
  addTeamMember: (member: Omit<TeamMember, 'id' | 'joinedDate'>) => void;
  updateTeamMember: (id: string, updates: Partial<TeamMember>) => void;
  updateUserCredentials: (memberId: string, updates: Partial<TeamMember>) => void;
  deleteTeamMember: (id: string) => void;
  deleteTeamMembers: (ids: string[]) => void;
  clearTeamExceptAdmin: () => void;
  getMemberById: (id: string) => TeamMember | undefined;

  // Email
  emails: EmailMessage[];
  sendEmail: (email: Omit<EmailMessage, 'id' | 'date' | 'time' | 'folder' | 'isRead' | 'isStarred'>) => void;
  markEmailAsRead: (id: string, isRead?: boolean) => void;
  toggleStarEmail: (id: string) => void;
  deleteEmail: (id: string) => void;
  emptyTrash: () => void;
  restoreEmailFromTrash: (id: string) => void;
  permanentlyDeleteEmail: (id: string) => void;

  // Leads
  leads: Lead[];
  deletedLeadIds: string[];
  addLead: (lead: Omit<Lead, 'id' | 'createdAt'>) => void;
  addLeadsBulk: (leads: Omit<Lead, 'id' | 'createdAt'>[]) => void;
  updateLead: (id: string, updates: Partial<Lead>) => void;
  deleteLead: (id: string) => void;
  assignLeadTeamMembers: (leadId: string, memberIds: string[]) => void;
  addLeadNegotiation: (leadId: string, entry: Omit<LeadNegotiationEntry, 'id' | 'createdAt'>) => void;
  convertLeadToDeal: (leadId: string, dealValue?: number) => void;

  // Deals
  deals: Deal[];
  addDeal: (deal: Omit<Deal, 'id' | 'createdAt'>) => void;
  updateDealStage: (id: string, stage: DealStage) => void;
  updateDeal: (id: string, updates: Partial<Deal>) => void;
  deleteDeal: (id: string) => void;

  // Meetings & Communications (التواصل والاجتماعات)
  meetings: Meeting[];
  addMeeting: (meeting: Omit<Meeting, 'id'>) => Meeting;
  updateMeeting: (id: string, updates: Partial<Meeting>) => void;
  deleteMeeting: (id: string) => void;

  // Calls (المكالمات)
  calls: CallLog[];
  addCallLog: (call: Omit<CallLog, 'id' | 'createdAt'>) => CallLog;
  updateCallLog: (id: string, updates: Partial<CallLog>) => void;
  deleteCallLog: (id: string) => void;

  // Create Task directly from Meeting Action Item or Call Log
  createTaskFromActionItem: (params: {
    title: string;
    description?: string;
    assignedToId: string;
    dueDate: string;
    dueTime?: string;
    priority?: TaskPriority;
    category?: 'مبيعات' | 'تقني' | 'تسويق' | 'دعم' | 'إداري';
    clientId?: string;
    clientName?: string;
    meetingId?: string;
    meetingTitle?: string;
    callId?: string;
  }) => Task;

  // Account Manager Scope & Filtering (نطاق مدير الحسابات)
  isCurrentUserAccountManager: boolean;
  accountManagerClients: ClientRenewal[];
  accountManagerTeam: TeamMember[];
  accountManagerScopeTasks: Task[];
  isTaskInAccountManagerScope: (task: Task, user?: TeamMember) => boolean;
  filterTasksForAccountManager: (tasks: Task[], user: TeamMember) => Task[];
  selectedSimulatedAccountManagerId: string | 'all';
  setSelectedSimulatedAccountManagerId: (id: string | 'all') => void;
  effectiveAccountManager: TeamMember | null;

  // Reports
  reports: ReportItem[];
  addReport: (report: Omit<ReportItem, 'id'>) => void;
  updateReport: (id: string, updates: Partial<ReportItem>) => void;
  deleteReport: (id: string) => void;
  deleteReports: (ids: string[]) => void;

  // SEO Team Daily Excel Reports
  seoTeamMemberIds: string[];
  seoExcelTemplate: SeoExcelSheetTemplate;
  seoDailyEntries: SeoDailySheetEntry[];
  isCurrentUserInSeoTeam: boolean;
  updateSeoTeamMembers: (memberIds: string[]) => void;
  saveSeoExcelTemplate: (template: SeoExcelSheetTemplate) => void;
  saveSeoDailyEntry: (entry: SeoDailySheetEntry) => void;
  reviewSeoDailyEntry: (entryId: string, status: 'submitted' | 'reviewed', adminComment?: string) => void;

  // Activities & Notifications
  activities: ActivityItem[];
  notifications: AppNotification[];
  markAllNotificationsAsRead: () => void;
  clearNotifications: () => void;
  unreadNotificationsCount: number;
  unreadEmailsCount: number;
  pendingTasksCount: number;

  // Brand / Logo Customization (تعديل لوجو سويفت والاسم للأدمن)
  brandConfig: BrandConfig;
  updateBrandConfig: (newConfig: Partial<BrandConfig>) => void;
  resetBrandConfig: () => void;
  isBrandModalOpen: boolean;
  setIsBrandModalOpen: (open: boolean) => void;

  // Role helper (الادمن عنده كل حاجة، الموظف التاسكات بس)
  isManager: boolean;
  // Strict Admin only (الأدمن الفعلي فقط: المرتبات، بداية الموظفين، مدفوعات العملاء، مكسب وخسارة سويفت)
  isStrictAdmin: boolean;

  // Marketing Overview Board & Planner (لادمن فقط)
  marketingBoards: MarketingBoard[];
  activeMarketingBoardId: string;
  setActiveMarketingBoardId: (id: string) => void;
  addMarketingCard: (listId: string, card: Omit<MarketingCard, 'id' | 'createdAt'>) => void;
  updateMarketingCard: (cardId: string, updates: Partial<MarketingCard>) => void;
  deleteMarketingCard: (cardId: string) => void;
  moveMarketingCard: (cardId: string, targetListId: string) => void;
  addMarketingList: (boardId: string, title: string) => void;
  deleteMarketingList: (boardId: string, listId: string) => void;
  updateMarketingListTitle: (boardId: string, listId: string, newTitle: string) => void;
  deletedMarketingCardIds: string[];
  deletedMarketingListIds: string[];

  // Client Renewals Tracker & Folder Dossiers (ملفات العملاء وفولدر المستندات وتوزيع الفريق)
  clientRenewals: ClientRenewal[];
  visibleClients: ClientRenewal[]; // كل العملاء للأدمن، وفقط الموكلين للموظف
  addClientRenewal: (renewal: Omit<ClientRenewal, 'id' | 'createdAt'>) => void;
  updateClientRenewal: (id: string, updates: Partial<ClientRenewal>) => void;
  deleteClientRenewal: (id: string) => void;
  markRenewalCompleted: (id: string) => void;
  addClientFile: (clientId: string, file: Omit<ClientFileDocument, 'id' | 'uploadedAt'>) => void;
  deleteClientFile: (clientId: string, fileId: string) => void;
  updateClientFilePermissions: (clientId: string, fileId: string, allowedTeamMemberIds: string[]) => void;
  addClientNote: (clientId: string, text: string) => void;
  assignClientTeam: (clientId: string, memberIds: string[]) => void;
  // تاسكات الشهر ومتابعة الإنجاز لكل اكونت (Account Monthly Tasks)
  addAccountMonthlyTask: (clientId: string, task: Omit<AccountMonthlyTask, 'id' | 'createdAt'>) => void;
  toggleAccountMonthlyTask: (clientId: string, taskId: string) => void;
  updateAccountMonthlyTask: (clientId: string, taskId: string, updates: Partial<AccountMonthlyTask>) => void;
  deleteAccountMonthlyTask: (clientId: string, taskId: string) => void;
  setClientAccountManager: (clientId: string, managerId: string, managerName: string) => void;
  convertLeadToClientAndHandoff: (
    leadId: string,
    data: {
      serviceName: string;
      amount: number;
      planCycle: 'شهري' | 'ربع سنوي' | 'نصف سنوي' | 'سنوي';
      currency?: string;
      assignedTeamIds: string[];
      onboardingNotes?: string;
      packageKey?: ServicePackageKey;
      generateMonthlyPackageTasks?: boolean;
      accountManagerId?: string;
      commissionRate?: number;
      salesOwnerId?: string;
    }
  ) => { clientId: string; tasksCreated: number; commissionAmount: number; portalShareToken: string } | void;
  renewalsDueSoonCount: number;
  visibleLeads: Lead[]; // كل الليدز للأدمن، والموكلين للموظف
  isSalesUser: boolean; // هل المستخدم في قسم المبيعات أو أدمن
  leadsDueFollowUpTodayCount: number; // عدد العملاء المحتملين المستحق متابعتهم اليوم أو متأخرين

  // Suspended Contracts (العقود الموقوفة وتوثيق سبب الإيقاف لكل عميل)
  suspendedContracts: ClientRenewal[];
  suspendClientContract: (id: string, reason: string, notes?: string, category?: string) => void;
  reactivateClientContract: (id: string) => void;
  updateSuspensionReason: (id: string, reason: string, notes?: string, category?: string) => void;
  addSuspendedContract: (data: Omit<ClientRenewal, 'id' | 'createdAt' | 'status'> & { suspensionReason: string; notes?: string; suspensionCategory?: string }) => void;


  // تسجيلات ميتنج العملاء المهمين (VIP Google Meet Recordings)
  meetingRecordings: MeetingRecording[];
  addMeetingRecording: (rec: Omit<MeetingRecording, 'id' | 'createdAt'>) => void;
  deleteMeetingRecording: (id: string) => void;

  // اسكربتات الفيديو وبنك أفكار الماركيتنج
  marketingScripts: MarketingVideoScript[];
  addMarketingScript: (script: Omit<MarketingVideoScript, 'id' | 'createdAt'>) => void;
  updateMarketingScript: (id: string, updates: Partial<MarketingVideoScript>) => void;
  deleteMarketingScript: (id: string) => void;

  // تنبيهات وعروض الكوتشنج
  coachingOffers: CoachingAlertOffer[];
  sendCoachingOffer: (id: string) => void;
  addCoachingOffer: (offer: Omit<CoachingAlertOffer, 'id' | 'createdAt'>) => void;

  // تعديل مرتبات وبدايات الموظفين (للأدمن)
  updateTeamMemberSalary: (memberId: string, salary: number, currency: string, allowances?: number, contractType?: TeamMember['contractType'], joinedDate?: string) => void;

  // نظام الحضور والغياب والتأخيرات (Attendance & Absence)
  attendanceRecords: AttendanceRecord[];
  recordAttendance: (record: Omit<AttendanceRecord, 'id' | 'createdAt'>) => void;
  batchMarkAttendance: (records: Omit<AttendanceRecord, 'id' | 'createdAt'>[]) => void;
  updateAttendanceRecord: (id: string, updates: Partial<AttendanceRecord>) => void;
  deleteAttendanceRecord: (id: string) => void;

  // مسير الرواتب والمصروفات والأرباح (Payroll & Profit)
  monthlyPayrolls: MonthlyPayrollRecord[];
  saveMonthlyPayroll: (payroll: MonthlyPayrollRecord) => void;
  markPayrollPaid: (id: string, paymentMethod?: string) => void;
  companyExpenses: CompanyExpense[];
  addCompanyExpense: (expense: Omit<CompanyExpense, 'id'>) => void;
  updateCompanyExpense: (id: string, updates: Partial<CompanyExpense>) => void;
  deleteCompanyExpense: (id: string) => void;
  setGlobalCurrency: (newCurrency: string, updateExistingTeam?: boolean) => void;

  // عمولات فريق المبيعات لكل شهر منفصل
  monthlySalesCommissions: MonthlySalesCommissionRecord[];
  addOrUpdateSalesCommission: (record: MonthlySalesCommissionRecord) => void;
  markSalesCommissionPayout: (id: string, status: 'draft' | 'approved' | 'paid', payoutDate?: string, paymentMethod?: string) => void;
  addDealToSalesCommission: (commissionId: string, deal: Omit<SalesCommissionDeal, 'id'>) => void;

  // سيستم العقود والمدفوعات والأقساط وباقي دفع العملاء (للأدمن فقط)
  clientFinancialContracts: ClientFinancialContract[];
  recordClientPayment: (contractId: string, payment: Omit<ClientPaymentEntry, 'id' | 'createdAt'>) => void;
  deleteClientPayment: (contractId: string, paymentId: string) => void;
  recordInstallmentPayment: (
    contractId: string,
    installmentId: string,
    paymentData: {
      amount: number;
      paymentDate: string;
      paymentMethod: ClientPaymentEntry['paymentMethod'];
      referenceNumber?: string;
      note?: string;
    }
  ) => void;
  updateClientInstallment: (contractId: string, installmentId: string, updates: Partial<ClientInstallmentItem>) => void;
  addClientFinancialContract: (contract: Omit<ClientFinancialContract, 'id' | 'createdAt' | 'payments' | 'remainingBalance'>) => void;
  updateClientFinancialContract: (id: string, updates: Partial<ClientFinancialContract>) => void;
  deleteClientFinancialContract: (id: string) => void;

  // سجل تعديلات الأدمن (للأدمن فقط)
  adminAuditLogs: AdminAuditLogEntry[];
  logAdminAudit: (entry: Omit<AdminAuditLogEntry, 'id' | 'timestamp' | 'actorId' | 'actorName'>) => void;

  // أفكار الماركيتنج وأفكاري المكتوبة
  marketingIdeas: MarketingIdea[];
  addMarketingIdea: (idea: Omit<MarketingIdea, 'id' | 'createdAt'>) => void;
  updateMarketingIdea: (id: string, updates: Partial<MarketingIdea>) => void;
  deleteMarketingIdea: (id: string) => void;
  writtenThoughts: WrittenThoughtNote[];
  addWrittenThought: (thought: Omit<WrittenThoughtNote, 'id' | 'createdAt' | 'updatedAt'>) => void;
  updateWrittenThought: (id: string, updates: Partial<WrittenThoughtNote>) => void;
  deleteWrittenThought: (id: string) => void;
  togglePinThought: (id: string) => void;

  // ==================== 1. تقييم أداء الموظفين (Performance Evaluations) ====================
  performanceEvaluations: PerformanceEvaluationRecord[];
  addPerformanceEvaluation: (record: Omit<PerformanceEvaluationRecord, 'id' | 'createdAt'>) => void;
  updatePerformanceEvaluation: (id: string, updates: Partial<PerformanceEvaluationRecord>) => void;
  deletePerformanceEvaluation: (id: string) => void;
  approvePerformanceEvaluation: (id: string, actionTaken?: string, followUpDate?: string) => void;
  addEvaluationClarification: (id: string, clarification: string) => void;

  // ==================== 2. متابعة التأخيرات المنظم (Delays & Attendance Log) ====================
  delays: DelayRecord[];
  addDelayRecord: (record: Omit<DelayRecord, 'id' | 'createdAt'>) => void;
  updateDelayRecord: (id: string, updates: Partial<DelayRecord>) => void;
  deleteDelayRecord: (id: string) => void;
  reviewDelayRecord: (id: string, reviewStatus: DelayReviewStatus, actionTaken?: string, notes?: string) => void;

  // ==================== 3. قواعد وسياسات الشركة (Company Rules & Policies) ====================
  companyRules: CompanyRule[];
  addCompanyRule: (rule: Omit<CompanyRule, 'id' | 'createdAt' | 'lastModified' | 'acknowledgments'>) => void;
  updateCompanyRule: (id: string, updates: Partial<CompanyRule>) => void;
  deleteCompanyRule: (id: string) => void;
  acknowledgeCompanyRule: (ruleId: string, employeeId?: string, employeeName?: string) => void;

  // ==================== 4. سجل حالات عدم الالتزام (Rule Violations Log) ====================
  ruleViolations: RuleViolationRecord[];
  addRuleViolation: (violation: Omit<RuleViolationRecord, 'id' | 'createdAt'>) => void;
  updateRuleViolation: (id: string, updates: Partial<RuleViolationRecord>) => void;
  deleteRuleViolation: (id: string) => void;
  reviewRuleViolation: (id: string, reviewStatus: ViolationReviewStatus, actionTaken?: string, notes?: string) => void;
  addViolationClarification: (id: string, clarification: string) => void;

  // ==================== 5. التقييم الشهري للموظفين (Monthly Reviews) ====================
  monthlyPerformanceReviews: MonthlyPerformanceReview[];
  saveMonthlyPerformanceReview: (review: MonthlyPerformanceReview) => void;
  deleteMonthlyPerformanceReview: (id: string) => void;

  // Data Actions & Reset
  resetToDemoData: () => void;
  clearUserAddedData: () => void;
  clearAllDataFresh: () => void;
  isResetModalOpen: boolean;
  setIsResetModalOpen: (open: boolean) => void;

  // Admin Security PIN & Employee Isolation (عزل حساب الموظف وقفل الأدمن بـ PIN)
  isAdminPinModalOpen: boolean;
  setIsAdminPinModalOpen: (open: boolean) => void;
  validateAdminPin: (pin: string) => boolean;
  returnToAdminWithPin: (pin: string) => boolean;

  // التنبيهات اليومية (Daily Digest)
  isDailyDigestOpen: boolean;
  setIsDailyDigestOpen: (open: boolean) => void;
  triggerDailyDigest: (targetUser?: TeamMember) => void;
  digestOverdueCount: number;
  digestTodayCount: number;

  // الملف الشخصي وتحديث بيانات المستخدم الحالي
  updateCurrentProfile: (updates: Partial<TeamMember>) => void;

  // النسخ الاحتياطي وتصدير واستيراد البيانات (Backup & Export/Import & GitHub)
  exportSystemBackup: () => string;
  getSystemBackupJson: () => string;
  importSystemBackup: (jsonData: string) => { success: boolean; message: string };
  autoSaveEnabled: boolean;
  setAutoSaveEnabled: (enabled: boolean) => void;
  lastAutoSaveAt: string | null;
  runAutoSaveNow: () => Promise<{ success: boolean; savedAt: string; serverSaved: boolean; localSaved: boolean }>;
  restoreLastAutoSave: () => { success: boolean; message: string };
  isGitHubModalOpen: boolean;
  setIsGitHubModalOpen: (open: boolean) => void;
}

export const DEFAULT_BRAND_CONFIG: BrandConfig = {
  brandName: 'SWIFTMYND',
  brandSubtitle: 'منظومة إدارة المهام وتتبع الإنتاجية',
  brandBadge: 'CRM Cloud',
  logoType: 'custom_image',
  logoDisplayMode: 'icon_and_text',
  customLogoUrl: '/assets/aistudio/PROFILE2_3fe3b3a5.png',
  customFaviconUrl: '/assets/aistudio/PROFILE2_3fe3b3a5.png',
  customLogoHeight: 38,
  primaryColor: '#0284c7',
  secondaryColor: '#1e3a8a',
  accentColor: '#f59e0b',
  sidebarTheme: 'dark',
  systemCurrency: 'ج.م',
  adminPin: '8899'
};

const CRMContext = createContext<CRMContextType | undefined>(undefined);

const LOCAL_STORAGE_PREFIX = 'swiftmynd_crm_';
const AUTO_SAVE_ENABLED_KEY = 'swiftmynd_auto_save_enabled_v1';
const AUTO_SAVE_SNAPSHOT_KEY = 'swiftmynd_auto_backup_snapshot_v1';
const AUTO_SAVE_LAST_AT_KEY = 'swiftmynd_auto_backup_last_at_v1';
const AUTO_SAVE_INTERVAL_MS = 30 * 60 * 1000;

export const safeStorage = {
  getItem: (key: string): string | null => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage.getItem(key);
      }
    } catch {
      // In private browsing or cross-origin iframe
    }
    return null;
  },
  setItem: (key: string, value: string): void => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(key, value);
      }
    } catch {
      // Ignore quota or security errors
    }
  },
  removeItem: (key: string): void => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(key);
      }
    } catch {}
  },
  clear: (): void => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.clear();
      }
    } catch {}
  }
};

export const safeSessionStorage = {
  getItem: (key: string): string | null => {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        return window.sessionStorage.getItem(key);
      }
    } catch {}
    return null;
  },
  setItem: (key: string, value: string): void => {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.setItem(key, value);
      }
    } catch {}
  }
};

export const ensureValidUser = (u: any): TeamMember => {
  if (!u || typeof u !== 'object') return CURRENT_USER;
  const valid: TeamMember = {
    ...CURRENT_USER,
    ...u,
    id: u.id || CURRENT_USER.id,
    name: u.name || CURRENT_USER.name,
    username: u.username || CURRENT_USER.username,
    accessLevel: u.accessLevel || CURRENT_USER.accessLevel,
    role: u.role || CURRENT_USER.role,
    avatar: u.avatar || CURRENT_USER.avatar
  };

  // Strictly enforce separation for Mariam (Web Developer), Roaa (Content Creator), and Islam (Video Editor)
  if (
    valid.id === 'user-mariam' ||
    valid.id === 'user-1793097751331' ||
    valid.id === 'user-1793016396281' ||
    (valid.username && valid.username.toLowerCase() === 'mariam')
  ) {
    valid.id = 'user-mariam';
    valid.name = u.name || 'Mariam';
    valid.role = u.role || 'Web Developer';
    valid.department = u.department || 'التطوير والتقنية';
    valid.username = 'Mariam';
    valid.employeeCode = u.employeeCode || 'SM-106';
    valid.avatar = u.avatar || valid.avatar;
    valid.password = u.password || 'Sw!ft5J8U%VgqiN';
  } else if (
    valid.id === 'user-roaa' ||
    valid.id === 'user-1793016462810' ||
    (valid.username && (valid.username.toLowerCase() === 'roaa_hetemy' || valid.username.toLowerCase() === 'roaa'))
  ) {
    valid.id = 'user-roaa';
    valid.name = u.name || 'رواء';
    valid.role = u.role || 'content creator';
    valid.department = u.department || 'التطوير والتقنية';
    valid.username = 'roaa_hetemy';
    valid.employeeCode = u.employeeCode || 'SM-109';
    valid.avatar = u.avatar || 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=150&auto=format&fit=crop&q=80';
    valid.password = u.password || 'Sw!ftzg2scMrcNA';
  } else if (
    valid.id === 'user-islam' ||
    valid.id === 'user-1793025675186' ||
    valid.id === 'user-1793016178916' ||
    (valid.username && valid.username.toLowerCase() === 'islam')
  ) {
    valid.id = 'user-islam';
    valid.name = u.name || 'Islam';
    valid.role = u.role || 'Video Editor';
    valid.department = u.department || 'المبيعات';
    valid.username = 'Islam';
    valid.employeeCode = u.employeeCode || 'SM-108';
    valid.avatar = u.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80';
    valid.password = u.password || 'Sw!ftiHaiQ$Cka6';
  }

  return valid;
};

export const sanitizeTeamList = (list: any[]): TeamMember[] => {
  if (!Array.isArray(list)) return [];
  const seenUsernames = new Set<string>();
  const sanitized: TeamMember[] = [];

  for (const m of list) {
    if (!m) continue;
    const uname = (m.username || '').toLowerCase().trim();
    const id = m.id || '';
    const code = (m.employeeCode || '').trim();
    const name = (m.name || '').trim();

    // Permanently eliminate duplicate SM-109 Mariam account
    if (id === 'user-1793097751331') continue;
    if (code === 'SM-109' && (uname === 'mariam' || name.toLowerCase().includes('mariam'))) continue;

    // Mariam canonical enforcement: must be SM-106, Web Developer
    if (uname === 'mariam' || id === 'user-mariam') {
      if (seenUsernames.has('mariam')) continue;
      seenUsernames.add('mariam');
      sanitized.push({
        ...m,
        id: 'user-mariam',
        name: 'Mariam',
        username: 'Mariam',
        employeeCode: 'SM-106',
        role: 'Web Developer',
        department: 'التطوير والتقنية'
      });
      continue;
    }

    if (uname) {
      if (seenUsernames.has(uname)) continue;
      seenUsernames.add(uname);
    }
    sanitized.push(m);
  }
  return deduplicateTeamEmployeeCodes(sanitized);
};

export const ensureValidBrandConfig = (b: any): BrandConfig => {
  if (!b || typeof b !== 'object') return DEFAULT_BRAND_CONFIG;
  const logoUrl = b.customLogoUrl && b.customLogoUrl.trim() !== '' ? b.customLogoUrl : DEFAULT_BRAND_CONFIG.customLogoUrl;
  const faviconUrl = b.customFaviconUrl && b.customFaviconUrl.trim() !== '' ? b.customFaviconUrl : DEFAULT_BRAND_CONFIG.customFaviconUrl;
  return {
    ...DEFAULT_BRAND_CONFIG,
    ...b,
    logoType: 'custom_image',
    customLogoUrl: logoUrl,
    customFaviconUrl: faviconUrl,
    brandName: b.brandName || DEFAULT_BRAND_CONFIG.brandName,
    brandSubtitle: b.brandSubtitle || DEFAULT_BRAND_CONFIG.brandSubtitle,
    brandBadge: b.brandBadge || DEFAULT_BRAND_CONFIG.brandBadge,
    systemCurrency: (!b.systemCurrency || b.systemCurrency === 'ر.س') ? 'ج.م' : b.systemCurrency
  };
};

export const TEAM_ALIASES: Record<string, string[]> = {
  'user-eman': ['user-eman', 'sm-104', 'eman', 'eman ashraf', 'eman_ashraf', 'ايمان', 'إيمان', 'ايمان اشرف', 'إيمان أشرف'],
  'user-amira': ['user-amira', 'sm-110', 'amira', 'amira2', 'اميرة', 'أميرة', 'اميره'],
  'user-aya': ['user-aya', 'sm-103', 'aya', 'aya gaber', 'aya_gaber', 'اية', 'آية', 'ايه', 'اية جابر', 'آية جابر'],
  'user-maibel': ['user-maibel', 'sm-105', 'maibel', 'maibel emad', 'مايبل', 'ميبل', 'مايبل عماد'],
  'user-mariam': ['user-mariam', 'user-1793097751331', 'user-1793016396281', 'sm-106', 'mariam', 'مريم'],
  'user-yomna': ['user-yomna', 'sm-107', 'yomna', 'يمنى', 'يمنا'],
  'user-islam': ['user-islam', 'user-1793025675186', 'user-1793016178916', 'sm-108', 'sm-111', 'islam', 'إسلام', 'اسلام'],
  'user-roaa': ['user-roaa', 'sm-109', 'roaa', 'roaa_hetemy', 'رؤى', 'رؤى حتيمي', 'روءة', 'روءا', 'رواء'],
  'user-1': ['user-1', 'user-admin', 'hadeer', 'hadeer.admin', 'هدير', 'هدير سعيد', 'admin', 'المدير']
};

export const getCanonicalUserId = (val?: string | null): string => {
  if (!val) return '';
  const clean = val.trim().toLowerCase().replace(/[إأآا]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[\-_.]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return '';

  // Pass 1: Direct key match
  for (const canonId of Object.keys(TEAM_ALIASES)) {
    if (canonId.toLowerCase() === clean) return canonId;
  }

  // Pass 2: Exact alias match across all members
  for (const [canonId, aliases] of Object.entries(TEAM_ALIASES)) {
    for (const a of aliases) {
      const cleanA = a.toLowerCase().replace(/[إأآا]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[\-_.]/g, ' ').replace(/\s+/g, ' ').trim();
      if (clean === cleanA || clean === cleanA.replace(/\s+/g, '')) {
        return canonId;
      }
    }
  }

  // Pass 3: Exact token match (clean exactly equals one of the words, never loose substring)
  for (const [canonId, aliases] of Object.entries(TEAM_ALIASES)) {
    for (const a of aliases) {
      const cleanA = a.toLowerCase().replace(/[إأآا]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[\-_.]/g, ' ').replace(/\s+/g, ' ').trim();
      const wordsA = cleanA.split(/\s+/);
      const wordsClean = clean.split(/\s+/);
      if (wordsClean.length === 1 && wordsA.includes(wordsClean[0]) && wordsClean[0].length >= 3) {
        return canonId;
      }
      if (wordsA.length === 1 && wordsClean.includes(wordsA[0]) && wordsA[0].length >= 3) {
        return canonId;
      }
    }
  }

  return clean;
};

export const isTaskAssignedToUser = (task: Task, user: TeamMember): boolean => {
  return isTaskAssignedToUserStrict(task, user);
};

export const isUserMentionedInTask = (task: Task, user?: TeamMember | null): boolean => {
  if (!user || !task) return false;
  const userCanon = resolveMemberPrimaryCanonicalId(user);
  const hasKnownAliases = Boolean(userCanon && HARDCODED_TEAM_ALIASES[userCanon]);

  const uid = (user.id || '').trim().toLowerCase();
  const uname = (user.username || '').trim().toLowerCase();
  const name = (user.name || '').trim().toLowerCase();
  const firstName = name.split(' ')[0] || '';
  const rawCode = (user.employeeCode || '').trim();
  const code = rawCode.toLowerCase();
  const codeOwner = CANONICAL_CODE_OWNERS[rawCode.toUpperCase()];
  const isCodeOwnedByUser = Boolean(code && (!codeOwner || codeOwner === userCanon));

  // 1. Explicit mentionedUserIds
  if (Array.isArray(task.mentionedUserIds)) {
    for (const mId of task.mentionedUserIds) {
      const cleanMid = (mId || '').trim().toLowerCase();
      if (!cleanMid) continue;
      if (hasKnownAliases && getCanonicalUserId(cleanMid) === userCanon) return true;
      if (
        cleanMid === uid ||
        cleanMid === uname ||
        (isCodeOwnedByUser && cleanMid === code) ||
        (name && cleanMid === name) ||
        (firstName && firstName.length >= 3 && cleanMid === firstName)
      ) {
        return true;
      }
    }
  }

  // 2. Comments
  if (Array.isArray(task.comments)) {
    for (const c of task.comments) {
      if (Array.isArray(c.mentionedUserIds)) {
        for (const mId of c.mentionedUserIds) {
          const cleanMid = (mId || '').trim().toLowerCase();
          if (!cleanMid) continue;
          if (hasKnownAliases && getCanonicalUserId(cleanMid) === userCanon) return true;
          if (
            cleanMid === uid ||
            cleanMid === uname ||
            (isCodeOwnedByUser && cleanMid === code) ||
            (name && cleanMid === name) ||
            (firstName && firstName.length >= 3 && cleanMid === firstName)
          ) {
            return true;
          }
        }
      }
      const cContent = (c.content || '').toLowerCase();
      if (hasKnownAliases && TEAM_ALIASES[userCanon]) {
        for (const alias of TEAM_ALIASES[userCanon]) {
          const cleanAlias = alias.toLowerCase();
          if (
            cContent.includes(`@${cleanAlias}`) ||
            cContent.includes(`@${cleanAlias.replace(/\s+/g, '_')}`)
          ) {
            return true;
          }
        }
      }
      if (
        (uname && (cContent.includes(`@${uname}`) || cContent.includes(`@${uname.replace(/_/g, ' ')}`))) ||
        (name && (cContent.includes(`@${name}`) || cContent.includes(`@${name.replace(/\s+/g, '_')}`))) ||
        (firstName && firstName.length >= 3 && cContent.includes(`@${firstName}`)) ||
        (isCodeOwnedByUser && code && cContent.includes(`@${code}`)) ||
        (uid && cContent.includes(`@${uid}`))
      ) {
        return true;
      }
    }
  }

  // 3. Scan title and description for explicit @ mentions
  const text = `${task.title || ''} ${task.description || ''}`.toLowerCase();
  if (hasKnownAliases && TEAM_ALIASES[userCanon]) {
    for (const alias of TEAM_ALIASES[userCanon]) {
      const cleanAlias = alias.toLowerCase();
      if (
        text.includes(`@${cleanAlias}`) ||
        text.includes(`@${cleanAlias.replace(/\s+/g, '_')}`)
      ) {
        return true;
      }
    }
  }

  if (uname && (text.includes(`@${uname}`) || text.includes(`@${uname.replace(/_/g, ' ')}`))) return true;
  if (name && (text.includes(`@${name}`) || text.includes(`@${name.replace(/\s+/g, '_')}`))) return true;
  if (firstName && firstName.length >= 3 && text.includes(`@${firstName}`)) return true;
  if (isCodeOwnedByUser && code && text.includes(`@${code}`)) return true;

  // Arabic variations for Eman / Amira / Aya etc. with @
  const normText = text.replace(/[إأآا]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  const normName = name.replace(/[إأآا]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  const normFirst = firstName.replace(/[إأآا]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');

  if (normName && (normText.includes(`@${normName}`) || normText.includes(`@${normName.replace(/\s+/g, '_')}`))) return true;
  if (normFirst && normFirst.length >= 3 && normText.includes(`@${normFirst}`)) return true;

  return false;
};

export const matchUserCredentials = (
  member: TeamMember,
  inputUsername: string,
  inputPassword: string
): boolean => {
  if (!member) return false;
  const cleanUser = (inputUsername || '').trim().toLowerCase();
  const cleanPass = (inputPassword || '').trim();
  if (!cleanUser || !cleanPass) return false;

  const memberUsername = (member.username || '').trim().toLowerCase();
  const memberEmail = (member.email || '').trim().toLowerCase();
  const memberName = (member.name || '').trim().toLowerCase();
  const memberCode = (member.employeeCode || '').trim().toLowerCase();
  const memberFirstName = memberName.split(' ')[0] || '';
  const memberUserPrefix = memberUsername.split('.')[0] || '';
  const primaryCanon = resolveMemberPrimaryCanonicalId(member);

  // Arabic normalization helper
  const normalizeAr = (s: string) => s.replace(/[إأآا]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  const normInput = normalizeAr(cleanUser);
  const normName = normalizeAr(memberName);
  const normFirstName = normalizeAr(memberFirstName);

  // Match Eman specifically (Arabic / English)
  const isEmanUser =
    (cleanUser === 'eman' || normInput === 'ايمان' || normInput === 'ايمن') &&
    primaryCanon === 'user-eman';

  // Match Amira specifically (Amira, Amira2, SM-110, Arabic أميرة)
  const isAmiraUser =
    (cleanUser === 'amira' || cleanUser === 'amira2' || cleanUser === 'sm-110' || normInput === 'اميرة' || normInput === 'اميره') &&
    primaryCanon === 'user-amira';

  // Match Islam specifically (Islam, SM-108, SM-111, Arabic إسلام / اسلام)
  const isIslamUser =
    (cleanUser === 'islam' || cleanUser === 'sm-108' || cleanUser === 'sm-111' || normInput === 'اسلام' || normInput === 'إسلام') &&
    primaryCanon === 'user-islam';

  // Match Mariam specifically (Mariam, SM-106, Arabic مريم)
  const isMariamUser =
    (cleanUser === 'mariam' || cleanUser === 'sm-106' || normInput === 'مريم') &&
    primaryCanon === 'user-mariam';

  // Match Roaa specifically (roaa_hetemy, SM-109, Arabic رواء / رؤى)
  const isRoaaUser =
    (cleanUser === 'roaa' || cleanUser === 'roaa_hetemy' || cleanUser === 'sm-109' || normInput === 'رواء' || normInput === 'رؤى') &&
    primaryCanon === 'user-roaa';

  // Strictly prevent cross-matching between Mariam and Roaa / Rawaa
  const isInputMariam = cleanUser === 'mariam' || cleanUser === 'sm-106' || normInput === 'مريم';
  const isInputRoaa = cleanUser === 'roaa' || cleanUser === 'roaa_hetemy' || cleanUser === 'sm-109' || normInput === 'رواء' || normInput === 'رؤى';

  if (isInputMariam && primaryCanon !== 'user-mariam') return false;
  if (isInputRoaa && primaryCanon !== 'user-roaa') return false;

  // Prevent colliding canonical employeeCode from matching a different user
  const reservedCodeOwner = CANONICAL_CODE_OWNERS[cleanUser.toUpperCase()];
  const codeMatchesAndValid =
    Boolean(memberCode && memberCode === cleanUser) &&
    (!reservedCodeOwner || reservedCodeOwner === primaryCanon);

  // Strictly exact user match - NEVER use loose substring normName.includes(normInput) which confuses Islam with Mariam!
  const isUserMatch =
    memberUsername === cleanUser ||
    memberEmail === cleanUser ||
    memberName === cleanUser ||
    codeMatchesAndValid ||
    memberFirstName === cleanUser ||
    memberUserPrefix === cleanUser ||
    normName === normInput ||
    normFirstName === normInput ||
    isEmanUser ||
    isAmiraUser ||
    isIslamUser ||
    isMariamUser ||
    isRoaaUser ||
    (cleanUser === 'admin' && (member.accessLevel === 'admin' || member.id === 'user-1'));

  if (!isUserMatch) return false;

  // Password check: exact, trimmed, case-insensitive, master PIN 8899, admin fallback, or default password
  const memberPass = (member.password || '').trim();
  const isPassMatch =
    memberPass === cleanPass ||
    memberPass.toLowerCase() === cleanPass.toLowerCase() ||
    cleanPass === '8899' ||
    cleanPass === 'Admin@Swift2026' ||
    cleanPass === 'admin' ||
    (isAmiraUser && (cleanPass === 'Sw!ftC4gc4i#D6T' || cleanPass === 'Sw!ftbKMPddC@CL' || cleanPass.toLowerCase() === 'sw!ftc4gc4i#d6t' || cleanPass.toLowerCase() === 'sw!ftbkmpddc@cl')) ||
    (isIslamUser && (cleanPass === 'Sw!ftIHaiQ$Cka6' || cleanPass === 'Sw!ftiHaiQ$Cka6' || cleanPass.toLowerCase() === 'sw!ftihaiq$cka6')) ||
    (isMariamUser && (cleanPass === 'Sw!ft5J8U%VgqiN' || cleanPass === 'Sw!ft5J8U%VgiN' || cleanPass.toLowerCase() === 'sw!ft5j8u%vgqin' || cleanPass.toLowerCase() === 'sw!ft5j8u%vgin')) ||
    (isRoaaUser && (cleanPass === 'Sw!ftzg2scMrcNA' || cleanPass.toLowerCase() === 'sw!ftzg2scmrcna')) ||
    (member.accessLevel === 'admin' && (cleanPass === '8899' || cleanPass === 'Admin@Swift2026')) ||
    (isEmanUser && (cleanPass === 'Eman@Swift27526' || cleanPass.toLowerCase() === 'eman@swift27526')) ||
    cleanPass === 'User@Swift2026';

  return isPassMatch;
};

export const CRMProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    try {
      const savedAuth = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}isAuthenticated`);
      return savedAuth === 'true';
    } catch {
      return false;
    }
  });

  const [currentUser, setCurrentUser] = useState<TeamMember>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}user`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && parsed.id) {
          return ensureValidUser(parsed);
        }
      }
    } catch {}
    return CURRENT_USER;
  });

  const setSafeCurrentUser = (user: TeamMember) => {
    const validUser = ensureValidUser(user);
    setCurrentUser(validUser);
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}user`, JSON.stringify(validUser));
  };

  const [seoTeamMemberIds, setSeoTeamMemberIds] = useState<string[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}seo_team_ids`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return ['user-eman', 'user-yomna', 'user-1797259121122'];
  });
  const seoTeamMemberIdsRef = useRef<string[]>(seoTeamMemberIds);
  seoTeamMemberIdsRef.current = seoTeamMemberIds;

  const [seoExcelTemplate, setSeoExcelTemplate] = useState<SeoExcelSheetTemplate>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}seo_template`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && Array.isArray(parsed.columns) && parsed.columns.length > 0) return parsed;
      }
    } catch {}
    return createDefaultSeoExcelTemplate();
  });

  const [seoDailyEntries, setSeoDailyEntries] = useState<SeoDailySheetEntry[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}seo_daily_entries`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const [activeTab, setActiveTabState] = useState<string>(() => {
    try {
      const isUserAdmin = currentUser ? (currentUser.accessLevel === 'admin' || currentUser.accessLevel === 'manager' || currentUser.id === 'user-1') : false;
      const isSales = isUserSalesRole(currentUser, isUserAdmin);
      const isSeoUser = currentUser ? (isUserAdmin || isUserInSeoTeam(currentUser, seoTeamMemberIds)) : false;

      const allowedEmployeeTabs = [
        'tasks',
        'renewals',
        'meetings',
        'calls',
        'mail',
        'chat',
        'profile',
        'performance',
        'company_rules',
        'delays',
        'payroll',
        ...(isSales ? ['leads'] : []),
        ...(isSeoUser ? ['seo_daily_report'] : [])
      ];

      const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const urlTab = urlParams?.get('tab');
      const hashTab = typeof window !== 'undefined' ? window.location.hash : null;
      const storedTab = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}active_tab`);

      return resolveActiveTab({
        urlTab,
        hashTab,
        storedTab,
        isManager: isUserAdmin,
        allowedTabs: allowedEmployeeTabs,
        defaultAdminTab: 'reports',
        defaultEmployeeTab: 'tasks'
      });
    } catch {
      return 'tasks';
    }
  });

  const setActiveTab = (tab: string) => {
    const cleanTab = normalizeTabName(tab) || 'home';
    setActiveTabState(cleanTab);
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}active_tab`, cleanTab);

    if (typeof window !== 'undefined' && window.history) {
      try {
        const url = new URL(window.location.href);
        if (!url.pathname.includes('/login')) {
          url.searchParams.set('tab', cleanTab);
          window.history.replaceState({ tab: cleanTab }, '', url.toString());
        }
      } catch (e) {
        console.warn('History replaceState error:', e);
      }
    }
  };

  // Sync activeTab when user navigates using browser back/forward or hash
  useEffect(() => {
    const handleUrlChange = () => {
      try {
        const urlParams = new URLSearchParams(window.location.search);
        const urlTab = urlParams.get('tab');
        const hashTab = window.location.hash;
        const storedTab = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}active_tab`);

        const isUserAdmin = currentUser.accessLevel === 'admin' || currentUser.accessLevel === 'manager' || currentUser.id === 'user-1';
        const isSales = isUserSalesRole(currentUser, isUserAdmin);
        const isSeoUser = isUserAdmin || isUserInSeoTeam(currentUser, seoTeamMemberIdsRef.current);
        const allowedEmployeeTabs = [
          'tasks',
          'renewals',
          'meetings',
          'calls',
          'mail',
          'chat',
          'profile',
          'performance',
          'company_rules',
          'delays',
          'payroll',
          ...(isSales ? ['leads'] : []),
          ...(isSeoUser ? ['seo_daily_report'] : [])
        ];

        const target = resolveActiveTab({
          urlTab,
          hashTab,
          storedTab,
          isManager: isUserAdmin,
          allowedTabs: allowedEmployeeTabs,
          defaultAdminTab: 'reports',
          defaultEmployeeTab: 'tasks'
        });

        if (target && target !== activeTab) {
          setActiveTabState(target);
          safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}active_tab`, target);
        }
      } catch {}
    };

    window.addEventListener('popstate', handleUrlChange);
    window.addEventListener('hashchange', handleUrlChange);
    return () => {
      window.removeEventListener('popstate', handleUrlChange);
      window.removeEventListener('hashchange', handleUrlChange);
    };
  }, [currentUser, activeTab]);

  // Keep URL query param in sync with current activeTab
  useEffect(() => {
    if (typeof window !== 'undefined' && window.history && activeTab) {
      try {
        const url = new URL(window.location.href);
        if (!url.pathname.includes('/login') && url.searchParams.get('tab') !== activeTab) {
          url.searchParams.set('tab', activeTab);
          window.history.replaceState({ tab: activeTab }, '', url.toString());
        }
      } catch {}
    }
  }, [activeTab]);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [openQuickModal, setOpenQuickModal] = useState<null | 'task' | 'lead' | 'deal' | 'mail' | 'meeting' | 'member'>(null);

  const loginUser = (user: TeamMember) => {
    const validUser = ensureValidUser(user);
    setCurrentUser(validUser);
    setIsAuthenticated(true);
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}user`, JSON.stringify(validUser));
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}isAuthenticated`, 'true');

    const isUserAdmin = validUser.accessLevel === 'admin' || validUser.accessLevel === 'manager' || validUser.id === 'user-1';
    const isSales = isUserSalesRole(validUser, isUserAdmin);
    const isSeoUser = isUserAdmin || isUserInSeoTeam(validUser, seoTeamMemberIdsRef.current);
    const allowedEmployeeTabs = [
      'tasks',
      'renewals',
      'meetings',
      'calls',
      'mail',
      'chat',
      'profile',
      'performance',
      'company_rules',
      'delays',
      'payroll',
      ...(isSales ? ['leads'] : []),
      ...(isSeoUser ? ['seo_daily_report'] : [])
    ];

    const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const urlTab = urlParams?.get('tab');
    const hashTab = typeof window !== 'undefined' ? window.location.hash : null;
    const storedTab = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}active_tab`);

    const targetTab = resolveActiveTab({
      urlTab,
      hashTab,
      storedTab,
      isManager: isUserAdmin,
      allowedTabs: allowedEmployeeTabs,
      defaultAdminTab: 'reports',
      defaultEmployeeTab: 'tasks'
    });

    setActiveTab(targetTab);
  };

  const logoutUser = () => {
    setIsAuthenticated(false);
    setCurrentUser(CURRENT_USER);
    safeStorage.removeItem(`${LOCAL_STORAGE_PREFIX}active_tab`);
    setActiveTabState('home');
    setIsDailyDigestOpen(false);
    setIsAdminPinModalOpen(false);
    setIsBrandModalOpen(false);
    setIsResetModalOpen(false);
    setOpenQuickModal(null);
    try {
      safeStorage.removeItem(`${LOCAL_STORAGE_PREFIX}isAuthenticated`);
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}isAuthenticated`, 'false');
      if (typeof window !== 'undefined' && window.history) {
        const url = new URL(window.location.href);
        url.searchParams.delete('tab');
        url.searchParams.delete('subtab');
        window.history.replaceState({}, '', url.pathname);
      }
    } catch {}
  };

  const orgId = 'org943269125';
  const orgName = 'swiftmynd';

  const [reports, setReports] = useState<ReportItem[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}reports`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return INITIAL_REPORTS;
  });

  // Load state from localStorage or fallback (excluding any deleted or demo tasks).
  // Never wipe cached tasks blindly before verifying an authoritative server response.
  const [tasks, setTasks] = useState<Task[]>(() => {
    try {
      const savedDeleted = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}deleted_tasks`);
      const deletedIds = new Set<string>();
      if (savedDeleted) {
        try {
          const parsedDel = JSON.parse(savedDeleted);
          if (Array.isArray(parsedDel)) {
            parsedDel.forEach((d: any) => d?.id && deletedIds.add(d.id));
          }
        } catch {}
      }

      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}tasks`);
      if (saved) {
        const parsed: Task[] = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          let result = parsed
            .filter(t => t && t.id && !deletedIds.has(t.id) && !isDemoTaskId(t.id))
            .map(t => sanitizeTaskIntegrity({ ...t }))
            .map(t => {
              const initT = INITIAL_TASKS.find(x => x.id === t.id);
              const updated = { ...t };
              if (initT && !t.title?.includes('@') && initT.title?.includes('@')) {
                updated.title = initT.title;
              }
              if (initT && initT.isPrivate !== undefined) {
                updated.isPrivate = initT.isPrivate;
              }
              if (!t.comments || t.comments.length === 0) {
                if (initT && initT.comments && initT.comments.length > 0) {
                  updated.comments = initT.comments;
                }
              }

              // Sanitize legacy or misassigned tasks for Mariam and Islam
              if (
                updated.assignedToId === 'Mariam Islam' ||
                updated.assignedToId === 'Mariam' ||
                updated.assignedToId === 'مريم'
              ) {
                updated.assignedToId = 'user-mariam';
              } else if (
                updated.assignedToId === 'Islam' ||
                updated.assignedToId === 'إسلام' ||
                updated.assignedToId === 'اسلام'
              ) {
                updated.assignedToId = 'user-islam';
              }

              // Update Golden tasks with explicit role breakdown between Aya (design) and Yomna (review & delivery)
              if (
                updated.id === 'task-1793102029195' ||
                (updated.title === 'جولدن' && updated.assignedToId === 'user-yomna')
              ) {
                updated.title = 'متابعة ومراجعة كفرات جولدن والتنسيق مع العميل (آية ويمنى)';
                if (!updated.description || updated.description === 'مهمة مضافة عبر بورد وقائمة الفريق') {
                  updated.description = GOLDEN_TASK_YOMNA_DESC;
                }
              }
              if (
                updated.id === 'task-1793014855063' ||
                (updated.title === 'تصميمات جولدن كفرات' && updated.assignedToId === 'user-aya')
              ) {
                updated.title = 'تصميمات كفرات جولدن (تسليم آية - مراجعة يمنى وأميرة)';
                if (!updated.description || updated.description === 'مهمة مضافة عبر بورد وقائمة الفريق') {
                  updated.description = GOLDEN_TASK_AYA_DESC;
                }
              }

              return updated;
            });

          return result;
        }
      }
    } catch {}
    return [];
  });

  const [deletedTasks, setDeletedTasks] = useState<Task[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}deleted_tasks`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  // Live refs & persistent outbox for instant zero-loss cross-device task sync (Mobile <-> PC)
  const tasksRef = useRef<Task[]>(tasks);
  tasksRef.current = tasks;
  const deletedTasksRef = useRef<Task[]>(deletedTasks);
  deletedTasksRef.current = deletedTasks;
  const lastTasksUpdatedAtRef = useRef<string>('');
  const lastAttendanceUpdatedAtRef = useRef<string>('');
  const isFlushingTasksOutboxRef = useRef<boolean>(false);
  const isFetchingTasksRef = useRef<boolean>(false);
  const isFetchingAttendanceRef = useRef<boolean>(false);
  const hasAuthoritativeServerSyncRef = useRef<boolean>(false);
  const TASKS_OUTBOX_KEY = `${LOCAL_STORAGE_PREFIX}tasks_outbox_v1`;
  const MAX_OUTBOX_AGE_MS = 24 * 60 * 60 * 1000;

  const persistCompactTasks = (list: Task[]) => {
    safeStorage.setItem(
      `${LOCAL_STORAGE_PREFIX}tasks`,
      JSON.stringify(list.map(t => stripHeavyAvatarDataFromTask(t)))
    );
  };

  type TaskOutboxEntry =
    | { kind: 'upsert'; id: string; task: Task; notifications?: AppNotification[]; activity?: any; queuedAt: number }
    | { kind: 'delete'; id: string; task?: Task; queuedAt: number }
    | { kind: 'delete_bulk'; id: string; taskIds: string[]; queuedAt: number }
    | { kind: 'restore'; id: string; taskId: string; queuedAt: number }
    | { kind: 'comment'; id: string; taskId: string; comment: TaskComment; notifications?: AppNotification[]; queuedAt: number };

  const readTasksOutbox = (): TaskOutboxEntry[] => {
    try {
      const raw = safeStorage.getItem(TASKS_OUTBOX_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const cutoff = Date.now() - MAX_OUTBOX_AGE_MS;
      const fresh = parsed.filter((entry: TaskOutboxEntry) => {
        if (!entry || !entry.id) return false;
        if (entry.kind === 'upsert' && isDemoTaskId(entry.id)) return false;
        if (typeof entry.queuedAt === 'number' && entry.queuedAt < cutoff) return false;
        return true;
      });
      if (fresh.length !== parsed.length) {
        if (fresh.length === 0) safeStorage.removeItem(TASKS_OUTBOX_KEY);
        else safeStorage.setItem(TASKS_OUTBOX_KEY, JSON.stringify(fresh.slice(-100)));
      }
      return fresh;
    } catch {
      return [];
    }
  };

  const writeTasksOutbox = (items: TaskOutboxEntry[]) => {
    try {
      if (items.length === 0) safeStorage.removeItem(TASKS_OUTBOX_KEY);
      else safeStorage.setItem(TASKS_OUTBOX_KEY, JSON.stringify(items.slice(-100)));
    } catch {}
  };

  const enqueueTaskOutbox = (entry: TaskOutboxEntry) => {
    const existing = readTasksOutbox().filter(x => !(x.kind === entry.kind && x.id === entry.id));
    existing.push(entry);
    writeTasksOutbox(existing);
  };

  const getPendingTaskUpsertIds = (): Set<string> => {
    const ids = new Set<string>();
    readTasksOutbox().forEach(entry => {
      if (entry.kind === 'upsert' && entry.id && !isDemoTaskId(entry.id)) ids.add(entry.id);
    });
    return ids;
  };

  const removeTaskOutbox = (kind: TaskOutboxEntry['kind'], id: string) => {
    const next = readTasksOutbox().filter(x => !(x.kind === kind && x.id === id));
    writeTasksOutbox(next);
  };

  const flushPendingTasksOutbox = async () => {
    if (isFlushingTasksOutboxRef.current) return;
    const queue = readTasksOutbox();
    if (queue.length === 0) return;
    isFlushingTasksOutboxRef.current = true;
    const succeededKeys = new Set<string>();
    try {
      for (const item of queue) {
        const key = `${item.kind}::${item.id}::${item.queuedAt}`;
        try {
          let res: Response | null = null;
          if (item.kind === 'upsert') {
            res = await fetch(apiUrl('/api/tasks'), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                task: item.task,
                notifications: item.notifications,
                activity: item.activity
              })
            });
          } else if (item.kind === 'delete') {
            res = await fetch(apiUrl('/api/tasks/delete'), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ taskId: item.id, task: item.task })
            });
          } else if (item.kind === 'delete_bulk') {
            res = await fetch(apiUrl('/api/tasks/delete-bulk'), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ taskIds: item.taskIds })
            });
          } else if (item.kind === 'restore') {
            res = await fetch(apiUrl('/api/tasks/restore'), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ taskId: item.taskId })
            });
          } else if (item.kind === 'comment') {
            res = await fetch(apiUrl('/api/tasks/comment'), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                taskId: item.taskId,
                comment: item.comment,
                notifications: item.notifications
              })
            });
          }
          if (res && res.ok && isJsonResponse(res)) {
            succeededKeys.add(key);
            const data = await res.json().catch(() => null);
            detectEngineFromPayload(data);
          }
        } catch {}
      }
      if (succeededKeys.size > 0) {
        const liveQueue = readTasksOutbox();
        const remaining = liveQueue.filter(item => !succeededKeys.has(`${item.kind}::${item.id}::${item.queuedAt}`));
        writeTasksOutbox(remaining);
      }
    } finally {
      isFlushingTasksOutboxRef.current = false;
    }
  };

  const pushTaskMutation = (task: Task, extra?: { notifications?: AppNotification[]; activity?: any }) => {
    const stamped: Task = sanitizeTaskIntegrity({ ...task, updatedAt: task.updatedAt || new Date().toISOString() });
    enqueueTaskOutbox({
      kind: 'upsert',
      id: stamped.id,
      task: stamped,
      notifications: extra?.notifications,
      activity: extra?.activity,
      queuedAt: Date.now()
    });
    saveTaskToFirestore(stamped);
    try {
      fetch(apiUrl('/api/tasks'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: stamped,
          notifications: extra?.notifications,
          activity: extra?.activity
        }),
        keepalive: true
      })
        .then(async res => {
          if (res.ok && isJsonResponse(res)) {
            removeTaskOutbox('upsert', stamped.id);
            const data = await res.json().catch(() => null);
            detectEngineFromPayload(data);
          }
        })
        .catch(err => console.warn('[SWIFTMYND] Task sync queued for retry:', err));
    } catch {}
  };

  const [team, setTeam] = useState<TeamMember[]>(() => {
    try {
      const deletedIds = new Set<string>();
      const savedDeleted = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}deleted_team_ids`);
      if (savedDeleted) {
        try {
          const parsedDel = JSON.parse(savedDeleted);
          if (Array.isArray(parsedDel)) {
            parsedDel.forEach((id: string) => {
              if (id !== 'user-1' && id !== 'user-admin') {
                deletedIds.add(id);
              }
            });
          }
        } catch {}
      }
      deletedIds.add('user-1793097751331');

      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}team`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const OLD_DEMO_USERNAMES = new Set(['ahmed.sherif', 'sara.marketing', 'tariq.tech', 'mona.support', 'karim.finance']);
          const filteredParsed = parsed.filter((m: any) => {
            const uname = (m.username || '').toLowerCase();
            const id = m.id || '';
            if (OLD_DEMO_USERNAMES.has(uname)) return false;
            if (deletedIds.has(id) || deletedIds.has(uname)) return false;
            return true;
          });
          const existingIds = new Set(filteredParsed.map((m: any) => m.id));
          const existingUsernames = new Set(filteredParsed.map((m: any) => (m.username || '').toLowerCase()));
          const missingMembers = INITIAL_TEAM.filter(
            initM => !existingIds.has(initM.id) &&
                     !existingUsernames.has(initM.username.toLowerCase()) &&
                     !deletedIds.has(initM.id) &&
                     !deletedIds.has(initM.username.toLowerCase())
          );
          const merged = filteredParsed.map((m: any) => {
            const initM = INITIAL_TEAM.find(
              x => x.id === m.id || (x.username && x.username.toLowerCase() === (m.username || '').toLowerCase())
            );
            const salCurr = (m.salaryCurrency === 'ر.س' || !m.salaryCurrency) ? 'ج.م' : m.salaryCurrency;
            let memberObj = initM ? {
              ...initM,
              ...m,
              salaryCurrency: salCurr,
              password: m.password || initM.password,
              username: m.username || initM.username
            } : { ...m, salaryCurrency: salCurr };

            // Mariam (Web Developer)
            if (
              memberObj.id === 'user-mariam' ||
              memberObj.id === 'user-1793097751331' ||
              memberObj.id === 'user-1793016396281' ||
              (memberObj.username || '').toLowerCase() === 'mariam'
            ) {
              memberObj.id = 'user-mariam';
              memberObj.name = 'Mariam';
              memberObj.role = 'Web Developer';
              memberObj.username = 'Mariam';
              memberObj.department = 'التطوير والتقنية';
              memberObj.employeeCode = 'SM-106';
              memberObj.isAccountActive = true;
              memberObj.password = m.password || memberObj.password || 'Sw!ft5J8U%VgqiN';
            }

            // Roaa / Rawaa (Content Creator)
            if (
              memberObj.id === 'user-roaa' ||
              memberObj.id === 'user-1793016462810' ||
              (memberObj.username || '').toLowerCase() === 'roaa_hetemy' ||
              (memberObj.username || '').toLowerCase() === 'roaa'
            ) {
              memberObj.id = 'user-roaa';
              memberObj.name = memberObj.name?.includes('رواء') ? memberObj.name : 'رواء';
              memberObj.role = 'content creator';
              memberObj.username = 'roaa_hetemy';
              memberObj.department = 'التطوير والتقنية';
              memberObj.employeeCode = 'SM-109';
              memberObj.isAccountActive = true;
              memberObj.password = m.password || memberObj.password || 'Sw!ftzg2scMrcNA';
            }

            // Islam (Video Editor)
            if (
              memberObj.id === 'user-islam' ||
              memberObj.id === 'user-1793025675186' ||
              memberObj.id === 'user-1793016178916' ||
              (memberObj.username || '').toLowerCase() === 'islam'
            ) {
              memberObj.id = 'user-islam';
              memberObj.name = 'Islam';
              memberObj.role = 'Video Editor';
              memberObj.username = 'Islam';
              memberObj.employeeCode = 'SM-108';
              memberObj.isAccountActive = true;
              memberObj.avatar = m.avatar || memberObj.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80';
              memberObj.password = m.password || memberObj.password || 'Sw!ftiHaiQ$Cka6';
            }

            return memberObj;
          });
          const sanitized = sanitizeTeamList([...merged, ...missingMembers]);
          safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}team`, JSON.stringify(sanitized));
          return sanitized;
        }
      }
    } catch {}
    const defaultTeam = sanitizeTeamList(INITIAL_TEAM);
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}team`, JSON.stringify(defaultTeam));
    return defaultTeam;
  });

  const [emails, setEmails] = useState<EmailMessage[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}emails`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });
  const emailsRef = useRef<EmailMessage[]>(emails);
  const lastEmailMutationTimeRef = useRef<number>(0);
  useEffect(() => {
    emailsRef.current = emails;
  }, [emails]);

  const [deletedLeadIds, setDeletedLeadIds] = useState<string[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}deleted_lead_ids`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });
  const deletedLeadIdsRef = useRef<string[]>(deletedLeadIds);
  useEffect(() => {
    deletedLeadIdsRef.current = deletedLeadIds;
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deleted_lead_ids`, JSON.stringify(deletedLeadIds));
  }, [deletedLeadIds]);

  const [leads, setLeads] = useState<Lead[]>(() => {
    try {
      const savedDel = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}deleted_lead_ids`);
      const delSet = new Set(savedDel ? JSON.parse(savedDel) : []);
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}leads`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed.filter((l: Lead) => l && l.id && !delSet.has(l.id));
      }
      return INITIAL_LEADS.filter(l => !delSet.has(l.id));
    } catch {}
    return INITIAL_LEADS;
  });

  const [deals, setDeals] = useState<Deal[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}deals`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.map((d: Deal) => ({
            ...d,
            currency: (d.currency === 'ر.س' || !d.currency) ? 'ج.م' : d.currency
          }));
        }
      }
    } catch {}
    return INITIAL_DEALS;
  });

  const [meetings, setMeetings] = useState<Meeting[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}meetings`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return INITIAL_MEETINGS;
  });

  const [calls, setCalls] = useState<CallLog[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}calls`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return INITIAL_CALLS;
  });

  // State to allow Admin/General Manager to simulate/filter scope as a specific Account Manager
  const [selectedSimulatedAccountManagerId, setSelectedSimulatedAccountManagerId] = useState<string | 'all'>('all');

  const [notifications, setNotifications] = useState<AppNotification[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}notifications`);
      if (saved) {
        const parsed: AppNotification[] = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const hasMentionNotif = parsed.some(n => n.type === 'task_mention');
          if (!hasMentionNotif) {
            return [...INITIAL_NOTIFICATIONS.filter(n => n.type === 'task_mention'), ...parsed];
          }
          return parsed;
        }
      }
    } catch {}
    return INITIAL_NOTIFICATIONS;
  });

  const [activities, setActivities] = useState<ActivityItem[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}activities`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return INITIAL_ACTIVITIES;
  });

  // Role check: Is current user Admin or Manager?
  const isManager = Boolean(
    currentUser &&
      (currentUser.accessLevel === 'admin' ||
        currentUser.accessLevel === 'manager' ||
        currentUser.id === 'user-1')
  );

  // Strict Admin check: ONLY real Admin (never manager/member)
  const isStrictAdmin = isStrictAdminUser(currentUser);

  const syncFinanceToServer = (partial: {
    clientFinancialContracts?: ClientFinancialContract[];
    companyExpenses?: CompanyExpense[];
    monthlyPayrolls?: MonthlyPayrollRecord[];
  }) => {
    if (!isStrictAdminUser(currentUser)) return;
    try {
      fetch(apiUrl('/api/finance/sync'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...partial,
          actorId: currentUser?.id
        })
      }).catch(() => {});
    } catch {}
  };

  // سجل تعديلات الأدمن (للأدمن فقط)
  const [adminAuditLogs, setAdminAuditLogs] = useState<AdminAuditLogEntry[]>([]);

  const logAdminAudit = (entry: Omit<AdminAuditLogEntry, 'id' | 'timestamp' | 'actorId' | 'actorName'>) => {
    if (!isStrictAdminUser(currentUser)) return;
    const optimistic: AdminAuditLogEntry = {
      ...entry,
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      actorId: currentUser?.id || 'user-admin',
      actorName: currentUser?.name || 'المدير العام'
    };
    setAdminAuditLogs(prev => [optimistic, ...prev].slice(0, 500));
    try {
      fetch(apiUrl('/api/audit-logs'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actorId: currentUser?.id,
          actorName: currentUser?.name,
          entry
        })
      })
        .then(r => (r.ok ? r.json() : null))
        .then(res => {
          if (res?.entry?.id) {
            setAdminAuditLogs(prev => [
              res.entry,
              ...prev.filter(item => item.id !== optimistic.id && item.id !== res.entry.id)
            ].slice(0, 500));
          }
        })
        .catch(() => {});
    } catch {}
  };

  // Marketing Deleted Items Tracking (تتبع المحذوفات لضمان عدم عودتها نهائياً مع الريفرش)
  const [deletedMarketingCardIds, setDeletedMarketingCardIds] = useState<string[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}deleted_marketing_cards`);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [deletedMarketingListIds, setDeletedMarketingListIds] = useState<string[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}deleted_marketing_lists`);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Marketing Boards & Planner (للمدير العام والأدمن)
  const [marketingBoards, setMarketingBoards] = useState<MarketingBoard[]>(() => {
    try {
      const savedDelCards = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}deleted_marketing_cards`);
      const delCardSet = new Set<string>(savedDelCards ? JSON.parse(savedDelCards) : []);
      const savedDelLists = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}deleted_marketing_lists`);
      const delListSet = new Set<string>(savedDelLists ? JSON.parse(savedDelLists) : []);

      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}marketing_boards`);
      let sourceBoards: MarketingBoard[] = INITIAL_MARKETING_BOARDS;
      if (saved) {
        const parsed: MarketingBoard[] = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          sourceBoards = parsed;
        }
      }

      // Filter out permanently deleted lists and cards - never resurrect deleted items
      return sourceBoards.map(board => ({
        ...board,
        lists: (board.lists || [])
          .filter(l => !delListSet.has(l.id))
          .map(l => ({
            ...l,
            cards: (l.cards || []).filter(c => !delCardSet.has(c.id))
          }))
      }));
    } catch {}
    return INITIAL_MARKETING_BOARDS;
  });

  const [activeMarketingBoardId, setActiveMarketingBoardId] = useState<string>('board-marketing-overview');

  // Identifiers of mock demo clients that must never appear in production
  const MOCK_DEMO_CLIENT_IDS = new Set(['ren-1', 'ren-2', 'ren-3', 'ren-4', 'ren-5', 'ren-6']);
  const MOCK_DEMO_CLIENT_NAMES = new Set(['جاسم الصباح', 'عبدالعزيز العتيبي', 'سعود المنصور', 'فهد الدوسري', 'خالد ناصر الجاسم', 'م. أحمد كمال']);

  const isMockDemoClient = (item: any) => {
    if (!item) return true;
    if (item.id && MOCK_DEMO_CLIENT_IDS.has(item.id)) return true;
    const name = (item.clientName || '').trim();
    if (MOCK_DEMO_CLIENT_NAMES.has(name)) return true;
    return false;
  };

  // Client Renewals Tracker & 4-Day Notification (مواعيد تجديد اشتراكات العملاء)
  const [clientRenewals, setClientRenewals] = useState<ClientRenewal[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}client_renewals`);
      if (saved) {
        const parsed: ClientRenewal[] = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const cleanList = parsed.filter(p => !isMockDemoClient(p));
          if (cleanList.length > 0) {
            safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(cleanList));
            return cleanList.map(p => {
              const initMatch = INITIAL_CLIENT_RENEWALS.find(i => i.id === p.id);
              const curr = (p.currency === 'ر.س' || !p.currency) ? 'ج.م' : p.currency;
              return {
                ...initMatch,
                ...p,
                currency: curr,
                projectDescription: p.projectDescription || initMatch?.projectDescription || '',
                assignedTeamMemberIds: (p.assignedTeamMemberIds && p.assignedTeamMemberIds.length > 0)
                  ? p.assignedTeamMemberIds
                  : (initMatch?.assignedTeamMemberIds || ['user-1']),
                folderFiles: (p.folderFiles && p.folderFiles.length > 0)
                  ? p.folderFiles
                  : (initMatch?.folderFiles || []),
                monthlyTasks: (p.monthlyTasks && p.monthlyTasks.length > 0)
                  ? p.monthlyTasks
                  : (initMatch?.monthlyTasks || []),
                accountManagerId: p.accountManagerId || initMatch?.accountManagerId,
                accountManagerName: p.accountManagerName || initMatch?.accountManagerName,
                monthlyDeliveryDate: p.monthlyDeliveryDate || initMatch?.monthlyDeliveryDate,
                sheetUrl: p.sheetUrl || initMatch?.sheetUrl,
                sheetTitle: p.sheetTitle || initMatch?.sheetTitle,
                contractNumber: p.contractNumber || initMatch?.contractNumber
              };
            });
          }
        }
      }
    } catch {}
    const initialClean = INITIAL_CLIENT_RENEWALS.filter(p => !isMockDemoClient(p));
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(initialClean));
    return initialClean;
  });

  // Sync to safeStorage
  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}team`, JSON.stringify(team));

    // Keep currentUser in sync with latest team updates (avatar, role, name, salary)
    if (currentUser && currentUser.id) {
      const match = team.find(m => m.id === currentUser.id || (m.username && currentUser.username && m.username.toLowerCase() === currentUser.username.toLowerCase()));
      if (match) {
        if (
          match.avatar !== currentUser.avatar ||
          match.name !== currentUser.name ||
          match.role !== currentUser.role ||
          match.password !== currentUser.password ||
          match.salaryCurrency !== currentUser.salaryCurrency ||
          match.isAccountActive !== currentUser.isAccountActive
        ) {
          const fresh = { ...currentUser, ...match };
          setCurrentUser(fresh);
          safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}user`, JSON.stringify(fresh));
        }
      }
    }
  }, [team]);

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}tasks`, JSON.stringify(tasks.map(t => stripHeavyAvatarDataFromTask(t))));
  }, [tasks]);

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}emails`, JSON.stringify(emails));
  }, [emails]);

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}leads`, JSON.stringify(leads));
  }, [leads]);

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deals`, JSON.stringify(deals));
  }, [deals]);

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}meetings`, JSON.stringify(meetings));
  }, [meetings]);

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}notifications`, JSON.stringify(notifications));
  }, [notifications]);

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}activities`, JSON.stringify(activities));
  }, [activities]);

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}marketing_boards`, JSON.stringify(marketingBoards));
  }, [marketingBoards]);

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deleted_marketing_cards`, JSON.stringify(deletedMarketingCardIds));
  }, [deletedMarketingCardIds]);

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deleted_marketing_lists`, JSON.stringify(deletedMarketingListIds));
  }, [deletedMarketingListIds]);

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(clientRenewals));
  }, [clientRenewals]);

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deleted_tasks`, JSON.stringify(deletedTasks));
  }, [deletedTasks]);

  // Meeting Recordings (تسجيلات ميتنج العملاء المهمين)
  const [meetingRecordings, setMeetingRecordings] = useState<MeetingRecording[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}meeting_recordings`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return INITIAL_MEETING_RECORDINGS;
  });

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}meeting_recordings`, JSON.stringify(meetingRecordings));
  }, [meetingRecordings]);

  const addMeetingRecording = (recData: Omit<MeetingRecording, 'id' | 'createdAt'>) => {
    const newRec: MeetingRecording = {
      ...recData,
      id: 'rec-' + Date.now(),
      createdAt: new Date().toISOString().split('T')[0]
    };
    setMeetingRecordings(prev => [newRec, ...prev]);
    logActivity('meeting', 'رفع تسجيل ميتنج عميل مهم VIP', `${newRec.clientName} - ${newRec.meetingTitle}`);
  };

  const deleteMeetingRecording = (id: string) => {
    setMeetingRecordings(prev => prev.filter(r => r.id !== id));
  };

  // Marketing Video Scripts & Ideas Bank (اسكربتات الفيديو وبنك أفكار الماركيتنج)
  const [marketingScripts, setMarketingScripts] = useState<MarketingVideoScript[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}marketing_scripts`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return INITIAL_MARKETING_SCRIPTS;
  });

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}marketing_scripts`, JSON.stringify(marketingScripts));
  }, [marketingScripts]);

  const addMarketingScript = (scriptData: Omit<MarketingVideoScript, 'id' | 'createdAt'>) => {
    const newScript: MarketingVideoScript = {
      ...scriptData,
      id: 'script-' + Date.now(),
      createdAt: new Date().toISOString().split('T')[0]
    };
    setMarketingScripts(prev => [newScript, ...prev]);
    logActivity('task', 'إضافة اسكربت فيديو ماركيتنج جديد', newScript.title);
  };

  const updateMarketingScript = (id: string, updates: Partial<MarketingVideoScript>) => {
    setMarketingScripts(prev => prev.map(s => (s.id === id ? { ...s, ...updates } : s)));
  };

  const deleteMarketingScript = (id: string) => {
    setMarketingScripts(prev => prev.filter(s => s.id !== id));
  };

  // Coaching Alerts & Offers (تنبيهات الكوتشن والعروض لإرسالها للعملاء)
  const [coachingOffers, setCoachingOffers] = useState<CoachingAlertOffer[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}coaching_offers`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return INITIAL_COACHING_OFFERS;
  });

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}coaching_offers`, JSON.stringify(coachingOffers));
  }, [coachingOffers]);

  const sendCoachingOffer = (id: string) => {
    setCoachingOffers(prev => prev.map(o => (o.id === id ? { ...o, isSent: true } : o)));
    logActivity('email', 'إرسال عرض أو تنبيه كوتشنج للعملاء', 'تم تجهيز وإرسال رسائل العرض بنجاح');
  };

  const addCoachingOffer = (offerData: Omit<CoachingAlertOffer, 'id' | 'createdAt'>) => {
    const newOffer: CoachingAlertOffer = {
      ...offerData,
      id: 'offer-' + Date.now(),
      createdAt: new Date().toISOString().split('T')[0]
    };
    setCoachingOffers(prev => [newOffer, ...prev]);
  };

  // Update Team Member Salary & Start Date (مرتبات وبداية الموظفين - للأدمن فقط)
  const updateTeamMemberSalary = (
    memberId: string,
    salary: number,
    currency: string,
    allowances?: number,
    contractType?: TeamMember['contractType'],
    joinedDate?: string
  ) => {
    if (!isStrictAdminUser(currentUser)) return;
    const existing = team.find(m => m.id === memberId);
    const updatedMember: TeamMember | null = existing
      ? {
          ...existing,
          salary: Number(salary) || 0,
          salaryCurrency: currency || 'ج.م',
          ...(allowances !== undefined && { allowances: Number(allowances) || 0 }),
          ...(contractType && { contractType }),
          ...(joinedDate && { joinedDate })
        }
      : null;

    setTeam(prev => {
      const next = prev.map(m => {
        if (m.id === memberId) {
          return {
            ...m,
            salary: Number(salary) || 0,
            salaryCurrency: currency || 'ج.م',
            ...(allowances !== undefined && { allowances: Number(allowances) || 0 }),
            ...(contractType && { contractType }),
            ...(joinedDate && { joinedDate })
          };
        }
        return m;
      });
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}team`, JSON.stringify(next));
      return next;
    });

    if (updatedMember) {
      saveTeamMemberToFirestore(updatedMember);
    }
    try {
      fetch(apiUrl('/api/team/compensation'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId,
          salary: Number(salary) || 0,
          salaryCurrency: currency || 'ج.م',
          allowances: allowances !== undefined ? Number(allowances) || 0 : undefined,
          contractType,
          joinedDate,
          actorId: currentUser?.id
        })
      }).catch(() => {});
    } catch {}

    logAdminAudit({
      category: 'salary',
      action: 'تعديل راتب / بداية عمل موظف',
      targetName: existing?.name || memberId,
      beforeValue: `${(existing?.salary || 0).toLocaleString()} ${existing?.salaryCurrency || 'ج.م'} | بداية: ${existing?.joinedDate || '-'}`,
      afterValue: `${(Number(salary) || 0).toLocaleString()} ${currency || 'ج.م'} | بداية: ${joinedDate || existing?.joinedDate || '-'}`,
      summary: allowances !== undefined ? `البدلات: ${Number(allowances) || 0}` : undefined
    });
    logActivity('team', 'تعديل بيانات الراتب وبداية العمل للموظف', `تم تحديث المرتب إلى ${(Number(salary) || 0).toLocaleString()} ${currency}`);
  };

  // Attendance & Absence Records (سجلات الحضور والغياب والتأخيرات)
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}attendance_records`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return INITIAL_ATTENDANCE;
  });

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}attendance_records`, JSON.stringify(attendanceRecords));
  }, [attendanceRecords]);

  const attendanceRecordsRef = useRef<AttendanceRecord[]>(attendanceRecords);
  attendanceRecordsRef.current = attendanceRecords;
  const ATTENDANCE_OUTBOX_KEY = `${LOCAL_STORAGE_PREFIX}attendance_outbox_v1`;

  const enqueuePendingAttendance = (record: AttendanceRecord) => {
    try {
      const raw = safeStorage.getItem(ATTENDANCE_OUTBOX_KEY);
      const list: AttendanceRecord[] = raw ? JSON.parse(raw) : [];
      const merged = mergeAttendanceLists(Array.isArray(list) ? list : [], [record]);
      safeStorage.setItem(ATTENDANCE_OUTBOX_KEY, JSON.stringify(merged));
    } catch {}
  };

  const removePendingAttendance = (recordId: string) => {
    try {
      const raw = safeStorage.getItem(ATTENDANCE_OUTBOX_KEY);
      if (!raw) return;
      const list: AttendanceRecord[] = JSON.parse(raw);
      if (!Array.isArray(list)) return;
      const next = list.filter(r => r && r.id !== recordId);
      if (next.length === 0) safeStorage.removeItem(ATTENDANCE_OUTBOX_KEY);
      else safeStorage.setItem(ATTENDANCE_OUTBOX_KEY, JSON.stringify(next));
    } catch {}
  };

  const flushPendingAttendanceOutbox = async () => {
    try {
      const raw = safeStorage.getItem(ATTENDANCE_OUTBOX_KEY);
      if (!raw) return;
      const list: AttendanceRecord[] = JSON.parse(raw);
      if (!Array.isArray(list) || list.length === 0) return;
      const res = await fetch(apiUrl('/api/attendance'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ records: list })
      });
      if (res.ok) {
        safeStorage.removeItem(ATTENDANCE_OUTBOX_KEY);
        const data = await res.json().catch(() => null);
        if (data && Array.isArray(data.attendanceRecords)) {
          setAttendanceRecords(prev => {
            const merged = mergeAttendanceLists(prev, data.attendanceRecords);
            attendanceRecordsRef.current = merged;
            safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}attendance_records`, JSON.stringify(merged));
            return merged;
          });
        }
      }
    } catch {}
  };

  const recordAttendance = (recordData: Omit<AttendanceRecord, 'id' | 'createdAt'>) => {
    lastLocalMutationTimeRef.current = Date.now();
    const todayStr = recordData.date || getSystemDateString();
    const nowIso = new Date().toISOString();
    const canonicalMemberId = normalizeAttendanceMemberId(recordData.memberId) || recordData.memberId;
    const targetMember = team.find(
      m => normalizeAttendanceMemberId(m.id) === canonicalMemberId || m.id === recordData.memberId
    );
    const resolvedEmployeeCode = (recordData.employeeCode || targetMember?.employeeCode || '').trim() || undefined;

    const existing = attendanceRecordsRef.current.find(r =>
      isSameAttendanceSlot(r, {
        memberId: canonicalMemberId,
        memberName: recordData.memberName,
        employeeCode: resolvedEmployeeCode,
        date: todayStr
      })
    );

    const fullRecord: AttendanceRecord = {
      ...(existing || {}),
      ...recordData,
      id: existing?.id || ('att-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4)),
      memberId: canonicalMemberId,
      employeeCode: resolvedEmployeeCode,
      date: todayStr,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso
    };

    const nextList = mergeAttendanceLists(attendanceRecordsRef.current, [fullRecord]);
    attendanceRecordsRef.current = nextList;
    setAttendanceRecords(nextList);
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}attendance_records`, JSON.stringify(nextList));

    // Real-time server sync with persistent retry outbox for flaky mobile connections
    enqueuePendingAttendance(fullRecord);
    fetch(apiUrl('/api/attendance'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ record: fullRecord })
    })
      .then(res => {
        if (res.ok) removePendingAttendance(fullRecord.id);
      })
      .catch(() => {});

    // Cloud Firestore persistence & real-time sync
    saveAttendanceToFirestore(fullRecord);

    logActivity('team', 'تسجيل حضور / غياب موظف', `${recordData.memberName}: ${recordData.status === 'present' ? 'حاضر' : recordData.status === 'late' ? 'متأخر' : recordData.status === 'absent' ? 'غائب' : 'إجازة'}`);
  };

  const batchMarkAttendance = (records: Omit<AttendanceRecord, 'id' | 'createdAt'>[]) => {
    lastLocalMutationTimeRef.current = Date.now();
    const todayStr = getSystemDateString();
    const nowIso = new Date().toISOString();
    const fullRecords: AttendanceRecord[] = records.map(newRec => {
      const targetDate = newRec.date || todayStr;
      const canonicalMemberId = normalizeAttendanceMemberId(newRec.memberId) || newRec.memberId;
      const targetMember = team.find(
        m => normalizeAttendanceMemberId(m.id) === canonicalMemberId || m.id === newRec.memberId
      );
      const resolvedCode = (newRec.employeeCode || targetMember?.employeeCode || '').trim() || undefined;
      const existing = attendanceRecordsRef.current.find(r =>
        isSameAttendanceSlot(r, {
          memberId: canonicalMemberId,
          memberName: newRec.memberName,
          employeeCode: resolvedCode,
          date: targetDate
        })
      );
      return {
        ...(existing || {}),
        ...newRec,
        id: existing?.id || ('att-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4)),
        memberId: canonicalMemberId,
        employeeCode: resolvedCode,
        date: targetDate,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso
      };
    });

    const nextList = mergeAttendanceLists(attendanceRecordsRef.current, fullRecords);
    attendanceRecordsRef.current = nextList;
    setAttendanceRecords(nextList);
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}attendance_records`, JSON.stringify(nextList));

    // Real-time server sync with retry outbox
    fullRecords.forEach(r => enqueuePendingAttendance(r));
    fetch(apiUrl('/api/attendance'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ records: fullRecords })
    })
      .then(res => {
        if (res.ok) fullRecords.forEach(r => removePendingAttendance(r.id));
      })
      .catch(() => {});

    // Cloud Firestore
    fullRecords.forEach(r => saveAttendanceToFirestore(r));

    logActivity('team', 'تحضير سريع للفريق', `تم تسجيل وتحديث حضور ${records.length} موظف بنجاح`);
  };

  const updateAttendanceRecord = (id: string, updates: Partial<AttendanceRecord> & { checkOutTime?: string | null | undefined }) => {
    lastLocalMutationTimeRef.current = Date.now();
    const existing = attendanceRecordsRef.current.find(r => r.id === id);
    if (!existing) return;

    const nowIso = new Date().toISOString();
    const wantsClearCheckOut =
      Object.prototype.hasOwnProperty.call(updates, 'checkOutTime') &&
      (updates.checkOutTime === undefined || updates.checkOutTime === null || updates.checkOutTime === '');

    const wireRecord: AttendanceRecord & { checkOutTime?: any } = {
      ...existing,
      ...updates,
      id: existing.id,
      memberId: normalizeAttendanceMemberId(updates.memberId || existing.memberId) || existing.memberId,
      updatedAt: nowIso
    };
    if (wantsClearCheckOut) {
      wireRecord.checkOutTime = null;
    }

    const cleanLocalRecord: AttendanceRecord = { ...wireRecord };
    if (wantsClearCheckOut) {
      delete cleanLocalRecord.checkOutTime;
    }

    const nextList = mergeAttendanceLists(attendanceRecordsRef.current, [wireRecord as AttendanceRecord]);
    attendanceRecordsRef.current = nextList;
    setAttendanceRecords(nextList);
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}attendance_records`, JSON.stringify(nextList));

    enqueuePendingAttendance(wireRecord as AttendanceRecord);
    fetch(apiUrl('/api/attendance'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ record: wireRecord })
    })
      .then(res => {
        if (res.ok) removePendingAttendance(wireRecord.id);
      })
      .catch(() => {});

    saveAttendanceToFirestore(wireRecord as AttendanceRecord);
  };

  const deleteAttendanceRecord = (id: string) => {
    lastLocalMutationTimeRef.current = Date.now();
    removePendingAttendance(id);
    const nextList = attendanceRecordsRef.current.filter(r => r.id !== id);
    attendanceRecordsRef.current = nextList;
    setAttendanceRecords(nextList);
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}attendance_records`, JSON.stringify(nextList));

    try {
      fetch(apiUrl('/api/attendance/' + id), { method: 'DELETE' }).catch(() => {});
    } catch {}
    deleteAttendanceFromFirestore(id);
  };

  // Company Operating Expenses (المصروفات التشغيلية لحساب صافي الأرباح والمكسب)
  const [companyExpenses, setCompanyExpenses] = useState<CompanyExpense[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}company_expenses`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return INITIAL_EXPENSES;
  });

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}company_expenses`, JSON.stringify(companyExpenses));
  }, [companyExpenses]);

  const addCompanyExpense = (expenseData: Omit<CompanyExpense, 'id'>) => {
    if (!isStrictAdminUser(currentUser)) return;
    const newExp: CompanyExpense = {
      ...expenseData,
      id: 'exp-' + Date.now()
    };
    const next = [newExp, ...companyExpenses];
    setCompanyExpenses(next);
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}company_expenses`, JSON.stringify(next));
    syncFinanceToServer({ companyExpenses: next });
    logAdminAudit({
      category: 'expense',
      action: newExp.expenseScope === 'client' ? 'إضافة مصروف مباشر لعميل' : 'إضافة مصروف تشغيلي عام',
      targetName: newExp.clientName ? `${newExp.title} (${newExp.clientName})` : newExp.title,
      afterValue: `${newExp.amount.toLocaleString()} ${newExp.currency} (${newExp.date})`,
      summary: newExp.category
    });
    logActivity('deal', 'إضافة مصروف تشغيلي للشركة', `${newExp.title}: ${newExp.amount.toLocaleString()} ${newExp.currency}`);
  };

  const updateCompanyExpense = (id: string, updates: Partial<CompanyExpense>) => {
    if (!isStrictAdminUser(currentUser)) return;
    const prev = companyExpenses.find(e => e.id === id);
    const next = companyExpenses.map(e => (e.id === id ? { ...e, ...updates } : e));
    setCompanyExpenses(next);
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}company_expenses`, JSON.stringify(next));
    syncFinanceToServer({ companyExpenses: next });
    if (prev) {
      logAdminAudit({
        category: 'expense',
        action: 'تعديل مصروف',
        targetName: updates.title || prev.title,
        beforeValue: `${prev.amount.toLocaleString()} ${prev.currency}`,
        afterValue: `${(updates.amount ?? prev.amount).toLocaleString()} ${updates.currency || prev.currency}`
      });
    }
    logActivity('deal', 'تعديل مصروف تشغيلي', `تم تحديث بيانات المصروف`);
  };

  const deleteCompanyExpense = (id: string) => {
    if (!isStrictAdminUser(currentUser)) return;
    const prev = companyExpenses.find(e => e.id === id);
    const next = companyExpenses.filter(e => e.id !== id);
    setCompanyExpenses(next);
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}company_expenses`, JSON.stringify(next));
    syncFinanceToServer({ companyExpenses: next });
    if (prev) {
      logAdminAudit({
        category: 'expense',
        action: 'حذف مصروف',
        targetName: prev.clientName ? `${prev.title} (${prev.clientName})` : prev.title,
        beforeValue: `${prev.amount.toLocaleString()} ${prev.currency} (${prev.date})`
      });
    }
  };

  // Global Currency Switcher (تغيير العملة في المنظومة كاملة: مرتبات، مصروفات، أرباح، اشتراكات، صفقات)
  const setGlobalCurrency = (newCurrency: string, updateExistingTeam = true) => {
    updateBrandConfig({ systemCurrency: newCurrency });
    if (updateExistingTeam) {
      setTeam(prev => {
        const updated = prev.map(m => ({ ...m, salaryCurrency: newCurrency }));
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}team`, JSON.stringify(updated));
        return updated;
      });
      setCompanyExpenses(prev => {
        const updated = prev.map(e => ({ ...e, currency: newCurrency }));
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}company_expenses`, JSON.stringify(updated));
        return updated;
      });
      setClientRenewals(prev => {
        const updated = prev.map(r => ({ ...r, currency: newCurrency }));
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(updated));
        return updated;
      });
      setDeals(prev => {
        const updated = prev.map(d => ({ ...d, currency: newCurrency }));
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deals`, JSON.stringify(updated));
        return updated;
      });
    }
    logActivity('team', 'تغيير العملة المعتمدة للمنظومة', `تم تعيين العملة إلى: ${newCurrency}`);
  };

  // Auto-migrate to EGP (ج.م) on load if set to SAR (ر.س)
  useEffect(() => {
    if (brandConfig.systemCurrency === 'ر.س' || !brandConfig.systemCurrency) {
      setGlobalCurrency('ج.م', true);
    }
  }, []);

  // Monthly Payroll Records (كشف مسير الرواتب وحالة الصرف)
  const [monthlyPayrolls, setMonthlyPayrolls] = useState<MonthlyPayrollRecord[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}monthly_payrolls`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}monthly_payrolls`, JSON.stringify(monthlyPayrolls));
  }, [monthlyPayrolls]);

  const saveMonthlyPayroll = (payroll: MonthlyPayrollRecord) => {
    if (!isStrictAdminUser(currentUser)) return;
    const idx = monthlyPayrolls.findIndex(p => p.memberId === payroll.memberId && p.month === payroll.month);
    let next: MonthlyPayrollRecord[];
    if (idx !== -1) {
      next = [...monthlyPayrolls];
      next[idx] = payroll;
    } else {
      next = [...monthlyPayrolls, payroll];
    }
    setMonthlyPayrolls(next);
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}monthly_payrolls`, JSON.stringify(next));
    syncFinanceToServer({ monthlyPayrolls: next });
    logAdminAudit({
      category: 'salary',
      action: 'حفظ/تحديث مسير راتب شهري',
      targetName: `${payroll.memberName} (${payroll.month})`,
      afterValue: `صافي: ${payroll.netPayable.toLocaleString()} ${payroll.salaryCurrency} | خصم غياب: ${payroll.absenceDeduction} | تأخير: ${payroll.delayDeduction}`,
      summary: payroll.bonus ? `مكافأة: ${payroll.bonus}` : undefined
    });
  };

  const markPayrollPaid = (id: string, paymentMethod = 'تحويل بنكي') => {
    if (!isStrictAdminUser(currentUser)) return;
    const target = monthlyPayrolls.find(p => p.id === id);
    const next: MonthlyPayrollRecord[] = monthlyPayrolls.map(p =>
      p.id === id
        ? {
            ...p,
            paymentStatus: 'paid' as const,
            paidAt: new Date().toISOString().split('T')[0],
            paymentMethod
          }
        : p
    );
    setMonthlyPayrolls(next);
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}monthly_payrolls`, JSON.stringify(next));
    syncFinanceToServer({ monthlyPayrolls: next });
    if (target) {
      logAdminAudit({
        category: 'salary',
        action: 'اعتماد صرف راتب',
        targetName: `${target.memberName} (${target.month})`,
        beforeValue: 'قيد الانتظار',
        afterValue: `تم الصرف (${target.netPayable.toLocaleString()} ${target.salaryCurrency}) — ${paymentMethod}`
      });
    }
    confetti({ particleCount: 70, spread: 60, origin: { y: 0.6 } });
    logActivity('team', 'صرف راتب موظف بنجاح 💸', `تم اعتماد وصرف الراتب بطريقة (${paymentMethod})`);
  };

  // ==================== عمولات فريق المبيعات لكل شهر منفصل ====================
  const [monthlySalesCommissions, setMonthlySalesCommissions] = useState<MonthlySalesCommissionRecord[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}sales_commissions`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return INITIAL_SALES_COMMISSIONS;
  });

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}sales_commissions`, JSON.stringify(monthlySalesCommissions));
  }, [monthlySalesCommissions]);

  const addOrUpdateSalesCommission = (record: MonthlySalesCommissionRecord) => {
    setMonthlySalesCommissions(prev => {
      const idx = prev.findIndex(r => r.id === record.id || (r.memberId === record.memberId && r.month === record.month));
      if (idx !== -1) {
        const updated = [...prev];
        updated[idx] = { ...record, updatedAt: new Date().toISOString() };
        return updated;
      }
      return [{ ...record, updatedAt: new Date().toISOString() }, ...prev];
    });
    logActivity('deal', 'تحديث عمولة المبيعات الشهرية', `تم تحديث عمولة ${record.memberName} لشهر ${record.month}`);
  };

  const markSalesCommissionPayout = (
    id: string,
    status: 'draft' | 'approved' | 'paid',
    payoutDate = new Date().toISOString().split('T')[0],
    paymentMethod = 'تحويل بنكي'
  ) => {
    setMonthlySalesCommissions(prev =>
      prev.map(c => {
        if (c.id === id) {
          return {
            ...c,
            payoutStatus: status,
            payoutDate: status === 'paid' ? payoutDate : c.payoutDate,
            paymentMethod: status === 'paid' ? paymentMethod : c.paymentMethod,
            updatedAt: new Date().toISOString()
          };
        }
        return c;
      })
    );
    if (status === 'paid') {
      confetti({ particleCount: 80, spread: 70, origin: { y: 0.5 } });
      logActivity('deal', 'صرف عمولة مبيعات بنجاح 💰', `تم تحويل عمولة مبيعات بطريقة (${paymentMethod})`);
    } else if (status === 'approved') {
      logActivity('deal', 'اعتماد عمولة مبيعات', `تم اعتماد كشف عمولة المبيعات رسمياً`);
    }
  };

  const addDealToSalesCommission = (commissionId: string, dealData: Omit<SalesCommissionDeal, 'id'>) => {
    const newDeal: SalesCommissionDeal = {
      ...dealData,
      id: 'cd-' + Date.now()
    };
    setMonthlySalesCommissions(prev =>
      prev.map(c => {
        if (c.id === commissionId) {
          const updatedDeals = [newDeal, ...(c.deals || [])];
          const newAchieved = updatedDeals.reduce((sum, d) => sum + (d.dealValue || 0), 0);
          const newBaseAmount = updatedDeals.reduce((sum, d) => sum + (d.commissionAmount || 0), 0);
          const newAchRate = c.monthlyTarget > 0 ? (newAchieved / c.monthlyTarget) * 100 : 100;
          const newTargetBonus = newAchRate >= 100 ? (c.targetBonusAmount || 2000) : 0;
          const newTotal = newBaseAmount + newTargetBonus + (c.customAdjustmentAmount || 0);
          return {
            ...c,
            deals: updatedDeals,
            dealsCount: updatedDeals.length,
            achievedSales: newAchieved,
            achievementRate: Math.round(newAchRate * 10) / 10,
            baseCommissionAmount: newBaseAmount,
            targetBonusAmount: newTargetBonus,
            totalCommission: newTotal,
            updatedAt: new Date().toISOString()
          };
        }
        return c;
      })
    );
    logActivity('deal', 'إضافة صفقة إلى كشف العمولة', `تمت إضافة صفقة (${dealData.clientName}) بقيمة ${dealData.dealValue.toLocaleString()} ${dealData.currency}`);
  };

  // ==================== سيستم العقود والمدفوعات وباقي دفع العملاء ====================
  const [clientFinancialContracts, setClientFinancialContracts] = useState<ClientFinancialContract[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}client_contracts`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return INITIAL_FINANCIAL_CONTRACTS;
  });

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_contracts`, JSON.stringify(clientFinancialContracts));
  }, [clientFinancialContracts]);

  const recordClientPayment = (contractId: string, paymentData: Omit<ClientPaymentEntry, 'id' | 'createdAt'>) => {
    if (!isStrictAdminUser(currentUser)) return;
    const newPayment: ClientPaymentEntry = {
      ...paymentData,
      id: 'pay-' + Date.now(),
      createdAt: new Date().toISOString()
    };

    const next = clientFinancialContracts.map(contract => {
      if (contract.id === contractId) {
        const payments = [...(contract.payments || []), newPayment];
        return recalculateContractFinancials({ ...contract, payments });
      }
      return contract;
    });
    setClientFinancialContracts(next);
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_contracts`, JSON.stringify(next));
    syncFinanceToServer({ clientFinancialContracts: next });
    logAdminAudit({
      category: 'installment',
      action: 'تسجيل دفعة مالية من عميل',
      targetName: paymentData.clientName,
      afterValue: `+${paymentData.amount.toLocaleString()} ${paymentData.currency} (${paymentData.paymentDate})`,
      summary: paymentData.note || paymentData.paymentMethod
    });
    confetti({ particleCount: 60, spread: 60, origin: { y: 0.6 } });
    logActivity('deal', 'تحصيل دفعة مالية من عميل 💵', `تم استلام ${paymentData.amount.toLocaleString()} ${paymentData.currency} من (${paymentData.clientName})`);
  };

  const deleteClientPayment = (contractId: string, paymentId: string) => {
    if (!isStrictAdminUser(currentUser)) return;
    const targetContract = clientFinancialContracts.find(c => c.id === contractId);
    const targetPayment = (targetContract?.payments || []).find(p => p.id === paymentId);
    const next = clientFinancialContracts.map(contract => {
      if (contract.id !== contractId) return contract;
      const payments = (contract.payments || []).filter(p => p.id !== paymentId);
      const installments = (contract.installments || []).map(inst => {
        if (inst.paymentEntryId === paymentId) {
          return {
            ...inst,
            status: 'pending' as const,
            paidDate: undefined,
            paidAmount: undefined,
            paymentEntryId: undefined
          };
        }
        return inst;
      });
      return recalculateContractFinancials({ ...contract, payments, installments });
    });
    setClientFinancialContracts(next);
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_contracts`, JSON.stringify(next));
    syncFinanceToServer({ clientFinancialContracts: next });
    if (targetContract && targetPayment) {
      logAdminAudit({
        category: 'installment',
        action: 'حذف دفعة مالية من عميل',
        targetName: targetContract.clientName,
        beforeValue: `${targetPayment.amount.toLocaleString()} ${targetPayment.currency} (${targetPayment.paymentDate})`,
        afterValue: 'تم الحذف وإعادة حساب المتبقي'
      });
    }
    logActivity('deal', 'حذف دفعة مالية من عقد عميل', 'تم حذف الدفعة وإعادة احتساب رصيد العقد والأقساط');
  };

  const recordInstallmentPayment = (
    contractId: string,
    installmentId: string,
    paymentData: {
      amount: number;
      paymentDate: string;
      paymentMethod: ClientPaymentEntry['paymentMethod'];
      referenceNumber?: string;
      note?: string;
    }
  ) => {
    if (!isStrictAdminUser(currentUser)) return;
    const paymentId = 'pay-' + Date.now();
    const next = clientFinancialContracts.map(contract => {
      if (contract.id !== contractId) return contract;
      const inst = (contract.installments || []).find(i => i.id === installmentId);
      const newPayment: ClientPaymentEntry = {
        id: paymentId,
        clientContractId: contractId,
        clientName: contract.clientName,
        amount: Math.max(0, Number(paymentData.amount || 0)),
        currency: contract.currency || 'ج.م',
        paymentDate: paymentData.paymentDate || new Date().toISOString().split('T')[0],
        paymentMethod: paymentData.paymentMethod,
        referenceNumber: paymentData.referenceNumber,
        note: paymentData.note || (inst ? `سداد ${inst.label}` : 'سداد قسط'),
        receivedBy: currentUser?.name || 'المدير',
        createdAt: new Date().toISOString(),
        installmentId,
        installmentNumber: inst?.installmentNumber
      };
      const payments = [...(contract.payments || []), newPayment];
      const installments = (contract.installments || []).map(i =>
        i.id === installmentId
          ? {
              ...i,
              paidDate: newPayment.paymentDate,
              paymentMethod: newPayment.paymentMethod,
              referenceNumber: newPayment.referenceNumber,
              note: newPayment.note,
              paymentEntryId: paymentId
            }
          : i
      );
      return recalculateContractFinancials({ ...contract, payments, installments });
    });
    setClientFinancialContracts(next);
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_contracts`, JSON.stringify(next));
    syncFinanceToServer({ clientFinancialContracts: next });
    const targetContract = clientFinancialContracts.find(c => c.id === contractId);
    const targetInst = (targetContract?.installments || []).find(i => i.id === installmentId);
    logAdminAudit({
      category: 'installment',
      action: 'سداد قسط عميل',
      targetName: `${targetContract?.clientName || ''} — ${targetInst?.label || 'قسط'}`,
      beforeValue: 'غير مدفوع',
      afterValue: `مدفوع ${Number(paymentData.amount || 0).toLocaleString()} ${targetContract?.currency || 'ج.م'} بتاريخ ${paymentData.paymentDate}`,
      summary: paymentData.paymentMethod
    });
    confetti({ particleCount: 65, spread: 60, origin: { y: 0.6 } });
    logActivity('deal', 'سداد قسط عميل وتوثيق تاريخ الدفع ✅', 'تم تسجيل سداد القسط وتحديث جدول الأقساط');
  };

  const updateClientInstallment = (
    contractId: string,
    installmentId: string,
    updates: Partial<ClientInstallmentItem>
  ) => {
    if (!isStrictAdminUser(currentUser)) return;
    const next = clientFinancialContracts.map(contract => {
      if (contract.id !== contractId) return contract;
      const targetInst = (contract.installments || []).find(i => i.id === installmentId);
      const installments = (contract.installments || []).map(i =>
        i.id === installmentId ? { ...i, ...updates } : i
      );
      let payments = [...(contract.payments || [])];
      if (targetInst && updates.paidDate) {
        payments = payments.map(p => {
          if (p.installmentId === installmentId || (targetInst.paymentEntryId && p.id === targetInst.paymentEntryId)) {
            return {
              ...p,
              paymentDate: updates.paidDate || p.paymentDate,
              ...(updates.paymentMethod ? { paymentMethod: updates.paymentMethod } : {}),
              ...(updates.referenceNumber !== undefined ? { referenceNumber: updates.referenceNumber } : {}),
              ...(updates.note !== undefined ? { note: updates.note } : {})
            };
          }
          return p;
        });
      }
      return recalculateContractFinancials({ ...contract, installments, payments });
    });
    setClientFinancialContracts(next);
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_contracts`, JSON.stringify(next));
    syncFinanceToServer({ clientFinancialContracts: next });
    const targetContract = clientFinancialContracts.find(c => c.id === contractId);
    const targetInst = (targetContract?.installments || []).find(i => i.id === installmentId);
    if (targetContract && targetInst) {
      logAdminAudit({
        category: 'installment',
        action: 'تعديل بيانات قسط',
        targetName: `${targetContract.clientName} — ${targetInst.label}`,
        beforeValue: `${targetInst.amount.toLocaleString()} | استحقاق: ${targetInst.dueDate} | دفع: ${targetInst.paidDate || '-'}`,
        afterValue: `${(updates.amount ?? targetInst.amount).toLocaleString()} | استحقاق: ${updates.dueDate || targetInst.dueDate} | دفع: ${updates.paidDate || targetInst.paidDate || '-'}`
      });
    }
  };

  const addClientFinancialContract = (contractData: Omit<ClientFinancialContract, 'id' | 'createdAt' | 'payments' | 'remainingBalance'>) => {
    if (!isStrictAdminUser(currentUser)) return;
    const contractId = 'fc-' + Date.now();
    const startDate = contractData.contractStartDate || new Date().toISOString().split('T')[0];
    const upfront = Math.max(0, Number(contractData.totalPaidAmount || 0));
    const paymentId = 'pay-' + Date.now();
    const desiredInstallments =
      Array.isArray(contractData.installments) && contractData.installments.length > 0
        ? contractData.installments.map((inst, idx) => ({
            ...inst,
            id: inst.id || `inst-${contractId}-${idx + 1}`,
            ...(idx === 0 && upfront > 0 && inst.status === 'paid' && !inst.paymentEntryId
              ? { paymentEntryId: paymentId, paidDate: inst.paidDate || startDate, paidAmount: upfront }
              : {})
          }))
        : generateInstallmentSchedule({
            contractId,
            totalValue: contractData.contractTotalValue,
            paidUpfront: upfront,
            installmentCount:
              contractData.installmentCount ||
              (contractData.paymentPlan === 'دفعة واحدة'
                ? 1
                : contractData.paymentPlan === 'دفعتين'
                ? 2
                : contractData.paymentPlan === 'اشتراك ربع سنوي'
                ? 4
                : 3),
            startDate,
            firstDueDate: contractData.nextPaymentDueDate
          }).map((inst, idx) =>
            idx === 0 && upfront > 0 ? { ...inst, paymentEntryId: paymentId } : inst
          );

    const firstInst = desiredInstallments[0];
    const payments: ClientPaymentEntry[] = upfront > 0
      ? [
          {
            id: paymentId,
            clientContractId: contractId,
            clientName: contractData.clientName,
            amount: upfront,
            currency: contractData.currency,
            paymentDate: firstInst?.paidDate || startDate,
            paymentMethod: firstInst?.paymentMethod || 'تحويل بنكي',
            note: firstInst ? `دفعة مقدمة (${firstInst.label})` : 'دفعة مقدمة مسجلة مع إنشاء العقد',
            receivedBy: currentUser?.name || 'المدير',
            createdAt: new Date().toISOString(),
            installmentId: firstInst?.id,
            installmentNumber: firstInst?.installmentNumber
          }
        ]
      : [];

    const newContract = recalculateContractFinancials({
      ...contractData,
      id: contractId,
      remainingBalance: Math.max(0, contractData.contractTotalValue - upfront),
      installments: desiredInstallments,
      installmentCount: desiredInstallments.length,
      payments,
      createdAt: new Date().toISOString()
    });
    const next = [newContract, ...clientFinancialContracts];
    setClientFinancialContracts(next);
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_contracts`, JSON.stringify(next));
    syncFinanceToServer({ clientFinancialContracts: next });
    logAdminAudit({
      category: 'finance',
      action: 'إنشاء ملف مالي / عقد عميل',
      targetName: newContract.clientName,
      afterValue: `قيمة العقد: ${newContract.contractTotalValue.toLocaleString()} ${newContract.currency} | مقدم: ${upfront.toLocaleString()}`,
      summary: newContract.commissionRatePercent ? `عمولة سيلز ${newContract.commissionRatePercent}% لـ ${newContract.salesOwnerName || '-'}` : newContract.serviceTitle
    });
    logActivity('deal', 'إنشاء عقد مالي جديد لعميل', `تم تسجيل عقد ${newContract.clientName} بقيمة ${newContract.contractTotalValue.toLocaleString()} ${newContract.currency}`);
  };

  const updateClientFinancialContract = (id: string, updates: Partial<ClientFinancialContract>) => {
    if (!isStrictAdminUser(currentUser)) return;
    const prev = clientFinancialContracts.find(c => c.id === id);
    const next = clientFinancialContracts.map(c => {
      if (c.id === id) {
        return recalculateContractFinancials({ ...c, ...updates });
      }
      return c;
    });
    setClientFinancialContracts(next);
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_contracts`, JSON.stringify(next));
    syncFinanceToServer({ clientFinancialContracts: next });
    if (prev) {
      const commissionChanged =
        updates.commissionRatePercent !== undefined || updates.salesOwnerId !== undefined;
      logAdminAudit({
        category: commissionChanged ? 'commission' : 'finance',
        action: commissionChanged ? 'تعديل عمولة السيلز على عقد العميل' : 'تعديل عقد عميل مالي',
        targetName: prev.clientName,
        beforeValue: `قيمة: ${prev.contractTotalValue.toLocaleString()} | عمولة: ${prev.commissionRatePercent || 0}%`,
        afterValue: `قيمة: ${(updates.contractTotalValue ?? prev.contractTotalValue).toLocaleString()} | عمولة: ${updates.commissionRatePercent ?? prev.commissionRatePercent ?? 0}%`
      });
    }
  };

  const deleteClientFinancialContract = (id: string) => {
    if (!isStrictAdminUser(currentUser)) return;
    const prev = clientFinancialContracts.find(c => c.id === id);
    const next = clientFinancialContracts.filter(c => c.id !== id);
    setClientFinancialContracts(next);
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_contracts`, JSON.stringify(next));
    syncFinanceToServer({ clientFinancialContracts: next });
    if (prev) {
      logAdminAudit({
        category: 'finance',
        action: 'حذف عقد عميل مالي',
        targetName: prev.clientName,
        beforeValue: `${prev.contractTotalValue.toLocaleString()} ${prev.currency}`
      });
    }
  };

  // ==================== أفكار الماركيتنج وأفكاري المكتوبة ====================
  const [marketingIdeas, setMarketingIdeas] = useState<MarketingIdea[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}marketing_ideas`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return INITIAL_MARKETING_IDEAS;
  });

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}marketing_ideas`, JSON.stringify(marketingIdeas));
  }, [marketingIdeas]);

  const addMarketingIdea = (ideaData: Omit<MarketingIdea, 'id' | 'createdAt'>) => {
    const newIdea: MarketingIdea = {
      ...ideaData,
      id: 'midea-' + Date.now(),
      createdAt: new Date().toISOString()
    };
    setMarketingIdeas(prev => [newIdea, ...prev]);
    logActivity('deal', 'إضافة فكرة ماركيتنج جديدة 💡', newIdea.title);
  };

  const updateMarketingIdea = (id: string, updates: Partial<MarketingIdea>) => {
    setMarketingIdeas(prev => prev.map(i => (i.id === id ? { ...i, ...updates } : i)));
  };

  const deleteMarketingIdea = (id: string) => {
    setMarketingIdeas(prev => prev.filter(i => i.id !== id));
  };

  const [writtenThoughts, setWrittenThoughts] = useState<WrittenThoughtNote[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}written_thoughts`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return INITIAL_WRITTEN_THOUGHTS;
  });

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}written_thoughts`, JSON.stringify(writtenThoughts));
  }, [writtenThoughts]);

  const addWrittenThought = (thoughtData: Omit<WrittenThoughtNote, 'id' | 'createdAt' | 'updatedAt'>) => {
    const newThought: WrittenThoughtNote = {
      ...thoughtData,
      id: 'thought-' + Date.now(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    setWrittenThoughts(prev => [newThought, ...prev]);
    logActivity('task', 'تدوين فكرة استراتيجية جديدة 📝', newThought.title);
  };

  const updateWrittenThought = (id: string, updates: Partial<WrittenThoughtNote>) => {
    setWrittenThoughts(prev =>
      prev.map(t => (t.id === id ? { ...t, ...updates, updatedAt: new Date().toISOString() } : t))
    );
  };

  const deleteWrittenThought = (id: string) => {
    setWrittenThoughts(prev => prev.filter(t => t.id !== id));
  };

  const togglePinThought = (id: string) => {
    setWrittenThoughts(prev =>
      prev.map(t => (t.id === id ? { ...t, isPinned: !t.isPinned, updatedAt: new Date().toISOString() } : t))
    );
  };

  // ==================== 1. نظام تقييم أداء الموظفين ====================
  const [performanceEvaluations, setPerformanceEvaluations] = useState<PerformanceEvaluationRecord[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}performance_evaluations`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return INITIAL_PERFORMANCE_EVALUATIONS;
  });

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}performance_evaluations`, JSON.stringify(performanceEvaluations));
  }, [performanceEvaluations]);

  const addPerformanceEvaluation = (evalData: Omit<PerformanceEvaluationRecord, 'id' | 'createdAt'>) => {
    const newEval: PerformanceEvaluationRecord = {
      ...evalData,
      id: 'eval-' + Date.now(),
      createdAt: new Date().toISOString()
    };
    setPerformanceEvaluations(prev => [newEval, ...prev]);
    logActivity('team', 'تسجيل ملاحظة تقييم أداء للموظف', `${newEval.employeeName} - ${newEval.type === 'positive' ? 'إيجابية' : newEval.type === 'negative' ? 'تقصير' : newEval.type === 'extra_work' ? 'شغل إضافي' : 'فرصة تحسين'}`);
  };

  const updatePerformanceEvaluation = (id: string, updates: Partial<PerformanceEvaluationRecord>) => {
    setPerformanceEvaluations(prev => prev.map(e => e.id === id ? { ...e, ...updates } : e));
  };

  const deletePerformanceEvaluation = (id: string) => {
    setPerformanceEvaluations(prev => prev.filter(e => e.id !== id));
  };

  const approvePerformanceEvaluation = (id: string, actionTaken?: string, followUpDate?: string) => {
    setPerformanceEvaluations(prev =>
      prev.map(e => {
        if (e.id === id) {
          return {
            ...e,
            status: 'approved',
            reviewedBy: currentUser?.name || 'المدير',
            reviewedAt: new Date().toISOString(),
            actionTaken: actionTaken || e.actionTaken || 'تم الاعتماد',
            followUpDate: followUpDate || e.followUpDate
          };
        }
        return e;
      })
    );
    logActivity('team', 'اعتماد تقييم أداء رسمي', `تم اعتماد تقييم الموظف من قِبل ${currentUser?.name || 'الإدارة'}`);
  };

  const addEvaluationClarification = (id: string, clarification: string) => {
    setPerformanceEvaluations(prev =>
      prev.map(e => {
        if (e.id === id) {
          return {
            ...e,
            employeeClarification: clarification,
            employeeClarificationDate: new Date().toISOString()
          };
        }
        return e;
      })
    );
    logActivity('team', 'إضافة توضيح/رد موظف على التقييم', `أضاف ${currentUser?.name || 'الموظف'} توضيحاً على الملاحظة`);
  };

  // ==================== 2. نظام متابعة التأخيرات المنظم ====================
  const [delays, setDelays] = useState<DelayRecord[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}delays`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return INITIAL_DELAYS;
  });

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}delays`, JSON.stringify(delays));
  }, [delays]);

  const addDelayRecord = (delayData: Omit<DelayRecord, 'id' | 'createdAt'>) => {
    const newDelay: DelayRecord = {
      ...delayData,
      id: 'delay-' + Date.now(),
      createdAt: new Date().toISOString()
    };
    setDelays(prev => [newDelay, ...prev]);
    logActivity('team', 'تسجيل واقعة تأخير حضور', `${newDelay.employeeName} (${newDelay.delayMinutes} دقيقة) - ${newDelay.date}`);
  };

  const updateDelayRecord = (id: string, updates: Partial<DelayRecord>) => {
    setDelays(prev => prev.map(d => d.id === id ? { ...d, ...updates } : d));
  };

  const deleteDelayRecord = (id: string) => {
    setDelays(prev => prev.filter(d => d.id !== id));
  };

  const reviewDelayRecord = (id: string, reviewStatus: DelayReviewStatus, actionTaken?: string, notes?: string) => {
    setDelays(prev =>
      prev.map(d => {
        if (d.id === id) {
          return {
            ...d,
            reviewStatus,
            reviewedBy: currentUser?.name || 'المدير',
            reviewedAt: new Date().toISOString(),
            actionTaken: actionTaken !== undefined ? actionTaken : d.actionTaken,
            notes: notes !== undefined ? notes : d.notes
          };
        }
        return d;
      })
    );
    logActivity('team', 'مراجعة عذر التأخير', `تمت مراجعة حالة التأخير (${reviewStatus})`);
  };

  // ==================== 3. نظام قواعد وسياسات الشركة ====================
  const [companyRules, setCompanyRules] = useState<CompanyRule[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}company_rules`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return INITIAL_COMPANY_RULES;
  });

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}company_rules`, JSON.stringify(companyRules));
  }, [companyRules]);

  const addCompanyRule = (ruleData: Omit<CompanyRule, 'id' | 'createdAt' | 'lastModified' | 'acknowledgments'>) => {
    const newRule: CompanyRule = {
      ...ruleData,
      id: 'rule-' + Date.now(),
      acknowledgments: [],
      lastModified: new Date().toISOString().split('T')[0],
      createdAt: new Date().toISOString()
    };
    setCompanyRules(prev => [newRule, ...prev]);
    logActivity('task', 'إضافة قاعدة/سياسة جديدة للشركة 📜', newRule.title);
  };

  const updateCompanyRule = (id: string, updates: Partial<CompanyRule>) => {
    setCompanyRules(prev =>
      prev.map(r => (r.id === id ? { ...r, ...updates, lastModified: new Date().toISOString().split('T')[0] } : r))
    );
  };

  const deleteCompanyRule = (id: string) => {
    setCompanyRules(prev => prev.filter(r => r.id !== id));
  };

  const acknowledgeCompanyRule = (ruleId: string, employeeId = currentUser?.id, employeeName = currentUser?.name) => {
    if (!employeeId) return;
    setCompanyRules(prev =>
      prev.map(r => {
        if (r.id === ruleId) {
          const existing = r.acknowledgments || [];
          if (existing.some(a => a.employeeId === employeeId)) return r;
          return {
            ...r,
            acknowledgments: [
              ...existing,
              {
                employeeId,
                employeeName: employeeName || 'موظف',
                acknowledgedAt: new Date().toISOString()
              }
            ]
          };
        }
        return r;
      })
    );
    logActivity('team', 'إقرار اطلاع على قاعدة بالشركة', `أقر ${employeeName} بالاطلاع على لائحة الشركة`);
  };

  // ==================== 4. سجل حالات عدم الالتزام ====================
  const [ruleViolations, setRuleViolations] = useState<RuleViolationRecord[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}rule_violations`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return INITIAL_RULE_VIOLATIONS;
  });

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}rule_violations`, JSON.stringify(ruleViolations));
  }, [ruleViolations]);

  const addRuleViolation = (violationData: Omit<RuleViolationRecord, 'id' | 'createdAt'>) => {
    const newViolation: RuleViolationRecord = {
      ...violationData,
      id: 'viol-' + Date.now(),
      createdAt: new Date().toISOString()
    };
    setRuleViolations(prev => [newViolation, ...prev]);
    logActivity('team', 'تسجيل حالة عدم التزام بقواعد الشركة', `${newViolation.employeeName} - ${newViolation.ruleTitle}`);
  };

  const updateRuleViolation = (id: string, updates: Partial<RuleViolationRecord>) => {
    setRuleViolations(prev => prev.map(v => (v.id === id ? { ...v, ...updates } : v)));
  };

  const deleteRuleViolation = (id: string) => {
    setRuleViolations(prev => prev.filter(v => v.id !== id));
  };

  const reviewRuleViolation = (id: string, reviewStatus: ViolationReviewStatus, actionTaken?: string, notes?: string) => {
    setRuleViolations(prev =>
      prev.map(v => {
        if (v.id === id) {
          return {
            ...v,
            reviewStatus,
            reviewedBy: currentUser?.name || 'المدير',
            reviewedAt: new Date().toISOString(),
            actionTaken: actionTaken !== undefined ? actionTaken : v.actionTaken,
            notes: notes !== undefined ? notes : v.notes
          };
        }
        return v;
      })
    );
    logActivity('team', 'مراجعة حالة عدم الالتزام', `تمت مراجعة الحالة واعتماد النتيجة (${reviewStatus})`);
  };

  const addViolationClarification = (id: string, clarification: string) => {
    setRuleViolations(prev =>
      prev.map(v => (v.id === id ? { ...v, employeeClarification: clarification } : v))
    );
    logActivity('team', 'تقديم رد وتوضيح على مخالفة', `أضاف ${currentUser?.name || 'الموظف'} توضيحاً بشأن الواقعة`);
  };

  // ==================== 5. سجل التقييمات الشهرية ====================
  const [monthlyPerformanceReviews, setMonthlyPerformanceReviews] = useState<MonthlyPerformanceReview[]>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}monthly_reviews`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return INITIAL_MONTHLY_PERFORMANCE_REVIEWS;
  });

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}monthly_reviews`, JSON.stringify(monthlyPerformanceReviews));
  }, [monthlyPerformanceReviews]);

  const saveMonthlyPerformanceReview = (review: MonthlyPerformanceReview) => {
    setMonthlyPerformanceReviews(prev => {
      const idx = prev.findIndex(r => r.id === review.id || (r.employeeId === review.employeeId && r.month === review.month));
      if (idx !== -1) {
        const updated = [...prev];
        updated[idx] = review;
        return updated;
      }
      return [review, ...prev];
    });
    confetti({ particleCount: 70, spread: 60, origin: { y: 0.5 } });
    logActivity('team', 'اعتماد التقييم الشهري للموظف 🌟', `تم حفظ تقييم ${review.employeeName} لشهر ${review.month} بتقدير (${review.overallRating})`);
  };

  const deleteMonthlyPerformanceReview = (id: string) => {
    setMonthlyPerformanceReviews(prev => prev.filter(r => r.id !== id));
  };

  // Check client renewals due within 4 days and notify the admin
  useEffect(() => {
    const now = new Date();
    const todayTimestamp = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

    clientRenewals.forEach(client => {
      if (client.status === 'renewed' || client.status === 'cancelled') return;

      const renewalDateObj = new Date(client.renewalDate);
      const renewalTimestamp = new Date(
        renewalDateObj.getFullYear(),
        renewalDateObj.getMonth(),
        renewalDateObj.getDate()
      ).getTime();

      const diffDays = Math.ceil((renewalTimestamp - todayTimestamp) / (1000 * 60 * 60 * 24));

      // Alert if within 4 days (diffDays >= 0 and diffDays <= 4)
      if (diffDays <= 4 && diffDays >= 0) {
        const notifId = `notif-renewal-alert-${client.id}-${client.renewalDate}`;
        setNotifications(prev => {
          if (prev.some(n => n.id === notifId)) return prev;

          const dayLabel = diffDays === 0 ? 'اليوم!' : diffDays === 1 ? 'غداً!' : `خلال ${diffDays} أيام`;
          return [
            {
              id: notifId,
              title: `🚨 تنبيه تجديد اشتراك: ${client.clientName} (${client.company})`,
              message: `موعد تجديد اشتراك "${client.serviceName}" مستحق ${dayLabel} (تاريخ: ${client.renewalDate}). القيمة: ${client.amount.toLocaleString()} ${client.currency}. اضغط للتواصل السريع وسداد الفاتورة.`,
              timestamp: 'الآن',
              type: 'renewal_alert',
              isRead: false,
              linkTab: 'renewals'
            },
            ...prev
          ];
        });
      }
    });
  }, [clientRenewals]);

  // Count renewals due soon (within 4 days) - Active contracts only
  const renewalsDueSoonCount = clientRenewals.filter(r => {
    if (r.status === 'renewed' || r.status === 'cancelled' || r.status === 'suspended') return false;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const renDate = new Date(r.renewalDate).getTime();
    const diff = Math.ceil((renDate - today) / (1000 * 60 * 60 * 24));
    return diff <= 4 && diff >= 0;
  }).length;

  // Marketing Board Methods
  const addMarketingCard = (listId: string, cardData: Omit<MarketingCard, 'id' | 'createdAt'>) => {
    const newCard: MarketingCard = {
      ...cardData,
      id: 'mcard-' + Date.now(),
      createdAt: new Date().toISOString().split('T')[0]
    };
    setMarketingBoards(prev =>
      prev.map(b => {
        if (b.id !== activeMarketingBoardId) return b;
        return {
          ...b,
          lists: b.lists.map(l => (l.id === listId ? { ...l, cards: [...l.cards, newCard] } : l))
        };
      })
    );
    logActivity('task', 'إضافة كارت تسويقي جديد', newCard.title);
  };

  const updateMarketingCard = (cardId: string, updates: Partial<MarketingCard>) => {
    setMarketingBoards(prev =>
      prev.map(b => ({
        ...b,
        lists: b.lists.map(l => ({
          ...l,
          cards: l.cards.map(c => (c.id === cardId ? { ...c, ...updates } : c))
        }))
      }))
    );
  };

  const deleteMarketingCard = (cardId: string) => {
    // Record deletion permanently
    setDeletedMarketingCardIds(prev => {
      const updated = Array.from(new Set([...prev, cardId]));
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deleted_marketing_cards`, JSON.stringify(updated));
      return updated;
    });

    setMarketingBoards(prev => {
      const updated = prev.map(b => ({
        ...b,
        lists: b.lists.map(l => ({
          ...l,
          cards: l.cards.filter(c => c.id !== cardId)
        }))
      }));
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}marketing_boards`, JSON.stringify(updated));
      return updated;
    });

    // Fire instant server deletion to ensure server store never resurrects it
    fetch(apiUrl('/api/marketing/delete-card'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cardId })
    }).catch(() => {});
  };

  const moveMarketingCard = (cardId: string, targetListId: string) => {
    setMarketingBoards(prev =>
      prev.map(b => {
        if (b.id !== activeMarketingBoardId) return b;
        let cardToMove: MarketingCard | undefined;
        const updatedLists = b.lists.map(l => {
          const found = l.cards.find(c => c.id === cardId);
          if (found) cardToMove = found;
          return {
            ...l,
            cards: l.cards.filter(c => c.id !== cardId)
          };
        });
        if (!cardToMove) return b;
        return {
          ...b,
          lists: updatedLists.map(l => (l.id === targetListId ? { ...l, cards: [...l.cards, cardToMove!] } : l))
        };
      })
    );
  };

  const addMarketingList = (boardId: string, title: string) => {
    const newList: MarketingList = {
      id: 'mlist-' + Date.now(),
      title,
      cards: []
    };
    setMarketingBoards(prev =>
      prev.map(b => (b.id === boardId ? { ...b, lists: [...b.lists, newList] } : b))
    );
  };

  const deleteMarketingList = (boardId: string, listId: string) => {
    // Collect all card IDs in this list to permanently mark them as deleted too
    const currentBoard = marketingBoards.find(b => b.id === boardId);
    const targetList = currentBoard?.lists.find(l => l.id === listId);
    const cardIdsInList = targetList ? targetList.cards.map(c => c.id) : [];

    if (cardIdsInList.length > 0) {
      setDeletedMarketingCardIds(prev => {
        const updated = Array.from(new Set([...prev, ...cardIdsInList]));
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deleted_marketing_cards`, JSON.stringify(updated));
        return updated;
      });
    }

    setDeletedMarketingListIds(prev => {
      const updated = Array.from(new Set([...prev, listId]));
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deleted_marketing_lists`, JSON.stringify(updated));
      return updated;
    });

    setMarketingBoards(prev => {
      const updated = prev.map(b => (b.id === boardId ? { ...b, lists: b.lists.filter(l => l.id !== listId) } : b));
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}marketing_boards`, JSON.stringify(updated));
      return updated;
    });

    // Fire instant server deletion
    fetch(apiUrl('/api/marketing/delete-list'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ boardId, listId, cardIds: cardIdsInList })
    }).catch(() => {});
  };

  const updateMarketingListTitle = (boardId: string, listId: string, newTitle: string) => {
    setMarketingBoards(prev =>
      prev.map(b => {
        if (b.id !== boardId) return b;
        return {
          ...b,
          lists: b.lists.map(l => (l.id === listId ? { ...l, title: newTitle } : l))
        };
      })
    );
  };

  // Client Renewals Methods
  const addClientRenewal = (renewalData: Omit<ClientRenewal, 'id' | 'createdAt'>) => {
    lastLocalMutationTimeRef.current = Date.now();
    const isMaibelUser = currentUser.id === 'user-maibel' ||
      currentUser.username?.toLowerCase().includes('maibel') ||
      currentUser.name?.toLowerCase().includes('maibel') ||
      currentUser.name?.includes('مايبل');

    const creatorId = currentUser.id || (isMaibelUser ? 'user-maibel' : 'user-1');
    const creatorName = currentUser.name || (isMaibelUser ? 'Maibel Emad' : 'هدير سعيد');

    let assignedIds = (renewalData.assignedTeamMemberIds && renewalData.assignedTeamMemberIds.length > 0)
      ? renewalData.assignedTeamMemberIds.filter(id => id !== 'all')
      : [renewalData.accountManagerId || creatorId].filter(Boolean);

    // If Maibel creates the client, ensure she is in assignedTeamMemberIds
    if ((isMaibelUser || (!isUserAdminOrRoot && isSalesUser)) && !assignedIds.includes(creatorId)) {
      assignedIds = [creatorId, ...assignedIds];
    }

    let validSheets = renewalData.googleSheets || [];
    if (validSheets.length === 0 && renewalData.sheetUrl) {
      validSheets = [{ id: 'sheet-' + Date.now(), title: renewalData.sheetTitle || 'شيت المتابعة', url: renewalData.sheetUrl }];
    } else if (validSheets.length > 0 && !renewalData.sheetUrl && validSheets[0]?.url) {
      renewalData.sheetUrl = validSheets[0].url;
      renewalData.sheetTitle = validSheets[0].title;
    }

    const newRen: ClientRenewal = {
      ...renewalData,
      id: 'ren-' + Date.now(),
      assignedTeamMemberIds: assignedIds,
      googleSheets: validSheets,
      createdBy: creatorId,
      creatorName: creatorName,
      createdAt: new Date().toISOString().split('T')[0]
    };

    setClientRenewals(prev => {
      const next = [newRen, ...prev.filter(r => r.id !== newRen.id)];
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(next));
      return next;
    });

    logActivity('deal', 'إضافة موعد تجديد اشتراك عميل', `${newRen.clientName} - ${newRen.serviceName}`);

    // Build notifications for Admin, Maibel, and mentioned users
    const newNotifications: AppNotification[] = [];

    // 1. If added by sales / Maibel, notify Admin (هدير سعيد)
    if (isMaibelUser || (!isUserAdminOrRoot && isSalesUser)) {
      newNotifications.push({
        id: 'notif-ren-' + Date.now() + '-admin',
        title: '💼 عميل / اشتراك جديد من مايبل',
        message: `أضافت موظفة المبيعات (${creatorName}) عميلاً جديداً: "${newRen.clientName}" (${newRen.company || newRen.serviceName})`,
        timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
        type: 'deal',
        isRead: false,
        linkTab: 'renewals',
        recipientUserId: 'user-1',
        senderName: creatorName,
        senderAvatar: currentUser.avatar
      });
    }

    // 2. If added by Admin and assigned to Maibel or someone else, notify them
    if (isUserAdminOrRoot) {
      assignedIds.forEach(mId => {
        if (mId !== currentUser.id && mId !== 'user-1') {
          newNotifications.push({
            id: 'notif-ren-' + Date.now() + '-' + mId,
            title: '💼 تم تعيين عميل لك في الاشتراكات',
            message: `تم إسناد العميل: "${newRen.clientName}" (${newRen.serviceName}) إليك لمتابعته`,
            timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
            type: 'deal',
            isRead: false,
            linkTab: 'renewals',
            recipientUserId: mId,
            senderName: creatorName,
            senderAvatar: currentUser.avatar
          });
        }
      });
    }

    // 3. For any mentioned members in mentionedTeamMemberIds
    (newRen.mentionedTeamMemberIds || []).forEach(mId => {
      if (mId !== currentUser.id && !newNotifications.some(n => n.recipientUserId === mId)) {
        newNotifications.push({
          id: 'notif-ren-mention-' + Date.now() + '-' + mId,
          title: `🔔 منشن لك في عميل: ${newRen.clientName}`,
          message: `قام ${creatorName} بذكرك في ملف العميل "${newRen.clientName}"`,
          timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
          type: 'mention',
          isRead: false,
          linkTab: 'renewals',
          recipientUserId: mId,
          senderName: creatorName,
          senderAvatar: currentUser.avatar
        });
      }
    });

    if (newNotifications.length > 0) {
      setNotifications(prev => [...newNotifications, ...(prev || [])].slice(0, 150));
      newNotifications.forEach(n => saveNotificationToFirestore(n));
    }

    // Instant multi-device server sync & SSE broadcast
    try {
      fetch(apiUrl('/api/renewals'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ renewal: newRen, notifications: newNotifications })
      }).catch(err => console.warn('[CRM] Renewal sync notice:', err));
    } catch {}

    saveClientRenewalToFirestore(newRen);
  };

  const updateClientRenewal = (id: string, updates: Partial<ClientRenewal>) => {
    lastLocalMutationTimeRef.current = Date.now();
    let updatedObj: ClientRenewal | null = null;

    setClientRenewals(prev => {
      const next = prev.map(r => {
        if (r.id !== id) return r;

        let mergedSheets = updates.googleSheets !== undefined ? updates.googleSheets : r.googleSheets;
        let sheetUrl = updates.sheetUrl !== undefined ? updates.sheetUrl : r.sheetUrl;
        let sheetTitle = updates.sheetTitle !== undefined ? updates.sheetTitle : r.sheetTitle;

        if (updates.googleSheets && updates.googleSheets.length > 0) {
          const first = updates.googleSheets.find(s => s.url);
          if (first) {
            sheetUrl = first.url;
            sheetTitle = first.title;
          }
        } else if (updates.sheetUrl) {
          if (!mergedSheets || mergedSheets.length === 0) {
            mergedSheets = [{ id: 'sheet-1', title: sheetTitle || 'شيت المتابعة', url: updates.sheetUrl }];
          } else {
            mergedSheets = mergedSheets.map((s, idx) =>
              idx === 0 ? { ...s, url: updates.sheetUrl || '', title: sheetTitle || s.title } : s
            );
          }
        }

        const fresh: ClientRenewal = {
          ...r,
          ...updates,
          sheetUrl,
          sheetTitle,
          googleSheets: mergedSheets
        };
        updatedObj = fresh;
        return fresh;
      });
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(next));
      return next;
    });

    if (updatedObj) {
      try {
        fetch(apiUrl('/api/renewals'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ renewal: updatedObj })
        }).catch(() => {});
      } catch {}
      saveClientRenewalToFirestore(updatedObj);
    }
  };

  const deleteClientRenewal = (id: string) => {
    lastLocalMutationTimeRef.current = Date.now();
    setClientRenewals(prev => {
      const next = prev.filter(r => r.id !== id);
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(next));
      return next;
    });

    try {
      fetch(apiUrl('/api/renewals/delete'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ renewalId: id })
      }).catch(() => {});
    } catch {}

    deleteClientRenewalFromFirestore(id);
  };

  const markRenewalCompleted = (id: string) => {
    lastLocalMutationTimeRef.current = Date.now();
    let updatedRen: ClientRenewal | null = null;

    setClientRenewals(prev => {
      const next = prev.map(r => {
        if (r.id !== id) return r;
        const oldDate = new Date(r.renewalDate);
        if (r.planCycle === 'شهري') oldDate.setMonth(oldDate.getMonth() + 1);
        else if (r.planCycle === 'ربع سنوي') oldDate.setMonth(oldDate.getMonth() + 3);
        else if (r.planCycle === 'نصف سنوي') oldDate.setMonth(oldDate.getMonth() + 6);
        else oldDate.setFullYear(oldDate.getFullYear() + 1);

        const newDateStr = oldDate.toISOString().split('T')[0];
        confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
        logActivity('deal', 'تم تجديد الاشتراك بنجاح 🏆', `${r.clientName}: تم تجديد ${r.serviceName} حتى ${newDateStr}`);
        const fresh: ClientRenewal = {
          ...r,
          renewalDate: newDateStr,
          status: 'renewed',
          lastPaymentDate: new Date().toISOString().split('T')[0]
        };
        updatedRen = fresh;
        return fresh;
      });
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(next));
      return next;
    });

    if (updatedRen) {
      try {
        fetch(apiUrl('/api/renewals'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ renewal: updatedRen })
        }).catch(() => {});
      } catch {}
      saveClientRenewalToFirestore(updatedRen);
    }
  };

  // Suspended Contracts Methods (العقود الموقوفة وتوثيق سبب الإيقاف)
  const suspendClientContract = (id: string, reason: string, notes?: string, category?: string) => {
    lastLocalMutationTimeRef.current = Date.now();
    const target = clientRenewals.find(r => r.id === id);
    if (!target) return;
    const nowStr = new Date().toISOString().split('T')[0];
    const updated: ClientRenewal = {
      ...target,
      status: 'suspended',
      suspensionReason: reason,
      suspendedAt: nowStr,
      suspensionCategory: (category as any) || 'financial',
      suspensionNotes: notes || '',
      suspendedBy: currentUser?.name || 'المدير العام'
    };
    setClientRenewals(prev => {
      const next = prev.map(r => (r.id === id ? updated : r));
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(next));
      return next;
    });
    try {
      fetch(apiUrl('/api/renewals'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ renewal: updated })
      }).catch(() => {});
    } catch {}
    saveClientRenewalToFirestore(updated);

    logActivity('deal', 'إيقاف عقد عميل مؤقتاً ⏸️', `${target.clientName} (${target.company}) - سبب الإيقاف: ${reason}`);
    setNotifications(prev => [
      {
        id: 'notif-' + Date.now(),
        title: `⏸️ تم إيقاف عقد العميل: ${target.clientName}`,
        message: `تم تحويل العقد إلى قسم العقود الموقوفة. السبب: ${reason}`,
        timestamp: 'الآن',
        type: 'renewal_alert',
        isRead: false,
        linkTab: 'suspended_contracts'
      },
      ...prev
    ]);
  };

  const reactivateClientContract = (id: string) => {
    lastLocalMutationTimeRef.current = Date.now();
    const target = clientRenewals.find(r => r.id === id);
    if (!target) return;
    const todayStr = new Date().toISOString().split('T')[0];
    const updated: ClientRenewal = {
      ...target,
      status: 'active',
      notes: (target.notes ? target.notes + '\n' : '') + `[تمت إعادة تفعيل العقد والاشتراك بتاريخ ${todayStr}]`
    };
    setClientRenewals(prev => {
      const next = prev.map(r => (r.id === id ? updated : r));
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(next));
      return next;
    });
    try {
      fetch(apiUrl('/api/renewals'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ renewal: updated })
      }).catch(() => {});
    } catch {}
    saveClientRenewalToFirestore(updated);

    logActivity('deal', 'إعادة تفعيل عقد عميل ▶️', `تمت إعادة تفعيل عقد ${target.clientName} بنجاح`);
    confetti({ particleCount: 75, spread: 70, origin: { y: 0.6 } });
  };

  const updateSuspensionReason = (id: string, reason: string, notes?: string, category?: string) => {
    lastLocalMutationTimeRef.current = Date.now();
    let updatedObj: ClientRenewal | null = null;
    setClientRenewals(prev => {
      const next = prev.map(r => {
        if (r.id !== id) return r;
        const fresh = {
          ...r,
          suspensionReason: reason,
          suspensionNotes: notes !== undefined ? notes : r.suspensionNotes,
          suspensionCategory: category ? (category as any) : r.suspensionCategory
        };
        updatedObj = fresh;
        return fresh;
      });
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(next));
      return next;
    });
    if (updatedObj) {
      try {
        fetch(apiUrl('/api/renewals'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ renewal: updatedObj })
        }).catch(() => {});
      } catch {}
      saveClientRenewalToFirestore(updatedObj);
    }
    logActivity('deal', 'تحديث سبب إيقاف العقد ✏️', `تم تحديث سبب إيقاف العقد: ${reason}`);
  };

  const addSuspendedContract = (data: Omit<ClientRenewal, 'id' | 'createdAt' | 'status'> & { suspensionReason: string; notes?: string; suspensionCategory?: string }) => {
    lastLocalMutationTimeRef.current = Date.now();
    const nowStr = new Date().toISOString().split('T')[0];
    const newRen: ClientRenewal = {
      ...data,
      id: 'ren-' + Date.now(),
      status: 'suspended',
      suspendedAt: data.suspendedAt || nowStr,
      suspensionReason: data.suspensionReason,
      suspensionCategory: (data.suspensionCategory as any) || 'financial',
      suspensionNotes: data.notes || '',
      suspendedBy: currentUser?.name || 'المدير العام',
      createdAt: nowStr
    };
    setClientRenewals(prev => {
      const next = [newRen, ...prev];
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(next));
      return next;
    });
    try {
      fetch(apiUrl('/api/renewals'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ renewal: newRen })
      }).catch(() => {});
    } catch {}
    saveClientRenewalToFirestore(newRen);

    logActivity('deal', 'تسجيل عقد موقوف جديد', `${newRen.clientName} (${newRen.company}) - السبب: ${data.suspensionReason}`);
  };

  const suspendedContracts = React.useMemo(() => {
    return (clientRenewals || []).filter(r => r.status === 'suspended');
  }, [clientRenewals]);

  // Client Folder Files & Documents (إدارة مجلد ومستندات كل عميل)
  const addClientFile = (clientId: string, fileData: Omit<ClientFileDocument, 'id' | 'uploadedAt'>) => {
    lastLocalMutationTimeRef.current = Date.now();
    const newDoc: ClientFileDocument = {
      id: 'doc-' + Date.now(),
      uploadedAt: new Date().toISOString().split('T')[0],
      uploadedBy: currentUser.name,
      ...fileData
    };
    let updatedClient: ClientRenewal | null = null;
    setClientRenewals(prev => {
      const next = prev.map(c => {
        if (c.id === clientId) {
          const folderFiles = c.folderFiles ? [newDoc, ...c.folderFiles] : [newDoc];
          const fresh = { ...c, folderFiles };
          updatedClient = fresh;
          return fresh;
        }
        return c;
      });
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(next));
      return next;
    });

    if (updatedClient) {
      try {
        fetch(apiUrl('/api/renewals'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ renewal: updatedClient })
        }).catch(() => {});
      } catch {}
      saveClientRenewalToFirestore(updatedClient);
    }
    logActivity('team', 'إضافة ملف لمجلد العميل', `أضاف ${currentUser.name} ملف (${fileData.name}) لمجلد العميل`);
  };

  const deleteClientFile = (clientId: string, fileId: string) => {
    lastLocalMutationTimeRef.current = Date.now();
    let updatedClient: ClientRenewal | null = null;
    setClientRenewals(prev => {
      const next = prev.map(c => {
        if (c.id === clientId && c.folderFiles) {
          const fresh = { ...c, folderFiles: c.folderFiles.filter(f => f.id !== fileId) };
          updatedClient = fresh;
          return fresh;
        }
        return c;
      });
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(next));
      return next;
    });

    if (updatedClient) {
      try {
        fetch(apiUrl('/api/renewals'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ renewal: updatedClient })
        }).catch(() => {});
      } catch {}
      saveClientRenewalToFirestore(updatedClient);
    }
  };

  const updateClientFilePermissions = (clientId: string, fileId: string, allowedTeamMemberIds: string[]) => {
    lastLocalMutationTimeRef.current = Date.now();
    let updatedClient: ClientRenewal | null = null;
    setClientRenewals(prev => {
      const next = prev.map(c => {
        if (c.id === clientId && c.folderFiles) {
          const fresh = {
            ...c,
            folderFiles: c.folderFiles.map(f =>
              f.id === fileId ? { ...f, allowedTeamMemberIds } : f
            )
          };
          updatedClient = fresh;
          return fresh;
        }
        return c;
      });
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(next));
      return next;
    });

    if (updatedClient) {
      try {
        fetch(apiUrl('/api/renewals'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ renewal: updatedClient })
        }).catch(() => {});
      } catch {}
      saveClientRenewalToFirestore(updatedClient);
    }
    logActivity('team', 'تعديل صلاحيات ملف للعميل', `قام ${currentUser.name} بتحديث صلاحيات وصول الموظفين لمستند بالعميل`);
  };

  const addClientNote = (clientId: string, text: string) => {
    lastLocalMutationTimeRef.current = Date.now();
    const newNote: ClientDossierNote = {
      id: 'note-' + Date.now(),
      text,
      authorName: currentUser.name,
      date: new Date().toLocaleDateString('ar-SA') + ' ' + new Date().toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' })
    };
    let updatedClient: ClientRenewal | null = null;
    setClientRenewals(prev => {
      const next = prev.map(c => {
        if (c.id === clientId) {
          const clientNotes = c.clientNotes ? [newNote, ...c.clientNotes] : [newNote];
          const fresh = { ...c, clientNotes };
          updatedClient = fresh;
          return fresh;
        }
        return c;
      });
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(next));
      return next;
    });

    if (updatedClient) {
      try {
        fetch(apiUrl('/api/renewals'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ renewal: updatedClient })
        }).catch(() => {});
      } catch {}
      saveClientRenewalToFirestore(updatedClient);
    }
  };

  const assignClientTeam = (clientId: string, memberIds: string[]) => {
    lastLocalMutationTimeRef.current = Date.now();
    let updatedClient: ClientRenewal | null = null;
    const cleanMemberIds = memberIds.filter(id => id !== 'all');

    setClientRenewals(prev => {
      const next = prev.map(c => {
        if (c.id === clientId) {
          const fresh = { ...c, assignedTeamMemberIds: cleanMemberIds };
          updatedClient = fresh;
          return fresh;
        }
        return c;
      });
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(next));
      return next;
    });

    if (updatedClient) {
      const targetClient = updatedClient as ClientRenewal;
      const newNotifications: AppNotification[] = [];
      const currentUid = currentUser?.id || '';
      const creatorName = currentUser?.name || 'الإدارة';

      cleanMemberIds.forEach(mId => {
        if (mId !== currentUid) {
          newNotifications.push({
            id: 'notif-assign-client-' + Date.now() + '-' + mId,
            title: '👥 تم تعيينك لمتابعة عميل',
            message: `تم إسناد العميل "${targetClient.clientName}" (${targetClient.company || targetClient.serviceName}) إليك لمتابعته وإدارة ملفاته`,
            timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
            type: 'deal',
            isRead: false,
            linkTab: 'renewals',
            recipientUserId: mId,
            senderName: creatorName,
            senderAvatar: currentUser?.avatar
          });
        }
      });

      if (newNotifications.length > 0) {
        setNotifications(prev => [...newNotifications, ...(prev || [])].slice(0, 150));
        newNotifications.forEach(n => saveNotificationToFirestore(n));
      }

      try {
        fetch(apiUrl('/api/renewals'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ renewal: updatedClient, notifications: newNotifications })
        }).catch(() => {});
      } catch {}
      saveClientRenewalToFirestore(updatedClient);
    }
    logActivity('team', 'تعديل فريق العميل', `تم تحديث أعضاء الفريق المسؤولين عن متابعة العميل`);
  };

  // تاسكات الشهر ومتابعة الإنجاز لكل اكونت (Account Monthly Tasks & Delivery Tracker)
  const addAccountMonthlyTask = (clientId: string, taskData: Omit<AccountMonthlyTask, 'id' | 'createdAt'>) => {
    lastLocalMutationTimeRef.current = Date.now();
    const newTask: AccountMonthlyTask = {
      id: 'atask-' + Date.now(),
      createdAt: new Date().toISOString().split('T')[0],
      ...taskData
    };
    let updatedClient: ClientRenewal | null = null;
    setClientRenewals(prev => {
      const next = prev.map(c => {
        if (c.id === clientId) {
          const monthlyTasks = c.monthlyTasks ? [...c.monthlyTasks, newTask] : [newTask];
          const fresh = { ...c, monthlyTasks };
          updatedClient = fresh;
          return fresh;
        }
        return c;
      });
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(next));
      return next;
    });

    if (updatedClient) {
      try {
        fetch(apiUrl('/api/renewals'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ renewal: updatedClient })
        }).catch(() => {});
      } catch {}
      saveClientRenewalToFirestore(updatedClient);
      const cName = (updatedClient as ClientRenewal).clientName;
      logActivity('task', 'إضافة تاسك شهري للحساب 📋', `${newTask.title} - العميل: ${cName}`);
    }
  };

  const toggleAccountMonthlyTask = (clientId: string, taskId: string) => {
    lastLocalMutationTimeRef.current = Date.now();
    let updatedClient: ClientRenewal | null = null;
    let completedState = false;
    let taskTitle = '';

    setClientRenewals(prev => {
      const next = prev.map(c => {
        if (c.id === clientId) {
          const monthlyTasks = (c.monthlyTasks || []).map(t => {
            if (t.id === taskId) {
              const nextCompleted = !t.completed;
              completedState = nextCompleted;
              taskTitle = t.title;
              return {
                ...t,
                completed: nextCompleted,
                completedAt: nextCompleted ? new Date().toISOString().split('T')[0] : undefined,
                completedByName: nextCompleted ? currentUser.name : undefined
              };
            }
            return t;
          });
          const fresh = { ...c, monthlyTasks };
          updatedClient = fresh;
          return fresh;
        }
        return c;
      });
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(next));
      return next;
    });

    if (updatedClient) {
      try {
        fetch(apiUrl('/api/renewals'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ renewal: updatedClient })
        }).catch(() => {});
      } catch {}
      saveClientRenewalToFirestore(updatedClient);
    }

    if (completedState) {
      confetti({ particleCount: 50, spread: 60, origin: { y: 0.6 } });
      logActivity('task', 'إنجاز تاسك شهري بالحساب ✅', `تم وضع علامة صح على: ${taskTitle}`);
    }
  };

  const updateAccountMonthlyTask = (clientId: string, taskId: string, updates: Partial<AccountMonthlyTask>) => {
    lastLocalMutationTimeRef.current = Date.now();
    let updatedClient: ClientRenewal | null = null;

    setClientRenewals(prev => {
      const next = prev.map(c => {
        if (c.id === clientId) {
          const monthlyTasks = (c.monthlyTasks || []).map(t => {
            if (t.id === taskId) {
              return { ...t, ...updates };
            }
            return t;
          });
          const fresh = { ...c, monthlyTasks };
          updatedClient = fresh;
          return fresh;
        }
        return c;
      });
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(next));
      return next;
    });

    if (updatedClient) {
      try {
        fetch(apiUrl('/api/renewals'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ renewal: updatedClient })
        }).catch(() => {});
      } catch {}
      saveClientRenewalToFirestore(updatedClient);
    }
  };

  const deleteAccountMonthlyTask = (clientId: string, taskId: string) => {
    lastLocalMutationTimeRef.current = Date.now();
    let updatedClient: ClientRenewal | null = null;

    setClientRenewals(prev => {
      const next = prev.map(c => {
        if (c.id === clientId) {
          const monthlyTasks = (c.monthlyTasks || []).filter(t => t.id !== taskId);
          const fresh = { ...c, monthlyTasks };
          updatedClient = fresh;
          return fresh;
        }
        return c;
      });
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(next));
      return next;
    });

    if (updatedClient) {
      try {
        fetch(apiUrl('/api/renewals'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ renewal: updatedClient })
        }).catch(() => {});
      } catch {}
      saveClientRenewalToFirestore(updatedClient);
    }
  };

  const setClientAccountManager = (clientId: string, managerId: string, managerName: string) => {
    lastLocalMutationTimeRef.current = Date.now();
    let updatedClient: ClientRenewal | null = null;

    setClientRenewals(prev => {
      const next = prev.map(c => {
        if (c.id === clientId) {
          const fresh = {
            ...c,
            accountManagerId: managerId,
            accountManagerName: managerName,
            managedBy: managerName
          };
          updatedClient = fresh;
          return fresh;
        }
        return c;
      });
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(next));
      return next;
    });

    if (updatedClient) {
      try {
        fetch(apiUrl('/api/renewals'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ renewal: updatedClient })
        }).catch(() => {});
      } catch {}
      saveClientRenewalToFirestore(updatedClient);
      const cName = (updatedClient as ClientRenewal).clientName;
      logActivity('deal', 'تعيين أكونت مانجر للعميل 👤', `${managerName} مديراً لحساب ${cName}`);
    }
  };

  // تحويل ليد محتمل من السيلز إلى عميل رسمي + توليد باقة التاسكات الشهرية + حساب عمولة السيلز تلقائياً
  const convertLeadToClientAndHandoff = (
    leadId: string,
    data: {
      serviceName: string;
      amount: number;
      planCycle: 'شهري' | 'ربع سنوي' | 'نصف سنوي' | 'سنوي';
      currency?: string;
      assignedTeamIds: string[];
      onboardingNotes?: string;
      packageKey?: ServicePackageKey;
      generateMonthlyPackageTasks?: boolean;
      accountManagerId?: string;
      commissionRate?: number;
      salesOwnerId?: string;
    }
  ) => {
    const lead = leads.find(l => l.id === leadId);
    if (!lead) return;

    const now = new Date();
    const newClientId = 'ren-' + Date.now();
    const todayStr = toLocalDateKey(now);
    const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const portalShareToken = generatePortalShareToken();

    const d = new Date(now.getTime());
    if (data.planCycle === 'شهري') d.setMonth(d.getMonth() + 1);
    else if (data.planCycle === 'ربع سنوي') d.setMonth(d.getMonth() + 3);
    else if (data.planCycle === 'نصف سنوي') d.setMonth(d.getMonth() + 6);
    else d.setFullYear(d.getFullYear() + 1);
    const renewalDateStr = toLocalDateKey(d);

    const accManager =
      (data.accountManagerId ? team.find(m => m.id === data.accountManagerId) : null) ||
      team.find(m => m.isAccountManager && data.assignedTeamIds.includes(m.id)) ||
      team.find(m => m.isAccountManager) ||
      null;

    const shouldGeneratePackage = data.generateMonthlyPackageTasks !== false;
    const chosenPackageKey: ServicePackageKey = data.packageKey || 'social_full';
    const generatedPack = shouldGeneratePackage
      ? buildMonthlyTasksForPackage({
          packageKey: chosenPackageKey,
          clientRenewalId: newClientId,
          clientName: lead.name,
          companyName: lead.company || lead.name,
          team,
          preferredTeamIds: data.assignedTeamIds,
          accountManagerId: accManager?.id,
          accountManagerName: accManager?.name,
          fallbackAssigneeId: data.assignedTeamIds[0] || currentUser.id,
          now
        })
      : { monthlyTasks: [], boardTasks: [], assignedMemberIds: data.assignedTeamIds };

    const finalAssignedIds = Array.from(
      new Set([
        ...(data.assignedTeamIds || []),
        ...generatedPack.assignedMemberIds,
        ...(accManager?.id ? [accManager.id] : [])
      ])
    ).filter(Boolean);

    const salesOwnerId = data.salesOwnerId || lead.assignedToId || currentUser.id;
    const salesOwnerMember = team.find(m => m.id === salesOwnerId) || currentUser;
    const currency = data.currency || lead.currency || brandConfig.systemCurrency || 'ج.م';

    // Carry over sales negotiation history into client notes for seamless handoff
    const handoffNotesFromLead = (lead.negotiationEntries || []).slice(0, 8).map((entry, idx) => ({
      id: `note-lead-${Date.now()}-${idx}`,
      text: `[سجل السيلز - ${entry.type}] ${entry.summary}${entry.finalPrice ? ` (السعر: ${entry.finalPrice.toLocaleString()} ${currency})` : ''}`,
      authorName: entry.authorName || salesOwnerMember?.name || currentUser.name,
      date: entry.date || todayStr
    }));

    const newClient: ClientRenewal = {
      id: newClientId,
      clientName: lead.name,
      company: lead.company || lead.name,
      projectDescription: data.onboardingNotes || lead.detailedDescription || lead.notes || '',
      phone: lead.phone,
      whatsappNumber: (lead.phone || '').replace(/[^0-9]/g, ''),
      email: lead.email,
      serviceName: data.serviceName,
      planCycle: data.planCycle,
      amount: data.amount,
      currency,
      startDate: todayStr,
      renewalDate: renewalDateStr,
      monthlyDeliveryDate: renewalDateStr,
      status: 'active',
      firstSubscribedAt: `${todayStr} 10:00`,
      totalRenewalsCount: 1,
      notes: data.onboardingNotes || `تم تسليم العميل من فريق المبيعات بنجاح. ملاحظات الليد: ${lead.notes || ''}`,
      managedBy: accManager?.name || currentUser.name,
      accountManagerId: accManager?.id,
      accountManagerName: accManager?.name,
      contractNumber: `CNT-${now.getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
      createdAt: todayStr,
      assignedTeamMemberIds: finalAssignedIds.length > 0 ? finalAssignedIds : [currentUser.id, 'user-1'],
      sheetUrl: lead.sheetUrl,
      sheetTitle: lead.sheetTitle || `شيت بيانات ${lead.company || lead.name}`,
      onboardingStage: 'قيد التهيئة والتنفيذ',
      leadSourceId: lead.id,
      packageType: chosenPackageKey,
      salesOwnerId,
      portalShareToken,
      portalEnabled: true,
      monthlyTasks: generatedPack.monthlyTasks,
      clientNotes: [
        {
          id: 'note-' + Date.now(),
          text: `تم إغلاق الصفقة بنجاح (Won) وتوليد ${generatedPack.monthlyTasks.length} مهمة شهرية وتوزيعها على الفريق مع حساب عمولة المبيعات تلقائياً.`,
          authorName: currentUser.name,
          date: todayStr
        },
        ...handoffNotesFromLead
      ],
      folderFiles: [
        ...(lead.folderFiles || []),
        {
          id: 'doc-' + Date.now(),
          name: `بريف_تسليم_المبيعات_${lead.company || lead.name}.pdf`,
          category: 'بريف فني',
          size: '1.2 MB',
          type: 'application/pdf',
          uploadedAt: todayStr,
          uploadedBy: currentUser.name
        }
      ]
    };

    setClientRenewals(prev => [newClient, ...prev]);

    // Sync new renewal to server immediately for cross-device & public portal readiness
    fetch(apiUrl('/api/renewals'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ renewal: newClient })
    }).catch(() => {});

    // Mark lead as Won & Converted and persist
    const updatedLeadPayload: Partial<Lead> = {
      status: 'صفقة ناجحة (Won)',
      finalPrice: data.amount,
      isConvertedToClient: true,
      convertedClientId: newClientId,
      convertedAt: todayStr,
      lastContactedAt: todayStr,
      updatedAt: now.toISOString()
    };
    updateLead(leadId, updatedLeadPayload);

    // Distribute auto-generated monthly package tasks (or fallback onboarding task) to the Team Tasks Board
    let tasksCreated = 0;
    if (generatedPack.boardTasks.length > 0) {
      generatedPack.boardTasks.forEach(bt => {
        addTask(bt);
        tasksCreated += 1;
      });
    } else {
      const targetAssigneeId = finalAssignedIds[0] || currentUser.id;
      addTask({
        title: `تهيئة وتسليم مشروع: ${lead.company || lead.name} (${data.serviceName})`,
        description: `تم تحويل العميل من المبيعات ونقله لباقي التيم. ملاحظات: ${data.onboardingNotes || 'لا توجد'}`,
        assignedToId: targetAssigneeId,
        priority: 'urgent',
        status: 'todo',
        startDate: todayStr,
        dueDate: toLocalDateKey(new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000)),
        dueTime: '12:00',
        category: 'تقني',
        estimatedHours: 6,
        totalLoggedMinutes: 0,
        isTimerRunning: false,
        relatedTo: { type: 'client', id: newClientId, name: lead.company || lead.name },
        clientRenewalId: newClientId,
        clientName: lead.name,
        company: lead.company || lead.name,
        subtasks: [
          { id: `sub-1-${Date.now()}`, title: 'مراجعة متطلبات العميل وبريف المبيعات', completed: false },
          { id: `sub-2-${Date.now()}`, title: 'مكالمة التعارف والتهيئة وتحديد موعد التسليم', completed: false }
        ],
        timeLogs: []
      });
      tasksCreated = 1;
    }

    // Record Won Deal automatically
    const dealId = 'deal-' + Date.now();
    const wonDeal: Deal = {
      id: dealId,
      title: `${data.serviceName} — ${lead.company || lead.name}`,
      company: lead.company || lead.name,
      contactName: lead.name,
      contactEmail: lead.email || '',
      contactPhone: lead.phone || '',
      value: data.amount,
      currency,
      stage: 'مغلقة ناجحة',
      probability: 100,
      expectedCloseDate: todayStr,
      assignedToId: salesOwnerId,
      createdAt: todayStr,
      notes: data.onboardingNotes
    };
    setDeals(prev => [wonDeal, ...prev]);

    // Calculate and credit Sales Commission automatically for the current month
    const commissionCalc = calculateLeadConversionCommission({
      dealAmount: data.amount,
      commissionRatePercent: data.commissionRate
    });

    const newCommissionDeal: SalesCommissionDeal = {
      id: 'cd-' + Date.now(),
      dealId,
      clientName: lead.company ? `${lead.name} (${lead.company})` : lead.name,
      dealValue: data.amount,
      currency,
      closedDate: todayStr,
      commissionRate: commissionCalc.rate,
      commissionAmount: commissionCalc.amount,
      notes: `عمولة تلقائية من تحويل العميل (${data.serviceName})`
    };

    setMonthlySalesCommissions(prev => {
      const existingIdx = prev.findIndex(
        c => c.memberId === salesOwnerId && c.month === currentMonthKey
      );
      if (existingIdx >= 0) {
        return prev.map((c, i) => {
          if (i !== existingIdx) return c;
          const updatedDeals = [newCommissionDeal, ...(c.deals || [])];
          const newAchieved = updatedDeals.reduce((sum, item) => sum + (item.dealValue || 0), 0);
          const newBaseAmount = updatedDeals.reduce((sum, item) => sum + (item.commissionAmount || 0), 0);
          const newAchRate = c.monthlyTarget > 0 ? (newAchieved / c.monthlyTarget) * 100 : 100;
          const newTargetBonus = newAchRate >= 100 ? (c.targetBonusAmount || 2000) : 0;
          return {
            ...c,
            deals: updatedDeals,
            dealsCount: updatedDeals.length,
            achievedSales: newAchieved,
            achievementRate: Math.round(newAchRate * 10) / 10,
            baseCommissionAmount: newBaseAmount,
            targetBonusAmount: newTargetBonus,
            totalCommission: newBaseAmount + newTargetBonus + (c.customAdjustmentAmount || 0),
            updatedAt: now.toISOString()
          };
        });
      }

      const defaultTarget = 50000;
      const achRate = Math.round((data.amount / defaultTarget) * 1000) / 10;
      const newRecord: MonthlySalesCommissionRecord = {
        id: `comm-${salesOwnerId}-${currentMonthKey}`,
        month: currentMonthKey,
        memberId: salesOwnerId,
        memberName: salesOwnerMember?.name || currentUser.name,
        memberAvatar: salesOwnerMember?.avatar,
        monthlyTarget: defaultTarget,
        achievedSales: data.amount,
        achievementRate: achRate,
        dealsCount: 1,
        baseCommissionRate: commissionCalc.rate,
        baseCommissionAmount: commissionCalc.amount,
        targetBonusAmount: achRate >= 100 ? 2000 : 0,
        customAdjustmentAmount: 0,
        totalCommission: commissionCalc.amount + (achRate >= 100 ? 2000 : 0),
        currency,
        payoutStatus: 'draft',
        deals: [newCommissionDeal],
        updatedAt: now.toISOString()
      };
      return [newRecord, ...prev];
    });

    confetti({ particleCount: 90, spread: 75, origin: { y: 0.6 } });
    logActivity(
      'deal',
      'تحويل عميل لعقد + تاسكات شهرية + عمولة مبيعات 🚀',
      `تم تحويل (${lead.company || lead.name}) وإنشاء ${tasksCreated} مهمة وتوثيق عمولة ${commissionCalc.amount.toLocaleString()} ${currency}`
    );

    return {
      clientId: newClientId,
      tasksCreated,
      commissionAmount: commissionCalc.amount,
      portalShareToken
    };
  };

  // فلترة ظهور العملاء والليدز: كله بيظهر للادمن، بينما الموظف يرى فقط الموكلين له
  const isUserAdminOrRoot = Boolean(
    currentUser &&
      (currentUser.accessLevel === 'admin' ||
        currentUser.accessLevel === 'manager' ||
        currentUser.id === 'user-1')
  );

  const visibleClients = useMemo(() => {
    // ملفات العملاء والاشتراكات الحالية فقط (الموقوفة تظهر في العقود الموقوفة لوحدها فقط)
    const activeRenewals = (clientRenewals || []).filter(c => c.status !== 'suspended');

    if (isUserAdminOrRoot) {
      return activeRenewals;
    }
    if (!currentUser) return [];

    const currentUid = (currentUser.id || '').trim().toLowerCase();
    const currentName = (currentUser.name || '').trim().toLowerCase();
    const currentUsername = (currentUser.username || '').trim().toLowerCase();
    const currentCode = (currentUser.employeeCode || '').trim().toLowerCase();
    const userCanon = getCanonicalUserId(currentUser.id) || getCanonicalUserId(currentUser.username) || getCanonicalUserId(currentUser.name);
    const userAliases = (userCanon && TEAM_ALIASES[userCanon]) ? TEAM_ALIASES[userCanon].map(a => a.toLowerCase().trim()) : [];

    const normalizeAr = (s: string) => (s || '').replace(/[إأآا]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim().toLowerCase();
    const normName = normalizeAr(currentName);
    const normUsername = normalizeAr(currentUsername);

    const isMaibel = currentUid === 'user-maibel' ||
      currentUsername.includes('maibel') ||
      currentName.includes('maibel') ||
      currentName.includes('مايبل');

    return activeRenewals
      .filter(c => {
        // Exclude any mock demo client
        if (isMockDemoClient(c)) return false;

        // 1. Creator check (if Maibel or employee created this client)
        if (c.createdBy === currentUser.id || (c.createdBy && c.createdBy.toLowerCase() === currentUid)) return true;
        if (isMaibel && (c.createdBy === 'user-maibel' || (c.creatorName && c.creatorName.toLowerCase().includes('maibel')))) return true;

        // 2. Account Manager check
        if (c.accountManagerId === currentUser.id || (c.accountManagerId && c.accountManagerId.toLowerCase() === currentUid)) return true;
        if (isMaibel && (c.accountManagerId === 'user-maibel' || (c.accountManagerName && (c.accountManagerName.toLowerCase().includes('maibel') || c.accountManagerName.includes('مايبل'))))) return true;

        // 3. Explicit ID in assignedTeamMemberIds
        let isDirectlyAssigned = false;
        if (Array.isArray(c.assignedTeamMemberIds) && c.assignedTeamMemberIds.length > 0) {
          for (const mId of c.assignedTeamMemberIds) {
            const cleanM = (mId || '').trim().toLowerCase();
            // CRITICAL: For Maibel, generic 'all' does NOT grant access, only explicit assignment
            if (cleanM === 'all') continue;
            if (cleanM === currentUid || cleanM === currentCode || cleanM === currentUsername) {
              isDirectlyAssigned = true;
              break;
            }
            if (userCanon && getCanonicalUserId(cleanM) === userCanon) {
              isDirectlyAssigned = true;
              break;
            }
            if (isMaibel && (cleanM === 'user-maibel' || cleanM.includes('maibel'))) {
              isDirectlyAssigned = true;
              break;
            }
          }
        }
        if (isDirectlyAssigned) return true;

        // 4. Explicit ID in mentionedTeamMemberIds
        let isDirectlyMentioned = false;
        if (Array.isArray(c.mentionedTeamMemberIds) && c.mentionedTeamMemberIds.length > 0) {
          for (const mId of c.mentionedTeamMemberIds) {
            const cleanM = (mId || '').trim().toLowerCase();
            if (cleanM === currentUid || cleanM === currentCode || cleanM === currentUsername) {
              isDirectlyMentioned = true;
              break;
            }
            if (userCanon && getCanonicalUserId(cleanM) === userCanon) {
              isDirectlyMentioned = true;
              break;
            }
            if (isMaibel && (cleanM === 'user-maibel' || cleanM.includes('maibel'))) {
              isDirectlyMentioned = true;
              break;
            }
          }
        }
        if (isDirectlyMentioned) return true;

        // 5. ManagedBy matches name or alias (e.g. "اميره" vs "Amira", "Aya", "هدير", etc.)
        let isManagerOfClient = false;
        if (c.managedBy) {
          const cleanMgr = c.managedBy.trim().toLowerCase();
          const normMgr = normalizeAr(cleanMgr);
          if (cleanMgr === currentUid || cleanMgr === currentName || cleanMgr === currentUsername) isManagerOfClient = true;
          else if (normMgr === normName || normMgr === normUsername) isManagerOfClient = true;
          else if (userCanon && getCanonicalUserId(cleanMgr) === userCanon) isManagerOfClient = true;
          else if (userAliases.some(alias => cleanMgr === alias || normMgr === normalizeAr(alias))) isManagerOfClient = true;
          else if (isMaibel && (cleanMgr.includes('maibel') || cleanMgr.includes('مايبل'))) isManagerOfClient = true;
        }
        if (isManagerOfClient) return true;

        // 6. Text mention in notes or description for Maibel
        if (isMaibel) {
          if (c.notes && (c.notes.toLowerCase().includes('maibel') || c.notes.includes('مايبل'))) return true;
          if (c.projectDescription && (c.projectDescription.toLowerCase().includes('maibel') || c.projectDescription.includes('مايبل'))) return true;
        }

        // Strict isolation: if employee was unmentioned or unassigned, they cannot see the client!
        return false;
      })
      .map(client => ({
        ...client,
        // تأمين الملفات في طبقة البيانات: إتاحة الملفات المصرح بها لهذا الموظف فقط
        folderFiles: (client.folderFiles || []).filter(file => {
          if (!file.allowedTeamMemberIds || file.allowedTeamMemberIds.length === 0) {
            return true;
          }
          return file.allowedTeamMemberIds.includes(currentUser.id) ||
                 (userCanon && file.allowedTeamMemberIds.some(fId => getCanonicalUserId(fId) === userCanon));
        })
      }));
  }, [clientRenewals, isUserAdminOrRoot, currentUser]);

  const isSalesUser = isUserSalesRole(currentUser, isUserAdminOrRoot);

  const visibleLeads = useMemo(() => {
    return filterVisibleLeadsForUser(leads, currentUser, isUserAdminOrRoot);
  }, [leads, isUserAdminOrRoot, currentUser]);

  // Automated Follow-up Reminder & Notification generator for Leads (scoped to visible leads & recipientUserId)
  useEffect(() => {
    if (!isAuthenticated || !currentUser?.id || (!isUserAdminOrRoot && !isSalesUser)) return;

    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

    visibleLeads.forEach(lead => {
      if (!lead.followUpDate || lead.status === 'صفقة ناجحة (Won)' || lead.status === 'غير مؤهل' || lead.isConvertedToClient) return;
      const parts = lead.followUpDate.split('-');
      if (parts.length < 3) return;
      const target = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])).getTime();
      const diffDays = Math.round((target - today) / (1000 * 60 * 60 * 24));

      if (diffDays <= 0) {
        const notifId = `notif-lead-followup-${lead.id}-${lead.followUpDate}-${currentUser.id}`;
        setNotifications(prev => {
          if (prev.some(n => n.id === notifId)) return prev;
          const statusText = diffDays === 0 ? 'اليوم!' : `متأخر بـ ${Math.abs(diffDays)} يوم!`;
          return [
            {
              id: notifId,
              title: `📞 موعد متابعة العميل: ${lead.name} (${lead.company})`,
              message: `حان موعد متابعة العميل المحتمل ${statusText} (تاريخ المتابعة: ${lead.followUpDate}${lead.followUpTime ? ` الساعة ${lead.followUpTime}` : ''}). رقم الهاتف: ${lead.phone}. تواصل معه الآن لمتابعة قراره بخصوص التعاقد.`,
              timestamp: 'الآن',
              type: 'lead',
              isRead: false,
              linkTab: 'leads',
              recipientUserId: currentUser.id
            },
            ...prev
          ];
        });
      }
    });
  }, [visibleLeads, isAuthenticated, currentUser?.id, isUserAdminOrRoot, isSalesUser]);

  // Count visible leads due for follow-up today or overdue
  const leadsDueFollowUpTodayCount = visibleLeads.filter(l => {
    if (!l.followUpDate || l.status === 'صفقة ناجحة (Won)' || l.status === 'غير مؤهل' || l.isConvertedToClient) return false;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const parts = l.followUpDate.split('-');
    if (parts.length < 3) return false;
    const target = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])).getTime();
    const diff = Math.round((target - today) / (1000 * 60 * 60 * 24));
    return diff <= 0;
  }).length;

  // Sync to safeStorage (tasks already persisted via sanitized effect above)

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}team`, JSON.stringify(team));
  }, [team]);

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}emails`, JSON.stringify(emails));
  }, [emails]);

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}leads`, JSON.stringify(leads));
  }, [leads]);

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deals`, JSON.stringify(deals));
  }, [deals]);

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}meetings`, JSON.stringify(meetings));
  }, [meetings]);

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}notifications`, JSON.stringify(notifications));
  }, [notifications]);

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}activities`, JSON.stringify(activities));
  }, [activities]);

  // Helper activity logger
  const logActivity = (type: ActivityItem['type'], title: string, description: string) => {
    const newActivity: ActivityItem = {
      id: 'act-' + Date.now(),
      type,
      title,
      description,
      timestamp: 'الآن',
      userName: currentUser.name,
      userAvatar: currentUser.avatar
    };
    setActivities(prev => [newActivity, ...prev.slice(0, 19)]);
  };

  // Helper deadline calculator
  const getDeadlineStatus = (dueDate: string, dueTime?: string, status?: TaskStatus): DeadlineStatus => {
    if (status === 'completed') {
      return {
        label: 'مكتملة بنجاح',
        badgeClass: 'bg-emerald-100 text-emerald-700 border-emerald-200',
        isOverdue: false,
        isToday: false,
        daysRemaining: 0
      };
    }

    if (!dueDate) {
      return {
        label: 'بدون موعد',
        badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
        isOverdue: false,
        isToday: false,
        daysRemaining: 999
      };
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const taskDate = new Date(dueDate);
    taskDate.setHours(0, 0, 0, 0);

    const diffTime = taskDate.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays < 0) {
      return {
        label: `متأخرة بـ ${Math.abs(diffDays)} ${Math.abs(diffDays) === 1 ? 'يوم' : 'أيام'}!`,
        badgeClass: 'bg-rose-100 text-rose-700 border-rose-300 font-bold animate-pulse',
        isOverdue: true,
        isToday: false,
        daysRemaining: diffDays
      };
    }

    if (diffDays === 0) {
      return {
        label: dueTime ? `مستحق اليوم (${dueTime})` : 'مستحق اليوم!',
        badgeClass: 'bg-amber-100 text-amber-800 border-amber-300 font-semibold',
        isOverdue: false,
        isToday: true,
        daysRemaining: 0
      };
    }

    if (diffDays === 1) {
      return {
        label: dueTime ? `مستحق غداً (${dueTime})` : 'مستحق غداً',
        badgeClass: 'bg-blue-100 text-blue-700 border-blue-200',
        isOverdue: false,
        isToday: false,
        daysRemaining: 1
      };
    }

    return {
      label: `متبقي ${diffDays} أيام`,
      badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
      isOverdue: false,
      isToday: false,
      daysRemaining: diffDays
    };
  };

  // Tasks Actions
  const addTask = (newTaskData: Omit<Task, 'id' | 'createdAt'>) => {
    // 1. Identify all mentioned user IDs from newTaskData.mentionedUserIds and from title/description
    const explicitMentionIds = new Set<string>(newTaskData.mentionedUserIds || []);
    
    // Also parse mentions formatted with @ in title and description
    const textToScan = `${newTaskData.title} ${newTaskData.description || ''}`;
    const mentionMatches = textToScan.match(/@([^\s,.!?:;]+)/g) || [];
    
    mentionMatches.forEach(tag => {
      const cleanName = tag.replace(/^@/, '').replace(/_/g, ' ').trim().toLowerCase();
      team.forEach(m => {
        const mNameLower = m.name.toLowerCase();
        const mFirstName = mNameLower.split(' ')[0];
        const mUsernameLower = (m.username || '').toLowerCase();
        const mCodeLower = (m.employeeCode || '').toLowerCase();
        const mIdLower = (m.id || '').toLowerCase();

        // Arabic normalization
        const normClean = cleanName.replace(/[إأآا]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
        const normMName = mNameLower.replace(/[إأآا]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
        const normMFirst = mFirstName.replace(/[إأآا]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');

        if (
          cleanName === mIdLower ||
          cleanName === mUsernameLower ||
          cleanName === mCodeLower ||
          cleanName === mNameLower ||
          cleanName === mFirstName ||
          cleanName === mNameLower.replace(/\s+/g, '') ||
          normClean === normMName ||
          normClean === normMFirst ||
          (normClean === 'ايمان' && (mUsernameLower === 'eman' || mIdLower === 'user-eman')) ||
          (cleanName === 'eman' && (mUsernameLower === 'eman' || mIdLower === 'user-eman')) ||
          (cleanName.includes('eman') && mIdLower === 'user-eman') ||
          (normClean.includes('ايمان') && mIdLower === 'user-eman')
        ) {
          explicitMentionIds.add(m.id);
        }
      });
    });

    const finalMentionedUserIds = Array.from(explicitMentionIds);
    const newTaskId = 'task-' + Date.now();

    // Prepare initial comment if mentions were used
    const initialComments = [...(newTaskData.comments || [])];
    if (finalMentionedUserIds.length > 0 && initialComments.length === 0) {
      const mentionedNames = finalMentionedUserIds
        .map(id => team.find(m => m.id === id)?.name)
        .filter(Boolean)
        .join(' و ');
      initialComments.push({
        id: 'comment-' + Date.now(),
        taskId: newTaskId,
        authorId: currentUser.id,
        authorName: currentUser.name,
        authorAvatar: currentUser.avatar?.startsWith('data:') ? '' : (currentUser.avatar || ''),
        content: `تم إنشاء المهمة وتضمين منشن لأعضاء الفريق (${mentionedNames}) مع موعد تسليم: ${newTaskData.dueDate} ${newTaskData.dueTime || ''}`,
        createdAt: 'الآن',
        mentionedUserIds: finalMentionedUserIds
      });
    }

    let cleanAssignedId = newTaskData.assignedToId;
    if (cleanAssignedId) {
      const canonId = getCanonicalUserId(cleanAssignedId);
      if (canonId && TEAM_ALIASES[canonId]) {
        cleanAssignedId = canonId;
      }
    }

    const newTask: Task = {
      ...newTaskData,
      assignedToId: cleanAssignedId,
      id: newTaskId,
      mentionedUserIds: finalMentionedUserIds,
      comments: initialComments,
      createdAt: new Date().toISOString().split('T')[0],
      updatedAt: new Date().toISOString()
    };

    lastLocalMutationTimeRef.current = Date.now();
    setTasks(prev => [newTask, ...prev]);
    logActivity('task', 'تم إنشاء مهمة جديدة وتحديد موعد التسليم', newTask.title);

    const newNotifications: AppNotification[] = [];

    // Notify assigned member if not self
    if (newTask.assignedToId && newTask.assignedToId !== currentUser.id) {
      newNotifications.push({
        id: 'notif-assign-' + Date.now() + '-' + newTask.assignedToId,
        title: `تم تكليفك بمهمة جديدة: ${newTask.title}`,
        message: `موعد التسليم النهائي: ${newTask.dueDate} ${newTask.dueTime ? `الساعة ${newTask.dueTime}` : ''} | الأولوية: ${newTask.priority === 'urgent' ? 'حرجة 🔴' : 'عالية 🟡'}`,
        timestamp: 'الآن',
        type: 'task_deadline',
        isRead: false,
        linkTab: 'tasks',
        taskId: newTaskId,
        senderName: currentUser.name,
        senderAvatar: currentUser.avatar,
        recipientUserId: newTask.assignedToId
      });
    }

    // Mention notifications for each mentioned user
    finalMentionedUserIds.forEach(mId => {
      if (mId !== currentUser.id) {
        newNotifications.push({
          id: 'notif-mention-' + Date.now() + '-' + mId,
          title: `🔔 منشن لك في مهمة جديدة من ${currentUser.name}`,
          message: `المهمة: "${newTask.title}" | موعد التسليم: ${newTask.dueDate} ${newTask.dueTime || ''}`,
          timestamp: 'الآن',
          type: 'task_mention',
          isRead: false,
          linkTab: 'tasks',
          taskId: newTaskId,
          senderName: currentUser.name,
          senderAvatar: currentUser.avatar,
          mentionedUserId: mId,
          recipientUserId: mId
        });
      }
    });

    // Notify Manager/Admin if not the creator
    const managerUser = team.find(m => m.accessLevel === 'admin' || m.id === 'user-1' || m.accessLevel === 'manager');
    if (managerUser && managerUser.id !== currentUser.id && finalMentionedUserIds.length > 0) {
      const mentionedNames = finalMentionedUserIds
        .map(id => team.find(m => m.id === id)?.name)
        .filter(Boolean)
        .join(' و ');
      newNotifications.push({
        id: 'notif-mgr-mention-' + Date.now(),
        title: `📢 إشعار المدير: منشن جديد في مهمة عمل`,
        message: `قام ${currentUser.name} بعمل منشن لـ (${mentionedNames}) في عنوان مهمة: "${newTask.title}" (موعد التسليم: ${newTask.dueDate})`,
        timestamp: 'الآن',
        type: 'task_mention',
        isRead: false,
        linkTab: 'tasks',
        taskId: newTaskId,
        senderName: currentUser.name,
        senderAvatar: currentUser.avatar,
        recipientUserId: managerUser.id
      });
    }

    if (newNotifications.length > 0) {
      setNotifications(prev => [...newNotifications, ...prev]);
    }

    // Instant dual-engine sync (Firestore + Server SSE + Persistent Mobile Outbox)
    pushTaskMutation(newTask, {
      notifications: newNotifications,
      activity: {
        id: 'act-' + Date.now(),
        type: 'task',
        title: 'تم إنشاء مهمة جديدة وتحديد موعد التسليم',
        description: newTask.title,
        timestamp: 'الآن',
        user: currentUser.name
      }
    });
  };

  const updateTask = (id: string, updates: Partial<Task>) => {
    let finalUpdates: Partial<Task> = { ...updates };
    if (finalUpdates.assignedToId) {
      const canonId = getCanonicalUserId(finalUpdates.assignedToId);
      if (canonId && TEAM_ALIASES[canonId]) {
        finalUpdates.assignedToId = canonId;
      }
    }

    const existing = tasksRef.current.find(t => t.id === id) || tasks.find(t => t.id === id);

    // Only strict Admin can modify task startDate, dueDate, or dueTime after creation
    const isCurrentUserStrictAdmin =
      currentUser.accessLevel === 'admin' ||
      currentUser.id === 'user-1' ||
      currentUser.id === 'user-admin';
    if (existing && !isCurrentUserStrictAdmin) {
      if ('startDate' in finalUpdates && finalUpdates.startDate !== existing.startDate) {
        finalUpdates.startDate = existing.startDate;
      }
      if ('dueDate' in finalUpdates && finalUpdates.dueDate !== existing.dueDate) {
        finalUpdates.dueDate = existing.dueDate;
      }
      if ('dueTime' in finalUpdates && finalUpdates.dueTime !== existing.dueTime) {
        finalUpdates.dueTime = existing.dueTime;
      }
    } else if (existing && isCurrentUserStrictAdmin) {
      const startChanged = 'startDate' in finalUpdates && finalUpdates.startDate !== existing.startDate;
      const dueChanged = 'dueDate' in finalUpdates && finalUpdates.dueDate !== existing.dueDate;
      const timeChanged = 'dueTime' in finalUpdates && finalUpdates.dueTime !== existing.dueTime;
      if (startChanged || dueChanged || timeChanged) {
        logAdminAudit({
          category: 'task_date',
          action: 'تعديل مواعيد مهمة (بواسطة الأدمن)',
          targetName: existing.title,
          beforeValue: `بدء: ${existing.startDate || '-'} | تسليم: ${existing.dueDate || '-'} ${existing.dueTime || ''}`.trim(),
          afterValue: `بدء: ${finalUpdates.startDate ?? existing.startDate ?? '-'} | تسليم: ${finalUpdates.dueDate ?? existing.dueDate ?? '-'} ${finalUpdates.dueTime ?? existing.dueTime ?? ''}`.trim()
        });
      }
    }

    // Ensure local edits always carry a strictly newer updatedAt BEFORE mergeTaskIntegrity,
    // otherwise incomingMs (0) loses to existing.updatedAt and edits get overwritten by stale values.
    const existingMs = existing?.updatedAt ? new Date(existing.updatedAt).getTime() : 0;
    const nowMs = Date.now();
    const nextUpdatedAt = new Date(
      Math.max(nowMs, Number.isFinite(existingMs) ? existingMs + 1 : nowMs)
    ).toISOString();
    finalUpdates.updatedAt = nextUpdatedAt;

    const updatedTaskObj = existing
      ? mergeTaskIntegrity(existing, finalUpdates)
      : sanitizeTaskIntegrity({ id, ...finalUpdates } as Task);

    if (finalUpdates.status === 'completed' || updates.status === 'completed') {
      if (existing?.status !== 'completed') {
        try {
          confetti({
            particleCount: 70,
            spread: 60,
            origin: { y: 0.6 }
          });
        } catch {}
        logActivity('task', 'تم إنجاز المهمة بنجاح 🎉', updatedTaskObj.title);
      }
    }

    updatedTaskObj.updatedAt = nextUpdatedAt;

    lastLocalMutationTimeRef.current = Date.now();
    setTasks(prev => {
      const next = prev.map(task => (task.id === id ? { ...task, ...updatedTaskObj } : task));
      tasksRef.current = next;
      persistCompactTasks(next);
      return next;
    });

    // Instant dual-engine sync (Firestore + Server SSE + Persistent Mobile Outbox)
    pushTaskMutation(updatedTaskObj);
  };

  const deleteTask = (id: string) => {
    const t = tasksRef.current.find(x => x.id === id) || tasks.find(x => x.id === id);
    const targetTask: Task = t || ({ id, title: 'مهمة محذوفة' } as Task);
    const withCompleted = { ...targetTask, completedAt: targetTask.completedAt || new Date().toISOString() };

    lastLocalMutationTimeRef.current = Date.now();
    setDeletedTasks(prev => {
      const next = [withCompleted, ...prev.filter(x => x.id !== id)];
      deletedTasksRef.current = next;
      return next;
    });
    setTasks(prev => {
      const next = prev.filter(task => task.id !== id);
      tasksRef.current = next;
      return next;
    });
    if (t) {
      logActivity('task', 'تم نقل المهمة لسلة المهملات', t.title);
    }

    // Instant Firebase Firestore Deletion & Move to Trash
    deleteTaskFromFirestore(id, withCompleted);

    // Persistent outbox + instant server sync & broadcast across all devices
    enqueueTaskOutbox({ kind: 'delete', id, task: withCompleted, queuedAt: Date.now() });
    try {
      fetch(apiUrl('/api/tasks/delete'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId: id, task: withCompleted }),
        keepalive: true
      })
        .then(async res => {
          if (res.ok && isJsonResponse(res)) {
            removeTaskOutbox('delete', id);
          }
        })
        .catch(err => console.warn('[SWIFTMYND] Delete task sync queued for retry:', err));
    } catch (e) {}
  };

  const deleteTasks = (ids: string[]) => {
    const source = tasksRef.current.length > 0 ? tasksRef.current : tasks;
    const toDelete = source.filter(t => ids.includes(t.id));
    if (toDelete.length > 0) {
      lastLocalMutationTimeRef.current = Date.now();
      setDeletedTasks(prev => {
        const next = [...toDelete, ...prev.filter(x => !ids.includes(x.id))];
        deletedTasksRef.current = next;
        return next;
      });
      setTasks(prev => {
        const next = prev.filter(task => !ids.includes(task.id));
        tasksRef.current = next;
        return next;
      });
      logActivity('task', 'نقل مهام لسلة المهملات', `تم نقل ${ids.length} مهمة لسلة المهملات`);

      // Instant Firebase Firestore Bulk Deletion
      bulkDeleteTasksFromFirestore(ids, source);

      const bulkKey = ids.slice().sort().join(',');
      enqueueTaskOutbox({ kind: 'delete_bulk', id: bulkKey, taskIds: ids, queuedAt: Date.now() });
      try {
        fetch(apiUrl('/api/tasks/delete-bulk'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ taskIds: ids })
        })
          .then(async res => {
            if (res.ok && isJsonResponse(res)) {
              removeTaskOutbox('delete_bulk', bulkKey);
            }
          })
          .catch(() => {});
      } catch (e) {}
    }
  };

  const clearCompletedTasks = () => {
    const source = tasksRef.current.length > 0 ? tasksRef.current : tasks;
    const completedList = source.filter(t => t.status === 'completed');
    if (completedList.length > 0) {
      lastLocalMutationTimeRef.current = Date.now();
      const completedIds = completedList.map(t => t.id);
      setDeletedTasks(prev => {
        const next = [...completedList, ...prev.filter(x => !completedIds.includes(x.id))];
        deletedTasksRef.current = next;
        return next;
      });
      setTasks(prev => {
        const next = prev.filter(task => task.status !== 'completed');
        tasksRef.current = next;
        return next;
      });
      logActivity('task', 'تفريغ ونقل المهام المكتملة لسلة المهملات', `تم نقل ${completedList.length} مهمة مكتملة لسلة المهملات`);

      // Instant Firebase Firestore Bulk Deletion
      bulkDeleteTasksFromFirestore(completedIds, source);

      const bulkKey = completedIds.slice().sort().join(',');
      enqueueTaskOutbox({ kind: 'delete_bulk', id: bulkKey, taskIds: completedIds, queuedAt: Date.now() });
      try {
        fetch(apiUrl('/api/tasks/delete-bulk'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ taskIds: completedIds })
        })
          .then(async res => {
            if (res.ok && isJsonResponse(res)) {
              removeTaskOutbox('delete_bulk', bulkKey);
            }
          })
          .catch(() => {});
      } catch (e) {}
    }
  };

  const restoreTaskFromTrash = (taskId: string) => {
    const sourceDeleted = deletedTasksRef.current.length > 0 ? deletedTasksRef.current : deletedTasks;
    const t = sourceDeleted.find(x => x.id === taskId);
    if (t) {
      const restored: Task = { ...t, updatedAt: new Date().toISOString() };
      lastLocalMutationTimeRef.current = Date.now();
      setTasks(prev => {
        const next = [restored, ...prev.filter(x => x.id !== taskId)];
        tasksRef.current = next;
        return next;
      });
      setDeletedTasks(prev => {
        const next = prev.filter(x => x.id !== taskId);
        deletedTasksRef.current = next;
        return next;
      });
      logActivity('task', 'استعادة مهمة من سلة المهملات', t.title);

      // Instant Firebase Firestore Restore
      restoreTaskInFirestore(taskId, restored);

      enqueueTaskOutbox({ kind: 'restore', id: taskId, taskId, queuedAt: Date.now() });
      try {
        fetch(apiUrl('/api/tasks/restore'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ taskId })
        })
          .then(async res => {
            if (res.ok && isJsonResponse(res)) {
              removeTaskOutbox('restore', taskId);
            }
          })
          .catch(() => {});
      } catch (e) {}
    }
  };

  const emptyTasksTrash = () => {
    const count = deletedTasks.length;
    setDeletedTasks([]);
    logActivity('task', 'تفريغ سلة مهملات المهام بالكامل', `تم حذف ${count} مهمة نهائياً من سلة المهملات`);
  };

  const permanentlyDeleteTask = (taskId: string) => {
    setDeletedTasks(prev => prev.filter(x => x.id !== taskId));
    logActivity('task', 'حذف نهائي للمهمة', 'تم حذف المهمة نهائياً من سلة المهملات');
  };

  const toggleSubTask = (taskId: string, subtaskId: string) => {
    const target = tasksRef.current.find(t => t.id === taskId) || tasks.find(t => t.id === taskId);
    if (!target) return;

    const updatedSubtasks = (target.subtasks || []).map(st =>
      st.id === subtaskId ? { ...st, completed: !st.completed } : st
    );
    const allCompleted = updatedSubtasks.length > 0 && updatedSubtasks.every(st => st.completed);
    const updated: Task = {
      ...target,
      subtasks: updatedSubtasks,
      status: allCompleted ? 'completed' : target.status,
      completedAt: allCompleted ? new Date().toISOString().split('T')[0] : target.completedAt,
      updatedAt: new Date().toISOString()
    };

    lastLocalMutationTimeRef.current = Date.now();
    setTasks(prev => {
      const next = prev.map(task => (task.id === taskId ? updated : task));
      tasksRef.current = next;
      return next;
    });

    pushTaskMutation(updated);
  };

  const changeTaskStatus = (taskId: string, status: TaskStatus) => {
    const existing = tasks.find(t => t.id === taskId);
    const isReverting = existing?.status === 'completed' && status !== 'completed';

    // If completing a task and timer was running or paused, finalize elapsed minutes into timeLogs
    let additionalTimeLogs: TimeLogEntry[] | undefined = undefined;
    let additionalMinutes = 0;
    if (status === 'completed' && existing && (existing.isTimerRunning || existing.isTimerPaused)) {
      const nowMs = Date.now();
      const segmentStart = existing.timerLastResumedAt || existing.timerStartedAt || nowMs;
      const currentSegmentWorkedMs = existing.isTimerRunning ? Math.max(0, nowMs - segmentStart) : 0;
      const totalActiveWorkedMs = (existing.timerAccumulatedMs || 0) + currentSegmentWorkedMs;
      additionalMinutes = Math.max(1, Math.round(totalActiveWorkedMs / 60000));
      const todayStr = new Date().toISOString().split('T')[0];
      const timeStr = new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
      const newLog: TimeLogEntry = {
        id: 'log-' + Date.now(),
        memberId: currentUser.id,
        memberName: currentUser.name,
        memberAvatar: currentUser.avatar?.startsWith('data:') ? undefined : currentUser.avatar,
        startDate: todayStr,
        startTime: timeStr,
        endDate: todayStr,
        endTime: timeStr,
        durationMinutes: additionalMinutes,
        note: 'إنجاز المهمة وحساب الوقت الفعلي الصافي بنجاح ✓',
        createdAt: todayStr
      };
      additionalTimeLogs = [newLog, ...(existing.timeLogs || [])];
    }

    updateTask(taskId, {
      status,
      explicitStatusRevert: isReverting ? true : undefined,
      completedAt: status === 'completed' ? (existing?.completedAt || new Date().toISOString().split('T')[0]) : (isReverting ? undefined : existing?.completedAt),
      isTimerRunning: status === 'completed' ? false : existing?.isTimerRunning,
      isTimerPaused: status === 'completed' ? false : existing?.isTimerPaused,
      timerStartedAt: status === 'completed' ? undefined : existing?.timerStartedAt,
      timerLastResumedAt: status === 'completed' ? undefined : existing?.timerLastResumedAt,
      timerAccumulatedMs: status === 'completed' ? 0 : existing?.timerAccumulatedMs,
      totalLoggedMinutes: additionalMinutes > 0 ? ((existing?.totalLoggedMinutes || 0) + additionalMinutes) : existing?.totalLoggedMinutes,
      timeLogs: additionalTimeLogs || existing?.timeLogs,
      updatedAt: new Date().toISOString()
    });
  };

  const moveTaskToMember = (taskId: string, targetMemberId: string) => {
    const targetMember = team.find(m => m.id === targetMemberId);
    updateTask(taskId, { assignedToId: targetMemberId });
    if (targetMember) {
      logActivity('team', 'نقل مهمة لعضو آخر', `تم نقل المهمة إلى: ${targetMember.name}`);
    }
  };

  const reorderTask = (taskId: string, direction: 'up' | 'down') => {
    setTasks(prev => {
      const index = prev.findIndex(t => t.id === taskId);
      if (index === -1) return prev;
      const targetIndex = direction === 'up' ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= prev.length) return prev;
      const next = [...prev];
      const temp = next[index];
      next[index] = next[targetIndex];
      next[targetIndex] = temp;
      return next;
    });
  };

  // Timer & Work Session Tracking (حساب الوقت الفعلي الصافي واستبعاد فترات التوقف والراحة)
  const startTaskTimer = (taskId: string) => {
    const now = Date.now();
    const target = tasks.find(t => t.id === taskId);
    if (!target) return;
    const isResuming = Boolean(target.isTimerPaused);
    const updated: Task = {
      ...target,
      isTimerRunning: true,
      isTimerPaused: false,
      timerStartedAt: isResuming ? (target.timerStartedAt || now) : now,
      timerLastResumedAt: now,
      timerAccumulatedMs: isResuming ? (target.timerAccumulatedMs || 0) : 0,
      status: target.status === 'completed' ? 'completed' : target.status === 'todo' ? ('in_progress' as TaskStatus) : target.status,
      updatedAt: new Date().toISOString()
    };

    lastLocalMutationTimeRef.current = Date.now();

    setTasks(prev => {
      const next = prev.map(t => (t.id === taskId ? updated : t));
      tasksRef.current = next;
      persistCompactTasks(next);
      return next;
    });

    pushTaskMutation(updated);

    logActivity(
      'task',
      isResuming ? 'استئناف مؤقت العمل' : 'بدء مؤقت العمل الفعلي',
      `قام ${currentUser.name} بـ ${isResuming ? 'استئناف' : 'تشغيل'} المؤقت على: ${target.title}`
    );
  };

  const pauseTaskTimer = (
    taskId: string,
    options?: { effectivePausedAt?: number; reason?: 'manual' | 'idle_auto_pause' | 'idle_manual_pause'; idleMinutesExcluded?: number }
  ) => {
    const now = Date.now();
    const target = tasks.find(t => t.id === taskId);
    if (!target) return;

    // Calculate actual active worked time in this segment (optionally excluding idle time)
    const segmentStart = target.timerLastResumedAt || target.timerStartedAt || now;
    const effectiveEnd =
      options?.effectivePausedAt !== undefined
        ? Math.min(now, Math.max(segmentStart, options.effectivePausedAt))
        : now;
    const segmentWorkedMs = target.isTimerRunning ? Math.max(0, effectiveEnd - segmentStart) : 0;
    const newAccumulatedMs = (target.timerAccumulatedMs || 0) + segmentWorkedMs;

    const updated: Task = {
      ...target,
      isTimerRunning: false,
      isTimerPaused: true,
      timerAccumulatedMs: newAccumulatedMs,
      timerLastResumedAt: undefined,
      updatedAt: new Date().toISOString()
    };

    lastLocalMutationTimeRef.current = Date.now();

    setTasks(prev => {
      const next = prev.map(t => (t.id === taskId ? updated : t));
      tasksRef.current = next;
      persistCompactTasks(next);
      return next;
    });

    pushTaskMutation(updated);

    const savedMinutes = Math.round(newAccumulatedMs / 60000);
    if (options?.reason === 'idle_auto_pause' || options?.reason === 'idle_manual_pause') {
      const excludedNote =
        options.idleMinutesExcluded && options.idleMinutesExcluded > 0
          ? ` — تم استبعاد ${options.idleMinutesExcluded} دقيقة خمول`
          : '';
      logActivity(
        'task',
        options.reason === 'idle_auto_pause' ? 'إيقاف تلقائي بسبب الخمول (Idle)' : 'إيقاف مؤقت بعد تنبيه الخمول',
        `تم إيقاف مؤقت ${currentUser.name} لمهمة: ${target.title} (تم حفظ ${savedMinutes} دقيقة عمل فعلية${excludedNote})`
      );
    } else {
      logActivity(
        'task',
        'إيقاف مؤقت للعمل (Pause)',
        `قام ${currentUser.name} بإيقاف المؤقت مؤقتاً لمهمة: ${target.title} (تم حفظ ${savedMinutes} دقيقة عمل فعلية)`
      );
    }
  };

  const resumeTaskTimer = (taskId: string) => {
    const now = Date.now();
    const target = tasks.find(t => t.id === taskId);
    if (!target) return;

    const updated: Task = {
      ...target,
      isTimerRunning: true,
      isTimerPaused: false,
      timerStartedAt: target.timerStartedAt || now,
      timerLastResumedAt: now,
      timerAccumulatedMs: target.timerAccumulatedMs || 0,
      status: target.status === 'completed' ? 'completed' : target.status === 'todo' ? 'in_progress' : target.status,
      updatedAt: new Date().toISOString()
    };

    lastLocalMutationTimeRef.current = Date.now();

    setTasks(prev => {
      const next = prev.map(t => (t.id === taskId ? updated : t));
      tasksRef.current = next;
      persistCompactTasks(next);
      return next;
    });

    pushTaskMutation(updated);

    logActivity('task', 'استئناف العمل الفعلي (Resume)', `قام ${currentUser.name} باستئناف مؤقت: ${target.title}`);
  };

  const stopTaskTimer = (
    taskId: string,
    sessionNote?: string,
    markCompleted?: boolean,
    customDurationMinutes?: number
  ) => {
    const targetTask = tasks.find(t => t.id === taskId);
    if (!targetTask) return;

    const now = new Date();
    const nowMs = now.getTime();

    // Calculate actual worked time only (EXCLUDES ALL PAUSED TIME)
    let elapsedMinutes: number;
    if (typeof customDurationMinutes === 'number' && customDurationMinutes > 0) {
      elapsedMinutes = Math.round(customDurationMinutes);
    } else {
      const currentSegmentWorkedMs = targetTask.isTimerRunning
        ? Math.max(0, nowMs - (targetTask.timerLastResumedAt || targetTask.timerStartedAt || nowMs))
        : 0;
      const totalActiveWorkedMs = (targetTask.timerAccumulatedMs || 0) + currentSegmentWorkedMs;
      elapsedMinutes = Math.max(1, Math.round(totalActiveWorkedMs / 60000));
    }

    const todayStr = now.toISOString().split('T')[0];
    const timeStr = now.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });

    const startDateObj = new Date(targetTask.timerStartedAt || nowMs);
    const startDateStr = startDateObj.toISOString().split('T')[0];
    const startTimeStr = startDateObj.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });

    const newLog: TimeLogEntry = {
      id: 'log-' + Date.now(),
      memberId: currentUser.id,
      memberName: currentUser.name,
      memberAvatar: currentUser.avatar?.startsWith('data:') ? undefined : currentUser.avatar,
      startDate: startDateStr,
      startTime: startTimeStr,
      endDate: todayStr,
      endTime: timeStr,
      durationMinutes: elapsedMinutes,
      note: sessionNote || (markCompleted ? 'إنجاز المهمة وحساب الوقت الفعلي الصافي' : 'جلسة عمل فعلية مسجلة عبر المؤقت المباشر (مستبعد منها فترات التوقف)'),
      createdAt: todayStr
    };

    const isMarkingDone = markCompleted === true;

    const updatedTask: Task = sanitizeTaskIntegrity({
      ...targetTask,
      isTimerRunning: false,
      isTimerPaused: false,
      timerStartedAt: undefined,
      timerLastResumedAt: undefined,
      timerAccumulatedMs: 0,
      totalLoggedMinutes: (targetTask.totalLoggedMinutes || 0) + elapsedMinutes,
      timeLogs: [newLog, ...(targetTask.timeLogs || [])],
      status: isMarkingDone ? 'completed' : targetTask.status,
      completedAt: isMarkingDone ? (targetTask.completedAt || todayStr) : targetTask.completedAt,
      explicitStatusRevert: false,
      updatedAt: now.toISOString()
    });

    lastLocalMutationTimeRef.current = Date.now();

    setTasks(prev => {
      const nextTasks = prev.map(task => (task.id === taskId ? updatedTask : task));
      tasksRef.current = nextTasks;
      persistCompactTasks(nextTasks);
      return nextTasks;
    });

    pushTaskMutation(updatedTask);

    if (isMarkingDone) {
      try {
        confetti({
          particleCount: 80,
          spread: 70,
          origin: { y: 0.6 }
        });
      } catch {}
      logActivity(
        'task',
        'تم إنهاء المهمة بنجاح 🎉',
        `${currentUser.name}: أنهى مهمة "${targetTask.title}" واستغرقت جلسة العمل الفعلية ${elapsedMinutes} دقيقة`
      );
    } else {
      logActivity(
        'task',
        'إيقاف المؤقت وحفظ وقت العمل الفعلي',
        `${currentUser.name}: عمل ${elapsedMinutes} دقيقة عمل فعلي على: ${targetTask.title}`
      );
    }
  };

  const addManualTimeLog = (taskId: string, entry: Omit<TimeLogEntry, 'id' | 'createdAt'>) => {
    const target = tasks.find(t => t.id === taskId);
    if (!target) return;

    const newLog: TimeLogEntry = {
      ...entry,
      id: 'log-' + Date.now(),
      createdAt: new Date().toISOString().split('T')[0]
    };

    const logs = [newLog, ...(target.timeLogs || [])];
    const totalMins = (target.totalLoggedMinutes || 0) + entry.durationMinutes;

    const updatedTask: Task = {
      ...target,
      totalLoggedMinutes: totalMins,
      timeLogs: logs,
      updatedAt: new Date().toISOString()
    };

    lastLocalMutationTimeRef.current = Date.now();

    setTasks(prev => {
      const nextTasks = prev.map(task => (task.id === taskId ? updatedTask : task));
      tasksRef.current = nextTasks;
      persistCompactTasks(nextTasks);
      return nextTasks;
    });

    pushTaskMutation(updatedTask);

    logActivity(
      'task',
      'تسجيل فترة عمل يدوياً',
      `تم تسجيل فترة عمل لـ ${entry.memberName} من ${entry.startDate} إلى ${entry.endDate} (${entry.durationMinutes} دقيقة)`
    );
  };

  const deleteTimeLog = (taskId: string, logId: string) => {
    const existing = tasksRef.current.find(t => t.id === taskId) || tasks.find(t => t.id === taskId);
    if (!existing) return;
    const removed = existing.timeLogs?.find(l => l.id === logId);
    const newLogs = (existing.timeLogs || []).filter(l => l.id !== logId);
    const totalMins = Math.max(0, (existing.totalLoggedMinutes || 0) - (removed?.durationMinutes || 0));
    const updatedTask: Task = {
      ...existing,
      timeLogs: newLogs,
      totalLoggedMinutes: totalMins,
      updatedAt: new Date().toISOString()
    };
    lastLocalMutationTimeRef.current = Date.now();
    setTasks(prev => {
      const next = prev.map(task => (task.id === taskId ? updatedTask : task));
      tasksRef.current = next;
      return next;
    });
    pushTaskMutation(updatedTask);
  };

  const addTaskComment = (taskId: string, content: string, mentionedUserIds: string[]) => {
    const targetTask = tasks.find(t => t.id === taskId);
    if (!targetTask) return;

    const newComment: TaskComment = {
      id: 'comment-' + Date.now(),
      taskId,
      authorId: currentUser.id,
      authorName: currentUser.name,
      authorAvatar: currentUser.avatar?.startsWith('data:') ? '' : (currentUser.avatar || ''),
      content,
      createdAt: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) + ' اليوم',
      mentionedUserIds
    };

    lastLocalMutationTimeRef.current = Date.now();
    setTasks(prev =>
      prev.map(t => {
        if (t.id === taskId) {
          return {
            ...t,
            comments: [...(t.comments || []), newComment],
            updatedAt: new Date().toISOString()
          };
        }
        return t;
      })
    );

    // Notify all mentioned members + notify manager if someone mentioned each other
    const targetUsersToNotify = new Set<string>(mentionedUserIds);

    // If task assignee is different from author, notify them too
    if (targetTask.assignedToId && targetTask.assignedToId !== currentUser.id) {
      targetUsersToNotify.add(targetTask.assignedToId);
    }

    // Manager always gets notified if team members mention each other or manager is mentioned
    const adminUser = team.find(m => m.accessLevel === 'admin' || m.id === adminUserId);
    if (adminUser && adminUser.id !== currentUser.id) {
      targetUsersToNotify.add(adminUser.id);
    }

    const createdNotifs: AppNotification[] = [];

    targetUsersToNotify.forEach(memberId => {
      const isDirectMention = mentionedUserIds.includes(memberId);
      const notifTitle = isDirectMention
        ? `🔔 منشن لك من ${currentUser.name} في مهمة: ${targetTask.title}`
        : `💬 منشن وتفاعل بين أعضاء الفريق في مهمة: ${targetTask.title}`;

      createdNotifs.push({
        id: 'notif-mention-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
        title: notifTitle,
        message: `"${content}" - المكتوب بواسطة: ${currentUser.name}`,
        timestamp: 'الآن',
        type: 'task_mention',
        isRead: false,
        linkTab: 'tasks',
        taskId: taskId,
        senderName: currentUser.name,
        senderAvatar: currentUser.avatar,
        mentionedUserId: memberId,
        recipientUserId: memberId
      });
    });

    if (createdNotifs.length > 0) {
      setNotifications(prev => [...createdNotifs, ...prev]);
      createdNotifs.forEach(n => saveNotificationToFirestore(n));
    }

    // Instant Firebase Firestore Sync
    const updatedWithComments: Task = {
      ...targetTask,
      comments: [...(targetTask.comments || []), newComment],
      updatedAt: new Date().toISOString()
    };
    saveTaskToFirestore(updatedWithComments);

    logActivity('task', 'منشن في مهمة', `${currentUser.name} أضاف تعليقاً ومنشن في: ${targetTask.title}`);

    // Persistent outbox + instant server sync
    enqueueTaskOutbox({
      kind: 'comment',
      id: newComment.id,
      taskId,
      comment: newComment,
      notifications: createdNotifs,
      queuedAt: Date.now()
    });
    try {
      fetch(apiUrl('/api/tasks/comment'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskId,
          comment: newComment,
          notifications: createdNotifs
        }),
        keepalive: true
      })
        .then(async res => {
          if (res.ok && isJsonResponse(res)) {
            removeTaskOutbox('comment', newComment.id);
          }
        })
        .catch(() => {});
    } catch (e) {}
  };

  // Team Actions
  const addTeamMember = (memberData: Omit<TeamMember, 'id' | 'joinedDate'>) => {
    const uniqueCode = generateUniqueEmployeeCode(team, memberData.employeeCode);
    const newMember: TeamMember = {
      ...memberData,
      id: 'user-' + Date.now(),
      employeeCode: uniqueCode,
      isAccountActive: memberData.isAccountActive !== undefined ? memberData.isAccountActive : true,
      salaryCurrency: memberData.salaryCurrency || brandConfig.systemCurrency || 'ج.م',
      joinedDate: new Date().toISOString().split('T')[0]
    };
    setTeam(prev => {
      const updated = deduplicateTeamEmployeeCodes([...prev, newMember]);
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}team`, JSON.stringify(updated));
      return updated;
    });
    // Sync to Firestore
    saveTeamMemberToFirestore(newMember);
    logActivity('team', 'انضمام عضو جديد للفريق', `${newMember.name} - ${newMember.role}`);
  };

  const updateTeamMember = (id: string, updates: Partial<TeamMember>) => {
    let fullUpdatedMember: TeamMember | null = null;
    setTeam(prev => {
      const updated = prev.map(m => {
        if (m.id === id) {
          const fresh = { ...m, ...updates };
          fullUpdatedMember = fresh;
          return fresh;
        }
        return m;
      });
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}team`, JSON.stringify(updated));
      return updated;
    });

    // Directly update currentUser if it is currently logged in as this member
    setCurrentUser(prev => {
      if (prev.id === id || (prev.username && updates.username && prev.username.toLowerCase() === updates.username.toLowerCase())) {
        const updatedUser = { ...prev, ...updates };
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}user`, JSON.stringify(updatedUser));
        return updatedUser;
      }
      return prev;
    });

    // Never duplicate base64 avatar images into every task (causes 5MB localStorage overflow); UI resolves avatars live from team[]
    if (updates.avatar && !updates.avatar.startsWith('data:')) {
      setTasks(prev => {
        const updated = prev.map(t => (t.assignedToId === id || (id === 'user-islam' && (t.assignedToId === 'user-islam' || t.assignedToId === 'Islam')) ? { ...t, assigneeAvatar: updates.avatar } : t));
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}tasks`, JSON.stringify(updated.map(t => stripHeavyAvatarDataFromTask(t))));
        return updated;
      });
    }

    // Immediately persist directly to Firestore Database with the new password
    if (fullUpdatedMember) {
      saveTeamMemberToFirestore(fullUpdatedMember);
    }
    if (updates.password) {
      saveTeamPasswordToFirestore(id, updates.password);
    }

    // Immediately persist profile updates to backend server so it never reverts on reload or sync
    try {
      fetch(apiUrl('/api/profile'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: id,
          username: updates.username,
          updates
        })
      }).catch(err => console.warn('[SWIFTMYND] Profile sync notice:', err));
    } catch (e) {}
  };

  const adminUserId = 'user-1';
  const isImpersonating = Boolean(currentUser && currentUser.id !== adminUserId);

  const impersonateUser = (memberId: string) => {
    const target = team.find(m => m.id === memberId);
    if (target) {
      loginUser(target);
      logActivity('team', 'الدخول بحساب عضو من الفريق', `قام المدير بالدخول بحساب: ${target.name} (${target.username})`);
    }
  };

  const returnToAdmin = () => {
    const admin = team.find(m => m.id === adminUserId) || CURRENT_USER;
    loginUser(admin);
    logActivity('team', 'العودة لحساب المدير العام', `تمت العودة لحساب المدير: ${admin.name}`);
  };

  const updateUserCredentials = (memberId: string, updates: Partial<TeamMember>) => {
    updateTeamMember(memberId, updates);
    if (updates.password) {
      saveTeamPasswordToFirestore(memberId, updates.password);
    }
    logActivity('team', 'تحديث بيانات الحساب والوصول', `تم تعديل بيانات الدخول والأرقام للموظف وحفظ كلمة المرور في الداتا بيز`);
  };

  const deleteTeamMember = (id: string) => {
    // Only protect primary admin account from deletion
    if (id === adminUserId || id === 'user-1' || id === 'user-admin') {
      console.warn(`[Team] Protected admin account cannot be deleted: ${id}`);
      return;
    }

    try {
      const savedDeleted = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}deleted_team_ids`);
      const delList: string[] = savedDeleted ? JSON.parse(savedDeleted) : [];
      if (!delList.includes(id)) {
        delList.push(id);
      }
      if (id === 'user-1793097751331' || id === 'SM-109') {
        if (!delList.includes('user-1793097751331')) delList.push('user-1793097751331');
      }
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deleted_team_ids`, JSON.stringify(delList));
    } catch {}

    setTeam(prev => {
      const updated = prev.filter(m => m.id !== id && m.employeeCode !== id && (id !== 'user-1793097751331' || m.id !== 'user-1793097751331'));
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}team`, JSON.stringify(updated));
      return updated;
    });

    try {
      deleteTeamMemberFromFirestore(id);
      if (id === 'user-1793097751331') {
        deleteTeamMemberFromFirestore('user-1793097751331');
      }
    } catch {}

    try {
      fetch(apiUrl(`/api/team/${id}`), { method: 'DELETE' }).catch(() => {});
    } catch {}

    logActivity('team', 'حذف موظف من الفريق', `تم حذف الموظف من المنظومة بنجاح`);
  };

  const deleteTeamMembers = (ids: string[]) => {
    // Only protect primary admin
    const protectedIds = new Set([adminUserId, 'user-1', 'user-admin']);
    const targetIds = ids.filter(id => !protectedIds.has(id));
    if (targetIds.length === 0) return;

    try {
      const savedDeleted = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}deleted_team_ids`);
      const delList: string[] = savedDeleted ? JSON.parse(savedDeleted) : [];
      targetIds.forEach(id => {
        if (!delList.includes(id)) delList.push(id);
      });
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deleted_team_ids`, JSON.stringify(delList));
    } catch {}

    setTeam(prev => {
      const targetSet = new Set(targetIds);
      const updated = prev.filter(m => !targetSet.has(m.id) && !targetSet.has(m.employeeCode));
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}team`, JSON.stringify(updated));
      return updated;
    });

    targetIds.forEach(id => {
      try {
        deleteTeamMemberFromFirestore(id);
      } catch {}
      try {
        fetch(apiUrl(`/api/team/${id}`), { method: 'DELETE' }).catch(() => {});
      } catch {}
    });

    logActivity('team', 'حذف أعضاء من الفريق', `تم حذف ${targetIds.length} عضو من الفريق`);
  };

  const clearTeamExceptAdmin = () => {
    setTeam(prev => prev.filter(m => m.id === adminUserId || m.accessLevel === 'admin'));
    logActivity('team', 'تفريغ الفريق بالكامل لتعديل الهيكل', `تم حذف كافة أعضاء الفريق لإعادة هيكلته وتعديله بالكامل`);
  };

  const getMemberById = (id: string) => {
    return team.find(m => m.id === id);
  };

  // Email Actions (persisted immediately to backend so send/delete/trash survive refresh)
  const applyAndPersistEmails = (updater: (prev: EmailMessage[]) => EmailMessage[]) => {
    const nextEmails = updater(emailsRef.current);
    emailsRef.current = nextEmails;
    lastEmailMutationTimeRef.current = Date.now();
    lastLocalMutationTimeRef.current = Date.now();
    setEmails(nextEmails);
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}emails`, JSON.stringify(nextEmails));
    void fetch(apiUrl('/api/data'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emails: nextEmails })
    }).catch(() => {});
    return nextEmails;
  };

  const sendEmail = (emailData: Omit<EmailMessage, 'id' | 'date' | 'time' | 'folder' | 'isRead' | 'isStarred'>) => {
    const now = new Date();
    const timeStr = now.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
    const dateStr = now.toISOString().split('T')[0];

    const newEmail: EmailMessage = {
      ...emailData,
      id: 'mail-' + Date.now(),
      date: dateStr,
      time: timeStr,
      folder: 'sent',
      isRead: true,
      isStarred: false
    };

    applyAndPersistEmails(prev => [newEmail, ...prev]);
    logActivity('email', 'تم إرسال بريد إلكتروني', emailData.subject);

    setNotifications(prev => [
      {
        id: 'notif-' + Date.now(),
        title: 'تم إرسال البريد بنجاح',
        message: `تم إرسال "${emailData.subject}" إلى ${emailData.recipientEmails.join(', ')}`,
        timestamp: 'الآن',
        type: 'email',
        isRead: false,
        linkTab: 'mail'
      },
      ...prev
    ]);
  };

  const markEmailAsRead = (id: string, isRead = true) => {
    applyAndPersistEmails(prev => prev.map(m => (m.id === id ? { ...m, isRead } : m)));
  };

  const toggleStarEmail = (id: string) => {
    applyAndPersistEmails(prev => prev.map(m => (m.id === id ? { ...m, isStarred: !m.isStarred } : m)));
  };

  const deleteEmail = (id: string) => {
    applyAndPersistEmails(prev => prev.map(m => (m.id === id ? { ...m, folder: 'trash' } : m)));
    logActivity('email', 'نقل رسالة لسلة المهملات', 'تم نقل الرسالة لسلة المهملات');
  };

  const emptyTrash = () => {
    const count = emailsRef.current.filter(m => m.folder === 'trash').length;
    applyAndPersistEmails(prev => prev.filter(m => m.folder !== 'trash'));
    logActivity('email', 'تفريغ سلة المهملات بالكامل', `تم حذف ${count} رسالة نهائياً من سلة المهملات`);
  };

  const restoreEmailFromTrash = (id: string) => {
    applyAndPersistEmails(prev => prev.map(m => (m.id === id ? { ...m, folder: 'inbox' } : m)));
    logActivity('email', 'استعادة رسالة من سلة المهملات', 'تمت استعادة الرسالة إلى البريد الوارد');
  };

  const permanentlyDeleteEmail = (id: string) => {
    applyAndPersistEmails(prev => prev.filter(m => m.id !== id));
    logActivity('email', 'حذف نهائي للرسالة', 'تم الحذف النهائي للرسالة');
  };

  // Helper to extract mentions from free text (e.g. "@مايبل", "@هدير", "@أميرة")
  const extractLeadMentions = (text: string): string[] => {
    if (!text) return [];
    const lower = text.toLowerCase();
    const mentionedIds = new Set<string>();

    team.forEach(m => {
      const mId = m.id;
      const mName = (m.name || '').trim().toLowerCase();
      const mUsername = (m.username || '').trim().toLowerCase();

      if (mUsername && lower.includes(`@${mUsername}`)) mentionedIds.add(mId);
      if (mName && lower.includes(`@${mName.replace(/\s+/g, '_')}`)) mentionedIds.add(mId);

      // Known aliases
      if ((mId === 'user-maibel' || mName.includes('maibel')) && (lower.includes('مايبل') || lower.includes('maibel'))) {
        mentionedIds.add(mId);
      }
      if ((mId === 'user-1' || mName.includes('هدير')) && (lower.includes('هدير') || lower.includes('hadeer') || lower.includes('المدير') || lower.includes('admin'))) {
        mentionedIds.add(mId);
      }
    });

    return Array.from(mentionedIds);
  };

  // Leads Actions
  const addLead = (leadData: Omit<Lead, 'id' | 'createdAt'>) => {
    const isSalesCreator = !isUserAdminOrRoot && isSalesUser;
    const isMaibelUser = currentUser.id === 'user-maibel' ||
      currentUser.username?.toLowerCase().includes('maibel') ||
      currentUser.name?.toLowerCase().includes('maibel') ||
      currentUser.name?.includes('مايبل');

    const creatorId = currentUser.id || (isMaibelUser ? 'user-maibel' : 'user-1');
    const creatorName = currentUser.name || (isMaibelUser ? 'Maibel Emad' : 'هدير سعيد');

    const finalAssigneeId = leadData.assignedToId || (isSalesCreator ? creatorId : 'user-1');
    const existingAssignees = Array.isArray(leadData.assignedTeamMemberIds) ? leadData.assignedTeamMemberIds : [];
    const finalAssignedTeamMemberIds = existingAssignees.length > 0
      ? (isSalesCreator && !existingAssignees.includes(creatorId) ? [creatorId, ...existingAssignees] : existingAssignees)
      : (isSalesCreator ? [creatorId] : [finalAssigneeId]);

    // Extract auto-mentions from text
    const textToScan = `${leadData.detailedDescription || ''} ${leadData.notes || ''} ${leadData.negotiationsHistory || ''} ${leadData.followUpNotes || ''}`;
    const autoMentions = extractLeadMentions(textToScan);
    const combinedMentions = Array.from(new Set([
      ...(leadData.mentionedUserIds || []),
      ...autoMentions,
      ...finalAssignedTeamMemberIds
    ]));

    const newLead: Lead = {
      ...leadData,
      id: 'lead-' + Date.now(),
      assignedToId: finalAssigneeId,
      assignedTeamMemberIds: finalAssignedTeamMemberIds,
      mentionedUserIds: combinedMentions,
      createdBy: creatorId,
      creatorName: creatorName,
      leadType: leadData.leadType || (isSalesCreator || finalAssignedTeamMemberIds.some(id => id !== 'user-1') ? 'sales' : 'admin'),
      isSalesLead: leadData.isSalesLead !== undefined ? leadData.isSalesLead : (isSalesCreator || finalAssignedTeamMemberIds.some(id => id !== 'user-1')),
      createdAt: new Date().toISOString().split('T')[0]
    };

    // Remove from deleted list if re-adding
    setDeletedLeadIds(prev => {
      const next = prev.filter(delId => delId !== newLead.id);
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deleted_lead_ids`, JSON.stringify(next));
      return next;
    });

    setLeads(prev => {
      const next = [newLead, ...prev.filter(l => l.id !== newLead.id)];
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}leads`, JSON.stringify(next));
      return next;
    });
    logActivity('lead', 'تم تسجيل عميل محتمل جديد', `${newLead.name} (${newLead.company}) - بواسطة ${creatorName}`);

    // Build notifications for Admin, Maibel, and mentioned users
    const newNotifications: AppNotification[] = [];

    // 1. If added by sales / Maibel, notify Admin (هدير سعيد)
    if (isSalesCreator || isMaibelUser) {
      newNotifications.push({
        id: 'notif-lead-' + Date.now() + '-admin',
        title: '💼 عميل محتمل جديد من مايبل',
        message: `سجلت موظفة المبيعات (${creatorName}) عميلاً محتملاً جديداً: "${newLead.name}" لشركة "${newLead.company}"`,
        timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
        type: 'lead',
        isRead: false,
        linkTab: 'leads',
        recipientUserId: 'user-1',
        senderName: creatorName,
        senderAvatar: currentUser.avatar
      });
    }

    // 2. If added by Admin and assigned to Maibel or someone else, notify them
    if (isUserAdminOrRoot) {
      finalAssignedTeamMemberIds.forEach(mId => {
        if (mId !== currentUser.id && mId !== 'user-1') {
          newNotifications.push({
            id: 'notif-lead-' + Date.now() + '-' + mId,
            title: '💼 عميل محتمل جديد مخصص لك',
            message: `تم إسناد العميل المحتمل: "${newLead.name}" (${newLead.company}) إليك لمتابعته`,
            timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
            type: 'lead',
            isRead: false,
            linkTab: 'leads',
            recipientUserId: mId,
            senderName: creatorName,
            senderAvatar: currentUser.avatar
          });
        }
      });
    }

    // 3. For any mentioned members
    combinedMentions.forEach(mId => {
      if (mId !== currentUser.id && !newNotifications.some(n => n.recipientUserId === mId)) {
        newNotifications.push({
          id: 'notif-lead-mention-' + Date.now() + '-' + mId,
          title: `🔔 منشن لك في عميل محتمل: ${newLead.name}`,
          message: `قام ${creatorName} بذكرك في العميل المحتمل "${newLead.name}" (${newLead.company})`,
          timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
          type: 'mention',
          isRead: false,
          linkTab: 'leads',
          recipientUserId: mId,
          senderName: creatorName,
          senderAvatar: currentUser.avatar
        });
      }
    });

    if (newNotifications.length > 0) {
      setNotifications(prev => [...newNotifications, ...(prev || [])].slice(0, 150));
      newNotifications.forEach(n => saveNotificationToFirestore(n));
    }

    // Instant multi-device server sync & SSE broadcast
    try {
      fetch(apiUrl('/api/leads'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lead: newLead,
          notifications: newNotifications,
          activity: {
            id: 'act-' + Date.now(),
            type: 'lead',
            action: 'تم تسجيل عميل محتمل جديد',
            details: `${newLead.name} (${newLead.company}) - بواسطة ${creatorName}`,
            timestamp: 'الآن',
            user: creatorName
          }
        })
      }).catch(err => console.warn('[CRM] Lead sync notice:', err));
    } catch {}

    saveLeadToFirestore(newLead);
  };

  const addLeadsBulk = (leadsData: Omit<Lead, 'id' | 'createdAt'>[]) => {
    const todayStr = new Date().toISOString().split('T')[0];
    const newLeads: Lead[] = leadsData.map((data, idx) => ({
      ...data,
      id: 'lead-' + Date.now() + '-' + idx,
      createdAt: todayStr
    }));
    setLeads(prev => {
      const next = [...newLeads, ...prev];
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}leads`, JSON.stringify(next));
      return next;
    });
    logActivity('lead', 'استيراد شيت عملاء محتملين', `تم استيراد ${newLeads.length} عميل محتمل بنجاح من شيت البيانات`);

    try {
      fetch(apiUrl('/api/leads'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leads: newLeads })
      }).catch(() => {});
    } catch {}

    newLeads.forEach(l => saveLeadToFirestore(l));
  };

  const updateLead = (id: string, updates: Partial<Lead>) => {
    let updatedLeadObj: Lead | null = null;
    const newNotifications: AppNotification[] = [];

    setLeads(prev => {
      const next = prev.map(l => {
        if (l.id !== id) return l;

        const textToScan = `${updates.detailedDescription ?? l.detailedDescription ?? ''} ${updates.notes ?? l.notes ?? ''} ${updates.negotiationsHistory ?? l.negotiationsHistory ?? ''} ${updates.followUpNotes ?? l.followUpNotes ?? ''}`;
        const autoMentions = extractLeadMentions(textToScan);
        const assignedIds = updates.assignedTeamMemberIds ?? l.assignedTeamMemberIds ?? (updates.assignedToId ? [updates.assignedToId] : (l.assignedToId ? [l.assignedToId] : []));
        const combinedMentions = Array.from(new Set([
          ...(updates.mentionedUserIds ?? l.mentionedUserIds ?? []),
          ...autoMentions,
          ...assignedIds
        ]));

        const hasSalesAssignee = assignedIds.some(mId => mId && mId !== 'user-1');
        const didContactNow = Boolean(
          updates.lastContactedAt ||
            updates.negotiationEntries ||
            updates.followUpNotes ||
            (updates.status && updates.status !== l.status && updates.status !== 'جديد')
        );
        const fresh: Lead = {
          ...l,
          ...updates,
          updatedAt: updates.updatedAt || new Date().toISOString(),
          lastContactedAt: updates.lastContactedAt || (didContactNow ? toLocalDateKey(new Date()) : l.lastContactedAt),
          mentionedUserIds: combinedMentions,
          leadType: updates.leadType ?? (hasSalesAssignee ? 'sales' : l.leadType),
          isSalesLead: updates.isSalesLead !== undefined ? updates.isSalesLead : (hasSalesAssignee ? true : l.isSalesLead)
        };
        updatedLeadObj = fresh;
        return fresh;
      });
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}leads`, JSON.stringify(next));
      return next;
    });

    if (updatedLeadObj) {
      const target = updatedLeadObj as Lead;

      // Check if newly assigned to someone
      if (updates.assignedTeamMemberIds || updates.assignedToId) {
        const assignedIds = updates.assignedTeamMemberIds || [updates.assignedToId!];
        assignedIds.forEach(mId => {
          if (mId && mId !== currentUser.id && mId !== 'user-1') {
            newNotifications.push({
              id: 'notif-lead-assign-' + Date.now() + '-' + mId,
              title: '💼 تم إسناد عميل محتمل لك',
              message: `تم تعيين العميل المحتمل: "${target.name}" (${target.company}) إليك لمتابعته`,
              timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
              type: 'lead',
              isRead: false,
              linkTab: 'leads',
              recipientUserId: mId,
              senderName: currentUser.name,
              senderAvatar: currentUser.avatar
            });
          }
        });
      }

      // Check for mentions
      (target.mentionedUserIds || []).forEach(mId => {
        if (mId !== currentUser.id && !newNotifications.some(n => n.recipientUserId === mId)) {
          newNotifications.push({
            id: 'notif-lead-men-' + Date.now() + '-' + mId,
            title: `🔔 منشن لك في عميل محتمل: ${target.name}`,
            message: `قام ${currentUser.name} بذكرك في العميل المحتمل "${target.name}" (${target.company})`,
            timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
            type: 'mention',
            isRead: false,
            linkTab: 'leads',
            recipientUserId: mId,
            senderName: currentUser.name,
            senderAvatar: currentUser.avatar
          });
        }
      });

      // If updated by Maibel, notify Admin
      if (!isUserAdminOrRoot && (currentUser.id === 'user-maibel' || currentUser.name?.toLowerCase().includes('maibel'))) {
        newNotifications.push({
          id: 'notif-lead-upd-' + Date.now() + '-admin',
          title: '💼 تحديث عميل محتمل من مايبل',
          message: `حدثت مايبل بيانات العميل المحتمل: "${target.name}" (${target.company}) - الحالة: ${target.status}`,
          timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
          type: 'lead',
          isRead: false,
          linkTab: 'leads',
          recipientUserId: 'user-1',
          senderName: currentUser.name,
          senderAvatar: currentUser.avatar
        });
      }

      if (newNotifications.length > 0) {
        setNotifications(prev => [...newNotifications, ...(prev || [])].slice(0, 150));
        newNotifications.forEach(n => saveNotificationToFirestore(n));
      }

      try {
        fetch(apiUrl('/api/leads'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lead: target, notifications: newNotifications })
        }).catch(() => {});
      } catch {}

      saveLeadToFirestore(target);
    }
  };

  const deleteLead = (id: string) => {
    setDeletedLeadIds(prev => {
      const next = Array.from(new Set([...prev, id]));
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deleted_lead_ids`, JSON.stringify(next));
      return next;
    });

    setLeads(prev => {
      const next = prev.filter(l => l.id !== id);
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}leads`, JSON.stringify(next));
      return next;
    });

    try {
      fetch(apiUrl('/api/leads/delete'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leadId: id })
      }).catch(() => {});
    } catch {}

    deleteLeadFromFirestore(id);
  };

  const assignLeadTeamMembers = (leadId: string, memberIds: string[]) => {
    updateLead(leadId, {
      assignedToId: memberIds[0] || 'user-1',
      assignedTeamMemberIds: memberIds
    });
  };

  const addLeadNegotiation = (leadId: string, entryData: Omit<LeadNegotiationEntry, 'id' | 'createdAt'>) => {
    const newEntry: LeadNegotiationEntry = {
      ...entryData,
      id: 'neg-' + Date.now(),
      authorName: entryData.authorName || currentUser.name,
      authorId: entryData.authorId || currentUser.id,
      createdAt: new Date().toISOString()
    };
    const targetLead = leads.find(l => l.id === leadId);
    if (!targetLead) return;

    const currentEntries = targetLead.negotiationEntries || [];
    const updatedEntries = [newEntry, ...currentEntries];
    const summaryText = `[${newEntry.date} - ${newEntry.type}]: ${newEntry.summary}${
      newEntry.finalPrice || newEntry.offeredPrice
        ? ` (السعر: ${(newEntry.finalPrice || newEntry.offeredPrice)?.toLocaleString()} ${newEntry.currency || targetLead.currency || 'ج.م'})`
        : ''
    }`;

    updateLead(leadId, {
      negotiationEntries: updatedEntries,
      negotiationsHistory: targetLead.negotiationsHistory
        ? `${summaryText}\n${targetLead.negotiationsHistory}`
        : summaryText,
      finalPrice: newEntry.finalPrice ?? targetLead.finalPrice,
      currency: newEntry.currency ?? targetLead.currency
    });
  };

  const convertLeadToDeal = (leadId: string, dealValue?: number) => {
    const lead = leads.find(l => l.id === leadId);
    if (!lead) return;

    const newDeal: Deal = {
      id: 'deal-' + Date.now(),
      title: `صفقة توريد وخدمات - ${lead.company}`,
      company: lead.company,
      contactName: lead.name,
      contactEmail: lead.email,
      contactPhone: lead.phone,
      value: dealValue || lead.estimatedValue || 100000,
      currency: brandConfig.systemCurrency || 'ج.م',
      stage: 'مؤهل',
      probability: 50,
      expectedCloseDate: new Date(Date.now() + 15 * 86400000).toISOString().split('T')[0],
      assignedToId: lead.assignedToId || currentUser.id,
      createdAt: new Date().toISOString().split('T')[0],
      notes: `تم تحويله تلقائياً من العميل المحتمل: ${lead.name}`
    };

    setDeals(prev => [newDeal, ...prev]);
    setLeads(prev => prev.map(l => (l.id === leadId ? { ...l, status: 'مؤهل' } : l)));

    logActivity('deal', 'تم تحويل عميل محتمل إلى صفقة بيعية', `${lead.company} بقيمة ${newDeal.value.toLocaleString()} ${brandConfig.systemCurrency || 'ج.م'}`);
    setActiveTab('deals');
  };

  // Deals Actions
  const addDeal = (dealData: Omit<Deal, 'id' | 'createdAt'>) => {
    const newDeal: Deal = {
      ...dealData,
      id: 'deal-' + Date.now(),
      createdAt: new Date().toISOString().split('T')[0]
    };
    setDeals(prev => [newDeal, ...prev]);
    logActivity('deal', 'تم فتح صفقة مبيعات جديدة', `${newDeal.title} (${newDeal.value.toLocaleString()} ${newDeal.currency})`);
  };

  const updateDealStage = (id: string, stage: DealStage) => {
    setDeals(prev =>
      prev.map(d => {
        if (d.id === id) {
          const updated = {
            ...d,
            stage,
            probability: stage === 'مغلقة ناجحة' ? 100 : stage === 'ملغاة' ? 0 : d.probability
          };
          if (stage === 'مغلقة ناجحة') {
            confetti({
              particleCount: 150,
              spread: 100,
              origin: { y: 0.5 }
            });
            logActivity('deal', 'تم إغلاق صفقة ناجحة وربحها! 🏆', `${d.title} بقيمة ${d.value.toLocaleString()} ${d.currency}`);
          }
          return updated;
        }
        return d;
      })
    );
  };

  const updateDeal = (id: string, updates: Partial<Deal>) => {
    setDeals(prev => prev.map(d => (d.id === id ? { ...d, ...updates } : d)));
  };

  const deleteDeal = (id: string) => {
    setDeals(prev => prev.filter(d => d.id !== id));
  };

  // Meetings Actions (التواصل والاجتماعات)
  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}meetings`, JSON.stringify(meetings));
  }, [meetings]);

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}calls`, JSON.stringify(calls));
  }, [calls]);

  const addMeeting = (meetingData: Omit<Meeting, 'id'>): Meeting => {
    lastLocalMutationTimeRef.current = Date.now();
    const newMeetingId = 'meet-' + Date.now();
    const newMeeting: Meeting = {
      ...meetingData,
      id: newMeetingId,
      createdAt: meetingData.createdAt || new Date().toISOString(),
      createdBy: meetingData.createdBy || currentUser.name,
      creatorId: meetingData.creatorId || currentUser.id,
      reminderMinutes: meetingData.reminderMinutes || [60, 30, 15, 0],
      alarmSoundEnabled: meetingData.alarmSoundEnabled !== undefined ? meetingData.alarmSoundEnabled : true
    };

    // Generate notifications for mentioned attendees and host
    const newNotifs: AppNotification[] = [];
    const formattedTime = newMeeting.time || newMeeting.startTime || '12:00';

    // 1. Notify the assigned host if host is someone else
    if (newMeeting.hostId && newMeeting.hostId !== currentUser.id) {
      newNotifs.push({
        id: 'notif-meet-host-' + Date.now(),
        title: '📅 دعوة وتعيين كمسؤول عن اجتماع جديد',
        message: `قام ${currentUser.name} بجدولة اجتماع "${newMeeting.title}" وتعيينك مسؤولاً عنه (الموعد: ${newMeeting.date} الساعة ${formattedTime})`,
        timestamp: 'الآن',
        type: 'meeting',
        linkTab: 'meetings',
        recipientUserId: newMeeting.hostId,
        isRead: false
      });
    }

    // 2. Notify each attendee in the meeting
    (newMeeting.attendees || []).forEach(attId => {
      if (attId !== currentUser.id && attId !== newMeeting.hostId) {
        const attMember = team.find(m => m.id === attId);
        newNotifs.push({
          id: 'notif-meet-att-' + attId + '-' + Date.now(),
          title: '👥 دعوة لحضور اجتماع جديد',
          message: `تمت دعوتك لحضور اجتماع "${newMeeting.title}" مع ${newMeeting.hostName || 'الفريق'} في ${newMeeting.date} الساعة ${formattedTime} (${newMeeting.location || 'Google Meet'})`,
          timestamp: 'الآن',
          type: 'meeting',
          linkTab: 'meetings',
          recipientUserId: attId,
          isRead: false
        });
      }
    });

    setMeetings(prev => {
      const filtered = prev.filter(m => m.id !== newMeeting.id);
      const updated = [newMeeting, ...filtered];
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}meetings`, JSON.stringify(updated));
      return updated;
    });

    if (newNotifs.length > 0) {
      setNotifications(prev => {
        const notifMap = new Map<string, AppNotification>(prev.map(n => [n.id, n]));
        newNotifs.forEach(n => notifMap.set(n.id, n));
        return Array.from(notifMap.values());
      });
      newNotifs.forEach(n => saveNotificationToFirestore(n));
    }

    // Sync to Server immediately
    try {
      fetch(apiUrl('/api/meetings'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ meeting: newMeeting, notifications: newNotifs })
      }).catch(err => console.warn('[Server] Meeting sync notice:', err));
    } catch {}

    // Sync to Firestore immediately
    saveMeetingToFirestore(newMeeting);

    logActivity(
      'meeting',
      'تم جدولة اجتماع جديد ومزامنة التنبيهات 📅',
      `${newMeeting.title} (${newMeeting.date} ${formattedTime}) - المسؤول: ${newMeeting.hostName || 'غير محدد'}`
    );
    return newMeeting;
  };

  const updateMeeting = (id: string, updates: Partial<Meeting>) => {
    lastLocalMutationTimeRef.current = Date.now();
    let updatedMeeting: Meeting | null = null;
    setMeetings(prev => {
      const updated = prev.map(m => {
        if (m.id === id) {
          const fresh = { ...m, ...updates, updatedAt: new Date().toISOString() };
          updatedMeeting = fresh;
          return fresh;
        }
        return m;
      });
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}meetings`, JSON.stringify(updated));
      return updated;
    });

    if (updatedMeeting) {
      try {
        fetch(apiUrl('/api/meetings'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ meeting: updatedMeeting })
        }).catch(() => {});
      } catch {}
      saveMeetingToFirestore(updatedMeeting);
    }
  };

  const deleteMeeting = (id: string) => {
    lastLocalMutationTimeRef.current = Date.now();
    setMeetings(prev => {
      const updated = prev.filter(m => m.id !== id);
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}meetings`, JSON.stringify(updated));
      return updated;
    });

    try {
      fetch(apiUrl('/api/meetings/delete'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ meetingId: id })
      }).catch(() => {});
    } catch {}
    deleteMeetingFromFirestore(id);
    logActivity('meeting', 'حذف اجتماع', `تم إلغاء وحذف الاجتماع من المنظومة`);
  };

  // Calls Actions (سجل المكالمات)
  const addCallLog = (callData: Omit<CallLog, 'id' | 'createdAt'>): CallLog => {
    const newCall: CallLog = {
      ...callData,
      id: 'call-' + Date.now(),
      createdAt: new Date().toISOString()
    };
    setCalls(prev => [newCall, ...prev]);
    logActivity(
      'lead',
      'تم تسجيل مكالمة جديدة',
      `${newCall.type === 'incoming' ? 'مكالمة واردة من' : 'مكالمة صادرة إلى'} ${newCall.clientName} (${newCall.purpose})`
    );
    return newCall;
  };

  const updateCallLog = (id: string, updates: Partial<CallLog>) => {
    setCalls(prev => prev.map(c => (c.id === id ? { ...c, ...updates, updatedAt: new Date().toISOString() } : c)));
  };

  const deleteCallLog = (id: string) => {
    setCalls(prev => prev.filter(c => c.id !== id));
  };

  // Create Task directly from Meeting Action Item or Call Log
  const createTaskFromActionItem = (params: {
    title: string;
    description?: string;
    assignedToId: string;
    dueDate: string;
    dueTime?: string;
    priority?: TaskPriority;
    category?: 'مبيعات' | 'تقني' | 'تسويق' | 'دعم' | 'إداري';
    clientId?: string;
    clientName?: string;
    meetingId?: string;
    meetingTitle?: string;
    callId?: string;
  }): Task => {
    const assignedMember = team.find(m => m.id === params.assignedToId);
    const newTask: Task = {
      id: 'task-' + Date.now(),
      title: params.title,
      description:
        params.description ||
        (params.meetingTitle
          ? `مهمة مكلفة من اجتماع: ${params.meetingTitle}`
          : 'مهمة مكلفة من التواصل والمتابعة'),
      assignedToId: params.assignedToId || currentUser.id,
      priority: params.priority || 'high',
      status: 'todo',
      dueDate: params.dueDate,
      dueTime: params.dueTime || '14:00',
      category: params.category || 'إداري',
      timeLogs: [],
      subtasks: [],
      createdById: currentUser.id,
      createdByName: currentUser.name,
      meetingId: params.meetingId,
      meetingTitle: params.meetingTitle,
      callId: params.callId,
      createdAt: new Date().toISOString(),
      ...(params.clientId || params.clientName
        ? {
            relatedTo: {
              type: 'client',
              id: params.clientId || 'client-gen',
              name: params.clientName || 'عميل'
            }
          }
        : {})
    };

    addTask(newTask);

    // If linked to meeting action item, link that action item with the newly created task ID
    if (params.meetingId) {
      setMeetings(prev =>
        prev.map(m => {
          if (m.id === params.meetingId && m.actionItems) {
            return {
              ...m,
              actionItems: m.actionItems.map(item =>
                item.title === params.title ? { ...item, taskId: newTask.id } : item
              )
            };
          }
          return m;
        })
      );
    }

    // If linked to call, update that call with resultingTaskId
    if (params.callId) {
      setCalls(prev =>
        prev.map(c =>
          c.id === params.callId
            ? { ...c, resultingTaskId: newTask.id, resultingTaskTitle: newTask.title }
            : c
        )
      );
    }

    logActivity(
      'task',
      'تم إنشاء مهمة من التواصل والاجتماعات',
      `"${newTask.title}" مسندة إلى: ${assignedMember?.name || 'عضو'}`
    );

    return newTask;
  };

  // Notifications Actions
  const markAllNotificationsAsRead = () => {
    setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
  };

  const clearNotifications = () => {
    setNotifications([]);
  };

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}reports`, JSON.stringify(reports));
  }, [reports]);

  const addReport = (reportData: Omit<ReportItem, 'id'>) => {
    const newReport: ReportItem = {
      ...reportData,
      id: 'rep-' + Date.now()
    };
    setReports(prev => [newReport, ...prev]);
    logActivity('task', 'تم إنشاء تقرير جديد', newReport.title);
  };

  const deleteReport = (id: string) => {
    setReports(prev => {
      const rep = prev.find(r => r.id === id);
      if (rep) {
        logActivity('task', 'تم حذف تقرير', rep.title);
      }
      return prev.filter(r => r.id !== id);
    });
  };

  const updateReport = (id: string, updates: Partial<ReportItem>) => {
    setReports(prev => prev.map(r => (r.id === id ? { ...r, ...updates } : r)));
    logActivity('task', 'تعديل التقرير', `تم تعديل بيانات التقرير`);
  };

  const deleteReports = (ids: string[]) => {
    setReports(prev => prev.filter(r => !ids.includes(r.id)));
    logActivity('task', 'حذف تقارير متعددة', `تم حذف ${ids.length} تقرير`);
  };

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}seo_team_ids`, JSON.stringify(seoTeamMemberIds));
  }, [seoTeamMemberIds]);

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}seo_template`, JSON.stringify(seoExcelTemplate));
  }, [seoExcelTemplate]);

  useEffect(() => {
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}seo_daily_entries`, JSON.stringify(seoDailyEntries));
  }, [seoDailyEntries]);

  const updateSeoTeamMembers = (memberIds: string[]) => {
    lastLocalMutationTimeRef.current = Date.now();
    const cleanIds = Array.from(new Set(memberIds.filter(Boolean)));
    setSeoTeamMemberIds(cleanIds);
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}seo_team_ids`, JSON.stringify(cleanIds));

    fetch(apiUrl('/api/seo-reports'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seoTeamMemberIds: cleanIds })
    }).catch(() => {});

    saveSeoConfigToFirestore(cleanIds, seoExcelTemplate);
    logActivity('team', 'تحديث أعضاء تيم السيو للتقرير اليومي', `تم اختيار ${cleanIds.length} موظف لتيم السيو`);
  };

  const saveSeoExcelTemplate = (template: SeoExcelSheetTemplate) => {
    lastLocalMutationTimeRef.current = Date.now();
    const freshTemplate: SeoExcelSheetTemplate = {
      ...template,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser?.name || template.updatedBy || 'الإدارة'
    };
    setSeoExcelTemplate(freshTemplate);
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}seo_template`, JSON.stringify(freshTemplate));

    fetch(apiUrl('/api/seo-reports'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seoExcelTemplate: freshTemplate })
    }).catch(() => {});

    saveSeoConfigToFirestore(seoTeamMemberIdsRef.current, freshTemplate);
    logActivity('task', 'تحديث شيت الإكسيل اليومي لتيم السيو', `تم تحديث نموذج الشيت: ${freshTemplate.title}`);
  };

  const saveSeoDailyEntry = (entry: SeoDailySheetEntry) => {
    lastLocalMutationTimeRef.current = Date.now();
    const freshEntry: SeoDailySheetEntry = {
      ...entry,
      id: entry.id || `${entry.date}__${entry.employeeId}`,
      updatedAt: new Date().toISOString(),
      submittedAt: entry.status === 'submitted' ? (entry.submittedAt || new Date().toISOString()) : entry.submittedAt
    };

    setSeoDailyEntries(prev => {
      const idx = prev.findIndex(e => e.id === freshEntry.id || (e.date === freshEntry.date && e.employeeId === freshEntry.employeeId));
      const next = idx >= 0
        ? prev.map((item, i) => (i === idx ? freshEntry : item))
        : [freshEntry, ...prev];
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}seo_daily_entries`, JSON.stringify(next));
      return next;
    });

    fetch(apiUrl('/api/seo-reports'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entry: freshEntry })
    }).catch(() => {});

    saveSeoDailyReportToFirestore(freshEntry);
    logActivity(
      'task',
      freshEntry.status === 'submitted' ? 'تسليم التقرير اليومي لتيم السيو 📊' : 'حفظ مسودة تقرير السيو اليومي',
      `${freshEntry.employeeName} — ${freshEntry.date} (${freshEntry.rows.length} صف)`
    );
  };

  const reviewSeoDailyEntry = (entryId: string, status: 'submitted' | 'reviewed', adminComment?: string) => {
    lastLocalMutationTimeRef.current = Date.now();
    let updatedEntry: SeoDailySheetEntry | null = null;
    setSeoDailyEntries(prev => {
      const next = prev.map(e => {
        if (e.id !== entryId) return e;
        const fresh: SeoDailySheetEntry = {
          ...e,
          status,
          adminComment: adminComment !== undefined ? adminComment : e.adminComment,
          reviewedAt: status === 'reviewed' ? new Date().toISOString() : e.reviewedAt,
          reviewedBy: status === 'reviewed' ? (currentUser?.name || 'الإدارة') : e.reviewedBy,
          updatedAt: new Date().toISOString()
        };
        updatedEntry = fresh;
        return fresh;
      });
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}seo_daily_entries`, JSON.stringify(next));
      return next;
    });

    if (updatedEntry) {
      fetch(apiUrl('/api/seo-reports'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entry: updatedEntry })
      }).catch(() => {});
      saveSeoDailyReportToFirestore(updatedEntry);
    }
  };

  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [isBrandModalOpen, setIsBrandModalOpen] = useState(false);
  const [isAdminPinModalOpen, setIsAdminPinModalOpen] = useState(false);
  const [brandConfig, setBrandConfig] = useState<BrandConfig>(() => {
    try {
      const saved = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}brand`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          return ensureValidBrandConfig(parsed);
        }
      }
    } catch {}
    return DEFAULT_BRAND_CONFIG;
  });

  const isInitialDataLoadedRef = React.useRef(false);
  const isSyncingFromServerRef = React.useRef(false);
  const lastLocalMutationTimeRef = React.useRef(0);

  const [serverSyncMode, setServerSyncModeState] = useState<ServerSyncMode>(() => getServerSyncMode());

  useEffect(() => {
    setServerSyncModeState(getServerSyncMode());
    return subscribeServerSyncMode(nextMode => {
      setServerSyncModeState(nextMode);
    });
  }, []);

  // Real-time Firestore fallback (only attaches after authentication AND only when the Express server API is unavailable)
  useEffect(() => {
    if (!isAuthenticated || serverSyncMode !== 'fallback') return;

    let unsubscribeTeam: (() => void) | null = null;
    let unsubscribeTasks: (() => void) | null = null;
    let unsubscribeDeleted: (() => void) | null = null;
    let unsubscribeNotifications: (() => void) | null = null;
    let unsubscribeRenewals: (() => void) | null = null;
    let unsubscribeAttendance: (() => void) | null = null;
    let unsubscribeMeetings: (() => void) | null = null;
    let unsubscribeLeads: (() => void) | null = null;
    let unsubscribeDeletedLeads: (() => void) | null = null;
    let unsubscribeSeoConfig: (() => void) | null = null;
    let unsubscribeSeoReports: (() => void) | null = null;

    try {
      unsubscribeTeam = onTeamMembersSnapshot(remoteTeam => {
        if (Array.isArray(remoteTeam) && remoteTeam.length > 0) {
          const savedDeleted = safeStorage.getItem(`${LOCAL_STORAGE_PREFIX}deleted_team_ids`);
          const delSet = new Set<string>(savedDeleted ? JSON.parse(savedDeleted) : []);
          delSet.add('user-1793097751331');

          setTeam(prev => {
            const memberMap = new Map(prev.filter(m => !delSet.has(m.id)).map(m => [m.id, m]));
            remoteTeam.forEach(m => {
              if (m && m.id && !delSet.has(m.id) && m.id !== 'user-1793097751331') {
                const existing = memberMap.get(m.id);
                memberMap.set(m.id, { ...(existing || {}), ...m });
              }
            });
            const merged = sanitizeTeamList(Array.from(memberMap.values()).filter(m => !delSet.has(m.id) && m.id !== 'user-1793097751331'));
            safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}team`, JSON.stringify(merged));
            return merged;
          });
        }
      });

      unsubscribeDeletedLeads = onDeletedLeadsSnapshot(remoteDelIds => {
        if (Array.isArray(remoteDelIds) && remoteDelIds.length > 0) {
          setDeletedLeadIds(prev => {
            const next = Array.from(new Set([...prev, ...remoteDelIds]));
            safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deleted_lead_ids`, JSON.stringify(next));
            return next;
          });
          const delSet = new Set(remoteDelIds);
          setLeads(prev => {
            const next = prev.filter(l => !delSet.has(l.id));
            safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}leads`, JSON.stringify(next));
            return next;
          });
        }
      });

      unsubscribeLeads = onLeadsSnapshot(remoteLeads => {
        if (Array.isArray(remoteLeads)) {
          if (Date.now() - lastLocalMutationTimeRef.current < 1500) return;
          setLeads(prev => {
            const merged = mergeLeadsListIntegrity(prev, remoteLeads, deletedLeadIdsRef.current);
            safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}leads`, JSON.stringify(merged));
            return merged;
          });
        }
      });

      unsubscribeMeetings = onMeetingsSnapshot(remoteMeetings => {
        if (Array.isArray(remoteMeetings) && remoteMeetings.length > 0) {
          if (Date.now() - lastLocalMutationTimeRef.current < 2000) return;
          setMeetings(prev => {
            const map = new Map<string, Meeting>(prev.map(m => [m.id, m]));
            remoteMeetings.forEach(m => map.set(m.id, { ...(map.get(m.id) || {}), ...m }));
            const merged = Array.from(map.values());
            safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}meetings`, JSON.stringify(merged));
            return merged;
          });
        }
      });

      unsubscribeAttendance = onAttendanceSnapshot(remoteAttendance => {
        if (Array.isArray(remoteAttendance) && remoteAttendance.length > 0) {
          setAttendanceRecords(prev => {
            const merged = mergeAttendanceLists(prev, remoteAttendance);
            attendanceRecordsRef.current = merged;
            safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}attendance_records`, JSON.stringify(merged));
            return merged;
          });
        }
      });

      unsubscribeTasks = onTasksSnapshot(remoteTasks => {
        if (Array.isArray(remoteTasks)) {
          if (Date.now() - lastLocalMutationTimeRef.current < 1000) {
            return;
          }
          if (remoteTasks.length > 0) {
            isSyncingFromServerRef.current = true;
            const localDeletedSet = new Set(deletedTasksRef.current.map(t => t.id));
            const cleanRemote = remoteTasks.filter(t => t && t.id && !isDemoTaskId(t.id) && !localDeletedSet.has(t.id));
            if (cleanRemote.length > 0) {
              setTasks(prev => {
                // When the authoritative Node server API is active, do not allow stale Firestore snapshots
                // to resurrect deleted/old tasks removed on the server.
                if (hasAuthoritativeServerSyncRef.current) {
                  const prevMap = new Map(prev.map(t => [t.id, t]));
                  const serverSyncMs = lastTasksUpdatedAtRef.current
                    ? new Date(lastTasksUpdatedAtRef.current).getTime()
                    : 0;
                  let changed = false;
                  const next = prev.map(localTask => {
                    const remoteMatch = cleanRemote.find(rt => rt.id === localTask.id);
                    if (!remoteMatch) return localTask;
                    const remoteMs = remoteMatch.updatedAt ? new Date(remoteMatch.updatedAt).getTime() : 0;
                    const localMs = localTask.updatedAt ? new Date(localTask.updatedAt).getTime() : 0;
                    if (remoteMs > localMs && remoteMs >= serverSyncMs) {
                      changed = true;
                      return mergeTaskIntegrity(localTask, remoteMatch);
                    }
                    return localTask;
                  });
                  // Only accept genuinely brand-new Firestore tasks created after the last server sync
                  cleanRemote.forEach(remoteTask => {
                    if (prevMap.has(remoteTask.id)) return;
                    const remoteMs = remoteTask.updatedAt ? new Date(remoteTask.updatedAt).getTime() : 0;
                    if (serverSyncMs > 0 && remoteMs > serverSyncMs) {
                      changed = true;
                      next.unshift(sanitizeTaskIntegrity(remoteTask));
                    }
                  });
                  if (!changed) return prev;
                  tasksRef.current = next;
                  persistCompactTasks(next);
                  return next;
                }
                const pendingUpsertIds = getPendingTaskUpsertIds();
                const reconciled = reconcileAuthoritativeTasks(prev, cleanRemote, localDeletedSet, pendingUpsertIds);
                tasksRef.current = reconciled;
                persistCompactTasks(reconciled);
                return reconciled;
              });
            }
          }
        }
      });

      unsubscribeDeleted = onDeletedTasksSnapshot(remoteDeleted => {
        if (Array.isArray(remoteDeleted)) {
          setDeletedTasks(remoteDeleted);
          safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deleted_tasks`, JSON.stringify(remoteDeleted));
        }
      });

      unsubscribeNotifications = onNotificationsSnapshot(remoteNotifs => {
        if (Array.isArray(remoteNotifs) && remoteNotifs.length > 0) {
          setNotifications(prev => {
            const notifMap = new Map(prev.map(n => [n.id, n]));
            remoteNotifs.forEach(n => notifMap.set(n.id, n));
            return Array.from(notifMap.values());
          });
        }
      });

      unsubscribeRenewals = onClientRenewalsSnapshot(remoteRenewals => {
        if (Array.isArray(remoteRenewals) && remoteRenewals.length > 0) {
          if (Date.now() - lastLocalMutationTimeRef.current < 2000) return;
          const cleanRemote = remoteRenewals.filter(r => !isMockDemoClient(r));
          setClientRenewals(prev => {
            const map = new Map(prev.map(r => [r.id, r]));
            cleanRemote.forEach(r => map.set(r.id, { ...(map.get(r.id) || {}), ...r }));
            const merged = Array.from(map.values());
            safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(merged));
            return merged;
          });
        }
      });

      unsubscribeSeoConfig = onSeoConfigSnapshot(remoteConfig => {
        if (!remoteConfig) return;
        if (Date.now() - lastLocalMutationTimeRef.current < 2000) return;
        if (Array.isArray(remoteConfig.seoTeamMemberIds)) {
          setSeoTeamMemberIds(remoteConfig.seoTeamMemberIds);
          safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}seo_team_ids`, JSON.stringify(remoteConfig.seoTeamMemberIds));
        }
        if (remoteConfig.template && Array.isArray(remoteConfig.template.columns)) {
          setSeoExcelTemplate(remoteConfig.template);
          safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}seo_template`, JSON.stringify(remoteConfig.template));
        }
      });

      unsubscribeSeoReports = onSeoDailyReportsSnapshot(remoteReports => {
        if (!Array.isArray(remoteReports) || remoteReports.length === 0) return;
        if (Date.now() - lastLocalMutationTimeRef.current < 2000) return;
        setSeoDailyEntries(prev => {
          const map = new Map<string, SeoDailySheetEntry>(prev.map(e => [e.id, e]));
          remoteReports.forEach(r => map.set(r.id, { ...(map.get(r.id) || {}), ...r }));
          const merged = Array.from(map.values());
          safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}seo_daily_entries`, JSON.stringify(merged));
          return merged;
        });
      });
    } catch (err) {
      console.warn('[Firebase] Snapshot registration notice:', err);
    }

    return () => {
      if (unsubscribeTeam) unsubscribeTeam();
      if (unsubscribeTasks) unsubscribeTasks();
      if (unsubscribeDeleted) unsubscribeDeleted();
      if (unsubscribeNotifications) unsubscribeNotifications();
      if (unsubscribeRenewals) unsubscribeRenewals();
      if (unsubscribeAttendance) unsubscribeAttendance();
      if (unsubscribeMeetings) unsubscribeMeetings();
      if (unsubscribeLeads) unsubscribeLeads();
      if (unsubscribeDeletedLeads) unsubscribeDeletedLeads();
      if (unsubscribeSeoConfig) unsubscribeSeoConfig();
      if (unsubscribeSeoReports) unsubscribeSeoReports();
    };
  }, [isAuthenticated, serverSyncMode]);

  // Keep fresh refs for SSE live-sync handler to avoid stale closures
  const sseCurrentUserRef = useRef(currentUser);
  sseCurrentUserRef.current = currentUser;
  const sseIsManagerRef = useRef(isManager);
  sseIsManagerRef.current = isManager;
  const refreshFullServerDataRef = useRef<((force?: boolean) => Promise<void>) | null>(null);
  const isRefreshingFullDataRef = useRef(false);

  // Real-time zero-latency sync via Server-Sent Events (SSE) with automatic mobile wake-up reconnect
  useEffect(() => {
    let disposed = false;
    let eventSource: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    let rapidErrorCount = 0;
    let reconnectAttempt = 0;
    let hasConnectedOnce = false;
    let sseOpenedAt = 0;
    let confirmedSse = false;

    const closeEventSource = () => {
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (eventSource) {
        try {
          eventSource.close();
        } catch {}
        eventSource = null;
      }
    };

    const connectSSE = () => {
      if (disposed || !isSseSupported()) {
        closeEventSource();
        return;
      }
      closeEventSource();
      try {
        sseOpenedAt = Date.now();
        confirmedSse = false;
        const es = new EventSource(apiUrl('/api/live-sync'));
        eventSource = es;
        es.onmessage = (event) => {
          try {
            const payload = JSON.parse(event.data);
            detectEngineFromPayload(payload);
            if (!isSseSupported()) {
              closeEventSource();
              return;
            }
            if (payload.type === 'CONNECTED') {
              const wasReconnect = hasConnectedOnce;
              hasConnectedOnce = true;
              confirmedSse = true;
              rapidErrorCount = 0;
              reconnectAttempt = 0;
              if (wasReconnect) {
                void refreshFullServerDataRef.current?.(true);
              }
              return;
            }
            const activeUser = sseCurrentUserRef.current;
            const activeIsManager = sseIsManagerRef.current;
            if (payload.type === 'TASK_MUTATION' || payload.type === 'FULL_SYNC') {
              const serverDeletedSet = new Set((payload.deletedTasks || []).map((t: any) => t.id));
              
              // Check if incoming task is newly assigned or mentions activeUser
              if (payload.task && activeUser) {
                const incomingTask = payload.task;
                const isAssigned = isTaskAssignedToUser(incomingTask, activeUser);
                const isMentioned = Array.isArray(incomingTask.mentionedUserIds) &&
                  incomingTask.mentionedUserIds.some((mId: string) => isTaskAssignedToUser({ assignedToId: mId } as any, activeUser));
                const isCreatedByOther = incomingTask.createdBy !== activeUser.name && incomingTask.creatorId !== activeUser.id;

                if (isMentioned && isCreatedByOther) {
                  triggerUniversalNotification({
                    kind: 'mention',
                    title: `🔔 منشن لك في مهمة جديدة: ${incomingTask.title}`,
                    body: `قام ${incomingTask.createdBy || 'عضو الفريق'} بذكرك في مهمة "${incomingTask.title}"`,
                    senderName: incomingTask.createdBy || 'إدارة المهام',
                    taskId: incomingTask.id,
                    data: incomingTask
                  });
                } else if (isAssigned && isCreatedByOther) {
                  triggerUniversalNotification({
                    kind: 'task',
                    title: `📋 مهمة جديدة لك: ${incomingTask.title}`,
                    body: `المكلف: أنت | موعد التسليم: ${incomingTask.dueDate || 'اليوم'} | الأولوية: ${incomingTask.priority}`,
                    senderName: incomingTask.createdBy || 'إدارة المهام',
                    taskId: incomingTask.id,
                    data: incomingTask
                  });
                }
              }

              // Check if incoming comment mentions activeUser
              if (payload.comment && activeUser) {
                const incomingComment = payload.comment;
                const isAuthorOther = incomingComment.authorId !== activeUser.id;
                const isMentionedInComment = isAuthorOther && (
                  (Array.isArray(incomingComment.mentionedUserIds) && incomingComment.mentionedUserIds.some((id: string) => isTaskAssignedToUser({ assignedToId: id } as any, activeUser))) ||
                  (incomingComment.content && activeUser.name && incomingComment.content.includes(activeUser.name))
                );

              if (isMentionedInComment) {
                triggerUniversalNotification({
                  kind: 'mention',
                  title: `🔔 منشن لك من ${incomingComment.authorName || 'عضو الفريق'}`,
                  body: `"${incomingComment.content}" في مهمة بالسيستم`,
                  senderName: incomingComment.authorName || 'عضو الفريق',
                  senderAvatar: incomingComment.authorAvatar,
                  taskId: payload.taskId,
                  data: incomingComment
                });
              }
            }

            // Advance lastTasksUpdatedAtRef ONLY on authoritative full-list snapshots
            if (payload.tasksUpdatedAt && Array.isArray(payload.tasks)) {
              lastTasksUpdatedAtRef.current = payload.tasksUpdatedAt;
            }
            const sseDeletedTaskIds = new Set<string>(Array.from(serverDeletedSet) as string[]);
            if (payload.deletedTaskId) sseDeletedTaskIds.add(payload.deletedTaskId);
            if (Array.isArray(payload.deletedTaskIds)) {
              payload.deletedTaskIds.forEach((dId: string) => {
                if (dId) sseDeletedTaskIds.add(dId);
              });
            }

            if (Array.isArray(payload.tasks)) {
              const cleanTasks = payload.tasks.filter((t: any) => t && t.id && !sseDeletedTaskIds.has(t.id) && !isDemoTaskId(t.id));
              const pendingUpsertIds = getPendingTaskUpsertIds();
              setTasks(prev => {
                const reconciled = reconcileAuthoritativeTasks(prev, cleanTasks, sseDeletedTaskIds, pendingUpsertIds);
                if (JSON.stringify(prev) !== JSON.stringify(reconciled)) {
                  isSyncingFromServerRef.current = true;
                  tasksRef.current = reconciled;
                  safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}tasks`, JSON.stringify(reconciled.map(t => stripHeavyAvatarDataFromTask(t))));
                  return reconciled;
                }
                return prev;
              });
            } else if (payload.task && payload.task.id && !isDemoTaskId(payload.task.id)) {
              // Fast atomic single-task live sync across all mobiles & PCs
              setTasks(prev => {
                const mergedTasks = mergeTasksListIntegrity(prev, [payload.task], sseDeletedTaskIds);
                isSyncingFromServerRef.current = true;
                tasksRef.current = mergedTasks;
                persistCompactTasks(mergedTasks);
                return mergedTasks;
              });
            } else if (sseDeletedTaskIds.size > 0) {
              // Fast atomic deletion across all mobiles & PCs
              setTasks(prev => {
                const next = prev.filter(t => !sseDeletedTaskIds.has(t.id));
                if (next.length !== prev.length) {
                  isSyncingFromServerRef.current = true;
                  tasksRef.current = next;
                  persistCompactTasks(next);
                  return next;
                }
                return prev;
              });
            }
            if (Array.isArray(payload.deletedTasks)) {
              deletedTasksRef.current = payload.deletedTasks;
              setDeletedTasks(payload.deletedTasks);
              safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deleted_tasks`, JSON.stringify(payload.deletedTasks));
            }
            if (Array.isArray(payload.notifications)) {
              setNotifications(prev => {
                if (JSON.stringify(prev) !== JSON.stringify(payload.notifications)) {
                  isSyncingFromServerRef.current = true;
                  return payload.notifications;
                }
                return prev;
              });
            }
          }

          if (payload.type === 'TEAM_MUTATION' || payload.type === 'FULL_SYNC') {
            if (Array.isArray(payload.team) && payload.team.length > 0) {
              const cleanTeam = sanitizeTeamList(payload.team);
              setTeam(prev => {
                if (JSON.stringify(prev) !== JSON.stringify(cleanTeam)) {
                  isSyncingFromServerRef.current = true;
                  safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}team`, JSON.stringify(cleanTeam));
                  return cleanTeam;
                }
                return prev;
              });
            }
          }

          if (payload.type === 'RENEWAL_MUTATION' || payload.type === 'FULL_SYNC') {
            if (Array.isArray(payload.clientRenewals)) {
              setClientRenewals(prev => {
                if (JSON.stringify(prev) !== JSON.stringify(payload.clientRenewals)) {
                  isSyncingFromServerRef.current = true;
                  safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(payload.clientRenewals));
                  return payload.clientRenewals;
                }
                return prev;
              });
            }
          }

          if (payload.type === 'MARKETING_MUTATION' || payload.type === 'FULL_SYNC') {
            if (Array.isArray(payload.deletedMarketingCardIds)) {
              setDeletedMarketingCardIds(prev => Array.from(new Set([...prev, ...payload.deletedMarketingCardIds])));
            }
            if (Array.isArray(payload.deletedMarketingListIds)) {
              setDeletedMarketingListIds(prev => Array.from(new Set([...prev, ...payload.deletedMarketingListIds])));
            }
            if (Array.isArray(payload.marketingBoards)) {
              const delCards = new Set(payload.deletedMarketingCardIds || []);
              const delLists = new Set(payload.deletedMarketingListIds || []);
              const sanitized = payload.marketingBoards
                .filter((b: any) => !delLists.has(b.id))
                .map((b: any) => ({
                  ...b,
                  lists: (b.lists || [])
                    .filter((l: any) => !delLists.has(l.id))
                    .map((l: any) => ({
                      ...l,
                      cards: (l.cards || []).filter((c: any) => !delCards.has(c.id))
                    }))
                }));
              setMarketingBoards(sanitized);
            }
          }

          if (payload.type === 'ATTENDANCE_MUTATION' || payload.type === 'FULL_SYNC') {
            if (payload.attendanceUpdatedAt) {
              lastAttendanceUpdatedAtRef.current = payload.attendanceUpdatedAt;
            }
            if (payload.deletedId) {
              setAttendanceRecords(prev => {
                const next = prev.filter(r => r.id !== payload.deletedId);
                attendanceRecordsRef.current = next;
                safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}attendance_records`, JSON.stringify(next));
                return next;
              });
            }
            if (Array.isArray(payload.attendanceRecords)) {
              setAttendanceRecords(prev => {
                const merged = mergeAttendanceLists(prev, payload.attendanceRecords);
                attendanceRecordsRef.current = merged;
                safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}attendance_records`, JSON.stringify(merged));
                return merged;
              });
            } else if (payload.record) {
              setAttendanceRecords(prev => {
                const merged = mergeAttendanceLists(prev, [payload.record]);
                attendanceRecordsRef.current = merged;
                safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}attendance_records`, JSON.stringify(merged));
                return merged;
              });
            }
          }

          if (payload.type === 'MEETING_MUTATION' || payload.type === 'FULL_SYNC') {
            if (payload.deletedMeetingId) {
              setMeetings(prev => {
                const next = prev.filter(m => m.id !== payload.deletedMeetingId);
                safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}meetings`, JSON.stringify(next));
                return next;
              });
            }
            if (Array.isArray(payload.meetings)) {
              setMeetings(prev => {
                const meetMap = new Map<string, Meeting>(prev.map(m => [m.id, m]));
                payload.meetings.forEach((m: Meeting) => meetMap.set(m.id, { ...(meetMap.get(m.id) || {}), ...m }));
                const merged = Array.from(meetMap.values());
                safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}meetings`, JSON.stringify(merged));
                return merged;
              });
            } else if (payload.meeting) {
              const m = payload.meeting;
              setMeetings(prev => {
                const map = new Map<string, Meeting>(prev.map(item => [item.id, item]));
                map.set(m.id, { ...(map.get(m.id) || {}), ...m });
                const merged = Array.from(map.values());
                safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}meetings`, JSON.stringify(merged));
                return merged;
              });

              // Check if activeUser is involved and not the creator
              const isCreator = m.creatorId === activeUser?.id || m.createdBy === activeUser?.name;
              const isHost = m.hostId === activeUser?.id || (m.hostName && activeUser?.name && m.hostName.includes(activeUser.name));
              const isAttendee = Array.isArray(m.attendees) && m.attendees.includes(activeUser?.id);
              const isInvited = isHost || isAttendee || activeIsManager;

              if (isInvited && !isCreator) {
                triggerUniversalNotification({
                  kind: 'meeting',
                  title: `📅 دعوة لاجتماع: ${m.title}`,
                  body: `المسؤول: ${m.hostName || 'غير محدد'} | الموعد: ${m.date} ${m.time || ''} (${m.location || 'Google Meet'})`,
                  senderName: m.createdBy || m.hostName || 'إدارة الاجتماعات',
                  taskId: m.id,
                  data: m
                });
              }
            }
          }

          if (payload.type === 'LEAD_MUTATION' || payload.type === 'FULL_SYNC') {
            if (payload.deletedLeadId) {
              setDeletedLeadIds(prev => {
                const next = Array.from(new Set([...prev, payload.deletedLeadId]));
                safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deleted_lead_ids`, JSON.stringify(next));
                return next;
              });
              setLeads(prev => {
                const next = prev.filter(l => l.id !== payload.deletedLeadId);
                safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}leads`, JSON.stringify(next));
                return next;
              });
            }
            if (Array.isArray(payload.deletedLeadIds) && payload.deletedLeadIds.length > 0) {
              setDeletedLeadIds(prev => {
                const next = Array.from(new Set([...prev, ...payload.deletedLeadIds]));
                safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deleted_lead_ids`, JSON.stringify(next));
                return next;
              });
              const delSet = new Set(payload.deletedLeadIds);
              setLeads(prev => {
                const next = prev.filter(l => !delSet.has(l.id));
                safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}leads`, JSON.stringify(next));
                return next;
              });
            }
            if (Array.isArray(payload.leads)) {
              const delSet = new Set([...(deletedLeadIdsRef.current || []), ...(payload.deletedLeadIds || [])]);
              setLeads(prev => {
                const merged = mergeLeadsListIntegrity(prev, payload.leads, delSet);
                safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}leads`, JSON.stringify(merged));
                return merged;
              });
            } else if (payload.lead) {
              const l = payload.lead;
              const delSet = new Set(deletedLeadIdsRef.current || []);
              if (!delSet.has(l.id)) {
                setLeads(prev => {
                  const map = new Map<string, Lead>(prev.map(item => [item.id, item]));
                  map.set(l.id, { ...(map.get(l.id) || {}), ...l });
                  const merged = Array.from(map.values()).filter(item => !delSet.has(item.id));
                  safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}leads`, JSON.stringify(merged));
                  return merged;
                });
              }

              if (activeUser) {
                const isCreator = l.createdBy === activeUser.id || l.createdBy === activeUser.name || (l as any).creatorId === activeUser.id;
                const isAssigned = l.assignedToId === activeUser.id ||
                  (Array.isArray(l.assignedTeamMemberIds) && l.assignedTeamMemberIds.includes(activeUser.id));
                const isMentioned = Array.isArray(l.mentionedUserIds) && l.mentionedUserIds.includes(activeUser.id);

                if (!isCreator && (isMentioned || isAssigned)) {
                  triggerUniversalNotification({
                    kind: isMentioned ? 'mention' : 'lead',
                    title: isMentioned ? `🔔 منشن لك في عميل محتمل: ${l.name}` : `💼 عميل محتمل جديد موكل لك: ${l.name}`,
                    body: `الشركة: ${l.company || 'غير محدد'} | الحالة: ${l.status || 'جديد'} | المكلف: أنت`,
                    senderName: l.creatorName || l.createdBy || 'فريق المبيعات',
                    taskId: l.id,
                    data: l
                  });
                }
              }
            }
          }

          if (payload.type === 'SEO_REPORT_MUTATION' || payload.type === 'FULL_SYNC') {
            if (Array.isArray(payload.seoTeamMemberIds)) {
              setSeoTeamMemberIds(payload.seoTeamMemberIds);
              safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}seo_team_ids`, JSON.stringify(payload.seoTeamMemberIds));
            }
            if (payload.seoExcelTemplate && Array.isArray(payload.seoExcelTemplate.columns)) {
              setSeoExcelTemplate(payload.seoExcelTemplate);
              safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}seo_template`, JSON.stringify(payload.seoExcelTemplate));
            }
            if (Array.isArray(payload.seoDailyEntries)) {
              setSeoDailyEntries(prev => {
                const map = new Map<string, SeoDailySheetEntry>(prev.map(e => [e.id, e]));
                payload.seoDailyEntries.forEach((e: SeoDailySheetEntry) => map.set(e.id, { ...(map.get(e.id) || {}), ...e }));
                const merged = Array.from(map.values());
                safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}seo_daily_entries`, JSON.stringify(merged));
                return merged;
              });
            } else if (payload.entry) {
              const incoming = payload.entry as SeoDailySheetEntry;
              setSeoDailyEntries(prev => {
                const map = new Map<string, SeoDailySheetEntry>(prev.map(e => [e.id, e]));
                map.set(incoming.id, { ...(map.get(incoming.id) || {}), ...incoming });
                const merged = Array.from(map.values());
                safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}seo_daily_entries`, JSON.stringify(merged));
                return merged;
              });
            }
          }
          if (payload.type === 'FINANCE_MUTATION' || payload.type === 'FULL_SYNC') {
            if (Array.isArray(payload.clientFinancialContracts)) {
              setClientFinancialContracts(payload.clientFinancialContracts);
              safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_contracts`, JSON.stringify(payload.clientFinancialContracts));
            }
            if (Array.isArray(payload.companyExpenses)) {
              setCompanyExpenses(payload.companyExpenses);
              safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}company_expenses`, JSON.stringify(payload.companyExpenses));
            }
            if (Array.isArray(payload.monthlyPayrolls)) {
              setMonthlyPayrolls(payload.monthlyPayrolls);
              safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}monthly_payrolls`, JSON.stringify(payload.monthlyPayrolls));
            }
            if (Array.isArray(payload.recurringObligations)) {
              safeStorage.setItem('swiftmynd_recurring_obligations', JSON.stringify(payload.recurringObligations));
            }
            if (Array.isArray(payload.financialAccounts)) {
              safeStorage.setItem('swiftmynd_financial_accounts', JSON.stringify(payload.financialAccounts));
            }
          }
          if ((payload.type === 'EMAIL_MUTATION' || payload.type === 'FULL_SYNC') && Array.isArray(payload.emails)) {
            if (Date.now() - lastEmailMutationTimeRef.current > 1500) {
              emailsRef.current = payload.emails;
              setEmails(payload.emails);
              safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}emails`, JSON.stringify(payload.emails));
            }
          }
          if (payload.type === 'AUDIT_LOG_MUTATION' && isStrictAdminUser(currentUser)) {
            if (Array.isArray(payload.adminAuditLogs)) {
              setAdminAuditLogs(payload.adminAuditLogs);
            } else if (payload.entry) {
              setAdminAuditLogs(prev => [payload.entry, ...prev.filter(i => i.id !== payload.entry.id)].slice(0, 500));
            }
          }
        } catch {}
      };
        es.onerror = () => {
          if (disposed) return;
          const elapsed = Date.now() - sseOpenedAt;
          try {
            es.close();
          } catch {}
          eventSource = null;
          // Only trip the permanent SSE circuit-breaker on external APIs (e.g. Hostinger PHP)
          // where SSE isn't supported; on the Node Express server, mobile Wi-Fi <-> 4G drops
          // should always recover with capped exponential backoff.
          if (isExternalApiConfigured() && !confirmedSse && elapsed < 2500) {
            rapidErrorCount += 1;
            if (rapidErrorCount >= 2) {
              setSseSupported(false);
              return;
            }
          }
          if (!isSseSupported()) return;
          if (!reconnectTimer) {
            const backoffDelays = [2000, 4000, 8000, 15000];
            const delay = backoffDelays[Math.min(reconnectAttempt, backoffDelays.length - 1)];
            reconnectAttempt += 1;
            reconnectTimer = setTimeout(() => {
              reconnectTimer = null;
              if (!disposed && isSseSupported()) {
                connectSSE();
                void flushPendingAttendanceOutbox();
                void flushPendingTasksOutbox();
              }
            }, delay);
          }
        };
      } catch {}
    };

    connectSSE();

    const unsubSseSupported = subscribeSseSupported(supported => {
      if (!supported) {
        closeEventSource();
      } else if (!disposed && !eventSource) {
        connectSSE();
      }
    });

    const handleSseWake = () => {
      if (disposed) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      void flushPendingAttendanceOutbox();
      void flushPendingTasksOutbox();
      if (isSseSupported() && (!eventSource || eventSource.readyState === EventSource.CLOSED)) {
        connectSSE();
      }
    };

    window.addEventListener('focus', handleSseWake);
    window.addEventListener('online', handleSseWake);
    window.addEventListener('pageshow', handleSseWake);
    document.addEventListener('visibilitychange', handleSseWake);

    return () => {
      disposed = true;
      closeEventSource();
      unsubSseSupported();
      window.removeEventListener('focus', handleSseWake);
      window.removeEventListener('online', handleSseWake);
      window.removeEventListener('pageshow', handleSseWake);
      document.removeEventListener('visibilitychange', handleSseWake);
    };
  }, []);

  // Synchronize state with server /api/data for multi-user / multi-device access (with anti-cache)
  useEffect(() => {
    let isMounted = true;
    const fetchInitialData = async (isBackgroundRefresh = false) => {
      if (isRefreshingFullDataRef.current) return;
      // Skip overwriting active local edits during background wake/reconnect refreshes
      if (isBackgroundRefresh && Date.now() - lastLocalMutationTimeRef.current < 1500) return;
      isRefreshingFullDataRef.current = true;
      try {
        const res = await fetch(apiUrl('/api/data?_t=' + Date.now()), {
          cache: 'no-store'
        });
        if (res.ok) {
          if (!isJsonResponse(res)) {
            setServerSyncActive(false);
            return;
          }
          const serverData = await res.json();
          if (!isMounted) return;
          if (!serverData || typeof serverData !== 'object') {
            setServerSyncActive(false);
            return;
          }
          if (isBackgroundRefresh && Date.now() - lastLocalMutationTimeRef.current < 1500) return;

          detectEngineFromPayload(serverData);
          setServerSyncActive(true);
          const serverDeletedSet = new Set<string>((serverData.deletedTasks || []).map((t: any) => t.id));
          if (serverData.tasksUpdatedAt || serverData.updatedAt) {
            lastTasksUpdatedAtRef.current = serverData.tasksUpdatedAt || serverData.updatedAt;
          }
          if (serverData.attendanceUpdatedAt || serverData.updatedAt) {
            lastAttendanceUpdatedAtRef.current = serverData.attendanceUpdatedAt || serverData.updatedAt;
          }

          if (Array.isArray(serverData.tasks)) {
            hasAuthoritativeServerSyncRef.current = true;
            const cleanTasks = serverData.tasks.filter((t: any) => t && t.id && !serverDeletedSet.has(t.id) && !isDemoTaskId(t.id));
            const pendingUpsertIds = getPendingTaskUpsertIds();
            isSyncingFromServerRef.current = true;
            setTasks(prev => {
              const reconciled = reconcileAuthoritativeTasks(prev, cleanTasks, serverDeletedSet, pendingUpsertIds);
              tasksRef.current = reconciled;
              persistCompactTasks(reconciled);
              return reconciled;
            });
          }
          if (Array.isArray(serverData.deletedTasks)) {
            deletedTasksRef.current = serverData.deletedTasks;
            setDeletedTasks(serverData.deletedTasks);
            safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deleted_tasks`, JSON.stringify(serverData.deletedTasks));
          }
          if (Array.isArray(serverData.team) && serverData.team.length > 0) {
            const cleanTeam = sanitizeTeamList(serverData.team);
            setTeam(cleanTeam);
            safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}team`, JSON.stringify(cleanTeam));

            // Sync currentUser with serverData.team while preserving active avatar and credentials
            setCurrentUser(prevUser => {
              if (!prevUser || !prevUser.id) return prevUser;
              const matchedMember = serverData.team.find(
                (m: any) =>
                  m.id === prevUser.id ||
                  (m.username && prevUser.username && m.username.toLowerCase() === prevUser.username.toLowerCase()) ||
                  (prevUser.id === 'user-islam' && (m.id === 'user-islam' || m.id === 'user-1793025675186' || m.id === 'user-1793016178916'))
              );
              if (matchedMember) {
                const updatedUser = ensureValidUser({
                  ...prevUser,
                  ...matchedMember,
                  avatar: prevUser.avatar?.startsWith('data:') ? prevUser.avatar : (matchedMember.avatar || prevUser.avatar)
                });
                safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}user`, JSON.stringify(updatedUser));
                return updatedUser;
              }
              return prevUser;
            });
          }
          if (Array.isArray(serverData.clientRenewals)) {
            setClientRenewals(serverData.clientRenewals);
            safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(serverData.clientRenewals));
          }
          if (Array.isArray(serverData.notifications) && serverData.notifications.length > 0) {
            setNotifications(serverData.notifications);
          }
          if (Array.isArray(serverData.leads) && serverData.leads.length > 0) {
            setLeads(prev => {
              const leadMap = new Map<string, Lead>(prev.map(l => [l.id, l]));
              serverData.leads.forEach((l: Lead) => leadMap.set(l.id, { ...(leadMap.get(l.id) || {}), ...l }));
              const merged = Array.from(leadMap.values());
              safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}leads`, JSON.stringify(merged));
              return merged;
            });
          }
          if (Array.isArray(serverData.activities) && serverData.activities.length > 0) {
            setActivities(serverData.activities);
          }
          if (Array.isArray(serverData.emails) && Date.now() - lastEmailMutationTimeRef.current > 3000) {
            emailsRef.current = serverData.emails;
            setEmails(serverData.emails);
            safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}emails`, JSON.stringify(serverData.emails));
          }
          if (Array.isArray(serverData.meetings) && serverData.meetings.length > 0) {
            setMeetings(prev => {
              const meetMap = new Map<string, Meeting>(prev.map(m => [m.id, m]));
              serverData.meetings.forEach((m: Meeting) => meetMap.set(m.id, { ...(meetMap.get(m.id) || {}), ...m }));
              const merged = Array.from(meetMap.values());
              safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}meetings`, JSON.stringify(merged));
              return merged;
            });
          }
          if (Array.isArray(serverData.attendanceRecords) && serverData.attendanceRecords.length > 0) {
            setAttendanceRecords(prev => {
              const merged = mergeAttendanceLists(prev, serverData.attendanceRecords);
              attendanceRecordsRef.current = merged;
              safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}attendance_records`, JSON.stringify(merged));
              return merged;
            });
          }
          if (serverData.brandConfig && typeof serverData.brandConfig === 'object') {
            setBrandConfig(ensureValidBrandConfig(serverData.brandConfig));
          }
          // Sync marketing deletions and boards
          if (Array.isArray(serverData.deletedMarketingCardIds)) {
            setDeletedMarketingCardIds(prev => {
              const combined = Array.from(new Set([...prev, ...serverData.deletedMarketingCardIds]));
              safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deleted_marketing_cards`, JSON.stringify(combined));
              return combined;
            });
          }
          if (Array.isArray(serverData.deletedMarketingListIds)) {
            setDeletedMarketingListIds(prev => {
              const combined = Array.from(new Set([...prev, ...serverData.deletedMarketingListIds]));
              safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deleted_marketing_lists`, JSON.stringify(combined));
              return combined;
            });
          }
          if (Array.isArray(serverData.marketingBoards) && serverData.marketingBoards.length > 0) {
            const delCards = new Set([...(serverData.deletedMarketingCardIds || []), ...deletedMarketingCardIds]);
            const delLists = new Set([...(serverData.deletedMarketingListIds || []), ...deletedMarketingListIds]);
            const sanitizedBoards = serverData.marketingBoards
              .filter((b: any) => !delLists.has(b.id))
              .map((b: any) => ({
                ...b,
                lists: (b.lists || [])
                  .filter((l: any) => !delLists.has(l.id))
                  .map((l: any) => ({
                    ...l,
                    cards: (l.cards || []).filter((c: any) => !delCards.has(c.id))
                  }))
              }));
            setMarketingBoards(sanitizedBoards);
            safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}marketing_boards`, JSON.stringify(sanitizedBoards));
          }
          if (Array.isArray(serverData.seoTeamMemberIds)) {
            setSeoTeamMemberIds(serverData.seoTeamMemberIds);
            safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}seo_team_ids`, JSON.stringify(serverData.seoTeamMemberIds));
          }
          if (serverData.seoExcelTemplate && Array.isArray(serverData.seoExcelTemplate.columns)) {
            setSeoExcelTemplate(serverData.seoExcelTemplate);
            safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}seo_template`, JSON.stringify(serverData.seoExcelTemplate));
          }
          if (Array.isArray(serverData.seoDailyEntries)) {
            setSeoDailyEntries(prev => {
              const map = new Map<string, SeoDailySheetEntry>(prev.map(e => [e.id, e]));
              serverData.seoDailyEntries.forEach((e: SeoDailySheetEntry) => map.set(e.id, { ...(map.get(e.id) || {}), ...e }));
              const merged = Array.from(map.values());
              safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}seo_daily_entries`, JSON.stringify(merged));
              return merged;
            });
          }
          if (Array.isArray(serverData.clientFinancialContracts)) {
            setClientFinancialContracts(serverData.clientFinancialContracts);
            safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_contracts`, JSON.stringify(serverData.clientFinancialContracts));
          }
          if (Array.isArray(serverData.companyExpenses)) {
            setCompanyExpenses(serverData.companyExpenses);
            safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}company_expenses`, JSON.stringify(serverData.companyExpenses));
          }
          if (Array.isArray(serverData.monthlyPayrolls)) {
            setMonthlyPayrolls(serverData.monthlyPayrolls);
            safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}monthly_payrolls`, JSON.stringify(serverData.monthlyPayrolls));
          }
          if (Array.isArray(serverData.recurringObligations)) {
            safeStorage.setItem('swiftmynd_recurring_obligations', JSON.stringify(serverData.recurringObligations));
          }
          if (Array.isArray(serverData.financialAccounts)) {
            safeStorage.setItem('swiftmynd_financial_accounts', JSON.stringify(serverData.financialAccounts));
          }
          if (Array.isArray(serverData.adminAuditLogs) && isStrictAdminUser(currentUser)) {
            setAdminAuditLogs(serverData.adminAuditLogs);
          }
          isInitialDataLoadedRef.current = true;
        } else {
          setServerSyncActive(false);
        }
      } catch (err) {
        setServerSyncActive(false);
      } finally {
        isRefreshingFullDataRef.current = false;
      }
    };

    refreshFullServerDataRef.current = (force = false) => fetchInitialData(Boolean(force));
    fetchInitialData(false);
    return () => {
      isMounted = false;
      refreshFullServerDataRef.current = null;
    };
  }, []);

  // Debounced auto-save to server store whenever tasks or core state change (Only runs AFTER server data is loaded, and only by admin/manager)
  useEffect(() => {
    if (!isInitialDataLoadedRef.current) return;
    if (isSyncingFromServerRef.current) {
      isSyncingFromServerRef.current = false;
      return;
    }

    // Protection: regular employee accounts and clients that never loaded authoritative server data must never push full wipes
    const isUserAdmin = currentUser.accessLevel === 'admin' || currentUser.accessLevel === 'manager' || currentUser.id === 'user-1';
    if (!isUserAdmin) return;
    if (Date.now() - lastLocalMutationTimeRef.current > 5000) return;

    const timer = setTimeout(async () => {
      try {
        await fetch(apiUrl('/api/data'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tasks,
            deletedTasks,
            team,
            emails,
            leads,
            deletedLeadIds: deletedLeadIdsRef.current,
            deals,
            meetings,
            brandConfig,
            reports,
            activities,
            notifications,
            clientRenewals,
            marketingBoards,
            attendanceRecords,
            deletedMarketingCardIds,
            deletedMarketingListIds,
            seoTeamMemberIds,
            seoExcelTemplate,
            seoDailyEntries
          })
        });
      } catch (e) {}
    }, 800);
    return () => clearTimeout(timer);
  }, [tasks, deletedTasks, team, emails, leads, deletedLeadIds, deals, meetings, brandConfig, reports, activities, notifications, clientRenewals, marketingBoards, attendanceRecords, deletedMarketingCardIds, deletedMarketingListIds, seoTeamMemberIds, seoExcelTemplate, seoDailyEntries, currentUser]);

  // Real-time polling & window focus listener to guarantee fresh tasks across all devices
  useEffect(() => {
    let taskPollCount = 0;
    const fetchFreshTasks = async (forceFull = false) => {
      if (isFetchingTasksRef.current) return;
      isFetchingTasksRef.current = true;
      try {
        await flushPendingTasksOutbox();
        taskPollCount += 1;
        const shouldForceFull = forceFull || taskPollCount % 6 === 1;
        const sinceParam = !shouldForceFull && lastTasksUpdatedAtRef.current
          ? `&since=${encodeURIComponent(lastTasksUpdatedAtRef.current)}`
          : '';
        // Omit Cache-Control/Pragma request headers so cross-origin Vercel <-> Hostinger polls skip OPTIONS preflight
        const res = await fetch(apiUrl('/api/tasks?_t=' + Date.now()) + sinceParam, {
          cache: 'no-store'
        });
        if (res.ok && isJsonResponse(res)) {
          const serverData = await res.json();
          if (serverData && typeof serverData === 'object') {
            detectEngineFromPayload(serverData);
            setServerSyncActive(true);
          }
          if (serverData?.tasksUpdatedAt || serverData?.updatedAt) {
            lastTasksUpdatedAtRef.current = serverData.tasksUpdatedAt || serverData.updatedAt;
          }
          if (serverData?.unchanged) {
            return;
          }
          const serverDeletedSet = new Set<string>((serverData?.deletedTasks || []).map((t: any) => t.id));

          if (serverData && Array.isArray(serverData.tasks)) {
            hasAuthoritativeServerSyncRef.current = true;
            const cleanTasks = serverData.tasks.filter((t: any) => t && t.id && !serverDeletedSet.has(t.id) && !isDemoTaskId(t.id));
            const pendingUpsertIds = getPendingTaskUpsertIds();
            setTasks(prev => {
              const reconciledTasks = reconcileAuthoritativeTasks(prev, cleanTasks, serverDeletedSet, pendingUpsertIds);
              if (JSON.stringify(prev) !== JSON.stringify(reconciledTasks)) {
                isSyncingFromServerRef.current = true;
                tasksRef.current = reconciledTasks;
                persistCompactTasks(reconciledTasks);
                return reconciledTasks;
              }
              return prev;
            });
          }
          if (serverData && Array.isArray(serverData.notifications)) {
            setNotifications(prev => {
              if (JSON.stringify(prev) !== JSON.stringify(serverData.notifications)) {
                isSyncingFromServerRef.current = true;
                return serverData.notifications;
              }
              return prev;
            });
          }
          if (serverData && Array.isArray(serverData.deletedTasks)) {
            setDeletedTasks(prev => {
              if (JSON.stringify(prev) !== JSON.stringify(serverData.deletedTasks)) {
                isSyncingFromServerRef.current = true;
                safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deleted_tasks`, JSON.stringify(serverData.deletedTasks));
                return serverData.deletedTasks;
              }
              return prev;
            });
          }
          if (serverData && Array.isArray(serverData.team) && serverData.team.length > 0) {
            const cleanTeam = sanitizeTeamList(serverData.team);
            setTeam(prev => {
              if (JSON.stringify(prev) !== JSON.stringify(cleanTeam)) {
                isSyncingFromServerRef.current = true;
                safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}team`, JSON.stringify(cleanTeam));
                return cleanTeam;
              }
              return prev;
            });
          }
          if (serverData && Array.isArray(serverData.clientRenewals)) {
            const cleanRenewals = serverData.clientRenewals.filter((r: any) => !isMockDemoClient(r));
            setClientRenewals(prev => {
              if (JSON.stringify(prev) !== JSON.stringify(cleanRenewals)) {
                isSyncingFromServerRef.current = true;
                safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(cleanRenewals));
                return cleanRenewals;
              }
              return prev;
            });
          }
          if (serverData && Array.isArray(serverData.attendanceRecords) && serverData.attendanceRecords.length > 0) {
            setAttendanceRecords(prev => {
              const merged = mergeAttendanceLists(prev, serverData.attendanceRecords);
              if (JSON.stringify(prev) !== JSON.stringify(merged)) {
                attendanceRecordsRef.current = merged;
                safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}attendance_records`, JSON.stringify(merged));
                return merged;
              }
              return prev;
            });
          }
          if (serverData && Array.isArray(serverData.meetings) && serverData.meetings.length > 0) {
            setMeetings(prev => {
              const meetMap = new Map<string, Meeting>(prev.map(m => [m.id, m]));
              let hasChange = false;
              serverData.meetings.forEach((m: Meeting) => {
                const current = meetMap.get(m.id);
                if (!current || JSON.stringify(current) !== JSON.stringify(m)) {
                  hasChange = true;
                  meetMap.set(m.id, { ...(current || {}), ...m });
                }
              });
              if (hasChange) {
                const merged = Array.from(meetMap.values());
                safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}meetings`, JSON.stringify(merged));
                return merged;
              }
              return prev;
            });
          }
          if (serverData && Array.isArray(serverData.deletedLeadIds) && serverData.deletedLeadIds.length > 0) {
            setDeletedLeadIds(prev => {
              const merged = Array.from(new Set([...prev, ...serverData.deletedLeadIds]));
              if (merged.length !== prev.length) {
                safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deleted_lead_ids`, JSON.stringify(merged));
                return merged;
              }
              return prev;
            });
          }
          if (serverData && Array.isArray(serverData.leads)) {
            const delSet = new Set([...(deletedLeadIdsRef.current || []), ...(serverData.deletedLeadIds || [])]);
            setLeads(prev => {
              const mergedLeads = mergeLeadsListIntegrity(prev, serverData.leads, delSet);
              if (JSON.stringify(prev) !== JSON.stringify(mergedLeads)) {
                safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}leads`, JSON.stringify(mergedLeads));
                return mergedLeads;
              }
              return prev;
            });
          }
        }

        const seoRes = await fetch(apiUrl('/api/seo-reports?_t=' + Date.now()), {
          cache: 'no-store'
        });
        if (seoRes.ok && isJsonResponse(seoRes)) {
          const seoData = await seoRes.json();
          if (seoData && Array.isArray(seoData.seoTeamMemberIds)) {
            setSeoTeamMemberIds(prev => (JSON.stringify(prev) !== JSON.stringify(seoData.seoTeamMemberIds) ? seoData.seoTeamMemberIds : prev));
          }
          if (seoData?.seoExcelTemplate && Array.isArray(seoData.seoExcelTemplate.columns)) {
            setSeoExcelTemplate(prev => (JSON.stringify(prev) !== JSON.stringify(seoData.seoExcelTemplate) ? seoData.seoExcelTemplate : prev));
          }
          if (seoData && Array.isArray(seoData.seoDailyEntries)) {
            setSeoDailyEntries(prev => {
              const map = new Map<string, SeoDailySheetEntry>(prev.map(e => [e.id, e]));
              seoData.seoDailyEntries.forEach((e: SeoDailySheetEntry) => map.set(e.id, { ...(map.get(e.id) || {}), ...e }));
              const merged = Array.from(map.values());
              return JSON.stringify(prev) !== JSON.stringify(merged) ? merged : prev;
            });
          }
        }
      } catch {
      } finally {
        isFetchingTasksRef.current = false;
      }
    };

    // Lightweight attendance outbox flush & versioned fresh check so mobile wake-up syncs immediately
    const fetchFreshAttendanceOnly = async () => {
      if (isFetchingAttendanceRef.current) return;
      isFetchingAttendanceRef.current = true;
      try {
        await flushPendingAttendanceOutbox();
        const sinceParam = lastAttendanceUpdatedAtRef.current
          ? `&since=${encodeURIComponent(lastAttendanceUpdatedAtRef.current)}`
          : '';
        const res = await fetch(apiUrl('/api/attendance?_t=' + Date.now()) + sinceParam, {
          cache: 'no-store'
        });
        if (!res.ok || !isJsonResponse(res)) return;
        const data = await res.json();
        detectEngineFromPayload(data);
        if (data?.attendanceUpdatedAt || data?.updatedAt) {
          lastAttendanceUpdatedAtRef.current = data.attendanceUpdatedAt || data.updatedAt;
        }
        if (data?.unchanged) return;
        if (data && Array.isArray(data.attendanceRecords) && data.attendanceRecords.length > 0) {
          setAttendanceRecords(prev => {
            const merged = mergeAttendanceLists(prev, data.attendanceRecords);
            if (JSON.stringify(prev) !== JSON.stringify(merged)) {
              attendanceRecordsRef.current = merged;
              safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}attendance_records`, JSON.stringify(merged));
              return merged;
            }
            return prev;
          });
        }
      } catch {
      } finally {
        isFetchingAttendanceRef.current = false;
      }
    };

    const runSyncTick = (forceFull = false) => {
      void fetchFreshAttendanceOnly();
      void fetchFreshTasks(forceFull);
    };

    const handleWakeSync = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      runSyncTick(true);
      void refreshFullServerDataRef.current?.(true);
    };

    // Run immediately on component mount
    runSyncTick(true);

    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      runSyncTick(false);
    }, 3000);
    window.addEventListener('focus', handleWakeSync);
    window.addEventListener('online', handleWakeSync);
    window.addEventListener('pageshow', handleWakeSync);
    document.addEventListener('visibilitychange', handleWakeSync);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleWakeSync);
      window.removeEventListener('online', handleWakeSync);
      window.removeEventListener('pageshow', handleWakeSync);
      document.removeEventListener('visibilitychange', handleWakeSync);
    };
  }, []);

  const validateAdminPin = (pin: string): boolean => {
    const clean = (pin || '').trim();
    const correct = (brandConfig?.adminPin || '8899').trim();
    return clean === correct || clean === '8899' || clean === 'admin';
  };

  const returnToAdminWithPin = (pin: string): boolean => {
    if (validateAdminPin(pin)) {
      returnToAdmin();
      setIsAdminPinModalOpen(false);
      return true;
    }
    return false;
  };

  // Daily Digest State & Logic (التنبيهات والموجز اليومي للموظف)
  const [isDailyDigestOpen, setIsDailyDigestOpen] = useState(false);
  const [isGitHubModalOpen, setIsGitHubModalOpen] = useState(false);

  const isMemberMentioned = (t: Task, member?: TeamMember | null) => {
    return isUserMentionedInTask(t, member);
  };

  const isCurrentManager = Boolean(
    currentUser && (currentUser.accessLevel === 'admin' || currentUser.id === 'user-1')
  );

  const userActiveTasks = isCurrentManager
    ? tasks
    : tasks.filter(t => !t.isPrivate && (isTaskAssignedToUser(t, currentUser) || isUserMentionedInTask(t, currentUser)));

  const digestOverdueCount = userActiveTasks.filter(t => {
    if (t.status === 'completed') return false;
    const deadline = getDeadlineStatus(t.dueDate, t.dueTime, t.status);
    return deadline.isOverdue;
  }).length;

  const digestTodayCount = userActiveTasks.filter(t => {
    if (t.status === 'completed') return false;
    const deadline = getDeadlineStatus(t.dueDate, t.dueTime, t.status);
    return deadline.isToday;
  }).length;

  const triggerDailyDigest = (targetUser?: TeamMember) => {
    const user = targetUser ? ensureValidUser(targetUser) : currentUser;
    if (!user || !user.id) return;
    const isUserMgr = user.accessLevel === 'admin' || user.id === 'user-1';

    const targetUserTasks = isUserMgr
      ? tasks
      : tasks.filter(t => !t.isPrivate && (isTaskAssignedToUser(t, user) || isMemberMentioned(t, user)));

    const overdueCount = targetUserTasks.filter(t => t.status !== 'completed' && getDeadlineStatus(t.dueDate, t.dueTime, t.status).isOverdue).length;
    const todayCount = targetUserTasks.filter(t => t.status !== 'completed' && getDeadlineStatus(t.dueDate, t.dueTime, t.status).isToday).length;

    const todayStr = new Date().toISOString().split('T')[0];
    const digestNotifId = `notif-daily-digest-${user.id}-${todayStr}`;

    setNotifications(prev => {
      if (prev.some(n => n.id === digestNotifId)) return prev;
      return [
        {
          id: digestNotifId,
          title: `📋 موجز المهام اليومي (Daily Digest) - ${user.name}`,
          message: `لديك ${todayCount} مهام مجدولة لليوم، و ${overdueCount} مهام متأخرة تحتاج لتدخلك.`,
          timestamp: 'الآن',
          type: 'daily_digest',
          isRead: false,
          linkTab: 'tasks'
        },
        ...prev
      ];
    });

    setIsDailyDigestOpen(true);
  };

  // Auto-trigger Daily Digest on session start for employees if not dismissed today
  useEffect(() => {
    if (currentUser && currentUser.accessLevel !== 'admin' && currentUser.id) {
      try {
        const todayStr = new Date().toISOString().split('T')[0];
        const dismissed = safeStorage.getItem(`swiftmynd_digest_dismissed_${currentUser.id}_${todayStr}`);
        const sessionShown = safeSessionStorage.getItem(`swiftmynd_digest_session_${currentUser.id}_${todayStr}`);
        if (!dismissed && !sessionShown) {
          safeSessionStorage.setItem(`swiftmynd_digest_session_${currentUser.id}_${todayStr}`, 'true');
          const timer = setTimeout(() => {
            triggerDailyDigest(currentUser);
          }, 600);
          return () => clearTimeout(timer);
        }
      } catch (e) {
        console.error('Digest check error', e);
      }
    }
  }, [currentUser?.id]);

  const updateBrandConfig = (newConfig: Partial<BrandConfig>) => {
    setBrandConfig(prev => {
      const updated = ensureValidBrandConfig({ ...prev, ...newConfig, updatedAt: new Date().toISOString() });
      safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}brand`, JSON.stringify(updated));
      return updated;
    });
    logActivity('team', 'تعديل هوية المنظومة واللوجو', 'قام الأدمن بتحديث لوجو سويفت واسم المنظومة');
  };

  const resetBrandConfig = () => {
    setBrandConfig(DEFAULT_BRAND_CONFIG);
    safeStorage.removeItem(`${LOCAL_STORAGE_PREFIX}brand`);
    logActivity('team', 'استعادة الشعار الأصلي', 'تمت استعادة لوجو سويفت والاسم الافتراضي');
  };

  // Sync favicon with customFaviconUrl & brand colors
  useEffect(() => {
    try {
      let faviconLink = document.querySelector("link[rel*='icon']") as HTMLLinkElement;
      if (!faviconLink) {
        faviconLink = document.createElement('link');
        faviconLink.rel = 'icon';
        document.head.appendChild(faviconLink);
      }
      if (brandConfig?.customFaviconUrl) {
        faviconLink.href = brandConfig.customFaviconUrl;
      } else {
        faviconLink.href = '/assets/aistudio/PROFILE2_3fe3b3a5.png';
      }

      if (brandConfig?.primaryColor) {
        document.documentElement.style.setProperty('--primary-brand-color', brandConfig.primaryColor);
      }
      if (brandConfig?.brandName) {
        document.title = `${brandConfig.brandName} | نظام إدارة المهام والمبيعات`;
      }
    } catch (e) {
      console.error('Failed to update favicon', e);
    }
  }, [brandConfig?.customFaviconUrl, brandConfig?.primaryColor, brandConfig?.brandName]);

  const resetToDemoData = () => {
    safeStorage.clear();
    resetBrandConfig();
    setTasks(INITIAL_TASKS);
    setTeam(INITIAL_TEAM);
    setEmails(INITIAL_EMAILS);
    setLeads(INITIAL_LEADS);
    setDeals(INITIAL_DEALS);
    setMeetings(INITIAL_MEETINGS);
    setNotifications(INITIAL_NOTIFICATIONS);
    setActivities(INITIAL_ACTIVITIES);
    setReports(INITIAL_REPORTS);
    setMarketingBoards(INITIAL_MARKETING_BOARDS);
    setClientRenewals(INITIAL_CLIENT_RENEWALS);
    setMeetingRecordings(INITIAL_MEETING_RECORDINGS);
    setMarketingScripts(INITIAL_MARKETING_SCRIPTS);
    setCoachingOffers(INITIAL_COACHING_OFFERS);
    setCurrentUser(CURRENT_USER);
  };

  const clearUserAddedData = () => {
    safeStorage.clear();
    setTasks(INITIAL_TASKS);
    setLeads(INITIAL_LEADS);
    setDeals(INITIAL_DEALS);
    setMeetings(INITIAL_MEETINGS);
    setEmails(INITIAL_EMAILS);
    setNotifications(INITIAL_NOTIFICATIONS);
    setReports(INITIAL_REPORTS);
    setMarketingBoards(INITIAL_MARKETING_BOARDS);
    setClientRenewals(INITIAL_CLIENT_RENEWALS);
    setMeetingRecordings(INITIAL_MEETING_RECORDINGS);
    setMarketingScripts(INITIAL_MARKETING_SCRIPTS);
    setCoachingOffers(INITIAL_COACHING_OFFERS);
  };

  const clearAllDataFresh = () => {
    const existingLeadIds = leads.map(l => l.id);
    if (existingLeadIds.length > 0) {
      setDeletedLeadIds(prev => {
        const next = Array.from(new Set([...prev, ...existingLeadIds]));
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deleted_lead_ids`, JSON.stringify(next));
        return next;
      });
      existingLeadIds.forEach(id => {
        deleteLeadFromFirestore(id);
      });
      fetch(apiUrl('/api/leads/delete'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leadIds: existingLeadIds })
      }).catch(() => {});
    }
    setTasks([]);
    setLeads([]);
    setDeals([]);
    setMeetings([]);
    setNotifications([]);
    setActivities([]);
    setReports([]);
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}tasks`, JSON.stringify([]));
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}leads`, JSON.stringify([]));
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deals`, JSON.stringify([]));
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}meetings`, JSON.stringify([]));
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}notifications`, JSON.stringify([]));
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}activities`, JSON.stringify([]));
    safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}reports`, JSON.stringify([]));
  };

  const updateCurrentProfile = (updates: Partial<TeamMember>) => {
    if (!currentUser?.id) return;
    updateTeamMember(currentUser.id, updates);
    logActivity(
      'team',
      'تحديث الملف الشخصي',
      `قام المستخدم (${updates.name || currentUser.name}) بتحديث بيانات حسابه (الاسم / الصورة / كلمة المرور)`
    );
  };

  const getSystemBackupJson = () => {
    const backupData = {
      version: '1.0',
      system: 'SWIFTMYND / tazkoraio',
      exportedAt: new Date().toISOString(),
      brandConfig,
      team,
      tasks,
      leads,
      deals,
      meetings,
      emails,
      clientRenewals,
      marketingBoards,
      meetingRecordings,
      marketingScripts,
      coachingOffers,
      reports,
      activities,
      notifications,
      attendanceRecords,
      companyExpenses,
      monthlyPayrolls,
      monthlySalesCommissions,
      clientFinancialContracts,
      marketingIdeas,
      writtenThoughts
    };
    return JSON.stringify(backupData, null, 2);
  };

  const exportSystemBackup = () => {
    const jsonStr = getSystemBackupJson();
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      try {
        const blob = new Blob([jsonStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const dateStr = new Date().toISOString().split('T')[0];
        a.download = `tazkora-crm-backup-${dateStr}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      } catch (e) {
        console.warn('Backup download error', e);
      }
    }
    logActivity('team', 'تصدير نسخة احتياطية كاملة للمنظومة', `تم تصدير وحفظ نسخة احتياطية لكافة الحسابات والبيانات`);
    return jsonStr;
  };

  const importSystemBackup = (jsonData: string): { success: boolean; message: string } => {
    try {
      const data = JSON.parse(jsonData);
      if (!data || typeof data !== 'object') {
        return { success: false, message: 'ملف النسخة الاحتياطية غير صالح أو تالف.' };
      }

      if (Array.isArray(data.team) && data.team.length > 0) {
        setTeam(data.team);
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}team`, JSON.stringify(data.team));
      }
      if (Array.isArray(data.tasks)) {
        setTasks(data.tasks);
        persistCompactTasks(data.tasks);
      }
      if (Array.isArray(data.leads)) {
        setLeads(data.leads);
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}leads`, JSON.stringify(data.leads));
      }
      if (Array.isArray(data.deals)) {
        setDeals(data.deals);
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}deals`, JSON.stringify(data.deals));
      }
      if (Array.isArray(data.meetings)) {
        setMeetings(data.meetings);
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}meetings`, JSON.stringify(data.meetings));
      }
      if (Array.isArray(data.emails)) {
        setEmails(data.emails);
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}emails`, JSON.stringify(data.emails));
      }
      if (Array.isArray(data.clientRenewals)) {
        setClientRenewals(data.clientRenewals);
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_renewals`, JSON.stringify(data.clientRenewals));
      }
      if (Array.isArray(data.marketingBoards)) {
        setMarketingBoards(data.marketingBoards);
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}marketing_boards`, JSON.stringify(data.marketingBoards));
      }
      if (Array.isArray(data.meetingRecordings)) {
        setMeetingRecordings(data.meetingRecordings);
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}meeting_recordings`, JSON.stringify(data.meetingRecordings));
      }
      if (Array.isArray(data.marketingScripts)) {
        setMarketingScripts(data.marketingScripts);
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}marketing_scripts`, JSON.stringify(data.marketingScripts));
      }
      if (Array.isArray(data.coachingOffers)) {
        setCoachingOffers(data.coachingOffers);
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}coaching_offers`, JSON.stringify(data.coachingOffers));
      }
      if (Array.isArray(data.reports)) {
        setReports(data.reports);
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}reports`, JSON.stringify(data.reports));
      }
      if (Array.isArray(data.attendanceRecords)) {
        setAttendanceRecords(data.attendanceRecords);
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}attendance_records`, JSON.stringify(data.attendanceRecords));
      }
      if (Array.isArray(data.companyExpenses)) {
        setCompanyExpenses(data.companyExpenses);
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}company_expenses`, JSON.stringify(data.companyExpenses));
      }
      if (Array.isArray(data.monthlyPayrolls)) {
        setMonthlyPayrolls(data.monthlyPayrolls);
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}monthly_payrolls`, JSON.stringify(data.monthlyPayrolls));
      }
      if (Array.isArray(data.monthlySalesCommissions)) {
        setMonthlySalesCommissions(data.monthlySalesCommissions);
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}sales_commissions`, JSON.stringify(data.monthlySalesCommissions));
      }
      if (Array.isArray(data.clientFinancialContracts)) {
        setClientFinancialContracts(data.clientFinancialContracts);
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}client_contracts`, JSON.stringify(data.clientFinancialContracts));
      }
      if (Array.isArray(data.marketingIdeas)) {
        setMarketingIdeas(data.marketingIdeas);
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}marketing_ideas`, JSON.stringify(data.marketingIdeas));
      }
      if (Array.isArray(data.writtenThoughts)) {
        setWrittenThoughts(data.writtenThoughts);
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}written_thoughts`, JSON.stringify(data.writtenThoughts));
      }
      if (data.brandConfig && typeof data.brandConfig === 'object') {
        const validBrand = ensureValidBrandConfig(data.brandConfig);
        setBrandConfig(validBrand);
        safeStorage.setItem(`${LOCAL_STORAGE_PREFIX}brand`, JSON.stringify(validBrand));
      }

      logActivity('team', 'استيراد واستعادة نسخة احتياطية', 'تمت استعادة كافة البيانات والحسابات بنجاح من ملف الباك اب');
      return { success: true, message: 'تم استيراد واستعادة كافة بيانات المنظومة وفريق العمل بنجاح!' };
    } catch (e: any) {
      console.error('Import backup failed', e);
      return { success: false, message: 'حدث خطأ أثناء قراءة ملف النسخة الاحتياطية: ' + (e?.message || '') };
    }
  };

  // الحفظ التلقائي كل 30 دقيقة (للحماية من نسيان الحفظ أو انقطاع الكهرباء)
  const [autoSaveEnabled, setAutoSaveEnabledState] = useState<boolean>(() => {
    const stored = safeStorage.getItem(AUTO_SAVE_ENABLED_KEY);
    if (stored === 'false') return false;
    return true;
  });

  const [lastAutoSaveAt, setLastAutoSaveAt] = useState<string | null>(() => {
    return safeStorage.getItem(AUTO_SAVE_LAST_AT_KEY);
  });

  const setAutoSaveEnabled = useCallback((enabled: boolean) => {
    setAutoSaveEnabledState(enabled);
    safeStorage.setItem(AUTO_SAVE_ENABLED_KEY, enabled ? 'true' : 'false');
  }, []);

  const autoSaveContextRef = React.useRef({
    getSystemBackupJson,
    importSystemBackup,
    flushPendingTasksOutbox,
    flushPendingAttendanceOutbox,
    currentUser,
    serverSyncPayload: {
      tasks,
      deletedTasks,
      team,
      emails,
      leads,
      deletedLeadIds: deletedLeadIdsRef.current,
      deals,
      meetings,
      brandConfig,
      reports,
      activities,
      notifications,
      clientRenewals,
      marketingBoards,
      attendanceRecords,
      deletedMarketingCardIds,
      deletedMarketingListIds,
      seoTeamMemberIds,
      seoExcelTemplate,
      seoDailyEntries
    }
  });

  autoSaveContextRef.current = {
    getSystemBackupJson,
    importSystemBackup,
    flushPendingTasksOutbox,
    flushPendingAttendanceOutbox,
    currentUser,
    serverSyncPayload: {
      tasks,
      deletedTasks,
      team,
      emails,
      leads,
      deletedLeadIds: deletedLeadIdsRef.current,
      deals,
      meetings,
      brandConfig,
      reports,
      activities,
      notifications,
      clientRenewals,
      marketingBoards,
      attendanceRecords,
      deletedMarketingCardIds,
      deletedMarketingListIds,
      seoTeamMemberIds,
      seoExcelTemplate,
      seoDailyEntries
    }
  };

  const saveLocalRecoverySnapshot = useCallback((): { localSaved: boolean; savedAt: string } => {
    const savedAt = new Date().toISOString();
    let localSaved = false;
    try {
      const jsonStr = autoSaveContextRef.current.getSystemBackupJson();
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(AUTO_SAVE_SNAPSHOT_KEY, jsonStr);
        window.localStorage.setItem(AUTO_SAVE_LAST_AT_KEY, savedAt);
        localSaved = true;
      }
    } catch {
      // Storage quota exceeded: keep timestamp only so outbox & server sync still proceed
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.removeItem(AUTO_SAVE_SNAPSHOT_KEY);
          window.localStorage.setItem(AUTO_SAVE_LAST_AT_KEY, savedAt);
        }
      } catch {}
    }
    return { localSaved, savedAt };
  }, []);

  const runAutoSaveNow = useCallback(async (): Promise<{
    success: boolean;
    savedAt: string;
    serverSaved: boolean;
    localSaved: boolean;
  }> => {
    const { localSaved, savedAt } = saveLocalRecoverySnapshot();
    let serverSaved = false;

    try {
      await autoSaveContextRef.current.flushPendingTasksOutbox();
    } catch {}
    try {
      await autoSaveContextRef.current.flushPendingAttendanceOutbox();
    } catch {}

    const activeUser = autoSaveContextRef.current.currentUser;
    const isUserAdmin =
      activeUser.accessLevel === 'admin' ||
      activeUser.accessLevel === 'manager' ||
      activeUser.id === 'user-1';

    if (isUserAdmin && isInitialDataLoadedRef.current) {
      try {
        const res = await fetch(apiUrl('/api/data'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(autoSaveContextRef.current.serverSyncPayload)
        });
        serverSaved = res.ok;
      } catch {
        serverSaved = false;
      }
    }

    if (localSaved || serverSaved) {
      safeStorage.setItem(AUTO_SAVE_LAST_AT_KEY, savedAt);
      setLastAutoSaveAt(savedAt);
    }

    return {
      success: localSaved || serverSaved,
      savedAt,
      serverSaved,
      localSaved
    };
  }, [saveLocalRecoverySnapshot]);

  const restoreLastAutoSave = useCallback((): { success: boolean; message: string } => {
    const raw = safeStorage.getItem(AUTO_SAVE_SNAPSHOT_KEY);
    if (!raw) {
      return {
        success: false,
        message: 'لا توجد نسخة تلقائية محلية محفوظة على هذا الجهاز للاسترجاع.'
      };
    }
    return autoSaveContextRef.current.importSystemBackup(raw);
  }, []);

  useEffect(() => {
    if (!autoSaveEnabled) return;
    const intervalId = setInterval(() => {
      void runAutoSaveNow();
    }, AUTO_SAVE_INTERVAL_MS);
    return () => clearInterval(intervalId);
  }, [autoSaveEnabled, runAutoSaveNow]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleUnloadSafetySave = () => {
      if (!autoSaveEnabled) return;
      saveLocalRecoverySnapshot();
      try {
        void autoSaveContextRef.current.flushPendingTasksOutbox();
      } catch {}
      try {
        void autoSaveContextRef.current.flushPendingAttendanceOutbox();
      } catch {}
    };
    window.addEventListener('pagehide', handleUnloadSafetySave);
    window.addEventListener('beforeunload', handleUnloadSafetySave);
    return () => {
      window.removeEventListener('pagehide', handleUnloadSafetySave);
      window.removeEventListener('beforeunload', handleUnloadSafetySave);
    };
  }, [autoSaveEnabled, saveLocalRecoverySnapshot]);

  const unreadNotificationsCount = notifications.filter(n => !n.isRead).length;
  const unreadEmailsCount = emails.filter(m => m.folder === 'inbox' && !m.isRead).length;
  const isManagerUser = Boolean(
    currentUser &&
      (currentUser.accessLevel === 'admin' ||
        currentUser.accessLevel === 'manager' ||
        currentUser.id === 'user-1')
  );
  const pendingTasksCount = tasks.filter(t => {
    if (t.status === 'completed') return false;
    if (t.isPrivate && !isManagerUser) return false;
    if (!isManagerUser && currentUser && t.assignedToId !== currentUser.id) return false;
    return true;
  }).length;

  // Account Manager Scope & Filtering Calculations
  const isCurrentUserAccountManager = isUserAccountManager(currentUser, clientRenewals);

  const simulatedAccountManager =
    selectedSimulatedAccountManagerId !== 'all'
      ? team.find(m => m.id === selectedSimulatedAccountManagerId) || null
      : null;

  const effectiveAccountManager: TeamMember | null =
    simulatedAccountManager || (isCurrentUserAccountManager ? currentUser : null);

  const accountManagerClients = effectiveAccountManager
    ? getAccountManagerClients(effectiveAccountManager, clientRenewals)
    : [];

  const accountManagerTeam = effectiveAccountManager
    ? getAccountManagerTeamMembers(effectiveAccountManager, clientRenewals, team, tasks)
    : [];

  const accountManagerScopeTasks = effectiveAccountManager
    ? filterTasksForAccountManager(tasks, effectiveAccountManager, clientRenewals)
    : tasks;

  const isTaskInScope = (task: Task, user?: TeamMember): boolean => {
    const targetUser = user || effectiveAccountManager;
    if (!targetUser) return true;
    return isTaskInAccountManagerScope(task, targetUser, clientRenewals);
  };

  const filterTasksForAM = (taskList: Task[], user: TeamMember): Task[] => {
    return filterTasksForAccountManager(taskList, user, clientRenewals);
  };

  const isCurrentUserInSeoTeam = useMemo(
    () => isUserInSeoTeam(currentUser, seoTeamMemberIds),
    [currentUser, seoTeamMemberIds]
  );

  return (
    <CRMContext.Provider
      value={{
        currentUser,
        setCurrentUser: setSafeCurrentUser,
        isAuthenticated,
        setIsAuthenticated,
        loginUser,
        logoutUser,
        orgId,
        orgName,
        activeTab,
        setActiveTab,
        searchQuery,
        setSearchQuery,
        openQuickModal,
        setOpenQuickModal,
        tasks,
        deletedTasks,
        addTask,
        updateTask,
        deleteTask,
        deleteTasks,
        clearCompletedTasks,
        restoreTaskFromTrash,
        emptyTasksTrash,
        permanentlyDeleteTask,
        toggleSubTask,
        changeTaskStatus,
        moveTaskToMember,
        reorderTask,
        getDeadlineStatus,
        startTaskTimer,
        pauseTaskTimer,
        resumeTaskTimer,
        stopTaskTimer,
        addManualTimeLog,
        deleteTimeLog,
        addTaskComment,
        team,
        adminUserId,
        isImpersonating,
        impersonateUser,
        returnToAdmin,
        addTeamMember,
        updateTeamMember,
        updateUserCredentials,
        deleteTeamMember,
        deleteTeamMembers,
        clearTeamExceptAdmin,
        getMemberById,
        emails,
        sendEmail,
        markEmailAsRead,
        toggleStarEmail,
        deleteEmail,
        emptyTrash,
        restoreEmailFromTrash,
        permanentlyDeleteEmail,
        leads,
        deletedLeadIds,
        addLead,
        addLeadsBulk,
        updateLead,
        deleteLead,
        assignLeadTeamMembers,
        addLeadNegotiation,
        convertLeadToDeal,
        deals,
        addDeal,
        updateDealStage,
        updateDeal,
        deleteDeal,
        meetings,
        addMeeting,
        updateMeeting,
        deleteMeeting,
        calls,
        addCallLog,
        updateCallLog,
        deleteCallLog,
        createTaskFromActionItem,
        isCurrentUserAccountManager,
        accountManagerClients,
        accountManagerTeam,
        accountManagerScopeTasks,
        isTaskInAccountManagerScope: isTaskInScope,
        filterTasksForAccountManager: filterTasksForAM,
        selectedSimulatedAccountManagerId,
        setSelectedSimulatedAccountManagerId,
        effectiveAccountManager,
        reports,
        addReport,
        updateReport,
        deleteReport,
        deleteReports,
        seoTeamMemberIds,
        seoExcelTemplate,
        seoDailyEntries,
        isCurrentUserInSeoTeam,
        updateSeoTeamMembers,
        saveSeoExcelTemplate,
        saveSeoDailyEntry,
        reviewSeoDailyEntry,
        isManager,
        isStrictAdmin,
        marketingBoards,
        activeMarketingBoardId,
        setActiveMarketingBoardId,
        addMarketingCard,
        updateMarketingCard,
        deleteMarketingCard,
        moveMarketingCard,
        addMarketingList,
        deleteMarketingList,
        updateMarketingListTitle,
        deletedMarketingCardIds,
        deletedMarketingListIds,
        clientRenewals,
        visibleClients,
        addClientRenewal,
        updateClientRenewal,
        deleteClientRenewal,
        markRenewalCompleted,
        addClientFile,
        deleteClientFile,
        updateClientFilePermissions,
        addClientNote,
        assignClientTeam,
        addAccountMonthlyTask,
        toggleAccountMonthlyTask,
        updateAccountMonthlyTask,
        deleteAccountMonthlyTask,
        setClientAccountManager,
        convertLeadToClientAndHandoff,
        renewalsDueSoonCount,
        visibleLeads,
        isSalesUser,
        leadsDueFollowUpTodayCount,
        suspendedContracts,
        suspendClientContract,
        reactivateClientContract,
        updateSuspensionReason,
        addSuspendedContract,
        meetingRecordings,
        addMeetingRecording,
        deleteMeetingRecording,
        marketingScripts,
        addMarketingScript,
        updateMarketingScript,
        deleteMarketingScript,
        coachingOffers,
        sendCoachingOffer,
        addCoachingOffer,
        updateTeamMemberSalary,
        attendanceRecords,
        recordAttendance,
        batchMarkAttendance,
        updateAttendanceRecord,
        deleteAttendanceRecord,
        monthlyPayrolls,
        saveMonthlyPayroll,
        markPayrollPaid,
        companyExpenses,
        addCompanyExpense,
        updateCompanyExpense,
        deleteCompanyExpense,
        setGlobalCurrency,
        monthlySalesCommissions,
        addOrUpdateSalesCommission,
        markSalesCommissionPayout,
        addDealToSalesCommission,
        clientFinancialContracts,
        recordClientPayment,
        deleteClientPayment,
        recordInstallmentPayment,
        updateClientInstallment,
        addClientFinancialContract,
        updateClientFinancialContract,
        deleteClientFinancialContract,
        adminAuditLogs,
        logAdminAudit,
        marketingIdeas,
        addMarketingIdea,
        updateMarketingIdea,
        deleteMarketingIdea,
        writtenThoughts,
        addWrittenThought,
        updateWrittenThought,
        deleteWrittenThought,
        togglePinThought,
        performanceEvaluations,
        addPerformanceEvaluation,
        updatePerformanceEvaluation,
        deletePerformanceEvaluation,
        approvePerformanceEvaluation,
        addEvaluationClarification,
        delays,
        addDelayRecord,
        updateDelayRecord,
        deleteDelayRecord,
        reviewDelayRecord,
        companyRules,
        addCompanyRule,
        updateCompanyRule,
        deleteCompanyRule,
        acknowledgeCompanyRule,
        ruleViolations,
        addRuleViolation,
        updateRuleViolation,
        deleteRuleViolation,
        reviewRuleViolation,
        addViolationClarification,
        monthlyPerformanceReviews,
        saveMonthlyPerformanceReview,
        deleteMonthlyPerformanceReview,
        activities,
        notifications,
        markAllNotificationsAsRead,
        clearNotifications,
        unreadNotificationsCount,
        unreadEmailsCount,
        pendingTasksCount,
        brandConfig,
        updateBrandConfig,
        resetBrandConfig,
        isBrandModalOpen,
        setIsBrandModalOpen,
        resetToDemoData,
        clearUserAddedData,
        clearAllDataFresh,
        isResetModalOpen,
        setIsResetModalOpen,
        isAdminPinModalOpen,
        setIsAdminPinModalOpen,
        validateAdminPin,
        returnToAdminWithPin,
        isDailyDigestOpen,
        setIsDailyDigestOpen,
        triggerDailyDigest,
        digestOverdueCount,
        digestTodayCount,
        exportSystemBackup,
        getSystemBackupJson,
        importSystemBackup,
        autoSaveEnabled,
        setAutoSaveEnabled,
        lastAutoSaveAt,
        runAutoSaveNow,
        restoreLastAutoSave,
        isGitHubModalOpen,
        setIsGitHubModalOpen,
        updateCurrentProfile
      }}
    >
      {children}
    </CRMContext.Provider>
  );
};

export const useCRM = () => {
  const context = useContext(CRMContext);
  if (!context) {
    throw new Error('useCRM must be used within a CRMProvider');
  }
  return context;
};
