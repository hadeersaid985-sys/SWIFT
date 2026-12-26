import React, { useMemo, useState } from 'react';
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  Users,
  Receipt,
  FileSpreadsheet,
  Calendar,
  CheckCircle2,
  AlertCircle,
  Scale
} from 'lucide-react';
import {
  ClientFinancialContract,
  CompanyExpense,
  MonthlyPayrollRecord,
  RecurringObligation,
  TeamMember
} from '../../types/crm';
import {
  buildSwiftProfitLossSeries,
  calculatePayrollForMonth,
  collectRelevantMonths,
  formatMonthArabic,
  normalizeMonthKey
} from '../../utils/swiftFinanceLogic';
import { exportSwiftProfitLossToExcel } from '../../utils/excelExport';
import { calculateCashSalesCommissionsForMonth } from '../../utils/swiftFinanceExtras';
import { MonthOverMonthComparisonCard } from './MonthOverMonthComparisonCard';

interface SwiftProfitLossPanelProps {
  team: TeamMember[];
  clientFinancialContracts: ClientFinancialContract[];
  companyExpenses: CompanyExpense[];
  monthlyPayrolls: MonthlyPayrollRecord[];
  recurringObligations: RecurringObligation[];
  selectedMonth: string;
  onSelectMonth: (monthKey: string) => void;
  brandName: string;
  currency: string;
}

export const SwiftProfitLossPanel: React.FC<SwiftProfitLossPanelProps> = ({
  team,
  clientFinancialContracts,
  companyExpenses,
  monthlyPayrolls,
  recurringObligations,
  selectedMonth,
  onSelectMonth,
  brandName,
  currency
}) => {
  const currentYear = String(new Date().getFullYear());
  const [yearFilter, setYearFilter] = useState<string>(currentYear);
  const [viewMode, setViewMode] = useState<'all_months' | 'selected_month'>('all_months');

  const availableYears = useMemo(() => {
    const years = new Set<string>([currentYear]);
    const addYear = (val?: string | null) => {
      const m = normalizeMonthKey(val);
      if (m) years.add(m.slice(0, 4));
    };
    clientFinancialContracts.forEach(c => (c.payments || []).forEach(p => addYear(p.paymentDate)));
    companyExpenses.forEach(e => addYear(e.date));
    monthlyPayrolls.forEach(p => addYear(p.month));
    recurringObligations.forEach(r => r.paidThisPeriod && addYear(r.lastPaidDate));
    addYear(selectedMonth);
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [clientFinancialContracts, companyExpenses, monthlyPayrolls, recurringObligations, selectedMonth, currentYear]);

  const relevantMonths = useMemo(() => {
    const months = collectRelevantMonths({
      clientFinancialContracts,
      companyExpenses,
      monthlyPayrolls,
      recurringObligations,
      extraMonths: [selectedMonth, new Date().toISOString().slice(0, 7)],
      yearFilter
    });
    return months;
  }, [clientFinancialContracts, companyExpenses, monthlyPayrolls, recurringObligations, selectedMonth, yearFilter]);

  const { rows, totals } = useMemo(
    () =>
      buildSwiftProfitLossSeries({
        months: viewMode === 'selected_month' ? [selectedMonth] : relevantMonths,
        team,
        clientFinancialContracts,
        companyExpenses,
        monthlyPayrolls,
        recurringObligations
      }),
    [viewMode, selectedMonth, relevantMonths, team, clientFinancialContracts, companyExpenses, monthlyPayrolls, recurringObligations]
  );

  const selectedMonthRow = useMemo(() => {
    const res = buildSwiftProfitLossSeries({
      months: [selectedMonth],
      team,
      clientFinancialContracts,
      companyExpenses,
      monthlyPayrolls,
      recurringObligations
    });
    return res.rows[0];
  }, [selectedMonth, team, clientFinancialContracts, companyExpenses, monthlyPayrolls, recurringObligations]);

  const selectedMonthDetails = useMemo(() => {
    const payments = clientFinancialContracts.flatMap(c =>
      (c.payments || [])
        .filter(p => normalizeMonthKey(p.paymentDate) === selectedMonth)
        .map(p => ({ ...p, clientName: c.clientName, companyName: c.companyName, serviceTitle: c.serviceTitle }))
    );
    const expenses = companyExpenses.filter(e => normalizeMonthKey(e.date) === selectedMonth);
    const payroll = calculatePayrollForMonth(team, selectedMonth, monthlyPayrolls);
    const recurring = recurringObligations.filter(
      r => r.paidThisPeriod && r.lastPaidDate && normalizeMonthKey(r.lastPaidDate) === selectedMonth
    );
    const commissions = calculateCashSalesCommissionsForMonth(clientFinancialContracts, selectedMonth);
    return { payments, expenses, payroll, recurring, commissions };
  }, [clientFinancialContracts, companyExpenses, team, monthlyPayrolls, recurringObligations, selectedMonth]);

  const maxBarValue = useMemo(() => {
    let max = 1000;
    rows.forEach(r => {
      max = Math.max(max, r.collectedRevenue, r.totalCosts);
    });
    return max;
  }, [rows]);

  const displayTotals = viewMode === 'selected_month' && selectedMonthRow ? selectedMonthRow : totals;

  return (
    <div className="space-y-5">
      {/* Controls Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <Scale className="w-4 h-4 text-indigo-600" />
            <span>حساب مكسب وخسارة سويفت (للأدمن فقط 🔒)</span>
          </h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            مبني على التحصيلات الفعلية وتواريخ دفع كل قسط — وتُحتسب رواتب الموظفين تلقائياً بدءاً من شهر بداية كل موظف فقط.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setViewMode('all_months')}
              className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                viewMode === 'all_months' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-600'
              }`}
            >
              تقرير الأشهر
            </button>
            <button
              type="button"
              onClick={() => setViewMode('selected_month')}
              className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                viewMode === 'selected_month' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-600'
              }`}
            >
              الشهر المحدد فقط
            </button>
          </div>

          {viewMode === 'all_months' && (
            <select
              value={yearFilter}
              onChange={e => setYearFilter(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-800"
            >
              <option value="all">كل السنوات</option>
              {availableYears.map(y => (
                <option key={y} value={y}>
                  سنة {y}
                </option>
              ))}
            </select>
          )}

          <input
            type="month"
            value={selectedMonth}
            onChange={e => onSelectMonth(e.target.value)}
            className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-800"
            title="اختر الشهر لعرض تفاصيله"
          />

          <button
            type="button"
            onClick={() => exportSwiftProfitLossToExcel(rows, totals, brandName, currency)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer shadow-xs"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>تصدير إكسيل</span>
          </button>
        </div>
      </div>

      {/* Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white p-4 rounded-2xl border border-emerald-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500">
              إجمالي المقبوضات الفعلية
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl font-black text-emerald-700 mt-2 font-mono">
            +{displayTotals.collectedRevenue.toLocaleString()} {currency}
          </div>
          <p className="text-[10px] text-slate-400 font-semibold mt-1">
            {displayTotals.paymentsCount} دفعة / قسط محصل بالفعل
          </p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500">
              رواتب الموظفين النشطين
            </span>
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl font-black text-slate-900 mt-2 font-mono">
            -{displayTotals.salariesExpense.toLocaleString()} {currency}
          </div>
          <p className="text-[10px] text-slate-400 font-semibold mt-1">
            {viewMode === 'selected_month'
              ? `${selectedMonthDetails.payroll.activeCount} موظف نشط في ${formatMonthArabic(selectedMonth)}`
              : 'مجموع رواتب الموظفين من شهر بداية كل موظف'}
          </p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500">
              المصروفات التشغيلية والالتزامات
            </span>
            <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <Receipt className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl font-black text-rose-700 mt-2 font-mono">
            -{(displayTotals.operatingExpenses + displayTotals.recurringExpenses + (displayTotals.salesCommissionsExpense || 0)).toLocaleString()} {currency}
          </div>
          <p className="text-[10px] text-slate-400 font-semibold mt-1">
            تشغيل: {displayTotals.operatingExpenses.toLocaleString()} • التزامات: {displayTotals.recurringExpenses.toLocaleString()} • عمولات: {(displayTotals.salesCommissionsExpense || 0).toLocaleString()}
          </p>
        </div>

        <div
          className={`p-4 rounded-2xl border shadow-xs ${
            displayTotals.netProfit >= 0
              ? 'bg-gradient-to-br from-emerald-600 to-teal-700 border-emerald-700 text-white'
              : 'bg-gradient-to-br from-rose-600 to-red-700 border-rose-700 text-white'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-white/90">
              صافي مكسب / خسارة سويفت
            </span>
            <div className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center">
              {displayTotals.netProfit >= 0 ? (
                <TrendingUp className="w-4 h-4" />
              ) : (
                <TrendingDown className="w-4 h-4" />
              )}
            </div>
          </div>
          <div className="text-xl font-black mt-2 font-mono">
            {displayTotals.netProfit >= 0 ? '+' : ''}
            {displayTotals.netProfit.toLocaleString()} {currency}
          </div>
          <div className="flex items-center justify-between mt-1.5 text-[10px] font-bold">
            <span className="px-2 py-0.5 rounded-full bg-white/20">
              {displayTotals.status === 'profit'
                ? '✅ سويفت في حالة مكسب'
                : displayTotals.status === 'loss'
                ? '⚠️ سويفت في حالة خسارة'
                : 'تعادل (صفر)'}
            </span>
            <span>الهامش: {displayTotals.marginPercent}%</span>
          </div>
        </div>
      </div>

      {/* Month-over-Month Comparison & Expense Spike Alert */}
      <MonthOverMonthComparisonCard
        monthKey={selectedMonth}
        team={team}
        clientFinancialContracts={clientFinancialContracts}
        companyExpenses={companyExpenses}
        monthlyPayrolls={monthlyPayrolls}
        recurringObligations={recurringObligations}
        currency={currency}
      />

      {/* Visual Bar Comparison Chart */}
      {rows.length > 0 && (
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-black text-slate-900">
              مقارنة المقبوضات مقابل التكاليف الشهرية (الرواتب + المصروفات)
            </h3>
            <div className="flex items-center gap-3 text-[11px] font-bold">
              <span className="flex items-center gap-1.5 text-emerald-700">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
                مقبوضات
              </span>
              <span className="flex items-center gap-1.5 text-rose-700">
                <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" />
                تكاليف (رواتب + مصروفات)
              </span>
            </div>
          </div>

          <div className="space-y-2.5">
            {rows.map(row => {
              const revPct = Math.min(100, Math.round((row.collectedRevenue / maxBarValue) * 100));
              const costPct = Math.min(100, Math.round((row.totalCosts / maxBarValue) * 100));
              const isSelected = row.monthKey === selectedMonth;
              return (
                <button
                  key={row.monthKey}
                  type="button"
                  onClick={() => onSelectMonth(row.monthKey)}
                  className={`w-full text-right p-2.5 rounded-xl border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-indigo-50/70 border-indigo-300'
                      : 'bg-slate-50/60 border-slate-100 hover:border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-black text-slate-800">{row.label}</span>
                    <span
                      className={`font-mono font-black ${
                        row.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {row.netProfit >= 0 ? 'مكسب +' : 'خسارة '}
                      {row.netProfit.toLocaleString()} {currency}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <div className="h-2 bg-slate-200/70 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 rounded-full transition-all"
                        style={{ width: `${revPct}%` }}
                      />
                    </div>
                    <div className="h-2 bg-slate-200/70 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-rose-500 rounded-full transition-all"
                        style={{ width: `${costPct}%` }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Monthly Breakdown Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-3.5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-indigo-600" />
            <span>جدول المكسب والخسارة الشهري (اضغط على أي شهر لعرض تفاصيله بالأسفل)</span>
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-right text-xs">
            <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">الشهر</th>
                <th className="py-3 px-3">المقبوضات الفعلية</th>
                <th className="py-3 px-3">موظفون نشطون</th>
                <th className="py-3 px-3">إجمالي الرواتب</th>
                <th className="py-3 px-3">عمولات السيلز</th>
                <th className="py-3 px-3">مصروفات تشغيلية</th>
                <th className="py-3 px-3">التزامات مدفوعة</th>
                <th className="py-3 px-3">صافي الربح / الخسارة</th>
                <th className="py-3 px-3 text-center">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
              {rows.map(row => (
                <tr
                  key={row.monthKey}
                  onClick={() => onSelectMonth(row.monthKey)}
                  className={`cursor-pointer transition-colors ${
                    row.monthKey === selectedMonth ? 'bg-indigo-50/70' : 'hover:bg-slate-50/80'
                  }`}
                >
                  <td className="py-3 px-4 font-black text-slate-900">{row.label}</td>
                  <td className="py-3 px-3 font-mono font-bold text-emerald-700">
                    +{row.collectedRevenue.toLocaleString()} {currency}
                  </td>
                  <td className="py-3 px-3 font-bold text-slate-600">{row.activeEmployeesCount}</td>
                  <td className="py-3 px-3 font-mono text-slate-800">
                    {row.salariesExpense.toLocaleString()} {currency}
                  </td>
                  <td className="py-3 px-3 font-mono text-amber-700">
                    {(row.salesCommissionsExpense || 0).toLocaleString()} {currency}
                  </td>
                  <td className="py-3 px-3 font-mono text-rose-700">
                    {row.operatingExpenses.toLocaleString()} {currency}
                  </td>
                  <td className="py-3 px-3 font-mono text-amber-700">
                    {row.recurringExpenses.toLocaleString()} {currency}
                  </td>
                  <td
                    className={`py-3 px-3 font-mono font-black ${
                      row.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {row.netProfit >= 0 ? '+' : ''}
                    {row.netProfit.toLocaleString()} {currency}
                  </td>
                  <td className="py-3 px-3 text-center">
                    {row.status === 'profit' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                        <CheckCircle2 className="w-3 h-3" />
                        مكسب ({row.marginPercent}%)
                      </span>
                    ) : row.status === 'loss' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-100 text-rose-800 text-[10px] font-bold">
                        <AlertCircle className="w-3 h-3" />
                        خسارة
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 text-[10px] font-bold">
                        تعادل
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            {rows.length > 1 && (
              <tfoot className="bg-slate-900 text-white font-black">
                <tr>
                  <td className="py-3 px-4">الإجمالي التراكمي</td>
                  <td className="py-3 px-3 font-mono text-emerald-300">
                    +{totals.collectedRevenue.toLocaleString()} {currency}
                  </td>
                  <td className="py-3 px-3">—</td>
                  <td className="py-3 px-3 font-mono">{totals.salariesExpense.toLocaleString()} {currency}</td>
                  <td className="py-3 px-3 font-mono text-amber-300">{(totals.salesCommissionsExpense || 0).toLocaleString()} {currency}</td>
                  <td className="py-3 px-3 font-mono text-rose-300">{totals.operatingExpenses.toLocaleString()} {currency}</td>
                  <td className="py-3 px-3 font-mono text-amber-300">{totals.recurringExpenses.toLocaleString()} {currency}</td>
                  <td className={`py-3 px-3 font-mono ${totals.netProfit >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                    {totals.netProfit >= 0 ? '+' : ''}
                    {totals.netProfit.toLocaleString()} {currency}
                  </td>
                  <td className="py-3 px-3 text-center text-[10px]">
                    {totals.netProfit >= 0 ? 'مكسب' : 'خسارة'} ({totals.marginPercent}%)
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Selected Month Drill-Down */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* 1. Payments collected in selectedMonth */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-3.5 border-b border-slate-100 bg-emerald-50/50">
            <h4 className="text-xs font-black text-emerald-900">
              دفعات العملاء المحصلة — {formatMonthArabic(selectedMonth)} ({selectedMonthDetails.payments.length})
            </h4>
          </div>
          <div className="divide-y divide-slate-100 text-xs max-h-64 overflow-y-auto">
            {selectedMonthDetails.payments.length === 0 ? (
              <p className="p-4 text-center text-slate-400">لا توجد دفعات عملاء مسجلة في هذا الشهر</p>
            ) : (
              selectedMonthDetails.payments.map(p => (
                <div key={p.id} className="p-3 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900">{p.clientName}</div>
                    <div className="text-[10px] text-slate-500">
                      {p.paymentDate} • {p.note || p.paymentMethod}
                    </div>
                  </div>
                  <span className="font-mono font-black text-emerald-700 shrink-0">
                    +{p.amount.toLocaleString()} {p.currency || currency}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* 2. Active employee salaries in selectedMonth */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-3.5 border-b border-slate-100 bg-blue-50/50">
            <h4 className="text-xs font-black text-blue-900">
              رواتب الموظفين النشطين — {formatMonthArabic(selectedMonth)} ({selectedMonthDetails.payroll.activeCount})
            </h4>
          </div>
          <div className="divide-y divide-slate-100 text-xs max-h-64 overflow-y-auto">
            {selectedMonthDetails.payroll.rows.map(r => (
              <div
                key={r.member.id}
                className={`p-3 flex items-center justify-between gap-2 ${!r.isActiveInMonth ? 'opacity-50 bg-slate-50' : ''}`}
              >
                <div>
                  <div className="font-bold text-slate-900">{r.member.name}</div>
                  <div className="text-[10px] text-slate-500">
                    بدأ: {formatMonthArabic(r.startMonth)}
                    {!r.isActiveInMonth && ' • لم يبدأ بهذا الشهر'}
                  </div>
                </div>
                <span className="font-mono font-black text-slate-800 shrink-0">
                  {r.isActiveInMonth ? `${r.netSalary.toLocaleString()} ${r.currency}` : '0'}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* 3. Operating & recurring expenses in selectedMonth */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-3.5 border-b border-slate-100 bg-rose-50/50">
            <h4 className="text-xs font-black text-rose-900">
              المصروفات والالتزامات — {formatMonthArabic(selectedMonth)} ({selectedMonthDetails.expenses.length + selectedMonthDetails.recurring.length})
            </h4>
          </div>
          <div className="divide-y divide-slate-100 text-xs max-h-64 overflow-y-auto">
            {selectedMonthDetails.expenses.length === 0 && selectedMonthDetails.recurring.length === 0 ? (
              <p className="p-4 text-center text-slate-400">لا توجد مصروفات مسجلة في هذا الشهر</p>
            ) : (
              <>
                {selectedMonthDetails.expenses.map(exp => (
                  <div key={exp.id} className="p-3 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900">{exp.title}</div>
                      <div className="text-[10px] text-slate-500">
                        {exp.date} • {exp.category}
                      </div>
                    </div>
                    <span className="font-mono font-black text-rose-700 shrink-0">
                      -{exp.amount.toLocaleString()} {exp.currency || currency}
                    </span>
                  </div>
                ))}
                {selectedMonthDetails.recurring.map(rec => (
                  <div key={rec.id} className="p-3 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900">{rec.title}</div>
                      <div className="text-[10px] text-amber-700">
                        {rec.lastPaidDate} • التزام متكرر
                      </div>
                    </div>
                    <span className="font-mono font-black text-amber-700 shrink-0">
                      -{(rec.paidAmountThisPeriod || rec.periodicAmount).toLocaleString()} {rec.currency || currency}
                    </span>
                  </div>
                ))}
                {selectedMonthDetails.commissions.items.map(comm => (
                  <div key={`comm-${comm.paymentId}`} className="p-3 flex items-center justify-between gap-2 bg-amber-50/40">
                    <div>
                      <div className="font-bold text-slate-900">عمولة سيلز — {comm.salesOwnerName}</div>
                      <div className="text-[10px] text-amber-800">
                        {comm.paymentDate} • {comm.clientName} ({comm.ratePercent}% من {comm.paymentAmount.toLocaleString()})
                      </div>
                    </div>
                    <span className="font-mono font-black text-amber-800 shrink-0">
                      -{comm.commissionAmount.toLocaleString()} {comm.currency}
                    </span>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
