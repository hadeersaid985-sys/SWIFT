import React, { useMemo, useState } from 'react';
import {
  Flame,
  MessageCircle,
  CheckCircle2,
  ClipboardCheck,
  Plus,
  Trash2,
  PauseCircle
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { useOperations } from '../../context/OperationsContext';
import { buildWhatsAppUrl, findStaleLeads } from '../../utils/operationsSuiteLogic';

export const SalesAlertsAndOffboardingPanel: React.FC<{
  subView: 'stale_leads' | 'offboarding';
}> = ({ subView }) => {
  const { leads, updateLead, clientRenewals } = useCRM();
  const {
    offboardingRecords,
    startClientOffboarding,
    toggleOffboardingItem,
    addCustomOffboardingItem,
    closeOpenTasksForClient,
    completeOffboardingAndSuspend,
    deleteOffboardingRecord
  } = useOperations();

  const todayStr = new Date().toISOString().slice(0, 10);
  const [daysThreshold, setDaysThreshold] = useState(3);
  const [selectedClientId, setSelectedClientId] = useState(clientRenewals[0]?.id || '');
  const [customItemText, setCustomItemText] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState('');

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 5000);
  };

  const staleLeads = useMemo(
    () => findStaleLeads(leads, daysThreshold, todayStr),
    [leads, daysThreshold, todayStr]
  );

  if (subView === 'stale_leads') {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-2xs">
        {notice && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-extrabold text-slate-900 text-sm">
            <Flame className="w-4 h-4 text-orange-600" />
            <span>تنبيه الصفقات والليدز الراكدة في السيلز ({staleLeads.length})</span>
          </div>
          <div className="flex items-center gap-2 text-xs font-bold text-slate-600">
            <span>بدون متابعة منذ:</span>
            <select
              value={daysThreshold}
              onChange={e => setDaysThreshold(Number(e.target.value) || 3)}
              className="rounded-xl border border-slate-300 px-3 py-1.5 bg-white font-bold"
            >
              <option value={2}>يومان أو أكثر</option>
              <option value={3}>3 أيام أو أكثر</option>
              <option value={5}>5 أيام أو أكثر</option>
              <option value={7}>أسبوع أو أكثر</option>
              <option value={14}>أسبوعان أو أكثر</option>
            </select>
          </div>
        </div>

        {staleLeads.length === 0 ? (
          <div className="p-8 text-center rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
            ممتاز! لا توجد صفقات راكدة حالياً بدون متابعة لأكثر من {daysThreshold} أيام.
          </div>
        ) : (
          <div className="space-y-3">
            {staleLeads.map(({ lead, daysIdle, lastTouchDate, whatsAppMessage }) => (
              <div
                key={lead.id}
                className="p-4 rounded-xl border border-orange-200 bg-orange-50/40 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-slate-900">{lead.name}</span>
                    {lead.company && <span className="text-slate-600">— {lead.company}</span>}
                    <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 text-[10px] font-bold">
                      متوقف منذ {daysIdle} يوم
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-bold">
                      {lead.status}
                    </span>
                  </div>
                  <div className="text-slate-500">
                    آخر متابعة: <span className="font-mono">{lastTouchDate}</span> • القيمة المتوقعة: <strong>{(lead.estimatedValue || 0).toLocaleString()} {lead.currency || 'ج.م'}</strong>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <a
                    href={buildWhatsAppUrl(lead.phone, whatsAppMessage)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>رسالة واتساب جاهزة</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      updateLead(lead.id, { lastContactedAt: todayStr, updatedAt: new Date().toISOString() });
                      flash(`تم تحديث تاريخ متابعة "${lead.name}" إلى اليوم.`);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                  >
                    تم التواصل اليوم
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  const activeClients = clientRenewals.filter(c => c.status !== 'cancelled');

  return (
    <div className="space-y-5">
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 font-extrabold text-slate-900 text-sm">
            <ClipboardCheck className="w-4 h-4 text-slate-700" />
            <span>بدء قائمة تسليم وإغلاق عميل (Offboarding Checklist)</span>
          </div>
          <p className="text-xs text-slate-500">
            تضمن لكِ تصفية الحساب المتبقي، سحب الصلاحيات، تسليم الملفات، وإغلاق المهام المفتوحة قبل إيقاف العقد.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <select
            value={selectedClientId || activeClients[0]?.id || ''}
            onChange={e => setSelectedClientId(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold bg-white"
          >
            {activeClients.map(c => (
              <option key={c.id} value={c.id}>
                {c.clientName}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              const targetId = selectedClientId || activeClients[0]?.id;
              if (!targetId) return;
              const rec = startClientOffboarding(targetId);
              if (rec) flash(`تم فتح قائمة تسليم وإغلاق العميل "${rec.clientName}".`);
            }}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>بدء الإغلاق</span>
          </button>
        </div>
      </div>

      {offboardingRecords.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs font-bold text-slate-400">
          لا توجد قوائم تسليم وإغلاق مفتوحة حالياً.
        </div>
      ) : (
        <div className="space-y-4">
          {offboardingRecords.map(rec => {
            const doneCount = rec.items.filter(i => i.completed).length;
            const totalCount = rec.items.length;
            const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
            return (
              <div key={rec.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-slate-900 text-sm">{rec.clientName}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          rec.status === 'completed'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {rec.status === 'completed' ? 'مغلق ومكتمل' : `${doneCount}/${totalCount} مكتمل (${pct}%)`}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      متبقي مالي وقت البدء: <strong>{rec.remainingBalanceSnapshot.toLocaleString()}</strong> • مهام مفتوحة وقت البدء: <strong>{rec.openTasksSnapshot}</strong>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {rec.status !== 'completed' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            const closed = closeOpenTasksForClient(rec.clientId, rec.id);
                            flash(`تم إغلاق ${closed} مهمة مفتوحة للعميل "${rec.clientName}".`);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-xs font-bold cursor-pointer"
                        >
                          إغلاق المهام المفتوحة تلقائياً
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            completeOffboardingAndSuspend(rec.id);
                            flash(`تم إتمام قائمة الإغلاق وإيقاف عقد "${rec.clientName}" بنجاح.`);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <PauseCircle className="w-3.5 h-3.5" />
                          <span>إنهاء وإيقاف العقد</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => deleteOffboardingRecord(rec.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div className="h-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
                </div>

                <div className="space-y-2">
                  {rec.items.map(item => (
                    <label
                      key={item.id}
                      className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer text-xs"
                    >
                      <input
                        type="checkbox"
                        checked={item.completed}
                        onChange={() => toggleOffboardingItem(rec.id, item.id)}
                        className="rounded border-slate-300"
                      />
                      <span className={item.completed ? 'line-through text-slate-400 font-medium' : 'text-slate-800 font-semibold'}>
                        {item.label}
                      </span>
                    </label>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <input
                    placeholder="إضافة خطوة مخصصة للقائمة..."
                    value={customItemText[rec.id] || ''}
                    onChange={e => setCustomItemText(prev => ({ ...prev, [rec.id]: e.target.value }))}
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = customItemText[rec.id] || '';
                      if (!val.trim()) return;
                      addCustomOffboardingItem(rec.id, val);
                      setCustomItemText(prev => ({ ...prev, [rec.id]: '' }));
                    }}
                    className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    إضافة
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
