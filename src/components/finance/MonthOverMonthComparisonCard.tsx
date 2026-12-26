import React, { useMemo } from 'react';
import { TrendingUp, TrendingDown, AlertTriangle, ArrowLeftRight, Minus } from 'lucide-react';
import type {
  ClientFinancialContract,
  CompanyExpense,
  MonthlyPayrollRecord,
  RecurringObligation,
  TeamMember
} from '../../types/crm';
import { calculateMonthOverMonthPnL } from '../../utils/swiftSmartFeatures';

interface MonthOverMonthComparisonCardProps {
  monthKey: string;
  team: TeamMember[];
  clientFinancialContracts: ClientFinancialContract[];
  companyExpenses: CompanyExpense[];
  monthlyPayrolls: MonthlyPayrollRecord[];
  recurringObligations: RecurringObligation[];
  currency: string;
}

export const MonthOverMonthComparisonCard: React.FC<MonthOverMonthComparisonCardProps> = ({
  monthKey,
  team,
  clientFinancialContracts,
  companyExpenses,
  monthlyPayrolls,
  recurringObligations,
  currency
}) => {
  const mom = useMemo(
    () =>
      calculateMonthOverMonthPnL({
        monthKey,
        team,
        clientFinancialContracts,
        companyExpenses,
        monthlyPayrolls,
        recurringObligations
      }),
    [monthKey, team, clientFinancialContracts, companyExpenses, monthlyPayrolls, recurringObligations]
  );

  const metrics = [
    { label: 'التحصيل الفعلي', delta: mom.revenue, goodWhenUp: true },
    { label: 'الرواتب', delta: mom.salaries, goodWhenUp: false },
    { label: 'المصروفات والالتزامات', delta: mom.expenses, goodWhenUp: false },
    { label: 'صافي الربح', delta: mom.netProfit, goodWhenUp: true }
  ];

  const maxVal = Math.max(
    1000,
    ...metrics.flatMap(m => [Math.abs(m.delta.current), Math.abs(m.delta.previous)])
  );

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
            <ArrowLeftRight className="w-4 h-4 text-indigo-600" />
            <span>
              مقارنة شهر بشهر: {mom.currentLabel} مقابل {mom.previousLabel}
            </span>
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">{mom.alertMessage}</p>
        </div>

        <span
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-black shrink-0 ${
            mom.alertType === 'profit_up'
              ? 'bg-emerald-100 text-emerald-800'
              : mom.alertType === 'profit_down'
              ? 'bg-rose-100 text-rose-800'
              : 'bg-slate-100 text-slate-700'
          }`}
        >
          {mom.alertType === 'profit_up' ? (
            <TrendingUp className="w-3.5 h-3.5" />
          ) : mom.alertType === 'profit_down' ? (
            <TrendingDown className="w-3.5 h-3.5" />
          ) : (
            <Minus className="w-3.5 h-3.5" />
          )}
          {mom.alertType === 'profit_up'
            ? 'تحسّن في الأرباح'
            : mom.alertType === 'profit_down'
            ? 'هبوط في الأرباح'
            : 'استقرار'}
        </span>
      </div>

      {/* Grouped Bar Comparison Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {metrics.map(item => {
          const { current, previous, diff, percentChange, direction } = item.delta;
          const isPositiveOutcome =
            direction === 'flat' ? null : item.goodWhenUp ? direction === 'up' : direction === 'down';
          const curPct = Math.min(100, Math.round((Math.abs(current) / maxVal) * 100));
          const prevPct = Math.min(100, Math.round((Math.abs(previous) / maxVal) * 100));

          return (
            <div key={item.label} className="bg-slate-50/70 rounded-2xl p-3 border border-slate-100 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-black text-slate-700">{item.label}</span>
                <span
                  className={`font-mono font-black ${
                    isPositiveOutcome === null
                      ? 'text-slate-500'
                      : isPositiveOutcome
                      ? 'text-emerald-700'
                      : 'text-rose-700'
                  }`}
                >
                  {diff > 0 ? '+' : ''}
                  {percentChange}%
                </span>
              </div>

              <div className="space-y-1.5 text-[10px]">
                <div>
                  <div className="flex justify-between font-bold text-slate-800 mb-0.5">
                    <span>الحالي</span>
                    <span className="font-mono">{current.toLocaleString()} {currency}</span>
                  </div>
                  <div className="h-1.5 bg-slate-200/80 rounded-full overflow-hidden">
                    <div className="h-full bg-indigo-600 rounded-full" style={{ width: `${curPct}%` }} />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between font-semibold text-slate-500 mb-0.5">
                    <span>السابق</span>
                    <span className="font-mono">{previous.toLocaleString()} {currency}</span>
                  </div>
                  <div className="h-1.5 bg-slate-200/80 rounded-full overflow-hidden">
                    <div className="h-full bg-slate-400 rounded-full" style={{ width: `${prevPct}%` }} />
                  </div>
                </div>
              </div>

              <div className="text-[10px] font-bold text-slate-600 pt-1 border-t border-slate-200/60">
                الفرق:{' '}
                <span className="font-mono text-slate-900">
                  {diff > 0 ? '+' : ''}
                  {diff.toLocaleString()} {currency}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Top Expense Surge Alert */}
      {mom.topExpenseSurge && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              أكثر بند مصروفات ارتفع هذا الشهر: <strong>{mom.topExpenseSurge.category}</strong>{' '}
              (من {mom.topExpenseSurge.previousAmount.toLocaleString()} إلى{' '}
              {mom.topExpenseSurge.currentAmount.toLocaleString()} {currency})
            </span>
          </div>
          <span className="font-mono font-black text-amber-900 shrink-0">
            +{mom.topExpenseSurge.diff.toLocaleString()} ({mom.topExpenseSurge.percentChange > 0 ? '+' : ''}
            {mom.topExpenseSurge.percentChange}%)
          </span>
        </div>
      )}
    </div>
  );
};
