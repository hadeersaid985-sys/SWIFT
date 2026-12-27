import express from 'express';
import { createServer as createViteServer } from 'vite';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  sanitizeTaskIntegrity,
  mergeTaskIntegrity,
  mergeTasksListIntegrity,
  isDemoTaskId
} from './src/utils/taskCompletionIntegrity.ts';
import { buildPublicClientPortalPayload, isValidPortalShareToken } from './src/utils/crmPowerFeatures.ts';
import { deduplicateTeamEmployeeCodes } from './src/utils/userIdentity.ts';
import { createDefaultSeoExcelTemplate } from './src/utils/seoExcelUtils.ts';
import { mergeChatMessages, mergeChatChannels } from './src/utils/chatSecurity.ts';
import { mergeAttendanceLists } from './src/utils/attendanceSyncLogic.ts';
import { sanitizeSafeExternalUrl } from './src/utils/swiftAdminOps.ts';

async function startServer() {
  const app = express();
  const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

  app.use(express.json({ limit: '50mb' }));

  // Strict anti-caching & CORS headers for all API requests to ensure multi-device freshness
  app.use('/api', (req, res, next) => {
    res.set('Access-Control-Allow-Origin', '*');
    res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization, Cache-Control, Pragma, X-Vault-Token');
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    res.set('Surrogate-Control', 'no-store');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(200);
    }
    next();
  });

  const BACKUP_DIR = path.join(process.cwd(), 'backup');
  const DATA_FILE = path.join(BACKUP_DIR, 'data-store.json');
  const LATEST_FILE = path.join(BACKUP_DIR, 'latest-data.json');

  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }

  // Active SSE client connections for instant zero-latency cross-device broadcast
  const sseClients = new Set<express.Response>();

  function broadcastLiveSync(payload: any) {
    if (sseClients.size === 0) return;
    const msg = `data: ${JSON.stringify(payload)}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(msg);
      } catch {
        sseClients.delete(client);
      }
    }
  }

  const MOCK_DEMO_CLIENT_IDS = new Set(['ren-1', 'ren-2', 'ren-3', 'ren-4', 'ren-5', 'ren-6']);
  const MOCK_DEMO_CLIENT_NAMES = new Set(['جاسم الصباح', 'عبدالعزيز العتيبي', 'سعود المنصور', 'فهد الدوسري', 'خالد ناصر الجاسم', 'م. أحمد كمال']);

  function cleanClientRenewals(list: any[]): any[] {
    if (!Array.isArray(list)) return [];
    return list.filter((r: any) => {
      if (r && r.id && MOCK_DEMO_CLIENT_IDS.has(r.id)) return false;
      const name = (r?.clientName || '').trim();
      if (MOCK_DEMO_CLIENT_NAMES.has(name)) return false;
      return true;
    });
  }

  function cleanServerTasks(list: any[], deletedTasksList: any[] = []): any[] {
    if (!Array.isArray(list)) return [];
    const deletedIds = new Set<string>(
      (Array.isArray(deletedTasksList) ? deletedTasksList : [])
        .map((d: any) => String(d?.id || '').trim())
        .filter(Boolean)
    );
    const seen = new Set<string>();
    const cleaned: any[] = [];
    for (const rawTask of list) {
      if (!rawTask || !rawTask.id) continue;
      const tid = String(rawTask.id);
      if (deletedIds.has(tid) || isDemoTaskId(tid) || seen.has(tid)) continue;
      seen.add(tid);
      cleaned.push(sanitizeTaskIntegrity(rawTask));
    }
    return cleaned;
  }

  function sanitizeTeam(list: any[]): any[] {
    if (!Array.isArray(list)) return [];
    const seenUsernames = new Set<string>();
    const sanitized: any[] = [];
    for (const m of list) {
      if (!m) continue;
      const uname = (m.username || '').toLowerCase().trim();
      const id = m.id || '';
      const code = (m.employeeCode || '').trim();
      const name = (m.name || '').trim();

      // Permanently eliminate duplicate SM-109 Mariam account
      if (id === 'user-1793097751331') continue;
      if (code === 'SM-109' && (uname === 'mariam' || name.toLowerCase().includes('mariam'))) continue;

      // Mariam canonical enforcement: must be SM-106, Web Developer
      if (uname === 'mariam' || id === 'user-mariam') {
        if (seenUsernames.has('mariam')) continue;
        seenUsernames.add('mariam');
        sanitized.push({
          ...m,
          id: 'user-mariam',
          name: 'Mariam',
          username: 'Mariam',
          employeeCode: 'SM-106',
          role: 'Web Developer',
          department: 'التطوير والتقنية'
        });
        continue;
      }

      if (uname) {
        if (seenUsernames.has(uname)) continue;
        seenUsernames.add(uname);
      }
      sanitized.push(m);
    }
    return deduplicateTeamEmployeeCodes(sanitized);
  }

  // Fast in-memory store cache invalidated on external file change or saveData()
  let cachedStore: any = null;
  let cachedDataMtimeMs = -1;
  let cachedLatestMtimeMs = -1;

  function getFileMtime(filePath: string): number {
    try {
      return fs.existsSync(filePath) ? fs.statSync(filePath).mtimeMs : -1;
    } catch {
      return -1;
    }
  }

  // Safe file reader with in-memory caching, fallback, and automatic sync
  function readCurrentData(): any {
    try {
      const dataMtime = getFileMtime(DATA_FILE);
      const latestMtime = getFileMtime(LATEST_FILE);
      if (cachedStore && dataMtime === cachedDataMtimeMs && latestMtime === cachedLatestMtimeMs) {
        return cachedStore;
      }

      let parsed: any = {};
      if (dataMtime >= 0) {
        const raw = fs.readFileSync(DATA_FILE, 'utf-8');
        parsed = JSON.parse(raw);
      } else if (latestMtime >= 0) {
        const raw = fs.readFileSync(LATEST_FILE, 'utf-8');
        parsed = JSON.parse(raw);
        fs.writeFileSync(DATA_FILE, JSON.stringify(parsed, null, 2), 'utf-8');
      }

      // Merge with LATEST_FILE if both exist to guarantee no tasks or edits are lost
      if (fs.existsSync(LATEST_FILE) && fs.existsSync(DATA_FILE)) {
        try {
          const latestRaw = fs.readFileSync(LATEST_FILE, 'utf-8');
          const latestParsed = JSON.parse(latestRaw);
          const mergedDeletedMap = new Map<string, any>();
          [...(Array.isArray(parsed.deletedTasks) ? parsed.deletedTasks : []), ...(Array.isArray(latestParsed.deletedTasks) ? latestParsed.deletedTasks : [])].forEach((dt: any) => {
            if (dt && dt.id) mergedDeletedMap.set(dt.id, dt);
          });
          parsed.deletedTasks = Array.from(mergedDeletedMap.values());
          const combinedDeletedTaskIds = new Set<string>(mergedDeletedMap.keys());

          if (Array.isArray(latestParsed.tasks) && latestParsed.tasks.length > 0) {
            parsed.tasks = mergeTasksListIntegrity(parsed.tasks || [], latestParsed.tasks, combinedDeletedTaskIds);
          }

          if (Array.isArray(latestParsed.team) && latestParsed.team.length > 0) {
            const delIds = new Set([
              ...((parsed.deletedTeamMemberIds || [])),
              ...((latestParsed.deletedTeamMemberIds || []))
            ]);
            const currentTeamMap = new Map<string, any>((parsed.team || []).map((m: any) => [m.id, m]));
            latestParsed.team.forEach((m: any) => {
              if (m && m.id && !currentTeamMap.has(m.id) && !delIds.has(m.id) && m.id !== 'user-1793097751331') {
                currentTeamMap.set(m.id, m);
              }
            });
            parsed.team = Array.from(currentTeamMap.values()).filter((m: any) => !delIds.has(m.id) && m.id !== 'user-1793097751331');
          }

          const delChatMsgIds = new Set<string>([
            ...(Array.isArray(parsed.deletedChatMessageIds) ? parsed.deletedChatMessageIds : []),
            ...(Array.isArray(latestParsed.deletedChatMessageIds) ? latestParsed.deletedChatMessageIds : [])
          ]);
          parsed.chatMessages = mergeChatMessages(
            Array.isArray(parsed.chatMessages) ? parsed.chatMessages : [],
            Array.isArray(latestParsed.chatMessages) ? latestParsed.chatMessages : [],
            { deletedIds: delChatMsgIds }
          );
          if (delChatMsgIds.size > 0) {
            parsed.deletedChatMessageIds = Array.from(delChatMsgIds);
          }

          const delChatChanIds = new Set<string>([
            ...(Array.isArray(parsed.deletedChatChannelIds) ? parsed.deletedChatChannelIds : []),
            ...(Array.isArray(latestParsed.deletedChatChannelIds) ? latestParsed.deletedChatChannelIds : [])
          ]);
          parsed.chatChannels = mergeChatChannels(
            [],
            Array.isArray(parsed.chatChannels) ? parsed.chatChannels : [],
            Array.isArray(latestParsed.chatChannels) ? latestParsed.chatChannels : [],
            delChatChanIds
          );
          if (delChatChanIds.size > 0) {
            parsed.deletedChatChannelIds = Array.from(delChatChanIds);
          }

          if (Array.isArray(latestParsed.attendanceRecords) && latestParsed.attendanceRecords.length > 0) {
            parsed.attendanceRecords = mergeAttendanceLists(
              Array.isArray(parsed.attendanceRecords) ? parsed.attendanceRecords : [],
              latestParsed.attendanceRecords
            );
          }

          if (Array.isArray(latestParsed.meetings) && latestParsed.meetings.length > 0) {
            const currentMeetMap = new Map<string, any>((parsed.meetings || []).map((m: any) => [m.id, m]));
            latestParsed.meetings.forEach((m: any) => {
              if (m && m.id) {
                currentMeetMap.set(m.id, { ...(currentMeetMap.get(m.id) || {}), ...m });
              }
            });
            parsed.meetings = Array.from(currentMeetMap.values());
          }

          const delLeadIds = new Set<string>([
            ...((parsed.deletedLeadIds || [])),
            ...((latestParsed.deletedLeadIds || []))
          ]);

          if (Array.isArray(latestParsed.leads) && latestParsed.leads.length > 0) {
            const currentLeadMap = new Map<string, any>((parsed.leads || []).map((l: any) => [l.id, l]));
            latestParsed.leads.forEach((l: any) => {
              if (l && l.id && !delLeadIds.has(l.id)) {
                currentLeadMap.set(l.id, { ...(currentLeadMap.get(l.id) || {}), ...l });
              }
            });
            parsed.leads = Array.from(currentLeadMap.values()).filter((l: any) => !delLeadIds.has(l.id));
          } else {
            parsed.leads = (parsed.leads || []).filter((l: any) => !delLeadIds.has(l.id));
          }
          parsed.deletedLeadIds = Array.from(delLeadIds);

          if (Array.isArray(latestParsed.seoTeamMemberIds) && !Array.isArray(parsed.seoTeamMemberIds)) {
            parsed.seoTeamMemberIds = latestParsed.seoTeamMemberIds;
          }
          if (latestParsed.seoExcelTemplate && !parsed.seoExcelTemplate) {
            parsed.seoExcelTemplate = latestParsed.seoExcelTemplate;
          }
          if (Array.isArray(latestParsed.seoDailyEntries) && latestParsed.seoDailyEntries.length > 0) {
            const seoMap = new Map<string, any>((parsed.seoDailyEntries || []).map((e: any) => [e.id, e]));
            latestParsed.seoDailyEntries.forEach((e: any) => {
              if (e && e.id) {
                const cur = seoMap.get(e.id);
                if (!cur || new Date(e.updatedAt || 0).getTime() >= new Date(cur.updatedAt || 0).getTime()) {
                  seoMap.set(e.id, e);
                }
              }
            });
            parsed.seoDailyEntries = Array.from(seoMap.values());
          }
        } catch {}
      }

      parsed.chatMessages = Array.isArray(parsed.chatMessages) ? parsed.chatMessages : [];
      parsed.chatChannels = Array.isArray(parsed.chatChannels) ? parsed.chatChannels : [];
      parsed.attendanceRecords = Array.isArray(parsed.attendanceRecords) ? parsed.attendanceRecords : [];
      parsed.meetings = Array.isArray(parsed.meetings) ? parsed.meetings : [];
      parsed.leads = Array.isArray(parsed.leads) ? parsed.leads : [];
      parsed.deletedLeadIds = Array.isArray(parsed.deletedLeadIds) ? parsed.deletedLeadIds : [];
      parsed.seoTeamMemberIds = Array.isArray(parsed.seoTeamMemberIds) ? parsed.seoTeamMemberIds : ['user-eman', 'user-yomna', 'user-1797259121122'];
      parsed.seoExcelTemplate = parsed.seoExcelTemplate && Array.isArray(parsed.seoExcelTemplate.columns) ? parsed.seoExcelTemplate : createDefaultSeoExcelTemplate();
      parsed.seoDailyEntries = Array.isArray(parsed.seoDailyEntries) ? parsed.seoDailyEntries : [];

      // Guarantee Amira's meeting ("gx monthly report" on 2026-11-04 at 12:00 for موقع gx, host: هدير سعيد) is present
      const hasGxReport = parsed.meetings.some((m: any) => m.id === 'meet-gx-report' || (m.title && m.title.toLowerCase().includes('gx monthly report')));
      if (!hasGxReport) {
        parsed.meetings.unshift({
          id: 'meet-gx-report',
          title: 'gx monthly report',
          meetingType: 'client',
          date: '2026-11-04',
          time: '12:00',
          startTime: '12:00',
          endTime: '12:45',
          duration: '45 دقيقة',
          locationType: 'online',
          location: 'موقع gx',
          meetingLink: 'https://meet.google.com/gx-monthly-report',
          hostId: 'user-1',
          hostName: 'هدير سعيد',
          attendees: ['user-1', 'user-amira', 'user-2', 'user-3'],
          clientAttendees: ['مسؤول موقع gx'],
          clientId: 'ren-1793022923682',
          clientName: 'موقع gx',
          companyName: 'موقع gx',
          agenda: '1. مراجعة تقرير أداء موقع gx الشهري\n2. تدقيق التقرير الشهري ونتائج الزيارات والتحويلات\n3. مراجعة خطة العمل للشهر القادم واعتمادها',
          summary: 'تقرير شهري مفصل لموقع gx واستعراض نتائج الحملات والزيارات والطلبات.',
          decisions: 'تقديم التوصيات التقنية والتسويقية لفريق gx واعتماد خطة الربع القادم.',
          notes: 'اجتماع هام لمراجعة تقرير gx الشهري ومناقشة مؤشرات الأداء.',
          status: 'قادم',
          reminderMinutes: [60, 30, 15, 0],
          alarmSoundEnabled: true,
          createdBy: 'Amira',
          creatorId: 'user-amira',
          createdAt: '2026-11-02T10:00:00Z'
        });
      }

      // Normalize Mariam and Islam canonical identity across attendance records
      parsed.attendanceRecords = parsed.attendanceRecords.map((a: any) => {
        const mid = (a.memberId || '').toLowerCase();
        if (mid === 'user-1793097751331' || mid === 'user-1793016396281' || mid === 'mariam') {
          a.memberId = 'user-mariam';
          a.employeeCode = a.employeeCode || 'SM-106';
        }
        if (mid === 'user-1793025675186' || mid === 'user-1793016178916' || mid === 'islam') {
          a.memberId = 'user-islam';
          a.employeeCode = a.employeeCode || 'SM-108';
        }
        return a;
      });

      // Normalize Islam and Mariam canonical identity & sanitize task integrity (strips base64 avatars, duplicate logs & demo tasks)
      if (Array.isArray(parsed.tasks)) {
        parsed.tasks = cleanServerTasks(
          parsed.tasks.map((t: any) => {
            if (!t) return t;
            const aid = (t.assignedToId || '').toLowerCase();
            if (aid === 'user-1793025675186' || aid === 'user-1793016178916' || aid === 'islam') {
              t.assignedToId = 'user-islam';
            }
            if (aid === 'user-1793097751331' || aid === 'user-1793016396281' || aid === 'mariam') {
              t.assignedToId = 'user-mariam';
            }

            // Roaa task "3 مقالات الكشفيه" finished after midnight - ensure permanently marked completed
            if (t.id === 'task-1793483150403' || (t.title && t.title.includes('3 مقالات الكشفيه') && t.assignedToId === 'user-roaa')) {
              t.status = 'completed';
              t.completedAt = t.completedAt || '2026-11-04';
              t.isTimerRunning = false;
              t.isTimerPaused = false;
              delete t.timerStartedAt;
              delete t.timerLastResumedAt;
              t.timerAccumulatedMs = 0;
              if ((t.totalLoggedMinutes || 0) < 60) {
                t.totalLoggedMinutes = 90;
              }
            }

            return t;
          }),
          parsed.deletedTasks || []
        );
      }

      // Only keep primary admin protected from deletion list
      if (Array.isArray(parsed.deletedTeamMemberIds)) {
        parsed.deletedTeamMemberIds = parsed.deletedTeamMemberIds.filter(
          (id: string) => id !== 'user-1'
        );
      }
      const delMemberIdsSet = new Set<string>([
        ...(parsed.deletedTeamMemberIds || []),
        'user-1793097751331' // Always keep duplicate SM-109 account deleted
      ]);

      // Normalize team members and strictly exclude deleted members
      if (Array.isArray(parsed.team)) {
        // Strip out permanently deleted member IDs and duplicate SM-109 account
        parsed.team = parsed.team.filter((m: any) => !delMemberIdsSet.has(m.id) && m.id !== 'user-1793097751331');

        const islamInTeam = parsed.team.find((m: any) => m.id === 'user-islam' || (m.username || '').toLowerCase() === 'islam');
        if (islamInTeam) {
          islamInTeam.id = 'user-islam';
          islamInTeam.username = 'Islam';
          islamInTeam.employeeCode = 'SM-108';
          islamInTeam.name = 'Islam';
          islamInTeam.role = 'Video Editor';
          // Filter out temporary duplicate entries
          parsed.team = parsed.team.filter((m: any) => m.id !== 'user-1793025675186' && m.id !== 'user-1793016178916');
        }

        let mariamInTeam = parsed.team.find((m: any) => m.id === 'user-mariam' || (m.username || '').toLowerCase() === 'mariam');
        if (mariamInTeam && !delMemberIdsSet.has(mariamInTeam.id)) {
          mariamInTeam.id = 'user-mariam';
          mariamInTeam.username = 'Mariam';
          mariamInTeam.name = 'Mariam';
          mariamInTeam.role = 'Web Developer';
          mariamInTeam.department = 'التطوير والتقنية';
          mariamInTeam.employeeCode = 'SM-106';
        }
        // Filter out duplicate IDs for Mariam and any deleted members
        parsed.team = parsed.team.filter((m: any) => !delMemberIdsSet.has(m.id) && m.id !== 'user-1793097751331' && m.id !== 'user-1793016396281');

        // Roaa isolation & normalization
        let roaaInTeam = parsed.team.find((m: any) => m.id === 'user-roaa' || (m.username || '').toLowerCase() === 'roaa_hetemy' || (m.username || '').toLowerCase() === 'roaa');
        if (!roaaInTeam) {
          roaaInTeam = {
            id: 'user-roaa',
            name: 'رواء',
            username: 'roaa_hetemy',
            role: 'Content Creator',
            department: 'صناع المحتوى',
            employeeCode: 'SM-109',
            phone: '01011223344',
            email: 'roaa@swiftmynd.com',
            joinedDate: '2026-03-01',
            status: 'active',
            avatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=150',
            password: 'Sw!ftzg2scMrcNA'
          };
          parsed.team.push(roaaInTeam);
        } else {
          roaaInTeam.id = 'user-roaa';
          roaaInTeam.name = 'رواء';
          roaaInTeam.username = 'roaa_hetemy';
          roaaInTeam.role = 'Content Creator';
          roaaInTeam.department = 'صناع المحتوى';
          roaaInTeam.employeeCode = 'SM-109';
        }
        parsed.team = sanitizeTeam(parsed.team);
      }

      if (Array.isArray(parsed.clientRenewals)) {
        parsed.clientRenewals = cleanClientRenewals(parsed.clientRenewals);
      }

      // Filter permanently deleted marketing cards and lists
      const delMarketingCards = new Set<string>(parsed.deletedMarketingCardIds || []);
      const delMarketingLists = new Set<string>(parsed.deletedMarketingListIds || []);
      if (Array.isArray(parsed.marketingBoards)) {
        parsed.marketingBoards = parsed.marketingBoards
          .filter((b: any) => !delMarketingLists.has(b.id))
          .map((b: any) => ({
            ...b,
            lists: (b.lists || [])
              .filter((l: any) => !delMarketingLists.has(l.id))
              .map((l: any) => ({
                ...l,
                cards: (l.cards || []).filter((c: any) => !delMarketingCards.has(c.id))
              }))
          }));
      }
      parsed.team = sanitizeTeam(parsed.team || []);
      cachedStore = parsed;
      cachedDataMtimeMs = getFileMtime(DATA_FILE);
      cachedLatestMtimeMs = getFileMtime(LATEST_FILE);
      return parsed;
    } catch (e) {
      console.error('[SWIFTMYND] Error reading data store:', e);
    }
    return cachedStore || {};
  }

  // Safe file writer to both data-store and latest-data (updates cache immediately; compact JSON for fast multi-device writes)
  function saveData(data: any): boolean {
    try {
      data.updatedAt = new Date().toISOString();
      if (Array.isArray(data.team)) {
        data.team = sanitizeTeam(data.team);
      }
      if (Array.isArray(data.tasks)) {
        data.tasks = cleanServerTasks(data.tasks, data.deletedTasks || []);
      }
      const serialized = JSON.stringify(data);
      fs.writeFileSync(DATA_FILE, serialized, 'utf-8');
      fs.writeFileSync(LATEST_FILE, serialized, 'utf-8');
      cachedStore = data;
      cachedDataMtimeMs = getFileMtime(DATA_FILE);
      cachedLatestMtimeMs = getFileMtime(LATEST_FILE);
      return true;
    } catch (e) {
      console.error('[SWIFTMYND] Error writing data store:', e);
      return false;
    }
  }

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', engine: 'node-express-sse', sseSupported: true, timestamp: new Date().toISOString() });
  });

  // Public Read-Only Client Shareable Status Portal (No login required; strictly allowlisted projection only)
  app.get('/api/public/client-portal/:token', (req, res) => {
    try {
      const token = String(req.params.token || '').trim();
      if (!isValidPortalShareToken(token)) {
        return res.status(404).json({ error: 'رابط متابعة العميل غير صالح أو غير مفعل' });
      }
      const data = readCurrentData();
      const payload = buildPublicClientPortalPayload({
        token,
        clientRenewals: data.clientRenewals || [],
        tasks: data.tasks || [],
        contentCalendar: data.clientContentCalendar || [],
        brandConfig: data.brandConfig || null
      });
      if (!payload) {
        return res.status(404).json({ error: 'تعذر العثور على بوابة المتابعة لهذا الرابط أو تم إيقافها' });
      }
      return res.json(payload);
    } catch (err) {
      console.error('Error in GET /api/public/client-portal/:token:', err);
      return res.status(500).json({ error: 'حدث خطأ أثناء تحميل بوابة متابعة العميل' });
    }
  });

  // Public Client Portal one-click approval or revision request on a non-draft content calendar item
  app.post('/api/public/client-portal/:token/content/:itemId/respond', (req, res) => {
    try {
      const token = String(req.params.token || '').trim();
      const itemId = String(req.params.itemId || '').trim();
      const decision = String(req.body?.decision || '').trim();
      const rawNote = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 1000) : '';

      if (!isValidPortalShareToken(token) || !itemId) {
        return res.status(404).json({ error: 'الرابط غير صالح' });
      }
      if (decision !== 'approved' && decision !== 'revision_requested') {
        return res.status(400).json({ error: 'قرار الموافقة غير صالح' });
      }
      if (decision === 'revision_requested' && !rawNote) {
        return res.status(400).json({ error: 'يرجى كتابة ملاحظة التعديل المطلوبة' });
      }

      const current = readCurrentData();
      const client = (current.clientRenewals || []).find(
        (r: any) => r && r.portalShareToken === token && r.portalEnabled !== false
      );
      if (!client) {
        return res.status(404).json({ error: 'بوابة العميل غير متاحة أو تم إيقافها' });
      }

      const calendar: any[] = Array.isArray(current.clientContentCalendar) ? current.clientContentCalendar : [];
      const idx = calendar.findIndex(
        (item: any) => item && item.id === itemId && item.clientId === client.id && item.status !== 'draft'
      );
      if (idx === -1) {
        return res.status(404).json({ error: 'لم يتم العثور على عنصر المحتوى المطلوب' });
      }

      const nowIso = new Date().toISOString();
      const todayIso = nowIso.slice(0, 10);
      const updatedItem = {
        ...calendar[idx],
        status: decision,
        workflowStage: decision === 'approved' ? 'scheduled' : 'design',
        clientNote: decision === 'revision_requested' ? rawNote : (rawNote || calendar[idx].clientNote || ''),
        clientRespondedAt: nowIso,
        updatedAt: nowIso
      };
      calendar[idx] = updatedItem;
      current.clientContentCalendar = calendar;

      // Auto-log revision request when client requests edits via portal
      if (decision === 'revision_requested') {
        const revList: any[] = Array.isArray(current.clientRevisionRequests) ? current.clientRevisionRequests : [];
        const newRev = {
          id: `rev-portal-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          clientId: client.id,
          clientName: client.clientName || client.company || 'عميل',
          month: String(updatedItem.month || updatedItem.publishDate || todayIso).slice(0, 7),
          date: todayIso,
          title: `تعديل من بوابة العميل: ${String(updatedItem.title || '').slice(0, 120)}`,
          category: updatedItem.contentType === 'reel' ? 'فيديو' : updatedItem.contentType === 'design' ? 'تصميم' : 'محتوى',
          requestedVia: 'بوابة العميل',
          status: 'pending',
          linkedCalendarItemId: updatedItem.id,
          note: rawNote,
          createdAt: nowIso,
          updatedAt: nowIso
        };
        current.clientRevisionRequests = [newRev, ...revList];
      }

      // Add notification for admin
      const notifications: any[] = Array.isArray(current.notifications) ? current.notifications : [];
      notifications.unshift({
        id: `notif-portal-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        title: decision === 'approved' ? 'موافقة عميل على محتوى ✅' : 'طلب تعديل من العميل عبر البوابة ✏️',
        message:
          decision === 'approved'
            ? `وافق العميل (${client.company || client.clientName}) على: ${updatedItem.title}`
            : `طلب العميل (${client.company || client.clientName}) تعديلاً على: ${updatedItem.title} — ${rawNote.slice(0, 120)}`,
        type: decision === 'approved' ? 'system' : 'mention',
        read: false,
        timestamp: nowIso,
        recipientUserId: 'user-1'
      });
      current.notifications = notifications.slice(0, 150);

      current.tasksUpdatedAt = nowIso;
      saveData(current);
      broadcastLiveSync({
        type: 'SOCIAL_MUTATION',
        clientId: client.id,
        itemId: updatedItem.id,
        status: updatedItem.status,
        workflowStage: updatedItem.workflowStage,
        tasksUpdatedAt: current.tasksUpdatedAt,
        updatedAt: current.updatedAt
      });
      broadcastLiveSync({
        type: 'CONTENT_CALENDAR_PORTAL_RESPONSE',
        clientId: client.id,
        itemId: updatedItem.id,
        status: updatedItem.status,
        workflowStage: updatedItem.workflowStage,
        notifications: current.notifications,
        updatedAt: current.updatedAt
      });

      return res.json({
        ok: true,
        item: {
          id: updatedItem.id,
          month: updatedItem.month,
          publishDate: updatedItem.publishDate,
          publishTime: updatedItem.publishTime,
          contentType: updatedItem.contentType,
          format: updatedItem.format,
          platform: updatedItem.platform,
          title: updatedItem.title,
          captionOrBrief: updatedItem.captionOrBrief,
          hashtags: updatedItem.hashtags,
          mediaUrl: sanitizeSafeExternalUrl(updatedItem.mediaUrl),
          publishedUrl: sanitizeSafeExternalUrl(updatedItem.publishedUrl),
          workflowStage: updatedItem.workflowStage,
          status: updatedItem.status,
          clientNote: updatedItem.clientNote,
          clientRespondedAt: updatedItem.clientRespondedAt
        }
      });
    } catch (err) {
      console.error('Error in POST /api/public/client-portal/:token/content/:itemId/respond:', err);
      return res.status(500).json({ error: 'تعذر حفظ رد العميل حالياً' });
    }
  });

  // Server-Sent Events (SSE) Live Stream for 0ms Real-Time Multi-Device Sync
  app.get('/api/live-sync', (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-store, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    if (typeof (res as any).flushHeaders === 'function') {
      (res as any).flushHeaders();
    }

    res.write('retry: 2000\n\n');
    res.write(`data: ${JSON.stringify({ type: 'CONNECTED', engine: 'node-express-sse', sseSupported: true, timestamp: new Date().toISOString() })}\n\n`);

    sseClients.add(res);

    req.on('close', () => {
      sseClients.delete(res);
    });
  });

  // Keep-alive heartbeat for SSE every 20 seconds
  setInterval(() => {
    for (const client of sseClients) {
      try {
        client.write(': ping\n\n');
      } catch {
        sseClients.delete(client);
      }
    }
  }, 20000);

  // Get full synchronized data (strip secret hashes and hide audit logs from non-privileged payloads)
  app.get('/api/data', (_req, res) => {
    try {
      const data = readCurrentData();
      const {
        financePinHash: _hiddenPinHash,
        adminAuditLogs: _hiddenAuditLogs,
        clientCredentialsVault: _hiddenCredentialsVault,
        clientRevisionConfigs: _hiddenRevisionConfigs,
        clientRevisionRequests: _hiddenRevisionRequests,
        clientContentCalendar: _hiddenContentCalendar,
        socialPackages: _hiddenSocialPackages,
        socialAdCampaigns: _hiddenSocialAdCampaigns,
        socialMonthlyMetrics: _hiddenSocialMonthlyMetrics,
        socialIdeasBank: _hiddenSocialIdeasBank,
        seoKeywords: _hiddenSeoKeywords,
        seoBacklinks: _hiddenSeoBacklinks,
        seoMonthlySummaries: _hiddenSeoMonthlySummaries,
        siteLaunchQa: _hiddenSiteLaunchQa,
        siteSslBackups: _hiddenSiteSslBackups,
        clientBrandKits: _hiddenClientBrandKits,
        shootPlans: _hiddenShootPlans,
        clientOnboardings: _hiddenClientOnboardings,
        clientCompetitors: _hiddenClientCompetitors,
        ...safeData
      } = data || {};
      return res.json({ ...safeData, engine: 'node-express-sse', sseSupported: true });
    } catch (err: any) {
      console.error('Error in GET /api/data:', err);
      return res.status(500).json({ error: 'Failed to read data' });
    }
  });

  // Get tasks, renewals, notifications, and attendance (supports ?since=<updatedAt> to avoid re-downloading MBs on unchanged polls)
  app.get('/api/tasks', (req, res) => {
    try {
      const data = readCurrentData();
      const version = data.tasksUpdatedAt || data.updatedAt || '';
      const since = typeof req.query.since === 'string' ? req.query.since.trim() : '';
      if (since && version && since === version) {
        return res.json({ unchanged: true, engine: 'node-express-sse', sseSupported: true, updatedAt: data.updatedAt, tasksUpdatedAt: version });
      }
      return res.json({
        tasks: data.tasks || [],
        deletedTasks: data.deletedTasks || [],
        notifications: data.notifications || [],
        team: data.team || [],
        clientRenewals: data.clientRenewals || [],
        leads: data.leads || [],
        deletedLeadIds: data.deletedLeadIds || [],
        attendanceRecords: data.attendanceRecords || [],
        meetings: data.meetings || [],
        engine: 'node-express-sse',
        sseSupported: true,
        updatedAt: data.updatedAt,
        tasksUpdatedAt: version
      });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to get tasks' });
    }
  });

  // Get Attendance Records specifically (supports ?since= for zero-overhead polling across Mobile & PC)
  app.get('/api/attendance', (req, res) => {
    try {
      const data = readCurrentData();
      const version = data.attendanceUpdatedAt || data.updatedAt || '';
      const since = typeof req.query.since === 'string' ? req.query.since.trim() : '';
      if (since && version && since === version) {
        return res.json({ unchanged: true, engine: 'node-express-sse', sseSupported: true, updatedAt: data.updatedAt, attendanceUpdatedAt: version });
      }
      return res.json({
        attendanceRecords: data.attendanceRecords || [],
        engine: 'node-express-sse',
        sseSupported: true,
        updatedAt: data.updatedAt,
        attendanceUpdatedAt: version
      });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to get attendance records' });
    }
  });

  // Atomic Attendance Check-In / Check-Out / Mutation (Instant cross-device 0ms broadcast)
  app.post('/api/attendance', (req, res) => {
    try {
      const { record, records } = req.body || {};
      const current = readCurrentData();
      const existingList: any[] = Array.isArray(current.attendanceRecords) ? current.attendanceRecords : [];

      const itemsToMerge = Array.isArray(records) ? records : (record ? [record] : []);
      if (itemsToMerge.length === 0) {
        return res.status(400).json({ error: 'record or records required' });
      }

      const nowIso = new Date().toISOString();
      const preparedIncoming = itemsToMerge
        .filter((rec: any) => Boolean(rec && rec.date && (rec.memberId || rec.employeeCode || rec.memberName)))
        .map((rec: any) => {
          const normalized = { ...rec };
          const mid = String(normalized.memberId || '').toLowerCase();
          if (mid === 'user-1793097751331' || mid === 'user-1793016396281' || mid === 'mariam') {
            normalized.memberId = 'user-mariam';
            normalized.employeeCode = normalized.employeeCode || 'SM-106';
          }
          if (mid === 'user-1793025675186' || mid === 'user-1793016178916' || mid === 'islam') {
            normalized.memberId = 'user-islam';
            normalized.employeeCode = normalized.employeeCode || 'SM-108';
          }
          if (!normalized.id) {
            normalized.id = 'att-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4);
          }
          normalized.updatedAt = normalized.updatedAt || nowIso;
          return normalized;
        });

      if (preparedIncoming.length === 0) {
        return res.status(400).json({ error: 'Valid attendance record(s) required' });
      }

      current.attendanceRecords = mergeAttendanceLists(existingList, preparedIncoming);
      current.attendanceUpdatedAt = nowIso;
      current.tasksUpdatedAt = nowIso;
      saveData(current);
      console.log(`[SWIFTMYND] Attendance synced across devices: ${preparedIncoming.length} record(s)`);

      broadcastLiveSync({
        type: 'ATTENDANCE_MUTATION',
        record: preparedIncoming[0],
        attendanceRecords: current.attendanceRecords,
        attendanceUpdatedAt: current.attendanceUpdatedAt,
        updatedAt: current.updatedAt
      });

      return res.json({
        success: true,
        record: preparedIncoming[0],
        attendanceRecords: current.attendanceRecords,
        attendanceUpdatedAt: current.attendanceUpdatedAt,
        updatedAt: current.updatedAt
      });
    } catch (err: any) {
      console.error('Error saving attendance:', err);
      return res.status(500).json({ error: 'Failed to save attendance' });
    }
  });

  // Atomic Attendance Delete
  app.delete('/api/attendance/:id', (req, res) => {
    try {
      const recordId = req.params.id;
      if (!recordId) return res.status(400).json({ error: 'recordId required' });

      const current = readCurrentData();
      const nowIso = new Date().toISOString();
      current.attendanceRecords = (current.attendanceRecords || []).filter((r: any) => r.id !== recordId);
      current.attendanceUpdatedAt = nowIso;
      current.tasksUpdatedAt = nowIso;
      saveData(current);

      broadcastLiveSync({
        type: 'ATTENDANCE_MUTATION',
        attendanceRecords: current.attendanceRecords,
        deletedId: recordId,
        attendanceUpdatedAt: current.attendanceUpdatedAt,
        updatedAt: current.updatedAt
      });

      return res.json({ success: true, recordId });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to delete attendance record' });
    }
  });

  // Get Client Renewals specifically
  app.get('/api/renewals', (_req, res) => {
    try {
      const data = readCurrentData();
      return res.json({
        clientRenewals: data.clientRenewals || [],
        updatedAt: data.updatedAt
      });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to get client renewals' });
    }
  });

  // Atomic Client Renewal Create or Update (Instant sync between Admin & Team members)
  app.post('/api/renewals', (req, res) => {
    try {
      const { renewal, clientRenewals: fullList } = req.body;
      const current = readCurrentData();

      if (Array.isArray(fullList)) {
        current.clientRenewals = cleanClientRenewals(fullList);
      } else if (renewal && renewal.id) {
        if (!MOCK_DEMO_CLIENT_IDS.has(renewal.id) && !MOCK_DEMO_CLIENT_NAMES.has((renewal.clientName || '').trim())) {
          const existing: any[] = cleanClientRenewals(current.clientRenewals || []);
          const idx = existing.findIndex(r => r.id === renewal.id);
          if (idx >= 0) {
            existing[idx] = { ...existing[idx], ...renewal };
          } else {
            existing.unshift(renewal);
          }
          current.clientRenewals = existing;
        }
      } else {
        return res.status(400).json({ error: 'renewal or clientRenewals array required' });
      }

      current.tasksUpdatedAt = new Date().toISOString();
      saveData(current);
      console.log(`[SWIFTMYND] Client renewal synced: ${renewal?.clientName || 'list updated'}`);

      broadcastLiveSync({
        type: 'RENEWAL_MUTATION',
        clientRenewals: current.clientRenewals,
        tasksUpdatedAt: current.tasksUpdatedAt,
        updatedAt: current.updatedAt
      });

      return res.json({
        success: true,
        clientRenewals: current.clientRenewals,
        updatedAt: current.updatedAt
      });
    } catch (err) {
      console.error('Error saving client renewal:', err);
      return res.status(500).json({ error: 'Failed to save renewal' });
    }
  });

  // Atomic Client Renewal Delete
  app.post('/api/renewals/delete', (req, res) => {
    try {
      const { renewalId, id } = req.body;
      const targetId = renewalId || id;
      if (!targetId) return res.status(400).json({ error: 'renewalId required' });

      const current = readCurrentData();
      current.clientRenewals = (current.clientRenewals || []).filter((r: any) => r.id !== targetId);
      current.tasksUpdatedAt = new Date().toISOString();
      saveData(current);

      broadcastLiveSync({
        type: 'RENEWAL_MUTATION',
        clientRenewals: current.clientRenewals,
        tasksUpdatedAt: current.tasksUpdatedAt,
        updatedAt: current.updatedAt
      });

      return res.json({ success: true, renewalId: targetId });
    } catch (err) {
      console.error('Error deleting client renewal:', err);
      return res.status(500).json({ error: 'Failed to delete renewal' });
    }
  });

  // ==================== LEADS API (Instant Multi-Device Sync for Sales & Admin) ====================
  // Get Leads
  app.get('/api/leads', (_req, res) => {
    try {
      const data = readCurrentData();
      return res.json({
        leads: data.leads || [],
        deletedLeadIds: data.deletedLeadIds || [],
        updatedAt: data.updatedAt
      });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to get leads' });
    }
  });

  // Atomic Lead Create or Update (Instant sync between Maibel, Sales, and Admin)
  app.post('/api/leads', (req, res) => {
    try {
      const { lead, leads: fullList, notifications, activity } = req.body;
      const current = readCurrentData();
      const delLeadSet = new Set<string>(current.deletedLeadIds || []);
      let list: any[] = (current.leads || []).filter((l: any) => !delLeadSet.has(l.id));

      if (Array.isArray(fullList)) {
        list = fullList.filter((l: any) => l && l.id && !delLeadSet.has(l.id));
      } else if (lead && lead.id) {
        // If creating/re-adding, remove from deleted set
        if (delLeadSet.has(lead.id)) {
          delLeadSet.delete(lead.id);
          current.deletedLeadIds = Array.from(delLeadSet);
        }
        const idx = list.findIndex((l: any) => l.id === lead.id);
        if (idx >= 0) {
          list[idx] = { ...list[idx], ...lead, updatedAt: new Date().toISOString() };
        } else {
          list.unshift({ ...lead, createdAt: lead.createdAt || new Date().toISOString().split('T')[0] });
        }
      } else {
        return res.status(400).json({ error: 'lead or leads array required' });
      }

      current.leads = list;

      // Merge notifications if provided
      if (Array.isArray(notifications) && notifications.length > 0) {
        const notifMap = new Map((current.notifications || []).map((n: any) => [n.id, n]));
        notifications.forEach((n: any) => notifMap.set(n.id, n));
        current.notifications = Array.from(notifMap.values()).slice(0, 150);
      }

      // Merge activity if provided
      if (activity && activity.id) {
        current.activities = [activity, ...(current.activities || [])].slice(0, 100);
      }

      current.tasksUpdatedAt = new Date().toISOString();
      saveData(current);
      console.log(`[SWIFTMYND] Lead synced immediately: "${lead?.name || 'list'}" (${lead?.company || ''}) across all screens`);

      broadcastLiveSync({
        type: 'LEAD_MUTATION',
        lead: lead || list[0],
        leads: current.leads,
        deletedLeadIds: current.deletedLeadIds,
        notifications: current.notifications,
        tasksUpdatedAt: current.tasksUpdatedAt,
        updatedAt: current.updatedAt
      });

      return res.json({
        success: true,
        lead: lead || list[0],
        leadsCount: current.leads.length,
        deletedLeadIds: current.deletedLeadIds,
        updatedAt: current.updatedAt
      });
    } catch (err) {
      console.error('Error saving lead:', err);
      return res.status(500).json({ error: 'Failed to save lead' });
    }
  });

  // Atomic Lead Delete
  app.post('/api/leads/delete', (req, res) => {
    try {
      const { leadId, id } = req.body;
      const targetId = leadId || id;
      if (!targetId) return res.status(400).json({ error: 'leadId required' });

      const current = readCurrentData();
      const delLeadSet = new Set<string>([
        ...((current.deletedLeadIds || [])),
        targetId
      ]);
      current.deletedLeadIds = Array.from(delLeadSet);
      current.leads = (current.leads || []).filter((l: any) => !delLeadSet.has(l.id));
      current.tasksUpdatedAt = new Date().toISOString();
      saveData(current);

      broadcastLiveSync({
        type: 'LEAD_MUTATION',
        deletedLeadId: targetId,
        deletedLeadIds: current.deletedLeadIds,
        leads: current.leads,
        tasksUpdatedAt: current.tasksUpdatedAt,
        updatedAt: current.updatedAt
      });

      return res.json({ success: true, leadId: targetId, remaining: current.leads.length, deletedLeadIds: current.deletedLeadIds });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to delete lead' });
    }
  });

  app.delete('/api/leads/:id', (req, res) => {
    try {
      const targetId = req.params.id;
      if (!targetId) return res.status(400).json({ error: 'leadId required' });

      const current = readCurrentData();
      const delLeadSet = new Set<string>([
        ...((current.deletedLeadIds || [])),
        targetId
      ]);
      current.deletedLeadIds = Array.from(delLeadSet);
      current.leads = (current.leads || []).filter((l: any) => !delLeadSet.has(l.id));
      current.tasksUpdatedAt = new Date().toISOString();
      saveData(current);

      broadcastLiveSync({
        type: 'LEAD_MUTATION',
        deletedLeadId: targetId,
        deletedLeadIds: current.deletedLeadIds,
        leads: current.leads,
        tasksUpdatedAt: current.tasksUpdatedAt,
        updatedAt: current.updatedAt
      });

      return res.json({ success: true, leadId: targetId, deletedLeadIds: current.deletedLeadIds });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to delete lead' });
    }
  });

  // ==================== MEETINGS API (Instant Multi-Device Sync across Admin & Employees) ====================
  // Get Meetings specifically
  app.get('/api/meetings', (_req, res) => {
    try {
      const data = readCurrentData();
      return res.json({
        meetings: data.meetings || [],
        updatedAt: data.updatedAt
      });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to get meetings' });
    }
  });

  // Atomic Meeting Create or Update (Instant sync between Amira, Admin, and all mentioned attendees)
  app.post('/api/meetings', (req, res) => {
    try {
      const { meeting, meetings: fullList, notifications } = req.body;
      const current = readCurrentData();
      let list: any[] = current.meetings || [];

      if (Array.isArray(fullList)) {
        list = fullList;
      } else if (meeting && meeting.id) {
        const idx = list.findIndex((m: any) => m.id === meeting.id);
        if (idx >= 0) {
          list[idx] = { ...list[idx], ...meeting, updatedAt: new Date().toISOString() };
        } else {
          list.unshift({ ...meeting, createdAt: meeting.createdAt || new Date().toISOString() });
        }
      } else {
        return res.status(400).json({ error: 'meeting or meetings array required' });
      }

      current.meetings = list;

      // Merge notifications if provided
      if (Array.isArray(notifications) && notifications.length > 0) {
        const notifMap = new Map((current.notifications || []).map((n: any) => [n.id, n]));
        notifications.forEach((n: any) => notifMap.set(n.id, n));
        current.notifications = Array.from(notifMap.values()).slice(0, 150);
      }

      current.tasksUpdatedAt = new Date().toISOString();
      saveData(current);
      console.log(`[SWIFTMYND] Meeting synced immediately: "${meeting?.title || 'list'}" across all screens`);

      broadcastLiveSync({
        type: 'MEETING_MUTATION',
        meeting: meeting || list[0],
        meetings: current.meetings,
        notifications: current.notifications,
        tasksUpdatedAt: current.tasksUpdatedAt,
        updatedAt: current.updatedAt
      });

      return res.json({
        success: true,
        meeting: meeting || list[0],
        meetingsCount: current.meetings.length,
        updatedAt: current.updatedAt
      });
    } catch (err) {
      console.error('Error saving meeting:', err);
      return res.status(500).json({ error: 'Failed to save meeting' });
    }
  });

  // Atomic Meeting Delete
  app.post('/api/meetings/delete', (req, res) => {
    try {
      const { meetingId, id } = req.body;
      const targetId = meetingId || id;
      if (!targetId) return res.status(400).json({ error: 'meetingId required' });

      const current = readCurrentData();
      current.meetings = (current.meetings || []).filter((m: any) => m.id !== targetId);
      current.tasksUpdatedAt = new Date().toISOString();
      saveData(current);

      broadcastLiveSync({
        type: 'MEETING_MUTATION',
        deletedMeetingId: targetId,
        meetings: current.meetings,
        tasksUpdatedAt: current.tasksUpdatedAt,
        updatedAt: current.updatedAt
      });

      return res.json({ success: true, meetingId: targetId, remaining: current.meetings.length });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to delete meeting' });
    }
  });

  app.delete('/api/meetings/:id', (req, res) => {
    try {
      const targetId = req.params.id;
      if (!targetId) return res.status(400).json({ error: 'meetingId required' });

      const current = readCurrentData();
      current.meetings = (current.meetings || []).filter((m: any) => m.id !== targetId);
      current.tasksUpdatedAt = new Date().toISOString();
      saveData(current);

      broadcastLiveSync({
        type: 'MEETING_MUTATION',
        deletedMeetingId: targetId,
        meetings: current.meetings,
        tasksUpdatedAt: current.tasksUpdatedAt,
        updatedAt: current.updatedAt
      });

      return res.json({ success: true, meetingId: targetId });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to delete meeting' });
    }
  });

  // Atomic Marketing Card Deletion (Instant sync and persistence across refreshes)
  app.post('/api/marketing/delete-card', (req, res) => {
    try {
      const { cardId } = req.body;
      if (!cardId) return res.status(400).json({ error: 'cardId required' });

      const current = readCurrentData();
      const deletedSet = new Set(current.deletedMarketingCardIds || []);
      deletedSet.add(cardId);
      current.deletedMarketingCardIds = Array.from(deletedSet);

      if (Array.isArray(current.marketingBoards)) {
        current.marketingBoards = current.marketingBoards.map((b: any) => ({
          ...b,
          lists: (b.lists || []).map((l: any) => ({
            ...l,
            cards: (l.cards || []).filter((c: any) => c.id !== cardId)
          }))
        }));
      }

      current.tasksUpdatedAt = new Date().toISOString();
      saveData(current);
      console.log(`[SWIFTMYND] Marketing card permanently deleted: ${cardId}`);

      broadcastLiveSync({
        type: 'MARKETING_MUTATION',
        deletedMarketingCardIds: current.deletedMarketingCardIds,
        marketingBoards: current.marketingBoards,
        tasksUpdatedAt: current.tasksUpdatedAt,
        updatedAt: current.updatedAt
      });

      return res.json({ success: true, cardId });
    } catch (err) {
      console.error('Error deleting marketing card:', err);
      return res.status(500).json({ error: 'Failed to delete marketing card' });
    }
  });

  // Atomic Marketing List Deletion
  app.post('/api/marketing/delete-list', (req, res) => {
    try {
      const { boardId, listId, cardIds } = req.body;
      if (!listId) return res.status(400).json({ error: 'listId required' });

      const current = readCurrentData();
      const deletedListSet = new Set(current.deletedMarketingListIds || []);
      deletedListSet.add(listId);
      current.deletedMarketingListIds = Array.from(deletedListSet);

      const deletedCardSet = new Set(current.deletedMarketingCardIds || []);
      if (Array.isArray(cardIds)) {
        cardIds.forEach((cid: string) => deletedCardSet.add(cid));
      }
      current.deletedMarketingCardIds = Array.from(deletedCardSet);

      if (Array.isArray(current.marketingBoards)) {
        current.marketingBoards = current.marketingBoards.map((b: any) => {
          if (boardId && b.id !== boardId) return b;
          return {
            ...b,
            lists: (b.lists || []).filter((l: any) => l.id !== listId)
          };
        });
      }

      current.tasksUpdatedAt = new Date().toISOString();
      saveData(current);
      console.log(`[SWIFTMYND] Marketing list permanently deleted: ${listId}`);

      broadcastLiveSync({
        type: 'MARKETING_MUTATION',
        deletedMarketingListIds: current.deletedMarketingListIds,
        deletedMarketingCardIds: current.deletedMarketingCardIds,
        marketingBoards: current.marketingBoards,
        tasksUpdatedAt: current.tasksUpdatedAt,
        updatedAt: current.updatedAt
      });

      return res.json({ success: true, listId });
    } catch (err) {
      console.error('Error deleting marketing list:', err);
      return res.status(500).json({ error: 'Failed to delete marketing list' });
    }
  });

  // Atomic Team Member Deletion (Instant sync and persistence across refreshes)
  app.delete('/api/team/:id', (req, res) => {
    try {
      const memberId = req.params.id;
      if (!memberId) return res.status(400).json({ error: 'memberId required' });

      // Only primary admin account cannot be deleted
      if (memberId === 'user-1' || memberId === 'user-admin') {
        return res.status(403).json({ error: 'Cannot delete primary admin account' });
      }

      const current = readCurrentData();
      const teamList: any[] = current.team || [];
      current.team = teamList.filter((m: any) => m.id !== memberId && m.employeeCode !== memberId && m.id !== 'user-1');

      const deletedSet = new Set(current.deletedTeamMemberIds || []);
      deletedSet.add(memberId);
      if (memberId === 'user-1793097751331' || memberId === 'SM-109') {
        deletedSet.add('user-1793097751331');
      }
      current.deletedTeamMemberIds = Array.from(deletedSet);

      current.tasksUpdatedAt = new Date().toISOString();
      saveData(current);
      console.log(`[SWIFTMYND] Team member permanently deleted: ${memberId}`);

      broadcastLiveSync({
        type: 'TEAM_MUTATION',
        team: current.team,
        deletedTeamMemberIds: current.deletedTeamMemberIds,
        tasksUpdatedAt: current.tasksUpdatedAt,
        updatedAt: current.updatedAt
      });

      return res.json({ success: true, memberId, remaining: current.team.length });
    } catch (err) {
      console.error('Error deleting team member:', err);
      return res.status(500).json({ error: 'Failed to delete team member' });
    }
  });

  // Atomic Task Creation or Update (Instant sync between Manager & Employee devices)
  app.post('/api/tasks', (req, res) => {
    try {
      const { task, notifications, activity } = req.body;
      if (!task || !task.id) {
        return res.status(400).json({ error: 'Task and Task ID are required' });
      }
      if (isDemoTaskId(String(task.id))) {
        return res.json({ success: true, ignoredDemoTask: true, taskId: task.id });
      }

      const current = readCurrentData();
      const existingTasks: any[] = current.tasks || [];
      const deletedSet = new Set((current.deletedTasks || []).map((t: any) => t.id));

      // Remove from deleted if re-created
      deletedSet.delete(task.id);
      current.deletedTasks = (current.deletedTasks || []).filter((t: any) => t.id !== task.id);

      // Check if task exists to update or prepend with completed protection
      const incomingTask = sanitizeTaskIntegrity({ ...task });
      if (!incomingTask.updatedAt) {
        incomingTask.updatedAt = new Date().toISOString();
      }

      let mergedTask = incomingTask;
      const existingIndex = existingTasks.findIndex(t => t.id === incomingTask.id);
      if (existingIndex >= 0) {
        const existing = sanitizeTaskIntegrity(existingTasks[existingIndex]);
        mergedTask = mergeTaskIntegrity(existing, incomingTask);
        existingTasks[existingIndex] = mergedTask;
      } else {
        existingTasks.unshift(incomingTask);
      }
      current.tasks = existingTasks.map(sanitizeTaskIntegrity);
      current.tasksUpdatedAt = new Date().toISOString();

      // Merge notifications if any
      if (Array.isArray(notifications) && notifications.length > 0) {
        const notifMap = new Map((current.notifications || []).map((n: any) => [n.id, n]));
        notifications.forEach((n: any) => notifMap.set(n.id, n));
        current.notifications = Array.from(notifMap.values()).slice(0, 150);
      }

      // Merge activity if any
      if (activity && activity.id) {
        current.activities = [activity, ...(current.activities || [])].slice(0, 100);
      }

      saveData(current);
      console.log(`[SWIFTMYND] Task synced immediately: "${mergedTask.title}" (Assigned: ${mergedTask.assignedToId})`);

      // Broadcast atomically to all connected devices in 0ms (compact single-task payload for instant mobile delivery)
      broadcastLiveSync({
        type: 'TASK_MUTATION',
        task: mergedTask,
        deletedTasks: current.deletedTasks,
        notifications: current.notifications,
        tasksUpdatedAt: current.tasksUpdatedAt,
        updatedAt: current.updatedAt
      });

      return res.json({
        success: true,
        task: mergedTask,
        tasksCount: current.tasks.length,
        tasksUpdatedAt: current.tasksUpdatedAt,
        updatedAt: current.updatedAt
      });
    } catch (err: any) {
      console.error('Error saving task:', err);
      return res.status(500).json({ error: 'Failed to save task' });
    }
  });

  // Atomic Task Delete (Instant broadcast across all manager & employee screens)
  app.post('/api/tasks/delete', (req, res) => {
    try {
      const { taskId, task } = req.body;
      if (!taskId) return res.status(400).json({ error: 'taskId required' });

      const current = readCurrentData();
      const tasks: any[] = current.tasks || [];
      const target = tasks.find((t: any) => t.id === taskId) || task || { id: taskId, title: 'مهمة محذوفة' };

      current.tasks = tasks.filter((t: any) => t.id !== taskId);
      
      const existingDeleted = (current.deletedTasks || []).filter((t: any) => t.id !== taskId);
      current.deletedTasks = [{ ...target, completedAt: target.completedAt || new Date().toISOString() }, ...existingDeleted];
      current.tasksUpdatedAt = new Date().toISOString();
      saveData(current);
      console.log(`[SWIFTMYND] Task deleted and broadcasted: "${taskId}"`);

      broadcastLiveSync({
        type: 'TASK_MUTATION',
        deletedTaskId: taskId,
        deletedTasks: current.deletedTasks,
        tasksUpdatedAt: current.tasksUpdatedAt,
        updatedAt: current.updatedAt
      });

      return res.json({ success: true, taskId, remainingTasks: current.tasks.length, tasksUpdatedAt: current.tasksUpdatedAt });
    } catch (err) {
      console.error('Error deleting task:', err);
      return res.status(500).json({ error: 'Failed to delete task' });
    }
  });

  // REST DELETE /api/tasks/:id
  app.delete('/api/tasks/:id', (req, res) => {
    try {
      const taskId = req.params.id;
      if (!taskId) return res.status(400).json({ error: 'taskId required' });

      const current = readCurrentData();
      const tasks: any[] = current.tasks || [];
      const target = tasks.find((t: any) => t.id === taskId) || { id: taskId, title: 'مهمة محذوفة' };

      current.tasks = tasks.filter((t: any) => t.id !== taskId);
      const existingDeleted = (current.deletedTasks || []).filter((t: any) => t.id !== taskId);
      current.deletedTasks = [{ ...target, completedAt: target.completedAt || new Date().toISOString() }, ...existingDeleted];
      current.tasksUpdatedAt = new Date().toISOString();
      saveData(current);

      broadcastLiveSync({
        type: 'TASK_MUTATION',
        deletedTaskId: taskId,
        deletedTasks: current.deletedTasks,
        tasksUpdatedAt: current.tasksUpdatedAt,
        updatedAt: current.updatedAt
      });

      return res.json({ success: true, taskId, tasksUpdatedAt: current.tasksUpdatedAt });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to delete task' });
    }
  });

  // Bulk Delete Tasks
  app.post('/api/tasks/delete-bulk', (req, res) => {
    try {
      const { taskIds } = req.body;
      if (!Array.isArray(taskIds) || taskIds.length === 0) {
        return res.status(400).json({ error: 'taskIds array required' });
      }

      const current = readCurrentData();
      const tasks: any[] = current.tasks || [];
      const idSet = new Set(taskIds);

      const toDelete = tasks.filter((t: any) => idSet.has(t.id));
      current.tasks = tasks.filter((t: any) => !idSet.has(t.id));
      
      const existingDeleted = (current.deletedTasks || []).filter((t: any) => !idSet.has(t.id));
      current.deletedTasks = [...toDelete, ...existingDeleted];
      current.tasksUpdatedAt = new Date().toISOString();
      saveData(current);

      broadcastLiveSync({
        type: 'TASK_MUTATION',
        deletedTaskIds: taskIds,
        deletedTasks: current.deletedTasks,
        tasksUpdatedAt: current.tasksUpdatedAt,
        updatedAt: current.updatedAt
      });

      return res.json({ success: true, deletedCount: taskIds.length, tasksUpdatedAt: current.tasksUpdatedAt });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to bulk delete tasks' });
    }
  });

  // Restore Task from Trash
  app.post('/api/tasks/restore', (req, res) => {
    try {
      const { taskId } = req.body;
      if (!taskId) return res.status(400).json({ error: 'taskId required' });

      const current = readCurrentData();
      const deletedList: any[] = current.deletedTasks || [];
      const target = deletedList.find((t: any) => t.id === taskId);

      if (target) {
        const restoredTask = { ...target, updatedAt: new Date().toISOString() };
        current.deletedTasks = deletedList.filter((t: any) => t.id !== taskId);
        current.tasks = [restoredTask, ...(current.tasks || []).filter((t: any) => t.id !== taskId)];
        current.tasksUpdatedAt = new Date().toISOString();
        saveData(current);

        broadcastLiveSync({
          type: 'TASK_MUTATION',
          task: restoredTask,
          deletedTasks: current.deletedTasks,
          tasksUpdatedAt: current.tasksUpdatedAt,
          updatedAt: current.updatedAt
        });
      }

      return res.json({ success: true, taskId, tasksUpdatedAt: current.tasksUpdatedAt });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to restore task' });
    }
  });

  // Atomic Task Comment & Mention sync
  app.post('/api/tasks/comment', (req, res) => {
    try {
      const { taskId, comment, notifications } = req.body;
      if (!taskId || !comment) return res.status(400).json({ error: 'taskId and comment required' });

      const current = readCurrentData();
      const tasks: any[] = current.tasks || [];
      const taskIndex = tasks.findIndex(t => t.id === taskId);

      if (taskIndex >= 0) {
        const target = tasks[taskIndex];
        const existingComments: any[] = Array.isArray(target.comments) ? target.comments : [];
        const hasComment = comment.id && existingComments.some((c: any) => c?.id === comment.id);
        target.comments = hasComment ? existingComments : [...existingComments, comment];
        target.updatedAt = new Date().toISOString();
        tasks[taskIndex] = target;
        current.tasks = tasks;
        current.tasksUpdatedAt = target.updatedAt;

        if (Array.isArray(notifications) && notifications.length > 0) {
          const notifMap = new Map((current.notifications || []).map((n: any) => [n.id, n]));
          notifications.forEach((n: any) => notifMap.set(n.id, n));
          current.notifications = Array.from(notifMap.values()).slice(0, 150);
        }

        saveData(current);

        broadcastLiveSync({
          type: 'TASK_MUTATION',
          taskId,
          comment,
          task: target,
          notifications: current.notifications,
          tasksUpdatedAt: current.tasksUpdatedAt,
          updatedAt: current.updatedAt
        });
      }

      return res.json({ success: true, taskId, tasksUpdatedAt: current.tasksUpdatedAt });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to add comment' });
    }
  });

  // ==================== TEAM CHAT API (Real-time Cross-Device Sync) ====================
  // Helper to compare user IDs canonical aliases
  function isSameUserId(idA?: string | null, idB?: string | null): boolean {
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
      if (list.includes(a) && list.includes(b)) return true;
    }
    return false;
  }

  const CHAT_UPLOADS_DIR = path.join(BACKUP_DIR, 'chat-uploads');
  if (!fs.existsSync(CHAT_UPLOADS_DIR)) {
    fs.mkdirSync(CHAT_UPLOADS_DIR, { recursive: true });
  }

  const MAX_DELETED_MSG_TOMBSTONES = 300;
  const MAX_DELETED_CH_TOMBSTONES = 100;

  function appendTombstones(existing: any, ids: string[], maxLen: number): string[] {
    const base: string[] = Array.isArray(existing) ? existing.filter((x): x is string => typeof x === 'string') : [];
    const set = new Set(base);
    ids.forEach(id => {
      if (id && typeof id === 'string') {
        set.delete(id);
        set.add(id);
      }
    });
    const arr = Array.from(set);
    return arr.length > maxLen ? arr.slice(arr.length - maxLen) : arr;
  }

  // Get Chat Messages and Channels (plus deletion tombstones & ?since= support for cross-device consistency)
  app.get('/api/chat', (req, res) => {
    try {
      const data = readCurrentData();
      const version = data.chatUpdatedAt || data.updatedAt || '';
      const since = typeof req.query.since === 'string' ? req.query.since.trim() : '';
      if (since && version && since === version) {
        return res.json({
          unchanged: true,
          engine: 'node-express-sse',
          sseSupported: true,
          chatUpdatedAt: version,
          updatedAt: data.updatedAt
        });
      }
      return res.json({
        engine: 'node-express-sse',
        sseSupported: true,
        messages: data.chatMessages || [],
        channels: data.chatChannels || [],
        deletedMessageIds: Array.isArray(data.deletedChatMessageIds) ? data.deletedChatMessageIds : [],
        deletedChannelIds: Array.isArray(data.deletedChatChannelIds) ? data.deletedChatChannelIds : [],
        chatUpdatedAt: version,
        updatedAt: data.updatedAt
      });
    } catch (err: any) {
      console.error('Error in GET /api/chat:', err);
      return res.status(500).json({ error: 'Failed to read chat data' });
    }
  });

  // Bulk non-destructive chat sync & recovery endpoint (restores any messages/channels still held by any device or Firestore)
  app.post('/api/chat/sync', (req, res) => {
    try {
      const { messages: incomingMsgs, channels: incomingChans } = req.body || {};
      const current = readCurrentData();

      const delMsgSet = new Set<string>(
        Array.isArray(current.deletedChatMessageIds) ? current.deletedChatMessageIds : []
      );
      const delChSet = new Set<string>(
        Array.isArray(current.deletedChatChannelIds) ? current.deletedChatChannelIds : []
      );

      const prevMsgs: any[] = Array.isArray(current.chatMessages) ? current.chatMessages : [];
      const prevChans: any[] = Array.isArray(current.chatChannels) ? current.chatChannels : [];
      const prevMsgIds = new Set(prevMsgs.map(m => m?.id).filter(Boolean));
      const prevChIds = new Set(prevChans.map(c => c?.id).filter(Boolean));

      const validIncomingMsgs = Array.isArray(incomingMsgs)
        ? incomingMsgs.filter(
            (m: any) =>
              m &&
              typeof m.id === 'string' &&
              !delMsgSet.has(m.id) &&
              (Boolean(m.text) || (Array.isArray(m.attachments) && m.attachments.length > 0))
          )
        : [];
      const validIncomingChans = Array.isArray(incomingChans)
        ? incomingChans.filter(
            (c: any) => c && typeof c.id === 'string' && c.name && !delChSet.has(c.id)
          )
        : [];

      const mergedMsgs = mergeChatMessages(prevMsgs, validIncomingMsgs, { deletedIds: delMsgSet });
      const mergedChans = mergeChatChannels([], prevChans, validIncomingChans, delChSet);

      const newlyAddedMsgs = mergedMsgs.filter(m => m?.id && !prevMsgIds.has(m.id));
      const newlyAddedChans = mergedChans.filter(c => c?.id && !prevChIds.has(c.id));

      const changed =
        newlyAddedMsgs.length > 0 ||
        newlyAddedChans.length > 0 ||
        JSON.stringify(prevMsgs) !== JSON.stringify(mergedMsgs) ||
        JSON.stringify(prevChans) !== JSON.stringify(mergedChans);

      if (changed) {
        current.chatMessages = mergedMsgs;
        current.chatChannels = mergedChans;
        current.chatUpdatedAt = new Date().toISOString();
        saveData(current);
        console.log(
          `[SWIFTMYND] Chat bulk sync merged: +${newlyAddedMsgs.length} message(s), +${newlyAddedChans.length} channel(s)`
        );
        broadcastLiveSync({
          type: 'CHAT_SYNC_BATCH',
          messages: newlyAddedMsgs.length > 0 ? newlyAddedMsgs : mergedMsgs,
          channels: newlyAddedChans.length > 0 ? newlyAddedChans : mergedChans,
          chatUpdatedAt: current.chatUpdatedAt,
          updatedAt: current.updatedAt
        });
      }

      return res.json({
        success: true,
        addedMessages: newlyAddedMsgs.length,
        addedChannels: newlyAddedChans.length,
        messages: mergedMsgs,
        channels: mergedChans,
        deletedMessageIds: Array.from(delMsgSet),
        deletedChannelIds: Array.from(delChSet),
        chatUpdatedAt: current.chatUpdatedAt || current.updatedAt
      });
    } catch (err: any) {
      console.error('Error in POST /api/chat/sync:', err);
      return res.status(500).json({ error: 'Failed to sync chat data' });
    }
  });

  const MAX_CHAT_UPLOAD_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB limit
  const CHAT_UPLOAD_TMP_DIR = path.join(CHAT_UPLOADS_DIR, '.chunks');
  if (!fs.existsSync(CHAT_UPLOAD_TMP_DIR)) {
    fs.mkdirSync(CHAT_UPLOAD_TMP_DIR, { recursive: true });
  }

  function cleanupStaleChatChunks() {
    try {
      const now = Date.now();
      const maxAgeMs = 6 * 60 * 60 * 1000;
      for (const entry of fs.readdirSync(CHAT_UPLOAD_TMP_DIR)) {
        const full = path.join(CHAT_UPLOAD_TMP_DIR, entry);
        const stat = fs.statSync(full);
        if (stat.isFile() && now - stat.mtimeMs > maxAgeMs) {
          fs.unlinkSync(full);
        }
      }
    } catch {}
  }
  cleanupStaleChatChunks();

  function buildSafeUploadFilename(origName: string): { safeName: string; safeOrigName: string } {
    const rawExt = path.extname(String(origName)).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 12);
    const safeName = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${rawExt || '.bin'}`;
    const safeOrigName = String(origName).replace(/[^\w.\-\u0600-\u06FF ]+/g, '_').slice(0, 120);
    return { safeName, safeOrigName };
  }

  // Streamed binary chunk upload endpoint (supports files up to 10 GB without base64 RAM bloat)
  app.post(
    '/api/chat/upload-chunk',
    express.raw({ type: 'application/octet-stream', limit: '32mb' }),
    (req, res) => {
      try {
        const uploadId = String(req.query.uploadId || '').trim();
        if (!/^[a-zA-Z0-9_-]{8,80}$/.test(uploadId)) {
          return res.status(400).json({ error: 'Invalid uploadId' });
        }
        const chunkIndex = Number(req.query.chunkIndex);
        const totalChunks = Number(req.query.totalChunks);
        const offset = Number(req.query.offset);
        const totalSize = Number(req.query.totalSize);
        const origName = String(req.query.fileName || 'file.bin');
        const mimeType = typeof req.query.mimeType === 'string' && req.query.mimeType.trim()
          ? req.query.mimeType.trim().slice(0, 120)
          : 'application/octet-stream';

        if (
          !Number.isInteger(chunkIndex) || chunkIndex < 0 ||
          !Number.isInteger(totalChunks) || totalChunks < 1 || totalChunks > 4000 ||
          chunkIndex >= totalChunks ||
          !Number.isFinite(offset) || offset < 0 ||
          !Number.isFinite(totalSize) || totalSize < 0
        ) {
          return res.status(400).json({ error: 'Invalid chunk metadata' });
        }

        if (totalSize > MAX_CHAT_UPLOAD_BYTES) {
          return res.status(413).json({ error: 'حجم الملف يتجاوز الحد المسموح (10 جيجابايت)' });
        }

        const chunkBuffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        if (offset + chunkBuffer.length > MAX_CHAT_UPLOAD_BYTES) {
          return res.status(413).json({ error: 'حجم الملف يتجاوز الحد المسموح (10 جيجابايت)' });
        }

        const partPath = path.join(CHAT_UPLOAD_TMP_DIR, `${uploadId}.part`);
        const isFirst = chunkIndex === 0;
        const fd = fs.openSync(partPath, isFirst ? 'w' : (fs.existsSync(partPath) ? 'r+' : 'w'));
        try {
          fs.writeSync(fd, chunkBuffer, 0, chunkBuffer.length, offset);
        } finally {
          fs.closeSync(fd);
        }

        const stat = fs.statSync(partPath);
        if (stat.size > MAX_CHAT_UPLOAD_BYTES) {
          try { fs.unlinkSync(partPath); } catch {}
          return res.status(413).json({ error: 'حجم الملف يتجاوز الحد المسموح (10 جيجابايت)' });
        }

        if (chunkIndex < totalChunks - 1) {
          return res.json({
            success: true,
            completed: false,
            chunkIndex,
            totalChunks,
            receivedBytes: stat.size
          });
        }

        const { safeName, safeOrigName } = buildSafeUploadFilename(origName);
        const targetPath = path.join(CHAT_UPLOADS_DIR, safeName);
        fs.renameSync(partPath, targetPath);
        const finalSize = fs.statSync(targetPath).size;
        const url = `/api/chat/uploads/${encodeURIComponent(safeName)}?name=${encodeURIComponent(safeOrigName)}`;

        return res.json({
          success: true,
          completed: true,
          url,
          fileName: safeName,
          sizeBytes: finalSize,
          mimeType
        });
      } catch (err: any) {
        console.error('Error in POST /api/chat/upload-chunk:', err);
        const msg = err?.code === 'ENOSPC'
          ? 'المساحة التخزينية على السيرفر غير كافية لإتمام رفع هذا الملف'
          : 'Failed to upload file chunk';
        return res.status(err?.code === 'ENOSPC' ? 507 : 500).json({ error: msg });
      }
    }
  );

  // Cleanup aborted partial chunk upload
  app.delete('/api/chat/upload-chunk/:uploadId', (req, res) => {
    try {
      const uploadId = String(req.params.uploadId || '').trim();
      if (!/^[a-zA-Z0-9_-]{8,80}$/.test(uploadId)) {
        return res.status(400).json({ error: 'Invalid uploadId' });
      }
      const partPath = path.join(CHAT_UPLOAD_TMP_DIR, `${uploadId}.part`);
      if (fs.existsSync(partPath)) {
        fs.unlinkSync(partPath);
      }
      return res.json({ success: true });
    } catch {
      return res.status(500).json({ error: 'Failed to clean up chunk upload' });
    }
  });

  // Upload a chat attachment (legacy JSON base64 endpoint for small files)
  app.post('/api/chat/upload', (req, res) => {
    try {
      const { fileName, mimeType, dataUrl } = req.body || {};
      if (!fileName || typeof dataUrl !== 'string' || !dataUrl.includes(';base64,')) {
        return res.status(400).json({ error: 'fileName and base64 dataUrl are required' });
      }
      const base64Part = dataUrl.split(';base64,')[1] || '';
      const buffer = Buffer.from(base64Part, 'base64');
      if (buffer.length > MAX_CHAT_UPLOAD_BYTES) {
        return res.status(413).json({ error: 'حجم الملف يتجاوز الحد المسموح (10 جيجابايت)' });
      }

      const { safeName, safeOrigName } = buildSafeUploadFilename(String(fileName));
      const targetPath = path.join(CHAT_UPLOADS_DIR, safeName);
      fs.writeFileSync(targetPath, buffer);
      const url = `/api/chat/uploads/${encodeURIComponent(safeName)}?name=${encodeURIComponent(safeOrigName)}`;

      return res.json({
        success: true,
        url,
        fileName: safeName,
        sizeBytes: buffer.length,
        mimeType: typeof mimeType === 'string' ? mimeType : 'application/octet-stream'
      });
    } catch (err: any) {
      console.error('Error in POST /api/chat/upload:', err);
      return res.status(500).json({ error: 'Failed to upload chat file' });
    }
  });

  // Download/serve uploaded chat attachment safely (prevents path traversal)
  app.get('/api/chat/uploads/:filename', (req, res) => {
    try {
      const safeFile = path.basename(String(req.params.filename || ''));
      if (!safeFile || safeFile === '.' || safeFile === '..') {
        return res.status(400).json({ error: 'Invalid filename' });
      }
      const fullPath = path.join(CHAT_UPLOADS_DIR, safeFile);
      if (!fs.existsSync(fullPath)) {
        return res.status(404).json({ error: 'File not found' });
      }
      const downloadName = typeof req.query.name === 'string' && req.query.name.trim()
        ? path.basename(req.query.name.trim()).replace(/["\r\n]/g, '')
        : safeFile;
      res.set('Cache-Control', 'public, max-age=86400');
      const ext = path.extname(safeFile).toLowerCase();
      const inlineExts = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.pdf', '.webm', '.ogg', '.mp3', '.m4a', '.wav', '.aac']);
      if (inlineExts.has(ext) && req.query.download !== '1') {
        res.set('Content-Disposition', `inline; filename="${encodeURIComponent(downloadName)}"`);
      } else {
        res.set('Content-Disposition', `attachment; filename="${encodeURIComponent(downloadName)}"`);
      }
      return res.sendFile(fullPath);
    } catch (err: any) {
      console.error('Error serving chat upload:', err);
      return res.status(500).json({ error: 'Failed to read file' });
    }
  });

  // Create or update a chat channel / team group / private self-chat
  app.post('/api/chat/channels', (req, res) => {
    try {
      const { channel } = req.body || {};
      if (!channel || !channel.id || !channel.name) {
        return res.status(400).json({ error: 'Valid channel with id and name is required' });
      }

      const current = readCurrentData();
      const channels: any[] = Array.isArray(current.chatChannels) ? current.chatChannels : [];
      const updated = {
        ...channel,
        updatedAt: new Date().toISOString()
      };
      const idx = channels.findIndex((c: any) => c.id === updated.id);
      if (idx >= 0) {
        channels[idx] = { ...channels[idx], ...updated };
      } else {
        channels.push(updated);
      }

      const nowIso = new Date().toISOString();
      current.chatChannels = channels;
      current.chatUpdatedAt = nowIso;
      if (Array.isArray(current.deletedChatChannelIds)) {
        current.deletedChatChannelIds = current.deletedChatChannelIds.filter((id: string) => id !== updated.id);
      }
      saveData(current);

      broadcastLiveSync({
        type: 'CHAT_CHANNEL_MUTATION',
        action: idx >= 0 ? 'update' : 'create',
        channel: idx >= 0 ? channels[idx] : updated,
        chatUpdatedAt: current.chatUpdatedAt,
        updatedAt: current.updatedAt
      });

      return res.json({ success: true, channel: idx >= 0 ? channels[idx] : updated, chatUpdatedAt: current.chatUpdatedAt });
    } catch (err: any) {
      console.error('Error in POST /api/chat/channels:', err);
      return res.status(500).json({ error: 'Failed to save chat channel' });
    }
  });

  // Delete a chat channel or group
  app.post('/api/chat/channels/delete', (req, res) => {
    try {
      const { channelId } = req.body || {};
      if (!channelId) return res.status(400).json({ error: 'channelId required' });

      const current = readCurrentData();
      const removedMsgIds = (current.chatMessages || [])
        .filter((m: any) => m.channelId === channelId && m.id)
        .map((m: any) => m.id);
      current.chatChannels = (current.chatChannels || []).filter((c: any) => c.id !== channelId);
      current.chatMessages = (current.chatMessages || []).filter((m: any) => m.channelId !== channelId);
      current.deletedChatChannelIds = appendTombstones(current.deletedChatChannelIds, [channelId], MAX_DELETED_CH_TOMBSTONES);
      if (removedMsgIds.length > 0) {
        current.deletedChatMessageIds = appendTombstones(current.deletedChatMessageIds, removedMsgIds, MAX_DELETED_MSG_TOMBSTONES);
      }
      current.chatUpdatedAt = new Date().toISOString();
      saveData(current);

      broadcastLiveSync({
        type: 'CHAT_CHANNEL_MUTATION',
        action: 'delete',
        channelId,
        removedMsgIds,
        chatUpdatedAt: current.chatUpdatedAt,
        updatedAt: current.updatedAt
      });

      return res.json({ success: true, channelId, chatUpdatedAt: current.chatUpdatedAt });
    } catch (err: any) {
      console.error('Error deleting chat channel:', err);
      return res.status(500).json({ error: 'Failed to delete chat channel' });
    }
  });

  // Send a new Chat Message with Instant Live SSE Broadcast across all devices
  app.post('/api/chat', (req, res) => {
    try {
      const { message } = req.body;
      if (!message || !message.id || (!message.text && (!message.attachments || message.attachments.length === 0))) {
        return res.status(400).json({ error: 'Valid chat message required' });
      }

      const current = readCurrentData();
      const messages: any[] = current.chatMessages || [];

      const isSelf = Boolean(
        message.isSelfChat ||
        (!message.channelId && message.senderId && message.recipientId && isSameUserId(message.senderId, message.recipientId)) ||
        (message.channelId && String(message.channelId).startsWith('self-'))
      );

      // Ensure status, updatedAt, and readBy defaults
      const nowIso = new Date().toISOString();
      message.status = isSelf ? 'read' : (message.status || 'sent');
      message.updatedAt = message.updatedAt || nowIso;
      if (!Array.isArray(message.readBy) || message.readBy.length === 0) {
        message.readBy = [message.senderId];
      }

      if (Array.isArray(current.deletedChatMessageIds)) {
        current.deletedChatMessageIds = current.deletedChatMessageIds.filter((id: string) => id !== message.id);
      }

      // Avoid duplicates and NEVER let stale/retried messages overwrite readBy or status='read'
      const existingIdx = messages.findIndex((m: any) => m.id === message.id);
      let savedMessage = message;
      if (existingIdx >= 0) {
        const mergedPair = mergeChatMessages([messages[existingIdx]], [message]);
        savedMessage = mergedPair[0] || { ...messages[existingIdx], ...message };
        if (isSelf) savedMessage.status = 'read';
        messages[existingIdx] = savedMessage;
      } else {
        messages.push(savedMessage);
      }

      current.chatMessages = messages;
      current.chatUpdatedAt = nowIso;
      saveData(current);

      console.log(`[SWIFTMYND] Chat message broadcast: "${savedMessage.senderName}" -> "${savedMessage.channelId || savedMessage.recipientId}"`);

      // Broadcast the MERGED message immediately so read receipts never regress
      broadcastLiveSync({
        type: 'CHAT_MESSAGE',
        message: savedMessage,
        chatUpdatedAt: current.chatUpdatedAt,
        updatedAt: current.updatedAt
      });

      return res.json({ success: true, message: savedMessage, chatUpdatedAt: current.chatUpdatedAt });
    } catch (err: any) {
      console.error('Error saving chat message:', err);
      return res.status(500).json({ error: 'Failed to save chat message' });
    }
  });

  // Mark chat messages as read by reader with instant SSE broadcast
  app.post('/api/chat/read', (req, res) => {
    try {
      const { readerId, targetId, channelId, messageIds } = req.body || {};
      if (!readerId || !targetId) {
        return res.status(400).json({ error: 'readerId and targetId are required' });
      }
      const explicitIds = Array.isArray(messageIds)
        ? new Set(messageIds.filter((id: any) => typeof id === 'string'))
        : null;
      const current = readCurrentData();
      const messages: any[] = current.chatMessages || [];
      const updatedIds: string[] = [];
      const readAt = new Date().toISOString();

      messages.forEach((msg: any) => {
        if (!msg || !msg.id) return;
        const matchedExplicit = explicitIds ? explicitIds.has(msg.id) : false;

        // Channel / Group message (must match the exact target channelId)
        let matchesTarget = false;
        if (channelId || (msg.channelId && msg.channelId === targetId)) {
          const targetChan = channelId || targetId;
          matchesTarget = msg.channelId === targetChan && !isSameUserId(msg.senderId, readerId);
        } else if (!msg.channelId) {
          // Direct 1-on-1 message: from target to reader
          matchesTarget =
            isSameUserId(msg.senderId, targetId) && isSameUserId(msg.recipientId, readerId);
        }

        if (!matchesTarget && !matchedExplicit) return;
        if (isSameUserId(msg.senderId, readerId)) return;

        if (!Array.isArray(msg.readBy)) {
          msg.readBy = msg.senderId ? [msg.senderId] : [];
        } else if (msg.senderId && !msg.readBy.some((u: string) => isSameUserId(u, msg.senderId))) {
          msg.readBy.unshift(msg.senderId);
        }

        const alreadyRead = msg.readBy.some((u: string) => isSameUserId(u, readerId));
        const needsStatusRepair = msg.status !== 'read';

        if (!alreadyRead || needsStatusRepair) {
          if (!alreadyRead) {
            msg.readBy.push(readerId);
            msg.readByDetails = { ...(msg.readByDetails || {}), [readerId]: readAt };
          }
          msg.status = 'read';
          msg.readAt = msg.readAt || readAt;
          msg.updatedAt = readAt;
          updatedIds.push(msg.id);
        }
      });

      if (updatedIds.length > 0) {
        current.chatMessages = messages;
        current.chatUpdatedAt = readAt;
        saveData(current);

        console.log(`[SWIFTMYND] Chat messages marked read by "${readerId}" for target "${targetId}": ${updatedIds.length} messages`);

        broadcastLiveSync({
          type: 'CHAT_MESSAGES_READ',
          readerId,
          targetId,
          messageIds: updatedIds,
          readAt,
          chatUpdatedAt: current.chatUpdatedAt,
          updatedAt: current.updatedAt
        });
      }

      return res.json({ success: true, updatedCount: updatedIds.length, updatedIds, readAt, chatUpdatedAt: current.chatUpdatedAt || current.updatedAt });
    } catch (err: any) {
      console.error('Error in /api/chat/read:', err);
      return res.status(500).json({ error: 'Failed to mark messages as read' });
    }
  });

  // Toggle reaction on a chat message
  app.post('/api/chat/reaction', (req, res) => {
    try {
      const { messageId, reactions } = req.body;
      if (!messageId) return res.status(400).json({ error: 'messageId required' });

      const current = readCurrentData();
      const messages: any[] = current.chatMessages || [];
      const msg = messages.find((m: any) => m.id === messageId);
      if (msg) {
        const nowIso = new Date().toISOString();
        msg.reactions = reactions;
        msg.updatedAt = nowIso;
        current.chatUpdatedAt = nowIso;
        saveData(current);

        broadcastLiveSync({
          type: 'CHAT_REACTION',
          messageId,
          reactions,
          chatUpdatedAt: current.chatUpdatedAt,
          updatedAt: current.updatedAt
        });
      }

      return res.json({ success: true, messageId, reactions, chatUpdatedAt: current.chatUpdatedAt || current.updatedAt });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to update reaction' });
    }
  });

  // Edit a sent chat message (sender only) with instant SSE broadcast
  app.post('/api/chat/edit', (req, res) => {
    try {
      const { messageId, text, editorId } = req.body || {};
      const cleanText = typeof text === 'string' ? text.trim() : '';
      if (!messageId || !cleanText || !editorId) {
        return res.status(400).json({ error: 'messageId, text, and editorId are required' });
      }

      const current = readCurrentData();
      const messages: any[] = Array.isArray(current.chatMessages) ? current.chatMessages : [];
      const msg = messages.find((m: any) => m.id === messageId);
      if (!msg) {
        return res.status(404).json({ error: 'Message not found' });
      }
      if (!isSameUserId(msg.senderId, editorId)) {
        return res.status(403).json({ error: 'Only the message sender can edit this message' });
      }

      const editedAt = new Date().toISOString();
      msg.text = cleanText;
      msg.isEdited = true;
      msg.editedAt = editedAt;
      msg.updatedAt = editedAt;

      current.chatMessages = messages;
      current.chatUpdatedAt = editedAt;
      saveData(current);
      console.log(`[SWIFTMYND] Chat message edited: "${messageId}" by "${editorId}"`);

      broadcastLiveSync({
        type: 'CHAT_EDIT',
        messageId,
        text: cleanText,
        isEdited: true,
        editedAt,
        chatUpdatedAt: current.chatUpdatedAt,
        updatedAt: editedAt
      });

      return res.json({ success: true, message: msg, chatUpdatedAt: current.chatUpdatedAt });
    } catch (err: any) {
      console.error('Error editing chat message:', err);
      return res.status(500).json({ error: 'Failed to edit message' });
    }
  });

  // Delete chat message
  app.post('/api/chat/delete', (req, res) => {
    try {
      const { messageId } = req.body;
      if (!messageId) return res.status(400).json({ error: 'messageId required' });

      const current = readCurrentData();
      current.chatMessages = (current.chatMessages || []).filter((m: any) => m.id !== messageId);
      current.deletedChatMessageIds = appendTombstones(current.deletedChatMessageIds, [messageId], MAX_DELETED_MSG_TOMBSTONES);
      current.chatUpdatedAt = new Date().toISOString();
      saveData(current);

      broadcastLiveSync({
        type: 'CHAT_DELETE',
        messageId,
        chatUpdatedAt: current.chatUpdatedAt,
        updatedAt: current.updatedAt
      });

      return res.json({ success: true, messageId, chatUpdatedAt: current.chatUpdatedAt });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to delete message' });
    }
  });

  // Clear chat (Admin / User)
  app.post('/api/chat/clear', (req, res) => {
    try {
      const { channelId, directPairKey } = req.body;
      const current = readCurrentData();
      const prevMessages: any[] = Array.isArray(current.chatMessages) ? current.chatMessages : [];

      if (channelId) {
        current.chatMessages = prevMessages.filter((m: any) => m.channelId !== channelId);
      } else if (directPairKey) {
        const [id1, id2] = String(directPairKey).split('__');
        current.chatMessages = prevMessages.filter((m: any) => {
          if (m.channelId) return true;
          return !(
            (isSameUserId(m.senderId, id1) && isSameUserId(m.recipientId, id2)) ||
            (isSameUserId(m.senderId, id2) && isSameUserId(m.recipientId, id1))
          );
        });
      } else {
        // Keep personal self-chats intact even on global clear
        current.chatMessages = prevMessages.filter((m: any) =>
          Boolean(m.isSelfChat || (m.channelId && String(m.channelId).startsWith('self-')) || (!m.channelId && isSameUserId(m.senderId, m.recipientId)))
        );
      }

      const keptIds = new Set(current.chatMessages.map((m: any) => m.id));
      const removedIds = prevMessages.filter((m: any) => m.id && !keptIds.has(m.id)).map((m: any) => m.id);
      if (removedIds.length > 0) {
        current.deletedChatMessageIds = appendTombstones(current.deletedChatMessageIds, removedIds, MAX_DELETED_MSG_TOMBSTONES);
      }

      current.chatUpdatedAt = new Date().toISOString();
      saveData(current);

      broadcastLiveSync({
        type: 'CHAT_CLEAR',
        channelId,
        directPairKey,
        removedIds,
        chatUpdatedAt: current.chatUpdatedAt,
        updatedAt: current.updatedAt
      });

      return res.json({ success: true, removedCount: removedIds.length, chatUpdatedAt: current.chatUpdatedAt });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to clear chat' });
    }
  });

  // Self-Service Profile Update endpoint for all authenticated users (Employees and Admin)
  app.post('/api/profile', (req, res) => {
    try {
      const { memberId, username, updates } = req.body;
      if (!updates || typeof updates !== 'object') {
        return res.status(400).json({ error: 'Updates object required' });
      }

      const current = readCurrentData();
      const teamList: any[] = current.team || [];
      const targetIndex = teamList.findIndex(
        (m: any) =>
          (memberId && (m.id === memberId || (m.id === 'user-islam' && (memberId === 'user-1793025675186' || memberId === 'user-1793016178916')))) ||
          (username && (m.username || '').toLowerCase() === (username || '').toLowerCase())
      );

      if (targetIndex >= 0) {
        const existing = teamList[targetIndex];
        const updatedMember = { ...existing, ...updates };
        teamList[targetIndex] = updatedMember;
        current.team = teamList;

        // Never copy heavy base64 avatar images into every task; UI resolves avatars live from team[]
        if (updates.avatar && !String(updates.avatar).startsWith('data:')) {
          const tasksList: any[] = current.tasks || [];
          current.tasks = tasksList.map((t: any) => {
            if (
              t.assignedToId === existing.id ||
              (existing.id === 'user-islam' && (t.assignedToId === 'user-islam' || t.assignedToId === 'Islam'))
            ) {
              return { ...t, assigneeAvatar: updates.avatar };
            }
            return t;
          });
        }

        current.tasksUpdatedAt = new Date().toISOString();
        saveData(current);
        console.log(`[SWIFTMYND] Profile updated permanently for: ${updatedMember.name} (${updatedMember.id})`);

        broadcastLiveSync({
          type: 'TEAM_MUTATION',
          team: current.team,
          tasks: current.tasks,
          tasksUpdatedAt: current.tasksUpdatedAt,
          updatedAt: current.updatedAt
        });

        return res.json({ success: true, member: updatedMember, updatedAt: current.updatedAt });
      }

      return res.status(404).json({ error: 'Team member not found' });
    } catch (err) {
      console.error('Error updating profile:', err);
      return res.status(500).json({ error: 'Failed to update profile' });
    }
  });

  // ==================== SEO TEAM DAILY EXCEL REPORT API ====================
  app.get('/api/seo-reports', (_req, res) => {
    try {
      const data = readCurrentData();
      return res.json({
        seoTeamMemberIds: data.seoTeamMemberIds || ['user-eman', 'user-yomna', 'user-1797259121122'],
        seoExcelTemplate: data.seoExcelTemplate || createDefaultSeoExcelTemplate(),
        seoDailyEntries: data.seoDailyEntries || [],
        updatedAt: data.updatedAt
      });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to load SEO daily reports' });
    }
  });

  app.post('/api/seo-reports', (req, res) => {
    try {
      const { seoTeamMemberIds, seoExcelTemplate, entry, seoDailyEntries, deleteEntryId } = req.body || {};
      const current = readCurrentData();

      if (Array.isArray(seoTeamMemberIds)) {
        current.seoTeamMemberIds = Array.from(new Set(seoTeamMemberIds.filter(Boolean)));
      }
      if (seoExcelTemplate && typeof seoExcelTemplate === 'object' && Array.isArray(seoExcelTemplate.columns)) {
        current.seoExcelTemplate = seoExcelTemplate;
      }

      let entries: any[] = Array.isArray(current.seoDailyEntries) ? current.seoDailyEntries : [];
      if (deleteEntryId) {
        entries = entries.filter((e: any) => e.id !== deleteEntryId);
      }
      if (Array.isArray(seoDailyEntries)) {
        const map = new Map<string, any>(entries.map((e: any) => [e.id, e]));
        seoDailyEntries.forEach((e: any) => {
          if (e && e.id) map.set(e.id, e);
        });
        entries = Array.from(map.values());
      }
      if (entry && entry.id) {
        const idx = entries.findIndex((e: any) => e.id === entry.id);
        const stamped = { ...entry, updatedAt: entry.updatedAt || new Date().toISOString() };
        if (idx >= 0) {
          entries[idx] = { ...entries[idx], ...stamped };
        } else {
          entries.unshift(stamped);
        }
      }
      current.seoDailyEntries = entries;

      current.tasksUpdatedAt = new Date().toISOString();
      saveData(current);
      broadcastLiveSync({
        type: 'SEO_REPORT_MUTATION',
        seoTeamMemberIds: current.seoTeamMemberIds,
        seoExcelTemplate: current.seoExcelTemplate,
        seoDailyEntries: current.seoDailyEntries,
        tasksUpdatedAt: current.tasksUpdatedAt,
        updatedAt: current.updatedAt
      });

      return res.json({
        success: true,
        seoTeamMemberIds: current.seoTeamMemberIds,
        seoExcelTemplate: current.seoExcelTemplate,
        seoDailyEntries: current.seoDailyEntries,
        updatedAt: current.updatedAt
      });
    } catch (err) {
      console.error('Error saving SEO daily report:', err);
      return res.status(500).json({ error: 'Failed to save SEO daily report' });
    }
  });

  const isStrictAdminActor = (teamList: any[], actorId?: string): boolean => {
    if (!actorId || typeof actorId !== 'string') return false;
    if (actorId === 'user-1' || actorId === 'user-admin') return true;
    const found = (teamList || []).find((m: any) => m && m.id === actorId);
    return Boolean(found && found.accessLevel === 'admin');
  };

  // Explicit strict admin check requiring actorId (used on PIN & Audit Log routes)
  const isExplicitStrictAdminActor = (teamList: any[], actorId?: string): boolean => {
    if (!actorId || typeof actorId !== 'string') return false;
    if (actorId === 'user-1' || actorId === 'user-admin') return true;
    const found = (teamList || []).find((m: any) => m && m.id === actorId);
    return Boolean(found && found.accessLevel === 'admin');
  };

  const hashFinancePin = (pin: string): string => {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(pin, salt, 32).toString('hex');
    return `${salt}:${derived}`;
  };

  const safeCompareStrings = (a: string, b: string): boolean => {
    const bufA = Buffer.from(String(a), 'utf8');
    const bufB = Buffer.from(String(b), 'utf8');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  };

  const verifyFinancePinValue = (pinInput: unknown, current: any): { valid: boolean; usingDefaultPin: boolean } => {
    const pin = typeof pinInput === 'string' ? pinInput.trim() : '';
    if (!pin) return { valid: false, usingDefaultPin: !current?.financePinHash };
    const storedHash = typeof current?.financePinHash === 'string' ? current.financePinHash : '';
    if (storedHash && storedHash.includes(':')) {
      const [salt, keyHex] = storedHash.split(':');
      if (!salt || !keyHex) return { valid: false, usingDefaultPin: false };
      const derived = crypto.scryptSync(pin, salt, 32);
      const expected = Buffer.from(keyHex, 'hex');
      if (derived.length !== expected.length) return { valid: false, usingDefaultPin: false };
      return { valid: crypto.timingSafeEqual(derived, expected), usingDefaultPin: false };
    }
    const fallbackPin = String(current?.brandConfig?.adminPin || '8899').trim();
    return { valid: safeCompareStrings(pin, fallbackPin), usingDefaultPin: true };
  };

  const ALLOWED_AUDIT_CATEGORIES = new Set([
    'finance',
    'salary',
    'installment',
    'task_date',
    'expense',
    'commission',
    'pin',
    'credentials',
    'revisions',
    'content_calendar'
  ]);

  // Short-lived in-memory Admin Vault Session Tokens (4h TTL, cleared on server restart or lock)
  const vaultSessions = new Map<string, { actorId: string; expiresAt: number }>();
  const VAULT_SESSION_TTL_MS = 4 * 60 * 60 * 1000;

  const issueVaultSessionToken = (actorId: string): string => {
    const now = Date.now();
    for (const [k, v] of vaultSessions.entries()) {
      if (v.expiresAt <= now) vaultSessions.delete(k);
    }
    const token = crypto.randomBytes(24).toString('hex');
    vaultSessions.set(token, { actorId, expiresAt: now + VAULT_SESSION_TTL_MS });
    return token;
  };

  const hasValidVaultToken = (req: express.Request, actorId: string): boolean => {
    const rawHeader = req.headers['x-vault-token'];
    const token = typeof rawHeader === 'string' ? rawHeader.trim() : '';
    if (!token) return false;
    const session = vaultSessions.get(token);
    if (!session) return false;
    if (session.expiresAt <= Date.now()) {
      vaultSessions.delete(token);
      return false;
    }
    return session.actorId === actorId;
  };

  const getVaultCipherKey = (): Buffer | null => {
    const raw = process.env.CREDENTIALS_VAULT_KEY || '';
    if (!raw.trim()) return null;
    return crypto.createHash('sha256').update(raw.trim(), 'utf8').digest();
  };

  const encryptVaultSecret = (plain: string): string => {
    const key = getVaultCipherKey();
    if (!key) return plain;
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `enc:v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
  };

  const decryptVaultSecret = (stored: string): string => {
    if (!stored || !stored.startsWith('enc:v1:')) return stored || '';
    const key = getVaultCipherKey();
    if (!key) return '';
    try {
      const parts = stored.split(':');
      if (parts.length !== 5) return '';
      const iv = Buffer.from(parts[2], 'hex');
      const tag = Buffer.from(parts[3], 'hex');
      const ct = Buffer.from(parts[4], 'hex');
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
    } catch {
      return '';
    }
  };

  const appendAdminAuditLog = (
    current: any,
    entry: {
      actorId: string;
      actorName: string;
      category: string;
      action: string;
      targetName: string;
      beforeValue?: string;
      afterValue?: string;
      summary?: string;
    }
  ) => {
    const list: any[] = Array.isArray(current.adminAuditLogs) ? current.adminAuditLogs : [];
    const safeCat = ALLOWED_AUDIT_CATEGORIES.has(entry.category) ? entry.category : 'finance';
    const newEntry = {
      id: `audit-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      timestamp: new Date().toISOString(),
      actorId: String(entry.actorId).slice(0, 100),
      actorName: String(entry.actorName || 'المدير العام').slice(0, 120),
      category: safeCat,
      action: String(entry.action || '').slice(0, 200),
      targetName: String(entry.targetName || '').slice(0, 200),
      ...(entry.beforeValue !== undefined ? { beforeValue: String(entry.beforeValue).slice(0, 300) } : {}),
      ...(entry.afterValue !== undefined ? { afterValue: String(entry.afterValue).slice(0, 300) } : {}),
      ...(entry.summary !== undefined ? { summary: String(entry.summary).slice(0, 400) } : {})
    };
    current.adminAuditLogs = [newEntry, ...list].slice(0, 500);
    return newEntry;
  };

  // Verify Finance Vault PIN (strict Admin only)
  app.post('/api/finance/pin/verify', (req, res) => {
    try {
      const { actorId, pin } = req.body || {};
      const current = readCurrentData();
      if (!isExplicitStrictAdminActor(current.team, actorId)) {
        return res.status(403).json({ error: 'Admin access required' });
      }
      const { valid, usingDefaultPin } = verifyFinancePinValue(pin, current);
      if (!valid) {
        return res.status(401).json({ ok: false, error: 'الرمز السري غير صحيح' });
      }
      const vaultToken = issueVaultSessionToken(String(actorId));
      return res.json({ ok: true, usingDefaultPin, vaultToken });
    } catch (err) {
      console.error('Error verifying finance PIN:', err);
      return res.status(500).json({ error: 'Failed to verify PIN' });
    }
  });

  // Lock/revoke Admin Vault Session Token
  app.post('/api/finance/pin/lock', (req, res) => {
    const rawHeader = req.headers['x-vault-token'];
    const token = typeof rawHeader === 'string' ? rawHeader.trim() : '';
    if (token) vaultSessions.delete(token);
    return res.json({ ok: true });
  });

  // Update Finance Vault PIN (strict Admin only, stored as scrypt hash)
  app.post('/api/finance/pin/update', (req, res) => {
    try {
      const { actorId, actorName, currentPin, newPin } = req.body || {};
      const current = readCurrentData();
      if (!isExplicitStrictAdminActor(current.team, actorId)) {
        return res.status(403).json({ error: 'Admin access required' });
      }
      const { valid } = verifyFinancePinValue(currentPin, current);
      if (!valid) {
        return res.status(401).json({ ok: false, error: 'الرمز السري الحالي غير صحيح' });
      }
      const cleanNew = typeof newPin === 'string' ? newPin.trim() : '';
      if (cleanNew.length < 4 || cleanNew.length > 12) {
        return res.status(400).json({ ok: false, error: 'الرمز الجديد يجب أن يكون بين 4 و 12 خانة' });
      }
      current.financePinHash = hashFinancePin(cleanNew);
      const actorMember = (current.team || []).find((m: any) => m && m.id === actorId);
      const logEntry = appendAdminAuditLog(current, {
        actorId,
        actorName: actorName || actorMember?.name || 'المدير العام',
        category: 'pin',
        action: 'تغيير الرقم السري للخزنة المالية',
        targetName: 'قفل المالية والمرتبات',
        summary: 'تم تحديث رمز الحماية الإضافي بنجاح وتشفيره على الخادم'
      });
      saveData(current);
      broadcastLiveSync({
        type: 'AUDIT_LOG_MUTATION',
        entry: logEntry,
        adminAuditLogs: current.adminAuditLogs,
        updatedAt: current.updatedAt
      });
      return res.json({ ok: true });
    } catch (err) {
      console.error('Error updating finance PIN:', err);
      return res.status(500).json({ error: 'Failed to update PIN' });
    }
  });

  // Fetch Admin Audit Log (strict Admin only)
  app.get('/api/audit-logs', (req, res) => {
    try {
      const actorId = typeof req.query.actorId === 'string' ? req.query.actorId.trim() : '';
      const current = readCurrentData();
      if (!isExplicitStrictAdminActor(current.team, actorId)) {
        return res.status(403).json({ error: 'Admin access required' });
      }
      return res.json({
        logs: Array.isArray(current.adminAuditLogs) ? current.adminAuditLogs : []
      });
    } catch (err) {
      console.error('Error fetching audit logs:', err);
      return res.status(500).json({ error: 'Failed to fetch audit logs' });
    }
  });

  // Append Admin Audit Log entry (strict Admin only)
  app.post('/api/audit-logs', (req, res) => {
    try {
      const { actorId, actorName, entry } = req.body || {};
      const current = readCurrentData();
      if (!isExplicitStrictAdminActor(current.team, actorId)) {
        return res.status(403).json({ error: 'Admin access required' });
      }
      if (!entry || typeof entry !== 'object') {
        return res.status(400).json({ error: 'entry is required' });
      }
      const actorMember = (current.team || []).find((m: any) => m && m.id === actorId);
      const created = appendAdminAuditLog(current, {
        actorId,
        actorName: actorName || actorMember?.name || 'المدير العام',
        category: String(entry.category || 'finance'),
        action: String(entry.action || 'تعديل إداري'),
        targetName: String(entry.targetName || '-'),
        beforeValue: entry.beforeValue,
        afterValue: entry.afterValue,
        summary: entry.summary
      });
      saveData(current);
      broadcastLiveSync({
        type: 'AUDIT_LOG_MUTATION',
        entry: created,
        adminAuditLogs: current.adminAuditLogs,
        updatedAt: current.updatedAt
      });
      return res.json({ success: true, entry: created });
    } catch (err) {
      console.error('Error saving audit log:', err);
      return res.status(500).json({ error: 'Failed to save audit log' });
    }
  });

  // ==================== ADMIN-ONLY: CLIENT CREDENTIALS VAULT ====================
  app.get('/api/admin/credentials', (req, res) => {
    try {
      const actorId = typeof req.query.actorId === 'string' ? req.query.actorId.trim() : '';
      const current = readCurrentData();
      if (!isExplicitStrictAdminActor(current.team, actorId)) {
        return res.status(403).json({ error: 'صلاحية الأدمن مطلوبة' });
      }
      if (!hasValidVaultToken(req, actorId)) {
        return res.status(401).json({ error: 'يرجى فتح الخزنة بالرقم السري أولاً', requiresPin: true });
      }
      const list: any[] = Array.isArray(current.clientCredentialsVault) ? current.clientCredentialsVault : [];
      return res.json({
        entries: list.map(item => ({
          id: item.id,
          clientId: item.clientId,
          clientName: item.clientName,
          category: item.category,
          platform: item.platform,
          loginUrl: sanitizeSafeExternalUrl(item.loginUrl),
          usernameOrEmail: item.usernameOrEmail,
          password: decryptVaultSecret(String(item.password || '')),
          twoFactorNote: item.twoFactorNote || '',
          notes: item.notes || '',
          updatedAt: item.updatedAt,
          updatedByName: item.updatedByName || ''
        })),
        encryptedAtRest: Boolean(getVaultCipherKey())
      });
    } catch (err) {
      console.error('Error reading credentials vault:', err);
      return res.status(500).json({ error: 'تعذر تحميل خزنة الحسابات' });
    }
  });

  app.post('/api/admin/credentials', (req, res) => {
    try {
      const { actorId, actorName, action, entry, id } = req.body || {};
      const current = readCurrentData();
      if (!isExplicitStrictAdminActor(current.team, actorId)) {
        return res.status(403).json({ error: 'صلاحية الأدمن مطلوبة' });
      }
      if (!hasValidVaultToken(req, actorId)) {
        return res.status(401).json({ error: 'يرجى فتح الخزنة بالرقم السري أولاً', requiresPin: true });
      }

      const list: any[] = Array.isArray(current.clientCredentialsVault) ? current.clientCredentialsVault : [];
      const actorMember = (current.team || []).find((m: any) => m && m.id === actorId);
      const safeActorName = String(actorName || actorMember?.name || 'المدير العام').slice(0, 120);
      const nowIso = new Date().toISOString();

      if (action === 'delete') {
        const targetId = String(id || '').trim();
        const removed = list.find(i => i && i.id === targetId);
        current.clientCredentialsVault = list.filter(i => i && i.id !== targetId);
        if (removed) {
          appendAdminAuditLog(current, {
            actorId,
            actorName: safeActorName,
            category: 'credentials',
            action: 'حذف بيانات دخول عميل من الخزنة',
            targetName: `${removed.clientName} - ${removed.platform}`
          });
        }
        saveData(current);
        return res.json({ ok: true });
      }

      if (!entry || typeof entry !== 'object' || !entry.clientId || !entry.platform || !entry.usernameOrEmail) {
        return res.status(400).json({ error: 'بيانات الحساب الأساسية مطلوبة (العميل، المنصة، اسم المستخدم)' });
      }

      const safeId = String(entry.id || `cred-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`).slice(0, 80);
      const existingIdx = list.findIndex(i => i && i.id === safeId);
      const savedEntry = {
        id: safeId,
        clientId: String(entry.clientId).slice(0, 100),
        clientName: String(entry.clientName || '-').slice(0, 140),
        category: ['social', 'website', 'ads', 'tools', 'other'].includes(entry.category) ? entry.category : 'social',
        platform: String(entry.platform).slice(0, 100),
        loginUrl: sanitizeSafeExternalUrl(entry.loginUrl) || '',
        usernameOrEmail: String(entry.usernameOrEmail).slice(0, 200),
        password: encryptVaultSecret(String(entry.password || '')),
        twoFactorNote: String(entry.twoFactorNote || '').slice(0, 300),
        notes: String(entry.notes || '').slice(0, 600),
        updatedAt: nowIso,
        updatedByName: safeActorName
      };

      if (existingIdx >= 0) {
        list[existingIdx] = savedEntry;
      } else {
        list.unshift(savedEntry);
      }
      current.clientCredentialsVault = list;

      appendAdminAuditLog(current, {
        actorId,
        actorName: safeActorName,
        category: 'credentials',
        action: existingIdx >= 0 ? 'تحديث بيانات دخول عميل بالخزنة' : 'إضافة بيانات دخول عميل بالخزنة',
        targetName: `${savedEntry.clientName} - ${savedEntry.platform}`,
        summary: `فئة: ${savedEntry.category} (تم إخفاء كلمة المرور من السجل)`
      });

      saveData(current);
      return res.json({
        ok: true,
        entry: {
          ...savedEntry,
          password: String(entry.password || '')
        }
      });
    } catch (err) {
      console.error('Error mutating credentials vault:', err);
      return res.status(500).json({ error: 'تعذر حفظ بيانات الحساب' });
    }
  });

  // ==================== ADMIN-ONLY: CLIENT REVISIONS TRACKER ====================
  app.get('/api/admin/revisions', (req, res) => {
    try {
      const actorId = typeof req.query.actorId === 'string' ? req.query.actorId.trim() : '';
      const current = readCurrentData();
      if (!isExplicitStrictAdminActor(current.team, actorId)) {
        return res.status(403).json({ error: 'صلاحية الأدمن مطلوبة' });
      }
      return res.json({
        configs: Array.isArray(current.clientRevisionConfigs) ? current.clientRevisionConfigs : [],
        requests: Array.isArray(current.clientRevisionRequests) ? current.clientRevisionRequests : []
      });
    } catch (err) {
      console.error('Error reading revisions:', err);
      return res.status(500).json({ error: 'تعذر تحميل عداد التعديلات' });
    }
  });

  app.post('/api/admin/revisions', (req, res) => {
    try {
      const { actorId, action, config, request: revReq, id, status } = req.body || {};
      const current = readCurrentData();
      if (!isExplicitStrictAdminActor(current.team, actorId)) {
        return res.status(403).json({ error: 'صلاحية الأدمن مطلوبة' });
      }
      const nowIso = new Date().toISOString();
      const configs: any[] = Array.isArray(current.clientRevisionConfigs) ? current.clientRevisionConfigs : [];
      const requests: any[] = Array.isArray(current.clientRevisionRequests) ? current.clientRevisionRequests : [];

      if (action === 'save_config') {
        if (!config || !config.clientId) return res.status(400).json({ error: 'clientId مطلوب' });
        const cleanConfig = {
          clientId: String(config.clientId).slice(0, 100),
          clientName: String(config.clientName || '-').slice(0, 140),
          monthlyLimit: Math.max(0, Math.min(200, Math.floor(Number(config.monthlyLimit ?? 3)))),
          extraRevisionFee: Math.max(0, Number(config.extraRevisionFee ?? 0) || 0),
          currency: String(config.currency || 'ج.م').slice(0, 12),
          updatedAt: nowIso
        };
        const idx = configs.findIndex(c => c && c.clientId === cleanConfig.clientId);
        if (idx >= 0) configs[idx] = cleanConfig;
        else configs.push(cleanConfig);
        current.clientRevisionConfigs = configs;
        saveData(current);
        return res.json({ ok: true, config: cleanConfig, configs, requests });
      }

      if (action === 'delete_request') {
        current.clientRevisionRequests = requests.filter(r => r && r.id !== String(id || ''));
        saveData(current);
        return res.json({ ok: true, configs, requests: current.clientRevisionRequests });
      }

      if (action === 'update_status') {
        const allowedStatuses = new Set(['pending', 'in_progress', 'done', 'billed', 'waived']);
        if (!allowedStatuses.has(String(status))) {
          return res.status(400).json({ error: 'حالة غير صالحة' });
        }
        const idx = requests.findIndex(r => r && r.id === String(id || ''));
        if (idx === -1) return res.status(404).json({ error: 'الطلب غير موجود' });
        requests[idx] = { ...requests[idx], status: String(status), updatedAt: nowIso };
        current.clientRevisionRequests = requests;
        saveData(current);
        return res.json({ ok: true, configs, requests });
      }

      if (action === 'upsert_request') {
        if (!revReq || !revReq.clientId || !revReq.title) {
          return res.status(400).json({ error: 'العميل وعنوان التعديل مطلوبان' });
        }
        const safeId = String(revReq.id || `rev-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`).slice(0, 80);
        const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(String(revReq.date || '')) ? String(revReq.date) : nowIso.slice(0, 10);
        const cleanReq = {
          id: safeId,
          clientId: String(revReq.clientId).slice(0, 100),
          clientName: String(revReq.clientName || '-').slice(0, 140),
          month: String(revReq.month || dateStr).slice(0, 7),
          date: dateStr,
          title: String(revReq.title).slice(0, 200),
          category: ['تصميم', 'محتوى', 'فيديو', 'موقع', 'إعلان', 'أخرى'].includes(revReq.category) ? revReq.category : 'تصميم',
          requestedVia: ['واتساب', 'بوابة العميل', 'مكالمة', 'إيميل'].includes(revReq.requestedVia) ? revReq.requestedVia : 'واتساب',
          status: ['pending', 'in_progress', 'done', 'billed', 'waived'].includes(revReq.status) ? revReq.status : 'pending',
          extraFeeAmount: revReq.extraFeeAmount !== undefined ? Math.max(0, Number(revReq.extraFeeAmount) || 0) : undefined,
          currency: String(revReq.currency || 'ج.م').slice(0, 12),
          note: String(revReq.note || '').slice(0, 800),
          createdAt: revReq.createdAt || nowIso,
          updatedAt: nowIso
        };
        const idx = requests.findIndex(r => r && r.id === safeId);
        if (idx >= 0) requests[idx] = cleanReq;
        else requests.unshift(cleanReq);
        current.clientRevisionRequests = requests;
        saveData(current);
        return res.json({ ok: true, request: cleanReq, configs, requests });
      }

      return res.status(400).json({ error: 'إجراء غير معروف' });
    } catch (err) {
      console.error('Error mutating revisions:', err);
      return res.status(500).json({ error: 'تعذر تحديث عداد التعديلات' });
    }
  });

  // ==================== ADMIN-ONLY: CONTENT CALENDAR MANAGEMENT ====================
  app.get('/api/admin/content-calendar', (req, res) => {
    try {
      const actorId = typeof req.query.actorId === 'string' ? req.query.actorId.trim() : '';
      const current = readCurrentData();
      if (!isExplicitStrictAdminActor(current.team, actorId)) {
        return res.status(403).json({ error: 'صلاحية الأدمن مطلوبة' });
      }
      return res.json({
        items: Array.isArray(current.clientContentCalendar) ? current.clientContentCalendar : []
      });
    } catch (err) {
      console.error('Error reading content calendar:', err);
      return res.status(500).json({ error: 'تعذر تحميل تقويم المحتوى' });
    }
  });

  app.post('/api/admin/content-calendar', (req, res) => {
    try {
      const { actorId, action, item, id } = req.body || {};
      const current = readCurrentData();
      if (!isExplicitStrictAdminActor(current.team, actorId)) {
        return res.status(403).json({ error: 'صلاحية الأدمن مطلوبة' });
      }
      const list: any[] = Array.isArray(current.clientContentCalendar) ? current.clientContentCalendar : [];
      const nowIso = new Date().toISOString();

      if (action === 'delete') {
        current.clientContentCalendar = list.filter(i => i && i.id !== String(id || ''));
        saveData(current);
        return res.json({ ok: true, items: current.clientContentCalendar });
      }

      if (!item || !item.clientId || !item.title) {
        return res.status(400).json({ error: 'العميل وعنوان المحتوى مطلوبان' });
      }

      const safeId = String(item.id || `cal-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`).slice(0, 80);
      const publishDate = /^\d{4}-\d{2}-\d{2}$/.test(String(item.publishDate || '')) ? String(item.publishDate) : nowIso.slice(0, 10);
      const cleanItem = {
        id: safeId,
        clientId: String(item.clientId).slice(0, 100),
        clientName: String(item.clientName || '-').slice(0, 140),
        month: String(item.month || publishDate).slice(0, 7),
        publishDate,
        contentType: ['post', 'reel', 'article', 'story', 'ad', 'design'].includes(item.contentType) ? item.contentType : 'post',
        platform: String(item.platform || 'Instagram').slice(0, 60),
        title: String(item.title).slice(0, 200),
        captionOrBrief: String(item.captionOrBrief || '').slice(0, 3000),
        mediaUrl: sanitizeSafeExternalUrl(item.mediaUrl) || '',
        status: ['draft', 'awaiting_approval', 'approved', 'revision_requested', 'published'].includes(item.status) ? item.status : 'awaiting_approval',
        clientNote: item.clientNote !== undefined ? String(item.clientNote).slice(0, 1000) : undefined,
        clientRespondedAt: item.clientRespondedAt,
        createdAt: item.createdAt || nowIso,
        updatedAt: nowIso
      };

      const idx = list.findIndex(i => i && i.id === safeId);
      if (idx >= 0) {
        list[idx] = { ...list[idx], ...cleanItem };
      } else {
        list.unshift(cleanItem);
      }
      current.clientContentCalendar = list;
      current.tasksUpdatedAt = nowIso;
      saveData(current);
      broadcastLiveSync({ type: 'SOCIAL_MUTATION', scope: 'posts', updatedAt: current.updatedAt });
      return res.json({ ok: true, item: cleanItem, items: list });
    } catch (err) {
      console.error('Error mutating content calendar:', err);
      return res.status(500).json({ error: 'تعذر حفظ عنصر تقويم المحتوى' });
    }
  });

  // ==================== SOCIAL MEDIA MANAGEMENT HUB API ====================
  const isManagerOrAdminActor = (teamList: any[], actorId: string): boolean => {
    if (!actorId) return false;
    if (isExplicitStrictAdminActor(teamList, actorId)) return true;
    const member = (Array.isArray(teamList) ? teamList : []).find(
      (m: any) => m && (m.id === actorId || m.username === actorId)
    );
    return Boolean(member && (member.accessLevel === 'admin' || member.accessLevel === 'manager'));
  };

  const VALID_SOCIAL_STAGES = ['idea', 'copy', 'design', 'internal_review', 'client_approval', 'scheduled', 'published'];
  const VALID_SOCIAL_FORMATS = ['image', 'carousel', 'reel', 'story', 'video', 'article'];
  const VALID_SOCIAL_TYPES = ['post', 'reel', 'article', 'story', 'ad', 'design'];
  const VALID_SOCIAL_STATUSES = ['draft', 'awaiting_approval', 'approved', 'revision_requested', 'published'];

  const sanitizeSocialMediaUrl = (raw: unknown): string => {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('/api/')) return trimmed.slice(0, 500);
    return sanitizeSafeExternalUrl(trimmed) || '';
  };

  const statusFromStageServer = (stage: string, prevStatus?: string): string => {
    if (stage === 'published') return 'published';
    if (stage === 'scheduled') return 'approved';
    if (stage === 'client_approval') return 'awaiting_approval';
    if (prevStatus === 'revision_requested' && (stage === 'copy' || stage === 'design')) {
      return 'revision_requested';
    }
    return 'draft';
  };

  // Fetch full Social Media Hub dataset (team gets posts/ideas/package quotas without fees; managers/admins get full financials)
  app.get('/api/social', (req, res) => {
    try {
      const actorId = typeof req.query.actorId === 'string' ? req.query.actorId.trim() : '';
      const current = readCurrentData();
      const isPrivileged = isManagerOrAdminActor(current.team, actorId);
      const rawPackages: any[] = Array.isArray(current.socialPackages) ? current.socialPackages : [];
      const packages = isPrivileged
        ? rawPackages
        : rawPackages.map(({ monthlyPackageFee: _fee, currency: _cur, ...rest }) => rest);

      return res.json({
        posts: Array.isArray(current.clientContentCalendar) ? current.clientContentCalendar : [],
        packages,
        campaigns: isPrivileged && Array.isArray(current.socialAdCampaigns) ? current.socialAdCampaigns : [],
        monthlyMetrics: isPrivileged && Array.isArray(current.socialMonthlyMetrics) ? current.socialMonthlyMetrics : [],
        ideas: Array.isArray(current.socialIdeasBank) ? current.socialIdeasBank : [],
        canManageFinancials: isPrivileged,
        updatedAt: current.updatedAt
      });
    } catch (err) {
      console.error('Error reading social hub data:', err);
      return res.status(500).json({ error: 'تعذر تحميل بيانات إدارة السوشيال ميديا' });
    }
  });

  // Create / Update / Move Stage / Reorder Grid / Delete Social Post (backed by clientContentCalendar)
  app.post('/api/social/posts', (req, res) => {
    try {
      const { action, item, id, stage, orderedIds } = req.body || {};
      const current = readCurrentData();
      const list: any[] = Array.isArray(current.clientContentCalendar) ? current.clientContentCalendar : [];
      const nowIso = new Date().toISOString();

      if (action === 'delete') {
        const targetId = String(id || '').trim();
        if (!targetId) return res.status(400).json({ error: 'معرف البوست مطلوب' });
        current.clientContentCalendar = list.filter(i => i && i.id !== targetId);
        current.tasksUpdatedAt = nowIso;
        saveData(current);
        broadcastLiveSync({ type: 'SOCIAL_MUTATION', scope: 'posts', updatedAt: current.updatedAt });
        return res.json({ ok: true, posts: current.clientContentCalendar });
      }

      if (action === 'reorder-grid' && Array.isArray(orderedIds)) {
        const orderMap = new Map<string, number>();
        orderedIds.forEach((pid: unknown, idx: number) => {
          if (typeof pid === 'string' && pid.trim()) orderMap.set(pid.trim(), idx + 1);
        });
        current.clientContentCalendar = list.map(p =>
          p && orderMap.has(p.id) ? { ...p, gridOrder: orderMap.get(p.id), updatedAt: nowIso } : p
        );
        current.tasksUpdatedAt = nowIso;
        saveData(current);
        broadcastLiveSync({ type: 'SOCIAL_MUTATION', scope: 'posts', updatedAt: current.updatedAt });
        return res.json({ ok: true, posts: current.clientContentCalendar });
      }

      if (action === 'move-stage') {
        const targetId = String(id || '').trim();
        const nextStage = String(stage || '').trim();
        if (!targetId || !VALID_SOCIAL_STAGES.includes(nextStage)) {
          return res.status(400).json({ error: 'المرحلة أو معرف البوست غير صالح' });
        }
        const idx = list.findIndex(i => i && i.id === targetId);
        if (idx === -1) return res.status(404).json({ error: 'البوست غير موجود' });
        list[idx] = {
          ...list[idx],
          workflowStage: nextStage,
          status: statusFromStageServer(nextStage, list[idx].status),
          updatedAt: nowIso
        };
        current.clientContentCalendar = list;
        current.tasksUpdatedAt = nowIso;
        saveData(current);
        broadcastLiveSync({ type: 'SOCIAL_MUTATION', scope: 'posts', post: list[idx], updatedAt: current.updatedAt });
        return res.json({ ok: true, post: list[idx], posts: list });
      }

      if (!item || !item.clientId || !item.title) {
        return res.status(400).json({ error: 'العميل وعنوان البوست مطلوبان' });
      }

      const safeId = String(item.id || `soc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`).slice(0, 80);
      const publishDate = /^\d{4}-\d{2}-\d{2}$/.test(String(item.publishDate || ''))
        ? String(item.publishDate)
        : nowIso.slice(0, 10);
      const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(String(item.dueDate || '')) ? String(item.dueDate) : undefined;
      const publishTime = /^\d{2}:\d{2}$/.test(String(item.publishTime || '')) ? String(item.publishTime) : undefined;
      const workflowStage = VALID_SOCIAL_STAGES.includes(item.workflowStage) ? item.workflowStage : undefined;
      const existingIdx = list.findIndex(i => i && i.id === safeId);
      const existing = existingIdx >= 0 ? list[existingIdx] : null;
      const effectiveStage = workflowStage || existing?.workflowStage || 'idea';
      const status = VALID_SOCIAL_STATUSES.includes(item.status)
        ? item.status
        : statusFromStageServer(effectiveStage, existing?.status);

      const cleanMetrics =
        item.metrics && typeof item.metrics === 'object'
          ? {
              reach: Math.max(0, Number(item.metrics.reach) || 0),
              likes: Math.max(0, Number(item.metrics.likes) || 0),
              comments: Math.max(0, Number(item.metrics.comments) || 0),
              shares: Math.max(0, Number(item.metrics.shares) || 0),
              saves: Math.max(0, Number(item.metrics.saves) || 0),
              clicks: Math.max(0, Number(item.metrics.clicks) || 0)
            }
          : existing?.metrics;

      const cleanSlides = Array.isArray(item.carouselSlides)
        ? item.carouselSlides.map((u: unknown) => sanitizeSocialMediaUrl(u)).filter(Boolean).slice(0, 10)
        : existing?.carouselSlides;

      const cleanPost = {
        ...(existing || {}),
        id: safeId,
        clientId: String(item.clientId).slice(0, 100),
        clientName: String(item.clientName || existing?.clientName || '-').slice(0, 140),
        month: String(item.month || publishDate).slice(0, 7),
        publishDate,
        publishTime,
        dueDate,
        contentType: VALID_SOCIAL_TYPES.includes(item.contentType) ? item.contentType : existing?.contentType || 'post',
        format: VALID_SOCIAL_FORMATS.includes(item.format) ? item.format : existing?.format || 'image',
        platform: String(item.platform || existing?.platform || 'Instagram').slice(0, 60),
        title: String(item.title).slice(0, 220),
        captionOrBrief: String(item.captionOrBrief ?? existing?.captionOrBrief ?? '').slice(0, 4000),
        hashtags: item.hashtags !== undefined ? String(item.hashtags).slice(0, 1500) : existing?.hashtags || '',
        mediaUrl: item.mediaUrl !== undefined ? sanitizeSocialMediaUrl(item.mediaUrl) : existing?.mediaUrl || '',
        carouselSlides: cleanSlides,
        publishedUrl: item.publishedUrl !== undefined ? sanitizeSocialMediaUrl(item.publishedUrl) : existing?.publishedUrl || '',
        workflowStage: effectiveStage,
        status,
        writerId: item.writerId !== undefined ? String(item.writerId).slice(0, 80) : existing?.writerId || '',
        writerName: item.writerName !== undefined ? String(item.writerName).slice(0, 120) : existing?.writerName || '',
        designerId: item.designerId !== undefined ? String(item.designerId).slice(0, 80) : existing?.designerId || '',
        designerName: item.designerName !== undefined ? String(item.designerName).slice(0, 120) : existing?.designerName || '',
        gridOrder: item.gridOrder !== undefined ? Number(item.gridOrder) || undefined : existing?.gridOrder,
        linkedTaskIds: Array.isArray(item.linkedTaskIds)
          ? item.linkedTaskIds.map((t: unknown) => String(t).slice(0, 80)).filter(Boolean).slice(0, 20)
          : existing?.linkedTaskIds || [],
        manualMinutes: item.manualMinutes !== undefined ? Math.max(0, Number(item.manualMinutes) || 0) : existing?.manualMinutes || 0,
        metrics: cleanMetrics,
        clientNote: item.clientNote !== undefined ? String(item.clientNote).slice(0, 1000) : existing?.clientNote,
        clientRespondedAt: item.clientRespondedAt ?? existing?.clientRespondedAt,
        createdAt: existing?.createdAt || item.createdAt || nowIso,
        updatedAt: nowIso
      };

      if (existingIdx >= 0) {
        list[existingIdx] = cleanPost;
      } else {
        list.unshift(cleanPost);
      }
      current.clientContentCalendar = list;
      current.tasksUpdatedAt = nowIso;
      saveData(current);
      broadcastLiveSync({ type: 'SOCIAL_MUTATION', scope: 'posts', post: cleanPost, updatedAt: current.updatedAt });
      return res.json({ ok: true, post: cleanPost, posts: list });
    } catch (err) {
      console.error('Error saving social post:', err);
      return res.status(500).json({ error: 'تعذر حفظ البوست' });
    }
  });

  // Save/update monthly social media package quota (manager/admin)
  app.post('/api/social/packages', (req, res) => {
    try {
      const { actorId, pkg } = req.body || {};
      const current = readCurrentData();
      if (!isManagerOrAdminActor(current.team, String(actorId || ''))) {
        return res.status(403).json({ error: 'صلاحية المدير أو الأدمن مطلوبة' });
      }
      if (!pkg || !pkg.clientId) {
        return res.status(400).json({ error: 'العميل مطلوب' });
      }
      const list: any[] = Array.isArray(current.socialPackages) ? current.socialPackages : [];
      const nowIso = new Date().toISOString();
      const clientId = String(pkg.clientId).slice(0, 100);
      const cleanPkg = {
        id: String(pkg.id || `spkg-${clientId}`).slice(0, 120),
        clientId,
        clientName: String(pkg.clientName || '-').slice(0, 140),
        postsTarget: Math.max(0, Number(pkg.postsTarget) || 0),
        reelsTarget: Math.max(0, Number(pkg.reelsTarget) || 0),
        storiesTarget: Math.max(0, Number(pkg.storiesTarget) || 0),
        carouselsTarget: Math.max(0, Number(pkg.carouselsTarget) || 0),
        monthlyPackageFee: Math.max(0, Number(pkg.monthlyPackageFee) || 0),
        currency: String(pkg.currency || 'ج.م').slice(0, 16),
        defaultHashtags: String(pkg.defaultHashtags || '').slice(0, 1500),
        notes: String(pkg.notes || '').slice(0, 1000),
        updatedAt: nowIso
      };
      const idx = list.findIndex(p => p && p.clientId === clientId);
      if (idx >= 0) list[idx] = cleanPkg;
      else list.push(cleanPkg);
      current.socialPackages = list;
      current.tasksUpdatedAt = nowIso;
      saveData(current);
      broadcastLiveSync({ type: 'SOCIAL_MUTATION', scope: 'packages', updatedAt: current.updatedAt });
      return res.json({ ok: true, package: cleanPkg, packages: list });
    } catch (err) {
      console.error('Error saving social package:', err);
      return res.status(500).json({ error: 'تعذر حفظ باقة السوشيال ميديا' });
    }
  });

  // Save/delete paid ad campaign spend & leads (manager/admin)
  app.post('/api/social/campaigns', (req, res) => {
    try {
      const { actorId, action, id, campaign } = req.body || {};
      const current = readCurrentData();
      if (!isManagerOrAdminActor(current.team, String(actorId || ''))) {
        return res.status(403).json({ error: 'صلاحية المدير أو الأدمن مطلوبة' });
      }
      const list: any[] = Array.isArray(current.socialAdCampaigns) ? current.socialAdCampaigns : [];
      const nowIso = new Date().toISOString();

      if (action === 'delete') {
        current.socialAdCampaigns = list.filter(c => c && c.id !== String(id || ''));
        current.tasksUpdatedAt = nowIso;
        saveData(current);
        broadcastLiveSync({ type: 'SOCIAL_MUTATION', scope: 'campaigns', updatedAt: current.updatedAt });
        return res.json({ ok: true, campaigns: current.socialAdCampaigns });
      }

      if (!campaign || !campaign.clientId || !campaign.campaignName) {
        return res.status(400).json({ error: 'العميل واسم الحملة مطلوبان' });
      }
      const safeId = String(campaign.id || `sad-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`).slice(0, 80);
      const cleanCamp = {
        id: safeId,
        clientId: String(campaign.clientId).slice(0, 100),
        clientName: String(campaign.clientName || '-').slice(0, 140),
        month: /^\d{4}-\d{2}$/.test(String(campaign.month || '')) ? String(campaign.month) : nowIso.slice(0, 7),
        campaignName: String(campaign.campaignName).slice(0, 180),
        platform: String(campaign.platform || 'Meta').slice(0, 60),
        objective: ['messages', 'leads', 'awareness', 'traffic', 'conversions'].includes(campaign.objective) ? campaign.objective : 'messages',
        budget: Math.max(0, Number(campaign.budget) || 0),
        actualSpend: Math.max(0, Number(campaign.actualSpend) || 0),
        leadsCount: Math.max(0, Math.round(Number(campaign.leadsCount) || 0)),
        currency: String(campaign.currency || 'ج.م').slice(0, 16),
        status: ['active', 'paused', 'completed'].includes(campaign.status) ? campaign.status : 'active',
        notes: String(campaign.notes || '').slice(0, 800),
        createdAt: campaign.createdAt || nowIso,
        updatedAt: nowIso
      };
      const idx = list.findIndex(c => c && c.id === safeId);
      if (idx >= 0) list[idx] = { ...list[idx], ...cleanCamp };
      else list.unshift(cleanCamp);
      current.socialAdCampaigns = list;
      current.tasksUpdatedAt = nowIso;
      saveData(current);
      broadcastLiveSync({ type: 'SOCIAL_MUTATION', scope: 'campaigns', updatedAt: current.updatedAt });
      return res.json({ ok: true, campaign: cleanCamp, campaigns: list });
    } catch (err) {
      console.error('Error saving ad campaign:', err);
      return res.status(500).json({ error: 'تعذر حفظ بيانات الحملة الإعلانية' });
    }
  });

  // Save monthly social media KPI metrics (manager/admin)
  app.post('/api/social/metrics', (req, res) => {
    try {
      const { actorId, metrics } = req.body || {};
      const current = readCurrentData();
      if (!isManagerOrAdminActor(current.team, String(actorId || ''))) {
        return res.status(403).json({ error: 'صلاحية المدير أو الأدمن مطلوبة' });
      }
      if (!metrics || !metrics.clientId || !/^\d{4}-\d{2}$/.test(String(metrics.month || ''))) {
        return res.status(400).json({ error: 'العميل والشهر مطلوبان' });
      }
      const list: any[] = Array.isArray(current.socialMonthlyMetrics) ? current.socialMonthlyMetrics : [];
      const nowIso = new Date().toISOString();
      const keyId = `smet-${String(metrics.clientId).slice(0, 80)}-${String(metrics.month)}`;
      const cleanMetric = {
        id: String(metrics.id || keyId).slice(0, 120),
        clientId: String(metrics.clientId).slice(0, 100),
        clientName: String(metrics.clientName || '-').slice(0, 140),
        month: String(metrics.month),
        platform: String(metrics.platform || 'الكل').slice(0, 60),
        followersStart: Math.max(0, Math.round(Number(metrics.followersStart) || 0)),
        followersEnd: Math.max(0, Math.round(Number(metrics.followersEnd) || 0)),
        reach: Math.max(0, Math.round(Number(metrics.reach) || 0)),
        engagement: Math.max(0, Math.round(Number(metrics.engagement) || 0)),
        profileVisits: Math.max(0, Math.round(Number(metrics.profileVisits) || 0)),
        highlights: String(metrics.highlights || '').slice(0, 1000),
        updatedAt: nowIso
      };
      const idx = list.findIndex(m => m && m.clientId === cleanMetric.clientId && m.month === cleanMetric.month);
      if (idx >= 0) list[idx] = cleanMetric;
      else list.unshift(cleanMetric);
      current.socialMonthlyMetrics = list;
      current.tasksUpdatedAt = nowIso;
      saveData(current);
      broadcastLiveSync({ type: 'SOCIAL_MUTATION', scope: 'metrics', updatedAt: current.updatedAt });
      return res.json({ ok: true, metric: cleanMetric, monthlyMetrics: list });
    } catch (err) {
      console.error('Error saving social metrics:', err);
      return res.status(500).json({ error: 'تعذر حفظ مؤشرات الشهر' });
    }
  });

  // Save/delete idea, season, caption template, or hashtag set (collaborative for team)
  app.post('/api/social/ideas', (req, res) => {
    try {
      const { action, id, idea } = req.body || {};
      const current = readCurrentData();
      const list: any[] = Array.isArray(current.socialIdeasBank) ? current.socialIdeasBank : [];
      const nowIso = new Date().toISOString();

      if (action === 'delete') {
        current.socialIdeasBank = list.filter(i => i && i.id !== String(id || ''));
        current.tasksUpdatedAt = nowIso;
        saveData(current);
        broadcastLiveSync({ type: 'SOCIAL_MUTATION', scope: 'ideas', updatedAt: current.updatedAt });
        return res.json({ ok: true, ideas: current.socialIdeasBank });
      }

      if (!idea || !idea.title) {
        return res.status(400).json({ error: 'عنوان الفكرة أو القالب مطلوب' });
      }
      const safeId = String(idea.id || `sidea-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`).slice(0, 80);
      const cleanIdea = {
        id: safeId,
        clientId: idea.clientId ? String(idea.clientId).slice(0, 100) : '',
        clientName: idea.clientName ? String(idea.clientName).slice(0, 140) : 'عام لكل العملاء',
        category: ['idea', 'season', 'caption_template', 'hashtag_set'].includes(idea.category) ? idea.category : 'idea',
        title: String(idea.title).slice(0, 200),
        content: String(idea.content || '').slice(0, 3000),
        platform: String(idea.platform || 'الكل').slice(0, 60),
        seasonDate: /^\d{4}-\d{2}-\d{2}$/.test(String(idea.seasonDate || '')) ? String(idea.seasonDate) : '',
        tags: Array.isArray(idea.tags)
          ? idea.tags.map((t: unknown) => String(t).trim().slice(0, 40)).filter(Boolean).slice(0, 15)
          : [],
        createdBy: String(idea.createdBy || '').slice(0, 100),
        createdAt: idea.createdAt || nowIso,
        updatedAt: nowIso
      };
      const idx = list.findIndex(i => i && i.id === safeId);
      if (idx >= 0) list[idx] = { ...list[idx], ...cleanIdea };
      else list.unshift(cleanIdea);
      current.socialIdeasBank = list;
      current.tasksUpdatedAt = nowIso;
      saveData(current);
      broadcastLiveSync({ type: 'SOCIAL_MUTATION', scope: 'ideas', updatedAt: current.updatedAt });
      return res.json({ ok: true, idea: cleanIdea, ideas: list });
    } catch (err) {
      console.error('Error saving social idea:', err);
      return res.status(500).json({ error: 'تعذر حفظ الفكرة' });
    }
  });

  // Enable and return shareable public client approval portal link
  app.post('/api/social/portal-link', (req, res) => {
    try {
      const { actorId, clientId } = req.body || {};
      const current = readCurrentData();
      if (!isManagerOrAdminActor(current.team, String(actorId || ''))) {
        return res.status(403).json({ error: 'صلاحية المدير أو الأدمن مطلوبة' });
      }
      const renewals: any[] = Array.isArray(current.clientRenewals) ? current.clientRenewals : [];
      const idx = renewals.findIndex(r => r && r.id === String(clientId || ''));
      if (idx === -1) {
        return res.status(404).json({ error: 'العميل غير موجود' });
      }
      let token = renewals[idx].portalShareToken;
      if (!token || !isValidPortalShareToken(token)) {
        token = `sm_cl_${crypto.randomBytes(12).toString('hex')}`;
      }
      renewals[idx] = {
        ...renewals[idx],
        portalShareToken: token,
        portalEnabled: true
      };
      current.clientRenewals = renewals;
      current.tasksUpdatedAt = new Date().toISOString();
      saveData(current);
      broadcastLiveSync({
        type: 'RENEWAL_MUTATION',
        clientRenewals: current.clientRenewals,
        tasksUpdatedAt: current.tasksUpdatedAt,
        updatedAt: current.updatedAt
      });
      return res.json({ ok: true, token, clientId: renewals[idx].id });
    } catch (err) {
      console.error('Error enabling portal link:', err);
      return res.status(500).json({ error: 'تعذر إنشاء رابط موافقة العميل' });
    }
  });

  // ============================================================================
  // AGENCY OPERATIONS SUITE (SEO, Launch QA, SSL/Backups, Brand Kit, Shoots,
  // Onboarding, Competitors, Client Health & Company Pulse)
  // ============================================================================
  const AGENCY_COLLECTION_MAP: Record<string, { key: string; managerOnly?: boolean }> = {
    seo_keywords: { key: 'seoKeywords' },
    seo_backlinks: { key: 'seoBacklinks' },
    seo_summaries: { key: 'seoMonthlySummaries' },
    launch_qa: { key: 'siteLaunchQa' },
    ssl_backups: { key: 'siteSslBackups', managerOnly: true },
    brand_kits: { key: 'clientBrandKits' },
    shoot_plans: { key: 'shootPlans' },
    onboardings: { key: 'clientOnboardings' },
    competitors: { key: 'clientCompetitors' }
  };

  app.get('/api/agency', (req, res) => {
    try {
      const actorId = typeof req.query.actorId === 'string' ? req.query.actorId.trim() : '';
      const current = readCurrentData();
      const isPrivileged = isManagerOrAdminActor(current.team, actorId);
      return res.json({
        seoKeywords: Array.isArray(current.seoKeywords) ? current.seoKeywords : [],
        seoBacklinks: Array.isArray(current.seoBacklinks) ? current.seoBacklinks : [],
        seoMonthlySummaries: Array.isArray(current.seoMonthlySummaries) ? current.seoMonthlySummaries : [],
        siteLaunchQa: Array.isArray(current.siteLaunchQa) ? current.siteLaunchQa : [],
        siteSslBackups: isPrivileged && Array.isArray(current.siteSslBackups) ? current.siteSslBackups : [],
        clientBrandKits: Array.isArray(current.clientBrandKits) ? current.clientBrandKits : [],
        shootPlans: Array.isArray(current.shootPlans) ? current.shootPlans : [],
        clientOnboardings: Array.isArray(current.clientOnboardings) ? current.clientOnboardings : [],
        clientCompetitors: Array.isArray(current.clientCompetitors) ? current.clientCompetitors : [],
        posts: Array.isArray(current.clientContentCalendar) ? current.clientContentCalendar : [],
        canManageOps: isPrivileged,
        updatedAt: current.updatedAt
      });
    } catch (err) {
      console.error('Error reading agency operations data:', err);
      return res.status(500).json({ error: 'تعذر تحميل بيانات مركز العمليات' });
    }
  });

  // Strict Manager/Admin executive snapshot inputs for Company Pulse & Health Score
  app.get('/api/agency/pulse', (req, res) => {
    try {
      const actorId = typeof req.query.actorId === 'string' ? req.query.actorId.trim() : '';
      const current = readCurrentData();
      if (!isManagerOrAdminActor(current.team, actorId)) {
        return res.status(403).json({ error: 'شاشة نبض الشركة متاحة للمدير والأدمن فقط' });
      }
      return res.json({
        clients: Array.isArray(current.clientRenewals) ? current.clientRenewals : [],
        contracts: Array.isArray(current.clientFinancialContracts) ? current.clientFinancialContracts : [],
        expenses: Array.isArray(current.companyExpenses) ? current.companyExpenses : [],
        payrolls: Array.isArray(current.monthlyPayrolls) ? current.monthlyPayrolls : [],
        tasks: Array.isArray(current.tasks) ? current.tasks : [],
        team: Array.isArray(current.team) ? current.team : [],
        posts: Array.isArray(current.clientContentCalendar) ? current.clientContentCalendar : [],
        sslBackups: Array.isArray(current.siteSslBackups) ? current.siteSslBackups : [],
        onboardings: Array.isArray(current.clientOnboardings) ? current.clientOnboardings : [],
        updatedAt: current.updatedAt
      });
    } catch (err) {
      console.error('Error reading company pulse data:', err);
      return res.status(500).json({ error: 'تعذر تحميل بيانات نبض الشركة' });
    }
  });

  // Generic validated CRUD endpoint for Agency Operations collections
  app.post('/api/agency/item', (req, res) => {
    try {
      const { collection, action, id, item, actorId } = req.body || {};
      const meta = AGENCY_COLLECTION_MAP[String(collection || '')];
      if (!meta) {
        return res.status(400).json({ error: 'نوع البيانات غير مدعوم' });
      }
      const current = readCurrentData();
      if (meta.managerOnly && !isManagerOrAdminActor(current.team, String(actorId || ''))) {
        return res.status(403).json({ error: 'صلاحية المدير أو الأدمن مطلوبة لهذا القسم' });
      }

      const list: any[] = Array.isArray(current[meta.key]) ? current[meta.key] : [];
      const nowIso = new Date().toISOString();

      if (action === 'delete') {
        const targetId = String(id || '').trim();
        if (!targetId) return res.status(400).json({ error: 'معرف السجل مطلوب' });
        current[meta.key] = list.filter(x => x && x.id !== targetId);
        current.tasksUpdatedAt = nowIso;
        saveData(current);
        broadcastLiveSync({ type: 'AGENCY_MUTATION', collection, updatedAt: current.updatedAt });
        return res.json({ ok: true, items: current[meta.key] });
      }

      if (!item || typeof item !== 'object') {
        return res.status(400).json({ error: 'بيانات السجل مطلوبة' });
      }

      const safeUrl = (v: unknown): string => sanitizeSocialMediaUrl(v);
      const safeId = String(item.id || `${collection}-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`).slice(0, 100);
      const existingIdx = list.findIndex(x => x && x.id === safeId);

      // Sanitize common URL fields defensively
      const cleaned: Record<string, any> = {
        ...(existingIdx >= 0 ? list[existingIdx] : {}),
        ...item,
        id: safeId,
        updatedAt: nowIso
      };
      for (const uField of ['targetUrl', 'backlinkUrl', 'siteUrl', 'guidelinesUrl', 'rawFilesUrl', 'finalFilesUrl', 'websiteUrl']) {
        if (cleaned[uField] !== undefined) cleaned[uField] = safeUrl(cleaned[uField]);
      }
      if (Array.isArray(cleaned.logoUrls)) {
        cleaned.logoUrls = cleaned.logoUrls.map((u: unknown) => safeUrl(u)).filter(Boolean).slice(0, 10);
      }

      if (existingIdx >= 0) list[existingIdx] = cleaned;
      else list.unshift(cleaned);

      current[meta.key] = list;
      current.tasksUpdatedAt = nowIso;
      saveData(current);
      broadcastLiveSync({ type: 'AGENCY_MUTATION', collection, updatedAt: current.updatedAt });
      return res.json({ ok: true, item: cleaned, items: list });
    } catch (err) {
      console.error('Error saving agency ops item:', err);
      return res.status(500).json({ error: 'تعذر حفظ البيانات' });
    }
  });

  // Persist Admin-only financial data (contracts, installments, payments, expenses, payrolls, recurring)
  app.post('/api/finance/sync', (req, res) => {
    try {
      const {
        clientFinancialContracts,
        companyExpenses,
        monthlyPayrolls,
        recurringObligations,
        financialAccounts,
        kpiBonusTargets,
        actorId
      } = req.body || {};
      const current = readCurrentData();
      if (!isStrictAdminActor(current.team, actorId)) {
        return res.status(403).json({ error: 'Admin access required' });
      }
      if (Array.isArray(clientFinancialContracts)) {
        current.clientFinancialContracts = clientFinancialContracts;
      }
      if (Array.isArray(companyExpenses)) {
        current.companyExpenses = companyExpenses;
      }
      if (Array.isArray(monthlyPayrolls)) {
        current.monthlyPayrolls = monthlyPayrolls;
      }
      if (Array.isArray(recurringObligations)) {
        current.recurringObligations = recurringObligations;
      }
      if (Array.isArray(financialAccounts)) {
        current.financialAccounts = financialAccounts;
      }
      if (Array.isArray(kpiBonusTargets)) {
        current.kpiBonusTargets = kpiBonusTargets;
      }
      current.tasksUpdatedAt = new Date().toISOString();
      saveData(current);
      broadcastLiveSync({
        type: 'FINANCE_MUTATION',
        clientFinancialContracts: current.clientFinancialContracts,
        companyExpenses: current.companyExpenses,
        monthlyPayrolls: current.monthlyPayrolls,
        recurringObligations: current.recurringObligations,
        financialAccounts: current.financialAccounts,
        kpiBonusTargets: current.kpiBonusTargets,
        tasksUpdatedAt: current.tasksUpdatedAt,
        updatedAt: current.updatedAt
      });
      return res.json({
        success: true,
        updatedAt: current.updatedAt
      });
    } catch (err) {
      console.error('Error syncing finance data:', err);
      return res.status(500).json({ error: 'Failed to save finance data' });
    }
  });

  // Persist Admin-only employee salary and start month/date update
  app.post('/api/team/compensation', (req, res) => {
    try {
      const { memberId, salary, salaryCurrency, allowances, contractType, joinedDate, actorId } = req.body || {};
      if (!memberId) {
        return res.status(400).json({ error: 'memberId is required' });
      }
      const current = readCurrentData();
      const teamList: any[] = Array.isArray(current.team) ? current.team : [];
      if (!isStrictAdminActor(teamList, actorId)) {
        return res.status(403).json({ error: 'Admin access required' });
      }
      const idx = teamList.findIndex(m => m && m.id === memberId);
      if (idx === -1) {
        return res.status(404).json({ error: 'Team member not found' });
      }
      teamList[idx] = {
        ...teamList[idx],
        ...(salary !== undefined ? { salary: Number(salary) || 0 } : {}),
        ...(salaryCurrency ? { salaryCurrency: String(salaryCurrency) } : {}),
        ...(allowances !== undefined ? { allowances: Number(allowances) || 0 } : {}),
        ...(contractType ? { contractType } : {}),
        ...(joinedDate ? { joinedDate: String(joinedDate) } : {})
      };
      current.team = sanitizeTeam(teamList);
      current.tasksUpdatedAt = new Date().toISOString();
      saveData(current);
      broadcastLiveSync({
        type: 'TEAM_MUTATION',
        team: current.team,
        deletedTeamMemberIds: current.deletedTeamMemberIds,
        tasksUpdatedAt: current.tasksUpdatedAt,
        updatedAt: current.updatedAt
      });
      return res.json({ success: true, member: current.team[idx], updatedAt: current.updatedAt });
    } catch (err) {
      console.error('Error saving team member compensation:', err);
      return res.status(500).json({ error: 'Failed to save team member compensation' });
    }
  });

  // Save / Sync full synchronized data with SMART MERGE (prevents cross-device data wiping)
  app.post('/api/data', (req, res) => {
    try {
      const incoming = req.body;
      if (!incoming || typeof incoming !== 'object') {
        return res.status(400).json({ error: 'Invalid payload' });
      }

      const currentData = readCurrentData();

      // Safe non-destructive task merge: preserve existing tasks and update with incoming changes
      const currentTasks: any[] = currentData.tasks || [];
      const incomingTasks: any[] = Array.isArray(incoming.tasks) ? incoming.tasks : [];
      const explicitDeletedSet = new Set<string>([
        ...((currentData.deletedTasks || []).map((t: any) => t.id)),
        ...((incoming.deletedTasks || []).map((t: any) => t.id))
      ]);

      const mergedTasks = cleanServerTasks(
        mergeTasksListIntegrity(
          (currentTasks || []).filter((t: any) => !explicitDeletedSet.has(t.id)),
          (incomingTasks || []).filter((t: any) => !explicitDeletedSet.has(t.id)),
          explicitDeletedSet
        ),
        Array.from(explicitDeletedSet).map(id => ({ id }))
      );

      // Smart merge notifications: union by ID, newest first
      const notifMap = new Map<string, any>();
      (currentData.notifications || []).forEach((n: any) => notifMap.set(n.id, n));
      (incoming.notifications || []).forEach((n: any) => notifMap.set(n.id, n));
      const mergedNotifications = Array.from(notifMap.values()).slice(0, 150);

      // Smart merge team: incoming team array from admin represents active team members.
      const deletedMemberIds = new Set([
        ...((currentData.deletedTeamMemberIds || [])),
        ...((incoming.deletedTeamMemberIds || [])),
        'user-1793097751331'
      ]);
      let mergedTeam = currentData.team || [];
      if (Array.isArray(incoming.team)) {
        mergedTeam = incoming.team.filter((m: any) => !deletedMemberIds.has(m.id) && m.id !== 'user-1793097751331');
      } else {
        mergedTeam = mergedTeam.filter((m: any) => !deletedMemberIds.has(m.id) && m.id !== 'user-1793097751331');
      }
      mergedTeam = sanitizeTeam(mergedTeam);

      // Smart merge client renewals: preserve completed monthly tasks
      let mergedRenewals = cleanClientRenewals(currentData.clientRenewals || []);
      if (Array.isArray(incoming.clientRenewals)) {
        const currentRenMap = new Map<string, any>(mergedRenewals.map((r: any) => [r.id, r]));
        const mergedList = incoming.clientRenewals.map((incRen: any) => {
          const currRen = currentRenMap.get(incRen.id);
          if (!currRen) return incRen;
          const currTasksMap = new Map<string, any>((currRen.monthlyTasks || []).map((mt: any) => [mt.id, mt]));
          const mergedMonthlyTasks = (incRen.monthlyTasks || []).map((incTask: any) => {
            const currTask = currTasksMap.get(incTask.id);
            if (currTask && currTask.completed && !incTask.completed && !incTask.explicitStatusRevert) {
              return {
                ...incTask,
                completed: true,
                completedAt: currTask.completedAt || new Date().toISOString().split('T')[0],
                completedByName: currTask.completedByName
              };
            }
            return incTask;
          });
          return { ...currRen, ...incRen, monthlyTasks: mergedMonthlyTasks };
        });
        mergedRenewals = cleanClientRenewals(mergedList);
      }

      // Smart merge marketing deleted items and boards
      const deletedMarketingCardIds = Array.from(new Set([
        ...((currentData.deletedMarketingCardIds || [])),
        ...((incoming.deletedMarketingCardIds || []))
      ]));
      const deletedMarketingListIds = Array.from(new Set([
        ...((currentData.deletedMarketingListIds || [])),
        ...((incoming.deletedMarketingListIds || []))
      ]));
      const delCardSet = new Set(deletedMarketingCardIds);
      const delListSet = new Set(deletedMarketingListIds);

      let mergedMarketingBoards = incoming.marketingBoards || currentData.marketingBoards || [];
      if (Array.isArray(mergedMarketingBoards)) {
        mergedMarketingBoards = mergedMarketingBoards
          .filter((b: any) => !delListSet.has(b.id))
          .map((b: any) => ({
            ...b,
            lists: (b.lists || [])
              .filter((l: any) => !delListSet.has(l.id))
              .map((l: any) => ({
                ...l,
                cards: (l.cards || []).filter((c: any) => !delCardSet.has(c.id))
              }))
          }));
      }

      // Smart merge attendance records: canonical slot matching with newest updatedAt winning
      let mergedAttendance = Array.isArray(currentData.attendanceRecords) ? currentData.attendanceRecords : [];
      if (Array.isArray(incoming.attendanceRecords)) {
        mergedAttendance = mergeAttendanceLists(mergedAttendance, incoming.attendanceRecords);
      }

      // Smart merge meetings: union by ID
      let mergedMeetings = currentData.meetings || [];
      if (Array.isArray(incoming.meetings)) {
        const meetMap = new Map<string, any>(mergedMeetings.map((m: any) => [m.id, m]));
        incoming.meetings.forEach((m: any) => {
          if (m && m.id) {
            meetMap.set(m.id, { ...(meetMap.get(m.id) || {}), ...m });
          }
        });
        mergedMeetings = Array.from(meetMap.values());
      }

      // Smart merge leads: strictly exclude deleted leads
      const delLeadSet = new Set<string>([
        ...((currentData.deletedLeadIds || [])),
        ...((incoming.deletedLeadIds || []))
      ]);
      let mergedLeads = (currentData.leads || []).filter((l: any) => !delLeadSet.has(l.id));
      if (Array.isArray(incoming.leads)) {
        const leadMap = new Map<string, any>(mergedLeads.map((l: any) => [l.id, l]));
        incoming.leads.forEach((l: any) => {
          if (l && l.id && !delLeadSet.has(l.id)) {
            leadMap.set(l.id, { ...(leadMap.get(l.id) || {}), ...l });
          }
        });
        mergedLeads = Array.from(leadMap.values()).filter((l: any) => !delLeadSet.has(l.id));
      }

      // Smart merge SEO reports & team config
      const mergedSeoTeamIds = Array.isArray(incoming.seoTeamMemberIds)
        ? incoming.seoTeamMemberIds
        : (currentData.seoTeamMemberIds || ['user-eman', 'user-yomna', 'user-1797259121122']);
      const mergedSeoTemplate = incoming.seoExcelTemplate && Array.isArray(incoming.seoExcelTemplate.columns)
        ? incoming.seoExcelTemplate
        : (currentData.seoExcelTemplate || createDefaultSeoExcelTemplate());
      const seoEntriesMap = new Map<string, any>((currentData.seoDailyEntries || []).map((e: any) => [e.id, e]));
      if (Array.isArray(incoming.seoDailyEntries)) {
        incoming.seoDailyEntries.forEach((e: any) => {
          if (e && e.id) {
            const prev = seoEntriesMap.get(e.id);
            if (!prev || new Date(e.updatedAt || 0).getTime() >= new Date(prev.updatedAt || 0).getTime()) {
              seoEntriesMap.set(e.id, e);
            }
          }
        });
      }
      const mergedSeoDailyEntries = Array.from(seoEntriesMap.values());

      const delChatMsgSet = new Set<string>([
        ...(Array.isArray(currentData.deletedChatMessageIds) ? currentData.deletedChatMessageIds : []),
        ...(Array.isArray(incoming.deletedChatMessageIds) ? incoming.deletedChatMessageIds : [])
      ]);
      const mergedChatMessages = mergeChatMessages(
        Array.isArray(currentData.chatMessages) ? currentData.chatMessages : [],
        Array.isArray(incoming.chatMessages) ? incoming.chatMessages : [],
        { deletedIds: delChatMsgSet }
      );
      const delChatChSet = new Set<string>([
        ...(Array.isArray(currentData.deletedChatChannelIds) ? currentData.deletedChatChannelIds : []),
        ...(Array.isArray(incoming.deletedChatChannelIds) ? incoming.deletedChatChannelIds : [])
      ]);
      const mergedChatChannels = mergeChatChannels(
        [],
        Array.isArray(currentData.chatChannels) ? currentData.chatChannels : [],
        Array.isArray(incoming.chatChannels) ? incoming.chatChannels : [],
        delChatChSet
      );

      const nowVersion = new Date().toISOString();
      const merged = {
        ...currentData,
        ...incoming,
        tasks: mergedTasks,
        notifications: mergedNotifications,
        team: mergedTeam,
        deletedTeamMemberIds: Array.from(deletedMemberIds),
        clientRenewals: mergedRenewals,
        leads: mergedLeads,
        deletedLeadIds: Array.from(delLeadSet),
        attendanceRecords: mergedAttendance,
        meetings: mergedMeetings,
        deletedTasks: (() => {
          const delMap = new Map<string, any>();
          [...(Array.isArray(currentData.deletedTasks) ? currentData.deletedTasks : []), ...(Array.isArray(incoming.deletedTasks) ? incoming.deletedTasks : [])].forEach((dt: any) => {
            if (!dt || !dt.id) return;
            const existing = delMap.get(dt.id);
            delMap.set(dt.id, existing ? { ...dt, ...existing } : dt);
          });
          return Array.from(delMap.values());
        })(),
        deletedMarketingCardIds,
        deletedMarketingListIds,
        marketingBoards: mergedMarketingBoards,
        seoTeamMemberIds: mergedSeoTeamIds,
        seoExcelTemplate: mergedSeoTemplate,
        seoDailyEntries: mergedSeoDailyEntries,
        chatMessages: mergedChatMessages,
        chatChannels: mergedChatChannels,
        deletedChatMessageIds: Array.from(delChatMsgSet),
        deletedChatChannelIds: Array.from(delChatChSet),
        financePinHash: currentData.financePinHash,
        adminAuditLogs: Array.isArray(currentData.adminAuditLogs) ? currentData.adminAuditLogs : [],
        clientCredentialsVault: Array.isArray(currentData.clientCredentialsVault) ? currentData.clientCredentialsVault : [],
        clientRevisionConfigs: Array.isArray(currentData.clientRevisionConfigs) ? currentData.clientRevisionConfigs : [],
        clientRevisionRequests: Array.isArray(currentData.clientRevisionRequests) ? currentData.clientRevisionRequests : [],
        clientContentCalendar: Array.isArray(currentData.clientContentCalendar) ? currentData.clientContentCalendar : [],
        tasksUpdatedAt: nowVersion,
        attendanceUpdatedAt: nowVersion
      };

      saveData(merged);

      broadcastLiveSync({
        type: 'FULL_SYNC',
        tasks: mergedTasks,
        deletedTasks: merged.deletedTasks,
        notifications: mergedNotifications,
        team: mergedTeam,
        clientRenewals: mergedRenewals,
        leads: mergedLeads,
        deletedLeadIds: Array.from(delLeadSet),
        attendanceRecords: mergedAttendance,
        meetings: mergedMeetings,
        emails: Array.isArray(merged.emails) ? merged.emails : [],
        seoTeamMemberIds: mergedSeoTeamIds,
        seoExcelTemplate: mergedSeoTemplate,
        seoDailyEntries: mergedSeoDailyEntries,
        tasksUpdatedAt: merged.tasksUpdatedAt,
        attendanceUpdatedAt: merged.attendanceUpdatedAt,
        updatedAt: merged.updatedAt
      });

      return res.json({ success: true, timestamp: merged.updatedAt, tasksCount: mergedTasks.length });
    } catch (err: any) {
      console.error('Error saving shared data store:', err);
      return res.status(500).json({ error: 'Failed to save data' });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true, host: '0.0.0.0' },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          }
        }
      })
    );
    app.get('*', (_req, res) => {
      res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.set('Pragma', 'no-cache');
      res.set('Expires', '0');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[SWIFTMYND] Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
