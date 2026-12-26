import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ExternalLink,
  Link2,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Wrench
} from 'lucide-react';
import type {
  ClientRenewal,
  SeoBacklinkEntry,
  SeoKeywordEntry,
  SeoMonthlyClientSummary,
  SiteLaunchQaRecord,
  SiteSslBackupRecord
} from '../../types/crm';
import {
  computeKeywordRankDelta,
  computeLaunchQaProgress,
  computeNextBackupDate,
  DEFAULT_LAUNCH_QA_ITEMS,
  evaluateSslBackupStatus,
  sanitizeAgencyUrl,
  summarizeBacklinks
} from '../../utils/agencyOpsLogic';

interface SharedPanelProps {
  clients: ClientRenewal[];
  selectedClientId: string;
  selectedMonth: string;
  saveItem: (collection: string, item: Record<string, any>) => Promise<boolean>;
  deleteItem: (collection: string, id: string) => Promise<boolean>;
}

// ============================================================================
// 1. SEO KEYWORDS, ARTICLES & BACKLINKS PANEL
// ============================================================================
export const SeoTrackerPanel: React.FC<
  SharedPanelProps & {
    keywords: SeoKeywordEntry[];
    backlinks: SeoBacklinkEntry[];
    summaries: SeoMonthlyClientSummary[];
  }
> = ({ clients, selectedClientId, selectedMonth, keywords, backlinks, summaries, saveItem, deleteItem }) => {
  const defaultCid = selectedClientId !== 'all' ? selectedClientId : clients[0]?.id || '';
  const [kwForm, setKwForm] = useState({ clientId: defaultCid, keyword: '', targetUrl: '', rankStart: '', rankEnd: '' });
  const [blForm, setBlForm] = useState({
    clientId: defaultCid,
    sourceDomain: '',
    backlinkUrl: '',
    anchorText: '',
    status: 'active' as SeoBacklinkEntry['status']
  });
  const [articlesInput, setArticlesInput] = useState('');
  const [articlesTargetInput, setArticlesTargetInput] = useState('8');

  const clientNameOf = (cid: string) => {
    const c = clients.find(x => x.id === cid);
    return c?.company || c?.clientName || '-';
  };

  const visibleKeywords = useMemo(
    () =>
      keywords.filter(
        k => k.month === selectedMonth && (selectedClientId === 'all' || k.clientId === selectedClientId)
      ),
    [keywords, selectedMonth, selectedClientId]
  );

  const visibleBacklinks = useMemo(
    () =>
      backlinks.filter(
        b => b.month === selectedMonth && (selectedClientId === 'all' || b.clientId === selectedClientId)
      ),
    [backlinks, selectedMonth, selectedClientId]
  );

  const visibleSummaries = useMemo(
    () =>
      summaries.filter(
        s => s.month === selectedMonth && (selectedClientId === 'all' || s.clientId === selectedClientId)
      ),
    [summaries, selectedMonth, selectedClientId]
  );

  const totalArticles = visibleSummaries.reduce((s, x) => s + (Number(x.articlesPublished) || 0), 0);
  const blStats = summarizeBacklinks(visibleBacklinks);

  const handleSaveKeyword = async (e: React.FormEvent) => {
    e.preventDefault();
    const cid = kwForm.clientId || defaultCid;
    if (!cid || !kwForm.keyword.trim()) return;
    const ok = await saveItem('seo_keywords', {
      clientId: cid,
      clientName: clientNameOf(cid),
      month: selectedMonth,
      keyword: kwForm.keyword.trim(),
      targetUrl: kwForm.targetUrl.trim(),
      rankStart: kwForm.rankStart ? Number(kwForm.rankStart) : undefined,
      rankEnd: kwForm.rankEnd ? Number(kwForm.rankEnd) : undefined
    });
    if (ok) setKwForm({ ...kwForm, keyword: '', targetUrl: '', rankStart: '', rankEnd: '' });
  };

  const handleSaveBacklink = async (e: React.FormEvent) => {
    e.preventDefault();
    const cid = blForm.clientId || defaultCid;
    if (!cid || !blForm.sourceDomain.trim()) return;
    const ok = await saveItem('seo_backlinks', {
      clientId: cid,
      clientName: clientNameOf(cid),
      month: selectedMonth,
      sourceDomain: blForm.sourceDomain.trim(),
      backlinkUrl: blForm.backlinkUrl.trim(),
      anchorText: blForm.anchorText.trim(),
      status: blForm.status,
      publishedAt: new Date().toISOString().slice(0, 10)
    });
    if (ok) setBlForm({ ...blForm, sourceDomain: '', backlinkUrl: '', anchorText: '' });
  };

  const handleSaveArticles = async (e: React.FormEvent) => {
    e.preventDefault();
    const cid = selectedClientId !== 'all' ? selectedClientId : defaultCid;
    if (!cid) return;
    const ok = await saveItem('seo_summaries', {
      id: `seosum-${cid}-${selectedMonth}`,
      clientId: cid,
      clientName: clientNameOf(cid),
      month: selectedMonth,
      articlesPublished: Math.max(0, Number(articlesInput) || 0),
      articlesTarget: Math.max(0, Number(articlesTargetInput) || 0)
    });
    if (ok) setArticlesInput('');
  };

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-[11px] font-bold text-slate-500">مقالات منشورة ({selectedMonth})</div>
          <div className="text-2xl font-black text-indigo-700 tabular-nums mt-1">{totalArticles}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-[11px] font-bold text-slate-500">كلمات مفتاحية متابعة</div>
          <div className="text-2xl font-black text-slate-900 tabular-nums mt-1">{visibleKeywords.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-[11px] font-bold text-slate-500">باك لينك فعّال / الإجمالي</div>
          <div className="text-2xl font-black text-emerald-700 tabular-nums mt-1">
            {blStats.active} <span className="text-sm text-slate-400">/ {blStats.total}</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-[11px] font-bold text-slate-500">روابط معلّقة / مفقودة</div>
          <div className="text-2xl font-black text-amber-600 tabular-nums mt-1">
            {blStats.pending} <span className="text-sm text-rose-500">/ {blStats.lost}</span>
          </div>
        </div>
      </div>

      {/* Articles Quick Counter */}
      <form onSubmit={handleSaveArticles} className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-[200px]">
          <div className="text-xs font-black text-slate-800">تحديث عداد المقالات المنشورة للشهر</div>
          <div className="text-[11px] text-slate-500">
            العميل المحدد: <b>{selectedClientId !== 'all' ? clientNameOf(selectedClientId) : clientNameOf(defaultCid)}</b>
          </div>
        </div>
        <label className="text-[11px] font-bold text-slate-600 flex flex-col gap-1">
          المنشور
          <input
            type="number"
            min={0}
            value={articlesInput}
            onChange={e => setArticlesInput(e.target.value)}
            placeholder="مثال: 6"
            className="w-24 px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold outline-none"
          />
        </label>
        <label className="text-[11px] font-bold text-slate-600 flex flex-col gap-1">
          المستهدف
          <input
            type="number"
            min={0}
            value={articlesTargetInput}
            onChange={e => setArticlesTargetInput(e.target.value)}
            className="w-24 px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold outline-none"
          />
        </label>
        <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer">
          حفظ العداد
        </button>
      </form>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Keywords Rank Tracker */}
        <div className="bg-white border border-slate-200 rounded-3xl p-4 space-y-3">
          <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <Search className="w-4 h-4 text-indigo-600" />
            <span>متتبع ترتيب الكلمات المفتاحية (أول الشهر مقابل آخره)</span>
          </h3>
          <form onSubmit={handleSaveKeyword} className="space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {selectedClientId === 'all' && (
                <select
                  value={kwForm.clientId}
                  onChange={e => setKwForm({ ...kwForm, clientId: e.target.value })}
                  className="px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-bold outline-none"
                >
                  {clients.map(c => (
                    <option key={c.id} value={c.id}>{c.company || c.clientName}</option>
                  ))}
                </select>
              )}
              <input
                type="text"
                required
                placeholder="الكلمة المفتاحية..."
                value={kwForm.keyword}
                onChange={e => setKwForm({ ...kwForm, keyword: e.target.value })}
                className={`${selectedClientId === 'all' ? '' : 'sm:col-span-2'} px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none`}
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                min={1}
                placeholder="ترتيب أول الشهر"
                value={kwForm.rankStart}
                onChange={e => setKwForm({ ...kwForm, rankStart: e.target.value })}
                className="px-2.5 py-2 rounded-xl border border-slate-200 text-xs outline-none"
              />
              <input
                type="number"
                min={1}
                placeholder="ترتيب آخر الشهر"
                value={kwForm.rankEnd}
                onChange={e => setKwForm({ ...kwForm, rankEnd: e.target.value })}
                className="px-2.5 py-2 rounded-xl border border-slate-200 text-xs outline-none"
              />
              <button type="submit" className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black inline-flex items-center justify-center gap-1 cursor-pointer">
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة</span>
              </button>
            </div>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="text-[11px] text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2 pr-1">الكلمة</th>
                  <th className="py-2">العميل</th>
                  <th className="py-2 text-center">أول الشهر</th>
                  <th className="py-2 text-center">آخر الشهر</th>
                  <th className="py-2 text-center">التغيّر</th>
                  <th className="py-2 w-8"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleKeywords.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-400">
                      لا توجد كلمات مفتاحية مسجلة لهذا الشهر بعد
                    </td>
                  </tr>
                ) : (
                  visibleKeywords.map(k => {
                    const d = computeKeywordRankDelta(k);
                    return (
                      <tr key={k.id}>
                        <td className="py-2.5 pr-1 font-bold text-slate-900">{k.keyword}</td>
                        <td className="py-2.5 text-slate-500">{k.clientName}</td>
                        <td className="py-2.5 text-center tabular-nums">{k.rankStart ?? '—'}</td>
                        <td className="py-2.5 text-center tabular-nums font-bold">{k.rankEnd ?? '—'}</td>
                        <td className="py-2.5 text-center">
                          {d.direction === 'up' && (
                            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 font-black tabular-nums">
                              <ArrowUp className="w-3 h-3" />+{d.delta}
                            </span>
                          )}
                          {d.direction === 'down' && (
                            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg bg-rose-50 text-rose-700 font-black tabular-nums">
                              <ArrowDown className="w-3 h-3" />{d.delta}
                            </span>
                          )}
                          {d.direction === 'flat' && (
                            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 font-bold">
                              <Minus className="w-3 h-3" />0
                            </span>
                          )}
                          {d.direction === 'unknown' && <span className="text-slate-400">—</span>}
                        </td>
                        <td className="py-2.5">
                          <button type="button" onClick={() => deleteItem('seo_keywords', k.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer">
                            <Trash2 className="w-3.5 h-3.5" />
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

        {/* Backlinks Tracker */}
        <div className="bg-white border border-slate-200 rounded-3xl p-4 space-y-3">
          <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <Link2 className="w-4 h-4 text-emerald-600" />
            <span>سجل روابط الباك لينك وحالتها</span>
          </h3>
          <form onSubmit={handleSaveBacklink} className="grid grid-cols-2 gap-2">
            {selectedClientId === 'all' && (
              <select
                value={blForm.clientId}
                onChange={e => setBlForm({ ...blForm, clientId: e.target.value })}
                className="col-span-2 px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-bold outline-none"
              >
                {clients.map(c => (
                  <option key={c.id} value={c.id}>{c.company || c.clientName}</option>
                ))}
              </select>
            )}
            <input
              type="text"
              required
              placeholder="اسم الدومين الناشر (مثال: news.com)"
              value={blForm.sourceDomain}
              onChange={e => setBlForm({ ...blForm, sourceDomain: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
            />
            <select
              value={blForm.status}
              onChange={e => setBlForm({ ...blForm, status: e.target.value as SeoBacklinkEntry['status'] })}
              className="px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-bold outline-none"
            >
              <option value="active">فعّال (Active)</option>
              <option value="pending">قيد الانتظار</option>
              <option value="lost">مفقود (Lost)</option>
            </select>
            <input
              type="url"
              placeholder="https://... رابط المقال أو الباك لينك"
              value={blForm.backlinkUrl}
              onChange={e => setBlForm({ ...blForm, backlinkUrl: e.target.value })}
              className="col-span-2 px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
            />
            <input
              type="text"
              placeholder="النص الرابط (Anchor Text)"
              value={blForm.anchorText}
              onChange={e => setBlForm({ ...blForm, anchorText: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
            />
            <button type="submit" className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black inline-flex items-center justify-center gap-1 cursor-pointer">
              <Plus className="w-3.5 h-3.5" />
              <span>حفظ الباك لينك</span>
            </button>
          </form>

          <div className="space-y-2 max-h-[280px] overflow-y-auto pl-1">
            {visibleBacklinks.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">لا توجد روابط باك لينك مسجلة لهذا الشهر</div>
            ) : (
              visibleBacklinks.map(b => {
                const safeHref = sanitizeAgencyUrl(b.backlinkUrl);
                return (
                  <div key={b.id} className="bg-slate-50 border border-slate-200 rounded-2xl p-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 flex items-center gap-1.5">
                        <span className="truncate">{b.sourceDomain}</span>
                        {safeHref && (
                          <a href={safeHref} target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:text-indigo-800 shrink-0">
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {b.clientName} {b.anchorText ? `• «${b.anchorText}»` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <select
                        value={b.status}
                        onChange={e => saveItem('seo_backlinks', { ...b, status: e.target.value })}
                        className={`text-[10px] font-black px-2 py-1 rounded-lg border outline-none cursor-pointer ${
                          b.status === 'active'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : b.status === 'pending'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        <option value="active">فعّال</option>
                        <option value="pending">معلّق</option>
                        <option value="lost">مفقود</option>
                      </select>
                      <button type="button" onClick={() => deleteItem('seo_backlinks', b.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 2. LAUNCH QA CHECKLIST PANEL
// ============================================================================
export const LaunchQaPanel: React.FC<SharedPanelProps & { records: SiteLaunchQaRecord[] }> = ({
  clients,
  selectedClientId,
  records,
  saveItem,
  deleteItem
}) => {
  const defaultCid = selectedClientId !== 'all' ? selectedClientId : clients[0]?.id || '';
  const [form, setForm] = useState({ clientId: defaultCid, siteUrl: '', targetLaunchDate: '', speedScore: '' });
  const visible = records.filter(r => selectedClientId === 'all' || r.clientId === selectedClientId);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cid = form.clientId || defaultCid;
    const c = clients.find(x => x.id === cid);
    if (!cid || !form.siteUrl.trim()) return;
    const ok = await saveItem('launch_qa', {
      clientId: cid,
      clientName: c?.company || c?.clientName || '-',
      siteUrl: form.siteUrl.trim(),
      targetLaunchDate: form.targetLaunchDate || undefined,
      speedScore: form.speedScore ? Number(form.speedScore) : undefined,
      items: DEFAULT_LAUNCH_QA_ITEMS.map(item => ({ ...item }))
    });
    if (ok) setForm({ ...form, siteUrl: '', targetLaunchDate: '', speedScore: '' });
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-3xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        <select
          value={form.clientId}
          onChange={e => setForm({ ...form, clientId: e.target.value })}
          className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold outline-none"
        >
          {clients.map(c => (
            <option key={c.id} value={c.id}>{c.company || c.clientName}</option>
          ))}
        </select>
        <input
          type="url"
          required
          placeholder="https://example.com رابط الموقع"
          value={form.siteUrl}
          onChange={e => setForm({ ...form, siteUrl: e.target.value })}
          className="px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
        />
        <input
          type="date"
          value={form.targetLaunchDate}
          onChange={e => setForm({ ...form, targetLaunchDate: e.target.value })}
          className="px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
        />
        <input
          type="number"
          min={0}
          max={100}
          placeholder="سرعة الموقع (0-100)"
          value={form.speedScore}
          onChange={e => setForm({ ...form, speedScore: e.target.value })}
          className="px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
        />
        <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer">
          <Plus className="w-4 h-4" />
          <span>إنشاء قائمة فحص</span>
        </button>
      </form>

      {visible.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center text-xs text-slate-400">
          لا توجد قوائم فحص تسليم مواقع (Launch QA) حالياً — أضيفي أول موقع بالأعلى.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {visible.map(rec => {
            const prog = computeLaunchQaProgress(rec);
            const safeUrl = sanitizeAgencyUrl(rec.siteUrl);
            return (
              <div key={rec.id} className="bg-white border border-slate-200 rounded-3xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-black text-slate-900 flex items-center gap-2">
                      <Wrench className="w-4 h-4 text-indigo-600" />
                      <span>{rec.clientName}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                      {safeUrl ? (
                        <a href={safeUrl} target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:underline inline-flex items-center gap-1">
                          <span>{rec.siteUrl}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span>{rec.siteUrl}</span>
                      )}
                      {rec.speedScore !== undefined && (
                        <span className={`px-1.5 py-0.5 rounded-md font-bold ${rec.speedScore >= 80 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                          سرعة: {rec.speedScore}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-[11px] font-black px-2.5 py-1 rounded-xl ${prog.readyToLaunch ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-800'}`}>
                      {prog.readyToLaunch ? 'جاهز للتسليم ✓' : `${prog.percent}%`}
                    </span>
                    <button type="button" onClick={() => deleteItem('launch_qa', rec.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div className={`h-full transition-all ${prog.readyToLaunch ? 'bg-emerald-500' : 'bg-indigo-500'}`} style={{ width: `${prog.percent}%` }} />
                </div>
                <div className="space-y-1.5">
                  {rec.items.map(item => (
                    <label key={item.id} className="flex items-center justify-between gap-2 bg-slate-50 hover:bg-slate-100/80 rounded-xl px-3 py-2 text-xs cursor-pointer">
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={item.done}
                          onChange={() => {
                            const nextItems = rec.items.map(x => (x.id === item.id ? { ...x, done: !x.done } : x));
                            saveItem('launch_qa', { ...rec, items: nextItems });
                          }}
                          className="w-4 h-4 accent-emerald-600"
                        />
                        <span className={item.done ? 'line-through text-slate-400' : 'font-bold text-slate-800'}>{item.label}</span>
                      </span>
                      <span className="text-[10px] font-bold text-slate-500 shrink-0">{item.category}</span>
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 3. SSL & BACKUP LOG PANEL (MANAGER / ADMIN)
// ============================================================================
export const SslBackupPanel: React.FC<SharedPanelProps & { records: SiteSslBackupRecord[] }> = ({
  clients,
  selectedClientId,
  records,
  saveItem,
  deleteItem
}) => {
  const defaultCid = selectedClientId !== 'all' ? selectedClientId : clients[0]?.id || '';
  const [form, setForm] = useState({
    clientId: defaultCid,
    domain: '',
    hostingProvider: '',
    sslExpiryDate: '',
    backupFrequency: 'monthly' as SiteSslBackupRecord['backupFrequency'],
    lastBackupDate: new Date().toISOString().slice(0, 10)
  });

  const visible = records.filter(r => selectedClientId === 'all' || r.clientId === selectedClientId);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cid = form.clientId || defaultCid;
    const c = clients.find(x => x.id === cid);
    if (!cid || !form.domain.trim()) return;
    const ok = await saveItem('ssl_backups', {
      clientId: cid,
      clientName: c?.company || c?.clientName || '-',
      domain: form.domain.trim(),
      hostingProvider: form.hostingProvider.trim(),
      sslExpiryDate: form.sslExpiryDate || undefined,
      backupFrequency: form.backupFrequency,
      lastBackupDate: form.lastBackupDate || undefined,
      nextBackupDate: computeNextBackupDate(form.lastBackupDate, form.backupFrequency) || undefined
    });
    if (ok) setForm({ ...form, domain: '', hostingProvider: '', sslExpiryDate: '' });
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-3xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
        <select
          value={form.clientId}
          onChange={e => setForm({ ...form, clientId: e.target.value })}
          className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold outline-none"
        >
          {clients.map(c => (
            <option key={c.id} value={c.id}>{c.company || c.clientName}</option>
          ))}
        </select>
        <input
          type="text"
          required
          placeholder="الدومين (example.com)"
          value={form.domain}
          onChange={e => setForm({ ...form, domain: e.target.value })}
          className="px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
        />
        <input
          type="text"
          placeholder="شركة الاستضافة"
          value={form.hostingProvider}
          onChange={e => setForm({ ...form, hostingProvider: e.target.value })}
          className="px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
        />
        <input
          type="date"
          title="تاريخ انتهاء SSL"
          value={form.sslExpiryDate}
          onChange={e => setForm({ ...form, sslExpiryDate: e.target.value })}
          className="px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
        />
        <select
          value={form.backupFrequency}
          onChange={e => setForm({ ...form, backupFrequency: e.target.value as SiteSslBackupRecord['backupFrequency'] })}
          className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold outline-none"
        >
          <option value="weekly">باك أب أسبوعي</option>
          <option value="biweekly">كل أسبوعين</option>
          <option value="monthly">باك أب شهري</option>
        </select>
        <button type="submit" className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black cursor-pointer inline-flex items-center justify-center gap-1">
          <Plus className="w-4 h-4" />
          <span>تسجيل موقع</span>
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {visible.length === 0 ? (
          <div className="col-span-full bg-white border border-slate-200 rounded-3xl p-10 text-center text-xs text-slate-400">
            لا توجد مواقع مسجلة في متابعة SSL والنسخ الاحتياطي بعد.
          </div>
        ) : (
          visible.map(rec => {
            const st = evaluateSslBackupStatus(rec);
            return (
              <div
                key={rec.id}
                className={`border rounded-3xl p-4 space-y-2.5 bg-white ${
                  st.needsAttention ? 'border-amber-300 ring-1 ring-amber-100' : 'border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                      {st.needsAttention ? (
                        <AlertTriangle className="w-4 h-4 text-amber-500" />
                      ) : (
                        <ShieldCheck className="w-4 h-4 text-emerald-500" />
                      )}
                      <span dir="ltr">{rec.domain}</span>
                    </div>
                    <div className="text-[11px] text-slate-500">{rec.clientName} {rec.hostingProvider ? `• ${rec.hostingProvider}` : ''}</div>
                  </div>
                  <button type="button" onClick={() => deleteItem('ssl_backups', rec.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className={`rounded-xl p-2 ${st.sslStatus === 'expired' ? 'bg-rose-50 text-rose-700' : st.sslStatus === 'warning' ? 'bg-amber-50 text-amber-700' : 'bg-slate-50 text-slate-700'}`}>
                    <div className="opacity-75">شهادة SSL</div>
                    <div className="font-black tabular-nums">{rec.sslExpiryDate || 'غير محدد'}</div>
                    {st.sslDaysLeft !== null && (
                      <div className="font-bold">{st.sslDaysLeft < 0 ? `منتهية منذ ${Math.abs(st.sslDaysLeft)} يوم` : `باقي ${st.sslDaysLeft} يوم`}</div>
                    )}
                  </div>
                  <div className={`rounded-xl p-2 ${st.backupStatus === 'overdue' ? 'bg-rose-50 text-rose-700' : st.backupStatus === 'due_soon' ? 'bg-amber-50 text-amber-700' : 'bg-slate-50 text-slate-700'}`}>
                    <div className="opacity-75">آخر باك أب</div>
                    <div className="font-black tabular-nums">{rec.lastBackupDate || 'لم يتم'}</div>
                    <div className="font-bold">التالي: {rec.nextBackupDate || computeNextBackupDate(rec.lastBackupDate, rec.backupFrequency) || '—'}</div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const today = new Date().toISOString().slice(0, 10);
                    saveItem('ssl_backups', {
                      ...rec,
                      lastBackupDate: today,
                      nextBackupDate: computeNextBackupDate(today, rec.backupFrequency)
                    });
                  }}
                  className="w-full py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>تسجيل أخذ باك أب اليوم</span>
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
