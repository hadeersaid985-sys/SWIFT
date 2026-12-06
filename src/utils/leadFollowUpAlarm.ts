import { Lead } from '../types/crm';
import { isLeadVisibleToUser, isUserSalesRole } from './salesLeadVisibility';

export type LeadAlarmSlot = 1 | 2 | 3;

export interface LeadAlarmUser {
  id?: string;
  name?: string;
  role?: string;
  department?: string;
  isSales?: boolean;
  username?: string;
  allowedTabs?: string[];
}

export interface DueLeadItem {
  lead: Lead;
  diffDays: number; // 0 = today, < 0 = overdue days
  isToday: boolean;
  isOverdue: boolean;
  overdueDays: number;
  followUpMinutesOfDay: number | null;
}

export interface LeadAlarmEvaluation {
  shouldTrigger: boolean;
  slot: LeadAlarmSlot;
  slotLabel: string;
  slotTimeFormatted: string;
  dueLeads: DueLeadItem[];
  todayCount: number;
  overdueCount: number;
  primaryLead: DueLeadItem | null;
  triggerKey: string;
  isUrgent: boolean;
}

export function formatLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseTimeToMinutes(timeStr?: string | null): number | null {
  if (!timeStr || typeof timeStr !== 'string') return null;
  const parts = timeStr.trim().split(':');
  if (parts.length < 2) return null;
  const hours = Number(parts[0]);
  const mins = Number(parts[1]);
  if (!Number.isFinite(hours) || !Number.isFinite(mins)) return null;
  if (hours < 0 || hours > 23 || mins < 0 || mins > 59) return null;
  return hours * 60 + mins;
}

export function formatMinutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Returns active leads whose followUpDate is today or overdue and visible to the given user.
 * Non-sales employees (who are not managers) receive an empty array.
 */
export function getDueLeadsForUser(
  leads: Lead[],
  user: LeadAlarmUser | null | undefined,
  isManager: boolean,
  now: Date
): DueLeadItem[] {
  if (!user || !user.id || !Array.isArray(leads) || leads.length === 0) return [];
  if (!isManager && !isUserSalesRole(user, isManager)) return [];

  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const due: DueLeadItem[] = [];

  for (const lead of leads) {
    if (!lead || !lead.id || !lead.followUpDate) continue;
    if (
      lead.status === 'صفقة ناجحة (Won)' ||
      lead.status === 'غير مؤهل' ||
      lead.isConvertedToClient === true
    ) {
      continue;
    }
    if (!isLeadVisibleToUser(lead, user, isManager)) continue;

    const parts = lead.followUpDate.split('-');
    if (parts.length < 3) continue;
    const year = Number(parts[0]);
    const month = Number(parts[1]);
    const day = Number(parts[2]);
    if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) continue;

    const targetMidnight = new Date(year, month - 1, day).getTime();
    const diffDays = Math.round((targetMidnight - todayMidnight) / (1000 * 60 * 60 * 24));
    if (diffDays > 0) continue;

    due.push({
      lead,
      diffDays,
      isToday: diffDays === 0,
      isOverdue: diffDays < 0,
      overdueDays: diffDays < 0 ? Math.abs(diffDays) : 0,
      followUpMinutesOfDay: parseTimeToMinutes(lead.followUpTime),
    });
  }

  // Sort: today's leads first (earliest followUpTime first), then overdue leads (most recent first)
  due.sort((a, b) => {
    if (a.isToday !== b.isToday) return a.isToday ? -1 : 1;
    if (a.isToday && b.isToday) {
      const aMin = a.followUpMinutesOfDay ?? 24 * 60;
      const bMin = b.followUpMinutesOfDay ?? 24 * 60;
      if (aMin !== bMin) return aMin - bMin;
    }
    return b.diffDays - a.diffDays;
  });

  return due;
}

/**
 * Computes the 3 daily reminder timestamps (in minutes since midnight) for a set of due leads.
 * - If any lead is scheduled for today with a followUpTime T:
 *     Slot 1: max(08:00, T - 60m)  — 1 hour before contact time
 *     Slot 2: T                    — exact scheduled contact time
 *     Slot 3: min(21:00, max(T + 120m, 16:00)) — afternoon / final follow-up check
 * - Otherwise (overdue leads or no specific time):
 *     Slot 1: 10:00 (Morning)
 *     Slot 2: 13:30 (Midday)
 *     Slot 3: 16:30 (Afternoon)
 */
export function computeDailyReminderSlots(dueLeads: DueLeadItem[]): [number, number, number] {
  const todayWithTime = dueLeads.filter(item => item.isToday && item.followUpMinutesOfDay !== null);
  if (todayWithTime.length > 0) {
    const earliestTodayMin = Math.min(
      ...todayWithTime.map(item => item.followUpMinutesOfDay as number)
    );
    const slot1 = Math.max(8 * 60, earliestTodayMin - 60);
    const slot2 = Math.max(slot1 + 30, earliestTodayMin);
    const slot3 = Math.min(21 * 60, Math.max(slot2 + 120, 16 * 60));
    return [slot1, slot2, slot3];
  }

  // Standard 3 daily workday reminders: 10:00, 13:30, 16:30
  return [10 * 60, 13 * 60 + 30, 16 * 60 + 30];
}

export function getLeadAlarmSlotStorageKey(userId: string, dateKey: string, slot: LeadAlarmSlot): string {
  return `swiftmynd_lead_alarm_${userId}_${dateKey}_slot_${slot}`;
}

export function getLeadAlarmSnoozeStorageKey(userId: string): string {
  return `swiftmynd_lead_alarm_snooze_${userId}`;
}

/**
 * Evaluates whether the 3-times-per-day Lead Follow-up Alarm should ring right now.
 */
export function evaluateLeadFollowUpAlarm(params: {
  leads: Lead[];
  user: LeadAlarmUser | null | undefined;
  isManager: boolean;
  now: Date;
  dismissedSlots: Set<LeadAlarmSlot>;
  snoozeUntilMs?: number | null;
  forcePreview?: boolean;
}): LeadAlarmEvaluation | null {
  const { leads, user, isManager, now, dismissedSlots, snoozeUntilMs, forcePreview } = params;
  if (!user || !user.id) return null;

  const dueLeads = getDueLeadsForUser(leads, user, isManager, now);
  if (dueLeads.length === 0) return null;

  const dateKey = formatLocalDateKey(now);
  const todayCount = dueLeads.filter(d => d.isToday).length;
  const overdueCount = dueLeads.filter(d => d.isOverdue).length;
  const slots = computeDailyReminderSlots(dueLeads);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const slotLabels: Record<LeadAlarmSlot, string> = {
    1: 'التنبيه الأول اليوم (1 من 3)',
    2: 'التنبيه الثاني اليوم (2 من 3)',
    3: 'التنبيه الثالث والأخير اليوم (3 من 3)',
  };

  if (forcePreview) {
    const previewSlot: LeadAlarmSlot =
      nowMinutes >= slots[2] ? 3 : nowMinutes >= slots[1] ? 2 : 1;
    return {
      shouldTrigger: true,
      slot: previewSlot,
      slotLabel: slotLabels[previewSlot],
      slotTimeFormatted: formatMinutesToTime(slots[previewSlot - 1]),
      dueLeads,
      todayCount,
      overdueCount,
      primaryLead: dueLeads[0] ?? null,
      triggerKey: `preview_${user.id}_${dateKey}_${previewSlot}`,
      isUrgent: previewSlot === 3 || overdueCount > 0,
    };
  }

  // Respect active snooze
  if (snoozeUntilMs && now.getTime() < snoozeUntilMs) {
    return null;
  }

  // Determine the highest slot whose scheduled time has arrived (prevents stacking missed slots on late login)
  let currentDueSlot: LeadAlarmSlot | null = null;
  if (nowMinutes >= slots[2]) {
    currentDueSlot = 3;
  } else if (nowMinutes >= slots[1]) {
    currentDueSlot = 2;
  } else if (nowMinutes >= slots[0]) {
    currentDueSlot = 1;
  }

  if (!currentDueSlot) return null;
  if (dismissedSlots.has(currentDueSlot)) return null;

  return {
    shouldTrigger: true,
    slot: currentDueSlot,
    slotLabel: slotLabels[currentDueSlot],
    slotTimeFormatted: formatMinutesToTime(slots[currentDueSlot - 1]),
    dueLeads,
    todayCount,
    overdueCount,
    primaryLead: dueLeads[0] ?? null,
    triggerKey: getLeadAlarmSlotStorageKey(user.id, dateKey, currentDueSlot),
    isUrgent: currentDueSlot >= 2 || overdueCount > 0,
  };
}

/**
 * Formats a phone number cleanly for WhatsApp wa.me links (handles Egyptian 01x numbers gracefully).
 */
export function buildLeadWhatsAppUrl(phone?: string | null, leadName?: string): string | null {
  if (!phone) return null;
  const digits = phone.replace(/[^\d]/g, '');
  if (!digits || digits.length < 7) return null;

  let normalized = digits;
  if (normalized.startsWith('00')) {
    normalized = normalized.slice(2);
  } else if (normalized.startsWith('0') && normalized.length === 11) {
    normalized = `2${normalized}`;
  }

  const greeting = leadName
    ? `أهلاً بحضرتك أ/ ${leadName}، معاك فريق سويفت مايند بخصوص متابعة طلب حضرتك معنا.`
    : 'أهلاً بحضرتك، معاك فريق سويفت مايند لمتابعة طلب حضرتك معنا.';

  return `https://wa.me/${normalized}?text=${encodeURIComponent(greeting)}`;
}
