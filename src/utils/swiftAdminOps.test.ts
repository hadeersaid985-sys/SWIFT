import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildContentCalendarSummary,
  buildPublicPortalContentItems,
  buildQuarterlyAccountantPackage,
  getQuarterDateRange,
  sanitizeSafeExternalUrl,
  summarizeClientRevisions
} from './swiftAdminOps.ts';

test('getQuarterDateRange returns accurate boundaries for Q1-Q4', () => {
  const q1 = getQuarterDateRange(2026, 1);
  assert.equal(q1.startDate, '2026-01-01');
  assert.equal(q1.endDate, '2026-03-31');
  assert.deepEqual(q1.months, ['2026-01', '2026-02', '2026-03']);

  const q4 = getQuarterDateRange(2026, 4);
  assert.equal(q4.startDate, '2026-10-01');
  assert.equal(q4.endDate, '2026-12-31');
  assert.deepEqual(q4.months, ['2026-10', '2026-11', '2026-12']);
});

test('buildQuarterlyAccountantPackage aggregates revenues, expenses, payrolls, method breakdown and taxes', () => {
  const pkg = buildQuarterlyAccountantPackage({
    year: 2026,
    quarter: 4,
    vatRatePercent: 14,
    withholdingRatePercent: 1,
    contracts: [
      {
        id: 'c1',
        clientId: 'cl-1',
        clientName: 'عميل أ',
        companyName: 'شركة النور',
        serviceTitle: 'SEO',
        contractTotalValue: 30000,
        currency: 'ج.م',
        totalPaidAmount: 20000,
        remainingBalance: 10000,
        contractStartDate: '2026-10-01',
        paymentPlan: 'دفعتين',
        paymentStatus: 'متبقي مبالغ',
        createdAt: '2026-10-01',
        payments: [
          {
            id: 'p1',
            clientContractId: 'c1',
            clientName: 'عميل أ',
            amount: 20000,
            currency: 'ج.م',
            paymentDate: '2026-10-15',
            paymentMethod: 'تحويل بنكي',
            createdAt: '2026-10-15'
          },
          {
            id: 'p-old',
            clientContractId: 'c1',
            clientName: 'عميل أ',
            amount: 5000,
            currency: 'ج.م',
            paymentDate: '2026-08-01', // outside Q4
            paymentMethod: 'كاش نقدياً',
            createdAt: '2026-08-01'
          }
        ]
      }
    ],
    companyExpenses: [
      {
        id: 'e1',
        title: 'إيجار المكتب',
        category: 'إيجار ومقر',
        amount: 6000,
        currency: 'ج.م',
        date: '2026-11-01',
        paymentMethod: 'كاش نقدياً',
        createdAt: '2026-11-01'
      } as any
    ],
    monthlyPayrolls: [
      {
        id: 'pr1',
        month: '2026-10',
        memberId: 'u1',
        memberName: 'أحمد',
        baseSalary: 5000,
        salaryCurrency: 'ج.م',
        allowances: 0,
        bonus: 500,
        attendedDays: 22,
        absentDays: 0,
        lateMinutes: 0,
        absenceDeduction: 0,
        delayDeduction: 0,
        otherDeductions: 0,
        totalDeductions: 0,
        netPayable: 5500,
        paymentStatus: 'paid',
        paymentMethod: 'تحويل بنكي'
      }
    ]
  });

  assert.equal(pkg.totals.totalCollectedRevenue, 20000);
  assert.equal(pkg.totals.totalExpenses, 6000);
  assert.equal(pkg.totals.totalPayroll, 5500);
  assert.equal(pkg.totals.netBeforeTax, 8500);
  // Output VAT = 20000 * 14% = 2800; Input VAT = 6000 * 14% = 840; Net VAT = 1960
  assert.equal(pkg.totals.estimatedVatOutput, 2800);
  assert.equal(pkg.totals.estimatedVatInput, 840);
  assert.equal(pkg.totals.netVatPayable, 1960);
  assert.equal(pkg.totals.estimatedWithholdingTax, 200);
  assert.equal(pkg.totals.netAfterTax, 6340);
  assert.ok(pkg.paymentMethodBreakdown.some(b => b.method === 'تحويل بنكي / إنستاباي'));
  assert.ok(pkg.paymentMethodBreakdown.some(b => b.method === 'كاش نقدياً'));
});

test('summarizeClientRevisions flags near limit, over limit, and calculates extra fees cleanly', () => {
  const summary = summarizeClientRevisions({
    clientId: 'cl-1',
    month: '2026-12',
    config: { clientId: 'cl-1', clientName: 'عميل أ', monthlyLimit: 2, extraRevisionFee: 300, currency: 'ج.م', updatedAt: '' },
    requests: [
      { id: 'r1', clientId: 'cl-1', clientName: 'عميل أ', month: '2026-12', date: '2026-12-02', title: 'تعديل 1', category: 'تصميم', requestedVia: 'واتساب', status: 'done', createdAt: '' },
      { id: 'r2', clientId: 'cl-1', clientName: 'عميل أ', month: '2026-12', date: '2026-12-05', title: 'تعديل 2', category: 'تصميم', requestedVia: 'واتساب', status: 'done', createdAt: '' },
      { id: 'r3', clientId: 'cl-1', clientName: 'عميل أ', month: '2026-12', date: '2026-12-09', title: 'تعديل 3 إضافي', category: 'محتوى', requestedVia: 'بوابة العميل', status: 'pending', createdAt: '' },
      { id: 'r4', clientId: 'cl-1', clientName: 'عميل أ', month: '2026-12', date: '2026-12-10', title: 'تعديل معفى', category: 'محتوى', requestedVia: 'مكالمة', status: 'waived', createdAt: '' },
      { id: 'r-other', clientId: 'cl-2', clientName: 'عميل ب', month: '2026-12', date: '2026-12-10', title: 'آخر', category: 'فيديو', requestedVia: 'واتساب', status: 'pending', createdAt: '' }
    ]
  });

  assert.equal(summary.usedCount, 3);
  assert.equal(summary.remainingCount, 0);
  assert.equal(summary.extraCount, 1);
  assert.equal(summary.isOverLimit, true);
  assert.equal(summary.suggestedExtraFeeTotal, 300);
});

test('sanitizeSafeExternalUrl blocks javascript and data URLs', () => {
  assert.equal(sanitizeSafeExternalUrl('javascript:alert(1)'), undefined);
  assert.equal(sanitizeSafeExternalUrl('data:text/html,<h1>x</h1>'), undefined);
  assert.equal(sanitizeSafeExternalUrl('example.com/login'), 'https://example.com/login');
  assert.equal(sanitizeSafeExternalUrl('https://drive.google.com/file/123'), 'https://drive.google.com/file/123');
});

test('buildPublicPortalContentItems hides drafts and isolates client items', () => {
  const result = buildPublicPortalContentItems(
    [
      {
        id: 'cc1', clientId: 'cl-1', clientName: 'أ', month: '2026-12', publishDate: '2026-12-15',
        contentType: 'post', platform: 'Instagram', title: 'بوست 1', captionOrBrief: 'نص', status: 'awaiting_approval',
        mediaUrl: 'javascript:alert(1)', createdAt: ''
      },
      {
        id: 'cc2', clientId: 'cl-1', clientName: 'أ', month: '2026-12', publishDate: '2026-12-18',
        contentType: 'article', platform: 'SEO', title: 'مسودة داخلية', captionOrBrief: 'سر', status: 'draft',
        createdAt: ''
      },
      {
        id: 'cc3', clientId: 'cl-2', clientName: 'ب', month: '2026-12', publishDate: '2026-12-19',
        contentType: 'reel', platform: 'TikTok', title: 'عميل آخر', captionOrBrief: 'x', status: 'approved',
        createdAt: ''
      }
    ],
    'cl-1'
  );

  assert.equal(result.length, 1);
  assert.equal(result[0].id, 'cc1');
  assert.equal(result[0].mediaUrl, undefined);

  const summary = buildContentCalendarSummary([
    { id: '1', clientId: 'cl-1', clientName: 'أ', month: '2026-12', publishDate: '2026-12-15', contentType: 'post', platform: 'IG', title: 'a', captionOrBrief: '', status: 'awaiting_approval', createdAt: '' },
    { id: '2', clientId: 'cl-1', clientName: 'أ', month: '2026-12', publishDate: '2026-12-16', contentType: 'post', platform: 'IG', title: 'b', captionOrBrief: '', status: 'approved', createdAt: '' }
  ]);
  assert.equal(summary.awaitingApproval, 1);
  assert.equal(summary.approved, 1);
});
