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
  onChatChannelsSnapshot
} from '../firebase';
import {
  isSameUserId,
  isChannelVisibleToUser,
  isSelfChatMessage,
  computeUnreadCounts
} from '../utils/chatSecurity';
import { triggerUniversalNotification, playAudioNotification } from '../utils/notificationSystem';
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
  markAsRead: (targetId: string, type?: 'channel' | 'dm') => void;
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
const SOUND_STORAGE_KEY = 'swiftmynd_chat_sound_enabled';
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
  playAudioNotification('chat');
};

function mergeChannelsLists(base: ChatChannel[], incoming: ChatChannel[]): ChatChannel[] {
  const map = new Map<string, ChatChannel>();
  INITIAL_CHAT_CHANNELS.forEach(c => map.set(c.id, c));
  base.forEach(c => {
    if (c && c.id) map.set(c.id, c);
  });
  incoming.forEach(c => {
    if (!c || !c.id) return;
    const prev = map.get(c.id);
    if (!prev) {
      map.set(c.id, c);
    } else {
      const prevTs = new Date(prev.updatedAt || prev.createdAt || 0).getTime();
      const nextTs = new Date(c.updatedAt || c.createdAt || 0).getTime();
      map.set(c.id, nextTs >= prevTs ? { ...prev, ...c } : { ...c, ...prev });
    }
  });
  return Array.from(map.values());
}

function mergeMessagesLists(base: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const map = new Map<string, ChatMessage>();
  base.forEach(m => {
    if (m?.id && !isDemoMessage(m.id)) map.set(m.id, m);
  });
  incoming.forEach(m => {
    if (!m?.id || isDemoMessage(m.id)) return;
    const prev = map.get(m.id);
    if (!prev) {
      map.set(m.id, m);
    } else {
      // Union readBy so read receipts NEVER regress
      const mergedReadBy: string[] = [];
      [...(prev.readBy || []), ...(m.readBy || [])].forEach(id => {
        if (id && !mergedReadBy.some(existing => isSameUserId(existing, id))) {
          mergedReadBy.push(id);
        }
      });
      const mergedReadDetails = {
        ...(prev.readByDetails || {}),
        ...(m.readByDetails || {})
      };
      const isRead = prev.status === 'read' || m.status === 'read' || mergedReadBy.some(id => !isSameUserId(id, m.senderId));
      map.set(m.id, {
        ...prev,
        ...m,
        readBy: mergedReadBy,
        readByDetails: mergedReadDetails,
        status: isRead ? 'read' : (m.status || prev.status || 'sent'),
        readAt: prev.readAt || m.readAt
      });
    }
  });
  return Array.from(map.values()).sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );
}

export const ChatProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser, isAuthenticated, team, activeTab } = useCRM();
  const currentUserRef = useRef(currentUser);
  currentUserRef.current = currentUser;
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;

  // Track already-notified message IDs and initial load priming
  const notifiedIdsRef = useRef<Set<string>>(new Set());
  const isPrimedRef = useRef<boolean>(false);

  // Channels state (default public channels + synced custom groups + self-chat channels)
  const [channels, setChannels] = useState<ChatChannel[]>(() => {
    try {
      const saved = localStorage.getItem(CHANNELS_STORAGE_KEY) || localStorage.getItem('swiftmynd_team_chat_channels_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return mergeChannelsLists(INITIAL_CHAT_CHANNELS, parsed);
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

  // Active chat selection
  const [activeChatId, setActiveChatId] = useState<string>('general');
  const [activeChatType, setActiveChatType] = useState<'channel' | 'dm'>('channel');
  const activeChatRef = useRef({ id: activeChatId, type: activeChatType });
  activeChatRef.current = { id: activeChatId, type: activeChatType };

  // Sound preference
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SOUND_STORAGE_KEY);
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  const setSoundEnabled = (val: boolean) => {
    setSoundEnabledState(val);
    try {
      localStorage.setItem(SOUND_STORAGE_KEY, String(val));
    } catch {}
  };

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

    // If user is currently looking at this exact chat tab & conversation, don't pop a loud toast
    const isViewingSameChat =
      activeTabRef.current === 'chat' &&
      typeof document !== 'undefined' &&
      !document.hidden &&
      ((incoming.channelId && activeChatRef.current.type === 'channel' && activeChatRef.current.id === incoming.channelId) ||
        (!incoming.channelId && activeChatRef.current.type === 'dm' && isSameUserId(activeChatRef.current.id, incoming.senderId)));
    if (isViewingSameChat) return;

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

  // Real-time synchronization with Server SSE & Firestore (Dual-Engine Live Sync)
  useEffect(() => {
    if (!isAuthenticated || !currentUser?.id) return;
    isPrimedRef.current = false;

    purgeDemoChatMessagesFromFirestore();
    try {
      localStorage.removeItem('swiftmynd_team_chat_messages_v1');
    } catch {}

    const fetchServerChat = async (isInitial = false) => {
      try {
        const res = await fetch('/api/chat', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.channels) && data.channels.length > 0) {
            setChannels(prev => mergeChannelsLists(prev, data.channels));
          }
          if (Array.isArray(data.messages)) {
            if (isInitial) {
              data.messages.forEach((m: any) => {
                if (m?.id) notifiedIdsRef.current.add(m.id);
              });
            } else {
              data.messages.forEach((m: any) => maybeNotifyIncoming(m));
            }
            setMessages(prev => mergeMessagesLists(prev, data.messages));
          }
        }
      } catch (err) {
        console.warn('[Chat] Initial fetch notice:', err);
      } finally {
        if (isInitial) {
          setTimeout(() => {
            isPrimedRef.current = true;
          }, 800);
        }
      }
    };
    fetchServerChat(true);

    // SSE stream for 0ms cross-device delivery
    let eventSource: EventSource | null = null;
    try {
      eventSource = new EventSource('/api/live-sync');
      eventSource.onmessage = event => {
        try {
          const payload = JSON.parse(event.data);

          if (payload.type === 'CHAT_MESSAGE' && payload.message) {
            const incoming: ChatMessage = payload.message;
            if (isDemoMessage(incoming.id)) return;
            setMessages(prev => mergeMessagesLists(prev, [incoming]));
            maybeNotifyIncoming(incoming);
          } else if (payload.type === 'CHAT_CHANNEL_MUTATION') {
            if (payload.action === 'delete' && payload.channelId) {
              setChannels(prev => prev.filter(c => c.id !== payload.channelId));
              setMessages(prev => prev.filter(m => m.channelId !== payload.channelId));
              if (activeChatRef.current.type === 'channel' && activeChatRef.current.id === payload.channelId) {
                setActiveChatId('general');
                setActiveChatType('channel');
              }
            } else if (payload.channel && payload.channel.id) {
              setChannels(prev => mergeChannelsLists(prev, [payload.channel]));
            }
          } else if (payload.type === 'CHAT_MESSAGES_READ') {
            const updatedIds = new Set<string>(payload.messageIds || []);
            const readerId = payload.readerId;
            const readAt = payload.readAt || new Date().toISOString();
            setMessages(prev => {
              let changed = false;
              const next = prev.map(m => {
                if (updatedIds.has(m.id)) {
                  const currentReadBy = m.readBy || [];
                  if (!currentReadBy.some(u => isSameUserId(u, readerId))) {
                    changed = true;
                    return {
                      ...m,
                      readBy: [...currentReadBy, readerId],
                      readByDetails: { ...(m.readByDetails || {}), [readerId]: readAt },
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
          } else if (payload.type === 'CHAT_DELETE') {
            setMessages(prev => prev.filter(m => m.id !== payload.messageId));
          } else if (payload.type === 'CHAT_CLEAR') {
            if (payload.channelId) {
              setMessages(prev => prev.filter(m => m.channelId !== payload.channelId));
            } else {
              setMessages(prev => prev.filter(m => isSelfChatMessage(m, channelsRef.current)));
            }
          }
        } catch {}
      };
    } catch (e) {
      console.warn('[Chat] EventSource SSE connection notice:', e);
    }

    // Polling fallback every 10s when tab is visible
    const pollInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchServerChat(false);
    }, 10000);

    // Firestore real-time listeners
    const unsubscribeMessages = onChatMessagesSnapshot(remoteMessages => {
      if (Array.isArray(remoteMessages) && remoteMessages.length > 0) {
        remoteMessages.forEach(m => maybeNotifyIncoming(m));
        setMessages(prev => mergeMessagesLists(prev, remoteMessages));
      }
    });

    const unsubscribeChannels = onChatChannelsSnapshot(remoteChannels => {
      if (Array.isArray(remoteChannels) && remoteChannels.length > 0) {
        setChannels(prev => mergeChannelsLists(prev, remoteChannels));
      }
    });

    return () => {
      if (eventSource) eventSource.close();
      clearInterval(pollInterval);
      if (typeof unsubscribeMessages === 'function') unsubscribeMessages();
      if (typeof unsubscribeChannels === 'function') unsubscribeChannels();
    };
  }, [isAuthenticated, currentUser?.id, maybeNotifyIncoming]);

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

    const toUpdate: ChatMessage[] = [];
    setMessages(prev => {
      let changed = false;
      const next = prev.map(msg => {
        if (isSameUserId(msg.senderId, readerId)) return msg;
        if (isSelfChatMessage(msg, channelsRef.current)) return msg;

        const isDMFromTargetToMe =
          !msg.channelId &&
          isSameUserId(msg.senderId, targetId) &&
          isSameUserId(msg.recipientId, readerId);
        const isChannelTarget = Boolean(msg.channelId && msg.channelId === targetId);

        if (isDMFromTargetToMe || isChannelTarget) {
          const alreadyRead = Array.isArray(msg.readBy) && msg.readBy.some(id => isSameUserId(id, readerId));
          if (!alreadyRead) {
            changed = true;
            const updatedMsg: ChatMessage = {
              ...msg,
              readBy: [...(msg.readBy || [msg.senderId]), readerId],
              readByDetails: { ...(msg.readByDetails || {}), [readerId]: readAt },
              status: 'read' as const,
              readAt: msg.readAt || readAt
            };
            toUpdate.push(updatedMsg);
            return updatedMsg;
          }
        }
        return msg;
      });
      return changed ? next : prev;
    });

    if (toUpdate.length > 0 || effectiveType === 'channel' || effectiveType === 'dm') {
      const isChan = effectiveType === 'channel' || channelsRef.current.some(c => c.id === targetId);
      fetch('/api/chat/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          readerId,
          targetId,
          channelId: isChan ? targetId : undefined
        })
      }).catch(err => console.warn('[Chat] Server read sync notice:', err));

      if (toUpdate.length > 0) {
        markChatMessagesReadInFirestore(toUpdate, readerId, readAt).catch(() => {});
      }
    }
  }, [currentUser]);

  // Switch active conversation
  const setActiveChat = useCallback((id: string, type: 'channel' | 'dm') => {
    setActiveChatId(id);
    setActiveChatType(type);
    markAsRead(id, type);
  }, [markAsRead]);

  // Auto-mark messages as read ONLY while user is actively on the Chat tab
  useEffect(() => {
    if (!currentUser || !activeChatId || activeTab !== 'chat') return;
    if (activeChatType === 'dm' && isSameUserId(activeChatId, currentUser.id)) return;
    const currentUserId = currentUser.id;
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

    const targetChannel = channelId ? channelsRef.current.find(c => c.id === channelId) : undefined;
    const selfFlag = Boolean(
      isSelfChat ||
      targetChannel?.isSelfChat ||
      (channelId && channelId.startsWith('self-')) ||
      (!channelId && recipientId && isSameUserId(recipientId, currentUser.id))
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

    const newMessage: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      channelId,
      recipientId,
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderAvatar: currentUser.avatar,
      senderRole: currentUser.role,
      senderDepartment: currentUser.department,
      text: text.trim(),
      timestamp: new Date().toISOString(),
      attachments,
      replyTo,
      reactions: [],
      mentionedUserIds: mentionedUserIds.length > 0 ? mentionedUserIds : undefined,
      isSelfChat: selfFlag || undefined,
      isSystem: isSystem || undefined,
      readBy: [currentUser.id],
      readByDetails: { [currentUser.id]: new Date().toISOString() },
      status: selfFlag ? 'read' : 'sent'
    };

    notifiedIdsRef.current.add(newMessage.id);
    setMessages(prev => mergeMessagesLists(prev, [newMessage]));

    if (soundEnabled && !isSystem) {
      playTone();
    }

    fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: newMessage })
    }).catch(err => console.warn('[Chat] Server broadcast notice:', err));

    try {
      await saveChatMessageToFirestore(newMessage);
    } catch (e) {
      console.warn('Firestore chat save fallback to local:', e);
    }
  }, [currentUser, soundEnabled, team]);

  // Add / Toggle reaction
  const addReaction = useCallback(async (messageId: string, emoji: string) => {
    if (!currentUser) return;
    const userId = currentUser.id;

    setMessages(prev =>
      prev.map(msg => {
        if (msg.id !== messageId) return msg;

        const currentReactions = msg.reactions ? [...msg.reactions] : [];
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
          ...msg,
          reactions: currentReactions
        };

        fetch('/api/chat/reaction', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messageId, reactions: currentReactions })
        }).catch(() => {});

        saveChatMessageToFirestore(updatedMsg).catch(() => {});
        return updatedMsg;
      })
    );
  }, [currentUser]);

  // Delete message
  const deleteMessage = useCallback(async (messageId: string) => {
    setMessages(prev => prev.filter(m => m.id !== messageId));

    fetch('/api/chat/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messageId })
    }).catch(() => {});

    try {
      await deleteChatMessageFromFirestore(messageId);
    } catch {}
  }, []);

  // Persist a channel / group helper
  const persistChannel = useCallback(async (channel: ChatChannel) => {
    setChannels(prev => mergeChannelsLists(prev, [channel]));
    fetch('/api/chat/channels', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel })
    }).catch(err => console.warn('[Chat] Save channel server notice:', err));
    await saveChatChannelToFirestore(channel).catch(() => {});
  }, []);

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
    setChannels(prev => prev.filter(c => c.id !== channelId));
    setMessages(prev => prev.filter(m => m.channelId !== channelId));
    if (activeChatRef.current.type === 'channel' && activeChatRef.current.id === channelId) {
      setActiveChatId('general');
      setActiveChatType('channel');
    }
    fetch('/api/chat/channels/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channelId })
    }).catch(() => {});
    await deleteChatChannelFromFirestore(channelId).catch(() => {});
  }, []);

  // Clear all non-self messages (admin reset)
  const clearAllMessages = useCallback(async () => {
    setMessages(prev => prev.filter(m => isSelfChatMessage(m, channelsRef.current)));

    fetch('/api/chat/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    }).catch(() => {});

    await clearAllChatMessagesFromFirestore();
  }, []);

  // Clear current active conversation messages
  const clearCurrentChat = useCallback(async () => {
    const toDelete = messages.filter(m =>
      activeChatType === 'channel'
        ? m.channelId === activeChatId
        : !m.channelId &&
          (isSameUserId(activeChatId, currentUser?.id)
            ? isSameUserId(m.senderId, currentUser?.id) && isSameUserId(m.recipientId, currentUser?.id)
            : (isSameUserId(m.senderId, currentUser?.id) && isSameUserId(m.recipientId, activeChatId)) ||
              (isSameUserId(m.senderId, activeChatId) && isSameUserId(m.recipientId, currentUser?.id)))
    );

    setMessages(prev => prev.filter(m => !toDelete.some(d => d.id === m.id)));

    if (activeChatType === 'channel') {
      fetch('/api/chat/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channelId: activeChatId })
      }).catch(() => {});
    }

    for (const msg of toDelete) {
      await deleteChatMessageFromFirestore(msg.id);
    }
  }, [messages, activeChatId, activeChatType, currentUser]);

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
    markAsRead,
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
