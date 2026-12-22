import { AttendanceRecord } from '../types/crm';

const ATTENDANCE_MEMBER_ALIASES: Record<string, string[]> = {
  'user-mariam': ['user-mariam', 'user-1793097751331', 'user-1793016396281', 'mariam', 'مريم'],
  'user-islam': ['user-islam', 'user-1793025675186', 'user-1793016178916', 'islam', 'اسلام', 'إسلام'],
  'user-roaa': ['user-roaa', 'user-1793016462810', 'roaa', 'رواء'],
  'user-eman': ['user-eman', 'eman', 'eman ashraf', 'ايمان', 'إيمان'],
  'user-aya': ['user-aya', 'user-1793016503819', 'aya', 'aya gaber', 'آية', 'ايه', 'آيه'],
  'user-yomna': ['user-yomna', 'yomna', 'يمنى', 'يمنه'],
  'user-amira': ['user-amira', 'amira', 'اميرة', 'أميرة', 'اميره'],
  'user-maibel': ['user-maibel', 'maibel', 'مايبل'],
  'user-1': ['user-1', 'user-admin', 'hadeer', 'hadeer said', 'هدير', 'هدير سعيد', 'admin']
};

/**
 * Returns the canonical team member ID if known alias, otherwise returns the trimmed ID.
 */
export function normalizeAttendanceMemberId(memberId?: string | null): string {
  if (!memberId) return '';
  const lower = memberId.toLowerCase().trim();
  for (const [canonical, list] of Object.entries(ATTENDANCE_MEMBER_ALIASES)) {
    if (list.includes(lower)) return canonical;
  }
  return memberId.trim();
}

/**
 * Checks whether two attendance records belong to the same employee on the same date.
 */
export function isSameAttendanceSlot(
  a?: Partial<AttendanceRecord> | null,
  b?: Partial<AttendanceRecord> | null
): boolean {
  if (!a || !b) return false;
  if (a.id && b.id && a.id === b.id) return true;
  if (!a.date || !b.date || a.date !== b.date) return false;

  const normA = normalizeAttendanceMemberId(a.memberId);
  const normB = normalizeAttendanceMemberId(b.memberId);
  if (normA && normB && normA === normB) return true;

  const codeA = (a.employeeCode || '').trim().toUpperCase();
  const codeB = (b.employeeCode || '').trim().toUpperCase();
  if (codeA && codeB && codeA === codeB) return true;

  const nameA = (a.memberName || '').trim().toLowerCase();
  const nameB = (b.memberName || '').trim().toLowerCase();
  if (nameA && nameB && nameA === nameB) return true;

  return false;
}

/**
 * Robust Canonical User Matching for Attendance across all devices (Mobile & Desktop)
 */
export function isMatchingAttendanceUser(
  record: AttendanceRecord,
  user: { id: string; name?: string; employeeCode?: string; [key: string]: any }
): boolean {
  if (!record || !user) return false;
  if (record.memberId === user.id) return true;

  const mid = (record.memberId || '').toLowerCase().trim();
  const uid = (user.id || '').toLowerCase().trim();
  for (const list of Object.values(ATTENDANCE_MEMBER_ALIASES)) {
    if (list.includes(mid) && list.includes(uid)) return true;
  }

  // Match by employee code (e.g. SM-106)
  if (user.employeeCode && record.employeeCode && user.employeeCode.trim().toUpperCase() === record.employeeCode.trim().toUpperCase()) {
    return true;
  }

  // Match by name
  if (user.name && record.memberName && user.name.trim().toLowerCase() === record.memberName.trim().toLowerCase()) {
    return true;
  }

  return false;
}

function getAttendanceTimestamp(record?: Partial<AttendanceRecord> | null): number {
  if (!record) return 0;
  const raw = record.updatedAt || record.createdAt;
  if (!raw) return 0;
  const ts = new Date(raw).getTime();
  return Number.isFinite(ts) ? ts : 0;
}

/**
 * Merge two versions of the same attendance record safely:
 * - Newer updatedAt wins over older stale writes (prevents stale PC auto-save overwriting mobile check-in/out).
 * - Explicit `checkOutTime: null` (or `clearCheckOutTime: true`) clears checkOutTime when resuming shift.
 * - Preserves canonical memberId and original record id.
 */
export function mergeAttendanceRecord(
  existing: AttendanceRecord,
  incoming: AttendanceRecord & { clearCheckOutTime?: boolean }
): AttendanceRecord {
  const existingTs = getAttendanceTimestamp(existing);
  const incomingTs = getAttendanceTimestamp(incoming);
  const incomingIsNewerOrEqual = incomingTs >= existingTs;

  const baseWinner = incomingIsNewerOrEqual
    ? { ...existing, ...incoming }
    : { ...incoming, ...existing };

  const shouldClearCheckOut =
    incomingIsNewerOrEqual &&
    ((incoming as any).clearCheckOutTime === true || incoming.checkOutTime === null);

  const canonicalId = existing.id || incoming.id;
  const canonicalMemberId = normalizeAttendanceMemberId(baseWinner.memberId || existing.memberId || incoming.memberId);

  const merged: AttendanceRecord = {
    ...baseWinner,
    id: canonicalId,
    memberId: canonicalMemberId || baseWinner.memberId,
    employeeCode: (baseWinner.employeeCode || existing.employeeCode || incoming.employeeCode || '').trim() || undefined,
    createdAt: existing.createdAt || incoming.createdAt,
    updatedAt: incomingIsNewerOrEqual ? (incoming.updatedAt || existing.updatedAt) : (existing.updatedAt || incoming.updatedAt)
  };

  // Preserve checkOutTime unless explicitly cleared by a newer resume-shift action
  if (shouldClearCheckOut) {
    delete merged.checkOutTime;
  } else if (merged.checkOutTime === null) {
    delete merged.checkOutTime;
  } else if (!merged.checkOutTime) {
    const fallbackOut = existing.checkOutTime || incoming.checkOutTime;
    if (fallbackOut && typeof fallbackOut === 'string') {
      merged.checkOutTime = fallbackOut;
    }
  }

  // Strip internal transient helper flag if present
  delete (merged as any).clearCheckOutTime;

  return merged;
}

/**
 * Merge two attendance lists safely (preserving updates, newest timestamp winning, preventing duplicates)
 */
export function mergeAttendanceLists(
  existingList: AttendanceRecord[],
  incomingList: AttendanceRecord[]
): AttendanceRecord[] {
  const result: AttendanceRecord[] = [];

  const upsert = (record: AttendanceRecord) => {
    if (!record) return;
    const idx = result.findIndex(existing => isSameAttendanceSlot(existing, record));
    if (idx >= 0) {
      result[idx] = mergeAttendanceRecord(result[idx], record);
    } else {
      const normalizedMemberId = normalizeAttendanceMemberId(record.memberId);
      const copy: AttendanceRecord = {
        ...record,
        memberId: normalizedMemberId || record.memberId
      };
      if (copy.checkOutTime === null || (copy as any).clearCheckOutTime) {
        delete copy.checkOutTime;
      }
      delete (copy as any).clearCheckOutTime;
      result.push(copy);
    }
  };

  (Array.isArray(existingList) ? existingList : []).forEach(upsert);
  (Array.isArray(incomingList) ? incomingList : []).forEach(upsert);

  return result;
}

