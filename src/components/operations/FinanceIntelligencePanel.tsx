import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Plus,
  Trash2,
  CreditCard,
  TrendingUp,
  BellRing,
  CheckCircle2
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { useOperations } from '../../context/OperationsContext';
import {
  analyzeSubscriptions,
  computeBudgetUsage,
  computePriceHealthChecks
} from '../../utils/operationsSuiteLogic';
import type { CompanySubscription, SubscriptionBillingCycle, SubscriptionStatus } from '../../types/crm';

const EXPENSE_CATEGORIES = [
  'تسويق وإعلانات',
  'سيرفرات وأدوات تقنية',
  'إيجار ومقر',
  'استشارات وقانونية',
  'فريلانس ومتعاقدين',
  'أخرى'
];

export const FinanceIntelligencePanel: React.FC<{
  subView: 'budgets' | 'subscriptions' | 'pricing';
}> = ({ subView }) => {
  const { companyExpenses, clientRenewals, tasks, clientFinancialContracts, team, updateClientRenewal } = useCRM();
  const {
    expenseBudgets,
    saveExpenseBudget,
    deleteExpenseBudget,
    companySubscriptions,
    addSubscription,
    updateSubscription,
    deleteSubscription
  } = useOperations();

  const currentMonth = new Date().toISOString().slice(0, 7);
  const todayStr = new Date().toISOString().slice(0, 10);

  // Budget form state
  const [budgetMonth, setBudgetMonth] = useState(currentMonth);
  const [budgetCategory, setBudgetCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [budgetLimit, setBudgetLimit] = useState('');
  const [budgetThreshold, setBudgetThreshold] = useState('80');

  // Subscription form state
  const [toolName, setToolName] = useState('');
  const [subCategory, setSubCategory] = useState<CompanySubscription['category']>('ذكاء اصطناعي');
  const [subCost, setSubCost] = useState('');
  const [subCurrency, setSubCurrency] = useState('ج.م');
  const [subCycle, setSubCycle] = useState<SubscriptionBillingCycle>('monthly');
  const [subRenewalDate, setSubRenewalDate] = useState(todayStr);
  const [subClientId, setSubClientId] = useState('');
  const [subStatus, setSubStatus] = useState<SubscriptionStatus>('active');
  const [subEmail, setSubEmail] = useState('');
  const [notice, setNotice] = useState('');

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 5000);
  };

  const budgetRows = useMemo(
    () => computeBudgetUsage(companyExpenses, expenseBudgets, budgetMonth),
    [companyExpenses, expenseBudgets, budgetMonth]
  );

  const budgetAlertsCount = budgetRows.filter(r => r.status === 'warning' || r.status === 'exceeded').length;

  const subAnalysis = useMemo(
    () => analyzeSubscriptions(companySubscriptions, todayStr),
    [companySubscriptions, todayStr]
  );

  const priceAlerts = useMemo(
    () => computePriceHealthChecks(clientRenewals, tasks, clientFinancialContracts, team, todayStr),
    [clientRenewals, tasks, clientFinancialContracts, team, todayStr]
  );

  const handleSaveBudget = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(budgetLimit);
    if (!numeric || numeric <= 0) return;
    saveExpenseBudget(budgetCategory, numeric, 'ج.م', Number(budgetThreshold) || 80);
    setBudgetLimit('');
    flash(`تم حفظ سقف الميزانية لبند "${budgetCategory}".`);
  };

  const handleAddSub = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(subCost);
    if (!toolName.trim() || !numeric || numeric <= 0) return;
    const linkedClient = clientRenewals.find(c => c.id === subClientId);
    addSubscription({
      toolName: toolName.trim(),
      category: subCategory,
      cost: numeric,
      currency: subCurrency,
      billingCycle: subCycle,
      renewalDate: subRenewalDate,
      linkedClientIds: linkedClient ? [linkedClient.id] : [],
      linkedClientNames: linkedClient ? [linkedClient.clientName] : [],
      accountEmail: subEmail.trim() || undefined,
      status: subStatus
    });
    setToolName('');
    setSubCost('');
    setSubEmail('');
    setSubClientId('');
    flash('تم إضافة الاشتراك بنجاح.');
  };

  if (subView === 'budgets') {
    return (
      <div className="space-y-5">
        {notice && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {budgetAlertsCount > 0 && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-bold flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
            <span>
              تنبيه ميزانية: يوجد <strong>{budgetAlertsCount}</strong> بند وصل إلى 80% أو تجاوز السقف الشهري في شهر {budgetMonth}.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form onSubmit={handleSaveBudget} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3.5 shadow-2xs">
            <div className="flex items-center gap-2 font-extrabold text-slate-900 text-sm">
              <BellRing className="w-4 h-4 text-amber-600" />
              <span>تحديد سقف شهري لبند</span>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">الشهر المعروض</label>
              <input
                type="month"
                value={budgetMonth}
                onChange={e => setBudgetMonth(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">البند</label>
              <select
                value={budgetCategory}
                onChange={e => setBudgetCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold bg-white"
              >
                {EXPENSE_CATEGORIES.map(cat => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">السقف الشهري</label>
                <input
                  type="number"
                  min={1}
                  required
                  placeholder="مثال: 15000"
                  value={budgetLimit}
                  onChange={e => setBudgetLimit(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">نسبة التنبيه %</label>
                <input
                  type="number"
                  min={50}
                  max={100}
                  value={budgetThreshold}
                  onChange={e => setBudgetThreshold(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold cursor-pointer"
            >
              حفظ السقف والتنبيه
            </button>
          </form>

          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-2xs">
            <h4 className="font-extrabold text-slate-900 text-sm">
              متابعة المصروفات مقابل الميزانية ({budgetMonth})
            </h4>

            {budgetRows.length === 0 ? (
              <div className="text-center py-10 text-xs font-bold text-slate-400">
                حددي سقف ميزانية على اليمين أو سجّلي مصروفات لهذا الشهر لتبدأ المراقبة الفورية.
              </div>
            ) : (
              <div className="space-y-3.5">
                {budgetRows.map(row => {
                  const pct = Math.min(100, row.usagePercent);
                  const barColor =
                    row.status === 'exceeded'
                      ? 'bg-rose-600'
                      : row.status === 'warning'
                      ? 'bg-amber-500'
                      : row.status === 'unbounded'
                      ? 'bg-slate-400'
                      : 'bg-emerald-500';
                  return (
                    <div key={row.category} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 font-extrabold text-slate-900">
                          <span>{row.category}</span>
                          {row.status === 'exceeded' && (
                            <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-bold">
                              تجاوز الميزانية ({row.usagePercent}%)
                            </span>
                          )}
                          {row.status === 'warning' && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                              تنبيه {row.usagePercent}% — قرب السقف
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-700">
                            {row.spent.toLocaleString()} / {row.monthlyLimit > 0 ? row.monthlyLimit.toLocaleString() : 'غير محدد'} {row.currency}
                          </span>
                          {row.monthlyLimit > 0 && (
                            <button
                              type="button"
                              onClick={() => deleteExpenseBudget(row.category)}
                              className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      {row.monthlyLimit > 0 && (
                        <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
                          <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (subView === 'subscriptions') {
    return (
      <div className="space-y-5">
        {notice && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
            <div className="text-[11px] font-bold text-slate-500">الاشتراكات النشطة</div>
            <div className="text-2xl font-black text-blue-600 mt-1">{subAnalysis.activeCount}</div>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
            <div className="text-[11px] font-bold text-slate-500">غير مستخدمة (للمراجعة)</div>
            <div className="text-2xl font-black text-rose-600 mt-1">{subAnalysis.unusedCount}</div>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
            <div className="text-[11px] font-bold text-slate-500">التكلفة الشهرية المكافئة</div>
            <div className="text-2xl font-black text-slate-900 mt-1">{subAnalysis.monthlyNormalizedTotal.toLocaleString()}</div>
          </div>
          <div className="bg-rose-50 p-4 rounded-xl border border-rose-200 shadow-2xs">
            <div className="text-[11px] font-bold text-rose-800">هدر شهري قابل للتوفير</div>
            <div className="text-2xl font-black text-rose-900 mt-1">{subAnalysis.wastedMonthlyTotal.toLocaleString()}</div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form onSubmit={handleAddSub} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-2xs">
            <div className="flex items-center gap-2 font-extrabold text-slate-900 text-sm">
              <CreditCard className="w-4 h-4 text-indigo-600" />
              <span>إضافة أداة أو اشتراك</span>
            </div>
            <input
              required
              placeholder="اسم الأداة (مثال: Canva, ChatGPT, Hostinger)"
              value={toolName}
              onChange={e => setToolName(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={subCategory}
                onChange={e => setSubCategory(e.target.value as CompanySubscription['category'])}
                className="rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-semibold bg-white"
              >
                <option value="أدوات التصميم">أدوات التصميم</option>
                <option value="ذكاء اصطناعي">ذكاء اصطناعي</option>
                <option value="سيرفرات ودومينات">سيرفرات ودومينات</option>
                <option value="تسويق وإعلانات">تسويق وإعلانات</option>
                <option value="إدارة وتواصل">إدارة وتواصل</option>
                <option value="أخرى">أخرى</option>
              </select>
              <select
                value={subCycle}
                onChange={e => setSubCycle(e.target.value as SubscriptionBillingCycle)}
                className="rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-semibold bg-white"
              >
                <option value="monthly">شهري</option>
                <option value="yearly">سنوي</option>
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                min={1}
                required
                placeholder="التكلفة"
                value={subCost}
                onChange={e => setSubCost(e.target.value)}
                className="col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
              />
              <select
                value={subCurrency}
                onChange={e => setSubCurrency(e.target.value)}
                className="rounded-xl border border-slate-300 px-2 py-2 text-xs font-semibold bg-white"
              >
                <option value="ج.م">ج.م</option>
                <option value="ر.س">ر.س</option>
                <option value="$">$</option>
              </select>
            </div>
            <input
              type="date"
              value={subRenewalDate}
              onChange={e => setSubRenewalDate(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
            />
            <select
              value={subClientId}
              onChange={e => setSubClientId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold bg-white"
            >
              <option value="">عام لكل الشركة (غير مرتبط بعميل محدد)</option>
              {clientRenewals.map(c => (
                <option key={c.id} value={c.id}>
                  يخدم العميل: {c.clientName}
                </option>
              ))}
            </select>
            <input
              placeholder="البريد المسجل به الاشتراك (اختياري)"
              value={subEmail}
              onChange={e => setSubEmail(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <select
              value={subStatus}
              onChange={e => setSubStatus(e.target.value as SubscriptionStatus)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold bg-white"
            >
              <option value="active">نشط ومستخدم</option>
              <option value="unused">غير مستخدم (مرشح للإلغاء)</option>
              <option value="cancelled">ملغى</option>
            </select>
            <button
              type="submit"
              className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>حفظ الاشتراك</span>
            </button>
          </form>

          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-2xs">
            <h4 className="font-extrabold text-slate-900 text-sm">سجل اشتراكات وأدوات الشركة ({companySubscriptions.length})</h4>
            {companySubscriptions.length === 0 ? (
              <div className="text-center py-10 text-xs font-bold text-slate-400">
                لا توجد اشتراكات مسجلة بعد.
              </div>
            ) : (
              <div className="space-y-2.5">
                {companySubscriptions.map(sub => {
                  const isExpiring = subAnalysis.expiringSoon.some(e => e.id === sub.id);
                  return (
                    <div
                      key={sub.id}
                      className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-extrabold text-slate-900">{sub.toolName}</span>
                          <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-bold">
                            {sub.category}
                          </span>
                          {sub.status === 'unused' && (
                            <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-bold">
                              غير مستخدم — وفّري تكلفته
                            </span>
                          )}
                          {isExpiring && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                              تجديد قريب
                            </span>
                          )}
                        </div>
                        <div className="text-slate-600">
                          <strong>{sub.cost.toLocaleString()} {sub.currency}</strong> ({sub.billingCycle === 'yearly' ? 'سنوي' : 'شهري'}) • يجدد: <span className="font-mono">{sub.renewalDate}</span>
                          {sub.linkedClientNames && sub.linkedClientNames.length > 0 && (
                            <> • العميل: <strong>{sub.linkedClientNames.join('، ')}</strong></>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <select
                          value={sub.status}
                          onChange={e => updateSubscription(sub.id, { status: e.target.value as SubscriptionStatus })}
                          className="rounded-lg border border-slate-300 px-2 py-1 text-[11px] font-bold bg-white"
                        >
                          <option value="active">نشط</option>
                          <option value="unused">غير مستخدم</option>
                          <option value="cancelled">ملغى</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => deleteSubscription(sub.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-2xs">
      <div className="flex items-center gap-2 font-extrabold text-slate-900 text-sm">
        <TrendingUp className="w-4 h-4 text-rose-600" />
        <span>فحص صحة التسعير ({priceAlerts.length} عملاء يحتاجون مراجعة سعر)</span>
      </div>
      <p className="text-xs text-slate-500">
        يفحص النظام تلقائياً أي عميل تستهلك مهامه ساعات عمل أعلى من 75% من قيمة باقته، أو مضى عليه سنة كاملة بدون تعديل السعر.
      </p>

      {priceAlerts.length === 0 ? (
        <div className="p-8 text-center rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
          ممتاز! جميع تسعيرات العملاء النشطين تبدو متوازنة ولا يوجد عميل متجاوز لمدة سنة بنفس السعر.
        </div>
      ) : (
        <div className="space-y-3">
          {priceAlerts.map(alert => (
            <div
              key={alert.clientId}
              className="p-4 rounded-xl border border-rose-200 bg-rose-50/40 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
            >
              <div className="space-y-1 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-extrabold text-slate-900">{alert.clientName}</span>
                  {alert.flags.includes('overworked') && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-bold">
                      مجهود أعلى من الباقة
                    </span>
                  )}
                  {alert.flags.includes('stale_price') && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                      مرّت سنة بدون زيادة
                    </span>
                  )}
                </div>
                <div className="text-slate-700 font-medium">{alert.reason}</div>
                <div className="text-slate-500">
                  الباقة الحالية: <strong>{alert.monthlyValue.toLocaleString()} {alert.currency}/شهر</strong> • الساعات المسجلة: <strong>{alert.trackedHours} س</strong> • السعر المقترح للتجديد: <strong className="text-emerald-700">{alert.recommendedMonthlyValue.toLocaleString()} {alert.currency}/شهر</strong>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  updateClientRenewal(alert.clientId, {
                    amount: alert.recommendedMonthlyValue,
                    notes: `تم تعديل السعر من ${alert.monthlyValue} إلى ${alert.recommendedMonthlyValue} بناءً على فحص صحة التسعير.`
                  });
                }}
                className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shrink-0 cursor-pointer"
              >
                تطبيق السعر المقترح
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
