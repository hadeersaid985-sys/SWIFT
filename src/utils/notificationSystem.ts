/**
 * Real-time Loud Audio Chimes (WhatsApp-style), HTML5 WAV Fallback,
 * Native Mobile/Desktop Push Notifications, and Vibration System for SwiftMynd.
 *
 * Supports:
 * 1. Incoming Chat Message ('chat') — loud crisp WhatsApp-style double-chime
 * 2. User Mention in Task or Chat ('mention') — urgent bright dual bell
 * 3. New Task Assignment ('task') — ascending 3-note chime
 * 4. Lead / Meeting alerts
 */

export type NotificationKind = 'task' | 'mention' | 'chat' | 'meeting' | 'meeting_reminder' | 'lead';
export type ChatSoundVariant = 'incoming_loud' | 'subtle_pop' | 'sent_pop';

export interface NotificationPayload {
  kind: NotificationKind;
  title: string;
  body: string;
  senderName?: string;
  senderAvatar?: string;
  taskId?: string;
  channelId?: string;
  recipientId?: string;
  data?: any;
}

export interface ChatAlertBannerItem {
  id: string;
  targetId: string;
  targetType: 'channel' | 'dm';
  title: string;
  senderName: string;
  senderAvatar?: string;
  text: string;
  timestamp: string;
  unreadCountInTarget: number;
  isGroup?: boolean;
}

export interface ChatAlertBannerSummary {
  visible: boolean;
  totalUnread: number;
  headline: string;
  senderLabel: string;
  previewText: string;
  extraConversationsCount: number;
  primaryTargetId: string;
  primaryTargetType: 'channel' | 'dm';
  primarySenderAvatar?: string;
  latestMessageId: string;
  isGroup: boolean;
}

export const NOTIF_STORAGE_KEYS = {
  SOUND_ENABLED: 'swiftmynd_sound_enabled',
  CHAT_SOUND_ENABLED: 'swiftmynd_chat_sound_enabled',
  SOUND_VOLUME: 'swiftmynd_sound_volume',
  SYSTEM_NOTIF_ENABLED: 'swiftmynd_system_notif_enabled'
};

export const SOUND_SETTING_CHANGED_EVENT = 'swiftmynd:sound_setting_changed';
export const AUDIO_UNLOCK_CHANGED_EVENT = 'swiftmynd:audio_unlock_changed';

export interface ToneNote {
  freq: number;
  harmonicFreq?: number;
  startSec: number;
  durationSec: number;
  gain: number;
  wave?: OscillatorType;
}

/**
 * Distinct, loud, WhatsApp-inspired synthesized tone sequences.
 * All incoming tones include harmonics so they cut clearly through laptop & phone speakers.
 */
export const NOTIFICATION_TONE_SEQUENCES: Record<
  NotificationKind | 'chat_subtle' | 'chat_sent',
  ToneNote[]
> = {
  // Loud unmistakable WhatsApp-like rising double chime (E5 -> A5 -> C#6, repeated bright echo)
  chat: [
    { freq: 659.25, harmonicFreq: 1318.5, startSec: 0.0, durationSec: 0.16, gain: 0.68, wave: 'triangle' },
    { freq: 880.0, harmonicFreq: 1760.0, startSec: 0.09, durationSec: 0.22, gain: 0.78, wave: 'triangle' },
    { freq: 1108.73, harmonicFreq: 2217.46, startSec: 0.18, durationSec: 0.34, gain: 0.62, wave: 'sine' },
    // Second crisp follow-up tap so the team never misses it
    { freq: 880.0, harmonicFreq: 1760.0, startSec: 0.42, durationSec: 0.16, gain: 0.64, wave: 'triangle' },
    { freq: 1318.51, harmonicFreq: 2637.02, startSec: 0.51, durationSec: 0.38, gain: 0.72, wave: 'sine' }
  ],
  // Crisp short pop when viewing the same active chat room
  chat_subtle: [
    { freq: 740.0, harmonicFreq: 1480.0, startSec: 0.0, durationSec: 0.11, gain: 0.42, wave: 'sine' },
    { freq: 1046.5, startSec: 0.07, durationSec: 0.18, gain: 0.36, wave: 'sine' }
  ],
  // Subtle upward pop when sending your own message (just like WhatsApp send sound)
  chat_sent: [
    { freq: 523.25, startSec: 0.0, durationSec: 0.07, gain: 0.22, wave: 'sine' },
    { freq: 783.99, startSec: 0.05, durationSec: 0.11, gain: 0.2, wave: 'sine' }
  ],
  // Urgent bright dual bell for @mentions
  mention: [
    { freq: 987.77, harmonicFreq: 1975.53, startSec: 0.0, durationSec: 0.22, gain: 0.78, wave: 'triangle' },
    { freq: 1318.51, harmonicFreq: 2637.02, startSec: 0.11, durationSec: 0.32, gain: 0.85, wave: 'triangle' },
    { freq: 1318.51, harmonicFreq: 2637.02, startSec: 0.36, durationSec: 0.34, gain: 0.72, wave: 'sine' }
  ],
  // Ascending 3-note arpeggio for new tasks
  task: [
    { freq: 523.25, harmonicFreq: 1046.5, startSec: 0.0, durationSec: 0.22, gain: 0.65, wave: 'triangle' },
    { freq: 659.25, harmonicFreq: 1318.5, startSec: 0.09, durationSec: 0.25, gain: 0.72, wave: 'triangle' },
    { freq: 783.99, harmonicFreq: 1567.98, startSec: 0.18, durationSec: 0.35, gain: 0.78, wave: 'triangle' }
  ],
  meeting: [
    { freq: 698.46, harmonicFreq: 1396.91, startSec: 0.0, durationSec: 0.24, gain: 0.7, wave: 'triangle' },
    { freq: 932.33, harmonicFreq: 1864.66, startSec: 0.16, durationSec: 0.32, gain: 0.74, wave: 'triangle' }
  ],
  meeting_reminder: [
    { freq: 880.0, harmonicFreq: 1760.0, startSec: 0.0, durationSec: 0.2, gain: 0.78, wave: 'triangle' },
    { freq: 1174.66, harmonicFreq: 2349.32, startSec: 0.14, durationSec: 0.28, gain: 0.8, wave: 'triangle' }
  ],
  lead: [
    { freq: 587.33, harmonicFreq: 1174.66, startSec: 0.0, durationSec: 0.22, gain: 0.72, wave: 'triangle' },
    { freq: 880.0, harmonicFreq: 1760.0, startSec: 0.11, durationSec: 0.3, gain: 0.78, wave: 'triangle' }
  ]
};

/**
 * Clamp volume safely into [0.1, 1.0]. Defaults to 1.0 (LOUD) so the team always hears alerts clearly.
 */
export function clampNotificationVolume(vol: number): number {
  if (!Number.isFinite(vol)) return 1.0;
  return Math.max(0.1, Math.min(1.0, Number(vol.toFixed(2))));
}

export function getNotificationVolume(): number {
  if (typeof window === 'undefined') return 1.0;
  try {
    const saved = localStorage.getItem(NOTIF_STORAGE_KEYS.SOUND_VOLUME);
    if (saved === null) return 1.0;
    return clampNotificationVolume(parseFloat(saved));
  } catch {
    return 1.0;
  }
}

export function setNotificationVolume(volume: number): number {
  const clamped = clampNotificationVolume(volume);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(NOTIF_STORAGE_KEYS.SOUND_VOLUME, String(clamped));
      window.dispatchEvent(
        new CustomEvent(SOUND_SETTING_CHANGED_EVENT, {
          detail: { enabled: isSoundNotificationEnabled(), volume: clamped }
        })
      );
    } catch {}
  }
  return clamped;
}

// Check if sound is enabled (defaults to true; keeps legacy chat key in sync)
export function isSoundNotificationEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const saved = localStorage.getItem(NOTIF_STORAGE_KEYS.SOUND_ENABLED);
    if (saved !== null) return saved === 'true';
    const legacyChat = localStorage.getItem(NOTIF_STORAGE_KEYS.CHAT_SOUND_ENABLED);
    if (legacyChat !== null) return legacyChat === 'true';
    return true;
  } catch {
    return true;
  }
}

export function setSoundNotificationEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(NOTIF_STORAGE_KEYS.SOUND_ENABLED, String(enabled));
    localStorage.setItem(NOTIF_STORAGE_KEYS.CHAT_SOUND_ENABLED, String(enabled));
    window.dispatchEvent(
      new CustomEvent(SOUND_SETTING_CHANGED_EVENT, {
        detail: { enabled, volume: getNotificationVolume() }
      })
    );
  } catch {}
}

/**
 * Pure PCM 16-bit mono WAV generator for loud HTML5 <audio> fallback playback.
 * Guarantees crisp WhatsApp-like chime playback even if Web Audio API fails or is unavailable.
 */
export function generateNotificationWavBytes(
  toneKey: keyof typeof NOTIFICATION_TONE_SEQUENCES = 'chat',
  volume = 1.0,
  sampleRate = 22050
): Uint8Array {
  const notes = NOTIFICATION_TONE_SEQUENCES[toneKey] || NOTIFICATION_TONE_SEQUENCES.chat;
  const vol = clampNotificationVolume(volume);
  const totalSec = Math.max(...notes.map(n => n.startSec + n.durationSec)) + 0.06;
  const numSamples = Math.max(1, Math.ceil(totalSec * sampleRate));
  const dataSize = numSamples * 2; // 16-bit PCM
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  // Standard RIFF/WAVE header
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;

    for (const note of notes) {
      if (t >= note.startSec && t < note.startSec + note.durationSec) {
        const localT = t - note.startSec;
        const progress = localT / note.durationSec;
        // Fast punchy attack + smooth exponential bell decay
        const attack = Math.min(1, localT / 0.008);
        const decay = Math.exp(-progress * 4.2);
        const env = attack * decay * note.gain;

        const basePhase = 2 * Math.PI * note.freq * localT;
        let osc =
          note.wave === 'triangle'
            ? (2 / Math.PI) * Math.asin(Math.sin(basePhase))
            : Math.sin(basePhase);

        if (note.harmonicFreq) {
          osc = osc * 0.72 + Math.sin(2 * Math.PI * note.harmonicFreq * localT) * 0.28;
        }
        sample += osc * env;
      }
    }

    // Soft limiter so loud chimes stay crystal-clear without harsh clipping
    const limited = Math.tanh(sample * vol * 1.15);
    const int16 = Math.max(-32767, Math.min(32767, Math.round(limited * 32767)));
    view.setInt16(44 + i * 2, int16, true);
  }

  return new Uint8Array(buffer);
}

// Pure formatter for the Top-of-System Unread Chat Alert Banner
export function buildChatAlertBannerSummary(
  items: ChatAlertBannerItem[],
  totalUnread: number
): ChatAlertBannerSummary | null {
  const safeTotal = Math.max(0, Math.floor(Number(totalUnread) || 0));
  if (safeTotal <= 0) return null;

  const list = Array.isArray(items) ? items : [];
  const primary = list[0];

  if (!primary) {
    return {
      visible: true,
      totalUnread: safeTotal,
      headline:
        safeTotal === 1
          ? 'لديك رسالة جديدة في الشات'
          : `لديك ${safeTotal} رسائل جديدة غير مقروءة في الشات`,
      senderLabel: 'شات الفريق',
      previewText: 'اضغط لفتح المحادثات والرد الآن',
      extraConversationsCount: 0,
      primaryTargetId: 'general',
      primaryTargetType: 'channel',
      latestMessageId: `unread-${safeTotal}`,
      isGroup: true
    };
  }

  const isGroup = Boolean(primary.isGroup || primary.targetType === 'channel');
  const extraCount = Math.max(0, list.length - 1);
  const senderLabel = isGroup
    ? `${primary.title}${primary.senderName ? ` (${primary.senderName})` : ''}`
    : primary.senderName || primary.title;

  const headline =
    safeTotal === 1
      ? isGroup
        ? `رسالة جديدة في ${primary.title}`
        : `رسالة خاصة جديدة من ${primary.senderName || primary.title}`
      : `لديك ${safeTotal} رسائل غير مقروءة${extraCount > 0 ? ` في ${list.length} محادثات` : ''}`;

  return {
    visible: true,
    totalUnread: safeTotal,
    headline,
    senderLabel,
    previewText: primary.text || 'رسالة جديدة',
    extraConversationsCount: extraCount,
    primaryTargetId: primary.targetId,
    primaryTargetType: primary.targetType,
    primarySenderAvatar: primary.senderAvatar,
    latestMessageId: primary.id || `${primary.targetId}-${primary.timestamp}`,
    isGroup
  };
}

// Global cached AudioContext & Blob URLs for HTML5 fallback
let sharedAudioCtx: AudioContext | null = null;
const cachedWavUrls = new Map<string, string>();
let lastUnlockState = false;

export function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtxClass) return null;

  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtxClass();
  }
  return sharedAudioCtx;
}

export function isAudioUnlocked(): boolean {
  if (typeof window === 'undefined') return false;
  if (!sharedAudioCtx) return lastUnlockState;
  return sharedAudioCtx.state === 'running';
}

function notifyUnlockChange(unlocked: boolean): void {
  if (lastUnlockState === unlocked || typeof window === 'undefined') return;
  lastUnlockState = unlocked;
  try {
    window.dispatchEvent(new CustomEvent(AUDIO_UNLOCK_CHANGED_EVENT, { detail: { unlocked } }));
  } catch {}
}

/**
 * Unlocks the Web Audio API on user interaction (touch/click/keydown/pointerdown)
 * Essential for mobile browsers (iOS Safari & Android Chrome) and re-unlocks after tab switch.
 */
export function unlockAudioAutoplay(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'running') {
    notifyUnlockChange(true);
    return;
  }
  if (ctx.state === 'suspended') {
    ctx.resume()
      .then(() => {
        notifyUnlockChange(ctx.state === 'running');
      })
      .catch(() => {});
  }
}

if (typeof window !== 'undefined') {
  const handleUserGesture = () => {
    unlockAudioAutoplay();
  };
  window.addEventListener('pointerdown', handleUserGesture, { passive: true });
  window.addEventListener('click', handleUserGesture, { passive: true });
  window.addEventListener('touchstart', handleUserGesture, { passive: true });
  window.addEventListener('keydown', handleUserGesture, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && sharedAudioCtx?.state === 'suspended') {
      unlockAudioAutoplay();
    }
  });
}

function getWavBlobUrl(toneKey: keyof typeof NOTIFICATION_TONE_SEQUENCES, volume: number): string | null {
  if (typeof window === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') return null;
  const cacheKey = `${toneKey}-${volume}`;
  const existing = cachedWavUrls.get(cacheKey);
  if (existing) return existing;
  try {
    const wavBytes = generateNotificationWavBytes(toneKey, volume);
    const copy = new Uint8Array(wavBytes.byteLength);
    copy.set(wavBytes);
    const blob = new Blob([copy.buffer], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    cachedWavUrls.set(cacheKey, url);
    return url;
  } catch {
    return null;
  }
}

function playHtml5WavFallback(toneKey: keyof typeof NOTIFICATION_TONE_SEQUENCES, volume: number): boolean {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return false;
  try {
    const url = getWavBlobUrl(toneKey, volume);
    if (!url) return false;
    const audio = new Audio(url);
    audio.volume = clampNotificationVolume(volume);
    audio.preload = 'auto';
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {});
    }
    return true;
  } catch {
    return false;
  }
}

export interface PlayAudioOptions {
  force?: boolean;
  volume?: number;
  skipVibration?: boolean;
}

function playToneKey(
  toneKey: keyof typeof NOTIFICATION_TONE_SEQUENCES,
  vibrationKind: NotificationKind,
  options: PlayAudioOptions = {}
): boolean {
  if (!options.force && !isSoundNotificationEnabled()) return false;
  const volume = options.volume !== undefined ? clampNotificationVolume(options.volume) : getNotificationVolume();

  let played = false;
  try {
    const ctx = getAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        ctx.resume()
          .then(() => {
            notifyUnlockChange(ctx.state === 'running');
          })
          .catch(() => {});
      }

      const now = ctx.currentTime;
      const notes = NOTIFICATION_TONE_SEQUENCES[toneKey] || NOTIFICATION_TONE_SEQUENCES.chat;

      // DynamicsCompressor + Master Gain keeps audio LOUD and clear without speaker distortion
      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(volume, now);

      if (typeof ctx.createDynamicsCompressor === 'function') {
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-16, now);
        compressor.knee.setValueAtTime(12, now);
        compressor.ratio.setValueAtTime(6, now);
        compressor.attack.setValueAtTime(0.003, now);
        compressor.release.setValueAtTime(0.18, now);
        compressor.connect(masterGain);
        masterGain.connect(ctx.destination);

        notes.forEach(note => {
          const osc = ctx.createOscillator();
          const noteGain = ctx.createGain();
          osc.type = note.wave || 'triangle';
          osc.frequency.setValueAtTime(note.freq, now + note.startSec);

          noteGain.gain.setValueAtTime(0.0001, now + note.startSec);
          noteGain.gain.linearRampToValueAtTime(note.gain, now + note.startSec + 0.012);
          noteGain.gain.exponentialRampToValueAtTime(0.0001, now + note.startSec + note.durationSec);

          osc.connect(noteGain);
          noteGain.connect(compressor);

          osc.start(now + note.startSec);
          osc.stop(now + note.startSec + note.durationSec + 0.02);

          if (note.harmonicFreq) {
            const harmOsc = ctx.createOscillator();
            const harmGain = ctx.createGain();
            harmOsc.type = 'sine';
            harmOsc.frequency.setValueAtTime(note.harmonicFreq, now + note.startSec);

            harmGain.gain.setValueAtTime(0.0001, now + note.startSec);
            harmGain.gain.linearRampToValueAtTime(note.gain * 0.35, now + note.startSec + 0.01);
            harmGain.gain.exponentialRampToValueAtTime(0.0001, now + note.startSec + note.durationSec * 0.9);

            harmOsc.connect(harmGain);
            harmGain.connect(compressor);
            harmOsc.start(now + note.startSec);
            harmOsc.stop(now + note.startSec + note.durationSec + 0.02);
          }
        });
      } else {
        masterGain.connect(ctx.destination);
        notes.forEach(note => {
          const osc = ctx.createOscillator();
          const noteGain = ctx.createGain();
          osc.type = note.wave || 'triangle';
          osc.frequency.setValueAtTime(note.freq, now + note.startSec);
          noteGain.gain.setValueAtTime(0.0001, now + note.startSec);
          noteGain.gain.linearRampToValueAtTime(note.gain, now + note.startSec + 0.012);
          noteGain.gain.exponentialRampToValueAtTime(0.0001, now + note.startSec + note.durationSec);
          osc.connect(noteGain);
          noteGain.connect(masterGain);
          osc.start(now + note.startSec);
          osc.stop(now + note.startSec + note.durationSec + 0.02);
        });
      }

      played = ctx.state === 'running';
    }
  } catch (err) {
    console.warn('[Notifications] Web Audio play error:', err);
  }

  // Fallback to HTML5 WAV <audio> at full volume if AudioContext isn't running yet or failed
  if (!played) {
    const fallbackStarted = playHtml5WavFallback(toneKey, volume);
    played = played || fallbackStarted;
  }

  if (!options.skipVibration) {
    triggerVibration(vibrationKind);
  }
  return played;
}

/**
 * Plays a loud, distinctive WhatsApp-inspired chime for incoming notifications.
 */
export function playAudioNotification(
  kind: NotificationKind = 'chat',
  options: PlayAudioOptions = {}
): boolean {
  const toneKey: keyof typeof NOTIFICATION_TONE_SEQUENCES =
    kind in NOTIFICATION_TONE_SEQUENCES ? (kind as keyof typeof NOTIFICATION_TONE_SEQUENCES) : 'chat';
  return playToneKey(toneKey, kind, options);
}

/**
 * Plays WhatsApp-style chat sounds:
 * - 'incoming_loud': full loud double-chime for incoming messages anywhere on the system
 * - 'subtle_pop': crisp pop when the user is already inside the exact active conversation
 * - 'sent_pop': soft upward blip when sending your own message
 */
export function playChatIncomingSound(
  variant: ChatSoundVariant = 'incoming_loud',
  options: PlayAudioOptions = {}
): boolean {
  if (variant === 'sent_pop') {
    return playToneKey('chat_sent', 'chat', { ...options, skipVibration: true });
  }
  if (variant === 'subtle_pop') {
    return playToneKey('chat_subtle', 'chat', options);
  }
  return playToneKey('chat', 'chat', options);
}

/**
 * Mobile Haptic Vibration Pattern
 */
export function triggerVibration(kind: NotificationKind): void {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      if (kind === 'task') {
        navigator.vibrate([120, 60, 120]);
      } else if (kind === 'mention') {
        navigator.vibrate([180, 50, 140, 50, 180]);
      } else {
        navigator.vibrate([140, 60, 140]);
      }
    } catch {}
  }
}

/**
 * Request Browser/Mobile System Notification Permission
 */
export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }

  unlockAudioAutoplay();

  try {
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      localStorage.setItem(NOTIF_STORAGE_KEYS.SYSTEM_NOTIF_ENABLED, 'true');
    }
    return permission;
  } catch (err) {
    console.warn('[Notifications] Error requesting permission:', err);
    return Notification.permission;
  }
}

/**
 * Gets current notification permission status
 */
export function getNotificationPermissionStatus(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

/**
 * Formats notification display header based on kind
 */
export function formatNotificationHeader(kind: NotificationKind, senderName?: string): string {
  if (kind === 'task') {
    return '📋 مهمة جديدة لك في سويفت مايند';
  }
  if (kind === 'mention') {
    return `🔔 منشن لك من ${senderName || 'أحد أعضاء الفريق'}`;
  }
  return `💬 رسالة جديدة من ${senderName || 'عضو في الفريق'}`;
}

/**
 * Dispatches a native System Push Notification (Mobile / PC)
 * + Loud Audio Chime + In-App Live Toast Event
 */
export function triggerUniversalNotification(payload: NotificationPayload): void {
  // 1. Play Loud Audio Alert & Haptic
  if (payload.kind === 'chat') {
    playChatIncomingSound('incoming_loud');
  } else {
    playAudioNotification(payload.kind);
  }

  // 2. Dispatch in-app live custom event for the Floating Toast Banner
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('swiftmynd:universal_notification', { detail: payload })
    );
  }

  // 3. Trigger Native System Notification (Mobile & Desktop)
  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      const header = payload.title || formatNotificationHeader(payload.kind, payload.senderName);
      const options: NotificationOptions = {
        body: payload.body,
        icon: payload.senderAvatar || '/assets/aistudio/PROFILE2_3fe3b3a5.png',
        badge: '/assets/aistudio/PROFILE2_3fe3b3a5.png',
        tag: `swiftmynd-${payload.kind}-${Date.now()}`,
        dir: 'rtl',
        lang: 'ar',
        requireInteraction: payload.kind === 'chat' || payload.kind === 'mention'
      };

      // Try Service Worker notification first (best on mobile/PWA)
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.ready
          .then(reg => {
            reg.showNotification(header, options).catch(() => {
              const notif = new Notification(header, options);
              notif.onclick = () => {
                window.focus();
                notif.close();
              };
            });
          })
          .catch(() => {
            const notif = new Notification(header, options);
            notif.onclick = () => {
              window.focus();
              notif.close();
            };
          });
      } else {
        const notif = new Notification(header, options);
        notif.onclick = () => {
          window.focus();
          notif.close();
        };
      }
    } catch (e) {
      console.warn('[Notifications] System notification failed:', e);
    }
  }
}

/**
 * Strips subscription amounts and prices from notification messages for non-admin employees.
 * Guarantees that employees never see contract/subscription values in notifications.
 */
export function sanitizeNotificationMessageForEmployee(message?: string | null, isManager: boolean = false): string {
  if (!message) return '';
  if (isManager) return message;
  return message
    .replace(/[.،,؛]?\s*(القيمة|قيمة العقد|قيمة الاشتراك|المبلغ|المبلغ المستحق)\s*:\s*[\d,.]+\s*(ج\.م|ر\.س|\$|USD|EGP|دولار|جنيه)?\s*[.،,؛]?/gi, '. ')
    .replace(/\s{2,}/g, ' ')
    .replace(/\.\s*\./g, '.')
    .replace(/\s+\./g, '.')
    .trim();
}

/**
 * Strips subscription amounts and prices from notification titles for non-admin employees.
 */
export function sanitizeNotificationTitleForEmployee(title?: string | null, isManager: boolean = false): string {
  if (!title) return '';
  if (isManager) return title;
  return title
    .replace(/[.،,؛]?\s*(القيمة|قيمة العقد|قيمة الاشتراك|المبلغ|المبلغ المستحق)\s*:\s*[\d,.]+\s*(ج\.م|ر\.س|\$|USD|EGP|دولار|جنيه)?\s*[.،,؛]?/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
