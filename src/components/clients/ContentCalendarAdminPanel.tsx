import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  Plus,
  Trash2,
  Edit3,
  ExternalLink,
  Copy,
  Check,
  CheckCircle2,
  AlertCircle,
  Clock,
  Lock,
  MessageCircle
} from 'lucide-react';
import type {
  ClientContentCalendarItem,
  ClientRenewal,
  ContentCalendarItemType,
  ContentCalendarStatus
} from '../../types/crm';
import { apiUrl } from '../../utils/apiConfig';
import { useCRM } from '../../context/CRMContext';
import { buildContentCalendarSummary, sanitizeSafeExternalUrl } from '../../utils/swiftAdminOps';
import { generatePortalShareToken } from '../../utils/crmPowerFeatures';

interface ContentCalendarAdminPanelProps {
  clientRenewals: ClientRenewal[];
  fixedClientId?: string;
  onEnsurePortalToken?: (client: ClientRenewal) => string;
}

const TYPE_META: Record<ContentCalendarItemType, string> = {
  post: 'بوست',
  reel: 'ريلز / فيديو',
  article: 'مقال SEO',
  story: 'ستوري',
  ad: 'إعلان ممول',
  design: 'تصميم'
};

const STATUS_META: Record<ContentCalendarStatus, { label: string; cls: string }> = {
  draft: { label: 'مسودة (لا تظهر للعميل)', cls: 'bg-slate-100 text-slate-600' },
  awaiting_approval: { label: 'بانتظار موافقة العميل', cls: 'bg-amber-100 text-amber-800' },
  approved: { label: 'موافق عليه ✓', cls: 'bg-emerald-100 text-emerald-800' },
  revision_requested: { label: 'طلب تعديل ✏️', cls: 'bg-rose-100 text-rose-800' },
  published: { label: 'تم النشر', cls: 'bg-indigo-100 text-indigo-800' }
};

export const ContentCalendarAdminPanel: React.FC<ContentCalendarAdminPanelProps> = ({
  clientRenewals,
  fixedClientId,
  onEnsurePortalToken
}) => {
  const { currentUser, isStrictAdmin, updateClientRenewal } = useCRM();
  const [items, setItems] = useState<ClientContentCalendarItem[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<string>(fixedClientId || clientRenewals[0]?.id || '');
  const [month, setMonth] = useState<string>(() => new Date().toISOString().slice(0, 7));
  const [loading, setLoading] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [notice, setNotice] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [form, setForm] = useState<{
    publishDate: string;
    contentType: ContentCalendarItemType;
    platform: string;
    title: string;
    captionOrBrief: string;
    mediaUrl: string;
    status: ContentCalendarStatus;
  }>({
    publishDate: new Date().toISOString().slice(0, 10),
    contentType: 'post',
    platform: 'Instagram',
    title: '',
    captionOrBrief: '',
    mediaUrl: '',
    status: 'awaiting_approval'
  });

  const activeClientId = fixedClientId || selectedClientId;
  const activeClient = useMemo(
    () => clientRenewals.find(c => c.id === activeClientId) || null,
    [clientRenewals, activeClientId]
  );

  const loadItems = useCallback(async () => {
    if (!isStrictAdmin || !currentUser?.id) return;
    setLoading(true);
    try {
      const resp = await fetch(
        apiUrl(`/api/admin/content-calendar?actorId=${encodeURIComponent(currentUser.id)}`),
        { cache: 'no-store' }
      );
      if (resp.ok) {
        const data = await resp.json();
        setItems(Array.isArray(data.items) ? data.items : []);
      }
    } catch {} finally {
      setLoading(false);
    }
  }, [currentUser?.id, isStrictAdmin]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  const filtered = useMemo(
    () =>
      items
        .filter(i => i.clientId === activeClientId && String(i.month || i.publishDate).slice(0, 7) === month)
        .sort((a, b) => a.publishDate.localeCompare(b.publishDate)),
    [items, activeClientId, month]
  );

  const summary = useMemo(() => buildContentCalendarSummary(filtered), [filtered]);

  const getOrCreatePortalUrl = (): string => {
    if (!activeClient) return '';
    if (onEnsurePortalToken) {
      const token = onEnsurePortalToken(activeClient);
      return `${window.location.origin}/?portal=${token}`;
    }
    let token = activeClient.portalShareToken;
    if (!token) {
      token = generatePortalShareToken();
      updateClientRenewal(activeClient.id, { portalShareToken: token, portalEnabled: true });
    }
    return `${window.location.origin}/?portal=${token}`;
  };

  const handleCopyPortalLink = () => {
    const url = getOrCreatePortalUrl();
    if (!url) return;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleSendWhatsApp = () => {
    if (!activeClient) return;
    const url = getOrCreatePortalUrl();
    const digits = String(activeClient.whatsappNumber || activeClient.phone || '').replace(/[^\d]/g, '');
    const msg = `أهلاً بحضرتك أ/ ${activeClient.clientName}،\nتم تجهيز تقويم محتوى شهر ${month} لـ ${activeClient.company || activeClient.clientName}.\nيمكنك مراجعة البوستات والمقالات والموافقة بضغطة واحدة أو كتابة أي ملاحظة تعديل من الرابط التالي:\n${url}`;
    const waHref = digits ? `https://wa.me/${digits}?text=${encodeURIComponent(msg)}` : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    const link = document.createElement('a');
    link.href = waHref;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.click();
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser?.id || !activeClientId || !form.title.trim()) return;
    const resp = await fetch(apiUrl('/api/admin/content-calendar'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        actorId: currentUser.id,
        action: 'upsert',
        item: {
          ...(editingId ? { id: editingId } : {}),
          clientId: activeClientId,
          clientName: activeClient?.company || activeClient?.clientName || 'عميل',
          month: form.publishDate.slice(0, 7),
          publishDate: form.publishDate,
          contentType: form.contentType,
          platform: form.platform.trim(),
          title: form.title.trim(),
          captionOrBrief: form.captionOrBrief.trim(),
          mediaUrl: form.mediaUrl.trim(),
          status: form.status
        }
      })
    });
    const data = await resp.json().catch(() => ({}));
    if (resp.ok && data?.ok) {
      setItems(data.items || []);
      setShowForm(false);
      setEditingId(null);
      setForm({
        publishDate: `${month}-15`,
        contentType: 'post',
        platform: 'Instagram',
        title: '',
        captionOrBrief: '',
        mediaUrl: '',
        status: 'awaiting_approval'
      });
      setNotice('تم حفظ العنصر في تقويم المحتوى ✅');
      setTimeout(() => setNotice(''), 3000);
    }
  };

  const handleDelete = async (id: string) => {
    if (!currentUser?.id) return;
    const resp = await fetch(apiUrl('/api/admin/content-calendar'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actorId: currentUser.id, action: 'delete', id })
    });
    const data = await resp.json().catch(() => ({}));
    if (resp.ok && data?.ok) {
      setItems(data.items || []);
    }
  };

  if (!isStrictAdmin) {
    return (
      <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center">
        <Lock className="w-8 h-8 text-rose-600 mx-auto mb-2" />
        <h3 className="text-sm font-black text-slate-900">إدارة تقويم المحتوى للأدمن فقط</h3>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
        <div>
          <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-indigo-600" />
            <span>تقويم المحتوى وموافقة العميل بضغطة واحدة</span>
          </h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            جهّز بوستات ومقالات الشهر للعميل، وأرسل رابط بوابته ليوافق أو يكتب ملاحظة تعديل تُسجَّل تلقائياً في عداد التعديلات.
          </p>
        </div>

        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {!fixedClientId && (
              <select
                aria-label="اختيار العميل للتقويم"
                value={selectedClientId}
                onChange={e => setSelectedClientId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold"
              >
                {clientRenewals.map(c => (
                  <option key={c.id} value={c.id}>{c.company || c.clientName}</option>
                ))}
              </select>
            )}
            <input
              type="month"
              aria-label="شهر التقويم"
              value={month}
              onChange={e => setMonth(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyPortalLink}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold cursor-pointer whitespace-nowrap"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedLink ? 'تم النسخ' : 'رابط البوابة'}</span>
            </button>
            <button
              type="button"
              onClick={handleSendWhatsApp}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>واتساب</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setForm(f => ({ ...f, publishDate: `${month}-15`, title: '', captionOrBrief: '', mediaUrl: '', status: 'awaiting_approval' }));
                setShowForm(v => !v);
              }}
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة محتوى</span>
            </button>
          </div>
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-black">
          {notice}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-white rounded-2xl border border-slate-200 p-3">
          <div className="text-slate-500 font-bold">إجمالي محتوى الشهر</div>
          <div className="text-xl font-black font-mono mt-0.5">{summary.total}</div>
        </div>
        <div className="bg-amber-50 rounded-2xl border border-amber-200 p-3">
          <div className="text-amber-800 font-bold flex items-center gap-1"><Clock className="w-3.5 h-3.5" />بانتظار الموافقة</div>
          <div className="text-xl font-black font-mono text-amber-900 mt-0.5">{summary.awaitingApproval}</div>
        </div>
        <div className="bg-emerald-50 rounded-2xl border border-emerald-200 p-3">
          <div className="text-emerald-700 font-bold flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" />وافق عليه العميل</div>
          <div className="text-xl font-black font-mono text-emerald-900 mt-0.5">{summary.approved}</div>
        </div>
        <div className="bg-rose-50 rounded-2xl border border-rose-200 p-3">
          <div className="text-rose-700 font-bold flex items-center gap-1"><AlertCircle className="w-3.5 h-3.5" />طلب تعديل</div>
          <div className="text-xl font-black font-mono text-rose-900 mt-0.5">{summary.revisionRequested}</div>
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleSave} className="bg-white p-4 rounded-2xl border border-indigo-200 shadow-xs space-y-3 text-xs">
          <h3 className="font-black text-slate-900">{editingId ? 'تعديل محتوى' : 'إضافة بوست / مقال / ريلز جديد للتقويم'}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <label className="space-y-1 block">
              <span className="text-[11px] font-bold text-slate-600 block">تاريخ النشر</span>
              <input
                type="date"
                value={form.publishDate}
                onChange={e => setForm(f => ({ ...f, publishDate: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono"
                required
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-[11px] font-bold text-slate-600 block">النوع</span>
              <select
                value={form.contentType}
                onChange={e => setForm(f => ({ ...f, contentType: e.target.value as ContentCalendarItemType }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold"
              >
                {Object.entries(TYPE_META).map(([k, label]) => (
                  <option key={k} value={k}>{label}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1 block">
              <span className="text-[11px] font-bold text-slate-600 block">المنصة</span>
              <input
                type="text"
                value={form.platform}
                onChange={e => setForm(f => ({ ...f, platform: e.target.value }))}
                placeholder="Instagram / TikTok / SEO"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
                required
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-[11px] font-bold text-slate-600 block">الحالة</span>
              <select
                value={form.status}
                onChange={e => setForm(f => ({ ...f, status: e.target.value as ContentCalendarStatus }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold"
              >
                {Object.entries(STATUS_META).map(([k, m]) => (
                  <option key={k} value={k}>{m.label}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1 block sm:col-span-2">
              <span className="text-[11px] font-bold text-slate-600 block">عنوان المحتوى</span>
              <input
                type="text"
                value={form.title}
                onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                placeholder="مثال: بوست عرض نهاية العام"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
                required
              />
            </label>
            <label className="space-y-1 block sm:col-span-2">
              <span className="text-[11px] font-bold text-slate-600 block">رابط التصميم / الملف (Drive / Canva / رابط صورة)</span>
              <input
                type="url"
                value={form.mediaUrl}
                onChange={e => setForm(f => ({ ...f, mediaUrl: e.target.value }))}
                placeholder="https://..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono"
                dir="ltr"
              />
            </label>
            <label className="space-y-1 block sm:col-span-4">
              <span className="text-[11px] font-bold text-slate-600 block">النص (Caption) أو ملخص المقال</span>
              <textarea
                rows={3}
                value={form.captionOrBrief}
                onChange={e => setForm(f => ({ ...f, captionOrBrief: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
                placeholder="اكتب نص البوست أو ملخص المقال كما سيظهر للعميل..."
              />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => { setShowForm(false); setEditingId(null); }}
              className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black cursor-pointer"
            >
              حفظ في التقويم
            </button>
          </div>
        </form>
      )}

      {/* Calendar Cards */}
      {loading ? (
        <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-xs text-slate-500">جاري تحميل تقويم المحتوى...</div>
      ) : filtered.length === 0 ? (
        <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-xs text-slate-400">
          لا توجد بوستات أو مقالات لهذا العميل في شهر {month}.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filtered.map(item => {
            const st = STATUS_META[item.status] || STATUS_META.awaiting_approval;
            const safeUrl = sanitizeSafeExternalUrl(item.mediaUrl);
            return (
              <div key={item.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5 text-xs shadow-2xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[11px] font-bold text-slate-500">{item.publishDate}</span>
                      <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-[10px] font-bold">
                        {TYPE_META[item.contentType] || item.contentType} • {item.platform}
                      </span>
                      <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${st.cls}`}>{st.label}</span>
                    </div>
                    <h4 className="text-sm font-black text-slate-900">{item.title}</h4>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(item.id);
                        setForm({
                          publishDate: item.publishDate,
                          contentType: item.contentType,
                          platform: item.platform,
                          title: item.title,
                          captionOrBrief: item.captionOrBrief,
                          mediaUrl: item.mediaUrl || '',
                          status: item.status
                        });
                        setShowForm(true);
                      }}
                      className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                      aria-label="تعديل"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                      aria-label="حذف"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {item.captionOrBrief && (
                  <p className="text-[11px] text-slate-600 leading-relaxed whitespace-pre-line line-clamp-4">
                    {item.captionOrBrief}
                  </p>
                )}

                {safeUrl && (
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>معاينة التصميم / الملف</span>
                  </a>
                )}

                {item.clientNote && (
                  <div
                    className={`p-2.5 rounded-xl border text-[11px] ${
                      item.status === 'revision_requested'
                        ? 'bg-rose-50 border-rose-200 text-rose-900'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    }`}
                  >
                    <strong className="block mb-0.5">رد العميل:</strong>
                    <span>{item.clientNote}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
