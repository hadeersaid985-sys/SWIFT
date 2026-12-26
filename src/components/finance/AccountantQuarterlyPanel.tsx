import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  FileSpreadsheet,
  Printer,
  Scale,
  Landmark,
  Receipt,
  Users,
  TrendingUp,
  TrendingDown,
  Lock
} from 'lucide-react';
import type {
  ClientFinancialContract,
  ClientInvoice,
  ClientRenewal,
  CompanyExpense,
  MonthlyPayrollRecord
} from '../../types/crm';
import { buildQuarterlyAccountantPackage } from '../../utils/swiftAdminOps';

interface AccountantQuarterlyPanelProps {
  contracts: ClientFinancialContract[];
  invoices?: ClientInvoice[];
  companyExpenses: CompanyExpense[];
  monthlyPayrolls: MonthlyPayrollRecord[];
  clientRenewals?: ClientRenewal[];
  currency: string;
  brandName?: string;
}

export const AccountantQuarterlyPanel: React.FC<AccountantQuarterlyPanelProps> = ({
  contracts,
  invoices = [],
  companyExpenses,
  monthlyPayrolls,
  clientRenewals = [],
  currency,
  brandName = 'SWIFTMYND'
}) => {
  const now = new Date();
  const [year, setYear] = useState<number>(now.getFullYear());
  const [quarter, setQuarter] = useState<1 | 2 | 3 | 4>((Math.floor(now.getMonth() / 3) + 1) as 1 | 2 | 3 | 4);
  const [vatRate, setVatRate] = useState<number>(14);
  const [withholdingRate, setWithholdingRate] = useState<number>(1);
  const [activeSubView, setActiveSubView] = useState<'summary' | 'revenues' | 'expenses' | 'payrolls' | 'methods'>('summary');

  const pkg = useMemo(
    () =>
      buildQuarterlyAccountantPackage({
        year,
        quarter,
        contracts,
        invoices,
        companyExpenses,
        monthlyPayrolls,
        clientRenewals,
        vatRatePercent: vatRate,
        withholdingRatePercent: withholdingRate,
        currency
      }),
    [year, quarter, contracts, invoices, companyExpenses, monthlyPayrolls, clientRenewals, vatRate, withholdingRate, currency]
  );

  const exportQuarterlyExcel = () => {
    const wb = XLSX.utils.book_new();
    const makeSheet = (rows: Record<string, any>[], name: string) => {
      const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ 'ملاحظة': 'لا توجد بيانات خلال هذه الفترة' }]);
      ws['!views'] = [{ rightToLeft: true }];
      XLSX.utils.book_append_sheet(wb, ws, name);
    };

    makeSheet(
      [
        { 'البند': 'الفترة المحاسبية', 'القيمة': pkg.label },
        { 'البند': 'من تاريخ', 'القيمة': pkg.startDate },
        { 'البند': 'إلى تاريخ', 'القيمة': pkg.endDate },
        { 'البند': `إجمالي التحصيلات والفواتير (${currency})`, 'القيمة': pkg.totals.totalCollectedRevenue },
        { 'البند': `إجمالي المصروفات التشغيلية (${currency})`, 'القيمة': pkg.totals.totalExpenses },
        { 'البند': `إجمالي الرواتب والمكافآت (${currency})`, 'القيمة': pkg.totals.totalPayroll },
        { 'البند': `صافي الربح قبل الضرائب (${currency})`, 'القيمة': pkg.totals.netBeforeTax },
        { 'البند': `ضريبة القيمة المضافة المحصّلة (${pkg.vatRatePercent}%)`, 'القيمة': pkg.totals.estimatedVatOutput },
        { 'البند': `ضريبة مدخلات تقديرية على المصروفات (${pkg.vatRatePercent}%)`, 'القيمة': pkg.totals.estimatedVatInput },
        { 'البند': `صافي ضريبة القيمة المضافة المستحقة`, 'القيمة': pkg.totals.netVatPayable },
        { 'البند': `ضريبة الخصم والإضافة التقديرية (${pkg.withholdingRatePercent}%)`, 'القيمة': pkg.totals.estimatedWithholdingTax },
        { 'البند': `صافي الربح التقديري بعد الضرائب`, 'القيمة': pkg.totals.netAfterTax }
      ],
      'ملخص المحاسب'
    );

    makeSheet(
      pkg.revenueRows.map((r, i) => ({
        'م': i + 1,
        'التاريخ': r.date,
        'العميل': r.clientName,
        'الشركة': r.companyName,
        'الخدمة / الفاتورة': r.serviceTitle,
        'المصدر': r.source,
        'المبلغ': r.amount,
        'العملة': r.currency,
        'طريقة الدفع': r.paymentMethod,
        'رقم المرجع': r.referenceNumber || '-'
      })),
      'الفواتير والتحصيلات'
    );

    makeSheet(
      pkg.expenseRows.map((e, i) => ({
        'م': i + 1,
        'التاريخ': e.date,
        'التصنيف': e.category,
        'البيان': e.description,
        'المبلغ': e.amount,
        'العملة': e.currency,
        'طريقة الدفع': e.paymentMethod,
        'رقم الفاتورة': e.referenceNumber || '-'
      })),
      'المصروفات'
    );

    makeSheet(
      pkg.payrollRows.map((p, i) => ({
        'م': i + 1,
        'الشهر': p.month,
        'الموظف': p.memberName,
        'الراتب والبدلات': p.baseSalary,
        'المكافآت والعمولات': p.bonuses,
        'الخصومات': p.deductions,
        'الصافي': p.netPaid,
        'الحالة': p.status,
        'العملة': p.currency
      })),
      'الرواتب'
    );

    makeSheet(
      pkg.paymentMethodBreakdown.map(m => ({
        'وسيلة الدفع / الحساب': m.method,
        'إجمالي الداخل': m.inflow,
        'إجمالي الخارج': m.outflow,
        'الصافي': m.net,
        'عدد الحركات': m.transactionsCount
      })),
      'البنك والكاش والمحافظ'
    );

    XLSX.writeFile(wb, `${brandName}-ملف-المحاسب-Q${quarter}-${year}.xlsx`);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <Scale className="w-4 h-4 text-emerald-700" />
              <span>ملف المحاسب القانوني (ملخص ربع سنوي)</span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-900 text-amber-300 text-[10px] font-black">
                <Lock className="w-3 h-3" />
                للأدمن فقط
              </span>
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              تقرير موحد يجمع كل الفواتير والتحصيلات، المصروفات، الرواتب، التحويلات البنكية والكاش، وتقديرات الضرائب جاهزاً للإرسال للمحاسب.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={exportQuarterlyExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer shadow-xs"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>تصدير Excel كامل (<span dir="ltr">Q{pkg.quarter}/{year}</span>)</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black cursor-pointer shadow-xs"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة / PDF</span>
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs pt-2 border-t border-slate-100 print:hidden">
          <label className="space-y-1 block">
            <span className="text-[11px] font-bold text-slate-600 block">السنة المالية</span>
            <input
              type="number"
              min={2022}
              max={2035}
              value={year}
              onChange={e => setYear(Number(e.target.value) || now.getFullYear())}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold"
            />
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-bold text-slate-600 block">الربع السنوي</span>
            <select
              value={quarter}
              onChange={e => setQuarter(Number(e.target.value) as 1 | 2 | 3 | 4)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold"
            >
              <option value={1}>الربع الأول (Q1: يناير - مارس)</option>
              <option value={2}>الربع الثاني (Q2: أبريل - يونيو)</option>
              <option value={3}>الربع الثالث (Q3: يوليو - سبتمبر)</option>
              <option value={4}>الربع الرابع (Q4: أكتوبر - ديسمبر)</option>
            </select>
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-bold text-slate-600 block">القيمة المضافة VAT (%)</span>
            <input
              type="number"
              min={0}
              max={30}
              step="0.5"
              value={vatRate}
              onChange={e => setVatRate(Math.max(0, Math.min(30, Number(e.target.value) || 0)))}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold"
            />
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-bold text-slate-600 block">خصم وإضافة (%)</span>
            <input
              type="number"
              min={0}
              max={15}
              step="0.5"
              value={withholdingRate}
              onChange={e => setWithholdingRate(Math.max(0, Math.min(15, Number(e.target.value) || 0)))}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold"
            />
          </label>
        </div>
      </div>

      {/* Period Banner */}
      <div className="bg-slate-900 text-white rounded-2xl p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="font-black">{pkg.label}</div>
        <div className="font-mono text-slate-300">
          {pkg.startDate} ← {pkg.endDate}
        </div>
      </div>

      {/* Executive Totals */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5">
          <div className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5" />
            إجمالي الفواتير والتحصيلات
          </div>
          <div className="text-xl font-black font-mono text-emerald-900 mt-1 whitespace-nowrap">
            {pkg.totals.totalCollectedRevenue.toLocaleString()} {currency}
          </div>
          <div className="text-[10px] text-emerald-700 mt-0.5">{pkg.revenueRows.length} حركة قبض</div>
        </div>

        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5">
          <div className="text-[11px] font-bold text-rose-700 flex items-center gap-1">
            <TrendingDown className="w-3.5 h-3.5" />
            المصروفات + الرواتب
          </div>
          <div className="text-xl font-black font-mono text-rose-900 mt-1 whitespace-nowrap">
            {pkg.totals.totalOutflow.toLocaleString()} {currency}
          </div>
          <div className="text-[10px] text-rose-700 mt-0.5">
            مصروفات: {pkg.totals.totalExpenses.toLocaleString()} | رواتب: {pkg.totals.totalPayroll.toLocaleString()}
          </div>
        </div>

        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5">
          <div className="text-[11px] font-bold text-amber-800 flex items-center gap-1">
            <Receipt className="w-3.5 h-3.5" />
            تقدير الضرائب المستحقة
          </div>
          <div className="text-xl font-black font-mono text-amber-900 mt-1 whitespace-nowrap">
            {(pkg.totals.netVatPayable + pkg.totals.estimatedWithholdingTax).toLocaleString()} {currency}
          </div>
          <div className="text-[10px] text-amber-800 mt-0.5">
            VAT صافي: {pkg.totals.netVatPayable.toLocaleString()} | خصم منبع: {pkg.totals.estimatedWithholdingTax.toLocaleString()}
          </div>
        </div>

        <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-3.5">
          <div className="text-[11px] font-bold text-indigo-700 flex items-center gap-1">
            <Landmark className="w-3.5 h-3.5" />
            صافي الربح بعد الضرائب
          </div>
          <div
            className={`text-xl font-black font-mono mt-1 whitespace-nowrap ${
              pkg.totals.netAfterTax >= 0 ? 'text-indigo-900' : 'text-rose-700'
            }`}
          >
            {pkg.totals.netAfterTax.toLocaleString()} {currency}
          </div>
          <div className="text-[10px] text-indigo-700 mt-0.5">
            قبل الضرائب: {pkg.totals.netBeforeTax.toLocaleString()} {currency}
          </div>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200 text-xs font-bold print:hidden">
        {[
          { id: 'summary', label: 'الملخص الضريبي' },
          { id: 'revenues', label: `الفواتير والتحصيلات (${pkg.revenueRows.length})` },
          { id: 'expenses', label: `المصروفات (${pkg.expenseRows.length})` },
          { id: 'payrolls', label: `الرواتب (${pkg.payrollRows.length})` },
          { id: 'methods', label: `البنك والكاش والمحافظ (${pkg.paymentMethodBreakdown.length})` }
        ].map(t => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveSubView(t.id as any)}
            className={`px-3 py-1.5 rounded-xl cursor-pointer transition-colors ${
              activeSubView === t.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tax & Overview Summary */}
      {activeSubView === 'summary' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5 text-xs">
            <h3 className="font-black text-slate-900 flex items-center gap-1.5 pb-2 border-b border-slate-100">
              <Receipt className="w-4 h-4 text-amber-600" />
              ملخص الضرائب التقديري للمراجعة القانونية
            </h3>
            <div className="flex justify-between py-1">
              <span className="text-slate-600">ضريبة القيمة المضافة المحصّلة ({pkg.vatRatePercent}%)</span>
              <strong className="font-mono">{pkg.totals.estimatedVatOutput.toLocaleString()} {currency}</strong>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-slate-600">يُخصم: ضريبة مدخلات على المصروفات ({pkg.vatRatePercent}%)</span>
              <strong className="font-mono text-emerald-700">- {pkg.totals.estimatedVatInput.toLocaleString()} {currency}</strong>
            </div>
            <div className="flex justify-between py-1.5 border-t border-slate-100 font-black">
              <span>صافي ضريبة القيمة المضافة المستحقة</span>
              <span className="font-mono text-amber-800">{pkg.totals.netVatPayable.toLocaleString()} {currency}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-slate-600">ضريبة الخصم والإضافة التقديرية ({pkg.withholdingRatePercent}%)</span>
              <strong className="font-mono">{pkg.totals.estimatedWithholdingTax.toLocaleString()} {currency}</strong>
            </div>
            <div className="flex justify-between py-2 border-t border-slate-200 font-black text-sm">
              <span>صافي الربح بعد الضرائب</span>
              <span className="font-mono text-indigo-800">{pkg.totals.netAfterTax.toLocaleString()} {currency}</span>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5 text-xs">
            <h3 className="font-black text-slate-900 flex items-center gap-1.5 pb-2 border-b border-slate-100">
              <Landmark className="w-4 h-4 text-blue-600" />
              ملخص حركة التحويلات البنكية والكاش والمحافظ
            </h3>
            {pkg.paymentMethodBreakdown.length === 0 ? (
              <div className="py-6 text-center text-slate-400">لا توجد حركات مالية مسجلة في هذا الربع.</div>
            ) : (
              pkg.paymentMethodBreakdown.map(m => (
                <div key={m.method} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-black text-slate-900">{m.method}</div>
                    <div className="text-[10px] text-slate-500">{m.transactionsCount} حركة</div>
                  </div>
                  <div className="text-left font-mono text-[11px]">
                    <div className="text-emerald-700 font-bold">+{m.inflow.toLocaleString()}</div>
                    <div className="text-rose-700 font-bold">-{m.outflow.toLocaleString()}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Revenues Table */}
      {activeSubView === 'revenues' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full min-w-[760px] text-right text-xs">
            <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">التاريخ</th>
                <th className="py-2.5 px-3">العميل / الشركة</th>
                <th className="py-2.5 px-3">الخدمة / الفاتورة</th>
                <th className="py-2.5 px-3">المصدر</th>
                <th className="py-2.5 px-3">وسيلة الدفع</th>
                <th className="py-2.5 px-3">المبلغ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pkg.revenueRows.length === 0 ? (
                <tr><td colSpan={6} className="p-6 text-center text-slate-400">لا توجد تحصيلات أو فواتير في هذا الربع.</td></tr>
              ) : pkg.revenueRows.map(r => (
                <tr key={r.id}>
                  <td className="py-2.5 px-3 font-mono whitespace-nowrap">{r.date}</td>
                  <td className="py-2.5 px-3 font-bold">{r.clientName} <span className="text-slate-400 font-normal">({r.companyName})</span></td>
                  <td className="py-2.5 px-3">{r.serviceTitle}</td>
                  <td className="py-2.5 px-3">{r.source}</td>
                  <td className="py-2.5 px-3">{r.paymentMethod}</td>
                  <td className="py-2.5 px-3 font-mono font-black text-emerald-700 whitespace-nowrap">{r.amount.toLocaleString()} {r.currency}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Expenses Table */}
      {activeSubView === 'expenses' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full min-w-[700px] text-right text-xs">
            <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">التاريخ</th>
                <th className="py-2.5 px-3">التصنيف</th>
                <th className="py-2.5 px-3">البيان</th>
                <th className="py-2.5 px-3">وسيلة الدفع</th>
                <th className="py-2.5 px-3">المبلغ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pkg.expenseRows.length === 0 ? (
                <tr><td colSpan={5} className="p-6 text-center text-slate-400">لا توجد مصروفات مسجلة في هذا الربع.</td></tr>
              ) : pkg.expenseRows.map(e => (
                <tr key={e.id}>
                  <td className="py-2.5 px-3 font-mono whitespace-nowrap">{e.date}</td>
                  <td className="py-2.5 px-3 font-bold">{e.category}</td>
                  <td className="py-2.5 px-3">{e.description}</td>
                  <td className="py-2.5 px-3">{e.paymentMethod}</td>
                  <td className="py-2.5 px-3 font-mono font-black text-rose-700 whitespace-nowrap">{e.amount.toLocaleString()} {e.currency}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Payrolls Table */}
      {activeSubView === 'payrolls' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full min-w-[760px] text-right text-xs">
            <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">الشهر</th>
                <th className="py-2.5 px-3"><Users className="w-3.5 h-3.5 inline ml-1" />الموظف</th>
                <th className="py-2.5 px-3">الراتب والبدلات</th>
                <th className="py-2.5 px-3">المكافآت</th>
                <th className="py-2.5 px-3">الخصومات</th>
                <th className="py-2.5 px-3">الصافي</th>
                <th className="py-2.5 px-3">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pkg.payrollRows.length === 0 ? (
                <tr><td colSpan={7} className="p-6 text-center text-slate-400">لا توجد مسيرات رواتب في هذا الربع.</td></tr>
              ) : pkg.payrollRows.map(p => (
                <tr key={p.id}>
                  <td className="py-2.5 px-3 font-mono whitespace-nowrap">{p.month}</td>
                  <td className="py-2.5 px-3 font-bold">{p.memberName}</td>
                  <td className="py-2.5 px-3 font-mono whitespace-nowrap">{p.baseSalary.toLocaleString()} {p.currency}</td>
                  <td className="py-2.5 px-3 font-mono text-emerald-700 whitespace-nowrap">{p.bonuses.toLocaleString()}</td>
                  <td className="py-2.5 px-3 font-mono text-rose-700 whitespace-nowrap">{p.deductions.toLocaleString()}</td>
                  <td className="py-2.5 px-3 font-mono font-black whitespace-nowrap">{p.netPaid.toLocaleString()} {p.currency}</td>
                  <td className="py-2.5 px-3">{p.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Payment Methods Table */}
      {activeSubView === 'methods' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full min-w-[600px] text-right text-xs">
            <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">وسيلة الدفع</th>
                <th className="py-2.5 px-3">الداخل</th>
                <th className="py-2.5 px-3">الخارج</th>
                <th className="py-2.5 px-3">الصافي</th>
                <th className="py-2.5 px-3">عدد الحركات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pkg.paymentMethodBreakdown.map(m => (
                <tr key={m.method}>
                  <td className="py-2.5 px-3 font-black">{m.method}</td>
                  <td className="py-2.5 px-3 font-mono text-emerald-700 whitespace-nowrap">+{m.inflow.toLocaleString()} {currency}</td>
                  <td className="py-2.5 px-3 font-mono text-rose-700 whitespace-nowrap">-{m.outflow.toLocaleString()} {currency}</td>
                  <td className="py-2.5 px-3 font-mono font-black whitespace-nowrap">{m.net.toLocaleString()} {currency}</td>
                  <td className="py-2.5 px-3 font-mono">{m.transactionsCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
