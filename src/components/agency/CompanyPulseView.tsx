import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  DollarSign,
  HeartPulse,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Users,
  Wallet
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { apiUrl } from '../../utils/apiConfig';
import { buildCompanyPulseSnapshot, computeClientHealthScores } from '../../utils/agencyOpsLogic';
import type {
  ClientContentCalendarItem,
  ClientFinancialContract,
  ClientRenewal,
  CompanyExpense,
  MonthlyPayrollRecord,
  SiteSslBackupRecord,
  Task,
  TeamMember
} from '../../types/crm';

export const CompanyPulseView: React.FC = () => {
  const { currentUser, isManager, isStrictAdmin, setActiveTab } = useCRM();
  const actorId = currentUser?.id || '';
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<{
    clients: ClientRenewal[];
    contracts: ClientFinancialContract[];
    expenses: CompanyExpense[];
    payrolls: MonthlyPayrollRecord[];
    tasks: Task[];
    team: TeamMember[];
    posts: ClientContentCalendarItem[];
    sslBackups: SiteSslBackupRecord[];
  }>({
    clients: [],
    contracts: [],
    expenses: [],
    payrolls: [],
    tasks: [],
    team: [],
    posts: [],
    sslBackups: []
  });

  const loadPulse = useCallback(async () => {
    if (!actorId || !isManager) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(apiUrl(`/api/agency/pulse?actorId=${encodeURIComponent(actorId)}`));
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error || 'تعذر تحميل بيانات نبض الشركة');
      } else {
        setData({
          clients: body.clients || [],
          contracts: body.contracts || [],
          expenses: body.expenses || [],
          payrolls: body.payrolls || [],
          tasks: body.tasks || [],
          team: body.team || [],
          posts: body.posts || [],
          sslBackups: body.sslBackups || []
        });
      }
    } catch {
      setError('تعذر الاتصال بالخادم لتحديث نبض الشركة');
    } finally {
      setLoading(false);
    }
  }, [actorId, isManager]);

  useEffect(() => {
    loadPulse();
  }, [loadPulse]);

  useEffect(() => {
    const es = new EventSource(apiUrl('/api/live-sync'));
    const onMsg = (ev: MessageEvent) => {
      try {
        const parsed = JSON.parse(ev.data || '{}');
        if (
          parsed.type === 'AGENCY_MUTATION' ||
          parsed.type === 'SOCIAL_MUTATION' ||
          parsed.type === 'TASK_MUTATION' ||
          parsed.type === 'RENEWAL_MUTATION' ||
          parsed.type === 'FINANCE_MUTATION'
        ) {
          loadPulse();
        }
      } catch {
        // ignore malformed SSE messages
      }
    };
    es.onmessage = onMsg;
    return () => {
      es.close();
    };
  }, [loadPulse]);

  const shiftMonth = (delta: number) => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
    setSelectedMonth(dt.toISOString().slice(0, 7));
  };

  const todayIso = new Date().toISOString().slice(0, 10);

  const pulse = useMemo(
    () =>
      buildCompanyPulseSnapshot({
        month: selectedMonth,
        todayIso,
        ...data
      }),
    [selectedMonth, todayIso, data]
  );

  const healthList = useMemo(
    () =>
      computeClientHealthScores({
        clients: data.clients,
        contracts: data.contracts,
        tasks: data.tasks,
        posts: data.posts,
        sslBackups: data.sslBackups,
        todayIso
      }),
    [data, todayIso]
  );

  const riskyClients = healthList.filter(h => h.level !== 'green').slice(0, 6);

  const fmtMoney = (v: number) =>
    `${Math.round(v).toLocaleString('en-US')} ج.م`;

  if (!isManager) {
    return (
      <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center space-y-2" dir="rtl">
        <ShieldAlert className="w-10 h-10 text-rose-500 mx-auto" />
        <h2 className="text-base font-black text-slate-900">شاشة «نبض الشركة» للأدمن والمديرين فقط</h2>
        <p className="text-xs text-slate-500">لا تملك صلاحية عرض المؤشرات التنفيذية والمالية.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4 max-w-[1600px] mx-auto" dir="rtl" data-testid="company-pulse-view">
      {/* Executive Hero Header */}
      <div className="bg-gradient-to-l from-slate-900 via-indigo-950 to-slate-900 text-white rounded-3xl p-4 sm:p-5 shadow-md">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-lg sm:text-xl font-black flex items-center gap-2">
              <Activity className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>نبض الشركة — النظرة التنفيذية</span>
            </h1>
            <p className="text-xs text-slate-300">
              ملخص مباشر للسيولة، الأقساط المتأخرة، العملاء في خطر، تسليمات وبوستات النهاردة، وحمل الفريق.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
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
            <button
              type="button"
              onClick={loadPulse}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-2xl px-4 py-3 text-xs font-bold">
          {error}
        </div>
      )}

      {/* Top KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-3xl p-4 space-y-2 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">صافي كاش الشهر ({selectedMonth})</span>
            <span className={`w-9 h-9 rounded-2xl flex items-center justify-center ${pulse.netCashThisMonth >= 0 ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'}`}>
              <Wallet className="w-4 h-4" />
            </span>
          </div>
          <div className={`text-2xl font-black tabular-nums ${pulse.netCashThisMonth >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
            {fmtMoney(pulse.netCashThisMonth)}
          </div>
          <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5">
            <span>تحصيل: <b className="text-slate-800">{fmtMoney(pulse.collectedThisMonth)}</b></span>
            <span>مصروفات ورواتب: <b className="text-slate-800">{fmtMoney(pulse.expensesThisMonth + pulse.salariesThisMonth)}</b></span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-3xl p-4 space-y-2 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">الأقساط المتأخرة</span>
            <span className={`w-9 h-9 rounded-2xl flex items-center justify-center ${pulse.overdueInstallmentsCount > 0 ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600'}`}>
              <DollarSign className="w-4 h-4" />
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black tabular-nums text-slate-900">{pulse.overdueInstallmentsCount}</span>
            <span className="text-xs font-bold text-rose-600 tabular-nums">{fmtMoney(pulse.overdueInstallmentsTotal)}</span>
          </div>
          {isStrictAdmin && (
            <button
              type="button"
              onClick={() => setActiveTab('finance')}
              className="text-[11px] font-bold text-indigo-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>مراجعة الأقساط والتحصيل</span>
              <ArrowLeft className="w-3 h-3" />
            </button>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-3xl p-4 space-y-2 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">صحة العملاء ({healthList.length})</span>
            <span className="w-9 h-9 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <HeartPulse className="w-4 h-4" />
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs font-black">
            <span className="px-2.5 py-1 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 tabular-nums">
              خطر: {pulse.redClientsCount}
            </span>
            <span className="px-2.5 py-1 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 tabular-nums">
              متابعة: {pulse.yellowClientsCount}
            </span>
            <span className="px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 tabular-nums">
              سليم: {pulse.greenClientsCount}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('agency_ops')}
            className="text-[11px] font-bold text-indigo-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <span>فتح لوحة صحة العملاء</span>
            <ArrowLeft className="w-3 h-3" />
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-3xl p-4 space-y-2 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">تسليمات وبوستات النهاردة</span>
            <span className="w-9 h-9 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <CalendarClock className="w-4 h-4" />
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="bg-slate-50 rounded-xl px-2.5 py-1.5">
              <div className="text-[10px] text-slate-500">مهام اليوم / متأخرة</div>
              <div className="font-black text-slate-900 tabular-nums">
                {pulse.tasksDueTodayCount} / <span className="text-rose-600">{pulse.tasksOverdueCount}</span>
              </div>
            </div>
            <div className="bg-slate-50 rounded-xl px-2.5 py-1.5">
              <div className="text-[10px] text-slate-500">بوستات اليوم / متأخرة</div>
              <div className="font-black text-slate-900 tabular-nums">
                {pulse.postsDueTodayCount} / <span className="text-rose-600">{pulse.postsOverdueCount}</span>
              </div>
            </div>
          </div>
          {pulse.sslBackupAlertsCount > 0 ? (
            <div className="text-[11px] font-bold text-amber-700 flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>{pulse.sslBackupAlertsCount} تنبيه SSL / باك أب يحتاج إجراء</span>
            </div>
          ) : (
            <div className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>شهادات SSL والباك أب مستقرة</span>
            </div>
          )}
        </div>
      </div>

      {/* Main Split Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* At-Risk Clients */}
        <div className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-5 space-y-3 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-500" />
                <span>العملاء الذين يحتاجون تدخل سريع</span>
              </h2>
              <p className="text-[11px] text-slate-500">مرتبون تلقائياً من الأخطر للأكثر استقراراً</p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('agency_ops')}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold cursor-pointer"
            >
              عرض الكل
            </button>
          </div>

          {riskyClients.length === 0 ? (
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-6 text-center text-xs font-bold text-emerald-800">
              كل العملاء حالياً في المنطقة الخضراء 🎉
            </div>
          ) : (
            <div className="space-y-2">
              {riskyClients.map(c => (
                <div
                  key={c.clientId}
                  className={`border rounded-2xl p-3 flex items-start justify-between gap-3 ${
                    c.level === 'red' ? 'bg-rose-50/70 border-rose-200' : 'bg-amber-50/70 border-amber-200'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="text-xs font-black text-slate-900 truncate">{c.companyName}</div>
                    <div className="text-[11px] text-slate-600 flex flex-wrap gap-1.5">
                      {c.reasons.map((r, i) => (
                        <span key={i} className="bg-white/80 px-2 py-0.5 rounded-lg border border-black/5">
                          {r}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="shrink-0 text-center">
                    <div
                      className={`text-sm font-black tabular-nums px-2.5 py-1 rounded-xl ${
                        c.level === 'red' ? 'bg-rose-600 text-white' : 'bg-amber-500 text-white'
                      }`}
                    >
                      {c.score}%
                    </div>
                    <div className="text-[10px] font-bold text-slate-600 mt-0.5">{c.label}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Team Workload */}
        <div className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-5 space-y-3 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-indigo-600" />
                <span>حمل الفريق والساعات المسجلة</span>
              </h2>
              <p className="text-[11px] text-slate-500">المهام النشطة والمتأخرة وساعات شهر {selectedMonth}</p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('tasks')}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold cursor-pointer"
            >
              إدارة المهام
            </button>
          </div>

          <div className="space-y-2 max-h-[340px] overflow-y-auto pl-1">
            {pulse.teamWorkload.length === 0 ? (
              <div className="text-xs text-slate-400 text-center py-8">لا يوجد موظفون مسجلون حالياً</div>
            ) : (
              pulse.teamWorkload.map(m => {
                const barPct = Math.min(100, m.activeTasks * 14);
                const badgeCls =
                  m.loadLevel === 'high'
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : m.loadLevel === 'balanced'
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200';
                const badgeLabel = m.loadLevel === 'high' ? 'مضغوط' : m.loadLevel === 'balanced' ? 'متوازن' : 'طاقة متاحة';
                return (
                  <div key={m.memberId} className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-black text-slate-900 truncate">{m.name}</div>
                        <div className="text-[10px] text-slate-500 truncate">{m.role}</div>
                      </div>
                      <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg border shrink-0 ${badgeCls}`}>
                        {badgeLabel}
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          m.loadLevel === 'high' ? 'bg-rose-500' : m.loadLevel === 'balanced' ? 'bg-indigo-500' : 'bg-emerald-500'
                        }`}
                        style={{ width: `${Math.max(m.activeTasks > 0 ? 10 : 0, barPct)}%` }}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-600 tabular-nums">
                      <span>نشط: <b>{m.activeTasks}</b> • متأخر: <b className="text-rose-600">{m.overdueTasks}</b></span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>{m.loggedHoursThisMonth} ساعة</span>
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Quick Shortcuts */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'إدارة السوشيال ميديا', icon: <Sparkles className="w-4 h-4 text-amber-500" />, tab: 'social_media' },
          { label: 'مركز العمليات والعملاء', icon: <HeartPulse className="w-4 h-4 text-rose-500" />, tab: 'agency_ops' },
          { label: 'بورد المهام اليومية', icon: <CheckCircle2 className="w-4 h-4 text-indigo-500" />, tab: 'tasks' },
          { label: 'الاشتراكات والتجديدات', icon: <CalendarClock className="w-4 h-4 text-emerald-500" />, tab: 'renewals' }
        ].map(btn => (
          <button
            key={btn.tab}
            type="button"
            onClick={() => setActiveTab(btn.tab)}
            className="bg-white hover:bg-slate-50 border border-slate-200 rounded-2xl p-3.5 flex items-center justify-between text-xs font-black text-slate-800 shadow-2xs cursor-pointer transition-colors"
          >
            <span className="flex items-center gap-2 min-w-0">
              {btn.icon}
              <span className="truncate">{btn.label}</span>
            </span>
            <ArrowLeft className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        ))}
      </div>
    </div>
  );
};
