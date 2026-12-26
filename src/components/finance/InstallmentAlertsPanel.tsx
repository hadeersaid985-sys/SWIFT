import React, { useMemo, useState } from 'react';
import { BellRing, AlertTriangle, Clock, MessageCircle, FolderOpen, CheckCircle2, Globe, Server, ShieldAlert } from 'lucide-react';
import { ClientFinancialContract, ClientRenewal } from '../../types/crm';
import {
  buildInstallmentWhatsAppUrl,
  getInstallmentAlerts
} from '../../utils/swiftFinanceExtras';
import { getDomainHostingAlerts, getTodayIsoDate } from '../../utils/swiftSmartFeatures';

interface InstallmentAlertsPanelProps {
  contracts: ClientFinancialContract[];
  clientRenewals?: ClientRenewal[];
  brandName: string;
  currency: string;
  onOpenClientFile: (contract: ClientFinancialContract) => void;
  onOpenClientRenewal?: (renewal: ClientRenewal) => void;
}

export const InstallmentAlertsPanel: React.FC<InstallmentAlertsPanelProps> = ({
  contracts,
  clientRenewals = [],
  brandName,
  currency,
  onOpenClientFile,
  onOpenClientRenewal
}) => {
  const [daysAhead, setDaysAhead] = useState<number>(3);
  const todayIso = getTodayIsoDate();

  const alertsData = useMemo(
    () => getInstallmentAlerts(contracts, todayIso, daysAhead),
    [contracts, daysAhead, todayIso]
  );

  const infraAlerts = useMemo(
    () => getDomainHostingAlerts(clientRenewals, todayIso, 15),
    [clientRenewals, todayIso]
  );

  return (
    <div className="space-y-4">
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <BellRing className="w-4 h-4 text-amber-600" />
            <span>تنبيهات الأقساط المتأخرة والمستحقة قريباً (للأدمن فقط 🔒)</span>
          </h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            تذكير تلقائي قبل معاد القسط برسالة واتساب جاهزة وزر فتح الملف المالي لتسجيل السداد فوراً.
          </p>
        </div>
        <select
          value={daysAhead}
          onChange={e => setDaysAhead(Number(e.target.value))}
          className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-800"
        >
          <option value={3}>خلال 3 أيام + المتأخر</option>
          <option value={7}>خلال 7 أيام + المتأخر</option>
          <option value={14}>خلال 14 يوم + المتأخر</option>
          <option value={30}>خلال 30 يوم + المتأخر</option>
        </select>
      </div>

      {/* Counts */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-rose-700">أقساط متأخرة عن معادها</div>
            <div className="text-xl font-black text-rose-900 font-mono mt-0.5">
              {alertsData.overdue.length} قسط
            </div>
          </div>
          <AlertTriangle className="w-7 h-7 text-rose-500" />
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-amber-700">
              مستحقة اليوم أو خلال {daysAhead} أيام
            </div>
            <div className="text-xl font-black text-amber-900 font-mono mt-0.5">
              {alertsData.dueSoon.length} قسط
            </div>
          </div>
          <Clock className="w-7 h-7 text-amber-500" />
        </div>
      </div>

      {/* Alert List */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs divide-y divide-slate-100">
        {alertsData.all.length === 0 ? (
          <div className="p-8 text-center">
            <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
            <p className="text-sm font-black text-slate-800">لا توجد أقساط متأخرة أو قريبة الاستحقاق</p>
            <p className="text-xs text-slate-500 mt-1">كل الأقساط ضمن النطاق المحدد منتظمة.</p>
          </div>
        ) : (
          alertsData.all.map(item => {
            const targetContract = contracts.find(c => c.id === item.contractId);
            const waUrl = buildInstallmentWhatsAppUrl(item, brandName);
            const isOverdue = item.severity === 'overdue';
            return (
              <div
                key={item.id}
                className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  isOverdue ? 'bg-rose-50/40' : 'bg-amber-50/25'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-black text-slate-900">{item.clientName}</span>
                    <span className="text-[11px] text-slate-500 font-bold">({item.serviceTitle})</span>
                    <span
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
                        isOverdue ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {isOverdue
                        ? `متأخر منذ ${Math.abs(item.daysDiff)} يوم`
                        : item.daysDiff === 0
                        ? 'مستحق اليوم'
                        : `بعد ${item.daysDiff} يوم`}
                    </span>
                    {isOverdue && Math.abs(item.daysDiff) >= 10 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black bg-slate-900 text-amber-300">
                        <ShieldAlert className="w-3 h-3" />
                        تأخير ≥10 أيام — راجع تجميد المهام
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-600 font-semibold">
                    {item.label} • تاريخ الاستحقاق:{' '}
                    <span className="font-mono font-bold text-slate-900">{item.dueDate}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <span className="font-mono font-black text-sm text-slate-900 ml-1">
                    {item.amount.toLocaleString()} {item.currency || currency}
                  </span>
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    تذكير واتساب
                  </a>
                  {targetContract && (
                    <button
                      type="button"
                      onClick={() => onOpenClientFile(targetContract)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      فتح الملف وسداد
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* 15-Day Domain & Hosting Expiry Alerts */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-indigo-600" />
            <h3 className="text-xs font-black text-slate-900">
              تنبيهات تجديد الدومينات والاستضافات (خلال 15 يوم)
            </h3>
          </div>
          <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
            infraAlerts.length > 0 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'
          }`}>
            {infraAlerts.length > 0 ? `${infraAlerts.length} تنبيه` : 'الكل مستقر'}
          </span>
        </div>

        {infraAlerts.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 font-semibold">
            لا توجد دومينات أو استضافات قريبة من الانتهاء خلال الـ 15 يوماً القادمة.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {infraAlerts.map(alert => {
              const targetRenewal = clientRenewals.find(r => r.id === alert.renewalId);
              const isExpired = alert.severity === 'expired';
              const isDomain = alert.assetType === 'domain';
              return (
                <div
                  key={alert.id}
                  className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                    isExpired ? 'bg-rose-50/40' : 'bg-amber-50/25'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                      isExpired ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'
                    }`}>
                      {isDomain ? <Globe className="w-4 h-4" /> : <Server className="w-4 h-4" />}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs font-black text-slate-900">
                        <span>{alert.clientName}</span>
                        <span className="text-[10px] font-bold text-slate-500">
                          ({isDomain ? 'دومين' : 'استضافة'}: {alert.assetName})
                        </span>
                        <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
                          isExpired ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'
                        }`}>
                          {isExpired
                            ? `منتهي منذ ${Math.abs(alert.daysRemaining)} يوم`
                            : alert.daysRemaining === 0
                            ? 'ينتهي اليوم'
                            : `متبقي ${alert.daysRemaining} يوم`}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-semibold mt-0.5">
                        تاريخ الانتهاء: <span className="font-mono font-bold text-slate-800">{alert.expiryDate}</span>
                      </div>
                    </div>
                  </div>
                  {targetRenewal && onOpenClientRenewal && (
                    <button
                      type="button"
                      onClick={() => onOpenClientRenewal(targetRenewal)}
                      className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-black cursor-pointer shrink-0"
                    >
                      مراجعة ملف العميل
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
