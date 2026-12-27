import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  MessageSquare,
  MessagesSquare,
  Send,
  Smile,
  Paperclip,
  Search,
  Hash,
  Users,
  Plus,
  X,
  Reply,
  Trash2,
  Bell,
  BellOff,
  Image as ImageIcon,
  FileText,
  Check,
  CheckCheck,
  ChevronRight,
  Lock,
  Info,
  Eye,
  Download,
  Upload,
  Bookmark,
  Edit3,
  CalendarClock,
  Volume2
} from 'lucide-react';
import { useChat } from '../../context/ChatContext';
import { useCRM } from '../../context/CRMContext';
import { ChatMessage, TeamMember, ChatAttachment, ChatChannel } from '../../types/crm';
import {
  buildAllTeamConversations,
  getVisibleTeamMembersForUser,
  getVisibleMessagesForChat,
  getMessageReceiptState,
  getLastMessageForTarget,
  getUnreadCountForMember,
  isSameUserId,
  sortChatMembersByActivity,
  sortChatChannelsByActivity
} from '../../utils/chatSecurity';
import {
  prepareChatAttachment,
  prepareAudioAttachment,
  getFileCategory,
  getFileCategoryMeta,
  downloadChatAttachment,
  extractPastedImageFiles
} from '../../utils/chatFiles';
import {
  CreateGroupModal,
  CreateSelfChatModal,
  GroupInfoModal,
  MessageInfoModal,
  ImageLightboxModal
} from './TeamChatModals';
import { VoiceNoteRecorder, VoiceNotePlayer } from './VoiceNoteComponents';
import {
  DailyDigestControlsModal,
  loadAutoDigestSettings,
  AUTO_DIGEST_SENT_LOG_KEY
} from './DailyDigestControlsModal';
import { buildDailyChatDigestMessage, getTodayIsoDate } from '../../utils/swiftSmartFeatures';
import { playChatIncomingSound, unlockAudioAutoplay } from '../../utils/notificationSystem';

const QUICK_EMOJIS = ['👍', '❤️', '🔥', '👏', '🎉', '🚀', '🙌', '💡', '✅', '😂', '💯', '🌸'];

const SENDER_NAME_COLORS = [
  'text-emerald-700',
  'text-blue-700',
  'text-purple-700',
  'text-amber-700',
  'text-rose-700',
  'text-teal-700',
  'text-indigo-700'
];

function getSenderColor(senderId: string): string {
  let hash = 0;
  for (let i = 0; i < senderId.length; i++) {
    hash = senderId.charCodeAt(i) + ((hash << 5) - hash);
  }
  return SENDER_NAME_COLORS[Math.abs(hash) % SENDER_NAME_COLORS.length];
}

function formatSidebarTime(isoString?: string): string {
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

function formatMessagePreview(msg: ChatMessage | null, currentUserId?: string): string {
  if (!msg) return '';
  const prefix = currentUserId && isSameUserId(msg.senderId, currentUserId) ? 'أنت: ' : '';
  if (msg.isSystem) return msg.text;
  if (msg.text) return `${prefix}${msg.text}`;
  if (msg.attachments && msg.attachments.length > 0) {
    const att = msg.attachments[0];
    if (att.type === 'image') return `${prefix}📷 صورة`;
    if (att.type === 'audio') return `${prefix}🎤 رسالة صوتية`;
    return `${prefix}📎 ${att.name}`;
  }
  return `${prefix}رسالة`;
}

export const TeamChatView: React.FC = () => {
  const {
    visibleChannels,
    messages,
    activeChatId,
    activeChatType,
    activeChannel,
    activeIsSelfChat,
    setActiveChat,
    sendMessage,
    editMessage,
    addReaction,
    deleteMessage,
    createGroup,
    createSelfChatChannel,
    updateChannel,
    deleteChannel,
    addChannelMembers,
    removeChannelMember,
    clearAllMessages,
    clearCurrentChat,
    unreadCount,
    unreadPerTarget,
    soundEnabled,
    setSoundEnabled,
    activeTargetName,
    activeTargetAvatar,
    activeTargetRole,
    activeTargetStatus
  } = useChat();

  const {
    currentUser,
    team,
    isManager,
    impersonateUser,
    tasks,
    attendanceRecords,
    seoDailyEntries,
    seoTeamMemberIds
  } = useCRM();

  // Local UI state
  const [inputText, setInputText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'groups' | 'dms' | 'me' | 'audit'>('all');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [editingMessage, setEditingMessage] = useState<ChatMessage | null>(null);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState<ChatAttachment[]>([]);
  const [isUploadingFiles, setIsUploadingFiles] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ fileName: string; percent: number } | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);

  // Modals
  const [showNewGroupModal, setShowNewGroupModal] = useState(false);
  const [showNewSelfModal, setShowNewSelfModal] = useState(false);
  const [groupInfoChannel, setGroupInfoChannel] = useState<ChatChannel | null>(null);
  const [messageInfoTarget, setMessageInfoTarget] = useState<ChatMessage | null>(null);
  const [lightboxAttachment, setLightboxAttachment] = useState<{ url: string; name: string; size?: string } | null>(null);
  const [showClearConfirmModal, setShowClearConfirmModal] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [showDigestModal, setShowDigestModal] = useState(false);

  const [isMobileListVisible, setIsMobileListVisible] = useState(true);
  const [showMentionMenu, setShowMentionMenu] = useState(false);
  const [mentionQuery, setMentionQuery] = useState('');

  // Admin Supervisor / Audit Mode
  const [adminSupervisorMode, setAdminSupervisorMode] = useState<boolean>(false);
  const [selectedAuditPairKey, setSelectedAuditPairKey] = useState<string | null>(null);
  const [supervisorFilterMemberA, setSupervisorFilterMemberA] = useState<string>('all');
  const [supervisorFilterMemberB, setSupervisorFilterMemberB] = useState<string>('all');

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  const scrollToBottom = () => {
    const el = messagesContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages.length, activeChatId, adminSupervisorMode, selectedAuditPairKey]);

  // Automated morning/evening team chat digest (runs once per slot when enabled by manager)
  useEffect(() => {
    if (!isManager || !currentUser?.id) return;
    const settings = loadAutoDigestSettings();
    if (!settings.enabled) return;

    const hour = new Date().getHours();
    const slot: 'morning' | 'evening' | null =
      hour >= 9 && hour < 15 && settings.morningEnabled
        ? 'morning'
        : hour >= 17 && settings.eveningEnabled
        ? 'evening'
        : null;
    if (!slot) return;

    const todayKey = `${getTodayIsoDate()}-${slot}`;
    let sentLog: Record<string, boolean> = {};
    try {
      sentLog = JSON.parse(localStorage.getItem(AUTO_DIGEST_SENT_LOG_KEY) || '{}') || {};
    } catch {}
    if (sentLog[todayKey]) return;

    const digest = buildDailyChatDigestMessage({
      slot,
      todayStr: getTodayIsoDate(),
      tasks,
      team,
      attendanceRecords,
      seoDailyEntries,
      seoTeamMemberIds,
      includePrivateTasks: settings.sendToSelfOnly
    });

    sentLog[todayKey] = true;
    try {
      localStorage.setItem(AUTO_DIGEST_SENT_LOG_KEY, JSON.stringify(sentLog));
    } catch {}

    sendMessage({
      text: digest.formattedMessage,
      ...(settings.sendToSelfOnly
        ? { recipientId: currentUser.id, isSelfChat: true }
        : { channelId: settings.targetChannelId || 'general' })
    }).catch(() => {});
  }, [isManager, currentUser?.id]);

  const handleSelectChat = (id: string, type: 'channel' | 'dm') => {
    setAdminSupervisorMode(false);
    if (filterType === 'audit') setFilterType('all');
    setActiveChat(id, type);
    setIsMobileListVisible(false);
    setReplyingTo(null);
    setEditingMessage(null);
    setUploadError(null);
  };

  const handleSelectAuditPair = (pairKey: string) => {
    setSelectedAuditPairKey(pairKey);
    setAdminSupervisorMode(true);
    setIsMobileListVisible(false);
    setReplyingTo(null);
    setEditingMessage(null);
  };

  // Split visible channels into Public Channels, Custom Team Groups, and Private Self-Chats
  const { publicChannels, teamGroups, selfChatChannels } = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matches = (c: ChatChannel) =>
      !q ||
      c.name.toLowerCase().includes(q) ||
      (c.description || '').toLowerCase().includes(q);

    return {
      publicChannels: sortChatChannelsByActivity({
        channels: visibleChannels.filter(c => !c.isGroup && !c.isSelfChat && matches(c)),
        messages,
        unreadPerTarget,
        currentUserId: currentUser?.id
      }),
      teamGroups: sortChatChannelsByActivity({
        channels: visibleChannels.filter(c => c.isGroup && !c.isSelfChat && matches(c)),
        messages,
        unreadPerTarget,
        currentUserId: currentUser?.id
      }),
      selfChatChannels: sortChatChannelsByActivity({
        channels: visibleChannels.filter(c => c.isSelfChat && matches(c)),
        messages,
        unreadPerTarget,
        currentUserId: currentUser?.id
      })
    };
  }, [visibleChannels, searchQuery, messages, unreadPerTarget, currentUser?.id]);

  // All 1-on-1 conversations for Admin audit mode (strictly excludes self-chats!)
  const allTeamConversations = useMemo(() => {
    if (!isManager) return [];
    let list = buildAllTeamConversations({ messages, team });
    if (supervisorFilterMemberA !== 'all') {
      list = list.filter(c => isSameUserId(c.memberA.id, supervisorFilterMemberA) || isSameUserId(c.memberB.id, supervisorFilterMemberA));
    }
    if (supervisorFilterMemberB !== 'all') {
      list = list.filter(c => isSameUserId(c.memberA.id, supervisorFilterMemberB) || isSameUserId(c.memberB.id, supervisorFilterMemberB));
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        c =>
          c.memberA.name.toLowerCase().includes(q) ||
          c.memberB.name.toLowerCase().includes(q) ||
          (c.lastMessage?.text || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [isManager, messages, team, supervisorFilterMemberA, supervisorFilterMemberB, searchQuery]);

  useEffect(() => {
    if (adminSupervisorMode && !selectedAuditPairKey && allTeamConversations.length > 0) {
      setSelectedAuditPairKey(allTeamConversations[0].pairKey);
    }
  }, [adminSupervisorMode, selectedAuditPairKey, allTeamConversations]);

  const activeAuditConversation = useMemo(() => {
    if (!adminSupervisorMode || !selectedAuditPairKey) return null;
    return allTeamConversations.find(c => c.pairKey === selectedAuditPairKey) || null;
  }, [adminSupervisorMode, selectedAuditPairKey, allTeamConversations]);

  // Visible messages in current pane
  const activeMessages = useMemo(() => {
    if (!currentUser) return [];
    return getVisibleMessagesForChat({
      messages,
      currentUser,
      activeChatId,
      activeChatType,
      channels: visibleChannels,
      isAuditMode: isManager && (adminSupervisorMode || filterType === 'audit'),
      auditPair: activeAuditConversation
        ? {
            memberAId: activeAuditConversation.memberA.id,
            memberBId: activeAuditConversation.memberB.id
          }
        : null
    });
  }, [messages, currentUser, activeChatId, activeChatType, visibleChannels, isManager, adminSupervisorMode, filterType, activeAuditConversation]);

  // Displayed team members in DM section
  const filteredTeamMembers = useMemo(() => {
    const visible = getVisibleTeamMembersForUser({
      team,
      currentUser,
      messages,
      activeChatId,
      activeChatType,
      searchQuery,
      includeAllTeam: true
    });
    return sortChatMembersByActivity({
      members: visible,
      messages,
      unreadPerTarget,
      currentUserId: currentUser?.id
    });
  }, [team, currentUser, messages, activeChatId, activeChatType, searchQuery, unreadPerTarget]);

  // Default "Me" self-chat last message
  const defaultSelfLastMsg = useMemo(() => {
    if (!currentUser) return null;
    return getLastMessageForTarget({
      messages,
      targetId: currentUser.id,
      type: 'dm',
      currentUserId: currentUser.id
    });
  }, [messages, currentUser]);

  // Handle Send or Save Edit
  const handleSend = async () => {
    if (editingMessage) {
      const clean = inputText.trim();
      if (!clean) return;
      const targetId = editingMessage.id;
      setEditingMessage(null);
      setInputText('');
      setShowEmojiPicker(false);
      setShowMentionMenu(false);
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
      await editMessage(targetId, clean);
      return;
    }

    if ((!inputText.trim() && pendingAttachments.length === 0) || isUploadingFiles) return;

    const replyPreviewText = replyingTo
      ? replyingTo.text ||
        (replyingTo.attachments?.length
          ? replyingTo.attachments[0].type === 'audio'
            ? '🎤 رسالة صوتية'
            : replyingTo.attachments[0].type === 'image'
            ? '📷 صورة'
            : '📎 مرفق'
          : '')
      : '';

    const payload = {
      text: inputText,
      channelId: activeChatType === 'channel' ? activeChatId : undefined,
      recipientId: activeChatType === 'dm' ? activeChatId : undefined,
      attachments: pendingAttachments.length > 0 ? pendingAttachments : undefined,
      isSelfChat: activeIsSelfChat,
      replyTo: replyingTo
        ? {
            id: replyingTo.id,
            senderName: replyingTo.senderName,
            text: replyPreviewText
          }
        : undefined
    };

    setInputText('');
    setPendingAttachments([]);
    setReplyingTo(null);
    setShowEmojiPicker(false);
    setShowMentionMenu(false);
    setShowAttachMenu(false);
    setUploadError(null);

    await sendMessage(payload);

    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleStartEdit = (msg: ChatMessage) => {
    setReplyingTo(null);
    setShowAttachMenu(false);
    setEditingMessage(msg);
    setInputText(msg.text || '');
    setTimeout(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.style.height = 'auto';
        textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 120)}px`;
      }
    }, 0);
  };

  const handleCancelEdit = () => {
    setEditingMessage(null);
    setInputText('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleSendVoiceNote = async (blob: Blob, durationSec: number) => {
    setUploadError(null);
    setUploadProgress({ fileName: 'رسالة صوتية', percent: 0 });
    let attachment: ChatAttachment;
    try {
      attachment = await prepareAudioAttachment(blob, durationSec, pct => {
        setUploadProgress({ fileName: 'رسالة صوتية', percent: pct });
      });
    } finally {
      setUploadProgress(null);
    }
    await sendMessage({
      text: '',
      channelId: activeChatType === 'channel' ? activeChatId : undefined,
      recipientId: activeChatType === 'dm' ? activeChatId : undefined,
      attachments: [attachment],
      isSelfChat: activeIsSelfChat,
      replyTo: replyingTo
        ? {
            id: replyingTo.id,
            senderName: replyingTo.senderName,
            text: replyingTo.text || (replyingTo.attachments?.length ? '📎 مرفق' : '')
          }
        : undefined
    });
    setReplyingTo(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape' && editingMessage) {
      e.preventDefault();
      handleCancelEdit();
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setInputText(val);
    e.target.style.height = 'auto';
    e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;

    const lastAtIndex = val.lastIndexOf('@');
    if (lastAtIndex !== -1 && lastAtIndex === val.length - 1) {
      setShowMentionMenu(true);
      setMentionQuery('');
    } else if (lastAtIndex !== -1 && showMentionMenu) {
      const q = val.substring(lastAtIndex + 1);
      if (q.includes(' ')) {
        setShowMentionMenu(false);
      } else {
        setMentionQuery(q);
      }
    } else {
      setShowMentionMenu(false);
    }
  };

  const handleSelectMention = (member: TeamMember) => {
    const lastAtIndex = inputText.lastIndexOf('@');
    if (lastAtIndex !== -1) {
      setInputText(`${inputText.substring(0, lastAtIndex)}@${member.name} `);
    }
    setShowMentionMenu(false);
    textareaRef.current?.focus();
  };

  // Hybrid file attachment processing (compresses images, inline <= 320KB, streams larger <= 10GB in chunks)
  const processSelectedFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setIsUploadingFiles(true);
    setUploadError(null);
    setShowAttachMenu(false);
    try {
      const prepared: ChatAttachment[] = [];
      for (const file of files) {
        setUploadProgress({ fileName: file.name, percent: 0 });
        const att = await prepareChatAttachment(file, pct => {
          setUploadProgress({ fileName: file.name, percent: pct });
        });
        prepared.push(att);
      }
      setPendingAttachments(prev => [...prev, ...prepared]);
    } catch (err: any) {
      setUploadError(err?.message || 'حدث خطأ أثناء تجهيز المرفق');
    } finally {
      setUploadProgress(null);
      setIsUploadingFiles(false);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void processSelectedFiles(e.target.files);
    }
    e.target.value = '';
  };

  // Drag & Drop handlers on chat pane
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!adminSupervisorMode) setIsDraggingFiles(true);
  };
  const handleDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget === e.target) setIsDraggingFiles(false);
  };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFiles(false);
    if (adminSupervisorMode) return;
    if (e.dataTransfer?.files?.length) {
      void processSelectedFiles(e.dataTransfer.files);
    }
  };

  // Clipboard image paste (Ctrl+V / Cmd+V screenshot or copied image)
  const handleClipboardImagePaste = (e: React.ClipboardEvent, fromComposer = false) => {
    if (adminSupervisorMode) return;
    if (!fromComposer) {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || target?.isContentEditable) return;
    }
    const imageFiles = extractPastedImageFiles(e.clipboardData);
    if (imageFiles.length === 0) return;

    e.preventDefault();
    if (editingMessage) {
      setUploadError('لا يمكن لصق أو إرفاق صور أثناء تعديل نص رسالة موجودة');
      return;
    }
    void processSelectedFiles(imageFiles);
  };

  const formatTime = (isoString: string) => {
    try {
      return new Date(isoString).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  // Group messages by day
  const groupedMessages = useMemo(() => {
    const groups: { dateLabel: string; items: ChatMessage[] }[] = [];
    const todayStr = new Date().toDateString();
    const yesterdayStr = new Date(Date.now() - 86400000).toDateString();

    activeMessages.forEach(msg => {
      const msgDate = new Date(msg.timestamp).toDateString();
      let label = 'اليوم';
      if (msgDate === todayStr) label = 'اليوم';
      else if (msgDate === yesterdayStr) label = 'أمس';
      else {
        label = new Date(msg.timestamp).toLocaleDateString('ar-EG', {
          weekday: 'long',
          year: 'numeric',
          month: 'long',
          day: 'numeric'
        });
      }

      const existing = groups.find(g => g.dateLabel === label);
      if (existing) existing.items.push(msg);
      else groups.push({ dateLabel: label, items: [msg] });
    });

    return groups;
  }, [activeMessages]);

  // Keep groupInfoChannel synced with live updates
  const liveGroupInfoChannel = groupInfoChannel
    ? visibleChannels.find(c => c.id === groupInfoChannel.id) || groupInfoChannel
    : null;

  return (
    <div className="h-full min-h-0 flex-1 flex flex-col bg-white rounded-xl sm:rounded-2xl shadow-sm border border-slate-200/90 overflow-hidden">
      {/* Top WhatsApp-inspired Header Bar */}
      <div className="bg-[#075e54] text-white px-3 sm:px-4 py-2 flex flex-wrap sm:flex-nowrap items-center justify-between border-b border-emerald-900/40 shrink-0 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 bg-[#25d366] rounded-xl text-white shadow-xs shrink-0">
            <MessagesSquare className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-xs sm:text-sm font-black text-white truncate">شات الفريق (واتساب العمل)</h1>
              {unreadCount > 0 && (
                <span className="text-[10px] bg-rose-500 text-white px-2 py-0.5 rounded-full font-black shrink-0">
                  {unreadCount} غير مقروء
                </span>
              )}
            </div>
            <p className="hidden sm:block text-[11px] text-emerald-100/90 truncate">
              جروبات الفريق • مشاركة الملفات والصور • علامات القراءة الزرقاء • شات خاص (Me)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-xs shrink-0">
          <button
            type="button"
            onClick={() => setShowNewGroupModal(true)}
            className="px-2.5 py-1.5 rounded-xl bg-[#00a884] hover:bg-[#25d366] text-white font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
            title="إنشاء جروب جديد وإضافة أعضاء الفريق"
          >
            <Users className="w-3.5 h-3.5" />
            <span>جروب جديد</span>
          </button>

          <button
            type="button"
            onClick={() => setShowNewSelfModal(true)}
            className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 font-bold flex items-center gap-1 transition-colors cursor-pointer"
            title="إضافة شات خاص لنفسك فقط (Me)"
          >
            <Lock className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">شات خاص لي</span>
          </button>

          {isManager && (
            <button
              type="button"
              onClick={() => {
                const nextMode = !adminSupervisorMode;
                setAdminSupervisorMode(nextMode);
                if (nextMode) setFilterType('audit');
                else if (filterType === 'audit') setFilterType('all');
                setIsMobileListVisible(true);
              }}
              className={`px-2.5 py-1.5 rounded-xl border transition-all cursor-pointer flex items-center gap-1 text-xs font-bold ${
                adminSupervisorMode || filterType === 'audit'
                  ? 'bg-amber-500 text-white border-amber-300 shadow-sm'
                  : 'bg-white/10 text-emerald-50 border-white/15 hover:bg-white/20'
              }`}
              title="استعراض محادثات التيم الثنائية (لا يشمل شاتات Me الخاصة)"
            >
              <Eye className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">{adminSupervisorMode ? 'وضع الرقابة نشط' : 'رقابة التيم'}</span>
            </button>
          )}

          {isManager && (
            <button
              type="button"
              onClick={() => setShowDigestModal(true)}
              className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 font-bold flex items-center gap-1 transition-colors cursor-pointer"
              title="ملخص صباحي ومسائي تلقائي للمهام المتأخرة والحضور والتقارير"
            >
              <CalendarClock className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">ملخص يومي</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              unlockAudioAutoplay();
              playChatIncomingSound('incoming_loud', { force: true });
            }}
            aria-label="تجربة صوت الرسالة العالي"
            className="hidden sm:flex items-center gap-1 px-2 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 text-[11px] font-bold transition-colors cursor-pointer"
            title="تجربة رنة الرسائل العالية (زي الواتساب)"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">تجربة الصوت</span>
          </button>

          <button
            type="button"
            onClick={() => {
              unlockAudioAutoplay();
              const next = !soundEnabled;
              setSoundEnabled(next);
              if (next) playChatIncomingSound('incoming_loud', { force: true });
            }}
            aria-label={soundEnabled ? 'كتم صوت الإشعارات' : 'تفعيل صوت الإشعارات'}
            className={`p-1.5 rounded-xl border transition-colors cursor-pointer ${
              soundEnabled
                ? 'bg-white/15 border-white/25 text-white'
                : 'bg-rose-600/80 border-rose-300/60 text-white animate-pulse'
            }`}
            title={soundEnabled ? 'كتم صوت الإشعارات' : 'تفعيل صوت الإشعارات العالي'}
          >
            {soundEnabled ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Main Split Body */}
      <div className="flex-1 flex overflow-hidden min-h-0 relative">
        {/* ================= SIDEBAR: CHATS, GROUPS, ME, MEMBERS ================= */}
        <aside
          className={`${
            isMobileListVisible ? 'flex' : 'hidden md:flex'
          } w-full md:w-80 lg:w-88 flex-col bg-white border-l border-slate-200/90 shrink-0 z-20 overflow-hidden`}
        >
          {/* Search & Filter Tabs */}
          <div className="p-2.5 border-b border-slate-200 bg-slate-50/70 space-y-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2" />
              <input
                type="text"
                placeholder="بحث في الجروبات، القنوات أو الزملاء..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-3 pr-9 py-1.5 bg-white text-xs rounded-xl border border-slate-200 focus:border-emerald-500 outline-none placeholder:text-slate-400"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="مسح البحث"
                  className="absolute left-2.5 top-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 bg-slate-200/60 p-0.5 rounded-lg text-[10px] font-bold">
              <button
                type="button"
                onClick={() => {
                  setFilterType('all');
                  setAdminSupervisorMode(false);
                }}
                className={`flex-1 py-1 rounded-md cursor-pointer transition-all ${
                  filterType === 'all' && !adminSupervisorMode ? 'bg-white text-emerald-800 shadow-2xs' : 'text-slate-600'
                }`}
              >
                الكل
              </button>
              <button
                type="button"
                onClick={() => {
                  setFilterType('groups');
                  setAdminSupervisorMode(false);
                }}
                className={`flex-1 py-1 rounded-md cursor-pointer transition-all ${
                  filterType === 'groups' && !adminSupervisorMode ? 'bg-white text-emerald-800 shadow-2xs' : 'text-slate-600'
                }`}
              >
                الجروبات
              </button>
              <button
                type="button"
                onClick={() => {
                  setFilterType('dms');
                  setAdminSupervisorMode(false);
                }}
                className={`flex-1 py-1 rounded-md cursor-pointer transition-all ${
                  filterType === 'dms' && !adminSupervisorMode ? 'bg-white text-emerald-800 shadow-2xs' : 'text-slate-600'
                }`}
              >
                الخاص
              </button>
              <button
                type="button"
                onClick={() => {
                  setFilterType('me');
                  setAdminSupervisorMode(false);
                }}
                className={`flex-1 py-1 rounded-md cursor-pointer transition-all ${
                  filterType === 'me' && !adminSupervisorMode ? 'bg-white text-teal-800 shadow-2xs' : 'text-slate-600'
                }`}
              >
                Me
              </button>
              {isManager && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterType('audit');
                    setAdminSupervisorMode(true);
                  }}
                  className={`flex-1 py-1 rounded-md cursor-pointer transition-all ${
                    filterType === 'audit' || adminSupervisorMode ? 'bg-amber-500 text-white shadow-2xs' : 'text-amber-800'
                  }`}
                >
                  الرقابة
                </button>
              )}
            </div>
          </div>

          {/* Scrollable Conversations List */}
          <div className="flex-1 overflow-y-auto p-2 space-y-3">
            {adminSupervisorMode ? (
              <div className="space-y-2.5">
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-black text-amber-900">
                    <span className="flex items-center gap-1.5">
                      <Eye className="w-3.5 h-3.5 text-amber-600" />
                      <span>محادثات الفريق الثنائية</span>
                    </span>
                    <span className="text-[10px] bg-amber-200 text-amber-900 px-1.5 py-0.5 rounded font-mono">
                      {allTeamConversations.length}
                    </span>
                  </div>
                  <p className="text-[10px] text-amber-800">
                    لا تظهر شاتات (Me) الخاصة بالموظفين هنا حفاظاً على خصوصيتها.
                  </p>
                  <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                    <select
                      value={supervisorFilterMemberA}
                      onChange={e => setSupervisorFilterMemberA(e.target.value)}
                      className="bg-white border border-amber-300 rounded-lg p-1 font-bold outline-none"
                    >
                      <option value="all">موظف (1): الكل</option>
                      {team.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                    <select
                      value={supervisorFilterMemberB}
                      onChange={e => setSupervisorFilterMemberB(e.target.value)}
                      className="bg-white border border-amber-300 rounded-lg p-1 font-bold outline-none"
                    >
                      <option value="all">موظف (2): الكل</option>
                      {team.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                  </div>
                </div>

                {allTeamConversations.length === 0 ? (
                  <div className="text-center py-8 text-xs text-slate-400">
                    لا توجد محادثات خاصة بين الموظفين بعد
                  </div>
                ) : (
                  allTeamConversations.map(conv => (
                    <button
                      key={conv.pairKey}
                      type="button"
                      onClick={() => handleSelectAuditPair(conv.pairKey)}
                      className={`w-full text-right p-2.5 rounded-xl border cursor-pointer transition-all ${
                        selectedAuditPairKey === conv.pairKey
                          ? 'bg-amber-100 border-amber-300 shadow-2xs'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <div className="flex items-center -space-x-2 space-x-reverse">
                          <img src={conv.memberA.avatar} alt={conv.memberA.name} className="w-6 h-6 rounded-full object-cover border border-white" />
                          <img src={conv.memberB.avatar} alt={conv.memberB.name} className="w-6 h-6 rounded-full object-cover border border-white" />
                        </div>
                        <span className="text-[10px] text-slate-500 font-mono">{conv.messages.length} رسالة</span>
                      </div>
                      <div className="text-xs font-black text-slate-900 truncate">
                        {conv.memberA.name} ↔ {conv.memberB.name}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">
                        {conv.lastMessage.senderName}: {conv.lastMessage.text || '📎 مرفق'}
                      </div>
                    </button>
                  ))
                )}
              </div>
            ) : (
              <>
                {/* 1. Pinned Personal Self-Chat ("Me / أنا") + Custom Self Chats */}
                {currentUser && (filterType === 'all' || filterType === 'me') && (
                  <div className="space-y-1">
                    <div className="px-2 py-1 flex items-center justify-between text-[11px] font-extrabold text-teal-800">
                      <span className="flex items-center gap-1.5">
                        <Bookmark className="w-3.5 h-3.5 text-teal-600" />
                        <span>شات خاص لي (Me)</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowNewSelfModal(true)}
                        className="text-[10px] bg-teal-50 text-teal-700 border border-teal-200 hover:bg-teal-100 px-2 py-0.5 rounded-lg font-bold flex items-center gap-0.5 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>إضافة</span>
                      </button>
                    </div>

                    {/* Default Pinned "Me" Self-Chat */}
                    <button
                      type="button"
                      onClick={() => handleSelectChat(currentUser.id, 'dm')}
                      className={`w-full text-right flex items-center justify-between p-2.5 rounded-xl cursor-pointer transition-all border ${
                        activeChatType === 'dm' && isSameUserId(activeChatId, currentUser.id)
                          ? 'bg-teal-50 border-teal-300 shadow-2xs'
                          : 'bg-slate-50/70 border-transparent hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div className="relative shrink-0">
                          <img
                            src={currentUser.avatar}
                            alt={currentUser.name}
                            className="w-10 h-10 rounded-full object-cover border-2 border-teal-400"
                          />
                          <span className="w-4 h-4 rounded-full bg-teal-600 text-white flex items-center justify-center absolute -bottom-0.5 -left-0.5 border border-white">
                            <Lock className="w-2.5 h-2.5" />
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-black text-slate-900 truncate">
                              {currentUser.name} (أنا)
                            </span>
                            <span className="text-[10px] text-slate-400 shrink-0">
                              {formatSidebarTime(defaultSelfLastMsg?.timestamp)}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5 flex items-center gap-1">
                            {defaultSelfLastMsg && <CheckCheck className="w-3.5 h-3.5 text-[#0284c7] shrink-0" />}
                            <span className="truncate">
                              {defaultSelfLastMsg
                                ? formatMessagePreview(defaultSelfLastMsg, currentUser.id)
                                : 'احفظ ملاحظاتك وملفاتك لنفسك فقط'}
                            </span>
                          </div>
                        </div>
                      </div>
                    </button>

                    {/* Custom Private Self-Chats created by the user */}
                    {selfChatChannels.map(ch => {
                      const isActive = activeChatType === 'channel' && activeChatId === ch.id;
                      const lastMsg = getLastMessageForTarget({
                        messages,
                        targetId: ch.id,
                        type: 'channel',
                        currentUserId: currentUser.id
                      });
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => handleSelectChat(ch.id, 'channel')}
                          className={`w-full text-right flex items-center gap-2.5 p-2.5 rounded-xl cursor-pointer transition-all border ${
                            isActive
                              ? 'bg-teal-50 border-teal-300 shadow-2xs'
                              : 'border-transparent hover:bg-slate-100'
                          }`}
                        >
                          <span className="w-10 h-10 rounded-full bg-teal-100 text-lg flex items-center justify-center shrink-0">
                            {ch.icon || '📝'}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-slate-900 truncate flex items-center gap-1">
                                <span>{ch.name}</span>
                                <Lock className="w-3 h-3 text-teal-600 shrink-0" />
                              </span>
                              <span className="text-[10px] text-slate-400 shrink-0">
                                {formatSidebarTime(lastMsg?.timestamp)}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 truncate mt-0.5">
                              {lastMsg ? formatMessagePreview(lastMsg, currentUser.id) : ch.description}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* 2. Custom Team Groups (WhatsApp Groups) */}
                {(filterType === 'all' || filterType === 'groups') && (
                  <div className="space-y-1">
                    <div className="px-2 py-1 flex items-center justify-between text-[11px] font-extrabold text-emerald-800">
                      <span className="flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-emerald-600" />
                        <span>جروبات الفريق ({teamGroups.length})</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowNewGroupModal(true)}
                        className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 px-2 py-0.5 rounded-lg font-bold flex items-center gap-0.5 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>جروب</span>
                      </button>
                    </div>

                    {teamGroups.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => setShowNewGroupModal(true)}
                        className="w-full p-3 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/40 hover:bg-emerald-50 text-emerald-800 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>أنشئ أول جروب للفريق الآن</span>
                      </button>
                    ) : (
                      teamGroups.map(group => {
                        const isActive = activeChatType === 'channel' && activeChatId === group.id;
                        const unread = unreadPerTarget[group.id] || 0;
                        const lastMsg = currentUser
                          ? getLastMessageForTarget({
                              messages,
                              targetId: group.id,
                              type: 'channel',
                              currentUserId: currentUser.id
                            })
                          : null;
                        const lastIsMine = Boolean(lastMsg && currentUser && isSameUserId(lastMsg.senderId, currentUser.id));
                        const lastReceipt = lastMsg && lastIsMine ? getMessageReceiptState(lastMsg, team, group) : null;

                        return (
                          <button
                            key={group.id}
                            type="button"
                            onClick={() => handleSelectChat(group.id, 'channel')}
                            className={`w-full text-right flex items-center gap-2.5 p-2.5 rounded-xl cursor-pointer transition-all border ${
                              isActive
                                ? 'bg-emerald-50 border-emerald-300 shadow-2xs'
                                : 'border-transparent hover:bg-slate-100'
                            }`}
                          >
                            <span className="w-10 h-10 rounded-full bg-[#e7f8ef] border border-emerald-200 text-lg flex items-center justify-center shrink-0">
                              {group.icon || '👥'}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-black text-slate-900 truncate">{group.name}</span>
                                <span className={`text-[10px] shrink-0 ${unread > 0 ? 'text-emerald-600 font-bold' : 'text-slate-400'}`}>
                                  {formatSidebarTime(lastMsg?.timestamp)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 mt-0.5">
                                <div className={`text-[11px] truncate flex items-center gap-1 min-w-0 ${unread > 0 ? 'text-slate-800 font-bold' : 'text-slate-500'}`}>
                                  {lastIsMine && !lastMsg?.isSystem && (
                                    lastReceipt?.isRead
                                      ? <CheckCheck className="w-3.5 h-3.5 text-[#0284c7] shrink-0" />
                                      : <Check className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  )}
                                  <span className="truncate">
                                    {lastMsg
                                      ? formatMessagePreview(lastMsg, currentUser?.id)
                                      : `${(group.memberIds || []).length} أعضاء`}
                                  </span>
                                </div>
                                {unread > 0 && (
                                  <span className="min-w-5 h-5 px-1.5 bg-[#25d366] text-white rounded-full text-[10px] font-black flex items-center justify-center shrink-0 shadow-xs">
                                    {unread > 99 ? '99+' : unread}
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}

                {/* 3. Public Channels */}
                {(filterType === 'all' || filterType === 'groups') && publicChannels.length > 0 && (
                  <div className="space-y-1">
                    <div className="px-2 py-1 flex items-center justify-between text-[11px] font-extrabold text-slate-500">
                      <span className="flex items-center gap-1.5">
                        <Hash className="w-3.5 h-3.5 text-blue-600" />
                        <span>قنوات الشركة العامة</span>
                      </span>
                    </div>
                    {publicChannels.map(channel => {
                      const isActive = activeChatType === 'channel' && activeChatId === channel.id;
                      const unread = unreadPerTarget[channel.id] || 0;
                      const lastMsg = currentUser
                        ? getLastMessageForTarget({
                            messages,
                            targetId: channel.id,
                            type: 'channel',
                            currentUserId: currentUser.id
                          })
                        : null;
                      const lastIsMine = Boolean(lastMsg && currentUser && isSameUserId(lastMsg.senderId, currentUser.id));
                      const lastReceipt = lastMsg && lastIsMine ? getMessageReceiptState(lastMsg, team, channel) : null;

                      return (
                        <button
                          key={channel.id}
                          type="button"
                          onClick={() => handleSelectChat(channel.id, 'channel')}
                          className={`w-full text-right flex items-center gap-2.5 p-2.5 rounded-xl cursor-pointer transition-all border ${
                            isActive
                              ? 'bg-emerald-50 border-emerald-300 shadow-2xs'
                              : 'border-transparent hover:bg-slate-100'
                          }`}
                        >
                          <span className="w-10 h-10 rounded-full bg-slate-100 border border-slate-200 text-base flex items-center justify-center shrink-0">
                            {channel.icon || '#'}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className={`text-xs truncate ${unread > 0 ? 'font-black text-slate-900' : 'font-bold text-slate-900'}`}>{channel.name}</span>
                              <span className={`text-[10px] shrink-0 ${unread > 0 ? 'text-emerald-600 font-bold' : 'text-slate-400'}`}>
                                {formatSidebarTime(lastMsg?.timestamp)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2 mt-0.5">
                              <div className={`text-[11px] truncate flex items-center gap-1 min-w-0 ${unread > 0 ? 'text-slate-800 font-bold' : 'text-slate-500'}`}>
                                {lastIsMine && (
                                  lastReceipt?.isRead
                                    ? <CheckCheck className="w-3.5 h-3.5 text-[#0284c7] shrink-0" />
                                    : <Check className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                )}
                                <span className="truncate">
                                  {lastMsg ? formatMessagePreview(lastMsg, currentUser?.id) : channel.description}
                                </span>
                              </div>
                              {unread > 0 && (
                                <span className="min-w-5 h-5 px-1.5 bg-[#25d366] text-white rounded-full text-[10px] font-black flex items-center justify-center shrink-0 shadow-xs">
                                  {unread > 99 ? '99+' : unread}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* 4. Direct Messages */}
                {(filterType === 'all' || filterType === 'dms') && (
                  <div className="space-y-1">
                    <div className="px-2 py-1 flex items-center justify-between text-[11px] font-extrabold text-slate-500">
                      <span className="flex items-center gap-1.5">
                        <MessageSquare className="w-3.5 h-3.5 text-indigo-600" />
                        <span>أعضاء الفريق ({filteredTeamMembers.length})</span>
                      </span>
                    </div>

                    {filteredTeamMembers.map(member => {
                      const isActive = activeChatType === 'dm' && isSameUserId(activeChatId, member.id);
                      const unread = getUnreadCountForMember(unreadPerTarget, member.id);
                      const isOnline = member.status === 'online';
                      const lastMsg = currentUser
                        ? getLastMessageForTarget({
                            messages,
                            targetId: member.id,
                            type: 'dm',
                            currentUserId: currentUser.id
                          })
                        : null;
                      const lastIsMine = Boolean(lastMsg && currentUser && isSameUserId(lastMsg.senderId, currentUser.id));
                      const lastReceipt = lastMsg && lastIsMine ? getMessageReceiptState(lastMsg, team) : null;

                      return (
                        <button
                          key={member.id}
                          type="button"
                          onClick={() => handleSelectChat(member.id, 'dm')}
                          className={`w-full text-right flex items-center gap-2.5 p-2.5 rounded-xl cursor-pointer transition-all border ${
                            isActive
                              ? 'bg-emerald-50 border-emerald-300 shadow-2xs'
                              : 'border-transparent hover:bg-slate-100'
                          }`}
                        >
                          <div className="relative shrink-0">
                            <img
                              src={member.avatar}
                              alt={member.name}
                              className="w-10 h-10 rounded-full object-cover border border-slate-200"
                            />
                            <span
                              className={`w-2.5 h-2.5 rounded-full border-2 border-white absolute bottom-0 right-0 ${
                                isOnline ? 'bg-emerald-500' : 'bg-slate-400'
                              }`}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className={`text-xs truncate flex items-center gap-1 ${unread > 0 ? 'font-black text-slate-900' : 'font-bold text-slate-900'}`}>
                                <span>{member.name}</span>
                                {member.accessLevel === 'admin' && (
                                  <span className="text-[9px] bg-blue-100 text-blue-800 px-1 rounded font-bold">
                                    أدمن
                                  </span>
                                )}
                              </span>
                              <span className={`text-[10px] shrink-0 ${unread > 0 ? 'text-emerald-600 font-bold' : 'text-slate-400'}`}>
                                {formatSidebarTime(lastMsg?.timestamp)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2 mt-0.5">
                              <div className={`text-[11px] truncate flex items-center gap-1 min-w-0 ${unread > 0 ? 'text-slate-800 font-bold' : 'text-slate-500'}`}>
                                {lastIsMine && (
                                  lastReceipt?.isRead
                                    ? <CheckCheck className="w-3.5 h-3.5 text-[#0284c7] shrink-0" />
                                    : <Check className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                )}
                                <span className="truncate">
                                  {lastMsg
                                    ? formatMessagePreview(lastMsg, currentUser?.id)
                                    : member.role || member.department}
                                </span>
                              </div>
                              {unread > 0 && (
                                <span className="min-w-5 h-5 px-1.5 bg-[#25d366] text-white rounded-full text-[10px] font-black flex items-center justify-center shrink-0 shadow-xs">
                                  {unread > 99 ? '99+' : unread}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </aside>

        {/* ================= MAIN CHAT PANE ================= */}
        <main
          className={`${
            !isMobileListVisible ? 'flex' : 'hidden md:flex'
          } flex-1 flex-col overflow-hidden min-w-0 relative`}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onPaste={e => handleClipboardImagePaste(e, false)}
        >
          {/* Drag & Drop File Overlay */}
          {isDraggingFiles && (
            <div className="absolute inset-0 bg-emerald-900/75 backdrop-blur-xs z-40 flex flex-col items-center justify-center text-white pointer-events-none border-4 border-dashed border-[#25d366] m-2 rounded-2xl">
              <Upload className="w-12 h-12 mb-2 text-[#25d366]" />
              <div className="text-base font-black">أفلت الملفات أو الصور هنا لإرسالها</div>
              <div className="text-xs text-emerald-100 mt-1">حتى 10 جيجابايت لكل ملف</div>
            </div>
          )}

          {/* Active Conversation Header */}
          <div className="h-14 bg-[#f0f2f5] border-b border-slate-200 px-3 sm:px-4 flex items-center justify-between shrink-0 z-10">
            {adminSupervisorMode && activeAuditConversation ? (
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setIsMobileListVisible(true)}
                  aria-label="العودة لقائمة المحادثات"
                  className="md:hidden p-1.5 hover:bg-slate-200 rounded-lg text-slate-700 cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
                <div className="flex items-center -space-x-2 space-x-reverse shrink-0">
                  <img src={activeAuditConversation.memberA.avatar} alt={activeAuditConversation.memberA.name} className="w-8 h-8 rounded-full object-cover border-2 border-white" />
                  <img src={activeAuditConversation.memberB.avatar} alt={activeAuditConversation.memberB.name} className="w-8 h-8 rounded-full object-cover border-2 border-white" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-black text-slate-900 truncate flex items-center gap-2">
                    <span>{activeAuditConversation.memberA.name} ↔ {activeAuditConversation.memberB.name}</span>
                    <span className="text-[10px] bg-amber-100 text-amber-800 border border-amber-300 px-2 py-0.5 rounded-full">
                      رقابة
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500">{activeMessages.length} رسالة مسجلة</div>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setIsMobileListVisible(true)}
                  aria-label="العودة لقائمة المحادثات"
                  className="md:hidden p-1.5 hover:bg-slate-200 rounded-lg text-slate-700 cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (activeChannel && (activeChannel.isGroup || activeChannel.isSelfChat)) {
                      setGroupInfoChannel(activeChannel);
                    }
                  }}
                  className={`flex items-center gap-2.5 min-w-0 text-right ${
                    activeChannel && (activeChannel.isGroup || activeChannel.isSelfChat) ? 'cursor-pointer hover:opacity-85' : 'cursor-default'
                  }`}
                >
                  {activeChatType === 'channel' ? (
                    <span className={`w-9 h-9 rounded-full flex items-center justify-center text-lg shrink-0 border ${
                      activeIsSelfChat
                        ? 'bg-teal-100 border-teal-300'
                        : activeChannel?.isGroup
                        ? 'bg-emerald-100 border-emerald-300'
                        : 'bg-white border-slate-200'
                    }`}>
                      {activeChannel?.icon || '#'}
                    </span>
                  ) : (
                    <div className="relative shrink-0">
                      <img
                        src={activeTargetAvatar || currentUser?.avatar}
                        alt={activeTargetName}
                        className={`w-9 h-9 rounded-full object-cover border-2 ${activeIsSelfChat ? 'border-teal-400' : 'border-emerald-200'}`}
                      />
                      {activeIsSelfChat ? (
                        <span className="w-3.5 h-3.5 rounded-full bg-teal-600 text-white flex items-center justify-center absolute -bottom-0.5 -left-0.5 border border-white">
                          <Lock className="w-2 h-2" />
                        </span>
                      ) : (
                        <span
                          className={`w-2.5 h-2.5 rounded-full border-2 border-white absolute bottom-0 right-0 ${
                            activeTargetStatus === 'online' ? 'bg-emerald-500' : 'bg-slate-400'
                          }`}
                        />
                      )}
                    </div>
                  )}

                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-black text-slate-900 truncate flex items-center gap-1.5">
                      <span>{activeTargetName}</span>
                      {activeIsSelfChat && (
                        <span className="text-[10px] bg-teal-100 text-teal-800 px-1.5 py-0.5 rounded font-bold">
                          خاص لك
                        </span>
                      )}
                      {activeChannel?.isGroup && (
                        <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded font-bold">
                          جروب
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">{activeTargetRole}</div>
                  </div>
                </button>
              </div>
            )}

            {/* Header Right Actions */}
            <div className="flex items-center gap-1.5 shrink-0">
              {!adminSupervisorMode && activeChannel && (activeChannel.isGroup || activeChannel.isSelfChat) && (
                <button
                  type="button"
                  onClick={() => setGroupInfoChannel(activeChannel)}
                  className="px-2.5 py-1.5 bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  title="معلومات المجموعة والأعضاء"
                >
                  <Info className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{activeChannel.isSelfChat ? 'الإعدادات' : 'الأعضاء'}</span>
                </button>
              )}

              {isManager && (
                <div className="hidden xl:flex items-center gap-1 text-[11px] bg-white border border-slate-200 p-1 rounded-xl">
                  <span className="text-[10px] text-slate-500 px-1 font-bold">تجربة:</span>
                  <select
                    value={currentUser?.id}
                    onChange={e => impersonateUser(e.target.value)}
                    className="text-[11px] font-bold bg-transparent text-emerald-800 outline-none cursor-pointer"
                  >
                    {team.map(m => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </select>
                </div>
              )}

              {(isManager || activeIsSelfChat) && !adminSupervisorMode && (
                <button
                  type="button"
                  onClick={() => setShowClearConfirmModal(true)}
                  aria-label="مسح رسائل المحادثة"
                  className="p-1.5 hover:bg-rose-50 text-slate-500 hover:text-rose-600 rounded-xl cursor-pointer"
                  title="مسح رسائل المحادثة"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* WhatsApp-style Message Thread Feed */}
          <div
            ref={messagesContainerRef}
            className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5 space-y-3 bg-[#efeae2] bg-[radial-gradient(#d1d5db_0.85px,transparent_0.85px)] [background-size:18px_18px]"
          >
            {groupedMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6">
                <div className="bg-white/95 border border-slate-200/80 shadow-xs rounded-2xl p-6 max-w-sm space-y-2.5">
                  <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                    {activeIsSelfChat ? <Lock className="w-6 h-6" /> : <MessageSquare className="w-6 h-6" />}
                  </div>
                  <h3 className="text-sm font-black text-slate-900">
                    {activeIsSelfChat
                      ? 'مساحتك الخاصة (Me) جاهزة 🔒'
                      : `ابدأ المحادثة مع ${activeTargetName}`}
                  </h3>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    {activeIsSelfChat
                      ? 'اكتب ملاحظاتك، روابطك، أو أرسل لنفسك ملفات وصوراً. هذه المحادثة سرية لك فقط ولا يراها أي شخص آخر.'
                      : 'الرسالة غير المقروءة تظهر بصح واحدة (✓)، وعندما يشاهدها الطرف الآخر تتحول إلى 2 صح أزرق (✓✓). يمكنك رفع الصور والملفات، سحبها، أو لصق اسكرين شوت مباشرة (Ctrl+V).'}
                  </p>
                </div>
              </div>
            ) : (
              groupedMessages.map(group => (
                <div key={group.dateLabel} className="space-y-2">
                  {/* Date Chip */}
                  <div className="flex items-center justify-center my-2">
                    <span className="text-[11px] font-bold bg-white/95 text-slate-600 px-3 py-1 rounded-lg shadow-2xs border border-slate-200/60">
                      {group.dateLabel}
                    </span>
                  </div>

                  {group.items.map(msg => {
                    // System messages (e.g., group created, member added)
                    if (msg.isSystem) {
                      return (
                        <div key={msg.id} className="flex justify-center my-1.5">
                          <span className="text-[11px] font-semibold bg-[#fdf8d7] text-amber-900 border border-amber-200/70 px-3 py-1 rounded-lg shadow-2xs">
                            {msg.text}
                          </span>
                        </div>
                      );
                    }

                    const isMe = isSameUserId(msg.senderId, currentUser?.id);
                    const receipt = getMessageReceiptState(msg, team, activeChannel);
                    const isRead = receipt.isRead;

                    return (
                      <div
                        key={msg.id}
                        className={`flex gap-2 items-end group ${isMe ? 'flex-row-reverse' : 'flex-row'}`}
                      >
                        {!isMe && (
                          <img
                            src={msg.senderAvatar}
                            alt={msg.senderName}
                            className="w-7 h-7 rounded-full object-cover border border-white shadow-2xs shrink-0 mb-1"
                          />
                        )}

                        <div className={`max-w-[85%] sm:max-w-md lg:max-w-lg space-y-1 flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                          {/* Bubble */}
                          <div
                            className={`px-3 py-2 rounded-2xl text-xs sm:text-sm leading-relaxed relative shadow-[0_1px_1.5px_rgba(0,0,0,0.12)] ${
                              isMe
                                ? 'bg-[#d9fdd3] text-slate-900 rounded-tr-xs'
                                : 'bg-white text-slate-900 rounded-tl-xs'
                            }`}
                          >
                            {/* Sender Name inside channels/groups */}
                            {!isMe && activeChatType === 'channel' && (
                              <div className={`text-[11px] font-black mb-0.5 ${getSenderColor(msg.senderId)}`}>
                                {msg.senderName}
                              </div>
                            )}

                            {/* Replying To preview */}
                            {msg.replyTo && (
                              <div
                                className={`mb-1.5 px-2.5 py-1.5 rounded-lg text-[11px] border-r-4 ${
                                  isMe
                                    ? 'bg-emerald-900/5 border-emerald-600 text-slate-700'
                                    : 'bg-slate-100 border-[#00a884] text-slate-700'
                                }`}
                              >
                                <div className="font-bold text-emerald-800">{msg.replyTo.senderName}</div>
                                <div className="truncate opacity-85">{msg.replyTo.text}</div>
                              </div>
                            )}

                            {/* Text */}
                            {msg.text && (
                              <div className="whitespace-pre-wrap break-words">{msg.text}</div>
                            )}

                            {/* WhatsApp-style Attachments */}
                            {msg.attachments && msg.attachments.length > 0 && (
                              <div className={`${msg.text ? 'mt-2' : ''} space-y-2`}>
                                {msg.attachments.map(att => {
                                  const cat = getFileCategory(att.name, att.mimeType);
                                  const meta = getFileCategoryMeta(cat);

                                  if (att.type === 'audio') {
                                    return <VoiceNotePlayer key={att.id} attachment={att} isMe={isMe} />;
                                  }

                                  if (att.type === 'image') {
                                    return (
                                      <div key={att.id} className="rounded-xl overflow-hidden bg-black/5 relative group/img">
                                        <button
                                          type="button"
                                          onClick={() => setLightboxAttachment({ url: att.url, name: att.name, size: att.size })}
                                          className="block w-full cursor-pointer"
                                          title="اضغط لتكبير الصورة"
                                        >
                                          <img
                                            src={att.url}
                                            alt={att.name}
                                            className="max-h-72 w-full object-cover rounded-xl"
                                          />
                                        </button>
                                        <div className="flex items-center justify-between gap-2 px-2 py-1 bg-white/80 text-[10px] text-slate-700">
                                          <span className="truncate font-semibold">{att.name}</span>
                                          <button
                                            type="button"
                                            onClick={() => downloadChatAttachment(att)}
                                            aria-label={`تحميل ${att.name}`}
                                            className="text-emerald-700 hover:text-emerald-900 font-bold flex items-center gap-0.5 shrink-0 cursor-pointer"
                                          >
                                            <Download className="w-3 h-3" />
                                            <span>{att.size}</span>
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  }

                                  return (
                                    <div
                                      key={att.id}
                                      className={`rounded-xl border p-2.5 flex items-center gap-2.5 min-w-[210px] max-w-xs ${
                                        isMe
                                          ? 'bg-emerald-900/5 border-emerald-600/20'
                                          : 'bg-slate-50 border-slate-200'
                                      }`}
                                    >
                                      <div className={`w-10 h-10 rounded-lg flex items-center justify-center font-black text-[10px] shrink-0 ${meta.bgClass} ${meta.textClass}`}>
                                        {meta.label}
                                      </div>
                                      <div className="min-w-0 flex-1">
                                        <div className="text-xs font-bold text-slate-900 truncate">{att.name}</div>
                                        <div className="text-[10px] text-slate-500">{att.size}</div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => downloadChatAttachment(att)}
                                        aria-label={`تحميل الملف ${att.name}`}
                                        className="p-2 rounded-full bg-white hover:bg-emerald-600 hover:text-white text-emerald-700 border border-emerald-200 transition-colors cursor-pointer shrink-0"
                                        title="تحميل الملف"
                                      >
                                        <Download className="w-4 h-4" />
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {/* Footer: Edited tag + Time + WhatsApp Ticks (1 gray check vs 2 blue checks) */}
                            <div className="flex items-center justify-end gap-1 mt-1 text-[10px] text-slate-500 select-none">
                              {msg.isEdited && (
                                <span
                                  data-testid="message-edited-badge"
                                  className="italic text-[9.5px] text-emerald-800/75 ml-0.5"
                                  title={msg.editedAt ? `تم التعديل في ${formatTime(msg.editedAt)}` : 'تم تعديل الرسالة'}
                                >
                                  تم التعديل
                                </span>
                              )}
                              <span dir="ltr">{formatTime(msg.timestamp)}</span>
                              {isMe && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!activeIsSelfChat) setMessageInfoTarget(msg);
                                  }}
                                  aria-label={receipt.label}
                                  title={receipt.label}
                                  data-receipt-state={isRead ? 'read' : 'sent'}
                                  className={`inline-flex items-center ${activeIsSelfChat ? '' : 'cursor-pointer hover:opacity-80'}`}
                                >
                                  {isRead ? (
                                    <CheckCheck className="w-4 h-4 text-[#0284c7] stroke-[2.4]" />
                                  ) : (
                                    <Check className="w-4 h-4 text-slate-400 stroke-[2.2]" />
                                  )}
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Reactions */}
                          {msg.reactions && msg.reactions.length > 0 && (
                            <div className="flex flex-wrap gap-1 px-1">
                              {msg.reactions.map(rx => {
                                const hasReacted = currentUser && rx.userIds.some(id => isSameUserId(id, currentUser.id));
                                return (
                                  <button
                                    key={rx.emoji}
                                    type="button"
                                    onClick={() => addReaction(msg.id, rx.emoji)}
                                    className={`flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border shadow-2xs cursor-pointer ${
                                      hasReacted
                                        ? 'bg-emerald-100 text-emerald-900 border-emerald-300 font-bold'
                                        : 'bg-white text-slate-700 border-slate-200'
                                    }`}
                                  >
                                    <span>{rx.emoji}</span>
                                    <span>{rx.count}</span>
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {/* Hover Quick Action Bar */}
                          <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-1 text-[10px] px-1">
                            <button
                              type="button"
                              onClick={() => setReplyingTo(msg)}
                              aria-label="رد على الرسالة"
                              className="p-1 bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 rounded-lg cursor-pointer"
                              title="رد"
                            >
                              <Reply className="w-3.5 h-3.5" />
                            </button>

                            <div className="flex items-center gap-0.5 bg-white border border-slate-200 rounded-lg px-1 py-0.5">
                              {['👍', '❤️', '🔥', '😂'].map(emoji => (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => addReaction(msg.id, emoji)}
                                  className="hover:scale-125 transition-transform px-0.5 cursor-pointer text-xs"
                                >
                                  {emoji}
                                </button>
                              ))}
                            </div>

                            {isMe && !msg.isSystem && !adminSupervisorMode && msg.text && (
                              <button
                                type="button"
                                data-testid={`edit-message-btn-${msg.id}`}
                                onClick={() => handleStartEdit(msg)}
                                aria-label="تعديل الرسالة"
                                className="p-1 bg-white hover:bg-emerald-50 border border-slate-200 text-emerald-700 rounded-lg cursor-pointer"
                                title="تعديل الرسالة"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {isMe && !activeIsSelfChat && (
                              <button
                                type="button"
                                onClick={() => setMessageInfoTarget(msg)}
                                aria-label="من شاهد الرسالة"
                                className="p-1 bg-white hover:bg-sky-50 border border-slate-200 text-sky-600 rounded-lg cursor-pointer"
                                title="معلومات القراءة"
                              >
                                <Info className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {(isMe || isManager) && (
                              <button
                                type="button"
                                onClick={() => deleteMessage(msg.id)}
                                aria-label="حذف الرسالة"
                                className="p-1 bg-white hover:bg-rose-50 border border-slate-200 text-rose-600 rounded-lg cursor-pointer"
                                title="حذف الرسالة"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Upload Error Banner */}
          {uploadError && (
            <div className="bg-rose-50 border-t border-rose-200 px-4 py-2 flex items-center justify-between text-xs text-rose-800 shrink-0">
              <span>{uploadError}</span>
              <button type="button" onClick={() => setUploadError(null)} className="cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Editing Message Bar */}
          {editingMessage && (
            <div
              data-testid="editing-message-bar"
              className="bg-emerald-50 border-t border-emerald-200 px-4 py-2 flex items-center justify-between text-xs shrink-0"
            >
              <div className="flex items-center gap-2 min-w-0 border-r-4 border-[#00a884] pr-2.5">
                <Edit3 className="w-4 h-4 text-[#00a884] shrink-0" />
                <div className="truncate">
                  <div className="font-black text-emerald-900">تعديل الرسالة</div>
                  <div className="text-slate-600 truncate">{editingMessage.text}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCancelEdit}
                aria-label="إلغاء التعديل"
                className="p-1 hover:bg-emerald-100 rounded-lg text-emerald-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Replying-to Preview Bar */}
          {replyingTo && !editingMessage && (
            <div className="bg-[#f0f2f5] border-t border-slate-200 px-4 py-2 flex items-center justify-between text-xs shrink-0">
              <div className="flex items-center gap-2 min-w-0 border-r-4 border-[#00a884] pr-2.5">
                <div className="truncate">
                  <div className="font-bold text-emerald-800">{replyingTo.senderName}</div>
                  <div className="text-slate-600 truncate">
                    {replyingTo.text ||
                      (replyingTo.attachments?.length
                        ? replyingTo.attachments[0].type === 'audio'
                          ? '🎤 رسالة صوتية'
                          : replyingTo.attachments[0].type === 'image'
                          ? '📷 صورة'
                          : '📎 مرفق'
                        : '')}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReplyingTo(null)}
                aria-label="إلغاء الرد"
                className="p-1 hover:bg-slate-200 rounded-lg text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Pending Attachments Bar */}
          {(pendingAttachments.length > 0 || isUploadingFiles || uploadProgress) && (
            <div className="bg-[#f0f2f5] border-t border-slate-200 px-4 py-2 flex items-center gap-2 overflow-x-auto shrink-0">
              {(isUploadingFiles || uploadProgress) && (
                <div className="bg-white border border-emerald-200 rounded-xl px-3 py-2 flex flex-col gap-1 min-w-[200px] shrink-0 shadow-2xs">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-emerald-800">
                    <span className="truncate max-w-[160px]">
                      {uploadProgress ? `جاري رفع: ${uploadProgress.fileName}` : 'جاري تجهيز الملفات...'}
                    </span>
                    {uploadProgress && (
                      <span dir="ltr" className="font-mono text-emerald-700 shrink-0">
                        {uploadProgress.percent}%
                      </span>
                    )}
                  </div>
                  <div className="w-full h-1.5 bg-emerald-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#00a884] transition-all duration-200"
                      style={{ width: `${uploadProgress ? Math.max(5, uploadProgress.percent) : 35}%` }}
                    />
                  </div>
                </div>
              )}
              {pendingAttachments.map(att => (
                <div
                  key={att.id}
                  className="bg-white border border-slate-200 rounded-xl p-1.5 flex items-center gap-2 text-xs shrink-0 shadow-2xs"
                >
                  {att.type === 'image' ? (
                    <button
                      type="button"
                      onClick={() => setLightboxAttachment({ url: att.url, name: att.name, size: att.size })}
                      className="shrink-0 cursor-pointer rounded-lg overflow-hidden border border-slate-200"
                      title="معاينة الصورة"
                      aria-label={`معاينة ${att.name}`}
                    >
                      <img src={att.url} alt={att.name} className="w-14 h-14 object-cover" />
                    </button>
                  ) : (
                    <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5" />
                    </div>
                  )}
                  <div className="max-w-[140px]">
                    <div className="font-bold text-slate-800 truncate">{att.name}</div>
                    <div className="text-[10px] text-slate-400">{att.size}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingAttachments(prev => prev.filter(a => a.id !== att.id))}
                    aria-label={`إزالة ${att.name}`}
                    className="text-slate-400 hover:text-rose-600 p-0.5 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Mention Autocomplete Popup */}
          {showMentionMenu && (
            <div className="mx-3 mb-1 bg-white border border-slate-200 rounded-xl shadow-lg p-1 z-30 max-h-48 overflow-y-auto">
              <div className="px-2 py-1 text-[10px] font-bold text-slate-400 border-b border-slate-100">
                منشن عضو (@)
              </div>
              {team
                .filter(m => m.name.toLowerCase().includes(mentionQuery.toLowerCase()))
                .map(m => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSelectMention(m)}
                    className="w-full text-right flex items-center gap-2 px-2.5 py-1.5 hover:bg-emerald-50 rounded-lg cursor-pointer text-xs"
                  >
                    <img src={m.avatar} alt={m.name} className="w-5 h-5 rounded-full object-cover" />
                    <span className="font-bold text-slate-800">{m.name}</span>
                    <span className="text-[10px] text-slate-400">({m.role})</span>
                  </button>
                ))}
            </div>
          )}

          {/* Quick Emoji Picker */}
          {showEmojiPicker && (
            <div className="mx-3 mb-1 bg-white border border-slate-200 rounded-xl shadow-lg p-2 z-30 flex items-center gap-1.5 flex-wrap">
              {QUICK_EMOJIS.map(emoji => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    setInputText(prev => prev + emoji);
                    setShowEmojiPicker(false);
                    textareaRef.current?.focus();
                  }}
                  className="text-lg p-1.5 hover:bg-slate-100 rounded-lg hover:scale-125 transition-all cursor-pointer"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}

          {/* Attachment Type Picker Popup */}
          {showAttachMenu && (
            <div className="mx-3 mb-1 bg-white border border-slate-200 rounded-xl shadow-lg p-2 z-30 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-bold cursor-pointer"
                >
                  <ImageIcon className="w-4 h-4" />
                  <span>رفع صورة</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-bold cursor-pointer"
                >
                  <FileText className="w-4 h-4" />
                  <span>مستند / ملف (PDF, Excel, Word, ZIP)</span>
                </button>
              </div>
              <span className="text-[11px] text-slate-500 font-semibold px-1.5">
                أو الصق اسكرين شوت مباشرة (<span dir="ltr" className="font-mono font-bold text-slate-700">Ctrl+V</span>)
              </span>
            </div>
          )}

          {/* Message Input Bar */}
          {adminSupervisorMode ? (
            <div className="p-3 bg-amber-50 border-t border-amber-200 flex items-center justify-between gap-3 text-xs shrink-0">
              <span className="font-bold text-amber-900">وضع استعراض ومراقبة محادثات الفريق (للقراءة فقط)</span>
              <button
                type="button"
                onClick={() => setAdminSupervisorMode(false)}
                className="px-3 py-1.5 bg-white border border-amber-300 text-amber-900 rounded-xl font-bold cursor-pointer"
              >
                العودة لمحادثاتي
              </button>
            </div>
          ) : (
            <div className="p-2.5 bg-[#f0f2f5] border-t border-slate-200 shrink-0">
              <input
                type="file"
                ref={imageInputRef}
                onChange={handleFileInputChange}
                accept="image/*"
                multiple
                className="hidden"
              />
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileInputChange}
                multiple
                className="hidden"
              />

              <div className="flex items-end gap-2">
                {!isRecordingVoice && (
                  <div className="flex-1 flex items-end gap-1 bg-white border border-slate-200 focus-within:border-emerald-500 rounded-2xl px-2 py-1 shadow-2xs">
                    <button
                      type="button"
                      onClick={() => {
                        setShowEmojiPicker(!showEmojiPicker);
                        setShowAttachMenu(false);
                      }}
                      aria-label="إضافة إيموجي"
                      className={`p-2 rounded-xl cursor-pointer shrink-0 ${
                        showEmojiPicker ? 'text-amber-500 bg-amber-50' : 'text-slate-500 hover:bg-slate-100'
                      }`}
                    >
                      <Smile className="w-5 h-5" />
                    </button>

                    {!editingMessage && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowAttachMenu(!showAttachMenu);
                          setShowEmojiPicker(false);
                        }}
                        aria-label="إرفاق ملف أو صورة"
                        className={`p-2 rounded-xl cursor-pointer shrink-0 ${
                          showAttachMenu ? 'text-emerald-700 bg-emerald-50' : 'text-slate-500 hover:bg-slate-100'
                        }`}
                        title="إرسال صورة أو ملف"
                      >
                        <Paperclip className="w-5 h-5" />
                      </button>
                    )}

                    <textarea
                      ref={textareaRef}
                      rows={1}
                      placeholder={
                        editingMessage
                          ? 'عدّل نص الرسالة...'
                          : activeIsSelfChat
                          ? 'اكتب ملاحظة لنفسك أو أرفق ملفاً...'
                          : `اكتب رسالة إلى ${activeTargetName}...`
                      }
                      value={inputText}
                      onChange={handleInputChange}
                      onKeyDown={handleKeyDown}
                      onPaste={e => {
                        e.stopPropagation();
                        handleClipboardImagePaste(e, true);
                      }}
                      className="flex-1 bg-transparent border-0 outline-none resize-none text-xs sm:text-sm py-2 px-1 max-h-32 text-slate-900 placeholder:text-slate-400"
                    />
                  </div>
                )}

                {!editingMessage && (isRecordingVoice || (!inputText.trim() && pendingAttachments.length === 0)) ? (
                  <VoiceNoteRecorder
                    onSendAudio={handleSendVoiceNote}
                    onError={msg => setUploadError(msg)}
                    disabled={isUploadingFiles}
                    onRecordingStateChange={setIsRecordingVoice}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={handleSend}
                    disabled={
                      editingMessage
                        ? !inputText.trim()
                        : (!inputText.trim() && pendingAttachments.length === 0) || isUploadingFiles
                    }
                    aria-label={editingMessage ? 'حفظ التعديل' : 'إرسال الرسالة'}
                    className={`w-11 h-11 rounded-full flex items-center justify-center transition-all shrink-0 cursor-pointer shadow-xs ${
                      (editingMessage ? Boolean(inputText.trim()) : (inputText.trim() || pendingAttachments.length > 0) && !isUploadingFiles)
                        ? 'bg-[#00a884] hover:bg-[#008f70] text-white'
                        : 'bg-slate-300 text-white cursor-not-allowed'
                    }`}
                    title={editingMessage ? 'حفظ التعديل (Enter)' : 'إرسال (Enter)'}
                  >
                    {editingMessage ? <Check className="w-5 h-5 stroke-[2.6]" /> : <Send className="w-5 h-5 rotate-180" />}
                  </button>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Modals */}
      <CreateGroupModal
        isOpen={showNewGroupModal}
        onClose={() => setShowNewGroupModal(false)}
        team={team}
        currentUser={currentUser}
        onSubmit={async payload => {
          const created = await createGroup(payload);
          if (created) setIsMobileListVisible(false);
        }}
      />

      <CreateSelfChatModal
        isOpen={showNewSelfModal}
        onClose={() => setShowNewSelfModal(false)}
        onSubmit={async payload => {
          const created = await createSelfChatChannel(payload);
          if (created) setIsMobileListVisible(false);
        }}
      />

      <GroupInfoModal
        channel={liveGroupInfoChannel}
        onClose={() => setGroupInfoChannel(null)}
        team={team}
        currentUser={currentUser}
        onUpdate={updateChannel}
        onAddMembers={addChannelMembers}
        onRemoveMember={removeChannelMember}
        onDelete={deleteChannel}
      />

      <MessageInfoModal
        message={messageInfoTarget}
        channel={activeChannel}
        team={team}
        onClose={() => setMessageInfoTarget(null)}
      />

      <ImageLightboxModal
        attachment={lightboxAttachment}
        onClose={() => setLightboxAttachment(null)}
      />

      {showClearConfirmModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4" dir="rtl">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl overflow-hidden border border-slate-200">
            <div className="p-4 bg-rose-50 border-b border-rose-100 flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-700 font-bold text-sm">
                <Trash2 className="w-4 h-4" />
                <span>مسح رسائل الدردشة</span>
              </div>
              <button type="button" onClick={() => setShowClearConfirmModal(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-xs text-slate-600 leading-relaxed">
                يمكنك مسح رسائل المحادثة الحالية فقط، أو مسح كل رسائل الفريق (تبقى شاتاتك الخاصة Me محفوظة).
              </p>
              <button
                type="button"
                onClick={async () => {
                  await clearCurrentChat();
                  setShowClearConfirmModal(false);
                }}
                className="w-full py-2.5 px-3 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl text-xs font-bold cursor-pointer"
              >
                مسح رسائل هذه المحادثة الحالية فقط
              </button>
              {isManager && !activeIsSelfChat && (
                <button
                  type="button"
                  onClick={async () => {
                    await clearAllMessages();
                    setShowClearConfirmModal(false);
                  }}
                  className="w-full py-2.5 px-3 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold cursor-pointer"
                >
                  تصفير كافة محادثات الفريق (ما عدا شاتات Me)
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      <DailyDigestControlsModal
        isOpen={showDigestModal}
        onClose={() => setShowDigestModal(false)}
        tasks={tasks}
        team={team}
        attendanceRecords={attendanceRecords}
        seoDailyEntries={seoDailyEntries}
        seoTeamMemberIds={seoTeamMemberIds}
        channels={visibleChannels}
        currentUserId={currentUser.id}
        onSendDigest={async payload => {
          await sendMessage(payload);
        }}
      />
    </div>
  );
};
