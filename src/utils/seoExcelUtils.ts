import * as XLSX from 'xlsx';
import type { SeoDailySheetEntry, SeoExcelSheetTemplate, TeamMember } from '../types/crm';
import { CANONICAL_CODE_OWNERS, resolveMemberPrimaryCanonicalId } from './userIdentity';

export const DEFAULT_SEO_DAILY_COLUMNS: string[] = [
  'اسم العميل / الموقع',
  'نوع المهمة (أون بيج / باك لينك / مقال / تقني)',
  'الرابط / الكلمات المفتاحية',
  'العدد / الكمية',
  'حالة التنفيذ',
  'ملاحظات اليوم'
];

export const createDefaultSeoExcelTemplate = (): SeoExcelSheetTemplate => ({
  id: 'seo-template-default',
  title: 'شيت التقرير اليومي لتيم السيو',
  columns: [...DEFAULT_SEO_DAILY_COLUMNS],
  sampleRows: [['', '', '', '', 'تم التنفيذ', '']],
  updatedAt: new Date().toISOString(),
  updatedBy: 'الإدارة'
});

export interface ParsedExcelSheetResult {
  sheetName: string;
  columns: string[];
  rows: string[][];
}

export const normalizeSheetRows = (rows: unknown[][], colCount: number): string[][] => {
  if (!Array.isArray(rows) || colCount <= 0) return [];
  const normalized: string[][] = [];
  for (const rawRow of rows) {
    if (!Array.isArray(rawRow)) continue;
    const cells: string[] = [];
    let hasValue = false;
    for (let c = 0; c < colCount; c++) {
      const cell = rawRow[c];
      const str = cell === null || cell === undefined ? '' : String(cell).trim();
      if (str !== '') hasValue = true;
      cells.push(str);
    }
    if (hasValue) {
      normalized.push(cells);
    }
  }
  return normalized;
};

export const parseExcelWorkbookBuffer = (
  buffer: ArrayBuffer | Uint8Array,
  _fileName?: string
): ParsedExcelSheetResult => {
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetNames = workbook.SheetNames || [];
  if (sheetNames.length === 0) {
    throw new Error('ملف الإكسيل لا يحتوي على أي أوراق عمل (Sheets)');
  }

  for (const name of sheetNames) {
    const sheet = workbook.Sheets[name];
    if (!sheet) continue;
    const rawGrid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
    // Find first non-empty row as header
    const headerRowIndex = rawGrid.findIndex(
      row => Array.isArray(row) && row.some(cell => String(cell ?? '').trim() !== '')
    );
    if (headerRowIndex < 0) continue;

    const rawHeader = rawGrid[headerRowIndex] || [];
    // Trim trailing empty columns
    let lastNonEmptyCol = -1;
    for (let i = 0; i < rawHeader.length; i++) {
      if (String(rawHeader[i] ?? '').trim() !== '') {
        lastNonEmptyCol = i;
      }
    }
    // Check body rows in case header row is shorter than data columns
    const bodyRaw = rawGrid.slice(headerRowIndex + 1);
    for (const r of bodyRaw) {
      if (!Array.isArray(r)) continue;
      for (let i = 0; i < r.length; i++) {
        if (String(r[i] ?? '').trim() !== '' && i > lastNonEmptyCol) {
          lastNonEmptyCol = i;
        }
      }
    }

    if (lastNonEmptyCol < 0) continue;

    const columns: string[] = [];
    for (let i = 0; i <= lastNonEmptyCol; i++) {
      const val = String(rawHeader[i] ?? '').trim();
      columns.push(val || `عمود ${i + 1}`);
    }

    const rows = normalizeSheetRows(bodyRaw, columns.length);
    return {
      sheetName: name,
      columns,
      rows
    };
  }

  throw new Error('شيت الإكسيل فارغ ولا يحتوي على أعمدة أو بيانات');
};

export const isUserInSeoTeam = (
  user: Partial<TeamMember> | null | undefined,
  seoTeamMemberIds: string[]
): boolean => {
  if (!user || !Array.isArray(seoTeamMemberIds) || seoTeamMemberIds.length === 0) {
    return false;
  }

  const uid = (user.id || '').trim().toLowerCase();
  const uname = (user.username || '').trim().toLowerCase();
  const primaryCanon = resolveMemberPrimaryCanonicalId(user);

  for (const selectedId of seoTeamMemberIds) {
    const cleanSel = (selectedId || '').trim().toLowerCase();
    if (!cleanSel) continue;

    if (uid && cleanSel === uid) return true;
    if (uname && cleanSel === uname) return true;
    if (primaryCanon && cleanSel === primaryCanon) return true;

    // Only match by canonical owner if member actually owns that canonical ID
    const owner = CANONICAL_CODE_OWNERS[cleanSel.toUpperCase()];
    if (owner && owner === primaryCanon) return true;
  }

  return false;
};

export const buildSeoDailyEntryWorkbook = (
  entry: Pick<SeoDailySheetEntry, 'date' | 'employeeName' | 'columns' | 'rows' | 'notes'>,
  _brandName: string = 'سويفت مايند'
): XLSX.WorkBook => {
  const cols = entry.columns && entry.columns.length > 0 ? entry.columns : DEFAULT_SEO_DAILY_COLUMNS;
  const rows = normalizeSheetRows(entry.rows || [], cols.length);
  const aoa: string[][] = [cols, ...(rows.length > 0 ? rows : [cols.map(() => '')])];

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  if (!ws['!views']) ws['!views'] = [];
  ws['!views'].push({ rightToLeft: true });

  const wb = XLSX.utils.book_new();
  const safeSheetName = `تقرير ${entry.employeeName}`.slice(0, 30);
  XLSX.utils.book_append_sheet(wb, ws, safeSheetName || 'تقرير السيو');
  return wb;
};

export const buildConsolidatedSeoDayWorkbook = (
  date: string,
  entries: SeoDailySheetEntry[],
  templateColumns: string[]
): XLSX.WorkBook => {
  const cols = templateColumns && templateColumns.length > 0 ? templateColumns : DEFAULT_SEO_DAILY_COLUMNS;
  const header = ['الموظف', 'التاريخ', 'الحالة', ...cols];
  const aoa: string[][] = [header];

  for (const entry of entries) {
    const statusLabel =
      entry.status === 'reviewed'
        ? 'تمت المراجعة'
        : entry.status === 'submitted'
        ? 'تم التسليم'
        : 'مسودة';
    const entryRows = normalizeSheetRows(entry.rows || [], cols.length);
    if (entryRows.length === 0) {
      aoa.push([entry.employeeName, entry.date || date, statusLabel, ...cols.map(() => '')]);
    } else {
      for (const r of entryRows) {
        aoa.push([entry.employeeName, entry.date || date, statusLabel, ...r]);
      }
    }
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  if (!ws['!views']) ws['!views'] = [];
  ws['!views'].push({ rightToLeft: true });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, `تقرير تيم السيو ${date}`.slice(0, 31));
  return wb;
};

export const exportSeoDailyEntryToExcel = (
  entry: SeoDailySheetEntry,
  brandName: string = 'سويفت مايند'
) => {
  const wb = buildSeoDailyEntryWorkbook(entry, brandName);
  const safeName = (entry.employeeName || 'seo').replace(/\s+/g, '_');
  XLSX.writeFile(wb, `${brandName}-تقرير-سيو-${safeName}-${entry.date}.xlsx`);
};

export const exportConsolidatedSeoDayToExcel = (
  date: string,
  entries: SeoDailySheetEntry[],
  templateColumns: string[],
  brandName: string = 'سويفت مايند'
) => {
  const wb = buildConsolidatedSeoDayWorkbook(date, entries, templateColumns);
  XLSX.writeFile(wb, `${brandName}-التقرير-اليومي-تيم-السيو-${date}.xlsx`);
};

export const exportSeoTemplateToExcel = (
  template: SeoExcelSheetTemplate,
  brandName: string = 'سويفت مايند'
) => {
  const cols = template.columns && template.columns.length > 0 ? template.columns : DEFAULT_SEO_DAILY_COLUMNS;
  const rows = normalizeSheetRows(template.sampleRows || [], cols.length);
  const aoa = [cols, ...(rows.length > 0 ? rows : [cols.map(() => '')])];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  if (!ws['!views']) ws['!views'] = [];
  ws['!views'].push({ rightToLeft: true });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'نموذج التقرير اليومي للسيو');
  XLSX.writeFile(wb, template.fileName || `${brandName}-نموذج-شيت-تيم-السيو.xlsx`);
};
