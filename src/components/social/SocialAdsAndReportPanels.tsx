import React, { useMemo, useState } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Plus,
  Trash2,
  Printer,
  Award,
  DollarSign,
  Users,
  Eye,
  Heart,
  Save,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Megaphone
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid
} from 'recharts';
import type {
  ClientContentCalendarItem,
  ClientFinancialContract,
  ClientRenewal,
  SocialAdCampaign,
  SocialMonthlyMetrics,
  SocialPackageQuota,
  Task,
  TeamMember
} from '../../types/crm';
import {
  computeAdCampaignStats,
  computeMonthlyPerformanceReport,
  computeSocialClientProfitability
} from '../../utils/socialMediaLogic';

interface SharedPanelProps {
  clients: ClientRenewal[];
  selectedClientId: string;
  selectedMonth: string;
  brandName: string;
}

// ============================================================================
// 1. PAID ADS PANEL (Ad Spend & CPL + Month-over-Month comparison)
// ============================================================================
interface AdsPanelProps extends SharedPanelProps {
  campaigns: SocialAdCampaign[];
  onSaveCampaign: (camp: Partial<SocialAdCampaign>) => Promise<void>;
  onDeleteCampaign: (id: string) => Promise<void>;
}

export const SocialAdsPanel: React.FC<AdsPanelProps> = ({
  clients,
  selectedClientId,
  selectedMonth,
  campaigns,
  onSaveCampaign,
  onDeleteCampaign
}) => {
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    id: '',
    clientId: selectedClientId !== 'all' ? selectedClientId : (clients[0]?.id || ''),
    campaignName: '',
    platform: 'Meta',
    objective: 'messages' as SocialAdCampaign['objective'],
    budget: 0,
    actualSpend: 0,
    leadsCount: 0,
    currency: 'ج.م',
    status: 'active' as SocialAdCampaign['status']
  });

  const stats = useMemo(
    () => computeAdCampaignStats(campaigns, selectedClientId, selectedMonth),
    [campaigns, selectedClientId, selectedMonth]
  );

  const visibleCampaigns = useMemo(
    () =>
      campaigns.filter(
        c => (selectedClientId === 'all' || c.clientId === selectedClientId) && c.month === selectedMonth
      ),
    [campaigns, selectedClientId, selectedMonth]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cid = form.clientId || (selectedClientId !== 'all' ? selectedClientId : clients[0]?.id || '');
    if (!cid || !form.campaignName.trim()) return;
    const client = clients.find(c => c.id === cid);
    await onSaveCampaign({
      ...(form.id ? { id: form.id } : {}),
      clientId: cid,
      clientName: client?.company || client?.clientName || 'عميل',
      month: selectedMonth,
      campaignName: form.campaignName.trim(),
      platform: form.platform,
      objective: form.objective,
      budget: Number(form.budget) || 0,
      actualSpend: Number(form.actualSpend) || 0,
      leadsCount: Number(form.leadsCount) || 0,
      currency: form.currency || 'ج.م',
      status: form.status
    });
    setForm(f => ({ ...f, id: '', campaignName: '', budget: 0, actualSpend: 0, leadsCount: 0 }));
    setShowForm(false);
  };

  const renderDeltaBadge = (delta: number | null, invertGood = false) => {
    if (delta === null) return <span className="text-[11px] text-slate-400">لا توجد بيانات للشهر السابق</span>;
    const isGood = invertGood ? delta <= 0 : delta >= 0;
    const Icon = delta >= 0 ? TrendingUp : TrendingDown;
    return (
      <span
        className={`inline-flex items-center gap-1 text-[11px] font-black px-2 py-0.5 rounded-full ${
          isGood ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
        }`}
      >
        <Icon className="w-3 h-3" />
        <span dir="ltr">{delta > 0 ? `+${delta}%` : `${delta}%`}</span>
        <span>عن الشهر السابق</span>
      </span>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-indigo-600" />
            <span>متابعة الإعلانات الممولة (Ad Spend & CPL)</span>
          </h3>
          <p className="text-xs text-slate-500">الميزانية والمصروف الفعلي لكل منصة وتكلفة العميل مقارنة بشهر {stats.previousMonth}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setForm(f => ({
              ...f,
              id: '',
              clientId: selectedClientId !== 'all' ? selectedClientId : clients[0]?.id || ''
            }));
            setShowForm(s => !s);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>إضافة حملة</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1.5">
          <div className="text-xs font-bold text-slate-500">إجمالي الميزانية</div>
          <div className="text-2xl font-black text-slate-900 tabular-nums">
            {stats.totalBudget.toLocaleString('en-US')} <span className="text-xs font-bold text-slate-500">{stats.currency}</span>
          </div>
          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div className="h-full bg-indigo-600 rounded-full" style={{ width: `${Math.min(100, stats.budgetUsagePercent)}%` }} />
          </div>
          <div className="text-[11px] text-slate-500 font-bold">نسبة الصرف: {stats.budgetUsagePercent}%</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1.5">
          <div className="text-xs font-bold text-slate-500">المصروف الفعلي</div>
          <div className="text-2xl font-black text-indigo-700 tabular-nums">
            {stats.totalSpend.toLocaleString('en-US')} <span className="text-xs font-bold text-slate-500">{stats.currency}</span>
          </div>
          {renderDeltaBadge(stats.spendDeltaPercent)}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1.5">
          <div className="text-xs font-bold text-slate-500">الرسائل / العملاء المحتملين</div>
          <div className="text-2xl font-black text-emerald-700 tabular-nums">{stats.totalLeads.toLocaleString('en-US')}</div>
          {renderDeltaBadge(stats.leadsDeltaPercent)}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1.5">
          <div className="text-xs font-bold text-slate-500">تكلفة العميل الواحد (CPL)</div>
          <div className="text-2xl font-black text-slate-900 tabular-nums">
            {stats.cpl.toFixed(1)} <span className="text-xs font-bold text-slate-500">{stats.currency}</span>
          </div>
          {renderDeltaBadge(stats.cplDeltaPercent, true)}
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-indigo-200 p-4 space-y-3 text-xs shadow-sm">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">العميل *</label>
              <select
                required
                value={form.clientId}
                onChange={e => setForm(f => ({ ...f, clientId: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
              >
                {clients.map(c => (
                  <option key={c.id} value={c.id}>{c.company || c.clientName}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">اسم الحملة *</label>
              <input
                required
                value={form.campaignName}
                onChange={e => setForm(f => ({ ...f, campaignName: e.target.value }))}
                placeholder="مثال: حملة رسائل عروض ديسمبر"
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">المنصة</label>
              <select
                value={form.platform}
                onChange={e => setForm(f => ({ ...f, platform: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
              >
                <option value="Meta">Meta (Facebook & IG)</option>
                <option value="TikTok">TikTok Ads</option>
                <option value="Google">Google Ads</option>
                <option value="Snapchat">Snapchat Ads</option>
                <option value="LinkedIn">LinkedIn Ads</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">الميزانية المخططة</label>
              <input
                type="number"
                min={0}
                value={form.budget}
                onChange={e => setForm(f => ({ ...f, budget: Number(e.target.value) || 0 }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">المصروف الفعلي</label>
              <input
                type="number"
                min={0}
                value={form.actualSpend}
                onChange={e => setForm(f => ({ ...f, actualSpend: Number(e.target.value) || 0 }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-bold text-slate-700 mb-1">عدد الرسائل/العملاء</label>
                <input
                  type="number"
                  min={0}
                  value={form.leadsCount}
                  onChange={e => setForm(f => ({ ...f, leadsCount: Number(e.target.value) || 0 }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">العملة</label>
                <select
                  value={form.currency}
                  onChange={e => setForm(f => ({ ...f, currency: e.target.value }))}
                  className="w-full px-2 py-2 rounded-xl border border-slate-300 bg-white"
                >
                  <option value="ج.م">ج.م</option>
                  <option value="ر.س">ر.س</option>
                  <option value="د.ك">د.ك</option>
                  <option value="$">$</option>
                </select>
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-1.5 rounded-xl border border-slate-300 text-slate-700 font-bold cursor-pointer">
              إلغاء
            </button>
            <button type="submit" className="px-5 py-1.5 rounded-xl bg-indigo-600 text-white font-black cursor-pointer">
              حفظ الحملة
            </button>
          </div>
        </form>
      )}

      {stats.byPlatform.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <h4 className="text-xs font-black text-slate-800 mb-3">مقارنة الميزانية مقابل المصروف الفعلي حسب المنصة</h4>
          <div className="h-56 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.byPlatform}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="platform" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="budget" name="الميزانية" fill="#c7d2fe" radius={[6, 6, 0, 0]} />
                <Bar dataKey="spend" name="المصروف الفعلي" fill="#4f46e5" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-xs text-right min-w-[640px]">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-black">
            <tr>
              <th className="p-3">الحملة</th>
              <th className="p-3">العميل</th>
              <th className="p-3">المنصة</th>
              <th className="p-3">الميزانية</th>
              <th className="p-3">المصروف</th>
              <th className="p-3">الرسائل/العملاء</th>
              <th className="p-3">CPL</th>
              <th className="p-3 w-20">إجراء</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visibleCampaigns.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-8 text-center text-slate-400 font-bold">
                  لا توجد حملات مسجلة لهذا الشهر بعد — اضغط «إضافة حملة» لبدء المتابعة.
                </td>
              </tr>
            ) : (
              visibleCampaigns.map(c => {
                const cpl = c.leadsCount > 0 ? c.actualSpend / c.leadsCount : 0;
                return (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="p-3 font-black text-slate-900">{c.campaignName}</td>
                    <td className="p-3 text-slate-700">{c.clientName}</td>
                    <td className="p-3 font-bold text-indigo-700">{c.platform}</td>
                    <td className="p-3 font-mono tabular-nums">{c.budget.toLocaleString('en-US')} {c.currency}</td>
                    <td className="p-3 font-mono tabular-nums font-bold">{c.actualSpend.toLocaleString('en-US')} {c.currency}</td>
                    <td className="p-3 font-mono tabular-nums">{c.leadsCount.toLocaleString('en-US')}</td>
                    <td className="p-3 font-mono tabular-nums font-black text-emerald-700">{cpl.toFixed(1)} {c.currency}</td>
                    <td className="p-3">
                      <button
                        type="button"
                        onClick={() => onDeleteCampaign(c.id)}
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="حذف الحملة"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ============================================================================
// 2. MONTHLY SOCIAL PERFORMANCE REPORT PDF
// ============================================================================
interface ReportPanelProps extends SharedPanelProps {
  posts: ClientContentCalendarItem[];
  monthlyMetrics: SocialMonthlyMetrics[];
  campaigns: SocialAdCampaign[];
  onSaveMetrics: (m: Partial<SocialMonthlyMetrics>) => Promise<void>;
}

export const SocialMonthlyReportPanel: React.FC<ReportPanelProps> = ({
  clients,
  selectedClientId,
  selectedMonth,
  brandName,
  posts,
  monthlyMetrics,
  campaigns,
  onSaveMetrics
}) => {
  const activeClientId = selectedClientId !== 'all' ? selectedClientId : (clients[0]?.id || '');
  const activeClient = clients.find(c => c.id === activeClientId);

  const existing = monthlyMetrics.find(m => m.clientId === activeClientId && m.month === selectedMonth);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({
    followersStart: existing?.followersStart || 0,
    followersEnd: existing?.followersEnd || 0,
    reach: existing?.reach || 0,
    engagement: existing?.engagement || 0,
    profileVisits: existing?.profileVisits || 0,
    highlights: existing?.highlights || ''
  });

  const report = useMemo(
    () => computeMonthlyPerformanceReport(posts, monthlyMetrics, selectedClientId, selectedMonth),
    [posts, monthlyMetrics, selectedClientId, selectedMonth]
  );

  const adStats = useMemo(
    () => computeAdCampaignStats(campaigns, selectedClientId, selectedMonth),
    [campaigns, selectedClientId, selectedMonth]
  );

  const handleOpenEdit = () => {
    setForm({
      followersStart: existing?.followersStart || 0,
      followersEnd: existing?.followersEnd || 0,
      reach: existing?.reach || 0,
      engagement: existing?.engagement || 0,
      profileVisits: existing?.profileVisits || 0,
      highlights: existing?.highlights || ''
    });
    setEditing(s => !s);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClientId) return;
    await onSaveMetrics({
      clientId: activeClientId,
      clientName: activeClient?.company || activeClient?.clientName || 'عميل',
      month: selectedMonth,
      ...form
    });
    setEditing(false);
  };

  const handlePrintPdf = () => {
    const title = `تقرير أداء السوشيال ميديا - ${activeClient ? (activeClient.company || activeClient.clientName) : 'جميع العملاء'} - ${selectedMonth}`;
    const topRows = report.topPosts
      .map(
        (p, idx) =>
          `<tr><td>#${idx + 1}</td><td>${escapeHtml(p.title)}</td><td>${escapeHtml(p.platform)}</td><td>${(p.metrics?.reach || 0).toLocaleString('en-US')}</td><td>${(p.metrics?.likes || 0).toLocaleString('en-US')}</td><td>${(p.metrics?.comments || 0).toLocaleString('en-US')}</td><td>${(p.metrics?.shares || 0).toLocaleString('en-US')}</td></tr>`
      )
      .join('');

    const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"/><title>${escapeHtml(title)}</title>
      <style>
        body { font-family: 'Cairo', 'Tajawal', Arial, sans-serif; color: #0f172a; margin: 28px; }
        .hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #4f46e5; padding-bottom: 14px; margin-bottom: 20px; }
        h1 { font-size: 20px; margin: 0; }
        .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 22px; }
        .card { border: 1px solid #cbd5e1; border-radius: 12px; padding: 12px; background: #f8fafc; }
        .lbl { font-size: 11px; color: #64748b; font-weight: bold; }
        .val { font-size: 22px; font-weight: 900; margin-top: 4px; }
        table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 12px; }
        th, td { border: 1px solid #cbd5e1; padding: 8px; text-align: right; }
        th { background: #eef2ff; }
        .note { background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 12px; padding: 12px; margin-top: 18px; font-size: 12px; }
      </style></head><body>
      <div class="hdr">
        <div><h1>${escapeHtml(brandName)} — تقرير أداء السوشيال ميديا</h1><div>العميل: <strong>${escapeHtml(selectedClientId === 'all' ? 'جميع العملاء' : (activeClient?.company || activeClient?.clientName || '-'))}</strong> | الشهر: <span dir="ltr">${escapeHtml(selectedMonth)}</span></div></div>
        <div style="font-size:11px;color:#64748b;">تاريخ الإصدار: ${new Date().toLocaleDateString('ar-EG')}</div>
      </div>
      <div class="grid">
        <div class="card"><div class="lbl">نمو المتابعين</div><div class="val">${report.followersGrowth >= 0 ? '+' : ''}${report.followersGrowth.toLocaleString('en-US')}</div><div class="lbl">من ${report.followersStart.toLocaleString('en-US')} إلى ${report.followersEnd.toLocaleString('en-US')}</div></div>
        <div class="card"><div class="lbl">إجمالي الوصول (Reach)</div><div class="val">${report.reach.toLocaleString('en-US')}</div><div class="lbl">${report.reachDeltaPercent !== null ? `${report.reachDeltaPercent > 0 ? '+' : ''}${report.reachDeltaPercent}% عن السابق` : '—'}</div></div>
        <div class="card"><div class="lbl">إجمالي التفاعل</div><div class="val">${report.engagement.toLocaleString('en-US')}</div><div class="lbl">معدل التفاعل: ${report.engagementRate}%</div></div>
        <div class="card"><div class="lbl">البوستات المنشورة</div><div class="val">${report.publishedCount} / ${report.totalPostsInMonth}</div><div class="lbl">زيارات الصفحة: ${report.profileVisits.toLocaleString('en-US')}</div></div>
      </div>
      ${adStats.totalSpend > 0 ? `<div class="note"><strong>ملخص الإعلانات الممولة:</strong> المصروف الفعلي ${adStats.totalSpend.toLocaleString('en-US')} ${escapeHtml(adStats.currency)} • العملاء/الرسائل: ${adStats.totalLeads.toLocaleString('en-US')} • متوسط تكلفة العميل (CPL): ${adStats.cpl.toFixed(1)} ${escapeHtml(adStats.currency)}</div>` : ''}
      <h2 style="font-size:15px;margin-top:24px;">أفضل 3 بوستات خلال الشهر</h2>
      <table><thead><tr><th>الترتيب</th><th>العنوان</th><th>المنصة</th><th>الوصول</th><th>إعجاب</th><th>تعليق</th><th>مشاركة</th></tr></thead><tbody>
      ${topRows || '<tr><td colspan="7" style="text-align:center;">لا توجد بيانات تفاعل مسجلة على البوستات بعد</td></tr>'}
      </tbody></table>
      ${report.highlights ? `<div class="note"><strong>أبرز إنجازات الشهر:</strong> ${escapeHtml(report.highlights)}</div>` : ''}
      </body></html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.src = url;
    document.body.appendChild(iframe);
    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(() => {
          document.body.removeChild(iframe);
          URL.revokeObjectURL(url);
        }, 1500);
      }
    };
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
            <Award className="w-5 h-5 text-indigo-600" />
            <span>تقرير أداء السوشيال الشهري PDF</span>
          </h3>
          <p className="text-xs text-slate-500">مقارنة المتابعين، الوصول، التفاعل، وأفضل 3 بوستات خلال شهر {selectedMonth}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleOpenEdit}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer"
          >
            <Save className="w-4 h-4 text-indigo-600" />
            <span>تحديث أرقام الشهر</span>
          </button>
          <button
            type="button"
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>تصدير / طباعة PDF</span>
          </button>
        </div>
      </div>

      {editing && (
        <form onSubmit={handleSave} className="bg-white rounded-2xl border border-indigo-200 p-4 space-y-3 text-xs shadow-sm">
          <div className="font-black text-indigo-900">
            إدخال أرقام شهر {selectedMonth} — {activeClient ? (activeClient.company || activeClient.clientName) : 'اختر عميلاً محدداً'}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              { key: 'followersStart', label: 'المتابعون بداية الشهر' },
              { key: 'followersEnd', label: 'المتابعون نهاية الشهر' },
              { key: 'reach', label: 'إجمالي الوصول' },
              { key: 'engagement', label: 'إجمالي التفاعل' },
              { key: 'profileVisits', label: 'زيارات الصفحة' }
            ].map(f => (
              <div key={f.key}>
                <label className="block font-bold text-slate-700 mb-1">{f.label}</label>
                <input
                  type="number"
                  min={0}
                  value={(form as any)[f.key]}
                  onChange={e => setForm(prev => ({ ...prev, [f.key]: Number(e.target.value) || 0 }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                />
              </div>
            ))}
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">ملخص الإنجازات والتوصيات للعميل</label>
            <textarea
              rows={2}
              value={form.highlights}
              onChange={e => setForm(prev => ({ ...prev, highlights: e.target.value }))}
              placeholder="مثال: حققنا ارتفاعاً في الوصول العضوي بنسبة 40% بفضل سلسلة الريلز الأسبوعية..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(false)} className="px-4 py-1.5 rounded-xl border border-slate-300 font-bold cursor-pointer">
              إلغاء
            </button>
            <button type="submit" disabled={!activeClientId} className="px-5 py-1.5 rounded-xl bg-indigo-600 text-white font-black cursor-pointer">
              حفظ الأرقام
            </button>
          </div>
        </form>
      )}

      {/* Report Summary Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
          <div className="text-xs font-bold text-slate-500 flex items-center gap-1.5"><Users className="w-4 h-4 text-indigo-600" /> نمو المتابعين</div>
          <div className="text-2xl font-black text-slate-900 tabular-nums" dir="ltr">
            {report.followersGrowth >= 0 ? '+' : ''}{report.followersGrowth.toLocaleString('en-US')}
          </div>
          <div className="text-[11px] text-slate-500">من {report.followersStart.toLocaleString('en-US')} إلى {report.followersEnd.toLocaleString('en-US')}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
          <div className="text-xs font-bold text-slate-500 flex items-center gap-1.5"><Eye className="w-4 h-4 text-sky-600" /> إجمالي الوصول</div>
          <div className="text-2xl font-black text-sky-700 tabular-nums">{report.reach.toLocaleString('en-US')}</div>
          <div className="text-[11px] font-bold text-slate-500">
            {report.reachDeltaPercent !== null ? `${report.reachDeltaPercent > 0 ? '+' : ''}${report.reachDeltaPercent}% عن الشهر السابق` : 'الشهر الأول'}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
          <div className="text-xs font-bold text-slate-500 flex items-center gap-1.5"><Heart className="w-4 h-4 text-rose-600" /> التفاعل ومعدله</div>
          <div className="text-2xl font-black text-rose-700 tabular-nums">{report.engagement.toLocaleString('en-US')}</div>
          <div className="text-[11px] font-bold text-slate-500">معدل التفاعل: {report.engagementRate}%</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
          <div className="text-xs font-bold text-slate-500 flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-emerald-600" /> المنشور خلال الشهر</div>
          <div className="text-2xl font-black text-emerald-700 tabular-nums">{report.publishedCount} / {report.totalPostsInMonth}</div>
          <div className="text-[11px] text-slate-500">زيارات الحساب: {report.profileVisits.toLocaleString('en-US')}</div>
        </div>
      </div>

      {/* Top 3 Posts */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <h4 className="text-sm font-black text-slate-900">🏆 أفضل 3 بوستات خلال الشهر</h4>
        {report.topPosts.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            افتحي أي بوست من تبويب «سير العمل» وسجلي أرقام الوصول والإعجابات والتعليقات ليظهر ترتيب أفضل 3 بوستات تلقائياً.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {report.topPosts.map((p, idx) => (
              <div key={p.id} className="rounded-2xl border border-amber-200 bg-amber-50/40 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black px-2.5 py-0.5 rounded-full bg-amber-500 text-white">#{idx + 1}</span>
                  <span className="text-[11px] font-bold text-slate-600">{p.platform}</span>
                </div>
                <div className="text-sm font-black text-slate-900 line-clamp-2">{p.title}</div>
                <div className="grid grid-cols-3 gap-1.5 text-[11px] text-center">
                  <div className="bg-white rounded-lg p-1.5 border border-amber-100"><div className="font-mono font-black">{(p.metrics?.reach || 0).toLocaleString('en-US')}</div><div className="text-slate-500">وصول</div></div>
                  <div className="bg-white rounded-lg p-1.5 border border-amber-100"><div className="font-mono font-black">{(p.metrics?.likes || 0).toLocaleString('en-US')}</div><div className="text-slate-500">إعجاب</div></div>
                  <div className="bg-white rounded-lg p-1.5 border border-amber-100"><div className="font-mono font-black">{(p.metrics?.shares || 0).toLocaleString('en-US')}</div><div className="text-slate-500">مشاركة</div></div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// 3. SOCIAL CLIENT PROFITABILITY (Time tracked on posts vs Package Fee)
// ============================================================================
interface ProfitabilityPanelProps {
  clients: ClientRenewal[];
  contracts: ClientFinancialContract[];
  packages: SocialPackageQuota[];
  posts: ClientContentCalendarItem[];
  tasks: Task[];
  team: TeamMember[];
  month: string;
}

export const SocialProfitabilityPanel: React.FC<ProfitabilityPanelProps> = ({
  clients,
  contracts,
  packages,
  posts,
  tasks,
  team,
  month
}) => {
  const rows = useMemo(
    () =>
      computeSocialClientProfitability({
        clients,
        contracts,
        packages,
        items: posts,
        tasks,
        team,
        month
      }),
    [clients, contracts, packages, posts, tasks, team, month]
  );

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
          <DollarSign className="w-5 h-5 text-emerald-600" />
          <span>ربط وقت البوستات بربحية عميل السوشيال</span>
        </h3>
        <p className="text-xs text-slate-500">
          يحسب تلقائياً ساعات العمل المسجلة على مهام التصميم والمونتاج والتايمر × تكلفة ساعة الموظف مقارنة بقيمة باقة العميل الشهرية.
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-xs text-right min-w-[740px]">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-black">
            <tr>
              <th className="p-3">العميل</th>
              <th className="p-3">قيمة الباقة الشهرية</th>
              <th className="p-3">عدد البوستات</th>
              <th className="p-3">الساعات المسجلة</th>
              <th className="p-3">متوسط وقت البوست</th>
              <th className="p-3">تكلفة المجهود</th>
              <th className="p-3">صافي الربح</th>
              <th className="p-3">الحكم</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-8 text-center text-slate-400 font-bold">
                  أضيفي عملاء سوشيال ميديا أو باقات وبوستات لشهر {month} لظهور تحليل الربحية تلقائياً.
                </td>
              </tr>
            ) : (
              rows.map(r => (
                <tr key={r.clientId} className="hover:bg-slate-50/70">
                  <td className="p-3 font-black text-slate-900">{r.clientName}</td>
                  <td className="p-3 font-mono tabular-nums font-bold">{r.packageFee.toLocaleString('en-US')} {r.currency}</td>
                  <td className="p-3 font-mono tabular-nums">{r.postsCount}</td>
                  <td className="p-3 font-mono tabular-nums font-bold">
                    <span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5 text-indigo-500" /> {r.totalHours} س</span>
                  </td>
                  <td className="p-3 font-mono tabular-nums text-slate-600">{r.avgMinutesPerPost} دقيقة</td>
                  <td className="p-3 font-mono tabular-nums text-rose-700 font-bold">{r.laborCost.toLocaleString('en-US')} {r.currency}</td>
                  <td className={`p-3 font-mono tabular-nums font-black ${r.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {r.netProfit.toLocaleString('en-US')} {r.currency} ({r.marginPercent}%)
                  </td>
                  <td className="p-3">
                    {r.verdict === 'loss' ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800 font-black">
                        <AlertTriangle className="w-3 h-3" /> مجهود أكبر من الباقة
                      </span>
                    ) : r.verdict === 'tight' ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-black">
                        هامش ضيق
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-black">
                        <CheckCircle2 className="w-3 h-3" /> عميل مربح
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
