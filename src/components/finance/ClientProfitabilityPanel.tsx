import React, { useMemo, useState } from 'react';
import { TrendingUp, TrendingDown, FolderOpen, Clock, Users } from 'lucide-react';
import { ClientFinancialContract, CompanyExpense, Task, TeamMember } from '../../types/crm';
import { calculateClientProfitabilityList } from '../../utils/swiftFinanceExtras';

interface ClientProfitabilityPanelProps {
  contracts: ClientFinancialContract[];
  tasks: Task[];
  team: TeamMember[];
  companyExpenses: CompanyExpense[];
  currency: string;
  onOpenClientFile: (contract: ClientFinancialContract) => void;
}

export const ClientProfitabilityPanel: React.FC<ClientProfitabilityPanelProps> = ({
  contracts,
  tasks,
  team,
  companyExpenses,
  currency,
  onOpenClientFile
}) => {
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [monthlyHours, setMonthlyHours] = useState<number>(160);

  const rows = useMemo(
    () =>
      calculateClientProfitabilityList({
        contracts,
        tasks,
        team,
        companyExpenses,
        monthlyHours,
        monthFilter: monthFilter === 'all' ? undefined : monthFilter
      }),
    [contracts, tasks, team, companyExpenses, monthlyHours, monthFilter]
  );

  const summary = useMemo(() => {
    const revenue = rows.reduce((s, r) => s + r.collectedRevenue, 0);
    const labor = rows.reduce((s, r) => s + r.laborCost, 0);
    const direct = rows.reduce((s, r) => s + r.directExpenses, 0);
    const comm = rows.reduce((s, r) => s + r.salesCommission, 0);
    const net = revenue - (labor + direct + comm);
    const losingCount = rows.filter(r => r.netProfit < 0).length;
    return { revenue, labor, direct, comm, net, losingCount };
  }, [rows]);

  return (
    <div className="space-y-4">
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <Users className="w-4 h-4 text-indigo-600" />
            <span>مكسب وخسارة كل عميل لوحده (للأدمن فقط 🔒)</span>
          </h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            يحسب صافي كل عميل = المحصّل الفعلي − (ساعات الفريق × سعر الساعة من الراتب) − المصروفات المباشرة − عمولة السيلز على المحصّل.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <label className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
            <Clock className="w-3.5 h-3.5 text-slate-500" />
            <span className="text-slate-600">ساعات الشهر:</span>
            <input
              type="number"
              min="40"
              max="300"
              value={monthlyHours}
              onChange={e => setMonthlyHours(Math.max(40, Number(e.target.value) || 160))}
              className="w-14 bg-white border border-slate-200 rounded-lg px-1.5 py-0.5 font-mono text-center"
            />
          </label>
          <select
            value={monthFilter === 'all' ? 'all' : 'month'}
            onChange={e =>
              setMonthFilter(e.target.value === 'all' ? 'all' : new Date().toISOString().slice(0, 7))
            }
            className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 font-bold"
          >
            <option value="all">إجمالي كل الفترة</option>
            <option value="month">شهر محدد</option>
          </select>
          {monthFilter !== 'all' && (
            <input
              type="month"
              value={monthFilter}
              onChange={e => setMonthFilter(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 font-bold"
            />
          )}
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-2xl border border-emerald-200">
          <div className="text-[11px] font-bold text-slate-500">إجمالي المحصّل</div>
          <div className="text-lg font-black text-emerald-700 font-mono mt-1">
            +{summary.revenue.toLocaleString()} {currency}
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-slate-200">
          <div className="text-[11px] font-bold text-slate-500">تكلفة ساعات الفريق</div>
          <div className="text-lg font-black text-slate-900 font-mono mt-1">
            -{summary.labor.toLocaleString()} {currency}
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-rose-200">
          <div className="text-[11px] font-bold text-slate-500">مصروفات مباشرة + عمولات</div>
          <div className="text-lg font-black text-rose-700 font-mono mt-1">
            -{(summary.direct + summary.comm).toLocaleString()} {currency}
          </div>
        </div>
        <div
          className={`p-3.5 rounded-2xl border text-white ${
            summary.net >= 0
              ? 'bg-gradient-to-br from-emerald-600 to-teal-700 border-emerald-700'
              : 'bg-gradient-to-br from-rose-600 to-red-700 border-rose-700'
          }`}
        >
          <div className="text-[11px] font-bold text-white/90">صافي ربحية العملاء</div>
          <div className="text-lg font-black font-mono mt-1">
            {summary.net >= 0 ? '+' : ''}
            {summary.net.toLocaleString()} {currency}
          </div>
          <div className="text-[10px] font-bold text-white/85 mt-0.5">
            {summary.losingCount > 0 ? `⚠️ ${summary.losingCount} عميل بخسارة` : '✅ لا يوجد عميل خاسر'}
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-right text-xs">
            <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">العميل</th>
                <th className="py-3 px-3">المحصّل الفعلي</th>
                <th className="py-3 px-3">ساعات الفريق</th>
                <th className="py-3 px-3">تكلفة الفريق</th>
                <th className="py-3 px-3">مصروفات مباشرة</th>
                <th className="py-3 px-3">عمولة السيلز</th>
                <th className="py-3 px-3">صافي الربح / الخسارة</th>
                <th className="py-3 px-3 text-center">الملف المالي</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400 font-semibold">
                    لا توجد عقود عملاء مالية مسجلة بعد — أنشئ ملفاً مالياً لأي عميل من تبويب العقود أو من صفحة العملاء.
                  </td>
                </tr>
              ) : (
                rows.map(row => (
                  <tr key={row.contract.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4">
                      <div className="font-black text-slate-900">{row.contract.clientName}</div>
                      <div className="text-[10px] text-slate-500">{row.contract.serviceTitle}</div>
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-emerald-700">
                      +{row.collectedRevenue.toLocaleString()} {row.contract.currency || currency}
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-700">
                      {row.totalHours} س ({row.matchedTasksCount})
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-800">
                      {row.laborCost.toLocaleString()}
                    </td>
                    <td className="py-3 px-3 font-mono text-rose-700">
                      {row.directExpenses.toLocaleString()}
                    </td>
                    <td className="py-3 px-3 font-mono text-amber-700">
                      {row.salesCommission.toLocaleString()}
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`inline-flex items-center gap-1 font-mono font-black ${
                          row.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {row.netProfit >= 0 ? (
                          <TrendingUp className="w-3.5 h-3.5" />
                        ) : (
                          <TrendingDown className="w-3.5 h-3.5" />
                        )}
                        {row.netProfit >= 0 ? '+' : ''}
                        {row.netProfit.toLocaleString()} ({row.marginPercent}%)
                      </span>
                    </td>
                    <td className="py-3 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => onOpenClientFile(row.contract)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-black text-[11px] cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        الملف المالي
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
