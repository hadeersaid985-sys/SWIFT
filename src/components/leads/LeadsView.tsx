import React, { useState } from 'react';
import {
  Building,
  Plus,
  ArrowRightLeft,
  Mail,
  Phone,
  Search,
  Filter,
  CheckCircle2,
  Trash2,
  TrendingUp,
  Star,
  MessageSquare,
  Clock,
  Sparkles,
  Calendar,
  DollarSign,
  Edit3,
  Check,
  X,
  UserCheck,
  PhoneCall,
  Users,
  Send,
  FileCheck,
  ExternalLink,
  Shield,
  Briefcase,
  HelpCircle,
  Banknote,
  FileText,
  BadgePercent,
  CheckSquare,
  Square,
  ChevronDown,
  Bell,
  BellRing,
  Volume2,
  History,
  Snowflake,
  AlertTriangle,
  Copy
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { Lead, LeadNegotiationEntry } from '../../types/crm';
import { meetingAlarm } from '../../utils/meetingAlarmSound';
import { LEAD_ALARM_PREVIEW_EVENT } from './LeadFollowUpAlarmModal';
import { ClientActivityTimelineModal } from '../clients/ClientActivityTimelineModal';
import {
  SERVICE_PACKAGE_PRESETS,
  ServicePackageKey,
  calculateLeadConversionCommission,
  evaluateLeadStaleness,
  getStaleLeadsSummary
} from '../../utils/crmPowerFeatures';

export const LeadsView: React.FC = () => {
  const {
    leads,
    visibleLeads,
    team,
    convertLeadToDeal,
    convertLeadToClientAndHandoff,
    deleteLead,
    updateLead,
    addLead,
    assignLeadTeamMembers,
    addLeadNegotiation,
    setOpenQuickModal,
    leadsDueFollowUpTodayCount,
    calls: callLogs,
    currentUser,
    isManager,
    isSalesUser,
    setActiveTab
  } = useCRM();

  const [leadSearch, setLeadSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterSalesMember, setFilterSalesMember] = useState('all');
  const [filterOnlyDueToday, setFilterOnlyDueToday] = useState(false);
  const [filterOnlyStale, setFilterOnlyStale] = useState(false);
  const [timelineLead, setTimelineLead] = useState<Lead | null>(null);
  const [lastCreatedPortalUrl, setLastCreatedPortalUrl] = useState<string | null>(null);
  const [viewMode, setViewModeState] = useState<'cards' | 'table'>(() => {
    try {
      const saved = localStorage.getItem('swiftmynd_crm_leads_view_mode');
      if (saved === 'cards' || saved === 'table') return saved;
    } catch {}
    return 'cards';
  });

  const setViewMode = (mode: 'cards' | 'table') => {
    setViewModeState(mode);
    try {
      localStorage.setItem('swiftmynd_crm_leads_view_mode', mode);
    } catch {}
  };

  // Modal 1: Assign Sales Team Modal (تحديد مين من الموظفين يظهر عندهم العميل)
  const [assignTeamModalLead, setAssignTeamModalLead] = useState<Lead | null>(null);
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);

  // Modal 2: Add Negotiation Entry Modal (تدوين جولة تفاوض وتحديث السعر النهائي)
  const [addNegotiationLead, setAddNegotiationLead] = useState<Lead | null>(null);
  const [negotiationForm, setNegotiationForm] = useState({
    date: new Date().toISOString().split('T')[0],
    type: 'اتصال هاتفي',
    summary: '',
    offeredPrice: '',
    finalPrice: '',
    currency: 'ج.م',
    outcome: 'موافقة مبدئية'
  });

  // Modal 3: Full Lead Edit Modal (تعديل كامل للعميل والوصف والتفاوضات والمصدر)
  const [editModalLead, setEditModalLead] = useState<Lead | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    company: '',
    title: '',
    phone: '',
    email: '',
    source: 'إحالة عميل سابق',
    customSource: '',
    estimatedValue: 0,
    finalPrice: 0,
    currency: 'ج.م',
    status: 'جديد',
    leadScore: 85,
    detailedDescription: '',
    negotiationsHistory: '',
    assignedTeamMemberIds: [] as string[],
    followUpDate: '',
    followUpTime: '11:00',
    followUpNotes: '',
    alarmSoundEnabled: true
  });

  // Modal 4: Interaction Log Modal State (سجل التعاملات والمكالمات مع الأرقام)
  const [logInteractionLead, setLogInteractionLead] = useState<Lead | null>(null);
  const [newInteractionData, setNewInteractionData] = useState({
    type: 'اتصال هاتفي',
    summary: '',
    nextFollowUp: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    dealingsStatus: 'مهتم جداً'
  });

  // Modal 5: Handoff to Team Modal State (تحويل لصفقة ناجحة + عقد + تاسكات شهرية + عمولة سيلز)
  const [handoffModalLead, setHandoffModalLead] = useState<Lead | null>(null);
  const [handoffForm, setHandoffForm] = useState({
    serviceName: SERVICE_PACKAGE_PRESETS[0].label,
    packageKey: 'social_full' as ServicePackageKey,
    generateMonthlyPackageTasks: true,
    accountManagerId: '',
    commissionRate: 5,
    salesOwnerId: '',
    amount: 2500,
    planCycle: 'شهري' as 'شهري' | 'ربع سنوي' | 'نصف سنوي' | 'سنوي',
    currency: 'ج.م',
    assignedTeamIds: [] as string[],
    onboardingNotes: ''
  });
  const [handoffSuccessNotice, setHandoffSuccessNotice] = useState<string | null>(null);

  // Helper to check follow-up status for any lead
  const getFollowUpStatus = (followUpDate?: string) => {
    if (!followUpDate) return null;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const parts = followUpDate.split('-');
    if (parts.length < 3) return null;
    const target = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])).getTime();
    const diffDays = Math.round((target - today) / (1000 * 60 * 60 * 24));

    if (diffDays < 0) {
      return {
        type: 'overdue' as const,
        diffDays,
        text: `⚠️ متأخرة بـ ${Math.abs(diffDays)} يوم!`,
        badgeClass: 'bg-rose-100 text-rose-800 border-rose-300 font-black animate-pulse'
      };
    } else if (diffDays === 0) {
      return {
        type: 'today' as const,
        diffDays: 0,
        text: '🔔 موعد المتابعة اليوم!',
        badgeClass: 'bg-amber-100 text-amber-950 border-amber-300 font-black ring-2 ring-amber-400/50 shadow-xs'
      };
    } else if (diffDays === 1) {
      return {
        type: 'tomorrow' as const,
        diffDays: 1,
        text: '⏳ المتابعة غداً',
        badgeClass: 'bg-blue-100 text-blue-900 border-blue-200 font-bold'
      };
    } else {
      return {
        type: 'upcoming' as const,
        diffDays,
        text: `📅 خلال ${diffDays} أيام (${followUpDate})`,
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-200 font-medium'
      };
    }
  };

  const [filterLeadScope, setFilterLeadScope] = useState<'all' | 'sales' | 'admin'>('all');

  // Active leads pool: Admins see all, sales reps see visibleLeads (only assigned/mentioned ones)
  const activeLeadsList = isManager ? leads : visibleLeads;

  // Counts for Admin filtering between Admin leads and Sales leads
  const adminOnlyCount = leads.filter(l => {
    const isSalesL = l.leadType === 'sales' || l.isSalesLead || (l.assignedTeamMemberIds && l.assignedTeamMemberIds.some(id => id !== 'user-1')) || (l.assignedToId && l.assignedToId !== 'user-1');
    return !isSalesL;
  }).length;

  const salesLeadsCount = leads.filter(l => {
    const isSalesL = l.leadType === 'sales' || l.isSalesLead || (l.assignedTeamMemberIds && l.assignedTeamMemberIds.some(id => id !== 'user-1')) || (l.assignedToId && l.assignedToId !== 'user-1');
    return isSalesL;
  }).length;

  // Stale / Cold leads summary for current user scope
  const staleLeadsSummary = getStaleLeadsSummary(activeLeadsList, callLogs);

  // Filter leads
  const filteredLeads = activeLeadsList.filter(l => {
    // Admin distinction between Admin leads and Sales leads
    if (isManager && filterLeadScope !== 'all') {
      const isSalesL = l.leadType === 'sales' || l.isSalesLead || (l.assignedTeamMemberIds && l.assignedTeamMemberIds.some(id => id !== 'user-1')) || (l.assignedToId && l.assignedToId !== 'user-1');
      if (filterLeadScope === 'sales' && !isSalesL) return false;
      if (filterLeadScope === 'admin' && isSalesL) return false;
    }

    if (filterStatus !== 'all' && l.status !== filterStatus) return false;
    if (filterOnlyStale && !evaluateLeadStaleness(l, callLogs).isStale) return false;
    if (filterSalesMember !== 'all') {
      const assigned = l.assignedTeamMemberIds || (l.assignedToId ? [l.assignedToId] : []);
      const mentions = l.mentionedUserIds || [];
      const isMaibelFilter = filterSalesMember === 'user-maibel' || filterSalesMember.toLowerCase().includes('maibel');
      const textToScan = `${l.detailedDescription || ''} ${l.notes || ''} ${l.negotiationsHistory || ''} ${l.followUpNotes || ''}`.toLowerCase();
      const isMentionedInText = isMaibelFilter && (textToScan.includes('مايبل') || textToScan.includes('maibel'));
      const isMatching = assigned.includes(filterSalesMember) ||
        mentions.includes(filterSalesMember) ||
        (isMaibelFilter && (assigned.some(id => id.toLowerCase().includes('maibel')) || mentions.some(id => id.toLowerCase().includes('maibel')))) ||
        isMentionedInText;
      if (!isMatching) return false;
    }
    if (filterOnlyDueToday) {
      if (!l.followUpDate) return false;
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const parts = l.followUpDate.split('-');
      if (parts.length < 3) return false;
      const target = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])).getTime();
      const diffDays = Math.round((target - today) / (1000 * 60 * 60 * 24));
      if (diffDays > 0) return false;
    }
    if (leadSearch.trim()) {
      const q = leadSearch.toLowerCase();
      return (
        l.name.toLowerCase().includes(q) ||
        l.company.toLowerCase().includes(q) ||
        l.email.toLowerCase().includes(q) ||
        l.phone.includes(q) ||
        (l.source && l.source.toLowerCase().includes(q)) ||
        (l.customSource && l.customSource.toLowerCase().includes(q)) ||
        (l.detailedDescription && l.detailedDescription.toLowerCase().includes(q)) ||
        (l.negotiationsHistory && l.negotiationsHistory.toLowerCase().includes(q)) ||
        (l.followUpNotes && l.followUpNotes.toLowerCase().includes(q))
      );
    }
    return true;
  });

  // Sales members list for easy assignment
  const salesTeamMembers = team.filter(
    m =>
      m.isSales ||
      m.department === 'المبيعات' ||
      m.role?.toLowerCase().includes('sales') ||
      m.role?.toLowerCase().includes('سيلز') ||
      m.id === 'user-maibel' ||
      m.id === 'user-1'
  );

  // Helper to open assign modal
  const handleOpenAssignModal = (lead: Lead) => {
    setAssignTeamModalLead(lead);
    setSelectedMemberIds(lead.assignedTeamMemberIds || (lead.assignedToId ? [lead.assignedToId] : []));
  };

  // Save assigned team
  const handleSaveAssignedTeam = (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignTeamModalLead) return;
    const hasSalesAssignee = selectedMemberIds.some(id => id !== 'user-1');
    const mergedMentions = Array.from(new Set([
      ...(assignTeamModalLead.mentionedUserIds || []),
      ...selectedMemberIds
    ]));
    assignLeadTeamMembers(assignTeamModalLead.id, selectedMemberIds);
    updateLead(assignTeamModalLead.id, {
      assignedToId: selectedMemberIds[0] || currentUser.id,
      assignedTeamMemberIds: selectedMemberIds,
      mentionedUserIds: mergedMentions,
      leadType: hasSalesAssignee ? 'sales' : assignTeamModalLead.leadType,
      isSalesLead: hasSalesAssignee ? true : assignTeamModalLead.isSalesLead
    });
    setAssignTeamModalLead(null);
  };

  // Open negotiation modal
  const handleOpenNegotiationModal = (lead: Lead) => {
    setAddNegotiationLead(lead);
    setNegotiationForm({
      date: new Date().toISOString().split('T')[0],
      type: 'اتصال هاتفي',
      summary: '',
      offeredPrice: lead.estimatedValue ? String(lead.estimatedValue) : '',
      finalPrice: lead.finalPrice ? String(lead.finalPrice) : '',
      currency: lead.currency || 'ج.م',
      outcome: 'موافقة مبدئية'
    });
  };

  // Save negotiation
  const handleSaveNegotiation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!addNegotiationLead || !negotiationForm.summary.trim()) return;

    addLeadNegotiation(addNegotiationLead.id, {
      date: negotiationForm.date,
      type: negotiationForm.type,
      summary: negotiationForm.summary.trim(),
      offeredPrice: negotiationForm.offeredPrice ? Number(negotiationForm.offeredPrice) : undefined,
      finalPrice: negotiationForm.finalPrice ? Number(negotiationForm.finalPrice) : undefined,
      currency: negotiationForm.currency,
      outcome: negotiationForm.outcome,
      authorName: currentUser.name,
      authorId: currentUser.id
    });

    setAddNegotiationLead(null);
  };

  // Open Edit Modal
  const handleOpenEditModal = (lead: Lead) => {
    setEditModalLead(lead);
    const isCustom =
      lead.source !== 'إحالة عميل سابق' &&
      lead.source !== 'الموقع الإلكتروني' &&
      lead.source !== 'إعلان ممول' &&
      lead.source !== 'لينكد إن' &&
      lead.source !== 'مؤتمر / ملتقى' &&
      lead.source !== 'محادثة واتساب مباشر' &&
      lead.source !== 'مكالمة هاتفية واردة' &&
      lead.source !== 'تيك توك';

    setEditForm({
      name: lead.name,
      company: lead.company,
      title: lead.title || '',
      phone: lead.phone,
      email: lead.email || '',
      source: isCustom ? 'مصدر آخر' : lead.source,
      customSource: isCustom ? lead.source : (lead.customSource || ''),
      estimatedValue: lead.estimatedValue || 0,
      finalPrice: lead.finalPrice || 0,
      currency: lead.currency || 'ج.م',
      status: lead.status,
      leadScore: lead.leadScore || 85,
      detailedDescription: lead.detailedDescription || '',
      negotiationsHistory: lead.negotiationsHistory || '',
      assignedTeamMemberIds: lead.assignedTeamMemberIds || (lead.assignedToId ? [lead.assignedToId] : []),
      followUpDate: lead.followUpDate || '',
      followUpTime: lead.followUpTime || '11:00',
      followUpNotes: lead.followUpNotes || '',
      alarmSoundEnabled: lead.alarmSoundEnabled !== false
    });
  };

  // Save Full Edit
  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editModalLead) return;

    const finalSource = editForm.source === 'مصدر آخر' ? (editForm.customSource.trim() || 'مصدر مخصص') : editForm.source;

    const hasNonAdminAssignees = editForm.assignedTeamMemberIds.some(id => id !== 'user-1');
    const mergedMentions = Array.from(new Set([
      ...(editModalLead.mentionedUserIds || []),
      ...editForm.assignedTeamMemberIds
    ]));
    updateLead(editModalLead.id, {
      name: editForm.name.trim(),
      company: editForm.company.trim(),
      title: editForm.title.trim(),
      phone: editForm.phone.trim(),
      email: editForm.email.trim(),
      source: finalSource,
      customSource: editForm.source === 'مصدر آخر' ? editForm.customSource.trim() : undefined,
      estimatedValue: Number(editForm.estimatedValue) || 0,
      finalPrice: editForm.finalPrice ? Number(editForm.finalPrice) : undefined,
      currency: editForm.currency || 'ج.م',
      status: editForm.status as any,
      leadScore: Number(editForm.leadScore) || 85,
      followUpDate: editForm.followUpDate ? editForm.followUpDate : undefined,
      followUpTime: editForm.followUpTime ? editForm.followUpTime : undefined,
      followUpNotes: editForm.followUpNotes?.trim() || undefined,
      alarmSoundEnabled: editForm.alarmSoundEnabled,
      detailedDescription: editForm.detailedDescription.trim(),
      negotiationsHistory: editForm.negotiationsHistory.trim(),
      leadType: hasNonAdminAssignees ? 'sales' : 'admin',
      isSalesLead: hasNonAdminAssignees,
      assignedTeamMemberIds: editForm.assignedTeamMemberIds,
      mentionedUserIds: mergedMentions,
      assignedToId: editForm.assignedTeamMemberIds[0] || editModalLead.assignedToId
    });

    setEditModalLead(null);
  };

  // Handle Log Interaction Submit
  const handleSaveInteraction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!logInteractionLead || !newInteractionData.summary.trim()) return;

    const currentNotes = (logInteractionLead as any).dealingsHistory || [];
    const newEntry = {
      id: 'deal-log-' + Date.now(),
      date: new Date().toISOString().split('T')[0],
      type: newInteractionData.type,
      summary: newInteractionData.summary.trim(),
      nextFollowUp: newInteractionData.nextFollowUp,
      status: newInteractionData.dealingsStatus
    };

    updateLead(logInteractionLead.id, {
      status: newInteractionData.dealingsStatus as any,
      followUpDate: newInteractionData.nextFollowUp || undefined,
      notes: `[${newEntry.date} - ${newEntry.type}]: ${newEntry.summary}`,
      ...({ dealingsHistory: [newEntry, ...currentNotes] } as any)
    });

    setLogInteractionLead(null);
    setNewInteractionData({
      type: 'اتصال هاتفي',
      summary: '',
      nextFollowUp: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      dealingsStatus: 'مهتم جداً'
    });
  };

  // Open Handoff / Lead Won Wizard Modal
  const handleOpenHandoff = (lead: Lead) => {
    const defaultAccManager = team.find(m => m.isAccountManager)?.id || '';
    const defaultSalesOwner = lead.assignedToId || currentUser.id;
    setHandoffModalLead(lead);
    setHandoffForm({
      serviceName: SERVICE_PACKAGE_PRESETS[0].label,
      packageKey: 'social_full',
      generateMonthlyPackageTasks: true,
      accountManagerId: defaultAccManager,
      commissionRate: 5,
      salesOwnerId: defaultSalesOwner,
      amount: lead.finalPrice || lead.estimatedValue || 5000,
      planCycle: 'شهري',
      currency: lead.currency || 'ج.م',
      assignedTeamIds:
        lead.assignedTeamMemberIds && lead.assignedTeamMemberIds.length > 0
          ? lead.assignedTeamMemberIds
          : lead.assignedToId
          ? [lead.assignedToId]
          : [],
      onboardingNotes: lead.notes || lead.detailedDescription ? `وصف العميل واحتياجاته: ${lead.detailedDescription || lead.notes}` : ''
    });
  };

  // Submit Handoff to Team (1-Click Lead Won -> Client Renewal + Monthly Tasks + Sales Commission)
  const handleConfirmHandoff = (e: React.FormEvent) => {
    e.preventDefault();
    if (!handoffModalLead) return;

    const result = convertLeadToClientAndHandoff(handoffModalLead.id, {
      serviceName: handoffForm.serviceName,
      amount: Number(handoffForm.amount) || 2500,
      planCycle: handoffForm.planCycle,
      currency: handoffForm.currency,
      assignedTeamIds: handoffForm.assignedTeamIds,
      onboardingNotes: handoffForm.onboardingNotes,
      packageKey: handoffForm.packageKey,
      generateMonthlyPackageTasks: handoffForm.generateMonthlyPackageTasks,
      accountManagerId: handoffForm.accountManagerId || undefined,
      commissionRate: Number(handoffForm.commissionRate) || 5,
      salesOwnerId: handoffForm.salesOwnerId || undefined
    });

    const leadName = handoffModalLead.name;
    setHandoffModalLead(null);
    if (result && result.portalShareToken && typeof window !== 'undefined') {
      setLastCreatedPortalUrl(`${window.location.origin}/?portal=${result.portalShareToken}`);
    } else {
      setLastCreatedPortalUrl(null);
    }
    const extraDetails = result
      ? ` — تم توليد ${result.tasksCreated} مهمة شهرية وتوزيعها وحساب عمولة ${result.commissionAmount.toLocaleString()} ${handoffForm.currency} تلقائياً`
      : '';
    setHandoffSuccessNotice(`تم تحويل "${leadName}" إلى صفقة ناجحة وعميل رسمي${extraDetails} 🚀`);
    setTimeout(() => setHandoffSuccessNotice(null), 10000);
  };

  return (
    <div className="space-y-6 pb-12 animate-in fade-in">
      {/* Success Notification Alert */}
      {handoffSuccessNotice && (
        <div className="bg-emerald-600 text-white p-3.5 rounded-2xl shadow-md flex flex-wrap items-center justify-between gap-3 animate-in slide-in-from-top-2">
          <div className="flex items-center gap-2 text-xs font-black">
            <Sparkles className="w-4 h-4 text-emerald-200 shrink-0" />
            <span>{handoffSuccessNotice}</span>
          </div>
          <div className="flex items-center gap-2">
            {lastCreatedPortalUrl && (
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(lastCreatedPortalUrl).catch(() => {});
                }}
                className="px-3 py-1 bg-emerald-800 hover:bg-emerald-900 text-white rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>نسخ رابط بوابة العميل</span>
              </button>
            )}
            <button
              onClick={() => setActiveTab('renewals')}
              className="px-3 py-1 bg-white text-emerald-800 rounded-xl text-xs font-bold hover:bg-emerald-50 cursor-pointer"
            >
              الانتقال لملفات العملاء 📁
            </button>
          </div>
        </div>
      )}

      {/* Stale / Cold Leads Alert Banner (مؤشر العميل البارد وتنبيه ركود السيلز) */}
      {staleLeadsSummary.staleCount > 0 && (
        <div
          data-testid="stale-leads-alert-banner"
          className="bg-gradient-to-l from-sky-50 via-indigo-50 to-rose-50 border border-rose-200/80 p-3.5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-rose-100 border border-rose-200 flex items-center justify-center shrink-0">
              <Snowflake className="w-5 h-5 text-rose-600" />
            </div>
            <div>
              <div className="text-xs sm:text-sm font-black text-slate-900 flex flex-wrap items-center gap-2">
                <span>تنبيه ركود السيلز: يوجد {staleLeadsSummary.staleCount} عميل بارد بدون تحديث لأكثر من 3 أيام</span>
                {staleLeadsSummary.criticalCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black">
                    {staleLeadsSummary.criticalCount} راكد +5 أيام ❄️
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-600 font-semibold mt-0.5">
                تواصل مع العملاء الباردين الآن أو وثّق آخر تحديث في السجل الزمني حتى لا تضيع الفرص الساخنة.
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="filter-stale-leads-btn"
            onClick={() => setFilterOnlyStale(prev => !prev)}
            className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer shrink-0 border ${
              filterOnlyStale
                ? 'bg-rose-600 text-white border-rose-700 shadow-xs'
                : 'bg-white text-rose-700 border-rose-300 hover:bg-rose-50'
            }`}
          >
            {filterOnlyStale
              ? `عرض جميع العملاء (${activeLeadsList.length})`
              : `عرض العملاء الباردين فقط (${staleLeadsSummary.staleCount}) ❄️`}
          </button>
        </div>
      )}

      {/* Role Visibility Indicator */}
      <div className="bg-slate-100 border border-slate-200/80 px-4 py-2.5 rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-purple-600" />
          <span className="font-bold text-slate-800">
            {isManager ? (
              <>
                <strong className="text-purple-700 font-black">صلاحيات الإدارة والأدمن 🔒:</strong> تظهر لك جميع العملاء المحتملين، مع إمكانية تحديد أي عميل يظهر لأي موظف في المبيعات (مثل مايبل Maibel).
              </>
            ) : (
              <>
                <strong className="text-purple-700 font-black">قسم المبيعات ({currentUser.name}) 👤:</strong> تظهر لك فقط العملاء المحتملة المحددة والمكلفة لك من الإدارة (المعلم عليها لك حصراً).
              </>
            )}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-mono font-bold bg-white px-2.5 py-0.5 rounded-lg border border-slate-200 text-slate-600">
            المعروض: {filteredLeads.length} من أصل {leads.length} عميل محتمل
          </span>
        </div>
      </div>

      {/* Follow-up Alerts & Notifications Banner (تنبيهات مواعيد متابعة العملاء المحتملين) */}
      {leadsDueFollowUpTodayCount > 0 && (
        <div className="bg-gradient-to-r from-amber-500 via-orange-500 to-rose-600 text-white p-4 rounded-2xl shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-3 animate-in fade-in">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/20 backdrop-blur-xs flex items-center justify-center shrink-0 border border-white/30">
              <Calendar className="w-5 h-5 text-white animate-bounce" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-black text-sm sm:text-base">
                  🔔 تنبيه عاجل: مواعيد متابعة العملاء مستحقة اليوم ({leadsDueFollowUpTodayCount} عميل محتمل)
                </span>
                <span className="bg-white text-rose-700 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full shadow-2xs">
                  تواصل فوري الآن
                </span>
              </div>
              <p className="text-xs text-white/95 mt-0.5 font-medium">
                حان الموعد المحدد للتواصل الهاتفي أو إرسال عروض الواتساب لهؤلاء العملاء لإتمام التعاقد.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent(LEAD_ALARM_PREVIEW_EVENT))}
              className="px-3.5 py-2 rounded-xl text-xs font-black bg-white text-rose-700 hover:bg-rose-50 transition-all cursor-pointer shadow-sm flex items-center gap-1.5"
              title="فتح نافذة منبه متابعة العملاء وتشغيل الرنين الصوتي الآن"
            >
              <BellRing className="w-4 h-4" />
              <span>فتح منبه اليوم (صوت + بوب أب)</span>
            </button>
            <button
              onClick={() => setFilterOnlyDueToday(!filterOnlyDueToday)}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer shadow-sm ${
                filterOnlyDueToday
                  ? 'bg-white text-orange-700 shadow-md ring-2 ring-white/60'
                  : 'bg-white/20 hover:bg-white text-white hover:text-orange-700 border border-white/40'
              }`}
            >
              {filterOnlyDueToday ? '✓ جاري عرض متابعات اليوم فقط' : 'عرض متابعات اليوم فقط 🎯'}
            </button>
          </div>
        </div>
      )}

      {/* Top Header */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-purple-50 text-purple-700 border border-purple-200">
            <Building className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">
                العملاء المحتملون والمبيعات (Sales Leads & Negotiations)
              </h1>
              <span className="text-[10px] bg-purple-100 text-purple-800 font-extrabold px-2.5 py-0.5 rounded-full">
                {filteredLeads.length} عميل محتمل
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              متابعة عملاء المبيعات، توثيق جولات التفاوض، تحديد السعر النهائي بالجنيه، ومنبه صوتي + بوب أب 3 مرات يومياً لمواعيد التواصل.
            </p>
          </div>
        </div>

        {/* TOP ACTION BAR: إضافة عميل محتمل جديد + تشغيل منبه المتابعات */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent(LEAD_ALARM_PREVIEW_EVENT))}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-black rounded-xl shadow-2xs transition-all cursor-pointer"
            title="معاينة وتشغيل منبه متابعة العملاء (صوت ورنين + نافذة بوب أب) 3 مرات يومياً"
          >
            <BellRing className="w-4 h-4 text-amber-600" />
            <span>منبه العملاء (3 مرات يومياً)</span>
          </button>
          <button
            onClick={() => setOpenQuickModal('lead')}
            className="flex items-center gap-1.5 px-4 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white text-xs font-black rounded-xl shadow-xs transition-all cursor-pointer hover:scale-[1.01]"
            title="تسجيل عميل محتمل جديد برقم التواصل والمصدر والسعر النهائي"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>+ تسجيل عميل محتمل جديد</span>
          </button>
        </div>
      </div>

      {/* SALES BANNER FOR SALES USERS (e.g. Maibel) */}
      {!isManager && isSalesUser && (
        <div className="bg-gradient-to-r from-purple-900 via-indigo-900 to-slate-900 text-white p-4 rounded-2xl border border-purple-500/40 shadow-sm flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-500/20 border border-purple-400/40 flex items-center justify-center text-purple-300">
              <Building className="w-5 h-5 text-purple-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-black text-sm text-white">حساب المبيعات: {currentUser.name}</span>
                <span className="bg-purple-500/30 text-purple-200 border border-purple-400/40 text-[10px] font-black px-2 py-0.5 rounded-full">
                  سيلز 💼
                </span>
              </div>
              <p className="text-xs text-purple-200/90 mt-0.5">
                تظهر لكِ هنا حصرياً العملاء التي تم عمل منشن لكِ عليها أو إسنادها لكِ، مع إمكانية إضافة عملاء محتملين جدد وتوثيق جولات التفاوض.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs bg-white/10 px-3 py-1.5 rounded-xl font-bold font-mono text-purple-200">
              {filteredLeads.length} عميل محتمل مسند لكِ
            </span>
            <button
              onClick={() => setOpenQuickModal('lead')}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-gradient-to-r from-purple-500 to-indigo-600 hover:from-purple-600 hover:to-indigo-700 text-white text-xs font-black rounded-xl shadow-xs transition-all cursor-pointer hover:scale-[1.02]"
              title="تسجيل عميل محتمل جديد"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>+ إضافة عميل محتمل</span>
            </button>
          </div>
        </div>
      )}

      {/* Filter, Sales Member Switcher, View Switcher & Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Status Tabs and Admin Scope Switcher */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Scope Tabs: الكل / عملاء السيلز / عملاء الإدارة (الأدمن) */}
            {isManager && (
              <div className="flex items-center bg-purple-50/80 p-1 rounded-xl border border-purple-200 gap-1">
                <span className="font-bold text-purple-900 text-[11px] px-1.5">تصنيف العملاء:</span>
                <button
                  onClick={() => setFilterLeadScope('all')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer text-xs ${
                    filterLeadScope === 'all'
                      ? 'bg-purple-600 text-white shadow-2xs'
                      : 'text-purple-800 hover:bg-purple-100'
                  }`}
                >
                  الكل ({leads.length})
                </button>
                <button
                  onClick={() => setFilterLeadScope('sales')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer text-xs flex items-center gap-1 ${
                    filterLeadScope === 'sales'
                      ? 'bg-purple-600 text-white shadow-2xs'
                      : 'text-purple-800 hover:bg-purple-100'
                  }`}
                  title="العملاء المسندة لمايبل ومسؤولي المبيعات"
                >
                  <span>عملاء السيلز (مايبل) 💼</span>
                  <span className="font-mono text-[10px]">({salesLeadsCount})</span>
                </button>
                <button
                  onClick={() => setFilterLeadScope('admin')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer text-xs flex items-center gap-1 ${
                    filterLeadScope === 'admin'
                      ? 'bg-purple-600 text-white shadow-2xs'
                      : 'text-purple-800 hover:bg-purple-100'
                  }`}
                  title="العملاء الخاصة بالإدارة والأدمن فقط"
                >
                  <span>عملاء الأدمن فقط 🔒</span>
                  <span className="font-mono text-[10px]">({adminOnlyCount})</span>
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold text-slate-500 ml-1">الحالة:</span>
              {['all', 'جديد', 'تم التواصل', 'مهتم', 'مؤهل'].map(st => (
                <button
                  key={st}
                  onClick={() => setFilterStatus(st)}
                  className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                    filterStatus === st
                      ? 'bg-purple-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {st === 'all' ? 'جميع الحالات' : st}
                </button>
              ))}
            </div>
          </div>

          {/* View Mode Toggle: Cards vs Table */}
          <div className="flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200 text-xs">
            <button
              onClick={() => setViewMode('cards')}
              className={`px-3 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                viewMode === 'cards' ? 'bg-white text-purple-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              كروت أرقام التواصل 📇
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={`px-3 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                viewMode === 'table' ? 'bg-white text-purple-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              جدول تفصيلي 📋
            </button>
          </div>
        </div>

        {/* Second Filter Row: Filter by Assigned Employee (مين من الموظفين) & Search */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          {/* Filter by Sales Member (خاص بالأدمن لمعرفة ما يظهر لكل موظف مثل مايبل) */}
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-600 flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-purple-600" />
              <span>عرض عملاء الموظف (مين من الموظفين):</span>
            </span>
            <select
              value={filterSalesMember}
              onChange={e => setFilterSalesMember(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1 text-xs font-bold text-slate-800 cursor-pointer focus:outline-none focus:border-purple-500"
            >
              <option value="all">كافة الموظفين المصرح لهم</option>
              {salesTeamMembers.map(m => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.role || 'مبيعات'})
                </option>
              ))}
            </select>
          </div>

          {/* Search Box */}
          <div className="relative w-full sm:w-72">
            <input
              type="text"
              value={leadSearch}
              onChange={e => setLeadSearch(e.target.value)}
              placeholder="بحث بالاسم، الشركة، الهاتف، أو الوصف..."
              className="w-full bg-slate-50 pr-8 pl-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:bg-white focus:outline-none focus:border-purple-500 font-sans"
            />
            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-2.5" />
          </div>
        </div>
      </div>

      {/* VIEW 1: CARDS WITH PHONE NUMBERS, DETAILED DESCRIPTION, FINAL PRICE, NEGOTIATIONS & SALES ASSIGNMENTS */}
      {viewMode === 'cards' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredLeads.map(lead => {
            const cleanPhone = lead.phone.replace(/[^0-9]/g, '');
            const whatsappUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(
              `السلام عليكم أستاذ ${lead.name}، معك فريق عمل سويفت. نتابع بخصوص طلبك لخدماتنا.`
            )}`;

            const currencySymbol = lead.currency || 'ج.م';
            const assignedMembers = team.filter(m =>
              (lead.assignedTeamMemberIds || (lead.assignedToId ? [lead.assignedToId] : [])).includes(m.id)
            );
            const staleness = evaluateLeadStaleness(lead, callLogs);

            return (
              <div
                key={lead.id}
                className={`bg-white rounded-2xl border shadow-xs hover:shadow-md transition-all p-4 flex flex-col justify-between space-y-3 relative group hover:border-purple-300 ${
                  staleness.level === 'critical'
                    ? 'border-rose-300 ring-1 ring-rose-100'
                    : staleness.level === 'cold'
                    ? 'border-amber-300'
                    : 'border-slate-200'
                }`}
              >
                {/* 1. Header: Name, Company, Score & Source Badge */}
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h3 className="font-black text-sm text-slate-900 group-hover:text-purple-700 transition-colors">
                          {lead.name}
                        </h3>
                        {staleness.isStale && (
                          <span
                            title={staleness.label}
                            className={`text-[9px] px-1.5 py-0.5 rounded font-black inline-flex items-center gap-0.5 border ${
                              staleness.level === 'critical'
                                ? 'bg-rose-100 text-rose-800 border-rose-300'
                                : 'bg-amber-100 text-amber-900 border-amber-300'
                            }`}
                          >
                            {staleness.level === 'critical' ? (
                              <Snowflake className="w-2.5 h-2.5" />
                            ) : (
                              <AlertTriangle className="w-2.5 h-2.5" />
                            )}
                            <span>{staleness.shortLabel}</span>
                          </span>
                        )}
                        {lead.leadType === 'admin' || (assignedMembers.length === 1 && assignedMembers[0].id === 'user-1') ? (
                          <span className="text-[9px] bg-slate-100 text-slate-700 border border-slate-300 px-1.5 py-0.2 rounded font-black flex items-center gap-0.5">
                            <Shield className="w-2.5 h-2.5 text-slate-500" />
                            <span>خاص بالأدمن 🔒</span>
                          </span>
                        ) : (
                          <span className="text-[9px] bg-purple-100 text-purple-900 border border-purple-200 px-1.5 py-0.2 rounded font-black flex items-center gap-0.5">
                            <Building className="w-2.5 h-2.5 text-purple-700" />
                            <span>عميل سيلز 💼</span>
                          </span>
                        )}
                        {assignedMembers.some(m => m.id === 'user-maibel' || m.username?.toLowerCase().includes('maibel')) && (
                          <span className="text-[9px] bg-indigo-100 text-indigo-900 border border-indigo-200 px-1.5 py-0.2 rounded font-black">
                            مايبل 💼
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1 font-semibold mt-0.5">
                        <Building className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="font-bold text-slate-700">{lead.company}</span>
                        {lead.title && <span className="text-slate-400">({lead.title})</span>}
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1">
                      <button
                        type="button"
                        onClick={() => handleOpenEditModal(lead)}
                        className={`text-[10px] font-black px-2 py-0.5 rounded-full cursor-pointer hover:opacity-85 transition-opacity flex items-center gap-1 ${
                          lead.leadScore >= 80
                            ? 'bg-emerald-100 text-emerald-800'
                            : lead.leadScore >= 60
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                        title="انقر لتعديل نسبة الاهتمام يدوياً بنفسك"
                      >
                        <span>{lead.leadScore}% اهتمام</span>
                        <Edit3 className="w-2.5 h-2.5 opacity-60" />
                      </button>

                      {/* Source Badge with support for other custom sources */}
                      <span className="text-[10px] bg-purple-50 text-purple-700 border border-purple-200 px-2 py-0.5 rounded-md font-bold truncate max-w-[130px]" title={`مصدر العميل: ${lead.customSource || lead.source}`}>
                        📍 {lead.customSource || lead.source || 'الموقع الإلكتروني'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 2. Pricing & Currency Section (القيمة التقديرية والسعر النهائي بالجنيه) */}
                <div className="bg-gradient-to-r from-purple-50/60 via-indigo-50/40 to-emerald-50/50 p-2.5 rounded-xl border border-purple-100 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-[10px] font-bold text-slate-500 block">القيمة التقديرية:</span>
                    <span className="font-black text-slate-800 font-mono text-xs">
                      {lead.estimatedValue ? lead.estimatedValue.toLocaleString() : '0'} {currencySymbol}
                    </span>
                  </div>

                  <div className="border-r border-slate-200/80 pr-2">
                    <span className="text-[10px] font-black text-emerald-700 flex items-center gap-1">
                      <Banknote className="w-3 h-3 text-emerald-600" />
                      <span>السعر النهائي:</span>
                    </span>
                    <span className="font-black text-emerald-800 font-mono text-xs">
                      {lead.finalPrice ? `${lead.finalPrice.toLocaleString()} ${currencySymbol}` : <span className="text-[10px] text-slate-400 font-normal">قيد التفاوض</span>}
                    </span>
                  </div>
                </div>

                {/* 3. Direct Phone & WhatsApp Bar */}
                <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
                      <PhoneCall className="w-3 h-3 text-purple-600" />
                      <span>رقم الهاتف المسجل:</span>
                    </span>
                    <span className="text-xs font-mono font-bold text-slate-900 dir-ltr">
                      {lead.phone}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 pt-0.5">
                    <a
                      href={`tel:${lead.phone}`}
                      className="flex-1 bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-all"
                      title="اتصال هاتفي مباشر"
                    >
                      <Phone className="w-3 h-3 text-blue-600" />
                      <span>اتصال</span>
                    </a>

                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-all shadow-2xs"
                      title="فتح محادثة واتساب مع العميل"
                    >
                      <MessageSquare className="w-3 h-3" />
                      <span>واتساب</span>
                    </a>
                  </div>
                </div>

                {/* 3.5 موعد متابعة العميل والتنبيه الفوري */}
                {(() => {
                  const followUp = getFollowUpStatus(lead.followUpDate);
                  return (
                    <div
                      className={`p-2.5 rounded-xl border transition-all text-xs space-y-1.5 ${
                        followUp?.type === 'today'
                          ? 'bg-gradient-to-r from-amber-50 to-orange-50 border-amber-300 shadow-xs ring-2 ring-amber-400/40'
                          : followUp?.type === 'overdue'
                          ? 'bg-rose-50/80 border-rose-300 shadow-xs ring-1 ring-rose-200'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <Calendar
                            className={`w-3.5 h-3.5 ${
                              followUp?.type === 'today'
                                ? 'text-amber-600 animate-bounce'
                                : followUp?.type === 'overdue'
                                ? 'text-rose-600'
                                : 'text-purple-600'
                            }`}
                          />
                          <span className="font-black text-slate-900 text-[11px]">موعد متابعة العميل:</span>
                        </div>
                        {followUp ? (
                          <span className={`text-[10px] px-2 py-0.5 rounded-full border ${followUp.badgeClass}`}>
                            {followUp.text}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400 font-medium">غير محدد</span>
                        )}
                      </div>

                      {lead.followUpDate ? (
                        <div className="space-y-1.5 pt-1 border-t border-slate-200/60">
                          <div className="flex items-center justify-between text-[11px]">
                            <div className="flex items-center gap-1.5 font-mono font-bold text-slate-900">
                              <span>{lead.followUpDate}</span>
                              {lead.followUpTime && (
                                <span className="text-slate-500 font-normal">({lead.followUpTime})</span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => handleOpenEditModal(lead)}
                              className="text-[10px] font-bold text-purple-700 hover:text-purple-900 underline cursor-pointer"
                            >
                              تعديل الموعد ✏️
                            </button>
                          </div>
                          {lead.status !== 'صفقة ناجحة (Won)' && lead.status !== 'غير مؤهل' && (
                            <div className="flex items-center justify-between text-[10px] bg-amber-50/90 border border-amber-200/80 text-amber-900 px-2 py-1 rounded-lg">
                              <span className="flex items-center gap-1 font-bold">
                                <Bell className="w-3 h-3 text-amber-600 shrink-0" />
                                <span>
                                  {lead.alarmSoundEnabled === false
                                    ? 'تنبيه صامت (بوب أب فقط)'
                                    : 'منبه نشط: 3 تنبيهات بصوت + بوب أب'}
                                </span>
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  meetingAlarm.playAlarm('lead');
                                }}
                                title="تجربة صوت رنين منبه العملاء"
                                className="px-1.5 py-0.5 bg-amber-200/80 hover:bg-amber-300 text-amber-950 rounded font-bold flex items-center gap-1 cursor-pointer transition-colors"
                              >
                                <Volume2 className="w-3 h-3" />
                                <span>رنين</span>
                              </button>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="pt-0.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(lead)}
                            className="w-full py-1 text-center text-[10px] font-bold text-purple-700 bg-purple-50/70 hover:bg-purple-100 rounded-lg border border-dashed border-purple-300 transition-colors cursor-pointer"
                          >
                            + تحديد موعد متابعة وتنبيه لهذا العميل
                          </button>
                        </div>
                      )}

                      {lead.followUpNotes && (
                        <p className="text-[10px] text-slate-600 bg-white/80 p-1.5 rounded-lg border border-slate-200/50 leading-relaxed font-medium">
                          📌 {lead.followUpNotes}
                        </p>
                      )}
                    </div>
                  );
                })()}

                {/* 4. الوصف التفصيلي للعميل المحتمل (Detailed Description) */}
                {lead.detailedDescription && (
                  <div className="bg-slate-50 p-2 rounded-xl border border-slate-200 text-xs space-y-0.5">
                    <span className="text-[10px] font-black text-slate-600 flex items-center gap-1">
                      <FileText className="w-3 h-3 text-blue-600" />
                      <span>الوصف التفصيلي واحتياجات العميل:</span>
                    </span>
                    <p className="text-[11px] text-slate-700 leading-relaxed line-clamp-2">
                      {lead.detailedDescription}
                    </p>
                  </div>
                )}

                {/* 5. سجل التفاوضات والعروض التي تمت (Negotiations Log) */}
                <div className="text-xs bg-purple-50/70 p-2.5 rounded-xl border border-purple-200/80 space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-bold text-purple-900">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3 text-purple-600" />
                      <span>التفاوضات التي تمت والعروض:</span>
                    </span>
                    <button
                      onClick={() => handleOpenNegotiationModal(lead)}
                      className="text-purple-700 hover:text-purple-900 bg-white border border-purple-200 px-2 py-0.5 rounded-md font-black cursor-pointer shadow-2xs hover:bg-purple-50"
                    >
                      + تدوين تفاوض
                    </button>
                  </div>

                  <p className="text-[11px] text-slate-700 line-clamp-2 leading-relaxed">
                    {lead.negotiationsHistory || lead.notes || 'تم استلام الطلب وتجهيز عرض السعر الأولي لمناقشته مع العميل.'}
                  </p>

                  {/* Negotiation Entries Count */}
                  {lead.negotiationEntries && lead.negotiationEntries.length > 0 && (
                    <div className="text-[10px] text-purple-800 font-bold bg-white/70 px-2 py-0.5 rounded flex items-center justify-between">
                      <span>عدد جولات التفاوض: {lead.negotiationEntries.length}</span>
                      <span className="font-normal text-slate-500">
                        آخر جولة: {lead.negotiationEntries[0].date} ({lead.negotiationEntries[0].type})
                      </span>
                    </div>
                  )}
                </div>

                {/* 6. الموظفون المصرح لهم برؤية هذا العميل (مين من الموظفين) */}
                <div className="flex items-center justify-between text-[11px] bg-slate-50 p-2 rounded-xl border border-slate-200">
                  <div className="flex items-center gap-1 text-slate-600 font-bold">
                    <Users className="w-3.5 h-3.5 text-purple-600" />
                    <span>مين من الموظفين مصرح له:</span>
                  </div>
                  <div className="flex items-center gap-1">
                    {assignedMembers.length > 0 ? (
                      <div className="flex items-center gap-1">
                        {assignedMembers.slice(0, 2).map(m => (
                          <span
                            key={m.id}
                            className="text-[10px] font-black bg-purple-100 text-purple-900 border border-purple-300 px-2 py-0.5 rounded-md"
                            title={`مصرح للموظف: ${m.name} (${m.role})`}
                          >
                            {m.name}
                          </span>
                        ))}
                        {assignedMembers.length > 2 && (
                          <span className="text-[10px] font-bold text-slate-500">
                            +{assignedMembers.length - 2}
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-[10px] text-slate-500 font-bold bg-slate-200/60 px-2 py-0.5 rounded-md">
                        الأدمن فقط
                      </span>
                    )}

                    {/* زر سريع لتعديل وتحديد من هم الموظفين المصرح لهم */}
                    <button
                      onClick={() => handleOpenAssignModal(lead)}
                      className="p-1 hover:bg-purple-100 text-purple-700 rounded-md cursor-pointer mr-1"
                      title="تحديد أو تغيير الموظفين المصرح لهم برؤية العميل (مين من الموظفين)"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* 7. Activity Timeline & 1-Click Lead Won Handoff */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid={`open-lead-timeline-${lead.id}`}
                    onClick={() => setTimelineLead(lead)}
                    className="py-2 px-2.5 bg-slate-100 hover:bg-indigo-50 text-slate-800 hover:text-indigo-800 border border-slate-200 hover:border-indigo-300 rounded-xl text-[11px] font-black flex items-center justify-center gap-1 cursor-pointer transition-colors shrink-0"
                    title="السجل الزمني الكامل للعميل (المكالمات، الواتساب، تغييرات السعر، الاجتماعات، والتاسكات)"
                  >
                    <History className="w-3.5 h-3.5 text-indigo-600" />
                    <span>السجل الزمني</span>
                  </button>

                  {lead.isConvertedToClient ? (
                    <div className="flex-1 bg-emerald-50 border border-emerald-200 p-1.5 px-2 rounded-xl flex items-center justify-between gap-1.5">
                      <span className="text-[10px] font-black text-emerald-800 flex items-center gap-1 truncate">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="truncate">تم التحويل لعقد رسمي 🤝</span>
                      </span>
                      <button
                        onClick={() => setActiveTab('renewals')}
                        className="text-[10px] font-black bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-0.5 rounded-lg cursor-pointer shrink-0"
                      >
                        الملف ↗
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid={`open-lead-won-handoff-${lead.id}`}
                      onClick={() => handleOpenHandoff(lead)}
                      className="flex-1 py-2 px-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-xl text-[11px] font-black shadow-xs flex items-center justify-center gap-1 cursor-pointer transition-all hover:scale-[1.01]"
                      title="تحويل إلى صفقة ناجحة (Won) وإنشاء عقد العميل وتوليد باقة التاسكات الشهرية وحساب عمولة السيلز بضغطة زر"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>تحويل لعقد + تاسكات 🚀</span>
                    </button>
                  )}
                </div>

                {/* 8. Card Footer: Status Select, Edit, and Delete */}
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-slate-400 font-bold">الحالة:</span>
                    <select
                      value={lead.status}
                      onChange={e => {
                        const nextStatus = e.target.value as Lead['status'];
                        if (nextStatus === 'صفقة ناجحة (Won)' && !lead.isConvertedToClient) {
                          handleOpenHandoff(lead);
                        } else {
                          updateLead(lead.id, { status: nextStatus });
                        }
                      }}
                      className="bg-white border border-slate-200 text-slate-800 rounded-lg px-2 py-0.5 text-[11px] font-bold focus:outline-none cursor-pointer"
                    >
                      <option value="جديد">جديد</option>
                      <option value="تم التواصل">تم التواصل</option>
                      <option value="مهتم">مهتم</option>
                      <option value="مؤهل">مؤهل</option>
                      <option value="غير مؤهل">غير مؤهل</option>
                      <option value="صفقة ناجحة (Won)">صفقة ناجحة (Won)</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleOpenEditModal(lead)}
                      className="p-1.5 hover:bg-purple-50 text-slate-500 hover:text-purple-700 rounded-lg cursor-pointer transition-colors"
                      title="تعديل تفاصيل العميل والسعر والوصف"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>

                    <button
                      onClick={() => convertLeadToDeal(lead.id, lead.finalPrice || lead.estimatedValue)}
                      className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-[10px] font-black flex items-center gap-1 cursor-pointer transition-colors"
                      title="تحويل العميل لصفقة مبيعات مباشرة"
                    >
                      <ArrowRightLeft className="w-3 h-3" />
                      <span>تحويل لصفقة</span>
                    </button>

                    <button
                      onClick={() => deleteLead(lead.id)}
                      className="p-1.5 hover:bg-rose-50 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer transition-colors"
                      title="حذف"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* VIEW 2: DETAILED TABLE */}
      {viewMode === 'table' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto scrollbar-thin">
            <table className="min-w-[950px] w-full text-right text-xs">
              <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
                <tr>
                  <th className="py-3.5 px-4">اسم العميل والمسمى</th>
                  <th className="py-3.5 px-4">الشركة والمصدر</th>
                  <th className="py-3.5 px-4">رقم التواصل والواتساب</th>
                  <th className="py-3.5 px-4">القيمة التقديرية</th>
                  <th className="py-3.5 px-4">السعر النهائي المتفق عليه</th>
                  <th className="py-3.5 px-4">الموظف المصرح له (مين من الموظفين)</th>
                  <th className="py-3.5 px-4">الاهتمام وموعد المتابعة 🔔</th>
                  <th className="py-3.5 px-4">سجل التفاوض والوصف</th>
                  <th className="py-3.5 px-4">الحالة</th>
                  <th className="py-3.5 px-4 text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLeads.map(lead => {
                  const cleanPhone = lead.phone.replace(/[^0-9]/g, '');
                  const whatsappUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(
                    `السلام عليكم أستاذ ${lead.name}، معك فريق سويفت.`
                  )}`;
                  const currencySymbol = lead.currency || 'ج.م';
                  const assignedMembers = team.filter(m =>
                    (lead.assignedTeamMemberIds || (lead.assignedToId ? [lead.assignedToId] : [])).includes(m.id)
                  );

                  return (
                    <tr key={lead.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-extrabold text-slate-900">{lead.name}</span>
                          {lead.leadType === 'admin' || (assignedMembers.length === 1 && assignedMembers[0].id === 'user-1') ? (
                            <span className="text-[9px] bg-slate-100 text-slate-700 border border-slate-300 px-1.5 py-0.2 rounded font-black flex items-center gap-0.5">
                              <Shield className="w-2.5 h-2.5 text-slate-500" />
                              <span>خاص بالأدمن 🔒</span>
                            </span>
                          ) : (
                            <span className="text-[9px] bg-purple-100 text-purple-900 border border-purple-200 px-1.5 py-0.2 rounded font-black flex items-center gap-0.5">
                              <Building className="w-2.5 h-2.5 text-purple-700" />
                              <span>عميل سيلز 💼</span>
                            </span>
                          )}
                          {assignedMembers.some(m => m.id === 'user-maibel' || m.username?.toLowerCase().includes('maibel')) && (
                            <span className="text-[9px] bg-indigo-100 text-indigo-900 border border-indigo-200 px-1.5 py-0.2 rounded font-black">
                              مايبل 💼
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{lead.title}</div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-bold text-slate-800 flex items-center gap-1">
                          <Building className="w-3.5 h-3.5 text-slate-400" />
                          <span>{lead.company}</span>
                        </div>
                        <div className="text-[10px] text-purple-700 font-bold">
                          📍 {lead.customSource || lead.source}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="space-y-1">
                          <div className="text-[11px] font-mono text-slate-800 font-bold dir-ltr text-right">
                            {lead.phone}
                          </div>
                          <div className="flex items-center gap-1">
                            <a
                              href={`tel:${lead.phone}`}
                              className="text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-bold hover:bg-slate-200"
                            >
                              اتصال
                            </a>
                            <a
                              href={whatsappUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[10px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded font-bold hover:bg-emerald-200"
                            >
                              واتساب
                            </a>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="font-bold text-slate-700 font-mono text-xs">
                          {lead.estimatedValue ? lead.estimatedValue.toLocaleString() : '0'} {currencySymbol}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {lead.finalPrice ? (
                          <span className="font-black text-emerald-700 font-mono text-xs bg-emerald-50 px-2 py-1 rounded-md border border-emerald-200">
                            {lead.finalPrice.toLocaleString()} {currencySymbol}
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">قيد التفاوض</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1">
                          {assignedMembers.length > 0 ? (
                            assignedMembers.map(m => (
                              <span
                                key={m.id}
                                className="text-[10px] font-bold bg-purple-50 text-purple-800 border border-purple-200 px-2 py-0.5 rounded"
                              >
                                {m.name}
                              </span>
                            ))
                          ) : (
                            <span className="text-[10px] text-slate-400">الأدمن فقط</span>
                          )}
                          <button
                            onClick={() => handleOpenAssignModal(lead)}
                            className="p-1 hover:bg-purple-100 text-purple-700 rounded cursor-pointer"
                            title="تعديل الموظفين المصرح لهم"
                          >
                            <UserCheck className="w-3 h-3" />
                          </button>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="space-y-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(lead)}
                            className="inline-flex items-center gap-1 text-[10px] font-black bg-purple-100 text-purple-900 px-2 py-0.5 rounded cursor-pointer hover:bg-purple-200"
                            title="انقر لتعديل نسبة الاهتمام يدوياً بنفسك"
                          >
                            <span>{lead.leadScore}% اهتمام</span>
                            <Edit3 className="w-2.5 h-2.5 opacity-60" />
                          </button>
                          {(() => {
                            const followUp = getFollowUpStatus(lead.followUpDate);
                            return followUp ? (
                              <div>
                                <span className={`text-[10px] px-2 py-0.5 rounded-full border block w-fit ${followUp.badgeClass}`}>
                                  {followUp.text}
                                </span>
                                {lead.followUpTime && (
                                  <span className="text-[9px] text-slate-400 block mt-0.5 font-mono">
                                    الساعة {lead.followUpTime}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleOpenEditModal(lead)}
                                className="text-[10px] text-purple-600 hover:text-purple-800 underline block cursor-pointer"
                              >
                                + تحديد موعد متابعة
                              </button>
                            );
                          })()}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 max-w-xs">
                        <p className="text-[11px] text-slate-700 line-clamp-1 font-semibold">
                          {lead.negotiationsHistory || lead.notes || 'لا يوجد سجل تفاوض'}
                        </p>
                        {lead.detailedDescription && (
                          <p className="text-[10px] text-slate-400 line-clamp-1">
                            {lead.detailedDescription}
                          </p>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <select
                          value={lead.status}
                          onChange={e => updateLead(lead.id, { status: e.target.value as any })}
                          className="bg-slate-50 border border-slate-200 text-slate-700 rounded px-2 py-1 text-xs font-semibold focus:outline-none cursor-pointer"
                        >
                          <option value="جديد">جديد</option>
                          <option value="تم التواصل">تم التواصل</option>
                          <option value="مهتم">مهتم</option>
                          <option value="مؤهل">مؤهل</option>
                          <option value="غير مؤهل">غير مؤهل</option>
                          <option value="صفقة ناجحة (Won)">صفقة ناجحة (Won)</option>
                        </select>
                      </td>

                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => handleOpenNegotiationModal(lead)}
                            className="p-1.5 text-purple-700 bg-purple-50 hover:bg-purple-100 rounded-lg cursor-pointer transition-colors"
                            title="تدوين تفاوض وتحديث السعر النهائي"
                          >
                            <Clock className="w-3.5 h-3.5" />
                          </button>

                          <button
                            onClick={() => handleOpenEditModal(lead)}
                            className="p-1.5 text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer transition-colors"
                            title="تعديل العميل"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>

                          <button
                            onClick={() => convertLeadToDeal(lead.id, lead.finalPrice || lead.estimatedValue)}
                            className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold rounded-lg text-xs flex items-center gap-1 transition-colors cursor-pointer"
                            title="تحويل لصفقة مبيعات"
                          >
                            <ArrowRightLeft className="w-3 h-3" />
                            <span>تحويل</span>
                          </button>

                          <button
                            onClick={() => deleteLead(lead.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                            title="حذف"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= MODAL 1: ASSIGN SALES TEAM MEMBERS (مين من الموظفين المصرح لهم) ================= */}
      {assignTeamModalLead && (
        <div
          onClick={() => setAssignTeamModalLead(null)}
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in cursor-pointer"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 cursor-default"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-purple-50 text-purple-600 rounded-xl">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    تحديد الموظفين المصرح لهم برؤية هذا العميل
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {assignTeamModalLead.name} ({assignTeamModalLead.company})
                  </p>
                </div>
              </div>
              <button
                onClick={() => setAssignTeamModalLead(null)}
                className="p-1 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAssignedTeam} className="space-y-4 text-xs">
              <div className="bg-purple-50 p-3 rounded-2xl border border-purple-200 text-purple-900 space-y-1">
                <span className="font-black flex items-center gap-1 text-[11px]">
                  <Shield className="w-3.5 h-3.5 text-purple-600" />
                  <span>تنبيه الخصوصية والصلاحيات:</span>
                </span>
                <p className="text-[11px] leading-relaxed text-purple-800">
                  الموظفون المبيعات الذين يتم تعليمهم هنا فقط (مثل مايبل Maibel) هم من سيظهر لهم هذا العميل في حساباتهم، ولن يظهر لباقي المبيعات أو الأقسام الأخرى. الأدمن يرى الجميع دائماً 🔒.
                </p>
              </div>

              <div className="space-y-2 max-h-56 overflow-y-auto p-1">
                {team.map(member => {
                  const isChecked = selectedMemberIds.includes(member.id);
                  const isSales =
                    member.department === 'المبيعات' ||
                    member.role?.toLowerCase().includes('sales') ||
                    member.role?.toLowerCase().includes('سيلز') ||
                    member.id === 'user-maibel';

                  return (
                    <label
                      key={member.id}
                      className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-all ${
                        isChecked
                          ? 'bg-purple-50 border-purple-300 text-purple-950 font-bold shadow-2xs'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={e => {
                          if (e.target.checked) {
                            setSelectedMemberIds(prev => [...prev, member.id]);
                          } else {
                            setSelectedMemberIds(prev => prev.filter(id => id !== member.id));
                          }
                        }}
                        className="w-4 h-4 text-purple-600 rounded border-slate-300 focus:ring-purple-500 cursor-pointer"
                      />
                      <div className="w-7 h-7 rounded-lg bg-purple-200 text-purple-900 font-black text-xs flex items-center justify-center shrink-0">
                        {member.name.charAt(0)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-bold text-slate-900 flex items-center gap-1.5">
                          <span>{member.name}</span>
                          {isSales && (
                            <span className="text-[9px] bg-purple-200 text-purple-900 font-black px-1.5 py-0.2 rounded">
                              مبيعات
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500 truncate">{member.role}</div>
                      </div>
                    </label>
                  );
                })}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setAssignTeamModalLead(null)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
                >
                  حفظ التعيين وتحديث الصلاحيات
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL 2: ADD NEGOTIATION ENTRY & UPDATE FINAL PRICE ================= */}
      {addNegotiationLead && (
        <div
          onClick={() => setAddNegotiationLead(null)}
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in cursor-pointer"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 cursor-default"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl">
                  <Banknote className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    تدوين جولة تفاوض وتحديث السعر النهائي
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    العميل: {addNegotiationLead.name} ({addNegotiationLead.company})
                  </p>
                </div>
              </div>
              <button
                onClick={() => setAddNegotiationLead(null)}
                className="p-1 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNegotiation} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">تاريخ التفاوض:</label>
                  <input
                    type="date"
                    required
                    value={negotiationForm.date}
                    onChange={e => setNegotiationForm({ ...negotiationForm, date: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:border-purple-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">طريقة التفاوض:</label>
                  <select
                    value={negotiationForm.type}
                    onChange={e => setNegotiationForm({ ...negotiationForm, type: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold focus:outline-none cursor-pointer"
                  >
                    <option value="اتصال هاتفي">اتصال هاتفي 📞</option>
                    <option value="محادثة واتساب">محادثة واتساب 💬</option>
                    <option value="اجتماع زوم / Google Meet">اجتماع زوم / Google Meet 💻</option>
                    <option value="جلسة تفاوض مباشرة">جلسة تفاوض مباشرة 🤝</option>
                    <option value="إرسال مسودة عرض سعر">إرسال مسودة عرض سعر 📄</option>
                  </select>
                </div>
              </div>

              {/* Pricing row in Egyptian Pounds */}
              <div className="grid grid-cols-3 gap-2 bg-emerald-50/50 p-3 rounded-2xl border border-emerald-200">
                <div>
                  <label className="block font-bold text-slate-700 mb-1 text-[11px]">السعر المعروض:</label>
                  <input
                    type="number"
                    value={negotiationForm.offeredPrice}
                    onChange={e => setNegotiationForm({ ...negotiationForm, offeredPrice: e.target.value })}
                    placeholder="0"
                    className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block font-black text-emerald-800 mb-1 text-[11px]">السعر النهائي المتفق عليه: *</label>
                  <input
                    type="number"
                    required
                    value={negotiationForm.finalPrice}
                    onChange={e => setNegotiationForm({ ...negotiationForm, finalPrice: e.target.value })}
                    placeholder="مثال: 95000"
                    className="w-full bg-white border border-emerald-400 rounded-xl px-2.5 py-1.5 text-xs font-mono font-black text-emerald-900"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1 text-[11px]">العملة:</label>
                  <select
                    value={negotiationForm.currency}
                    onChange={e => setNegotiationForm({ ...negotiationForm, currency: e.target.value })}
                    className="w-full bg-white border border-slate-200 rounded-xl px-2 py-1.5 text-xs font-bold cursor-pointer"
                  >
                    <option value="ج.م">جنيه مصري (ج.م)</option>
                    <option value="ر.س">ريال سعودي (ر.س)</option>
                    <option value="$">دولار ($)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">نتيجة جولة التفاوض:</label>
                <select
                  value={negotiationForm.outcome}
                  onChange={e => setNegotiationForm({ ...negotiationForm, outcome: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold cursor-pointer"
                >
                  <option value="موافقة مبدئية">موافقة مبدئية وجاري إعداد العقد ✅</option>
                  <option value="طلب تخفيض">طلب تخفيض إضافي أو تسهيلات سداد 🔄</option>
                  <option value="تم الاتفاق النهائي">تم الاتفاق النهائي على السعر والشروط 🤝</option>
                  <option value="متردد / يدرس البدائل">متردد / يدرس البدائل ⏳</option>
                  <option value="مرفوض">مرفوض بسبب الميزانية ❌</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  تفاصيل وما تم الاتفاق عليه خلال التفاوض: *
                </label>
                <textarea
                  rows={3}
                  required
                  value={negotiationForm.summary}
                  onChange={e => setNegotiationForm({ ...negotiationForm, summary: e.target.value })}
                  placeholder="مثال: ناقشنا باقة الـ 2 سيستم و2 دومين، وطلب خصم 10% مقابل سداد الدفعة كاملة كاش، وتم الاتفاق على 95,000 ج.م..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-purple-500 resize-none font-sans"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setAddNegotiationLead(null)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black shadow-md cursor-pointer"
                >
                  حفظ التفاوض واعتماد السعر النهائي
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL 3: FULL LEAD EDIT MODAL ================= */}
      {editModalLead && (
        <div
          onClick={() => setEditModalLead(null)}
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in cursor-pointer"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-white rounded-3xl max-w-xl w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto cursor-default"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-purple-50 text-purple-600 rounded-xl">
                  <Edit3 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900">
                    تعديل بيانات العميل المحتمل والتفاوضات
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {editModalLead.name} ({editModalLead.company})
                  </p>
                </div>
              </div>
              <button
                onClick={() => setEditModalLead(null)}
                className="p-1 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">اسم العميل *</label>
                  <input
                    type="text"
                    required
                    value={editForm.name}
                    onChange={e => setEditForm({ ...editForm, name: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">اسم الشركة / المؤسسة *</label>
                  <input
                    type="text"
                    required
                    value={editForm.company}
                    onChange={e => setEditForm({ ...editForm, company: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">رقم الهاتف *</label>
                  <input
                    type="text"
                    required
                    value={editForm.phone}
                    onChange={e => setEditForm({ ...editForm, phone: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono dir-ltr"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">البريد الإلكتروني</label>
                  <input
                    type="email"
                    value={editForm.email}
                    onChange={e => setEditForm({ ...editForm, email: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono"
                  />
                </div>
              </div>

              {/* Source & Custom Source */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">مصدر العميل</label>
                  <select
                    value={editForm.source}
                    onChange={e => setEditForm({ ...editForm, source: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 font-medium cursor-pointer"
                  >
                    <option value="إحالة عميل سابق">إحالة عميل سابق</option>
                    <option value="الموقع الإلكتروني">الموقع الإلكتروني</option>
                    <option value="إعلان ممول">إعلان ممول</option>
                    <option value="لينكد إن">لينكد إن</option>
                    <option value="مؤتمر / ملتقى">مؤتمر / ملتقى</option>
                    <option value="محادثة واتساب مباشر">محادثة واتساب مباشر</option>
                    <option value="مكالمة هاتفية واردة">مكالمة هاتفية واردة</option>
                    <option value="تيك توك">تيك توك</option>
                    <option value="مصدر آخر">مصدر آخر (مخصص)...</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">العملة:</label>
                  <select
                    value={editForm.currency}
                    onChange={e => setEditForm({ ...editForm, currency: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 font-bold cursor-pointer"
                  >
                    <option value="ج.م">جنيه مصري (ج.م)</option>
                    <option value="ر.س">ريال سعودي (ر.س)</option>
                    <option value="$">دولار ($)</option>
                  </select>
                </div>
              </div>

              {editForm.source === 'مصدر آخر' && (
                <div className="bg-purple-50 p-2.5 rounded-xl border border-purple-200 space-y-1">
                  <label className="block font-bold text-purple-900 text-xs">اكتب مصدر العميل المخصص: *</label>
                  <input
                    type="text"
                    required
                    value={editForm.customSource}
                    onChange={e => setEditForm({ ...editForm, customSource: e.target.value })}
                    placeholder="مثال: ترشيح من شريك، تليجرام، استشارة مجانية..."
                    className="w-full bg-white border border-purple-300 rounded-lg px-2.5 py-1.5 text-xs font-bold"
                  />
                </div>
              )}

              {/* Estimated Value & Final Price in EGP */}
              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-200">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">القيمة التقديرية ({editForm.currency})</label>
                  <input
                    type="number"
                    value={editForm.estimatedValue}
                    onChange={e => setEditForm({ ...editForm, estimatedValue: Number(e.target.value) })}
                    className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block font-black text-emerald-800 mb-1">السعر النهائي المتفق عليه ({editForm.currency})</label>
                  <input
                    type="number"
                    value={editForm.finalPrice}
                    onChange={e => setEditForm({ ...editForm, finalPrice: Number(e.target.value) })}
                    placeholder="0"
                    className="w-full bg-emerald-50/50 border border-emerald-300 rounded-xl px-2.5 py-1.5 font-mono font-black text-emerald-900"
                  />
                </div>
              </div>

              {/* نسبة الاهتمام بالصفقة (إدخال يدوي يحدده المستخدم بنفسه) */}
              <div className="bg-purple-50/70 p-3 rounded-2xl border border-purple-200 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block font-black text-purple-950 text-xs flex items-center gap-1.5">
                    <BadgePercent className="w-4 h-4 text-purple-600" />
                    <span>نسبة الاهتمام بالصفقة (حددها واكتبها بنفسك): *</span>
                  </label>
                  <span className="text-[11px] font-black text-purple-800 bg-white border border-purple-200 px-2.5 py-0.5 rounded-full shadow-2xs">
                    {editForm.leadScore}% اهتمام
                  </span>
                </div>
                <div className="relative">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={editForm.leadScore}
                    onChange={e => {
                      const val = Number(e.target.value);
                      setEditForm(prev => ({
                        ...prev,
                        leadScore: isNaN(val) ? 0 : Math.min(100, Math.max(0, val))
                      }));
                    }}
                    placeholder="85"
                    className="w-full bg-white border border-purple-300 rounded-xl px-3 py-2 text-xs font-mono font-black text-slate-900 focus:outline-none focus:border-purple-600 pl-10"
                  />
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-black text-purple-600">
                    %
                  </span>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] text-slate-500 font-bold">خيارات سريعة للاهتمام:</span>
                  {[50, 70, 85, 95, 100].map(pct => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setEditForm(prev => ({ ...prev, leadScore: pct }))}
                      className={`text-[10px] px-2 py-0.5 rounded-md font-bold cursor-pointer transition-all ${
                        editForm.leadScore === pct
                          ? 'bg-purple-600 text-white shadow-2xs'
                          : 'bg-white text-purple-800 border border-purple-200 hover:bg-purple-100'
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>

              {/* قسم تاريخ متابعة العميل القادمة والتنبيهات 🔔 */}
              <div className="bg-gradient-to-r from-purple-50/90 via-indigo-50/70 to-purple-50/90 p-3.5 rounded-2xl border border-purple-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-black text-purple-900 text-xs">
                    <Calendar className="w-4 h-4 text-purple-600" />
                    <span>تاريخ متابعة العميل القادمة والتنبيه 🔔</span>
                  </div>
                  {editForm.followUpDate ? (
                    (() => {
                      const followStatus = getFollowUpStatus(editForm.followUpDate);
                      return followStatus ? (
                        <span className={`text-[10px] px-2 py-0.5 rounded-full border ${followStatus.badgeClass}`}>
                          {followStatus.text}
                        </span>
                      ) : null;
                    })()
                  ) : (
                    <span className="text-[10px] bg-white text-purple-800 font-bold px-2 py-0.5 rounded-full border border-purple-200">
                      إشعار وتنبيه يوم الموعد
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1 text-[11px]">
                      تاريخ يوم المتابعة: *
                    </label>
                    <input
                      type="date"
                      value={editForm.followUpDate}
                      onChange={e => setEditForm({ ...editForm, followUpDate: e.target.value })}
                      className="w-full bg-white border border-purple-200 rounded-xl px-3 py-2 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-purple-600"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1 text-[11px]">
                      وقت المتابعة المفضل:
                    </label>
                    <input
                      type="time"
                      value={editForm.followUpTime}
                      onChange={e => setEditForm({ ...editForm, followUpTime: e.target.value })}
                      className="w-full bg-white border border-purple-200 rounded-xl px-3 py-2 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-purple-600"
                    />
                  </div>
                </div>

                {/* Quick Presets for Follow-up Date */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] text-slate-500 font-bold">تحديد سريع:</span>
                  <button
                    type="button"
                    onClick={() => {
                      const today = new Date().toISOString().split('T')[0];
                      setEditForm(prev => ({ ...prev, followUpDate: today }));
                    }}
                    className="text-[10px] px-2.5 py-1 rounded-lg bg-white border border-purple-200 text-purple-800 font-bold hover:bg-purple-100 cursor-pointer shadow-2xs"
                  >
                    اليوم ⚡
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];
                      setEditForm(prev => ({ ...prev, followUpDate: tomorrow }));
                    }}
                    className="text-[10px] px-2.5 py-1 rounded-lg bg-white border border-purple-200 text-purple-800 font-bold hover:bg-purple-100 cursor-pointer shadow-2xs"
                  >
                    غداً
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const after2Days = new Date(Date.now() + 2 * 86400000).toISOString().split('T')[0];
                      setEditForm(prev => ({ ...prev, followUpDate: after2Days }));
                    }}
                    className="text-[10px] px-2.5 py-1 rounded-lg bg-white border border-purple-200 text-purple-800 font-bold hover:bg-purple-100 cursor-pointer shadow-2xs"
                  >
                    بعد يومين
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const afterWeek = new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0];
                      setEditForm(prev => ({ ...prev, followUpDate: afterWeek }));
                    }}
                    className="text-[10px] px-2.5 py-1 rounded-lg bg-white border border-purple-200 text-purple-800 font-bold hover:bg-purple-100 cursor-pointer shadow-2xs"
                  >
                    بعد أسبوع
                  </button>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1 text-[11px]">
                    ملاحظات وتوجيهات موضوع المتابعة:
                  </label>
                  <input
                    type="text"
                    value={editForm.followUpNotes}
                    onChange={e => setEditForm({ ...editForm, followUpNotes: e.target.value })}
                    placeholder="مثال: الاتصال بالسيد لمناقشة تخفيض السعر النهائي أو اعتماد العقد..."
                    className="w-full bg-white border border-purple-200 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:border-purple-600"
                  />
                </div>

                {/* Alarm sound toggle & test button (3x daily reminders) */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-purple-200/70">
                  <label className="flex items-center gap-2 text-xs font-bold text-purple-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editForm.alarmSoundEnabled}
                      onChange={e => setEditForm({ ...editForm, alarmSoundEnabled: e.target.checked })}
                      className="rounded text-purple-600 cursor-pointer"
                    />
                    <span>تشغيل رنين المنبه الصوتي والبوب أب (3 مرات في يوم المتابعة)</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => meetingAlarm.playAlarm('lead')}
                    className="flex items-center gap-1.5 px-2.5 py-1 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>تجربة صوت المنبه</span>
                  </button>
                </div>
              </div>

              {/* Detailed Description */}
              <div>
                <label className="block font-bold text-slate-800 mb-1">الوصف التفصيلي للعميل واحتياجاته:</label>
                <textarea
                  rows={2}
                  value={editForm.detailedDescription}
                  onChange={e => setEditForm({ ...editForm, detailedDescription: e.target.value })}
                  placeholder="وصف طبيعة النشاط والاحتياجات..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs resize-none"
                />
              </div>

              {/* Negotiations History */}
              <div>
                <label className="block font-bold text-slate-800 mb-1">التفاوضات التي تمت والعروض:</label>
                <textarea
                  rows={2}
                  value={editForm.negotiationsHistory}
                  onChange={e => setEditForm({ ...editForm, negotiationsHistory: e.target.value })}
                  placeholder="سجل التفاوضات والاتفاقات..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs resize-none"
                />
              </div>

              {/* Assigned Sales Team Members (مين من الموظفين) */}
              <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 space-y-2">
                <label className="block font-black text-slate-900 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-purple-600" />
                  <span>مين من الموظفين المصرح لهم برؤية هذا العميل:</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto p-1">
                  {team.map(m => {
                    const isChecked = editForm.assignedTeamMemberIds.includes(m.id);
                    return (
                      <label
                        key={m.id}
                        className={`flex items-center gap-2 p-2 rounded-xl border text-xs cursor-pointer ${
                          isChecked ? 'bg-purple-100/70 border-purple-300 font-bold' : 'bg-white border-slate-200'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={e => {
                            if (e.target.checked) {
                              setEditForm(prev => ({
                                ...prev,
                                assignedTeamMemberIds: [...prev.assignedTeamMemberIds, m.id]
                              }));
                            } else {
                              setEditForm(prev => ({
                                ...prev,
                                assignedTeamMemberIds: prev.assignedTeamMemberIds.filter(id => id !== m.id)
                              }));
                            }
                          }}
                          className="w-4 h-4 text-purple-600 rounded"
                        />
                        <span className="truncate">{m.name}</span>
                        {m.id === 'user-maibel' && (
                          <span className="text-[9px] bg-purple-200 text-purple-900 px-1 rounded">سيلز</span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditModalLead(null)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
                >
                  حفظ التعديلات
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL 4: LOG CALL / INTERACTION ================= */}
      {logInteractionLead && (
        <div
          onClick={() => setLogInteractionLead(null)}
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in cursor-pointer"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 cursor-default"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <PhoneCall className="w-4 h-4 text-purple-600" />
                  <span>تدوين تعامل / مكالمة مع العميل</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {logInteractionLead.name} ({logInteractionLead.company}) - {logInteractionLead.phone}
                </p>
              </div>
              <button
                onClick={() => setLogInteractionLead(null)}
                className="p-1 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveInteraction} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">نوع التعامل:</label>
                  <select
                    value={newInteractionData.type}
                    onChange={e => setNewInteractionData({ ...newInteractionData, type: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold focus:outline-none cursor-pointer"
                  >
                    <option value="اتصال هاتفي">اتصال هاتفي 📞</option>
                    <option value="محادثة واتساب">محادثة واتساب 💬</option>
                    <option value="اجتماع زوم أو أونلاين">اجتماع زوم أو أونلاين 💻</option>
                    <option value="إرسال عرض سعر">إرسال عرض سعر 📄</option>
                    <option value="زيارة ميدانية">زيارة ميدانية 🏢</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">درجة اهتمام العميل:</label>
                  <select
                    value={newInteractionData.dealingsStatus}
                    onChange={e => setNewInteractionData({ ...newInteractionData, dealingsStatus: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold focus:outline-none cursor-pointer"
                  >
                    <option value="مهتم">مهتم</option>
                    <option value="مؤهل">مؤهل وجاهز للتعاقد</option>
                    <option value="تم التواصل">تم التواصل وبانتظار الرد</option>
                    <option value="غير مؤهل">غير مناسب حالياً</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">تفاصيل ومخرجات التعامل: *</label>
                <textarea
                  rows={3}
                  required
                  value={newInteractionData.summary}
                  onChange={e => setNewInteractionData({ ...newInteractionData, summary: e.target.value })}
                  placeholder="مثال: تحدثنا هاتفياً وطلب تحليل لموقعه، وأكد اهتمامه بالسعر النهائي..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-purple-500 resize-none font-sans"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">تاريخ المتابعة القادمة:</label>
                <input
                  type="date"
                  value={newInteractionData.nextFollowUp}
                  onChange={e => setNewInteractionData({ ...newInteractionData, nextFollowUp: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-purple-500 font-mono"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setLogInteractionLead(null)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
                >
                  حفظ التعامل وتحديث السجل
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL 5: HANDOFF TO CLIENT DOSSIER ================= */}
      {handoffModalLead && (
        <div
          onClick={() => setHandoffModalLead(null)}
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in cursor-pointer"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-white rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[92vh] overflow-y-auto cursor-default"
          >
            <div className="flex items-start justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-2xl bg-gradient-to-br from-purple-600 to-indigo-700 text-white shadow-md">
                  <Send className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-1.5">
                    <span>تسليم العميل لباقي التيم (Client Handoff)</span>
                    <span className="text-[10px] bg-purple-100 text-purple-800 px-2 py-0.5 rounded-full font-bold">
                      فولدر رسمي جديد
                    </span>
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    تحويل {handoffModalLead.name} ({handoffModalLead.company}) من مرحلة المبيعات لملفات العملاء الرسمية مع توزيع المهام وصلاحيات الرؤية.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setHandoffModalLead(null)}
                className="p-1 hover:bg-slate-100 rounded-xl text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmHandoff} className="space-y-4 text-xs">
              <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200/80 grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <span className="text-slate-400 font-bold block">اسم العميل:</span>
                  <span className="font-black text-slate-900">{handoffModalLead.name}</span>
                </div>
                <div>
                  <span className="text-slate-400 font-bold block">الشركة أو الجهة:</span>
                  <span className="font-black text-slate-900">{handoffModalLead.company}</span>
                </div>
                <div>
                  <span className="text-slate-400 font-bold block">رقم الهاتف:</span>
                  <span className="font-mono font-black text-slate-800 dir-ltr text-right">{handoffModalLead.phone}</span>
                </div>
                <div>
                  <span className="text-slate-400 font-bold block">السعر النهائي المتفق عليه:</span>
                  <span className="font-mono font-black text-emerald-700">
                    {handoffModalLead.finalPrice ? `${handoffModalLead.finalPrice.toLocaleString()} ${handoffModalLead.currency || 'ج.م'}` : `${handoffModalLead.estimatedValue.toLocaleString()} ${handoffModalLead.currency || 'ج.م'}`}
                  </span>
                </div>
              </div>

              {/* Auto Monthly Tasks Package Preset Selector */}
              <div className="space-y-2 p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-black text-indigo-950 text-xs flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-indigo-600" />
                    <span>توليد باقة التاسكات الشهرية تلقائياً وتوزيعها على الفريق:</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-indigo-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={handoffForm.generateMonthlyPackageTasks}
                      onChange={e =>
                        setHandoffForm(prev => ({ ...prev, generateMonthlyPackageTasks: e.target.checked }))
                      }
                      className="w-4 h-4 rounded text-indigo-600"
                    />
                    <span>تفعيل التوليد التلقائي</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {SERVICE_PACKAGE_PRESETS.map(preset => {
                    const selected = handoffForm.packageKey === preset.key;
                    return (
                      <button
                        key={preset.key}
                        type="button"
                        onClick={() =>
                          setHandoffForm(prev => ({
                            ...prev,
                            packageKey: preset.key,
                            serviceName: preset.label,
                            planCycle: preset.defaultCycle
                          }))
                        }
                        className={`text-right p-2.5 rounded-xl border transition-all cursor-pointer ${
                          selected
                            ? 'bg-indigo-600 text-white border-indigo-700 shadow-xs'
                            : 'bg-white text-slate-800 border-slate-200 hover:border-indigo-300'
                        }`}
                      >
                        <div className="text-xs font-black">{preset.shortLabel}</div>
                        <div className={`text-[10px] mt-0.5 ${selected ? 'text-indigo-100' : 'text-slate-500'}`}>
                          {preset.deliverables.length} مهام شهرية تلقائية
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label className="block font-black text-slate-800">باقة الخدمة المتفق عليها: *</label>
                <input
                  type="text"
                  required
                  value={handoffForm.serviceName}
                  onChange={e => setHandoffForm({ ...handoffForm, serviceName: e.target.value })}
                  placeholder="مثال: باقة سوشيال ميديا + تصميمات + إعلانات ممولة"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-purple-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-black text-slate-800 mb-1">قيمة التعاقد ({handoffForm.currency}): *</label>
                  <input
                    type="number"
                    required
                    value={handoffForm.amount}
                    onChange={e => setHandoffForm({ ...handoffForm, amount: Number(e.target.value) })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-black text-emerald-700 font-mono focus:outline-none focus:border-purple-500"
                  />
                </div>

                <div>
                  <label className="block font-black text-slate-800 mb-1">دورة الفاتورة / التجديد: *</label>
                  <select
                    value={handoffForm.planCycle}
                    onChange={e => setHandoffForm({ ...handoffForm, planCycle: e.target.value as any })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-purple-500 cursor-pointer"
                  >
                    <option value="شهري">شهري</option>
                    <option value="ربع سنوي">ربع سنوي</option>
                    <option value="نصف سنوي">نصف سنوي</option>
                    <option value="سنوي">سنوي</option>
                  </select>
                </div>

                <div>
                  <label className="block font-black text-slate-800 mb-1">عمولة السيلز التلقائية (%):</label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    step={0.5}
                    value={handoffForm.commissionRate}
                    onChange={e => setHandoffForm({ ...handoffForm, commissionRate: Number(e.target.value) })}
                    className="w-full bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 text-xs font-black text-emerald-800 font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* Live Commission & Account Manager Preview Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-emerald-50/70 border border-emerald-200 p-3 rounded-2xl">
                <div>
                  <label className="block text-[11px] font-black text-emerald-950 mb-1">الأكونت مانجر المسؤول عن الحساب:</label>
                  <select
                    value={handoffForm.accountManagerId}
                    onChange={e => setHandoffForm(prev => ({ ...prev, accountManagerId: e.target.value }))}
                    className="w-full bg-white border border-emerald-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800"
                  >
                    <option value="">تعيين تلقائي حسب المتاح</option>
                    {team.map(m => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.role})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col justify-center">
                  <span className="text-[11px] font-bold text-emerald-800">العمولة المحتسبة تلقائياً لمسؤول السيلز:</span>
                  <span className="text-base font-black text-emerald-700 font-mono mt-0.5">
                    +{calculateLeadConversionCommission({ dealAmount: handoffForm.amount, commissionRatePercent: handoffForm.commissionRate }).amount.toLocaleString()}{' '}
                    {handoffForm.currency} ({handoffForm.commissionRate}%)
                  </span>
                </div>
              </div>

              {/* Team Assignment for Handoff */}
              <div className="space-y-2 pt-1 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <label className="block font-black text-slate-900 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-purple-600" />
                    <span>فريق العمل المكلّف بمتابعة ملف العميل:</span>
                  </label>
                  <span className="text-[10px] text-purple-700 bg-purple-50 font-bold px-2 py-0.5 rounded-lg border border-purple-200">
                    الأدمن يرى الجميع 🔒
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto p-1 bg-slate-50 rounded-2xl border border-slate-200">
                  {team.map(member => {
                    const isChecked = handoffForm.assignedTeamIds.includes(member.id);

                    return (
                      <label
                        key={member.id}
                        className={`flex items-center gap-2 p-2 rounded-xl border text-xs cursor-pointer transition-all ${
                          isChecked
                            ? 'bg-purple-100/80 border-purple-300 text-purple-950 font-bold shadow-2xs'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={e => {
                            if (e.target.checked) {
                              setHandoffForm(prev => ({
                                ...prev,
                                assignedTeamIds: [...prev.assignedTeamIds, member.id]
                              }));
                            } else {
                              setHandoffForm(prev => ({
                                ...prev,
                                assignedTeamIds: prev.assignedTeamIds.filter(id => id !== member.id)
                              }));
                            }
                          }}
                          className="w-4 h-4 text-purple-600 rounded"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-bold text-slate-900">{member.name}</div>
                          <div className="text-[10px] text-slate-500 truncate">{member.role}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1">
                <label className="block font-black text-slate-800">
                  بريف وتوجيهات التسليم لباقي التيم (Handoff Brief):
                </label>
                <textarea
                  rows={2}
                  value={handoffForm.onboardingNotes}
                  onChange={e => setHandoffForm({ ...handoffForm, onboardingNotes: e.target.value })}
                  placeholder="اكتب تفاصيل الاتفاق والروابط الأولية لبدء باقي التيم فوراً..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setHandoffModalLead(null)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  data-testid="confirm-lead-won-handoff-btn"
                  className="px-5 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-xl text-xs font-black shadow-md cursor-pointer flex items-center gap-2 hover:scale-[1.01] transition-all"
                >
                  <Send className="w-4 h-4" />
                  <span>تحويل لعقد + توليد التاسكات والعمولة 🚀</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Unified Lead & Client Activity Timeline Modal */}
      {timelineLead && (
        <ClientActivityTimelineModal
          lead={timelineLead}
          onClose={() => setTimelineLead(null)}
        />
      )}
    </div>
  );
};
