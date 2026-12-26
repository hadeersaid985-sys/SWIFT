export type TaskPriority = 'urgent' | 'high' | 'medium' | 'low';
export type TaskStatus = 'todo' | 'in_progress' | 'review' | 'completed';

export interface SubTask {
  id: string;
  title: string;
  completed: boolean;
}

export interface TimeLogEntry {
  id: string;
  memberId: string;
  memberName: string;
  memberAvatar?: string;
  startDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endDate: string; // YYYY-MM-DD
  endTime: string; // HH:mm
  durationMinutes: number; // المدة بالدقائق
  note?: string;
  createdAt: string;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  assignedToId: string;
  priority: TaskPriority;
  status: TaskStatus;
  startDate?: string; // تاريخ بدء العمل (من يوم)
  dueDate: string; // تاريخ التسليم النهائي (إلى يوم)
  dueTime?: string; // وقت التسليم
  category: 'مبيعات' | 'تقني' | 'تسويق' | 'دعم' | 'إداري';
  estimatedHours?: number; // الساعات التقديرية
  totalLoggedMinutes?: number; // إجمالي الدقائق المسجلة
  isTimerRunning?: boolean; // هل المؤقت يعمل حالياً
  isTimerPaused?: boolean; // هل المؤقت متوقف مؤقتاً (Pause)
  timerStartedAt?: number; // timestamp بدء المؤقت
  timerLastResumedAt?: number; // timestamp آخر مرة استؤنف فيها المؤقت
  timerAccumulatedMs?: number; // إجمالي الميلي ثانية الفعلية المتراكمة بدون فترات التوقف
  timeLogs: TimeLogEntry[]; // سجل فترات عمل التيم (من يوم كذا لكذا)
  relatedTo?: {
    type: 'deal' | 'lead' | 'client';
    id: string;
    name: string;
  };
  subtasks: SubTask[];
  mentionedUserIds?: string[]; // أعضاء الفريق المعنيين بالمنشن في المهمة وعنوانها
  comments?: TaskComment[]; // تعليقات ومنشنات الفريق على المهمة
  isPrivate?: boolean; // مهمة سرية خاصة بالمدير فقط - لا تظهر لأي موظف في التيم
  createdAt: string;
  updatedAt?: string;
  completedAt?: string;
  explicitStatusRevert?: boolean; // علامة صريحة عندما يقوم المستخدم بإلغاء إنجاز المهمة عمداً لمنع التراجع التلقائي

  // نظام متابعة جودة التنفيذ والتسليم
  actualCompletionDate?: string; // تاريخ التسليم الفعلي
  actualCompletionTime?: string; // وقت التسليم الفعلي
  qualityRating?: 'excellent' | 'very_good' | 'good' | 'needs_work' | 'unacceptable'; // مستوى جودة التنفيذ
  reviewOutcome?: 'approved' | 'revisions_requested' | 'under_review' | 'pending'; // نتيجة مراجعة التاسك
  revisionsCount?: number; // عدد مرات طلب التعديلات
  delayReason?: string; // سبب التأخير أو إعادة العمل
  delayResponsibleParty?: 'employee' | 'client_approval' | 'management' | 'external_info' | 'technical'; // هل التأخير بسبب الموظف أم عوامل خارجية؟
  evaluationsLinkedCount?: number; // عدد الملاحظات والتقييمات المرتبطة بهذه التاسك
  // ربط الأكونت مانجر والتواصل والاجتماعات
  createdById?: string; // من قام بإنشاء أو تكليف المهمة
  createdByName?: string;
  accountManagerId?: string; // معرف الأكونت مانجر التابع له هذا الشغل
  accountManagerName?: string; // اسم الأكونت مانجر
  meetingId?: string; // معرف الاجتماع المرتبطة به المهمة
  meetingTitle?: string;
  callId?: string; // معرف المكالمة المرتبطة بها المهمة
  clientRenewalId?: string;
  clientName?: string;
  company?: string;
}

export interface TaskComment {
  id: string;
  taskId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  content: string;
  createdAt: string;
  mentionedUserIds: string[]; // منشن أعضاء الفريق المعنيين
}

export type AccessLevel = 'admin' | 'manager' | 'member' | 'viewer';

export interface SocialAccounts {
  linkedin?: string;
  slack?: string;
  github?: string;
  whatsapp?: string;
}

export interface TeamMember {
  id: string;
  name: string;
  employeeCode: string; // كود الموظف التعريفي e.g. SM-001
  role: string;
  department: 'المبيعات' | 'التطوير والتقنية' | 'التسويق' | 'خدمة العملاء' | 'الإدارة المالية' | 'الموارد البشرية';
  email: string; // البريد الرسمي
  secondaryEmail?: string; // بريد بديل
  phone: string; // رقم الهاتف
  whatsappNumber?: string; // رقم الواتساب
  username: string; // يوزر الدخول للنظام
  password: string; // باسورد الدخول
  accessLevel: AccessLevel; // مستوى الصلاحيات والاكسيس
  allowedTabs?: string[]; // الأقسام المسموح له بالوصول إليها
  isAccountActive: boolean; // حالة تفعيل الحساب
  avatar: string;
  status: 'online' | 'busy' | 'away' | 'offline';
  joinedDate: string; // تاريخ البداية في الشركة
  salary?: number; // المرتب الشهري الأساسي
  salaryCurrency?: string; // العملة e.g. "ر.س" | "ج.م" | "$"
  allowances?: number; // بدلات ومكافآت
  contractType?: 'دوام كامل' | 'دوام جزئي' | 'عقد فريلانس' | 'استشاري' | 'عقد استشاري';
  workingHours?: string; // ساعات العمل
  bankIban?: string; // الحساب البنكي
  bio?: string;
  socialAccounts?: SocialAccounts; // اكونتات التواصل والعمل
  isAccountManager?: boolean; // هل العضو مدير حسابات (Account Manager)
  managedTeamMemberIds?: string[]; // أعضاء الفريق المكلفين بالعمل مع هذا الأكونت مانجر
  isSales?: boolean; // هل العضو حساب مبيعات (Sales Rep) مخصص للعملاء المحتملين
}

export interface EmailAttachment {
  name: string;
  size: string;
  type: string;
}

export interface EmailMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderEmail: string;
  senderAvatar?: string;
  recipientEmails: string[];
  recipientNames: string[];
  subject: string;
  body: string;
  date: string;
  time: string;
  folder: 'inbox' | 'sent' | 'drafts' | 'trash';
  isRead: boolean;
  isStarred: boolean;
  attachments?: EmailAttachment[];
  tag?: 'عاجل' | 'عملاء' | 'داخلي' | 'تقارير';
}

export interface LeadNegotiationEntry {
  id: string;
  date: string;
  type: string; // 'مكالمة هاتفية' | 'محادثة واتساب' | 'اجتماع زوم' | 'جلسة تفاوض' | 'عرض سعر' | 'أخرى'
  summary: string;
  offeredPrice?: number;
  finalPrice?: number;
  currency?: string;
  outcome?: string; // 'موافقة مبدئية' | 'طلب تخفيض' | 'متردد' | 'تم الاتفاق' | 'مرفوض'
  authorName?: string;
  authorId?: string;
  createdAt?: string;
}

export interface Lead {
  id: string;
  name: string;
  company: string;
  title: string;
  email: string;
  phone: string;
  status: 'جديد' | 'تم التواصل' | 'مهتم' | 'مؤهل' | 'غير مؤهل' | 'صفقة ناجحة (Won)';
  source: string;
  customSource?: string; // مصدر آخر مخصص تم إدخاله
  leadScore: number;
  assignedToId: string;
  assignedTeamMemberIds?: string[]; // موظفو المبيعات المصرح لهم برؤية ومتابعة هذا العميل
  mentionedUserIds?: string[]; // أعضاء الفريق الذين تم عمل منشن لهم في هذا العميل
  leadType?: 'admin' | 'sales'; // نوع العميل: خاص بالأدمن أو خاص بالسيلز
  isSalesLead?: boolean; // هل العميل مخصص للسيلز أم للإدارة والأدمن
  createdBy?: string; // من قام بتسجيل العميل المحتمل
  creatorName?: string;
  estimatedValue: number;
  currency?: string; // e.g. "ج.م" (الجنيه المصري) أو "ر.س" أو "$"
  finalPrice?: number; // السعر النهائي المتفق عليه
  detailedDescription?: string; // وصف تفصيلي للعميل المحتمل واحتياجاته
  negotiationsHistory?: string; // ملخص المفاوضات
  negotiationEntries?: LeadNegotiationEntry[]; // سجل التفاوضات وجولاتها
  notes?: string;
  followUpDate?: string; // تاريخ متابعة العميل القادمة (YYYY-MM-DD)
  followUpTime?: string; // وقت المتابعة المحدد (HH:mm)
  followUpNotes?: string; // ملاحظات وتوجيهات متابعة العميل
  alarmSoundEnabled?: boolean; // تفعيل رنين المنبه الصوتي 3 مرات في يوم المتابعة
  sheetUrl?: string; // رابط شيت العميل أو ملف إكسيل / جوجل شيت
  sheetTitle?: string; // عنوان الشيت (e.g. "شيت بيانات ومكالمات العميل")
  folderFiles?: ClientFileDocument[]; // ملفات وشيتات مرفقة بمجلد العميل المحتمل
  createdAt: string;
  updatedAt?: string;
  lastContactedAt?: string; // تاريخ آخر تواصل مع العميل المحتمل (YYYY-MM-DD أو ISO)
  isConvertedToClient?: boolean; // هل تم تحويله ونقله لباقي التيم كعميل رسمي
  convertedClientId?: string; // معرف العميل بعد التحويل
  convertedAt?: string;
}

export type DealStage = 'مؤهل' | 'عرض سعر' | 'تفاوض' | 'مغلقة ناجحة' | 'ملغاة';

export interface Deal {
  id: string;
  title: string;
  company: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  value: number;
  currency: string;
  stage: DealStage;
  probability: number;
  expectedCloseDate: string;
  assignedToId: string;
  createdAt: string;
  notes?: string;
}

export interface MeetingActionItem {
  id: string;
  title: string;
  assignedToId: string;
  assignedToName: string;
  assigneeId?: string;
  assigneeName?: string;
  dueDate: string;
  dueTime?: string;
  taskId?: string; // معرف المهمة المرتبطة في السيستم
  createdTaskId?: string;
  isCompleted: boolean;
  notes?: string;
}

export type MeetingType = 'internal' | 'client' | 'partner';
export type MeetingLocationType = 'in_person' | 'online' | 'phone';
export type MeetingStatus = 'قادم' | 'مكتمل' | 'ملغي' | 'مؤجل' | 'scheduled' | 'completed' | 'cancelled' | 'rescheduled';

export interface Meeting {
  id: string;
  title: string;
  meetingType?: MeetingType; // نوع الاجتماع: داخلي، مع عميل، أو مع شركة شريكة
  date: string; // YYYY-MM-DD
  time: string; // وقت البداية
  startTime?: string; // HH:mm
  endTime?: string; // HH:mm
  duration: string; // مدة الاجتماع e.g. "45 دقيقة"
  locationType?: MeetingLocationType; // طريقة الاجتماع: حضوري أو أونلاين أو هاتفي
  location: 'Google Meet' | 'Zoom' | 'مقر الشركة' | 'مكالمة هاتفية' | string;
  meetingLink?: string; // رابط الاجتماع
  meetingLinkOrLocation?: string;
  locationAddress?: string; // مكان انعقاده في حال كان حضورياً
  hostId?: string; // المسؤول عن الاجتماع
  hostName?: string;
  attendees: string[]; // Member IDs من موظفي الفريق
  attendeeIds?: string[];
  clientAttendees?: string[]; // المشاركون من جهة العميل (أسماء / إيميلات)
  clientId?: string; // العميل المرتبط إن وجد
  clientRenewalId?: string;
  clientName?: string;
  companyName?: string;
  company?: string;
  agenda?: string | string[]; // جدول الأعمال والنقاط المطلوب مناقشتها
  summary?: string; // ملخص الاجتماع
  decisions?: string | string[]; // القرارات المتفق عليها
  actionItems?: MeetingActionItem[]; // المهام الناتجة عن الاجتماع والمسؤول عن كل مهمة وموعدها
  recordingUrl?: string; // رابط تسجيل الاجتماع إن وجد
  isVip?: boolean;
  notes?: string;
  status: MeetingStatus; // حالة الاجتماع: مجدول (قادم)، تم (مكتمل)، أُلغي، أو أُعيدت جدولته (مؤجل)
  reminderMinutes?: number[]; // فواصل التنبيه بالدقائق: 60 (ساعة قبل)، 30 (نصف ساعة قبل)، 15، 0 (الآن)
  alarmSoundEnabled?: boolean; // تشغيل صوت المنبه التلقائي
  createdBy?: string; // اسم منشئ الاجتماع (e.g. Amira)
  creatorId?: string; // معرف منشئ الاجتماع
  createdAt?: string;
  updatedAt?: string;
}

export type CallType = 'incoming' | 'outgoing'; // نوع المكالمة: واردة أو صادرة
export type CallOutcome =
  | 'connected' // تم التواصل بنجاح
  | 'no_answer' // لا يوجد رد / مشغول
  | 'needs_follow_up' // يحتاج متابعة إضافية
  | 'requires_followup'
  | 'deal_agreed' // تم الاتفاق والموافقة
  | 'agreed'
  | 'rescheduled' // تم تأجيل المكالمة
  | 'wrong_number' // رقم غير صحيح
  | 'cancelled'; // ملغاة

export interface CallLog {
  id: string;
  clientId?: string; // العميل المرتبط إن وجد
  clientRenewalId?: string;
  clientName: string; // العميل أو جهة الاتصال
  companyName?: string; // الشركة
  company?: string;
  contactPhone?: string; // رقم هاتف العميل
  contactPerson?: string; // الشخص المتحدث
  employeeId: string; // الموظف الذي أجرى المكالمة
  employeeName: string;
  employeeAvatar?: string;
  date: string; // تاريخ المكالمة YYYY-MM-DD
  time: string; // وقت المكالمة HH:mm
  durationMinutes: number; // مدة المكالمة بالدقائق
  type: CallType; // نوع المكالمة: واردة أو صادرة
  callType?: CallType;
  purpose: string; // الغرض من المكالمة (استفسار، متابعة عرض، تفاوض، شكوى، تجديد...)
  summary: string; // ملخص ما تم الاتفاق عليه
  outcome: CallOutcome; // النتيجة: تم التواصل، لا يوجد رد، يحتاج متابعة، تم الاتفاق
  nextFollowUpDate?: string; // موعد المتابعة القادمة YYYY-MM-DD
  nextFollowUpTime?: string; // وقت المتابعة القادمة HH:mm
  followUpNotes?: string; // ملاحظات وتوجيهات المتابعة
  resultingTaskId?: string; // التاسك الناتج عن المكالمة إن وجد
  resultingTaskTitle?: string;
  createdTaskId?: string;
  recordingUrl?: string; // رابط تسجيل المكالمة إن وجد
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ActivityItem {
  id: string;
  type: 'task' | 'deal' | 'email' | 'lead' | 'meeting' | 'team';
  title: string;
  description: string;
  timestamp: string;
  userName: string;
  userAvatar: string;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  timestamp: string;
  type: 'task_deadline' | 'email' | 'deal_won' | 'lead' | 'system' | 'task_mention' | 'renewal_alert' | 'daily_digest' | 'meeting' | 'meeting_reminder' | 'deal' | 'mention';
  isRead: boolean;
  linkTab?: string;
  taskId?: string;
  senderName?: string;
  senderAvatar?: string;
  mentionedUserId?: string;
  recipientUserId?: string;
}

export interface ReportItem {
  id: string;
  title: string;
  description: string;
  folder: string;
  lastAccessed: string;
  createdBy: string;
  isStarred?: boolean;
  fileType?: 'pdf' | 'sheet' | 'system'; // نوع التقرير: ملف PDF، شيت إكسيل/CSV، أو تقرير نظام تلقائي
  fileUrl?: string; // رابط أو ملف التقرير (Base64 أو URL)
  fileName?: string; // اسم الملف الأصلي (e.g. "تقرير_المبيعات_الشهري.pdf")
  fileSize?: string; // حجم الملف (e.g. "2.4 MB")
  sheetLink?: string; // رابط جوجل شيت المباشر (Google Sheets)
}

export interface BrandConfig {
  brandName: string; // e.g. "SWIFTMYND"
  brandSubtitle: string; // e.g. "منظومة إدارة المهام وتتبع الإنتاجية"
  brandBadge: string; // e.g. "CRM Cloud" or "سويفت"
  logoType: 'default' | 'custom_image';
  logoDisplayMode?: 'icon_and_text' | 'full_image_only'; // وضع عرض الشعار: كامل بصورة الشعار أم رمز بجانب النص
  customLogoUrl?: string; // base64 or URL
  customFaviconUrl?: string; // Favicon icon URL or base64
  customLogoHeight?: number; // ارتفاع اللوجو بالبكسل (24px - 64px)
  primaryColor?: string; // e.g. "#0284c7"
  secondaryColor?: string; // e.g. "#1e3a8a"
  accentColor?: string; // e.g. "#f59e0b"
  sidebarTheme?: 'dark' | 'midnight' | 'slate' | 'brand_tint';
  systemCurrency?: string; // e.g. "ج.م"
  adminPin?: string; // رمز أمان الأدمن لمنع دخول الموظفين (الافتراضي 8899)
  updatedAt?: string;
}

// Marketing Board & Planner (بورد ومخطط الماركيتنج لادمن)
export interface MarketingCardLabel {
  id: string;
  name: string;
  color: string;
}

export interface MarketingCard {
  id: string;
  title: string;
  description?: string;
  coverImage?: string; // Banner or image preview (like Zaher.ai in screenshot)
  linkUrl?: string; // URL link (like prepostseo.com)
  linkLabel?: string;
  labels?: MarketingCardLabel[];
  checklist?: { id: string; text: string; done: boolean }[];
  dueDate?: string; // YYYY-MM-DD
  assigneeName?: string;
  assigneeAvatar?: string;
  createdAt: string;
}

export interface MarketingList {
  id: string;
  title: string;
  cards: MarketingCard[];
}

export interface MarketingBoard {
  id: string;
  title: string;
  description?: string;
  lists: MarketingList[];
  createdAt: string;
}

// مستندات وملفات مجلد العميل (Client Folder Files & Documents)
export interface ClientFileDocument {
  id: string;
  name: string;
  category: 'عقد' | 'فاتورة' | 'بريف فني' | 'عرض سعر' | 'ملفات تصميم' | 'أخرى';
  size: string;
  type: string;
  url?: string;
  uploadedAt: string;
  uploadedBy?: string;
  // صلاحية الظهور للموظفين: معرّفات الموظفين المصرح لهم برؤية هذا الملف (فارغة أو غير محددة = متاح لجميع موظفي هذا العميل)
  allowedTeamMemberIds?: string[];
}

// ملاحظات وسجل متابعة العميل
export interface ClientDossierNote {
  id: string;
  text: string;
  authorName: string;
  date: string;
}

// شيتات جوجل المتعددة للعميل
export interface ClientGoogleSheet {
  id: string;
  title: string;
  url: string;
}

// تاسكات الشهر ومتابعة الإنجاز لكل اكونت (Account Monthly Tasks & Deliverables)
export type AccountMonthlyTaskCategory =
  | 'محتوى وبوستات'
  | 'ريلز ومونتاج'
  | 'تصميم جرافيك'
  | 'سيو ومقالات'
  | 'إعلانات ممولة'
  | 'تقارير وتحليلات'
  | 'إداري ومتابعة'
  | 'أخرى';

export interface AccountMonthlyTask {
  id: string;
  title: string;
  month: string; // e.g. "2026-10"
  assignedToId?: string; // مع مين (معرف العضو)
  assignedToName?: string; // اسم الموظف المكلف
  assignedToRole?: string; // تخصص العضو (سيو، مصمم، كاتب محتوى...)
  category: AccountMonthlyTaskCategory;
  completed: boolean;
  completedAt?: string;
  completedByName?: string;
  dueDate: string; // موعد التسليم المحدد (قبل معاد التسليم)
  deliverableCount?: string; // عدد المخرجات (مثلاً: 12 بوست، 4 ريلز، خطة الشهر)
  notes?: string;
  createdAt: string;
}

// Client Renewals Tracker (مواعيد تجديد اشتراكات العملاء والتنبيهات بـ 4 أيام)
export type RenewalStatus = 'active' | 'renewing_soon' | 'overdue' | 'renewed' | 'cancelled' | 'suspended';
export type ClientServiceCategory = 'seo' | 'social_media' | 'website';

export interface ClientRenewal {
  id: string;
  clientName: string;
  company: string;
  projectDescription?: string; // وصف المشروع ومتطلبات العمل والملفات
  phone: string;
  whatsappNumber: string;
  email?: string;
  websiteUrl?: string; // رابط موقع العميل / الويب سايت
  logoUrl?: string; // شعار أو لوجو العميل (Base64 أو رابط صورة)
  serviceName: string; // e.g. "استضافة وسيرفرات 2 دومين", "باقة سيو وذكاء اصطناعي GEO", "نظام CRM وسيلز"
  clientCategories?: ClientServiceCategory[]; // تصنيف العميل: عملاء سيو / عملاء سوشال ميديا / عملاء مواقع
  planCycle: 'شهري' | 'ربع سنوي' | 'نصف سنوي' | 'سنوي';
  amount: number;
  currency: string; // e.g. "ر.س", "د.ك", "$"
  renewalDate: string; // YYYY-MM-DD
  startDate?: string; // تاريخ بدء التعاقد / تاريخ البداية
  monthlyDeliveryDate?: string; // موعد التسليم الشهري المحدد
  status: RenewalStatus;
  firstSubscribedAt?: string; // تاريخ وساعة أول اشتراك (e.g. "2024-01-10 14:00")
  totalRenewalsCount?: number; // عدد مرات التجديد
  lastPaymentDate?: string;
  notes?: string;
  managedBy?: string; // اسم مدير الحساب
  accountManagerId?: string; // معرف الأكونت مانجر
  accountManagerName?: string; // اسم الأكونت مانجر المسند له الحساب
  monthlyTasks?: AccountMonthlyTask[]; // قائمة تاسكات الشهر المضافة للحساب (Checklist)
  // تفاصيل إيقاف العقد (السبب والتاريخ والتصنيف)
  suspensionReason?: string; // سبب إيقاف العقد والاشتراك (السبب يكون مسجل ومحفوظ)
  suspendedAt?: string; // تاريخ إيقاف العقد
  suspensionCategory?: 'financial' | 'client_request' | 'technical' | 'restructuring' | 'project_done' | 'other';
  suspensionNotes?: string; // تفاصيل إضافية وملاحظات المتابعة لسبب الإيقاف
  expectedResumeDate?: string; // تاريخ العودة المتوقع
  suspendedBy?: string; // الشخص الذي قام بالإيقاف
  sheetUrl?: string; // رابط شيت جوجل (Google Sheet) لسهولة وصول التيم للملف والبيانات
  sheetTitle?: string; // عنوان الشيت مثلاً "شيت متابعة الحملات والعميل"
  googleSheets?: ClientGoogleSheet[]; // شيتات جوجل المتعددة للعميل (+ إضافة أكثر من شيت)
  driveFolderUrl?: string; // رابط مجلد جوجل درايف للعميل
  contractNumber?: string; // رقم العقد
  clientDocuments?: { id: string; name: string; type: string; url: string; date: string }[];
  createdAt: string;
  swiftRequests?: string[]; // طلبات سويفت الخاصة بالحساب
  renewalHistory?: {
    id: string;
    date: string;
    cycle: string;
    amount: number;
    receiptNumber: string;
    note: string;
  }[];
  // NEW: فريق العمل المصرح لهم برؤية ومتابعة العميل (وكله بيظهر للادمن)
  assignedTeamMemberIds?: string[];
  // NEW: منشن فريق العمل لمتابعة العميل وملفاته
  mentionedTeamMemberIds?: string[];
  // NEW: مجلد الملفات والمستندات الخاص بالعميل
  folderFiles?: ClientFileDocument[];
  // NEW: سجل الملاحظات والتعاملات
  clientNotes?: ClientDossierNote[];
  // NEW: مرحلة التهيئة والتسليم من السيلز للتيم
  onboardingStage?: 'استلام من السيلز' | 'قيد التهيئة والتنفيذ' | 'تسليم ومتابعة مستمرة' | 'مكتمل بنجاح';
  leadSourceId?: string;
  createdBy?: string;
  creatorName?: string;
  portalShareToken?: string; // رمز مشاركة فريد لبوابة متابعة العميل (عرض فقط بدون تسجيل دخول)
  portalEnabled?: boolean; // تفعيل أو إيقاف رابط بوابة متابعة العميل
  packageType?: string; // نوع الباقة المختارة لتوليد التاسكات الشهرية
  salesOwnerId?: string; // مسؤول المبيعات الذي أغلق الصفقة لحساب العمولة
  // أرشفة الدومين والاستضافة (تنبيه قبل الانتهاء بـ 15 يوم)
  domainName?: string;
  domainExpiryDate?: string; // YYYY-MM-DD
  hostingProvider?: string;
  hostingExpiryDate?: string; // YYYY-MM-DD
  contractPdfUrl?: string;
  contractPdfName?: string;
  // علامات إدارية غير مالية (لا تُظهر أي مبالغ لباقي الفريق)
  serviceHoldWarning?: boolean;
  freezeNewTasks?: boolean;
}

// تسجيلات ميتنج العملاء المهمين (VIP Google Meet Recordings)
export interface MeetingRecording {
  id: string;
  meetingTitle: string;
  clientName: string;
  company: string;
  isVipClient: boolean;
  date: string;
  time: string;
  duration: string;
  googleMeetLink: string;
  recordingUrl: string; // لينك التسجيل المباشر
  keyTakeaways: string[];
  actionItems: string[];
  hostName: string;
  tags: string[];
  notes?: string;
  createdAt: string;
}

// اسكربتات الفيديو وبنك أفكار الماركيتنج (Marketing Video Scripts & Ideas Bank)
export interface MarketingVideoScript {
  id: string;
  title: string;
  platform: 'TikTok' | 'Instagram Reels' | 'YouTube Shorts' | 'LinkedIn' | 'Facebook';
  productCategory: 'ظاهرلي جيو (GEO)' | 'ظاهرلي سوشيال ميديا' | 'سويفت سيلز' | 'كوتشنج واستشارات' | 'سيستم الشركات';
  hook: string; // أول 3 ثواني (الخطاف لجذب المشاهد)
  problem: string; // المشكلة التي يواجهها العميل
  solution: string; // الحل والقيمة التنافسية
  callToAction: string; // الدعوة لاتخاذ إجراء (CTA)
  status: 'فكرة' | 'جاهز للتصوير' | 'تم التصوير' | 'في المونتاج' | 'تم النشر';
  targetDuration: string; // e.g. "45 ثانية"
  visualNotes?: string; // إرشادات التصوير واللقطات
  tags: string[];
  createdAt: string;
}

// عروض وتنبيهات الكوتشن للعملاء
export interface CoachingAlertOffer {
  id: string;
  title: string;
  type: 'coaching_session' | 'renewal_discount' | 'bundle_offer' | 'feature_announcement';
  targetClients: string; // e.g. "عملاء باقة الجيو", "جميع عملاء التجديد"
  messageTemplate: string;
  discountPercent?: number;
  validUntil: string;
  isSent: boolean;
  createdAt: string;
}

// مركز نقل الـ 2 سيستم للهوست والـ 2 دومين وتحميل الملفات
export interface SystemMigrationConfig {
  id: string;
  systemName: 'ظاهرلي جيو' | 'ظاهرلي سوشيال ميديا' | 'سويفت مايند CRM';
  domain: string;
  subdomain?: string;
  status: 'ready' | 'transferring' | 'active' | 'dns_pending';
  fileCount: number;
  totalSizeMb: number;
  techStack: string;
  serverPort: number;
  dbName: string;
  lastBackupDate: string;
  nginxConfigSample: string;
  envConfigSample: string;
}

// Attendance & Absence Tracker (نظام الحضور والغياب والتأخيرات)
export type AttendanceStatus = 'present' | 'late' | 'absent' | 'leave';

export interface AttendanceRecord {
  id: string;
  memberId: string;
  memberName: string;
  employeeCode?: string;
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  checkInTime?: string; // e.g. "09:00"
  checkOutTime?: string; // e.g. "17:00"
  lateMinutes?: number; // e.g. 45
  isExcused?: boolean; // معفي من الخصم
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

// Monthly Payroll & Net Salaries Sheet (كشف مسير الرواتب وصافي المستحقات)
export interface MonthlyPayrollRecord {
  id: string;
  memberId: string;
  memberName: string;
  month: string; // YYYY-MM
  baseSalary: number;
  salaryCurrency: string;
  allowances: number;
  bonus: number;
  attendedDays: number;
  absentDays: number;
  lateMinutes: number;
  absenceDeduction: number;
  delayDeduction: number;
  otherDeductions: number;
  totalDeductions: number;
  netPayable: number;
  paymentStatus: 'pending' | 'paid';
  paidAt?: string;
  paymentMethod?: string;
  notes?: string;
}

// Company Operating Expense for Profit calculation (المصروفات التشغيلية لحساب صافي الأرباح)
export interface CompanyExpense {
  id: string;
  title: string;
  amount: number;
  currency: string;
  category: 'تسويق وإعلانات' | 'سيرفرات وأدوات تقنية' | 'إيجار ومقر' | 'استشارات وقانونية' | 'أخرى';
  date: string;
  notes?: string;
  expenseScope?: 'general' | 'client';
  clientId?: string;
  clientName?: string;
}
// Team Chat & Direct Messaging (دردشة وتواصل فريق العمل)
export interface ChatAttachment {
  id: string;
  name: string;
  size: string;
  type: 'image' | 'file' | 'audio';
  url: string;
  mimeType?: string;
  fileSizeBytes?: number;
  durationSec?: number;
  storage?: 'inline' | 'server';
}

export interface ChatReaction {
  emoji: string;
  count: number;
  userIds: string[];
}

export interface ChatMessage {
  id: string;
  channelId?: string; // e.g. 'general', 'sales', 'tech', 'announcements', or custom group/self id
  recipientId?: string; // 1-on-1 DM recipient user ID (equals senderId for default 'Me' self-chat)
  senderId: string;
  senderName: string;
  senderAvatar: string;
  senderRole?: string;
  senderDepartment?: string;
  text: string;
  timestamp: string; // ISO string
  attachments?: ChatAttachment[];
  reactions?: ChatReaction[];
  replyTo?: {
    id: string;
    senderName: string;
    text: string;
  };
  isPinned?: boolean;
  isSelfChat?: boolean; // Strictly private personal note message (never visible to others or admin audit)
  isSystem?: boolean; // System notice inside group (e.g. group created, member added)
  readBy?: string[]; // user IDs
  readByDetails?: Record<string, string>; // userId -> ISO read timestamp
  mentionedUserIds?: string[]; // user IDs mentioned in message
  status?: 'sent' | 'delivered' | 'read';
  readAt?: string; // ISO string when first read by recipient
  isEdited?: boolean;
  editedAt?: string; // ISO string when message text was last edited
  updatedAt?: string; // ISO string for cross-device merge ordering
}

export interface ChatChannel {
  id: string;
  name: string;
  description: string;
  icon?: string;
  color?: string;
  isPrivate?: boolean;
  isGroup?: boolean; // Custom multi-member team group (like WhatsApp groups)
  isSelfChat?: boolean; // Custom private self-note chat belonging strictly to ownerId
  ownerId?: string;
  memberIds?: string[]; // Team member IDs allowed inside this group
  adminIds?: string[]; // Group admins who can edit/add/remove members
  department?: string;
  createdAt: string;
  updatedAt?: string;
  createdById?: string;
}

// ==================== عمولات فريق المبيعات لكل شهر منفصل ====================
export interface SalesCommissionDeal {
  id: string;
  dealId?: string;
  clientName: string;
  dealValue: number;
  currency: string;
  closedDate: string; // YYYY-MM-DD
  commissionRate: number; // e.g. 5 (%)
  commissionAmount: number; // e.g. 1500
  notes?: string;
}

export interface MonthlySalesCommissionRecord {
  id: string;
  month: string; // YYYY-MM e.g. "2026-10"
  memberId: string;
  memberName: string;
  memberAvatar?: string;
  monthlyTarget: number; // التارجت الشهري
  achievedSales: number; // المبيعات المحققة الفعلية
  achievementRate: number; // نسبة التحقيق %
  dealsCount: number; // عدد الصفقات المغلقة
  baseCommissionRate: number; // نسبة العمولة الأساسية %
  baseCommissionAmount: number; // قيمة العمولة الأساسية
  targetBonusAmount: number; // بونص تحقيق أو تخطي التارجت
  customAdjustmentAmount: number; // مكافآت أو تسويات إضافية (+/-)
  totalCommission: number; // إجمالي العمولة المستحقة
  currency: string;
  payoutStatus: 'draft' | 'approved' | 'paid'; // مسودة / معتمد / تم الصرف
  payoutDate?: string;
  paymentMethod?: string;
  notes?: string;
  deals: SalesCommissionDeal[];
  updatedAt: string;
}

// ==================== سيستم العقود والمدفوعات وباقي دفع العملاء ====================
export interface ClientInstallmentItem {
  id: string;
  installmentNumber: number; // رقم القسط (1, 2, 3...)
  label: string; // مثال: "الدفعة المقدمة" أو "القسط 2"
  amount: number;
  dueDate: string; // تاريخ الاستحقاق المتوقع YYYY-MM-DD
  status: 'paid' | 'pending' | 'overdue';
  paidDate?: string; // تاريخ الدفع الفعلي YYYY-MM-DD
  paidAmount?: number; // المبلغ المسدد فعلياً لهذا القسط
  paymentMethod?: ClientPaymentEntry['paymentMethod'];
  referenceNumber?: string;
  note?: string;
  paymentEntryId?: string;
}

export interface ClientPaymentEntry {
  id: string;
  clientContractId: string;
  clientName: string;
  amount: number;
  currency: string;
  paymentDate: string; // YYYY-MM-DD
  paymentMethod: 'تحويل بنكي' | 'فودافون كاش' | 'كاش نقدياً' | 'فيزا / بطاقة' | 'شيك بنكي' | 'أخرى';
  referenceNumber?: string; // رقم الحوالة / الإيصال
  receiptUrl?: string;
  note?: string;
  receivedBy?: string;
  installmentId?: string; // ربط الدفعة بقسط محدد
  installmentNumber?: number;
  createdAt: string;
}

export interface ClientFinancialContract {
  id: string;
  clientId: string;
  clientName: string;
  companyName: string;
  serviceTitle: string; // اسم الخدمة أو الباقة
  contractTotalValue: number; // إجمالي قيمة التعاقد
  currency: string;
  totalPaidAmount: number; // إجمالي المبالغ المدفوعة حتى الآن
  remainingBalance: number; // المتبقي على العميل (contractTotalValue - totalPaidAmount)
  contractStartDate: string; // تاريخ بدء العقد
  contractEndDate?: string; // تاريخ نهاية العقد
  nextPaymentDueDate?: string; // موعد استحقاق الدفعة القادمة
  paymentPlan: 'دفعة واحدة' | 'دفعتين' | 'أقساط شهرية' | 'اشتراك ربع سنوي' | 'أخرى';
  installmentCount?: number; // عدد الأقساط المتفق عليها
  installments?: ClientInstallmentItem[]; // جدول الأقساط وتواريخ سداد كل قسط
  paymentStatus: 'خالص بالكامل' | 'متبقي مبالغ' | 'متأخر في السداد';
  phone?: string;
  whatsappNumber?: string;
  notes?: string;
  salesOwnerId?: string; // مسؤول المبيعات لحساب العمولة على المحصّل الفعلي
  salesOwnerName?: string;
  commissionRatePercent?: number; // نسبة عمولة السيلز % (تحسب على المدفوع فعلياً فقط)
  // إيقاف تلقائي أو تحذير عند تأخر السداد
  freezeNewTasks?: boolean;
  overdueFreezeThresholdDays?: number;
  // أرشفة العقد والدومين والسيرفر
  domainName?: string;
  domainExpiryDate?: string;
  hostingProvider?: string;
  hostingExpiryDate?: string;
  contractPdfUrl?: string;
  contractPdfName?: string;
  payments: ClientPaymentEntry[];
  createdAt: string;
  updatedAt?: string;
}

// سجل تعديلات الأدمن السري (Audit Log)
export interface AdminAuditLogEntry {
  id: string;
  timestamp: string; // ISO string
  actorId: string;
  actorName: string;
  category: 'finance' | 'salary' | 'installment' | 'task_date' | 'expense' | 'commission' | 'pin';
  action: string;
  targetName: string;
  beforeValue?: string;
  afterValue?: string;
  summary?: string;
}

// ==================== نظام الحسابات والمالية المتقدم (Advanced Financial System) ====================

// 1. حسابات الخزينة والبنوك والمحافظ
export interface FinancialAccount {
  id: string;
  name: string; // e.g. "خزنة الشركة الرئيسية (الكاش)", "البنك التجاري الدولي CIB", "فودافون كاش / إنستاباي"
  accountType: 'cash' | 'bank' | 'wallet';
  accountNumber?: string;
  currency: string; // "ج.م"
  openingBalance: number; // الرصيد الافتتاحي المعتمد
  currentBalance: number; // الرصيد الفعلي الحالي
  isDefault?: boolean;
  notes?: string;
  updatedAt?: string;
}

// 2. سجل الحركات المالية الموحد (سندات القبض والصرف، الإيرادات والمصروفات والتحويلات)
export type FinancialTransactionType = 'revenue' | 'expense' | 'transfer';
export type FinancialTransactionStatus = 'draft' | 'approved' | 'paid' | 'cancelled';

export interface FinancialTransaction {
  id: string;
  transactionNumber: string; // e.g. "TRX-2026-001", "REC-104", "PAY-205"
  type: FinancialTransactionType; // إيراد / مصروف / تحويل داخلي
  status: FinancialTransactionStatus; // مسودة / معتمدة / مدفوعة / ملغاة
  category: string; // تصنيف الحركة (مرتبات، إيجار، إيراد عميل، تسويق، سيرفرات...)
  chartAccountCode?: string; // رمز الحساب في دليل الحسابات
  amount: number; // المبلغ بالجنيه المصري
  currency: string; // "ج.م"
  date: string; // تاريخ إثبات الحركة YYYY-MM-DD
  dueDate?: string; // تاريخ الاستحقاق
  paidAt?: string; // تاريخ السداد الفعلي
  isPaid: boolean; // هل تم الصرف/التحصيل الفعلي (فصل المستحق عن المدفوع)
  fromAccountId?: string; // الخزنة أو البنك المنصرف منه
  fromAccountName?: string;
  toAccountId?: string; // الخزنة أو البنك المودع فيه
  toAccountName?: string;
  clientId?: string; // العميل المرتبط إن وجد
  clientName?: string;
  companyName?: string;
  employeeId?: string; // الموظف المرتبط إن وجد
  employeeName?: string;
  vendorName?: string; // المورد أو الجهة المستفيدة
  invoiceId?: string; // الفاتورة المرتبطة
  contractId?: string; // العقد المرتبط
  projectId?: string; // المشروع المرتبط
  projectTitle?: string;
  taskId?: string; // التاسك المرتبط لحساب التكلفة
  paymentMethod: 'نقدي' | 'تحويل بنكي' | 'فودافون كاش / إنستاباي' | 'شيك بنكي' | 'فيزا / بطاقة' | 'أخرى';
  voucherType?: 'receipt' | 'payment' | 'transfer' | 'journal'; // سند قبض / سند صرف / سند تحويل / قيد
  referenceNumber?: string; // رقم الإيصال أو كود الحوالة البنكية
  description: string; // البيان والشرح
  notes?: string;
  createdById: string;
  createdByName: string;
  approvedById?: string;
  approvedByName?: string;
  approvedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

// 3. الالتزامات والمصروفات المتكررة (الإيجارات والاشتراكات والمرافق)
export interface RecurringObligation {
  id: string;
  title: string; // e.g. "إيجار المقر الإداري", "سيرفرات واستضافة AWS", "اشتراكات الذكاء الاصطناعي"
  category: 'إيجار ومقر' | 'سيرفرات وأدوات تقنية' | 'اشتراكات برامج' | 'مرافق وكهرباء' | 'تسويق وإعلانات' | 'صيانة ونظافة' | 'أخرى';
  beneficiary: string; // المورد / الجهة المستفيدة / صاحب العقار
  periodicAmount: number; // القيمة الدورية بالجنيه المصري
  currency: string;
  frequency: 'monthly' | 'quarterly' | 'semi_annual' | 'annual'; // دورية الاستحقاق
  startDate: string;
  endDate?: string;
  nextDueDate: string; // موعد الاستحقاق القادم
  targetAccountId?: string; // الخزنة أو البنك المتوقع استخدامه للسداد
  paidThisPeriod: boolean; // هل تم سداد دورة الشهر الحالي
  paidAmountThisPeriod: number;
  lastPaidDate?: string;
  chartAccountCode?: string;
  contractFileUrl?: string;
  notes?: string;
  status: 'active' | 'paused' | 'completed';
}

// 4. دليل الحسابات (Chart of Accounts)
export type ChartAccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';

export interface ChartAccount {
  code: string; // e.g. "101", "102", "201", "401", "501"
  name: string;
  type: ChartAccountType;
  category: 'أصول' | 'التزامات' | 'حقوق ملكية' | 'إيرادات' | 'مصروفات';
  parentCode?: string;
  balance: number;
  debitTotal: number;
  creditTotal: number;
  description?: string;
}

// 5. القيود اليومية المحاسبية المزدوجة (Double-Entry Journal)
export interface JournalEntryLine {
  accountCode: string;
  accountName: string;
  debit: number; // مدين
  credit: number; // دائن
  description?: string;
}

export interface JournalEntry {
  id: string;
  entryNumber: string; // e.g. "JV-2026-001"
  date: string;
  description: string;
  referenceType?: 'invoice' | 'receipt' | 'payment' | 'payroll' | 'transfer' | 'manual';
  referenceId?: string;
  lines: JournalEntryLine[];
  totalDebit: number;
  totalCredit: number;
  isBalanced: boolean;
  status: 'draft' | 'posted';
  postedAt?: string;
  createdByName: string;
  approvedByName?: string;
  createdAt: string;
}

// 6. الفواتير والتحصيلات
export interface ClientInvoiceItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface ClientInvoice {
  id: string;
  invoiceNumber: string; // e.g. "INV-2026-101"
  clientId: string;
  clientName: string;
  companyName: string;
  phone?: string;
  contractId?: string;
  projectId?: string;
  serviceTitle: string;
  items: ClientInvoiceItem[];
  issueDate: string;
  dueDate: string;
  subtotal: number;
  discount: number;
  taxRate: number; // %
  taxAmount: number;
  totalAmount: number; // الإجمالي النهائي
  paidAmount: number; // المحصل
  remainingAmount: number; // المتبقي
  status: 'draft' | 'approved' | 'partially_paid' | 'paid' | 'overdue' | 'cancelled';
  payments: {
    id: string;
    amount: number;
    paymentDate: string;
    paymentMethod: string;
    referenceNumber?: string;
    receiptNumber?: string;
    accountId?: string;
    note?: string;
  }[];
  notes?: string;
  createdAt: string;
}

// ==================== أفكار الماركيتنج وأفكاري المكتوبة ====================
export interface MarketingIdea {
  id: string;
  title: string;
  channel: 'فيسبوك وإعلانات' | 'تيك توك وريلز' | 'إنستجرام' | 'جوجل وسيو GEO' | 'إيميل ماركتنج' | 'لينكد إن' | 'مؤتمرات وفعاليات' | 'أخرى';
  targetAudience: string; // الجمهور المستهدف
  concept: string; // فكرة المحتوى أو الحملة
  goal: 'جذب ليدز ومبيعات' | 'وعي بالعلامة التجارية' | 'إطلاق ميزة جديدة' | 'إعادة استهداف العملاء' | 'بناء ثقة';
  estimatedBudget?: number;
  currency?: string;
  status: 'فكرة جديدة' | 'قيد التجهيز والتخطيط' | 'قيد الاختبار' | 'مطبقة وناجحة' | 'مؤجلة';
  priority: 'urgent' | 'high' | 'medium' | 'low';
  tags: string[];
  notes?: string;
  createdAt: string;
}

export interface WrittenThoughtNote {
  id: string;
  title: string;
  content: string;
  category: 'تطوير الشركة' | 'استراتيجية المبيعات' | 'أفكار منتجات وتطوير' | 'كفاءة الفريق والعمل' | 'توسعات وشراكات' | 'ملاحظات سرية';
  isPinned: boolean;
  color?: string; // اللون المميز للملاحظة
  tags: string[];
  updatedAt: string;
  createdAt: string;
}

// ==================== 1. نظام تقييم أداء الموظفين (Performance Evaluations) ====================
export type EvaluationType = 'positive' | 'negative' | 'extra_work' | 'improvement';
export type EvaluationCategory = 'quality' | 'commitment' | 'teamwork' | 'initiative' | 'communication' | 'other';
export type EvaluationStatus = 'draft' | 'pending_review' | 'approved' | 'rejected';

export interface PerformanceEvaluationRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  department: string;
  date: string; // YYYY-MM-DD تاريخ الواقعة
  type: EvaluationType; // إيجابيات / سلبيات أو تقصير / شغل إضافي مميز / فرص للتحسين
  category: EvaluationCategory; // جودة الشغل، الالتزام، سرعة الإنجاز، التعاون، المبادرة
  description: string; // وصف واضح للموقف بالتفصيل
  relatedTaskId?: string; // ربط بالتاسك إن وجدت
  relatedTaskTitle?: string;
  evidenceUrl?: string; // دليل أو رابط للتاسك / المرفقات
  evidenceNote?: string;
  createdById: string; // اسم الشخص الذي سجّل الملاحظة
  createdByName: string;
  createdAt: string;
  employeeClarification?: string; // رد الموظف أو توضيحه
  employeeClarificationDate?: string;
  status: EvaluationStatus; // مسودة / بانتظار المراجعة / معتمدة / مرفوضة
  reviewedBy?: string; // اسم المسؤول عن المراجعة والاعتماد
  reviewedAt?: string;
  actionTaken?: string; // الإجراء المتخذ: شكر وتقدير، تنبيه، تدريب، مكافأة، لا إجراء
  followUpDate?: string; // موعد المتابعة إن لزم
  pointsWeight?: number; // وزن التقييم (مثلاً +5 أو -5)
  notes?: string;
}

// ==================== 2. نظام متابعة التأخيرات المنظم (Delays & Attendance Log) ====================
export type DelayRangeCategory = '1-5' | '6-15' | '16-30' | '30+';
export type DelayReasonCategory =
  | 'not_specified'
  | 'personal'
  | 'emergency'
  | 'attendance_device_issue'
  | 'traffic_commute'
  | 'work_related'
  | 'other';

export type DelayReviewStatus = 'pending' | 'reviewed' | 'excused' | 'unexcused';

export interface DelayRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  department: string;
  date: string; // YYYY-MM-DD
  scheduledStartTime: string; // موعد بداية الدوام المحدد e.g. "09:00"
  actualArrivalTime: string; // وقت الحضور الفعلي e.g. "09:28"
  delayMinutes: number; // مدة التأخير بالدقائق (محسوبة تلقائياً)
  delayRange: DelayRangeCategory; // فئة التأخير (من 1 إلى 5، 6 إلى 15، 16 إلى 30، أكثر من 30)
  reasonCategory: DelayReasonCategory; // سبب التأخير المصنف
  reasonDetails: string; // تفاصيل العذر المقدم
  reviewStatus: DelayReviewStatus; // حالة مراجعة العذر (بانتظار المراجعة / تمت المراجعة / تم اعتماد العذر / تم رفض العذر)
  reviewedBy?: string; // اسم المسؤول عن مراجعة الحالة
  reviewedAt?: string;
  actionTaken?: string; // الإجراء المتخذ: عذر مقبول بدون جزاء، تنبيه ودي، لفت نظر، خصم معتمد بعد المراجعة
  notes?: string;
  createdAt: string;
}

// ==================== 3. نظام قواعد وسياسات الشركة (Company Rules & Policies) ====================
export type CompanyRuleCategory =
  | 'attendance'
  | 'work_quality'
  | 'task_delivery'
  | 'communication'
  | 'confidentiality'
  | 'tools_usage'
  | 'general';

export interface RuleAcknowledgment {
  employeeId: string;
  employeeName: string;
  acknowledgedAt: string; // ISO date-time
}

export interface CompanyRule {
  id: string;
  title: string; // اسم القاعدة مثل الالتزام بمواعيد العمل
  category: CompanyRuleCategory; // الحضور، جودة الشغل، تسليم التاسكات، التواصل، سرية المعلومات، أدوات الشركة
  description: string; // شرح المطلوب بشكل محدد ومفصل
  targetDepartment: string; // كل الشركة أو قسم معين
  effectiveDate: string; // تاريخ السريان (لا تطبق بأثر رجعي)
  approvedBy: string; // المسؤول عن اعتمادها
  version: string; // رقم الإصدار e.g. "v1.0"
  lastModified: string;
  documentUrl?: string; // إمكانية إرفاق مستندات توضيحية أو روابط
  violationProcedure: string; // آلية التعامل مع المخالفة وفق السياسة المعتمدة
  severityLevel: 'critical' | 'high' | 'medium' | 'guideline';
  acknowledgments: RuleAcknowledgment[]; // سجل إقرار واطلاع الموظفين على القاعدة
  createdAt: string;
}

export type ViolationReviewStatus = 'under_review' | 'confirmed' | 'excused' | 'dismissed';

export interface RuleViolationRecord {
  id: string;
  ruleId: string; // القاعدة المعنية
  ruleTitle: string;
  employeeId: string;
  employeeName: string;
  department: string;
  incidentDate: string; // تاريخ الواقعة
  description: string; // تفاصيل الواقعة
  evidence?: string; // الأدلة أو المرفقات
  employeeClarification?: string; // التوضيح أو الرد المقدم من الموظف
  reviewStatus: ViolationReviewStatus; // حالة المراجعة والاعتماد (تحت المراجعة / مخالفة مؤكدة / تم قبول التوضيح / ملغاة)
  reviewedBy?: string; // المسؤول عن المراجعة
  reviewedAt?: string;
  actionTaken?: string; // الإجراء المعتمد
  notes?: string;
  createdAt: string;
}

// ==================== 4. لوحة متابعة أداء الموظفين والتقييم الشهري (Monthly Review) ====================
export interface MonthlyPerformanceReview {
  id: string;
  month: string; // YYYY-MM e.g. "2026-10"
  employeeId: string;
  employeeName: string;
  department: string;
  
  // مؤشرات التاسكات
  totalAssignedTasks: number;
  completedTasks: number;
  tasksCompletionRate: number; // % نسبة الإنجاز
  onTimeDeliveries: number;
  onTimeDeliveryRate: number; // % نسبة التسليم في الموعد
  qualityScore: number; // متوسط الجودة من 5 نجوم أو %
  revisionsRequestedCount: number; // عدد مرات طلب التعديلات
  delayedTasksCount: number;

  // مؤشرات التأخيرات والحضور
  delaysCount: number;
  totalDelayMinutes: number;
  excusedDelaysCount: number;
  unexcusedDelaysCount: number;

  // ملاحظات الأداء
  positiveNotesCount: number;
  negativeNotesCount: number;
  extraWorkCount: number;
  improvementCount: number;
  violationsCount: number;

  // التقييم النهائي الموزون
  overallScore: number; // من 100
  overallRating: 'ممتاز' | 'جيد جداً' | 'جيد' | 'يحتاج تحسين' | 'غير مرضٍ';

  // ملاحظات ومتابعة
  strengths: string; // نقاط القوة
  areasForImprovement: string; // الجوانب التي تحتاج إلى تحسين
  nextMonthGoals: string; // أهداف قابلة للمتابعة خلال الشهر التالي
  managerNotes: string; // ملاحظات المدير
  employeeFeedback?: string; // رد الموظف أو توضيحه
  
  status: 'draft' | 'pending_review' | 'approved';
  reviewedBy: string;
  reviewedAt?: string;
  createdAt: string;
}

// ==================== 5. تقارير تيم السيو اليومية (شيت الإكسيل التفاعلي) ====================
export interface SeoExcelSheetTemplate {
  id: string;
  title: string;
  fileName?: string;
  sheetUrl?: string;
  columns: string[];
  sampleRows?: string[][];
  memberSheetLinks?: Record<string, string>;
  updatedAt: string;
  updatedBy?: string;
}

export interface SeoDailySheetEntry {
  id: string; // `${date}__${employeeId}`
  date: string; // YYYY-MM-DD
  employeeId: string;
  employeeName: string;
  employeeAvatar?: string;
  columns: string[];
  rows: string[][];
  fileName?: string;
  notes?: string;
  adminComment?: string;
  status: 'draft' | 'submitted' | 'reviewed';
  submittedAt?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  updatedAt: string;
}

// ==================== 6. جناح العمليات والرقابة (السُلف، الإجازات، عروض الأسعار، الميزانيات، الاشتراكات، التسعير، الإغلاق) ====================

export type LoanAdvanceType = 'loan' | 'custody'; // سلفة | عهدة
export type LoanAdvanceStatus = 'pending' | 'approved' | 'rejected' | 'settled';

export interface EmployeeLoanAdvance {
  id: string;
  memberId: string;
  memberName: string;
  type: LoanAdvanceType;
  amount: number;
  settledAmount: number;
  currency: string;
  deductMonth: string; // YYYY-MM
  requestDate: string; // YYYY-MM-DD
  reason: string;
  status: LoanAdvanceStatus;
  approvedById?: string;
  approvedByName?: string;
  approvedAt?: string;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export type LeaveRequestType =
  | 'annual_leave'
  | 'sick_leave'
  | 'emergency_leave'
  | 'late_permission'
  | 'early_leave';

export type LeaveRequestStatus = 'pending' | 'approved' | 'rejected';

export interface LeavePermissionRequest {
  id: string;
  memberId: string;
  memberName: string;
  type: LeaveRequestType;
  date: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD (for multi-day leaves)
  hours?: number; // for late_permission / early_leave
  isPaid: boolean;
  reason: string;
  status: LeaveRequestStatus;
  approvedById?: string;
  approvedByName?: string;
  approvedAt?: string;
  adminNote?: string;
  syncedToAttendance?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface QuoteLineItem {
  id: string;
  title: string;
  description?: string;
  quantity: number;
  unitPrice: number;
}

export type QuoteStatus = 'draft' | 'sent' | 'accepted' | 'rejected' | 'converted';

export interface ClientQuote {
  id: string;
  quoteNumber: string; // e.g. QT-2026-001
  clientName: string;
  companyName: string;
  phone?: string;
  whatsappNumber?: string;
  email?: string;
  serviceName: string;
  planCycle: ClientRenewal['planCycle'];
  installmentCount: number;
  currency: string;
  items: QuoteLineItem[];
  discountAmount: number;
  subtotal: number;
  totalAmount: number;
  validUntil: string; // YYYY-MM-DD
  paymentTerms: string;
  notes?: string;
  status: QuoteStatus;
  convertedClientId?: string;
  convertedContractId?: string;
  createdTaskIds?: string[];
  createdById?: string;
  createdByName?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ExpenseBudgetLimit {
  id: string;
  category: string; // matches CompanyExpense['category'] or custom
  monthlyLimit: number;
  currency: string;
  alertThresholdPercent: number; // default 80
  updatedAt: string;
}

export type SubscriptionBillingCycle = 'monthly' | 'yearly';
export type SubscriptionStatus = 'active' | 'unused' | 'cancelled';

export interface CompanySubscription {
  id: string;
  toolName: string;
  category: 'أدوات التصميم' | 'ذكاء اصطناعي' | 'سيرفرات ودومينات' | 'تسويق وإعلانات' | 'إدارة وتواصل' | 'أخرى';
  cost: number;
  currency: string;
  billingCycle: SubscriptionBillingCycle;
  renewalDate: string; // YYYY-MM-DD
  linkedClientIds: string[];
  linkedClientNames?: string[];
  accountEmail?: string;
  status: SubscriptionStatus;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface OffboardingChecklistItem {
  id: string;
  key: 'settle_balance' | 'revoke_access' | 'deliver_files' | 'close_tasks' | 'final_invoice' | 'custom';
  label: string;
  completed: boolean;
  note?: string;
}

export interface ClientOffboardingRecord {
  id: string;
  clientId: string;
  clientName: string;
  companyName?: string;
  status: 'in_progress' | 'completed';
  remainingBalanceSnapshot: number;
  openTasksSnapshot: number;
  items: OffboardingChecklistItem[];
  finalNote?: string;
  startedAt: string;
  completedAt?: string;
  updatedAt?: string;
}

// ==================== ملف المحاسب القانوني (ملخص ربع سنوي) ====================
export interface QuarterlyAccountantPaymentRow {
  id: string;
  date: string;
  clientName: string;
  companyName: string;
  serviceTitle: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  referenceNumber?: string;
  source: 'دفعة عقد' | 'فاتورة' | 'تجديد اشتراك';
}

export interface QuarterlyAccountantExpenseRow {
  id: string;
  date: string;
  category: string;
  description: string;
  vendorName?: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  referenceNumber?: string;
}

export interface QuarterlyAccountantPayrollRow {
  id: string;
  month: string;
  memberName: string;
  baseSalary: number;
  bonuses: number;
  deductions: number;
  netPaid: number;
  status: string;
  currency: string;
}

export interface QuarterlyPaymentMethodSummary {
  method: string;
  inflow: number;
  outflow: number;
  net: number;
  transactionsCount: number;
}

export interface QuarterlyAccountantPackage {
  year: number;
  quarter: 1 | 2 | 3 | 4;
  label: string;
  startDate: string;
  endDate: string;
  currency: string;
  vatRatePercent: number;
  withholdingRatePercent: number;
  totals: {
    totalCollectedRevenue: number;
    totalExpenses: number;
    totalPayroll: number;
    totalOutflow: number;
    netBeforeTax: number;
    estimatedVatOutput: number;
    estimatedVatInput: number;
    netVatPayable: number;
    estimatedWithholdingTax: number;
    netAfterTax: number;
  };
  revenueRows: QuarterlyAccountantPaymentRow[];
  expenseRows: QuarterlyAccountantExpenseRow[];
  payrollRows: QuarterlyAccountantPayrollRow[];
  paymentMethodBreakdown: QuarterlyPaymentMethodSummary[];
}

// ==================== خزنة حسابات العملاء (Admin Only) ====================
export type ClientCredentialCategory = 'social' | 'website' | 'ads' | 'tools' | 'other';

export interface ClientCredentialEntry {
  id: string;
  clientId: string;
  clientName: string;
  category: ClientCredentialCategory;
  platform: string; // e.g. Instagram, Meta Ads, WordPress, cPanel
  loginUrl?: string;
  usernameOrEmail: string;
  password: string;
  twoFactorNote?: string;
  notes?: string;
  updatedAt: string;
  updatedByName?: string;
}

// ==================== عداد التعديلات وطلبات العميل (Admin Only) ====================
export interface ClientRevisionConfig {
  clientId: string;
  clientName: string;
  monthlyLimit: number;
  extraRevisionFee: number;
  currency: string;
  updatedAt: string;
}

export type RevisionRequestCategory = 'تصميم' | 'محتوى' | 'فيديو' | 'موقع' | 'إعلان' | 'أخرى';
export type RevisionRequestSource = 'واتساب' | 'بوابة العميل' | 'مكالمة' | 'إيميل';
export type RevisionRequestStatus = 'pending' | 'in_progress' | 'done' | 'billed' | 'waived';

export interface ClientRevisionRequest {
  id: string;
  clientId: string;
  clientName: string;
  month: string; // YYYY-MM
  date: string; // YYYY-MM-DD
  title: string;
  category: RevisionRequestCategory;
  requestedVia: RevisionRequestSource;
  status: RevisionRequestStatus;
  extraFeeAmount?: number;
  currency?: string;
  linkedCalendarItemId?: string;
  note?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ClientRevisionSummary {
  clientId: string;
  month: string;
  monthlyLimit: number;
  usedCount: number;
  remainingCount: number;
  extraCount: number;
  isNearLimit: boolean;
  isOverLimit: boolean;
  extraRevisionFee: number;
  billableExtraCount: number;
  suggestedExtraFeeTotal: number;
  currency: string;
}

// ==================== تقويم المحتوى وإدارة السوشيال ميديا وموافقة العميل ====================
export type ContentCalendarItemType = 'post' | 'reel' | 'article' | 'story' | 'ad' | 'design';
export type ContentCalendarStatus =
  | 'draft'
  | 'awaiting_approval'
  | 'approved'
  | 'revision_requested'
  | 'published';

export type SocialPostStage =
  | 'idea'
  | 'copy'
  | 'design'
  | 'internal_review'
  | 'client_approval'
  | 'scheduled'
  | 'published';

export type SocialPostFormat = 'image' | 'carousel' | 'reel' | 'story' | 'video' | 'article';

export interface SocialPostMetrics {
  reach?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  saves?: number;
  clicks?: number;
}

export interface ClientContentCalendarItem {
  id: string;
  clientId: string;
  clientName: string;
  month: string; // YYYY-MM
  publishDate: string; // YYYY-MM-DD
  publishTime?: string; // HH:mm
  dueDate?: string; // YYYY-MM-DD (delivery deadline for copy/design)
  contentType: ContentCalendarItemType;
  format?: SocialPostFormat;
  platform: string;
  title: string;
  captionOrBrief: string;
  hashtags?: string;
  mediaUrl?: string;
  carouselSlides?: string[];
  publishedUrl?: string;
  status: ContentCalendarStatus;
  workflowStage?: SocialPostStage;
  writerId?: string;
  writerName?: string;
  designerId?: string;
  designerName?: string;
  gridOrder?: number;
  linkedTaskIds?: string[];
  manualMinutes?: number;
  metrics?: SocialPostMetrics;
  clientNote?: string;
  clientRespondedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface PublicPortalContentItem {
  id: string;
  month: string;
  publishDate: string;
  publishTime?: string;
  contentType: ContentCalendarItemType;
  format?: SocialPostFormat;
  platform: string;
  title: string;
  captionOrBrief: string;
  hashtags?: string;
  mediaUrl?: string;
  carouselSlides?: string[];
  publishedUrl?: string;
  workflowStage?: SocialPostStage;
  status: Exclude<ContentCalendarStatus, 'draft'>;
  clientNote?: string;
  clientRespondedAt?: string;
}

export interface SocialPackageQuota {
  id: string;
  clientId: string;
  clientName: string;
  postsTarget: number;
  reelsTarget: number;
  storiesTarget: number;
  carouselsTarget?: number;
  monthlyPackageFee?: number;
  currency?: string;
  defaultHashtags?: string;
  notes?: string;
  updatedAt: string;
}

export interface SocialAdCampaign {
  id: string;
  clientId: string;
  clientName: string;
  month: string; // YYYY-MM
  campaignName: string;
  platform: string;
  objective?: 'messages' | 'leads' | 'awareness' | 'traffic' | 'conversions';
  budget: number;
  actualSpend: number;
  leadsCount: number;
  currency: string;
  status: 'active' | 'paused' | 'completed';
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface SocialMonthlyMetrics {
  id: string;
  clientId: string;
  clientName: string;
  month: string; // YYYY-MM
  platform?: string;
  followersStart: number;
  followersEnd: number;
  reach: number;
  engagement: number;
  profileVisits?: number;
  highlights?: string;
  updatedAt: string;
}

export type SocialIdeaCategory = 'idea' | 'season' | 'caption_template' | 'hashtag_set';

export interface SocialIdeaItem {
  id: string;
  clientId?: string; // empty = shared across agency
  clientName?: string;
  category: SocialIdeaCategory;
  title: string;
  content: string;
  platform?: string;
  seasonDate?: string; // YYYY-MM-DD for seasons/holidays
  tags?: string[];
  createdBy?: string;
  createdAt: string;
  updatedAt?: string;
}

// ============================================================================
// AGENCY OPERATIONS SUITE (9 FEATURES: SEO, WEB, PRODUCTION, IDENTITY, PULSE)
// ============================================================================

export interface SeoKeywordEntry {
  id: string;
  clientId: string;
  clientName: string;
  month: string; // YYYY-MM
  keyword: string;
  targetUrl?: string;
  rankStart?: number; // ترتيب أول الشهر (الأقل أفضل)
  rankEnd?: number; // ترتيب آخر الشهر
  searchVolume?: number;
  notes?: string;
  updatedAt: string;
}

export interface SeoBacklinkEntry {
  id: string;
  clientId: string;
  clientName: string;
  month: string; // YYYY-MM
  sourceDomain: string;
  backlinkUrl: string;
  targetUrl?: string;
  anchorText?: string;
  status: 'active' | 'pending' | 'lost';
  publishedAt?: string;
  updatedAt: string;
}

export interface SeoMonthlyClientSummary {
  id: string;
  clientId: string;
  clientName: string;
  month: string; // YYYY-MM
  articlesPublished: number;
  articlesTarget?: number;
  notes?: string;
  updatedAt: string;
}

export interface LaunchQaCheckItem {
  id: string;
  label: string;
  category: 'الأداء' | 'الموبايل' | 'الأمان' | 'التتبع' | 'المحتوى';
  done: boolean;
  note?: string;
}

export interface SiteLaunchQaRecord {
  id: string;
  clientId: string;
  clientName: string;
  siteUrl: string;
  targetLaunchDate?: string;
  speedScore?: number; // 0-100 PageSpeed
  items: LaunchQaCheckItem[];
  ownerName?: string;
  updatedAt: string;
}

export interface SiteSslBackupRecord {
  id: string;
  clientId: string;
  clientName: string;
  domain: string;
  hostingProvider?: string;
  sslExpiryDate?: string; // YYYY-MM-DD
  backupFrequency: 'weekly' | 'biweekly' | 'monthly';
  lastBackupDate?: string; // YYYY-MM-DD
  nextBackupDate?: string; // YYYY-MM-DD
  backupLocation?: string;
  notes?: string;
  updatedAt: string;
}

export interface ClientBrandKit {
  id: string;
  clientId: string;
  clientName: string;
  logoUrls: string[];
  colorPalette: Array<{ name: string; hex: string }>;
  fonts: string;
  toneOfVoice: string;
  dosList: string;
  dontsList: string;
  targetAudience?: string;
  guidelinesUrl?: string;
  competitorLinks?: string;
  updatedAt: string;
}

export interface ShootChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export type ShootStage = 'planned' | 'shot' | 'editing' | 'delivered';

export interface ShootPlanRecord {
  id: string;
  clientId: string;
  clientName: string;
  title: string;
  shootDate: string; // YYYY-MM-DD
  shootTime?: string; // HH:mm
  location: string;
  stage: ShootStage;
  shotList: ShootChecklistItem[];
  equipmentList: ShootChecklistItem[];
  rawFilesUrl?: string;
  finalFilesUrl?: string;
  assignedNames?: string;
  notes?: string;
  updatedAt: string;
}

export interface OnboardingChecklistItem {
  id: string;
  label: string;
  done: boolean;
  ownerName?: string;
  dueDate?: string;
}

export interface ClientOnboardingRecord {
  id: string;
  clientId: string;
  clientName: string;
  startDate: string; // YYYY-MM-DD
  kickoffDate?: string; // YYYY-MM-DD
  items: OnboardingChecklistItem[];
  notes?: string;
  updatedAt: string;
}

export interface ClientCompetitorCard {
  id: string;
  clientId: string;
  clientName: string;
  competitorName: string;
  websiteUrl?: string;
  socialHandle?: string;
  strengths: string;
  keyOffers: string;
  latestCampaigns?: string;
  updatedAt: string;
}
