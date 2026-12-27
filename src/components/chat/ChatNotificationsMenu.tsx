import React, { useState, useRef, useEffect } from 'react';
import { MessagesSquare, Users, CheckCheck, ArrowLeft, Volume2, VolumeX } from 'lucide-react';
import { useChat } from '../../context/ChatContext';
import { useCRM } from '../../context/CRMContext';
import {
  playChatIncomingSound,
  unlockAudioAutoplay
} from '../../utils/notificationSystem';

function formatNotifTime(isoString?: string): string {
  if (!isoString) return '';
  try {
    const d = new Date(isoString);
    const now = new Date();
    if (d.toDateString() === now.toDateString()) {
      return d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
    }
    const yesterday = new Date(now.getTime() - 86400000);
    if (d.toDateString() === yesterday.toDateString()) return 'أمس';
    return d.toLocaleDateString('ar-EG', { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

export const ChatNotificationsMenu: React.FC = () => {
  const {
    unreadCount,
    unreadChatNotifications,
    setActiveChat,
    markAllChatAsRead,
    soundEnabled,
    setSoundEnabled
  } = useChat();
  const { activeTab, setActiveTab } = useCRM();

  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const handleOpenChatItem = (targetId: string, targetType: 'channel' | 'dm') => {
    setActiveChat(targetId, targetType);
    setActiveTab('chat');
    setIsOpen(false);
  };

  const handleOpenFullChat = () => {
    setActiveTab('chat');
    setIsOpen(false);
  };

  return (
    <div className="relative shrink-0" ref={menuRef}>
      <button
        type="button"
        data-testid="chat-notifications-btn"
        onClick={() => setIsOpen(prev => !prev)}
        aria-label={unreadCount > 0 ? `إشعارات الشات (${unreadCount} رسالة جديدة)` : 'إشعارات الشات'}
        className={`flex items-center justify-center p-1.5 rounded-lg transition-all cursor-pointer relative shrink-0 ${
          unreadCount > 0
            ? 'text-emerald-800 bg-emerald-100 ring-2 ring-emerald-400 shadow-xs'
            : activeTab === 'chat' || isOpen
            ? 'text-emerald-700 bg-emerald-50 ring-1 ring-emerald-200'
            : 'text-slate-500 hover:text-emerald-700 hover:bg-emerald-50/70'
        }`}
        title={unreadCount > 0 ? `إشعارات رسائل الشات (${unreadCount} رسالة جديدة)` : 'إشعارات رسائل الشات (Team Chat Notifications)'}
      >
        <MessagesSquare className={`w-4 h-4 ${unreadCount > 0 ? 'animate-pulse text-emerald-700' : ''}`} />
        {unreadCount > 0 && (
          <span
            data-testid="chat-notifications-badge"
            className="min-w-[19px] h-[19px] px-1 bg-rose-600 text-white rounded-full absolute -top-2 -right-2 text-[10px] font-black tabular-nums flex items-center justify-center shadow-sm ring-2 ring-white animate-pulse"
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          data-testid="chat-notifications-popover"
          className="fixed sm:absolute left-2 right-2 sm:right-auto sm:left-0 top-14 sm:top-9 w-auto sm:w-80 max-w-sm bg-white text-slate-800 rounded-xl shadow-2xl border border-slate-200 overflow-hidden z-50 text-xs animate-in fade-in"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-3 py-2.5 bg-gradient-to-l from-emerald-50 to-teal-50 border-b border-emerald-100">
            <span className="font-extrabold text-emerald-950 flex items-center gap-1.5">
              <MessagesSquare className="w-4 h-4 text-[#00a884]" />
              <span>إشعارات الشات</span>
              {unreadCount > 0 && (
                <span className="bg-[#00a884] text-white text-[10px] font-black px-1.5 py-0.5 rounded-full">
                  {unreadCount}
                </span>
              )}
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllChatAsRead}
                className="text-[#00a884] hover:text-emerald-900 hover:underline text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>تحديد الكل كمقروء</span>
              </button>
            )}
          </div>

          {/* Sound Controls & Test */}
          <div className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 border-b border-slate-100">
            <button
              type="button"
              onClick={() => {
                unlockAudioAutoplay();
                const next = !soundEnabled;
                setSoundEnabled(next);
                if (next) playChatIncomingSound('incoming_loud', { force: true });
              }}
              className={`flex items-center gap-1.5 text-[11px] font-bold cursor-pointer transition-colors ${
                soundEnabled ? 'text-emerald-800 hover:text-emerald-950' : 'text-rose-700 hover:text-rose-900'
              }`}
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{soundEnabled ? 'صوت الرسائل العالي مفعّل' : 'الصوت مكتوم — اضغط للتشغيل'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                unlockAudioAutoplay();
                playChatIncomingSound('incoming_loud', { force: true });
              }}
              className="px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black cursor-pointer transition-colors shrink-0"
            >
              تجربة الرنة
            </button>
          </div>

          {/* Unread List */}
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
            {unreadChatNotifications.length === 0 ? (
              <div className="py-8 px-4 text-center space-y-1.5">
                <div className="w-10 h-10 mx-auto rounded-full bg-emerald-50 text-[#00a884] flex items-center justify-center">
                  <MessagesSquare className="w-5 h-5" />
                </div>
                <div className="font-bold text-slate-700">لا توجد رسائل شات غير مقروءة</div>
                <div className="text-[11px] text-slate-400">ستظهر لك هنا أي رسالة خاصة أو جروب جديدة فوراً</div>
              </div>
            ) : (
              unreadChatNotifications.map(item => (
                <button
                  key={`${item.targetType}-${item.targetId}`}
                  type="button"
                  onClick={() => handleOpenChatItem(item.targetId, item.targetType)}
                  className="w-full text-right px-3 py-2.5 hover:bg-emerald-50/70 transition-colors flex items-start gap-2.5 cursor-pointer"
                >
                  {item.targetType === 'dm' && item.senderAvatar ? (
                    <img
                      src={item.senderAvatar}
                      alt={item.senderName}
                      className="w-9 h-9 rounded-full object-cover border border-emerald-200 shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                      {item.isGroup || item.targetType === 'channel' ? (
                        <Users className="w-4 h-4" />
                      ) : (
                        <span className="font-black text-xs">{item.title.slice(0, 2)}</span>
                      )}
                    </div>
                  )}

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-black text-slate-900 truncate">{item.title}</span>
                      <span className="text-[10px] text-slate-400 shrink-0" dir="ltr">
                        {formatNotifTime(item.timestamp)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p className="text-[11px] text-slate-600 truncate">
                        {item.targetType === 'channel' ? `${item.senderName}: ` : ''}
                        {item.text}
                      </p>
                      <span className="min-w-4 h-4 px-1 bg-[#00a884] text-white text-[9px] font-black rounded-full flex items-center justify-center shrink-0">
                        {item.unreadCountInTarget}
                      </span>
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>

          {/* Footer */}
          <button
            type="button"
            onClick={handleOpenFullChat}
            className="w-full py-2.5 px-3 bg-slate-50 hover:bg-emerald-50 border-t border-slate-100 text-emerald-800 font-extrabold text-[11px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <span>فتح الشات بالكامل</span>
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
