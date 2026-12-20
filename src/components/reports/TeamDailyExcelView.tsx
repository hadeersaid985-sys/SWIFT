import React, { useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  Download,
  Users,
  Calendar,
  ShieldCheck,
  Clock,
  CheckCircle2,
  AlertCircle,
  Search,
  ChevronDown,
  ChevronUp,
  Layers,
  ListTodo,
  ExternalLink,
  UserCheck,
  Lock,
  Filter
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import {
  TEAM_DAILY_TASKS_COLUMNS,
  buildAllTeamDailyReport,
  exportAllTeamDailySheetOnlyToExcel,
  exportAllTeamDailyToExcel,
  exportSingleMemberDailyToExcel,
  isTeamDailyReportAllowed
} from '../../utils/teamDailyReportUtils';
import { DEFAULT_SEO_DAILY_COLUMNS, normalizeSheetRows } from '../../utils/seoExcelUtils';
import { getSystemDateString } from '../../utils/timeUtils';

const formatDuration = (minutes: number): string => {
  const mins = Math.max(0, Math.round(minutes || 0));
  if (mins === 0) return '0 د';
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hrs === 0) return `${rem} د`;
  if (rem === 0) return `${hrs} س`;
  return `${hrs} س ${rem} د`;
};

const getStatusBadgeClasses = (status: string): string => {
  switch (status) {
    case 'completed':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'in_progress':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'review':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
};

const getAttendanceBadgeClasses = (status?: string): string => {
  switch (status) {
    case 'present':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'late':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'leave':
      return 'bg-purple-50 text-purple-700 border-purple-200';
    case 'absent':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    default:
      return 'bg-slate-50 text-slate-500 border-slate-200';
  }
};

export const TeamDailyExcelView: React.FC = () => {
  const {
    team,
    tasks,
    seoDailyEntries,
    seoExcelTemplate,
    attendanceRecords,
    brandConfig,
    isManager,
    setActiveTab
  } = useCRM();

  const [selectedDate, setSelectedDate] = useState<string>(() => getSystemDateString());
  const [subTab, setSubTab] = useState<'overview' | 'consolidated_sheet' | 'seo_sheets'>('overview');
  const [mode, setMode] = useState<'day_activity' | 'all_active'>('day_activity');
  const [specialtyFilter, setSpecialtyFilter] = useState<string>('all');
  const [memberFilter, setMemberFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [expandedMemberIds, setExpandedMemberIds] = useState<Record<string, boolean>>({});
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const brandName = brandConfig?.brandName || 'سويفت مايند';

  const activeSeoColumns = useMemo(
    () =>
      seoExcelTemplate?.columns && seoExcelTemplate.columns.length > 0
        ? seoExcelTemplate.columns
        : DEFAULT_SEO_DAILY_COLUMNS,
    [seoExcelTemplate?.columns]
  );

  const report = useMemo(
    () =>
      buildAllTeamDailyReport({
        team,
        tasks,
        seoDailyEntries,
        attendanceRecords,
        selectedDate,
        mode,
        specialtyFilter,
        memberFilter,
        searchQuery,
        includeAdmins: false
      }),
    [team, tasks, seoDailyEntries, attendanceRecords, selectedDate, mode, specialtyFilter, memberFilter, searchQuery]
  );

  const nonAdminMembers = useMemo(
    () => (team || []).filter(m => m && m.accessLevel !== 'admin' && m.id !== 'user-1'),
    [team]
  );

  const triggerToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3200);
  };

  if (!isTeamDailyReportAllowed(isManager)) {
    return (
      <div dir="rtl" className="max-w-xl mx-auto mt-16 p-8 bg-white rounded-3xl border border-rose-200 shadow-sm text-center">
        <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center border border-rose-200">
          <Lock className="w-7 h-7" />
        </div>
        <h2 className="text-lg font-black text-slate-900 mb-2">
          هذا التقرير خاص بالأدمن فقط
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed mb-5">
          تقرير وشيت التيم اليومي لجميع التخصصات متاح حصريًا لحساب الإدارة العامة ولا يظهر لأي موظف أو قائد فريق.
        </p>
        <button
          type="button"
          onClick={() => setActiveTab('work_queue')}
          className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer transition-colors"
        >
          العودة لقائمة عملي
        </button>
      </div>
    );
  }

  const toggleMemberExpand = (memberId: string) => {
    setExpandedMemberIds(prev => ({
      ...prev,
      [memberId]: !prev[memberId]
    }));
  };

  const handleExportFull = () => {
    exportAllTeamDailyToExcel(selectedDate, report, brandName, activeSeoColumns);
    triggerToast(`تم تصدير الشيت الشامل (3 شيتات) ليوم ${selectedDate}`);
  };

  const handleExportSheetOnly = () => {
    exportAllTeamDailySheetOnlyToExcel(selectedDate, report.taskRows, brandName);
    triggerToast(`تم تصدير شيت شغل التيم التفصيلي ليوم ${selectedDate}`);
  };

  const handleExportMember = (memberReport: (typeof report.memberReports)[number]) => {
    exportSingleMemberDailyToExcel(selectedDate, memberReport, brandName);
    triggerToast(`تم تصدير شيت ${memberReport.member.name} ليوم ${selectedDate}`);
  };

  const resetFilters = () => {
    setSpecialtyFilter('all');
    setMemberFilter('all');
    setSearchQuery('');
  };

  const hasActiveFilters =
    specialtyFilter !== 'all' || memberFilter !== 'all' || searchQuery.trim().length > 0;

  return (
    <div dir="rtl" className="space-y-4 sm:space-y-5 pb-10">
      {toastMessage && (
        <div className="fixed bottom-5 left-5 z-50 flex items-center gap-2 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-bold border border-slate-700">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-l from-slate-900 via-indigo-950 to-slate-900 text-white p-5 sm:p-6 shadow-md border border-indigo-900/60">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-400/20 text-amber-200 border border-amber-400/40 text-[11px] font-black">
                <ShieldCheck className="w-3.5 h-3.5" />
                خاص بالأدمن فقط
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-500/25 text-indigo-100 border border-indigo-400/30 text-[11px] font-bold">
                <Users className="w-3.5 h-3.5" />
                {report.stats.totalMembers} موظف
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-100 border border-emerald-400/30 text-[11px] font-bold">
                <Layers className="w-3.5 h-3.5" />
                {report.specialtyStats.length} تخصص
              </span>
            </div>

            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-2xl bg-indigo-500/25 border border-indigo-400/30 shrink-0">
                <FileSpreadsheet className="w-6 h-6 text-indigo-200" />
              </div>
              <div>
                <h1 className="text-lg sm:text-xl font-black tracking-tight">
                  تقرير وشيت التيم اليومي (كل التخصصات)
                </h1>
                <p className="text-xs text-slate-300 mt-0.5">
                  متابعة يومية شاملة لشغل جميع أعضاء الفريق باختلاف تخصصاتهم، الحضور والانصراف، الوقت المسجل، وتقارير شيت السيو في مكان واحد.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5">
            <label className="flex items-center gap-2 bg-white/10 hover:bg-white/15 border border-white/20 rounded-xl px-3 py-2 text-xs font-bold transition-colors">
              <Calendar className="w-4 h-4 text-indigo-200 shrink-0" />
              <input
                type="date"
                value={selectedDate}
                onChange={e => setSelectedDate(e.target.value)}
                aria-label="اختيار تاريخ التقرير اليومي"
                className="bg-transparent text-white text-xs font-bold focus:outline-none cursor-pointer"
              />
            </label>

            <button
              type="button"
              onClick={handleExportSheetOnly}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold transition-all cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>تصدير شيت شغل اليوم (.xlsx)</span>
            </button>

            <button
              type="button"
              onClick={handleExportFull}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-black shadow-sm transition-all cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>تصدير الشيت الشامل (3 شيتات .xlsx)</span>
            </button>
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSubTab('overview')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                subTab === 'overview'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>ملخص التيم والتخصصات</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('consolidated_sheet')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                subTab === 'consolidated_sheet'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>الشيت اليومي المجمع ({report.taskRows.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('seo_sheets')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                subTab === 'seo_sheets'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <ListTodo className="w-4 h-4" />
              <span>تقارير شيت السيو اليومية ({report.seoEntriesForDate.length})</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 bg-white/10 p-1 rounded-xl border border-white/15">
            <button
              type="button"
              onClick={() => setMode('day_activity')}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                mode === 'day_activity'
                  ? 'bg-indigo-500 text-white'
                  : 'text-slate-200 hover:bg-white/10'
              }`}
            >
              شغل يوم {selectedDate}
            </button>
            <button
              type="button"
              onClick={() => setMode('all_active')}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                mode === 'all_active'
                  ? 'bg-indigo-500 text-white'
                  : 'text-slate-200 hover:bg-white/10'
              }`}
            >
              كل مهام التيم النشطة
            </button>
          </div>
        </div>
      </div>

      {report.recentActiveDates.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-3 flex flex-wrap items-center gap-2 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5 ml-1">
            <Calendar className="w-3.5 h-3.5 text-indigo-600" />
            أيام بها شغل مسجل:
          </span>
          {report.recentActiveDates.map(d => (
            <button
              key={d}
              type="button"
              onClick={() => setSelectedDate(d)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border transition-colors cursor-pointer ${
                selectedDate === d
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-indigo-50 hover:border-indigo-300'
              }`}
            >
              {d}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 sm:gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-indigo-600" />
            موظفون نشطون
          </div>
          <div className="mt-1.5 text-xl font-black text-slate-900 font-mono">
            {report.stats.activeMembers}
            <span className="text-xs font-bold text-slate-400 mr-1">/ {report.stats.totalMembers}</span>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
            <ListTodo className="w-3.5 h-3.5 text-slate-700" />
            إجمالي التاسكات
          </div>
          <div className="mt-1.5 text-xl font-black text-slate-900 font-mono">
            {report.stats.totalTasks}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-3.5 shadow-2xs">
          <div className="text-[11px] font-bold text-emerald-700 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" />
            مكتمل
          </div>
          <div className="mt-1.5 text-xl font-black text-emerald-700 font-mono">
            {report.stats.completed}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-blue-200 p-3.5 shadow-2xs">
          <div className="text-[11px] font-bold text-blue-700 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            قيد التنفيذ
          </div>
          <div className="mt-1.5 text-xl font-black text-blue-700 font-mono">
            {report.stats.inProgress}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-amber-200 p-3.5 shadow-2xs">
          <div className="text-[11px] font-bold text-amber-700 flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5" />
            معلق
          </div>
          <div className="mt-1.5 text-xl font-black text-amber-700 font-mono">
            {report.stats.pending}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-indigo-200 p-3.5 shadow-2xs">
          <div className="text-[11px] font-bold text-indigo-700 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            الوقت المسجل
          </div>
          <div className="mt-1.5 text-base font-black text-indigo-700">
            {formatDuration(report.stats.totalMinutes)}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-teal-200 p-3.5 shadow-2xs">
          <div className="text-[11px] font-bold text-teal-700 flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5" />
            الحضور المسجل
          </div>
          <div className="mt-1.5 text-xl font-black text-teal-700 font-mono">
            {report.stats.presentCount}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-3 shadow-2xs">
        <div className="flex flex-col md:flex-row md:items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="ابحث باسم الموظف، التخصص، العميل، أو عنوان التاسك..."
              className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-400 text-xs focus:outline-none transition-colors"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <Filter className="w-3.5 h-3.5 text-indigo-600" />
              <select
                value={specialtyFilter}
                onChange={e => setSpecialtyFilter(e.target.value)}
                aria-label="فلتر التخصص"
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 focus:outline-none focus:border-indigo-400 cursor-pointer"
              >
                <option value="all">كل التخصصات ({report.specialties.length})</option>
                {report.specialties.map(sp => (
                  <option key={sp} value={sp}>
                    {sp}
                  </option>
                ))}
              </select>
            </div>

            <select
              value={memberFilter}
              onChange={e => setMemberFilter(e.target.value)}
              aria-label="فلتر الموظف"
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 focus:outline-none focus:border-indigo-400 cursor-pointer"
            >
              <option value="all">كل الموظفين ({nonAdminMembers.length})</option>
              {nonAdminMembers.map(m => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.role || 'عام'})
                </option>
              ))}
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer transition-colors"
              >
                مسح الفلاتر
              </button>
            )}
          </div>
        </div>

        {report.specialtyStats.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setSpecialtyFilter('all')}
              className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                specialtyFilter === 'all'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              كل التخصصات
            </button>
            {report.specialtyStats.map(sp => (
              <button
                key={sp.specialty}
                type="button"
                onClick={() =>
                  setSpecialtyFilter(prev => (prev === sp.specialty ? 'all' : sp.specialty))
                }
                className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                  specialtyFilter === sp.specialty
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50'
                }`}
              >
                <span>{sp.specialty}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                    specialtyFilter === sp.specialty
                      ? 'bg-white/25 text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {sp.totalTasks}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {subTab === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {report.specialtyStats.map(sp => {
              const isSelected = specialtyFilter === sp.specialty;
              return (
                <button
                  key={sp.specialty}
                  type="button"
                  onClick={() =>
                    setSpecialtyFilter(prev => (prev === sp.specialty ? 'all' : sp.specialty))
                  }
                  className={`text-right p-4 rounded-2xl border transition-all cursor-pointer shadow-2xs ${
                    isSelected
                      ? 'bg-indigo-50 border-indigo-400 ring-2 ring-indigo-200'
                      : 'bg-white border-slate-200 hover:border-indigo-300 hover:bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <h3 className="text-xs font-black text-slate-900">{sp.specialty}</h3>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 shrink-0">
                      {sp.memberCount} موظف
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center mt-3">
                    <div className="bg-slate-50 rounded-xl p-1.5 border border-slate-100">
                      <div className="text-[10px] text-slate-500 font-bold">التاسكات</div>
                      <div className="text-sm font-black text-slate-900 font-mono">
                        {sp.totalTasks}
                      </div>
                    </div>
                    <div className="bg-emerald-50 rounded-xl p-1.5 border border-emerald-100">
                      <div className="text-[10px] text-emerald-700 font-bold">مكتمل</div>
                      <div className="text-sm font-black text-emerald-700 font-mono">
                        {sp.completed}
                      </div>
                    </div>
                    <div className="bg-indigo-50 rounded-xl p-1.5 border border-indigo-100">
                      <div className="text-[10px] text-indigo-700 font-bold">الوقت</div>
                      <div className="text-[11px] font-black text-indigo-700 mt-0.5">
                        {formatDuration(sp.loggedMinutes)}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/60">
              <div>
                <h2 className="text-sm font-black text-slate-900">
                  تقرير كل موظف يوم {selectedDate} ({report.memberReports.length} موظف)
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  اضغط على أي موظف لعرض تفاصيل تاسكاته اليومية والحضور وصفوف شيت السيو إن وجدت.
                </p>
              </div>
              {report.stats.totalTasks === 0 && mode === 'day_activity' && report.recentActiveDates.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedDate(report.recentActiveDates[0])}
                  className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer self-start sm:self-auto"
                >
                  عرض آخر يوم نشط ({report.recentActiveDates[0]})
                </button>
              )}
            </div>

            {report.memberReports.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                لا توجد نتائج مطابقة للفلاتر الحالية.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {report.memberReports.map(mr => {
                  const isExpanded = Boolean(expandedMemberIds[mr.member.id]);
                  return (
                    <div key={mr.member.id} className="bg-white">
                      <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors">
                        <button
                          type="button"
                          onClick={() => toggleMemberExpand(mr.member.id)}
                          className="flex items-center gap-3 text-right flex-1 min-w-0 cursor-pointer"
                        >
                          <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 font-black text-sm flex items-center justify-center shrink-0 border border-indigo-200">
                            {(mr.member.name || '?').slice(0, 1)}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-black text-sm text-slate-900 truncate">
                                {mr.member.name}
                              </span>
                              <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                                {mr.member.employeeCode || '-'}
                              </span>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                                {mr.specialty}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getAttendanceBadgeClasses(
                                  mr.attendance?.status
                                )}`}
                              >
                                {mr.attendanceLabel}
                                {mr.attendance?.checkInTime ? ` (${mr.attendance.checkInTime})` : ''}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                              {mr.department}
                              {mr.seoEntry ? ` • شيت السيو: ${mr.seoStatusLabel} (${mr.seoRowsCount} صف)` : ''}
                            </div>
                          </div>
                        </button>

                        <div className="flex flex-wrap items-center gap-2">
                          <div className="flex items-center gap-1.5 text-[11px] font-bold">
                            <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 font-mono">
                              {mr.stats.totalTasks} تاسك
                            </span>
                            <span className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono">
                              {mr.stats.completed} مكتمل
                            </span>
                            <span className="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 font-mono">
                              {mr.stats.inProgress} جاري
                            </span>
                            <span className="px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200">
                              {formatDuration(mr.stats.loggedMinutes)}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleExportMember(mr)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold cursor-pointer transition-colors"
                            title={`تصدير شيت ${mr.member.name}`}
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>إكسيل</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => toggleMemberExpand(mr.member.id)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                            aria-label={isExpanded ? 'إخفاء التفاصيل' : 'عرض التفاصيل'}
                          >
                            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="px-4 pb-4 pt-1 bg-slate-50/60 border-t border-slate-100 space-y-3">
                          {mr.attendance && (
                            <div className="flex flex-wrap items-center gap-3 text-xs bg-white rounded-xl border border-slate-200 p-2.5">
                              <span className="font-bold text-slate-700">الحضور:</span>
                              <span className="text-slate-600">{mr.attendanceLabel}</span>
                              <span className="text-slate-500">
                                دخول: <strong className="font-mono text-slate-800">{mr.attendance.checkInTime || '-'}</strong>
                              </span>
                              <span className="text-slate-500">
                                خروج: <strong className="font-mono text-slate-800">{mr.attendance.checkOutTime || '-'}</strong>
                              </span>
                            </div>
                          )}

                          {mr.tasks.length === 0 ? (
                            <div className="text-xs text-slate-500 bg-white rounded-xl border border-dashed border-slate-300 p-4 text-center">
                              لا توجد تاسكات مسجلة لـ {mr.member.name} في هذا النطاق.
                            </div>
                          ) : (
                            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                              <table className="w-full text-right text-xs border-collapse min-w-[760px]">
                                <thead className="bg-slate-100 text-slate-700">
                                  <tr>
                                    <th className="p-2.5 border-b border-l border-slate-200 font-black">الربط</th>
                                    <th className="p-2.5 border-b border-l border-slate-200 font-black">عنوان التاسك</th>
                                    <th className="p-2.5 border-b border-l border-slate-200 font-black">العميل</th>
                                    <th className="p-2.5 border-b border-l border-slate-200 font-black">الأولوية</th>
                                    <th className="p-2.5 border-b border-l border-slate-200 font-black">الحالة</th>
                                    <th className="p-2.5 border-b border-l border-slate-200 font-black">الوقت</th>
                                    <th className="p-2.5 border-b border-slate-200 font-black">ملاحظات / رابط</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {mr.tasks.map(t => (
                                    <tr key={`${mr.member.id}-${t.taskId}`} className="hover:bg-slate-50">
                                      <td className="p-2.5 border-l border-slate-100 whitespace-nowrap">
                                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                          t.assignmentType === 'مسند'
                                            ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                            : 'bg-purple-50 text-purple-700 border-purple-200'
                                        }`}>
                                          {t.assignmentType}
                                        </span>
                                      </td>
                                      <td className="p-2.5 border-l border-slate-100 font-bold text-slate-900">
                                        {t.title}
                                      </td>
                                      <td className="p-2.5 border-l border-slate-100 text-slate-600">
                                        {t.clientName}
                                      </td>
                                      <td className="p-2.5 border-l border-slate-100 text-slate-600 whitespace-nowrap">
                                        {t.priorityLabel}
                                      </td>
                                      <td className="p-2.5 border-l border-slate-100 whitespace-nowrap">
                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${getStatusBadgeClasses(t.status)}`}>
                                          {t.statusLabel}
                                        </span>
                                      </td>
                                      <td className="p-2.5 border-l border-slate-100 font-mono text-slate-700 whitespace-nowrap">
                                        {t.loggedMinutes} د
                                      </td>
                                      <td className="p-2.5 text-slate-600 max-w-[260px]">
                                        <div className="truncate">{t.description}</div>
                                        {t.externalUrl !== '-' && (
                                          <a
                                            href={t.externalUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 text-[10px] text-indigo-600 hover:underline mt-0.5"
                                          >
                                            <ExternalLink className="w-3 h-3" />
                                            فتح الرابط
                                          </a>
                                        )}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}

                          {mr.seoEntry && (
                            <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-3">
                              <div className="flex items-center justify-between gap-2 mb-2">
                                <span className="text-xs font-black text-emerald-800">
                                  تقرير شيت السيو اليومي ({mr.seoStatusLabel} — {mr.seoRowsCount} صف)
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setActiveTab('seo_daily_report')}
                                  className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                                >
                                  فتح في شاشة السيو
                                </button>
                              </div>
                              {mr.seoEntry.notes && (
                                <p className="text-[11px] text-emerald-900 mb-2">ملاحظات: {mr.seoEntry.notes}</p>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'consolidated_sheet' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-black text-slate-900">
                الشيت اليومي المجمع لكل التيم ({report.taskRows.length} مهمة)
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {mode === 'day_activity'
                  ? `يعرض كل الشغل المسجل والمعدل ليوم ${selectedDate} لجميع التخصصات.`
                  : 'يعرض كل مهام التيم النشطة بغض النظر عن التاريخ.'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportSheetOnly}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer self-start sm:self-auto"
            >
              <Download className="w-4 h-4" />
              <span>تصدير هذا الجدول إكسيل (.xlsx)</span>
            </button>
          </div>

          {report.taskRows.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <p className="text-sm font-bold text-slate-600">
                لا توجد مهام مسجلة ليوم {selectedDate} وفق الفلاتر الحالية.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {mode === 'day_activity' && (
                  <button
                    type="button"
                    onClick={() => setMode('all_active')}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                  >
                    عرض كل مهام التيم النشطة
                  </button>
                )}
                {report.recentActiveDates.length > 0 && report.recentActiveDates[0] !== selectedDate && (
                  <button
                    type="button"
                    onClick={() => setSelectedDate(report.recentActiveDates[0])}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
                  >
                    الانتقال لآخر يوم نشط ({report.recentActiveDates[0]})
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[680px] overflow-y-auto">
              <table className="w-full text-right text-xs border-collapse min-w-[1400px]">
                <thead className="sticky top-0 z-10 bg-slate-800 text-white">
                  <tr>
                    <th className="p-2.5 border-l border-slate-700 text-center w-10">#</th>
                    {TEAM_DAILY_TASKS_COLUMNS.map(col => (
                      <th
                        key={col}
                        className="p-2.5 border-l border-slate-700 font-black whitespace-nowrap"
                      >
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {report.taskRows.map((row, idx) => (
                    <tr
                      key={`${row.memberId}-${row.taskId}-${idx}`}
                      className={idx % 2 === 0 ? 'bg-white hover:bg-indigo-50/40' : 'bg-slate-50/50 hover:bg-indigo-50/40'}
                    >
                      <td className="p-2.5 border-l border-slate-200 text-center font-mono text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="p-2.5 border-l border-slate-200 font-black text-slate-900 whitespace-nowrap">
                        {row.memberName}
                      </td>
                      <td className="p-2.5 border-l border-slate-200 font-mono text-slate-600 whitespace-nowrap">
                        {row.employeeCode}
                      </td>
                      <td className="p-2.5 border-l border-slate-200 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                          {row.specialty}
                        </span>
                      </td>
                      <td className="p-2.5 border-l border-slate-200 text-slate-600 whitespace-nowrap">
                        {row.department}
                      </td>
                      <td className="p-2.5 border-l border-slate-200 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                            row.assignmentType === 'مسند'
                              ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                              : 'bg-purple-50 text-purple-700 border-purple-200'
                          }`}
                        >
                          {row.assignmentType}
                        </span>
                      </td>
                      <td className="p-2.5 border-l border-slate-200 font-bold text-slate-900 min-w-[220px]">
                        {row.title}
                      </td>
                      <td className="p-2.5 border-l border-slate-200 text-slate-700 whitespace-nowrap">
                        {row.clientName}
                      </td>
                      <td className="p-2.5 border-l border-slate-200 text-slate-600 whitespace-nowrap">
                        {row.category}
                      </td>
                      <td className="p-2.5 border-l border-slate-200 text-slate-700 whitespace-nowrap">
                        {row.priorityLabel}
                      </td>
                      <td className="p-2.5 border-l border-slate-200 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${getStatusBadgeClasses(row.status)}`}>
                          {row.statusLabel}
                        </span>
                      </td>
                      <td className="p-2.5 border-l border-slate-200 font-mono text-slate-800 whitespace-nowrap text-center">
                        {row.loggedMinutes}
                      </td>
                      <td className="p-2.5 border-l border-slate-200 font-mono text-slate-600 whitespace-nowrap">
                        {row.dueDate}
                      </td>
                      <td className="p-2.5 border-l border-slate-200 max-w-[180px] truncate">
                        {row.externalUrl !== '-' ? (
                          <a
                            href={row.externalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-indigo-600 hover:underline font-bold"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0" />
                            <span className="truncate">رابط</span>
                          </a>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="p-2.5 text-slate-600 min-w-[200px] max-w-[300px] truncate">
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

      {subTab === 'seo_sheets' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 bg-emerald-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-black text-emerald-950">
                تقارير شيت السيو اليومية ليوم {selectedDate} ({report.seoEntriesForDate.length} تقرير)
              </h2>
              <p className="text-[11px] text-emerald-800 mt-0.5">
                عرض مباشر للشيتات المرفوعة من تيم السيو ضمن التقرير الشامل للإدارة.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('seo_daily_report')}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer self-start sm:self-auto"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>فتح شاشة إدارة شيت السيو</span>
            </button>
          </div>

          {report.seoEntriesForDate.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              لا توجد تقارير شيت سيو مسجلة ليوم {selectedDate}.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {report.seoEntriesForDate.map(entry => {
                const cols = entry.columns?.length ? entry.columns : activeSeoColumns;
                const rows = normalizeSheetRows(entry.rows || [], cols.length);
                const statusLabel =
                  entry.status === 'reviewed'
                    ? 'تمت المراجعة ✅'
                    : entry.status === 'submitted'
                    ? 'تم التسليم ✅'
                    : 'مسودة';
                return (
                  <div key={entry.id} className="p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-black text-sm text-slate-900">{entry.employeeName}</span>
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                          {entry.date}
                        </span>
                        <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {statusLabel}
                        </span>
                        <span className="text-[11px] font-bold text-slate-500">
                          {rows.length} صف
                        </span>
                      </div>
                      {entry.notes && (
                        <p className="text-xs text-slate-600">ملاحظات: {entry.notes}</p>
                      )}
                    </div>

                    {rows.length > 0 && (
                      <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full text-right text-xs border-collapse min-w-[700px]">
                          <thead className="bg-emerald-700 text-white">
                            <tr>
                              <th className="p-2 border-l border-emerald-600 text-center w-10">#</th>
                              {cols.map((c, ci) => (
                                <th key={`${entry.id}-col-${ci}`} className="p-2 border-l border-emerald-600 font-bold whitespace-nowrap">
                                  {c}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {rows.map((r, ri) => (
                              <tr key={`${entry.id}-row-${ri}`} className={ri % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'}>
                                <td className="p-2 border-l border-slate-200 text-center font-mono text-slate-500">
                                  {ri + 1}
                                </td>
                                {r.map((cell, ci) => (
                                  <td key={`${entry.id}-c-${ri}-${ci}`} className="p-2 border-l border-slate-200 text-slate-800 whitespace-pre-wrap">
                                    {cell || '-'}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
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
  );
};
