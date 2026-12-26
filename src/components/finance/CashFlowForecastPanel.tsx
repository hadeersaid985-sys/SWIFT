import React, { useMemo, useState } from 'react';
import {
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  Wallet,
  ChevronDown,
  ChevronUp,
  ArrowDownLeft,
  ArrowUpRight
} from 'lucide-react';
import type {
  ClientFinancialContract,
  ClientRenewal,
  CompanyExpense,
  MonthlyPayrollRecord,
  RecurringObligation,
  TeamMember
} from '../../types/crm';
import { calculateCashFlowForecast } from '../../utils/swiftSmartFeatures';

interface CashFlowForecastPanelProps {
  contracts: ClientFinancialContract[];
  clientRenewals: ClientRenewal[];
  team: TeamMember[];
  recurringObligations: RecurringObligation[];
  monthlyPayrolls: MonthlyPayrollRecord[];
  companyExpenses: CompanyExpense[];
  openingBalance: number;
  currency: string;
}

export const CashFlowForecastPanel: React.FC<CashFlowForecastPanelProps> = ({
  contracts,
  clientRenewals,
  team,
  recurringObligations,
  monthlyPayrolls,
  companyExpenses,
  openingBalance,
  currency
}) => {
  const [monthsAhead, setMonthsAhead] = useState<number>(3);
  const [includeAvgOperating, setIncludeAvgOperating] = useState<boolean>(false);
  const [expandedMonth, setExpandedMonth] = useState<string | null>(null);

  const forecast = useMemo(
    () =>
      calculateCashFlowForecast({
        monthsAhead,
        openingBalance,
        contracts,
        clientRenewals,
        team,
        recurringObligations,
        monthlyPayrolls,
        companyExpenses,
        includeEstimatedOperatingExpenses: includeAvgOperating
      }),
    [
      monthsAhead,
      openingBalance,
      contracts,
      clientRenewals,
      team,
      recurringObligations,
      monthlyPayrolls,
      companyExpenses,
      includeAvgOperating
    ]
  );

  const maxBar = useMemo(() => {
    let m = 1000;
    forecast.months.forEach(row => {
      m = Math.max(m, row.totalInflow, row.totalOutflow);
    });
    return m;
  }, [forecast]);

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-indigo-600" />
            <span>توقعات السيولة النقدية (Cash Flow Forecast) — للأدمن فقط</span>
          </h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            تجميع تلقائي للأقساط وتجديدات العملاء القادمة مقابل الرواتب والالتزامات الثابتة لاكتشاف أي عجز مبكراً.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <label className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={includeAvgOperating}
              onChange={e => setIncludeAvgOperating(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span className="text-slate-700">تضمين متوسط مصروفات التشغيل</span>
          </label>
          <select
            aria-label="عدد الشهور المتوقعة"
            value={monthsAhead}
            onChange={e => setMonthsAhead(Number(e.target.value))}
            className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-slate-800"
          >
            <option value={3}>3 شهور قادمة</option>
            <option value={6}>6 شهور قادمة</option>
          </select>
        </div>
      </div>

      {/* Deficit Warning Banner */}
      {forecast.earliestDeficitMonth ? (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="space-y-1 text-xs">
            <div className="font-black text-rose-900">
              تنبيه عجز سيولة متوقع في {forecast.earliestDeficitMonth.label}
            </div>
            <p className="text-rose-800 leading-relaxed">
              من المتوقع أن تتجاوز الالتزامات والمرتبات التحصيلات المجدولة بمقدار{' '}
              <strong className="font-mono">
                {Math.abs(forecast.earliestDeficitMonth.netCashFlow).toLocaleString()} {currency}
              </strong>
              {forecast.deficitMonths.length > 1
                ? ` (إجمالي الشهور ذات العجز: ${forecast.deficitMonths.length} شهور)`
                : ''}
              . يُنصح بتكثيف تحصيل المتأخرات أو جدولة التزامات مبكراً.
            </p>
          </div>
        </div>
      ) : (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 flex items-center gap-3 text-xs text-emerald-900">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <span className="font-bold">
            السيولة المتوقعة آمنة خلال الـ {monthsAhead} شهور القادمة — لا يوجد أي عجز نقدي متوقع.
          </span>
        </div>
      )}

      {/* Executive Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
            <Wallet className="w-3.5 h-3.5 text-slate-400" />
            رصيد الخزينة الافتتاحي
          </div>
          <div className="text-lg font-black font-mono text-slate-900 mt-1">
            {forecast.openingBalance.toLocaleString()} {currency}
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-2xl border border-emerald-200 shadow-xs">
          <div className="text-[11px] font-bold text-emerald-700 flex items-center gap-1.5">
            <ArrowDownLeft className="w-3.5 h-3.5" />
            إجمالي التدفقات الداخلة
          </div>
          <div className="text-lg font-black font-mono text-emerald-700 mt-1">
            +{forecast.totalExpectedInflow.toLocaleString()} {currency}
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-2xl border border-rose-200 shadow-xs">
          <div className="text-[11px] font-bold text-rose-700 flex items-center gap-1.5">
            <ArrowUpRight className="w-3.5 h-3.5" />
            إجمالي الالتزامات المتوقعة
          </div>
          <div className="text-lg font-black font-mono text-rose-700 mt-1">
            -{forecast.totalExpectedOutflow.toLocaleString()} {currency}
          </div>
        </div>

        <div
          className={`p-3.5 rounded-2xl border shadow-xs text-white ${
            forecast.totalNetForecast >= 0
              ? 'bg-gradient-to-br from-emerald-600 to-teal-700 border-emerald-700'
              : 'bg-gradient-to-br from-rose-600 to-red-700 border-rose-700'
          }`}
        >
          <div className="text-[11px] font-bold text-white/90">صافي التغير المتوقع</div>
          <div className="text-lg font-black font-mono mt-1">
            {forecast.totalNetForecast >= 0 ? '+' : ''}
            {forecast.totalNetForecast.toLocaleString()} {currency}
          </div>
        </div>
      </div>

      {/* Month Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {forecast.months.map(row => {
          const inPct = Math.min(100, Math.round((row.totalInflow / maxBar) * 100));
          const outPct = Math.min(100, Math.round((row.totalOutflow / maxBar) * 100));
          const isExpanded = expandedMonth === row.monthKey;

          return (
            <div
              key={row.monthKey}
              className={`bg-white rounded-2xl border shadow-xs overflow-hidden flex flex-col ${
                row.hasDeficit
                  ? 'border-rose-300 ring-1 ring-rose-100'
                  : row.isTightLiquidity
                  ? 'border-amber-300'
                  : 'border-slate-200/80'
              }`}
            >
              <div className="p-4 space-y-3 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-sm font-black text-slate-900">
                      <Calendar className="w-4 h-4 text-indigo-600" />
                      {row.label}
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 mt-0.5">{row.monthKey}</div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
                      row.hasDeficit
                        ? 'bg-rose-100 text-rose-800'
                        : row.isTightLiquidity
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {row.hasDeficit ? 'عجز متوقع' : row.isTightLiquidity ? 'سيولة ضيقة' : 'آمن'}
                  </span>
                </div>

                {/* Inflow / Outflow Visual Bars */}
                <div className="space-y-2 text-xs">
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="font-bold text-slate-600">الوارد (أقساط + تجديدات)</span>
                      <span className="font-mono font-black text-emerald-700">
                        +{row.totalInflow.toLocaleString()} {currency}
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${inPct}%` }} />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="font-bold text-slate-600">الصادر (رواتب + ثابتة)</span>
                      <span className="font-mono font-black text-rose-700">
                        -{row.totalOutflow.toLocaleString()} {currency}
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-rose-500 rounded-full transition-all" style={{ width: `${outPct}%` }} />
                    </div>
                  </div>
                </div>

                {/* Breakdown Numbers */}
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-[11px]">
                  <div className="bg-emerald-50/60 p-2 rounded-xl">
                    <div className="text-emerald-700 font-bold">أقساط متوقعة</div>
                    <div className="font-mono font-black text-emerald-900 mt-0.5">
                      {row.expectedInstallments.toLocaleString()}
                    </div>
                  </div>
                  <div className="bg-teal-50/60 p-2 rounded-xl">
                    <div className="text-teal-700 font-bold">تجديدات</div>
                    <div className="font-mono font-black text-teal-900 mt-0.5">
                      {row.expectedRenewals.toLocaleString()}
                    </div>
                  </div>
                  <div className="bg-blue-50/60 p-2 rounded-xl">
                    <div className="text-blue-700 font-bold">مرتبات</div>
                    <div className="font-mono font-black text-blue-900 mt-0.5">
                      {row.salariesOutflow.toLocaleString()}
                    </div>
                  </div>
                  <div className="bg-rose-50/60 p-2 rounded-xl">
                    <div className="text-rose-700 font-bold">التزامات ثابتة</div>
                    <div className="font-mono font-black text-rose-900 mt-0.5">
                      {(row.recurringOutflow + row.estimatedOperatingOutflow).toLocaleString()}
                    </div>
                  </div>
                </div>

                {/* Net & Closing Balance */}
                <div className="pt-2 border-t border-slate-100 space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-600 flex items-center gap-1">
                      {row.netCashFlow >= 0 ? (
                        <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <TrendingDown className="w-3.5 h-3.5 text-rose-600" />
                      )}
                      صافي الشهر
                    </span>
                    <span
                      className={`font-mono font-black ${
                        row.netCashFlow >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {row.netCashFlow >= 0 ? '+' : ''}
                      {row.netCashFlow.toLocaleString()} {currency}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500">الرصيد التراكمي بنهاية الشهر</span>
                    <span
                      className={`font-mono font-black ${
                        row.projectedClosingBalance >= 0 ? 'text-slate-900' : 'text-rose-700'
                      }`}
                    >
                      {row.projectedClosingBalance.toLocaleString()} {currency}
                    </span>
                  </div>
                </div>
              </div>

              {/* Expand Details Button */}
              <button
                type="button"
                onClick={() => setExpandedMonth(isExpanded ? null : row.monthKey)}
                className="w-full py-2.5 px-4 bg-slate-50 hover:bg-slate-100 border-t border-slate-100 text-[11px] font-bold text-slate-700 flex items-center justify-between cursor-pointer transition-colors"
              >
                <span>
                  عرض تفاصيل البنود ({row.inflowItems.length} وارد • {row.outflowItems.length} صادر)
                </span>
                {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>

              {isExpanded && (
                <div className="p-3 bg-slate-50/80 border-t border-slate-200/70 space-y-2.5 text-[11px] max-h-60 overflow-y-auto">
                  {row.inflowItems.length > 0 && (
                    <div className="space-y-1">
                      <div className="font-black text-emerald-800">التحصيلات المتوقعة:</div>
                      {row.inflowItems.map(item => (
                        <div key={item.id} className="flex justify-between gap-2 text-slate-700">
                          <span className="truncate">{item.label}</span>
                          <span className="font-mono font-bold text-emerald-700 shrink-0">
                            +{item.amount.toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {row.outflowItems.length > 0 && (
                    <div className="space-y-1 pt-1 border-t border-slate-200/60">
                      <div className="font-black text-rose-800">المدفوعات المتوقعة:</div>
                      {row.outflowItems.map(item => (
                        <div key={item.id} className="flex justify-between gap-2 text-slate-700">
                          <span className="truncate">{item.label}</span>
                          <span className="font-mono font-bold text-rose-700 shrink-0">
                            -{item.amount.toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {row.inflowItems.length === 0 && row.outflowItems.length === 0 && (
                    <div className="text-center text-slate-400 py-2">لا توجد بنود مجدولة لهذا الشهر.</div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
