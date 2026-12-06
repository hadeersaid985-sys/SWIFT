import React, { useMemo, useState } from 'react';
import {
  X,
  Phone,
  MessageCircle,
  DollarSign,
  Calendar,
  CheckSquare,
  FileText,
  Sparkles,
  Clock,
  Plus,
  Building,
  History,
  Send,
  Snowflake,
  AlertTriangle,
  RefreshCw
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { ClientRenewal, Lead } from '../../types/crm';
import {
  TimelineEventKind,
  buildClientActivityTimeline,
  evaluateLeadStaleness,
  toLocalDateKey
} from '../../utils/crmPowerFeatures';
import { buildLeadWhatsAppUrl } from '../../utils/leadFollowUpAlarm';

interface ClientActivityTimelineModalProps {
  lead?: Lead | null;
  client?: ClientRenewal | null;
  onClose: () => void;
}

const FILTER_OPTIONS: Array<{ key: 'all' | TimelineEventKind; label: string }> = [
  { key: 'all', label: 'الكل' },
  { key: 'call', label: 'مكالمات' },
  { key: 'whatsapp', label: 'واتساب' },
  { key: 'price', label: 'تغييرات السعر' },
  { key: 'meeting', label: 'اجتماعات' },
  { key: 'task', label: 'تاسكات ومخرجات' },
  { key: 'renewal', label: 'عقود وتجديدات' },
  { key: 'note', label: 'ملاحظات' }
];

export const ClientActivityTimelineModal: React.FC<ClientActivityTimelineModalProps> = ({
  lead: propLead,
  client: propClient,
  onClose
}) => {
  const {
    leads,
    clientRenewals,
    calls: callLogs,
    meetings,
    tasks,
    currentUser,
    isManager,
    updateLead,
    addClientNote
  } = useCRM();

  // Always resolve fresh live records & cross-link Lead <-> ClientRenewal automatically
  const resolvedLead = useMemo(() => {
    if (propLead) {
      return leads.find(l => l.id === propLead.id) || propLead;
    }
    if (propClient?.leadSourceId) {
      return leads.find(l => l.id === propClient.leadSourceId) || null;
    }
    if (propClient) {
      return (
        leads.find(
          l =>
            l.convertedClientId === propClient.id ||
            (propClient.company && l.company.trim().toLowerCase() === propClient.company.trim().toLowerCase())
        ) || null
      );
    }
    return null;
  }, [propLead, propClient, leads]);

  const resolvedClient = useMemo(() => {
    if (propClient) {
      return clientRenewals.find(c => c.id === propClient.id) || propClient;
    }
    if (resolvedLead?.convertedClientId) {
      return clientRenewals.find(c => c.id === resolvedLead.convertedClientId) || null;
    }
    if (resolvedLead) {
      return (
        clientRenewals.find(
          c =>
            c.leadSourceId === resolvedLead.id ||
            (resolvedLead.company && c.company.trim().toLowerCase() === resolvedLead.company.trim().toLowerCase())
        ) || null
      );
    }
    return null;
  }, [propClient, resolvedLead, clientRenewals]);

  const [filterKind, setFilterKind] = useState<'all' | TimelineEventKind>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [entryType, setEntryType] = useState<'مكالمة هاتفية' | 'محادثة واتساب' | 'تغيير سعر / عرض' | 'ملاحظة متابعة'>('مكالمة هاتفية');
  const [entrySummary, setEntrySummary] = useState('');
  const [entryPrice, setEntryPrice] = useState<string>('');
  const [entryNextFollowUp, setEntryNextFollowUp] = useState<string>('');
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);

  const timelineEvents = useMemo(
    () =>
      buildClientActivityTimeline({
        lead: resolvedLead,
        client: resolvedClient,
        callLogs,
        meetings,
        tasks,
        includePrivateTasks: isManager
      }),
    [resolvedLead, resolvedClient, callLogs, meetings, tasks, isManager]
  );

  const filteredEvents = useMemo(() => {
    if (filterKind === 'all') return timelineEvents;
    return timelineEvents.filter(e => e.kind === filterKind);
  }, [timelineEvents, filterKind]);

  const staleness = useMemo(() => {
    if (!resolvedLead) return null;
    return evaluateLeadStaleness(resolvedLead, callLogs);
  }, [resolvedLead, callLogs]);

  const displayName = resolvedClient?.clientName || resolvedLead?.name || 'عميل';
  const displayCompany = resolvedClient?.company || resolvedLead?.company || '';
  const displayPhone = resolvedClient?.phone || resolvedLead?.phone || '';
  const displayCurrency = resolvedClient?.currency || resolvedLead?.currency || 'ج.م';
  const waUrl = buildLeadWhatsAppUrl(displayPhone, displayName);

  const handleAddTimelineEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!entrySummary.trim()) return;
    const todayStr = toLocalDateKey(new Date());
    const numericPrice = entryPrice.trim() ? Number(entryPrice) : undefined;

    if (resolvedLead) {
      const newNegEntry = {
        id: `neg-${Date.now()}`,
        date: todayStr,
        type: entryType,
        summary: entrySummary.trim(),
        offeredPrice: entryType === 'تغيير سعر / عرض' && numericPrice ? numericPrice : undefined,
        finalPrice: entryType === 'تغيير سعر / عرض' && numericPrice ? numericPrice : undefined,
        currency: displayCurrency,
        outcome: entryType === 'تغيير سعر / عرض' ? 'تحديث السعر' : 'تم التوثيق',
        authorName: currentUser?.name || 'الفريق',
        authorId: currentUser?.id,
        createdAt: new Date().toISOString()
      };

      const leadPatch: Partial<Lead> = {
        negotiationEntries: [newNegEntry, ...(resolvedLead.negotiationEntries || [])],
        lastContactedAt: todayStr,
        updatedAt: new Date().toISOString()
      };
      if (entryType === 'تغيير سعر / عرض' && numericPrice && numericPrice > 0) {
        leadPatch.finalPrice = numericPrice;
      }
      if (entryNextFollowUp) {
        leadPatch.followUpDate = entryNextFollowUp;
      }
      updateLead(resolvedLead.id, leadPatch);
    }

    if (resolvedClient) {
      const priceSuffix = numericPrice ? ` (السعر: ${numericPrice.toLocaleString()} ${displayCurrency})` : '';
      addClientNote(resolvedClient.id, `[${entryType}] ${entrySummary.trim()}${priceSuffix}`);
    }

    setEntrySummary('');
    setEntryPrice('');
    setEntryNextFollowUp('');
    setShowAddForm(false);
    setSavedFeedback('تم توثيق الحدث في السجل الزمني للعميل بنجاح ✓');
    setTimeout(() => setSavedFeedback(null), 3000);
  };

  const getKindVisual = (kind: TimelineEventKind) => {
    switch (kind) {
      case 'call':
        return { icon: Phone, bg: 'bg-blue-100 text-blue-700 border-blue-200', dot: 'bg-blue-600' };
      case 'whatsapp':
        return { icon: MessageCircle, bg: 'bg-emerald-100 text-emerald-700 border-emerald-200', dot: 'bg-emerald-600' };
      case 'price':
        return { icon: DollarSign, bg: 'bg-amber-100 text-amber-800 border-amber-200', dot: 'bg-amber-500' };
      case 'meeting':
        return { icon: Calendar, bg: 'bg-indigo-100 text-indigo-700 border-indigo-200', dot: 'bg-indigo-600' };
      case 'task':
        return { icon: CheckSquare, bg: 'bg-purple-100 text-purple-700 border-purple-200', dot: 'bg-purple-600' };
      case 'renewal':
        return { icon: RefreshCw, bg: 'bg-teal-100 text-teal-700 border-teal-200', dot: 'bg-teal-600' };
      case 'milestone':
        return { icon: Sparkles, bg: 'bg-rose-100 text-rose-700 border-rose-200', dot: 'bg-rose-600' };
      default:
        return { icon: FileText, bg: 'bg-slate-100 text-slate-700 border-slate-200', dot: 'bg-slate-500' };
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="السجل الزمني الكامل للعميل"
      data-testid="client-activity-timeline-modal"
      className="fixed inset-0 z-[9990] flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-xs"
      dir="rtl"
    >
      <div className="bg-white rounded-3xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200">
        {/* Header */}
        <div className="bg-gradient-to-l from-slate-900 via-indigo-950 to-purple-950 text-white p-5 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
                <History className="w-6 h-6 text-indigo-200" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white/15 text-indigo-100">
                    السجل الزمني الموحد للعميل
                  </span>
                  {resolvedLead && resolvedClient && (
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/25 text-emerald-200 border border-emerald-400/30">
                      مرتبط: سيلز + أكونت مانجر ✓
                    </span>
                  )}
                  {staleness?.isStale && (
                    <span
                      className={`text-[11px] font-black px-2.5 py-0.5 rounded-full flex items-center gap-1 ${
                        staleness.level === 'critical'
                          ? 'bg-rose-500 text-white'
                          : 'bg-amber-400 text-slate-950'
                      }`}
                    >
                      {staleness.level === 'critical' ? <Snowflake className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
                      {staleness.shortLabel}
                    </span>
                  )}
                </div>
                <h2 className="text-lg sm:text-xl font-black mt-1 truncate">{displayName}</h2>
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300 mt-1">
                  {displayCompany && (
                    <span className="flex items-center gap-1">
                      <Building className="w-3.5 h-3.5 text-indigo-300" />
                      {displayCompany}
                    </span>
                  )}
                  {displayPhone && (
                    <span className="font-mono" dir="ltr">
                      {displayPhone}
                    </span>
                  )}
                  <span className="text-indigo-200 font-bold">
                    {timelineEvents.length} حدث موثّق
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer shrink-0"
              aria-label="إغلاق السجل الزمني"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Quick Action Strip */}
          <div className="flex flex-wrap items-center gap-2 mt-4 pt-3 border-t border-white/10">
            <button
              type="button"
              onClick={() => setShowAddForm(prev => !prev)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white text-slate-900 hover:bg-indigo-50 text-xs font-black transition-colors cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showAddForm ? 'إخفاء نموذج التوثيق' : 'توثيق تواصل / تغيير سعر جديد'}</span>
            </button>

            {waUrl && (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>واتساب مباشر</span>
              </a>
            )}

            {displayPhone && (
              <a
                href={`tel:${displayPhone.replace(/[^\d+]/g, '')}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>اتصال هاتفي</span>
              </a>
            )}
          </div>
        </div>

        {/* Saved Feedback */}
        {savedFeedback && (
          <div className="px-5 py-2.5 bg-emerald-50 border-b border-emerald-200 text-emerald-800 text-xs font-bold shrink-0">
            {savedFeedback}
          </div>
        )}

        {/* Quick Add Entry Form */}
        {showAddForm && (
          <form onSubmit={handleAddTimelineEntry} className="p-4 sm:p-5 bg-indigo-50/70 border-b border-indigo-100 space-y-3 shrink-0">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">نوع التفاعل</label>
                <select
                  value={entryType}
                  onChange={e => setEntryType(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800"
                >
                  <option value="مكالمة هاتفية">📞 مكالمة هاتفية</option>
                  <option value="محادثة واتساب">💬 رسالة / محادثة واتساب</option>
                  <option value="تغيير سعر / عرض">💰 تغيير سعر / عرض سعر</option>
                  <option value="ملاحظة متابعة">📝 ملاحظة متابعة وتسليم</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  السعر المتفق/المعروض ({displayCurrency}) — اختياري
                </label>
                <input
                  type="number"
                  min={0}
                  value={entryPrice}
                  onChange={e => setEntryPrice(e.target.value)}
                  placeholder="مثال: 12000"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800"
                />
              </div>
              {resolvedLead && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">تحديث موعد المتابعة القادم</label>
                  <input
                    type="date"
                    value={entryNextFollowUp}
                    onChange={e => setEntryNextFollowUp(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">ملخص ما تم الاتفاق عليه</label>
              <textarea
                rows={2}
                required
                value={entrySummary}
                onChange={e => setEntrySummary(e.target.value)}
                placeholder="اكتب تفاصيل المكالمة، رسالة الواتساب، تعديل السعر، أو توجيهات التسليم للأكونت مانجر..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-800"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black cursor-pointer shadow-xs"
              >
                <Send className="w-3.5 h-3.5" />
                <span>حفظ في السجل الزمني</span>
              </button>
            </div>
          </form>
        )}

        {/* Category Filter Tabs */}
        <div className="px-4 sm:px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto shrink-0">
          {FILTER_OPTIONS.map(opt => {
            const count =
              opt.key === 'all'
                ? timelineEvents.length
                : timelineEvents.filter(e => e.kind === opt.key).length;
            const active = filterKind === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setFilterKind(opt.key)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer border ${
                  active
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {opt.label} ({count})
              </button>
            );
          })}
        </div>

        {/* Chronological Timeline List */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 bg-white">
          {filteredEvents.length === 0 ? (
            <div className="py-12 text-center text-slate-500 space-y-2">
              <History className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-700">لا توجد أحداث مسجلة ضمن هذا التصنيف بعد</p>
              <p className="text-xs">اضغط على "توثيق تواصل / تغيير سعر جديد" لإضافة أول حدث للعميل.</p>
            </div>
          ) : (
            <div className="relative pr-6 border-r-2 border-slate-200 space-y-4">
              {filteredEvents.map(event => {
                const visual = getKindVisual(event.kind);
                const IconComp = visual.icon;
                return (
                  <div key={event.id} className="relative">
                    {/* Timeline Node Dot */}
                    <span
                      className={`absolute -right-[31px] top-4 w-3.5 h-3.5 rounded-full ring-4 ring-white ${visual.dot}`}
                    />

                    <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 hover:bg-white hover:shadow-sm transition-all space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`w-7 h-7 rounded-xl border flex items-center justify-center shrink-0 ${visual.bg}`}>
                            <IconComp className="w-3.5 h-3.5" />
                          </span>
                          <h3 className="text-xs sm:text-sm font-black text-slate-900 leading-snug">
                            {event.title}
                          </h3>
                        </div>

                        <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-500 shrink-0">
                          <Clock className="w-3 h-3" />
                          <span>{event.date}</span>
                          {event.time && <span>• {event.time}</span>}
                        </div>
                      </div>

                      <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                        {event.description}
                      </p>

                      <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                        <span className="px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-slate-600 font-semibold">
                          {event.sourceLabel}
                        </span>
                        {event.authorName && (
                          <span className="text-slate-500 font-bold">بواسطة: {event.authorName}</span>
                        )}
                        {event.statusText && (
                          <span className="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold">
                            {event.statusText}
                          </span>
                        )}
                        {event.amountText && (
                          <span className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-black">
                            {event.amountText}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
