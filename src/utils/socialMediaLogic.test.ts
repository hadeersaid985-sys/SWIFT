import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getAdjacentWorkflowStage,
  resolveEffectiveWorkflowStage,
  statusFromWorkflowStage,
  computeMonthlyQuotaUsage,
  buildInstagramGridPreview,
  computeDailyQueueAndDelays,
  buildPostWhatsAppUrl,
  computeAdCampaignStats,
  computeMonthlyPerformanceReport,
  computeSocialClientProfitability,
  sanitizeSocialUrl
} from './socialMediaLogic.js';
import type { ClientContentCalendarItem, SocialAdCampaign, SocialMonthlyMetrics, Task, TeamMember } from '../types/crm.js';

const basePost = (over: Partial<ClientContentCalendarItem>): ClientContentCalendarItem => ({
  id: 'p1',
  clientId: 'c1',
  clientName: 'عميل سويفت',
  month: '2026-12',
  publishDate: '2026-12-26',
  contentType: 'post',
  platform: 'Instagram',
  title: 'بوست تعريفي',
  captionOrBrief: 'كابشن تجريبي',
  status: 'draft',
  createdAt: '2026-12-01T10:00:00.000Z',
  ...over
});

test('workflow stages transition in exact 7-step order and sync legacy status', () => {
  assert.equal(getAdjacentWorkflowStage('idea', 'next'), 'copy');
  assert.equal(getAdjacentWorkflowStage('copy', 'next'), 'design');
  assert.equal(getAdjacentWorkflowStage('design', 'next'), 'internal_review');
  assert.equal(getAdjacentWorkflowStage('internal_review', 'next'), 'client_approval');
  assert.equal(getAdjacentWorkflowStage('client_approval', 'next'), 'scheduled');
  assert.equal(getAdjacentWorkflowStage('scheduled', 'next'), 'published');
  assert.equal(getAdjacentWorkflowStage('published', 'next'), null);
  assert.equal(getAdjacentWorkflowStage('idea', 'prev'), null);

  assert.equal(resolveEffectiveWorkflowStage(basePost({ status: 'approved' })), 'scheduled');
  assert.equal(resolveEffectiveWorkflowStage(basePost({ status: 'awaiting_approval' })), 'client_approval');
  assert.equal(statusFromWorkflowStage('client_approval'), 'awaiting_approval');
  assert.equal(statusFromWorkflowStage('scheduled'), 'approved');
  assert.equal(statusFromWorkflowStage('published'), 'published');
});

test('monthly social quota tracker computes delivered, remaining, and exceeded alerts', () => {
  const items: ClientContentCalendarItem[] = [
    basePost({ id: '1', contentType: 'post', workflowStage: 'published', status: 'published' }),
    basePost({ id: '2', contentType: 'post', workflowStage: 'scheduled', status: 'approved' }),
    basePost({ id: '3', contentType: 'post', workflowStage: 'copy' }),
    basePost({ id: '4', contentType: 'reel', format: 'reel', workflowStage: 'design' }),
    basePost({ id: '5', contentType: 'story', format: 'story', workflowStage: 'idea' })
  ];
  const usage = computeMonthlyQuotaUsage(
    items,
    {
      id: 'pkg-1',
      clientId: 'c1',
      clientName: 'عميل سويفت',
      postsTarget: 2,
      reelsTarget: 2,
      storiesTarget: 4,
      updatedAt: '2026-12-01'
    },
    'c1',
    '2026-12'
  );
  assert.equal(usage.postsCount, 3);
  assert.equal(usage.isOverPosts, true);
  assert.equal(usage.reelsRemaining, 1);
  assert.equal(usage.storiesRemaining, 3);
  assert.equal(usage.deliveredTotal, 2);
  assert.equal(usage.isAnyExceeded, true);
});

test('Instagram grid preview orders by gridOrder and hides stories', () => {
  const items = [
    basePost({ id: 'a', publishDate: '2026-12-01', gridOrder: 2 }),
    basePost({ id: 'b', publishDate: '2026-12-10', contentType: 'story', format: 'story' }),
    basePost({ id: 'c', publishDate: '2026-12-05', gridOrder: 1 }),
    basePost({ id: 'd', publishDate: '2026-12-20', platform: 'LinkedIn' })
  ];
  const grid = buildInstagramGridPreview(items, 'c1');
  assert.deepEqual(grid.map(i => i.id), ['c', 'a']);
});

test('daily queue identifies due today, overdue publish, overdue work, and generates safe WhatsApp URL', () => {
  const items = [
    basePost({ id: 'today', publishDate: '2026-12-26', publishTime: '18:00', workflowStage: 'scheduled' }),
    basePost({ id: 'late-pub', publishDate: '2026-12-24', workflowStage: 'scheduled' }),
    basePost({ id: 'late-work', publishDate: '2026-12-29', dueDate: '2026-12-25', workflowStage: 'design' }),
    basePost({ id: 'pub-today', publishDate: '2026-12-26', workflowStage: 'published', status: 'published' })
  ];
  const queue = computeDailyQueueAndDelays(items, '2026-12-26');
  assert.deepEqual(queue.dueToday.map(i => i.id), ['today']);
  assert.deepEqual(queue.overduePublish.map(i => i.id), ['late-pub']);
  assert.deepEqual(queue.overdueWork.map(i => i.id), ['late-work']);
  assert.deepEqual(queue.publishedToday.map(i => i.id), ['pub-today']);

  const wa = buildPostWhatsAppUrl({
    item: items[0],
    phone: '01012345678',
    mode: 'approval',
    portalUrl: 'https://example.com/?portal=sm_cl_123456789012'
  });
  assert.ok(wa.startsWith('https://wa.me/201012345678?text='));
  assert.equal(sanitizeSocialUrl('javascript:alert(1)'), undefined);
  assert.equal(sanitizeSocialUrl('/api/chat/uploads/test.png'), '/api/chat/uploads/test.png');
});

test('ad campaign stats compute CPL and month-over-month deltas accurately', () => {
  const campaigns: SocialAdCampaign[] = [
    {
      id: 'a1', clientId: 'c1', clientName: 'ع', month: '2026-11', campaignName: 'نوفمبر',
      platform: 'Meta', budget: 10000, actualSpend: 8000, leadsCount: 100, currency: 'ج.م', status: 'completed', createdAt: ''
    },
    {
      id: 'a2', clientId: 'c1', clientName: 'ع', month: '2026-12', campaignName: 'ديسمبر',
      platform: 'Meta', budget: 12000, actualSpend: 10000, leadsCount: 200, currency: 'ج.م', status: 'active', createdAt: ''
    }
  ];
  const stats = computeAdCampaignStats(campaigns, 'c1', '2026-12');
  assert.equal(stats.cpl, 50);
  assert.equal(stats.prevCpl, 80);
  assert.equal(stats.cplDeltaPercent, -37);
  assert.equal(stats.leadsDeltaPercent, 100);
});

test('monthly performance report computes follower growth and ranks top 3 posts', () => {
  const metrics: SocialMonthlyMetrics[] = [
    { id: 'm1', clientId: 'c1', clientName: 'ع', month: '2026-11', followersStart: 1000, followersEnd: 1200, reach: 10000, engagement: 500, updatedAt: '' },
    { id: 'm2', clientId: 'c1', clientName: 'ع', month: '2026-12', followersStart: 1200, followersEnd: 1500, reach: 15000, engagement: 900, updatedAt: '' }
  ];
  const items = [
    basePost({ id: 'p1', metrics: { likes: 10, comments: 2 } }),
    basePost({ id: 'p2', metrics: { likes: 100, comments: 20, shares: 10 } }),
    basePost({ id: 'p3', metrics: { likes: 50, saves: 10 } }),
    basePost({ id: 'p4', metrics: { likes: 2 } })
  ];
  const rep = computeMonthlyPerformanceReport(items, metrics, 'c1', '2026-12');
  assert.equal(rep.followersGrowth, 300);
  assert.equal(rep.reachDeltaPercent, 50);
  assert.deepEqual(rep.topPosts.map(p => p.id), ['p2', 'p3', 'p1']);
});

test('social client profitability connects linked task timer minutes and hourly cost to package fee', () => {
  const team: TeamMember[] = [
    { id: 'u1', name: 'أحمد', role: 'Designer', email: '', avatar: '', status: 'online', accessLevel: 'employee', salary: 17600 } as unknown as TeamMember
  ];
  const tasks: Task[] = [
    {
      id: 't1',
      title: 'تصميم بوستات عميل سويفت',
      assignedToId: 'u1',
      timerAccumulatedMs: 10 * 60 * 60 * 1000, // 10 hours
      timeLogs: []
    } as unknown as Task
  ];
  const rows = computeSocialClientProfitability({
    clients: [],
    contracts: [],
    packages: [{
      id: 'pkg1', clientId: 'c1', clientName: 'عميل سويفت',
      postsTarget: 12, reelsTarget: 4, storiesTarget: 10, monthlyPackageFee: 5000, currency: 'ج.م', updatedAt: ''
    }],
    items: [basePost({ id: 'p1', linkedTaskIds: ['t1'] })],
    tasks,
    team,
    month: '2026-12'
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].totalHours, 10);
  // getMemberHourlyCost uses standard 160h/month (17600 / 160 = 110/h * 10h = 1100)
  assert.equal(rows[0].laborCost, 1100);
  assert.equal(rows[0].netProfit, 3900);
  assert.equal(rows[0].verdict, 'profitable');
});
