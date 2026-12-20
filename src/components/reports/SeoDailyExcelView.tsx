import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  FileSpreadsheet,
  Upload,
  Download,
  Plus,
  Trash2,
  Check,
  CheckCircle2,
  Users,
  Calendar,
  Save,
  Send,
  RotateCcw,
  Settings,
  AlertCircle,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Copy,
  Link2,
  ExternalLink,
  Layers,
  ListTodo,
  Clock,
  ArrowDownToLine,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { SeoDailySheetEntry, TeamMember } from '../../types/crm';
import {
  SEO_SYSTEM_TASKS_COLUMNS,
  createDefaultSeoExcelTemplate,
  parseExcelWorkbookBuffer,
  normalizeSheetRows,
  exportSeoDailyEntryToExcel,
  exportConsolidatedSeoDayToExcel,
  exportSeoTemplateToExcel,
  exportSeoSystemTasksToExcel,
  exportFullSeoDualWorkbook,
  buildSeoDailySystemTaskRows,
  mapSystemTasksToTemplateRows,
  isUserInSeoTeam,
  resolveSeoViewRole,
  getSeoRolePermissions,
  buildConsolidatedDailyRows
} from '../../utils/seoExcelUtils';
import { resolveMemberPrimaryCanonicalId } from '../../utils/userIdentity';
import { getSystemDateString } from '../../utils/timeUtils';

const createEmptyRow = (colCount: number): string[] =>
  Array.from({ length: Math.max(1, colCount) }, () => '');

const padRowToCols = (row: string[], colCount: number): string[] =>
  Array.from({ length: Math.max(1, colCount) }, (_, idx) => row[idx] ?? '');

const sanitizeSheetUrl = (raw: string): string => {
  const clean = raw.trim();
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) return clean;
  return `https://${clean}`;
};

export const SeoDailyExcelView: React.FC = () => {
  const {
    tasks,
    team,
    currentUser,
    isManager,
    brandConfig,
    seoTeamMemberIds,
    seoExcelTemplate,
    seoDailyEntries,
    isCurrentUserInSeoTeam,
    updateSeoTeamMembers,
    saveSeoExcelTemplate,
    saveSeoDailyEntry,
    reviewSeoDailyEntry
  } = useCRM();

  const brandName = brandConfig?.brandName || 'سويفت مايند';
  const [selectedDate, setSelectedDate] = useState<string>(() => getSystemDateString());
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Admin navigation & state
  const [adminSubSection, setAdminSubSection] = useState<
    'reports' | 'system_tasks_sheet' | 'team_and_sheet'
  >('reports');
  const [showAdminSheetEditor, setShowAdminSheetEditor] = useState<boolean>(true);
  const [selectedEmployeeFilter, setSelectedEmployeeFilter] = useState<string>('all');
  const [systemTasksMode, setSystemTasksMode] = useState<'day_activity' | 'all_active'>('day_activity');
  const [systemTasksMemberFilter, setSystemTasksMemberFilter] = useState<string>('all');

  // Employee navigation (Sheet 1 vs Sheet 2)
  const [employeeActiveSheet, setEmployeeActiveSheet] = useState<'my_sheet' | 'my_system_tasks'>('my_sheet');

  // SEO Leader navigation (defaults directly to consolidated team sheet)
  const [leaderActiveSection, setLeaderActiveSection] = useState<
    'consolidated_sheet' | 'team_system_tasks' | 'my_sheet'
  >('consolidated_sheet');

  const seoRole = useMemo(
    () => resolveSeoViewRole(currentUser, isManager, seoTeamMemberIds),
    [currentUser, isManager, seoTeamMemberIds]
  );
  const seoPerms = useMemo(() => getSeoRolePermissions(seoRole), [seoRole]);
  const isSeoLeaderView = seoRole === 'seo_leader';

  // Template inputs
  const [templateTitleInput, setTemplateTitleInput] = useState<string>(seoExcelTemplate.title);
  const [templateColumnsInput, setTemplateColumnsInput] = useState<string[]>(seoExcelTemplate.columns);
  const [sheetUrlInput, setSheetUrlInput] = useState<string>(seoExcelTemplate.sheetUrl || '');
  const [newColumnInput, setNewColumnInput] = useState<string>('');
  const [adminCommentsDraft, setAdminCommentsDraft] = useState<Record<string, string>>({});

  // Interactive Sheet 1 draft rows (shared for both Employee & Admin's own added sheet)
  const [draftRows, setDraftRows] = useState<string[][]>([
    createEmptyRow(seoExcelTemplate.columns.length)
  ]);
  const [draftNotes, setDraftNotes] = useState<string>('');

  const adminFileInputRef = useRef<HTMLInputElement>(null);
  const adminQuickUploadRef = useRef<HTMLInputElement>(null);
  const employeeFileInputRef = useRef<HTMLInputElement>(null);

  const showToast = (msg: string) => {
    setErrorMsg(null);
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const showError = (msg: string) => {
    setErrorMsg(msg);
    setTimeout(() => setErrorMsg(null), 5000);
  };

  useEffect(() => {
    setTemplateTitleInput(seoExcelTemplate.title);
    setSheetUrlInput(seoExcelTemplate.sheetUrl || '');
    setTemplateColumnsInput(
      seoExcelTemplate.columns && seoExcelTemplate.columns.length > 0
        ? seoExcelTemplate.columns
        : createDefaultSeoExcelTemplate().columns
    );
  }, [seoExcelTemplate]);

  const activeColumns = useMemo(
    () =>
      seoExcelTemplate.columns && seoExcelTemplate.columns.length > 0
        ? seoExcelTemplate.columns
        : createDefaultSeoExcelTemplate().columns,
    [seoExcelTemplate.columns]
  );

  // Eligible non-admin employees (plus any currently selected)
  const assignableMembers = useMemo(
    () => team.filter(m => m.accessLevel !== 'admin' || seoTeamMemberIds.includes(m.id)),
    [team, seoTeamMemberIds]
  );

  // Selected SEO team members
  const selectedSeoMembers = useMemo(
    () => team.filter(m => isUserInSeoTeam(m, seoTeamMemberIds)),
    [team, seoTeamMemberIds]
  );

  // Helper to match a member's entry on selectedDate safely
  const findMemberEntryForDate = (member: TeamMember, date: string): SeoDailySheetEntry | undefined => {
    const memberCanon = resolveMemberPrimaryCanonicalId(member);
    return seoDailyEntries.find(
      e =>
        e.date === date &&
        (e.employeeId === member.id ||
          (memberCanon && resolveMemberPrimaryCanonicalId({ id: e.employeeId }) === memberCanon))
    );
  };

  // Current logged-in user's own entry for selectedDate (works for both SEO employee & Admin's own sheet)
  const myCurrentEntry = useMemo(
    () => (currentUser ? findMemberEntryForDate(currentUser, selectedDate) : undefined),
    [seoDailyEntries, currentUser, selectedDate]
  );

  // Sync draftRows when switching date, template sampleRows, or receiving saved entry
  useEffect(() => {
    const colsCount = activeColumns.length;
    if (myCurrentEntry) {
      const mapped = (myCurrentEntry.rows || []).map(r => padRowToCols(r, colsCount));
      setDraftRows(mapped.length > 0 ? mapped : [createEmptyRow(colsCount)]);
      setDraftNotes(myCurrentEntry.notes || '');
    } else {
      const sample = (seoExcelTemplate.sampleRows || []).map(r => padRowToCols(r, colsCount));
      setDraftRows(sample.length > 0 ? sample : [createEmptyRow(colsCount)]);
      setDraftNotes('');
    }
  }, [
    selectedDate,
    myCurrentEntry?.id,
    myCurrentEntry?.updatedAt,
    activeColumns.length,
    seoExcelTemplate.updatedAt
  ]);

  // System Tasks Aggregation (Sheet 2)
  const adminSystemTasksTargetMembers = useMemo(() => {
    if (systemTasksMemberFilter === 'all') {
      return selectedSeoMembers;
    }
    return selectedSeoMembers.filter(m => m.id === systemTasksMemberFilter);
  }, [selectedSeoMembers, systemTasksMemberFilter]);

  const adminSystemTasksSummary = useMemo(
    () =>
      buildSeoDailySystemTaskRows(
        tasks,
        adminSystemTasksTargetMembers,
        selectedDate,
        systemTasksMode
      ),
    [tasks, adminSystemTasksTargetMembers, selectedDate, systemTasksMode]
  );

  const adminSystemDayCount = useMemo(
    () => buildSeoDailySystemTaskRows(tasks, selectedSeoMembers, selectedDate, 'day_activity').stats.total,
    [tasks, selectedSeoMembers, selectedDate]
  );

  const adminSystemAllCount = useMemo(
    () => buildSeoDailySystemTaskRows(tasks, selectedSeoMembers, selectedDate, 'all_active').stats.total,
    [tasks, selectedSeoMembers, selectedDate]
  );

  const mySystemTasksSummary = useMemo(
    () =>
      currentUser
        ? buildSeoDailySystemTaskRows(tasks, [currentUser], selectedDate, systemTasksMode)
        : {
            rows: [],
            aoaRows: [],
            stats: { total: 0, completed: 0, inProgress: 0, pending: 0, totalMinutes: 0 }
          },
    [tasks, currentUser, selectedDate, systemTasksMode]
  );

  // Admin: toggle SEO team member
  const handleToggleSeoMember = (member: TeamMember) => {
    const isSelected = isUserInSeoTeam(member, seoTeamMemberIds);
    const nextIds = isSelected
      ? seoTeamMemberIds.filter(id => id !== member.id && id !== resolveMemberPrimaryCanonicalId(member))
      : [...seoTeamMemberIds, member.id];
    updateSeoTeamMembers(nextIds);
    showToast(
      isSelected
        ? `تمت إزالة ${member.name} من خانة تيم السيو`
        : `تمت إضافة ${member.name} لخانة تيم السيو وتفعيل شيت التقرير اليومي في حسابه ✅`
    );
  };

  // Admin: upload Excel file as "الشيت بتاعي" (preserves columns + up to 200 rows)
  const handleAdminUploadExcelTemplate = async (
    e: React.ChangeEvent<HTMLInputElement>,
    source: 'quick' | 'settings' = 'settings'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseExcelWorkbookBuffer(buf, file.name);
      const uploadedRows = parsed.rows.slice(0, 200);
      const nextTemplate = {
        id: seoExcelTemplate.id || 'seo-template-default',
        title: parsed.sheetName || file.name.replace(/\.[^/.]+$/, '') || 'شيت التقرير اليومي لتيم السيو',
        fileName: file.name,
        sheetUrl: seoExcelTemplate.sheetUrl || '',
        columns: parsed.columns,
        sampleRows: uploadedRows.length > 0 ? uploadedRows : [createEmptyRow(parsed.columns.length)],
        updatedAt: new Date().toISOString(),
        updatedBy: currentUser?.name || 'الإدارة'
      };
      saveSeoExcelTemplate(nextTemplate);

      const paddedForEditor =
        uploadedRows.length > 0
          ? uploadedRows.map(r => padRowToCols(r, parsed.columns.length))
          : [createEmptyRow(parsed.columns.length)];
      setDraftRows(paddedForEditor);
      setShowAdminSheetEditor(true);

      showToast(
        `تمت إضافة شيت "${file.name}" (${parsed.columns.length} عمود • ${uploadedRows.length} صف) بنجاح 📊`
      );
    } catch (err: any) {
      showError(err?.message || 'تعذر قراءة ملف الإكسيل، تأكد من أن الملف بصيغة .xlsx أو .xls أو .csv');
    } finally {
      if (source === 'quick' && adminQuickUploadRef.current) adminQuickUploadRef.current.value = '';
      if (source === 'settings' && adminFileInputRef.current) adminFileInputRef.current.value = '';
    }
  };

  // Admin: save external Google Sheet / Excel Online URL
  const handleSaveSheetUrl = (clearUrl = false) => {
    const normalizedUrl = clearUrl ? '' : sanitizeSheetUrl(sheetUrlInput);
    saveSeoExcelTemplate({
      ...seoExcelTemplate,
      sheetUrl: normalizedUrl
    });
    if (clearUrl) {
      setSheetUrlInput('');
      showToast('تم إزالة رابط الشيت الخارجي');
    } else if (normalizedUrl) {
      showToast('تم حفظ رابط الشيت الخاص بك ومشاركته مع تيم السيو 🔗');
    } else {
      showToast('تم تحديث رابط الشيت');
    }
  };

  // Admin: add manual column
  const handleAddTemplateColumn = () => {
    const clean = newColumnInput.trim();
    if (!clean) return;
    setTemplateColumnsInput(prev => [...prev, clean]);
    setNewColumnInput('');
  };

  const handleSaveTemplateChanges = () => {
    const cleanedCols = templateColumnsInput.map(c => c.trim()).filter(Boolean);
    if (cleanedCols.length === 0) {
      showError('يجب أن يحتوي الشيت على عمود واحد على الأقل');
      return;
    }
    saveSeoExcelTemplate({
      ...seoExcelTemplate,
      title: templateTitleInput.trim() || 'شيت التقرير اليومي لتيم السيو',
      sheetUrl: sanitizeSheetUrl(sheetUrlInput),
      columns: cleanedCols
    });
    showToast('تم حفظ تعديلات أعمدة وعنوان الشيت بنجاح ✅');
  };

  const handleResetDefaultTemplate = () => {
    const def = createDefaultSeoExcelTemplate();
    saveSeoExcelTemplate({
      ...def,
      updatedBy: currentUser?.name || 'الإدارة'
    });
    showToast('تمت استعادة الأعمدة الافتراضية لشيت تيم السيو');
  };

  // Employee (or Admin): import filled Excel rows directly into active Sheet 1 grid
  const handleImportRowsIntoGrid = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseExcelWorkbookBuffer(buf, file.name);
      if (parsed.rows.length === 0) {
        showError('الملف المرفوع لا يحتوي على صفوف بيانات تحت العناوين');
        return;
      }
      const alignedRows = parsed.rows.slice(0, 200).map(r => padRowToCols(r, activeColumns.length));
      setDraftRows(alignedRows);
      showToast(`تم استيراد ${alignedRows.length} صف من ملف "${file.name}" إلى الشيت ✅`);
    } catch (err: any) {
      showError(err?.message || 'تعذر قراءة ملف الإكسيل');
    } finally {
      if (employeeFileInputRef.current) employeeFileInputRef.current.value = '';
    }
  };

  const handleCellChange = (rowIndex: number, colIndex: number, value: string) => {
    setDraftRows(prev =>
      prev.map((row, rIdx) => {
        if (rIdx !== rowIndex) return row;
        const padded = padRowToCols(row, activeColumns.length);
        padded[colIndex] = value;
        return padded;
      })
    );
  };

  const handleAddRow = () => {
    setDraftRows(prev => [...prev, createEmptyRow(activeColumns.length)]);
  };

  const handleDuplicateRow = (rowIndex: number) => {
    setDraftRows(prev => {
      const target = prev[rowIndex] ? [...prev[rowIndex]] : createEmptyRow(activeColumns.length);
      const next = [...prev];
      next.splice(rowIndex + 1, 0, target);
      return next;
    });
  };

  const handleDeleteRow = (rowIndex: number) => {
    setDraftRows(prev => {
      if (prev.length <= 1) return [createEmptyRow(activeColumns.length)];
      return prev.filter((_, idx) => idx !== rowIndex);
    });
  };

  // Pull daily tasks from System Tasks (Sheet 2) into Sheet 1 interactive grid
  const handlePullSystemTasksIntoSheet1 = () => {
    const sourceRows = isManager ? adminSystemTasksSummary.rows : mySystemTasksSummary.rows;
    if (sourceRows.length === 0) {
      showError(
        `لا توجد تاسكات مسجلة على السيستم ${
          systemTasksMode === 'day_activity' ? `لتاريخ ${selectedDate}` : 'حالياً'
        }. يمكنك تبديل الفلتر إلى "كل تاسكات تيم السيو".`
      );
      return;
    }

    const mappedNewRows = mapSystemTasksToTemplateRows(sourceRows, activeColumns).map(r =>
      padRowToCols(r, activeColumns.length)
    );

    setDraftRows(prev => {
      const nonEmptyExisting = prev.filter(r => r.some(cell => cell.trim() !== ''));
      const existingSignatures = new Set(nonEmptyExisting.map(r => r.join('||')));
      const freshRows = mappedNewRows.filter(r => !existingSignatures.has(r.join('||')));
      if (freshRows.length === 0) {
        return nonEmptyExisting.length > 0 ? nonEmptyExisting : mappedNewRows;
      }
      return [...nonEmptyExisting, ...freshRows];
    });

    showToast(`تم سحب ${mappedNewRows.length} تاسك من السيستم إلى الشيت بنجاح 📥`);
  };

  // Save Sheet 1 entry (works for both Employee & Admin)
  const handleSaveSheet1Entry = (submitStatus: 'draft' | 'submitted') => {
    if (!currentUser) return;
    const cleanedRows = normalizeSheetRows(draftRows, activeColumns.length);
    if (submitStatus === 'submitted' && cleanedRows.length === 0) {
      showError('يرجى تعبئة صف واحد على الأقل قبل تسليم الشيت');
      return;
    }

    const entry: SeoDailySheetEntry = {
      id: `${selectedDate}__${currentUser.id}`,
      date: selectedDate,
      employeeId: currentUser.id,
      employeeName: currentUser.name,
      employeeAvatar: currentUser.avatar,
      columns: [...activeColumns],
      rows: cleanedRows.length > 0 ? cleanedRows : [createEmptyRow(activeColumns.length)],
      notes: draftNotes.trim(),
      status: submitStatus,
      submittedAt: submitStatus === 'submitted' ? new Date().toISOString() : myCurrentEntry?.submittedAt,
      updatedAt: new Date().toISOString(),
      adminComment: myCurrentEntry?.adminComment,
      reviewedAt: myCurrentEntry?.reviewedAt,
      reviewedBy: myCurrentEntry?.reviewedBy
    };

    saveSeoDailyEntry(entry);
    showToast(
      isManager
        ? `تم حفظ الشيت الخاص بك ليوم ${selectedDate} بنجاح ✅`
        : submitStatus === 'submitted'
        ? `تم تسليم تقرير يوم ${selectedDate} بنجاح وإتاحته للإدارة ✅`
        : `تم حفظ مسودة تقرير يوم ${selectedDate} بنجاح 💾`
    );
  };

  // Admin: statistics for selected date
  const dateEntries = useMemo(() => {
    return selectedSeoMembers.map(member => ({
      member,
      entry: findMemberEntryForDate(member, selectedDate)
    }));
  }, [selectedSeoMembers, seoDailyEntries, selectedDate]);

  const submittedCount = dateEntries.filter(
    item => item.entry && (item.entry.status === 'submitted' || item.entry.status === 'reviewed')
  ).length;
  const draftCount = dateEntries.filter(
    item => item.entry && item.entry.status === 'draft'
  ).length;
  const missingCount = dateEntries.filter(item => !item.entry).length;

  const filteredDateEntries = useMemo(() => {
    if (selectedEmployeeFilter === 'all') return dateEntries;
    return dateEntries.filter(item => item.member.id === selectedEmployeeFilter);
  }, [dateEntries, selectedEmployeeFilter]);

  const consolidatedDailyRows = useMemo(
    () => buildConsolidatedDailyRows(selectedDate, filteredDateEntries, activeColumns),
    [selectedDate, filteredDateEntries, activeColumns]
  );

  const recentTeamReportDates = useMemo(() => {
    const memberIds = new Set(selectedSeoMembers.map(m => m.id));
    const memberCanons = new Set(
      selectedSeoMembers.map(m => resolveMemberPrimaryCanonicalId(m)).filter(Boolean)
    );
    const dates = new Set<string>();
    for (const entry of seoDailyEntries) {
      if (!entry?.date) continue;
      const eCanon = resolveMemberPrimaryCanonicalId({ id: entry.employeeId });
      if (memberIds.has(entry.employeeId) || (eCanon && memberCanons.has(eCanon))) {
        dates.add(entry.date);
      }
    }
    return Array.from(dates).sort((a, b) => b.localeCompare(a)).slice(0, 8);
  }, [seoDailyEntries, selectedSeoMembers]);

  const buildConsolidatedEntriesForExport = (): SeoDailySheetEntry[] => {
    const entries: SeoDailySheetEntry[] = dateEntries.map(({ member, entry }) =>
      entry || {
        id: `${selectedDate}__${member.id}`,
        date: selectedDate,
        employeeId: member.id,
        employeeName: member.name,
        employeeAvatar: member.avatar,
        columns: activeColumns,
        rows: [],
        status: 'draft',
        updatedAt: new Date().toISOString()
      }
    );

    if (isManager && currentUser) {
      const adminAlreadyIncluded = entries.some(e => e.employeeId === currentUser.id);
      const adminDraftCleaned = normalizeSheetRows(draftRows, activeColumns.length);
      if (!adminAlreadyIncluded && (myCurrentEntry || adminDraftCleaned.length > 0)) {
        entries.unshift(
          myCurrentEntry || {
            id: `${selectedDate}__${currentUser.id}`,
            date: selectedDate,
            employeeId: currentUser.id,
            employeeName: `${currentUser.name} (شيت الإدارة)`,
            employeeAvatar: currentUser.avatar,
            columns: activeColumns,
            rows: adminDraftCleaned,
            notes: draftNotes,
            status: 'submitted',
            updatedAt: new Date().toISOString()
          }
        );
      }
    }

    return entries;
  };

  const myRecentEntries = useMemo(() => {
    if (!currentUser) return [];
    const myCanon = resolveMemberPrimaryCanonicalId(currentUser);
    return seoDailyEntries
      .filter(
        e =>
          e.employeeId === currentUser.id ||
          (myCanon && resolveMemberPrimaryCanonicalId({ id: e.employeeId }) === myCanon)
      )
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
      .slice(0, 7);
  }, [seoDailyEntries, currentUser]);

  // Security guard: unauthorized employees cannot view SEO report page
  if (!seoPerms.canAccessModule && !isManager && !isCurrentUserInSeoTeam) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center max-w-xl mx-auto mt-6 space-y-3">
        <ShieldCheck className="w-12 h-12 text-slate-400 mx-auto" />
        <h2 className="text-base font-black text-slate-900">قسم مخصص لأعضاء تيم السيو فقط</h2>
        <p className="text-xs text-slate-500">
          لم يتم إضافتك لقائمة فريق السيو من قبل الإدارة. تواصل مع الإدارة لتفعيل خانة التقرير اليومي الخاصة بك.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-xs relative pb-10">
      {/* Toast / Error Banners */}
      {toastMessage && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl flex items-center gap-2 text-xs font-bold border border-emerald-500/40">
          <Check className="w-4 h-4 text-emerald-400 stroke-[3]" />
          <span>{toastMessage}</span>
        </div>
      )}
      {errorMsg && (
        <div className="bg-rose-50 border border-rose-300 text-rose-900 px-4 py-2.5 rounded-xl flex items-center gap-2 font-bold">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Top Hero Header */}
      <div className="bg-gradient-to-l from-slate-900 via-emerald-950 to-teal-900 text-white rounded-2xl p-4 sm:p-5 border border-emerald-700/40 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-3 bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 rounded-xl shrink-0">
            <FileSpreadsheet className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base sm:text-lg font-black tracking-tight">
                {isManager
                  ? 'شيت تيم السيو + تجميع التاسكات اليومية'
                  : isSeoLeaderView
                  ? 'الشيت المجمع لتيم السيو — لوحة ليدر السيو'
                  : 'الشيت اليومي لتيم السيو — تقريرك الخاص'}
              </h1>
              {isSeoLeaderView && (
                <span className="text-[10px] bg-amber-400/25 text-amber-200 border border-amber-300/40 px-2.5 py-0.5 rounded-full font-black">
                  ليدر تيم السيو
                </span>
              )}
              <span className="text-[10px] bg-emerald-500/25 text-emerald-200 border border-emerald-400/30 px-2.5 py-0.5 rounded-full font-bold">
                {seoPerms.canViewConsolidatedTeamSheet
                  ? `${selectedSeoMembers.length} موظف في تيم السيو`
                  : 'شيتك الخاص فقط'}
              </span>
            </div>
            <p className="text-[11px] text-emerald-100/85 mt-1 leading-relaxed">
              {isManager
                ? 'الشيت الأول: أضف شيت الإكسيل الخاص بك أو رابط Google Sheet واملأه وتابع الفريق. الشيت الثاني: يجمع تلقائياً كل التاسكات اليومية من السيستم.'
                : isSeoLeaderView
                ? 'بصفتك ليدر تيم السيو، يمكنك متابعة وتصدير الشيت المجمع لجميع أعضاء الفريق وتاسكاتهم اليومية من السيستم، بالإضافة إلى تسجيل تقريرك اليومي.'
                : 'سجّل إنجازاتك اليومية في الشيت المعتمد أو راجع واسحب تاسكاتك اليومية من السيستم.'}
            </p>
          </div>
        </div>

        {/* Date Selector & Dual/Consolidated Exports */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 bg-white/10 border border-white/20 rounded-xl px-3 py-1.5">
            <Calendar className="w-4 h-4 text-emerald-300 shrink-0" />
            <span className="text-[11px] text-emerald-100 font-bold">تاريخ التقرير:</span>
            <input
              type="date"
              value={selectedDate}
              onChange={e => setSelectedDate(e.target.value)}
              className="bg-transparent text-white font-mono font-bold text-xs focus:outline-none cursor-pointer"
            />
          </div>

          {seoPerms.canExportConsolidatedTeam && (
            <>
              <button
                type="button"
                onClick={() => {
                  const entriesForExport = buildConsolidatedEntriesForExport();
                  exportFullSeoDualWorkbook(
                    selectedDate,
                    entriesForExport,
                    activeColumns,
                    adminSystemTasksSummary.rows,
                    brandName
                  );
                  showToast(`تم تصدير ملف الإكسيل الشامل (الشيتين معاً) ليوم ${selectedDate} 📑`);
                }}
                className="px-3.5 py-2 bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black rounded-xl transition-all cursor-pointer flex items-center gap-1.5 shadow-sm"
              >
                <Layers className="w-4 h-4" />
                <span>تصدير الشيتين معاً (.xlsx)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const entriesForExport = buildConsolidatedEntriesForExport();
                  exportConsolidatedSeoDayToExcel(selectedDate, entriesForExport, activeColumns, brandName);
                  showToast(`تم تصدير شيت تقارير اليوم ليوم ${selectedDate} 📗`);
                }}
                className="px-3 py-2 bg-white/15 hover:bg-white/25 text-white border border-white/25 font-bold rounded-xl transition-all cursor-pointer flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                <span>تصدير شيت اليوم المجمع</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* ================= ADMIN WORKSPACE ================= */}
      {isManager ? (
        <div className="space-y-4">
          {/* Admin Sub-tabs & Stats */}
          <div className="bg-white rounded-2xl border border-slate-200 p-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setAdminSubSection('reports')}
                className={`px-4 py-2 rounded-xl font-black transition-all cursor-pointer flex items-center gap-2 ${
                  adminSubSection === 'reports'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>الشيت بتاعي + متابعة اليوم ({submittedCount}/{selectedSeoMembers.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setAdminSubSection('system_tasks_sheet')}
                className={`px-4 py-2 rounded-xl font-black transition-all cursor-pointer flex items-center gap-2 ${
                  adminSubSection === 'system_tasks_sheet'
                    ? 'bg-teal-700 text-white shadow-xs'
                    : 'bg-teal-50 text-teal-900 border border-teal-200 hover:bg-teal-100'
                }`}
              >
                <ListTodo className="w-4 h-4" />
                <span>
                  الشيت الثاني: تجميع التاسكات اليومية ({adminSystemTasksSummary.stats.total})
                </span>
              </button>

              <button
                type="button"
                onClick={() => setAdminSubSection('team_and_sheet')}
                className={`px-4 py-2 rounded-xl font-black transition-all cursor-pointer flex items-center gap-2 ${
                  adminSubSection === 'team_and_sheet'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Settings className="w-4 h-4" />
                <span>اختيار تيم السيو وإعداد الأعمدة</span>
              </button>
            </div>

            {/* Summary Metrics */}
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
                تم التسليم: {submittedCount}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 font-bold">
                مسودة: {draftCount}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-teal-50 text-teal-800 border border-teal-200 font-bold">
                تاسكات السيستم اليوم: {adminSystemDayCount}
              </span>
            </div>
          </div>

          {/* SECTION A: TEAM SELECTION & EXCEL TEMPLATE UPLOAD */}
          {adminSubSection === 'team_and_sheet' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* 1. Pick SEO Team Members */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <div className="p-2 bg-emerald-100 text-emerald-700 rounded-xl">
                      <Users className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="font-black text-sm text-slate-900">اختيار موظفي تيم السيو</h2>
                      <p className="text-[11px] text-slate-500">
                        الموظفون المختارون هنا فقط تظهر لهم خانة التقرير اليومي وتُجمع تاسكاتهم في الشيت الثاني.
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-black bg-emerald-100 text-emerald-800 px-2.5 py-1 rounded-full">
                    {selectedSeoMembers.length} محدد
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[420px] overflow-y-auto pr-1">
                  {assignableMembers.map(member => {
                    const isSelected = isUserInSeoTeam(member, seoTeamMemberIds);
                    return (
                      <button
                        key={member.id}
                        type="button"
                        onClick={() => handleToggleSeoMember(member)}
                        className={`text-right p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                          isSelected
                            ? 'bg-emerald-50 border-emerald-400 ring-1 ring-emerald-200 shadow-2xs'
                            : 'bg-slate-50/70 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <img
                            src={member.avatar}
                            alt={member.name}
                            className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="font-black text-slate-900 truncate">{member.name}</div>
                            <div className="text-[10px] text-slate-500 truncate">
                              {member.role} {member.employeeCode ? `• ${member.employeeCode}` : ''}
                            </div>
                          </div>
                        </div>

                        <span
                          className={`px-2 py-1 rounded-lg text-[10px] font-black shrink-0 flex items-center gap-1 ${
                            isSelected
                              ? 'bg-emerald-600 text-white'
                              : 'bg-white text-slate-500 border border-slate-200'
                          }`}
                        >
                          {isSelected ? (
                            <>
                              <Check className="w-3 h-3" />
                              <span>في تيم السيو</span>
                            </>
                          ) : (
                            <span>+ إضافة</span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Upload / Configure Daily Excel Sheet */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <div className="p-2 bg-teal-100 text-teal-700 rounded-xl">
                      <FileSpreadsheet className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="font-black text-sm text-slate-900">إعداد ورفع شيت الإكسيل المعتمد</h2>
                      <p className="text-[11px] text-slate-500">
                        ارفع ملف إكسيل (.xlsx / .xls / .csv) أو أرفق رابط Google Sheet أو خصص الأعمدة يدوياً.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Upload Box */}
                <div className="bg-gradient-to-br from-emerald-50 to-teal-50 border-2 border-dashed border-emerald-300 rounded-2xl p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="font-black text-emerald-950 text-xs">
                        {seoExcelTemplate.fileName
                          ? `الشيت المضاف حالياً: ${seoExcelTemplate.fileName}`
                          : 'رفع ملف شيت إكسيل للتقرير اليومي'}
                      </div>
                      <div className="text-[11px] text-emerald-800 mt-0.5">
                        الأعمدة الفعالة الآن: <strong>{activeColumns.length} عمود</strong>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <label className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl cursor-pointer flex items-center gap-1.5 shadow-xs transition-all">
                        <Upload className="w-4 h-4" />
                        <span>رفع شيت إكسيل (.xlsx)</span>
                        <input
                          ref={adminFileInputRef}
                          type="file"
                          accept=".xlsx,.xls,.csv"
                          onChange={e => handleAdminUploadExcelTemplate(e, 'settings')}
                          className="hidden"
                        />
                      </label>

                      <button
                        type="button"
                        onClick={() => exportSeoTemplateToExcel(seoExcelTemplate, brandName)}
                        className="px-3 py-2 bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold rounded-xl cursor-pointer flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>تحميل النموذج</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* External Sheet Link */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                  <label className="block font-bold text-slate-700 flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>رابط شيت خارجي (Google Sheets / Excel Online) — اختياري:</span>
                  </label>
                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      type="url"
                      value={sheetUrlInput}
                      onChange={e => setSheetUrlInput(e.target.value)}
                      placeholder="https://docs.google.com/spreadsheets/d/..."
                      className="flex-1 min-w-[200px] bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-mono focus:outline-none focus:border-emerald-500"
                      dir="ltr"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveSheetUrl(false)}
                      className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl cursor-pointer"
                    >
                      حفظ الرابط
                    </button>
                  </div>
                </div>

                {/* Manual Title & Columns Customization */}
                <div className="space-y-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">اسم الشيت الظاهر للفريق:</label>
                    <input
                      type="text"
                      value={templateTitleInput}
                      onChange={e => setTemplateTitleInput(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1.5">أعمدة الشيت اليومي:</label>
                    <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                      {templateColumnsInput.map((col, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-lg bg-slate-100 text-slate-600 font-mono font-bold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <input
                            type="text"
                            value={col}
                            onChange={e => {
                              const next = [...templateColumnsInput];
                              next[idx] = e.target.value;
                              setTemplateColumnsInput(next);
                            }}
                            className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold focus:outline-none focus:border-emerald-500"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setTemplateColumnsInput(prev => prev.filter((_, i) => i !== idx))
                            }
                            disabled={templateColumnsInput.length <= 1}
                            className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg disabled:opacity-40 cursor-pointer"
                            title="حذف العمود"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center gap-2 mt-2.5">
                      <input
                        type="text"
                        value={newColumnInput}
                        onChange={e => setNewColumnInput(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddTemplateColumn();
                          }
                        }}
                        placeholder="أضف اسم عمود جديد (مثال: ترتيب الكلمة المفتاحية)"
                        className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold focus:outline-none focus:border-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={handleAddTemplateColumn}
                        className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white font-bold rounded-xl cursor-pointer flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>إضافة عمود</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={handleResetDefaultTemplate}
                      className="px-3 py-1.5 text-slate-600 hover:bg-slate-100 rounded-xl font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>استعادة الافتراضي</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleSaveTemplateChanges}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl cursor-pointer flex items-center gap-1.5 shadow-xs"
                    >
                      <Save className="w-4 h-4" />
                      <span>حفظ إعدادات الشيت</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SECTION B: ADMIN'S OWN ADDED SHEET + TEAM DAILY REPORTS MONITOR */}
          {adminSubSection === 'reports' && (
            <div className="space-y-4">
              {/* SHEET 1: Admin's Own Added Sheet Workspace */}
              <div className="bg-white rounded-2xl border border-emerald-200 shadow-2xs overflow-hidden">
                <div className="p-4 bg-gradient-to-l from-emerald-50 via-teal-50 to-white border-b border-emerald-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="p-2.5 bg-emerald-600 text-white rounded-xl shrink-0">
                      <FileSpreadsheet className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="font-black text-sm text-slate-900">
                          الشيت الأول (الشيت بتاعي): {seoExcelTemplate.title}
                        </h2>
                        {seoExcelTemplate.fileName && (
                          <span className="text-[10px] bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-full font-bold">
                            ملف مضاف: {seoExcelTemplate.fileName}
                          </span>
                        )}
                        {myCurrentEntry && (
                          <span className="text-[10px] bg-blue-100 text-blue-800 border border-blue-200 px-2 py-0.5 rounded-full font-bold">
                            محفوظ ليوم {selectedDate} ✅
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        ارفع ملف الإكسيل الخاص بك أو أضف رابط Google Sheet، وعدّل صفوف الشيت هنا أو اسحب تاسكات السيستم إليه مباشرة.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl cursor-pointer flex items-center gap-1.5 shadow-xs transition-all">
                      <Upload className="w-4 h-4" />
                      <span>رفع الشيت بتاعي (.xlsx)</span>
                      <input
                        ref={adminQuickUploadRef}
                        type="file"
                        accept=".xlsx,.xls,.csv"
                        onChange={e => handleAdminUploadExcelTemplate(e, 'quick')}
                        className="hidden"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => setAdminSubSection('system_tasks_sheet')}
                      className="px-3 py-2 bg-teal-50 hover:bg-teal-100 text-teal-900 border border-teal-300 font-bold rounded-xl cursor-pointer flex items-center gap-1.5"
                    >
                      <ListTodo className="w-3.5 h-3.5 text-teal-700" />
                      <span>عرض الشيت الثاني (التاسكات)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowAdminSheetEditor(prev => !prev)}
                      className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-xl cursor-pointer flex items-center gap-1"
                    >
                      {showAdminSheetEditor ? (
                        <>
                          <ChevronUp className="w-4 h-4" />
                          <span>إخفاء الجدول</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-4 h-4" />
                          <span>تعديل الشيت ({draftRows.length})</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Quick External Google Sheet Link Bar */}
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center gap-2">
                  <div className="flex items-center gap-1.5 font-bold text-slate-700 shrink-0">
                    <Link2 className="w-4 h-4 text-emerald-600" />
                    <span>رابط شيت خارجي (Google Sheet / Excel):</span>
                  </div>
                  <input
                    type="url"
                    value={sheetUrlInput}
                    onChange={e => setSheetUrlInput(e.target.value)}
                    placeholder="ألصق رابط الشيت هنا مثال: https://docs.google.com/spreadsheets/d/..."
                    className="flex-1 bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-mono focus:outline-none focus:border-emerald-500"
                    dir="ltr"
                  />
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={() => handleSaveSheetUrl(false)}
                      className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl cursor-pointer"
                    >
                      حفظ الرابط
                    </button>
                    {seoExcelTemplate.sheetUrl && (
                      <>
                        <a
                          href={seoExcelTemplate.sheetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 bg-emerald-100 hover:bg-emerald-200 text-emerald-900 border border-emerald-300 font-black rounded-xl flex items-center gap-1"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>فتح الشيت المرفق</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => handleSaveSheetUrl(true)}
                          className="px-2.5 py-1.5 text-rose-600 hover:bg-rose-50 rounded-xl font-bold cursor-pointer"
                        >
                          حذف
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Admin Interactive Sheet Table */}
                {showAdminSheetEditor && (
                  <div className="p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-black text-slate-900">
                          جدول الشيت التفاعلي ({draftRows.length} صف • {activeColumns.length} عمود)
                        </span>
                        <button
                          type="button"
                          onClick={handleAddRow}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl cursor-pointer flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>إضافة صف</span>
                        </button>
                        <button
                          type="button"
                          onClick={handlePullSystemTasksIntoSheet1}
                          className="px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-xl cursor-pointer flex items-center gap-1.5"
                        >
                          <ArrowDownToLine className="w-3.5 h-3.5" />
                          <span>سحب تاسكات السيستم للشيت ({adminSystemTasksSummary.stats.total})</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => {
                            if (!currentUser) return;
                            const previewEntry: SeoDailySheetEntry = {
                              id: `${selectedDate}__${currentUser.id}`,
                              date: selectedDate,
                              employeeId: currentUser.id,
                              employeeName: `${currentUser.name} (شيت الإدارة)`,
                              employeeAvatar: currentUser.avatar,
                              columns: activeColumns,
                              rows: normalizeSheetRows(draftRows, activeColumns.length),
                              notes: draftNotes,
                              status: 'submitted',
                              updatedAt: new Date().toISOString()
                            };
                            exportSeoDailyEntryToExcel(previewEntry, brandName);
                          }}
                          className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-xl cursor-pointer flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5 text-emerald-700" />
                          <span>تصدير شيتي (.xlsx)</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSaveSheet1Entry('submitted')}
                          className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl cursor-pointer flex items-center gap-1.5 shadow-xs"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>حفظ الشيت بتاعي لليوم</span>
                        </button>
                      </div>
                    </div>

                    <div className="overflow-x-auto border border-slate-200 rounded-xl">
                      <table className="w-full text-right border-collapse min-w-[780px]">
                        <thead>
                          <tr className="bg-emerald-600 text-white font-black">
                            <th className="py-2 px-2.5 w-10 text-center border-l border-emerald-500">#</th>
                            {activeColumns.map((col, cIdx) => (
                              <th
                                key={cIdx}
                                className="py-2 px-3 border-l border-emerald-500 min-w-[140px]"
                              >
                                {col}
                              </th>
                            ))}
                            <th className="py-2 px-2 w-20 text-center">إجراء</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {draftRows.map((row, rIdx) => (
                            <tr key={rIdx} className="hover:bg-emerald-50/30">
                              <td className="p-1.5 text-center font-mono font-bold text-slate-500 bg-slate-50 border-l border-slate-200">
                                {rIdx + 1}
                              </td>
                              {activeColumns.map((colName, cIdx) => (
                                <td key={cIdx} className="p-1 border-l border-slate-200">
                                  <input
                                    type="text"
                                    value={row[cIdx] ?? ''}
                                    onChange={e => handleCellChange(rIdx, cIdx, e.target.value)}
                                    placeholder={colName}
                                    aria-label={`شيت الإدارة ${colName} صف ${rIdx + 1}`}
                                    className="w-full bg-white border border-slate-200 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-200 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-900 focus:outline-none"
                                  />
                                </td>
                              ))}
                              <td className="p-1 text-center">
                                <div className="flex items-center justify-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleDuplicateRow(rIdx)}
                                    className="p-1 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg cursor-pointer"
                                    title="تكرار الصف"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteRow(rIdx)}
                                    className="p-1 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                                    title="حذف الصف"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={draftNotes}
                        onChange={e => setDraftNotes(e.target.value)}
                        placeholder="ملاحظات الإدارة على شيت اليوم..."
                        className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Filter by SEO Team Member */}
              <div className="bg-white rounded-2xl border border-slate-200 p-3 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-extrabold text-slate-700 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-emerald-600" />
                    <span>تقارير موظفي تيم السيو:</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedEmployeeFilter('all')}
                    className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer transition-all ${
                      selectedEmployeeFilter === 'all'
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    الكل ({selectedSeoMembers.length})
                  </button>
                  {selectedSeoMembers.map(m => {
                    const hasSubmitted = Boolean(
                      findMemberEntryForDate(m, selectedDate)?.status &&
                        findMemberEntryForDate(m, selectedDate)?.status !== 'draft'
                    );
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSelectedEmployeeFilter(m.id)}
                        className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer flex items-center gap-1.5 border transition-all ${
                          selectedEmployeeFilter === m.id
                            ? 'bg-emerald-600 text-white border-emerald-700'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <img src={m.avatar} alt={m.name} className="w-4 h-4 rounded-full object-cover" />
                        <span>{m.name}</span>
                        <span
                          className={`w-2 h-2 rounded-full ${
                            hasSubmitted ? 'bg-emerald-400' : 'bg-amber-400'
                          }`}
                          title={hasSubmitted ? 'تم التسليم' : 'قيد الانتظار'}
                        />
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setAdminSubSection('team_and_sheet')}
                  className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl font-bold cursor-pointer flex items-center gap-1.5"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>تعديل فريق السيو والأعمدة</span>
                </button>
              </div>

              {selectedSeoMembers.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
                  <Users className="w-10 h-10 text-slate-300 mx-auto" />
                  <h3 className="font-black text-sm text-slate-800">لم يتم اختيار موظفين في تيم السيو بعد</h3>
                  <p className="text-xs text-slate-500">
                    انتقل إلى تبويب "اختيار تيم السيو وإعداد الأعمدة" لتحديد الموظفين المنضمين لتيم السيو.
                  </p>
                  <button
                    type="button"
                    onClick={() => setAdminSubSection('team_and_sheet')}
                    className="px-4 py-2 bg-emerald-600 text-white font-bold rounded-xl cursor-pointer"
                  >
                    إعداد تيم السيو الآن
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredDateEntries.map(({ member, entry }) => {
                    const cols = entry?.columns && entry.columns.length > 0 ? entry.columns : activeColumns;
                    const rows = entry?.rows || [];
                    const status = entry?.status;
                    const draftComment =
                      adminCommentsDraft[entry?.id || member.id] ?? entry?.adminComment ?? '';

                    return (
                      <div
                        key={member.id}
                        className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden"
                      >
                        {/* Employee Card Header */}
                        <div className="p-3.5 bg-slate-50/90 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <img
                              src={member.avatar}
                              alt={member.name}
                              className="w-10 h-10 rounded-full object-cover border border-slate-200"
                            />
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-black text-sm text-slate-900">{member.name}</span>
                                <span className="text-[10px] font-mono bg-slate-200 text-slate-700 px-2 py-0.5 rounded font-bold">
                                  {member.employeeCode || '-'}
                                </span>
                                {status === 'reviewed' ? (
                                  <span className="text-[10px] bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-full font-black flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>تمت المراجعة والاعتماد</span>
                                  </span>
                                ) : status === 'submitted' ? (
                                  <span className="text-[10px] bg-blue-100 text-blue-800 border border-blue-300 px-2 py-0.5 rounded-full font-black">
                                    تم التسليم ليوم {selectedDate} ✅
                                  </span>
                                ) : status === 'draft' ? (
                                  <span className="text-[10px] bg-amber-100 text-amber-800 border border-amber-300 px-2 py-0.5 rounded-full font-bold">
                                    مسودة محفوظة
                                  </span>
                                ) : (
                                  <span className="text-[10px] bg-slate-200 text-slate-600 px-2 py-0.5 rounded-full font-bold">
                                    لم يُسلم تقرير لهذا اليوم
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                {member.role} • {rows.length} صفوف مسجلة بتاريخ {selectedDate}
                              </div>
                            </div>
                          </div>

                          {entry && (
                            <button
                              type="button"
                              onClick={() => exportSeoDailyEntryToExcel(entry, brandName)}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl cursor-pointer flex items-center gap-1.5 self-start sm:self-auto"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>تصدير شيت {member.name} (.xlsx)</span>
                            </button>
                          )}
                        </div>

                        {/* Sheet Table */}
                        {entry && rows.length > 0 ? (
                          <div className="p-3.5 space-y-3">
                            <div className="overflow-x-auto border border-slate-200 rounded-xl">
                              <table className="w-full text-right border-collapse min-w-[650px]">
                                <thead>
                                  <tr className="bg-emerald-50/90 border-b border-emerald-200 text-emerald-950 font-black">
                                    <th className="py-2 px-3 w-10 text-center border-l border-emerald-200">#</th>
                                    {cols.map((col, cIdx) => (
                                      <th
                                        key={cIdx}
                                        className="py-2 px-3 border-l border-emerald-200 last:border-l-0"
                                      >
                                        {col}
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {rows.map((row, rIdx) => (
                                    <tr key={rIdx} className="hover:bg-slate-50">
                                      <td className="py-2 px-3 text-center font-mono font-bold text-slate-400 border-l border-slate-100">
                                        {rIdx + 1}
                                      </td>
                                      {cols.map((_, cIdx) => (
                                        <td
                                          key={cIdx}
                                          className="py-2 px-3 text-slate-800 border-l border-slate-100 last:border-l-0 font-medium break-words max-w-[260px]"
                                        >
                                          {row[cIdx] || '-'}
                                        </td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>

                            {entry.notes && (
                              <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-slate-700">
                                <span className="font-black text-slate-900">ملاحظات الموظف: </span>
                                {entry.notes}
                              </div>
                            )}

                            {/* Admin Review & Comment Bar */}
                            <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2 border-t border-slate-100">
                              <div className="flex-1 flex items-center gap-2">
                                <MessageSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                                <input
                                  type="text"
                                  value={draftComment}
                                  onChange={e =>
                                    setAdminCommentsDraft(prev => ({
                                      ...prev,
                                      [entry.id]: e.target.value
                                    }))
                                  }
                                  placeholder="أضف تعليق أو توجيه للموظف على تقرير اليوم..."
                                  className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold focus:outline-none focus:border-emerald-500"
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  reviewSeoDailyEntry(entry.id, 'reviewed', draftComment.trim());
                                  showToast(`تم اعتماد ومراجعة تقرير ${member.name} ليوم ${selectedDate} ✅`);
                                }}
                                className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                                <span>اعتماد المراجعة ✅</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="p-5 text-center text-slate-400 font-bold">
                            لم يقم {member.name} بتسجيل بيانات في الشيت ليوم {selectedDate} بعد.
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* SECTION C (SHEET 2): AUTO-AGGREGATED SYSTEM DAILY TASKS SHEET */}
          {adminSubSection === 'system_tasks_sheet' && (
            <div className="space-y-4">
              {/* Sheet 2 Controls & Summary */}
              <div className="bg-white rounded-2xl border border-teal-200 p-4 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="flex items-start gap-2.5">
                    <div className="p-2.5 bg-teal-600 text-white rounded-xl shrink-0">
                      <ListTodo className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="font-black text-sm text-slate-900">
                        الشيت الثاني: شيت تجميع التاسكات اليومية من السيستم تلقائياً
                      </h2>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        يجمع هذا الشيت كل المهام والتاسكات المسجلة على السيستم لأعضاء تيم السيو مع الحالة والوقت المسجل وتفاصيل التنفيذ.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        exportSeoSystemTasksToExcel(selectedDate, adminSystemTasksSummary.rows, brandName);
                        showToast(`تم تصدير شيت التاسكات اليومية من السيستم ليوم ${selectedDate} 📊`);
                      }}
                      className="px-3.5 py-2 bg-teal-700 hover:bg-teal-800 text-white font-black rounded-xl cursor-pointer flex items-center gap-1.5 shadow-xs"
                    >
                      <Download className="w-4 h-4" />
                      <span>تصدير شيت التاسكات اليومية (.xlsx)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const entriesForExport = buildConsolidatedEntriesForExport();
                        exportFullSeoDualWorkbook(
                          selectedDate,
                          entriesForExport,
                          activeColumns,
                          adminSystemTasksSummary.rows,
                          brandName
                        );
                        showToast(`تم تصدير الشيتين معاً في ملف إكسيل شامل 📑`);
                      }}
                      className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl cursor-pointer flex items-center gap-1.5 shadow-xs"
                    >
                      <Layers className="w-4 h-4" />
                      <span>تصدير الشيتين معاً (.xlsx)</span>
                    </button>
                  </div>
                </div>

                {/* Filters: Day vs All Active + Member Filter */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setSystemTasksMode('day_activity')}
                      className={`px-3.5 py-1.5 rounded-xl font-black cursor-pointer transition-all ${
                        systemTasksMode === 'day_activity'
                          ? 'bg-teal-700 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      تاسكات يوم {selectedDate} ({adminSystemDayCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSystemTasksMode('all_active')}
                      className={`px-3.5 py-1.5 rounded-xl font-black cursor-pointer transition-all ${
                        systemTasksMode === 'all_active'
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      كل تاسكات تيم السيو ({adminSystemAllCount})
                    </button>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-slate-600">تصفية بالموظف:</span>
                    <button
                      type="button"
                      onClick={() => setSystemTasksMemberFilter('all')}
                      className={`px-3 py-1 rounded-xl font-bold cursor-pointer ${
                        systemTasksMemberFilter === 'all'
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      كل تيم السيو
                    </button>
                    {selectedSeoMembers.map(m => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSystemTasksMemberFilter(m.id)}
                        className={`px-3 py-1 rounded-xl font-bold cursor-pointer border ${
                          systemTasksMemberFilter === m.id
                            ? 'bg-teal-600 text-white border-teal-700'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {m.name}
                      </button>
                    ))}
                  </div>
                </div>

                {/* KPI Summary Row */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-center">
                    <div className="text-[10px] text-slate-500 font-bold">إجمالي التاسكات</div>
                    <div className="text-base font-black text-slate-900 mt-0.5">
                      {adminSystemTasksSummary.stats.total}
                    </div>
                  </div>
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5 text-center">
                    <div className="text-[10px] text-emerald-700 font-bold">مكتمل</div>
                    <div className="text-base font-black text-emerald-900 mt-0.5">
                      {adminSystemTasksSummary.stats.completed}
                    </div>
                  </div>
                  <div className="bg-blue-50 border border-blue-200 rounded-xl p-2.5 text-center">
                    <div className="text-[10px] text-blue-700 font-bold">قيد التنفيذ / مراجعة</div>
                    <div className="text-base font-black text-blue-900 mt-0.5">
                      {adminSystemTasksSummary.stats.inProgress}
                    </div>
                  </div>
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5 text-center">
                    <div className="text-[10px] text-amber-700 font-bold">معلق</div>
                    <div className="text-base font-black text-amber-900 mt-0.5">
                      {adminSystemTasksSummary.stats.pending}
                    </div>
                  </div>
                  <div className="bg-teal-50 border border-teal-200 rounded-xl p-2.5 text-center col-span-2 sm:col-span-1">
                    <div className="text-[10px] text-teal-700 font-bold flex items-center justify-center gap-1">
                      <Clock className="w-3 h-3" />
                      <span>الوقت المسجل</span>
                    </div>
                    <div className="text-base font-black text-teal-900 mt-0.5">
                      {adminSystemTasksSummary.stats.totalMinutes} د
                    </div>
                  </div>
                </div>

                {/* Aggregated Sheet 2 Table */}
                {adminSystemTasksSummary.rows.length === 0 ? (
                  <div className="border border-dashed border-slate-300 rounded-xl p-8 text-center space-y-2">
                    <ListTodo className="w-8 h-8 text-slate-300 mx-auto" />
                    <div className="font-black text-slate-700">
                      لا توجد تاسكات على السيستم {systemTasksMode === 'day_activity' ? `مرتبطة بتاريخ ${selectedDate}` : ''} لأعضاء تيم السيو المحددين.
                    </div>
                    {systemTasksMode === 'day_activity' && adminSystemAllCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setSystemTasksMode('all_active')}
                        className="px-4 py-1.5 bg-teal-600 text-white font-bold rounded-xl cursor-pointer"
                      >
                        عرض كل تاسكات تيم السيو ({adminSystemAllCount})
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-right border-collapse min-w-[1050px]">
                      <thead>
                        <tr className="bg-teal-700 text-white font-black">
                          <th className="py-2.5 px-2.5 w-10 text-center border-l border-teal-600">#</th>
                          {SEO_SYSTEM_TASKS_COLUMNS.map((col, idx) => (
                            <th
                              key={idx}
                              className="py-2.5 px-3 border-l border-teal-600 last:border-l-0"
                            >
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {adminSystemTasksSummary.rows.map((row, rIdx) => (
                          <tr key={`${row.memberId}_${row.taskId}`} className="hover:bg-teal-50/40">
                            <td className="py-2 px-2.5 text-center font-mono font-bold text-slate-400 border-l border-slate-100">
                              {rIdx + 1}
                            </td>
                            <td className="py-2 px-3 font-black text-slate-900 border-l border-slate-100 whitespace-nowrap">
                              {row.memberName}
                            </td>
                            <td className="py-2 px-3 font-mono text-slate-600 border-l border-slate-100 whitespace-nowrap">
                              {row.employeeCode}
                            </td>
                            <td className="py-2 px-3 font-bold text-slate-900 border-l border-slate-100 max-w-[220px]">
                              {row.title}
                            </td>
                            <td className="py-2 px-3 text-slate-700 border-l border-slate-100 whitespace-nowrap">
                              {row.clientName}
                            </td>
                            <td className="py-2 px-3 text-slate-600 border-l border-slate-100 whitespace-nowrap">
                              {row.category}
                            </td>
                            <td className="py-2 px-3 text-slate-700 border-l border-slate-100 whitespace-nowrap">
                              {row.priorityLabel}
                            </td>
                            <td className="py-2 px-3 border-l border-slate-100 whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                                  row.status === 'completed'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : row.status === 'in_progress' || row.status === 'review'
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {row.statusLabel}
                              </span>
                            </td>
                            <td className="py-2 px-3 font-mono font-bold text-teal-800 border-l border-slate-100 text-center">
                              {row.loggedMinutes}
                            </td>
                            <td className="py-2 px-3 font-mono text-slate-600 border-l border-slate-100 whitespace-nowrap">
                              {row.dueDate}
                            </td>
                            <td className="py-2 px-3 border-l border-slate-100 max-w-[160px] truncate">
                              {row.externalUrl !== '-' && /^https?:\/\//i.test(row.externalUrl) ? (
                                <a
                                  href={row.externalUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-emerald-700 hover:underline font-mono"
                                >
                                  {row.externalUrl}
                                </a>
                              ) : (
                                row.externalUrl
                              )}
                            </td>
                            <td className="py-2 px-3 text-slate-600 max-w-[220px] break-words">
                              {row.description}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* ================= SEO LEADER & MEMBER WORKSPACE ================= */
        <div className="space-y-4">
          {isSeoLeaderView && (
            <>
              {/* SEO Leader Navigation Tabs */}
              <div className="bg-white rounded-2xl border border-emerald-200 p-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setLeaderActiveSection('consolidated_sheet')}
                    className={`px-4 py-2 rounded-xl font-black transition-all cursor-pointer flex items-center gap-2 ${
                      leaderActiveSection === 'consolidated_sheet'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    <Layers className="w-4 h-4" />
                    <span>
                      الشيت المجمع لتيم السيو ({submittedCount}/{selectedSeoMembers.length})
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setLeaderActiveSection('team_system_tasks')}
                    className={`px-4 py-2 rounded-xl font-black transition-all cursor-pointer flex items-center gap-2 ${
                      leaderActiveSection === 'team_system_tasks'
                        ? 'bg-teal-700 text-white shadow-xs'
                        : 'bg-teal-50 text-teal-900 border border-teal-200 hover:bg-teal-100'
                    }`}
                  >
                    <ListTodo className="w-4 h-4" />
                    <span>
                      تاسكات تيم السيو المجمعة ({adminSystemTasksSummary.stats.total})
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setLeaderActiveSection('my_sheet')}
                    className={`px-4 py-2 rounded-xl font-black transition-all cursor-pointer flex items-center gap-2 ${
                      leaderActiveSection === 'my_sheet'
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>تقريري اليومي ({draftRows.length})</span>
                  </button>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
                    تم التسليم: {submittedCount}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 font-bold">
                    مسودة: {draftCount}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 font-bold">
                    لم يُسلم: {missingCount}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-teal-50 text-teal-800 border border-teal-200 font-bold">
                    تاسكات اليوم: {adminSystemDayCount}
                  </span>
                  {seoExcelTemplate.sheetUrl && (
                    <a
                      href={seoExcelTemplate.sheetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-black rounded-lg flex items-center gap-1"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>فتح شيت الإدارة</span>
                    </a>
                  )}
                </div>
              </div>

              {/* LEADER SECTION 1: CONSOLIDATED TEAM DAILY SHEET */}
              {leaderActiveSection === 'consolidated_sheet' && (
                <div className="space-y-4">
                  {/* Member filter + Quick dates */}
                  <div className="bg-white rounded-2xl border border-slate-200 p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-extrabold text-slate-700 flex items-center gap-1.5">
                        <Users className="w-4 h-4 text-emerald-600" />
                        <span>أعضاء تيم السيو:</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedEmployeeFilter('all')}
                        className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer transition-all ${
                          selectedEmployeeFilter === 'all'
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        الكل ({selectedSeoMembers.length})
                      </button>
                      {selectedSeoMembers.map(m => {
                        const memberEntry = findMemberEntryForDate(m, selectedDate);
                        const hasSubmitted = Boolean(
                          memberEntry?.status && memberEntry.status !== 'draft'
                        );
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setSelectedEmployeeFilter(m.id)}
                            className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer flex items-center gap-1.5 border transition-all ${
                              selectedEmployeeFilter === m.id
                                ? 'bg-emerald-600 text-white border-emerald-700'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            <img src={m.avatar} alt={m.name} className="w-4 h-4 rounded-full object-cover" />
                            <span>{m.name}</span>
                            <span
                              className={`w-2 h-2 rounded-full ${
                                hasSubmitted ? 'bg-emerald-400' : 'bg-amber-400'
                              }`}
                              title={hasSubmitted ? 'تم التسليم' : 'قيد الانتظار'}
                            />
                          </button>
                        );
                      })}
                    </div>

                    {recentTeamReportDates.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] font-bold text-slate-500">أيام بها تقارير:</span>
                        {recentTeamReportDates.map(d => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setSelectedDate(d)}
                            className={`px-2.5 py-1 rounded-lg font-mono text-[11px] font-bold border cursor-pointer transition-all ${
                              d === selectedDate
                                ? 'bg-emerald-600 text-white border-emerald-700'
                                : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            {d}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Unified Consolidated Daily Table */}
                  <div className="bg-white rounded-2xl border border-emerald-200 shadow-2xs overflow-hidden">
                    <div className="p-4 bg-gradient-to-l from-emerald-50 via-teal-50 to-white border-b border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h2 className="font-black text-sm text-slate-900">
                          الشيت المجمع لتيم السيو — يوم {selectedDate}
                        </h2>
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          عرض موحد لجميع تقارير أعضاء تيم السيو ({selectedSeoMembers.map(m => m.name).join(' • ')}) في جدول واحد.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const entriesForExport = buildConsolidatedEntriesForExport();
                          exportConsolidatedSeoDayToExcel(
                            selectedDate,
                            entriesForExport,
                            activeColumns,
                            brandName
                          );
                          showToast(`تم تصدير الشيت المجمع لتيم السيو ليوم ${selectedDate} 📗`);
                        }}
                        className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl cursor-pointer flex items-center gap-1.5 self-start sm:self-auto"
                      >
                        <Download className="w-4 h-4" />
                        <span>تصدير الشيت المجمع (.xlsx)</span>
                      </button>
                    </div>

                    <div className="p-3.5">
                      <div className="overflow-x-auto border border-slate-200 rounded-xl">
                        <table className="w-full text-right border-collapse min-w-[780px]">
                          <thead>
                            <tr className="bg-emerald-600 text-white font-black">
                              <th className="py-2.5 px-2.5 w-10 text-center border-l border-emerald-500">#</th>
                              <th className="py-2.5 px-3 border-l border-emerald-500 whitespace-nowrap">الموظف</th>
                              <th className="py-2.5 px-3 border-l border-emerald-500 whitespace-nowrap">التاريخ</th>
                              <th className="py-2.5 px-3 border-l border-emerald-500 whitespace-nowrap">الحالة</th>
                              {activeColumns.map((col, cIdx) => (
                                <th
                                  key={cIdx}
                                  className="py-2.5 px-3 border-l border-emerald-500 last:border-l-0 min-w-[130px]"
                                >
                                  {col}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {consolidatedDailyRows.map((row, rIdx) => (
                              <tr key={row.rowKey} className="hover:bg-emerald-50/30">
                                <td className="py-2 px-2.5 text-center font-mono font-bold text-slate-400 border-l border-slate-100">
                                  {rIdx + 1}
                                </td>
                                <td className="py-2 px-3 font-black text-slate-900 border-l border-slate-100 whitespace-nowrap">
                                  {row.memberName}
                                </td>
                                <td className="py-2 px-3 font-mono text-slate-600 border-l border-slate-100 whitespace-nowrap">
                                  {row.date}
                                </td>
                                <td className="py-2 px-3 border-l border-slate-100 whitespace-nowrap">
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                                      row.status === 'reviewed'
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : row.status === 'submitted'
                                        ? 'bg-blue-100 text-blue-800'
                                        : row.status === 'draft'
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-slate-200 text-slate-600'
                                    }`}
                                  >
                                    {row.statusLabel}
                                  </span>
                                </td>
                                {row.cells.map((cell, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className="py-2 px-3 text-slate-800 border-l border-slate-100 last:border-l-0 font-medium break-words max-w-[260px]"
                                  >
                                    {cell}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>

                  {/* Per-member detail cards (read-only for SEO Leader) */}
                  <div className="space-y-4">
                    {filteredDateEntries.map(({ member, entry }) => {
                      const cols = entry?.columns && entry.columns.length > 0 ? entry.columns : activeColumns;
                      const rows = entry?.rows || [];
                      const status = entry?.status;
                      return (
                        <div
                          key={member.id}
                          className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden"
                        >
                          <div className="p-3.5 bg-slate-50/90 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex items-center gap-3">
                              <img
                                src={member.avatar}
                                alt={member.name}
                                className="w-10 h-10 rounded-full object-cover border border-slate-200"
                              />
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-black text-sm text-slate-900">{member.name}</span>
                                  <span className="text-[10px] font-mono bg-slate-200 text-slate-700 px-2 py-0.5 rounded font-bold">
                                    {member.employeeCode || '-'}
                                  </span>
                                  {status === 'reviewed' ? (
                                    <span className="text-[10px] bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-full font-black">
                                      تمت المراجعة والاعتماد
                                    </span>
                                  ) : status === 'submitted' ? (
                                    <span className="text-[10px] bg-blue-100 text-blue-800 border border-blue-300 px-2 py-0.5 rounded-full font-black">
                                      تم التسليم ليوم {selectedDate}
                                    </span>
                                  ) : status === 'draft' ? (
                                    <span className="text-[10px] bg-amber-100 text-amber-800 border border-amber-300 px-2 py-0.5 rounded-full font-bold">
                                      مسودة محفوظة
                                    </span>
                                  ) : (
                                    <span className="text-[10px] bg-slate-200 text-slate-600 px-2 py-0.5 rounded-full font-bold">
                                      لم يُسلم تقرير لهذا اليوم
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {member.role} • {rows.length} صفوف مسجلة بتاريخ {selectedDate}
                                </div>
                              </div>
                            </div>

                            {entry && (
                              <button
                                type="button"
                                onClick={() => exportSeoDailyEntryToExcel(entry, brandName)}
                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl cursor-pointer flex items-center gap-1.5 self-start sm:self-auto"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>تصدير شيت {member.name} (.xlsx)</span>
                              </button>
                            )}
                          </div>

                          {entry && rows.length > 0 ? (
                            <div className="p-3.5 space-y-3">
                              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                                <table className="w-full text-right border-collapse min-w-[650px]">
                                  <thead>
                                    <tr className="bg-emerald-50/90 border-b border-emerald-200 text-emerald-950 font-black">
                                      <th className="py-2 px-3 w-10 text-center border-l border-emerald-200">#</th>
                                      {cols.map((col, cIdx) => (
                                        <th
                                          key={cIdx}
                                          className="py-2 px-3 border-l border-emerald-200 last:border-l-0"
                                        >
                                          {col}
                                        </th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {rows.map((row, rIdx) => (
                                      <tr key={rIdx} className="hover:bg-slate-50">
                                        <td className="py-2 px-3 text-center font-mono font-bold text-slate-400 border-l border-slate-100">
                                          {rIdx + 1}
                                        </td>
                                        {cols.map((_, cIdx) => (
                                          <td
                                            key={cIdx}
                                            className="py-2 px-3 text-slate-800 border-l border-slate-100 last:border-l-0 font-medium break-words max-w-[260px]"
                                          >
                                            {row[cIdx] || '-'}
                                          </td>
                                        ))}
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>

                              {entry.notes && (
                                <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-slate-700">
                                  <span className="font-black text-slate-900">ملاحظات الموظف: </span>
                                  {entry.notes}
                                </div>
                              )}

                              {entry.adminComment && (
                                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5 text-emerald-900">
                                  <span className="font-black">تعليق الإدارة: </span>
                                  {entry.adminComment}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="p-5 text-center text-slate-400 font-bold">
                              لم يقم {member.name} بتسجيل بيانات في الشيت ليوم {selectedDate} بعد.
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* LEADER SECTION 2: CONSOLIDATED TEAM SYSTEM TASKS */}
              {leaderActiveSection === 'team_system_tasks' && (
                <div className="bg-white rounded-2xl border border-teal-200 p-4 space-y-4">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <div className="flex items-start gap-2.5">
                      <div className="p-2.5 bg-teal-600 text-white rounded-xl shrink-0">
                        <ListTodo className="w-5 h-5" />
                      </div>
                      <div>
                        <h2 className="font-black text-sm text-slate-900">
                          الشيت المجمع لتاسكات تيم السيو من السيستم
                        </h2>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          متابعة جميع التاسكات المسجلة على السيستم لأعضاء تيم السيو مع الحالة والوقت المسجل.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          exportSeoSystemTasksToExcel(selectedDate, adminSystemTasksSummary.rows, brandName);
                          showToast(`تم تصدير شيت تاسكات تيم السيو ليوم ${selectedDate} 📊`);
                        }}
                        className="px-3.5 py-2 bg-teal-700 hover:bg-teal-800 text-white font-black rounded-xl cursor-pointer flex items-center gap-1.5 shadow-xs"
                      >
                        <Download className="w-4 h-4" />
                        <span>تصدير شيت التاسكات (.xlsx)</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setSystemTasksMode('day_activity')}
                        className={`px-3.5 py-1.5 rounded-xl font-black cursor-pointer transition-all ${
                          systemTasksMode === 'day_activity'
                            ? 'bg-teal-700 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        تاسكات يوم {selectedDate} ({adminSystemDayCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setSystemTasksMode('all_active')}
                        className={`px-3.5 py-1.5 rounded-xl font-black cursor-pointer transition-all ${
                          systemTasksMode === 'all_active'
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        كل تاسكات تيم السيو ({adminSystemAllCount})
                      </button>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-slate-600">تصفية بالموظف:</span>
                      <button
                        type="button"
                        onClick={() => setSystemTasksMemberFilter('all')}
                        className={`px-3 py-1 rounded-xl font-bold cursor-pointer ${
                          systemTasksMemberFilter === 'all'
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        كل تيم السيو
                      </button>
                      {selectedSeoMembers.map(m => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setSystemTasksMemberFilter(m.id)}
                          className={`px-3 py-1 rounded-xl font-bold cursor-pointer border ${
                            systemTasksMemberFilter === m.id
                              ? 'bg-teal-600 text-white border-teal-700'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {m.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-center">
                      <div className="text-[10px] text-slate-500 font-bold">إجمالي التاسكات</div>
                      <div className="text-base font-black text-slate-900 mt-0.5">
                        {adminSystemTasksSummary.stats.total}
                      </div>
                    </div>
                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5 text-center">
                      <div className="text-[10px] text-emerald-700 font-bold">مكتمل</div>
                      <div className="text-base font-black text-emerald-900 mt-0.5">
                        {adminSystemTasksSummary.stats.completed}
                      </div>
                    </div>
                    <div className="bg-blue-50 border border-blue-200 rounded-xl p-2.5 text-center">
                      <div className="text-[10px] text-blue-700 font-bold">قيد التنفيذ / مراجعة</div>
                      <div className="text-base font-black text-blue-900 mt-0.5">
                        {adminSystemTasksSummary.stats.inProgress}
                      </div>
                    </div>
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5 text-center">
                      <div className="text-[10px] text-amber-700 font-bold">معلق</div>
                      <div className="text-base font-black text-amber-900 mt-0.5">
                        {adminSystemTasksSummary.stats.pending}
                      </div>
                    </div>
                    <div className="bg-teal-50 border border-teal-200 rounded-xl p-2.5 text-center col-span-2 sm:col-span-1">
                      <div className="text-[10px] text-teal-700 font-bold flex items-center justify-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>الوقت المسجل</span>
                      </div>
                      <div className="text-base font-black text-teal-900 mt-0.5">
                        {adminSystemTasksSummary.stats.totalMinutes} د
                      </div>
                    </div>
                  </div>

                  {adminSystemTasksSummary.rows.length === 0 ? (
                    <div className="border border-dashed border-slate-300 rounded-xl p-8 text-center space-y-2">
                      <ListTodo className="w-8 h-8 text-slate-300 mx-auto" />
                      <div className="font-black text-slate-700">
                        لا توجد تاسكات على السيستم {systemTasksMode === 'day_activity' ? `مرتبطة بتاريخ ${selectedDate}` : ''} لأعضاء تيم السيو المحددين.
                      </div>
                      {systemTasksMode === 'day_activity' && adminSystemAllCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setSystemTasksMode('all_active')}
                          className="px-4 py-1.5 bg-teal-600 text-white font-bold rounded-xl cursor-pointer"
                        >
                          عرض كل تاسكات تيم السيو ({adminSystemAllCount})
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-xl">
                      <table className="w-full text-right border-collapse min-w-[1050px]">
                        <thead>
                          <tr className="bg-teal-700 text-white font-black">
                            <th className="py-2.5 px-2.5 w-10 text-center border-l border-teal-600">#</th>
                            {SEO_SYSTEM_TASKS_COLUMNS.map((col, idx) => (
                              <th
                                key={idx}
                                className="py-2.5 px-3 border-l border-teal-600 last:border-l-0"
                              >
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {adminSystemTasksSummary.rows.map((row, rIdx) => (
                            <tr key={`${row.memberId}_${row.taskId}`} className="hover:bg-teal-50/40">
                              <td className="py-2 px-2.5 text-center font-mono font-bold text-slate-400 border-l border-slate-100">
                                {rIdx + 1}
                              </td>
                              <td className="py-2 px-3 font-black text-slate-900 border-l border-slate-100 whitespace-nowrap">
                                {row.memberName}
                              </td>
                              <td className="py-2 px-3 font-mono text-slate-600 border-l border-slate-100 whitespace-nowrap">
                                {row.employeeCode}
                              </td>
                              <td className="py-2 px-3 font-bold text-slate-900 border-l border-slate-100 max-w-[220px]">
                                {row.title}
                              </td>
                              <td className="py-2 px-3 text-slate-700 border-l border-slate-100 whitespace-nowrap">
                                {row.clientName}
                              </td>
                              <td className="py-2 px-3 text-slate-600 border-l border-slate-100 whitespace-nowrap">
                                {row.category}
                              </td>
                              <td className="py-2 px-3 text-slate-700 border-l border-slate-100 whitespace-nowrap">
                                {row.priorityLabel}
                              </td>
                              <td className="py-2 px-3 border-l border-slate-100 whitespace-nowrap">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                                    row.status === 'completed'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : row.status === 'in_progress' || row.status === 'review'
                                      ? 'bg-blue-100 text-blue-800'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  {row.statusLabel}
                                </span>
                              </td>
                              <td className="py-2 px-3 font-mono font-bold text-teal-800 border-l border-slate-100 text-center">
                                {row.loggedMinutes}
                              </td>
                              <td className="py-2 px-3 font-mono text-slate-600 border-l border-slate-100 whitespace-nowrap">
                                {row.dueDate}
                              </td>
                              <td className="py-2 px-3 border-l border-slate-100 max-w-[160px] truncate">
                                {row.externalUrl !== '-' && /^https?:\/\//i.test(row.externalUrl) ? (
                                  <a
                                    href={row.externalUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-emerald-700 hover:underline font-mono"
                                  >
                                    {row.externalUrl}
                                  </a>
                                ) : (
                                  row.externalUrl
                                )}
                              </td>
                              <td className="py-2 px-3 text-slate-600 max-w-[220px] break-words">
                                {row.description}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* Employee Two-Sheet Switcher (ONLY for regular SEO members: Eman & Abdullatif) */}
          {!isSeoLeaderView && (
            <div className="bg-white rounded-2xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setEmployeeActiveSheet('my_sheet')}
                  className={`px-4 py-2 rounded-xl font-black transition-all cursor-pointer flex items-center gap-2 ${
                    employeeActiveSheet === 'my_sheet'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>الشيت الأول: تقريري اليومي ({draftRows.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setEmployeeActiveSheet('my_system_tasks')}
                  className={`px-4 py-2 rounded-xl font-black transition-all cursor-pointer flex items-center gap-2 ${
                    employeeActiveSheet === 'my_system_tasks'
                      ? 'bg-teal-700 text-white shadow-xs'
                      : 'bg-teal-50 text-teal-900 border border-teal-200 hover:bg-teal-100'
                  }`}
                >
                  <ListTodo className="w-4 h-4" />
                  <span>
                    الشيت الثاني: تاسكاتي من السيستم ({mySystemTasksSummary.stats.total})
                  </span>
                </button>
              </div>

              {seoExcelTemplate.sheetUrl && (
                <a
                  href={seoExcelTemplate.sheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-black rounded-xl flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>فتح شيت الإدارة المرفق</span>
                </a>
              )}
            </div>
          )}

          {(isSeoLeaderView ? leaderActiveSection === 'my_sheet' : employeeActiveSheet === 'my_sheet') && (
            <>
              {/* Status + Template & Excel Actions Bar */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-center gap-3 flex-wrap">
                  <div className="p-2 bg-emerald-100 text-emerald-700 rounded-xl">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="font-black text-sm text-slate-900">{seoExcelTemplate.title}</h2>
                      {myCurrentEntry?.status === 'reviewed' ? (
                        <span className="text-[10px] bg-emerald-100 text-emerald-800 border border-emerald-300 px-2.5 py-0.5 rounded-full font-black">
                          تمت المراجعة والاعتماد من الإدارة ✅
                        </span>
                      ) : myCurrentEntry?.status === 'submitted' ? (
                        <span className="text-[10px] bg-blue-100 text-blue-800 border border-blue-300 px-2.5 py-0.5 rounded-full font-black">
                          تم التسليم ليوم {selectedDate} ✅
                        </span>
                      ) : myCurrentEntry?.status === 'draft' ? (
                        <span className="text-[10px] bg-amber-100 text-amber-800 border border-amber-300 px-2.5 py-0.5 rounded-full font-bold">
                          مسودة محفوظة
                        </span>
                      ) : (
                        <span className="text-[10px] bg-slate-100 text-slate-600 px-2.5 py-0.5 rounded-full font-bold">
                          تقرير جديد ليوم {selectedDate}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      الموظف: <strong>{currentUser?.name}</strong> • الأعمدة المعتمدة: {activeColumns.length} عمود
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePullSystemTasksIntoSheet1}
                    className="px-3 py-2 bg-teal-600 hover:bg-teal-700 text-white font-black rounded-xl cursor-pointer flex items-center gap-1.5 shadow-xs"
                  >
                    <ArrowDownToLine className="w-3.5 h-3.5" />
                    <span>سحب تاسكاتي من السيستم ({mySystemTasksSummary.stats.total})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => exportSeoTemplateToExcel(seoExcelTemplate, brandName)}
                    className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-xl cursor-pointer flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-600" />
                    <span>تحميل نموذج الشيت</span>
                  </button>

                  <label className="px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold rounded-xl cursor-pointer flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    <span>استيراد ملف إكسيل (.xlsx)</span>
                    <input
                      ref={employeeFileInputRef}
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      onChange={handleImportRowsIntoGrid}
                      className="hidden"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => {
                      if (!currentUser) return;
                      const previewEntry: SeoDailySheetEntry = {
                        id: `${selectedDate}__${currentUser.id}`,
                        date: selectedDate,
                        employeeId: currentUser.id,
                        employeeName: currentUser.name,
                        employeeAvatar: currentUser.avatar,
                        columns: activeColumns,
                        rows: normalizeSheetRows(draftRows, activeColumns.length),
                        notes: draftNotes,
                        status: myCurrentEntry?.status || 'draft',
                        updatedAt: new Date().toISOString()
                      };
                      exportSeoDailyEntryToExcel(previewEntry, brandName);
                    }}
                    className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl cursor-pointer flex items-center gap-1.5"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                    <span>تصدير تقريري إكسيل</span>
                  </button>
                </div>
              </div>

              {/* Admin Feedback Alert if Reviewed */}
              {myCurrentEntry?.adminComment && (
                <div className="bg-emerald-50 border border-emerald-300 text-emerald-950 rounded-2xl p-3.5 flex items-start gap-2.5">
                  <MessageSquare className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                  <div>
                    <div className="font-black text-xs">
                      ملاحظة الإدارة ({myCurrentEntry.reviewedBy || 'المدير العام'}):
                    </div>
                    <p className="text-xs mt-0.5">{myCurrentEntry.adminComment}</p>
                  </div>
                </div>
              )}

              {/* Interactive Excel Spreadsheet Editor */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-4 space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="font-black text-slate-900 flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                    <span>جدول التقرير اليومي التفاعلي ({draftRows.length} صفوف)</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddRow}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl cursor-pointer flex items-center gap-1.5 shadow-2xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>+ إضافة صف جديد</span>
                  </button>
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-right border-collapse min-w-[780px]">
                    <thead>
                      <tr className="bg-emerald-600 text-white font-black">
                        <th className="py-2.5 px-2.5 w-10 text-center border-l border-emerald-500">#</th>
                        {activeColumns.map((col, cIdx) => (
                          <th
                            key={cIdx}
                            className="py-2.5 px-3 border-l border-emerald-500 min-w-[140px]"
                          >
                            {col}
                          </th>
                        ))}
                        <th className="py-2.5 px-2 w-20 text-center">إجراء</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {draftRows.map((row, rIdx) => (
                        <tr key={rIdx} className="hover:bg-emerald-50/30">
                          <td className="p-2 text-center font-mono font-bold text-slate-500 bg-slate-50 border-l border-slate-200">
                            {rIdx + 1}
                          </td>
                          {activeColumns.map((colName, cIdx) => (
                            <td key={cIdx} className="p-1.5 border-l border-slate-200">
                              <input
                                type="text"
                                value={row[cIdx] ?? ''}
                                onChange={e => handleCellChange(rIdx, cIdx, e.target.value)}
                                placeholder={colName}
                                aria-label={`${colName} صف ${rIdx + 1}`}
                                className="w-full bg-white border border-slate-200 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:outline-none"
                              />
                            </td>
                          ))}
                          <td className="p-1.5 text-center">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDuplicateRow(rIdx)}
                                className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg cursor-pointer"
                                title="تكرار الصف"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteRow(rIdx)}
                                className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                                title="حذف الصف"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Daily Summary Notes + Save/Submit Buttons */}
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      ملاحظات إضافية أو ملخص شغل اليوم:
                    </label>
                    <textarea
                      rows={2}
                      value={draftNotes}
                      onChange={e => setDraftNotes(e.target.value)}
                      placeholder="اكتب أي تفاصيل أو عوائق أو روابط إضافية خاصة بتقرير اليوم..."
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-emerald-500 resize-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleSaveSheet1Entry('draft')}
                      className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-xl cursor-pointer flex items-center gap-1.5"
                    >
                      <Save className="w-4 h-4 text-slate-600" />
                      <span>حفظ مسودة</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSaveSheet1Entry('submitted')}
                      className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl cursor-pointer flex items-center gap-2 shadow-sm transition-all"
                    >
                      <Send className="w-4 h-4" />
                      <span>حفظ وتسليم التقرير اليومي ✅</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Employee Recent Daily Submissions */}
              {myRecentEntries.length > 0 && (
                <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5">
                  <div className="font-black text-slate-800 text-xs">آخر تقاريرك اليومية المسجلة:</div>
                  <div className="flex flex-wrap gap-2">
                    {myRecentEntries.map(entry => (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => setSelectedDate(entry.date)}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer flex items-center gap-2 transition-all ${
                          entry.date === selectedDate
                            ? 'bg-emerald-600 text-white border-emerald-700'
                            : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        <span className="font-mono">{entry.date}</span>
                        <span className="text-[10px] opacity-85">({entry.rows.length} صف)</span>
                        <span>
                          {entry.status === 'reviewed' ? '🏅' : entry.status === 'submitted' ? '✅' : '📝'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {!isSeoLeaderView && employeeActiveSheet === 'my_system_tasks' && (
            /* EMPLOYEE SHEET 2: PERSONAL SYSTEM DAILY TASKS */
            <div className="bg-white rounded-2xl border border-teal-200 p-4 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="font-black text-sm text-slate-900">
                    الشيت الثاني: تاسكاتي اليومية المجمعة من السيستم
                  </h2>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    تُجمع هذه المهام تلقائياً من مهامك على السيستم، ويمكنك نقلها إلى شيت التقرير اليومي بضغطة واحدة.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      handlePullSystemTasksIntoSheet1();
                      setEmployeeActiveSheet('my_sheet');
                    }}
                    className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl cursor-pointer flex items-center gap-1.5"
                  >
                    <ArrowDownToLine className="w-4 h-4" />
                    <span>نقل التاسكات إلى شيت التقرير اليومي</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportSeoSystemTasksToExcel(selectedDate, mySystemTasksSummary.rows, brandName);
                      showToast(`تم تصدير شيت تاسكاتك من السيستم ليوم ${selectedDate} 📊`);
                    }}
                    className="px-3.5 py-2 bg-teal-700 hover:bg-teal-800 text-white font-bold rounded-xl cursor-pointer flex items-center gap-1.5"
                  >
                    <Download className="w-4 h-4" />
                    <span>تصدير إكسيل (.xlsx)</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setSystemTasksMode('day_activity')}
                  className={`px-3.5 py-1.5 rounded-xl font-black cursor-pointer ${
                    systemTasksMode === 'day_activity'
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  تاسكات يوم {selectedDate}
                </button>
                <button
                  type="button"
                  onClick={() => setSystemTasksMode('all_active')}
                  className={`px-3.5 py-1.5 rounded-xl font-black cursor-pointer ${
                    systemTasksMode === 'all_active'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  كل تاسكاتي على السيستم
                </button>
              </div>

              {mySystemTasksSummary.rows.length === 0 ? (
                <div className="border border-dashed border-slate-300 rounded-xl p-8 text-center text-slate-500 font-bold">
                  لا توجد تاسكات مسجلة لك على السيستم في هذا النطاق.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-right border-collapse min-w-[900px]">
                    <thead>
                      <tr className="bg-teal-700 text-white font-black">
                        <th className="py-2.5 px-2.5 w-10 text-center border-l border-teal-600">#</th>
                        {SEO_SYSTEM_TASKS_COLUMNS.map((col, idx) => (
                          <th key={idx} className="py-2.5 px-3 border-l border-teal-600 last:border-l-0">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {mySystemTasksSummary.rows.map((row, rIdx) => (
                        <tr key={row.taskId} className="hover:bg-teal-50/40">
                          <td className="py-2 px-2.5 text-center font-mono font-bold text-slate-400 border-l border-slate-100">
                            {rIdx + 1}
                          </td>
                          <td className="py-2 px-3 font-black text-slate-900 border-l border-slate-100 whitespace-nowrap">
                            {row.memberName}
                          </td>
                          <td className="py-2 px-3 font-mono text-slate-600 border-l border-slate-100 whitespace-nowrap">
                            {row.employeeCode}
                          </td>
                          <td className="py-2 px-3 font-bold text-slate-900 border-l border-slate-100 max-w-[220px]">
                            {row.title}
                          </td>
                          <td className="py-2 px-3 text-slate-700 border-l border-slate-100 whitespace-nowrap">
                            {row.clientName}
                          </td>
                          <td className="py-2 px-3 text-slate-600 border-l border-slate-100 whitespace-nowrap">
                            {row.category}
                          </td>
                          <td className="py-2 px-3 text-slate-700 border-l border-slate-100 whitespace-nowrap">
                            {row.priorityLabel}
                          </td>
                          <td className="py-2 px-3 border-l border-slate-100 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                                row.status === 'completed'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : row.status === 'in_progress' || row.status === 'review'
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {row.statusLabel}
                            </span>
                          </td>
                          <td className="py-2 px-3 font-mono font-bold text-teal-800 border-l border-slate-100 text-center">
                            {row.loggedMinutes}
                          </td>
                          <td className="py-2 px-3 font-mono text-slate-600 border-l border-slate-100 whitespace-nowrap">
                            {row.dueDate}
                          </td>
                          <td className="py-2 px-3 border-l border-slate-100 max-w-[160px] truncate">
                            {row.externalUrl !== '-' && /^https?:\/\//i.test(row.externalUrl) ? (
                              <a
                                href={row.externalUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-emerald-700 hover:underline font-mono"
                              >
                                {row.externalUrl}
                              </a>
                            ) : (
                              row.externalUrl
                            )}
                          </td>
                          <td className="py-2 px-3 text-slate-600 max-w-[220px] break-words">
                            {row.description}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
