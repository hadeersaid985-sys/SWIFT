import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  PauseCircle,
  Play,
  Settings,
  Volume2,
  VolumeX,
  X,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import type { Task } from '../../types/crm';
import {
  IDLE_MINUTE_PRESETS,
  TimerIdleConfig,
  calculateActivePauseTimestamp,
  evaluateIdleState,
  findCurrentUserRunningTasks,
  formatIdleDurationArabic,
  loadIdleConfig,
  playIdleWarningChime,
  saveIdleConfig
} from '../../utils/timerIdleDetection';

interface PausedSummary {
  tasks: Array<{ id: string; title: string }>;
  idleMinutesExcluded: number;
  pausedAtLabel: string;
}

const ACTIVITY_EVENTS: Array<keyof WindowEventMap> = [
  'pointermove',
  'mousedown',
  'keydown',
  'wheel',
  'scroll',
  'touchstart',
  'click'
];

export const TimerIdleAlertModal: React.FC = () => {
  const { tasks, currentUser, pauseTaskTimer, resumeTaskTimer } = useCRM();

  const [config, setConfig] = useState<TimerIdleConfig>(() => loadIdleConfig());
  const [modalMode, setModalMode] = useState<'none' | 'warning' | 'auto_paused'>('none');
  const [showSettingsPopover, setShowSettingsPopover] = useState<boolean>(false);
  const [idleMs, setIdleMs] = useState<number>(0);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(config.autoPauseAfterSeconds);
  const [pausedSummary, setPausedSummary] = useState<PausedSummary | null>(null);

  const lastActivityAtRef = useRef<number>(Date.now());
  const lastEventThrottleRef = useRef<number>(0);
  const hadActiveTimerRef = useRef<boolean>(false);
  const warningChimePlayedRef = useRef<boolean>(false);
  const modalModeRef = useRef<'none' | 'warning' | 'auto_paused'>('none');
  const runningTasksRef = useRef<Task[]>([]);
  const configRef = useRef<TimerIdleConfig>(config);

  useEffect(() => {
    modalModeRef.current = modalMode;
  }, [modalMode]);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  const runningTasks = useMemo(
    () => findCurrentUserRunningTasks(tasks, currentUser),
    [tasks, currentUser]
  );

  useEffect(() => {
    runningTasksRef.current = runningTasks;
  }, [runningTasks]);

  const hasActiveTimer = runningTasks.length > 0;

  // Reset idle clock whenever a user transitions from no running timer -> running timer
  useEffect(() => {
    if (hasActiveTimer && !hadActiveTimerRef.current) {
      lastActivityAtRef.current = Date.now();
      warningChimePlayedRef.current = false;
      setIdleMs(0);
    }
    if (!hasActiveTimer && hadActiveTimerRef.current && modalModeRef.current === 'warning') {
      setModalMode('none');
      warningChimePlayedRef.current = false;
    }
    hadActiveTimerRef.current = hasActiveTimer;
  }, [hasActiveTimer]);

  // Listen to real user interaction events inside the CRM window (throttled every 1s)
  useEffect(() => {
    if (!hasActiveTimer || !config.enabled) return;

    const handleUserActivity = () => {
      // Once the warning modal is visible, require explicit button click to continue
      if (modalModeRef.current === 'warning') return;
      const now = Date.now();
      if (now - lastEventThrottleRef.current < 1_000) return;
      lastEventThrottleRef.current = now;
      lastActivityAtRef.current = now;
    };

    ACTIVITY_EVENTS.forEach(evt => {
      window.addEventListener(evt, handleUserActivity, { passive: true });
    });

    return () => {
      ACTIVITY_EVENTS.forEach(evt => {
        window.removeEventListener(evt, handleUserActivity);
      });
    };
  }, [hasActiveTimer, config.enabled]);

  const executeIdlePause = useCallback(
    (reason: 'idle_auto_pause' | 'idle_manual_pause') => {
      const activeTasks = runningTasksRef.current;
      if (activeTasks.length === 0) {
        setModalMode('none');
        return;
      }

      const now = Date.now();
      const currentCfg = configRef.current;
      let maxExcluded = 0;

      for (const task of activeTasks) {
        const { effectivePausedAt, idleMinutesExcluded } = calculateActivePauseTimestamp({
          timerLastResumedAt: task.timerLastResumedAt,
          timerStartedAt: task.timerStartedAt,
          lastActivityAt: lastActivityAtRef.current,
          now,
          excludeIdleTime: currentCfg.excludeIdleTimeOnAutoPause
        });
        if (idleMinutesExcluded > maxExcluded) maxExcluded = idleMinutesExcluded;
        pauseTaskTimer(task.id, {
          effectivePausedAt,
          reason,
          idleMinutesExcluded
        });
      }

      warningChimePlayedRef.current = false;
      setPausedSummary({
        tasks: activeTasks.map(t => ({ id: t.id, title: t.title })),
        idleMinutesExcluded: maxExcluded,
        pausedAtLabel: new Date(now).toLocaleTimeString('ar-EG', {
          hour: '2-digit',
          minute: '2-digit'
        })
      });
      setModalMode(reason === 'idle_auto_pause' ? 'auto_paused' : 'none');
      lastActivityAtRef.current = Date.now();
    },
    [pauseTaskTimer]
  );

  // Periodic idle check every second while a task timer is running
  useEffect(() => {
    if (!hasActiveTimer || !config.enabled) return;

    const timer = window.setInterval(() => {
      const now = Date.now();
      const evaluation = evaluateIdleState({
        hasActiveTimer: runningTasksRef.current.length > 0,
        lastActivityAt: lastActivityAtRef.current,
        now,
        config: configRef.current
      });

      setIdleMs(evaluation.idleMs);
      setRemainingSeconds(evaluation.remainingSeconds);

      if (evaluation.status === 'warning') {
        if (modalModeRef.current !== 'warning') {
          setModalMode('warning');
          setShowSettingsPopover(false);
          if (configRef.current.soundEnabled && !warningChimePlayedRef.current) {
            warningChimePlayedRef.current = true;
            playIdleWarningChime();
          }
        }
      } else if (evaluation.status === 'auto_pause') {
        executeIdlePause('idle_auto_pause');
      }
    }, 1_000);

    return () => window.clearInterval(timer);
  }, [hasActiveTimer, config.enabled, executeIdlePause]);

  const updateConfig = (patch: Partial<TimerIdleConfig>) => {
    setConfig(prev => {
      const saved = saveIdleConfig({ ...prev, ...patch });
      if (patch.warnAfterMinutes !== undefined) {
        lastActivityAtRef.current = Date.now();
        warningChimePlayedRef.current = false;
      }
      return saved;
    });
  };

  const handleContinueWorking = () => {
    lastActivityAtRef.current = Date.now();
    warningChimePlayedRef.current = false;
    setIdleMs(0);
    setRemainingSeconds(config.autoPauseAfterSeconds);
    setModalMode('none');
  };

  const handleResumeAfterAutoPause = () => {
    if (pausedSummary) {
      for (const item of pausedSummary.tasks) {
        resumeTaskTimer(item.id);
      }
    }
    lastActivityAtRef.current = Date.now();
    warningChimePlayedRef.current = false;
    setPausedSummary(null);
    setModalMode('none');
  };

  const progressPct = Math.min(
    100,
    Math.max(0, (remainingSeconds / Math.max(1, config.autoPauseAfterSeconds)) * 100)
  );

  return (
    <>
      {/* Transparent floating indicator pill when current user has a running task timer */}
      {hasActiveTimer && modalMode === 'none' && (
        <div dir="rtl" className="fixed bottom-20 md:bottom-9 left-3 z-40">
          {showSettingsPopover && (
            <div className="mb-2 w-72 bg-white rounded-2xl border border-slate-200 shadow-xl p-4 space-y-3 text-right">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <div className="flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-amber-600" />
                  <span className="text-xs font-black text-slate-900">
                    إعدادات تتبع الخمول
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSettingsPopover(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                  aria-label="إغلاق إعدادات الخمول"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-xs font-bold text-slate-700">تفعيل تنبيه الخمول</span>
                <input
                  type="checkbox"
                  checked={config.enabled}
                  onChange={e => updateConfig({ enabled: e.target.checked })}
                  className="w-4 h-4 accent-amber-600 cursor-pointer"
                />
              </label>

              <div className="space-y-1.5">
                <span className="text-[11px] font-bold text-slate-600 block">
                  التنبيه بعد عدم التفاعل لمدة:
                </span>
                <div className="grid grid-cols-5 gap-1">
                  {IDLE_MINUTE_PRESETS.map(mins => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => updateConfig({ warnAfterMinutes: mins })}
                      className={`py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                        config.warnAfterMinutes === mins
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-amber-50'
                      }`}
                    >
                      {mins} د
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-[11px] font-bold text-slate-700">
                  استبعاد وقت الخمول عند الإيقاف
                </span>
                <input
                  type="checkbox"
                  checked={config.excludeIdleTimeOnAutoPause}
                  onChange={e => updateConfig({ excludeIdleTimeOnAutoPause: e.target.checked })}
                  className="w-4 h-4 accent-emerald-600 cursor-pointer"
                />
              </label>

              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-[11px] font-bold text-slate-700">
                  تنبيه صوتي خفيف
                </span>
                <input
                  type="checkbox"
                  checked={config.soundEnabled}
                  onChange={e => updateConfig({ soundEnabled: e.target.checked })}
                  className="w-4 h-4 accent-indigo-600 cursor-pointer"
                />
              </label>

              <div className="flex items-start gap-1.5 text-[10px] text-slate-500 bg-slate-50 border border-slate-100 rounded-xl p-2 leading-relaxed">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  يتم قياس التفاعل داخل السيستم فقط دون أي تصوير شاشة حفاظاً على خصوصية الفريق.
                </span>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowSettingsPopover(prev => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-900/90 hover:bg-slate-900 text-white text-[11px] font-bold shadow-lg border border-slate-700/80 backdrop-blur-xs cursor-pointer transition-all"
            title="إعدادات تنبيه الخمول للمؤقت النشط"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                config.enabled ? 'bg-emerald-400 animate-pulse' : 'bg-slate-400'
              }`}
            />
            <span>
              {config.enabled
                ? `تتبع الخمول: ${config.warnAfterMinutes} د`
                : 'تتبع الخمول متوقف'}
            </span>
            <Settings className="w-3 h-3 text-slate-300" />
          </button>
        </div>
      )}

      {/* Warning Modal (with countdown before auto-pause) */}
      {modalMode === 'warning' && (
        <div
          dir="rtl"
          className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="تنبيه خمول المؤقت"
        >
          <div className="w-full max-w-md bg-white rounded-3xl border border-amber-200 shadow-2xl overflow-hidden">
            <div className="bg-gradient-to-l from-amber-500 via-orange-500 to-amber-600 p-5 text-white flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-white/20 shrink-0">
                  <AlertTriangle className="w-6 h-6 text-white" />
                </div>
                <div>
                  <h2 className="text-base font-black">هل ما زلت تعمل على المهمة؟</h2>
                  <p className="text-xs text-amber-50 mt-0.5">
                    لم يتم رصد حركة داخل السيستم منذ {formatIdleDurationArabic(idleMs)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => updateConfig({ soundEnabled: !config.soundEnabled })}
                className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                aria-label={config.soundEnabled ? 'كتم صوت التنبيه' : 'تفعيل صوت التنبيه'}
              >
                {config.soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-amber-900">
                  <span>سيتم إيقاف المؤقت تلقائياً خلال:</span>
                  <span className="font-mono text-base font-black text-amber-700">
                    {remainingSeconds} ث
                  </span>
                </div>
                <div className="w-full h-2 bg-amber-200/70 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-600 transition-all duration-1000 ease-linear"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] font-bold text-slate-500">
                  المهمة الجارية ({runningTasks.length}):
                </span>
                <div className="space-y-1.5 max-h-28 overflow-y-auto">
                  {runningTasks.map(t => (
                    <div
                      key={t.id}
                      className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800"
                    >
                      <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span className="truncate">{t.title}</span>
                    </div>
                  ))}
                </div>
              </div>

              {config.excludeIdleTimeOnAutoPause && (
                <div className="flex items-start gap-2 text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl p-2.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    في حال الإيقاف التلقائي سيتم حفظ وقت العمل الفعلي فقط واستبعاد فترة الخمول تلقائياً.
                  </span>
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleContinueWorking}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-sm cursor-pointer transition-colors"
                >
                  <Play className="w-4 h-4" />
                  <span>أيوه لسه شغال — كمل التايمر</span>
                </button>
                <button
                  type="button"
                  onClick={() => executeIdlePause('idle_manual_pause')}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-xs font-bold cursor-pointer transition-colors"
                >
                  <PauseCircle className="w-4 h-4" />
                  <span>إيقاف وحفظ الوقت</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Auto-Paused Summary Modal */}
      {modalMode === 'auto_paused' && pausedSummary && (
        <div
          dir="rtl"
          className="fixed inset-0 z-[100] bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="تم إيقاف المؤقت تلقائياً بسبب الخمول"
        >
          <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="bg-slate-900 p-5 text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-indigo-500/25 border border-indigo-400/30">
                  <PauseCircle className="w-6 h-6 text-indigo-200" />
                </div>
                <div>
                  <h2 className="text-base font-black">تم إيقاف المؤقت تلقائياً</h2>
                  <p className="text-xs text-slate-300 mt-0.5">
                    بسبب عدم وجود تفاعل داخل السيستم ({pausedSummary.pausedAtLabel})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalMode('none')}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                aria-label="إغلاق النافذة"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="space-y-1.5">
                {pausedSummary.tasks.map(t => (
                  <div
                    key={t.id}
                    className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="truncate">{t.title}</span>
                  </div>
                ))}
              </div>

              <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-3 text-xs text-indigo-950 font-semibold leading-relaxed">
                {pausedSummary.idleMinutesExcluded > 0
                  ? `تم حفظ وقت شغلك الفعلي قبل الخمول واستبعاد حوالي ${pausedSummary.idleMinutesExcluded} دقيقة خمول تلقائياً.`
                  : 'تم إيقاف المؤقت مؤقتاً وحفظ وقت شغلك الفعلي بالكامل.'}
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={handleResumeAfterAutoPause}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black cursor-pointer transition-colors"
                >
                  <Play className="w-4 h-4" />
                  <span>استئناف العمل على المهمة</span>
                </button>
                <button
                  type="button"
                  onClick={() => setModalMode('none')}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer transition-colors"
                >
                  إغلاق
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
