import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RotateCcw,
  Plus,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  DollarSign,
  Lock,
  Settings2
} from 'lucide-react';
import type {
  ClientRenewal,
  ClientRevisionConfig,
  ClientRevisionRequest,
  RevisionRequestCategory,
  RevisionRequestSource,
  RevisionRequestStatus
} from '../../types/crm';
import { apiUrl } from '../../utils/apiConfig';
import { useCRM } from '../../context/CRMContext';
import { summarizeClientRevisions } from '../../utils/swiftAdminOps';

interface RevisionsTrackerPanelProps {
  clientRenewals: ClientRenewal[];
  currency: string;
  fixedClientId?: string;
}

const STATUS_META: Record<RevisionRequestStatus, { label: string; cls: string }> = {
  pending: { label: 'قيد الانتظار', cls: 'bg-amber-100 text-amber-800' },
  in_progress: { label: 'جاري التعديل', cls: 'bg-blue-100 text-blue-800' },
  done: { label: 'تم التنفيذ', cls: 'bg-emerald-100 text-emerald-800' },
  billed: { label: 'طلب مدفوع 💰', cls: 'bg-rose-100 text-rose-800' },
  waived: { label: 'معفى مجاناً', cls: 'bg-slate-100 text-slate-600' }
};

export const RevisionsTrackerPanel: React.FC<RevisionsTrackerPanelProps> = ({
  clientRenewals,
  currency,
  fixedClientId
}) => {
  const { currentUser, isStrictAdmin } = useCRM();
  const [configs, setConfigs] = useState<ClientRevisionConfig[]>([]);
  const [requests, setRequests] = useState<ClientRevisionRequest[]>([]);
  const [month, setMonth] = useState<string>(() => new Date().toISOString().slice(0, 7));
  const [selectedClientId, setSelectedClientId] = useState<string>(fixedClientId || clientRenewals[0]?.id || '');
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Config editor
  const [limitInput, setLimitInput] = useState('3');
  const [extraFeeInput, setExtraFeeInput] = useState('250');

  // New revision request form
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<RevisionRequestCategory>('تصميم');
  const [requestedVia, setRequestedVia] = useState<RevisionRequestSource>('واتساب');
  const [note, setNote] = useState('');

  const activeClientId = fixedClientId || selectedClientId;
  const activeClient = useMemo(
    () => clientRenewals.find(c => c.id === activeClientId) || null,
    [clientRenewals, activeClientId]
  );

  const loadRevisions = useCallback(async () => {
    if (!isStrictAdmin || !currentUser?.id) return;
    setLoading(true);
    try {
      const resp = await fetch(
        apiUrl(`/api/admin/revisions?actorId=${encodeURIComponent(currentUser.id)}`),
        { cache: 'no-store' }
      );
      if (resp.ok) {
        const data = await resp.json();
        setConfigs(Array.isArray(data.configs) ? data.configs : []);
        setRequests(Array.isArray(data.requests) ? data.requests : []);
      }
    } catch {
      setErrorMsg('تعذر تحميل بيانات عداد التعديلات');
    } finally {
      setLoading(false);
    }
  }, [currentUser?.id, isStrictAdmin]);

  useEffect(() => {
    loadRevisions();
  }, [loadRevisions]);

  useEffect(() => {
    if (!activeClientId) return;
    const found = configs.find(c => c.clientId === activeClientId);
    setLimitInput(String(found?.monthlyLimit ?? 3));
    setExtraFeeInput(String(found?.extraRevisionFee ?? 250));
  }, [activeClientId, configs]);

  const activeConfig = useMemo(
    () => configs.find(c => c.clientId === activeClientId) || null,
    [configs, activeClientId]
  );

  const summary = useMemo(
    () =>
      summarizeClientRevisions({
        clientId: activeClientId,
        month,
        config: activeConfig,
        requests,
        defaultCurrency: currency
      }),
    [activeClientId, month, activeConfig, requests, currency]
  );

  const clientMonthRequests = useMemo(
    () =>
      requests.filter(
        r => r.clientId === activeClientId && String(r.month || r.date || '').slice(0, 7) === month
      ),
    [requests, activeClientId, month]
  );

  const overLimitClientsCount = useMemo(() => {
    return clientRenewals.filter(c => {
      const cfg = configs.find(x => x.clientId === c.id);
      const s = summarizeClientRevisions({ clientId: c.id, month, config: cfg, requests, defaultCurrency: currency });
      return s.isOverLimit;
    }).length;
  }, [clientRenewals, configs, requests, month, currency]);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3500);
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser?.id || !activeClientId) return;
    setErrorMsg('');
    const resp = await fetch(apiUrl('/api/admin/revisions'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        actorId: currentUser.id,
        action: 'save_config',
        config: {
          clientId: activeClientId,
          clientName: activeClient?.company || activeClient?.clientName || 'عميل',
          monthlyLimit: Math.max(0, Math.floor(Number(limitInput) || 0)),
          extraRevisionFee: Math.max(0, Number(extraFeeInput) || 0),
          currency
        }
      })
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      setErrorMsg(data?.error || 'تعذر حفظ إعدادات الباقة');
      return;
    }
    setConfigs(data.configs || []);
    flashNotice('تم تحديث حد التعديلات الشهري وسعر التعديل الإضافي ✅');
  };

  const handleAddRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser?.id || !activeClientId || !title.trim()) return;
    setErrorMsg('');
    const isExtraNow = summary.usedCount >= summary.monthlyLimit;
    const resp = await fetch(apiUrl('/api/admin/revisions'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        actorId: currentUser.id,
        action: 'upsert_request',
        request: {
          clientId: activeClientId,
          clientName: activeClient?.company || activeClient?.clientName || 'عميل',
          month,
          date: new Date().toISOString().slice(0, 10),
          title: title.trim(),
          category,
          requestedVia,
          status: isExtraNow && summary.extraRevisionFee > 0 ? 'billed' : 'pending',
          extraFeeAmount: isExtraNow ? summary.extraRevisionFee : 0,
          currency,
          note: note.trim()
        }
      })
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      setErrorMsg(data?.error || 'تعذر تسجيل طلب التعديل');
      return;
    }
    setRequests(data.requests || []);
    setTitle('');
    setNote('');
    flashNotice(
      isExtraNow
        ? 'تم تسجيل التعديل كطلب إضافي خارج الباقة ⚠️'
        : 'تم تسجيل طلب التعديل ضمن الباقة ✅'
    );
  };

  const handleUpdateStatus = async (id: string, status: RevisionRequestStatus) => {
    if (!currentUser?.id) return;
    const resp = await fetch(apiUrl('/api/admin/revisions'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actorId: currentUser.id, action: 'update_status', id, status })
    });
    const data = await resp.json().catch(() => ({}));
    if (resp.ok && data?.ok) {
      setRequests(data.requests || []);
    }
  };

  const handleDelete = async (id: string) => {
    if (!currentUser?.id) return;
    const resp = await fetch(apiUrl('/api/admin/revisions'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actorId: currentUser.id, action: 'delete_request', id })
    });
    const data = await resp.json().catch(() => ({}));
    if (resp.ok && data?.ok) {
      setRequests(data.requests || []);
    }
  };

  if (!isStrictAdmin) {
    return (
      <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center">
        <Lock className="w-8 h-8 text-rose-600 mx-auto mb-2" />
        <h3 className="text-sm font-black text-slate-900">عداد التعديلات للأدمن فقط</h3>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <RotateCcw className="w-4 h-4 text-rose-600" />
            <span>عداد التعديلات وطلبات العميل (Revisions Tracker)</span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-900 text-amber-300 text-[10px] font-black">
              <Lock className="w-3 h-3" />
              للأدمن فقط
            </span>
          </h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            تحديد عدد التعديلات المسموحة شهرياً لكل عميل، وأي تعديل زيادة يظهر فوراً كتنبيه أو كطلب مدفوع لحماية وقت الفريق.
            {overLimitClientsCount > 0 && ` • يوجد (${overLimitClientsCount}) عميل تجاوز الحد هذا الشهر.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {!fixedClientId && (
            <select
              aria-label="اختيار العميل"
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
            aria-label="الشهر"
            value={month}
            onChange={e => setMonth(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold"
          />
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-black">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
          {errorMsg}
        </div>
      )}

      {/* Limit Status Banner */}
      {summary.isOverLimit ? (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-300 text-rose-900 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-black">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
            <span>
              تنبيه: تجاوز العميل حد الباقة ({summary.usedCount} من {summary.monthlyLimit}) — يوجد {summary.extraCount} تعديل إضافي!
            </span>
          </div>
          <span className="px-3 py-1 rounded-xl bg-rose-600 text-white font-mono font-black">
            قيمة إضافية مقترحة: {summary.suggestedExtraFeeTotal.toLocaleString()} {summary.currency}
          </span>
        </div>
      ) : summary.isNearLimit ? (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-black flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>متبقي تعديل واحد فقط ضمن باقة هذا الشهر ({summary.usedCount} / {summary.monthlyLimit}).</span>
        </div>
      ) : null}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
          <div className="text-[11px] font-bold text-slate-500">المستخدم / المسموح</div>
          <div className="text-xl font-black font-mono text-slate-900 mt-1">
            {summary.usedCount} / {summary.monthlyLimit}
          </div>
        </div>
        <div className="bg-emerald-50 rounded-2xl border border-emerald-200 p-3.5">
          <div className="text-[11px] font-bold text-emerald-700">المتبقي في الباقة</div>
          <div className="text-xl font-black font-mono text-emerald-900 mt-1">{summary.remainingCount}</div>
        </div>
        <div className="bg-rose-50 rounded-2xl border border-rose-200 p-3.5">
          <div className="text-[11px] font-bold text-rose-700">تعديلات إضافية</div>
          <div className="text-xl font-black font-mono text-rose-900 mt-1">{summary.extraCount}</div>
        </div>
        <div className="bg-indigo-50 rounded-2xl border border-indigo-200 p-3.5">
          <div className="text-[11px] font-bold text-indigo-700">المستحق الإضافي</div>
          <div className="text-xl font-black font-mono text-indigo-900 mt-1 whitespace-nowrap">
            {summary.suggestedExtraFeeTotal.toLocaleString()} {summary.currency}
          </div>
        </div>
      </div>

      {/* Config + Add Request Forms */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <form onSubmit={handleSaveConfig} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 text-xs">
          <h3 className="font-black text-slate-900 flex items-center gap-1.5">
            <Settings2 className="w-4 h-4 text-slate-600" />
            إعداد باقة التعديلات للعميل
          </h3>
          <label className="space-y-1 block">
            <span className="text-[11px] font-bold text-slate-600 block">عدد التعديلات المجانية شهرياً</span>
            <input
              type="number"
              min={0}
              max={100}
              value={limitInput}
              onChange={e => setLimitInput(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold"
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-[11px] font-bold text-slate-600 block">رسوم التعديل الإضافي ({currency})</span>
            <input
              type="number"
              min={0}
              value={extraFeeInput}
              onChange={e => setExtraFeeInput(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold"
            />
          </label>
          <button
            type="submit"
            className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black cursor-pointer"
          >
            حفظ إعداد الباقة
          </button>
        </form>

        <form onSubmit={handleAddRequest} className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-4 space-y-3 text-xs">
          <h3 className="font-black text-slate-900 flex items-center gap-1.5">
            <Plus className="w-4 h-4 text-indigo-600" />
            تسجيل طلب تعديل جديد للعميل
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 block sm:col-span-2">
              <span className="text-[11px] font-bold text-slate-600 block">عنوان / وصف التعديل</span>
              <input
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="مثال: تغيير لون الخلفية لبوست العرض"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
                required
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-[11px] font-bold text-slate-600 block">النوع</span>
              <select
                value={category}
                onChange={e => setCategory(e.target.value as RevisionRequestCategory)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold"
              >
                <option value="تصميم">تصميم</option>
                <option value="محتوى">محتوى</option>
                <option value="فيديو">فيديو</option>
                <option value="موقع">موقع</option>
                <option value="إعلان">إعلان</option>
                <option value="أخرى">أخرى</option>
              </select>
            </label>
            <label className="space-y-1 block">
              <span className="text-[11px] font-bold text-slate-600 block">مصدر الطلب</span>
              <select
                value={requestedVia}
                onChange={e => setRequestedVia(e.target.value as RevisionRequestSource)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold"
              >
                <option value="واتساب">واتساب</option>
                <option value="بوابة العميل">بوابة العميل</option>
                <option value="مكالمة">مكالمة</option>
                <option value="إيميل">إيميل</option>
              </select>
            </label>
            <label className="space-y-1 block sm:col-span-2">
              <span className="text-[11px] font-bold text-slate-600 block">ملاحظات (اختياري)</span>
              <input
                type="text"
                value={note}
                onChange={e => setNote(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
              />
            </label>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className={`px-4 py-2 rounded-xl font-black text-white cursor-pointer ${
                summary.usedCount >= summary.monthlyLimit
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : 'bg-indigo-600 hover:bg-indigo-700'
              }`}
            >
              {summary.usedCount >= summary.monthlyLimit
                ? `تسجيل كتعديل إضافي (${summary.extraRevisionFee} ${summary.currency})`
                : 'تسجيل التعديل ضمن الباقة'}
            </button>
          </div>
        </form>
      </div>

      {/* Requests List */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">جاري التحميل...</div>
        ) : clientMonthRequests.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">لا توجد طلبات تعديل مسجلة لهذا العميل في شهر {month}.</div>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {clientMonthRequests.map((req, idx) => {
              const meta = STATUS_META[req.status] || STATUS_META.pending;
              const isOverSlot = idx >= summary.monthlyLimit && req.status !== 'waived';
              return (
                <div key={req.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-black text-slate-900">{req.title}</span>
                      <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${meta.cls}`}>{meta.label}</span>
                      <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 text-[10px] font-bold">{req.category}</span>
                      <span className="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 text-[10px] font-bold">{req.requestedVia}</span>
                      {isOverSlot && (
                        <span className="px-2 py-0.5 rounded-lg bg-rose-600 text-white text-[10px] font-black">فوق الحد</span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      <span className="font-mono">{req.date}</span>
                      {req.note ? ` • ${req.note}` : ''}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {req.status !== 'done' && (
                      <button
                        type="button"
                        onClick={() => handleUpdateStatus(req.id, 'done')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        تم
                      </button>
                    )}
                    {req.status !== 'billed' && (
                      <button
                        type="button"
                        onClick={() => handleUpdateStatus(req.id, 'billed')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold cursor-pointer"
                      >
                        <DollarSign className="w-3.5 h-3.5" />
                        مدفوع
                      </button>
                    )}
                    {req.status !== 'waived' && (
                      <button
                        type="button"
                        onClick={() => handleUpdateStatus(req.id, 'waived')}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                      >
                        إعفاء
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDelete(req.id)}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                      aria-label="حذف طلب التعديل"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
