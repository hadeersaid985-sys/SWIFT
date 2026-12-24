import type { ChatChannel, ChatMessage, TeamMember } from '../types/crm';

export interface ConversationPair {
  pairKey: string;
  memberA: TeamMember;
  memberB: TeamMember;
  messages: ChatMessage[];
  lastMessage: ChatMessage;
}

export interface MessageReceiptState {
  isRead: boolean;
  readByOtherIds: string[];
  readByNames: string[];
  expectedCount: number;
  isAllRead: boolean;
  label: string;
}

/**
 * Checks if a user is an admin or manager with supervisory privileges.
 */
export function isUserChatAdmin(user?: TeamMember | null): boolean {
  if (!user) return false;
  return user.accessLevel === 'admin' || user.id === 'user-1';
}

/**
 * Checks if two user IDs represent the same canonical team member (accounting for legacy IDs and aliases).
 */
export function isSameUserId(idA?: string | null, idB?: string | null): boolean {
  if (!idA || !idB) return false;
  if (idA === idB) return true;
  const a = idA.trim().toLowerCase();
  const b = idB.trim().toLowerCase();
  if (a === b) return true;

  const aliases: Record<string, string[]> = {
    'user-mariam': ['user-mariam', 'user-1793097751331', 'user-1793016396281', 'mariam', 'مريم'],
    'user-islam': ['user-islam', 'user-1793025675186', 'user-1793016178916', 'islam', 'اسلام', 'إسلام'],
    'user-roaa': ['user-roaa', 'user-1793016462810', 'roaa', 'رواء'],
    'user-eman': ['user-eman', 'eman', 'eman ashraf', 'ايمان', 'إيمان'],
    'user-aya': ['user-aya', 'user-1793016503819', 'aya', 'aya gaber', 'آية', 'ايه', 'آيه'],
    'user-yomna': ['user-yomna', 'yomna', 'يمنى', 'يمنه'],
    'user-amira': ['user-amira', 'amira', 'اميرة', 'أميرة', 'اميره'],
    'user-1': ['user-1', 'user-admin', 'hadeer', 'hadeer said', 'هدير', 'هدير سعيد', 'admin']
  };

  for (const list of Object.values(aliases)) {
    const hasA = list.includes(a);
    const hasB = list.includes(b);
    if (hasA && hasB) return true;
  }

  return false;
}

/**
 * Checks whether a message belongs to a personal self-chat ("Me" / Notes to Self).
 * Self-chat messages are ALWAYS strictly private to their owner.
 */
export function isSelfChatMessage(msg?: ChatMessage | null, channels?: ChatChannel[]): boolean {
  if (!msg) return false;
  if (msg.isSelfChat) return true;
  if (!msg.channelId && msg.senderId && msg.recipientId && isSameUserId(msg.senderId, msg.recipientId)) {
    return true;
  }
  if (msg.channelId && msg.channelId.startsWith('self-')) {
    return true;
  }
  if (msg.channelId && channels && channels.length > 0) {
    const ch = channels.find(c => c.id === msg.channelId);
    if (ch?.isSelfChat) return true;
  }
  return false;
}

/**
 * Checks whether a user is allowed to see a given channel / group / self-chat.
 * - Self-chat channels (`isSelfChat`): strictly visible ONLY to `ownerId` (or `createdById`).
 * - Private groups (`isGroup` or `isPrivate` with `memberIds`): strictly visible to members (and creator/admins of the group).
 * - Public channels: visible to everyone.
 */
export function isChannelVisibleToUser(channel: ChatChannel, currentUser?: TeamMember | null): boolean {
  if (!currentUser || !channel) return false;
  const userId = currentUser.id;

  if (channel.isSelfChat || channel.id.startsWith('self-')) {
    const owner = channel.ownerId || channel.createdById;
    return Boolean(owner && isSameUserId(owner, userId));
  }

  if (channel.isGroup || channel.isPrivate) {
    if (channel.createdById && isSameUserId(channel.createdById, userId)) return true;
    if (Array.isArray(channel.adminIds) && channel.adminIds.some(id => isSameUserId(id, userId))) return true;
    if (Array.isArray(channel.memberIds) && channel.memberIds.some(id => isSameUserId(id, userId))) return true;
    // Groups without explicit memberIds fallback to false for safety
    return !Array.isArray(channel.memberIds) && !channel.isPrivate;
  }

  return true;
}

/**
 * Checks if a user can manage (add/remove members, rename, delete) a group channel.
 */
export function canUserManageGroup(channel?: ChatChannel | null, currentUser?: TeamMember | null): boolean {
  if (!channel || !currentUser) return false;
  if (channel.isSelfChat) {
    const owner = channel.ownerId || channel.createdById;
    return Boolean(owner && isSameUserId(owner, currentUser.id));
  }
  if (isUserChatAdmin(currentUser)) return true;
  if (channel.createdById && isSameUserId(channel.createdById, currentUser.id)) return true;
  if (Array.isArray(channel.adminIds) && channel.adminIds.some(id => isSameUserId(id, currentUser.id))) return true;
  return false;
}

/**
 * Checks if a given message involves the user as sender or recipient.
 */
export function isUserParticipantInMessage(message: ChatMessage, userId: string): boolean {
  if (!userId) return false;
  return isSameUserId(message.senderId, userId) || isSameUserId(message.recipientId, userId);
}

/**
 * Filter messages visible to a user based on strict role-based access:
 * - Self-chat messages: ONLY visible to their owner (never visible in audit mode or to other users).
 * - Admin Audit Mode: Admin inspecting a 1-on-1 conversation between two different employees.
 * - Channels / Groups: visible if user can access that channel (checked by caller via isChannelVisibleToUser).
 * - DMs: strictly between currentUser and activeChatId.
 */
export function getVisibleMessagesForChat({
  messages,
  currentUser,
  activeChatId,
  activeChatType,
  isAuditMode = false,
  auditPair = null,
  channels = []
}: {
  messages: ChatMessage[];
  currentUser: TeamMember | null;
  activeChatId: string;
  activeChatType: 'channel' | 'dm';
  isAuditMode?: boolean;
  auditPair?: { memberAId: string; memberBId: string } | null;
  channels?: ChatChannel[];
}): ChatMessage[] {
  if (!currentUser) return [];

  const isAdmin = isUserChatAdmin(currentUser);

  // 1. Admin Audit Mode: Admin inspecting a conversation between two DIFFERENT employees (excludes self-chats!)
  if (isAdmin && isAuditMode && auditPair) {
    const { memberAId, memberBId } = auditPair;
    if (isSameUserId(memberAId, memberBId)) return [];
    return messages
      .filter(
        m =>
          !m.channelId &&
          !isSelfChatMessage(m, channels) &&
          ((isSameUserId(m.senderId, memberAId) && isSameUserId(m.recipientId, memberBId)) ||
            (isSameUserId(m.senderId, memberBId) && isSameUserId(m.recipientId, memberAId)))
      )
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  }

  // 2. Channel / Group / Self-Chat channel messages
  if (activeChatType === 'channel') {
    const targetChannel = channels.find(c => c.id === activeChatId);
    if (targetChannel && !isChannelVisibleToUser(targetChannel, currentUser)) {
      return [];
    }
    if (activeChatId.startsWith('self-')) {
      return messages
        .filter(m => m.channelId === activeChatId && isSameUserId(m.senderId, currentUser.id))
        .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
    }
    return messages
      .filter(m => m.channelId === activeChatId)
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  }

  // 3. Default "Me" Self-Chat (DM with yourself)
  if (isSameUserId(activeChatId, currentUser.id)) {
    return messages
      .filter(
        m =>
          !m.channelId &&
          isSameUserId(m.senderId, currentUser.id) &&
          isSameUserId(m.recipientId, currentUser.id)
      )
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  }

  // 4. 1-on-1 Direct Messages between currentUser and activeChatId
  return messages
    .filter(
      m =>
        !m.channelId &&
        !isSelfChatMessage(m, channels) &&
        ((isSameUserId(m.senderId, currentUser.id) && isSameUserId(m.recipientId, activeChatId)) ||
          (isSameUserId(m.senderId, activeChatId) && isSameUserId(m.recipientId, currentUser.id)))
    )
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
}

/**
 * Groups all team 1-on-1 conversations across the entire organization for the Admin audit view.
 * Strictly EXCLUDES personal self-chats ("Me" notes to self).
 */
export function buildAllTeamConversations({
  messages,
  team
}: {
  messages: ChatMessage[];
  team: TeamMember[];
}): ConversationPair[] {
  const map = new Map<string, ConversationPair>();

  messages.forEach(m => {
    if (!m.channelId && m.senderId && m.recipientId) {
      // NEVER expose personal self-chats in admin audit mode
      if (m.isSelfChat || isSameUserId(m.senderId, m.recipientId)) return;

      const sortedIds = [m.senderId, m.recipientId].sort();
      const pairKey = sortedIds.join('__');

      const memA =
        team.find(x => isSameUserId(x.id, sortedIds[0])) ||
        (({
          id: sortedIds[0],
          name: m.senderId === sortedIds[0] ? m.senderName : 'عضو الفريق',
          avatar: m.senderId === sortedIds[0] ? m.senderAvatar : '',
          role: m.senderId === sortedIds[0] ? m.senderRole : '',
          department: m.senderId === sortedIds[0] ? m.senderDepartment : ''
        } as unknown) as TeamMember);

      const memB =
        team.find(x => isSameUserId(x.id, sortedIds[1])) ||
        (({
          id: sortedIds[1],
          name: m.senderId === sortedIds[1] ? m.senderName : 'عضو الفريق',
          avatar: m.senderId === sortedIds[1] ? m.senderAvatar : '',
          role: m.senderId === sortedIds[1] ? m.senderRole : '',
          department: m.senderId === sortedIds[1] ? m.senderDepartment : ''
        } as unknown) as TeamMember);

      if (!map.has(pairKey)) {
        map.set(pairKey, {
          pairKey,
          memberA: memA,
          memberB: memB,
          messages: [],
          lastMessage: m
        });
      }

      const entry = map.get(pairKey)!;
      entry.messages.push(m);
      if (new Date(m.timestamp).getTime() > new Date(entry.lastMessage.timestamp).getTime()) {
        entry.lastMessage = m;
      }
    }
  });

  return Array.from(map.values()).sort(
    (a, b) => new Date(b.lastMessage.timestamp).getTime() - new Date(a.lastMessage.timestamp).getTime()
  );
}

/**
 * Filter which team members are visible in the chat list:
 * - Admin: sees all team members (excluding self — self has its own pinned "أنا (Me)" card).
 * - Non-admin employee: sees members they chatted with, admin, active DM, or all team when includeAllTeam=true.
 */
export function getVisibleTeamMembersForUser({
  team,
  currentUser,
  messages,
  activeChatId,
  activeChatType,
  searchQuery = '',
  includeAllTeam = false
}: {
  team: TeamMember[];
  currentUser: TeamMember | null;
  messages: ChatMessage[];
  activeChatId?: string;
  activeChatType?: 'channel' | 'dm';
  searchQuery?: string;
  includeAllTeam?: boolean;
}): TeamMember[] {
  if (!currentUser) return [];

  const isAdmin = isUserChatAdmin(currentUser);
  const myId = currentUser.id;

  const matchesSearch = (m: TeamMember) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      m.name.toLowerCase().includes(q) ||
      (m.role && m.role.toLowerCase().includes(q)) ||
      (m.department && m.department.toLowerCase().includes(q))
    );
  };

  if (isAdmin || includeAllTeam) {
    return team
      .filter(m => !isSameUserId(m.id, myId))
      .filter(matchesSearch);
  }

  const chattedMemberIds = new Set<string>();

  messages.forEach(m => {
    if (!m.channelId && !isSameUserId(m.senderId, m.recipientId)) {
      if (isSameUserId(m.senderId, myId) && m.recipientId) {
        team.forEach(t => {
          if (isSameUserId(t.id, m.recipientId)) chattedMemberIds.add(t.id);
        });
      } else if (isSameUserId(m.recipientId, myId) && m.senderId) {
        team.forEach(t => {
          if (isSameUserId(t.id, m.senderId)) chattedMemberIds.add(t.id);
        });
      }
    }
  });

  const adminMember = team.find(m => m.id === 'user-1' || m.accessLevel === 'admin');
  if (adminMember && !isSameUserId(adminMember.id, myId)) {
    chattedMemberIds.add(adminMember.id);
  }

  if (activeChatType === 'dm' && activeChatId && !isSameUserId(activeChatId, myId)) {
    team.forEach(t => {
      if (isSameUserId(t.id, activeChatId)) chattedMemberIds.add(t.id);
    });
  }

  return team
    .filter(m => !isSameUserId(m.id, myId) && chattedMemberIds.has(m.id))
    .filter(matchesSearch);
}

/**
 * WhatsApp-style read receipt calculation:
 * - Self-chat ("Me"): always considered seen (2 blue checks ✓✓).
 * - Direct 1-on-1: true if recipient is present in readBy array (or status === 'read').
 * - Channel / Group: true as soon as any member other than the sender has viewed the message (2 blue checks ✓✓).
 */
export function isMessageReadByRecipient(
  msg?: ChatMessage | null,
  _currentUserId?: string | null
): boolean {
  if (!msg) return false;
  if (isSelfChatMessage(msg)) return true;

  // In Channels / Groups: read when at least one member other than sender has read it
  if (msg.channelId) {
    if (Array.isArray(msg.readBy) && msg.readBy.length > 0) {
      return msg.readBy.some(readerId => !isSameUserId(readerId, msg.senderId));
    }
    return msg.status === 'read';
  }

  // In Direct Messages (DMs): check recipient explicitly first
  if (msg.recipientId) {
    if (Array.isArray(msg.readBy) && msg.readBy.length > 0) {
      if (msg.readBy.some(readerId => isSameUserId(readerId, msg.recipientId))) {
        return true;
      }
    }
    return msg.status === 'read';
  }

  if (Array.isArray(msg.readBy) && msg.readBy.length > 0) {
    return msg.readBy.some(readerId => !isSameUserId(readerId, msg.senderId));
  }

  return msg.status === 'read';
}

/**
 * Detailed WhatsApp-style receipt state for tooltips and Message Info modal.
 */
export function getMessageReceiptState(
  msg: ChatMessage,
  team: TeamMember[],
  channel?: ChatChannel | null
): MessageReceiptState {
  if (isSelfChatMessage(msg, channel ? [channel] : undefined)) {
    return {
      isRead: true,
      readByOtherIds: [],
      readByNames: [],
      expectedCount: 0,
      isAllRead: true,
      label: 'ملاحظة خاصة لك (تم الحفظ ✓✓)'
    };
  }

  const readBy = Array.isArray(msg.readBy) ? msg.readBy : [];
  const otherReaders = readBy.filter(id => !isSameUserId(id, msg.senderId));
  const uniqueReaderIds: string[] = [];
  otherReaders.forEach(id => {
    if (!uniqueReaderIds.some(u => isSameUserId(u, id))) {
      uniqueReaderIds.push(id);
    }
  });

  const readByNames = uniqueReaderIds.map(id => {
    const m = team.find(t => isSameUserId(t.id, id));
    return m?.name || id;
  });

  const isRead = isMessageReadByRecipient(msg);

  let expectedCount = 1;
  if (msg.channelId) {
    if (channel?.isGroup && Array.isArray(channel.memberIds) && channel.memberIds.length > 0) {
      expectedCount = Math.max(1, channel.memberIds.filter(id => !isSameUserId(id, msg.senderId)).length);
    } else {
      expectedCount = Math.max(1, team.filter(m => !isSameUserId(m.id, msg.senderId)).length);
    }
  }

  const isAllRead = uniqueReaderIds.length >= expectedCount && isRead;

  let label = 'تم الإرسال - لم تُقرأ بعد (✓)';
  if (isRead) {
    if (msg.channelId) {
      label = readByNames.length > 0
        ? `شوهدت بواسطة ${readByNames.length} من ${expectedCount}: ${readByNames.slice(0, 3).join('، ')}`
        : 'تمت القراءة (✓✓)';
    } else {
      label = readByNames.length > 0
        ? `تمت القراءة بواسطة ${readByNames[0]} (✓✓)`
        : 'تمت القراءة من المستلم (✓✓)';
    }
  }

  return {
    isRead,
    readByOtherIds: uniqueReaderIds,
    readByNames,
    expectedCount,
    isAllRead,
    label
  };
}

/**
 * Computes accurate WhatsApp-style unread counts persisted via message.readBy
 * (with optional readTargets timestamp map for immediate optimistic clearing).
 * Excludes: own messages, self-chats, and messages in groups/channels user cannot access.
 */
export function computeUnreadCounts({
  messages,
  channels,
  currentUser,
  readTargets = {}
}: {
  messages: ChatMessage[];
  channels: ChatChannel[];
  currentUser?: TeamMember | null;
  readTargets?: Record<string, number>;
}): { total: number; perTarget: Record<string, number> } {
  const perTarget: Record<string, number> = {};
  if (!currentUser) return { total: 0, perTarget };

  const myId = currentUser.id;
  const visibleChannelIds = new Set(
    channels.filter(c => isChannelVisibleToUser(c, currentUser)).map(c => c.id)
  );

  messages.forEach(msg => {
    if (!msg || !msg.senderId) return;
    if (isSameUserId(msg.senderId, myId)) return; // Own messages are never unread
    if (isSelfChatMessage(msg, channels)) return; // Self-chats never unread
    if (msg.isSystem) return; // System join/rename notices don't nag unread badge

    const alreadyReadByMe = Array.isArray(msg.readBy) && msg.readBy.some(id => isSameUserId(id, myId));
    if (alreadyReadByMe) return;

    const msgTime = new Date(msg.timestamp).getTime();

    if (msg.channelId) {
      if (!visibleChannelIds.has(msg.channelId)) return;
      const lastReadTs = readTargets[msg.channelId] || 0;
      if (msgTime > lastReadTs) {
        perTarget[msg.channelId] = (perTarget[msg.channelId] || 0) + 1;
      }
    } else if (isSameUserId(msg.recipientId, myId)) {
      // Find canonical target key matching readTargets
      const lastReadTs = Math.max(
        readTargets[msg.senderId] || 0,
        ...Object.entries(readTargets)
          .filter(([k]) => isSameUserId(k, msg.senderId))
          .map(([, v]) => v)
      );
      if (msgTime > lastReadTs) {
        perTarget[msg.senderId] = (perTarget[msg.senderId] || 0) + 1;
      }
    }
  });

  const total = Object.values(perTarget).reduce((sum, c) => sum + c, 0);
  return { total, perTarget };
}

/**
 * Helper to look up unread count for a team member matching canonical aliases.
 */
export function getUnreadCountForMember(
  perTarget: Record<string, number>,
  memberId: string
): number {
  let count = 0;
  for (const [k, v] of Object.entries(perTarget)) {
    if (isSameUserId(k, memberId)) count += v;
  }
  return count;
}

/**
 * Get the latest message for a channel/group or DM conversation (for WhatsApp-style sidebar previews).
 */
export function getLastMessageForTarget({
  messages,
  targetId,
  type,
  currentUserId
}: {
  messages: ChatMessage[];
  targetId: string;
  type: 'channel' | 'dm';
  currentUserId: string;
}): ChatMessage | null {
  let latest: ChatMessage | null = null;
  let latestTs = -1;

  for (const m of messages) {
    const matches =
      type === 'channel'
        ? m.channelId === targetId
        : !m.channelId &&
          (isSameUserId(targetId, currentUserId)
            ? isSameUserId(m.senderId, currentUserId) && isSameUserId(m.recipientId, currentUserId)
            : (isSameUserId(m.senderId, currentUserId) && isSameUserId(m.recipientId, targetId)) ||
              (isSameUserId(m.senderId, targetId) && isSameUserId(m.recipientId, currentUserId)));

    if (!matches) continue;
    const ts = new Date(m.timestamp).getTime();
    if (ts >= latestTs) {
      latestTs = ts;
      latest = m;
    }
  }

  return latest;
}

/**
 * Pure cross-device channel merge that respects deletion tombstones and newer updatedAt timestamps.
 */
export function mergeChatChannels(
  defaults: ChatChannel[],
  base: ChatChannel[],
  incoming: ChatChannel[],
  deletedIds?: Set<string>
): ChatChannel[] {
  const map = new Map<string, ChatChannel>();
  defaults.forEach(c => {
    if (c?.id && !deletedIds?.has(c.id)) map.set(c.id, c);
  });
  base.forEach(c => {
    if (c?.id && !deletedIds?.has(c.id)) map.set(c.id, c);
  });
  incoming.forEach(c => {
    if (!c?.id || deletedIds?.has(c.id)) return;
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

/**
 * Pure cross-device message merge that:
 * - Drops tombstoned (deleted) message IDs so deletions never resurrect across devices
 * - Unions readBy/readByDetails so blue double-check receipts never regress
 * - Preserves chronological order
 */
export function mergeChatMessages(
  base: ChatMessage[],
  incoming: ChatMessage[],
  options?: {
    deletedIds?: Set<string>;
    excludeId?: (id: string) => boolean;
  }
): ChatMessage[] {
  const deletedIds = options?.deletedIds;
  const excludeId = options?.excludeId;
  const shouldDrop = (m?: ChatMessage | null) =>
    !m?.id || Boolean(deletedIds?.has(m.id)) || Boolean(excludeId?.(m.id));

  const map = new Map<string, ChatMessage>();
  base.forEach(m => {
    if (!shouldDrop(m)) map.set(m.id, m);
  });
  incoming.forEach(m => {
    if (shouldDrop(m)) return;
    const prev = map.get(m.id);
    if (!prev) {
      map.set(m.id, m);
    } else {
      const senderId = prev.senderId || m.senderId;
      const mergedReadBy: string[] = [];
      [...(prev.readBy || []), ...(m.readBy || [])].forEach(id => {
        if (id && !mergedReadBy.some(existing => isSameUserId(existing, id))) {
          mergedReadBy.push(id);
        }
      });
      if (senderId && !mergedReadBy.some(existing => isSameUserId(existing, senderId))) {
        mergedReadBy.unshift(senderId);
      }
      const mergedReadDetails = {
        ...(prev.readByDetails || {}),
        ...(m.readByDetails || {})
      };
      const isRead =
        prev.status === 'read' ||
        m.status === 'read' ||
        Object.keys(mergedReadDetails).some(id => !isSameUserId(id, senderId)) ||
        mergedReadBy.some(id => !isSameUserId(id, senderId));

      const prevEditTs = new Date(prev.editedAt || prev.updatedAt || 0).getTime();
      const nextEditTs = new Date(m.editedAt || m.updatedAt || 0).getTime();
      const baseWinner =
        nextEditTs > prevEditTs
          ? { ...prev, ...m }
          : prevEditTs > nextEditTs
          ? { ...m, ...prev }
          : { ...prev, ...m };

      const anyEdited = Boolean(prev.isEdited || m.isEdited);
      const latestEditedAt =
        prev.editedAt && m.editedAt
          ? (new Date(m.editedAt).getTime() >= new Date(prev.editedAt).getTime() ? m.editedAt : prev.editedAt)
          : (m.editedAt || prev.editedAt);

      map.set(m.id, {
        ...baseWinner,
        senderId: senderId || baseWinner.senderId,
        isEdited: anyEdited || undefined,
        editedAt: latestEditedAt,
        readBy: mergedReadBy,
        readByDetails: mergedReadDetails,
        status: isRead ? 'read' : (baseWinner.status || 'sent'),
        readAt: prev.readAt || m.readAt
      });
    }
  });
  return Array.from(map.values()).sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );
}

export interface ChatActivitySortKey {
  unread: number;
  hasMessages: boolean;
  lastTimestampMs: number;
  originalIndex: number;
}

/**
 * Comparator for WhatsApp-style chat list ordering:
 * 1. Conversations with unread messages always come first.
 * 2. Among unread conversations, higher unread count comes first (ties break by newest message timestamp).
 * 3. Among read conversations, those that have messages come before empty conversations, sorted newest-first.
 * 4. Ties preserve original order (stable).
 */
export function compareChatActivity(a: ChatActivitySortKey, b: ChatActivitySortKey): number {
  const aHasUnread = a.unread > 0;
  const bHasUnread = b.unread > 0;
  if (aHasUnread !== bHasUnread) return aHasUnread ? -1 : 1;

  if (aHasUnread && bHasUnread) {
    if (b.unread !== a.unread) return b.unread - a.unread;
    if (b.lastTimestampMs !== a.lastTimestampMs) return b.lastTimestampMs - a.lastTimestampMs;
    return a.originalIndex - b.originalIndex;
  }

  if (a.hasMessages !== b.hasMessages) return a.hasMessages ? -1 : 1;
  if (a.hasMessages && b.hasMessages && b.lastTimestampMs !== a.lastTimestampMs) {
    return b.lastTimestampMs - a.lastTimestampMs;
  }
  return a.originalIndex - b.originalIndex;
}

function getMessageTimestampMs(msg: ChatMessage | null): number {
  if (!msg?.timestamp) return 0;
  const ts = new Date(msg.timestamp).getTime();
  return Number.isFinite(ts) ? ts : 0;
}

/**
 * Returns a new array of team members sorted by unread count, message presence, and latest message timestamp.
 */
export function sortChatMembersByActivity({
  members,
  messages,
  unreadPerTarget,
  currentUserId
}: {
  members: TeamMember[];
  messages: ChatMessage[];
  unreadPerTarget: Record<string, number>;
  currentUserId?: string | null;
}): TeamMember[] {
  if (!currentUserId || members.length <= 1) return [...members];
  return members
    .map((member, originalIndex) => {
      const lastMsg = getLastMessageForTarget({
        messages,
        targetId: member.id,
        type: 'dm',
        currentUserId
      });
      return {
        member,
        key: {
          unread: getUnreadCountForMember(unreadPerTarget, member.id),
          hasMessages: Boolean(lastMsg),
          lastTimestampMs: getMessageTimestampMs(lastMsg),
          originalIndex
        }
      };
    })
    .sort((a, b) => compareChatActivity(a.key, b.key))
    .map(entry => entry.member);
}

/**
 * Returns a new array of chat channels/groups sorted by unread count, message presence, and latest message timestamp.
 */
export function sortChatChannelsByActivity({
  channels,
  messages,
  unreadPerTarget,
  currentUserId
}: {
  channels: ChatChannel[];
  messages: ChatMessage[];
  unreadPerTarget: Record<string, number>;
  currentUserId?: string | null;
}): ChatChannel[] {
  if (!currentUserId || channels.length <= 1) return [...channels];
  return channels
    .map((channel, originalIndex) => {
      const lastMsg = getLastMessageForTarget({
        messages,
        targetId: channel.id,
        type: 'channel',
        currentUserId
      });
      return {
        channel,
        key: {
          unread: unreadPerTarget[channel.id] || 0,
          hasMessages: Boolean(lastMsg),
          lastTimestampMs: getMessageTimestampMs(lastMsg),
          originalIndex
        }
      };
    })
    .sort((a, b) => compareChatActivity(a.key, b.key))
    .map(entry => entry.channel);
}

export interface ChatOutboxEntryLike {
  kind: 'message' | 'channel';
  data: {
    id: string;
    updatedAt?: string;
  };
}

export function getOutboxItemSignature(item: ChatOutboxEntryLike): string {
  return `${item.kind}::${item.data?.id || ''}::${item.data?.updatedAt || ''}`;
}

/**
 * Reconciles the live outbox queue after an async flush finishes.
 * Removes ONLY the exact (kind, id, updatedAt) items that succeeded during the flush,
 * so any new messages or newer edits enqueued concurrently are never dropped.
 */
export function reconcileOutboxAfterFlush<T extends ChatOutboxEntryLike>(
  currentQueue: T[],
  succeededSignatures: Set<string>
): T[] {
  if (succeededSignatures.size === 0) return currentQueue;
  return currentQueue.filter(item => !succeededSignatures.has(getOutboxItemSignature(item)));
}

/**
 * Applies deletion tombstones to current local messages and channels even when
 * the server returns empty arrays (e.g. after clearing a chat or deleting a group).
 */
export function pruneDeletedChatState(
  messages: ChatMessage[],
  channels: ChatChannel[],
  deletedMessageIds: Set<string>,
  deletedChannelIds: Set<string>
): { messages: ChatMessage[]; channels: ChatChannel[]; messagesChanged: boolean; channelsChanged: boolean } {
  const nextChannels =
    deletedChannelIds.size > 0
      ? channels.filter(c => c?.id && !deletedChannelIds.has(c.id))
      : channels;
  const nextMessages =
    deletedMessageIds.size > 0 || deletedChannelIds.size > 0
      ? messages.filter(
          m =>
            m?.id &&
            !deletedMessageIds.has(m.id) &&
            !(m.channelId && deletedChannelIds.has(m.channelId))
        )
      : messages;

  return {
    messages: nextMessages,
    channels: nextChannels,
    messagesChanged: nextMessages.length !== messages.length,
    channelsChanged: nextChannels.length !== channels.length
  };
}

