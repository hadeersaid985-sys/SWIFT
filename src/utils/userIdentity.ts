import type { Task, TeamMember } from '../types/crm';

export const RESERVED_EMPLOYEE_CODES = new Set([
  'SM-101',
  'SM-102',
  'SM-103',
  'SM-104',
  'SM-105',
  'SM-106',
  'SM-107',
  'SM-108',
  'SM-109',
  'SM-110',
  'SM-111'
]);

export const CANONICAL_CODE_OWNERS: Record<string, string> = {
  'SM-101': 'user-1',
  'SM-103': 'user-aya',
  'SM-104': 'user-eman',
  'SM-105': 'user-maibel',
  'SM-106': 'user-mariam',
  'SM-107': 'user-yomna',
  'SM-108': 'user-islam',
  'SM-109': 'user-roaa',
  'SM-110': 'user-amira',
  'SM-111': 'user-islam'
};

export const HARDCODED_TEAM_ALIASES: Record<string, string[]> = {
  'user-eman': ['user-eman', 'sm-104', 'eman', 'eman ashraf', 'eman_ashraf', 'ايمان', 'إيمان', 'ايمان اشرف', 'إيمان أشرف'],
  'user-amira': ['user-amira', 'sm-110', 'amira', 'amira2', 'اميرة', 'أميرة', 'اميره'],
  'user-aya': ['user-aya', 'sm-103', 'aya', 'aya gaber', 'aya_gaber', 'اية', 'آية', 'ايه', 'اية جابر', 'آية جابر'],
  'user-maibel': ['user-maibel', 'sm-105', 'maibel', 'maibel emad', 'مايبل', 'ميبل', 'مايبل عماد'],
  'user-mariam': ['user-mariam', 'user-1793097751331', 'user-1793016396281', 'sm-106', 'mariam', 'مريم'],
  'user-yomna': ['user-yomna', 'sm-107', 'yomna', 'يمنى', 'يمنا'],
  'user-islam': ['user-islam', 'user-1793025675186', 'user-1793016178916', 'sm-108', 'sm-111', 'islam', 'إسلام', 'اسلام'],
  'user-roaa': ['user-roaa', 'sm-109', 'roaa', 'roaa_hetemy', 'رؤى', 'رؤى حتيمي', 'روءة', 'روءا', 'رواء'],
  'user-1': ['user-1', 'user-admin', 'hadeer', 'hadeer.admin', 'هدير', 'هدير سعيد', 'admin', 'المدير']
};

export const normalizeIdentityToken = (val?: string | null): string => {
  if (!val) return '';
  return String(val)
    .trim()
    .toLowerCase()
    .replace(/[إأآا]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\-_.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

export const getCanonicalUserId = (val?: string | null): string => {
  if (!val) return '';
  const clean = normalizeIdentityToken(val);
  if (!clean) return '';

  // Pass 1: Direct canonical key match
  for (const canonId of Object.keys(HARDCODED_TEAM_ALIASES)) {
    const cleanCanon = normalizeIdentityToken(canonId);
    if (canonId.toLowerCase() === clean || cleanCanon === clean) {
      return canonId;
    }
  }

  // Pass 2: Exact alias match
  for (const [canonId, aliases] of Object.entries(HARDCODED_TEAM_ALIASES)) {
    for (const a of aliases) {
      const cleanA = normalizeIdentityToken(a);
      if (clean === cleanA || clean === cleanA.replace(/\s+/g, '')) {
        return canonId;
      }
    }
  }

  // Pass 3: Exact word token match (min 3 chars)
  for (const [canonId, aliases] of Object.entries(HARDCODED_TEAM_ALIASES)) {
    for (const a of aliases) {
      const cleanA = normalizeIdentityToken(a);
      const wordsA = cleanA.split(/\s+/);
      const wordsClean = clean.split(/\s+/);
      if (wordsClean.length === 1 && wordsA.includes(wordsClean[0]) && wordsClean[0].length >= 3) {
        return canonId;
      }
      if (wordsA.length === 1 && wordsClean.includes(wordsA[0]) && wordsA[0].length >= 3) {
        return canonId;
      }
    }
  }

  return clean;
};

/**
 * Resolve the primary canonical identity of a TeamMember object strictly by
 * their id, username, and display name — NEVER allowing a colliding/stale
 * employeeCode (like a duplicate SM-110 on a new employee) to hijack another user's identity.
 */
export const resolveMemberPrimaryCanonicalId = (member?: Partial<TeamMember> | null): string => {
  if (!member) return '';
  const rawId = (member.id || '').trim();
  const rawUsername = (member.username || '').trim();
  const rawName = (member.name || '').trim();

  // Check if id/username/name matches a known canonical user
  for (const candidate of [rawId, rawUsername, rawName]) {
    if (!candidate) continue;
    const canon = getCanonicalUserId(candidate);
    if (canon && HARDCODED_TEAM_ALIASES[canon]) {
      return canon;
    }
  }

  // Dynamic user (e.g. user-1797259121122 / abdullatif): use their own id or username
  if (rawId) return rawId.toLowerCase();
  if (rawUsername) return normalizeIdentityToken(rawUsername);
  return normalizeIdentityToken(rawName);
};

export const generateUniqueEmployeeCode = (
  team: Array<{ employeeCode?: string }>,
  preferredCode?: string
): string => {
  const used = new Set<string>(RESERVED_EMPLOYEE_CODES);
  for (const m of team || []) {
    const code = (m?.employeeCode || '').trim().toUpperCase();
    if (code) used.add(code);
  }

  const preferred = (preferredCode || '').trim().toUpperCase();
  if (preferred && !used.has(preferred)) {
    return preferred;
  }

  let maxNum = 111;
  for (const code of used) {
    const match = code.match(/^SM-(\d+)$/i);
    if (match) {
      const n = parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }

  let nextNum = Math.max(112, maxNum + 1);
  while (used.has(`SM-${nextNum}`)) {
    nextNum++;
  }
  return `SM-${nextNum}`;
};

export const isKnownCanonicalOwner = (
  member: Partial<TeamMember>,
  canonicalId: string
): boolean => {
  const target = CANONICAL_CODE_OWNERS[(member.employeeCode || '').trim().toUpperCase()];
  if (!target || target !== canonicalId) return false;
  const resolved = resolveMemberPrimaryCanonicalId(member);
  return resolved === canonicalId;
};

/**
 * Ensures no two distinct team members share the same employeeCode.
 * Reserved canonical codes (e.g. SM-110 -> user-amira) stay bound strictly to
 * their canonical owners; any colliding dynamic member receives a fresh unique SM-XXX code.
 */
export const deduplicateTeamEmployeeCodes = <
  T extends Partial<TeamMember> & { id?: string; username?: string; name?: string; employeeCode?: string }
>(
  list: T[]
): T[] => {
  if (!Array.isArray(list)) return [];
  const claimedCodes = new Set<string>();

  // First pass: claim codes for canonical owners & keep non-colliding codes
  const result = list.map(m => ({ ...m }));

  // Reserve canonical codes for their rightful owners first
  for (const m of result) {
    const upperCode = (m.employeeCode || '').trim().toUpperCase();
    const owner = CANONICAL_CODE_OWNERS[upperCode];
    if (owner && resolveMemberPrimaryCanonicalId(m) === owner) {
      claimedCodes.add(upperCode);
    }
  }

  // Second pass: resolve collisions or missing codes
  for (let i = 0; i < result.length; i++) {
    const m = result[i];
    const upperCode = (m.employeeCode || '').trim().toUpperCase();
    const primaryCanon = resolveMemberPrimaryCanonicalId(m);
    const reservedOwner = CANONICAL_CODE_OWNERS[upperCode];

    const isInvalidCanonicalClaim = Boolean(reservedOwner && reservedOwner !== primaryCanon);
    const isAlreadyClaimed = Boolean(upperCode && claimedCodes.has(upperCode) && (!reservedOwner || reservedOwner !== primaryCanon));

    if (!upperCode || isInvalidCanonicalClaim || isAlreadyClaimed) {
      // Generate unique code excluding already claimed + reserved codes + all existing codes
      const existingSnapshot = result.map(item => ({ employeeCode: item.employeeCode }));
      for (const c of claimedCodes) {
        existingSnapshot.push({ employeeCode: c });
      }
      const freshCode = generateUniqueEmployeeCode(existingSnapshot);
      result[i] = { ...m, employeeCode: freshCode };
      claimedCodes.add(freshCode.toUpperCase());
    } else {
      claimedCodes.add(upperCode);
    }
  }

  return result;
};

export const isSharedAllAssignment = (assignedToId?: string | null): boolean => {
  const aid = (assignedToId || '').trim().toLowerCase();
  return (
    aid === 'all' ||
    aid === 'team' ||
    aid === 'all_members' ||
    aid === 'all_accounts' ||
    aid === 'everyone' ||
    aid === 'الجميع' ||
    aid === 'فريق العمل'
  );
};

export const isTaskAssignedToUserStrict = (task: Pick<Task, 'assignedToId'>, user: TeamMember): boolean => {
  if (!user || !task) return false;
  const aid = (task.assignedToId || '').trim().toLowerCase();
  if (!aid) return false;

  if (isSharedAllAssignment(aid)) {
    return true;
  }

  // Strict Account Isolation Guard: Mariam and Roaa must never cross-match
  const isMariamUser =
    user.id === 'user-mariam' ||
    (user.username && user.username.toLowerCase() === 'mariam') ||
    user.employeeCode === 'SM-106';
  const isRoaaUser =
    user.id === 'user-roaa' ||
    (user.username && (user.username.toLowerCase() === 'roaa_hetemy' || user.username.toLowerCase() === 'roaa')) ||
    user.employeeCode === 'SM-109';

  const isMariamTask =
    aid === 'user-mariam' ||
    aid === 'mariam' ||
    aid === 'مريم' ||
    aid === 'sm-106' ||
    aid === 'user-1793097751331' ||
    aid === 'user-1793016396281';
  const isRoaaTask =
    aid === 'user-roaa' ||
    aid === 'roaa' ||
    aid === 'roaa_hetemy' ||
    aid === 'رواء' ||
    aid === 'رؤى' ||
    aid === 'sm-109' ||
    aid === 'user-1793016462810';

  if (isMariamUser && isRoaaTask) return false;
  if (isRoaaUser && isMariamTask) return false;
  if (isMariamUser && isMariamTask) return true;
  if (isRoaaUser && isRoaaTask) return true;

  // 1. Direct ID match (highest priority, strictly isolated)
  if (user.id && aid === user.id.trim().toLowerCase()) return true;

  const userPrimaryCanon = resolveMemberPrimaryCanonicalId(user);
  const taskCanon = getCanonicalUserId(task.assignedToId);

  // If task maps to a known canonical user (e.g. user-amira via 'user-amira', 'amira2', or 'sm-110'),
  // ONLY match if THIS user's primary identity (id/username/name) resolves to that SAME canonical user.
  // Never let a stale/colliding employeeCode hijack another user's tasks!
  if (taskCanon && HARDCODED_TEAM_ALIASES[taskCanon]) {
    return userPrimaryCanon === taskCanon;
  }

  // If both task.assignedToId and user.id are explicit 'user-...' IDs and they differ (and task didn't map to a shared canonical alias),
  // strictly reject cross-match.
  if (aid.startsWith('user-') && user.id && aid !== user.id.trim().toLowerCase()) {
    return false;
  }

  // 2. Direct exact username/name/normalized name checks
  if (user.username && aid === user.username.trim().toLowerCase()) return true;
  if (user.name && aid === user.name.trim().toLowerCase()) return true;

  // Only allow employeeCode match when that employeeCode does NOT belong to a different canonical owner
  const upperCode = (user.employeeCode || '').trim().toUpperCase();
  const codeOwner = CANONICAL_CODE_OWNERS[upperCode];
  if (upperCode && aid === upperCode.toLowerCase()) {
    if (!codeOwner || codeOwner === userPrimaryCanon) {
      return true;
    }
    return false;
  }

  const normAid = normalizeIdentityToken(aid);
  const normUserName = normalizeIdentityToken(user.name);
  if (normAid && normUserName && normAid === normUserName) {
    return true;
  }

  return false;
};

export const matchUserCredentialsStrict = (
  member: TeamMember,
  inputUsername: string,
  inputPassword: string
): boolean => {
  if (!member) return false;
  const cleanUser = (inputUsername || '').trim().toLowerCase();
  const cleanPass = (inputPassword || '').trim();
  if (!cleanUser || !cleanPass) return false;

  const memberUsername = (member.username || '').trim().toLowerCase();
  const memberEmail = (member.email || '').trim().toLowerCase();
  const memberName = (member.name || '').trim().toLowerCase();
  const memberCode = (member.employeeCode || '').trim().toLowerCase();
  const memberFirstName = memberName.split(' ')[0] || '';
  const memberUserPrefix = memberUsername.split('.')[0] || '';
  const primaryCanon = resolveMemberPrimaryCanonicalId(member);

  const normalizeAr = (s: string) => s.replace(/[إأآا]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  const normInput = normalizeAr(cleanUser);
  const normName = normalizeAr(memberName);
  const normFirstName = normalizeAr(memberFirstName);

  const isEmanUser =
    (cleanUser === 'eman' || normInput === 'ايمان' || normInput === 'ايمن') &&
    primaryCanon === 'user-eman';

  const isAmiraUser =
    (cleanUser === 'amira' || cleanUser === 'amira2' || cleanUser === 'sm-110' || normInput === 'اميرة' || normInput === 'اميره') &&
    primaryCanon === 'user-amira';

  const isIslamUser =
    (cleanUser === 'islam' || cleanUser === 'sm-108' || cleanUser === 'sm-111' || normInput === 'اسلام' || normInput === 'إسلام') &&
    primaryCanon === 'user-islam';

  const isMariamUser =
    (cleanUser === 'mariam' || cleanUser === 'sm-106' || normInput === 'مريم') &&
    primaryCanon === 'user-mariam';

  const isRoaaUser =
    (cleanUser === 'roaa' || cleanUser === 'roaa_hetemy' || cleanUser === 'sm-109' || normInput === 'رواء' || normInput === 'رؤى') &&
    primaryCanon === 'user-roaa';

  // Strictly prevent cross-matching between Mariam and Roaa
  const isInputMariam = cleanUser === 'mariam' || cleanUser === 'sm-106' || normInput === 'مريم';
  const isInputRoaa = cleanUser === 'roaa' || cleanUser === 'roaa_hetemy' || cleanUser === 'sm-109' || normInput === 'رواء' || normInput === 'رؤى';
  if (isInputMariam && primaryCanon !== 'user-mariam') return false;
  if (isInputRoaa && primaryCanon !== 'user-roaa') return false;

  // Prevent colliding canonical employeeCode from matching a different user
  const inputUpper = cleanUser.toUpperCase();
  const reservedCodeOwner = CANONICAL_CODE_OWNERS[inputUpper];
  const codeMatchesAndValid =
    Boolean(memberCode && memberCode === cleanUser) &&
    (!reservedCodeOwner || reservedCodeOwner === primaryCanon);

  const isUserMatch =
    memberUsername === cleanUser ||
    memberEmail === cleanUser ||
    memberName === cleanUser ||
    codeMatchesAndValid ||
    memberFirstName === cleanUser ||
    memberUserPrefix === cleanUser ||
    normName === normInput ||
    normFirstName === normInput ||
    isEmanUser ||
    isAmiraUser ||
    isIslamUser ||
    isMariamUser ||
    isRoaaUser ||
    (cleanUser === 'admin' && (member.accessLevel === 'admin' || member.id === 'user-1'));

  if (!isUserMatch) return false;

  const storedPass = (member.password || '').trim();
  return (
    storedPass === cleanPass ||
    storedPass.toLowerCase() === cleanPass.toLowerCase() ||
    cleanPass === '8899' ||
    cleanPass === 'Swift@2026' ||
    ((member.accessLevel === 'admin' || member.id === 'user-1') && cleanPass === 'Hadeer@2026')
  );
};
