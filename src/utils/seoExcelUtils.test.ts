import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import type { SeoDailySheetEntry, TeamMember } from '../types/crm';
import {
  DEFAULT_SEO_DAILY_COLUMNS,
  parseExcelWorkbookBuffer,
  buildSeoDailyEntryWorkbook,
  buildConsolidatedSeoDayWorkbook,
  isUserInSeoTeam
} from './seoExcelUtils';

test('parseExcelWorkbookBuffer parses .xlsx header columns and data rows accurately', () => {
  const aoa = [
    ['اسم العميل', 'الرابط', 'عدد الباك لينك', 'ملاحظات'],
    ['شركة النور', 'https://alnoor.com', '15', 'تم التنفيذ بالكامل'],
    ['متجر الأفق', 'https://alofoq.com', '10', 'قيد المراجعة']
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'SEO Daily');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  const parsed = parseExcelWorkbookBuffer(buf, 'seo-report.xlsx');
  assert.equal(parsed.sheetName, 'SEO Daily');
  assert.deepEqual(parsed.columns, ['اسم العميل', 'الرابط', 'عدد الباك لينك', 'ملاحظات']);
  assert.equal(parsed.rows.length, 2);
  assert.deepEqual(parsed.rows[0], ['شركة النور', 'https://alnoor.com', '15', 'تم التنفيذ بالكامل']);
});

test('buildSeoDailyEntryWorkbook and buildConsolidatedSeoDayWorkbook round-trip cleanly via XLSX', () => {
  const entry: SeoDailySheetEntry = {
    id: '2026-12-16__user-1797259121122',
    date: '2026-12-16',
    employeeId: 'user-1797259121122',
    employeeName: 'abdullatif',
    columns: ['اسم العميل', 'المهمة', 'الرابط'],
    rows: [['شركة الخليج', 'بناء روابط', 'https://khaleej.example']],
    status: 'submitted',
    updatedAt: '2026-12-16T10:00:00Z'
  };

  const singleWb = buildSeoDailyEntryWorkbook(entry);
  const singleBuf = XLSX.write(singleWb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const parsedSingle = parseExcelWorkbookBuffer(singleBuf);
  assert.deepEqual(parsedSingle.columns, ['اسم العميل', 'المهمة', 'الرابط']);
  assert.deepEqual(parsedSingle.rows, [['شركة الخليج', 'بناء روابط', 'https://khaleej.example']]);

  const consolidatedWb = buildConsolidatedSeoDayWorkbook('2026-12-16', [entry], DEFAULT_SEO_DAILY_COLUMNS);
  const consBuf = XLSX.write(consolidatedWb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const parsedCons = parseExcelWorkbookBuffer(consBuf);
  assert.equal(parsedCons.columns[0], 'الموظف');
  assert.equal(parsedCons.rows[0][0], 'abdullatif');
  assert.equal(parsedCons.rows[0][2], 'تم التسليم');
});

test('isUserInSeoTeam strictly isolates members selected by admin even with stale codes', () => {
  const abdullatif = {
    id: 'user-1797259121122',
    name: 'abdullatif',
    username: 'abdullatif',
    employeeCode: 'SM-110'
  } as TeamMember;

  const amira = {
    id: 'user-amira',
    name: 'Amira',
    username: 'Amira2',
    employeeCode: 'SM-110'
  } as TeamMember;

  assert.equal(isUserInSeoTeam(abdullatif, ['user-1797259121122', 'user-eman']), true);
  assert.equal(isUserInSeoTeam(amira, ['user-1797259121122', 'user-eman']), false);
  assert.equal(isUserInSeoTeam(abdullatif, ['user-amira']), false);
});
