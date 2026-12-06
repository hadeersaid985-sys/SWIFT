import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  BellRing,
  Phone,
  MessageCircle,
  Calendar,
  Clock,
  Volume2,
  VolumeX,
  X,
  Building,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Sparkles
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { meetingAlarm } from '../../utils/meetingAlarmSound';
import { triggerUniversalNotification } from '../../utils/notificationSystem';
import {
  LeadAlarmEvaluation,
  LeadAlarmSlot,
  buildLeadWhatsAppUrl,
  computeDailyReminderSlots,
  evaluateLeadFollowUpAlarm,
  formatLocalDateKey,
  formatMinutesToTime,
  getLeadAlarmSlotStorageKey,
  getLeadAlarmSnoozeStorageKey
} from '../../utils/leadFollowUpAlarm';

export const LEAD_ALARM_PREVIEW_EVENT = 'swiftmynd:trigger_lead_alarm_preview';

function readDismissedSlotsForToday(userId: string, dateKey: string): Set<LeadAlarmSlot> {
  const dismissed = new Set<LeadAlarmSlot>();
  if (typeof window === 'undefined') return dismissed;
  ([1, 2, 3] as LeadAlarmSlot[]).forEach(slot => {
    try {
      const key = getLeadAlarmSlotStorageKey(userId, dateKey, slot);
      if (localStorage.getItem(key) === '1' || sessionStorage.getItem(key) === '1') {
        dismissed.add(slot);
      }
    } catch {}
  });
  return dismissed;
}

function readSnoozeUntil(userId: string): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(getLeadAlarmSnoozeStorageKey(userId));
    if (!raw) return null;
    const val = Number(raw);
    return Number.isFinite(val) ? val : null;
  } catch {
    return null;
  }
}

export const LeadFollowUpAlarmModal: React.FC = () => {
  const {
    leads,
    currentUser,
    isAuthenticated,
    isManager,
    isSalesUser,
    setActiveTab,
    updateLead
  } = useCRM();

  const [activeAlarm, setActiveAlarm] = useState<LeadAlarmEvaluation | null>(null);
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [rescheduledIds, setRescheduledIds] = useState<Record<string, boolean>>({});
  const audioIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastFiredTriggerKeyRef = useRef<string | null>(null);

  const playLeadRingtone = useCallback((isUrgent: boolean, muted: boolean) => {
    if (muted) return;
    meetingAlarm.playAlarm(isUrgent ? 'lead_urgent' : 'lead');
  }, []);

  // Trigger alarm automatically up to 3 times per day on follow-up dates (for Sales & Admin)
  useEffect(() => {
    if (!isAuthenticated || !currentUser?.id || (!isManager && !isSalesUser)) return;

    const checkLeadReminders = () => {
      if (activeAlarm) return;
      const now = new Date();
      const dateKey = formatLocalDateKey(now);
      const dismissedSlots = readDismissedSlotsForToday(currentUser.id, dateKey);
      const snoozeUntilMs = readSnoozeUntil(currentUser.id);

      const evaluation = evaluateLeadFollowUpAlarm({
        leads,
        user: currentUser,
        isManager,
        now,
        dismissedSlots,
        snoozeUntilMs,
      });

      if (evaluation && evaluation.shouldTrigger && evaluation.dueLeads.length > 0) {
        if (lastFiredTriggerKeyRef.current === evaluation.triggerKey) return;
        lastFiredTriggerKeyRef.current = evaluation.triggerKey;

        setIsPreviewMode(false);
        setRescheduledIds({});
        setActiveAlarm(evaluation);

        const anySoundAllowed = evaluation.dueLeads.some(item => item.lead.alarmSoundEnabled !== false);
        if (!isMuted && anySoundAllowed) {
          playLeadRingtone(evaluation.isUrgent, false);
        }

        const primary = evaluation.primaryLead?.lead;
        triggerUniversalNotification({
          kind: 'lead',
          title: `📞 منبه متابعة العملاء (${evaluation.slot}/3): لديك ${evaluation.dueLeads.length} عميل محتمل للتواصل اليوم`,
          body: primary
            ? `${primary.name} (${primary.company}) — ${primary.phone || 'راجع صفحة العملاء المحتملين'}`
            : 'حان موعد التواصل مع العملاء المحتملين المستحقين اليوم.',
          recipientId: currentUser.id,
          data: { leadId: primary?.id, slot: evaluation.slot }
        });
      }
    };

    // Short delay on mount so audio/DOM settles smoothly after login
    const initialTimer = setTimeout(checkLeadReminders, 2000);
    const interval = setInterval(checkLeadReminders, 15000);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [leads, currentUser, isAuthenticated, isManager, isSalesUser, activeAlarm, isMuted, playLeadRingtone]);

  // Listen to manual preview/test trigger from LeadsView
  useEffect(() => {
    const handlePreviewTrigger = () => {
      if (!currentUser?.id) return;
      const now = new Date();
      const evaluation = evaluateLeadFollowUpAlarm({
        leads,
        user: currentUser,
        isManager,
        now,
        dismissedSlots: new Set(),
        forcePreview: true,
      });

      if (evaluation && evaluation.dueLeads.length > 0) {
        setIsPreviewMode(true);
        setRescheduledIds({});
        setActiveAlarm(evaluation);
        playLeadRingtone(evaluation.isUrgent, isMuted);
      } else {
        // Play test ringtone and show demo/summary popup if no lead is due today
        const dateKey = formatLocalDateKey(now);
        const fallbackLead = leads[0] || null;
        setIsPreviewMode(true);
        setRescheduledIds({});
        setActiveAlarm({
          shouldTrigger: true,
          slot: 1,
          slotLabel: 'معاينة تجريبية لمنبه العملاء (1 من 3)',
          slotTimeFormatted: '10:00',
          dueLeads: fallbackLead
            ? [
                {
                  lead: fallbackLead,
                  diffDays: 0,
                  isToday: true,
                  isOverdue: false,
                  overdueDays: 0,
                  followUpMinutesOfDay: 660,
                },
              ]
            : [],
          todayCount: fallbackLead ? 1 : 0,
          overdueCount: 0,
          primaryLead: fallbackLead
            ? {
                lead: fallbackLead,
                diffDays: 0,
                isToday: true,
                isOverdue: false,
                overdueDays: 0,
                followUpMinutesOfDay: 660,
              }
            : null,
          triggerKey: `demo_preview_${dateKey}`,
          isUrgent: false,
        });
        playLeadRingtone(false, isMuted);
      }
    };

    window.addEventListener(LEAD_ALARM_PREVIEW_EVENT, handlePreviewTrigger);
    return () => window.removeEventListener(LEAD_ALARM_PREVIEW_EVENT, handlePreviewTrigger);
  }, [leads, currentUser, isManager, isMuted, playLeadRingtone]);

  // Repeat alarm ringtone every 12 seconds while popup is open (unless muted or preview)
  useEffect(() => {
    if (activeAlarm && !isMuted && !isPreviewMode) {
      audioIntervalRef.current = setInterval(() => {
        playLeadRingtone(activeAlarm.isUrgent, false);
      }, 12000);
    }
    return () => {
      if (audioIntervalRef.current) {
        clearInterval(audioIntervalRef.current);
        audioIntervalRef.current = null;
      }
    };
  }, [activeAlarm, isMuted, isPreviewMode, playLeadRingtone]);

  if (!activeAlarm || !currentUser) return null;

  const visibleDueItems = activeAlarm.dueLeads.filter(item => !rescheduledIds[item.lead.id]);
  const reminderSlots = computeDailyReminderSlots(activeAlarm.dueLeads).map(formatMinutesToTime);

  const handleDismiss = () => {
    if (!isPreviewMode && currentUser?.id) {
      const dateKey = formatLocalDateKey(new Date());
      // Mark current slot and any earlier skipped slots as acknowledged for today
      for (let s = 1; s <= activeAlarm.slot; s++) {
        const key = getLeadAlarmSlotStorageKey(currentUser.id, dateKey, s as LeadAlarmSlot);
        try {
          localStorage.setItem(key, '1');
          sessionStorage.setItem(key, '1');
        } catch {}
      }
      try {
        localStorage.removeItem(getLeadAlarmSnoozeStorageKey(currentUser.id));
      } catch {}
    }
    setActiveAlarm(null);
    setIsPreviewMode(false);
  };

  const handleSnooze = (minutes = 15) => {
    if (!isPreviewMode && currentUser?.id) {
      const snoozeUntil = Date.now() + minutes * 60 * 1000;
      try {
        localStorage.setItem(getLeadAlarmSnoozeStorageKey(currentUser.id), String(snoozeUntil));
      } catch {}
      lastFiredTriggerKeyRef.current = null;
    }
    setActiveAlarm(null);
    setIsPreviewMode(false);
  };

  const handleRescheduleTomorrow = (leadId: string) => {
    const tomorrow = new Date(Date.now() + 86400000);
    const tomorrowStr = formatLocalDateKey(tomorrow);
    updateLead(leadId, { followUpDate: tomorrowStr });
    setRescheduledIds(prev => ({ ...prev, [leadId]: true }));
  };

  const handleOpenLeadsPage = () => {
    setActiveTab('leads');
    handleDismiss();
  };

  const headerGradient =
    activeAlarm.slot === 3
      ? 'bg-gradient-to-r from-rose-600 via-red-600 to-orange-600'
      : activeAlarm.slot === 2
      ? 'bg-gradient-to-r from-orange-500 via-amber-600 to-rose-600'
      : 'bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="منبه متابعة العملاء المحتملين"
      data-testid="lead-followup-alarm-modal"
      className="fixed inset-0 z-[99999] flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-sm animate-fadeIn"
      dir="rtl"
    >
      <div className="relative w-full max-w-2xl bg-white rounded-3xl shadow-2xl border-2 border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header Banner */}
        <div className={`p-4 sm:p-5 flex items-center justify-between gap-3 text-white shrink-0 ${headerGradient}`}>
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center backdrop-blur-md shrink-0 shadow-inner">
              <BellRing className="w-6 h-6 text-white animate-bounce" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-white/25 text-white">
                  منبه العملاء المحتملين 📞
                </span>
                <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-black/25 text-white">
                  {activeAlarm.slotLabel}
                </span>
                {isPreviewMode && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-purple-800">
                    وضع التجربة
                  </span>
                )}
              </div>
              <h2 className="text-base sm:text-lg font-black mt-1 leading-tight text-white">
                تذكير بالتواصل اليوم مع العملاء المحتملين ({visibleDueItems.length} عميل)
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => playLeadRingtone(activeAlarm.isUrgent, false)}
              className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
              title="تشغيل الرنين مرة أخرى"
              aria-label="تشغيل الرنين مرة أخرى"
            >
              <Sparkles className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setIsMuted(prev => !prev)}
              className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
              title={isMuted ? 'تشغيل الصوت' : 'كتم الصوت'}
              aria-label={isMuted ? 'تشغيل الصوت' : 'كتم الصوت'}
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
              title="إغلاق"
              aria-label="إغلاق نافذة منبه العملاء"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 3 Daily Reminder Schedule Strip */}
        <div className="px-4 sm:px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2 text-slate-700 font-bold">
            <Clock className="w-4 h-4 text-purple-600 shrink-0" />
            <span>مواعيد الرنين اليومي (3 مرات في يوم المتابعة):</span>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {reminderSlots.map((timeLabel, idx) => {
              const slotNum = (idx + 1) as LeadAlarmSlot;
              const isCurrent = activeAlarm.slot === slotNum;
              const isPassed = slotNum < activeAlarm.slot;
              return (
                <span
                  key={slotNum}
                  className={`px-2.5 py-1 rounded-lg font-mono text-[11px] font-extrabold border ${
                    isCurrent
                      ? 'bg-purple-600 text-white border-purple-700 shadow-xs'
                      : isPassed
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  #{slotNum} • {timeLabel}
                </span>
              );
            })}
          </div>
        </div>

        {/* Due Leads List */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-3 flex-1">
          {visibleDueItems.length === 0 ? (
            <div className="p-6 text-center rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
              <p className="font-black text-sm">ممتاز! لا يوجد عملاء متأخرون للتواصل حالياً.</p>
              <p className="text-xs text-emerald-700">سيعمل المنبه تلقائياً (صوت + بوب أب) 3 مرات في أي يوم يوجد به موعد متابعة لعميل محتمل.</p>
            </div>
          ) : (
            visibleDueItems.map(({ lead, isToday, overdueDays }) => {
              const waUrl = buildLeadWhatsAppUrl(lead.phone, lead.name);
              return (
                <div
                  key={lead.id}
                  className={`p-3.5 sm:p-4 rounded-2xl border transition-all space-y-3 ${
                    isToday
                      ? 'bg-amber-50/70 border-amber-300 shadow-xs'
                      : 'bg-rose-50/60 border-rose-200 shadow-xs'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                            isToday
                              ? 'bg-amber-500 text-white'
                              : 'bg-rose-600 text-white'
                          }`}
                        >
                          {isToday ? '⚡ موعد التواصل اليوم' : `🚨 متأخر منذ ${overdueDays} يوم`}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-slate-700 border border-slate-200">
                          {lead.status}
                        </span>
                        <span className="text-[11px] font-mono font-bold text-slate-600 flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-purple-600" />
                          {lead.followUpDate}
                          {lead.followUpTime ? ` (${lead.followUpTime})` : ''}
                        </span>
                      </div>

                      <h3 className="text-sm sm:text-base font-black text-slate-900 leading-snug">
                        {lead.name}
                      </h3>

                      {lead.company && (
                        <div className="text-xs text-slate-600 font-semibold flex items-center gap-1.5">
                          <Building className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{lead.company}</span>
                        </div>
                      )}
                    </div>

                    {lead.phone && (
                      <div className="text-xs font-mono font-black text-slate-800 bg-white px-2.5 py-1 rounded-xl border border-slate-200 shrink-0" dir="ltr">
                        {lead.phone}
                      </div>
                    )}
                  </div>

                  {lead.followUpNotes && (
                    <div className="p-2.5 rounded-xl bg-white/80 border border-slate-200/80 text-xs text-slate-700">
                      <span className="font-black text-purple-800">ملاحظة المتابعة: </span>
                      <span>{lead.followUpNotes}</span>
                    </div>
                  )}

                  {/* Quick Contact & Reschedule Actions */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black transition-colors shadow-xs"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>تواصل واتساب الآن</span>
                      </a>
                    )}

                    {lead.phone && (
                      <a
                        href={`tel:${lead.phone.replace(/[^\d+]/g, '')}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black transition-colors shadow-xs"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span>اتصال هاتفي</span>
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() => handleRescheduleTomorrow(lead.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-purple-50 text-purple-800 border border-purple-200 text-xs font-bold transition-colors cursor-pointer"
                      title="نقل موعد المتابعة لغد وإزالة العميل من تنبيه اليوم"
                    >
                      <CalendarClock className="w-3.5 h-3.5" />
                      <span>تأجيل المتابعة لغد</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-200 space-y-2.5 shrink-0">
          <button
            type="button"
            onClick={handleOpenLeadsPage}
            className="w-full py-3 px-4 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-xl text-sm font-black flex items-center justify-center gap-2 shadow-md shadow-purple-600/20 transition-all cursor-pointer"
          >
            <span>فتح صفحة العملاء المحتملين للتواصل الآن</span>
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleSnooze(15)}
              className="flex-1 py-2.5 px-3 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
            >
              تأجيل التنبيه 15 دقيقة ⏳
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              className="flex-1 py-2.5 px-3 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-xl text-xs font-black transition-colors cursor-pointer"
            >
              إسكات هذا التنبيه وفهمت ✓
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
