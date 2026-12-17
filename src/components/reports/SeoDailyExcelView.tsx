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
  Copy
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { SeoDailySheetEntry, TeamMember } from '../../types/crm';
import {
  createDefaultSeoExcelTemplate,
  parseExcelWorkbookBuffer,
  normalizeSheetRows,
  exportSeoDailyEntryToExcel,
  exportConsolidatedSeoDayToExcel,
  exportSeoTemplateToExcel,
  isUserInSeoTeam
} from '../../utils/seoExcelUtils';
import { resolveMemberPrimaryCanonicalId } from '../../utils/userIdentity';
import { getSystemDateString } from '../../utils/timeUtils';

const createEmptyRow = (colCount: number): string[] =>
  Array.from({ length: Math.max(1, colCount) }, () => '');

const padRowToCols = (row: string[], colCount: number): string[] =>
  Array.from({ length: Math.max(1, colCount) }, (_, idx) => (row[idx] ?? ''));

export const SeoDailyExcelView: React.FC = () => {
  const {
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

  // Admin state: template editing & employee filter
  const [adminSubSection, setAdminSubSection] = useState<'reports' | 'team_and_sheet'>('reports');
  const [selectedEmployeeFilter, setSelectedEmployeeFilter] = useState<string>('all');
  const [templateTitleInput, setTemplateTitleInput] = useState<string>(seoExcelTemplate.title);
  const [templateColumnsInput, setTemplateColumnsInput] = useState<string[]>(seoExcelTemplate.columns);
  const [newColumnInput, setNewColumnInput] = useState<string>('');
  const [adminCommentsDraft, setAdminCommentsDraft] = useState<Record<string, string>>({});

  // Employee interactive sheet draft state
  const [draftRows, setDraftRows] = useState<string[][]>([createEmptyRow(seoExcelTemplate.columns.length)]);
  const [draftNotes, setDraftNotes] = useState<string>('');

  const adminFileInputRef = useRef<HTMLInputElement>(null);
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
    () =>
      team.filter(
        m =>
          m.accessLevel !== 'admin' ||
          seoTeamMemberIds.includes(m.id)
      ),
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

  // Employee's own existing entry for selectedDate
  const myCurrentEntry = useMemo(
    () => (currentUser ? findMemberEntryForDate(currentUser, selectedDate) : undefined),
    [seoDailyEntries, currentUser, selectedDate]
  );

  // Sync employee draft when switching date or receiving saved entry
  useEffect(() => {
    if (isManager) return;
    if (myCurrentEntry) {
      const colsCount = activeColumns.length;
      const mapped = (myCurrentEntry.rows || []).map(r => padRowToCols(r, colsCount));
      setDraftRows(mapped.length > 0 ? mapped : [createEmptyRow(colsCount)]);
      setDraftNotes(myCurrentEntry.notes || '');
    } else {
      const sample = (seoExcelTemplate.sampleRows || []).map(r => padRowToCols(r, activeColumns.length));
      setDraftRows(sample.length > 0 ? sample : [createEmptyRow(activeColumns.length)]);
      setDraftNotes('');
    }
  }, [selectedDate, myCurrentEntry?.id, myCurrentEntry?.updatedAt, activeColumns.length, isManager]);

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

  // Admin: upload Excel file as template
  const handleAdminUploadExcelTemplate = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseExcelWorkbookBuffer(buf, file.name);
      const nextTemplate = {
        id: seoExcelTemplate.id || 'seo-template-default',
        title: parsed.sheetName || file.name.replace(/\.[^/.]+$/, '') || 'شيت التقرير اليومي لتيم السيو',
        fileName: file.name,
        columns: parsed.columns,
        sampleRows: parsed.rows.slice(0, 15),
        updatedAt: new Date().toISOString(),
        updatedBy: currentUser?.name || 'الإدارة'
      };
      saveSeoExcelTemplate(nextTemplate);
      showToast(`تم رفع شيت الإكسيل "${file.name}" واعتماد ${parsed.columns.length} عمود بنجاح 📊`);
    } catch (err: any) {
      showError(err?.message || 'تعذر قراءة ملف الإكسيل، تأكد من أن الملف بصيغة .xlsx أو .xls أو .csv');
    } finally {
      if (adminFileInputRef.current) adminFileInputRef.current.value = '';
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
      columns: cleanedCols
    });
    showToast('تم حفظ تعديلات أعمدة وعنوان شيت تيم السيو بنجاح ✅');
  };

  const handleResetDefaultTemplate = () => {
    const def = createDefaultSeoExcelTemplate();
    saveSeoExcelTemplate({
      ...def,
      updatedBy: currentUser?.name || 'الإدارة'
    });
    showToast('تمت استعادة الأعمدة الافتراضية لشيت تيم السيو');
  };

  // Employee: import filled Excel rows directly into daily grid
  const handleEmployeeImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseExcelWorkbookBuffer(buf, file.name);
      if (parsed.rows.length === 0) {
        showError('الملف المرفوع لا يحتوي على صفوف بيانات تحت العناوين');
        return;
      }
      // Align imported columns to active template columns if lengths differ
      const alignedRows = parsed.rows.map(r => padRowToCols(r, activeColumns.length));
      setDraftRows(alignedRows);
      showToast(`تم استيراد ${alignedRows.length} صف من ملف "${file.name}" إلى تقرير اليوم ✅`);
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

  const handleSaveEmployeeEntry = (submitStatus: 'draft' | 'submitted') => {
    if (!currentUser) return;
    const cleanedRows = normalizeSheetRows(draftRows, activeColumns.length);
    if (submitStatus === 'submitted' && cleanedRows.length === 0) {
      showError('يرجى تعبئة صف واحد على الأقل قبل تسليم التقرير اليومي');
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
      submitStatus === 'submitted'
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
  if (!isManager && !isCurrentUserInSeoTeam) {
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
                  ? 'إدارة تقارير تيم السيو اليومية (شيت الإكسيل)'
                  : 'التقرير اليومي لتيم السيو — شيت الإكسيل'}
              </h1>
              <span className="text-[10px] bg-emerald-500/25 text-emerald-200 border border-emerald-400/30 px-2.5 py-0.5 rounded-full font-bold">
                {selectedSeoMembers.length} موظف في تيم السيو
              </span>
            </div>
            <p className="text-[11px] text-emerald-100/85 mt-1 leading-relaxed">
              {isManager
                ? 'اختر الموظفين المنضمين لتيم السيو، ارفع شيت الإكسيل المعتمد، وتابع تقاريرهم اليومية أو صدّر الشيت المجمع.'
                : 'سجّل إنجازاتك اليومية داخل شيت الإكسيل المعتمد أو استورد ملف إكسيل مباشرة، ثم سلّم التقرير للإدارة.'}
            </p>
          </div>
        </div>

        {/* Date Selector & Consolidated Export */}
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

          {isManager && (
            <button
              type="button"
              onClick={() => {
                const entriesForExport: SeoDailySheetEntry[] = dateEntries.map(({ member, entry }) =>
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
                exportConsolidatedSeoDayToExcel(selectedDate, entriesForExport, activeColumns, brandName);
                showToast(`تم تصدير الشيت المجمع لتيم السيو ليوم ${selectedDate} 📗`);
              }}
              className="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-black rounded-xl transition-all cursor-pointer flex items-center gap-1.5 shadow-sm"
            >
              <Download className="w-4 h-4" />
              <span>تصدير شيت اليوم المجمع (.xlsx)</span>
            </button>
          )}
        </div>
      </div>

      {/* ================= ADMIN WORKSPACE ================= */}
      {isManager ? (
        <div className="space-y-4">
          {/* Admin Sub-tabs & Stats */}
          <div className="bg-white rounded-2xl border border-slate-200 p-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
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
                <span>متابعة تقارير اليوم ({submittedCount}/{selectedSeoMembers.length})</span>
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
                <span>اختيار تيم السيو وإعداد شيت الإكسيل</span>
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
              <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 font-bold">
                لم يبدأ: {missingCount}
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
                        الموظفون المختارون هنا فقط تظهر لهم خانة التقرير اليومي (شيت الإكسيل) في حساباتهم.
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
                        ارفع ملف إكسيل (.xlsx / .xls / .csv) لاستخراج الأعمدة تلقائياً أو خصص الأعمدة يدوياً.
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
                          ? `الملف المعتمد حالياً: ${seoExcelTemplate.fileName}`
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
                          onChange={handleAdminUploadExcelTemplate}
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

          {/* SECTION B: DAILY REPORTS MONITOR */}
          {adminSubSection === 'reports' && (
            <div className="space-y-4">
              {/* Filter by SEO Team Member */}
              <div className="bg-white rounded-2xl border border-slate-200 p-3 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-extrabold text-slate-700 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-emerald-600" />
                    <span>موظفو تيم السيو:</span>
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
                  <span>تعديل فريق السيو / رفع إكسيل</span>
                </button>
              </div>

              {selectedSeoMembers.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
                  <Users className="w-10 h-10 text-slate-300 mx-auto" />
                  <h3 className="font-black text-sm text-slate-800">لم يتم اختيار موظفين في تيم السيو بعد</h3>
                  <p className="text-xs text-slate-500">
                    انتقل إلى تبويب "اختيار تيم السيو وإعداد شيت الإكسيل" لتحديد الموظفين ورفع نموذج الإكسيل اليومي.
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
        </div>
      ) : (
        /* ================= SEO EMPLOYEE WORKSPACE ================= */
        <div className="space-y-4">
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
                  الموظف: <strong>{currentUser.name}</strong> • الأعمدة المعتمدة: {activeColumns.length} عمود
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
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
                  onChange={handleEmployeeImportExcel}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={() => {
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
                  onClick={() => handleSaveEmployeeEntry('draft')}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-xl cursor-pointer flex items-center gap-1.5"
                >
                  <Save className="w-4 h-4 text-slate-600" />
                  <span>حفظ مسودة</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSaveEmployeeEntry('submitted')}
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
        </div>
      )}
    </div>
  );
};
