import React, { useMemo, useState, useEffect } from 'react';
import { MessagesSquare, Volume2, VolumeX, ArrowLeft, X, Users } from 'lucide-react';
import { useChat } from '../../context/ChatContext';
import { useCRM } from '../../context/CRMContext';
import {
  buildChatAlertBannerSummary,
  isSoundNotificationEnabled,
  setSoundNotificationEnabled,
  playChatIncomingSound,
  SOUND_SETTING_CHANGED_EVENT,
  unlockAudioAutoplay
} from '../../utils/notificationSystem';

/**
 * Prominent top-of-system alert strip shown to every team member whenever
 * unread chat messages are waiting so no message is ever missed on desktop or mobile.
 */
export const TopChatAlertBanner: React.FC = () => {
  const { unreadCount, unreadChatNotifications, setActiveChat } = useChat();
  const { activeTab, setActiveTab } = useCRM();

  const [dismissedSignature, setDismissedSignature] = useState<string | null>(null);
  const [soundOn, setSoundOn] = useState<boolean>(() => isSoundNotificationEnabled());

  useEffect(() => {
    const syncSound = (e: Event) => {
      const detail = (e as CustomEvent<{ enabled?: boolean }>).detail;
      if (typeof detail?.enabled === 'boolean') {
        setSoundOn(detail.enabled);
      } else {
        setSoundOn(isSoundNotificationEnabled());
      }
    };
    window.addEventListener(SOUND_SETTING_CHANGED_EVENT, syncSound);
    return () => window.removeEventListener(SOUND_SETTING_CHANGED_EVENT, syncSound);
  }, []);

  const summary = useMemo(
    () => buildChatAlertBannerSummary(unreadChatNotifications, unreadCount),
    [unreadChatNotifications, unreadCount]
  );

  // Re-appear automatically the instant a newer message or different unread count arrives
  const currentSignature = summary ? `${summary.totalUnread}:${summary.latestMessageId}` : null;

  useEffect(() => {
    if (!currentSignature) {
      setDismissedSignature(null);
    }
  }, [currentSignature]);

  if (!summary || activeTab === 'chat') return null;
  if (dismissedSignature && dismissedSignature === currentSignature) return null;

  const handleOpenMessage = () => {
    unlockAudioAutoplay();
    setActiveChat(summary.primaryTargetId, summary.primaryTargetType);
    setActiveTab('chat');
  };

  const handleSoundAction = () => {
    unlockAudioAutoplay();
    if (!soundOn) {
      setSoundNotificationEnabled(true);
      setSoundOn(true);
    }
    playChatIncomingSound('incoming_loud', { force: true });
  };

  return (
    <div
      dir="rtl"
      role="alert"
      data-testid="top-chat-alert-banner"
      className="relative bg-emerald-600 text-white border-b border-emerald-700 px-2.5 sm:px-4 py-1.5 shadow-md shrink-0 z-30 transition-all"
    >
      <div className="max-w-full mx-auto flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
        {/* Right: pulsing icon + count + sender + preview */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className="relative shrink-0">
            {!summary.isGroup && summary.primarySenderAvatar ? (
              <img
                src={summary.primarySenderAvatar}
                alt={summary.senderLabel}
                className="w-8 h-8 rounded-full object-cover ring-2 ring-white/80"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-white/15 border border-white/30 flex items-center justify-center">
                {summary.isGroup ? (
                  <Users className="w-4 h-4 text-white" />
                ) : (
                  <MessagesSquare className="w-4 h-4 text-white" />
                )}
              </div>
            )}
            <span className="min-w-[18px] h-[18px] px-1 bg-rose-600 text-white text-[10px] font-black tabular-nums rounded-full absolute -top-1.5 -right-1.5 flex items-center justify-center ring-2 ring-emerald-600 animate-pulse">
              {summary.totalUnread > 99 ? '99+' : summary.totalUnread}
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-black text-xs sm:text-[13px] leading-tight">
                {summary.headline}
              </span>
              {summary.extraConversationsCount > 0 && (
                <span className="text-[10px] font-bold bg-emerald-800/70 px-1.5 py-0.5 rounded-md">
                  +{summary.extraConversationsCount} أخرى
                </span>
              )}
            </div>
            <p className="text-[11px] text-emerald-50 truncate leading-snug">
              <strong className="font-extrabold text-white">{summary.senderLabel}:</strong>{' '}
              {summary.previewText}
            </p>
          </div>
        </div>

        {/* Left: loud sound replay / enable + open chat CTA + dismiss */}
        <div className="flex items-center gap-1.5 shrink-0 w-full sm:w-auto justify-end">
          <button
            type="button"
            onClick={handleSoundAction}
            aria-label={soundOn ? 'تشغيل صوت رسالة الشات العالي' : 'تفعيل صوت رسائل الشات العالي'}
            title={soundOn ? 'تشغيل صوت رسالة الشات (زي الواتساب)' : 'تفعيل وتشغيل الصوت العالي'}
            className={`px-2 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer border ${
              soundOn
                ? 'bg-emerald-700/80 hover:bg-emerald-800 border-emerald-400/50 text-white'
                : 'bg-rose-600 hover:bg-rose-700 border-rose-300 text-white animate-pulse'
            }`}
          >
            {soundOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>{soundOn ? 'تشغيل الصوت' : 'تفعيل الصوت'}</span>
          </button>

          <button
            type="button"
            data-testid="top-chat-alert-open-btn"
            onClick={handleOpenMessage}
            className="px-3 py-1 bg-white hover:bg-emerald-50 text-emerald-800 rounded-lg text-xs font-black flex items-center gap-1 shadow-xs active:scale-95 transition-all cursor-pointer"
          >
            <span>فتح الرسالة والرد</span>
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setDismissedSignature(currentSignature)}
            aria-label="إخفاء تنبيه الرسائل مؤقتاً"
            title="إخفاء مؤقت (سيعود عند وصول رسالة جديدة)"
            className="p-1 text-emerald-100 hover:text-white hover:bg-emerald-700 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
