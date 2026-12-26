import React, { useCallback, useEffect, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  HeartPulse,
  Layers,
  Palette,
  Search,
  ShieldCheck,
  Swords,
  Wrench
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { apiUrl } from '../../utils/apiConfig';
import type {
  ClientBrandKit,
  ClientCompetitorCard,
  ClientContentCalendarItem,
  ClientFinancialContract,
  ClientOnboardingRecord,
  SeoBacklinkEntry,
  SeoKeywordEntry,
  SeoMonthlyClientSummary,
  ShootPlanRecord,
  SiteLaunchQaRecord,
  SiteSslBackupRecord
} from '../../types/crm';
import { LaunchQaPanel, SeoTrackerPanel, SslBackupPanel } from './SeoAndWebPanels';
import {
  BrandKitPanel,
  ClientHealthPanel,
  CompetitorsPanel,
  OnboardingPanel,
  ShootPlannerPanel
} from './IdentityAndOpsPanels';

type OpsTabKey =
  | 'seo'
  | 'launch_qa'
  | 'ssl_backups'
  | 'brand_kit'
  | 'shoots'
  | 'health'
  | 'onboarding'
  | 'competitors';

export const AgencyOperationsHubView: React.FC = () => {
  const { currentUser, isManager, clientRenewals, tasks, clientFinancialContracts } = useCRM();
  const actorId = currentUser?.id || '';
  const clients = clientRenewals || [];

  const [activeTab, setActiveTab] = useState<OpsTabKey>(isManager ? 'health' : 'brand_kit');
  const [selectedClientId, setSelectedClientId] = useState<string>('all');
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const [state, setState] = useState<{
    seoKeywords: SeoKeywordEntry[];
    seoBacklinks: SeoBacklinkEntry[];
    seoMonthlySummaries: SeoMonthlyClientSummary[];
    siteLaunchQa: SiteLaunchQaRecord[];
    siteSslBackups: SiteSslBackupRecord[];
    clientBrandKits: ClientBrandKit[];
    shootPlans: ShootPlanRecord[];
    clientOnboardings: ClientOnboardingRecord[];
    clientCompetitors: ClientCompetitorCard[];
    posts: ClientContentCalendarItem[];
    canManageOps: boolean;
  }>({
    seoKeywords: [],
    seoBacklinks: [],
    seoMonthlySummaries: [],
    siteLaunchQa: [],
    siteSslBackups: [],
    clientBrandKits: [],
    shootPlans: [],
    clientOnboardings: [],
    clientCompetitors: [],
    posts: [],
    canManageOps: false
  });

  const showToast = (type: 'ok' | 'err', msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 2600);
  };

  const loadData = useCallback(async () => {
    try {
      const res = await fetch(apiUrl(`/api/agency?actorId=${encodeURIComponent(actorId)}`));
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        setState({
          seoKeywords: body.seoKeywords || [],
          seoBacklinks: body.seoBacklinks || [],
          seoMonthlySummaries: body.seoMonthlySummaries || [],
          siteLaunchQa: body.siteLaunchQa || [],
          siteSslBackups: body.siteSslBackups || [],
          clientBrandKits: body.clientBrandKits || [],
          shootPlans: body.shootPlans || [],
          clientOnboardings: body.clientOnboardings || [],
          clientCompetitors: body.clientCompetitors || [],
          posts: body.posts || [],
          canManageOps: Boolean(body.canManageOps)
        });
      }
    } catch {
      // silent retry on next SSE/interaction
    }
  }, [actorId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const es = new EventSource(apiUrl('/api/live-sync'));
    es.onmessage = ev => {
      try {
        const parsed = JSON.parse(ev.data || '{}');
        if (parsed.type === 'AGENCY_MUTATION' || parsed.type === 'SOCIAL_MUTATION') {
          loadData();
        }
      } catch {
        // ignore
      }
    };
    return () => {
      es.close();
    };
  }, [loadData]);

  const saveItem = async (collection: string, item: Record<string, any>): Promise<boolean> => {
    const res = await fetch(apiUrl('/api/agency/item'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ collection, action: 'save', item, actorId })
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.ok) {
      await loadData();
      showToast('ok', 'تم الحفظ بنجاح ✅');
      return true;
    }
    showToast('err', body.error || 'تعذر الحفظ');
    return false;
  };

  const deleteItem = async (collection: string, id: string): Promise<boolean> => {
    const res = await fetch(apiUrl('/api/agency/item'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ collection, action: 'delete', id, actorId })
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.ok) {
      await loadData();
      showToast('ok', 'تم الحذف');
      return true;
    }
    showToast('err', body.error || 'تعذر الحذف');
    return false;
  };

  const shiftMonth = (delta: number) => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
    setSelectedMonth(dt.toISOString().slice(0, 7));
  };

  const allTabs: Array<{ key: OpsTabKey; label: string; icon: React.ReactNode; managerOnly?: boolean }> = [
    { key: 'health', label: 'صحة العملاء', icon: <HeartPulse className="w-4 h-4" />, managerOnly: true },
    { key: 'onboarding', label: 'استقبال العملاء', icon: <ClipboardCheck className="w-4 h-4" /> },
    { key: 'brand_kit', label: 'هوية العميل (Brand Kit)', icon: <Palette className="w-4 h-4" /> },
    { key: 'shoots', label: 'أيام التصوير', icon: <Camera className="w-4 h-4" /> },
    { key: 'seo', label: 'الكلمات والباك لينك', icon: <Search className="w-4 h-4" /> },
    { key: 'launch_qa', label: 'فحص إطلاق المواقع', icon: <Wrench className="w-4 h-4" /> },
    { key: 'ssl_backups', label: 'SSL والنسخ الاحتياطي', icon: <ShieldCheck className="w-4 h-4" />, managerOnly: true },
    { key: 'competitors', label: 'بطاقة المنافسين', icon: <Swords className="w-4 h-4" /> }
  ];

  const visibleTabs = allTabs.filter(t => !t.managerOnly || state.canManageOps || isManager);

  return (
    <div className="space-y-4 max-w-[1600px] mx-auto" dir="rtl" data-testid="agency-ops-hub">
      {/* Dark Hero Header */}
      <div className="bg-gradient-to-l from-slate-900 via-indigo-950 to-slate-900 text-white rounded-3xl p-4 sm:p-5 shadow-md space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h1 className="text-lg sm:text-xl font-black flex items-center gap-2">
              <Layers className="w-5 h-5 text-cyan-400 shrink-0" />
              <span>مركز العمليات والعملاء</span>
            </h1>
            <p className="text-xs text-slate-300">
              السيو والباك لينك، فحص إطلاق المواقع، SSL والباك أب، هوية العملاء، أيام التصوير، الاستقبال، المنافسين، ومؤشر صحة العميل.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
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

            <select
              value={selectedClientId}
              onChange={e => setSelectedClientId(e.target.value)}
              className="pl-2 pr-3 py-2 rounded-xl bg-white text-slate-900 text-xs font-bold outline-none min-w-[160px] max-w-[200px] cursor-pointer"
            >
              <option value="all">كل العملاء ({clients.length})</option>
              {clients.map(c => (
                <option key={c.id} value={c.id}>{c.company || c.clientName}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Sub-navigation Tabs (wraps cleanly on desktop, scrolls on mobile) */}
        <div className="flex items-center gap-1.5 overflow-x-auto md:flex-wrap md:overflow-visible pb-1 md:pb-0 scrollbar-thin">
          {visibleTabs.map(tab => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                  active ? 'bg-white text-slate-900 shadow-xs' : 'bg-white/10 text-slate-200 hover:bg-white/15'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {toast && (
        <div
          className={`fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-2xl shadow-xl text-xs font-black border ${
            toast.type === 'ok' ? 'bg-emerald-600 text-white border-emerald-500' : 'bg-rose-600 text-white border-rose-500'
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* Active Tab Content */}
      {activeTab === 'seo' && (
        <SeoTrackerPanel
          clients={clients}
          selectedClientId={selectedClientId}
          selectedMonth={selectedMonth}
          keywords={state.seoKeywords}
          backlinks={state.seoBacklinks}
          summaries={state.seoMonthlySummaries}
          saveItem={saveItem}
          deleteItem={deleteItem}
        />
      )}
      {activeTab === 'launch_qa' && (
        <LaunchQaPanel
          clients={clients}
          selectedClientId={selectedClientId}
          selectedMonth={selectedMonth}
          records={state.siteLaunchQa}
          saveItem={saveItem}
          deleteItem={deleteItem}
        />
      )}
      {activeTab === 'ssl_backups' && (state.canManageOps || isManager) && (
        <SslBackupPanel
          clients={clients}
          selectedClientId={selectedClientId}
          selectedMonth={selectedMonth}
          records={state.siteSslBackups}
          saveItem={saveItem}
          deleteItem={deleteItem}
        />
      )}
      {activeTab === 'brand_kit' && (
        <BrandKitPanel
          clients={clients}
          selectedClientId={selectedClientId}
          brandKits={state.clientBrandKits}
          saveItem={saveItem}
          deleteItem={deleteItem}
        />
      )}
      {activeTab === 'shoots' && (
        <ShootPlannerPanel
          clients={clients}
          selectedClientId={selectedClientId}
          shoots={state.shootPlans}
          saveItem={saveItem}
          deleteItem={deleteItem}
        />
      )}
      {activeTab === 'health' && (state.canManageOps || isManager) && (
        <ClientHealthPanel
          clients={clients}
          contracts={(clientFinancialContracts || []) as ClientFinancialContract[]}
          tasks={tasks || []}
          posts={state.posts}
          sslBackups={state.siteSslBackups}
        />
      )}
      {activeTab === 'onboarding' && (
        <OnboardingPanel
          clients={clients}
          selectedClientId={selectedClientId}
          onboardings={state.clientOnboardings}
          saveItem={saveItem}
          deleteItem={deleteItem}
        />
      )}
      {activeTab === 'competitors' && (
        <CompetitorsPanel
          clients={clients}
          selectedClientId={selectedClientId}
          competitors={state.clientCompetitors}
          saveItem={saveItem}
          deleteItem={deleteItem}
        />
      )}
    </div>
  );
};
