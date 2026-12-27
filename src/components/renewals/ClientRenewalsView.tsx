import React, { useState } from 'react';
import { apiUrl } from '../../utils/apiConfig';
import { ClientFinancialFileModal } from '../finance/ClientFinancialFileModal';
import { ClientCredentialsVaultPanel } from '../finance/ClientCredentialsVaultPanel';
import { RevisionsTrackerPanel } from '../finance/RevisionsTrackerPanel';
import { ContentCalendarAdminPanel } from '../clients/ContentCalendarAdminPanel';
import { DomainHostingTrackerCard } from '../clients/DomainHostingTrackerCard';
import { getDomainHostingAlerts, getTodayIsoDate } from '../../utils/swiftSmartFeatures';
import { Wallet, Lock, KeyRound } from 'lucide-react';
import {
  Bell,
  Calendar,
  Clock,
  Phone,
  MessageSquare,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Edit3,
  Trash2,
  Search,
  Filter,
  DollarSign,
  TrendingUp,
  Building,
  User,
  ShieldAlert,
  Send,
  X,
  Check,
  RotateCcw,
  Sparkles,
  ExternalLink,
  History,
  Zap,
  Gift,
  Copy,
  Share2,
  FileSpreadsheet,
  Folder,
  Link2,
  Mail,
  FileText,
  CheckSquare,
  Layers,
  Users,
  Paperclip,
  Download,
  Upload,
  Shield,
  Tag,
  PauseCircle,
  PhoneCall,
  Video,
  PhoneIncoming,
  PhoneOutgoing,
  CalendarCheck,
  Globe,
  Image as ImageIcon,
  Columns2,
  Columns3
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import {
  ClientRenewal,
  RenewalStatus,
  ClientFileDocument,
  CallLog,
  Meeting,
  MeetingType,
  MeetingLocationType,
  MeetingStatus,
  CallType,
  CallOutcome,
  ClientServiceCategory
} from '../../types/crm';
import { ClientActivityTimelineModal } from '../clients/ClientActivityTimelineModal';
import { generatePortalShareToken } from '../../utils/crmPowerFeatures';
import { WhatsAppRenewalModal } from './WhatsAppRenewalModal';
import { ClientInvoiceModal } from './ClientInvoiceModal';
import { exportClientsToExcel } from '../../utils/excelExport';
import { AccountMonthlyTasksTracker } from './AccountMonthlyTasksTracker';
import { formatExternalUrl, renderTextWithLinks } from '../../utils/urlUtils';
import {
  CLIENT_CATEGORY_LIST,
  CLIENT_SERVICE_CATEGORIES,
  getClientCategories,
  clientMatchesCategoryFilter,
  ClientCategoryFilterValue
} from '../../utils/clientCategories';

export const ClientRenewalsView: React.FC = () => {
  const {
    clientRenewals,
    visibleClients,
    team,
    tasks,
    currentUser,
    addClientRenewal,
    updateClientRenewal,
    deleteClientRenewal,
    markRenewalCompleted,
    addClientFile,
    deleteClientFile,
    updateClientFilePermissions,
    addClientNote,
    assignClientTeam,
    renewalsDueSoonCount,
    isManager,
    coachingOffers,
    sendCoachingOffer,
    suspendedContracts,
    suspendClientContract,
    setActiveTab,
    meetings,
    calls,
    addMeeting,
    addCallLog,
    createTaskFromActionItem,
    addTask,
    isStrictAdmin,
    clientFinancialContracts,
    addClientFinancialContract,
    updateClientFinancialContract,
    recordClientPayment,
    deleteClientPayment,
    recordInstallmentPayment,
    updateClientInstallment,
    companyExpenses,
    addCompanyExpense,
    deleteCompanyExpense,
    brandConfig
  } = useCRM();

  const [financialFileRenewal, setFinancialFileRenewal] = useState<ClientRenewal | null>(null);

  // Subtabs: 'account_tasks', 'client_dossiers', 'renewals_list', 'timeline', 'coaching_offers', 'swift_accounts', plus admin-only 'content_calendar', 'credentials_vault', 'revisions'
  const [activeRenewalSubTab, setActiveRenewalSubTabState] = useState<'account_tasks' | 'client_dossiers' | 'renewals_list' | 'timeline' | 'coaching_offers' | 'swift_accounts' | 'content_calendar' | 'credentials_vault' | 'revisions'>(() => {
    try {
      if (typeof window !== 'undefined') {
        const searchParams = new URLSearchParams(window.location.search);
        const urlSub = searchParams.get('subtab');
        if (urlSub && ['account_tasks', 'client_dossiers', 'renewals_list', 'timeline', 'coaching_offers', 'swift_accounts', 'content_calendar', 'credentials_vault', 'revisions'].includes(urlSub)) {
          return urlSub as any;
        }
        const saved = localStorage.getItem('swiftmynd_crm_renewals_subtab');
        if (saved && ['account_tasks', 'client_dossiers', 'renewals_list', 'timeline', 'coaching_offers', 'swift_accounts', 'content_calendar', 'credentials_vault', 'revisions'].includes(saved)) {
          return saved as any;
        }
      }
    } catch {}
    return 'client_dossiers';
  });

  const setActiveRenewalSubTab = (tab: 'account_tasks' | 'client_dossiers' | 'renewals_list' | 'timeline' | 'coaching_offers' | 'swift_accounts' | 'content_calendar' | 'credentials_vault' | 'revisions') => {
    setActiveRenewalSubTabState(tab);
    try {
      localStorage.setItem('swiftmynd_crm_renewals_subtab', tab);
      if (typeof window !== 'undefined' && window.history) {
        const url = new URL(window.location.href);
        url.searchParams.set('subtab', tab);
        window.history.replaceState({ ...window.history.state, subtab: tab }, '', url.toString());
      }
    } catch {}
  };
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'due_soon' | 'active' | 'overdue' | 'renewed'>('all');
  const [categoryFilter, setCategoryFilter] = useState<ClientCategoryFilterValue>('all');
  const [employeeFilter, setEmployeeFilter] = useState<string>('all'); // تصفية العملاء حسب كل موظف
  const [dossiersGridCols, setDossiersGridColsState] = useState<2 | 3>(() => {
    try {
      const saved = typeof window !== 'undefined' ? localStorage.getItem('swiftmynd_crm_dossiers_cols') : null;
      if (saved === '2' || saved === '3') return Number(saved) as 2 | 3;
    } catch {}
    return 3;
  });
  const setDossiersGridCols = (cols: 2 | 3) => {
    setDossiersGridColsState(cols);
    try {
      localStorage.setItem('swiftmynd_crm_dossiers_cols', String(cols));
    } catch {}
  };
  const jumpToFilteredClients = (
    filter: 'all' | 'due_soon' | 'active' | 'overdue' | 'renewed',
    preferredSubTab?: 'client_dossiers' | 'renewals_list'
  ) => {
    setStatusFilter(filter);
    setCategoryFilter('all');
    setEmployeeFilter('all');
    setSearchQuery('');
    const nextTab = preferredSubTab
      ? preferredSubTab
      : activeRenewalSubTab === 'renewals_list'
      ? 'renewals_list'
      : 'client_dossiers';
    setActiveRenewalSubTab(nextTab);
    setTimeout(() => {
      document.getElementById('renewals-results-anchor')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start'
      });
    }, 60);
  };
  const [editingFilePermsId, setEditingFilePermsId] = useState<string | null>(null); // إدارة صلاحيات كل ملف
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [copiedOfferId, setCopiedOfferId] = useState<string | null>(null);

  // Client Dossier & Sheet States (ملف كل عميل وفولدر المستندات وتوزيع التيم والتواصل)
  const [selectedClientForDossier, setSelectedClientForDossier] = useState<ClientRenewal | null>(null);
  const [dossierActiveTab, setDossierActiveTab] = useState<'folder' | 'team_visibility' | 'notes' | 'overview' | 'tasks' | 'communications' | 'calendar' | 'revisions' | 'vault'>('communications');
  const [showAddFileModal, setShowAddFileModal] = useState(false);

  // Quick Communication states in Client Dossier
  const [showClientCallModal, setShowClientCallModal] = useState(false);
  const [showClientMeetingModal, setShowClientMeetingModal] = useState(false);

  const [clientCallForm, setClientCallForm] = useState<{
    callType: CallType;
    employeeId: string;
    date: string;
    time: string;
    durationMinutes: number;
    purpose: string;
    summary: string;
    outcome: CallOutcome;
    nextFollowUpDate: string;
    createFollowUpTask: boolean;
    followUpTaskTitle: string;
    followUpTaskAssigneeId: string;
  }>({
    callType: 'outgoing',
    employeeId: currentUser.id,
    date: new Date().toISOString().split('T')[0],
    time: new Date().toTimeString().substring(0, 5),
    durationMinutes: 10,
    purpose: '',
    summary: '',
    outcome: 'requires_followup',
    nextFollowUpDate: '',
    createFollowUpTask: true,
    followUpTaskTitle: '',
    followUpTaskAssigneeId: currentUser.id
  });

  const [clientMeetingForm, setClientMeetingForm] = useState<{
    title: string;
    meetingType: MeetingType;
    date: string;
    startTime: string;
    endTime: string;
    locationType: MeetingLocationType;
    meetingLinkOrLocation: string;
    hostId: string;
    attendeeIds: string[];
    agenda: string;
    summary: string;
    decisions: string;
    actionItemText: string;
    actionItemAssigneeId: string;
    actionItemDueDate: string;
    status: MeetingStatus;
  }>({
    title: '',
    meetingType: 'client',
    date: new Date().toISOString().split('T')[0],
    startTime: '14:00',
    endTime: '15:00',
    locationType: 'online',
    meetingLinkOrLocation: 'https://meet.google.com/new',
    hostId: currentUser.id,
    attendeeIds: [currentUser.id],
    agenda: '',
    summary: '',
    decisions: '',
    actionItemText: '',
    actionItemAssigneeId: currentUser.id,
    actionItemDueDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    status: 'scheduled'
  });
  const [newFileData, setNewFileData] = useState<{
    name: string;
    category: 'عقد' | 'فاتورة' | 'بريف فني' | 'عرض سعر' | 'ملفات تصميم' | 'أخرى';
    url: string;
    size: string;
    allowedTeamMemberIds: string[];
  }>({
    name: '',
    category: 'عقد',
    url: '',
    size: '1.4 MB',
    allowedTeamMemberIds: []
  });
  const [newClientNoteInput, setNewClientNoteInput] = useState('');
  const [selectedTeamMemberIdsForClient, setSelectedTeamMemberIdsForClient] = useState<string[]>([]);

  const [editingSheetClient, setEditingSheetClient] = useState<ClientRenewal | null>(null);
  const [sheetModalTab, setSheetModalTab] = useState<'sheets' | 'website_logo' | 'upload_file'>('sheets');
  const [clientWebsiteInput, setClientWebsiteInput] = useState('');
  const [clientLogoInput, setClientLogoInput] = useState('');
  const [copiedWebsiteId, setCopiedWebsiteId] = useState<string | null>(null);
  const [modalSheets, setModalSheets] = useState<{ id: string; title: string; url: string }[]>([]);
  const [uploadedFileItem, setUploadedFileItem] = useState<{
    name: string;
    category: 'عقد' | 'فاتورة' | 'بريف فني' | 'عرض سعر' | 'ملفات تصميم' | 'أخرى';
    url: string;
    size: string;
  }>({
    name: '',
    category: 'بريف فني',
    url: '',
    size: ''
  });
  const [sheetUrlInput, setSheetUrlInput] = useState('');
  const [sheetTitleInput, setSheetTitleInput] = useState('');
  const [clientNoteInput, setClientNoteInput] = useState('');
  const [copiedSheetId, setCopiedSheetId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Modals state
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingRenewal, setEditingRenewal] = useState<ClientRenewal | null>(null);
  const [whatsAppModalClient, setWhatsAppModalClient] = useState<ClientRenewal | null>(null);
  const [invoiceModalClient, setInvoiceModalClient] = useState<ClientRenewal | null>(null);
  const [deleteConfirmModal, setDeleteConfirmModal] = useState<{
    id?: string;
    isBulk?: boolean;
    title: string;
  } | null>(null);

  // Suspend client modal state
  const [suspendModalClient, setSuspendModalClient] = useState<ClientRenewal | null>(null);
  const [suspendReasonInput, setSuspendReasonInput] = useState('');
  const [suspendCategoryInput, setSuspendCategoryInput] = useState<'financial' | 'client_request' | 'technical' | 'restructuring' | 'project_done' | 'other'>('client_request');
  const [suspendNotesInput, setSuspendNotesInput] = useState('');

  const handleOpenSuspendModal = (client: ClientRenewal) => {
    setSuspendModalClient(client);
    setSuspendReasonInput(client.suspensionReason || '');
    setSuspendCategoryInput(client.suspensionCategory || 'client_request');
    setSuspendNotesInput(client.suspensionNotes || '');
  };

  const handleConfirmSuspend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!suspendModalClient) return;
    if (!suspendReasonInput.trim()) {
      showToast('يرجى إدخال سبب الإيقاف ليتم حفظه');
      return;
    }
    suspendClientContract(
      suspendModalClient.id,
      suspendReasonInput.trim(),
      suspendNotesInput.trim(),
      suspendCategoryInput
    );
    showToast(`تم إيقاف عقد العميل (${suspendModalClient.clientName}) ونقله إلى "عقود موقفه" بنجاح ⏸️`);
    setSuspendModalClient(null);
  };

  const handleSaveClientCall = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentDossierClient) return;
    if (!clientCallForm.purpose.trim() && !clientCallForm.summary.trim()) {
      showToast('يرجى كتابة الغرض من المكالمة أو ملخص ما تم الاتفاق عليه');
      return;
    }

    const employee = team.find(m => m.id === clientCallForm.employeeId) || currentUser;
    let createdTaskId: string | undefined = undefined;

    if (clientCallForm.createFollowUpTask && clientCallForm.nextFollowUpDate) {
      const taskTitle = clientCallForm.followUpTaskTitle.trim() || `متابعة مكالمة مع ${currentDossierClient.clientName}`;
      const taskAssignee = team.find(m => m.id === clientCallForm.followUpTaskAssigneeId) || employee;
      const genTaskId = `task-${Date.now()}`;
      addTask({
        title: taskTitle,
        description: `مهمة ناتجة عن مكالمة مع العميل (${currentDossierClient.clientName} - ${currentDossierClient.company})\nملخص المكالمة: ${clientCallForm.summary || clientCallForm.purpose}`,
        dueDate: clientCallForm.nextFollowUpDate,
        assignedToId: taskAssignee.id,
        category: 'مبيعات',
        priority: 'high',
        status: 'todo',
        subtasks: [],
        timeLogs: [],
        clientRenewalId: currentDossierClient.id,
        clientName: currentDossierClient.clientName
      });
      createdTaskId = genTaskId;
    }

    addCallLog({
      clientRenewalId: currentDossierClient.id,
      clientName: currentDossierClient.clientName,
      company: currentDossierClient.company,
      contactPerson: currentDossierClient.clientName,
      contactPhone: currentDossierClient.phone || currentDossierClient.whatsappNumber || '',
      employeeId: employee.id,
      employeeName: employee.name,
      date: clientCallForm.date,
      time: clientCallForm.time,
      durationMinutes: Number(clientCallForm.durationMinutes) || 10,
      type: clientCallForm.callType,
      callType: clientCallForm.callType,
      purpose: clientCallForm.purpose.trim() || 'متابعة دورية للعميل',
      summary: clientCallForm.summary.trim(),
      outcome: clientCallForm.outcome,
      nextFollowUpDate: clientCallForm.nextFollowUpDate || undefined,
      createdTaskId
    });

    showToast('تم تسجيل المكالمة بنجاح وتحديث سجل التواصل للعميل! 📞');
    setShowClientCallModal(false);
    setClientCallForm({
      callType: 'outgoing',
      employeeId: currentUser.id,
      date: new Date().toISOString().split('T')[0],
      time: new Date().toTimeString().substring(0, 5),
      durationMinutes: 10,
      purpose: '',
      summary: '',
      outcome: 'requires_followup',
      nextFollowUpDate: '',
      createFollowUpTask: true,
      followUpTaskTitle: '',
      followUpTaskAssigneeId: currentUser.id
    });
  };

  const handleSaveClientMeeting = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentDossierClient) return;
    if (!clientMeetingForm.title.trim()) {
      showToast('يرجى إدخال عنوان الاجتماع');
      return;
    }

    const host = team.find(m => m.id === clientMeetingForm.hostId) || currentUser;
    const actionItemsList = clientMeetingForm.actionItemText.trim() ? [{
      id: `act-${Date.now()}`,
      title: clientMeetingForm.actionItemText.trim(),
      assignedToId: clientMeetingForm.actionItemAssigneeId,
      assignedToName: team.find(m => m.id === clientMeetingForm.actionItemAssigneeId)?.name || 'مسؤول',
      dueDate: clientMeetingForm.actionItemDueDate,
      isCompleted: false
    }] : [];

    addMeeting({
      title: clientMeetingForm.title.trim(),
      meetingType: clientMeetingForm.meetingType,
      date: clientMeetingForm.date,
      time: clientMeetingForm.startTime,
      duration: '60 دقيقة',
      startTime: clientMeetingForm.startTime,
      endTime: clientMeetingForm.endTime,
      hostId: host.id,
      hostName: host.name,
      attendees: clientMeetingForm.attendeeIds,
      attendeeIds: clientMeetingForm.attendeeIds,
      clientRenewalId: currentDossierClient.id,
      clientName: currentDossierClient.clientName,
      company: currentDossierClient.company,
      locationType: clientMeetingForm.locationType,
      location: clientMeetingForm.locationType === 'online' ? 'Google Meet' : 'مقر الشركة',
      meetingLinkOrLocation: clientMeetingForm.meetingLinkOrLocation,
      agenda: clientMeetingForm.agenda.trim() || undefined,
      summary: clientMeetingForm.summary.trim() || undefined,
      decisions: clientMeetingForm.decisions.trim() || undefined,
      actionItems: actionItemsList,
      status: clientMeetingForm.status
    });

    showToast('تم جدولة الاجتماع وربطه بملف العميل بنجاح! 📅');
    setShowClientMeetingModal(false);
  };


  // Active pool: Only current/active clients (suspended contracts belong strictly to "العقود الموقوفة")
  const currentActiveClients = (isManager ? clientRenewals : visibleClients).filter(c => c.status !== 'suspended');
  const activeClientsPool = currentActiveClients;

  // Active client being viewed in the dossier modal (strictly hidden if unmentioned or unassigned)
  const currentDossierClient = selectedClientForDossier
    ? (activeClientsPool.find(c => c.id === selectedClientForDossier.id) || (isManager ? selectedClientForDossier : null))
    : null;

  // Form state
  const [formData, setFormData] = useState<Omit<ClientRenewal, 'id' | 'createdAt'>>({
    clientName: '',
    company: '',
    projectDescription: '',
    phone: '',
    whatsappNumber: '',
    email: '',
    websiteUrl: '',
    logoUrl: '',
    serviceName: 'استضافة وسيرفرات سويفت (2 سيستم + 2 دومين)',
    clientCategories: [],
    planCycle: 'سنوي',
    amount: 2500,
    currency: 'ج.م',
    startDate: new Date().toISOString().split('T')[0],
    renewalDate: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    status: 'renewing_soon',
    notes: '',
    managedBy: 'هدير سعيد',
    sheetUrl: '',
    sheetTitle: '',
    googleSheets: [{ id: 'sheet-1', title: '', url: '' }],
    contractNumber: '',
    assignedTeamMemberIds: []
  });

  // Calculate days remaining helper
  const getDaysRemaining = (renewalDateStr: string) => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const renDate = new Date(renewalDateStr);
    const renTime = new Date(renDate.getFullYear(), renDate.getMonth(), renDate.getDate()).getTime();
    return Math.ceil((renTime - today) / (1000 * 60 * 60 * 24));
  };

  // Filter renewals
  const filteredRenewals = activeClientsPool.filter(r => {
    const diff = getDaysRemaining(r.renewalDate);

    if (statusFilter === 'due_soon') {
      if (r.status === 'renewed' || r.status === 'cancelled') return false;
      if (diff > 4 || diff < 0) return false;
    } else if (statusFilter === 'active') {
      if (r.status !== 'active' && (diff <= 4 || diff < 0)) return false;
    } else if (statusFilter === 'overdue') {
      if (diff >= 0 && r.status !== 'overdue') return false;
    } else if (statusFilter === 'renewed') {
      if (r.status !== 'renewed') return false;
    }

    if (employeeFilter !== 'all') {
      const isAssigned = (r.assignedTeamMemberIds || []).includes(employeeFilter) ||
        r.managedBy === employeeFilter ||
        team.find(m => m.id === employeeFilter)?.name === r.managedBy;
      if (!isAssigned) return false;
    }

    if (!clientMatchesCategoryFilter(r, categoryFilter)) {
      return false;
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        r.clientName.toLowerCase().includes(q) ||
        r.company.toLowerCase().includes(q) ||
        (r.projectDescription && r.projectDescription.toLowerCase().includes(q)) ||
        r.serviceName.toLowerCase().includes(q) ||
        r.phone.includes(q) ||
        r.renewalDate.includes(q)
      );
    }
    return true;
  });

  // Bulk selection
  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      setSelectedIds(filteredRenewals.map(r => r.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleSelectOne = (id: string) => {
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  // Save add/edit submit
  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.clientName.trim() || !formData.company.trim()) return;

    const validSheets = (formData.googleSheets || [])
      .filter(s => s.url.trim() || s.title.trim())
      .map(s => ({
        ...s,
        url: formatExternalUrl(s.url),
        title: s.title.trim() || 'شيت متابعة'
      }));
    const primarySheet = validSheets[0];
    const assignedIds = (formData.assignedTeamMemberIds && formData.assignedTeamMemberIds.length > 0)
      ? formData.assignedTeamMemberIds.filter(id => id !== 'all')
      : [currentUser.id || 'user-1'];

    const payload = {
      ...formData,
      websiteUrl: formatExternalUrl(formData.websiteUrl),
      sheetUrl: primarySheet?.url || formatExternalUrl(formData.sheetUrl) || '',
      sheetTitle: primarySheet?.title || formData.sheetTitle || '',
      googleSheets: validSheets,
      assignedTeamMemberIds: assignedIds
    };

    if (editingRenewal) {
      updateClientRenewal(editingRenewal.id, payload);
      setEditingRenewal(null);
      showToast('تم تحديث بيانات العميل واشتراكه بنجاح ✅');
    } else {
      addClientRenewal(payload);
      setShowAddModal(false);
      showToast('تمت إضافة العميل ومشاركته مع الموظفين المحددين بنجاح 🎉');
    }

    setFormData({
      clientName: '',
      company: '',
      projectDescription: '',
      phone: '',
      whatsappNumber: '',
      email: '',
      websiteUrl: '',
      logoUrl: '',
      serviceName: 'استضافة وسيرفرات سويفت (2 سيستم + 2 دومين)',
      clientCategories: [],
      planCycle: 'سنوي',
      amount: 2500,
      currency: 'ج.م',
      startDate: new Date().toISOString().split('T')[0],
      renewalDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      status: 'active',
      notes: '',
      managedBy: currentUser.name || 'هدير سعيد',
      sheetUrl: '',
      sheetTitle: '',
      googleSheets: [{ id: 'sheet-1', title: '', url: '' }],
      contractNumber: `SWIFT-${Math.floor(1000 + Math.random() * 9000)}`,
      assignedTeamMemberIds: [currentUser.id || 'user-1']
    });
  };

  const handleFormDataLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('حجم ملف اللوجو كبير جداً، يرجى اختيار صورة أقل من 5 ميجابايت');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setFormData(prev => ({ ...prev, logoUrl: reader.result as string }));
      showToast('تم تحميل شعار العميل بنجاح 🖼️');
    };
    reader.readAsDataURL(file);
  };

  const handleOpenCreateModal = () => {
    setEditingRenewal(null);
    setFormData({
      clientName: '',
      company: '',
      projectDescription: '',
      phone: '',
      whatsappNumber: '',
      email: '',
      websiteUrl: '',
      logoUrl: '',
      serviceName: 'استضافة وسيرفرات سويفت (2 سيستم + 2 دومين)',
      clientCategories: [],
      planCycle: 'سنوي',
      amount: 2500,
      currency: 'ج.م',
      startDate: new Date().toISOString().split('T')[0],
      renewalDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      status: 'active',
      notes: '',
      managedBy: currentUser.name || 'هدير سعيد',
      sheetUrl: '',
      sheetTitle: '',
      googleSheets: [{ id: 'sheet-1', title: '', url: '' }],
      contractNumber: `SWIFT-${Math.floor(1000 + Math.random() * 9000)}`,
      assignedTeamMemberIds: [currentUser.id || 'user-1']
    });
    setShowAddModal(true);
  };

  const handleOpenEdit = (ren: ClientRenewal) => {
    setEditingRenewal(ren);
    const existingSheets = (ren.googleSheets && ren.googleSheets.length > 0)
      ? ren.googleSheets
      : (ren.sheetUrl ? [{ id: 'sheet-1', title: ren.sheetTitle || 'شيت المتابعة', url: ren.sheetUrl }] : [{ id: 'sheet-1', title: '', url: '' }]);

    setFormData({
      clientName: ren.clientName,
      company: ren.company,
      projectDescription: ren.projectDescription || '',
      phone: ren.phone,
      whatsappNumber: ren.whatsappNumber,
      email: ren.email || '',
      websiteUrl: ren.websiteUrl || '',
      logoUrl: ren.logoUrl || '',
      serviceName: ren.serviceName,
      clientCategories: getClientCategories(ren),
      planCycle: ren.planCycle,
      amount: ren.amount,
      currency: ren.currency,
      startDate: ren.startDate || ren.createdAt || '',
      renewalDate: ren.renewalDate,
      status: ren.status,
      notes: ren.notes || '',
      managedBy: ren.managedBy || 'هدير سعيد',
      sheetUrl: ren.sheetUrl || '',
      sheetTitle: ren.sheetTitle || '',
      googleSheets: existingSheets,
      contractNumber: ren.contractNumber || '',
      assignedTeamMemberIds: ren.assignedTeamMemberIds || []
    });
  };

  // Open Full Client Dossier
  const handleOpenDossier = (client: ClientRenewal) => {
    setSelectedClientForDossier(client);
    setSelectedTeamMemberIdsForClient(client.assignedTeamMemberIds || []);
    setDossierActiveTab('folder');
  };

  // Toggle Team Member visibility for client (إسناد أو إلغاء منشن العميل والمجلد)
  const handleToggleTeamVisibility = (memberId: string) => {
    if (!currentDossierClient) return;
    let baseList = (currentDossierClient.assignedTeamMemberIds || []).filter(id => id !== 'all');
    if (currentDossierClient.assignedTeamMemberIds?.includes('all')) {
      baseList = team.map(m => m.id);
    }
    const isRemoving = baseList.includes(memberId);
    const updated = isRemoving
      ? baseList.filter(id => id !== memberId)
      : [...baseList, memberId];

    // If removing, also remove member from mentionedTeamMemberIds
    const updatedMentions = isRemoving
      ? (currentDossierClient.mentionedTeamMemberIds || []).filter(id => id !== memberId)
      : (currentDossierClient.mentionedTeamMemberIds || []);

    setSelectedTeamMemberIdsForClient(updated);
    updateClientRenewal(currentDossierClient.id, {
      assignedTeamMemberIds: updated,
      mentionedTeamMemberIds: updatedMentions
    });
    assignClientTeam(currentDossierClient.id, updated);
    showToast(isRemoving ? 'تم إلغاء منشن وتعيين العميل وإخفاء الملفات ومواعيد التجديد عنه فوراً 🔒' : 'تم إضافة الموظف لمنشن وتعيين العميل بنجاح ✅');
  };

  // Add Document to Client Folder
  const handleAddFileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentDossierClient || !newFileData.name.trim()) return;

    addClientFile(currentDossierClient.id, {
      name: newFileData.name.trim(),
      category: newFileData.category,
      url: newFileData.url.trim() || '#',
      size: newFileData.size || '1.4 MB',
      type: 'pdf',
      uploadedBy: currentUser.name,
      allowedTeamMemberIds: newFileData.allowedTeamMemberIds
    });

    setNewFileData({
      name: '',
      category: 'عقد',
      url: '',
      size: '1.4 MB',
      allowedTeamMemberIds: []
    });
    setShowAddFileModal(false);
    showToast('تمت إضافة المستند وتحديد صلاحيات الوصول بنجاح 📁');
  };

  // Add Note to Client Dossier
  const handleAddNoteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentDossierClient || !newClientNoteInput.trim()) return;

    addClientNote(currentDossierClient.id, newClientNoteInput.trim());
    setNewClientNoteInput('');
    showToast('تم حفظ الملاحظة في سجل العميل 📝');
  };

  const [timelineClient, setTimelineClient] = useState<ClientRenewal | null>(null);
  const [portalShareClient, setPortalShareClient] = useState<ClientRenewal | null>(null);

  const handleOpenClientPortalShare = (client: ClientRenewal) => {
    let targetClient = client;
    if (!client.portalShareToken) {
      const newToken = generatePortalShareToken();
      updateClientRenewal(client.id, {
        portalShareToken: newToken,
        portalEnabled: true
      });
      targetClient = { ...client, portalShareToken: newToken, portalEnabled: true };
      fetch(apiUrl('/api/renewals'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ renewal: targetClient })
      }).catch(() => {});
    }
    setPortalShareClient(targetClient);
  };

  // Toast notification helper
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(prev => (prev === msg ? null : prev));
    }, 3000);
  };

  // 1-Click Copy Google Sheet link helper (يدعم شيتات متعددة)
  const handleCopySheetLink = (e: React.MouseEvent, client: ClientRenewal, specificUrl?: string) => {
    e.stopPropagation();
    const targetUrl = specificUrl || client.sheetUrl || (client.googleSheets && client.googleSheets[0]?.url);
    if (!targetUrl) {
      showToast('لا يوجد رابط شيت مسجل لهذا العميل حتى الآن');
      return;
    }
    navigator.clipboard.writeText(targetUrl);
    setCopiedSheetId(client.id + (specificUrl || ''));
    showToast('تم نسخ رابط الشيت إلى الحافظة بنجاح! 📋');
    setTimeout(() => setCopiedSheetId(null), 2500);
  };

  // 1-Click Copy Website link helper
  const handleCopyWebsiteLink = (e: React.MouseEvent, client: ClientRenewal) => {
    e.stopPropagation();
    if (!client.websiteUrl) {
      showToast('لا يوجد رابط موقع مسجل لهذا العميل حتى الآن');
      return;
    }
    const targetUrl = client.websiteUrl.startsWith('http') ? client.websiteUrl : `https://${client.websiteUrl}`;
    navigator.clipboard.writeText(targetUrl);
    setCopiedWebsiteId(client.id);
    showToast('تم نسخ رابط موقع العميل إلى الحافظة بنجاح! 🌐');
    setTimeout(() => setCopiedWebsiteId(null), 2500);
  };

  // Open quick sheet, website/logo, and file manager modal (يدعم شيتات جوجل، موقع العميل واللوجو، ورفع الملفات لكامل التيم)
  const handleOpenEditSheet = (e: React.MouseEvent, client: ClientRenewal, initialTab: 'sheets' | 'website_logo' | 'upload_file' = 'sheets') => {
    e.stopPropagation();
    setEditingSheetClient(client);
    setSheetModalTab(initialTab);
    const existing = (client.googleSheets && client.googleSheets.length > 0)
      ? client.googleSheets.map(s => ({ ...s }))
      : (client.sheetUrl ? [{ id: 'sheet-1', title: client.sheetTitle || `شيت متابعة ${client.clientName}`, url: client.sheetUrl }] : [{ id: 'sheet-1', title: `شيت متابعة ${client.clientName}`, url: '' }]);
    setModalSheets(existing);
    setSheetUrlInput(existing[0]?.url || '');
    setSheetTitleInput(existing[0]?.title || `شيت متابعة ${client.clientName}`);
    setClientWebsiteInput(client.websiteUrl || '');
    setClientLogoInput(client.logoUrl || '');
    setUploadedFileItem({
      name: '',
      category: 'بريف فني',
      url: '',
      size: ''
    });
  };

  // Save sheets and sync with team in real time
  const handleSaveSheetLink = () => {
    if (!editingSheetClient) return;
    const validSheets = modalSheets
      .filter(s => s.url.trim() || s.title.trim())
      .map(s => ({
        ...s,
        url: formatExternalUrl(s.url),
        title: s.title.trim() || 'شيت متابعة'
      }));
    const primary = validSheets[0];
    const updates: Partial<ClientRenewal> = {
      googleSheets: validSheets,
      sheetUrl: primary?.url || '',
      sheetTitle: primary?.title || ''
    };
    updateClientRenewal(editingSheetClient.id, updates);
    if (selectedClientForDossier && selectedClientForDossier.id === editingSheetClient.id) {
      setSelectedClientForDossier({
        ...selectedClientForDossier,
        ...updates
      });
    }
    setEditingSheetClient(null);
    showToast('تم حفظ وتحديث شيتات جوجل ومشاركتها مع التيم بنجاح! 📗');
  };

  // Save website and logo for client
  const handleSaveWebsiteAndLogo = () => {
    if (!editingSheetClient) return;
    const updates: Partial<ClientRenewal> = {
      websiteUrl: formatExternalUrl(clientWebsiteInput),
      logoUrl: clientLogoInput.trim()
    };
    updateClientRenewal(editingSheetClient.id, updates);
    if (selectedClientForDossier && selectedClientForDossier.id === editingSheetClient.id) {
      setSelectedClientForDossier({
        ...selectedClientForDossier,
        ...updates
      });
    }
    setEditingSheetClient(null);
    showToast('تم حفظ وتحديث رابط موقع العميل والشعار بنجاح! 🌐🎨');
  };

  // Quick logo file select for modal
  const handleLogoFileSelectChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('حجم ملف اللوجو كبير جداً، يرجى اختيار صورة أقل من 5 ميجابايت');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setClientLogoInput(reader.result as string);
      showToast('تمت قراءة ومعاينة لوجو العميل بنجاح 🖼️');
    };
    reader.readAsDataURL(file);
  };

  // File upload input change
  const handleFileSelectChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const base64Url = reader.result as string;
      const sizeStr = file.size > 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.round(file.size / 1024)} KB`;
      setUploadedFileItem(prev => ({
        ...prev,
        name: prev.name || file.name,
        url: base64Url,
        size: sizeStr
      }));
    };
    reader.readAsDataURL(file);
  };

  // Submit direct file upload
  const handleSaveUploadedFile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSheetClient) return;
    if (!uploadedFileItem.name.trim() || !uploadedFileItem.url) {
      showToast('يرجى اختيار ملف وكتابة اسمه أولاً');
      return;
    }
    const ext = uploadedFileItem.name.split('.').pop()?.toLowerCase() || '';
    const fileType = ext === 'pdf' ? 'pdf' : (ext === 'xlsx' || ext === 'xls') ? 'excel' : 'image';
    addClientFile(editingSheetClient.id, {
      name: uploadedFileItem.name.trim(),
      category: uploadedFileItem.category,
      url: uploadedFileItem.url,
      size: uploadedFileItem.size || '1.2 MB',
      type: fileType,
      uploadedBy: currentUser.name,
      allowedTeamMemberIds: [] // متاح لكامل أعضاء الفريق
    });
    showToast(`تم رفع الملف (${uploadedFileItem.name}) ومشاركته مع كامل التيم بنجاح! 📁`);
    setUploadedFileItem({
      name: '',
      category: 'بريف فني',
      url: '',
      size: ''
    });
  };

  // Compose WhatsApp message link
  const getWhatsAppLink = (ren: ClientRenewal) => {
    const rawNumber = (ren.whatsappNumber || ren.phone).replace(/[^0-9]/g, '');
    const diff = getDaysRemaining(ren.renewalDate);
    const dayText = diff === 0 ? 'اليوم' : diff === 1 ? 'غداً' : `خلال ${diff} أيام`;

    const msg = encodeURIComponent(
      `السلام عليكم ورحمه الله وبركاته أخي ${ren.clientName} المحترم 🌸\nتحية طيبة من فريق سويفت مايند.\n\nنود تذكيركم بموعد تجديد اشتراك خدمتكم:\n📌 الخدمة: ${ren.serviceName}\n📅 موعد التجديد: ${dayText} (بتاريخ ${ren.renewalDate})\n💰 قيمة الاشتراك: ${ren.amount.toLocaleString()} ${ren.currency}\n\nهل ترغب في تأكيد التجديد وتجهيز رابط السداد والفاتورة الضريبية؟ شاكرين لكم ثقتكم الدائمة بنا.`
    );
    return `https://wa.me/${rawNumber}?text=${msg}`;
  };

  // KPI calculations - Current active contracts only
  const totalDueSoon = currentActiveClients.filter(r => {
    if (r.status === 'renewed' || r.status === 'cancelled') return false;
    const diff = getDaysRemaining(r.renewalDate);
    return diff <= 4 && diff >= 0;
  });

  const totalRevenueExpected = currentActiveClients
    .filter(r => r.status !== 'cancelled')
    .reduce((sum, r) => sum + r.amount, 0);

  return (
    <div className="space-y-4 pb-12 animate-in fade-in select-text text-xs">
      {/* 4-DAY URGENT RENEWAL ALERT BANNER (طلب المستخدم: "يقدم لي قبلها بـ 4 أيام تنبيه في عملاء هتجدد") */}
      {totalDueSoon.length > 0 && (
        <div className="bg-gradient-to-r from-amber-500 via-rose-500 to-amber-600 text-white p-4 rounded-2xl shadow-md border border-amber-400 flex flex-col md:flex-row md:items-center justify-between gap-3 animate-in slide-in-from-top">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-white/20 rounded-xl backdrop-blur-xs flex items-center justify-center">
              <Bell className="w-6 h-6 text-white animate-bounce" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-black text-sm sm:text-base">
                  🚨 تنبيه إداري عاجل: يوجد {totalDueSoon.length} عملاء موعد تجديدهم خلال 4 أيام!
                </span>
                <span className="text-[10px] bg-white text-rose-700 font-extrabold px-2 py-0.5 rounded-full shadow-2xs">
                  تنبيه 4 أيام نشط
                </span>
              </div>
              <p className="text-[11px] text-white/90 mt-0.5">
                تواصل فوراً مع العملاء عبر الواتساب لتأكيد سداد اشتراكات السيرفرات، الهوست والدومينات، وباقات الـ SEO وCRM.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => jumpToFilteredClients('due_soon')}
              className="px-3.5 py-1.5 bg-white text-rose-700 hover:bg-rose-50 font-black rounded-xl shadow-xs transition-all cursor-pointer text-xs flex items-center gap-1.5"
            >
              <span>عرض العملاء الـ ({totalDueSoon.length}) المجددين قريباً</span>
              <AlertTriangle className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Role Visibility Indicator Banner (واقدر احط كل عميل يظهر لمين في التيم وكله بيظهر للادمن) */}
      <div className="bg-slate-100 border border-slate-200/80 px-4 py-2.5 rounded-2xl flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-emerald-600" />
          <span className="font-bold text-slate-800">
            {isManager
              ? 'صلاحيات الأدمن العام 🔒: تظهر جميع ملفات واشتراكات العملاء وفولدراتهم لكافة أعضاء الفريق دون حجب.'
              : `حساب الموظف (${currentUser.name}) 👤: تظهر لك فقط ملفات وفولدرات العملاء المصرح لك برؤيتها.`}
          </span>
        </div>
        <span className="text-[11px] font-mono font-bold bg-white px-2.5 py-0.5 rounded-lg border border-slate-200 text-slate-600">
          المعروض: {filteredRenewals.length} من أصل {currentActiveClients.length} عميل حالي
        </span>
      </div>

      {/* TOP HEADER & ACTION BAR (اي حاجة في الموقع فييها اضافة او حذف او تعديل من فوق) */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-blue-50 text-blue-600 border border-blue-200">
            <Calendar className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">
                مواعيد تجديد اشتراكات العملاء والسيرفرات
              </h1>
              <span className="text-[10px] bg-blue-100 text-blue-800 font-bold px-2 py-0.5 rounded-full font-mono">
                Client Renewals Hub
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              متابعة مواعيد استحقاق تجديد الهوست، الـ 2 دومين، باقات الذكاء الاصطناعي GEO، ونظام السيلز مع نظام تنبيهات ذكي قبل 4 أيام.
            </p>
          </div>
        </div>

        {/* TOP CONTROLS: إضافة | تعديل | حذف (من فوق مباشرة) */}
        <div className="flex flex-wrap items-center gap-2">
          {/* 1. ➕ إضافة من فوق */}
          <button
            onClick={handleOpenCreateModal}
            className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow-xs transition-all cursor-pointer text-xs"
            title="إضافة عميل وموعد تجديد جديد"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>+ إضافة اشتراك / تجديد عميل</span>
          </button>

          {/* الانتقال إلى العقود الموقوفة */}
          <button
            onClick={() => setActiveTab('suspended_contracts')}
            className="flex items-center gap-1.5 px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold rounded-xl transition-all cursor-pointer text-xs shadow-2xs"
            title="الانتقال إلى قسم العقود الموقوفة لمعاينة العملاء وأسباب الإيقاف"
          >
            <PauseCircle className="w-4 h-4 text-amber-600" />
            <span>عقود موقفه ({suspendedContracts.length})</span>
          </button>

          {/* 2. ✏️ تعديل من فوق */}
          {selectedIds.length === 1 && (
            <button
              onClick={() => {
                const target = clientRenewals.find(r => r.id === selectedIds[0]);
                if (target) handleOpenEdit(target);
              }}
              className="flex items-center gap-1.5 px-3 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-bold rounded-xl transition-all cursor-pointer text-xs"
              title="تعديل بيانات الاشتراك المحدد"
            >
              <Edit3 className="w-3.5 h-3.5 text-indigo-600" />
              <span>تعديل المحدد</span>
            </button>
          )}

          {/* 3. 🗑️ حذف من فوق */}
          {selectedIds.length > 0 && (
            <button
              onClick={() => {
                setDeleteConfirmModal({
                  isBulk: true,
                  title: `حذف ${selectedIds.length} اشتراك محدد`
                });
              }}
              className="flex items-center gap-1.5 px-3 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl shadow-xs transition-all cursor-pointer text-xs animate-in fade-in"
              title="حذف الاشتراكات المحددة"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>حذف المحدد ({selectedIds.length})</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Overview Ribbon — Clickable quick filters */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {(() => {
          const isListView = activeRenewalSubTab === 'client_dossiers' || activeRenewalSubTab === 'renewals_list';
          const isAllActive = isListView && statusFilter === 'all' && activeRenewalSubTab === 'client_dossiers';
          const isDueSoonActive = isListView && statusFilter === 'due_soon';
          const isRevenueActive = activeRenewalSubTab === 'renewals_list' && statusFilter === 'all';
          const isOverdueActive = isListView && statusFilter === 'overdue';
          const overdueCount = currentActiveClients.filter(
            r => getDaysRemaining(r.renewalDate) < 0 && r.status !== 'renewed'
          ).length;

          return (
            <>
              <button
                type="button"
                data-testid="kpi-card-all"
                aria-pressed={isAllActive}
                onClick={() => jumpToFilteredClients('all', 'client_dossiers')}
                className={`bg-white p-3.5 rounded-xl border text-right transition-all cursor-pointer hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 group ${
                  isAllActive
                    ? 'border-slate-900 ring-2 ring-slate-900/15 shadow-sm'
                    : 'border-slate-200/90 shadow-2xs hover:border-slate-400'
                }`}
                title="اضغط لعرض كافة اشتراكات العملاء الحالية"
              >
                <div className="flex items-center justify-between gap-1 text-slate-400 font-bold text-[11px]">
                  <span className="truncate">إجمالي اشتراكات العملاء الحالية</span>
                </div>
                <div className="text-2xl font-black text-slate-900 mt-1">{currentActiveClients.length} عميل</div>
                <div className="text-[10px] text-slate-500 mt-0.5 flex items-center justify-between gap-1">
                  <span className="truncate">العقود النشطة والحالية (دون الموقوفة)</span>
                  <span className={`shrink-0 font-black ${isAllActive ? 'text-slate-900' : 'text-slate-400 group-hover:text-slate-700'}`}>
                    {isAllActive ? 'مُفعّل ✓' : 'عرض ←'}
                  </span>
                </div>
              </button>

              <button
                type="button"
                data-testid="kpi-card-due-soon"
                aria-pressed={isDueSoonActive}
                onClick={() => jumpToFilteredClients('due_soon')}
                className={`bg-amber-50/40 p-3.5 rounded-xl border text-right transition-all cursor-pointer hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 group ${
                  isDueSoonActive
                    ? 'border-amber-500 ring-2 ring-amber-400/50 bg-amber-50 shadow-sm'
                    : 'border-amber-200 shadow-2xs hover:border-amber-400'
                }`}
                title="اضغط لعرض الاشتراكات التي ستتجدد خلال 4 أيام"
              >
                <div className="text-amber-800 font-bold text-[11px] flex items-center gap-1">
                  <Bell className="w-3.5 h-3.5 text-amber-600 animate-pulse shrink-0" />
                  <span className="truncate">تجديد خلال 4 أيام (تنبيه!)</span>
                </div>
                <div className="text-2xl font-black text-amber-600 mt-1">{totalDueSoon.length} اشتراك</div>
                <div className="text-[10px] text-amber-700 mt-0.5 font-bold flex items-center justify-between gap-1">
                  <span className="truncate">يستحق التواصل العاجل</span>
                  <span className="shrink-0 font-black text-amber-800">
                    {isDueSoonActive ? 'مُفعّل ✓' : 'عرض ←'}
                  </span>
                </div>
              </button>

              {isManager && (
                <button
                  type="button"
                  data-testid="kpi-card-revenue"
                  aria-pressed={isRevenueActive}
                  onClick={() => jumpToFilteredClients('all', 'renewals_list')}
                  className={`bg-white p-3.5 rounded-xl border text-right transition-all cursor-pointer hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 group ${
                    isRevenueActive
                      ? 'border-emerald-500 ring-2 ring-emerald-400/40 shadow-sm'
                      : 'border-slate-200/90 shadow-2xs hover:border-emerald-400'
                  }`}
                  title="اضغط لفتح قائمة مواعيد التجديد والمبالغ التفصيلية"
                >
                  <div className="text-slate-400 font-bold text-[11px] truncate">إجمالي إيراد التجديدات المتوقع</div>
                  <div className="text-2xl font-black text-emerald-600 mt-1">
                    {totalRevenueExpected.toLocaleString()} ج.م
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5 flex items-center justify-between gap-1">
                    <span className="truncate">عبر العقود السنوية والشهرية (خاص بالأدمن)</span>
                    <span className={`shrink-0 font-black ${isRevenueActive ? 'text-emerald-700' : 'text-emerald-600/80 group-hover:text-emerald-700'}`}>
                      {isRevenueActive ? 'مُفعّل ✓' : 'التفاصيل ←'}
                    </span>
                  </div>
                </button>
              )}

              <button
                type="button"
                data-testid="kpi-card-overdue"
                aria-pressed={isOverdueActive}
                onClick={() => jumpToFilteredClients('overdue')}
                className={`bg-white p-3.5 rounded-xl border text-right transition-all cursor-pointer hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 group ${
                  isOverdueActive
                    ? 'border-rose-500 ring-2 ring-rose-400/45 bg-rose-50/40 shadow-sm'
                    : 'border-slate-200/90 shadow-2xs hover:border-rose-400'
                }`}
                title="اضغط لعرض الاشتراكات المتأخرة عن السداد"
              >
                <div className="text-slate-400 font-bold text-[11px] truncate">اشتراكات متأخرة عن السداد</div>
                <div className="text-2xl font-black text-rose-600 mt-1">{overdueCount}</div>
                <div className="text-[10px] text-slate-500 mt-0.5 flex items-center justify-between gap-1">
                  <span className="truncate">بانتظار تحصيل المستحقات</span>
                  <span className={`shrink-0 font-black ${isOverdueActive ? 'text-rose-700' : 'text-rose-600/85 group-hover:text-rose-700'}`}>
                    {isOverdueActive ? 'مُفعّل ✓' : 'عرض ←'}
                  </span>
                </div>
              </button>
            </>
          );
        })()}
      </div>

      {/* 6 CORE MODES SWITCHER BAR (تاسكات الحسابات ومتابعة الإنجاز + ملفات العملاء والشيتات للتيم + مواعيد التجديد وتنبيهات 4 أيام + تاريخ كل اكونت + عروض الكوتشن + طلبات سويفت) */}
      <div className="bg-white p-2.5 rounded-2xl border border-slate-200/90 shadow-2xs overflow-x-auto scrollbar-none">
        <div className="flex items-center bg-slate-100 p-1 rounded-xl text-xs font-bold min-w-max gap-1">
          {/* SubTab 0: تاسكات الحسابات الشهرية ومتابعة الإنجاز */}
          <button
            onClick={() => setActiveRenewalSubTab('account_tasks')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg transition-all cursor-pointer font-bold ${
              activeRenewalSubTab === 'account_tasks'
                ? 'bg-blue-600 text-white shadow-2xs font-black'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CheckSquare className="w-4 h-4 text-blue-300" />
            <span>تاسكات الحسابات ومتابعة الإنجاز 📋</span>
            <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${activeRenewalSubTab === 'account_tasks' ? 'bg-white text-blue-900' : 'bg-blue-100 text-blue-800'}`}>
              معدل الإنجاز والتسليم
            </span>
          </button>

          {/* SubTab 1: ملفات العملاء والشيتات (Google Sheets) لسهولة وصول التيم */}
          <button
            onClick={() => setActiveRenewalSubTab('client_dossiers')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg transition-all cursor-pointer font-bold ${
              activeRenewalSubTab === 'client_dossiers'
                ? 'bg-emerald-600 text-white shadow-2xs font-black'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-300" />
            <span>ملفات العملاء وشيتات المتابعة (للتيم) 📗</span>
            <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${activeRenewalSubTab === 'client_dossiers' ? 'bg-white text-emerald-900' : 'bg-emerald-100 text-emerald-800'}`}>
              {activeClientsPool.length} عميل
            </span>
          </button>

          <button
            onClick={() => setActiveRenewalSubTab('renewals_list')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg transition-all cursor-pointer ${
              activeRenewalSubTab === 'renewals_list'
                ? 'bg-blue-600 text-white shadow-2xs font-black'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>مواعيد التجديد وتنبيهات الـ 4 أيام</span>
            {totalDueSoon.length > 0 && (
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${activeRenewalSubTab === 'renewals_list' ? 'bg-amber-400 text-slate-900' : 'bg-rose-500 text-white animate-pulse'}`}>
                {totalDueSoon.length} تجديد عاجل
              </span>
            )}
          </button>

          {isManager && (
            <button
              onClick={() => setActiveRenewalSubTab('timeline')}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg transition-all cursor-pointer ${
                activeRenewalSubTab === 'timeline'
                  ? 'bg-indigo-600 text-white shadow-2xs font-black'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="w-4 h-4 text-indigo-400" />
              <span>سجل وتاريخ كل اكونت من ساعات اشترك وجدد (للأدمن 🔒)</span>
            </button>
          )}

          <button
            onClick={() => setActiveRenewalSubTab('coaching_offers')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg transition-all cursor-pointer ${
              activeRenewalSubTab === 'coaching_offers'
                ? 'bg-rose-600 text-white shadow-2xs font-black'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Gift className="w-4 h-4 text-pink-400" />
            <span>تنبيهات الكوتشن والعروض لإرسالها للعملاء 📣</span>
            <span className="text-[10px] bg-rose-100 text-rose-800 px-1.5 py-0.2 rounded-full font-bold">
              {coachingOffers.length} قوالب
            </span>
          </button>

          <button
            onClick={() => setActiveRenewalSubTab('swift_accounts')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg transition-all cursor-pointer ${
              activeRenewalSubTab === 'swift_accounts'
                ? 'bg-amber-600 text-white shadow-2xs font-black'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Zap className="w-4 h-4 text-amber-500" />
            <span>طلبات واكونتات سويفت ⚡</span>
          </button>

          {isStrictAdmin && (
            <>
              <button
                onClick={() => setActiveRenewalSubTab('content_calendar')}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg transition-all cursor-pointer ${
                  activeRenewalSubTab === 'content_calendar'
                    ? 'bg-indigo-600 text-white shadow-2xs font-black'
                    : 'text-indigo-700 bg-indigo-50/70 hover:bg-indigo-100'
                }`}
              >
                <Calendar className="w-4 h-4" />
                <span>تقويم المحتوى والموافقات</span>
              </button>

              <button
                onClick={() => setActiveRenewalSubTab('revisions')}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg transition-all cursor-pointer ${
                  activeRenewalSubTab === 'revisions'
                    ? 'bg-rose-600 text-white shadow-2xs font-black'
                    : 'text-rose-700 bg-rose-50/70 hover:bg-rose-100'
                }`}
              >
                <RotateCcw className="w-4 h-4" />
                <span>عداد التعديلات 🔒</span>
              </button>

              <button
                onClick={() => setActiveRenewalSubTab('credentials_vault')}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg transition-all cursor-pointer ${
                  activeRenewalSubTab === 'credentials_vault'
                    ? 'bg-slate-900 text-white shadow-2xs font-black'
                    : 'text-slate-800 bg-slate-200/70 hover:bg-slate-300/70'
                }`}
              >
                <KeyRound className="w-4 h-4" />
                <span>خزنة حسابات العملاء 🔒</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* ================= MODE: ACCOUNT MONTHLY TASKS & DELIVERABLES TRACKER (تاسكات الشهر ومتابعة الإنجاز لكل اكونت) ================= */}
      {activeRenewalSubTab === 'account_tasks' && (
        <div className="animate-in fade-in">
          <AccountMonthlyTasksTracker onOpenClientDossier={handleOpenDossier} />
        </div>
      )}

      {/* ================= MODE: CLIENT DOSSIERS & SHEETS (ملف كل عميل بتفاصيله ولينك الشيت لسهولة الوصول للتيم) ================= */}
      {activeRenewalSubTab === 'client_dossiers' && (
        <div id="renewals-results-anchor" className="space-y-4 animate-in fade-in scroll-mt-24">
          {/* Top Banner & Search */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <FileSpreadsheet className="w-6 h-6 text-emerald-600" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base sm:text-lg font-black text-slate-900">
                      {isManager
                        ? 'إدارة ملفات العملاء وتوزيعها على الفريق (شيتات وملفات المشاريع)'
                        : `قائمة العملاء المخصصين لك (${activeClientsPool.length} عميل)`}
                    </h2>
                    <span className="text-[10px] bg-emerald-100 text-emerald-800 font-extrabold px-2.5 py-0.5 rounded-full font-mono">
                      {isManager ? 'إدارة الأدمن والتحكم 🔒' : 'العملاء المسندين لحسابك فقط 👤'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {isManager
                      ? 'إدارة وتوزيع العملاء على الموظفين، تحديد وصف ومرفقات كل مشروع، والتحكم في ظهور الملفات لكل موظف.'
                      : 'قائمة العملاء المسندين إليك من قبل الإدارة مع وصف المشروع والمستندات المصرح لك بالاطلاع عليها.'}
                  </p>
                </div>
              </div>

              {isManager && (
                <button
                  onClick={handleOpenCreateModal}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-xs transition-all cursor-pointer text-xs shrink-0 self-start sm:self-auto"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                  <span>+ إضافة عميل ومشروع جديد</span>
                </button>
              )}
            </div>

            {/* Filter and Search Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  onClick={() => setStatusFilter('all')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                    statusFilter === 'all'
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  كافة العملاء ({activeClientsPool.length})
                </button>
                <button
                  onClick={() => setStatusFilter('due_soon')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-1 ${
                    statusFilter === 'due_soon'
                      ? 'bg-amber-600 text-white shadow-2xs'
                      : 'bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>تجديد خلال 4 أيام ({totalDueSoon.length})</span>
                </button>
                <button
                  onClick={() => setStatusFilter('active')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                    statusFilter === 'active'
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200'
                  }`}
                >
                  ساري
                </button>
                <button
                  onClick={() => setStatusFilter('overdue')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                    statusFilter === 'overdue'
                      ? 'bg-rose-600 text-white shadow-2xs'
                      : 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200'
                  }`}
                >
                  متأخر
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <div
                  className="hidden xl:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200 shrink-0"
                  role="group"
                  aria-label="اختيار عدد الأعمدة"
                >
                  <button
                    type="button"
                    data-testid="dossiers-cols-3-btn"
                    onClick={() => setDossiersGridCols(3)}
                    aria-pressed={dossiersGridCols === 3}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                      dossiersGridCols === 3
                        ? 'bg-white text-emerald-700 shadow-2xs ring-1 ring-emerald-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                    title="عرض البطاقات في 3 أعمدة على الشاشات الكبيرة"
                  >
                    <Columns3 className="w-3.5 h-3.5 shrink-0" />
                    <span>3 أعمدة</span>
                  </button>
                  <button
                    type="button"
                    data-testid="dossiers-cols-2-btn"
                    onClick={() => setDossiersGridCols(2)}
                    aria-pressed={dossiersGridCols === 2}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                      dossiersGridCols === 2
                        ? 'bg-white text-emerald-700 shadow-2xs ring-1 ring-emerald-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                    title="عرض البطاقات في عمودين بمساحة أوسع"
                  >
                    <Columns2 className="w-3.5 h-3.5 shrink-0" />
                    <span>عمودين</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => exportClientsToExcel(activeClientsPool, isManager)}
                  className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shadow-2xs hover:scale-102 shrink-0 whitespace-nowrap"
                  title="تصدير كشف العملاء وشيتات المتابعة بصيغة ملف إكسيل (.xlsx)"
                >
                  <FileSpreadsheet className="w-4 h-4 text-white shrink-0" />
                  <span>تصدير إكسيل (Excel) 📗</span>
                </button>

                <div className="relative w-full sm:w-64">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="بحث باسم العميل، الشركة، الخدمة، أو الشيت..."
                    className="w-full bg-slate-50 pr-8 pl-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:bg-white focus:outline-none focus:border-emerald-500 font-bold"
                  />
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-2.5" />
                </div>
              </div>
            </div>

            {/* تصنيف العملاء: عملاء سيو / عملاء سوشال ميديا / عملاء مواقع */}
            <div className="pt-2.5 border-t border-slate-100 flex items-center gap-2 flex-wrap text-xs">
              <span className="font-extrabold text-slate-700 flex items-center gap-1.5 shrink-0">
                <Tag className="w-3.5 h-3.5 text-emerald-600" />
                <span>تصنيف العملاء:</span>
              </span>
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`px-3 py-1.5 rounded-xl font-bold border transition-all cursor-pointer ${
                  categoryFilter === 'all'
                    ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                    : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                }`}
              >
                كل التصنيفات ({activeClientsPool.length})
              </button>
              {CLIENT_CATEGORY_LIST.map(cat => {
                const count = activeClientsPool.filter(c => getClientCategories(c).includes(cat.id)).length;
                const isActive = categoryFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(cat.id)}
                    className={`px-3 py-1.5 rounded-xl font-bold border transition-all cursor-pointer flex items-center gap-1.5 ${
                      isActive ? cat.pillActiveClass : cat.pillIdleClass
                    }`}
                  >
                    <span>{cat.label}</span>
                    <span className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full font-black ${
                      isActive ? 'bg-white/25 text-white' : 'bg-white text-slate-800'
                    }`}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* شريط تصفية وتوزيع العملاء حسب كل موظف (للأدمن لعرض عملاء كل موظف والأعداد الفعلية) */}
            {isManager && (
              <div className="pt-2.5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-extrabold text-slate-700 flex items-center gap-1.5 shrink-0">
                    <Users className="w-4 h-4 text-indigo-600" />
                    <span>عملاء كل موظف (التحكم والتوزيع):</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setEmployeeFilter('all')}
                    className={`px-2.5 py-1 rounded-xl font-bold transition-all cursor-pointer ${
                      employeeFilter === 'all'
                        ? 'bg-indigo-600 text-white shadow-2xs font-black'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                    }`}
                  >
                    الكل ({currentActiveClients.length})
                  </button>
                  {team.map(member => {
                    const empClientsCount = currentActiveClients.filter(c =>
                      (c.assignedTeamMemberIds || []).includes(member.id) ||
                      c.managedBy === member.name ||
                      c.managedBy === member.id
                    ).length;
                    return (
                      <button
                        key={member.id}
                        type="button"
                        onClick={() => setEmployeeFilter(member.id)}
                        className={`px-2.5 py-1 rounded-xl font-bold transition-all cursor-pointer flex items-center gap-1.5 border ${
                          employeeFilter === member.id
                            ? 'bg-indigo-600 text-white border-indigo-700 shadow-2xs font-black'
                            : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                        title={`عرض عملاء ${member.name} (${empClientsCount} عميل)`}
                      >
                        <img src={member.avatar} alt={member.name} className="w-4 h-4 rounded-full object-cover shrink-0" />
                        <span>{member.name}</span>
                        <span className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full font-black ${
                          employeeFilter === member.id
                            ? 'bg-white text-indigo-900'
                            : empClientsCount > 0
                            ? 'bg-indigo-100 text-indigo-800'
                            : 'bg-slate-100 text-slate-500'
                        }`}>
                          {empClientsCount}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Dossiers Grid — Responsive 1 col (mobile), 2 cols (tablet), and user-selected 2 or 3 cols (desktop) */}
          <div
            data-testid="dossiers-grid"
            className={`grid grid-cols-1 md:grid-cols-2 gap-4 ${
              dossiersGridCols === 3 ? 'xl:grid-cols-3' : ''
            }`}
          >
            {filteredRenewals.length === 0 ? (
              <div className="col-span-full bg-white p-12 text-center rounded-2xl border border-slate-200 space-y-3">
                <Folder className="w-12 h-12 text-slate-300 mx-auto" />
                <h3 className="text-sm font-black text-slate-800">
                  {isManager
                    ? 'لا توجد ملفات عملاء مطابقة للتصفية الحالية'
                    : 'لم يتم إسناد أي عملاء لحسابك حالياً (0 عميل)'}
                </h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                  {isManager
                    ? 'يمكنك تغيير الموظف المحدد في الفلتر أو النقر على "+ إضافة عميل ومشروع جديد" لتسجيل عميل جديد وتوزيعه.'
                    : 'عندما يقوم الأدمن بتخصيص عملاء لك، ستظهر تفاصيل المشروع، الملفات المصرح بها، وشيتات جوجل الخاصة بهم هنا مباشرة.'}
                </p>
              </div>
            ) : (
              filteredRenewals.map(client => {
                const diff = getDaysRemaining(client.renewalDate);
                const isDueSoon = diff <= 4 && diff >= 0 && client.status !== 'renewed';
                const isOverdue = diff < 0 && client.status !== 'renewed';
                const isCopied = copiedSheetId === client.id;

                return (
                  <div
                    key={client.id}
                    className="min-w-0 overflow-hidden bg-white rounded-2xl border border-slate-200/90 shadow-2xs hover:shadow-md transition-all p-4 flex flex-col gap-3.5 group relative hover:border-emerald-300"
                  >
                    <div>
                      {/* Top Row: Client Name, Company, Status */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          {client.logoUrl ? (
                            <div
                              onClick={e => handleOpenEditSheet(e, client, 'website_logo')}
                              className="w-11 h-11 rounded-xl bg-white border border-slate-200/90 shadow-2xs flex items-center justify-center p-1 shrink-0 cursor-pointer relative group/logo overflow-hidden"
                              title="شعار العميل - انقر للتعديل أو التغيير"
                            >
                              <img
                                src={client.logoUrl}
                                alt={client.clientName}
                                className="w-full h-full object-contain"
                              />
                              <div className="absolute inset-0 bg-slate-900/60 rounded-xl flex items-center justify-center opacity-0 group-hover/logo:opacity-100 transition-opacity text-white text-[9px] font-bold">
                                تعديل
                              </div>
                            </div>
                          ) : (
                            <div
                              onClick={e => handleOpenEditSheet(e, client, 'website_logo')}
                              className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white flex items-center justify-center font-black text-base shadow-xs shrink-0 cursor-pointer relative group/avatar"
                              title="انقر لإضافة لوجو وشعار للعميل"
                            >
                              <span>{client.clientName.charAt(0)}</span>
                              <div className="absolute inset-0 bg-slate-900/70 rounded-xl flex items-center justify-center opacity-0 group-hover/avatar:opacity-100 transition-opacity text-white text-[9px] font-bold">
                                + لوجو
                              </div>
                            </div>
                          )}
                          <div>
                            <h3
                              onClick={() => setSelectedClientForDossier(client)}
                              className="font-black text-sm text-slate-900 group-hover:text-emerald-700 cursor-pointer transition-colors leading-snug"
                              title="انقر لفتح ملف العميل الكامل"
                            >
                              {client.clientName}
                            </h3>
                            <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5 mt-0.5 flex-wrap">
                              <span className="flex items-center gap-1">
                                <Building className="w-3 h-3 text-slate-400" />
                                <span>{client.company}</span>
                              </span>
                              {client.websiteUrl && (
                                <a
                                  href={formatExternalUrl(client.websiteUrl)}
                                  target="_blank"
                                  rel="noreferrer"
                                  onClick={e => e.stopPropagation()}
                                  className="inline-flex items-center gap-1 text-[10px] text-sky-700 hover:text-sky-900 bg-sky-50 hover:bg-sky-100 px-1.5 py-0.2 rounded border border-sky-200 transition-colors"
                                  title={`زيارة موقع العميل: ${client.websiteUrl}`}
                                >
                                  <Globe className="w-2.5 h-2.5 text-sky-600" />
                                  <span>الموقع ↗</span>
                                </a>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Status Badge */}
                        <div className="shrink-0 text-left">
                          {client.status === 'renewed' ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              <span>مجدد</span>
                            </span>
                          ) : isDueSoon ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-black bg-amber-500 text-white px-2 py-0.5 rounded-full shadow-2xs animate-pulse">
                              <AlertTriangle className="w-3 h-3 text-white" />
                              <span>🚨 تجديد {diff} يوم!</span>
                            </span>
                          ) : isOverdue ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-rose-100 text-rose-800 px-2 py-0.5 rounded-full">
                              <span>متأخر {Math.abs(diff)} يوم</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full">
                              <span>ساري ({diff} يوم)</span>
                            </span>
                          )}
                          {client.contractNumber && (
                            <div className="text-[9px] font-mono text-slate-400 mt-1 text-left">
                              {client.contractNumber}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Client Service Category Badges (عملاء سيو / سوشال ميديا / مواقع) */}
                      {(() => {
                        const cats = getClientCategories(client);
                        return (
                          <div className="mt-2.5 flex items-center gap-1.5 flex-wrap">
                            {cats.length > 0 ? (
                              cats.map(catId => {
                                const cat = CLIENT_SERVICE_CATEGORIES[catId];
                                return (
                                  <span
                                    key={catId}
                                    className={`inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-lg border ${cat.badgeClass}`}
                                  >
                                    <Tag className="w-2.5 h-2.5" />
                                    <span>{cat.label}</span>
                                  </span>
                                );
                              })
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-lg border bg-slate-100 text-slate-600 border-slate-200">
                                <Tag className="w-2.5 h-2.5" />
                                <span>غير مصنف</span>
                              </span>
                            )}
                          </div>
                        );
                      })()}

                      {/* 📗 GOOGLE SHEET BOX (طلب المستخدم: علامة + لإضافة أكثر من شيت لسهولة وصول التيم) */}
                      {(() => {
                        const sheetsList = (client.googleSheets && client.googleSheets.length > 0)
                          ? client.googleSheets.filter(s => s.url || s.title)
                          : (client.sheetUrl ? [{ id: 'sheet-default', title: client.sheetTitle || 'شيت المتابعة الرئيسي', url: client.sheetUrl }] : []);

                        return (
                          <div className="mt-3 bg-gradient-to-br from-emerald-50/90 to-teal-50/70 border-2 border-emerald-300/80 rounded-xl p-3 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                              <span className="font-extrabold text-emerald-950 flex items-center gap-1.5 min-w-0">
                                <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                                <span className="truncate">شيت المتابعة (Google Sheet):</span>
                                {sheetsList.length > 1 && (
                                  <span className="text-[10px] bg-emerald-200 text-emerald-950 font-black px-1.5 py-0.5 rounded-full shrink-0 whitespace-nowrap">
                                    {sheetsList.length} شيتات
                                  </span>
                                )}
                              </span>
                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={e => handleOpenEditSheet(e, client, 'sheets')}
                                  className="text-[10px] font-bold text-emerald-800 hover:text-emerald-950 underline cursor-pointer flex items-center gap-0.5 bg-white/70 px-1.5 py-0.5 rounded-md border border-emerald-200 whitespace-nowrap shrink-0"
                                  title="إدارة أو إضافة شيتات أخرى لهذا العميل"
                                >
                                  <Plus className="w-3 h-3 shrink-0" />
                                  <span>{sheetsList.length > 0 ? 'تعديل / + شيت' : '+ شيت'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={e => handleOpenEditSheet(e, client, 'upload_file')}
                                  className="text-[10px] font-bold text-amber-800 hover:text-amber-950 underline cursor-pointer flex items-center gap-0.5 bg-white/70 px-1.5 py-0.5 rounded-md border border-amber-200 whitespace-nowrap shrink-0"
                                  title="رفع فايل أو مستند مباشر للعميل"
                                >
                                  <Upload className="w-3 h-3 shrink-0" />
                                  <span>+ رفع فايل 📎</span>
                                </button>
                              </div>
                            </div>

                            {sheetsList.length > 0 ? (
                              <div className="space-y-2">
                                {sheetsList.map((sheet, sIdx) => {
                                  const isSheetCopied = copiedSheetId === (client.id + (sheet.url || ''));
                                  return (
                                    <div key={sheet.id || sIdx} className="bg-white/90 p-2 rounded-xl border border-emerald-200/90 shadow-2xs space-y-1.5">
                                      <div className="text-[11px] font-extrabold text-slate-800 truncate" title={sheet.title || sheet.url}>
                                        {sheet.title || `شيت متابعة ${sIdx + 1}`}
                                      </div>

                                      <div className="flex items-center gap-1.5 pt-0.5">
                                        {sheet.url ? (
                                          <a
                                            href={formatExternalUrl(sheet.url)}
                                            target="_blank"
                                            rel="noreferrer"
                                            onClick={e => e.stopPropagation()}
                                            className="flex-1 min-w-0 py-1.5 px-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-black shadow-xs transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                                            title="فتح شيت جوجل الخاص بالعميل في نافذة جديدة"
                                          >
                                            <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                                            <span className="truncate">فتح الشيت الآن (Google Sheets) ↗</span>
                                          </a>
                                        ) : (
                                          <span className="flex-1 text-[11px] text-slate-400 italic py-1">لا يوجد رابط مسجل</span>
                                        )}

                                        {sheet.url && (
                                          <button
                                            type="button"
                                            onClick={e => handleCopySheetLink(e, client, sheet.url)}
                                            className={`p-1.5 rounded-lg border text-xs font-bold transition-all cursor-pointer flex items-center justify-center shrink-0 ${
                                              isSheetCopied
                                                ? 'bg-emerald-200 text-emerald-900 border-emerald-400'
                                                : 'bg-white hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                                            }`}
                                            title="نسخ رابط هذا الشيت"
                                          >
                                            {isSheetCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={e => handleOpenEditSheet(e, client, 'sheets')}
                                className="w-full py-2 px-3 bg-white hover:bg-emerald-100/50 border border-dashed border-emerald-300 rounded-lg text-xs font-bold text-emerald-800 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>+ إضافة رابط شيت جوجل لهذا العميل</span>
                              </button>
                            )}
                          </div>
                        );
                      })()}

                      {/* 🌐 CLIENT WEBSITE & LOGO BOX (طلب المستخدم: إضافة لينك موقع العميل واللوجو زي الشيتات) */}
                      <div className="mt-2.5 bg-gradient-to-br from-sky-50/90 to-blue-50/70 border-2 border-sky-300/80 rounded-xl p-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                          <span className="font-extrabold text-sky-950 flex items-center gap-1.5 min-w-0">
                            <Globe className="w-4 h-4 text-sky-600 shrink-0" />
                            <span className="truncate">موقع العميل (الويب سايت):</span>
                            {client.websiteUrl && (
                              <span className="text-[10px] bg-sky-200 text-sky-950 font-black px-1.5 py-0.5 rounded-full shrink-0 whitespace-nowrap">
                                نشط 🌐
                              </span>
                            )}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={e => handleOpenEditSheet(e, client, 'website_logo')}
                              className="text-[10px] font-bold text-sky-800 hover:text-sky-950 underline cursor-pointer flex items-center gap-0.5 bg-white/70 px-1.5 py-0.5 rounded-md border border-sky-200 whitespace-nowrap shrink-0"
                              title="تعديل رابط موقع العميل أو الشعار"
                            >
                              <Plus className="w-3 h-3 shrink-0" />
                              <span>{client.websiteUrl || client.logoUrl ? 'تعديل / + لوجو وموقع' : '+ لوجو وموقع'}</span>
                            </button>
                          </div>
                        </div>

                        {client.websiteUrl ? (
                          <div className="bg-white/90 p-2 rounded-xl border border-sky-200/90 shadow-2xs space-y-1.5">
                            <div className="text-[11px] font-extrabold text-slate-800 truncate flex items-center gap-1.5 dir-ltr text-left" title={client.websiteUrl}>
                              <Globe className="w-3 h-3 text-sky-500 shrink-0" />
                              <span className="truncate">{client.websiteUrl.replace(/^https?:\/\//i, '')}</span>
                            </div>

                            <div className="flex items-center gap-1.5 pt-0.5">
                              <a
                                href={formatExternalUrl(client.websiteUrl)}
                                target="_blank"
                                rel="noreferrer"
                                onClick={e => e.stopPropagation()}
                                className="flex-1 min-w-0 py-1.5 px-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-black shadow-xs transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                                title="فتح موقع العميل في نافذة جديدة"
                              >
                                <Globe className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">فتح الموقع (الويب سايت) ↗</span>
                              </a>

                              <button
                                type="button"
                                onClick={e => handleCopyWebsiteLink(e, client)}
                                className={`p-1.5 rounded-lg border text-xs font-bold transition-all cursor-pointer flex items-center justify-center shrink-0 ${
                                  copiedWebsiteId === client.id
                                    ? 'bg-sky-200 text-sky-900 border-sky-400'
                                    : 'bg-white hover:bg-sky-100 text-sky-800 border-sky-200'
                                }`}
                                title="نسخ رابط الموقع"
                              >
                                {copiedWebsiteId === client.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={e => handleOpenEditSheet(e, client, 'website_logo')}
                            className="w-full py-2 px-3 bg-white hover:bg-sky-100/50 border border-dashed border-sky-300 rounded-lg text-xs font-bold text-sky-800 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>+ إضافة رابط الموقع الإلكتروني (الويب سايت) واللوجو</span>
                          </button>
                        )}
                      </div>

                      {/* 📁 UPLOADED FILES LIST ON CARD */}
                      {client.folderFiles && client.folderFiles.length > 0 && (
                        <div className="mt-2.5 bg-amber-50/80 border border-amber-200/90 rounded-xl p-2.5 space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-extrabold text-amber-950 flex items-center gap-1.5">
                              <Paperclip className="w-3.5 h-3.5 text-amber-700" />
                              <span>المستندات والملفات المرفوعة:</span>
                              <span className="text-[10px] bg-amber-200 text-amber-950 font-black px-1.5 py-0.2 rounded-full">
                                {client.folderFiles.length} ملف
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={e => handleOpenEditSheet(e, client, 'upload_file')}
                              className="text-[10px] font-bold text-amber-800 hover:text-amber-950 underline cursor-pointer flex items-center gap-0.5"
                            >
                              <Upload className="w-3 h-3" />
                              <span>+ رفع فايل</span>
                            </button>
                          </div>
                          <div className="space-y-1 max-h-24 overflow-y-auto pr-0.5">
                            {client.folderFiles.map(file => (
                              <div key={file.id} className="bg-white/90 px-2 py-1.5 rounded-lg border border-amber-200 text-xs flex items-center justify-between gap-1.5">
                                <div className="flex items-center gap-1.5 truncate">
                                  <FileText className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                  <span className="font-bold text-slate-800 truncate" title={file.name}>{file.name}</span>
                                  <span className="text-[9px] bg-amber-100 text-amber-900 px-1 py-0.2 rounded shrink-0">{file.category}</span>
                                </div>
                                {file.url && file.url !== '#' && (
                                  <a
                                    href={file.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    download={file.name}
                                    className="p-1 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded text-[10px] font-bold flex items-center gap-0.5 shrink-0"
                                    title="تحميل / فتح الملف"
                                  >
                                    <Download className="w-3 h-3" />
                                  </a>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Contact Bar: WhatsApp + Call + Email */}
                      <div className="mt-3 flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setWhatsAppModalClient(client)}
                          className="flex-1 py-1.5 px-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-[11px] font-bold transition-colors flex items-center justify-center gap-1 cursor-pointer"
                          title="مراسلة وتذكير ذكي بقوالب التجديد الجاهزة عبر الواتساب"
                        >
                          <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                          <span>واتساب (قوالب)</span>
                        </button>

                        <a
                          href={`tel:${client.phone}`}
                          className="py-1.5 px-2.5 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-[11px] font-bold transition-colors flex items-center gap-1 cursor-pointer font-mono"
                          title={`اتصال: ${client.phone}`}
                        >
                          <Phone className="w-3.5 h-3.5 text-blue-600" />
                          <span>اتصال</span>
                        </a>

                        {client.email && (
                          <a
                            href={`mailto:${client.email}`}
                            className="py-1.5 px-2 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-[11px] font-bold transition-colors flex items-center gap-1 cursor-pointer"
                            title={`بريد: ${client.email}`}
                          >
                            <Mail className="w-3.5 h-3.5 text-indigo-600" />
                          </a>
                        )}
                      </div>

                      {/* Service & Renewal Details */}
                      <div className="mt-3 bg-slate-50 p-2.5 rounded-xl border border-slate-100 space-y-1.5 text-[11px]">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500 font-bold">باقة الخدمة:</span>
                          <span className="font-extrabold text-slate-900 truncate max-w-[180px] text-left">
                            {client.serviceName}
                          </span>
                        </div>

                        {/* حقل سعر العقد (Contract Price) - يظهر للأدمن فقط ومخفي تماماً عن واجهة التيم */}
                        {isManager && (
                          <div className="flex items-center justify-between bg-amber-50/80 px-2.5 py-1.5 rounded-lg border border-amber-200">
                            <span className="text-amber-900 font-bold flex items-center gap-1">
                              <DollarSign className="w-3.5 h-3.5 text-amber-600" />
                              <span>سعر العقد (للأدمن):</span>
                            </span>
                            <span className="font-black text-amber-950 font-mono">
                              {client.amount.toLocaleString()} {client.currency}
                            </span>
                          </div>
                        )}

                        <div className="flex items-center justify-between">
                          <span className="text-slate-500 font-bold">دورة الاشتراك:</span>
                          <span className="font-black text-slate-900">
                            {client.planCycle}
                          </span>
                        </div>

                        {/* طلب المستخدم: تاريخ البدء وتاريخ التجديد */}
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500 font-bold">تاريخ البدء:</span>
                          <span className="font-mono font-bold text-slate-700">
                            {client.startDate || client.createdAt?.split('T')[0] || '—'}
                          </span>
                        </div>

                        <div className="flex items-center justify-between">
                          <span className="text-slate-500 font-bold">موعد التجديد:</span>
                          <span className="font-mono font-black text-slate-900">
                            {client.renewalDate}
                          </span>
                        </div>

                        {client.managedBy && (
                          <div className="flex items-center justify-between pt-1 border-t border-slate-200/60">
                            <span className="text-slate-400 font-bold">مسؤول المتابعة:</span>
                            <span className="font-bold text-indigo-700">
                              {client.managedBy}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Project Description snippet if exists */}
                      {client.projectDescription && (
                        <div className="mt-2 text-[11px] text-slate-700 bg-amber-50/80 p-2 rounded-xl border border-amber-200/80">
                          <span className="font-bold text-amber-900 block mb-0.5 flex items-center gap-1">
                            <FileText className="w-3 h-3 text-amber-600" />
                            وصف المشروع:
                          </span>
                          <div className="text-slate-600 leading-relaxed font-medium">
                            {renderTextWithLinks(client.projectDescription)}
                          </div>
                        </div>
                      )}

                      {/* Notes snippet if exists */}
                      {client.notes && (
                        <p className="mt-2 text-[10px] text-slate-500 line-clamp-2 bg-slate-50/70 p-1.5 rounded-md border border-slate-100">
                          {client.notes}
                        </p>
                      )}

                      {/* Folder Files & Team Visibility Badges */}
                      <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                        <div className="flex items-center gap-1.5 text-slate-600 font-bold">
                          <Folder className="w-3.5 h-3.5 text-amber-500" />
                          <span>{client.folderFiles?.length || 0} مستندات</span>
                        </div>

                        <div className="flex items-center gap-1">
                          <Users className="w-3.5 h-3.5 text-purple-600" />
                          {client.assignedTeamMemberIds && client.assignedTeamMemberIds.length > 0 ? (
                            <span className="text-[10px] font-bold bg-purple-50 text-purple-800 px-2 py-0.5 rounded-full border border-purple-200">
                              {client.assignedTeamMemberIds.length} من التيم
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full">
                              الأدمن فقط
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Monthly Tasks Progress Ribbon on the Card (تاسكات ومخرجات الشهر) */}
                      {(() => {
                        const mTasks = client.monthlyTasks || [];
                        const completed = mTasks.filter(t => t.completed).length;
                        const remaining = mTasks.length - completed;
                        const pct = mTasks.length === 0 ? 0 : Math.round((completed / mTasks.length) * 100);

                        return (
                          <div
                            onClick={() => {
                              setSelectedClientForDossier(client);
                              setSelectedTeamMemberIdsForClient(client.assignedTeamMemberIds || []);
                              setDossierActiveTab('tasks');
                            }}
                            className="mt-2.5 p-2 bg-blue-50/80 hover:bg-blue-100/80 border border-blue-200/80 rounded-xl transition-all cursor-pointer flex items-center justify-between gap-2 text-[11px]"
                            title="عرض وتعديل تاسكات الشهر لهذا الحساب ومتابعة المتبقي"
                          >
                            <div className="flex items-center gap-1.5 font-bold text-blue-950">
                              <CheckSquare className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                              <span>تاسكات الشهر:</span>
                              <span className="font-extrabold text-blue-800">
                                {mTasks.length > 0 ? `${completed}/${mTasks.length} منجز (${pct}%)` : 'لم تُضف بعد'}
                              </span>
                            </div>

                            <span className={`text-[10px] font-black px-2 py-0.5 rounded-md shadow-2xs shrink-0 ${
                              remaining > 0
                                ? 'bg-blue-600 text-white'
                                : mTasks.length > 0
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-200 text-slate-700'
                            }`}>
                              {remaining > 0 ? `${remaining} متبقي ⏳` : mTasks.length > 0 ? 'مكتمل ✅' : '+ إضافة تاسك'}
                            </span>
                          </div>
                        );
                      })()}
                    </div>

                    <div className="mt-auto space-y-2 min-w-0">
                    {isStrictAdmin && (() => {
                      const matchedContract = clientFinancialContracts.find(
                        c =>
                          (c.clientId && c.clientId === client.id) ||
                          (c.clientName || '').trim().toLowerCase() === (client.clientName || '').trim().toLowerCase()
                      );
                      const paid = matchedContract
                        ? (matchedContract.payments || []).reduce((s, p) => s + Math.max(0, Number(p.amount || 0)), 0)
                        : 0;
                      const remaining = matchedContract ? Math.max(0, Number(matchedContract.remainingBalance || 0)) : 0;
                      const curr = matchedContract?.currency || brandConfig?.systemCurrency || 'ج.م';

                      return (
                        <button
                          type="button"
                          onClick={() => setFinancialFileRenewal(client)}
                          className="w-full p-2 bg-indigo-50/75 hover:bg-indigo-100/80 border border-indigo-200/80 rounded-xl transition-all cursor-pointer flex items-center justify-between gap-2 text-[11px] text-right"
                          title="فتح الملف المالي للعميل (مدفوع بالتاريخ والمتبقي والربحية) — للأدمن فقط"
                        >
                          <span className="flex items-center gap-1.5 font-bold text-indigo-950">
                            <Wallet className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                            <span>الملف المالي</span>
                          </span>
                          {matchedContract ? (
                            <span className="flex items-center gap-2 font-mono font-bold text-[10px]">
                              <span className="text-emerald-700">مدفوع: {paid.toLocaleString()}</span>
                              <span className={remaining > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                                متبقي: {remaining.toLocaleString()} {curr}
                              </span>
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold text-indigo-700">
                              + إنشاء ملف مالي
                            </span>
                          )}
                        </button>
                      );
                    })()}

                    {/* Quick Timeline & Public Client Portal Bar */}
                    <div className="flex items-center gap-1.5 min-w-0">
                      <button
                        type="button"
                        data-testid={`client-timeline-btn-${client.id}`}
                        onClick={() => setTimelineClient(client)}
                        className="flex-1 min-w-0 py-1.5 px-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-xl text-[11px] font-black transition-all cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap truncate"
                        title="عرض السجل الزمني الكامل للعميل (السيلز + المكالمات + الاجتماعات + التاسكات)"
                      >
                        <History className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        <span className="truncate">السجل الزمني</span>
                      </button>

                      <button
                        type="button"
                        data-testid={`client-portal-btn-${client.id}`}
                        onClick={() => handleOpenClientPortalShare(client)}
                        className="flex-1 min-w-0 py-1.5 px-2 bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 rounded-xl text-[11px] font-black transition-all cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap truncate"
                        title="رابط خاص للعميل (عرض فقط بدون تسجيل دخول) لمتابعة حالة الشغل ونسبة الإنجاز"
                      >
                        <Share2 className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                        <span className="truncate">بوابة العميل</span>
                      </button>
                    </div>

                    {/* Footer Actions — Clean 2-row layout guaranteed to fit inside card */}
                    <div className="pt-2.5 border-t border-slate-100 space-y-1.5 min-w-0">
                      {/* Row 1: Primary Dossier + quick Edit & Delete icon buttons */}
                      <div className="flex items-center gap-1.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => handleOpenDossier(client)}
                          className="flex-1 min-w-0 py-1.5 px-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-2xs whitespace-nowrap"
                        >
                          <Folder className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="truncate">الملف والفولدر</span>
                        </button>

                        {isManager && (
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(client)}
                            aria-label={`تعديل بيانات ${client.clientName}`}
                            className="p-2 bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-blue-600 rounded-xl border border-slate-200 cursor-pointer transition-colors shadow-2xs shrink-0"
                            title="تعديل بيانات العميل والشيت"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {isManager && (
                          <button
                            type="button"
                            onClick={() => setDeleteConfirmModal({
                              id: client.id,
                              isBulk: false,
                              title: `حذف ملف واشتراك العميل (${client.clientName}) بالكامل؟`
                            })}
                            aria-label={`حذف العميل ${client.clientName}`}
                            className="p-2 bg-rose-50 hover:bg-rose-100 text-rose-600 hover:text-rose-700 rounded-xl border border-rose-200 cursor-pointer transition-colors shadow-2xs shrink-0"
                            title="حذف العميل نهائياً"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {/* Row 2: Secondary management actions wrapped evenly inside the card */}
                      {(isStrictAdmin || isManager) && (
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          {isStrictAdmin && (
                            <button
                              type="button"
                              onClick={() => setFinancialFileRenewal(client)}
                              className="flex-1 min-w-fit py-1.5 px-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center justify-center gap-1 shadow-2xs whitespace-nowrap"
                              title="الملف المالي للعميل (مدفوع بالتاريخ والمتبقي والربحية) — للأدمن فقط"
                            >
                              <Wallet className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                              <span>الملف المالي</span>
                              <Lock className="w-2.5 h-2.5 text-indigo-500 shrink-0" />
                            </button>
                          )}

                          {isManager && (
                            <button
                              type="button"
                              onClick={() => setInvoiceModalClient(client)}
                              className="flex-1 min-w-fit py-1.5 px-2 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center justify-center gap-1 shadow-2xs whitespace-nowrap"
                              title="إنشاء وطباعة فاتورة وسند اشتراك PDF رسمي"
                            >
                              <FileText className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                              <span>فاتورة PDF</span>
                            </button>
                          )}

                          {isManager && (
                            <button
                              type="button"
                              onClick={() => handleOpenSuspendModal(client)}
                              className="flex-1 min-w-fit py-1.5 px-2 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center justify-center gap-1 shadow-2xs whitespace-nowrap"
                              title="إيقاف العقد مؤقتاً وتوثيق سبب التوقف"
                            >
                              <PauseCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                              <span>إيقاف العقد</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* MODE 1: RENEWALS LIST (مواعيد التجديد وتنبيهات الـ 4 أيام) */}
      {activeRenewalSubTab === 'renewals_list' && (
        <div id="renewals-results-anchor" className="space-y-4 scroll-mt-24">
          {/* Tabs Filter Bar & Search */}
          <div className="bg-white p-3 rounded-xl border border-slate-200/90 shadow-2xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
              statusFilter === 'all'
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            كافة الاشتراكات الحالية ({currentActiveClients.length})
          </button>

          <button
            onClick={() => setStatusFilter('due_soon')}
            className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              statusFilter === 'due_soon'
                ? 'bg-amber-600 text-white shadow-2xs ring-2 ring-amber-300'
                : 'bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>🚨 تجديد خلال 4 أيام ({totalDueSoon.length})</span>
          </button>

          <button
            onClick={() => setStatusFilter('active')}
            className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
              statusFilter === 'active'
                ? 'bg-blue-600 text-white shadow-2xs'
                : 'bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200'
            }`}
          >
            سارية ومستقبلية
          </button>

          <button
            onClick={() => setStatusFilter('overdue')}
            className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
              statusFilter === 'overdue'
                ? 'bg-rose-600 text-white shadow-2xs'
                : 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200'
            }`}
          >
            متأخرة عن التجديد
          </button>

          <button
            onClick={() => setStatusFilter('renewed')}
            className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
              statusFilter === 'renewed'
                ? 'bg-emerald-600 text-white shadow-2xs'
                : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200'
            }`}
          >
            تم التجديد حديثاً ✅
          </button>
        </div>

        {/* Actions & Search */}
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => exportClientsToExcel(activeClientsPool, isManager)}
            className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shadow-2xs hover:scale-102 shrink-0"
            title="تصدير كشف العملاء ومواعيد التجديد لإكسيل (.xlsx)"
          >
            <FileSpreadsheet className="w-4 h-4 text-white" />
            <span>تصدير إكسيل (Excel) 📗</span>
          </button>

          <div className="relative w-full sm:w-64">
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="بحث باسم العميل أو الشركة أو الخدمة..."
              className="w-full bg-slate-50 pr-8 pl-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:bg-white focus:outline-none focus:border-blue-500 font-bold"
            />
            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-2.5" />
          </div>
        </div>

        {/* تصنيف العملاء: عملاء سيو / عملاء سوشال ميديا / عملاء مواقع */}
        <div className="w-full pt-2.5 border-t border-slate-100 flex items-center gap-2 flex-wrap text-xs">
          <span className="font-extrabold text-slate-700 flex items-center gap-1.5 shrink-0">
            <Tag className="w-3.5 h-3.5 text-emerald-600" />
            <span>تصنيف العميل:</span>
          </span>
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`px-3 py-1 rounded-xl font-bold border transition-all cursor-pointer ${
              categoryFilter === 'all'
                ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
            }`}
          >
            الكل ({activeClientsPool.length})
          </button>
          {CLIENT_CATEGORY_LIST.map(cat => {
            const count = activeClientsPool.filter(c => getClientCategories(c).includes(cat.id)).length;
            const isActive = categoryFilter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`px-3 py-1 rounded-xl font-bold border transition-all cursor-pointer flex items-center gap-1.5 ${
                  isActive ? cat.pillActiveClass : cat.pillIdleClass
                }`}
              >
                <span>{cat.label}</span>
                <span className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full font-black ${
                  isActive ? 'bg-white/25 text-white' : 'bg-white text-slate-800'
                }`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* RENEWALS TABLE */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto scrollbar-thin">
          <table className="min-w-[850px] w-full text-right border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-600 font-bold">
                <th className="py-3 px-3 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={selectedIds.length === filteredRenewals.length && filteredRenewals.length > 0}
                    onChange={handleSelectAll}
                    className="rounded text-blue-600 cursor-pointer"
                  />
                </th>
                <th className="py-3 px-4">العميل والمؤسسة</th>
                <th className="py-3 px-4">الخدمة / باقة الاشتراك</th>
                <th className="py-3 px-4">شيت العميل (Google Sheets) 📗</th>
                <th className="py-3 px-4">تاريخ التجديد والمدة المتبقية</th>
                <th className="py-3 px-4">{isManager ? 'الدورة وسعر العقد' : 'دورة الاشتراك'}</th>
                <th className="py-3 px-4">تواصل فوري (واتساب / هاتف)</th>
                <th className="py-3 px-4 text-center">تأكيد التجديد</th>
                <th className="py-3 px-4 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRenewals.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    لا توجد اشتراكات مطابقة للبحث أو التصفية الحالية
                  </td>
                </tr>
              ) : (
                filteredRenewals.map(ren => {
                  const isSelected = selectedIds.includes(ren.id);
                  const diff = getDaysRemaining(ren.renewalDate);
                  const isDueSoon = diff <= 4 && diff >= 0 && ren.status !== 'renewed';
                  const isOverdue = diff < 0 && ren.status !== 'renewed';

                  return (
                    <tr
                      key={ren.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        isDueSoon ? 'bg-amber-50/50' : isOverdue ? 'bg-rose-50/30' : isSelected ? 'bg-blue-50/40' : ''
                      }`}
                    >
                      <td className="py-3.5 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleSelectOne(ren.id)}
                          className="rounded text-blue-600 cursor-pointer"
                        />
                      </td>

                      {/* Client & Company */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          {ren.logoUrl ? (
                            <img src={ren.logoUrl} alt={ren.clientName} className="w-7 h-7 rounded-lg object-contain bg-white border border-slate-200 p-0.5 shrink-0 shadow-2xs" />
                          ) : (
                            <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white font-black text-xs flex items-center justify-center shrink-0">
                              {ren.clientName.charAt(0)}
                            </div>
                          )}
                          <div>
                            <div className="font-extrabold text-slate-900 flex items-center gap-1.5">
                              <span>{ren.clientName}</span>
                            </div>
                            <div className="text-[11px] text-slate-500 font-bold flex items-center gap-1.5 mt-0.5">
                              <Building className="w-3 h-3 text-slate-400" />
                              <span>{ren.company}</span>
                              {ren.websiteUrl && (
                                <a
                                  href={formatExternalUrl(ren.websiteUrl)}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-sky-600 hover:text-sky-800"
                                  title={`زيارة موقع العميل: ${ren.websiteUrl}`}
                                >
                                  <Globe className="w-3 h-3 inline" />
                                </a>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Service / Plan */}
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-800 leading-snug">{ren.serviceName}</div>
                        <div className="flex items-center gap-1 flex-wrap mt-1">
                          {getClientCategories(ren).map(catId => {
                            const cat = CLIENT_SERVICE_CATEGORIES[catId];
                            return (
                              <span
                                key={catId}
                                className={`inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded border ${cat.badgeClass}`}
                              >
                                <span>{cat.label}</span>
                              </span>
                            );
                          })}
                        </div>
                        {ren.notes && (
                          <div className="text-[10px] text-slate-400 truncate max-w-xs mt-0.5">
                            {ren.notes}
                          </div>
                        )}
                      </td>

                      {/* Google Sheet Link Column (لينك الشيت لسهولة الوصول ليه للتيم) */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {ren.sheetUrl ? (
                          <div className="flex items-center gap-1.5">
                            <a
                              href={formatExternalUrl(ren.sheetUrl)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg text-xs font-bold transition-all shadow-2xs hover:scale-102"
                              title={`فتح الشيت: ${ren.sheetTitle || ren.sheetUrl}`}
                            >
                              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                              <span>فتح الشيت ↗</span>
                            </a>
                            <button
                              type="button"
                              onClick={e => handleCopySheetLink(e, ren)}
                              className="p-1 hover:bg-slate-100 text-slate-500 hover:text-slate-800 rounded-md transition-colors cursor-pointer"
                              title="نسخ رابط الشيت"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={e => handleOpenEditSheet(e, ren)}
                              className="p-1 hover:bg-slate-100 text-slate-400 hover:text-blue-600 rounded-md transition-colors cursor-pointer"
                              title="تعديل رابط الشيت"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={e => handleOpenEditSheet(e, ren)}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400 hover:text-emerald-700 bg-slate-50 hover:bg-emerald-50 border border-dashed border-slate-200 hover:border-emerald-300 px-2 py-1 rounded-lg transition-all cursor-pointer"
                            title="ربط شيت جوجل لهذا العميل"
                          >
                            <Plus className="w-3 h-3" />
                            <span>+ ربط شيت</span>
                          </button>
                        )}
                      </td>

                      {/* Renewal Date & Countdown */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-900 text-xs flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          <span>{ren.renewalDate}</span>
                        </div>

                        {/* Status Badge */}
                        <div className="mt-1">
                          {ren.status === 'renewed' ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              <span>تم التجديد بنجاح</span>
                            </span>
                          ) : isDueSoon ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-black bg-amber-500 text-white px-2 py-0.5 rounded-full shadow-2xs animate-pulse">
                              <AlertTriangle className="w-3 h-3 text-white" />
                              <span>🚨 يستحق التجديد خلال {diff === 0 ? 'اليوم!' : diff === 1 ? 'يوم واحد!' : `${diff} أيام!`}</span>
                            </span>
                          ) : isOverdue ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-rose-100 text-rose-800 px-2 py-0.5 rounded-full">
                              <Clock className="w-3 h-3 text-rose-600" />
                              <span>متأخر بمقدار {Math.abs(diff)} يوم</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full">
                              <Clock className="w-3 h-3 text-blue-500" />
                              <span>متبقي {diff} يوم</span>
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Amount & Plan Cycle */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {isManager ? (
                          <>
                            <div className="font-black text-slate-900 text-xs">
                              {ren.amount.toLocaleString()} {ren.currency}
                            </div>
                            <div className="text-[10px] text-slate-400 font-bold">دورة: {ren.planCycle}</div>
                          </>
                        ) : (
                          <div className="font-bold text-slate-700 text-xs">
                            دورة: {ren.planCycle}
                          </div>
                        )}
                      </td>

                      {/* Quick Contact: WhatsApp / Phone */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          {/* 1-Click WhatsApp Button (قوالب التجديد الذكية) */}
                          <button
                            type="button"
                            onClick={() => setWhatsAppModalClient(ren)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs shadow-2xs transition-all cursor-pointer"
                            title="إرسال تذكير التجديد الفوري عبر قوالب الواتساب الذكية"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>واتساب التجديد</span>
                          </button>

                          {/* Direct Call */}
                          <a
                            href={`tel:${ren.phone}`}
                            className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition-colors cursor-pointer"
                            title={`اتصال: ${ren.phone}`}
                          >
                            <Phone className="w-3.5 h-3.5 text-blue-600" />
                          </a>
                        </div>
                      </td>

                      {/* Mark Completed */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => markRenewalCompleted(ren.id)}
                          className="px-3 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg font-bold text-[11px] transition-all cursor-pointer shadow-2xs flex items-center gap-1 mx-auto"
                          title="تسجيل سداد وتجديد الاشتراك للدورة القادمة"
                        >
                          <Check className="w-3 h-3 text-emerald-600 stroke-[3]" />
                          <span>تأكيد التجديد</span>
                        </button>
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          {/* زر ملف العميل الكامل */}
                          <button
                            type="button"
                            onClick={() => setSelectedClientForDossier(ren)}
                            className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                            title="فتح ملف العميل الكامل والشيت"
                          >
                            <Folder className="w-3.5 h-3.5 text-blue-600" />
                            <span>ملف العميل</span>
                          </button>

                          {isStrictAdmin && (() => {
                            const matchedContract = clientFinancialContracts.find(
                              c =>
                                (c.clientId && c.clientId === ren.id) ||
                                (c.clientName || '').trim().toLowerCase() === (ren.clientName || '').trim().toLowerCase()
                            );
                            const remaining = matchedContract ? Math.max(0, Number(matchedContract.remainingBalance || 0)) : null;
                            return (
                              <button
                                type="button"
                                onClick={() => setFinancialFileRenewal(ren)}
                                className="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                                title="الملف المالي للعميل (مدفوع بالتاريخ والمتبقي والربحية) — للأدمن فقط"
                              >
                                <Wallet className="w-3 h-3 text-indigo-600" />
                                <span>
                                  {remaining === null
                                    ? 'الملف المالي'
                                    : remaining > 0
                                    ? `متبقي ${remaining.toLocaleString()}`
                                    : 'خالص'}
                                </span>
                              </button>
                            );
                          })()}

                          {/* زر فاتورة وسند PDF */}
                          {isManager && (
                            <button
                              type="button"
                              onClick={() => setInvoiceModalClient(ren)}
                              className="p-1.5 bg-amber-50 hover:bg-amber-100 text-amber-700 rounded-lg border border-amber-200 cursor-pointer transition-colors shadow-2xs"
                              title="إنشاء وطباعة فاتورة وسند اشتراك PDF رسمي"
                            >
                              <FileText className="w-3.5 h-3.5 text-amber-600" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleOpenEdit(ren)}
                            className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-600 hover:text-blue-700 cursor-pointer"
                            title="تعديل بيانات الاشتراك"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteConfirmModal({
                                id: ren.id,
                                isBulk: false,
                                title: `حذف اشتراك العميل: ${ren.clientName}`
                              });
                            }}
                            className="p-1.5 hover:bg-rose-50 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="حذف السجل"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )}

      {/* ADMIN-ONLY: CONTENT CALENDAR & CLIENT PORTAL APPROVAL */}
      {activeRenewalSubTab === 'content_calendar' && isStrictAdmin && (
        <div className="animate-in fade-in">
          <ContentCalendarAdminPanel clientRenewals={clientRenewals} />
        </div>
      )}

      {/* ADMIN-ONLY: REVISIONS TRACKER */}
      {activeRenewalSubTab === 'revisions' && isStrictAdmin && (
        <div className="animate-in fade-in">
          <RevisionsTrackerPanel
            clientRenewals={clientRenewals}
            currency={brandConfig?.systemCurrency || 'ج.م'}
          />
        </div>
      )}

      {/* ADMIN-ONLY: CLIENT CREDENTIALS VAULT */}
      {activeRenewalSubTab === 'credentials_vault' && isStrictAdmin && (
        <div className="animate-in fade-in">
          <ClientCredentialsVaultPanel clientRenewals={clientRenewals} />
        </div>
      )}

      {/* MODE 2: TIMELINE & SUBSCRIPTION LIFECYCLE (مواعيد وتفاصيل كل اكونت من ساعات اشترك وجدد معانا كل ده للادمن بس) */}
      {activeRenewalSubTab === 'timeline' && isManager && (
        <div className="space-y-4 animate-in fade-in">
          <div className="bg-white p-4 rounded-xl border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                <History className="w-5 h-5 text-indigo-600" />
                <span>سجل وتاريخ كل حساب من ساعة الاشتراك والتجديدات (Account Lifecycle Ledger)</span>
                <span className="text-[10px] bg-indigo-100 text-indigo-800 font-extrabold px-2 py-0.5 rounded-full">
                  للأدمن فقط 🔒
                </span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                تتبع كامل لكل اكونت عميل: من تاريخ وساعة أول اشتراك، عدد مرات التجديد السابقة، إيصالات السداد، وطلبات سويفت الخاصة به.
              </p>
            </div>
            <div className="text-xs font-mono font-bold bg-indigo-50 text-indigo-800 px-3 py-1.5 rounded-lg border border-indigo-200">
              إجمالي الحسابات الحالية: {currentActiveClients.length}
            </div>
          </div>

          <div className="space-y-4">
            {currentActiveClients.map(client => {
              const diffDays = getDaysRemaining(client.renewalDate);
              return (
                <div
                  key={client.id}
                  className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs hover:shadow-md transition-all p-5 space-y-4"
                >
                  {/* Account Header */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600 to-purple-600 text-white flex items-center justify-center font-black text-base shadow-xs">
                        {client.clientName.charAt(0)}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-black text-slate-900">{client.clientName}</h3>
                          <span className="text-xs text-slate-500 font-semibold">({client.company})</span>
                        </div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                          <span className="text-indigo-600 font-bold">{client.serviceName}</span>
                          <span className="text-slate-300">•</span>
                          <span>دورة السداد: <strong>{client.planCycle}</strong></span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <div className="bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200 text-center">
                        <span className="text-[10px] text-slate-400 block">ساعة أول اشتراك</span>
                        <span className="font-mono font-black text-slate-800 text-xs">
                          {client.firstSubscribedAt || '2024-10-22 11:30'}
                        </span>
                      </div>

                      <div className="bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-200 text-center">
                        <span className="text-[10px] text-emerald-600 block">مرات التجديد</span>
                        <span className="font-mono font-black text-emerald-800 text-xs">
                          {client.totalRenewalsCount || 2} مرات
                        </span>
                      </div>

                      <div className="bg-indigo-50 px-3 py-1.5 rounded-xl border border-indigo-200 text-center">
                        <span className="text-[10px] text-indigo-600 block">القيمة الحالية</span>
                        <span className="font-mono font-black text-indigo-900 text-xs">
                          {client.amount.toLocaleString()} {client.currency}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Vertical Timeline of Renewals from First Hour */}
                  <div className="space-y-2">
                    <span className="text-xs font-black text-slate-700 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-indigo-500" />
                      <span>سجل دورات الاشتراك والتجديدات من البداية:</span>
                    </span>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {client.renewalHistory && client.renewalHistory.length > 0 ? (
                        client.renewalHistory.map((item, idx) => (
                          <div
                            key={item.id || idx}
                            className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-1.5 text-xs relative overflow-hidden"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-slate-900">{item.cycle}</span>
                              <span className="font-mono text-[10px] bg-white px-2 py-0.5 rounded border border-slate-200 text-slate-600">
                                {item.receiptNumber}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
                              <span>📅 {item.date}</span>
                              <span className="font-black text-emerald-700">
                                {item.amount.toLocaleString()} {client.currency}
                              </span>
                            </div>
                            {item.note && (
                              <p className="text-[10px] text-slate-600 bg-white/80 p-1.5 rounded border border-slate-100">
                                {item.note}
                              </p>
                            )}
                          </div>
                        ))
                      ) : (
                        <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-slate-500 text-xs">
                          لا توجد سجلات تجديد سابقة بعد، الاشتراك في دورته الأولى.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Swift Requests and Notes */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100 text-xs">
                    {client.swiftRequests && client.swiftRequests.length > 0 && (
                      <div className="p-3 bg-amber-50/60 rounded-xl border border-amber-200/80 space-y-1">
                        <span className="font-extrabold text-amber-900 flex items-center gap-1">
                          <Zap className="w-3.5 h-3.5 text-amber-600" />
                          <span>طلبات واحتياجات سويفت الخاصة بالحساب:</span>
                        </span>
                        <ul className="space-y-1 text-slate-700 text-[11px]">
                          {client.swiftRequests.map((req, i) => (
                            <li key={i} className="flex items-center gap-1.5">
                              <Check className="w-3 h-3 text-amber-600 shrink-0" />
                              <span>{req}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                      <span className="font-bold text-slate-700">ملاحظات الإدارة:</span>
                      <p className="text-slate-600 text-[11px] leading-relaxed">
                        {client.notes || 'العميل منتظم بالسداد، وحالة الربط التقني مستقرة.'}
                      </p>
                      <div className="pt-1 flex items-center justify-between text-[10px] text-slate-400">
                        <span>إدارة: {client.managedBy || 'هدير سعيد'}</span>
                        <a
                          href={getWhatsAppLink(client)}
                          target="_blank"
                          rel="noreferrer"
                          className="font-bold text-emerald-600 hover:underline flex items-center gap-1"
                        >
                          <MessageSquare className="w-3 h-3" />
                          <span>محادثة واتساب سريعة</span>
                        </a>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* MODE 3: COACHING & PROMOTIONAL OFFERS CENTER (مكان تبيهات للكوتشن او العروض ابعتها للعملاء) */}
      {activeRenewalSubTab === 'coaching_offers' && (
        <div className="space-y-5 animate-in fade-in">
          <div className="bg-white p-4 rounded-xl border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Gift className="w-5 h-5 text-rose-600" />
                <span>مركز تنبيهات الكوتشن والعروض الترويجية لإرسالها للعملاء (Coaching & Offers Broadcast)</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                رسائل وقوالب جاهزة لتذكير العملاء بجلسات الكوتشنج، عروض التجديد المبكر بخصم، وباقات دمج الذكاء الاصطناعي مع واتساب المباشر بنقرة واحدة.
              </p>
            </div>
            <div className="text-xs font-bold bg-rose-50 text-rose-800 px-3 py-1.5 rounded-lg border border-rose-200">
              قوالب جاهزة: {coachingOffers.length}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {coachingOffers.map(offer => {
              const isCopied = copiedOfferId === offer.id;
              // Sample client for preview
              const sampleClient = clientRenewals[0] || {
                clientName: 'عبدالعزيز العتيبي',
                company: 'شركة الأفق',
                serviceName: 'استضافة وسيرفرات سويفت',
                amount: 3200,
                currency: 'ج.م',
                whatsappNumber: '+96599881234'
              };

              const formattedMessage = offer.messageTemplate
                .replace('{clientName}', sampleClient.clientName)
                .replace('{company}', sampleClient.company)
                .replace('{serviceName}', sampleClient.serviceName)
                .replace('{meetLink}', 'https://meet.google.com/zoh-vip-otaibi')
                .replace('{discountedAmount}', ((sampleClient.amount || 2000) * 0.8).toLocaleString())
                .replace('{currency}', sampleClient.currency);

              const waLink = `https://wa.me/${(sampleClient.whatsappNumber || '966500000000').replace(/[^0-9]/g, '')}?text=${encodeURIComponent(formattedMessage)}`;

              return (
                <div
                  key={offer.id}
                  className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs hover:shadow-md transition-all p-5 flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full ${
                        offer.type === 'coaching_session'
                          ? 'bg-purple-100 text-purple-800 border border-purple-200'
                          : offer.type === 'renewal_discount'
                          ? 'bg-rose-100 text-rose-800 border border-rose-200'
                          : 'bg-blue-100 text-blue-800 border border-blue-200'
                      }`}>
                        {offer.type === 'coaching_session' ? 'جلسة كوتشنج واستشارات' : offer.type === 'renewal_discount' ? 'عرض خصم تجديد' : 'باقة مدمجة'}
                      </span>

                      <span className="text-[10px] text-slate-400 font-mono">
                        ساري حتى: {offer.validUntil}
                      </span>
                    </div>

                    <h3 className="text-sm font-black text-slate-900 leading-snug">
                      {offer.title}
                    </h3>

                    <div className="text-[11px] text-slate-500 font-semibold">
                      الجمهور المستهدف: <strong className="text-slate-800">{offer.targetClients}</strong>
                    </div>

                    {/* Message Box */}
                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs text-slate-700 whitespace-pre-line leading-relaxed font-sans max-h-48 overflow-y-auto">
                      {formattedMessage}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <a
                      href={waLink}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => sendCoachingOffer(offer.id)}
                      className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs transition-colors"
                      title="إرسال عبر واتساب إلى العميل مباشرة"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>إرسال واتساب للعميل</span>
                    </a>

                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(formattedMessage);
                        setCopiedOfferId(offer.id);
                        setTimeout(() => setCopiedOfferId(null), 2000);
                      }}
                      className={`p-2 rounded-xl border transition-all cursor-pointer ${
                        isCopied
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                      title="نسخ نص الرسالة"
                    >
                      {isCopied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* MODE 4: SWIFT ACCOUNTS & PLUGINS (الطلبات او الاكونتات محتاجها سويفت) */}
      {activeRenewalSubTab === 'swift_accounts' && (
        <div className="space-y-4 animate-in fade-in">
          <div className="bg-white p-4 rounded-xl border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Zap className="w-5 h-5 text-amber-500" />
                <span>حسابات وطلبات سويفت (Swift Accounts, Products & Plugins Hub)</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                إدارة احتياجات العملاء لحلول سويفت: البلاجنز المخصصة، تكاملات الـ CRM، ربط الـ 2 دومين، وتراخيص فريق العمل.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {currentActiveClients.map(client => (
              <div key={client.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-black text-slate-900 text-sm">{client.company}</span>
                  <span className="bg-amber-100 text-amber-800 text-[10px] font-bold px-2 py-0.5 rounded-full">
                    حساب سويفت نشط
                  </span>
                </div>

                <div className="text-xs text-slate-600">
                  العميل المسؤول: <strong className="text-slate-800">{client.clientName}</strong>
                </div>

                <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 space-y-1.5 text-xs">
                  <span className="font-bold text-slate-700 block">طلبات سويفت والبلاجنز:</span>
                  {client.swiftRequests && client.swiftRequests.length > 0 ? (
                    <ul className="space-y-1">
                      {client.swiftRequests.map((req, i) => (
                        <li key={i} className="text-slate-700 flex items-center gap-1.5 text-[11px]">
                          <Zap className="w-3 h-3 text-amber-500 shrink-0" />
                          <span>{req}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <span className="text-slate-400 text-[11px]">لا توجد طلبات سويفت معلقة حالياً.</span>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-slate-500">سيرفر: <strong>2 دومين + SSL</strong></span>
                  {isManager && (
                    <span className="font-mono font-bold text-emerald-600">{client.amount} {client.currency}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ADD / EDIT RENEWAL MODAL */}
      {(showAddModal || editingRenewal) && (
        <div
          onClick={() => {
            setShowAddModal(false);
            setEditingRenewal(null);
          }}
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in cursor-pointer"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto cursor-default"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Calendar className="w-5 h-5 text-blue-600" />
                <span>{editingRenewal ? 'تعديل موعد تجديد اشتراك العميل' : 'إضافة موعد تجديد اشتراك عميل جديد'}</span>
              </h3>
              <button
                onClick={() => {
                  setShowAddModal(false);
                  setEditingRenewal(null);
                }}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">اسم العميل: *</label>
                  <input
                    type="text"
                    required
                    value={formData.clientName}
                    onChange={e => setFormData({ ...formData, clientName: e.target.value })}
                    placeholder="مثال: عبدالعزيز العتيبي"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-blue-500 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">الشركة أو المؤسسة: *</label>
                  <input
                    type="text"
                    required
                    value={formData.company}
                    onChange={e => setFormData({ ...formData, company: e.target.value })}
                    placeholder="مثال: شركة الأفق للاستشارات"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-blue-500 font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">رقم الهاتف:</label>
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={e => setFormData({ ...formData, phone: e.target.value, whatsappNumber: e.target.value })}
                    placeholder="+965 99 000 000"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">رقم الواتساب (للتنبيه المباشر):</label>
                  <input
                    type="text"
                    value={formData.whatsappNumber}
                    onChange={e => setFormData({ ...formData, whatsappNumber: e.target.value })}
                    placeholder="+96599000000"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>
              </div>

              {/* قسم موقع العميل (الويب سايت) ولوجو الشركة */}
              <div className="bg-sky-50/80 p-3.5 rounded-2xl border-2 border-sky-300 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-sky-950 flex items-center gap-1.5">
                    <Globe className="w-4 h-4 text-sky-600" />
                    <span>موقع العميل (الويب سايت) وشعار الشركة (اللوجو):</span>
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Website URL */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] font-bold text-sky-950">
                        رابط الموقع الإلكتروني (الويب سايت):
                      </label>
                      {formData.websiteUrl && (
                        <a
                          href={formatExternalUrl(formData.websiteUrl)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[10px] font-bold text-sky-700 hover:text-sky-900 underline flex items-center gap-1 cursor-pointer"
                          title="فتح ومعاينة الرابط في نافذة جديدة"
                        >
                          <ExternalLink className="w-2.5 h-2.5" />
                          <span>معاينة الرابط ↗</span>
                        </a>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type="text"
                        inputMode="url"
                        value={formData.websiteUrl || ''}
                        onChange={e => setFormData({ ...formData, websiteUrl: e.target.value })}
                        placeholder="power-tech-eg.com أو https://..."
                        className="w-full bg-white border border-sky-200 rounded-xl pr-8 pl-3 py-2 text-xs focus:outline-none focus:border-sky-600 font-mono text-left dir-ltr font-bold"
                      />
                      <Globe className="w-3.5 h-3.5 text-sky-500 absolute right-2.5 top-2.5 pointer-events-none" />
                    </div>
                    {formData.websiteUrl && (
                      <div className="mt-1 flex items-center justify-between text-[10px] text-sky-900 bg-sky-100/70 px-2 py-0.5 rounded border border-sky-200">
                        <span className="font-mono dir-ltr truncate">✓ {formatExternalUrl(formData.websiteUrl)}</span>
                        <span className="text-emerald-700 font-bold shrink-0">رابط معتمد ومفعل ✅</span>
                      </div>
                    )}
                  </div>

                  {/* Client Logo */}
                  <div>
                    <label className="block text-[11px] font-bold text-sky-950 mb-1">
                      شعار / لوجو العميل:
                    </label>
                    <div className="flex items-center gap-2">
                      {formData.logoUrl ? (
                        <div className="relative group/preview shrink-0">
                          <img
                            src={formData.logoUrl}
                            alt="Logo preview"
                            className="w-9 h-9 rounded-xl object-contain bg-white border border-sky-300 p-0.5 shadow-xs"
                          />
                          <button
                            type="button"
                            onClick={() => setFormData({ ...formData, logoUrl: '' })}
                            className="absolute -top-1 -right-1 bg-rose-600 text-white rounded-full p-0.5 shadow-xs cursor-pointer hover:bg-rose-700"
                            title="إزالة اللوجو"
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="w-9 h-9 rounded-xl bg-sky-100 border border-dashed border-sky-300 flex items-center justify-center text-sky-600 shrink-0">
                          <ImageIcon className="w-4 h-4" />
                        </div>
                      )}
                      <label className="flex-1 py-1.5 px-3 bg-white hover:bg-sky-100/60 border border-sky-300 rounded-xl text-xs font-bold text-sky-800 transition-colors cursor-pointer flex items-center justify-center gap-1.5 shadow-2xs">
                        <Upload className="w-3 h-3 text-sky-600" />
                        <span>{formData.logoUrl ? 'تغيير اللوجو 🖼️' : 'رفع اللوجو من الجهاز'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleFormDataLogoChange}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">الخدمة أو الباقة المشترك بها: *</label>
                <input
                  type="text"
                  required
                  value={formData.serviceName}
                  onChange={e => setFormData({ ...formData, serviceName: e.target.value })}
                  placeholder="مثال: استضافة وسيرفرات سويفت 2 سيستم و2 دومين"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-blue-500 font-bold"
                />
              </div>

              {/* تصنيف العميل (سيو / سوشال ميديا / مواقع) */}
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-2">
                <label className="block font-bold text-slate-800 flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-emerald-600" />
                  <span>تصنيف العميل (يمكن اختيار أكثر من تصنيف):</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {CLIENT_CATEGORY_LIST.map(cat => {
                    const selected = (formData.clientCategories || []).includes(cat.id);
                    return (
                      <label
                        key={cat.id}
                        className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-[11px] font-bold cursor-pointer transition-all whitespace-nowrap ${
                          selected
                            ? `${cat.badgeClass} shadow-2xs`
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() => {
                            const current = formData.clientCategories || [];
                            const next = selected
                              ? current.filter(id => id !== cat.id)
                              : [...current, cat.id];
                            setFormData({ ...formData, clientCategories: next });
                          }}
                          className="rounded text-emerald-600 cursor-pointer shrink-0"
                        />
                        <span className="truncate">{cat.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">وصف المشروع وتفاصيل العمل: *</label>
                <textarea
                  rows={2}
                  value={formData.projectDescription || ''}
                  onChange={e => setFormData({ ...formData, projectDescription: e.target.value })}
                  placeholder="اكتب وصف المشروع ومتطلبات العمل والملفات ليطلع عليها الموظف المسند إليه..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-blue-500 resize-none font-bold"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">تاريخ البدء: *</label>
                  <input
                    type="date"
                    required
                    value={formData.startDate || ''}
                    onChange={e => setFormData({ ...formData, startDate: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">تاريخ التجديد: *</label>
                  <input
                    type="date"
                    required
                    value={formData.renewalDate}
                    onChange={e => setFormData({ ...formData, renewalDate: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">دورة التجديد:</label>
                  <select
                    value={formData.planCycle}
                    onChange={e => setFormData({ ...formData, planCycle: e.target.value as any })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold focus:outline-none focus:border-blue-500 cursor-pointer"
                  >
                    <option value="شهري">شهري</option>
                    <option value="ربع سنوي">ربع سنوي</option>
                    <option value="نصف سنوي">نصف سنوي</option>
                    <option value="سنوي">سنوي</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">سعر العقد (للأدمن): *</label>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      required
                      value={formData.amount}
                      onChange={e => setFormData({ ...formData, amount: Number(e.target.value) })}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2 py-2 text-xs focus:outline-none focus:border-blue-500 font-bold"
                    />
                    <span className="text-xs text-slate-500 font-bold">{formData.currency}</span>
                  </div>
                </div>
              </div>

              {/* بيانات العقد والمسؤول والشيت لسهولة وصول التيم */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">رقم العقد / المعرف:</label>
                  <input
                    type="text"
                    value={formData.contractNumber || ''}
                    onChange={e => setFormData({ ...formData, contractNumber: e.target.value })}
                    placeholder="مثال: CNT-2026-001"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">مسؤول المتابعة في التيم:</label>
                  <input
                    type="text"
                    value={formData.managedBy || ''}
                    onChange={e => setFormData({ ...formData, managedBy: e.target.value })}
                    placeholder="مثال: هدير سعيد"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-blue-500 font-bold"
                  />
                </div>
              </div>

              {/* قسم روابط شيتات جوجل الخاصة بالعميل (Google Sheets) مع إمكانية إضافة أكثر من شيت بعلامة + */}
              <div className="bg-emerald-50/80 p-3.5 rounded-2xl border-2 border-emerald-300 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                    <span className="text-xs font-black text-emerald-950">
                      ملف وشيت جوجل (Google Sheet) لسهولة وصول التيم:
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const current = formData.googleSheets || [];
                      const newSheet = {
                        id: `sheet-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
                        title: '',
                        url: ''
                      };
                      setFormData({
                        ...formData,
                        googleSheets: [...current, newSheet]
                      });
                    }}
                    className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-all flex items-center gap-1 cursor-pointer shadow-2xs hover:scale-102"
                  >
                    <Plus className="w-3.5 h-3.5 stroke-[3]" />
                    <span>+ إضافة شيت آخر</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {(formData.googleSheets && formData.googleSheets.length > 0 ? formData.googleSheets : [{ id: 'sheet-1', title: formData.sheetTitle || '', url: formData.sheetUrl || '' }]).map((sheet, index) => (
                    <div key={sheet.id || index} className="p-2.5 bg-white rounded-xl border border-emerald-200 shadow-2xs space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-bold text-emerald-900">
                        <span className="flex items-center gap-1">
                          <FileSpreadsheet className="w-3 h-3 text-emerald-600" />
                          <span>شيت جوجل #{index + 1}</span>
                        </span>
                        {(formData.googleSheets?.length || 1) > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              const updated = (formData.googleSheets || []).filter((_, i) => i !== index);
                              setFormData({
                                ...formData,
                                googleSheets: updated,
                                sheetUrl: updated[0]?.url || '',
                                sheetTitle: updated[0]?.title || ''
                              });
                            }}
                            className="text-rose-500 hover:text-rose-700 font-bold text-[10px] flex items-center gap-0.5 cursor-pointer"
                            title="حذف هذا الشيت"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>حذف</span>
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-bold text-emerald-950 mb-1">عنوان / اسم الشيت:</label>
                          <input
                            type="text"
                            value={sheet.title || ''}
                            onChange={e => {
                              const sheets = [...(formData.googleSheets || [])];
                              if (!sheets[index]) {
                                sheets[index] = { id: `sheet-${index}`, title: '', url: '' };
                              }
                              sheets[index] = { ...sheets[index], title: e.target.value };
                              setFormData({
                                ...formData,
                                googleSheets: sheets,
                                sheetTitle: index === 0 ? e.target.value : formData.sheetTitle
                              });
                            }}
                            placeholder="مثال: شيت متابعة مقالات السيو gxpway"
                            className="w-full bg-slate-50 border border-emerald-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-emerald-600 font-bold"
                          />
                        </div>
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="block text-[11px] font-bold text-emerald-950">رابط الشيت (Google Sheets Link):</label>
                            {sheet.url && (
                              <a
                                href={formatExternalUrl(sheet.url)}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[10px] font-bold text-emerald-700 hover:text-emerald-950 underline flex items-center gap-0.5"
                                title="تجربة فتح الشيت"
                              >
                                <ExternalLink className="w-2.5 h-2.5" />
                                <span>معاينة الشيت ↗</span>
                              </a>
                            )}
                          </div>
                          <input
                            type="text"
                            inputMode="url"
                            value={sheet.url || ''}
                            onChange={e => {
                              const sheets = [...(formData.googleSheets || [])];
                              if (!sheets[index]) {
                                sheets[index] = { id: `sheet-${index}`, title: '', url: '' };
                              }
                              sheets[index] = { ...sheets[index], url: e.target.value };
                              setFormData({
                                ...formData,
                                googleSheets: sheets,
                                sheetUrl: index === 0 ? e.target.value : formData.sheetUrl
                              });
                            }}
                            placeholder="docs.google.com/spreadsheets/d/... أو https://..."
                            className="w-full bg-slate-50 border border-emerald-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-emerald-600 font-mono text-[11px]"
                          />
                          {sheet.url && (
                            <div className="mt-1 flex items-center justify-between text-[10px] text-emerald-950 bg-emerald-100/70 px-2 py-0.5 rounded border border-emerald-200">
                              <span className="font-mono dir-ltr truncate">✓ {formatExternalUrl(sheet.url)}</span>
                              <span className="text-emerald-700 font-bold shrink-0">رابط شيت صالح ✅</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* اختيار أعضاء التيم المصرح لهم برؤية هذا العميل */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <label className="block text-xs font-black text-slate-800 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-purple-600" />
                    <span>من يظهر له هذا العميل في التيم؟ (صلاحيات الرؤية)</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, assignedTeamMemberIds: ['all', ...team.map(m => m.id)] })}
                      className="text-[10px] bg-purple-100 hover:bg-purple-200 text-purple-900 px-2 py-0.5 rounded-lg font-black transition-colors cursor-pointer"
                    >
                      تحديد الكل (يظهر للتيم كامل) ✅
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, assignedTeamMemberIds: [] })}
                      className="text-[10px] bg-slate-100 hover:bg-slate-200 text-slate-600 px-2 py-0.5 rounded-lg font-bold transition-colors cursor-pointer"
                    >
                      الأدمن فقط
                    </button>
                  </div>
                </div>

                <div className="p-2 bg-purple-50/80 rounded-xl border border-purple-200 text-[11px] text-purple-950 font-bold flex items-center justify-between">
                  <span>
                    {(!formData.assignedTeamMemberIds || formData.assignedTeamMemberIds.length === 0 || formData.assignedTeamMemberIds.includes('all') || formData.assignedTeamMemberIds.length >= team.length)
                      ? '🌐 متاح لكافة أعضاء التيم: العميل والشيت والملفات ستظهر لجميع موظفي الفريق فوراً.'
                      : `👤 متاح لـ (${formData.assignedTeamMemberIds.length}) من الموظفين المحددين بالأسفل + الأدمن.`}
                  </span>
                  <span className="text-[10px] bg-purple-200 text-purple-900 px-1.5 py-0.2 rounded font-black">
                    مزامنة فورية
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto p-1 bg-slate-50 rounded-xl border border-slate-200">
                  {team.map(m => {
                    const isChecked = (formData.assignedTeamMemberIds || []).includes(m.id) || (formData.assignedTeamMemberIds || []).includes('all');
                    return (
                      <label
                        key={m.id}
                        className={`flex items-center gap-2 p-1.5 rounded-lg border text-xs cursor-pointer transition-all ${
                          isChecked ? 'bg-purple-50 border-purple-300 font-bold text-purple-950' : 'bg-white border-slate-200 text-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={e => {
                            let cur = formData.assignedTeamMemberIds || [];
                            // If it currently has 'all', expand it to all ids first
                            if (cur.includes('all')) {
                              cur = team.map(member => member.id);
                            }
                            const updated = e.target.checked
                              ? [...cur, m.id]
                              : cur.filter(id => id !== m.id && id !== 'all');
                            setFormData({ ...formData, assignedTeamMemberIds: updated });
                          }}
                          className="w-3.5 h-3.5 text-purple-600 rounded cursor-pointer"
                        />
                        <span className="truncate">{m.name}</span>
                        <span className="text-[10px] text-slate-400">({m.role})</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">ملاحظات إدارية عن العميل والتجديد:</label>
                <textarea
                  rows={2}
                  value={formData.notes}
                  onChange={e => setFormData({ ...formData, notes: e.target.value })}
                  placeholder="مثال: تم إرسال ملفات السيستمين للهوست مع ربط الدومينين، العميل يفضل السداد عبر التحويل البنكي..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-blue-500 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddModal(false);
                    setEditingRenewal(null);
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
                >
                  {editingRenewal ? 'حفظ التعديلات' : 'تسجيل موعد التجديد'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteConfirmModal && (
        <div
          onClick={() => setDeleteConfirmModal(null)}
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in cursor-pointer"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-slate-200 space-y-4 cursor-default"
          >
            <h3 className="text-sm font-black text-slate-900">{deleteConfirmModal.title}</h3>
            <p className="text-xs text-slate-600">
              هل أنت متأكد من رغبتك في حذف هذا السجل نهائياً من قائمة التجديدات؟
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmModal(null)}
                className="px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  if (deleteConfirmModal.isBulk) {
                    selectedIds.forEach(id => deleteClientRenewal(id));
                    setSelectedIds([]);
                  } else if (deleteConfirmModal.id) {
                    deleteClientRenewal(deleteConfirmModal.id);
                  }
                  setDeleteConfirmModal(null);
                }}
                className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-lg cursor-pointer shadow-2xs"
              >
                تأكيد الحذف
              </button>
            </div>
          </div>
        </div>
      )}
      {/* ================= MODAL: ملف العميل المتكامل وفولدر المستندات وتوزيع التيم ================= */}
      {currentDossierClient && (
        <div
          onClick={() => setSelectedClientForDossier(null)}
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in cursor-pointer"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-white rounded-3xl max-w-3xl w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[92vh] overflow-y-auto cursor-default"
          >
            {/* Header */}
            <div className="flex items-start justify-between pb-3 border-b border-slate-100 gap-3">
              <div className="flex items-center gap-3">
                {currentDossierClient.logoUrl ? (
                  <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 p-1 shadow-md shrink-0 flex items-center justify-center overflow-hidden">
                    <img
                      src={currentDossierClient.logoUrl}
                      alt={currentDossierClient.clientName}
                      className="w-full h-full object-contain"
                    />
                  </div>
                ) : (
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white flex items-center justify-center font-black text-xl shadow-md shrink-0">
                    {currentDossierClient.clientName.charAt(0)}
                  </div>
                )}
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base sm:text-lg font-black text-slate-900">
                      {currentDossierClient.clientName}
                    </h2>
                    <span className="text-[10px] bg-emerald-100 text-emerald-800 font-extrabold px-2.5 py-0.5 rounded-full font-mono">
                      ملف العميل المتكامل 📁
                    </span>
                    {currentDossierClient.contractNumber && (
                      <span className="text-[10px] bg-slate-100 text-slate-700 font-bold px-2 py-0.5 rounded-full font-mono">
                        {currentDossierClient.contractNumber}
                      </span>
                    )}
                    {currentDossierClient.onboardingStage && (
                      <span className="text-[10px] bg-purple-100 text-purple-800 font-bold px-2 py-0.5 rounded-full">
                        {currentDossierClient.onboardingStage}
                      </span>
                    )}
                    {(currentDossierClient.freezeNewTasks || currentDossierClient.serviceHoldWarning) && (
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full border ${
                          currentDossierClient.freezeNewTasks
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        <AlertTriangle className="w-3 h-3" />
                        <span>
                          {currentDossierClient.freezeNewTasks
                            ? 'معلّق مؤقتاً — راجع الإدارة'
                            : 'تنبيه إداري'}
                        </span>
                      </span>
                    )}
                    {(() => {
                      const infraAlerts = getDomainHostingAlerts([currentDossierClient], getTodayIsoDate(), 15);
                      if (infraAlerts.length === 0) return null;
                      return (
                        <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200">
                          <Globe className="w-3 h-3" />
                          <span>تنبيه تجديد ({infraAlerts.length})</span>
                        </span>
                      );
                    })()}
                  </div>
                  <div className="text-xs font-bold text-slate-500 flex items-center gap-2 mt-0.5 flex-wrap">
                    <span className="flex items-center gap-1">
                      <Building className="w-3.5 h-3.5 text-slate-400" />
                      <span>{currentDossierClient.company}</span>
                    </span>
                    {currentDossierClient.websiteUrl && (
                      <a
                        href={formatExternalUrl(currentDossierClient.websiteUrl)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-700 hover:text-sky-900 bg-sky-50 hover:bg-sky-100 px-2 py-0.5 rounded-lg border border-sky-200 transition-colors"
                        title="زيارة الموقع الإلكتروني للعميل"
                      >
                        <Globe className="w-3 h-3 text-sky-600" />
                        <span>زيارة الموقع ↗</span>
                      </a>
                    )}
                  </div>
                </div>
              </div>

              <button
                onClick={() => setSelectedClientForDossier(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* بطاقة تفاصيل ووصف المشروع الفني للعميل (يظهر للموظف والأدمن) */}
            <div className="bg-gradient-to-r from-amber-50/90 via-orange-50/50 to-amber-50/30 p-4 rounded-2xl border border-amber-200/90 shadow-2xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-amber-950 flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-amber-600" />
                  <span>تفاصيل ووصف المشروع الفني:</span>
                </span>
                {isManager && (
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(currentDossierClient)}
                    className="text-[11px] font-bold text-blue-700 hover:text-blue-900 flex items-center gap-1 cursor-pointer bg-white/90 px-2.5 py-1 rounded-lg border border-blue-200 shadow-2xs hover:bg-blue-50 transition-colors"
                  >
                    <Edit3 className="w-3 h-3 text-blue-600" />
                    <span>تعديل الوصف وتفاصيل العميل</span>
                  </button>
                )}
              </div>
              <div className="text-xs text-slate-800 font-medium leading-relaxed bg-white/95 p-3 rounded-xl border border-amber-200/80 shadow-2xs whitespace-pre-wrap">
                {currentDossierClient.projectDescription ? (
                  renderTextWithLinks(currentDossierClient.projectDescription)
                ) : (
                  'لم يتم تسجيل وصف تفصيلي لهذا المشروع بعد. يمكنك إضافته وتعديله من لوحة التحكم.'
                )}
              </div>
            </div>

            {/* Sub-tabs Navigation inside Dossier */}
            <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-2xl text-xs font-bold overflow-x-auto">
              <button
                onClick={() => setDossierActiveTab('folder')}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl transition-all cursor-pointer shrink-0 ${
                  dossierActiveTab === 'folder'
                    ? 'bg-amber-500 text-white shadow-xs font-black'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Folder className="w-4 h-4" />
                <span>فولدر المستندات والملفات</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${dossierActiveTab === 'folder' ? 'bg-white text-amber-900' : 'bg-amber-100 text-amber-800'}`}>
                  {currentDossierClient.folderFiles?.length || 0}
                </span>
              </button>

              <button
                onClick={() => setDossierActiveTab('team_visibility')}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl transition-all cursor-pointer shrink-0 ${
                  dossierActiveTab === 'team_visibility'
                    ? 'bg-purple-600 text-white shadow-xs font-black'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>من يظهر له العميل بالتيم</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${dossierActiveTab === 'team_visibility' ? 'bg-white text-purple-900' : 'bg-purple-100 text-purple-800'}`}>
                  {currentDossierClient.assignedTeamMemberIds?.length || 0}
                </span>
              </button>

              <button
                onClick={() => setDossierActiveTab('notes')}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl transition-all cursor-pointer shrink-0 ${
                  dossierActiveTab === 'notes'
                    ? 'bg-blue-600 text-white shadow-xs font-black'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText className="w-4 h-4" />
                <span>سجل الملاحظات</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${dossierActiveTab === 'notes' ? 'bg-white text-blue-900' : 'bg-blue-100 text-blue-800'}`}>
                  {currentDossierClient.clientNotes?.length || 0}
                </span>
              </button>

              <button
                onClick={() => setDossierActiveTab('overview')}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl transition-all cursor-pointer shrink-0 ${
                  dossierActiveTab === 'overview'
                    ? 'bg-emerald-600 text-white shadow-xs font-black'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>الشيت والاشتراك</span>
              </button>

              <button
                onClick={() => setDossierActiveTab('communications')}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl transition-all cursor-pointer shrink-0 ${
                  dossierActiveTab === 'communications'
                    ? 'bg-rose-600 text-white shadow-xs font-black'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <PhoneCall className="w-4 h-4" />
                <span>التواصل والاجتماعات</span>
                {(() => {
                  const clientMeetingsCount = meetings.filter(m => m.clientRenewalId === currentDossierClient.id || m.clientName?.includes(currentDossierClient.clientName) || m.clientName?.includes(currentDossierClient.company)).length;
                  const clientCallsCount = calls.filter(c => c.clientRenewalId === currentDossierClient.id || c.clientName?.includes(currentDossierClient.clientName) || c.clientName?.includes(currentDossierClient.company)).length;
                  const totalComms = clientMeetingsCount + clientCallsCount;
                  return totalComms > 0 ? (
                    <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${dossierActiveTab === 'communications' ? 'bg-white text-rose-900' : 'bg-rose-100 text-rose-800'}`}>
                      {totalComms}
                    </span>
                  ) : null;
                })()}
              </button>

              <button
                onClick={() => setDossierActiveTab('tasks')}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl transition-all cursor-pointer shrink-0 ${
                  dossierActiveTab === 'tasks'
                    ? 'bg-indigo-600 text-white shadow-xs font-black'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <CheckSquare className="w-4 h-4" />
                <span>المهام المرتبطة</span>
              </button>

              {isStrictAdmin && (
                <>
                  <button
                    onClick={() => setDossierActiveTab('calendar')}
                    className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl transition-all cursor-pointer shrink-0 ${
                      dossierActiveTab === 'calendar'
                        ? 'bg-indigo-700 text-white shadow-xs font-black'
                        : 'text-indigo-700 hover:bg-indigo-50'
                    }`}
                  >
                    <Calendar className="w-4 h-4" />
                    <span>تقويم المحتوى</span>
                  </button>

                  <button
                    onClick={() => setDossierActiveTab('revisions')}
                    className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl transition-all cursor-pointer shrink-0 ${
                      dossierActiveTab === 'revisions'
                        ? 'bg-rose-600 text-white shadow-xs font-black'
                        : 'text-rose-700 hover:bg-rose-50'
                    }`}
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>عداد التعديلات 🔒</span>
                  </button>

                  <button
                    onClick={() => setDossierActiveTab('vault')}
                    className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl transition-all cursor-pointer shrink-0 ${
                      dossierActiveTab === 'vault'
                        ? 'bg-slate-900 text-white shadow-xs font-black'
                        : 'text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>خزنة الحسابات 🔒</span>
                  </button>
                </>
              )}
            </div>

            {isStrictAdmin && dossierActiveTab === 'calendar' && (
              <div className="animate-in fade-in">
                <ContentCalendarAdminPanel
                  clientRenewals={clientRenewals}
                  fixedClientId={currentDossierClient.id}
                />
              </div>
            )}

            {isStrictAdmin && dossierActiveTab === 'revisions' && (
              <div className="animate-in fade-in">
                <RevisionsTrackerPanel
                  clientRenewals={clientRenewals}
                  currency={brandConfig?.systemCurrency || 'ج.م'}
                  fixedClientId={currentDossierClient.id}
                />
              </div>
            )}

            {isStrictAdmin && dossierActiveTab === 'vault' && (
              <div className="animate-in fade-in">
                <ClientCredentialsVaultPanel
                  clientRenewals={clientRenewals}
                  fixedClientId={currentDossierClient.id}
                />
              </div>
            )}

            {/* TAB 1: فولدر المستندات والملفات (التحكم في ظهور الملفات لكل موظف) */}
            {dossierActiveTab === 'folder' && (
              <div className="space-y-4 animate-in fade-in">
                <div className="flex items-center justify-between bg-amber-50/70 p-3.5 rounded-2xl border border-amber-200/90 gap-3">
                  <div>
                    <h4 className="text-xs sm:text-sm font-black text-amber-950 flex items-center gap-2">
                      <Folder className="w-4 h-4 text-amber-600" />
                      <span>فولدر المستندات والملفات المرفوعة للعميل</span>
                    </h4>
                    <p className="text-[11px] text-amber-900/80 font-medium mt-0.5">
                      {isManager
                        ? 'يمكنك كأدمن رفع الملفات وتحديد أي من الموظفين مسموح له برؤية كل ملف على حدة.'
                        : 'الملفات والمستندات المصرح لك برؤيتها والاطلاع عليها من قبل الأدمن.'}
                    </p>
                  </div>

                  {isManager && (
                    <button
                      onClick={() => setShowAddFileModal(!showAddFileModal)}
                      className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl text-xs cursor-pointer shadow-xs flex items-center gap-1.5 shrink-0"
                    >
                      <Plus className="w-4 h-4 stroke-[2.5]" />
                      <span>+ إضافة مستند للفولدر</span>
                    </button>
                  )}
                </div>

                {/* أرشفة العقد PDF وتتبع الدومين والاستضافة (تنبيه قبل 15 يوم) */}
                <DomainHostingTrackerCard
                  domainName={currentDossierClient.domainName}
                  domainExpiryDate={currentDossierClient.domainExpiryDate}
                  hostingProvider={currentDossierClient.hostingProvider}
                  hostingExpiryDate={currentDossierClient.hostingExpiryDate}
                  contractPdfUrl={currentDossierClient.contractPdfUrl}
                  contractPdfName={currentDossierClient.contractPdfName}
                  canEdit={Boolean(isManager)}
                  onSave={updates => updateClientRenewal(currentDossierClient.id, updates)}
                />

                {/* Inline Add Document Form */}
                {showAddFileModal && isManager && (
                  <form onSubmit={handleAddFileSubmit} className="bg-slate-50 p-4 rounded-2xl border-2 border-dashed border-amber-300 space-y-3 text-xs animate-in slide-in-from-top-2">
                    <div className="flex items-center justify-between">
                      <span className="font-black text-slate-800 flex items-center gap-1.5">
                        <Upload className="w-4 h-4 text-amber-600" />
                        <span>إرفاق مستند جديد وتحديد صلاحيات ظهور الملف للموظفين</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowAddFileModal(false)}
                        className="text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Local File Upload Picker */}
                    <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-2">
                      <label className="block font-bold text-slate-700">
                        اختر ملف من جهازك (أو أدخل رابط سحابي بالأسفل):
                      </label>
                      <input
                        type="file"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const fileName = file.name;
                          const sizeMB = (file.size / (1024 * 1024)).toFixed(2) + ' MB';
                          const reader = new FileReader();
                          reader.onload = (ev) => {
                            const dataUrl = ev.target?.result as string;
                            setNewFileData(prev => ({
                              ...prev,
                              name: prev.name || fileName,
                              size: sizeMB,
                              url: dataUrl
                            }));
                          };
                          reader.readAsDataURL(file);
                        }}
                        className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-amber-50 file:text-amber-700 hover:file:bg-amber-100 cursor-pointer"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">اسم المستند أو الملف: *</label>
                        <input
                          type="text"
                          required
                          value={newFileData.name}
                          onChange={e => setNewFileData({ ...newFileData, name: e.target.value })}
                          placeholder="مثال: عقد استضافة وسيرفرات معتمد 2026"
                          className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-amber-500"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 mb-1">تصنيف المستند:</label>
                        <select
                          value={newFileData.category}
                          onChange={e => setNewFileData({ ...newFileData, category: e.target.value as any })}
                          className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-amber-500 cursor-pointer"
                        >
                          <option value="عقد">عقد رسمي 📜</option>
                          <option value="فاتورة">فاتورة أو إيصال سداد 💳</option>
                          <option value="بريف فني">بريف فني ومحتوى العمل 📝</option>
                          <option value="عرض سعر">عرض سعر معتمد 📄</option>
                          <option value="ملفات تصميم">ملفات تصميم وشعار 🎨</option>
                          <option value="أخرى">أخرى 📁</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">رابط المستند السحابي أو التخزين (URL):</label>
                        <input
                          type="text"
                          value={newFileData.url}
                          onChange={e => setNewFileData({ ...newFileData, url: e.target.value })}
                          placeholder="https://drive.google.com/... أو رابط الملف"
                          className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:border-amber-500"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 mb-1">حجم الملف التقديري:</label>
                        <input
                          type="text"
                          value={newFileData.size}
                          onChange={e => setNewFileData({ ...newFileData, size: e.target.value })}
                          placeholder="مثال: 2.4 MB"
                          className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    </div>

                    {/* صلاحيات الموظفين المصرح لهم برؤية هذا الملف */}
                    <div className="p-3 bg-purple-50/80 rounded-xl border border-purple-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-purple-950 flex items-center gap-1.5">
                          <Shield className="w-3.5 h-3.5 text-purple-600" />
                          <span>التحكم في ظهور هذا الملف للموظفين:</span>
                        </label>
                        <span className="text-[10px] text-purple-700 font-bold">
                          {newFileData.allowedTeamMemberIds.length === 0
                            ? 'متاح لجميع الموظفين المسندين للعميل 🌐'
                            : `مخصص لـ (${newFileData.allowedTeamMemberIds.length}) موظف 🔒`}
                        </span>
                      </div>
                      <p className="text-[10px] text-purple-800">
                        حدد الموظف الذي ترغب في أن يظهر له هذا الملف فقط. إذا لم تحدد أي موظف سيظهر لجميع الموظفين المسندين للعميل.
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-1">
                        {team.map(m => {
                          const isAssignedToClient = (currentDossierClient.assignedTeamMemberIds || []).includes(m.id);
                          const isChecked = newFileData.allowedTeamMemberIds.includes(m.id);
                          return (
                            <label
                              key={m.id}
                              className={`flex items-center gap-2 p-1.5 rounded-lg border text-[11px] cursor-pointer ${
                                isChecked
                                  ? 'bg-purple-100 border-purple-400 font-bold text-purple-950'
                                  : 'bg-white border-slate-200 text-slate-700'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={e => {
                                  const updated = e.target.checked
                                    ? [...newFileData.allowedTeamMemberIds, m.id]
                                    : newFileData.allowedTeamMemberIds.filter(id => id !== m.id);
                                  setNewFileData({ ...newFileData, allowedTeamMemberIds: updated });
                                }}
                                className="w-3.5 h-3.5 text-purple-600 rounded cursor-pointer"
                              />
                              <span className="truncate">{m.name}</span>
                              {isAssignedToClient && (
                                <span className="text-[9px] bg-purple-200 text-purple-800 px-1 rounded">مع العميل</span>
                              )}
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setShowAddFileModal(false)}
                        className="px-3.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-200 rounded-lg cursor-pointer"
                      >
                        إلغاء
                      </button>
                      <button
                        type="submit"
                        className="px-4 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-black text-xs rounded-xl shadow-xs cursor-pointer flex items-center gap-1.5"
                      >
                        <Check className="w-4 h-4" />
                        <span>حفظ وإضافة للفولدر</span>
                      </button>
                    </div>
                  </form>
                )}

                {/* Files List */}
                <div className="space-y-2">
                  {(!currentDossierClient.folderFiles || currentDossierClient.folderFiles.length === 0) ? (
                    <div className="bg-slate-50 border border-dashed border-slate-200 rounded-2xl p-8 text-center space-y-2">
                      <Folder className="w-10 h-10 text-slate-300 mx-auto" />
                      <p className="text-xs font-bold text-slate-600">
                        {isManager
                          ? 'لا توجد ملفات أو مستندات في فولدر هذا العميل حتى الآن.'
                          : 'لم يقم الأدمن بمشاركة ملفات أو مستندات معك لهذا العميل حتى الآن.'}
                      </p>
                      {isManager && (
                        <p className="text-[11px] text-slate-400">انقر على زر "+ إضافة مستند للفولدر" أعلاه لإرفاق العقود والفواتير وتحديد صلاحيات ظهورها.</p>
                      )}
                    </div>
                  ) : (
                    currentDossierClient.folderFiles.map(file => {
                      const isFileOpenPerms = editingFilePermsId === file.id;
                      const hasSpecificPerms = file.allowedTeamMemberIds && file.allowedTeamMemberIds.length > 0;
                      const allowedNames = (file.allowedTeamMemberIds || [])
                        .map(id => team.find(m => m.id === id)?.name || id)
                        .join('، ');

                      return (
                        <div
                          key={file.id}
                          className="bg-white p-3.5 rounded-2xl border border-slate-200/90 shadow-2xs hover:shadow-xs hover:border-amber-300 transition-all space-y-3"
                        >
                          <div className="flex items-center justify-between gap-3 text-xs">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center font-black shrink-0">
                                <FileText className="w-5 h-5" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-black text-slate-900 truncate">{file.name}</span>
                                  <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">
                                    {file.category}
                                  </span>
                                  {file.size && (
                                    <span className="text-[10px] font-mono text-slate-400">
                                      {file.size}
                                    </span>
                                  )}
                                  {/* بطاقة الصلاحيات للملف */}
                                  {hasSpecificPerms ? (
                                    <span className="text-[10px] font-bold bg-purple-50 text-purple-800 px-2 py-0.5 rounded-full border border-purple-200 flex items-center gap-1">
                                      <Shield className="w-2.5 h-2.5 text-purple-600" />
                                      <span>متاح فقط لـ: {allowedNames}</span>
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full flex items-center gap-1">
                                      <Users className="w-2.5 h-2.5 text-slate-400" />
                                      <span>متاح لكافة التيم المسند</span>
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-400 mt-1 flex items-center gap-2 flex-wrap">
                                  <span>تاريخ الإضافة: {file.uploadedAt}</span>
                                  {file.uploadedBy && <span>• بواسطة: {file.uploadedBy}</span>}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {file.url && file.url !== '#' && (
                                <a
                                  href={file.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  download={file.name}
                                  className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg text-xs flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                                  title="فتح أو تحميل الملف"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                  <span>فتح / تحميل ↗</span>
                                </a>
                              )}

                              {/* زر تحكم الأدمن في صلاحيات الملف */}
                              {isManager && (
                                <button
                                  type="button"
                                  onClick={() => setEditingFilePermsId(isFileOpenPerms ? null : file.id)}
                                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer flex items-center gap-1 transition-all ${
                                    isFileOpenPerms
                                      ? 'bg-purple-600 text-white border-purple-700 shadow-xs'
                                      : 'bg-purple-50 hover:bg-purple-100 text-purple-800 border-purple-200'
                                  }`}
                                  title="تحديد الموظفين المصرح لهم برؤية هذا الملف"
                                >
                                  <Shield className="w-3.5 h-3.5" />
                                  <span>صلاحيات الملف ⚙️</span>
                                </button>
                              )}

                              {isManager && (
                                <button
                                  onClick={() => {
                                    if (confirm(`هل تريد بالتأكيد حذف المستند: ${file.name}؟`)) {
                                      deleteClientFile(currentDossierClient.id, file.id);
                                      showToast('تم حذف المستند من الفولدر 🗑️');
                                    }
                                  }}
                                  className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer transition-colors"
                                  title="حذف المستند"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Inline Permission Editor for Admin */}
                          {isFileOpenPerms && isManager && (
                            <div className="p-3 bg-purple-50/90 rounded-xl border border-purple-200 space-y-2 animate-in slide-in-from-top-1">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-black text-purple-950 flex items-center gap-1.5">
                                  <Shield className="w-3.5 h-3.5 text-purple-600" />
                                  <span>تحديد الموظفين المصرح لهم برؤية المستند ({file.name}):</span>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    updateClientFilePermissions(currentDossierClient.id, file.id, []);
                                    showToast('تم تعيين الملف متاحاً لجميع موظفي العميل 🌐');
                                  }}
                                  className="text-[10px] font-bold text-purple-700 hover:underline cursor-pointer"
                                >
                                  إتاحة للجميع (عام)
                                </button>
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                                {team.map(m => {
                                  const isAssignedToClient = (currentDossierClient.assignedTeamMemberIds || []).includes(m.id);
                                  const isPermitted = (file.allowedTeamMemberIds || []).includes(m.id);
                                  return (
                                    <label
                                      key={m.id}
                                      className={`flex items-center gap-2 p-2 rounded-lg border text-xs cursor-pointer transition-all ${
                                        isPermitted
                                          ? 'bg-purple-600 text-white border-purple-700 font-bold shadow-2xs'
                                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={isPermitted}
                                        onChange={e => {
                                          const cur = file.allowedTeamMemberIds || [];
                                          const updated = e.target.checked
                                            ? [...cur, m.id]
                                            : cur.filter(id => id !== m.id);
                                          updateClientFilePermissions(currentDossierClient.id, file.id, updated);
                                          showToast(`تم تحديث صلاحية الملف للموظف ${m.name} ✅`);
                                        }}
                                        className="w-3.5 h-3.5 text-purple-600 rounded cursor-pointer"
                                      />
                                      <span className="truncate">{m.name}</span>
                                      {isAssignedToClient && (
                                        <span className={`text-[9px] px-1 rounded ${isPermitted ? 'bg-purple-800 text-purple-100' : 'bg-slate-100 text-slate-600'}`}>
                                          مسند
                                        </span>
                                      )}
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: صلاحيات الظهور بالتيم (واقدر احط كل عميل يظهر لمنين في التيم وكله بيظهر للادمن) */}
            {dossierActiveTab === 'team_visibility' && (
              <div className="space-y-4 animate-in fade-in">
                <div className="bg-purple-50/70 p-3.5 rounded-2xl border border-purple-200 space-y-1">
                  <h4 className="text-xs sm:text-sm font-black text-purple-950 flex items-center gap-2">
                    <Users className="w-4 h-4 text-purple-600" />
                    <span>صلاحيات ظهور العميل لأعضاء الفريق (Team Visibility & Assignment)</span>
                  </h4>
                  <p className="text-[11px] text-purple-900/80 leading-relaxed">
                    <strong>قاعدة الصلاحيات:</strong> الأدمن العام يرى كافة ملفات العملاء دائماً 🔒.
                    حدد من هنا أي موظف في التيم مصرح له برؤية هذا العميل، الوصول لشيت المتابعة، والاطلاع على فولدر مستنداته.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {team.map(member => {
                    const isAssigned = (currentDossierClient.assignedTeamMemberIds || []).includes(member.id);
                    const isAdmin = member.accessLevel === 'admin' || member.id === 'user-1';

                    return (
                      <div
                        key={member.id}
                        onClick={() => handleToggleTeamVisibility(member.id)}
                        className={`p-3 rounded-2xl border text-xs cursor-pointer transition-all flex items-center justify-between gap-3 ${
                          isAssigned
                            ? 'bg-purple-50/90 border-purple-400 text-purple-950 shadow-xs'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={isAssigned}
                            onChange={() => {}} // handled by div click
                            className="w-4 h-4 text-purple-600 rounded border-slate-300 focus:ring-purple-500 cursor-pointer pointer-events-none"
                          />
                          <div className="w-7 h-7 rounded-lg bg-purple-200 text-purple-900 font-black text-xs flex items-center justify-center shrink-0">
                            {member.name.charAt(0)}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 flex items-center gap-1 truncate">
                              <span>{member.name}</span>
                              {isAdmin && <span className="text-[9px] bg-slate-200 text-slate-700 px-1 rounded">أدمن</span>}
                            </div>
                            <div className="text-[10px] text-slate-500 truncate">{member.role}</div>
                          </div>
                        </div>

                        <div>
                          {isAssigned ? (
                            <span className="text-[10px] font-black bg-purple-200 text-purple-900 px-2 py-0.5 rounded-md">
                              مصرح له ✅
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold text-slate-400 bg-slate-100 px-2 py-0.5 rounded-md">
                              غير محدد
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-[11px] text-slate-600 flex items-center justify-between">
                  <span>
                    إجمالي الموظفين المصرح لهم برؤية هذا العميل: <strong>{(currentDossierClient.assignedTeamMemberIds || []).length} موظف</strong>
                  </span>
                  <span className="text-emerald-700 font-bold flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>يتم الحفظ تلقائياً فور النقر</span>
                  </span>
                </div>
              </div>
            )}

            {/* TAB 3: سجل الملاحظات والتدوينات */}
            {dossierActiveTab === 'notes' && (
              <div className="space-y-4 animate-in fade-in">
                <form onSubmit={handleAddNoteSubmit} className="space-y-2">
                  <label className="block text-xs font-black text-slate-800">
                    تدوين ملاحظة جديدة في ملف العميل:
                  </label>
                  <textarea
                    rows={2}
                    value={newClientNoteInput}
                    onChange={e => setNewClientNoteInput(e.target.value)}
                    placeholder="اكتب أي تحديث، مكالمة هاتفية، أو اتفاق جديد مع العميل ليراه باقي الفريق المصرح له..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs focus:outline-none focus:border-blue-500 resize-none font-sans"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={!newClientNoteInput.trim()}
                      className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs cursor-pointer shadow-xs transition-colors"
                    >
                      + تدوين الملاحظة في الملف
                    </button>
                  </div>
                </form>

                <div className="space-y-2">
                  <h4 className="text-xs font-black text-slate-800">سجل التدوينات والملاحظات التاريخية:</h4>
                  {(!currentDossierClient.clientNotes || currentDossierClient.clientNotes.length === 0) ? (
                    <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200 text-center text-xs text-slate-400">
                      لا توجد ملاحظات مدونة في هذا الملف بعد.
                    </div>
                  ) : (
                    currentDossierClient.clientNotes.map(n => (
                      <div key={n.id} className="bg-white p-3 rounded-2xl border border-slate-200/90 shadow-2xs space-y-1 text-xs">
                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                          <span className="text-blue-700 font-extrabold">{n.authorName}</span>
                          <span className="font-mono text-slate-400">{n.date}</span>
                        </div>
                        <p className="text-slate-800 leading-relaxed font-sans">{n.text}</p>
                      </div>
                    ))
                  )}

                  {/* Legacy notes fallback */}
                  {currentDossierClient.notes && (!currentDossierClient.clientNotes || currentDossierClient.clientNotes.length === 0) && (
                    <div className="bg-amber-50/70 p-3 rounded-2xl border border-amber-200 text-xs text-amber-950 font-medium">
                      <strong>ملاحظة تمهيدية:</strong> {currentDossierClient.notes}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 4: الشيت والاشتراك وقنوات التواصل (Overview) */}
            {dossierActiveTab === 'overview' && (
              <div className="space-y-4 animate-in fade-in">
                {/* 📗 GOOGLE SHEET HERO CARD (طلب المستخدم: لينك الشيتات لسهولة الوصول ليها للتيم) */}
                {(() => {
                  const sheetsList = (currentDossierClient.googleSheets && currentDossierClient.googleSheets.length > 0)
                    ? currentDossierClient.googleSheets.filter(s => s.url || s.title)
                    : (currentDossierClient.sheetUrl ? [{ id: 'sheet-1', title: currentDossierClient.sheetTitle || 'شيت متابعة العميل (Google Sheet)', url: currentDossierClient.sheetUrl }] : []);

                  return (
                    <div className="bg-gradient-to-br from-emerald-50 to-teal-50 border-2 border-emerald-300 rounded-2xl p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div className="p-2 bg-emerald-600 text-white rounded-xl shadow-xs">
                            <FileSpreadsheet className="w-5 h-5" />
                          </div>
                          <div>
                            <h4 className="text-xs sm:text-sm font-black text-emerald-950 flex items-center gap-2">
                              <span>شيتات وجداول جوجل للمتابعة (Google Sheets)</span>
                              {sheetsList.length > 0 && (
                                <span className="text-[10px] bg-emerald-200 text-emerald-950 font-black px-2 py-0.5 rounded-full">
                                  {sheetsList.length} شيت
                                </span>
                              )}
                            </h4>
                            <p className="text-[11px] text-emerald-800/80 font-medium">
                              روابط الشيتات المعتمدة لسهولة وصول التيم ومتابعة كافة المهام والبيانات
                            </p>
                          </div>
                        </div>

                        {isManager ? (
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(currentDossierClient)}
                            className="px-2.5 py-1 text-[11px] font-bold bg-white text-emerald-800 hover:bg-emerald-100/80 border border-emerald-200 rounded-lg transition-all cursor-pointer shadow-2xs flex items-center gap-1"
                          >
                            <Plus className="w-3 h-3" />
                            <span>إدارة الشيتات ✏️</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={e => handleOpenEditSheet(e, currentDossierClient)}
                            className="px-2.5 py-1 text-[11px] font-bold bg-white text-emerald-800 hover:bg-emerald-100/80 border border-emerald-200 rounded-lg transition-all cursor-pointer shadow-2xs"
                          >
                            تعديل الرابط ✏️
                          </button>
                        )}
                      </div>

                      {sheetsList.length > 0 ? (
                        <div className="space-y-2 pt-1">
                          {sheetsList.map((sheet, sIdx) => {
                            const isSheetCopied = copiedSheetId === (currentDossierClient.id + (sheet.url || ''));
                            return (
                              <div key={sheet.id || sIdx} className="bg-white/90 p-3 rounded-xl border border-emerald-200 shadow-2xs space-y-2">
                                <div className="text-xs font-black text-slate-800 flex items-center justify-between">
                                  <span className="flex items-center gap-1.5 truncate">
                                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                    <span>{sheet.title || `شيت جوجل #${sIdx + 1}`}</span>
                                  </span>
                                </div>

                                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                                  {sheet.url ? (
                                    <a
                                      href={formatExternalUrl(sheet.url)}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-black shadow-xs transition-all cursor-pointer flex items-center justify-center gap-1.5 hover:scale-[1.01]"
                                    >
                                      <FileSpreadsheet className="w-3.5 h-3.5" />
                                      <span>فتح شيت جوجل في نافذة جديدة (Google Sheets) ↗</span>
                                    </a>
                                  ) : (
                                    <span className="flex-1 text-xs text-slate-400 italic py-1">لا يوجد رابط مسجل لهذا الشيت</span>
                                  )}

                                  {sheet.url && (
                                    <button
                                      type="button"
                                      onClick={e => handleCopySheetLink(e, currentDossierClient, sheet.url)}
                                      className="py-2 px-3 bg-white hover:bg-emerald-100/70 text-emerald-800 border border-emerald-300 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
                                      title="نسخ الرابط"
                                    >
                                      {isSheetCopied ? (
                                        <>
                                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                                          <span>تم النسخ ✅</span>
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="w-3.5 h-3.5 text-emerald-700" />
                                          <span>نسخ الرابط</span>
                                        </>
                                      )}
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="p-3 bg-white/80 rounded-xl border border-dashed border-emerald-300 text-center space-y-1.5">
                          <p className="text-xs font-bold text-slate-600">لا يوجد رابط شيت مسجل لهذا العميل بعد.</p>
                          <button
                            type="button"
                            onClick={e => isManager ? handleOpenEdit(currentDossierClient) : handleOpenEditSheet(e, currentDossierClient)}
                            className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                          >
                            + إضافة رابط شيت جوجل الآن
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* تفاصيل العميل والاشتراك */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200">
                    <div className="text-[10px] text-slate-500 font-bold">باقة الخدمة والسيرفر:</div>
                    <div className="font-black text-slate-900 mt-0.5">{currentDossierClient.serviceName}</div>
                  </div>

                  {/* حقل سعر العقد (Contract Price) - يظهر للأدمن فقط ومخفي تماماً عن واجهة التيم */}
                  {isManager && (
                    <div className="bg-amber-50/80 p-3 rounded-2xl border border-amber-200">
                      <div className="text-[10px] text-amber-800 font-bold flex items-center gap-1">
                        <DollarSign className="w-3.5 h-3.5 text-amber-600" />
                        <span>سعر العقد (للأدمن فقط):</span>
                      </div>
                      <div className="font-mono font-black text-amber-950 text-sm mt-0.5">
                        {currentDossierClient.amount.toLocaleString()} {currentDossierClient.currency}
                      </div>
                    </div>
                  )}

                  <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200">
                    <div className="text-[10px] text-slate-500 font-bold">دورة الاشتراك والتجديد:</div>
                    <div className="font-black text-slate-900 mt-0.5">
                      {currentDossierClient.planCycle}
                    </div>
                  </div>

                  {/* طلب المستخدم: تاريخ البدء وتاريخ التجديد */}
                  <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200">
                    <div className="text-[10px] text-slate-500 font-bold">تاريخ البدء:</div>
                    <div className="font-mono font-black text-slate-900 mt-0.5">
                      {currentDossierClient.startDate || currentDossierClient.createdAt?.split('T')[0] || '—'}
                    </div>
                  </div>

                  <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200">
                    <div className="text-[10px] text-slate-500 font-bold">تاريخ التجديد القادم:</div>
                    <div className="font-mono font-black text-slate-900 mt-0.5 flex items-center justify-between">
                      <span>{currentDossierClient.renewalDate}</span>
                      {(() => {
                        const diff = getDaysRemaining(currentDossierClient.renewalDate);
                        return diff <= 4 && diff >= 0 ? (
                          <span className="text-[10px] bg-amber-500 text-white px-1.5 py-0.2 rounded font-sans font-bold">
                            متبقي {diff} يوم
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-500 font-sans">
                            {diff} يوم
                          </span>
                        );
                      })()}
                    </div>
                  </div>

                  <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 sm:col-span-2">
                    <div className="text-[10px] text-slate-500 font-bold">مسؤول المتابعة بالتيم:</div>
                    <div className="font-black text-indigo-700 mt-0.5">
                      {currentDossierClient.managedBy || 'هدير سعيد'}
                    </div>
                  </div>
                </div>

                {/* قنوات التواصل السريع */}
                <div className="space-y-2">
                  <h4 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                    <Phone className="w-4 h-4 text-emerald-600" />
                    <span>قنوات التواصل المباشر للتيم:</span>
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <a
                      href={getWhatsAppLink(currentDossierClient)}
                      target="_blank"
                      rel="noreferrer"
                      className="p-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 rounded-xl border border-emerald-200 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      <MessageSquare className="w-4 h-4 text-emerald-600" />
                      <span>مراسلة واتساب</span>
                    </a>

                    <a
                      href={`tel:${currentDossierClient.phone}`}
                      className="p-2.5 bg-blue-50 hover:bg-blue-100 text-blue-900 rounded-xl border border-blue-200 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors font-mono"
                    >
                      <Phone className="w-4 h-4 text-blue-600" />
                      <span>{currentDossierClient.phone}</span>
                    </a>

                    {currentDossierClient.email ? (
                      <a
                        href={`mailto:${currentDossierClient.email}`}
                        className="p-2.5 bg-slate-50 hover:bg-slate-100 text-slate-800 rounded-xl border border-slate-200 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors truncate"
                      >
                        <Mail className="w-4 h-4 text-slate-600 shrink-0" />
                        <span className="truncate">{currentDossierClient.email}</span>
                      </a>
                    ) : (
                      <div className="p-2.5 bg-slate-50 text-slate-400 rounded-xl border border-slate-200 text-xs flex items-center justify-center">
                        لا يوجد بريد مسجل
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: تاسكات الشهر ومتابعة الإنجاز للعميل */}
            {dossierActiveTab === 'tasks' && (
              <div className="space-y-5 animate-in fade-in">
                {/* 1. Account Monthly Tasks & Deliverables Tracker */}
                <AccountMonthlyTasksTracker singleClientId={currentDossierClient.id} />

                {/* 2. المهام العامة المرتبطة في جدول مهام السيستم */}
                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                    <CheckSquare className="w-4 h-4 text-slate-600" />
                    <span>المهام الإضافية المرتبطة باسم هذا العميل في جدول مهام السيستم:</span>
                  </h4>

                  {(() => {
                    const linkedTasks = tasks.filter(t =>
                      t.title.includes(currentDossierClient.clientName) ||
                      t.title.includes(currentDossierClient.company) ||
                      (t.relatedTo && t.relatedTo.name && t.relatedTo.name.includes(currentDossierClient.clientName)) ||
                      (currentDossierClient.contractNumber && t.description?.includes(currentDossierClient.contractNumber))
                    );

                    if (linkedTasks.length === 0) {
                      return (
                        <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-center text-xs text-slate-400">
                          لا توجد مهام إضافية مسجلة باسم هذا العميل في الجدول العام.
                        </div>
                      );
                    }

                    return (
                      <div className="space-y-2">
                        {linkedTasks.map(t => {
                          const assignee = team.find(m => m.id === t.assignedToId);
                          return (
                            <div key={t.id} className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-3 text-xs">
                              <div>
                                <div className="font-bold text-slate-900">{t.title}</div>
                                <div className="text-[10px] text-slate-500 mt-0.5">
                                  مكلف بها: <strong>{assignee ? assignee.name : 'غير محدد'}</strong> • موعد التسليم: {t.dueDate}
                                </div>
                              </div>
                              <span className={`text-[10px] font-black px-2.5 py-1 rounded-full ${
                                t.status === 'completed'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : t.status === 'in_progress'
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}>
                                {t.status === 'completed' ? 'مكتملة' : t.status === 'in_progress' ? 'قيد التنفيذ' : 'معلقة'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}

            {/* TAB: التواصل والاجتماعات للعميل (Meetings, Calls, and Actions) */}
            {dossierActiveTab === 'communications' && (
              <div className="space-y-4 animate-in fade-in">
                {/* Header Action Bar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gradient-to-r from-rose-50 via-slate-50 to-blue-50 p-4 rounded-2xl border border-rose-200/80">
                  <div>
                    <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                      <PhoneCall className="w-4 h-4 text-rose-600" />
                      <span>سجل التواصل والاجتماعات لـ {currentDossierClient.clientName}</span>
                    </h3>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      توثيق كافة المكالمات الواردة والصادرة، جدولة الاجتماعات، وتكليف التاسكات المنبثقة فوراً
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {isManager && (
                      <button
                        type="button"
                        onClick={() => setShowClientCallModal(true)}
                        className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-xs rounded-xl shadow-xs transition-all cursor-pointer flex items-center gap-1.5"
                      >
                        <PhoneCall className="w-3.5 h-3.5" />
                        <span>+ تسجيل مكالمة</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowClientMeetingModal(true)}
                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-xs rounded-xl shadow-xs transition-all cursor-pointer flex items-center gap-1.5"
                    >
                      <CalendarCheck className="w-3.5 h-3.5" />
                      <span>+ جدولة اجتماع</span>
                    </button>
                  </div>
                </div>

                {/* Communication KPI Stats */}
                {(() => {
                  const clientMeetings = meetings.filter(m => m.clientRenewalId === currentDossierClient.id || m.clientName?.includes(currentDossierClient.clientName) || m.clientName?.includes(currentDossierClient.company));
                  const clientCalls = isManager ? calls.filter(c => c.clientRenewalId === currentDossierClient.id || c.clientName?.includes(currentDossierClient.clientName) || c.clientName?.includes(currentDossierClient.company)) : [];
                  const actionItemsCount = clientMeetings.reduce((acc, m) => acc + (m.actionItems?.length || 0), 0);

                  return (
                    <div className={`grid ${isManager ? 'grid-cols-3' : 'grid-cols-2'} gap-2.5 text-center text-xs`}>
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                        <span className="text-[10px] text-slate-500 font-bold block">الاجتماعات المسجلة</span>
                        <strong className="text-lg font-black text-blue-600 mt-0.5 block">{clientMeetings.length}</strong>
                      </div>
                      {isManager && (
                        <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                          <span className="text-[10px] text-slate-500 font-bold block">المكالمات الموثقة (للأدمن)</span>
                          <strong className="text-lg font-black text-rose-600 mt-0.5 block">{clientCalls.length}</strong>
                        </div>
                      )}
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                        <span className="text-[10px] text-slate-500 font-bold block">إجراءات وتكليفات تابعة</span>
                        <strong className="text-lg font-black text-amber-600 mt-0.5 block">{actionItemsCount}</strong>
                      </div>
                    </div>
                  );
                })()}

                {/* Timeline of Meetings & Calls */}
                {(() => {
                  const clientMeetings = meetings.filter(m => m.clientRenewalId === currentDossierClient.id || m.clientName?.includes(currentDossierClient.clientName) || m.clientName?.includes(currentDossierClient.company)).map(m => ({ ...m, timelineType: 'meeting' as const }));
                  const clientCalls = isManager ? calls.filter(c => c.clientRenewalId === currentDossierClient.id || c.clientName?.includes(currentDossierClient.clientName) || c.clientName?.includes(currentDossierClient.company)).map(c => ({ ...c, timelineType: 'call' as const })) : [];

                  const combinedTimeline = [...clientMeetings, ...clientCalls].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

                  if (combinedTimeline.length === 0) {
                    return (
                      <div className="bg-slate-50 border border-dashed border-slate-200 rounded-2xl p-8 text-center space-y-2">
                        <PhoneCall className="w-10 h-10 text-slate-300 mx-auto" />
                        <p className="text-xs font-bold text-slate-600">
                          لم يتم توثيق أي مكالمة أو اجتماع مع هذا العميل بعد.
                        </p>
                        <p className="text-[11px] text-slate-400">
                          استخدم الأزرار أعلاه لتسجيل أول مكالمة أو جدولة اجتماع مع توليد المهام تلقائياً.
                        </p>
                      </div>
                    );
                  }

                  return (
                    <div className="space-y-3">
                      <h4 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                        <History className="w-4 h-4 text-slate-500" />
                        <span>السجل الزمني للتواصل (مرتب من الأحدث للأقدم):</span>
                      </h4>

                      {combinedTimeline.map((item: any) => {
                        if (item.timelineType === 'meeting') {
                          const m: Meeting = item;
                          return (
                            <div key={`m-${m.id}`} className="bg-white p-4 rounded-2xl border border-blue-200/80 shadow-2xs space-y-3">
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-xs font-black text-blue-900 flex items-center gap-1">
                                    <CalendarCheck className="w-4 h-4 text-blue-600" />
                                    <span>اجتماع: {m.title}</span>
                                  </span>
                                  <span className="text-[10px] bg-blue-100 text-blue-800 font-bold px-2 py-0.5 rounded-full">
                                    {m.meetingType === 'client' ? 'مع العميل' : m.meetingType === 'partner' ? 'شركة شريكة' : 'داخلي'}
                                  </span>
                                  <span className="text-[10px] bg-slate-100 text-slate-700 font-bold px-2 py-0.5 rounded-full">
                                    {m.locationType === 'online' ? '🌐 أونلاين' : m.locationType === 'in_person' ? '🏢 حضوري' : '📞 هاتفي'}
                                  </span>
                                </div>
                                <span className="text-[11px] font-mono text-slate-500 font-bold">
                                  {m.date} ({m.startTime} - {m.endTime})
                                </span>
                              </div>

                              {m.summary && (
                                <p className="text-xs text-slate-700 bg-slate-50 p-2.5 rounded-xl border border-slate-100 leading-relaxed font-sans">
                                  <strong className="text-slate-900">ملخص الاجتماع: </strong>{m.summary}
                                </p>
                              )}

                              {m.decisions && (
                                <div className="text-xs bg-emerald-50/70 p-2.5 rounded-xl border border-emerald-200 text-emerald-950">
                                  <strong className="text-emerald-900 block mb-1">القرارات المتفق عليها:</strong>
                                  {Array.isArray(m.decisions) ? (
                                    <ul className="list-disc list-inside space-y-0.5">
                                      {m.decisions.map((dec, i) => (
                                        <li key={i}>{dec}</li>
                                      ))}
                                    </ul>
                                  ) : (
                                    <p className="leading-relaxed">{m.decisions}</p>
                                  )}
                                </div>
                              )}

                              {/* Action Items */}
                              {m.actionItems && m.actionItems.length > 0 && (
                                <div className="space-y-1.5 pt-1 border-t border-slate-100">
                                  <strong className="text-[11px] font-black text-slate-800 flex items-center gap-1">
                                    <CheckSquare className="w-3.5 h-3.5 text-indigo-600" />
                                    <span>المهام والتكليفات الناتجة:</span>
                                  </strong>
                                  <div className="space-y-1">
                                    {m.actionItems.map(act => (
                                      <div key={act.id} className="flex items-center justify-between gap-2 p-2 bg-slate-50 rounded-xl border border-slate-200 text-xs">
                                        <div className="flex items-center gap-2">
                                          <CheckCircle2 className={`w-3.5 h-3.5 ${act.isCompleted ? 'text-emerald-600' : 'text-slate-400'}`} />
                                          <span className={act.isCompleted ? 'line-through text-slate-400' : 'text-slate-900 font-medium'}>
                                            {act.title}
                                          </span>
                                          <span className="text-[10px] text-slate-500">
                                            (مسؤول: {act.assignedToName} • تسليم: {act.dueDate})
                                          </span>
                                        </div>

                                        {!act.taskId && !act.createdTaskId && (
                                          <button
                                            type="button"
                                            onClick={() => createTaskFromActionItem({
                                              title: act.title,
                                              assignedToId: act.assignedToId,
                                              dueDate: act.dueDate,
                                              priority: 'high',
                                              category: 'إداري',
                                              meetingId: m.id,
                                              meetingTitle: m.title,
                                              clientName: currentDossierClient.clientName
                                            })}
                                            className="text-[10px] bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold px-2 py-1 rounded-lg border border-indigo-200 transition-colors cursor-pointer"
                                          >
                                            + إنشاء مهمة في جدول التيم ⚡
                                          </button>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        } else {
                          const c: CallLog = item;
                          return (
                            <div key={`c-${c.id}`} className="bg-white p-4 rounded-2xl border border-rose-200/80 shadow-2xs space-y-2.5">
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-xs font-black text-rose-950 flex items-center gap-1">
                                    {(c.callType === 'incoming' || c.type === 'incoming') ? (
                                      <PhoneIncoming className="w-4 h-4 text-emerald-600" />
                                    ) : (
                                      <PhoneOutgoing className="w-4 h-4 text-rose-600" />
                                    )}
                                    <span>مكالمة {(c.callType === 'incoming' || c.type === 'incoming') ? 'واردة' : 'صادرة'}: {c.purpose}</span>
                                  </span>
                                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                    (c.outcome === 'agreed' || c.outcome === 'deal_agreed')
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : (c.outcome === 'requires_followup' || c.outcome === 'needs_follow_up')
                                      ? 'bg-amber-100 text-amber-900'
                                      : 'bg-slate-100 text-slate-700'
                                  }`}>
                                    {(c.outcome === 'agreed' || c.outcome === 'deal_agreed') ? 'تم الاتفاق بنجاح ✓' : (c.outcome === 'requires_followup' || c.outcome === 'needs_follow_up') ? 'يحتاج متابعة ⏱️' : c.outcome === 'no_answer' ? 'لا يوجد رد' : 'تم التواصل'}
                                  </span>
                                  <span className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full font-mono">
                                    {c.durationMinutes} دقيقة
                                  </span>
                                </div>
                                <span className="text-[11px] font-mono text-slate-500 font-bold">
                                  {c.date} {c.time}
                                </span>
                              </div>

                              <div className="text-[11px] text-slate-500">
                                الموظف المسؤول: <strong className="text-slate-800">{c.employeeName}</strong>
                                {c.contactPhone && (
                                  <span className="mr-3 font-mono">الهاتف: {c.contactPhone}</span>
                                )}
                              </div>

                              {c.summary && (
                                <p className="text-xs text-slate-800 bg-slate-50 p-2.5 rounded-xl border border-slate-100 leading-relaxed font-sans">
                                  <strong className="text-slate-900">ملخص ما تم الاتفاق عليه: </strong>{c.summary}
                                </p>
                              )}

                              {c.nextFollowUpDate && (
                                <div className="text-[11px] bg-amber-50 text-amber-900 p-2 rounded-xl border border-amber-200 font-bold flex items-center justify-between">
                                  <span>📅 موعد المتابعة القادمة: {c.nextFollowUpDate}</span>
                                  {c.createdTaskId && (
                                    <span className="text-[10px] bg-white text-emerald-700 px-2 py-0.5 rounded font-black border border-emerald-200">
                                      تم ربط مهمة تابعة في جدول التيم ✓
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        }
                      })}
                    </div>
                  );
                })()}

                {/* Inline Modal: Quick Add Call */}
                {showClientCallModal && (
                  <div
                    onClick={() => setShowClientCallModal(false)}
                    className="fixed inset-0 z-60 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 animate-in fade-in"
                  >
                    <div
                      onClick={e => e.stopPropagation()}
                      className="bg-white rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto"
                    >
                      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                        <div className="flex items-center gap-2">
                          <div className="p-2 bg-rose-50 text-rose-600 rounded-xl">
                            <PhoneCall className="w-5 h-5" />
                          </div>
                          <div>
                            <h3 className="text-sm font-black text-slate-900">تسجيل مكالمة مع {currentDossierClient.clientName}</h3>
                            <p className="text-[11px] text-slate-500">{currentDossierClient.company}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowClientCallModal(false)}
                          className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                        >
                          <X className="w-5 h-5" />
                        </button>
                      </div>

                      <form onSubmit={handleSaveClientCall} className="space-y-3 text-xs">
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">نوع المكالمة:</label>
                            <select
                              value={clientCallForm.callType}
                              onChange={e => setClientCallForm({ ...clientCallForm, callType: e.target.value as CallType })}
                              className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-bold cursor-pointer"
                            >
                              <option value="outgoing">صادرة (اتصال بالعميل)</option>
                              <option value="incoming">واردة (اتصال من العميل)</option>
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">الموظف الذي أجرى المكالمة:</label>
                            <select
                              value={clientCallForm.employeeId}
                              onChange={e => setClientCallForm({ ...clientCallForm, employeeId: e.target.value })}
                              className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-bold cursor-pointer"
                            >
                              {team.map(m => (
                                <option key={m.id} value={m.id}>{m.name}</option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">تاريخ المكالمة:</label>
                            <input
                              type="date"
                              value={clientCallForm.date}
                              onChange={e => setClientCallForm({ ...clientCallForm, date: e.target.value })}
                              className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-mono"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">الوقت:</label>
                            <input
                              type="time"
                              value={clientCallForm.time}
                              onChange={e => setClientCallForm({ ...clientCallForm, time: e.target.value })}
                              className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-mono"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">المدة (بالدقائق):</label>
                            <input
                              type="number"
                              min="1"
                              value={clientCallForm.durationMinutes}
                              onChange={e => setClientCallForm({ ...clientCallForm, durationMinutes: Number(e.target.value) })}
                              className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-mono font-bold"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">الغرض من المكالمة:</label>
                          <input
                            type="text"
                            value={clientCallForm.purpose}
                            onChange={e => setClientCallForm({ ...clientCallForm, purpose: e.target.value })}
                            placeholder="مثال: متابعة خطة المحتوى وتأكيد موعد التجديد"
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-medium"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">ملخص ما تم الاتفاق عليه:</label>
                          <textarea
                            rows={3}
                            value={clientCallForm.summary}
                            onChange={e => setClientCallForm({ ...clientCallForm, summary: e.target.value })}
                            placeholder="اكتب النقاط المتفق عليها مع العميل وتفاصيل المكالمة..."
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-medium resize-none font-sans"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">نتيجة المكالمة:</label>
                            <select
                              value={clientCallForm.outcome}
                              onChange={e => setClientCallForm({ ...clientCallForm, outcome: e.target.value as CallOutcome })}
                              className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-bold cursor-pointer"
                            >
                              <option value="requires_followup">يحتاج متابعة ⏱️</option>
                              <option value="agreed">تم الاتفاق بنجاح ✓</option>
                              <option value="connected">تم التواصل فقط</option>
                              <option value="no_answer">لم يرد العميل</option>
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">موعد المتابعة القادمة:</label>
                            <input
                              type="date"
                              value={clientCallForm.nextFollowUpDate}
                              onChange={e => setClientCallForm({ ...clientCallForm, nextFollowUpDate: e.target.value })}
                              className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-mono"
                            />
                          </div>
                        </div>

                        {/* إنشاء تاسك تلقائي من المكالمة */}
                        {clientCallForm.nextFollowUpDate && (
                          <div className="bg-amber-50/80 p-3 rounded-xl border border-amber-200 space-y-2">
                            <label className="flex items-center gap-2 cursor-pointer font-bold text-amber-950">
                              <input
                                type="checkbox"
                                checked={clientCallForm.createFollowUpTask}
                                onChange={e => setClientCallForm({ ...clientCallForm, createFollowUpTask: e.target.checked })}
                                className="w-4 h-4 text-amber-600 rounded cursor-pointer"
                              />
                              <span>إنشاء مهمة متابعة تلقائياً في جدول مهام السيستم ⚡</span>
                            </label>

                            {clientCallForm.createFollowUpTask && (
                              <div className="grid grid-cols-2 gap-2 pt-1">
                                <div>
                                  <label className="block text-[10px] text-amber-900 font-bold mb-0.5">عنوان المهمة:</label>
                                  <input
                                    type="text"
                                    value={clientCallForm.followUpTaskTitle}
                                    onChange={e => setClientCallForm({ ...clientCallForm, followUpTaskTitle: e.target.value })}
                                    placeholder={`متابعة مع ${currentDossierClient.clientName}`}
                                    className="w-full bg-white border border-amber-300 rounded-lg p-1.5 text-xs font-bold"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] text-amber-900 font-bold mb-0.5">المسؤول عن التنفيذ:</label>
                                  <select
                                    value={clientCallForm.followUpTaskAssigneeId}
                                    onChange={e => setClientCallForm({ ...clientCallForm, followUpTaskAssigneeId: e.target.value })}
                                    className="w-full bg-white border border-amber-300 rounded-lg p-1.5 text-xs font-bold cursor-pointer"
                                  >
                                    {team.map(m => (
                                      <option key={m.id} value={m.id}>{m.name}</option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                          <button
                            type="button"
                            onClick={() => setShowClientCallModal(false)}
                            className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl cursor-pointer"
                          >
                            إلغاء
                          </button>
                          <button
                            type="submit"
                            className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white font-extrabold rounded-xl shadow-xs cursor-pointer flex items-center gap-1.5"
                          >
                            <Check className="w-4 h-4" />
                            <span>حفظ وتوثيق المكالمة</span>
                          </button>
                        </div>
                      </form>
                    </div>
                  </div>
                )}

                {/* Inline Modal: Quick Schedule Meeting */}
                {showClientMeetingModal && (
                  <div
                    onClick={() => setShowClientMeetingModal(false)}
                    className="fixed inset-0 z-60 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 animate-in fade-in"
                  >
                    <div
                      onClick={e => e.stopPropagation()}
                      className="bg-white rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto"
                    >
                      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                        <div className="flex items-center gap-2">
                          <div className="p-2 bg-blue-50 text-blue-600 rounded-xl">
                            <CalendarCheck className="w-5 h-5" />
                          </div>
                          <div>
                            <h3 className="text-sm font-black text-slate-900">جدولة اجتماع مع {currentDossierClient.clientName}</h3>
                            <p className="text-[11px] text-slate-500">{currentDossierClient.company}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowClientMeetingModal(false)}
                          className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                        >
                          <X className="w-5 h-5" />
                        </button>
                      </div>

                      <form onSubmit={handleSaveClientMeeting} className="space-y-3 text-xs">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">عنوان الاجتماع:</label>
                          <input
                            type="text"
                            required
                            value={clientMeetingForm.title}
                            onChange={e => setClientMeetingForm({ ...clientMeetingForm, title: e.target.value })}
                            placeholder="مثال: مناقشة خطة التسويق وعرض أسعار التجديد"
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-bold"
                          />
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">التاريخ:</label>
                            <input
                              type="date"
                              required
                              value={clientMeetingForm.date}
                              onChange={e => setClientMeetingForm({ ...clientMeetingForm, date: e.target.value })}
                              className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-mono"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">وقت البدء:</label>
                            <input
                              type="time"
                              required
                              value={clientMeetingForm.startTime}
                              onChange={e => setClientMeetingForm({ ...clientMeetingForm, startTime: e.target.value })}
                              className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-mono"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">وقت الانتهاء:</label>
                            <input
                              type="time"
                              required
                              value={clientMeetingForm.endTime}
                              onChange={e => setClientMeetingForm({ ...clientMeetingForm, endTime: e.target.value })}
                              className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-mono"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">طريقة الاجتماع:</label>
                            <select
                              value={clientMeetingForm.locationType}
                              onChange={e => setClientMeetingForm({ ...clientMeetingForm, locationType: e.target.value as MeetingLocationType })}
                              className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-bold cursor-pointer"
                            >
                              <option value="online">أونلاين (Google Meet / Zoom)</option>
                              <option value="in_person">حضوري بمقر الشركة أو العميل</option>
                              <option value="phone">مكالمة هاتفية جماعية</option>
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">رابط أو مكان الانعقاد:</label>
                            <input
                              type="text"
                              value={clientMeetingForm.meetingLinkOrLocation}
                              onChange={e => setClientMeetingForm({ ...clientMeetingForm, meetingLinkOrLocation: e.target.value })}
                              placeholder="https://meet.google.com/..."
                              className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-mono text-[11px]"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">المسؤول عن الاجتماع:</label>
                            <select
                              value={clientMeetingForm.hostId}
                              onChange={e => setClientMeetingForm({ ...clientMeetingForm, hostId: e.target.value })}
                              className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-bold cursor-pointer"
                            >
                              {team.map(m => (
                                <option key={m.id} value={m.id}>{m.name}</option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">حالة الاجتماع:</label>
                            <select
                              value={clientMeetingForm.status}
                              onChange={e => setClientMeetingForm({ ...clientMeetingForm, status: e.target.value as MeetingStatus })}
                              className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-bold cursor-pointer"
                            >
                              <option value="scheduled">مجدول 📅</option>
                              <option value="completed">تم بنجاح ✓</option>
                              <option value="cancelled">أُلغي</option>
                              <option value="rescheduled">أُعيدت جدولته</option>
                            </select>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">جدول الأعمال والنقاط للنقاش:</label>
                          <textarea
                            rows={2}
                            value={clientMeetingForm.agenda}
                            onChange={e => setClientMeetingForm({ ...clientMeetingForm, agenda: e.target.value })}
                            placeholder="1. استعراض نتائج الشهر الماضي\n2. خطة الحملات القادمة"
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-medium resize-none font-sans"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">ملخص الاجتماع والقرارات:</label>
                          <textarea
                            rows={2}
                            value={clientMeetingForm.summary}
                            onChange={e => setClientMeetingForm({ ...clientMeetingForm, summary: e.target.value })}
                            placeholder="ملخص ما تم الاتفاق عليه والقرارات المعتمدة..."
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-medium resize-none font-sans"
                          />
                        </div>

                        {/* مهمة ناتجة عن الاجتماع */}
                        <div className="bg-indigo-50/80 p-3 rounded-xl border border-indigo-200 space-y-2">
                          <label className="block text-[11px] font-bold text-indigo-950">
                            مهمة ناتجة عن الاجتماع وموعدها (Action Item):
                          </label>
                          <input
                            type="text"
                            value={clientMeetingForm.actionItemText}
                            onChange={e => setClientMeetingForm({ ...clientMeetingForm, actionItemText: e.target.value })}
                            placeholder="مثال: إرسال عرض السعر المعدل خلال يومين"
                            className="w-full bg-white border border-indigo-300 rounded-lg p-2 font-bold"
                          />
                          {clientMeetingForm.actionItemText.trim() && (
                            <div className="grid grid-cols-2 gap-2 pt-1">
                              <div>
                                <label className="block text-[10px] text-indigo-900 font-bold mb-0.5">الموظف المكلف:</label>
                                <select
                                  value={clientMeetingForm.actionItemAssigneeId}
                                  onChange={e => setClientMeetingForm({ ...clientMeetingForm, actionItemAssigneeId: e.target.value })}
                                  className="w-full bg-white border border-indigo-300 rounded-lg p-1.5 text-xs font-bold cursor-pointer"
                                >
                                  {team.map(m => (
                                    <option key={m.id} value={m.id}>{m.name}</option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="block text-[10px] text-indigo-900 font-bold mb-0.5">الموعد النهائي:</label>
                                <input
                                  type="date"
                                  value={clientMeetingForm.actionItemDueDate}
                                  onChange={e => setClientMeetingForm({ ...clientMeetingForm, actionItemDueDate: e.target.value })}
                                  className="w-full bg-white border border-indigo-300 rounded-lg p-1.5 text-xs font-mono"
                                />
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                          <button
                            type="button"
                            onClick={() => setShowClientMeetingModal(false)}
                            className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl cursor-pointer"
                          >
                            إلغاء
                          </button>
                          <button
                            type="submit"
                            className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-extrabold rounded-xl shadow-xs cursor-pointer flex items-center gap-1.5"
                          >
                            <Check className="w-4 h-4" />
                            <span>جدولة الاجتماع</span>
                          </button>
                        </div>
                      </form>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Modal Bottom Actions */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-100 gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    handleOpenEdit(currentDossierClient);
                    setSelectedClientForDossier(null);
                  }}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>تعديل بيانات العميل الأساسية</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setDeleteConfirmModal({
                      id: currentDossierClient.id,
                      isBulk: false,
                      title: `حذف ملف واشتراك العميل (${currentDossierClient.clientName}) بالكامل؟`
                    });
                    setSelectedClientForDossier(null);
                  }}
                  className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5 border border-rose-200"
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                  <span>حذف العميل</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setSelectedClientForDossier(null)}
                className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                إغلاق الملف
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: إدارة شيتات جوجل ورفع الملفات والمستندات للتيم ================= */}
      {editingSheetClient && (
        <div
          onClick={() => setEditingSheetClient(null)}
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in cursor-pointer"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-lg w-full p-5 shadow-2xl border border-slate-200 space-y-4 cursor-default max-h-[90vh] overflow-y-auto"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center">
                  <FileSpreadsheet className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    إدارة شيتات المتابعة، موقع العميل، واللوجو 📗🌐🎨
                  </h3>
                  <div className="text-[11px] text-slate-500">
                    العميل: <strong className="text-slate-900">{editingSheetClient.clientName}</strong> ({editingSheetClient.company})
                  </div>
                </div>
              </div>
              <button
                onClick={() => setEditingSheetClient(null)}
                className="p-1 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Mode Switcher Tabs */}
            <div className="flex items-center bg-slate-100 p-1 rounded-xl text-xs font-bold gap-1">
              <button
                type="button"
                onClick={() => setSheetModalTab('sheets')}
                className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  sheetModalTab === 'sheets'
                    ? 'bg-emerald-600 text-white shadow-2xs font-black'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>شيتات جوجل</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${sheetModalTab === 'sheets' ? 'bg-emerald-800 text-white' : 'bg-slate-200 text-slate-700'}`}>
                  {modalSheets.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSheetModalTab('website_logo')}
                className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  sheetModalTab === 'website_logo'
                    ? 'bg-sky-600 text-white shadow-2xs font-black'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>الموقع واللوجو 🌐</span>
                {(editingSheetClient.websiteUrl || editingSheetClient.logoUrl) && (
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${sheetModalTab === 'website_logo' ? 'bg-sky-800 text-white' : 'bg-sky-100 text-sky-800'}`}>
                    ✓
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setSheetModalTab('upload_file')}
                className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  sheetModalTab === 'upload_file'
                    ? 'bg-amber-600 text-white shadow-2xs font-black'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>رفع فايل 📎</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${sheetModalTab === 'upload_file' ? 'bg-amber-800 text-white' : 'bg-slate-200 text-slate-700'}`}>
                  {editingSheetClient.folderFiles?.length || 0}
                </span>
              </button>
            </div>

            {/* TAB 1: GOOGLE SHEETS */}
            {sheetModalTab === 'sheets' && (
              <div className="space-y-3.5 animate-in fade-in">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                    <span>روابط شيتات المتابعة المتاحة للتيم:</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setModalSheets(prev => [
                        ...prev,
                        { id: `sheet-${Date.now()}`, title: `شيت متابعة ${prev.length + 1}`, url: '' }
                      ]);
                    }}
                    className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>+ إضافة شيت آخر</span>
                  </button>
                </div>

                <div className="space-y-2.5 max-h-[45vh] overflow-y-auto pr-0.5">
                  {modalSheets.map((sheet, idx) => (
                    <div key={sheet.id || idx} className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                        <span className="flex items-center gap-1 text-emerald-800 font-extrabold">
                          <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                          <span>شيت #{idx + 1}</span>
                        </span>
                        {modalSheets.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              setModalSheets(prev => prev.filter((_, i) => i !== idx));
                            }}
                            className="text-rose-500 hover:text-rose-700 text-[10px] font-bold flex items-center gap-0.5 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>حذف</span>
                          </button>
                        )}
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-0.5">اسم الشيت:</label>
                        <input
                          type="text"
                          value={sheet.title}
                          onChange={e => {
                            const val = e.target.value;
                            setModalSheets(prev => prev.map((s, i) => i === idx ? { ...s, title: val } : s));
                          }}
                          placeholder="مثال: شيت متابعة السيرفرات والمواقع، شيت السوشيال ميديا"
                          className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs focus:outline-none focus:border-emerald-500 font-bold"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-0.5">
                          <label className="block text-[11px] font-bold text-slate-700">رابط شيت جوجل (Google Sheet URL):</label>
                          {sheet.url && (
                            <a
                              href={formatExternalUrl(sheet.url)}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[10px] font-bold text-emerald-700 hover:text-emerald-950 underline flex items-center gap-0.5"
                            >
                              <ExternalLink className="w-2.5 h-2.5" />
                              <span>معاينة وفتح الشيت ↗</span>
                            </a>
                          )}
                        </div>
                        <input
                          type="text"
                          inputMode="url"
                          value={sheet.url}
                          onChange={e => {
                            const val = e.target.value;
                            setModalSheets(prev => prev.map((s, i) => i === idx ? { ...s, url: val } : s));
                          }}
                          placeholder="docs.google.com/spreadsheets/d/... أو https://..."
                          className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs focus:outline-none focus:border-emerald-500 font-mono text-[11px]"
                        />
                        {sheet.url && (
                          <div className="mt-1 flex items-center justify-between text-[10px] text-emerald-950 bg-emerald-100/70 px-2 py-0.5 rounded border border-emerald-200">
                            <span className="font-mono dir-ltr truncate">✓ {formatExternalUrl(sheet.url)}</span>
                            <span className="text-emerald-700 font-bold shrink-0">رابط شيت صالح ✅</span>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="p-2.5 bg-emerald-50 rounded-xl border border-emerald-200 text-[11px] text-emerald-900 leading-relaxed">
                  💡 <strong>ملاحظة المزامنة الفورية:</strong> أي شيت يتم حفظه هنا يتم تسجيله في قاعدة البيانات ويسمع فوراً لكافة أعضاء التيم بدون أي تأخير.
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setEditingSheetClient(null)}
                    className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveSheetLink}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl cursor-pointer shadow-xs flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>حفظ وتعميم الشيتات على التيم</span>
                  </button>
                </div>
              </div>
            )}

            {/* TAB: CLIENT WEBSITE & LOGO (طلب المستخدم: إضافة لينك موقع العميل واللوجو) */}
            {sheetModalTab === 'website_logo' && (
              <div className="space-y-4 animate-in fade-in">
                {/* 1. Website Link Input */}
                <div className="bg-sky-50/80 p-3.5 rounded-2xl border-2 border-sky-300 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-sky-950 flex items-center gap-1.5">
                      <Globe className="w-4 h-4 text-sky-600" />
                      <span>رابط الموقع الإلكتروني للعميل (Website URL):</span>
                    </span>
                    {clientWebsiteInput && (
                      <a
                        href={formatExternalUrl(clientWebsiteInput)}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[10px] font-bold text-sky-700 hover:text-sky-900 underline flex items-center gap-1 cursor-pointer"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>فتح الموقع الآن ↗</span>
                      </a>
                    )}
                  </div>

                  <div>
                    <input
                      type="text"
                      inputMode="url"
                      value={clientWebsiteInput}
                      onChange={e => setClientWebsiteInput(e.target.value)}
                      placeholder="power-tech-eg.com أو https://..."
                      className="w-full bg-white border border-sky-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-sky-600 font-mono text-left dir-ltr font-bold"
                    />
                    {clientWebsiteInput && (
                      <div className="mt-1 flex items-center justify-between text-[10px] text-sky-900 bg-sky-100/70 px-2 py-0.5 rounded border border-sky-200">
                        <span className="font-mono dir-ltr truncate">✓ {formatExternalUrl(clientWebsiteInput)}</span>
                        <a
                          href={formatExternalUrl(clientWebsiteInput)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-sky-700 hover:text-sky-950 font-bold underline flex items-center gap-0.5 shrink-0"
                        >
                          <span>معاينة الرابط</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      </div>
                    )}
                    <p className="text-[10px] text-sky-800/80 mt-1">
                      💡 يمكنك وضع رابط موقع العميل أو رابط الدومين المباشر لفتحه ونسخه بضغطة زر من كارت العميل.
                    </p>
                  </div>
                </div>

                {/* 2. Client Logo Upload & Preview */}
                <div className="bg-slate-50 p-3.5 rounded-2xl border-2 border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                      <ImageIcon className="w-4 h-4 text-blue-600" />
                      <span>شعار / لوجو العميل (Client Logo):</span>
                    </span>
                    {clientLogoInput && (
                      <button
                        type="button"
                        onClick={() => {
                          setClientLogoInput('');
                          showToast('تمت إزالة الشعار واستعادة الحرف الافتراضي');
                        }}
                        className="text-[10px] text-rose-600 hover:text-rose-800 font-bold flex items-center gap-0.5 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>إزالة اللوجو</span>
                      </button>
                    )}
                  </div>

                  {/* Logo Preview Card */}
                  <div className="flex items-center gap-3 bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
                    {clientLogoInput ? (
                      <div className="w-14 h-14 rounded-2xl bg-white border-2 border-emerald-300 p-1 shadow-xs flex items-center justify-center shrink-0 overflow-hidden">
                        <img
                          src={clientLogoInput}
                          alt="Logo Preview"
                          className="w-full h-full object-contain"
                        />
                      </div>
                    ) : (
                      <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white flex items-center justify-center font-black text-xl shadow-xs shrink-0">
                        {editingSheetClient.clientName.charAt(0)}
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="font-extrabold text-xs text-slate-900">
                        {editingSheetClient.clientName}
                      </div>
                      <div className="text-[11px] text-slate-500 font-medium">
                        {editingSheetClient.company}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {clientLogoInput ? '✅ تم تعيين شعار مخصص سيظهر في كارت العميل والملف' : '⚠️ يظهر حالياً الحرف الأول كشعار افتراضي'}
                      </div>
                    </div>
                  </div>

                  {/* Upload Controls */}
                  <div className="space-y-2">
                    <label className="w-full py-2.5 px-4 bg-blue-50 hover:bg-blue-100 border-2 border-dashed border-blue-300 rounded-xl text-xs font-bold text-blue-800 transition-all cursor-pointer flex items-center justify-center gap-2">
                      <Upload className="w-4 h-4 text-blue-600" />
                      <span>{clientLogoInput ? 'تغيير صورة الشعار (اختيار ملف من جهازك) 🖼️' : 'رفع صورة الشعار / اللوجو من جهازك 🖼️'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/jpg,image/webp,image/svg+xml"
                        onChange={handleLogoFileSelectChange}
                        className="hidden"
                      />
                    </label>

                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-slate-400 shrink-0">أو رابط صورة اللوجو:</span>
                      <input
                        type="text"
                        inputMode="url"
                        value={clientLogoInput.startsWith('data:') ? '' : clientLogoInput}
                        onChange={e => setClientLogoInput(e.target.value)}
                        placeholder="https://example.com/logo.png"
                        className="flex-1 bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-xs focus:outline-none focus:border-blue-500 font-mono text-[11px]"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setEditingSheetClient(null)}
                    className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveWebsiteAndLogo}
                    className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold rounded-xl cursor-pointer shadow-xs flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>حفظ موقع العميل واللوجو الآن ✓</span>
                  </button>
                </div>
              </div>
            )}

            {/* TAB 2: DIRECT FILE UPLOAD */}
            {sheetModalTab === 'upload_file' && (
              <div className="space-y-4 animate-in fade-in">
                <form onSubmit={handleSaveUploadedFile} className="bg-amber-50/80 p-3.5 rounded-2xl border-2 border-dashed border-amber-300 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-amber-950 flex items-center gap-1.5">
                      <Upload className="w-4 h-4 text-amber-600" />
                      <span>رفع فايل جديد (PDF, Excel, Word, صورة):</span>
                    </span>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">اختر الملف من جهازك: *</label>
                    <input
                      type="file"
                      required={!uploadedFileItem.url}
                      accept=".pdf,.xlsx,.xls,.doc,.docx,.png,.jpg,.jpeg,.csv,.txt"
                      onChange={handleFileSelectChange}
                      className="w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-amber-600 file:text-white hover:file:bg-amber-700 cursor-pointer bg-white p-2 rounded-xl border border-slate-200"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">اسم الفايل: *</label>
                      <input
                        type="text"
                        required
                        value={uploadedFileItem.name}
                        onChange={e => setUploadedFileItem(prev => ({ ...prev, name: e.target.value }))}
                        placeholder="مثال: عقد استضافة السيرفرات 2026.pdf"
                        className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">تصنيف المستند:</label>
                      <select
                        value={uploadedFileItem.category}
                        onChange={e => setUploadedFileItem(prev => ({ ...prev, category: e.target.value as any }))}
                        className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold focus:outline-none focus:border-amber-500 cursor-pointer"
                      >
                        <option value="بريف فني">بريف فني</option>
                        <option value="عقد">عقد</option>
                        <option value="فاتورة">فاتورة</option>
                        <option value="عرض سعر">عرض سعر</option>
                        <option value="ملفات تصميم">ملفات تصميم</option>
                        <option value="أخرى">أخرى</option>
                      </select>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-full py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-black rounded-xl cursor-pointer shadow-xs flex items-center justify-center gap-1.5 transition-all hover:scale-[1.01]"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>رفع وحفظ الملف لكامل التيم الآن 📤</span>
                  </button>
                </form>

                {/* List of currently uploaded files */}
                <div className="space-y-2">
                  <div className="text-xs font-black text-slate-800 flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Folder className="w-3.5 h-3.5 text-amber-600" />
                      <span>الملفات المرفوعة حالياً لهذا العميل:</span>
                    </span>
                    <span className="text-[10px] font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                      {editingSheetClient.folderFiles?.length || 0} ملف
                    </span>
                  </div>

                  {(!editingSheetClient.folderFiles || editingSheetClient.folderFiles.length === 0) ? (
                    <div className="p-4 text-center bg-slate-50 rounded-xl border border-slate-200 text-slate-400 text-xs">
                      لا توجد ملفات أو مستندات مرفوعة لهذا العميل حتى الآن.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      {editingSheetClient.folderFiles.map(file => (
                        <div
                          key={file.id}
                          className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2 truncate">
                            <FileText className="w-4 h-4 text-amber-600 shrink-0" />
                            <div className="truncate">
                              <span className="font-bold text-slate-900 block truncate">{file.name}</span>
                              <div className="text-[10px] text-slate-400 flex items-center gap-1">
                                <span>{file.category}</span>
                                {file.size && <span>• {file.size}</span>}
                                {file.uploadedBy && <span>• {file.uploadedBy}</span>}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {file.url && file.url !== '#' && (
                              <a
                                href={file.url}
                                target="_blank"
                                rel="noreferrer"
                                download={file.name}
                                className="px-2 py-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Download className="w-3 h-3 text-amber-600" />
                                <span>تحميل</span>
                              </a>
                            )}
                            {isManager && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (confirm(`هل تريد حذف ملف ${file.name}؟`)) {
                                    deleteClientFile(editingSheetClient.id, file.id);
                                    showToast('تم حذف الملف 🗑️');
                                  }
                                }}
                                className="p-1 text-slate-400 hover:text-rose-600 rounded-lg"
                                title="حذف الملف"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setEditingSheetClient(null)}
                    className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl cursor-pointer"
                  >
                    إغلاق
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= MODAL: SUSPEND CONTRACT ================= */}
      {suspendModalClient && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95">
            <div className="p-4 border-b border-slate-100 bg-amber-50/60 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shadow-xs">
                  <PauseCircle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-sm text-slate-800">إيقاف عقد العميل وتوثيق السبب</h3>
                  <p className="text-[11px] text-slate-500">{suspendModalClient.clientName} ({suspendModalClient.company})</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSuspendModalClient(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmSuspend} className="p-5 space-y-4 text-xs">
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-bold">الخدمة:</span>
                  <span className="font-extrabold text-slate-800">{suspendModalClient.serviceName}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-bold">قيمة العقد:</span>
                  <span className="font-black text-slate-900">{suspendModalClient.amount?.toLocaleString()} {suspendModalClient.currency}</span>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">تصنيف سبب الإيقاف:</label>
                <select
                  value={suspendCategoryInput}
                  onChange={e => setSuspendCategoryInput(e.target.value as any)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg font-bold text-slate-800"
                >
                  <option value="client_request">⏸️ طلب العميل مؤقتاً (تجميد)</option>
                  <option value="financial">💳 تعثر مالي / تأخر سداد الدفعات</option>
                  <option value="technical">⚙️ أسباب فنية وتقنية لدى العميل</option>
                  <option value="restructuring">🔄 تغيير النشاط أو إعادة هيكلة</option>
                  <option value="project_done">📦 انتهاء مدة المشروع</option>
                  <option value="other">📝 أسباب أخرى</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  سبب الإيقاف بالتفصيل <span className="text-rose-500">*</span>:
                </label>
                <textarea
                  value={suspendReasonInput}
                  onChange={e => setSuspendReasonInput(e.target.value)}
                  rows={3}
                  placeholder="اكتب هنا سبب إيقاف العقد بدقة (ليكون مسجل ومحفوظ معك دائماً)..."
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-bold focus:ring-2 focus:ring-amber-500/20"
                  required
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">ملاحظات إضافية وتفاصيل المتابعة:</label>
                <textarea
                  value={suspendNotesInput}
                  onChange={e => setSuspendNotesInput(e.target.value)}
                  rows={2}
                  placeholder="أي ملاحظات إضافية أو شروط لإعادة التفعيل..."
                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                />
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSuspendModalClient(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-amber-600 via-orange-600 to-rose-600 hover:from-amber-700 hover:to-rose-700 text-white font-black shadow-md cursor-pointer"
                >
                  تأكيد الإيقاف وحفظ السبب ⏸️
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODALS: WHATSAPP TEMPLATES & INVOICE PDF ================= */}
      {whatsAppModalClient && (
        <WhatsAppRenewalModal
          client={whatsAppModalClient}
          onClose={() => setWhatsAppModalClient(null)}
        />
      )}

      {invoiceModalClient && (
        <ClientInvoiceModal
          client={invoiceModalClient}
          onClose={() => setInvoiceModalClient(null)}
        />
      )}

      {/* Unified Client Activity Timeline Modal */}
      {timelineClient && (
        <ClientActivityTimelineModal
          client={timelineClient}
          onClose={() => setTimelineClient(null)}
        />
      )}

      {/* Client Shareable Public Status Portal Modal */}
      {portalShareClient && (() => {
        const liveClient = clientRenewals.find(c => c.id === portalShareClient.id) || portalShareClient;
        const token = liveClient.portalShareToken || '';
        const portalUrl = typeof window !== 'undefined' && token ? `${window.location.origin}/?portal=${token}` : '';
        const isEnabled = liveClient.portalEnabled !== false;
        const waMessage = `أهلاً بحضرتك أ/ ${liveClient.clientName}،\nيمكنك متابعة حالة الشغل الجاري لـ ${liveClient.company} ونسبة الإنجاز ومواعيد التسليم مباشرة بدون تسجيل دخول عبر هذا الرابط الخاص:\n${portalUrl}`;
        const cleanWa = (liveClient.whatsappNumber || liveClient.phone || '').replace(/[^\d]/g, '');
        const waShareHref = cleanWa
          ? `https://wa.me/${cleanWa.startsWith('0') && cleanWa.length === 11 ? '2' + cleanWa : cleanWa}?text=${encodeURIComponent(waMessage)}`
          : `https://wa.me/?text=${encodeURIComponent(waMessage)}`;

        return (
          <div
            role="dialog"
            aria-modal="true"
            data-testid="client-portal-share-modal"
            className="fixed inset-0 z-[9992] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
            dir="rtl"
          >
            <div className="bg-white rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200">
              <div className="bg-gradient-to-l from-sky-700 via-indigo-700 to-slate-900 text-white p-5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-white/15 flex items-center justify-center">
                    <Globe className="w-5 h-5 text-sky-200" />
                  </div>
                  <div>
                    <h3 className="text-base font-black">بوابة متابعة العميل (رابط مباشر)</h3>
                    <p className="text-xs text-sky-100">{liveClient.company || liveClient.clientName}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPortalShareClient(null)}
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 text-xs">
                <p className="text-slate-600 leading-relaxed">
                  هذا الرابط خاص بـ <strong className="text-slate-900">{liveClient.clientName}</strong> ويعرض له <strong>حالة أعمال الشهر ونسبة الإنجاز ومواعيد التسليم فقط</strong> بدون تسجيل دخول وبدون إظهار أي بيانات داخلية أو مهام سرية.
                </p>

                <div className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-200">
                  <span className="font-bold text-slate-800">حالة تفعيل الرابط للعميل:</span>
                  <button
                    type="button"
                    onClick={() => {
                      const nextEnabled = !isEnabled;
                      updateClientRenewal(liveClient.id, { portalEnabled: nextEnabled });
                      fetch(apiUrl('/api/renewals'), {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ renewal: { ...liveClient, portalEnabled: nextEnabled } })
                      }).catch(() => {});
                      showToast(nextEnabled ? 'تم تفعيل بوابة العميل ✓' : 'تم إيقاف رابط بوابة العميل مؤقتاً 🔒');
                    }}
                    className={`px-3 py-1 rounded-xl font-black cursor-pointer transition-colors ${
                      isEnabled
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                        : 'bg-rose-100 text-rose-800 border border-rose-300'
                    }`}
                  >
                    {isEnabled ? 'مفعّل ويعمل ✓' : 'موقوف مؤقتاً 🔒'}
                  </button>
                </div>

                <div className="space-y-1.5">
                  <label className="block font-bold text-slate-700">الرابط الخاص للمشاركة:</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={portalUrl}
                      dir="ltr"
                      className="flex-1 px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 font-mono text-[11px] text-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(portalUrl).catch(() => {});
                        showToast('تم نسخ رابط بوابة متابعة العميل بنجاح! 📋');
                      }}
                      className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black cursor-pointer inline-flex items-center gap-1 shrink-0"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>نسخ</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <a
                    href={portalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-center inline-flex items-center justify-center gap-1.5"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>معاينة بوابة العميل</span>
                  </a>
                  <a
                    href={waShareHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-center inline-flex items-center justify-center gap-1.5"
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span>إرسال عبر واتساب</span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {isStrictAdmin && financialFileRenewal && (
        <ClientFinancialFileModal
          renewal={financialFileRenewal}
          allContracts={clientFinancialContracts}
          team={team}
          tasks={tasks}
          companyExpenses={companyExpenses}
          currencyFallback={brandConfig?.systemCurrency || 'ج.م'}
          brandName={brandConfig?.brandName || 'سويفت مايند'}
          receivedByName={currentUser?.name || 'المدير العام'}
          onClose={() => setFinancialFileRenewal(null)}
          onCreateContract={addClientFinancialContract}
          onUpdateContract={updateClientFinancialContract}
          onRecordPayment={recordClientPayment}
          onDeletePayment={deleteClientPayment}
          onRecordInstallmentPayment={recordInstallmentPayment}
          onUpdateInstallment={updateClientInstallment}
          onAddExpense={addCompanyExpense}
          onDeleteExpense={deleteCompanyExpense}
          onSyncClientHoldFlags={(clientId, flags) => updateClientRenewal(clientId, flags)}
        />
      )}

      {/* ================= TOAST NOTIFICATION BANNER ================= */}
      {toastMessage && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-slate-900/95 text-white px-5 py-2.5 rounded-2xl shadow-2xl text-xs font-bold flex items-center gap-2 border border-slate-700 animate-in slide-in-from-bottom-2">
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
};
