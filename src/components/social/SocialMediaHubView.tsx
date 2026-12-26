import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Plus,
  Share2,
  Copy,
  Check,
  ChevronRight,
  ChevronLeft,
  Calendar as CalendarIcon,
  LayoutGrid,
  Eye,
  Clock,
  AlertTriangle,
  Sparkles,
  Megaphone,
  Award,
  DollarSign,
  PackageCheck,
  MessageCircle,
  Edit3,
  Trash2,
  ExternalLink,
  Lightbulb,
  Hash,
  RefreshCw,
  Kanban
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { apiUrl } from '../../utils/apiConfig';
import type {
  ClientContentCalendarItem,
  SocialAdCampaign,
  SocialIdeaCategory,
  SocialIdeaItem,
  SocialMonthlyMetrics,
  SocialPackageQuota,
  SocialPostFormat,
  SocialPostStage
} from '../../types/crm';
import {
  SOCIAL_WORKFLOW_STAGES,
  buildInstagramGridPreview,
  buildPostWhatsAppUrl,
  computeDailyQueueAndDelays,
  computeMonthlyQuotaUsage,
  getAdjacentWorkflowStage,
  getWorkflowStageMeta,
  resolveEffectivePostFormat,
  resolveEffectiveWorkflowStage
} from '../../utils/socialMediaLogic';
import { SocialPostPreviewMockup } from './SocialPostPreviewMockup';
import { SocialPostModal } from './SocialPostModal';
import {
  SocialAdsPanel,
  SocialMonthlyReportPanel,
  SocialProfitabilityPanel
} from './SocialAdsAndReportPanels';

type SocialTabKey =
  | 'workflow'
  | 'quotas'
  | 'calendar'
  | 'preview'
  | 'daily'
  | 'ads'
  | 'report'
  | 'ideas'
  | 'profitability';

export const SocialMediaHubView: React.FC = () => {
  const {
    clientRenewals,
    clientFinancialContracts,
    team,
    tasks,
    currentUser,
    isManager,
    brandConfig
  } = useCRM();

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [selectedMonth, setSelectedMonth] = useState<string>(() => todayIso.slice(0, 7));
  const [selectedClientId, setSelectedClientId] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<SocialTabKey>('workflow');
  const [calendarSubView, setCalendarSubView] = useState<'calendar' | 'grid'>('calendar');

  const [posts, setPosts] = useState<ClientContentCalendarItem[]>([]);
  const [packages, setPackages] = useState<SocialPackageQuota[]>([]);
  const [campaigns, setCampaigns] = useState<SocialAdCampaign[]>([]);
  const [monthlyMetrics, setMonthlyMetrics] = useState<SocialMonthlyMetrics[]>([]);
  const [ideas, setIdeas] = useState<SocialIdeaItem[]>([]);
  const [canManageFinancials, setCanManageFinancials] = useState<boolean>(isManager);
  const [loading, setLoading] = useState<boolean>(true);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  // Post Modal state
  const [isPostModalOpen, setIsPostModalOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<Partial<ClientContentCalendarItem> | null>(null);

  // Package Modal state
  const [pkgEditingClientId, setPkgEditingClientId] = useState<string | null>(null);
  const [pkgForm, setPkgForm] = useState({
    postsTarget: 12,
    reelsTarget: 4,
    storiesTarget: 12,
    carouselsTarget: 2,
    monthlyPackageFee: 0,
    currency: 'ج.م',
    defaultHashtags: ''
  });

  // Preview state
  const [previewPostId, setPreviewPostId] = useState<string>('');
  const [previewPlatform, setPreviewPlatform] = useState<'Instagram' | 'Facebook' | 'TikTok' | 'LinkedIn'>('Instagram');
  const [previewFormat, setPreviewFormat] = useState<SocialPostFormat | undefined>(undefined);

  // Portal link modal state
  const [portalModalUrl, setPortalModalUrl] = useState<string | null>(null);
  const [copiedPortal, setCopiedPortal] = useState(false);

  // Ideas Bank form state
  const [ideaCategoryFilter, setIdeaCategoryFilter] = useState<'all' | SocialIdeaCategory>('all');
  const [showIdeaForm, setShowIdeaForm] = useState(false);
  const [ideaForm, setIdeaForm] = useState({
    category: 'idea' as SocialIdeaCategory,
    clientId: '',
    title: '',
    content: '',
    platform: 'Instagram',
    seasonDate: ''
  });

  const actorId = currentUser?.id || '';

  const showToast = useCallback((type: 'ok' | 'err', msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 3500);
  }, []);

  const loadSocialData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch(
        apiUrl(`/api/social?actorId=${encodeURIComponent(actorId)}&_t=${Date.now()}`),
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const data = await res.json();
      setPosts(Array.isArray(data.posts) ? data.posts : []);
      setPackages(Array.isArray(data.packages) ? data.packages : []);
      setCampaigns(Array.isArray(data.campaigns) ? data.campaigns : []);
      setMonthlyMetrics(Array.isArray(data.monthlyMetrics) ? data.monthlyMetrics : []);
      setIdeas(Array.isArray(data.ideas) ? data.ideas : []);
      setCanManageFinancials(Boolean(data.canManageFinancials));
    } catch {
      if (!silent) showToast('err', 'تعذر تحميل بيانات إدارة السوشيال ميديا');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [actorId, showToast]);

  useEffect(() => {
    void loadSocialData(false);
  }, [loadSocialData]);

  // Real-time SSE sync across mobile, desktop, and public client portal approvals
  useEffect(() => {
    const es = new EventSource(apiUrl('/api/live-sync'));
    es.onmessage = event => {
      try {
        const payload = JSON.parse(event.data);
        if (payload?.type === 'SOCIAL_MUTATION' || payload?.type === 'CONTENT_CALENDAR_PORTAL_RESPONSE') {
          void loadSocialData(true);
        }
      } catch {}
    };
    return () => {
      try {
        es.close();
      } catch {}
    };
  }, [loadSocialData]);

  // Prefer clients tagged with social media, or fall back to all clients so the hub works immediately
  const clients = useMemo(() => {
    const all = Array.isArray(clientRenewals) ? clientRenewals : [];
    const social = all.filter(c => c.clientCategories?.some(cat => String(cat).includes('سوش')));
    return social.length > 0 ? [...social, ...all.filter(c => !social.includes(c))] : all;
  }, [clientRenewals]);

  const clientById = useMemo(() => new Map(clients.map(c => [c.id, c])), [clients]);

  const filteredMonthPosts = useMemo(
    () =>
      posts.filter(p => {
        if (!p) return false;
        const m = String(p.month || p.publishDate || '').slice(0, 7);
        if (m !== selectedMonth) return false;
        if (selectedClientId !== 'all' && p.clientId !== selectedClientId) return false;
        return true;
      }),
    [posts, selectedMonth, selectedClientId]
  );

  const dailyQueue = useMemo(() => {
    const scope = selectedClientId === 'all' ? posts : posts.filter(p => p.clientId === selectedClientId);
    return computeDailyQueueAndDelays(scope, todayIso);
  }, [posts, selectedClientId, todayIso]);

  const instagramGridPosts = useMemo(
    () => buildInstagramGridPreview(filteredMonthPosts, selectedClientId),
    [filteredMonthPosts, selectedClientId]
  );

  const selectedPreviewPost = useMemo(
    () =>
      filteredMonthPosts.find(p => p.id === previewPostId) ||
      filteredMonthPosts[0] ||
      posts[0] ||
      {
        title: 'بوست تجريبي للمعاينة',
        clientName: 'سويفت مايند',
        platform: previewPlatform,
        captionOrBrief: 'معاينة شكل البوست والكابشن والهاشتاجات قبل النشر الفعلي على كل منصة.',
        hashtags: '#تسويق_رقمي #سوشيال_ميديا #سويفت_مايند',
        publishDate: todayIso
      },
    [filteredMonthPosts, previewPostId, posts, previewPlatform, todayIso]
  );

  // Actions
  const handleSavePost = async (item: Partial<ClientContentCalendarItem>) => {
    const res = await fetch(apiUrl('/api/social/posts'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ item })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.ok) {
      showToast('err', body.error || 'تعذر حفظ البوست');
      return;
    }
    setPosts(body.posts || []);
    showToast('ok', item.id ? 'تم تحديث البوست بنجاح ✅' : 'تمت إضافة البوست بنجاح ✅');
  };

  const handleDeletePost = async (id: string) => {
    const res = await fetch(apiUrl('/api/social/posts'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', id })
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.ok) {
      setPosts(body.posts || []);
      showToast('ok', 'تم حذف البوست');
    }
  };

  const handleMoveStage = async (postId: string, nextStage: SocialPostStage) => {
    const res = await fetch(apiUrl('/api/social/posts'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'move-stage', id: postId, stage: nextStage })
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.ok) {
      setPosts(body.posts || []);
      const meta = getWorkflowStageMeta(nextStage);
      showToast('ok', `تم نقل البوست إلى «${meta.label}»`);
    }
  };

  const handleReschedulePost = async (post: ClientContentCalendarItem, newDate: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate)) return;
    await handleSavePost({ id: post.id, clientId: post.clientId, title: post.title, publishDate: newDate, month: newDate.slice(0, 7) });
  };

  const handleMoveGridItem = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= instagramGridPosts.length) return;
    const reordered = [...instagramGridPosts];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    const orderedIds = reordered.map(p => p.id);

    const res = await fetch(apiUrl('/api/social/posts'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reorder-grid', orderedIds })
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.ok) {
      setPosts(body.posts || []);
      showToast('ok', 'تم تحديث ترتيب شبكة إنستجرام ✅');
    }
  };

  const handleSavePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pkgEditingClientId) return;
    const client = clientById.get(pkgEditingClientId);
    const res = await fetch(apiUrl('/api/social/packages'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        actorId,
        pkg: {
          clientId: pkgEditingClientId,
          clientName: client?.company || client?.clientName || 'عميل',
          ...pkgForm
        }
      })
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.ok) {
      setPackages(body.packages || []);
      setPkgEditingClientId(null);
      showToast('ok', 'تم حفظ باقة العميل الشهرية ✅');
    } else {
      showToast('err', body.error || 'تعذر حفظ الباقة');
    }
  };

  const handleSaveCampaign = async (campaign: Partial<SocialAdCampaign>) => {
    const res = await fetch(apiUrl('/api/social/campaigns'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actorId, campaign })
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.ok) {
      setCampaigns(body.campaigns || []);
      showToast('ok', 'تم حفظ الحملة الإعلانية ✅');
    } else {
      showToast('err', body.error || 'تعذر حفظ الحملة');
    }
  };

  const handleDeleteCampaign = async (id: string) => {
    const res = await fetch(apiUrl('/api/social/campaigns'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actorId, action: 'delete', id })
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.ok) {
      setCampaigns(body.campaigns || []);
      showToast('ok', 'تم حذف الحملة');
    }
  };

  const handleSaveMetrics = async (metrics: Partial<SocialMonthlyMetrics>) => {
    const res = await fetch(apiUrl('/api/social/metrics'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actorId, metrics })
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.ok) {
      setMonthlyMetrics(body.monthlyMetrics || []);
      showToast('ok', 'تم حفظ مؤشرات الشهر ✅');
    } else {
      showToast('err', body.error || 'تعذر حفظ المؤشرات');
    }
  };

  const handleSaveIdea = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ideaForm.title.trim()) return;
    const client = ideaForm.clientId ? clientById.get(ideaForm.clientId) : undefined;
    const res = await fetch(apiUrl('/api/social/ideas'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idea: {
          ...ideaForm,
          clientName: client ? (client.company || client.clientName) : 'عام لكل العملاء',
          createdBy: currentUser?.name || ''
        }
      })
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.ok) {
      setIdeas(body.ideas || []);
      setIdeaForm({ category: 'idea', clientId: '', title: '', content: '', platform: 'Instagram', seasonDate: '' });
      setShowIdeaForm(false);
      showToast('ok', 'تم الحفظ في بنك الأفكار ✅');
    }
  };

  const handleDeleteIdea = async (id: string) => {
    const res = await fetch(apiUrl('/api/social/ideas'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', id })
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.ok) {
      setIdeas(body.ideas || []);
      showToast('ok', 'تم الحذف من المكتبة');
    }
  };

  const handleOpenClientPortalLink = async () => {
    const cid = selectedClientId !== 'all' ? selectedClientId : clients[0]?.id;
    if (!cid) {
      showToast('err', 'أضيفي عميلاً أولاً لإنشاء رابط الموافقة');
      return;
    }
    const res = await fetch(apiUrl('/api/social/portal-link'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actorId, clientId: cid })
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.ok && body.token) {
      const url = `${window.location.origin}/?portal=${encodeURIComponent(body.token)}`;
      setPortalModalUrl(url);
      setCopiedPortal(false);
    } else {
      showToast('err', body.error || 'صلاحية المدير أو الأدمن مطلوبة لإنشاء رابط الموافقة');
    }
  };

  const shiftMonth = (delta: number) => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    setSelectedMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  // Monthly calendar days grid
  const calendarDays = useMemo(() => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const firstDay = new Date(y, m - 1, 1);
    const daysInMonth = new Date(y, m, 0).getDate();
    const startOffset = firstDay.getDay(); // 0 = Sun
    const cells: Array<{ date: string | null; day: number | null }> = [];
    for (let i = 0; i < startOffset; i++) cells.push({ date: null, day: null });
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ date: `${selectedMonth}-${String(d).padStart(2, '0')}`, day: d });
    }
    return cells;
  }, [selectedMonth]);

  const navTabs: Array<{ key: SocialTabKey; label: string; icon: React.ReactNode; badge?: number; adminOnly?: boolean }> = [
    { key: 'workflow', label: 'مراحل التنفيذ', icon: <Kanban className="w-4 h-4" />, badge: filteredMonthPosts.length },
    { key: 'quotas', label: 'عداد الباقات', icon: <PackageCheck className="w-4 h-4" /> },
    { key: 'calendar', label: 'التقويم وجريد إنستجرام', icon: <CalendarIcon className="w-4 h-4" /> },
    { key: 'preview', label: 'معاينة المنصات', icon: <Eye className="w-4 h-4" /> },
    {
      key: 'daily',
      label: 'النشر اليومي والتأخيرات',
      icon: <Clock className="w-4 h-4" />,
      badge: dailyQueue.dueToday.length + dailyQueue.overduePublish.length + dailyQueue.overdueWork.length
    },
    { key: 'ads', label: 'الإعلانات و CPL', icon: <Megaphone className="w-4 h-4" />, adminOnly: true },
    { key: 'report', label: 'تقرير الأداء PDF', icon: <Award className="w-4 h-4" />, adminOnly: true },
    { key: 'ideas', label: 'بنك الأفكار والمواسم', icon: <Lightbulb className="w-4 h-4" /> },
    { key: 'profitability', label: 'ربحية العملاء', icon: <DollarSign className="w-4 h-4" />, adminOnly: true }
  ];

  const visibleTabs = navTabs.filter(t => !t.adminOnly || canManageFinancials);

  return (
    <div className="space-y-4 max-w-[1600px] mx-auto" dir="rtl" data-testid="social-media-hub">
      {/* Header Banner */}
      <div className="bg-gradient-to-l from-slate-900 via-indigo-950 to-slate-900 text-white rounded-3xl p-4 sm:p-5 shadow-md space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h1 className="text-lg sm:text-xl font-black flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-amber-400 shrink-0" />
              <span>إدارة السوشيال ميديا</span>
            </h1>
            <p className="text-xs text-slate-300">
              مراحل تنفيذ البوستات، عداد الباقات، التقويم وجريد إنستجرام، معاينة المنصات، موافقة العميل، الإعلانات، وتقرير PDF الشهري.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Month Switcher */}
            <div className="inline-flex items-center gap-1 bg-white/10 border border-white/15 rounded-xl px-1.5 py-1 text-xs">
              <button type="button" onClick={() => shiftMonth(-1)} className="p-1 hover:bg-white/10 rounded-lg cursor-pointer" title="الشهر السابق">
                <ChevronRight className="w-4 h-4" />
              </button>
              <input
                type="month"
                value={selectedMonth}
                onChange={e => e.target.value && setSelectedMonth(e.target.value)}
                className="bg-transparent font-mono font-bold text-white outline-none text-center w-[132px] cursor-pointer [color-scheme:dark]"
              />
              <button type="button" onClick={() => shiftMonth(1)} className="p-1 hover:bg-white/10 rounded-lg cursor-pointer" title="الشهر التالي">
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>

            {/* Client Filter */}
            <select
              value={selectedClientId}
              onChange={e => setSelectedClientId(e.target.value)}
              className="pl-2 pr-3 py-2 rounded-xl bg-white text-slate-900 text-xs font-bold outline-none min-w-[155px] max-w-[190px] cursor-pointer"
            >
              <option value="all">كل العملاء ({clients.length})</option>
              {clients.map(c => (
                <option key={c.id} value={c.id}>{c.company || c.clientName}</option>
              ))}
            </select>

            {canManageFinancials && (
              <button
                type="button"
                onClick={handleOpenClientPortalLink}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                <span>رابط موافقة العميل</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setEditingPost(null);
                setIsPostModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-black cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>بوست جديد</span>
            </button>
          </div>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto md:flex-wrap md:overflow-visible pb-1 md:pb-0 scrollbar-thin">
          {visibleTabs.map(tab => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'bg-white/10 text-slate-200 hover:bg-white/15'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {typeof tab.badge === 'number' && tab.badge > 0 && (
                  <span
                    className={`min-w-5 h-5 px-1.5 rounded-full text-[10px] font-black flex items-center justify-center ${
                      active ? 'bg-indigo-600 text-white' : 'bg-white/20 text-white'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Toast Feedback */}
      {toast && (
        <div
          className={`fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-2xl shadow-xl text-xs font-black border ${
            toast.type === 'ok'
              ? 'bg-emerald-600 text-white border-emerald-500'
              : 'bg-rose-600 text-white border-rose-500'
          }`}
        >
          {toast.msg}
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-slate-500 text-xs font-bold space-y-2">
          <RefreshCw className="w-6 h-6 animate-spin text-indigo-600 mx-auto" />
          <div>جاري تحميل لوحة إدارة السوشيال ميديا...</div>
        </div>
      ) : (
        <>
          {/* ================= 1. WORKFLOW KANBAN (7 STAGES) ================= */}
          {activeTab === 'workflow' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-bold text-slate-600">
                  مسار البوستات لشهر <span className="font-mono font-black text-slate-900">{selectedMonth}</span> — اسحبي أو انقلي البوست بضغطة واحدة عبر المراحل السبع.
                </div>
                <span className="text-[11px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-3 py-1 rounded-full">
                  إجمالي البوستات: {filteredMonthPosts.length}
                </span>
              </div>

              <div className="flex gap-3 overflow-x-auto pb-3 items-start scrollbar-thin">
                {SOCIAL_WORKFLOW_STAGES.map(stage => {
                  const stagePosts = filteredMonthPosts.filter(
                    p => resolveEffectiveWorkflowStage(p) === stage.key
                  );
                  return (
                    <div
                      key={stage.key}
                      className="w-[260px] shrink-0 bg-slate-50 rounded-2xl border border-slate-200 overflow-hidden flex flex-col"
                    >
                      <div className={`px-3 py-2.5 border-b flex items-center justify-between ${stage.headerClass}`}>
                        <span className="text-xs font-black flex items-center gap-1.5">
                          <span className={`w-2 h-2 rounded-full ${stage.dotClass}`} />
                          {stage.label}
                        </span>
                        <span className="text-[11px] font-mono font-black bg-white/80 px-2 py-0.5 rounded-full">
                          {stagePosts.length}
                        </span>
                      </div>

                      <div className="p-2.5 space-y-2.5 min-h-[160px] max-h-[62vh] overflow-y-auto">
                        {stagePosts.length === 0 ? (
                          <div className="text-[11px] text-slate-400 text-center py-6 border border-dashed border-slate-200 rounded-xl">
                            لا توجد بوستات هنا
                          </div>
                        ) : (
                          stagePosts.map(post => {
                            const prevStage = getAdjacentWorkflowStage(stage.key, 'prev');
                            const nextStage = getAdjacentWorkflowStage(stage.key, 'next');
                            const isLate =
                              stage.key !== 'published' && post.dueDate && post.dueDate < todayIso;
                            return (
                              <div
                                key={post.id}
                                className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs hover:border-indigo-300 transition-colors space-y-2"
                              >
                                <div className="flex items-start justify-between gap-1.5">
                                  <span className="text-[10px] font-black text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md truncate max-w-[140px]">
                                    {post.clientName}
                                  </span>
                                  <span className="text-[10px] font-bold text-slate-500 shrink-0">
                                    {post.platform}
                                  </span>
                                </div>

                                {post.mediaUrl && (
                                  <img
                                    src={post.mediaUrl}
                                    alt={post.title}
                                    className="w-full h-24 object-cover rounded-lg border border-slate-100"
                                  />
                                )}

                                <div className="text-xs font-black text-slate-900 leading-snug line-clamp-2">
                                  {post.title}
                                </div>

                                <div className="text-[10px] text-slate-500 space-y-0.5">
                                  <div>النشر: <strong className="font-mono text-slate-700">{post.publishDate}</strong>{post.publishTime ? ` ${post.publishTime}` : ''}</div>
                                  {post.dueDate && (
                                    <div className={isLate ? 'text-rose-600 font-black' : ''}>
                                      التسليم: <span className="font-mono">{post.dueDate}</span> {isLate ? '(متأخر!)' : ''}
                                    </div>
                                  )}
                                  {(post.writerName || post.designerName) && (
                                    <div className="truncate">
                                      {post.writerName ? `✍️ ${post.writerName}` : ''}{post.writerName && post.designerName ? ' • ' : ''}{post.designerName ? `🎨 ${post.designerName}` : ''}
                                    </div>
                                  )}
                                  {post.clientNote && (
                                    <div className="p-1.5 rounded bg-rose-50 border border-rose-200 text-rose-800 mt-1 line-clamp-2">
                                      ملاحظة العميل: {post.clientNote}
                                    </div>
                                  )}
                                </div>

                                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-1">
                                  <div className="flex items-center gap-1">
                                    {prevStage && (
                                      <button
                                        type="button"
                                        onClick={() => handleMoveStage(post.id, prevStage)}
                                        className="p-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                                        title={`رجوع إلى: ${getWorkflowStageMeta(prevStage).label}`}
                                      >
                                        <ChevronRight className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    {nextStage && (
                                      <button
                                        type="button"
                                        onClick={() => handleMoveStage(post.id, nextStage)}
                                        className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-black cursor-pointer"
                                        title={`نقل إلى: ${getWorkflowStageMeta(nextStage).label}`}
                                      >
                                        <span>{getWorkflowStageMeta(nextStage).shortLabel}</span>
                                        <ChevronLeft className="w-3 h-3" />
                                      </button>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-0.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setPreviewPostId(post.id);
                                        setPreviewFormat(resolveEffectivePostFormat(post));
                                        setActiveTab('preview');
                                      }}
                                      className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                                      title="معاينة شكل البوست"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingPost(post);
                                        setIsPostModalOpen(true);
                                      }}
                                      className="p-1 rounded-lg text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                                      title="تعديل البوست"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ================= 2. MONTHLY SOCIAL PACKAGE QUOTAS ================= */}
          {activeTab === 'quotas' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-black text-slate-900">عداد باقة السوشيال الشهرية لكل عميل</h3>
                  <p className="text-xs text-slate-500">يوضح المتفق عليه والمسلّم والمتبقي لشهر {selectedMonth} وينبهك فوراً لو تم تجاوز العدد.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {(selectedClientId === 'all' ? clients : clients.filter(c => c.id === selectedClientId)).map(client => {
                  const pkg = packages.find(p => p.clientId === client.id);
                  const usage = computeMonthlyQuotaUsage(posts, pkg, client.id, selectedMonth);

                  const quotaRows = [
                    { label: 'بوستات', count: usage.postsCount, target: usage.postsTarget, over: usage.isOverPosts, color: 'bg-indigo-600' },
                    { label: 'ريلز / فيديو', count: usage.reelsCount, target: usage.reelsTarget, over: usage.isOverReels, color: 'bg-violet-600' },
                    { label: 'ستوريز', count: usage.storiesCount, target: usage.storiesTarget, over: usage.isOverStories, color: 'bg-cyan-600' },
                    ...(usage.carouselsTarget > 0 ? [{ label: 'كاروسيل', count: usage.carouselsCount, target: usage.carouselsTarget, over: usage.isOverCarousels, color: 'bg-pink-600' }] : [])
                  ];

                  return (
                    <div
                      key={client.id}
                      className={`bg-white rounded-2xl border p-4 space-y-3 shadow-2xs ${
                        usage.isAnyExceeded ? 'border-rose-300 ring-1 ring-rose-200' : 'border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-black text-slate-900 truncate">{client.company || client.clientName}</div>
                          <div className="text-[11px] text-slate-500">
                            المسلّم/المعتمد: <strong className="text-emerald-700 font-mono">{usage.deliveredTotal}</strong> • المخطط: <strong className="font-mono">{usage.plannedTotal}</strong>
                          </div>
                        </div>
                        {canManageFinancials && (
                          <button
                            type="button"
                            onClick={() => {
                              setPkgEditingClientId(client.id);
                              setPkgForm({
                                postsTarget: pkg?.postsTarget ?? 12,
                                reelsTarget: pkg?.reelsTarget ?? 4,
                                storiesTarget: pkg?.storiesTarget ?? 12,
                                carouselsTarget: pkg?.carouselsTarget ?? 0,
                                monthlyPackageFee: pkg?.monthlyPackageFee ?? (client.amount || 0),
                                currency: pkg?.currency || client.currency || 'ج.م',
                                defaultHashtags: pkg?.defaultHashtags || ''
                              });
                            }}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer shrink-0"
                          >
                            {pkg ? 'تعديل الباقة' : 'تحديد الباقة'}
                          </button>
                        )}
                      </div>

                      {usage.isAnyExceeded && (
                        <div className="p-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-black flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          <span>تنبيه: تم تجاوز عدد الباقة المتفق عليه لهذا الشهر!</span>
                        </div>
                      )}

                      {!pkg ? (
                        <div className="text-xs text-slate-400 py-4 text-center border border-dashed border-slate-200 rounded-xl">
                          لم يتم تحديد باقة شهرية بعد ({usage.plannedTotal} بوست مخطط)
                        </div>
                      ) : (
                        <div className="space-y-2.5 text-xs">
                          {quotaRows.map(row => {
                            const pct = row.target > 0 ? Math.min(100, Math.round((row.count / row.target) * 100)) : 0;
                            const rem = row.target - row.count;
                            return (
                              <div key={row.label} className="space-y-1">
                                <div className="flex items-center justify-between font-bold">
                                  <span className="text-slate-700">{row.label}</span>
                                  <span className={`font-mono ${row.over ? 'text-rose-700 font-black' : 'text-slate-800'}`}>
                                    {row.count} / {row.target} {rem > 0 ? `(باقي ${rem})` : rem < 0 ? `(زيادة ${Math.abs(rem)})` : '(مكتمل)'}
                                  </span>
                                </div>
                                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full rounded-full transition-all ${row.over ? 'bg-rose-600' : row.color}`}
                                    style={{ width: `${row.target > 0 ? pct : 0}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ================= 3. MONTHLY CALENDAR + INSTAGRAM GRID PREVIEW ================= */}
          {activeTab === 'calendar' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex bg-white border border-slate-200 rounded-xl p-1 gap-1">
                  <button
                    type="button"
                    onClick={() => setCalendarSubView('calendar')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black cursor-pointer ${
                      calendarSubView === 'calendar' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <CalendarIcon className="w-4 h-4" />
                    <span>تقويم النشر الشهري</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCalendarSubView('grid')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black cursor-pointer ${
                      calendarSubView === 'grid' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <LayoutGrid className="w-4 h-4" />
                    <span>معاينة شبكة إنستجرام (Grid)</span>
                  </button>
                </div>
                <span className="text-xs text-slate-500 font-bold">
                  {calendarSubView === 'calendar'
                    ? 'انقري على أي بوست لتعديله أو غيري تاريخ النشر بسهولة'
                    : 'استخدمي أسهم الترتيب لتنسيق شكل صور الجريد قبل النشر'}
                </span>
              </div>

              {calendarSubView === 'calendar' ? (
                <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
                  <div className="min-w-[760px]">
                    <div className="grid grid-cols-7 bg-slate-50 border-b border-slate-200 text-center text-[11px] font-black text-slate-600 py-2">
                      {['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'].map(d => (
                        <div key={d}>{d}</div>
                      ))}
                    </div>
                    <div className="grid grid-cols-7 auto-rows-[minmax(108px,auto)] divide-x divide-x-reverse divide-y divide-slate-100">
                      {calendarDays.map((cell, idx) => {
                        const dayPosts = cell.date
                          ? filteredMonthPosts.filter(p => p.publishDate === cell.date)
                          : [];
                        const isToday = cell.date === todayIso;
                        return (
                          <div
                            key={idx}
                            className={`p-1.5 space-y-1 ${!cell.date ? 'bg-slate-50/60' : isToday ? 'bg-indigo-50/40' : 'bg-white'}`}
                          >
                            {cell.day && (
                              <div className="flex items-center justify-between">
                                <span
                                  className={`text-[11px] font-mono font-black px-1.5 py-0.5 rounded-md ${
                                    isToday ? 'bg-indigo-600 text-white' : 'text-slate-600'
                                  }`}
                                >
                                  {cell.day}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingPost({ publishDate: cell.date! });
                                    setIsPostModalOpen(true);
                                  }}
                                  className="text-slate-400 hover:text-indigo-600 cursor-pointer"
                                  title="إضافة بوست في هذا اليوم"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}

                            {dayPosts.map(p => {
                              const meta = getWorkflowStageMeta(resolveEffectiveWorkflowStage(p));
                              return (
                                <div
                                  key={p.id}
                                  className={`p-1.5 rounded-lg border text-[10px] space-y-1 ${meta.badgeClass}`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingPost(p);
                                      setIsPostModalOpen(true);
                                    }}
                                    className="text-right font-black leading-tight line-clamp-2 w-full cursor-pointer"
                                  >
                                    {p.title}
                                  </button>
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="truncate opacity-80">{p.platform}</span>
                                    <input
                                      type="date"
                                      value={p.publishDate}
                                      onChange={e => handleReschedulePost(p, e.target.value)}
                                      className="w-5 h-4 opacity-60 hover:opacity-100 cursor-pointer bg-transparent"
                                      title="نقل موعد النشر ليوم آخر"
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="max-w-[680px] mx-auto bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div className="text-sm font-black text-slate-900">
                      معاينة شبكة إنستجرام — {selectedClientId === 'all' ? 'كل العملاء' : (clientById.get(selectedClientId)?.company || clientById.get(selectedClientId)?.clientName)}
                    </div>
                    <span className="text-xs font-bold text-slate-500">{instagramGridPosts.length} منشور</span>
                  </div>

                  {instagramGridPosts.length === 0 ? (
                    <div className="py-14 text-center text-xs text-slate-400 font-bold">
                      لا توجد منشورات إنستجرام لهذا الشهر — أضيفي صوراً أو ريلز لعرض شكل الجريد.
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                      {instagramGridPosts.map((p, idx) => (
                        <div key={p.id} className="relative aspect-square rounded-xl overflow-hidden bg-slate-100 border border-slate-200 group">
                          {p.mediaUrl ? (
                            <img src={p.mediaUrl} alt={p.title} className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center p-2 text-center bg-gradient-to-br from-indigo-50 to-slate-100">
                              <span className="text-[11px] font-black text-slate-800 line-clamp-3">{p.title}</span>
                              <span className="text-[10px] text-slate-500 mt-1 font-mono">{p.publishDate}</span>
                            </div>
                          )}

                          <div className="absolute inset-x-0 bottom-0 bg-black/60 text-white p-1.5 flex items-center justify-between gap-1 text-[10px]">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveGridItem(idx, -1)}
                              className="p-0.5 rounded bg-white/20 hover:bg-white/35 disabled:opacity-30 cursor-pointer"
                              title="تحريك يميناً / للأعلى"
                            >
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                            <span className="truncate font-bold">{idx + 1}</span>
                            <button
                              type="button"
                              disabled={idx === instagramGridPosts.length - 1}
                              onClick={() => handleMoveGridItem(idx, 1)}
                              className="p-0.5 rounded bg-white/20 hover:bg-white/35 disabled:opacity-30 cursor-pointer"
                              title="تحريك يساراً / للأسفل"
                            >
                              <ChevronLeft className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ================= 4. LIVE PLATFORM PREVIEW ================= */}
          {activeTab === 'preview' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 space-y-4 text-xs">
                <h3 className="text-sm font-black text-slate-900">إعدادات المعاينة</h3>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">اختر البوست</label>
                  <select
                    value={selectedPreviewPost && 'id' in selectedPreviewPost ? selectedPreviewPost.id : ''}
                    onChange={e => {
                      const p = filteredMonthPosts.find(item => item.id === e.target.value);
                      setPreviewPostId(e.target.value);
                      if (p) setPreviewFormat(resolveEffectivePostFormat(p));
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                  >
                    {filteredMonthPosts.length === 0 && <option value="">معاينة افتراضية</option>}
                    {filteredMonthPosts.map(p => (
                      <option key={p.id} value={p.id}>{p.clientName} — {p.title}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">المنصة</label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['Instagram', 'Facebook', 'TikTok', 'LinkedIn'] as const).map(plat => (
                      <button
                        key={plat}
                        type="button"
                        onClick={() => setPreviewPlatform(plat)}
                        className={`px-3 py-2 rounded-xl border text-xs font-black cursor-pointer ${
                          previewPlatform === plat
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {plat}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">شكل المنشور</label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { k: 'image', l: 'صورة' },
                      { k: 'carousel', l: 'كاروسيل' },
                      { k: 'reel', l: 'ريل' },
                      { k: 'story', l: 'ستوري' }
                    ].map(f => (
                      <button
                        key={f.k}
                        type="button"
                        onClick={() => setPreviewFormat(f.k as SocialPostFormat)}
                        className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                          (previewFormat || resolveEffectivePostFormat({ format: selectedPreviewPost.format, contentType: selectedPreviewPost.contentType || 'post' })) === f.k
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {f.l}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="lg:col-span-8 bg-slate-100 rounded-3xl border border-slate-200 p-5 sm:p-8 flex items-center justify-center min-h-[460px]">
                <SocialPostPreviewMockup
                  post={selectedPreviewPost}
                  platformOverride={previewPlatform}
                  formatOverride={previewFormat}
                  clientLogo={'clientId' in selectedPreviewPost && selectedPreviewPost.clientId ? clientById.get(selectedPreviewPost.clientId)?.logoUrl : undefined}
                />
              </div>
            </div>
          )}

          {/* ================= 5. DAILY PUBLISHING QUEUE & DELAYS ================= */}
          {activeTab === 'daily' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {[
                { key: 'due', title: 'مطلوب نشره اليوم', items: dailyQueue.dueToday, accent: 'border-indigo-200 bg-indigo-50/40', empty: 'لا توجد بوستات مجدولة للنشر اليوم.' },
                { key: 'overpub', title: 'متأخر عن موعد النشر', items: dailyQueue.overduePublish, accent: 'border-rose-200 bg-rose-50/40', empty: 'ممتاز! لا توجد بوستات متأخرة عن النشر.' },
                { key: 'overwork', title: 'متأخر في الكوبي / التصميم', items: dailyQueue.overdueWork, accent: 'border-amber-200 bg-amber-50/40', empty: 'لا توجد تأخيرات داخلية في الكتابة أو التصميم.' },
                { key: 'await', title: 'بانتظار موافقة العميل', items: dailyQueue.awaitingClient, accent: 'border-cyan-200 bg-cyan-50/40', empty: 'لا توجد بوستات معلقة عند العملاء.' }
              ].map(bucket => (
                <div key={bucket.key} className={`rounded-2xl border p-4 space-y-3 ${bucket.accent}`}>
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-black text-slate-900">{bucket.title}</h4>
                    <span className="text-xs font-mono font-black px-2.5 py-0.5 rounded-full bg-white border border-slate-200">
                      {bucket.items.length}
                    </span>
                  </div>
                  {bucket.items.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4 text-center">{bucket.empty}</p>
                  ) : (
                    <div className="space-y-2">
                      {bucket.items.map(p => {
                        const cl = clientById.get(p.clientId);
                        const portalUrl = cl?.portalShareToken
                          ? `${window.location.origin}/?portal=${encodeURIComponent(cl.portalShareToken)}`
                          : undefined;
                        const waMode = bucket.key === 'await' ? 'approval' : p.publishedUrl ? 'published' : 'reminder';
                        const waUrl = buildPostWhatsAppUrl({
                          item: p,
                          phone: cl?.whatsappNumber || cl?.phone,
                          mode: waMode,
                          portalUrl
                        });
                        const stageMeta = getWorkflowStageMeta(resolveEffectiveWorkflowStage(p));
                        return (
                          <div key={p.id} className="bg-white rounded-xl border border-slate-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                            <div className="min-w-0 space-y-0.5">
                              <div className="font-black text-slate-900 truncate">{p.title}</div>
                              <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5">
                                <span>{p.clientName}</span>
                                <span>•</span>
                                <span>{p.platform}</span>
                                <span>•</span>
                                <span className="font-mono">{p.publishDate}</span>
                                <span className={`px-2 py-0.2 rounded-full border font-bold ${stageMeta.badgeClass}`}>
                                  {stageMeta.shortLabel}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[11px]"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span>{waMode === 'published' ? 'إرسال الرابط' : waMode === 'approval' ? 'طلب موافقة' : 'تذكير واتساب'}</span>
                              </a>
                              {resolveEffectiveWorkflowStage(p) !== 'published' && (
                                <button
                                  type="button"
                                  onClick={() => handleMoveStage(p.id, 'published')}
                                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-[11px] cursor-pointer"
                                >
                                  تم النشر ✓
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* ================= 6. PAID ADS (Ad Spend & CPL) ================= */}
          {activeTab === 'ads' && canManageFinancials && (
            <SocialAdsPanel
              clients={clients}
              selectedClientId={selectedClientId}
              selectedMonth={selectedMonth}
              brandName={brandConfig?.brandName || 'سويفت مايند'}
              campaigns={campaigns}
              onSaveCampaign={handleSaveCampaign}
              onDeleteCampaign={handleDeleteCampaign}
            />
          )}

          {/* ================= 7. MONTHLY PERFORMANCE REPORT PDF ================= */}
          {activeTab === 'report' && canManageFinancials && (
            <SocialMonthlyReportPanel
              clients={clients}
              selectedClientId={selectedClientId}
              selectedMonth={selectedMonth}
              brandName={brandConfig?.brandName || 'سويفت مايند'}
              posts={posts}
              monthlyMetrics={monthlyMetrics}
              campaigns={campaigns}
              onSaveMetrics={handleSaveMetrics}
            />
          )}

          {/* ================= 8. IDEAS, SEASONS, CAPTIONS & HASHTAGS BANK ================= */}
          {activeTab === 'ideas' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { k: 'all', l: 'الكل' },
                    { k: 'idea', l: 'أفكار محتوى' },
                    { k: 'season', l: 'مواسم وأعياد' },
                    { k: 'caption_template', l: 'قوالب كابشن' },
                    { k: 'hashtag_set', l: 'مجموعات هاشتاج' }
                  ].map(cat => (
                    <button
                      key={cat.k}
                      type="button"
                      onClick={() => setIdeaCategoryFilter(cat.k as any)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                        ideaCategoryFilter === cat.k
                          ? 'bg-slate-900 text-white'
                          : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {cat.l}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setShowIdeaForm(s => !s)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة للمكتبة</span>
                </button>
              </div>

              {showIdeaForm && (
                <form onSubmit={handleSaveIdea} className="bg-white rounded-2xl border border-indigo-200 p-4 space-y-3 text-xs shadow-sm">
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <select
                      value={ideaForm.category}
                      onChange={e => setIdeaForm(f => ({ ...f, category: e.target.value as SocialIdeaCategory }))}
                      className="px-3 py-2 rounded-xl border border-slate-300 bg-white"
                    >
                      <option value="idea">فكرة بوست / ريل</option>
                      <option value="season">مناسبة / موسم</option>
                      <option value="caption_template">قالب كابشن</option>
                      <option value="hashtag_set">مجموعة هاشتاجات</option>
                    </select>
                    <select
                      value={ideaForm.clientId}
                      onChange={e => setIdeaForm(f => ({ ...f, clientId: e.target.value }))}
                      className="px-3 py-2 rounded-xl border border-slate-300 bg-white"
                    >
                      <option value="">عام لكل العملاء</option>
                      {clients.map(c => (
                        <option key={c.id} value={c.id}>{c.company || c.clientName}</option>
                      ))}
                    </select>
                    <input
                      required
                      value={ideaForm.title}
                      onChange={e => setIdeaForm(f => ({ ...f, title: e.target.value }))}
                      placeholder="العنوان..."
                      className="px-3 py-2 rounded-xl border border-slate-300"
                    />
                    {ideaForm.category === 'season' ? (
                      <input
                        type="date"
                        value={ideaForm.seasonDate}
                        onChange={e => setIdeaForm(f => ({ ...f, seasonDate: e.target.value }))}
                        className="px-3 py-2 rounded-xl border border-slate-300 font-mono"
                      />
                    ) : (
                      <input
                        value={ideaForm.platform}
                        onChange={e => setIdeaForm(f => ({ ...f, platform: e.target.value }))}
                        placeholder="المنصة (الكل / Instagram...)"
                        className="px-3 py-2 rounded-xl border border-slate-300"
                      />
                    )}
                  </div>
                  <textarea
                    rows={3}
                    value={ideaForm.content}
                    onChange={e => setIdeaForm(f => ({ ...f, content: e.target.value }))}
                    placeholder="اكتب تفاصيل الفكرة أو نص الكابشن أو مجموعة الهاشتاجات..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setShowIdeaForm(false)} className="px-4 py-1.5 rounded-xl border border-slate-300 font-bold cursor-pointer">
                      إلغاء
                    </button>
                    <button type="submit" className="px-5 py-1.5 rounded-xl bg-indigo-600 text-white font-black cursor-pointer">
                      حفظ
                    </button>
                  </div>
                </form>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {ideas
                  .filter(i => {
                    if (ideaCategoryFilter !== 'all' && i.category !== ideaCategoryFilter) return false;
                    if (selectedClientId !== 'all' && i.clientId && i.clientId !== selectedClientId) return false;
                    return true;
                  })
                  .map(idea => {
                    const catLabel =
                      idea.category === 'season' ? 'موسم / مناسبة' :
                      idea.category === 'caption_template' ? 'قالب كابشن' :
                      idea.category === 'hashtag_set' ? 'هاشتاجات' : 'فكرة';
                    return (
                      <div key={idea.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5 text-xs flex flex-col">
                        <div className="flex items-start justify-between gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-black text-[10px]">
                            {idea.category === 'hashtag_set' && <Hash className="w-3 h-3 inline ml-0.5" />}
                            {catLabel}
                          </span>
                          <span className="text-[10px] text-slate-400 font-bold">{idea.clientName || 'عام'}</span>
                        </div>
                        <div className="text-sm font-black text-slate-900">{idea.title}</div>
                        {idea.seasonDate && <div className="text-[11px] font-mono text-amber-700 font-bold">📅 {idea.seasonDate}</div>}
                        <p className="text-slate-600 leading-relaxed whitespace-pre-line flex-1 line-clamp-4">{idea.content}</p>
                        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPost({
                                  clientId: idea.clientId || (selectedClientId !== 'all' ? selectedClientId : ''),
                                  title: idea.title,
                                  platform: idea.platform === 'الكل' ? 'Instagram' : (idea.platform || 'Instagram'),
                                  captionOrBrief: idea.category === 'hashtag_set' ? '' : idea.content,
                                  hashtags: idea.category === 'hashtag_set' ? idea.content : '',
                                  publishDate: idea.seasonDate || `${selectedMonth}-01`,
                                  workflowStage: 'idea'
                                });
                                setIsPostModalOpen(true);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] cursor-pointer"
                            >
                              تحويل لبوست
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard?.writeText(idea.content || idea.title);
                                showToast('ok', 'تم النسخ للحافظة ✅');
                              }}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                              title="نسخ"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteIdea(idea.id)}
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                            title="حذف"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
              {ideas.length === 0 && !showIdeaForm && (
                <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center text-xs text-slate-400 font-bold">
                  بنك الأفكار والمواسم فارغ حالياً — اضغطي «إضافة للمكتبة» لحفظ الأفكار وقوالب الكابشن والهاشتاجات.
                </div>
              )}
            </div>
          )}

          {/* ================= 9. SOCIAL CLIENT PROFITABILITY ================= */}
          {activeTab === 'profitability' && canManageFinancials && (
            <SocialProfitabilityPanel
              clients={clients}
              contracts={clientFinancialContracts || []}
              packages={packages}
              posts={posts}
              tasks={tasks}
              team={team}
              month={selectedMonth}
            />
          )}
        </>
      )}

      {/* Post Create/Edit Modal */}
      <SocialPostModal
        isOpen={isPostModalOpen}
        onClose={() => setIsPostModalOpen(false)}
        onSave={handleSavePost}
        onDelete={handleDeletePost}
        initialPost={editingPost}
        clients={clients}
        team={team}
        tasks={tasks}
        defaultClientId={selectedClientId}
        defaultMonth={selectedMonth}
      />

      {/* Package Quota Modal */}
      {pkgEditingClientId && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" dir="rtl" role="dialog">
          <form onSubmit={handleSavePackage} className="bg-white rounded-3xl border border-slate-200 p-5 w-full max-w-md space-y-3 text-xs shadow-2xl">
            <h3 className="text-base font-black text-slate-900">
              تحديد باقة السوشيال الشهرية — {clientById.get(pkgEditingClientId)?.company || clientById.get(pkgEditingClientId)?.clientName}
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">عدد البوستات</label>
                <input type="number" min={0} value={pkgForm.postsTarget} onChange={e => setPkgForm(f => ({ ...f, postsTarget: Number(e.target.value) || 0 }))} className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">عدد الريلز / الفيديو</label>
                <input type="number" min={0} value={pkgForm.reelsTarget} onChange={e => setPkgForm(f => ({ ...f, reelsTarget: Number(e.target.value) || 0 }))} className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">عدد الستوريز</label>
                <input type="number" min={0} value={pkgForm.storiesTarget} onChange={e => setPkgForm(f => ({ ...f, storiesTarget: Number(e.target.value) || 0 }))} className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">عدد الكاروسيل</label>
                <input type="number" min={0} value={pkgForm.carouselsTarget} onChange={e => setPkgForm(f => ({ ...f, carouselsTarget: Number(e.target.value) || 0 }))} className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">قيمة الباقة الشهرية</label>
                <input type="number" min={0} value={pkgForm.monthlyPackageFee} onChange={e => setPkgForm(f => ({ ...f, monthlyPackageFee: Number(e.target.value) || 0 }))} className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">العملة</label>
                <select value={pkgForm.currency} onChange={e => setPkgForm(f => ({ ...f, currency: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white">
                  <option value="ج.م">ج.م</option>
                  <option value="ر.س">ر.س</option>
                  <option value="د.ك">د.ك</option>
                  <option value="$">$</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPkgEditingClientId(null)} className="px-4 py-2 rounded-xl border border-slate-300 font-bold cursor-pointer">
                إلغاء
              </button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-indigo-600 text-white font-black cursor-pointer">
                حفظ الباقة
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Public Client Approval Portal Link Modal */}
      {portalModalUrl && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" dir="rtl" role="dialog">
          <div className="bg-white rounded-3xl border border-slate-200 p-5 w-full max-w-lg space-y-4 text-xs shadow-2xl">
            <h3 className="text-base font-black text-slate-900">رابط موافقة العميل على خطة الشهر</h3>
            <p className="text-slate-600 leading-relaxed">
              يفتح هذا الرابط بدون تسجيل دخول ويعرض فقط البوستات المنشورة للمراجعة (لا يعرض المسودات أو التكاليف الداخلية). يمكن للعميل الضغط على «موافق» أو كتابة ملاحظة تعديل مباشرة.
            </p>
            <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 font-mono text-[11px] break-all" dir="ltr">
              {portalModalUrl}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(portalModalUrl);
                  setCopiedPortal(true);
                  showToast('ok', 'تم نسخ رابط الموافقة ✅');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white font-black cursor-pointer"
              >
                {copiedPortal ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedPortal ? 'تم النسخ' : 'نسخ الرابط'}</span>
              </button>
              <a
                href={portalModalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white font-bold"
              >
                <ExternalLink className="w-4 h-4" />
                <span>فتح البوابة</span>
              </a>
              <button
                type="button"
                onClick={() => setPortalModalUrl(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 font-bold cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
