import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isUserChatAdmin,
  isUserParticipantInMessage,
  getVisibleMessagesForChat,
  buildAllTeamConversations,
  getVisibleTeamMembersForUser,
  isSelfChatMessage,
  isChannelVisibleToUser,
  canUserManageGroup,
  computeUnreadCounts,
  getUnreadCountForMember,
  getLastMessageForTarget,
  mergeChatChannels,
  mergeChatMessages,
  sortChatMembersByActivity,
  sortChatChannelsByActivity,
  getOutboxItemSignature,
  reconcileOutboxAfterFlush,
  pruneDeletedChatState
} from './chatSecurity';
import { ChatChannel, ChatMessage, TeamMember } from '../types/crm';

const mockAdmin = {
  id: 'user-1',
  name: 'هدير سعيد',
  role: 'مدير عام النظام والعمليات',
  department: 'المبيعات',
  avatar: 'https://images.unsplash.com/admin.jpg',
  accessLevel: 'admin',
  status: 'online'
} as unknown as TeamMember;

const mockEmployeeA = {
  id: 'emp-islam',
  name: 'Islam',
  role: 'SEO Specialist',
  department: 'التسويق',
  avatar: 'https://images.unsplash.com/islam.jpg',
  accessLevel: 'member',
  status: 'online'
} as unknown as TeamMember;

const mockEmployeeB = {
  id: 'emp-yomna',
  name: 'Yomna',
  role: 'SEO Specialist',
  department: 'التسويق',
  avatar: 'https://images.unsplash.com/yomna.jpg',
  accessLevel: 'member',
  status: 'online'
} as unknown as TeamMember;

const mockEmployeeC = {
  id: 'emp-aya',
  name: 'Aya Gaber',
  role: 'Designer',
  department: 'التطوير والتقنية',
  avatar: 'https://images.unsplash.com/aya.jpg',
  accessLevel: 'member',
  status: 'online'
} as unknown as TeamMember;

const mockTeam: TeamMember[] = [mockAdmin, mockEmployeeA, mockEmployeeB, mockEmployeeC];

const sampleMessages: ChatMessage[] = [
  // General Channel
  {
    id: 'm1',
    channelId: 'general',
    senderId: mockAdmin.id,
    senderName: mockAdmin.name,
    senderAvatar: mockAdmin.avatar,
    text: 'صباح الخير جميعاً',
    timestamp: '2026-10-31T09:00:00.000Z'
  },
  // DM between Islam & Yomna
  {
    id: 'm2',
    senderId: mockEmployeeA.id,
    recipientId: mockEmployeeB.id,
    senderName: mockEmployeeA.name,
    senderAvatar: mockEmployeeA.avatar,
    text: 'مرحبا يمنى، هل شيت الكلمات المفتاحية جاهز؟',
    timestamp: '2026-10-31T09:05:00.000Z'
  },
  {
    id: 'm3',
    senderId: mockEmployeeB.id,
    recipientId: mockEmployeeA.id,
    senderName: mockEmployeeB.name,
    senderAvatar: mockEmployeeB.avatar,
    text: 'أهلاً إسلام، نعم تم تحديثه',
    timestamp: '2026-10-31T09:06:00.000Z'
  },
  // DM between Aya & Admin
  {
    id: 'm4',
    senderId: mockEmployeeC.id,
    recipientId: mockAdmin.id,
    senderName: mockEmployeeC.name,
    senderAvatar: mockEmployeeC.avatar,
    text: 'أستاذة هدير، تم رفع التصاميم الجديدة',
    timestamp: '2026-10-31T09:10:00.000Z'
  }
];

test('isUserChatAdmin accurately distinguishes admin from employees', () => {
  assert.equal(isUserChatAdmin(mockAdmin), true);
  assert.equal(isUserChatAdmin(mockEmployeeA), false);
  assert.equal(isUserChatAdmin(mockEmployeeB), false);
  assert.equal(isUserChatAdmin(null), false);
});

test('Employee A (Islam) can only view messages where they are sender or recipient in DMs', () => {
  // When Islam views chat with Yomna
  const islamToYomna = getVisibleMessagesForChat({
    messages: sampleMessages,
    currentUser: mockEmployeeA,
    activeChatId: mockEmployeeB.id,
    activeChatType: 'dm'
  });
  assert.equal(islamToYomna.length, 2);
  assert.equal(islamToYomna[0].id, 'm2');
  assert.equal(islamToYomna[1].id, 'm3');

  // If Islam tries to view chat with Aya (where Islam has no messages), returns 0
  const islamToAya = getVisibleMessagesForChat({
    messages: sampleMessages,
    currentUser: mockEmployeeA,
    activeChatId: mockEmployeeC.id,
    activeChatType: 'dm'
  });
  assert.equal(islamToAya.length, 0);
});

test('Employee C (Aya) cannot see DMs between Islam and Yomna', () => {
  // Even if Aya sets activeChatId to Yomna, Aya must never see Islam & Yomna messages
  const ayaToYomna = getVisibleMessagesForChat({
    messages: sampleMessages,
    currentUser: mockEmployeeC,
    activeChatId: mockEmployeeB.id,
    activeChatType: 'dm'
  });
  assert.equal(ayaToYomna.length, 0);
});

test('Admin can see all team conversations across any two employees in audit mode', () => {
  const allConversations = buildAllTeamConversations({
    messages: sampleMessages,
    team: mockTeam
  });

  // There are two 1-on-1 pairs: (Islam & Yomna) and (Admin & Aya)
  assert.equal(allConversations.length, 2);

  const islamYomnaConv = allConversations.find(
    c =>
      (c.memberA.id === mockEmployeeA.id && c.memberB.id === mockEmployeeB.id) ||
      (c.memberA.id === mockEmployeeB.id && c.memberB.id === mockEmployeeA.id)
  );
  assert.ok(islamYomnaConv, 'Islam & Yomna conversation pair must exist for Admin');
  assert.equal(islamYomnaConv.messages.length, 2);

  // Admin inspects Islam & Yomna chat
  const adminAuditMessages = getVisibleMessagesForChat({
    messages: sampleMessages,
    currentUser: mockAdmin,
    activeChatId: '',
    activeChatType: 'dm',
    isAuditMode: true,
    auditPair: { memberAId: mockEmployeeA.id, memberBId: mockEmployeeB.id }
  });

  assert.equal(adminAuditMessages.length, 2);
  assert.equal(adminAuditMessages[0].text, 'مرحبا يمنى، هل شيت الكلمات المفتاحية جاهز؟');
  assert.equal(adminAuditMessages[1].text, 'أهلاً إسلام، نعم تم تحديثه');
});

test('getVisibleTeamMembersForUser isolates member list for employee vs admin', () => {
  // Employee A (Islam) only chatted with Yomna, plus Admin is always included
  const islamVisibleMembers = getVisibleTeamMembersForUser({
    team: mockTeam,
    currentUser: mockEmployeeA,
    messages: sampleMessages
  });

  const memberIds = islamVisibleMembers.map(m => m.id);
  assert.ok(memberIds.includes(mockEmployeeB.id), 'Yomna should be visible to Islam');
  assert.ok(memberIds.includes(mockAdmin.id), 'Admin should be visible to Islam');
  assert.ok(!memberIds.includes(mockEmployeeC.id), 'Aya should NOT be in Islam active chats yet');

  // Admin sees all team members
  const adminVisibleMembers = getVisibleTeamMembersForUser({
    team: mockTeam,
    currentUser: mockAdmin,
    messages: sampleMessages
  });
  assert.equal(adminVisibleMembers.length, 3); // Islam, Yomna, Aya
});

test('Self-chat ("Me") messages are strictly private and excluded from Admin audit mode', () => {
  const selfDm: ChatMessage = {
    id: 'self-dm-1',
    senderId: mockEmployeeA.id,
    recipientId: mockEmployeeA.id,
    senderName: mockEmployeeA.name,
    senderAvatar: mockEmployeeA.avatar,
    text: 'ملاحظتي الخاصة السرية',
    timestamp: '2026-10-31T10:00:00.000Z',
    isSelfChat: true
  };
  const selfChannelMsg: ChatMessage = {
    id: 'self-ch-msg-1',
    channelId: 'self-notes-islam',
    senderId: mockEmployeeA.id,
    senderName: mockEmployeeA.name,
    senderAvatar: mockEmployeeA.avatar,
    text: 'أفكار مشروع خاص',
    timestamp: '2026-10-31T10:05:00.000Z'
  };
  const selfChannel: ChatChannel = {
    id: 'self-notes-islam',
    name: 'أفكاري',
    description: 'مساحة خاصة',
    icon: 'lock',
    isSelfChat: true,
    ownerId: mockEmployeeA.id,
    createdById: mockEmployeeA.id,
    createdAt: '2026-10-31T08:00:00.000Z'
  };

  assert.equal(isSelfChatMessage(selfDm), true);
  assert.equal(isSelfChatMessage(selfChannelMsg, [selfChannel]), true);
  assert.equal(isSelfChatMessage(sampleMessages[1]), false);

  // Admin audit mode must NEVER include self-chats
  const conversations = buildAllTeamConversations({
    messages: [...sampleMessages, selfDm, selfChannelMsg],
    team: mockTeam
  });
  assert.equal(conversations.length, 2);
  assert.ok(!conversations.some(c => c.messages.some(m => m.id === 'self-dm-1')));

  // Admin cannot see Islam's self-chat DM even by setting activeChatId to Islam
  const adminViewingIslamSelf = getVisibleMessagesForChat({
    messages: [...sampleMessages, selfDm],
    currentUser: mockAdmin,
    activeChatId: mockEmployeeA.id,
    activeChatType: 'dm'
  });
  assert.ok(!adminViewingIslamSelf.some(m => m.id === 'self-dm-1'));

  // Islam sees own self-chat DM
  const islamOwnSelf = getVisibleMessagesForChat({
    messages: [...sampleMessages, selfDm],
    currentUser: mockEmployeeA,
    activeChatId: mockEmployeeA.id,
    activeChatType: 'dm'
  });
  assert.equal(islamOwnSelf.length, 1);
  assert.equal(islamOwnSelf[0].id, 'self-dm-1');

  // Self-chat channel visible only to owner
  assert.equal(isChannelVisibleToUser(selfChannel, mockEmployeeA), true);
  assert.equal(isChannelVisibleToUser(selfChannel, mockAdmin), false);
  assert.equal(isChannelVisibleToUser(selfChannel, mockEmployeeB), false);

  // Other user cannot read self-chat channel messages
  const adminReadingSelfChannel = getVisibleMessagesForChat({
    messages: [selfChannelMsg],
    currentUser: mockAdmin,
    activeChatId: selfChannel.id,
    activeChatType: 'channel',
    channels: [selfChannel]
  });
  assert.equal(adminReadingSelfChannel.length, 0);
});

test('Group channel visibility and management rules work accurately', () => {
  const publicChannel: ChatChannel = {
    id: 'general',
    name: 'العامة',
    description: 'قناة عامة',
    icon: 'hash',
    createdAt: '2026-10-31T08:00:00.000Z'
  };
  const teamGroup: ChatChannel = {
    id: 'grp-seo',
    name: 'فريق SEO',
    description: 'جروب خاص',
    icon: 'users',
    isGroup: true,
    createdById: mockEmployeeA.id,
    adminIds: [mockEmployeeA.id],
    memberIds: [mockEmployeeA.id, mockEmployeeB.id],
    createdAt: '2026-10-31T08:00:00.000Z'
  };

  assert.equal(isChannelVisibleToUser(publicChannel, mockEmployeeC), true);
  assert.equal(isChannelVisibleToUser(teamGroup, mockEmployeeA), true);
  assert.equal(isChannelVisibleToUser(teamGroup, mockEmployeeB), true);
  assert.equal(isChannelVisibleToUser(teamGroup, mockEmployeeC), false);

  // Group management
  assert.equal(canUserManageGroup(teamGroup, mockEmployeeA), true);
  assert.equal(canUserManageGroup(teamGroup, mockEmployeeB), false);
  assert.equal(canUserManageGroup(teamGroup, mockAdmin), true);
});

test('computeUnreadCounts honors readBy, readTargets, group visibility, and excludes self/own/system messages', () => {
  const channels: ChatChannel[] = [
    { id: 'general', name: 'العامة', description: '', icon: 'hash', createdAt: '2026-10-31T08:00:00.000Z' },
    {
      id: 'grp-secret',
      name: 'جروب خاص',
      description: '',
      icon: 'users',
      isGroup: true,
      memberIds: [mockAdmin.id, mockEmployeeC.id],
      createdAt: '2026-10-31T08:00:00.000Z'
    }
  ];

  const msgs: ChatMessage[] = [
    // Unread DM to Islam from Yomna
    {
      id: 'u1',
      senderId: mockEmployeeB.id,
      recipientId: mockEmployeeA.id,
      senderName: mockEmployeeB.name,
      senderAvatar: '',
      text: 'msg 1',
      timestamp: '2026-10-31T10:00:00.000Z',
      readBy: [mockEmployeeB.id]
    },
    // Already read DM to Islam from Yomna
    {
      id: 'u2',
      senderId: mockEmployeeB.id,
      recipientId: mockEmployeeA.id,
      senderName: mockEmployeeB.name,
      senderAvatar: '',
      text: 'msg 2',
      timestamp: '2026-10-31T10:01:00.000Z',
      readBy: [mockEmployeeB.id, mockEmployeeA.id]
    },
    // Unread general channel message from Admin
    {
      id: 'u3',
      channelId: 'general',
      senderId: mockAdmin.id,
      senderName: mockAdmin.name,
      senderAvatar: '',
      text: 'announcement',
      timestamp: '2026-10-31T10:05:00.000Z',
      readBy: [mockAdmin.id]
    },
    // Message in group Islam is NOT a member of -> excluded
    {
      id: 'u4',
      channelId: 'grp-secret',
      senderId: mockEmployeeC.id,
      senderName: mockEmployeeC.name,
      senderAvatar: '',
      text: 'secret',
      timestamp: '2026-10-31T10:06:00.000Z',
      readBy: [mockEmployeeC.id]
    },
    // Islam's own message -> excluded
    {
      id: 'u5',
      channelId: 'general',
      senderId: mockEmployeeA.id,
      senderName: mockEmployeeA.name,
      senderAvatar: '',
      text: 'my message',
      timestamp: '2026-10-31T10:07:00.000Z',
      readBy: [mockEmployeeA.id]
    },
    // System message -> excluded
    {
      id: 'u6',
      channelId: 'general',
      senderId: mockAdmin.id,
      senderName: mockAdmin.name,
      senderAvatar: '',
      text: 'joined',
      timestamp: '2026-10-31T10:08:00.000Z',
      isSystem: true
    },
    // Self-chat message -> excluded
    {
      id: 'u7',
      senderId: mockEmployeeA.id,
      recipientId: mockEmployeeA.id,
      senderName: mockEmployeeA.name,
      senderAvatar: '',
      text: 'self note',
      timestamp: '2026-10-31T10:09:00.000Z',
      isSelfChat: true
    }
  ];

  const counts = computeUnreadCounts({
    messages: msgs,
    channels,
    currentUser: mockEmployeeA
  });
  assert.equal(counts.total, 2);
  assert.equal(getUnreadCountForMember(counts.perTarget, mockEmployeeB.id), 1);
  assert.equal(counts.perTarget['general'], 1);

  // readTargets timestamp clears older unread messages immediately
  const cleared = computeUnreadCounts({
    messages: msgs,
    channels,
    currentUser: mockEmployeeA,
    readTargets: { general: new Date('2026-10-31T10:06:00.000Z').getTime() }
  });
  assert.equal(cleared.total, 1);
  assert.equal(cleared.perTarget['general'] || 0, 0);

  // getLastMessageForTarget finds latest DM
  const latestDm = getLastMessageForTarget({
    messages: msgs,
    targetId: mockEmployeeB.id,
    type: 'dm',
    currentUserId: mockEmployeeA.id
  });
  assert.equal(latestDm?.id, 'u2');
});

test('mergeChatMessages unions readBy/readByDetails, never regresses read status, and drops tombstoned deletions', () => {
  const local: ChatMessage[] = [
    {
      id: 'sync-1',
      senderId: mockEmployeeA.id,
      recipientId: mockEmployeeB.id,
      senderName: mockEmployeeA.name,
      senderAvatar: '',
      text: 'hello',
      timestamp: '2026-12-21T10:00:00.000Z',
      readBy: [mockEmployeeA.id, mockEmployeeB.id],
      readByDetails: { [mockEmployeeB.id]: '2026-12-21T10:01:00.000Z' },
      status: 'read'
    },
    {
      id: 'sync-deleted',
      senderId: mockEmployeeA.id,
      recipientId: mockEmployeeB.id,
      senderName: mockEmployeeA.name,
      senderAvatar: '',
      text: 'should vanish',
      timestamp: '2026-12-21T10:02:00.000Z'
    }
  ];

  // Stale server/remote snapshot says sync-1 is still 'sent' with only sender in readBy, and includes deleted message
  const remote: ChatMessage[] = [
    {
      id: 'sync-1',
      senderId: mockEmployeeA.id,
      recipientId: mockEmployeeB.id,
      senderName: mockEmployeeA.name,
      senderAvatar: '',
      text: 'hello',
      timestamp: '2026-12-21T10:00:00.000Z',
      readBy: [mockEmployeeA.id],
      status: 'sent'
    },
    {
      id: 'sync-deleted',
      senderId: mockEmployeeA.id,
      recipientId: mockEmployeeB.id,
      senderName: mockEmployeeA.name,
      senderAvatar: '',
      text: 'should vanish',
      timestamp: '2026-12-21T10:02:00.000Z'
    },
    {
      id: 'sync-2',
      senderId: mockEmployeeB.id,
      recipientId: mockEmployeeA.id,
      senderName: mockEmployeeB.name,
      senderAvatar: '',
      text: 'reply from mobile',
      timestamp: '2026-12-21T10:03:00.000Z',
      readBy: [mockEmployeeB.id],
      status: 'sent'
    }
  ];

  const merged = mergeChatMessages(local, remote, {
    deletedIds: new Set(['sync-deleted'])
  });

  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'sync-1');
  assert.equal(merged[0].status, 'read'); // NEVER regressed to 'sent'
  assert.ok(merged[0].readBy?.includes(mockEmployeeB.id));
  assert.equal(merged[0].readByDetails?.[mockEmployeeB.id], '2026-12-21T10:01:00.000Z');
  assert.equal(merged[1].id, 'sync-2');
  assert.equal(merged[1].status, 'sent');
});

test('mergeChatChannels drops deleted group tombstones and keeps newer updatedAt version', () => {
  const defaults: ChatChannel[] = [
    { id: 'general', name: 'العامة', description: '', icon: 'hash', createdAt: '2026-10-01T00:00:00.000Z' }
  ];
  const local: ChatChannel[] = [
    {
      id: 'grp-1',
      name: 'الاسم القديم',
      description: '',
      icon: 'users',
      isGroup: true,
      memberIds: [mockAdmin.id, mockEmployeeA.id],
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z'
    },
    {
      id: 'grp-deleted',
      name: 'محذوف',
      description: '',
      icon: 'users',
      isGroup: true,
      memberIds: [mockAdmin.id],
      createdAt: '2026-12-01T10:00:00.000Z'
    }
  ];
  const remote: ChatChannel[] = [
    {
      id: 'grp-1',
      name: 'الاسم الجديد',
      description: 'محدث',
      icon: 'users',
      isGroup: true,
      memberIds: [mockAdmin.id, mockEmployeeA.id, mockEmployeeB.id],
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-02T10:00:00.000Z'
    }
  ];

  const merged = mergeChatChannels(defaults, local, remote, new Set(['grp-deleted']));
  assert.equal(merged.length, 2);
  assert.ok(!merged.some(c => c.id === 'grp-deleted'));
  const grp1 = merged.find(c => c.id === 'grp-1');
  assert.equal(grp1?.name, 'الاسم الجديد');
  assert.equal(grp1?.memberIds?.length, 3);
});

test('mergeChatMessages keeps newest editedAt text and isEdited flag while unioning read receipts', () => {
  const base: ChatMessage[] = [
    {
      id: 'edit-1',
      senderId: mockEmployeeA.id,
      recipientId: mockEmployeeB.id,
      senderName: mockEmployeeA.name,
      senderAvatar: '',
      text: 'النسخة المعدلة',
      timestamp: '2026-12-21T10:00:00.000Z',
      isEdited: true,
      editedAt: '2026-12-21T10:05:00.000Z',
      updatedAt: '2026-12-21T10:05:00.000Z',
      readBy: [mockEmployeeA.id],
      status: 'sent'
    }
  ];
  const staleRemoteWithRead: ChatMessage[] = [
    {
      id: 'edit-1',
      senderId: mockEmployeeA.id,
      recipientId: mockEmployeeB.id,
      senderName: mockEmployeeA.name,
      senderAvatar: '',
      text: 'النص القديم',
      timestamp: '2026-12-21T10:00:00.000Z',
      updatedAt: '2026-12-21T10:00:00.000Z',
      readBy: [mockEmployeeA.id, mockEmployeeB.id],
      readByDetails: { [mockEmployeeB.id]: '2026-12-21T10:06:00.000Z' },
      status: 'read'
    }
  ];

  const merged = mergeChatMessages(base, staleRemoteWithRead);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].text, 'النسخة المعدلة');
  assert.equal(merged[0].isEdited, true);
  assert.equal(merged[0].editedAt, '2026-12-21T10:05:00.000Z');
  assert.equal(merged[0].status, 'read');
  assert.ok(merged[0].readBy?.includes(mockEmployeeB.id));
});

test('sortChatMembersByActivity orders unread by count then timestamp, read with messages newest-first, empty last', () => {
  const memberD = {
    ...mockEmployeeC,
    id: 'emp-d',
    name: 'Amira'
  } as TeamMember;
  const members: TeamMember[] = [mockEmployeeA, mockEmployeeB, mockEmployeeC, memberD];

  const msgs: ChatMessage[] = [
    // Employee B has 1 read message (oldest)
    {
      id: 's1',
      senderId: mockEmployeeB.id,
      recipientId: mockAdmin.id,
      senderName: mockEmployeeB.name,
      senderAvatar: '',
      text: 'old read',
      timestamp: '2026-12-20T08:00:00.000Z',
      readBy: [mockEmployeeB.id, mockAdmin.id]
    },
    // Employee C has 1 unread message (newest)
    {
      id: 's2',
      senderId: mockEmployeeC.id,
      recipientId: mockAdmin.id,
      senderName: mockEmployeeC.name,
      senderAvatar: '',
      text: 'one unread',
      timestamp: '2026-12-22T12:00:00.000Z',
      readBy: [mockEmployeeC.id]
    },
    // Member D has 3 unread messages (slightly older than C, but higher unread count)
    {
      id: 's3',
      senderId: memberD.id,
      recipientId: mockAdmin.id,
      senderName: memberD.name,
      senderAvatar: '',
      text: 'u1',
      timestamp: '2026-12-22T10:00:00.000Z',
      readBy: [memberD.id]
    },
    {
      id: 's4',
      senderId: memberD.id,
      recipientId: mockAdmin.id,
      senderName: memberD.name,
      senderAvatar: '',
      text: 'u2',
      timestamp: '2026-12-22T10:01:00.000Z',
      readBy: [memberD.id]
    },
    {
      id: 's5',
      senderId: memberD.id,
      recipientId: mockAdmin.id,
      senderName: memberD.name,
      senderAvatar: '',
      text: 'u3',
      timestamp: '2026-12-22T10:02:00.000Z',
      readBy: [memberD.id]
    }
  ];

  const { perTarget } = computeUnreadCounts({
    messages: msgs,
    channels: [],
    currentUser: mockAdmin
  });

  const sorted = sortChatMembersByActivity({
    members,
    messages: msgs,
    unreadPerTarget: perTarget,
    currentUserId: mockAdmin.id
  });

  assert.deepEqual(
    sorted.map(m => m.id),
    [memberD.id, mockEmployeeC.id, mockEmployeeB.id, mockEmployeeA.id]
  );
  // Original array must not be mutated
  assert.deepEqual(
    members.map(m => m.id),
    [mockEmployeeA.id, mockEmployeeB.id, mockEmployeeC.id, memberD.id]
  );
});

test('sortChatMembersByActivity handles legacy alias IDs and preserves order for empty chats', () => {
  const islam = { ...mockEmployeeA, id: 'user-islam', name: 'Islam' } as TeamMember;
  const aya = { ...mockEmployeeC, id: 'user-aya', name: 'Aya' } as TeamMember;
  const yomna = { ...mockEmployeeB, id: 'user-yomna', name: 'Yomna' } as TeamMember;
  const msgs: ChatMessage[] = [
    {
      id: 'alias-1',
      senderId: 'user-1793025675186', // legacy Islam alias
      recipientId: mockAdmin.id,
      senderName: 'Islam',
      senderAvatar: '',
      text: 'ping from mobile',
      timestamp: '2026-12-22T13:00:00.000Z',
      readBy: ['user-1793025675186']
    }
  ];
  const { perTarget } = computeUnreadCounts({
    messages: msgs,
    channels: [],
    currentUser: mockAdmin
  });
  const sorted = sortChatMembersByActivity({
    members: [aya, yomna, islam],
    messages: msgs,
    unreadPerTarget: perTarget,
    currentUserId: mockAdmin.id
  });
  assert.deepEqual(sorted.map(m => m.id), ['user-islam', 'user-aya', 'user-yomna']);
});

test('sortChatChannelsByActivity moves active and unread groups/channels to top', () => {
  const chEmpty: ChatChannel = { id: 'empty', name: 'فارغ', description: '', icon: '#', createdAt: '2026-10-01T00:00:00.000Z' };
  const chReadOld: ChatChannel = { id: 'read-old', name: 'قديم', description: '', icon: '#', createdAt: '2026-10-01T00:00:00.000Z' };
  const chReadNew: ChatChannel = { id: 'read-new', name: 'جديد', description: '', icon: '#', createdAt: '2026-10-01T00:00:00.000Z' };
  const chUnread: ChatChannel = { id: 'unread', name: 'غير مقروء', description: '', icon: '#', createdAt: '2026-10-01T00:00:00.000Z' };

  const msgs: ChatMessage[] = [
    { id: 'c1', channelId: 'read-old', senderId: mockEmployeeA.id, senderName: 'A', senderAvatar: '', text: 'hi', timestamp: '2026-12-21T09:00:00.000Z', readBy: [mockEmployeeA.id, mockAdmin.id] },
    { id: 'c2', channelId: 'read-new', senderId: mockEmployeeA.id, senderName: 'A', senderAvatar: '', text: 'hi2', timestamp: '2026-12-22T09:00:00.000Z', readBy: [mockEmployeeA.id, mockAdmin.id] },
    { id: 'c3', channelId: 'unread', senderId: mockEmployeeB.id, senderName: 'B', senderAvatar: '', text: 'new!', timestamp: '2026-12-22T08:00:00.000Z', readBy: [mockEmployeeB.id] }
  ];
  const channels = [chEmpty, chReadOld, chReadNew, chUnread];
  const { perTarget } = computeUnreadCounts({ messages: msgs, channels, currentUser: mockAdmin });
  const sorted = sortChatChannelsByActivity({
    channels,
    messages: msgs,
    unreadPerTarget: perTarget,
    currentUserId: mockAdmin.id
  });
  assert.deepEqual(sorted.map(c => c.id), ['unread', 'read-new', 'read-old', 'empty']);
});

test('reconcileOutboxAfterFlush removes only exact succeeded items and preserves new/edited concurrent entries', () => {
  const m1v1 = { kind: 'message' as const, data: { id: 'm1', updatedAt: '2026-12-24T10:00:00.000Z' } };
  const m1v2 = { kind: 'message' as const, data: { id: 'm1', updatedAt: '2026-12-24T10:00:05.000Z' } };
  const m2 = { kind: 'message' as const, data: { id: 'm2', updatedAt: '2026-12-24T10:00:01.000Z' } };
  const m3 = { kind: 'message' as const, data: { id: 'm3', updatedAt: '2026-12-24T10:00:06.000Z' } };
  const ch1 = { kind: 'channel' as const, data: { id: 'grp-1', updatedAt: '2026-12-24T10:00:02.000Z' } };

  // During flush, m1v1 and ch1 succeeded, while m2 failed, m1 was edited to m1v2, and m3 was newly queued
  const succeeded = new Set([getOutboxItemSignature(m1v1), getOutboxItemSignature(ch1)]);
  const liveQueue = [m1v2, m2, m3, ch1];

  const remaining = reconcileOutboxAfterFlush(liveQueue, succeeded);
  assert.deepEqual(
    remaining.map(x => `${x.kind}:${x.data.id}:${x.data.updatedAt}`),
    [
      'message:m1:2026-12-24T10:00:05.000Z',
      'message:m2:2026-12-24T10:00:01.000Z',
      'message:m3:2026-12-24T10:00:06.000Z'
    ]
  );
});

test('pruneDeletedChatState removes tombstoned messages, channels, and messages belonging to deleted channels', () => {
  const chs: ChatChannel[] = [
    { id: 'general', name: 'General', description: '', icon: '#', createdAt: '2026-12-01T00:00:00.000Z' },
    { id: 'grp-old', name: 'Old Group', description: '', icon: '#', createdAt: '2026-12-01T00:00:00.000Z' }
  ];
  const msgs: ChatMessage[] = [
    { id: 'keep-1', channelId: 'general', senderId: 'u1', senderName: 'A', senderAvatar: '', text: 'keep', timestamp: '2026-12-24T10:00:00.000Z' },
    { id: 'del-msg', channelId: 'general', senderId: 'u1', senderName: 'A', senderAvatar: '', text: 'deleted', timestamp: '2026-12-24T10:01:00.000Z' },
    { id: 'orphan-ch-msg', channelId: 'grp-old', senderId: 'u1', senderName: 'A', senderAvatar: '', text: 'gone group', timestamp: '2026-12-24T10:02:00.000Z' }
  ];

  const pruned = pruneDeletedChatState(msgs, chs, new Set(['del-msg']), new Set(['grp-old']));
  assert.equal(pruned.channelsChanged, true);
  assert.equal(pruned.messagesChanged, true);
  assert.deepEqual(pruned.channels.map(c => c.id), ['general']);
  assert.deepEqual(pruned.messages.map(m => m.id), ['keep-1']);

  const unchanged = pruneDeletedChatState(pruned.messages, pruned.channels, new Set(['del-msg']), new Set(['grp-old']));
  assert.equal(unchanged.channelsChanged, false);
  assert.equal(unchanged.messagesChanged, false);
});

