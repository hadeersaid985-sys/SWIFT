import React, { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  AlertCircle,
  Clock,
  Users,
  Sparkles
} from 'lucide-react';
import type { ClientFinancialContract, ClientRenewal, Task, TeamMember } from '../../types/crm';
import { calculateTeamEfficiencyMetrics } from '../../utils/swiftSmartFeatures';

interface TeamEfficiencyPanelProps {
  team: TeamMember[];
  tasks: Task[];
  contracts: ClientFinancialContract[];
  clientRenewals: ClientRenewal[];
  currency: string;
}

export const TeamEfficiencyPanel: React.FC<TeamEfficiencyPanelProps> = ({
  team,
  tasks,
  contracts,
  clientRenewals,
  currency
}) => {
  const [monthFilter, setMonthFilter] = useState<string>(() => new Date().toISOString().slice(0, 7));
  const [filterAllTime, setFilterAllTime] = useState<boolean>(false);
  const [targetMonthlyHours, setTargetMonthlyHours] = useState<number>(160);

  const rows = useMemo(
    () =>
      calculateTeamEfficiencyMetrics({
        team,
        tasks,
        contracts,
        clientRenewals,
        monthFilter: filterAllTime ? 'all' : monthFilter,
        targetMonthlyHours
      }),
    [team, tasks, contracts, clientRenewals, filterAllTime, monthFilter, targetMonthlyHours]
  );

  const summary = useMemo(() => {
    const overloaded = rows.filter(r => r.status === 'overloaded').length;
    const highRoi = rows.filter(r => r.status === 'high_roi').length;
    const underutilized = rows.filter(r => r.status === 'underutilized').length;
    const totalHours = Math.round(rows.reduce((s, r) => s + r.loggedHours, 0) * 10) / 10;
    return { overloaded, highRoi, underutilized, totalHours };
  }, [rows]);

  const statusBadge = (status: string, label: string) => {
    if (status === 'overloaded') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800 text-[10px] font-black whitespace-nowrap">
          <AlertCircle className="w-3 h-3" />
          {label}
        </span>
      );
    }
    if (status === 'high_roi') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-[10px] font-black whitespace-nowrap">
          <Award className="w-3 h-3" />
          {label}
        </span>
      );
    }
    if (status === 'underutilized') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800 text-[10px] font-black whitespace-nowrap">
          <Clock className="w-3 h-3" />
          {label}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 text-[10px] font-black whitespace-nowrap">
        <Activity className="w-3 h-3" />
        {label}
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <Activity className="w-4 h-4 text-indigo-600" />
            <span>لوحة كفاءة وإنتاجية الفريق (ساعات التايمر مقابل الراتب) — للأدمن فقط</span>
          </h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            مقارنة ساعات العمل الفعلية المسجلة على التايمر براتب كل موظف وقيمة العملاء المرتبطين به لمعرفة الضغط والطاقة المتاحة والمتميزين.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <label className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
            <Clock className="w-3.5 h-3.5 text-slate-500" />
            <span className="text-slate-600">ساعات الشهر القياسية:</span>
            <input
              type="number"
              min="40"
              max="260"
              value={targetMonthlyHours}
              onChange={e => setTargetMonthlyHours(Math.max(40, Number(e.target.value) || 160))}
              className="w-14 bg-white border border-slate-200 rounded-lg px-1.5 py-0.5 font-mono text-center"
            />
          </label>
          <select
            aria-label="نطاق حساب الكفاءة"
            value={filterAllTime ? 'all' : 'month'}
            onChange={e => setFilterAllTime(e.target.value === 'all')}
            className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5"
          >
            <option value="month">شهر محدد</option>
            <option value="all">كل الفترات</option>
          </select>
          {!filterAllTime && (
            <input
              type="month"
              aria-label="اختيار الشهر"
              value={monthFilter}
              onChange={e => setMonthFilter(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5"
            />
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-indigo-500" />
            إجمالي الساعات المسجلة
          </div>
          <div className="text-xl font-black font-mono text-slate-900 mt-1">
            {summary.totalHours} س
          </div>
        </div>

        <div className="bg-rose-50 p-3.5 rounded-2xl border border-rose-200 shadow-xs">
          <div className="text-[11px] font-bold text-rose-700 flex items-center gap-1">
            <AlertCircle className="w-3.5 h-3.5" />
            موظفون مضغوطون جداً
          </div>
          <div className="text-xl font-black font-mono text-rose-900 mt-1">
            {summary.overloaded}
          </div>
        </div>

        <div className="bg-amber-50 p-3.5 rounded-2xl border border-amber-200 shadow-xs">
          <div className="text-[11px] font-bold text-amber-700 flex items-center gap-1">
            <Users className="w-3.5 h-3.5" />
            لديهم طاقة متاحة
          </div>
          <div className="text-xl font-black font-mono text-amber-900 mt-1">
            {summary.underutilized}
          </div>
        </div>

        <div className="bg-emerald-50 p-3.5 rounded-2xl border border-emerald-200 shadow-xs">
          <div className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5" />
            يستحقون مكافأة (عائد مرتفع)
          </div>
          <div className="text-xl font-black font-mono text-emerald-900 mt-1">
            {summary.highRoi}
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-right text-xs">
            <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">الموظف</th>
                <th className="py-3 px-3">الساعات المسجلة</th>
                <th className="py-3 px-3">نسبة الاستغلال</th>
                <th className="py-3 px-3">الراتب + البدلات</th>
                <th className="py-3 px-3">تكلفة الساعة الفعلية</th>
                <th className="py-3 px-3">قيمة العملاء المرتبطة</th>
                <th className="py-3 px-3">مضاعف العائد</th>
                <th className="py-3 px-3">المهام المنجزة</th>
                <th className="py-3 px-3 text-center">التوصية</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-slate-400">
                    لا يوجد أعضاء فريق نشطون للعرض.
                  </td>
                </tr>
              ) : (
                rows.map(row => (
                  <tr key={row.member.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        {row.member.avatar ? (
                          <img
                            src={row.member.avatar}
                            alt={row.member.name}
                            className="w-8 h-8 rounded-full object-cover border border-slate-200"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 font-black flex items-center justify-center">
                            {row.member.name.slice(0, 1)}
                          </div>
                        )}
                        <div>
                          <div className="font-black text-slate-900">{row.member.name}</div>
                          <div className="text-[10px] text-slate-400">{row.member.role}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono font-black text-slate-900 whitespace-nowrap">
                      {row.loggedHours} / {row.targetMonthlyHours} س
                    </td>
                    <td className="py-3 px-3 min-w-[130px]">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              row.status === 'overloaded'
                                ? 'bg-rose-500'
                                : row.status === 'high_roi'
                                ? 'bg-emerald-500'
                                : row.status === 'underutilized'
                                ? 'bg-amber-500'
                                : 'bg-blue-500'
                            }`}
                            style={{ width: `${Math.min(100, row.utilizationPercent)}%` }}
                          />
                        </div>
                        <span className="font-mono font-bold text-[11px] w-10 text-left">
                          {row.utilizationPercent}%
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-slate-800">
                      {row.totalCompensation.toLocaleString()} {row.currency || currency}
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-600">
                      {row.loggedHours > 0 ? `${row.costPerLoggedHour.toLocaleString()} ${row.currency || currency}` : '—'}
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-emerald-700">
                      {row.linkedClientsValue.toLocaleString()} {currency}
                      <div className="text-[10px] text-slate-400 font-sans">
                        {row.linkedClientsCount} عميل
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono font-black text-indigo-700">
                      {row.roiRatio > 0 ? `${row.roiRatio}x` : '—'}
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-slate-700">
                      {row.tasksCompleted} / {row.tasksTotal}
                    </td>
                    <td className="py-3 px-3 text-center">
                      {statusBadge(row.status, row.recommendationLabel)}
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
