import React from 'react';
import { MessagesSquare } from 'lucide-react';
import { useChat } from '../../context/ChatContext';
import { useCRM } from '../../context/CRMContext';

/**
 * Floating bottom-left Chat launcher button on desktop & tablet so users always
 * see their unread WhatsApp-style chat badge from any screen in the system.
 */
export const FloatingChatButton: React.FC = () => {
  const { unreadCount } = useChat();
  const { activeTab, setActiveTab } = useCRM();

  if (activeTab === 'chat') return null;

  return (
    <button
      type="button"
      onClick={() => setActiveTab('chat')}
      aria-label={
        unreadCount > 0
          ? `فتح الدردشة (${unreadCount} رسائل غير مقروءة)`
          : 'فتح دردشة الفريق'
      }
      title="دردشة الفريق (واتساب العمل)"
      className="hidden md:flex fixed bottom-10 left-5 z-40 items-center gap-2 px-4 py-3 rounded-full bg-[#00a884] hover:bg-[#008f70] text-white shadow-[0_8px_24px_rgba(0,168,132,0.4)] transition-all hover:scale-105 active:scale-95 cursor-pointer"
    >
      <div className="relative">
        <MessagesSquare className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="min-w-5 h-5 px-1.5 bg-rose-600 text-white rounded-full text-[11px] font-black absolute -top-3 -right-3 flex items-center justify-center shadow-md ring-2 ring-white animate-pulse">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </div>
      <span className="text-xs font-extrabold whitespace-nowrap">
        {unreadCount > 0 ? `رسائل جديدة (${unreadCount})` : 'الشات'}
      </span>
    </button>
  );
};
