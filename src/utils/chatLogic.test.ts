import test from 'node:test';
import assert from 'node:assert/strict';
import { ChatChannel, ChatMessage, TeamMember } from '../types/crm';
import { isMessageReadByRecipient, getMessageReceiptState, mergeChatMessages } from './chatSecurity';
import {
  MAX_CHAT_FILE_BYTES,
  CHAT_UPLOAD_CHUNK_BYTES,
  formatFileSize,
  formatAudioDuration,
  getFileCategory,
  getFileExtension,
  buildScreenshotFileName,
  extractPastedImageFiles
} from './chatFiles';

// Pure logic helper functions for Chat
export function toggleMessageReaction(
  reactions: NonNullable<ChatMessage['reactions']>,
  emoji: string,
  userId: string
): NonNullable<ChatMessage['reactions']> {
  const current = [...reactions];
  const idx = current.findIndex(r => r.emoji === emoji);

  if (idx > -1) {
    const rx = current[idx];
    if (rx.userIds.includes(userId)) {
      const filtered = rx.userIds.filter(u => u !== userId);
      if (filtered.length === 0) {
        current.splice(idx, 1);
      } else {
        current[idx] = { emoji, count: filtered.length, userIds: filtered };
      }
    } else {
      current[idx] = { emoji, count: rx.count + 1, userIds: [...rx.userIds, userId] };
    }
  } else {
    current.push({ emoji, count: 1, userIds: [userId] });
  }

  return current;
}

export function filterMessagesForChat(
  messages: ChatMessage[],
  currentUserId: string,
  chatId: string,
  chatType: 'channel' | 'dm'
): ChatMessage[] {
  if (chatType === 'channel') {
    return messages.filter(m => m.channelId === chatId);
  }
  return messages.filter(
    m =>
      !m.channelId &&
      ((m.senderId === currentUserId && m.recipientId === chatId) ||
        (m.senderId === chatId && m.recipientId === currentUserId))
  );
}

test('toggleMessageReaction adds emoji reaction for a new user', () => {
  const initial: NonNullable<ChatMessage['reactions']> = [];
  const updated = toggleMessageReaction(initial, '🔥', 'user-1');
  assert.equal(updated.length, 1);
  assert.equal(updated[0].emoji, '🔥');
  assert.equal(updated[0].count, 1);
  assert.deepEqual(updated[0].userIds, ['user-1']);
});

test('toggleMessageReaction toggles off when user clicks same reaction again', () => {
  const initial = [{ emoji: '🔥', count: 1, userIds: ['user-1'] }];
  const updated = toggleMessageReaction(initial, '🔥', 'user-1');
  assert.equal(updated.length, 0);
});

test('filterMessagesForChat correctly separates channel messages and 1-on-1 DMs', () => {
  const messages: ChatMessage[] = [
    {
      id: '1',
      channelId: 'general',
      senderId: 'user-1',
      senderName: 'Hadeer',
      senderAvatar: '',
      text: 'Hello channel',
      timestamp: new Date().toISOString()
    },
    {
      id: '2',
      channelId: 'sales',
      senderId: 'user-2',
      senderName: 'Amira',
      senderAvatar: '',
      text: 'Sales update',
      timestamp: new Date().toISOString()
    },
    {
      id: '3',
      recipientId: 'user-2',
      senderId: 'user-1',
      senderName: 'Hadeer',
      senderAvatar: '',
      text: 'Direct message to Amira',
      timestamp: new Date().toISOString()
    },
    {
      id: '4',
      recipientId: 'user-1',
      senderId: 'user-3',
      senderName: 'Aya',
      senderAvatar: '',
      text: 'Direct message from Aya',
      timestamp: new Date().toISOString()
    }
  ];

  const general = filterMessagesForChat(messages, 'user-1', 'general', 'channel');
  assert.equal(general.length, 1);
  assert.equal(general[0].id, '1');

  const dmAmira = filterMessagesForChat(messages, 'user-1', 'user-2', 'dm');
  assert.equal(dmAmira.length, 1);
  assert.equal(dmAmira[0].id, '3');
});

test('WhatsApp receipts: newly sent message returns false for read by recipient (single tick ✓)', () => {
  const msg: ChatMessage = {
    id: 'msg-test-1',
    recipientId: 'user-amira',
    senderId: 'user-1',
    senderName: 'Hadeer',
    senderAvatar: '',
    text: 'hi',
    timestamp: new Date().toISOString(),
    readBy: ['user-1'],
    status: 'sent'
  };

  const isRead = isMessageReadByRecipient(msg, 'user-1');
  assert.equal(isRead, false); // Single tick!
});

test('WhatsApp receipts: returns true when recipient has viewed message (double ticks ✓✓)', () => {
  const msg: ChatMessage = {
    id: 'msg-test-2',
    recipientId: 'user-amira',
    senderId: 'user-1',
    senderName: 'Hadeer',
    senderAvatar: '',
    text: 'hi',
    timestamp: new Date().toISOString(),
    readBy: ['user-1', 'user-amira'],
    status: 'read'
  };

  const isRead = isMessageReadByRecipient(msg, 'user-1');
  assert.equal(isRead, true); // Double ticks!
});

test('WhatsApp receipts: accounts for user aliases (e.g. "amira" and "user-amira")', () => {
  const msg: ChatMessage = {
    id: 'msg-test-3',
    recipientId: 'amira',
    senderId: 'user-1',
    senderName: 'Hadeer',
    senderAvatar: '',
    text: 'hello',
    timestamp: new Date().toISOString(),
    readBy: ['user-1', 'user-amira']
  };

  const isRead = isMessageReadByRecipient(msg, 'user-1');
  assert.equal(isRead, true);
});

test('getMessageReceiptState handles self-chat, unread DM, and group readers count', () => {
  const team = [
    { id: 'user-1', name: 'هدير', role: 'Admin', department: 'الادارة', avatar: '', accessLevel: 'admin', status: 'online' },
    { id: 'user-2', name: 'إسلام', role: 'SEO', department: 'التسويق', avatar: '', accessLevel: 'member', status: 'online' },
    { id: 'user-3', name: 'يمنى', role: 'SEO', department: 'التسويق', avatar: '', accessLevel: 'member', status: 'online' }
  ] as unknown as TeamMember[];

  const groupChannel: ChatChannel = {
    id: 'grp-1',
    name: 'فريق العمل',
    description: '',
    icon: 'users',
    isGroup: true,
    memberIds: ['user-1', 'user-2', 'user-3'],
    createdAt: '2026-10-31T08:00:00.000Z'
  };

  const selfState = getMessageReceiptState(
    {
      id: 's1',
      senderId: 'user-1',
      recipientId: 'user-1',
      senderName: 'هدير',
      senderAvatar: '',
      text: 'note',
      timestamp: new Date().toISOString(),
      isSelfChat: true
    },
    team
  );
  assert.equal(selfState.isRead, true);
  assert.equal(selfState.isAllRead, true);

  const unreadGroup = getMessageReceiptState(
    {
      id: 'g1',
      channelId: 'grp-1',
      senderId: 'user-1',
      senderName: 'هدير',
      senderAvatar: '',
      text: 'hello team',
      timestamp: new Date().toISOString(),
      readBy: ['user-1']
    },
    team,
    groupChannel
  );
  assert.equal(unreadGroup.isRead, false);
  assert.equal(unreadGroup.expectedCount, 2);
  assert.equal(unreadGroup.readByOtherIds.length, 0);

  const partialReadGroup = getMessageReceiptState(
    {
      id: 'g2',
      channelId: 'grp-1',
      senderId: 'user-1',
      senderName: 'هدير',
      senderAvatar: '',
      text: 'hello team',
      timestamp: new Date().toISOString(),
      readBy: ['user-1', 'user-2']
    },
    team,
    groupChannel
  );
  assert.equal(partialReadGroup.isRead, true);
  assert.equal(partialReadGroup.isAllRead, false);
  assert.deepEqual(partialReadGroup.readByNames, ['إسلام']);
});

test('chatFiles helpers format sizes, extract extensions, and classify categories', () => {
  assert.equal(formatFileSize(500), '500 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(2 * 1024 * 1024), '2.00 MB');

  assert.equal(getFileExtension('report.PDF'), 'pdf');
  assert.equal(getFileExtension('noext'), '');

  assert.equal(getFileCategory('photo.png', 'image/png'), 'image');
  assert.equal(getFileCategory('invoice.pdf', 'application/pdf'), 'pdf');
  assert.equal(getFileCategory('keywords.xlsx'), 'sheet');
  assert.equal(getFileCategory('brief.docx'), 'doc');
  assert.equal(getFileCategory('assets.zip'), 'archive');
  assert.equal(getFileCategory('note.mp3', 'audio/mpeg'), 'audio');
  assert.equal(getFileCategory('demo.mp4', 'video/mp4'), 'video');
  assert.equal(getFileCategory('unknown.bin'), 'other');
});

test('formatAudioDuration formats voice note durations cleanly', () => {
  assert.equal(formatAudioDuration(0), '0:00');
  assert.equal(formatAudioDuration(-3), '0:00');
  assert.equal(formatAudioDuration(7.8), '0:07');
  assert.equal(formatAudioDuration(65), '1:05');
  assert.equal(formatAudioDuration(125), '2:05');
});

test('buildScreenshotFileName creates timestamped filenames respecting image mime types', () => {
  const fixedDate = new Date(2026, 11, 23, 8, 5, 9);
  assert.equal(buildScreenshotFileName('image/png', fixedDate), 'screenshot-2026-12-23_08-05-09.png');
  assert.equal(buildScreenshotFileName('image/jpeg', fixedDate), 'screenshot-2026-12-23_08-05-09.jpg');
  assert.equal(buildScreenshotFileName('image/webp;charset=utf-8', fixedDate), 'screenshot-2026-12-23_08-05-09.webp');
});

test('extractPastedImageFiles extracts pasted screenshots, ignores text-only pastes, and falls back to files', () => {
  const fixedDate = new Date(2026, 11, 23, 14, 30, 0);

  // Text-only clipboard -> returns []
  const textOnly = extractPastedImageFiles(
    {
      items: [{ kind: 'string', type: 'text/plain', getAsFile: () => null }],
      files: []
    },
    fixedDate
  );
  assert.deepEqual(textOnly, []);

  // Generic screenshot in items -> renamed cleanly
  const pngFile = new File([new Uint8Array([137, 80, 78, 71])], 'image.png', { type: 'image/png' });
  const fromItems = extractPastedImageFiles(
    {
      items: [{ kind: 'file', type: 'image/png', getAsFile: () => pngFile }],
      files: [pngFile]
    },
    fixedDate
  );
  assert.equal(fromItems.length, 1);
  assert.equal(fromItems[0].name, 'screenshot-2026-12-23_14-30-00.png');
  assert.equal(fromItems[0].type, 'image/png');

  // Named image in files fallback -> preserves original name
  const namedJpg = new File([new Uint8Array([255, 216, 255])], 'design-mockup.jpg', { type: 'image/jpeg' });
  const fromFiles = extractPastedImageFiles(
    {
      items: [],
      files: [namedJpg]
    },
    fixedDate
  );
  assert.equal(fromFiles.length, 1);
  assert.equal(fromFiles[0].name, 'design-mockup.jpg');

  // Null/undefined safety
  assert.deepEqual(extractPastedImageFiles(null), []);
  assert.deepEqual(extractPastedImageFiles(undefined), []);
});

test('chatFiles supports 10 GB limit, 8 MB chunks, and formats GB sizes cleanly', () => {
  assert.equal(MAX_CHAT_FILE_BYTES, 10 * 1024 * 1024 * 1024);
  assert.equal(CHAT_UPLOAD_CHUNK_BYTES, 8 * 1024 * 1024);
  assert.equal(formatFileSize(1024 * 1024 * 1024), '1.00 GB');
  assert.equal(formatFileSize(2.5 * 1024 * 1024 * 1024), '2.50 GB');
  assert.equal(formatFileSize(MAX_CHAT_FILE_BYTES), '10.00 GB');
});

test('mergeChatMessages strictly prevents stale sent message from reverting blue double-check read receipt', () => {
  const readMsg: ChatMessage = {
    id: 'msg-receipt-lock-1',
    senderId: 'user-1',
    recipientId: 'user-amira',
    senderName: 'Hadeer',
    senderAvatar: '',
    text: 'شوفي الملف',
    timestamp: '2026-12-24T10:00:00.000Z',
    status: 'read',
    readBy: ['user-1', 'user-amira'],
    readByDetails: { 'user-amira': '2026-12-24T10:01:00.000Z' },
    readAt: '2026-12-24T10:01:00.000Z',
    updatedAt: '2026-12-24T10:01:00.000Z'
  };

  // Stale retry from sender outbox with newer updatedAt/editedAt but old read state
  const staleResend: ChatMessage = {
    id: 'msg-receipt-lock-1',
    senderId: 'user-1',
    recipientId: 'user-amira',
    senderName: 'Hadeer',
    senderAvatar: '',
    text: 'شوفي الملف (معدل)',
    timestamp: '2026-12-24T10:00:00.000Z',
    status: 'sent',
    readBy: ['user-1'],
    isEdited: true,
    editedAt: '2026-12-24T10:02:00.000Z',
    updatedAt: '2026-12-24T10:02:00.000Z'
  };

  const merged = mergeChatMessages([readMsg], [staleResend]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].text, 'شوفي الملف (معدل)');
  assert.equal(merged[0].status, 'read');
  assert.ok(merged[0].readBy?.includes('user-amira'));
  assert.equal(merged[0].readAt, '2026-12-24T10:01:00.000Z');
  assert.equal(merged[0].readByDetails?.['user-amira'], '2026-12-24T10:01:00.000Z');
  assert.equal(isMessageReadByRecipient(merged[0], 'user-1'), true);
});


