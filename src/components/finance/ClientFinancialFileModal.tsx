import React, { useMemo, useState } from 'react';
import {
  X,
  Wallet,
  Plus,
  Trash2,
  Calendar,
  TrendingUp,
  TrendingDown,
  CheckCircle2,
  Clock,
  Receipt,
  Percent,
  MessageCircle,
  Lock,
  FilePlus2,
  Users,
  ShieldAlert,
  Globe,
  PauseCircle
} from 'lucide-react';
import {
  ClientFinancialContract,
  ClientInstallmentItem,
  ClientPaymentEntry,
  ClientRenewal,
  CompanyExpense,
  Task,
  TeamMember
} from '../../types/crm';
import {
  calculateClientProfitabilityList,
  expenseMatchesClientContract,
  buildInstallmentWhatsAppUrl
} from '../../utils/swiftFinanceExtras';
import {
  buildPaymentReceiptData,
  getOverdueClientServiceFlags,
  getTodayIsoDate,
  type PaymentReceiptData
} from '../../utils/swiftSmartFeatures';
import { PaymentReceiptModal } from './PaymentReceiptModal';
import { DomainHostingTrackerCard } from '../clients/DomainHostingTrackerCard';

interface ClientFinancialFileModalProps {
  contract?: ClientFinancialContract | null;
  renewal?: ClientRenewal | null;
  allContracts: ClientFinancialContract[];
  team: TeamMember[];
  tasks: Task[];
  companyExpenses: CompanyExpense[];
  currencyFallback: string;
  brandName: string;
  receivedByName: string;
  onClose: () => void;
  onCreateContract: (
    data: Omit<ClientFinancialContract, 'id' | 'createdAt' | 'payments' | 'remainingBalance'>
  ) => void;
  onUpdateContract: (id: string, updates: Partial<ClientFinancialContract>) => void;
  onRecordPayment: (contractId: string, payment: Omit<ClientPaymentEntry, 'id' | 'createdAt'>) => void;
  onDeletePayment: (contractId: string, paymentId: string) => void;
  onRecordInstallmentPayment: (
    contractId: string,
    installmentId: string,
    data: {
      amount: number;
      paymentDate: string;
      paymentMethod: ClientPaymentEntry['paymentMethod'];
      referenceNumber?: string;
      note?: string;
    }
  ) => void;
  onUpdateInstallment: (
    contractId: string,
    installmentId: string,
    updates: Partial<ClientInstallmentItem>
  ) => void;
  onAddExpense: (expense: Omit<CompanyExpense, 'id'>) => void;
  onDeleteExpense: (id: string) => void;
  onSyncClientHoldFlags?: (
    clientId: string,
    flags: {
      serviceHoldWarning?: boolean;
      freezeNewTasks?: boolean;
      domainName?: string;
      domainExpiryDate?: string;
      hostingProvider?: string;
      hostingExpiryDate?: string;
      contractPdfUrl?: string;
      contractPdfName?: string;
    }
  ) => void;
}

const PAYMENT_METHODS: ClientPaymentEntry['paymentMethod'][] = [
  'تحويل بنكي',
  'فودافون كاش',
  'كاش نقدياً',
  'فيزا / بطاقة',
  'شيك بنكي',
  'أخرى'
];

export const ClientFinancialFileModal: React.FC<ClientFinancialFileModalProps> = ({
  contract: propContract,
  renewal,
  allContracts,
  team,
  tasks,
  companyExpenses,
  currencyFallback,
  brandName,
  receivedByName,
  onClose,
  onCreateContract,
  onUpdateContract,
  onRecordPayment,
  onDeletePayment,
  onRecordInstallmentPayment,
  onUpdateInstallment,
  onAddExpense,
  onDeleteExpense,
  onSyncClientHoldFlags
}) => {
  const todayStr = new Date().toISOString().split('T')[0];

  // Always pick the live contract from allContracts so updates reflect immediately
  const contract = useMemo(() => {
    if (propContract) {
      return allContracts.find(c => c.id === propContract.id) || propContract;
    }
    if (renewal) {
      return (
        allContracts.find(
          c =>
            (c.clientId && c.clientId === renewal.id) ||
            (c.clientName || '').trim().toLowerCase() === (renewal.clientName || '').trim().toLowerCase()
        ) || null
      );
    }
    return null;
  }, [propContract, renewal, allContracts]);

  // 1-click contract creation form (if client has no financial file yet)
  const [newTotal, setNewTotal] = useState(String(renewal?.amount || 0));
  const [newUpfront, setNewUpfront] = useState('0');
  const [newInstCount, setNewInstCount] = useState('3');
  const [newStartDate, setNewStartDate] = useState(renewal?.startDate || todayStr);
  const [newFirstDue, setNewFirstDue] = useState(renewal?.renewalDate || todayStr);
  const [newSalesOwnerId, setNewSalesOwnerId] = useState('');
  const [newCommRate, setNewCommRate] = useState('0');

  // New payment form
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(todayStr);
  const [payMethod, setPayMethod] = useState<ClientPaymentEntry['paymentMethod']>('تحويل بنكي');
  const [payRef, setPayRef] = useState('');
  const [payNote, setPayNote] = useState('');

  // Quick installment pay state
  const [payingInstId, setPayingInstId] = useState<string | null>(null);
  const [instPayDate, setInstPayDate] = useState(todayStr);
  const [instPayAmount, setInstPayAmount] = useState('');
  const [instPayMethod, setInstPayMethod] = useState<ClientPaymentEntry['paymentMethod']>('تحويل بنكي');

  // Direct client expense form
  const [expTitle, setExpTitle] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expDate, setExpDate] = useState(todayStr);
  const [expCategory, setExpCategory] = useState<CompanyExpense['category']>('تسويق وإعلانات');
  const [expNotes, setExpNotes] = useState('');

  // Section tabs
  const [activeTab, setActiveTab] = useState<'payments' | 'installments' | 'expenses' | 'profit' | 'archive'>('payments');
  const [activeReceipt, setActiveReceipt] = useState<PaymentReceiptData | null>(null);

  const currency = contract?.currency || renewal?.currency || currencyFallback || 'ج.م';

  const profitability = useMemo(() => {
    if (!contract) return null;
    const rows = calculateClientProfitabilityList({
      contracts: [contract],
      tasks,
      team,
      companyExpenses,
      monthlyHours: 160
    });
    return rows[0] || null;
  }, [contract, tasks, team, companyExpenses]);

  const directExpensesList = useMemo(() => {
    if (!contract) return [];
    return companyExpenses.filter(e => expenseMatchesClientContract(e, contract));
  }, [contract, companyExpenses]);

  const handleCreateFile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewal) return;
    const total = Math.max(0, Number(newTotal) || 0);
    const upfront = Math.max(0, Number(newUpfront) || 0);
    const count = Math.max(1, Math.min(24, Number(newInstCount) || 1));
    const salesMember = team.find(m => m.id === newSalesOwnerId);

    onCreateContract({
      clientId: renewal.id,
      clientName: renewal.clientName,
      companyName: renewal.company || renewal.clientName,
      serviceTitle: renewal.serviceName || 'باقة خدمات',
      phone: renewal.phone || '',
      whatsappNumber: renewal.whatsappNumber || renewal.phone || '',
      contractTotalValue: total,
      totalPaidAmount: upfront,
      currency: renewal.currency || currencyFallback || 'ج.م',
      paymentPlan: count === 1 ? 'دفعة واحدة' : count === 2 ? 'دفعتين' : count === 4 ? 'اشتراك ربع سنوي' : 'أقساط شهرية',
      installmentCount: count,
      contractStartDate: newStartDate || todayStr,
      nextPaymentDueDate: newFirstDue || todayStr,
      paymentStatus: upfront >= total && total > 0 ? 'خالص بالكامل' : 'متبقي مبالغ',
      salesOwnerId: salesMember?.id,
      salesOwnerName: salesMember?.name,
      commissionRatePercent: Math.max(0, Number(newCommRate) || 0),
      notes: renewal.notes || ''
    });
  };

  const handleAddPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contract) return;
    const amount = Number(payAmount);
    if (!Number.isFinite(amount) || amount <= 0) return;
    const paymentPayload: Omit<ClientPaymentEntry, 'id' | 'createdAt'> = {
      clientContractId: contract.id,
      clientName: contract.clientName,
      amount,
      currency,
      paymentDate: payDate || todayStr,
      paymentMethod: payMethod,
      referenceNumber: payRef.trim() || undefined,
      note: payNote.trim() || 'دفعة مالية مسجلة من ملف العميل',
      receivedBy: receivedByName || 'المدير العام'
    };
    onRecordPayment(contract.id, paymentPayload);

    const syntheticPayment: ClientPaymentEntry = {
      ...paymentPayload,
      id: `pay-${Date.now()}`,
      createdAt: new Date().toISOString()
    };
    const updatedContract: ClientFinancialContract = {
      ...contract,
      payments: [...(contract.payments || []), syntheticPayment]
    };
    setActiveReceipt(buildPaymentReceiptData(updatedContract, syntheticPayment));

    setPayAmount('');
    setPayRef('');
    setPayNote('');
  };

  const handleConfirmInstPay = (inst: ClientInstallmentItem) => {
    if (!contract) return;
    const amt = Math.max(0, Number(instPayAmount || inst.amount) || 0);
    if (amt <= 0) return;
    const payData = {
      amount: amt,
      paymentDate: instPayDate || todayStr,
      paymentMethod: instPayMethod,
      note: `سداد ${inst.label}`
    };
    onRecordInstallmentPayment(contract.id, inst.id, payData);

    const syntheticPayment: ClientPaymentEntry = {
      id: `pay-${Date.now()}`,
      clientContractId: contract.id,
      clientName: contract.clientName,
      amount: amt,
      currency,
      paymentDate: payData.paymentDate,
      paymentMethod: payData.paymentMethod,
      note: payData.note,
      receivedBy: receivedByName || 'المدير العام',
      createdAt: new Date().toISOString()
    };
    const updatedContract: ClientFinancialContract = {
      ...contract,
      payments: [...(contract.payments || []), syntheticPayment]
    };
    setActiveReceipt(buildPaymentReceiptData(updatedContract, syntheticPayment));

    setPayingInstId(null);
    setInstPayAmount('');
  };

  const handleAddDirectExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contract) return;
    const amount = Number(expAmount);
    if (!expTitle.trim() || !Number.isFinite(amount) || amount <= 0) return;
    onAddExpense({
      title: expTitle.trim(),
      amount,
      currency,
      category: expCategory,
      date: expDate || todayStr,
      notes: expNotes.trim() || undefined,
      expenseScope: 'client',
      clientId: contract.clientId || contract.id,
      clientName: contract.clientName
    });
    setExpTitle('');
    setExpAmount('');
    setExpNotes('');
  };

  const totalPaid = contract
    ? (contract.payments || []).reduce((s, p) => s + Math.max(0, Number(p.amount || 0)), 0)
    : 0;
  const remaining = contract ? Math.max(0, Number(contract.contractTotalValue || 0) - totalPaid) : 0;
  const progressPct =
    contract && contract.contractTotalValue > 0
      ? Math.min(100, Math.round((totalPaid / contract.contractTotalValue) * 100))
      : 0;

  return (
    <div
      className="fixed inset-0 z-[120] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
      dir="rtl"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[92vh] bg-slate-50 rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 sm:p-5 bg-gradient-to-l from-slate-900 via-indigo-950 to-slate-900 text-white flex items-start justify-between gap-3 shrink-0">
          <div>
            <div className="flex items-center gap-2 text-amber-300 text-[11px] font-black mb-1">
              <Lock className="w-3.5 h-3.5" />
              <span>ملف مالي سري — للأدمن فقط</span>
            </div>
            <h2 className="text-lg sm:text-xl font-black">
              الملف المالي: {contract?.clientName || renewal?.clientName}
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              {(contract?.companyName || renewal?.company || '')} •{' '}
              {(contract?.serviceTitle || renewal?.serviceName || 'باقة خدمات')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">
          {!contract && renewal ? (
            <form
              onSubmit={handleCreateFile}
              className="bg-white rounded-2xl border border-indigo-200 p-5 space-y-4 shadow-xs"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <FilePlus2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    لا يوجد ملف مالي لهذا العميل بعد — أنشئه بضغطة واحدة
                  </h3>
                  <p className="text-xs text-slate-500">
                    سيتم ربط الدفعات بالتاريخ والمتبقي والأقساط ومصروفات العميل وصافي ربحيته مباشرة.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="font-bold text-slate-700">قيمة العقد الإجمالية ({currency})</span>
                  <input
                    type="number"
                    min="0"
                    value={newTotal}
                    onChange={e => setNewTotal(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-mono font-bold"
                    required
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-bold text-slate-700">دفع مقدم حتى الآن ({currency})</span>
                  <input
                    type="number"
                    min="0"
                    value={newUpfront}
                    onChange={e => setNewUpfront(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-mono font-bold"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-bold text-slate-700">عدد الأقساط</span>
                  <input
                    type="number"
                    min="1"
                    max="24"
                    value={newInstCount}
                    onChange={e => setNewInstCount(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-mono font-bold"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-bold text-slate-700">تاريخ بداية العقد</span>
                  <input
                    type="date"
                    value={newStartDate}
                    onChange={e => setNewStartDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-bold"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-bold text-slate-700">أول تاريخ استحقاق</span>
                  <input
                    type="date"
                    value={newFirstDue}
                    onChange={e => setNewFirstDue(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-bold"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-bold text-slate-700">مسؤول السيلز + العمولة %</span>
                  <div className="flex gap-1.5">
                    <select
                      value={newSalesOwnerId}
                      onChange={e => setNewSalesOwnerId(e.target.value)}
                      className="flex-1 px-2 py-2 border border-slate-200 rounded-xl bg-slate-50 font-bold"
                    >
                      <option value="">بدون</option>
                      {team.map(m => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      value={newCommRate}
                      onChange={e => setNewCommRate(e.target.value)}
                      placeholder="%"
                      className="w-16 px-2 py-2 border border-slate-200 rounded-xl bg-slate-50 font-mono font-bold text-center"
                    />
                  </div>
                </label>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black cursor-pointer flex items-center gap-1.5"
                >
                  <FilePlus2 className="w-4 h-4" />
                  إنشاء الملف المالي للعميل الآن
                </button>
              </div>
            </form>
          ) : contract ? (
            <>
              {/* Executive KPI Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs">
                  <div className="text-[11px] font-bold text-slate-500">قيمة العقد</div>
                  <div className="text-lg font-black text-slate-900 font-mono mt-1">
                    {Number(contract.contractTotalValue || 0).toLocaleString()} {currency}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">بداية: {contract.contractStartDate}</div>
                </div>

                <div className="bg-emerald-50 p-3.5 rounded-2xl border border-emerald-200 shadow-2xs">
                  <div className="text-[11px] font-bold text-emerald-700">دفع كام (إجمالي المدفوع)</div>
                  <div className="text-lg font-black text-emerald-800 font-mono mt-1">
                    {totalPaid.toLocaleString()} {currency}
                  </div>
                  <div className="text-[10px] text-emerald-700/80 font-bold mt-0.5">
                    {(contract.payments || []).length} دفعة ({progressPct}%)
                  </div>
                </div>

                <div
                  className={`p-3.5 rounded-2xl border shadow-2xs ${
                    remaining > 0 ? 'bg-amber-50 border-amber-200' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className={`text-[11px] font-bold ${remaining > 0 ? 'text-amber-700' : 'text-slate-500'}`}>
                    متبقي كام
                  </div>
                  <div
                    className={`text-lg font-black font-mono mt-1 ${
                      remaining > 0 ? 'text-amber-800' : 'text-emerald-700'
                    }`}
                  >
                    {remaining.toLocaleString()} {currency}
                  </div>
                  <div className="text-[10px] text-slate-500 font-semibold mt-0.5">
                    {remaining === 0 ? '✅ مسدد بالكامل' : `استحقاق: ${contract.nextPaymentDueDate || '-'}`}
                  </div>
                </div>

                <div
                  className={`p-3.5 rounded-2xl border shadow-2xs text-white ${
                    (profitability?.netProfit ?? 0) >= 0
                      ? 'bg-gradient-to-br from-emerald-600 to-teal-700 border-emerald-700'
                      : 'bg-gradient-to-br from-rose-600 to-red-700 border-rose-700'
                  }`}
                >
                  <div className="text-[11px] font-bold text-white/90 flex items-center gap-1">
                    {(profitability?.netProfit ?? 0) >= 0 ? (
                      <TrendingUp className="w-3.5 h-3.5" />
                    ) : (
                      <TrendingDown className="w-3.5 h-3.5" />
                    )}
                    صافي ربحية العميل
                  </div>
                  <div className="text-lg font-black font-mono mt-1">
                    {(profitability?.netProfit ?? 0) >= 0 ? '+' : ''}
                    {(profitability?.netProfit ?? 0).toLocaleString()} {currency}
                  </div>
                  <div className="text-[10px] text-white/85 font-bold mt-0.5">
                    هامش الربح: {profitability?.marginPercent ?? 0}%
                  </div>
                </div>
              </div>

              {/* Collection Progress Bar */}
              <div className="bg-white rounded-2xl p-3 border border-slate-200 flex items-center gap-3">
                <span className="text-[11px] font-black text-slate-700 shrink-0">نسبة التحصيل:</span>
                <div className="flex-1 h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      progressPct >= 100 ? 'bg-emerald-500' : progressPct >= 50 ? 'bg-indigo-500' : 'bg-amber-500'
                    }`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <span className="text-xs font-mono font-black text-slate-900 shrink-0">{progressPct}%</span>
              </div>

              {/* Admin-Only Overdue Service Hold / Freeze New Tasks Control */}
              {(() => {
                const holdFlag = getOverdueClientServiceFlags({
                  contracts: [contract],
                  clientRenewals: renewal ? [renewal] : [],
                  thresholdDays: contract.overdueFreezeThresholdDays ?? 10,
                  todayStr: getTodayIsoDate()
                }).get(contract.id);
                const shouldWarnAdmin = Boolean(holdFlag?.isDelayedOverThreshold);
                const maxOverdueDays = holdFlag?.maxOverdueDaysAdminOnly ?? 0;
                const linkedRenewalId = renewal?.id || contract.clientId;
                return (
                  <div
                    className={`rounded-2xl p-3.5 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      contract.freezeNewTasks || shouldWarnAdmin
                        ? 'bg-amber-50/90 border-amber-300'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <ShieldAlert
                        className={`w-4 h-4 mt-0.5 shrink-0 ${
                          contract.freezeNewTasks
                            ? 'text-rose-600'
                            : shouldWarnAdmin
                            ? 'text-amber-600'
                            : 'text-slate-400'
                        }`}
                      />
                      <div className="text-xs">
                        <div className="font-black text-slate-900 flex flex-wrap items-center gap-2">
                          <span>حماية التأخير وتجميد المهام الجديدة (بدون كشف المبالغ للتيم)</span>
                          {shouldWarnAdmin && (
                            <span className="px-2 py-0.5 rounded-lg bg-rose-100 text-rose-800 text-[10px] font-black">
                              تأخير {maxOverdueDays} يوم
                            </span>
                          )}
                          {contract.freezeNewTasks && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-600 text-white text-[10px] font-black">
                              <PauseCircle className="w-3 h-3" />
                              مجمّد مؤقتاً
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-600 font-semibold mt-0.5">
                          عند تفعيل التجميد يظهر للفريق تنبيه هادئ بتعليق المهام الجديدة فقط بدون إظهار أي مبالغ أو تفاصيل مالية.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
                      <label className="flex items-center gap-1.5 bg-white px-2.5 py-1.5 rounded-xl border border-slate-200 font-bold text-slate-700">
                        <span>مهلة التنبيه:</span>
                        <input
                          type="number"
                          min={1}
                          max={90}
                          value={contract.overdueFreezeThresholdDays ?? 10}
                          onChange={e => {
                            const days = Math.max(1, Math.min(90, Number(e.target.value) || 10));
                            onUpdateContract(contract.id, { overdueFreezeThresholdDays: days });
                          }}
                          className="w-12 text-center font-mono font-black text-slate-900 bg-slate-50 rounded-md border border-slate-200 py-0.5"
                        />
                        <span>يوم</span>
                      </label>

                      <button
                        type="button"
                        onClick={() => {
                          const nextFreeze = !contract.freezeNewTasks;
                          onUpdateContract(contract.id, { freezeNewTasks: nextFreeze });
                          if (linkedRenewalId && onSyncClientHoldFlags) {
                            onSyncClientHoldFlags(linkedRenewalId, {
                              freezeNewTasks: nextFreeze,
                              serviceHoldWarning: nextFreeze || shouldWarnAdmin
                            });
                          }
                        }}
                        className={`px-3 py-1.5 rounded-xl font-black cursor-pointer transition-colors ${
                          contract.freezeNewTasks
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                            : 'bg-rose-600 hover:bg-rose-700 text-white'
                        }`}
                      >
                        {contract.freezeNewTasks ? 'فك تجميد المهام' : 'تجميد المهام الجديدة'}
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Section Tabs */}
              <div className="flex flex-wrap gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200">
                {[
                  { id: 'payments', label: `المدفوعات بالتاريخ (${(contract.payments || []).length})`, icon: Wallet },
                  { id: 'installments', label: `جدول الأقساط (${(contract.installments || []).length})`, icon: Calendar },
                  { id: 'expenses', label: `مصروفات العميل (${directExpensesList.length})`, icon: Receipt },
                  { id: 'profit', label: 'تفاصيل الربحية وعمولة السيلز', icon: Percent },
                  { id: 'archive', label: 'العقد والدومين والسيرفر', icon: Globe }
                ].map(tab => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id as any)}
                      className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                        active ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* TAB 1: Payments by exact date */}
              {activeTab === 'payments' && (
                <div className="space-y-3">
                  <form
                    onSubmit={handleAddPayment}
                    className="bg-white rounded-2xl border border-emerald-200 p-4 space-y-3"
                  >
                    <h4 className="text-xs font-black text-emerald-900 flex items-center gap-1.5">
                      <Plus className="w-4 h-4" />
                      تسجيل دفعة جديدة بالتاريخ
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs">
                      <input
                        type="number"
                        min="1"
                        step="any"
                        required
                        value={payAmount}
                        onChange={e => setPayAmount(e.target.value)}
                        placeholder={`المبلغ (${currency})`}
                        className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold"
                      />
                      <input
                        type="date"
                        required
                        value={payDate}
                        onChange={e => setPayDate(e.target.value)}
                        className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold"
                      />
                      <select
                        value={payMethod}
                        onChange={e => setPayMethod(e.target.value as any)}
                        className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold"
                      >
                        {PAYMENT_METHODS.map(m => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={payNote}
                        onChange={e => setPayNote(e.target.value)}
                        placeholder="بيان / ملاحظة"
                        className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black cursor-pointer"
                      >
                        حفظ الدفعة
                      </button>
                    </div>
                  </form>

                  <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[600px] text-right text-xs">
                        <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
                          <tr>
                            <th className="py-2.5 px-3">تاريخ الدفع</th>
                            <th className="py-2.5 px-3">المبلغ المدفوع</th>
                            <th className="py-2.5 px-3">طريقة الدفع</th>
                            <th className="py-2.5 px-3">ملاحظة / مرجع</th>
                            <th className="py-2.5 px-3 text-center">إجراء</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {(contract.payments || []).length === 0 ? (
                            <tr>
                              <td colSpan={5} className="py-6 text-center text-slate-400 font-semibold">
                                لا توجد دفعات مسجلة حتى الآن — سجّل أول دفعة من الأعلى.
                              </td>
                            </tr>
                          ) : (
                            [...(contract.payments || [])]
                              .sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || ''))
                              .map(p => (
                                <tr key={p.id} className="hover:bg-slate-50/80">
                                  <td className="py-2.5 px-3 font-mono font-bold text-slate-800">{p.paymentDate}</td>
                                  <td className="py-2.5 px-3 font-mono font-black text-emerald-700">
                                    +{Number(p.amount || 0).toLocaleString()} {p.currency || currency}
                                  </td>
                                  <td className="py-2.5 px-3 font-semibold text-slate-700">{p.paymentMethod}</td>
                                  <td className="py-2.5 px-3 text-slate-500">
                                    {p.note || '-'}
                                    {p.referenceNumber ? ` • مرجع: ${p.referenceNumber}` : ''}
                                  </td>
                                  <td className="py-2.5 px-3 text-center">
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setActiveReceipt(buildPaymentReceiptData(contract, p))
                                        }
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-[10px] font-black cursor-pointer"
                                        title="عرض وطباعة إيصال السداد الرسمي + واتساب"
                                      >
                                        <Receipt className="w-3.5 h-3.5" />
                                        <span>إيصال</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onDeletePayment(contract.id, p.id)}
                                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                                        title="حذف الدفعة"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: Installments */}
              {activeTab === 'installments' && (
                <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[680px] text-right text-xs">
                      <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-3">القسط</th>
                          <th className="py-2.5 px-3">القيمة</th>
                          <th className="py-2.5 px-3">تاريخ الاستحقاق</th>
                          <th className="py-2.5 px-3">تاريخ الدفع الفعلي</th>
                          <th className="py-2.5 px-3">الحالة</th>
                          <th className="py-2.5 px-3 text-center">إجراءات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(contract.installments || []).length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-6 text-center text-slate-400">
                              لا يوجد جدول أقساط لهذا العقد.
                            </td>
                          </tr>
                        ) : (
                          (contract.installments || []).map(inst => {
                            const isPaid = inst.status === 'paid';
                            const isPaying = payingInstId === inst.id;
                            const waUrl = buildInstallmentWhatsAppUrl(
                              {
                                id: inst.id,
                                contractId: contract.id,
                                clientName: contract.clientName,
                                companyName: contract.companyName,
                                serviceTitle: contract.serviceTitle,
                                installmentId: inst.id,
                                label: inst.label,
                                amount: Math.max(0, inst.amount - (inst.paidAmount || 0)),
                                currency,
                                dueDate: inst.dueDate,
                                daysDiff: Math.round(
                                  (new Date(inst.dueDate).getTime() - new Date(todayStr).getTime()) / 86400000
                                ),
                                severity: inst.dueDate < todayStr ? 'overdue' : 'due_soon',
                                phone: contract.phone,
                                whatsappNumber: contract.whatsappNumber || contract.phone
                              },
                              brandName
                            );
                            return (
                              <React.Fragment key={inst.id}>
                                <tr className={isPaid ? 'bg-emerald-50/40' : ''}>
                                  <td className="py-2.5 px-3 font-black text-slate-900">{inst.label}</td>
                                  <td className="py-2.5 px-3 font-mono font-bold text-slate-800">
                                    {Number(inst.amount || 0).toLocaleString()} {currency}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <input
                                      type="date"
                                      value={inst.dueDate?.slice(0, 10) || ''}
                                      onChange={e =>
                                        onUpdateInstallment(contract.id, inst.id, { dueDate: e.target.value })
                                      }
                                      className="px-2 py-1 rounded-lg border border-slate-200 bg-white font-mono text-[11px]"
                                    />
                                  </td>
                                  <td className="py-2.5 px-3 font-mono text-emerald-700 font-bold">
                                    {isPaid ? (
                                      <input
                                        type="date"
                                        value={inst.paidDate?.slice(0, 10) || ''}
                                        onChange={e =>
                                          onUpdateInstallment(contract.id, inst.id, { paidDate: e.target.value })
                                        }
                                        className="px-2 py-1 rounded-lg border border-emerald-200 bg-emerald-50 font-mono text-[11px]"
                                      />
                                    ) : (
                                      '—'
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    {isPaid ? (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                        <CheckCircle2 className="w-3 h-3" /> مدفوع
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-100 text-amber-800 text-[10px] font-bold">
                                        <Clock className="w-3 h-3" /> مستحق
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <div className="flex items-center justify-center gap-1.5">
                                      {!isPaid && (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setPayingInstId(isPaying ? null : inst.id);
                                              setInstPayAmount(String(Math.max(0, inst.amount - (inst.paidAmount || 0))));
                                              setInstPayDate(todayStr);
                                            }}
                                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black cursor-pointer"
                                          >
                                            تسجيل سداد
                                          </button>
                                          <a
                                            href={waUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                            title="تذكير واتساب جاهز"
                                          >
                                            <MessageCircle className="w-3.5 h-3.5" />
                                          </a>
                                        </>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                                {isPaying && (
                                  <tr className="bg-emerald-50/70">
                                    <td colSpan={6} className="p-3">
                                      <div className="flex flex-wrap items-center gap-2 text-xs">
                                        <input
                                          type="number"
                                          value={instPayAmount}
                                          onChange={e => setInstPayAmount(e.target.value)}
                                          className="w-28 px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-white font-mono font-bold"
                                        />
                                        <input
                                          type="date"
                                          value={instPayDate}
                                          onChange={e => setInstPayDate(e.target.value)}
                                          className="px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-white font-bold"
                                        />
                                        <select
                                          value={instPayMethod}
                                          onChange={e => setInstPayMethod(e.target.value as any)}
                                          className="px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-white font-bold"
                                        >
                                          {PAYMENT_METHODS.map(m => (
                                            <option key={m} value={m}>
                                              {m}
                                            </option>
                                          ))}
                                        </select>
                                        <button
                                          type="button"
                                          onClick={() => handleConfirmInstPay(inst)}
                                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-black cursor-pointer"
                                        >
                                          تأكيد السداد
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setPayingInstId(null)}
                                          className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 font-bold cursor-pointer"
                                        >
                                          إلغاء
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB 3: Direct Client Expenses */}
              {activeTab === 'expenses' && (
                <div className="space-y-3">
                  <form
                    onSubmit={handleAddDirectExpense}
                    className="bg-white rounded-2xl border border-rose-200 p-4 space-y-3"
                  >
                    <h4 className="text-xs font-black text-rose-900 flex items-center gap-1.5">
                      <Plus className="w-4 h-4" />
                      إضافة مصروف مباشر خاص بهذا العميل (يُخصم من ربحيته ومن مكسب سويفت)
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs">
                      <input
                        type="text"
                        required
                        value={expTitle}
                        onChange={e => setExpTitle(e.target.value)}
                        placeholder="بند المصروف (إعلانات/تصوير...)"
                        className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold"
                      />
                      <input
                        type="number"
                        min="1"
                        required
                        value={expAmount}
                        onChange={e => setExpAmount(e.target.value)}
                        placeholder={`القيمة (${currency})`}
                        className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold"
                      />
                      <input
                        type="date"
                        required
                        value={expDate}
                        onChange={e => setExpDate(e.target.value)}
                        className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold"
                      />
                      <select
                        value={expCategory}
                        onChange={e => setExpCategory(e.target.value as any)}
                        className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold"
                      >
                        <option value="تسويق وإعلانات">تسويق وإعلانات</option>
                        <option value="سيرفرات وأدوات تقنية">سيرفرات وأدوات تقنية</option>
                        <option value="استشارات وقانونية">استشارات وقانونية</option>
                        <option value="أخرى">أخرى</option>
                      </select>
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black cursor-pointer"
                      >
                        إضافة مصروف
                      </button>
                    </div>
                  </form>

                  <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 text-xs">
                    {directExpensesList.length === 0 ? (
                      <p className="p-5 text-center text-slate-400 font-semibold">
                        لا توجد مصروفات مباشرة مرتبطة بهذا العميل.
                      </p>
                    ) : (
                      directExpensesList.map(exp => (
                        <div key={exp.id} className="p-3 flex items-center justify-between gap-2">
                          <div>
                            <div className="font-black text-slate-900">{exp.title}</div>
                            <div className="text-[11px] text-slate-500">
                              {exp.date} • {exp.category}
                              {exp.notes ? ` • ${exp.notes}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-black text-rose-700">
                              -{Number(exp.amount || 0).toLocaleString()} {exp.currency || currency}
                            </span>
                            <button
                              type="button"
                              onClick={() => onDeleteExpense(exp.id)}
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* TAB 4: Profitability & Cash-Basis Sales Commission */}
              {activeTab === 'profit' && profitability && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5 text-xs">
                    <h4 className="font-black text-slate-900 flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-indigo-600" />
                      معادلة مكسب وخسارة العميل
                    </h4>
                    <div className="flex justify-between py-1.5 border-b border-slate-100">
                      <span className="text-slate-600 font-bold">المحصّل الفعلي من العميل</span>
                      <span className="font-mono font-black text-emerald-700">
                        +{profitability.collectedRevenue.toLocaleString()} {currency}
                      </span>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-slate-100">
                      <span className="text-slate-600 font-bold">
                        تكلفة ساعات الفريق ({profitability.totalHours} ساعة / {profitability.matchedTasksCount} مهمة)
                      </span>
                      <span className="font-mono font-bold text-slate-800">
                        -{profitability.laborCost.toLocaleString()} {currency}
                      </span>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-slate-100">
                      <span className="text-slate-600 font-bold">
                        مصروفات مباشرة للعميل ({profitability.directExpensesCount})
                      </span>
                      <span className="font-mono font-bold text-rose-700">
                        -{profitability.directExpenses.toLocaleString()} {currency}
                      </span>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-slate-100">
                      <span className="text-slate-600 font-bold">
                        عمولة السيلز على المحصّل ({contract.commissionRatePercent || 0}%)
                      </span>
                      <span className="font-mono font-bold text-amber-700">
                        -{profitability.salesCommission.toLocaleString()} {currency}
                      </span>
                    </div>
                    <div className="flex justify-between pt-2 text-sm font-black">
                      <span>الصافي النهائي</span>
                      <span className={`font-mono ${profitability.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {profitability.netProfit >= 0 ? '+' : ''}
                        {profitability.netProfit.toLocaleString()} {currency}
                      </span>
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 text-xs">
                    <h4 className="font-black text-slate-900 flex items-center gap-1.5">
                      <Percent className="w-4 h-4 text-amber-600" />
                      ربط مسؤول السيلز والعمولة (على المحصّل الفعلي فقط)
                    </h4>
                    <label className="block space-y-1">
                      <span className="font-bold text-slate-600">مسؤول المبيعات</span>
                      <select
                        value={contract.salesOwnerId || ''}
                        onChange={e => {
                          const member = team.find(m => m.id === e.target.value);
                          onUpdateContract(contract.id, {
                            salesOwnerId: member?.id || undefined,
                            salesOwnerName: member?.name || undefined
                          });
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold"
                      >
                        <option value="">بدون مسؤول مبيعات</option>
                        {team.map(m => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block space-y-1">
                      <span className="font-bold text-slate-600">نسبة العمولة % (تُحسب فقط من المبالغ المحصلة)</span>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        value={contract.commissionRatePercent ?? 0}
                        onChange={e =>
                          onUpdateContract(contract.id, {
                            commissionRatePercent: Math.max(0, Math.min(100, Number(e.target.value) || 0))
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold"
                      />
                    </label>
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-bold">
                      العمولة المستحقة حالياً على المحصّل ({totalPaid.toLocaleString()} {currency}):{' '}
                      <span className="font-mono font-black">
                        {profitability.salesCommission.toLocaleString()} {currency}
                      </span>
                    </div>
                  </div>
                </div>
              )}
              {/* TAB 5: Contract PDF Archive + Domain & Hosting Tracker */}
              {activeTab === 'archive' && (
                <DomainHostingTrackerCard
                  domainName={contract.domainName || renewal?.domainName}
                  domainExpiryDate={contract.domainExpiryDate || renewal?.domainExpiryDate}
                  hostingProvider={contract.hostingProvider || renewal?.hostingProvider}
                  hostingExpiryDate={contract.hostingExpiryDate || renewal?.hostingExpiryDate}
                  contractPdfUrl={contract.contractPdfUrl || renewal?.contractPdfUrl}
                  contractPdfName={contract.contractPdfName || renewal?.contractPdfName}
                  canEdit={true}
                  onSave={updates => {
                    onUpdateContract(contract.id, updates);
                    const linkedRenewalId = renewal?.id || contract.clientId;
                    if (linkedRenewalId && onSyncClientHoldFlags) {
                      onSyncClientHoldFlags(linkedRenewalId, updates);
                    }
                  }}
                />
              )}
            </>
          ) : null}
        </div>
      </div>

      <PaymentReceiptModal
        receipt={activeReceipt}
        brandName={brandName}
        onClose={() => setActiveReceipt(null)}
      />
    </div>
  );
};
