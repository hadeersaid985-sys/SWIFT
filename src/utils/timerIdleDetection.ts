import type { Task, TeamMember } from '../types/crm';
import { isTaskAssignedToUserStrict } from './userIdentity';

export const IDLE_CONFIG_STORAGE_KEY = 'swiftmynd_timer_idle_config_v1';

export const IDLE_MINUTE_PRESETS = [5, 10, 15, 20, 30] as const;

export interface TimerIdleConfig {
  enabled: boolean;
  warnAfterMinutes: number;
  autoPauseAfterSeconds: number;
  excludeIdleTimeOnAutoPause: boolean;
  soundEnabled: boolean;
}

export const DEFAULT_IDLE_CONFIG: TimerIdleConfig = {
  enabled: false,
  warnAfterMinutes: 10,
  autoPauseAfterSeconds: 60,
  excludeIdleTimeOnAutoPause: true,
  soundEnabled: true
};

export type IdleStatus = 'inactive' | 'active' | 'warning' | 'auto_pause';

export interface IdleEvaluationResult {
  status: IdleStatus;
  idleMs: number;
  warnThresholdMs: number;
  autoPauseThresholdMs: number;
  remainingSeconds: number;
}

export interface PauseTaskTimerOptions {
  effectivePausedAt?: number;
  reason?: 'manual' | 'idle_auto_pause' | 'idle_manual_pause';
  idleMinutesExcluded?: number;
}

export const normalizeIdleConfig = (
  raw: Partial<TimerIdleConfig> | null | undefined
): TimerIdleConfig => {
  const warnRaw = Number(raw?.warnAfterMinutes);
  const warnAfterMinutes = Number.isFinite(warnRaw)
    ? Math.min(120, Math.max(1, Math.round(warnRaw)))
    : DEFAULT_IDLE_CONFIG.warnAfterMinutes;

  const graceRaw = Number(raw?.autoPauseAfterSeconds);
  const autoPauseAfterSeconds = Number.isFinite(graceRaw)
    ? Math.min(300, Math.max(15, Math.round(graceRaw)))
    : DEFAULT_IDLE_CONFIG.autoPauseAfterSeconds;

  return {
    enabled: raw?.enabled !== undefined ? Boolean(raw.enabled) : DEFAULT_IDLE_CONFIG.enabled,
    warnAfterMinutes,
    autoPauseAfterSeconds,
    excludeIdleTimeOnAutoPause:
      raw?.excludeIdleTimeOnAutoPause !== undefined
        ? Boolean(raw.excludeIdleTimeOnAutoPause)
        : DEFAULT_IDLE_CONFIG.excludeIdleTimeOnAutoPause,
    soundEnabled:
      raw?.soundEnabled !== undefined ? Boolean(raw.soundEnabled) : DEFAULT_IDLE_CONFIG.soundEnabled
  };
};

export const loadIdleConfig = (): TimerIdleConfig => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return DEFAULT_IDLE_CONFIG;
    const saved = window.localStorage.getItem(IDLE_CONFIG_STORAGE_KEY);
    if (!saved) return DEFAULT_IDLE_CONFIG;
    return normalizeIdleConfig(JSON.parse(saved));
  } catch {
    return DEFAULT_IDLE_CONFIG;
  }
};

export const saveIdleConfig = (config: TimerIdleConfig): TimerIdleConfig => {
  const clean = normalizeIdleConfig(config);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(IDLE_CONFIG_STORAGE_KEY, JSON.stringify(clean));
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
  return clean;
};

export const evaluateIdleState = ({
  hasActiveTimer,
  lastActivityAt,
  now,
  config
}: {
  hasActiveTimer: boolean;
  lastActivityAt: number;
  now: number;
  config: TimerIdleConfig;
}): IdleEvaluationResult => {
  const cleanConfig = normalizeIdleConfig(config);
  const warnThresholdMs = cleanConfig.warnAfterMinutes * 60_000;
  const autoPauseThresholdMs = warnThresholdMs + cleanConfig.autoPauseAfterSeconds * 1_000;

  if (!cleanConfig.enabled || !hasActiveTimer) {
    return {
      status: 'inactive',
      idleMs: 0,
      warnThresholdMs,
      autoPauseThresholdMs,
      remainingSeconds: cleanConfig.autoPauseAfterSeconds
    };
  }

  const idleMs = Math.max(0, now - lastActivityAt);

  if (idleMs >= autoPauseThresholdMs) {
    return {
      status: 'auto_pause',
      idleMs,
      warnThresholdMs,
      autoPauseThresholdMs,
      remainingSeconds: 0
    };
  }

  if (idleMs >= warnThresholdMs) {
    const remainingMs = Math.max(0, autoPauseThresholdMs - idleMs);
    return {
      status: 'warning',
      idleMs,
      warnThresholdMs,
      autoPauseThresholdMs,
      remainingSeconds: Math.ceil(remainingMs / 1_000)
    };
  }

  return {
    status: 'active',
    idleMs,
    warnThresholdMs,
    autoPauseThresholdMs,
    remainingSeconds: cleanConfig.autoPauseAfterSeconds
  };
};

export const calculateActivePauseTimestamp = ({
  timerLastResumedAt,
  timerStartedAt,
  lastActivityAt,
  now,
  excludeIdleTime
}: {
  timerLastResumedAt?: number;
  timerStartedAt?: number;
  lastActivityAt: number;
  now: number;
  excludeIdleTime: boolean;
}): { effectivePausedAt: number; idleMinutesExcluded: number } => {
  const segmentStart = timerLastResumedAt || timerStartedAt || now;
  if (!excludeIdleTime) {
    return { effectivePausedAt: now, idleMinutesExcluded: 0 };
  }

  const clampedPause = Math.min(now, Math.max(segmentStart, lastActivityAt));
  const idleMinutesExcluded = Math.max(0, Math.round((now - clampedPause) / 60_000));
  return {
    effectivePausedAt: clampedPause,
    idleMinutesExcluded
  };
};

export const findCurrentUserRunningTasks = (
  tasks: Task[],
  currentUser: TeamMember | null | undefined
): Task[] => {
  if (!currentUser || !Array.isArray(tasks)) return [];
  return tasks.filter(
    task => task && task.isTimerRunning === true && isTaskAssignedToUserStrict(task, currentUser)
  );
};

export const formatIdleDurationArabic = (ms: number): string => {
  const totalSeconds = Math.max(0, Math.floor(ms / 1_000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  if (minutes === 0) return `${seconds} ثانية`;
  if (seconds === 0) return `${minutes} ${minutes === 1 ? 'دقيقة' : minutes === 2 ? 'دقيقتين' : minutes <= 10 ? 'دقائق' : 'دقيقة'}`;
  return `${minutes} د و ${seconds} ث`;
};

export const playIdleWarningChime = (): void => {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.setValueAtTime(880, now + 0.14);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.12, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.38);

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Audio playback blocked or unavailable in browser context
  }
};
