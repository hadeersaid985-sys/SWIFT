import {
  apiUrl,
  isJsonResponse,
  isSseSupported,
  setSseSupported,
  subscribeSseSupported,
  detectEngineFromPayload,
  isExternalApiConfigured
} from '../utils/apiConfig';
import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { ChatMessage, ChatChannel, ChatAttachment } from '../types/crm';
import { INITIAL_CHAT_CHANNELS } from '../data/chatData';
import {
  saveChatMessageToFirestore,
  deleteChatMessageFromFirestore,
  onChatMessagesSnapshot,
  purgeDemoChatMessagesFromFirestore,
  clearAllChatMessagesFromFirestore,
  markChatMessagesReadInFirestore,
  saveChatChannelToFirestore,
  deleteChatChannelFromFirestore,
  onChatChannelsSnapshot,
  getServerSyncMode,
  subscribeServerSyncMode
} from '../firebase';
import {
  isSameUserId,
  isChannelVisibleToUser,
  isSelfChatMessage,
  computeUnreadCounts,
  mergeChatChannels,
  mergeChatMessages,
  getOutboxItemSignature,
  reconcileOutboxAfterFlush,
  pruneDeletedChatState
} from '../utils/chatSecurity';
import {
  triggerUniversalNotification,
  playChatIncomingSound,
  isSoundNotificationEnabled,
  setSoundNotificationEnabled,
  SOUND_SETTING_CHANGED_EVENT
} from '../utils/notificationSystem';
import { useCRM } from './CRMContext';

interface SendMessagePayload {
  text: string;
  channelId?: string;
  recipientId?: string;
  attachments?: ChatAttachment[];
  replyTo?: ChatMessage['replyTo'];
  isSelfChat?: boolean;
  isSystem?: boolean;
}

export interface CreateGroupPayload {
  name: string;
  description?: string;
  icon?: string;
  color?: string;
  memberIds: string[];
}

export interface CreateSelfChatPayload {
  name: string;
  description?: string;
  icon?: string;
  color?: string;
}

export interface ChatUnreadNotificationItem {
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

interface ChatContextType {
  channels: ChatChannel[];
  visibleChannels: ChatChannel[];
  messages: ChatMessage[];
  activeChatId: string;
  activeChatType: 'channel' | 'dm';
  activeChannel: ChatChannel | null;
  activeIsSelfChat: boolean;
  setActiveChat: (id: string, type: 'channel' | 'dm') => void;
  sendMessage: (payload: SendMessagePayload) => Promise<void>;
  editMessage: (messageId: string, newText: string) => Promise<void>;
  addReaction: (messageId: string, emoji: string) => Promise<void>;
  deleteMessage: (messageId: string) => Promise<void>;
  createChannel: (channel: Omit<ChatChannel, 'createdAt' | 'createdById'>) => void;
  createGroup: (payload: CreateGroupPayload) => Promise<ChatChannel | null>;
  createSelfChatChannel: (payload: CreateSelfChatPayload) => Promise<ChatChannel | null>;
  updateChannel: (channelId: string, updates: Partial<ChatChannel>) => Promise<void>;
  deleteChannel: (channelId: string) => Promise<void>;
  addChannelMembers: (channelId: string, memberIds: string[]) => Promise<void>;
  removeChannelMember: (channelId: string, memberId: string) => Promise<void>;
  clearAllMessages: () => Promise<void>;
  clearCurrentChat: () => Promise<void>;
  unreadCount: number;
  unreadPerTarget: Record<string, number>;
  unreadChatNotifications: ChatUnreadNotificationItem[];
  markAsRead: (targetId: string, type?: 'channel' | 'dm') => void;
  markAllChatAsRead: () => void;
  soundEnabled: boolean;
  setSoundEnabled: (enabled: boolean) => void;
  activeTargetName: string;
  activeTargetAvatar?: string;
  activeTargetRole?: string;
  activeTargetStatus?: 'online' | 'busy' | 'away' | 'offline';
  isTypingNotice: string | null;
}

const ChatContext = createContext<ChatContextType | undefined>(undefined);

const CHAT_STORAGE_KEY = 'swiftmynd_team_chat_messages_v2';
const CHANNELS_STORAGE_KEY = 'swiftmynd_team_chat_channels_v2';
const CHAT_OUTBOX_STORAGE_KEY = 'swiftmynd_team_chat_outbox_v1';
const CHAT_READ_ACKS_STORAGE_KEY = 'swiftmynd_team_chat_read_acks_v1';
const CHAT_DELETED_MSGS_STORAGE_KEY = 'swiftmynd_team_chat_deleted_msgs_v1';
const CHAT_DELETED_CHS_STORAGE_KEY = 'swiftmynd_team_chat_deleted_chs_v1';
const READ_TARGETS_PREFIX = 'swiftmynd_chat_read_targets_';

const DEMO_MSG_IDS = new Set([
  'msg-gen-1', 'msg-gen-2', 'msg-gen-3', 'msg-gen-4',
  'msg-sal-1', 'msg-sal-2',
  'msg-tech-1',
  'msg-ann-1',
  'dm-1', 'dm-2', 'dm-3', 'dm-4'
]);

const isDemoMessage = (id: string) =>
  DEMO_MSG_IDS.has(id) ||
  id.startsWith('msg-gen-') ||
  id.startsWith('msg-sal-') ||
  id.startsWith('msg-tech-') ||
  id.startsWith('msg-ann-') ||
  (id.startsWith('dm-') && id.length <= 8);

const playTone = () => {
  playChatIncomingSound('sent_pop');
};

export const ChatProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser, isAuthenticated, team, activeTab } = useCRM();
  const currentUserRef = useRef(currentUser);
  currentUserRef.current = currentUser;
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;

  // Track already-notified message IDs, initial load priming, and deletion tombstones
  const notifiedIdsRef = useRef<Set<string>>(new Set());
  const isPrimedRef = useRef<boolean>(false);
  const hasReceivedFirestoreMessagesRef = useRef<boolean>(false);
  const deletedMessageIdsRef = useRef<Set<string>>((() => {
    try {
      const saved = localStorage.getItem(CHAT_DELETED_MSGS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return new Set(parsed.filter((id: unknown) => typeof id === 'string'));
      }
    } catch {}
    return new Set<string>();
  })());
  const deletedChannelIdsRef = useRef<Set<string>>((() => {
    try {
      const saved = localStorage.getItem(CHAT_DELETED_CHS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return new Set(parsed.filter((id: unknown) => typeof id === 'string'));
      }
    } catch {}
    return new Set<string>();
  })());

  const persistDeletedTombstones = useCallback(() => {
    try {
      const msgs = Array.from(deletedMessageIdsRef.current);
      const cappedMsgs = msgs.length > 500 ? msgs.slice(msgs.length - 500) : msgs;
      if (cappedMsgs.length === 0) localStorage.removeItem(CHAT_DELETED_MSGS_STORAGE_KEY);
      else localStorage.setItem(CHAT_DELETED_MSGS_STORAGE_KEY, JSON.stringify(cappedMsgs));

      const chs = Array.from(deletedChannelIdsRef.current);
      const cappedChs = chs.length > 200 ? chs.slice(chs.length - 200) : chs;
      if (cappedChs.length === 0) localStorage.removeItem(CHAT_DELETED_CHS_STORAGE_KEY);
      else localStorage.setItem(CHAT_DELETED_CHS_STORAGE_KEY, JSON.stringify(cappedChs));
    } catch {}
  }, []);

  const isFlushingOutboxRef = useRef<boolean>(false);
  const isFetchingChatRef = useRef<boolean>(false);
  const lastChatUpdatedAtRef = useRef<string>('');

  const pendingOutboxRef = useRef<Array<{ kind: 'message'; data: ChatMessage } | { kind: 'channel'; data: ChatChannel }>>((() => {
    try {
      const saved = localStorage.getItem(CHAT_OUTBOX_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  })());

  const persistOutbox = useCallback(() => {
    try {
      if (pendingOutboxRef.current.length === 0) {
        localStorage.removeItem(CHAT_OUTBOX_STORAGE_KEY);
      } else {
        localStorage.setItem(CHAT_OUTBOX_STORAGE_KEY, JSON.stringify(pendingOutboxRef.current));
      }
    } catch {}
  }, []);

  const enqueueOutboxItem = useCallback((item: { kind: 'message'; data: ChatMessage } | { kind: 'channel'; data: ChatChannel }) => {
    const id = item.data?.id;
    if (!id) return;
    pendingOutboxRef.current = [
      ...pendingOutboxRef.current.filter(x => !(x.kind === item.kind && x.data?.id === id)),
      item
    ];
    persistOutbox();
  }, [persistOutbox]);

  const removeOutboxItem = useCallback((kind: 'message' | 'channel', id: string, signature?: string) => {
    pendingOutboxRef.current = pendingOutboxRef.current.filter(x => {
      if (x.kind !== kind || x.data?.id !== id) return true;
      if (signature) return getOutboxItemSignature(x) !== signature;
      return false;
    });
    persistOutbox();
  }, [persistOutbox]);

  // Reliable persisted retry queue for failed /api/chat/read requests so blue double checks never stick half-synced
  const pendingReadAcksRef = useRef<Map<string, { readerId: string; targetId: string; channelId?: string; messageIds: string[] }>>((() => {
    try {
      const saved = localStorage.getItem(CHAT_READ_ACKS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return new Map(parsed.filter((entry: unknown) => Array.isArray(entry) && entry.length === 2));
        }
      }
    } catch {}
    return new Map();
  })());

  const persistReadAcks = useCallback(() => {
    try {
      if (pendingReadAcksRef.current.size === 0) {
        localStorage.removeItem(CHAT_READ_ACKS_STORAGE_KEY);
      } else {
        const entries = Array.from(pendingReadAcksRef.current.entries()).slice(-100);
        localStorage.setItem(CHAT_READ_ACKS_STORAGE_KEY, JSON.stringify(entries));
      }
    } catch {}
  }, []);

  // Channels state (default public channels + synced custom groups + self-chat channels)
  const [channels, setChannels] = useState<ChatChannel[]>(() => {
    try {
      const saved = localStorage.getItem(CHANNELS_STORAGE_KEY) || localStorage.getItem('swiftmynd_team_chat_channels_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return mergeChatChannels(INITIAL_CHAT_CHANNELS, INITIAL_CHAT_CHANNELS, parsed);
        }
      }
    } catch {}
    return INITIAL_CHAT_CHANNELS;
  });

  const channelsRef = useRef(channels);
  channelsRef.current = channels;

  // Messages state
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      localStorage.removeItem('swiftmynd_team_chat_messages_v1');
      const saved = localStorage.getItem(CHAT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const clean = parsed.filter(m => m?.id && !isDemoMessage(m.id));
          clean.forEach(m => notifiedIdsRef.current.add(m.id));
          return clean;
        }
      }
    } catch {}
    return [];
  });

  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  // Active chat selection
  const [activeChatId, setActiveChatId] = useState<string>('general');
  const [activeChatType, setActiveChatType] = useState<'channel' | 'dm'>('channel');
  const activeChatRef = useRef({ id: activeChatId, type: activeChatType });
  activeChatRef.current = { id: activeChatId, type: activeChatType };

  // Reset active conversation when logged-in / impersonated account switches so Account B never lands in its own self-chat by mistake
  const prevUserIdRef = useRef<string | undefined>(currentUser?.id);
  useEffect(() => {
    const nextUserId = currentUser?.id;
    if (prevUserIdRef.current && nextUserId && !isSameUserId(prevUserIdRef.current, nextUserId)) {
      setActiveChatId('general');
      setActiveChatType('channel');
    }
    prevUserIdRef.current = nextUserId;
  }, [currentUser?.id]);

  // Sound preference (unified with global notificationSystem so TopNavbar, banner & Chat stay in sync)
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(() => isSoundNotificationEnabled());

  useEffect(() => {
    const syncSound = (e: Event) => {
      const detail = (e as CustomEvent<{ enabled?: boolean }>).detail;
      if (typeof detail?.enabled === 'boolean') {
        setSoundEnabledState(detail.enabled);
      } else {
        setSoundEnabledState(isSoundNotificationEnabled());
      }
    };
    window.addEventListener(SOUND_SETTING_CHANGED_EVENT, syncSound);
    return () => window.removeEventListener(SOUND_SETTING_CHANGED_EVENT, syncSound);
  }, []);

  const setSoundEnabled = useCallback((val: boolean) => {
    setSoundEnabledState(val);
    setSoundNotificationEnabled(val);
  }, []);

  // Persisted read message target timestamps per user
  const [readTargets, setReadTargets] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!currentUser?.id) return;
    try {
      const saved = localStorage.getItem(`${READ_TARGETS_PREFIX}${currentUser.id}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          setReadTargets(parsed);
          return;
        }
      }
    } catch {}
    setReadTargets({});
  }, [currentUser?.id]);

  // Multi-tab sync for readTargets on same browser
  useEffect(() => {
    if (!currentUser?.id || typeof window === 'undefined') return;
    const key = `${READ_TARGETS_PREFIX}${currentUser.id}`;
    const handleStorage = (e: StorageEvent) => {
      if (e.key === key && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (parsed && typeof parsed === 'object') {
            setReadTargets(prev => {
              const merged = { ...prev };
              for (const [k, v] of Object.entries(parsed)) {
                if (typeof v === 'number' && v > (merged[k] || 0)) {
                  merged[k] = v;
                }
              }
              return merged;
            });
          }
        } catch {}
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [currentUser?.id]);

  // Helper to notify user about newly arrived message (deduplicated across SSE/Poll/Firestore)
  const maybeNotifyIncoming = useCallback((incoming: ChatMessage) => {
    if (!incoming || !incoming.id || isDemoMessage(incoming.id)) return;
    if (notifiedIdsRef.current.has(incoming.id)) return;
    notifiedIdsRef.current.add(incoming.id);

    if (!isPrimedRef.current) return; // Don't spam on initial page load
    const activeUser = currentUserRef.current;
    if (!activeUser) return;
    if (isSameUserId(incoming.senderId, activeUser.id)) return;
    if (isSelfChatMessage(incoming, channelsRef.current)) return;
    if (incoming.isSystem) return;

    const alreadyReadByMe =
      Array.isArray(incoming.readBy) && incoming.readBy.some(id => isSameUserId(id, activeUser.id));
    if (alreadyReadByMe) return;

    const isDirectToMe = !incoming.channelId && isSameUserId(incoming.recipientId, activeUser.id);
    const targetChannel = incoming.channelId
      ? channelsRef.current.find(c => c.id === incoming.channelId)
      : undefined;
    const isVisibleChannel = Boolean(
      incoming.channelId &&
      (!targetChannel || isChannelVisibleToUser(targetChannel, activeUser))
    );

    if (!isDirectToMe && !isVisibleChannel) return;

    // If user is currently looking at this exact chat tab & conversation, still play a crisp incoming pop like WhatsApp (without spamming toast)
    const isViewingSameChat =
      activeTabRef.current === 'chat' &&
      typeof document !== 'undefined' &&
      !document.hidden &&
      ((incoming.channelId && activeChatRef.current.type === 'channel' && activeChatRef.current.id === incoming.channelId) ||
        (!incoming.channelId && activeChatRef.current.type === 'dm' && isSameUserId(activeChatRef.current.id, incoming.senderId)));
    if (isViewingSameChat) {
      playChatIncomingSound('subtle_pop');
      return;
    }

    const isMentioned = Boolean(
      (incoming.text && activeUser.name && incoming.text.includes(`@${activeUser.name}`)) ||
      (Array.isArray(incoming.mentionedUserIds) && incoming.mentionedUserIds.some(id => isSameUserId(id, activeUser.id)))
    );

    const groupTitle = targetChannel
      ? `${targetChannel.isGroup ? 'جروب ' : '#'}${targetChannel.name}`
      : `#${incoming.channelId || 'عام'}`;

    const previewBody =
      incoming.text ||
      (incoming.attachments?.length
        ? incoming.attachments[0].type === 'image'
          ? '📷 أرسل صورة'
          : incoming.attachments[0].type === 'audio'
          ? '🎤 أرسل رسالة صوتية'
          : `📎 أرسل ملف: ${incoming.attachments[0].name}`
        : 'رسالة جديدة');

    if (isMentioned) {
      triggerUniversalNotification({
        kind: 'mention',
        title: `منشن لك في ${groupTitle}`,
        body: previewBody,
        senderName: incoming.senderName || 'عضو الفريق',
        senderAvatar: incoming.senderAvatar,
        channelId: incoming.channelId,
        data: incoming
      });
    } else {
      triggerUniversalNotification({
        kind: 'chat',
        title: isDirectToMe
          ? `رسالة خاصة من ${incoming.senderName || 'عضو الفريق'}`
          : `رسالة جديدة في ${groupTitle}`,
        body: previewBody,
        senderName: incoming.senderName || 'عضو الفريق',
        senderAvatar: incoming.senderAvatar,
        channelId: incoming.channelId,
        recipientId: incoming.recipientId,
        data: incoming
      });
    }
  }, []);

  // Real-time synchronization with Server SSE & Firestore (Dual-Engine Live Sync + Mobile Wake-up Reconnect)
  useEffect(() => {
    if (!isAuthenticated || !currentUser?.id) return;
    let disposed = false;
    isPrimedRef.current = false;
    hasReceivedFirestoreMessagesRef.current = false;

    try {
      localStorage.removeItem('swiftmynd_team_chat_messages_v1');
    } catch {}

    const mergeSafeMessages = (prev: ChatMessage[], incoming: ChatMessage[]) =>
      mergeChatMessages(prev, incoming, {
        deletedIds: deletedMessageIdsRef.current,
        excludeId: isDemoMessage
      });

    const mergeSafeChannels = (prev: ChatChannel[], incoming: ChatChannel[]) =>
      mergeChatChannels(INITIAL_CHAT_CHANNELS, prev, incoming, deletedChannelIdsRef.current);

    const flushPendingOutbox = async () => {
      if (isFlushingOutboxRef.current) return;
      isFlushingOutboxRef.current = true;
      try {
        if (pendingOutboxRef.current.length > 0) {
          const queue = [...pendingOutboxRef.current];
          const succeededSignatures = new Set<string>();
          for (const item of queue) {
            if (disposed) return;
            try {
              const url = apiUrl(item.kind === 'message' ? '/api/chat' : '/api/chat/channels');
              const body = item.kind === 'message' ? { message: item.data } : { channel: item.data };
              const res = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body)
              });
              if (res.ok && isJsonResponse(res)) {
                succeededSignatures.add(getOutboxItemSignature(item));
                const data = await res.json().catch(() => null);
                detectEngineFromPayload(data);
                if (item.kind === 'message' && data?.message?.id) {
                  setMessages(prev => mergeSafeMessages(prev, [data.message]));
                } else if (item.kind === 'channel' && data?.channel?.id) {
                  setChannels(prev => mergeSafeChannels(prev, [data.channel]));
                }
              }
            } catch {}
          }
          if (succeededSignatures.size > 0) {
            pendingOutboxRef.current = reconcileOutboxAfterFlush(pendingOutboxRef.current, succeededSignatures);
            persistOutbox();
          }
        }

        // Retry any failed read-receipt acknowledgements
        if (pendingReadAcksRef.current.size > 0) {
          const entries = Array.from(pendingReadAcksRef.current.entries());
          let acksChanged = false;
          for (const [key, payload] of entries) {
            if (disposed) return;
            try {
              const res = await fetch(apiUrl('/api/chat/read'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
              });
              if (res.ok) {
                pendingReadAcksRef.current.delete(key);
                acksChanged = true;
              }
            } catch {}
          }
          if (acksChanged) persistReadAcks();
        }
      } finally {
        isFlushingOutboxRef.current = false;
      }
    };

    const backfillMissingToServer = async (
      candidateMessages: ChatMessage[],
      candidateChannels: ChatChannel[],
      serverMsgIds: Set<string>,
      serverChIds: Set<string>
    ) => {
      const missingMessages = candidateMessages.filter(
        m => m?.id && !isDemoMessage(m.id) && !deletedMessageIdsRef.current.has(m.id) && !serverMsgIds.has(m.id)
      );
      const defaultChannelIds = new Set(INITIAL_CHAT_CHANNELS.map(c => c.id));
      const missingChannels = candidateChannels.filter(
        c => c?.id && !defaultChannelIds.has(c.id) && !deletedChannelIdsRef.current.has(c.id) && !serverChIds.has(c.id)
      );
      if (missingMessages.length === 0 && missingChannels.length === 0) return;

      try {
        const res = await fetch(apiUrl('/api/chat/sync'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: missingMessages,
            channels: missingChannels
          })
        });
        if (!res.ok || !isJsonResponse(res) || disposed) return;
        const synced = await res.json();
        if (disposed) return;
        detectEngineFromPayload(synced);
        if (synced.chatUpdatedAt) {
          lastChatUpdatedAtRef.current = synced.chatUpdatedAt;
        }
        if (Array.isArray(synced.deletedMessageIds)) {
          synced.deletedMessageIds.forEach((id: string) => {
            if (id) deletedMessageIdsRef.current.add(id);
          });
        }
        if (Array.isArray(synced.deletedChannelIds)) {
          synced.deletedChannelIds.forEach((id: string) => {
            if (id) deletedChannelIdsRef.current.add(id);
          });
        }
        persistDeletedTombstones();
        if (Array.isArray(synced.channels)) {
          setChannels(prev => mergeSafeChannels(prev, synced.channels));
        }
        if (Array.isArray(synced.messages)) {
          setMessages(prev => mergeSafeMessages(prev, synced.messages));
        }
      } catch (err) {
        console.warn('[Chat] Backfill sync notice:', err);
      }
    };

    const serverKnownMsgIdsRef = { current: new Set<string>() };
    const serverKnownChIdsRef = { current: new Set<string>() };
    let chatPollCount = 0;

    const fetchServerChat = async (isInitial = false, forceFull = false) => {
      if (isFetchingChatRef.current) return;
      isFetchingChatRef.current = true;
      chatPollCount += 1;
      const shouldForceFull = isInitial || forceFull || chatPollCount % 6 === 1;
      try {
        const sinceParam =
          !shouldForceFull && lastChatUpdatedAtRef.current
            ? `&since=${encodeURIComponent(lastChatUpdatedAtRef.current)}`
            : '';
        // Avoid Cache-Control/Pragma request headers so cross-origin Vercel <-> Hostinger polls skip OPTIONS preflight
        const res = await fetch(apiUrl('/api/chat?_t=' + Date.now()) + sinceParam, {
          cache: 'no-store'
        });
        if (!res.ok || !isJsonResponse(res) || disposed) return;
        const data = await res.json();
        if (disposed || !data || typeof data !== 'object') return;

        detectEngineFromPayload(data);
        if (data.chatUpdatedAt || data.updatedAt) {
          lastChatUpdatedAtRef.current = data.chatUpdatedAt || data.updatedAt;
        }
        if (data.unchanged) return;

        let tombstonesChanged = false;
        if (Array.isArray(data.deletedMessageIds)) {
          data.deletedMessageIds.forEach((id: string) => {
            if (id && !deletedMessageIdsRef.current.has(id)) {
              deletedMessageIdsRef.current.add(id);
              tombstonesChanged = true;
            }
          });
        }
        if (Array.isArray(data.deletedChannelIds)) {
          data.deletedChannelIds.forEach((id: string) => {
            if (id && !deletedChannelIdsRef.current.has(id)) {
              deletedChannelIdsRef.current.add(id);
              tombstonesChanged = true;
            }
          });
        }
        if (tombstonesChanged) persistDeletedTombstones();

        const serverMessages: ChatMessage[] = Array.isArray(data.messages) ? data.messages : [];
        const serverChannels: ChatChannel[] = Array.isArray(data.channels) ? data.channels : [];
        const sMsgIds = new Set(serverMessages.map(m => m?.id).filter(Boolean));
        const sChIds = new Set(serverChannels.map(c => c?.id).filter(Boolean));
        serverKnownMsgIdsRef.current = sMsgIds;
        serverKnownChIdsRef.current = sChIds;

        // Always prune tombstoned channels & messages even when the server returns empty arrays (e.g. after clear/delete)
        setChannels(prev => {
          const merged = serverChannels.length > 0 ? mergeSafeChannels(prev, serverChannels) : prev;
          const pruned = pruneDeletedChatState([], merged, deletedMessageIdsRef.current, deletedChannelIdsRef.current);
          return pruned.channelsChanged || serverChannels.length > 0 ? pruned.channels : prev;
        });

        if (activeChatRef.current.type === 'channel' && deletedChannelIdsRef.current.has(activeChatRef.current.id)) {
          setActiveChatId('general');
          setActiveChatType('channel');
        }

        if (serverMessages.length > 0) {
          if (isInitial) {
            serverMessages.forEach((m: any) => {
              if (m?.id) notifiedIdsRef.current.add(m.id);
            });
          } else {
            serverMessages.forEach((m: any) => {
              if (m?.id && !deletedMessageIdsRef.current.has(m.id)) {
                maybeNotifyIncoming(m);
              }
            });
          }
        }

        setMessages(prev => {
          const merged = serverMessages.length > 0 ? mergeSafeMessages(prev, serverMessages) : prev;
          const pruned = pruneDeletedChatState(merged, [], deletedMessageIdsRef.current, deletedChannelIdsRef.current);
          return pruned.messagesChanged || serverMessages.length > 0 ? pruned.messages : prev;
        });

        // Automatically recover any real local messages/channels missing from server (e.g. saved during restart/quota limit)
        if (isInitial) {
          void backfillMissingToServer(messagesRef.current, channelsRef.current, sMsgIds, sChIds);
        }
      } catch (err) {
        console.warn('[Chat] Server fetch notice:', err);
      } finally {
        isFetchingChatRef.current = false;
        if (isInitial && !disposed) {
          setTimeout(() => {
            if (!disposed) isPrimedRef.current = true;
          }, 800);
        }
      }
    };
    void flushPendingOutbox().finally(() => {
      if (!disposed) void fetchServerChat(true, true);
    });

    // SSE stream with automatic engine detection & rapid-close circuit breaker (avoids reconnect storms on Hostinger PHP)
    let eventSource: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let rapidErrorCount = 0;
    let reconnectAttempt = 0;
    let hasConnectedOnce = false;
    let sseOpenedAt = 0;
    let confirmedSse = false;

    const closeEventSource = () => {
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (eventSource) {
        try {
          eventSource.close();
        } catch {}
        eventSource = null;
      }
    };

    const connectSSE = () => {
      if (disposed || !isSseSupported()) {
        closeEventSource();
        return;
      }
      closeEventSource();
      try {
        sseOpenedAt = Date.now();
        confirmedSse = false;
        const es = new EventSource(apiUrl('/api/live-sync'));
        eventSource = es;
        es.onmessage = event => {
          try {
            const payload = JSON.parse(event.data);
            detectEngineFromPayload(payload);
            if (!isSseSupported()) {
              closeEventSource();
              return;
            }
            if (payload.type === 'CONNECTED') {
              const wasReconnect = hasConnectedOnce;
              hasConnectedOnce = true;
              confirmedSse = true;
              rapidErrorCount = 0;
              reconnectAttempt = 0;
              if (wasReconnect) {
                void flushPendingOutbox();
                void fetchServerChat(false, true);
              }
              return;
            }

            if (payload.type === 'CHAT_MESSAGE' && payload.message) {
              const incoming: ChatMessage = payload.message;
              if (isDemoMessage(incoming.id)) return;
              if (deletedMessageIdsRef.current.delete(incoming.id)) persistDeletedTombstones();
              serverKnownMsgIdsRef.current.add(incoming.id);
              setMessages(prev => mergeSafeMessages(prev, [incoming]));
              maybeNotifyIncoming(incoming);
            } else if (payload.type === 'CHAT_SYNC_BATCH') {
              let tombstonesDirty = false;
              if (Array.isArray(payload.channels) && payload.channels.length > 0) {
                payload.channels.forEach((c: ChatChannel) => {
                  if (c?.id) {
                    if (deletedChannelIdsRef.current.delete(c.id)) tombstonesDirty = true;
                    serverKnownChIdsRef.current.add(c.id);
                  }
                });
                setChannels(prev => mergeSafeChannels(prev, payload.channels));
              }
              if (Array.isArray(payload.messages) && payload.messages.length > 0) {
                const validBatch = payload.messages.filter((m: ChatMessage) => m?.id && !isDemoMessage(m.id));
                validBatch.forEach((m: ChatMessage) => {
                  if (deletedMessageIdsRef.current.delete(m.id)) tombstonesDirty = true;
                  serverKnownMsgIdsRef.current.add(m.id);
                });
                setMessages(prev => mergeSafeMessages(prev, validBatch));
              }
              if (tombstonesDirty) persistDeletedTombstones();
            } else if (payload.type === 'CHAT_CHANNEL_MUTATION') {
              if (payload.action === 'delete' && payload.channelId) {
                deletedChannelIdsRef.current.add(payload.channelId);
                if (Array.isArray(payload.removedMsgIds)) {
                  payload.removedMsgIds.forEach((id: string) => {
                    if (id) deletedMessageIdsRef.current.add(id);
                  });
                }
                persistDeletedTombstones();
                setChannels(prev => prev.filter(c => c.id !== payload.channelId));
                setMessages(prev => prev.filter(m => m.channelId !== payload.channelId));
                if (activeChatRef.current.type === 'channel' && activeChatRef.current.id === payload.channelId) {
                  setActiveChatId('general');
                  setActiveChatType('channel');
                }
              } else if (payload.channel && payload.channel.id) {
                if (deletedChannelIdsRef.current.delete(payload.channel.id)) persistDeletedTombstones();
                setChannels(prev => mergeSafeChannels(prev, [payload.channel]));
              }
            } else if (payload.type === 'CHAT_MESSAGES_READ') {
              const updatedIds = new Set<string>(payload.messageIds || []);
              const readerId = payload.readerId;
              const readAt = payload.readAt || new Date().toISOString();
              setMessages(prev => {
                let changed = false;
                const next = prev.map(m => {
                  if (updatedIds.has(m.id)) {
                    const baseReadBy = Array.isArray(m.readBy) ? [...m.readBy] : (m.senderId ? [m.senderId] : []);
                    if (m.senderId && !baseReadBy.some(u => isSameUserId(u, m.senderId))) {
                      baseReadBy.unshift(m.senderId);
                    }
                    const hasReader = Boolean(readerId && baseReadBy.some(u => isSameUserId(u, readerId)));
                    if (!hasReader && readerId) {
                      baseReadBy.push(readerId);
                    }
                    if (!hasReader || m.status !== 'read') {
                      changed = true;
                      return {
                        ...m,
                        readBy: baseReadBy,
                        readByDetails: readerId
                          ? { ...(m.readByDetails || {}), [readerId]: readAt }
                          : m.readByDetails,
                        status: 'read' as const,
                        readAt: m.readAt || readAt
                      };
                    }
                  }
                  return m;
                });
                return changed ? next : prev;
              });
            } else if (payload.type === 'CHAT_REACTION') {
              setMessages(prev =>
                prev.map(m =>
                  m.id === payload.messageId ? { ...m, reactions: payload.reactions } : m
                )
              );
            } else if (payload.type === 'CHAT_EDIT' && payload.messageId) {
              setMessages(prev =>
                prev.map(m =>
                  m.id === payload.messageId
                    ? {
                        ...m,
                        text: payload.text,
                        isEdited: true,
                        editedAt: payload.editedAt || new Date().toISOString(),
                        updatedAt: payload.updatedAt || payload.editedAt || new Date().toISOString()
                      }
                    : m
                )
              );
            } else if (payload.type === 'CHAT_DELETE') {
              if (payload.messageId) {
                deletedMessageIdsRef.current.add(payload.messageId);
                persistDeletedTombstones();
              }
              setMessages(prev => prev.filter(m => m.id !== payload.messageId));
            } else if (payload.type === 'CHAT_CLEAR') {
              if (Array.isArray(payload.removedIds)) {
                payload.removedIds.forEach((id: string) => {
                  if (id) deletedMessageIdsRef.current.add(id);
                });
                persistDeletedTombstones();
              }
              if (payload.channelId) {
                setMessages(prev => prev.filter(m => m.channelId !== payload.channelId));
              } else if (payload.directPairKey) {
                const [id1, id2] = String(payload.directPairKey).split('__');
                setMessages(prev =>
                  prev.filter(m => {
                    if (m.channelId) return true;
                    return !(
                      (isSameUserId(m.senderId, id1) && isSameUserId(m.recipientId, id2)) ||
                      (isSameUserId(m.senderId, id2) && isSameUserId(m.recipientId, id1))
                    );
                  })
                );
              } else {
                setMessages(prev => prev.filter(m => isSelfChatMessage(m, channelsRef.current)));
              }
            }
          } catch {}
        };
        es.onerror = () => {
          if (disposed) return;
          const elapsed = Date.now() - sseOpenedAt;
          try {
            es.close();
          } catch {}
          eventSource = null;
          if (isExternalApiConfigured() && !confirmedSse && elapsed < 2500) {
            rapidErrorCount += 1;
            if (rapidErrorCount >= 2) {
              setSseSupported(false);
              return;
            }
          }
          if (!isSseSupported()) return;
          if (!reconnectTimer) {
            const backoffDelays = [2000, 4000, 8000, 15000];
            const delay = backoffDelays[Math.min(reconnectAttempt, backoffDelays.length - 1)];
            reconnectAttempt += 1;
            reconnectTimer = setTimeout(() => {
              reconnectTimer = null;
              if (!disposed && isSseSupported()) {
                connectSSE();
                void fetchServerChat(false, false);
              }
            }, delay);
          }
        };
      } catch (e) {
        console.warn('[Chat] EventSource SSE connection notice:', e);
      }
    };
    connectSSE();

    const unsubSseSupported = subscribeSseSupported(supported => {
      if (!supported) {
        closeEventSource();
      } else if (!disposed && !eventSource) {
        connectSSE();
      }
    });

    // Instant wake-up sync for mobile app switches, lock/unlock, network recovery & iOS BFCache
    const handleWakeSync = () => {
      if (disposed) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      void flushPendingOutbox();
      void fetchServerChat(false, true);
      if (isSseSupported() && (!eventSource || eventSource.readyState === EventSource.CLOSED)) {
        connectSSE();
      }
    };

    window.addEventListener('focus', handleWakeSync);
    window.addEventListener('online', handleWakeSync);
    window.addEventListener('pageshow', handleWakeSync);
    document.addEventListener('visibilitychange', handleWakeSync);

    // Polling fallback (2.5s when SSE is off on Hostinger PHP, 3s when SSE is active)
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleNextPoll = () => {
      if (disposed) return;
      const delay = isSseSupported() ? 3000 : 2500;
      pollTimer = setTimeout(() => {
        if (disposed) return;
        if (typeof document === 'undefined' || !document.hidden) {
          void flushPendingOutbox();
          void fetchServerChat(false, false);
        }
        scheduleNextPoll();
      }, delay);
    };
    scheduleNextPoll();

    // Firestore real-time fallback listeners (only attached when Express/Hostinger server API is unavailable)
    let unsubscribeMessages: (() => void) | null = null;
    let unsubscribeChannels: (() => void) | null = null;

    const attachFallbackFirestoreChat = () => {
      if (disposed || unsubscribeMessages || unsubscribeChannels) return;
      unsubscribeMessages = onChatMessagesSnapshot(remoteMessages => {
        if (disposed || !Array.isArray(remoteMessages) || remoteMessages.length === 0) return;
        const valid = remoteMessages.filter(m => m?.id && !isDemoMessage(m.id) && !deletedMessageIdsRef.current.has(m.id));
        if (!hasReceivedFirestoreMessagesRef.current) {
          hasReceivedFirestoreMessagesRef.current = true;
          valid.forEach(m => notifiedIdsRef.current.add(m.id));
        } else {
          valid.forEach(m => maybeNotifyIncoming(m));
        }
        setMessages(prev => mergeSafeMessages(prev, valid));
        void backfillMissingToServer(valid, [], serverKnownMsgIdsRef.current, serverKnownChIdsRef.current);
      });

      unsubscribeChannels = onChatChannelsSnapshot(remoteChannels => {
        if (disposed || !Array.isArray(remoteChannels) || remoteChannels.length === 0) return;
        setChannels(prev => mergeSafeChannels(prev, remoteChannels));
        void backfillMissingToServer([], remoteChannels, serverKnownMsgIdsRef.current, serverKnownChIdsRef.current);
      });
    };

    const detachFallbackFirestoreChat = () => {
      if (typeof unsubscribeMessages === 'function') {
        unsubscribeMessages();
        unsubscribeMessages = null;
      }
      if (typeof unsubscribeChannels === 'function') {
        unsubscribeChannels();
        unsubscribeChannels = null;
      }
    };

    if (getServerSyncMode() === 'fallback') {
      attachFallbackFirestoreChat();
    }
    const unsubSyncMode = subscribeServerSyncMode(mode => {
      if (mode === 'fallback') {
        attachFallbackFirestoreChat();
      } else if (mode === 'active') {
        detachFallbackFirestoreChat();
      }
    });

    return () => {
      disposed = true;
      closeEventSource();
      if (pollTimer) clearTimeout(pollTimer);
      unsubSseSupported();
      window.removeEventListener('focus', handleWakeSync);
      window.removeEventListener('online', handleWakeSync);
      window.removeEventListener('pageshow', handleWakeSync);
      document.removeEventListener('visibilitychange', handleWakeSync);
      unsubSyncMode();
      detachFallbackFirestoreChat();
    };
  }, [isAuthenticated, currentUser?.id, maybeNotifyIncoming, persistOutbox, persistReadAcks, persistDeletedTombstones]);

  // Persist messages & channels to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(messages));
    } catch {}
  }, [messages]);

  useEffect(() => {
    try {
      localStorage.setItem(CHANNELS_STORAGE_KEY, JSON.stringify(channels));
    } catch {}
  }, [channels]);

  // Channels visible to current user (public channels + groups user belongs to + user's own private self-chats)
  const visibleChannels = useMemo(() => {
    if (!currentUser) return INITIAL_CHAT_CHANNELS;
    return channels.filter(c => isChannelVisibleToUser(c, currentUser));
  }, [channels, currentUser]);

  // Mark target conversation as read by currentUser (local + server SSE + Firestore)
  const markAsRead = useCallback(async (targetId: string, type?: 'channel' | 'dm') => {
    if (!currentUser || !targetId) return;
    const readerId = currentUser.id;
    const effectiveType = type || (activeChatRef.current.id === targetId ? activeChatRef.current.type : undefined);
    const readAt = new Date().toISOString();

    setReadTargets(prev => {
      const next = { ...prev, [targetId]: Date.now() };
      try {
        localStorage.setItem(`${READ_TARGETS_PREFIX}${readerId}`, JSON.stringify(next));
      } catch {}
      return next;
    });

    // Skip network calls for default self-chat DM
    if (effectiveType === 'dm' && isSameUserId(targetId, readerId)) {
      return;
    }

    // Compute unread targets synchronously from messagesRef so React 19 batching never skips Firestore/server writes
    const toUpdate: ChatMessage[] = [];
    const updatedMap = new Map<string, ChatMessage>();
    messagesRef.current.forEach(msg => {
      if (isSameUserId(msg.senderId, readerId)) return;
      if (isSelfChatMessage(msg, channelsRef.current)) return;

      const isDMFromTargetToMe =
        !msg.channelId &&
        isSameUserId(msg.senderId, targetId) &&
        isSameUserId(msg.recipientId, readerId);
      const isChannelTarget = Boolean(msg.channelId && msg.channelId === targetId);

      if (isDMFromTargetToMe || isChannelTarget) {
        const alreadyRead = Array.isArray(msg.readBy) && msg.readBy.some(id => isSameUserId(id, readerId));
        if (!alreadyRead) {
          const updatedMsg: ChatMessage = {
            ...msg,
            readBy: [...(msg.readBy || [msg.senderId]), readerId],
            readByDetails: { ...(msg.readByDetails || {}), [readerId]: readAt },
            status: 'read' as const,
            readAt: msg.readAt || readAt
          };
          toUpdate.push(updatedMsg);
          updatedMap.set(msg.id, updatedMsg);
        }
      }
    });

    if (updatedMap.size > 0) {
      setMessages(prev =>
        mergeChatMessages(prev, Array.from(updatedMap.values()), {
          deletedIds: deletedMessageIdsRef.current,
          excludeId: isDemoMessage
        })
      );
    }

    if (toUpdate.length > 0 || effectiveType === 'channel' || effectiveType === 'dm') {
      const isChan = effectiveType === 'channel' || channelsRef.current.some(c => c.id === targetId);
      const readPayload = {
        readerId,
        targetId,
        channelId: isChan ? targetId : undefined,
        messageIds: toUpdate.map(m => m.id)
      };
      const ackKey = `${readerId}__${targetId}`;
      fetch(apiUrl('/api/chat/read'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(readPayload)
      })
        .then(res => {
          if (res.ok) {
            if (pendingReadAcksRef.current.delete(ackKey)) persistReadAcks();
          } else if (toUpdate.length > 0) {
            const existing = pendingReadAcksRef.current.get(ackKey);
            const mergedIds = Array.from(new Set([...(existing?.messageIds || []), ...readPayload.messageIds]));
            pendingReadAcksRef.current.set(ackKey, { ...readPayload, messageIds: mergedIds });
            persistReadAcks();
          }
        })
        .catch(err => {
          console.warn('[Chat] Server read sync queued for retry:', err);
          if (toUpdate.length > 0) {
            const existing = pendingReadAcksRef.current.get(ackKey);
            const mergedIds = Array.from(new Set([...(existing?.messageIds || []), ...readPayload.messageIds]));
            pendingReadAcksRef.current.set(ackKey, { ...readPayload, messageIds: mergedIds });
            persistReadAcks();
          }
        });

      if (toUpdate.length > 0) {
        markChatMessagesReadInFirestore(toUpdate, readerId, readAt).catch(() => {});
      }
    }
  }, [currentUser, persistReadAcks]);

  // Switch active conversation
  const setActiveChat = useCallback((id: string, type: 'channel' | 'dm') => {
    setActiveChatId(id);
    setActiveChatType(type);
    markAsRead(id, type);
  }, [markAsRead]);

  // Auto-mark messages as read ONLY while user is actively viewing the Chat tab (not hidden in background)
  useEffect(() => {
    if (!currentUser || !activeChatId || activeTab !== 'chat') return;
    if (activeChatType === 'dm' && isSameUserId(activeChatId, currentUser.id)) return;
    const currentUserId = currentUser.id;

    const markVisibleUnread = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const hasUnread = messages.some(msg => {
        if (isSameUserId(msg.senderId, currentUserId)) return false;
        if (isSelfChatMessage(msg, channelsRef.current)) return false;
        const isMatch =
          activeChatType === 'dm'
            ? !msg.channelId &&
              isSameUserId(msg.senderId, activeChatId) &&
              isSameUserId(msg.recipientId, currentUserId)
            : msg.channelId === activeChatId;
        if (!isMatch) return false;
        const notReadByMe = !(Array.isArray(msg.readBy) && msg.readBy.some(id => isSameUserId(id, currentUserId)));
        return notReadByMe;
      });

      if (hasUnread) {
        markAsRead(activeChatId, activeChatType);
      }
    };

    markVisibleUnread();

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', markVisibleUnread);
      return () => {
        document.removeEventListener('visibilitychange', markVisibleUnread);
      };
    }
  }, [currentUser, activeChatId, activeChatType, activeTab, messages, markAsRead]);

  // Accurate unread counts based on readBy + visible groups + excluding self-chats
  const { total: unreadCount, perTarget: unreadPerTarget } = useMemo(() => {
    return computeUnreadCounts({
      messages,
      channels,
      currentUser,
      readTargets
    });
  }, [messages, channels, currentUser, readTargets]);

  // Mark all unread visible chats & DMs as read
  const markAllChatAsRead = useCallback(() => {
    if (!currentUser) return;
    const targetsToClear = new Set<string>();
    Object.entries(unreadPerTarget).forEach(([targetId, count]) => {
      if (count > 0) targetsToClear.add(targetId);
    });
    targetsToClear.forEach(targetId => {
      const isChan = channelsRef.current.some(c => c.id === targetId);
      void markAsRead(targetId, isChan ? 'channel' : 'dm');
    });
  }, [currentUser, unreadPerTarget, markAsRead]);

  // Latest unread notification items grouped by conversation for TopNavbar Chat Notifications icon
  const unreadChatNotifications = useMemo<ChatUnreadNotificationItem[]>(() => {
    if (!currentUser) return [];
    const latestByTarget = new Map<string, ChatUnreadNotificationItem>();

    const sortedDesc = [...messages].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );

    for (const msg of sortedDesc) {
      if (!msg?.id || msg.isSystem) continue;
      if (isSameUserId(msg.senderId, currentUser.id)) continue;
      if (isSelfChatMessage(msg, channels)) continue;

      const isDirectToMe = !msg.channelId && isSameUserId(msg.recipientId, currentUser.id);
      const targetChannel = msg.channelId ? channels.find(c => c.id === msg.channelId) : undefined;
      const isVisibleChan = Boolean(
        msg.channelId && (!targetChannel || isChannelVisibleToUser(targetChannel, currentUser))
      );

      if (!isDirectToMe && !isVisibleChan) continue;

      const targetId = msg.channelId ? msg.channelId : msg.senderId;
      const targetType: 'channel' | 'dm' = msg.channelId ? 'channel' : 'dm';
      const targetUnread =
        unreadPerTarget[targetId] ||
        (targetType === 'dm'
          ? Object.entries(unreadPerTarget).find(([k]) => isSameUserId(k, targetId))?.[1] || 0
          : 0);

      if (targetUnread <= 0) continue;

      const msgTs = new Date(msg.timestamp).getTime();
      const targetReadTs = readTargets[targetId] || 0;
      if (targetReadTs && msgTs <= targetReadTs) continue;
      if (Array.isArray(msg.readBy) && msg.readBy.some(id => isSameUserId(id, currentUser.id))) continue;

      if (!latestByTarget.has(targetId)) {
        const previewText =
          msg.text ||
          (msg.attachments?.length
            ? msg.attachments[0].type === 'image'
              ? '📷 صورة'
              : msg.attachments[0].type === 'audio'
              ? '🎤 رسالة صوتية'
              : `📎 ${msg.attachments[0].name}`
            : 'رسالة جديدة');

        const senderMember = team.find(m => isSameUserId(m.id, msg.senderId));
        const title = targetType === 'channel'
          ? targetChannel?.name || `#${msg.channelId}`
          : senderMember?.name || msg.senderName || 'عضو الفريق';

        latestByTarget.set(targetId, {
          id: msg.id,
          targetId,
          targetType,
          title,
          senderName: senderMember?.name || msg.senderName || 'عضو الفريق',
          senderAvatar: senderMember?.avatar || msg.senderAvatar,
          text: previewText,
          timestamp: msg.timestamp,
          unreadCountInTarget: targetUnread,
          isGroup: Boolean(targetChannel?.isGroup)
        });
      }
    }

    return Array.from(latestByTarget.values());
  }, [messages, channels, currentUser, unreadPerTarget, readTargets, team]);

  // Send message
  const sendMessage = useCallback(async ({
    text,
    channelId,
    recipientId,
    attachments,
    replyTo,
    isSelfChat,
    isSystem
  }: SendMessagePayload) => {
    if (!text.trim() && (!attachments || attachments.length === 0)) return;
    if (!currentUser) return;

    const canonicalRecipientId =
      !channelId && recipientId
        ? team.find(m => isSameUserId(m.id, recipientId))?.id || recipientId
        : recipientId;

    const targetChannel = channelId ? channelsRef.current.find(c => c.id === channelId) : undefined;
    const selfFlag = Boolean(
      isSelfChat ||
      targetChannel?.isSelfChat ||
      (channelId && channelId.startsWith('self-')) ||
      (!channelId && canonicalRecipientId && isSameUserId(canonicalRecipientId, currentUser.id))
    );

    // Detect @mentions for targeted notifications
    const mentionedUserIds: string[] = [];
    if (!selfFlag && text) {
      team.forEach(m => {
        if (!isSameUserId(m.id, currentUser.id) && m.name && text.includes(`@${m.name}`)) {
          mentionedUserIds.push(m.id);
        }
      });
    }

    const nowIso = new Date().toISOString();
    const newMessage: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      channelId,
      recipientId: canonicalRecipientId,
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderAvatar: currentUser.avatar,
      senderRole: currentUser.role,
      senderDepartment: currentUser.department,
      text: text.trim(),
      timestamp: nowIso,
      updatedAt: nowIso,
      attachments,
      replyTo,
      reactions: [],
      mentionedUserIds: mentionedUserIds.length > 0 ? mentionedUserIds : undefined,
      isSelfChat: selfFlag || undefined,
      isSystem: isSystem || undefined,
      readBy: [currentUser.id],
      readByDetails: { [currentUser.id]: nowIso },
      status: selfFlag ? 'read' : 'sent'
    };

    notifiedIdsRef.current.add(newMessage.id);
    if (deletedMessageIdsRef.current.delete(newMessage.id)) persistDeletedTombstones();
    setMessages(prev =>
      mergeChatMessages(prev, [newMessage], {
        deletedIds: deletedMessageIdsRef.current,
        excludeId: isDemoMessage
      })
    );

    if (soundEnabled && !isSystem) {
      playTone();
    }

    const outboxEntry = { kind: 'message' as const, data: newMessage };
    const sig = getOutboxItemSignature(outboxEntry);
    enqueueOutboxItem(outboxEntry);
    fetch(apiUrl('/api/chat'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: newMessage })
    })
      .then(async res => {
        if (res.ok && isJsonResponse(res)) {
          removeOutboxItem('message', newMessage.id, sig);
          const data = await res.json().catch(() => null);
          detectEngineFromPayload(data);
          if (data?.message?.id) {
            setMessages(prev =>
              mergeChatMessages(prev, [data.message], {
                deletedIds: deletedMessageIdsRef.current,
                excludeId: isDemoMessage
              })
            );
          }
        }
      })
      .catch(err => {
        console.warn('[Chat] Server broadcast queued for retry:', err);
      });

    try {
      await saveChatMessageToFirestore(newMessage);
    } catch (e) {
      console.warn('Firestore chat save fallback to local:', e);
    }
  }, [currentUser, soundEnabled, team, enqueueOutboxItem, removeOutboxItem, persistDeletedTombstones]);

  // Edit a sent message (sender only, synced via Server SSE + Firestore)
  const editMessage = useCallback(async (messageId: string, newText: string) => {
    const cleanText = newText.trim();
    if (!currentUser || !messageId || !cleanText) return;
    const targetMsg = messagesRef.current.find(m => m.id === messageId);
    if (!targetMsg) return;
    if (!isSameUserId(targetMsg.senderId, currentUser.id)) return;

    const editedAt = new Date().toISOString();
    const updatedMsg: ChatMessage = {
      ...targetMsg,
      text: cleanText,
      isEdited: true,
      editedAt,
      updatedAt: editedAt
    };

    setMessages(prev =>
      prev.map(m =>
        m.id === messageId
          ? {
              ...m,
              text: cleanText,
              isEdited: true,
              editedAt,
              updatedAt: editedAt
            }
          : m
      )
    );

    const editEntry = { kind: 'message' as const, data: updatedMsg };
    const editSig = getOutboxItemSignature(editEntry);
    enqueueOutboxItem(editEntry);
    fetch(apiUrl('/api/chat/edit'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messageId,
        text: cleanText,
        editorId: currentUser.id
      })
    })
      .then(async res => {
        if (res.ok && isJsonResponse(res)) {
          removeOutboxItem('message', updatedMsg.id, editSig);
          const data = await res.json().catch(() => null);
          if (data?.message?.id) {
            setMessages(prev =>
              mergeChatMessages(prev, [data.message], {
                deletedIds: deletedMessageIdsRef.current,
                excludeId: isDemoMessage
              })
            );
          }
        }
      })
      .catch(err => {
        console.warn('[Chat] Server edit queued for retry:', err);
      });

    try {
      await saveChatMessageToFirestore(updatedMsg);
    } catch (e) {
      console.warn('Firestore chat edit fallback:', e);
    }
  }, [currentUser, enqueueOutboxItem, removeOutboxItem]);

  // Add / Toggle reaction (side effects run outside React state updater)
  const addReaction = useCallback(async (messageId: string, emoji: string) => {
    if (!currentUser) return;
    const userId = currentUser.id;
    const targetMsg = messagesRef.current.find(m => m.id === messageId);
    if (!targetMsg) return;

    const currentReactions = targetMsg.reactions ? [...targetMsg.reactions] : [];
    const existingRxIndex = currentReactions.findIndex(r => r.emoji === emoji);

    if (existingRxIndex > -1) {
      const rx = currentReactions[existingRxIndex];
      const hasUser = rx.userIds.some(u => isSameUserId(u, userId));

      if (hasUser) {
        const newUserIds = rx.userIds.filter(u => !isSameUserId(u, userId));
        if (newUserIds.length === 0) {
          currentReactions.splice(existingRxIndex, 1);
        } else {
          currentReactions[existingRxIndex] = {
            ...rx,
            count: newUserIds.length,
            userIds: newUserIds
          };
        }
      } else {
        currentReactions[existingRxIndex] = {
          ...rx,
          count: rx.count + 1,
          userIds: [...rx.userIds, userId]
        };
      }
    } else {
      currentReactions.push({
        emoji,
        count: 1,
        userIds: [userId]
      });
    }

    const updatedMsg: ChatMessage = {
      ...targetMsg,
      reactions: currentReactions
    };

    setMessages(prev => prev.map(m => (m.id === messageId ? { ...m, reactions: currentReactions } : m)));

    fetch(apiUrl('/api/chat/reaction'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messageId, reactions: currentReactions })
    }).catch(() => {});

    saveChatMessageToFirestore(updatedMsg).catch(() => {});
  }, [currentUser]);

  // Delete message
  const deleteMessage = useCallback(async (messageId: string) => {
    deletedMessageIdsRef.current.add(messageId);
    persistDeletedTombstones();
    setMessages(prev => prev.filter(m => m.id !== messageId));

    fetch(apiUrl('/api/chat/delete'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messageId })
    }).catch(() => {});

    try {
      await deleteChatMessageFromFirestore(messageId);
    } catch {}
  }, [persistDeletedTombstones]);

  // Persist a channel / group helper
  const persistChannel = useCallback(async (channel: ChatChannel) => {
    if (deletedChannelIdsRef.current.delete(channel.id)) persistDeletedTombstones();
    setChannels(prev => mergeChatChannels(INITIAL_CHAT_CHANNELS, prev, [channel], deletedChannelIdsRef.current));
    const chEntry = { kind: 'channel' as const, data: channel };
    const chSig = getOutboxItemSignature(chEntry);
    enqueueOutboxItem(chEntry);
    fetch(apiUrl('/api/chat/channels'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel })
    })
      .then(async res => {
        if (res.ok && isJsonResponse(res)) {
          removeOutboxItem('channel', channel.id, chSig);
          const data = await res.json().catch(() => null);
          if (data?.channel?.id) {
            setChannels(prev => mergeChatChannels(INITIAL_CHAT_CHANNELS, prev, [data.channel], deletedChannelIdsRef.current));
          }
        }
      })
      .catch(err => {
        console.warn('[Chat] Save channel queued for retry:', err);
      });
    await saveChatChannelToFirestore(channel).catch(() => {});
  }, [enqueueOutboxItem, removeOutboxItem, persistDeletedTombstones]);

  // Create public channel
  const createChannel = useCallback((newChan: Omit<ChatChannel, 'createdAt' | 'createdById'>) => {
    const channel: ChatChannel = {
      ...newChan,
      id: newChan.id || `chan-${Date.now()}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      createdById: currentUser?.id
    };
    void persistChannel(channel);
    setActiveChatId(channel.id);
    setActiveChatType('channel');
  }, [currentUser, persistChannel]);

  // Create WhatsApp-style team group with selected members
  const createGroup = useCallback(async (payload: CreateGroupPayload): Promise<ChatChannel | null> => {
    if (!currentUser || !payload.name.trim()) return null;
    const uniqueMemberIds = Array.from(new Set([currentUser.id, ...payload.memberIds.filter(Boolean)]));
    const channel: ChatChannel = {
      id: `grp-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name: payload.name.trim(),
      description: payload.description?.trim() || `مجموعة عمل (${uniqueMemberIds.length} أعضاء)`,
      icon: payload.icon || '👥',
      color: payload.color || 'emerald',
      isGroup: true,
      isPrivate: true,
      memberIds: uniqueMemberIds,
      adminIds: [currentUser.id],
      createdById: currentUser.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      department: 'مجموعة فريق'
    };

    await persistChannel(channel);
    setActiveChatId(channel.id);
    setActiveChatType('channel');

    await sendMessage({
      channelId: channel.id,
      text: `قام ${currentUser.name} بإنشاء المجموعة "${channel.name}" وإضافة ${uniqueMemberIds.length} أعضاء`,
      isSystem: true
    });

    return channel;
  }, [currentUser, persistChannel, sendMessage]);

  // Create personal private self-chat ("Me" custom space)
  const createSelfChatChannel = useCallback(async (payload: CreateSelfChatPayload): Promise<ChatChannel | null> => {
    if (!currentUser || !payload.name.trim()) return null;
    const channel: ChatChannel = {
      id: `self-${currentUser.id}-${Date.now()}`,
      name: payload.name.trim(),
      description: payload.description?.trim() || 'مساحة ملاحظات وملفات خاصة لك فقط (Me)',
      icon: payload.icon || '📝',
      color: payload.color || 'teal',
      isPrivate: true,
      isSelfChat: true,
      ownerId: currentUser.id,
      memberIds: [currentUser.id],
      createdById: currentUser.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      department: 'خاص لي'
    };

    await persistChannel(channel);
    setActiveChatId(channel.id);
    setActiveChatType('channel');
    return channel;
  }, [currentUser, persistChannel]);

  // Update channel / group details
  const updateChannel = useCallback(async (channelId: string, updates: Partial<ChatChannel>) => {
    const existing = channelsRef.current.find(c => c.id === channelId);
    if (!existing) return;
    const updated: ChatChannel = {
      ...existing,
      ...updates,
      id: channelId,
      updatedAt: new Date().toISOString()
    };
    await persistChannel(updated);
  }, [persistChannel]);

  // Add members to a group
  const addChannelMembers = useCallback(async (channelId: string, memberIds: string[]) => {
    const existing = channelsRef.current.find(c => c.id === channelId);
    if (!existing || !memberIds.length) return;
    const nextMembers = Array.from(new Set([...(existing.memberIds || []), ...memberIds]));
    const addedNames = memberIds
      .filter(id => !(existing.memberIds || []).some(m => isSameUserId(m, id)))
      .map(id => team.find(t => isSameUserId(t.id, id))?.name || id);

    await persistChannel({
      ...existing,
      memberIds: nextMembers,
      updatedAt: new Date().toISOString()
    });

    if (addedNames.length > 0 && currentUser) {
      await sendMessage({
        channelId,
        text: `أضاف ${currentUser.name}: ${addedNames.join('، ')} إلى المجموعة`,
        isSystem: true
      });
    }
  }, [persistChannel, team, currentUser, sendMessage]);

  // Remove a member from a group (or leave)
  const removeChannelMember = useCallback(async (channelId: string, memberId: string) => {
    const existing = channelsRef.current.find(c => c.id === channelId);
    if (!existing) return;
    const nextMembers = (existing.memberIds || []).filter(id => !isSameUserId(id, memberId));
    const removedName = team.find(t => isSameUserId(t.id, memberId))?.name || memberId;

    await persistChannel({
      ...existing,
      memberIds: nextMembers,
      updatedAt: new Date().toISOString()
    });

    if (currentUser) {
      const isSelfLeave = isSameUserId(memberId, currentUser.id);
      await sendMessage({
        channelId,
        text: isSelfLeave ? `غادر ${removedName} المجموعة` : `أزال ${currentUser.name} العضو ${removedName} من المجموعة`,
        isSystem: true
      });
      if (isSelfLeave && activeChatRef.current.id === channelId) {
        setActiveChatId('general');
        setActiveChatType('channel');
      }
    }
  }, [persistChannel, team, currentUser, sendMessage]);

  // Delete a channel / group / self-chat
  const deleteChannel = useCallback(async (channelId: string) => {
    deletedChannelIdsRef.current.add(channelId);
    messagesRef.current
      .filter(m => m.channelId === channelId && m.id)
      .forEach(m => deletedMessageIdsRef.current.add(m.id));
    persistDeletedTombstones();
    setChannels(prev => prev.filter(c => c.id !== channelId));
    setMessages(prev => prev.filter(m => m.channelId !== channelId));
    if (activeChatRef.current.type === 'channel' && activeChatRef.current.id === channelId) {
      setActiveChatId('general');
      setActiveChatType('channel');
    }
    fetch(apiUrl('/api/chat/channels/delete'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channelId })
    }).catch(() => {});
    await deleteChatChannelFromFirestore(channelId).catch(() => {});
  }, [persistDeletedTombstones]);

  // Clear all non-self messages (admin reset)
  const clearAllMessages = useCallback(async () => {
    messagesRef.current
      .filter(m => !isSelfChatMessage(m, channelsRef.current) && m.id)
      .forEach(m => deletedMessageIdsRef.current.add(m.id));
    persistDeletedTombstones();
    setMessages(prev => prev.filter(m => isSelfChatMessage(m, channelsRef.current)));

    fetch(apiUrl('/api/chat/clear'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    }).catch(() => {});

    await clearAllChatMessagesFromFirestore();
  }, [persistDeletedTombstones]);

  // Clear current active conversation messages (syncs both channels and 1-on-1 DMs across devices)
  const clearCurrentChat = useCallback(async () => {
    const toDelete = messagesRef.current.filter(m =>
      activeChatType === 'channel'
        ? m.channelId === activeChatId
        : !m.channelId &&
          (isSameUserId(activeChatId, currentUser?.id)
            ? isSameUserId(m.senderId, currentUser?.id) && isSameUserId(m.recipientId, currentUser?.id)
            : (isSameUserId(m.senderId, currentUser?.id) && isSameUserId(m.recipientId, activeChatId)) ||
              (isSameUserId(m.senderId, activeChatId) && isSameUserId(m.recipientId, currentUser?.id)))
    );

    toDelete.forEach(d => {
      if (d.id) deletedMessageIdsRef.current.add(d.id);
    });
    persistDeletedTombstones();
    setMessages(prev => prev.filter(m => !toDelete.some(d => d.id === m.id)));

    if (activeChatType === 'channel') {
      fetch(apiUrl('/api/chat/clear'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channelId: activeChatId })
      }).catch(() => {});
    } else if (currentUser?.id) {
      fetch(apiUrl('/api/chat/clear'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ directPairKey: `${currentUser.id}__${activeChatId}` })
      }).catch(() => {});
    }

    for (const msg of toDelete) {
      await deleteChatMessageFromFirestore(msg.id);
    }
  }, [activeChatId, activeChatType, currentUser, persistDeletedTombstones]);

  const activeChannel = useMemo(() => {
    if (activeChatType !== 'channel') return null;
    return channels.find(c => c.id === activeChatId) || null;
  }, [activeChatType, activeChatId, channels]);

  const activeIsSelfChat = useMemo(() => {
    if (!currentUser) return false;
    if (activeChatType === 'dm') return isSameUserId(activeChatId, currentUser.id);
    return Boolean(activeChannel?.isSelfChat || activeChatId.startsWith('self-'));
  }, [activeChatType, activeChatId, activeChannel, currentUser]);

  const activeTargetDetails = useMemo(() => {
    if (activeChatType === 'channel') {
      const ch = activeChannel;
      if (ch?.isSelfChat) {
        return {
          name: ch.name,
          role: 'شات خاص لك فقط (Me) • لا يراه أحد سواك',
          avatar: undefined,
          status: undefined
        };
      }
      if (ch?.isGroup) {
        const count = (ch.memberIds || []).length;
        const memberNames = (ch.memberIds || [])
          .map(id => team.find(t => isSameUserId(t.id, id))?.name)
          .filter(Boolean)
          .slice(0, 4)
          .join('، ');
        return {
          name: ch.name,
          role: memberNames ? `${count} أعضاء: ${memberNames}${count > 4 ? '...' : ''}` : ch.description,
          avatar: undefined,
          status: undefined
        };
      }
      return {
        name: ch ? ch.name : 'عام الفريق',
        role: ch?.description || 'قناة فريق العمل العامة',
        avatar: undefined,
        status: undefined
      };
    }

    if (currentUser && isSameUserId(activeChatId, currentUser.id)) {
      return {
        name: `${currentUser.name} (أنا / Me)`,
        role: 'مراسلة نفسك • احفظ ملاحظاتك وملفاتك الخاصة بخصوصية تامة',
        avatar: currentUser.avatar,
        status: 'online' as const
      };
    }

    const member = team.find(m => isSameUserId(m.id, activeChatId));
    return {
      name: member?.name || 'عضو الفريق',
      role: member?.role || member?.department || 'عضو الفريق',
      avatar: member?.avatar,
      status: member?.status || 'online'
    };
  }, [activeChatType, activeChatId, activeChannel, team, currentUser]);

  const value: ChatContextType = {
    channels,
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
    createChannel,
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
    unreadChatNotifications,
    markAsRead,
    markAllChatAsRead,
    soundEnabled,
    setSoundEnabled,
    activeTargetName: activeTargetDetails.name,
    activeTargetAvatar: activeTargetDetails.avatar,
    activeTargetRole: activeTargetDetails.role,
    activeTargetStatus: activeTargetDetails.status,
    isTypingNotice: null
  };

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
};

export const useChat = (): ChatContextType => {
  const context = useContext(ChatContext);
  if (!context) {
    throw new Error('useChat must be used within a ChatProvider');
  }
  return context;
};
