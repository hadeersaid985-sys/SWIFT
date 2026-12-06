import React, { useMemo, useState } from 'react';
import {
  X,
  Copy,
  Check,
  MessageCircle,
  PhoneCall,
  CheckCircle2,
  Clock,
  Wallet,
  Users,
  Snowflake,
  Calendar,
  ArrowLeft,
  Sparkles,
  AlertTriangle
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import {
  buildEndOfDaySnapshot,
  formatEndOfDayWhatsAppText,
  formatMinutesAsHoursArabic,
  getStaleLeadsSummary,
  toLocalDateKey
} from '../../utils/crmPowerFeatures';

interface EndOfDaySnapshotModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const EndOfDaySnapshotModal: React.FC<EndOfDaySnapshotModalProps> = ({ isOpen, onClose }) => {
  const {
    leads,
    calls: callLogs,
    tasks,
    team,
    attendanceRecords,
    clientFinancialContracts,
    clientRenewals,
    brandConfig,
    setActiveTab
  } = useCRM();

  const [selectedDate, setSelectedDate] = useState<string>(() => toLocalDateKey(new Date()));
  const [copied, setCopied] = useState(false);

  const snapshot = useMemo(
    () =>
      buildEndOfDaySnapshot({
        dateKey: selectedDate,
        leads,
        callLogs,
        tasks,
        team,
        attendanceRecords,
        clientFinancialContracts,
        clientRenewals,
        currency: brandConfig?.systemCurrency || 'ج.م'
      }),
    [
      selectedDate,
      leads,
      callLogs,
      tasks,
      team,
      attendanceRecords,
      clientFinancialContracts,
      clientRenewals,
      brandConfig?.systemCurrency
    ]
  );

  const staleSummary = useMemo(() => getStaleLeadsSummary(leads, callLogs), [leads, callLogs]);

  const whatsAppText = useMemo(
    () => formatEndOfDayWhatsAppText(snapshot, brandConfig?.brandName || 'SWIFTMYND'),
    [snapshot, brandConfig?.brandName]
  );

  if (!isOpen) return null;

  const handleCopyWhatsApp = async () => {
    try {
      await navigator.clipboard.writeText(whatsAppText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {}
  };

  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(whatsAppText)}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="لوحة ملخص نهاية اليوم للمدير"
      data-testid="eod-executive-snapshot-modal"
      className="fixed inset-0 z-[9995] flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-xs"
      dir="rtl"
    >
      <div className="bg-white rounded-3xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200">
        {/* Header */}
        <div className="bg-gradient-to-l from-slate-900 via-slate-800 to-indigo-950 text-white p-5 shrink-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-black px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-200 border border-amber-300/30">
                  <Sparkles className="w-3 h-3" />
                  ملخص نهاية اليوم التنفيذي
                </span>
                <span className="text-[11px] font-mono text-slate-300">{snapshot.dateKey}</span>
              </div>
              <h2 className="text-lg sm:text-xl font-black">
                تقرير نهاية الشيفت — {snapshot.dateArabicLabel}
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 bg-white/10 border border-white/15 rounded-xl px-2.5 py-1.5">
                <Calendar className="w-3.5 h-3.5 text-indigo-200" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={e => setSelectedDate(e.target.value)}
                  className="bg-transparent text-xs font-mono text-white outline-none cursor-pointer"
                  aria-label="اختيار تاريخ الملخص"
                />
              </div>

              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                aria-label="إغلاق ملخص نهاية اليوم"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Copy / WhatsApp Bar */}
          <div className="flex flex-wrap items-center gap-2 mt-4 pt-3 border-t border-white/10">
            <button
              type="button"
              onClick={handleCopyWhatsApp}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-slate-900 hover:bg-emerald-50 text-xs font-black transition-colors cursor-pointer shadow-xs"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'تم نسخ ملخص الواتساب بنجاح ✓' : 'نسخ كرسالة واتساب جاهزة 📋'}</span>
            </button>

            <a
              href={whatsappShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <span>إرسال عبر واتساب مباشرة</span>
            </a>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 overflow-y-auto flex-1 space-y-5 bg-slate-50/70">
          {/* 4 Main Executive KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span>العملاء المتواصل معهم</span>
                <PhoneCall className="w-4 h-4 text-blue-600" />
              </div>
              <div className="text-2xl font-black text-slate-900 font-mono">
                {snapshot.leadsContactedTodayCount}
              </div>
              <div className="text-[11px] text-slate-500 font-semibold">
                جدد اليوم: <strong className="text-blue-700">{snapshot.newLeadsTodayCount}</strong> • باردون:{' '}
                <strong className="text-rose-600">{snapshot.staleLeadsCount}</strong>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span>المهام المنجزة / المتأخرة</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-black text-emerald-600 font-mono">
                  {snapshot.tasksCompletedTodayCount}
                </span>
                <span className="text-xs text-slate-400 font-bold">مقابل</span>
                <span className="text-xl font-black text-rose-600 font-mono">
                  {snapshot.tasksOverdueCount}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 font-semibold">
                جارية حالياً: <strong className="text-indigo-700">{snapshot.tasksInProgressCount}</strong> مهمة
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span>ساعات العمل المسجلة</span>
                <Clock className="w-4 h-4 text-indigo-600" />
              </div>
              <div className="text-2xl font-black text-indigo-700">
                {formatMinutesAsHoursArabic(snapshot.totalLoggedMinutesToday)}
              </div>
              <div className="text-[11px] text-slate-500 font-semibold">
                مجموع وقت التايمر للفريق اليوم
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span>التحصيلات اليومية</span>
                <Wallet className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-black text-emerald-700 font-mono">
                {snapshot.totalCollectionsToday.toLocaleString()}{' '}
                <span className="text-xs font-bold">{snapshot.currency}</span>
              </div>
              <div className="text-[11px] text-slate-500 font-semibold">
                {snapshot.collectionItems.length} عملية تحصيل موثّقة
              </div>
            </div>
          </div>

          {/* Employee Daily Hours & Output Table */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h3 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-indigo-600" />
                <span>ساعات العمل وإنجاز كل موظف اليوم ({snapshot.employeeWorkloads.length})</span>
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50/80 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-4 font-bold">الموظف</th>
                    <th className="py-2.5 px-3 font-bold">الحضور</th>
                    <th className="py-2.5 px-3 font-bold">ساعات العمل المسجلة</th>
                    <th className="py-2.5 px-3 font-bold">مهام منجزة اليوم</th>
                    <th className="py-2.5 px-3 font-bold">مهام متأخرة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {snapshot.employeeWorkloads.map(emp => (
                    <tr key={emp.memberId} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4">
                        <div className="font-black text-slate-900">{emp.memberName}</div>
                        <div className="text-[10px] text-slate-500">{emp.role}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        {emp.attendanceStatus === 'present' ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                            حاضر {emp.checkInTime ? `(${emp.checkInTime})` : ''}
                          </span>
                        ) : emp.attendanceStatus === 'late' ? (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                            متأخر {emp.checkInTime ? `(${emp.checkInTime})` : ''}
                          </span>
                        ) : emp.attendanceStatus === 'absent' ? (
                          <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-bold">
                            غائب
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">غير مسجل</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-black text-indigo-700">
                        {formatMinutesAsHoursArabic(emp.loggedMinutesToday)}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-black text-emerald-700">
                        {emp.completedTasksToday}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-black text-rose-600">
                        {emp.overdueTasksCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Stale Leads Radar + Daily Collections Side by Side */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Stale Leads Radar */}
            <div className="bg-white rounded-2xl border border-rose-200 overflow-hidden">
              <div className="px-4 py-3 bg-rose-50 border-b border-rose-200 flex items-center justify-between gap-2">
                <h3 className="text-xs font-black text-rose-900 flex items-center gap-1.5">
                  <Snowflake className="w-4 h-4 text-rose-600" />
                  <span>تنبيه ركود السيلز — عملاء باردون ({staleSummary.staleCount})</span>
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('leads');
                    onClose();
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-black text-rose-700 hover:text-rose-900 cursor-pointer"
                >
                  <span>فتح السيلز</span>
                  <ArrowLeft className="w-3 h-3" />
                </button>
              </div>
              <div className="p-3.5 space-y-2 max-h-56 overflow-y-auto">
                {staleSummary.staleItems.length === 0 ? (
                  <p className="text-xs text-emerald-700 font-bold text-center py-4">
                    ممتاز! جميع العملاء المحتملين النشطين تم تحديثهم خلال آخر 3 أيام.
                  </p>
                ) : (
                  staleSummary.staleItems.slice(0, 6).map(({ lead, staleness }) => (
                    <div
                      key={lead.id}
                      className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-black text-slate-900 truncate">{lead.name}</div>
                        <div className="text-[11px] text-slate-500 truncate">{lead.company || lead.phone}</div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 flex items-center gap-1 ${
                          staleness.level === 'critical'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {staleness.level === 'critical' ? <Snowflake className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
                        {staleness.daysSinceLastTouch} يوم
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Daily Collections Breakdown */}
            <div className="bg-white rounded-2xl border border-emerald-200 overflow-hidden">
              <div className="px-4 py-3 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between gap-2">
                <h3 className="text-xs font-black text-emerald-900 flex items-center gap-1.5">
                  <Wallet className="w-4 h-4 text-emerald-600" />
                  <span>تفاصيل التحصيلات اليومية ({snapshot.totalCollectionsToday.toLocaleString()} {snapshot.currency})</span>
                </h3>
              </div>
              <div className="p-3.5 space-y-2 max-h-56 overflow-y-auto">
                {snapshot.collectionItems.length === 0 ? (
                  <p className="text-xs text-slate-500 font-semibold text-center py-4">
                    لم يتم تسجيل تحصيلات مالية بتاريخ {snapshot.dateKey}.
                  </p>
                ) : (
                  snapshot.collectionItems.map(item => (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-black text-slate-900 truncate">{item.title}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {item.clientName ? `${item.clientName} • ` : ''}{item.source}
                        </div>
                      </div>
                      <span className="font-mono font-black text-emerald-700 shrink-0">
                        +{item.amount.toLocaleString()} {item.currency}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* WhatsApp Preview Box */}
          <div className="bg-slate-900 text-slate-100 rounded-2xl p-4 space-y-2">
            <div className="flex items-center justify-between text-[11px] text-slate-400 font-bold">
              <span>معاينة رسالة ملخص الواتساب الجاهزة للنسخ:</span>
              <button
                type="button"
                onClick={handleCopyWhatsApp}
                className="text-emerald-400 hover:text-emerald-300 font-black cursor-pointer"
              >
                {copied ? 'تم النسخ ✓' : 'نسخ النص'}
              </button>
            </div>
            <pre className="text-xs whitespace-pre-wrap font-sans leading-relaxed text-slate-200 max-h-44 overflow-y-auto">
              {whatsAppText}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
