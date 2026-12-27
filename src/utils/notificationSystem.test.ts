import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatNotificationHeader,
  isSoundNotificationEnabled,
  NOTIF_STORAGE_KEYS,
  clampNotificationVolume,
  getNotificationVolume,
  NOTIFICATION_TONE_SEQUENCES,
  generateNotificationWavBytes,
  buildChatAlertBannerSummary
} from './notificationSystem';

test('formatNotificationHeader returns Arabic descriptions for each kind', () => {
  assert.equal(formatNotificationHeader('task'), '📋 مهمة جديدة لك في سويفت مايند');
  assert.equal(formatNotificationHeader('mention', 'هدير سعيد'), '🔔 منشن لك من هدير سعيد');
  assert.equal(formatNotificationHeader('chat', 'Amira'), '💬 رسالة جديدة من Amira');
});

test('storage keys include unified sound, chat sound, volume and system notif keys', () => {
  assert.equal(NOTIF_STORAGE_KEYS.SOUND_ENABLED, 'swiftmynd_sound_enabled');
  assert.equal(NOTIF_STORAGE_KEYS.CHAT_SOUND_ENABLED, 'swiftmynd_chat_sound_enabled');
  assert.equal(NOTIF_STORAGE_KEYS.SOUND_VOLUME, 'swiftmynd_sound_volume');
  assert.equal(NOTIF_STORAGE_KEYS.SYSTEM_NOTIF_ENABLED, 'swiftmynd_system_notif_enabled');
});

test('isSoundNotificationEnabled and getNotificationVolume default to enabled and loud max', () => {
  assert.equal(isSoundNotificationEnabled(), true);
  assert.equal(getNotificationVolume(), 1.0);
});

test('clampNotificationVolume clamps values safely between 0.1 and 1.0', () => {
  assert.equal(clampNotificationVolume(2.5), 1.0);
  assert.equal(clampNotificationVolume(-1), 0.1);
  assert.equal(clampNotificationVolume(0.65), 0.65);
  assert.equal(clampNotificationVolume(Number.NaN), 1.0);
});

test('incoming chat tone sequence is loud multi-note WhatsApp-style chime', () => {
  const notes = NOTIFICATION_TONE_SEQUENCES.chat;
  assert.ok(notes.length >= 4);
  assert.ok(notes.every(n => n.gain >= 0.5 && n.durationSec > 0));
  assert.ok(NOTIFICATION_TONE_SEQUENCES.chat_subtle.length >= 2);
  assert.ok(NOTIFICATION_TONE_SEQUENCES.chat_sent.length >= 2);
});

test('generateNotificationWavBytes creates a valid non-empty RIFF/WAVE PCM buffer', () => {
  const bytes = generateNotificationWavBytes('chat', 1.0, 22050);
  assert.ok(bytes.byteLength > 1000);
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const wave = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  assert.equal(riff, 'RIFF');
  assert.equal(wave, 'WAVE');
  // Ensure audible amplitude exists (non-silent samples)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let maxAbsSample = 0;
  for (let offset = 44; offset < bytes.byteLength - 1; offset += 2) {
    const sample = Math.abs(view.getInt16(offset, true));
    if (sample > maxAbsSample) maxAbsSample = sample;
  }
  assert.ok(maxAbsSample > 12000, `Expected loud PCM peak > 12000, got ${maxAbsSample}`);
});

test('buildChatAlertBannerSummary returns null when unread count is 0', () => {
  assert.equal(buildChatAlertBannerSummary([], 0), null);
});

test('buildChatAlertBannerSummary formats single DM and multiple conversations accurately', () => {
  const single = buildChatAlertBannerSummary(
    [
      {
        id: 'msg-1',
        targetId: 'user-2',
        targetType: 'dm',
        title: 'Amira',
        senderName: 'Amira',
        text: 'ممكن تراجعي التصميم الجديد؟',
        timestamp: '2026-12-27T10:00:00Z',
        unreadCountInTarget: 1
      }
    ],
    1
  );
  assert.ok(single);
  assert.equal(single.headline, 'رسالة خاصة جديدة من Amira');
  assert.equal(single.previewText, 'ممكن تراجعي التصميم الجديد؟');
  assert.equal(single.extraConversationsCount, 0);
  assert.equal(single.primaryTargetId, 'user-2');
  assert.equal(single.primaryTargetType, 'dm');

  const multi = buildChatAlertBannerSummary(
    [
      {
        id: 'msg-2',
        targetId: 'general',
        targetType: 'channel',
        title: 'عام الفريق',
        senderName: 'هدير',
        text: 'اجتماع الساعة 3',
        timestamp: '2026-12-27T10:05:00Z',
        unreadCountInTarget: 2,
        isGroup: true
      },
      {
        id: 'msg-3',
        targetId: 'user-3',
        targetType: 'dm',
        title: 'Mariam',
        senderName: 'Mariam',
        text: 'تم الرفع',
        timestamp: '2026-12-27T10:02:00Z',
        unreadCountInTarget: 1
      }
    ],
    3
  );
  assert.ok(multi);
  assert.equal(multi.headline, 'لديك 3 رسائل غير مقروءة في 2 محادثات');
  assert.equal(multi.extraConversationsCount, 1);
  assert.equal(multi.isGroup, true);
});
