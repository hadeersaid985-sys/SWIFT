import React, { useMemo, useState } from 'react';
import { Award, Plus, Trash2, CheckCircle2, Target, Sparkles } from 'lucide-react';
import type { ClientFinancialContract, MonthlyPayrollRecord, Task, TeamMember } from '../../types/crm';
import {
  applyKpiBonusToPayroll,
  evaluateKpiTargetsAndBonuses,
  type KpiBonusTargetConfig
} from '../../utils/swiftSmartFeatures';
import { formatMonthArabic, normalizeMonthKey } from '../../utils/swiftFinanceLogic';

interface KpiBonusPanelProps {
  monthKey: string;
  team: TeamMember[];
  contracts: ClientFinancialContract[];
  tasks: Task[];
  monthlyPayrolls: MonthlyPayrollRecord[];
  targets: KpiBonusTargetConfig[];
  currency: string;
  onChangeTargets: (next: KpiBonusTargetConfig[]) => void;
  onApplyPayrollBonus: (payroll: MonthlyPayrollRecord) => void;
}

export const KpiBonusPanel: React.FC<KpiBonusPanelProps> = ({
  monthKey,
  team,
  contracts,
  tasks,
  monthlyPayrolls,
  targets,
  currency,
  onChangeTargets,
  onApplyPayrollBonus
}) => {
  const [memberId, setMemberId] = useState<string>(() => team.find(m => m.accessLevel !== 'admin')?.id || team[0]?.id || '');
  const [targetType, setTargetType] = useState<'sales_collection' | 'team_ontime'>('sales_collection');
  const [targetValue, setTargetValue] = useState<string>('50000');
  const [bonusAmount, setBonusAmount] = useState<string>('2000');
  const [notice, setNotice] = useState<string>('');

  const evaluations = useMemo(
    () =>
      evaluateKpiTargetsAndBonuses({
        targets,
        monthKey,
        team,
        contracts,
        tasks,
        monthlyPayrolls
      }),
    [targets, monthKey, team, contracts, tasks, monthlyPayrolls]
  );

  const pendingAchieved = evaluations.filter(e => e.achieved && !e.alreadyAppliedInPayroll);

  const handleAddTarget = (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberId) return;
    const tVal = Math.max(1, Number(targetValue) || 0);
    const bVal = Math.max(1, Number(bonusAmount) || 0);
    const newItem: KpiBonusTargetConfig = {
      id: 'kpi-' + Date.now(),
      memberId,
      targetType,
      month: monthKey,
      targetValue: tVal,
      bonusAmount: bVal,
      currency
    };
    onChangeTargets([newItem, ...targets]);
    setNotice('تم حفظ تارجت البونص للشهر بنجاح.');
    setTimeout(() => setNotice(''), 3000);
  };

  const handleDeleteTarget = (id: string) => {
    onChangeTargets(targets.filter(t => t.id !== id));
  };

  const handleApplyOne = (ev: (typeof evaluations)[number]) => {
    const member = team.find(m => m.id === ev.config.memberId);
    if (!member) return;
    const existing = monthlyPayrolls.find(
      p => p.memberId === member.id && normalizeMonthKey(p.month) === monthKey
    );
    const reason =
      ev.config.targetType === 'sales_collection'
        ? `بونص تارجت تحصيل (${formatMonthArabic(monthKey)})`
        : `بونص تارجت التزام بالمواعيد (${formatMonthArabic(monthKey)})`;

    const updatedPayroll = applyKpiBonusToPayroll({
      member,
      monthKey,
      bonusAmount: ev.config.bonusAmount,
      reason,
      existingPayroll: existing,
      currencyFallback: currency
    });
    onApplyPayrollBonus(updatedPayroll);

    const nextTargets = targets.map(t =>
      t.id === ev.config.id ? { ...t, appliedAt: new Date().toISOString() } : t
    );
    onChangeTargets(nextTargets);
    setNotice(`تمت إضافة بونص ${ev.config.bonusAmount.toLocaleString()} ${ev.config.currency} لـ ${ev.memberName} في مسير المرتبات.`);
    setTimeout(() => setNotice(''), 4000);
  };

  const handleApplyAll = () => {
    pendingAchieved.forEach(ev => handleApplyOne(ev));
  };

  return (
    <div className="space-y-4">
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <Award className="w-4 h-4 text-amber-600" />
            <span>بونص التارجت التلقائي (KPI Target) — {formatMonthArabic(monthKey)}</span>
          </h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            حدد تارجت تحصيل للسيلز أو تارجت التزام بالمواعيد للفريق، وأول ما يتحقق أضفه مباشرة لمسير المرتبات بضغطة واحدة.
          </p>
        </div>

        {pendingAchieved.length > 0 && (
          <button
            type="button"
            onClick={handleApplyAll}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer shadow-xs shrink-0"
          >
            <Sparkles className="w-4 h-4" />
            تطبيق كل البونصات المحققة ({pendingAchieved.length}) في المرتبات
          </button>
        )}
      </div>

      {notice && (
        <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-black">
          {notice}
        </div>
      )}

      {/* Add Target Form */}
      <form onSubmit={handleAddTarget} className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
        <h3 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
          <Plus className="w-4 h-4 text-indigo-600" />
          إضافة تارجت بونص جديد
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs items-end">
          <label className="space-y-1 block">
            <span className="text-[11px] font-bold text-slate-600 block">الموظف</span>
            <select
              aria-label="اختيار الموظف"
              value={memberId}
              onChange={e => setMemberId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold"
            >
              {team.map(m => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.role})
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-bold text-slate-600 block">نوع التارجت</span>
            <select
              aria-label="نوع التارجت"
              value={targetType}
              onChange={e => {
                const v = e.target.value as 'sales_collection' | 'team_ontime';
                setTargetType(v);
                setTargetValue(v === 'team_ontime' ? '90' : '50000');
              }}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold"
            >
              <option value="sales_collection">تحصيل مبيعات ({currency})</option>
              <option value="team_ontime">التزام بالمواعيد (%)</option>
            </select>
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-bold text-slate-600 block">
              {targetType === 'team_ontime' ? 'نسبة المستهدف (%)' : `مبلغ المستهدف (${currency})`}
            </span>
            <input
              type="number"
              min="1"
              max={targetType === 'team_ontime' ? 100 : undefined}
              value={targetValue}
              onChange={e => setTargetValue(e.target.value)}
              placeholder={targetType === 'team_ontime' ? 'النسبة %' : `المبلغ (${currency})`}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold"
              required
            />
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-bold text-slate-600 block">
              مبلغ البونص ({currency})
            </span>
            <input
              type="number"
              min="1"
              value={bonusAmount}
              onChange={e => setBonusAmount(e.target.value)}
              placeholder={`قيمة البونص (${currency})`}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold"
              required
            />
          </label>

          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black cursor-pointer h-[38px]"
          >
            حفظ التارجت
          </button>
        </div>
      </form>

      {/* Evaluation Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {evaluations.length === 0 ? (
          <div className="md:col-span-2 bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
            <Target className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            لا توجد تارجتات بونص محددة لهذا الشهر بعد — أضف أول تارجت من الأعلى.
          </div>
        ) : (
          evaluations.map(ev => {
            const isPct = ev.config.targetType === 'team_ontime';
            return (
              <div
                key={ev.config.id}
                className={`bg-white rounded-2xl border p-4 space-y-3 shadow-xs ${
                  ev.achieved ? 'border-emerald-300 bg-emerald-50/20' : 'border-slate-200/80'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-black text-slate-900">{ev.memberName}</div>
                    <div className="text-[11px] text-slate-500 font-semibold">
                      {isPct ? 'تارجت الالتزام بمواعيد المهام' : 'تارجت التحصيل الفعلي للسيلز'} • {ev.detailsLabel}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteTarget(ev.config.id)}
                    aria-label={`حذف تارجت ${ev.memberName}`}
                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between font-bold">
                    <span className="text-slate-600">
                      المحقق: <strong className="font-mono text-slate-900">{ev.actualValue.toLocaleString()}{isPct ? '%' : ` ${ev.config.currency}`}</strong>
                    </span>
                    <span className="text-slate-500">
                      الهدف: <strong className="font-mono">{ev.config.targetValue.toLocaleString()}{isPct ? '%' : ` ${ev.config.currency}`}</strong>
                    </span>
                  </div>
                  <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${ev.achieved ? 'bg-emerald-500' : 'bg-indigo-500'}`}
                      style={{ width: `${Math.min(100, ev.progressPercent)}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <div className="text-xs font-black text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-xl font-mono">
                    البونص: +{ev.config.bonusAmount.toLocaleString()} {ev.config.currency}
                  </div>

                  {ev.alreadyAppliedInPayroll ? (
                    <span className="inline-flex items-center gap-1 text-xs font-black text-emerald-700">
                      <CheckCircle2 className="w-4 h-4" />
                      مضاف لمسير المرتبات
                    </span>
                  ) : ev.achieved ? (
                    <button
                      type="button"
                      onClick={() => handleApplyOne(ev)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer"
                    >
                      <Award className="w-3.5 h-3.5" />
                      إضافة البونص للمرتبات
                    </button>
                  ) : (
                    <span className="text-[11px] font-bold text-slate-400">
                      متبقي {Math.max(0, ev.config.targetValue - ev.actualValue).toLocaleString()}{isPct ? '%' : ` ${ev.config.currency}`}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
