import React, { useMemo, useState } from 'react';
import { X, Send, Sun, Moon, BellRing, CheckCircle2, Shield } from 'lucide-react';
import type { AttendanceRecord, ChatChannel, SeoDailySheetEntry, Task, TeamMember } from '../../types/crm';
import { buildDailyChatDigestMessage } from '../../utils/swiftSmartFeatures';

export interface AutoDigestSettings {
  enabled: boolean;
  targetChannelId: string;
  sendToSelfOnly: boolean;
  morningEnabled: boolean;
  eveningEnabled: boolean;
}

export const AUTO_DIGEST_SETTINGS_KEY = 'swiftmynd_chat_auto_digest_settings_v1';
export const AUTO_DIGEST_SENT_LOG_KEY = 'swiftmynd_chat_auto_digest_sent_v1';

export function loadAutoDigestSettings(): AutoDigestSettings {
  try {
    const raw = localStorage.getItem(AUTO_DIGEST_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          enabled: Boolean(parsed.enabled),
          targetChannelId: String(parsed.targetChannelId || 'general'),
          sendToSelfOnly: Boolean(parsed.sendToSelfOnly),
          morningEnabled: parsed.morningEnabled !== false,
          eveningEnabled: parsed.eveningEnabled !== false
        };
      }
    }
  } catch {}
  return {
    enabled: false,
    targetChannelId: 'general',
    sendToSelfOnly: false,
    morningEnabled: true,
    eveningEnabled: true
  };
}

interface DailyDigestControlsModalProps {
  isOpen: boolean;
  onClose: () => void;
  tasks: Task[];
  team: TeamMember[];
  attendanceRecords: AttendanceRecord[];
  seoDailyEntries: SeoDailySheetEntry[];
  seoTeamMemberIds: string[];
  channels: ChatChannel[];
  currentUserId: string;
  onSendDigest: (payload: { text: string; channelId?: string; recipientId?: string; isSelfChat?: boolean }) => Promise<void>;
}

export const DailyDigestControlsModal: React.FC<DailyDigestControlsModalProps> = ({
  isOpen,
  onClose,
  tasks,
  team,
  attendanceRecords,
  seoDailyEntries,
  seoTeamMemberIds,
  channels,
  currentUserId,
  onSendDigest
}) => {
  const [slot, setSlot] = useState<'morning' | 'evening'>(() => (new Date().getHours() < 15 ? 'morning' : 'evening'));
  const [settings, setSettings] = useState<AutoDigestSettings>(() => loadAutoDigestSettings());
  const [sending, setSending] = useState(false);
  const [sentOk, setSentOk] = useState(false);

  const digest = useMemo(
    () =>
      buildDailyChatDigestMessage({
        slot,
        tasks,
        team,
        attendanceRecords,
        seoDailyEntries,
        seoTeamMemberIds,
        includePrivateTasks: settings.sendToSelfOnly
      }),
    [slot, tasks, team, attendanceRecords, seoDailyEntries, seoTeamMemberIds, settings.sendToSelfOnly]
  );

  if (!isOpen) return null;

  const updateSettings = (patch: Partial<AutoDigestSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    try {
      localStorage.setItem(AUTO_DIGEST_SETTINGS_KEY, JSON.stringify(next));
    } catch {}
  };

  const handleSendNow = async () => {
    setSending(true);
    try {
      if (settings.sendToSelfOnly) {
        await onSendDigest({
          text: digest.formattedMessage,
          recipientId: currentUserId,
          isSelfChat: true
        });
      } else {
        await onSendDigest({
          text: digest.formattedMessage,
          channelId: settings.targetChannelId || 'general'
        });
      }
      setSentOk(true);
      setTimeout(() => {
        setSentOk(false);
        onClose();
      }, 900);
    } finally {
      setSending(false);
    }
  };

  const publicChannels = channels.filter(c => !c.isSelfChat);

  return (
    <div
      className="fixed inset-0 z-[130] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      dir="rtl"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className="bg-slate-900 text-white p-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BellRing className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="text-sm font-black">تذكير المهام المتأخرة والتقارير اليومية في الشات</h3>
              <p className="text-[10px] text-slate-300">ملخص صباحي ومسائي تلقائي بأهم 3 مهام متأخرة والموظفين الناقصين</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 text-xs">
          {/* Slot Switcher */}
          <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-xl font-bold">
            <button
              type="button"
              onClick={() => setSlot('morning')}
              className={`flex-1 py-2 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                slot === 'morning' ? 'bg-white text-amber-700 shadow-2xs' : 'text-slate-600'
              }`}
            >
              <Sun className="w-4 h-4" />
              ملخص الصباح
            </button>
            <button
              type="button"
              onClick={() => setSlot('evening')}
              className={`flex-1 py-2 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                slot === 'evening' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-600'
              }`}
            >
              <Moon className="w-4 h-4" />
              ملخص المساء
            </button>
          </div>

          {/* Target Picker */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.sendToSelfOnly}
                onChange={e => updateSettings({ sendToSelfOnly: e.target.checked })}
                className="rounded border-slate-300 text-indigo-600"
              />
              <Shield className="w-4 h-4 text-indigo-600 shrink-0" />
              <span className="font-bold text-slate-800">إرسال للأدمن فقط (محادثتي الخاصة)</span>
            </label>

            {!settings.sendToSelfOnly && (
              <label className="block space-y-1">
                <span className="text-[10px] font-bold text-slate-500">القناة المستهدفة</span>
                <select
                  value={settings.targetChannelId}
                  onChange={e => updateSettings({ targetChannelId: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold"
                >
                  {publicChannels.map(ch => (
                    <option key={ch.id} value={ch.id}>
                      #{ch.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          {/* Auto Schedule Toggle */}
          <label className="flex items-center justify-between gap-2 bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 cursor-pointer">
            <div>
              <div className="font-black text-emerald-900">تفعيل النشر التلقائي يومياً</div>
              <div className="text-[10px] text-emerald-800">
                يُنشر تلقائياً مرة صباحاً (بعد 9:00) ومرة مساءً (بعد 5:00) عند فتح النظام دون تكرار.
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.enabled}
              onChange={e => updateSettings({ enabled: e.target.checked })}
              className="w-4 h-4 rounded text-emerald-600"
            />
          </label>

          {/* Message Preview */}
          <div className="space-y-1.5">
            <span className="font-black text-slate-700">معاينة الرسالة:</span>
            <pre className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 text-xs font-sans whitespace-pre-wrap leading-relaxed text-slate-800 max-h-56 overflow-y-auto">
              {digest.formattedMessage}
            </pre>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 font-bold cursor-pointer"
            >
              إغلاق
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={handleSendNow}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black cursor-pointer disabled:opacity-60"
            >
              {sentOk ? (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  تم الإرسال
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  {sending ? 'جارٍ الإرسال...' : 'إرسال الملخص الآن في الشات'}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
