import React, { useState } from 'react';
import {
  X,
  CheckCircle2,
  Clock,
  AlertCircle,
  Calendar,
  Plus,
  Trash2,
  Edit3,
  FileSpreadsheet,
  Save
} from 'lucide-react';
import {
  ClientFinancialContract,
  ClientInstallmentItem,
  ClientPaymentEntry
} from '../../types/crm';
import { generateInstallmentSchedule } from '../../utils/swiftFinanceLogic';
import { exportClientStatementToExcel } from '../../utils/excelExport';

interface ClientInstallmentsModalProps {
  contract: ClientFinancialContract;
  brandName: string;
  onClose: () => void;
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
  onDeletePayment: (contractId: string, paymentId: string) => void;
  onUpdateContract: (contractId: string, updates: Partial<ClientFinancialContract>) => void;
}

export const ClientInstallmentsModal: React.FC<ClientInstallmentsModalProps> = ({
  contract,
  brandName,
  onClose,
  onRecordInstallmentPayment,
  onUpdateInstallment,
  onDeletePayment,
  onUpdateContract
}) => {
  const todayStr = new Date().toISOString().split('T')[0];
  const [payingInstallmentId, setPayingInstallmentId] = useState<string | null>(null);
  const [payForm, setPayForm] = useState({
    amount: 0,
    paymentDate: todayStr,
    paymentMethod: 'تحويل بنكي' as ClientPaymentEntry['paymentMethod'],
    referenceNumber: '',
    note: ''
  });

  const [editingInstId, setEditingInstId] = useState<string | null>(null);
  const [editInstForm, setEditInstForm] = useState({
    dueDate: '',
    paidDate: '',
    amount: 0
  });

  const [splitCount, setSplitCount] = useState(3);
  const installments = Array.isArray(contract.installments) ? contract.installments : [];
  const paidInstallmentsCount = installments.filter(i => i.status === 'paid').length;

  const handleOpenPayInstallment = (inst: ClientInstallmentItem) => {
    setPayingInstallmentId(inst.id);
    setEditingInstId(null);
    setPayForm({
      amount: Math.max(0, inst.amount - (inst.paidAmount || 0)) || inst.amount,
      paymentDate: todayStr,
      paymentMethod: inst.paymentMethod || 'تحويل بنكي',
      referenceNumber: inst.referenceNumber || '',
      note: `سداد ${inst.label}`
    });
  };

  const handleSubmitInstallmentPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingInstallmentId || payForm.amount <= 0) return;
    onRecordInstallmentPayment(contract.id, payingInstallmentId, {
      amount: Number(payForm.amount),
      paymentDate: payForm.paymentDate || todayStr,
      paymentMethod: payForm.paymentMethod,
      referenceNumber: payForm.referenceNumber.trim() || undefined,
      note: payForm.note.trim() || undefined
    });
    setPayingInstallmentId(null);
  };

  const handleOpenEditInst = (inst: ClientInstallmentItem) => {
    setEditingInstId(inst.id);
    setPayingInstallmentId(null);
    setEditInstForm({
      dueDate: inst.dueDate || todayStr,
      paidDate: inst.paidDate || '',
      amount: inst.amount
    });
  };

  const handleSaveEditInst = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingInstId) return;
    onUpdateInstallment(contract.id, editingInstId, {
      dueDate: editInstForm.dueDate,
      amount: Number(editInstForm.amount) || 0,
      ...(editInstForm.paidDate ? { paidDate: editInstForm.paidDate } : {})
    });
    setEditingInstId(null);
  };

  const handleGenerateSchedule = () => {
    const schedule = generateInstallmentSchedule({
      contractId: contract.id,
      totalValue: contract.contractTotalValue,
      paidUpfront: contract.totalPaidAmount,
      installmentCount: splitCount,
      startDate: contract.contractStartDate || todayStr,
      firstDueDate: contract.nextPaymentDueDate || undefined,
      todayStr
    });
    onUpdateContract(contract.id, {
      installments: schedule,
      installmentCount: schedule.length
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
      <div className="bg-white w-full max-w-4xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[92dvh] flex flex-col">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50 shrink-0">
          <div>
            <h3 className="text-base font-black text-slate-900">
              الأقساط وكشف حساب العميل: {contract.clientName}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {contract.companyName} • {contract.serviceTitle} • نظام: {contract.paymentPlan}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto space-y-5 text-xs">
          {/* KPI Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
              <span className="text-[10px] text-slate-400 font-bold block">إجمالي قيمة التعاقد</span>
              <strong className="text-sm font-black text-slate-900 font-mono">
                {contract.contractTotalValue.toLocaleString()} {contract.currency}
              </strong>
            </div>
            <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200">
              <span className="text-[10px] text-emerald-600 font-bold block">إجمالي المحصل</span>
              <strong className="text-sm font-black text-emerald-700 font-mono">
                {contract.totalPaidAmount.toLocaleString()} {contract.currency}
              </strong>
            </div>
            <div className="p-3 bg-amber-50 rounded-xl border border-amber-200">
              <span className="text-[10px] text-amber-600 font-bold block">المتبقي على العميل</span>
              <strong className="text-sm font-black text-amber-700 font-mono">
                {contract.remainingBalance.toLocaleString()} {contract.currency}
              </strong>
            </div>
            <div className="p-3 bg-indigo-50 rounded-xl border border-indigo-200">
              <span className="text-[10px] text-indigo-600 font-bold block">تقدم الأقساط</span>
              <strong className="text-sm font-black text-indigo-800">
                {installments.length > 0
                  ? `${paidInstallmentsCount} / ${installments.length} قسط مدفوع`
                  : 'بدون جدول أقساط'}
              </strong>
            </div>
          </div>

          {/* Installments Schedule Section */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-black text-slate-900 flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-indigo-600" />
                <span>جدول الأقساط وتاريخ دفع كل قسط</span>
              </h4>

              {installments.length === 0 && (
                <div className="flex items-center gap-2">
                  <select
                    value={splitCount}
                    onChange={e => setSplitCount(Number(e.target.value))}
                    className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs font-bold"
                  >
                    {[2, 3, 4, 6, 12].map(n => (
                      <option key={n} value={n}>
                        {n} أقساط
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleGenerateSchedule}
                    className="flex items-center gap-1 px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>توليد جدول الأقساط</span>
                  </button>
                </div>
              )}
            </div>

            {installments.length === 0 ? (
              <div className="p-4 bg-slate-50 border border-dashed border-slate-300 rounded-xl text-center text-slate-500">
                لم يتم تقسيم هذا العقد إلى أقساط بعد. اختر عدد الأقساط بالأعلى واضغط &quot;توليد جدول الأقساط&quot; لتتبع كل قسط وتاريخ دفعه.
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[660px] text-right text-xs">
                    <thead className="bg-slate-50 font-bold text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3">القسط</th>
                        <th className="py-2.5 px-3">المبلغ</th>
                        <th className="py-2.5 px-3">تاريخ الاستحقاق</th>
                        <th className="py-2.5 px-3">الحالة</th>
                        <th className="py-2.5 px-3">تاريخ الدفع الفعلي</th>
                        <th className="py-2.5 px-3">الطريقة / المرجع</th>
                        <th className="py-2.5 px-3 text-center">إجراء</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                      {installments.map(inst => (
                        <React.Fragment key={inst.id}>
                          <tr className={inst.status === 'paid' ? 'bg-emerald-50/30' : inst.status === 'overdue' ? 'bg-rose-50/30' : ''}>
                            <td className="py-2.5 px-3 font-black text-slate-900">{inst.label}</td>
                            <td className="py-2.5 px-3 font-mono font-bold text-slate-900">
                              {inst.amount.toLocaleString()} {contract.currency}
                              {inst.paidAmount && inst.paidAmount > 0 && inst.paidAmount < inst.amount && (
                                <div className="text-[10px] text-emerald-700">
                                  مدفوع: {inst.paidAmount.toLocaleString()}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-slate-600">{inst.dueDate}</td>
                            <td className="py-2.5 px-3">
                              {inst.status === 'paid' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-lg text-[10px] font-bold">
                                  <CheckCircle2 className="w-3 h-3" />
                                  مدفوع
                                </span>
                              ) : inst.status === 'overdue' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-rose-100 text-rose-800 rounded-lg text-[10px] font-bold">
                                  <AlertCircle className="w-3 h-3" />
                                  متأخر
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-100 text-amber-800 rounded-lg text-[10px] font-bold">
                                  <Clock className="w-3 h-3" />
                                  متبقي
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-black text-emerald-700">
                              {inst.paidDate || '—'}
                            </td>
                            <td className="py-2.5 px-3 text-slate-500">
                              {inst.paymentMethod || '—'}
                              {inst.referenceNumber && <div className="font-mono text-[10px]">{inst.referenceNumber}</div>}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <div className="flex items-center justify-center gap-1">
                                {inst.status !== 'paid' && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenPayInstallment(inst)}
                                    className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-bold cursor-pointer"
                                  >
                                    تسجيل سداد القسط
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditInst(inst)}
                                  className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg cursor-pointer"
                                  title="تعديل المبلغ أو تاريخ الدفع / الاستحقاق"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>

                          {/* Inline Pay Installment Form */}
                          {payingInstallmentId === inst.id && (
                            <tr className="bg-emerald-50/70">
                              <td colSpan={7} className="p-3">
                                <form onSubmit={handleSubmitInstallmentPayment} className="grid grid-cols-1 sm:grid-cols-6 gap-2 items-end">
                                  <div>
                                    <label className="block text-[10px] font-bold text-slate-700 mb-1">تاريخ الدفع الفعلي *</label>
                                    <input
                                      type="date"
                                      required
                                      value={payForm.paymentDate}
                                      onChange={e => setPayForm({ ...payForm, paymentDate: e.target.value })}
                                      className="w-full bg-white border border-emerald-300 rounded-lg p-1.5 text-xs font-mono"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-bold text-slate-700 mb-1">المبلغ المدفوع *</label>
                                    <input
                                      type="number"
                                      required
                                      min={1}
                                      value={payForm.amount}
                                      onChange={e => setPayForm({ ...payForm, amount: Number(e.target.value) })}
                                      className="w-full bg-white border border-emerald-300 rounded-lg p-1.5 text-xs font-mono font-bold"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-bold text-slate-700 mb-1">طريقة الدفع</label>
                                    <select
                                      value={payForm.paymentMethod}
                                      onChange={e => setPayForm({ ...payForm, paymentMethod: e.target.value as any })}
                                      className="w-full bg-white border border-emerald-300 rounded-lg p-1.5 text-xs font-bold"
                                    >
                                      <option value="تحويل بنكي">تحويل بنكي</option>
                                      <option value="فودافون كاش">فودافون كاش</option>
                                      <option value="كاش نقدياً">كاش نقدياً</option>
                                      <option value="فيزا / بطاقة">فيزا / بطاقة</option>
                                      <option value="شيك بنكي">شيك بنكي</option>
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-bold text-slate-700 mb-1">رقم الحوالة / المرجع</label>
                                    <input
                                      type="text"
                                      value={payForm.referenceNumber}
                                      onChange={e => setPayForm({ ...payForm, referenceNumber: e.target.value })}
                                      placeholder="TRX-..."
                                      className="w-full bg-white border border-emerald-300 rounded-lg p-1.5 text-xs font-mono"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-bold text-slate-700 mb-1">ملاحظة</label>
                                    <input
                                      type="text"
                                      value={payForm.note}
                                      onChange={e => setPayForm({ ...payForm, note: e.target.value })}
                                      className="w-full bg-white border border-emerald-300 rounded-lg p-1.5 text-xs"
                                    />
                                  </div>
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="submit"
                                      className="flex-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                                    >
                                      تأكيد
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setPayingInstallmentId(null)}
                                      className="px-2 py-1.5 bg-white border border-slate-300 text-slate-700 rounded-lg text-xs font-bold cursor-pointer"
                                    >
                                      إلغاء
                                    </button>
                                  </div>
                                </form>
                              </td>
                            </tr>
                          )}

                          {/* Inline Edit Installment Form */}
                          {editingInstId === inst.id && (
                            <tr className="bg-indigo-50/70">
                              <td colSpan={7} className="p-3">
                                <form onSubmit={handleSaveEditInst} className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                                  <div>
                                    <label className="block text-[10px] font-bold text-slate-700 mb-1">قيمة القسط</label>
                                    <input
                                      type="number"
                                      required
                                      min={0}
                                      value={editInstForm.amount}
                                      onChange={e => setEditInstForm({ ...editInstForm, amount: Number(e.target.value) })}
                                      className="w-full bg-white border border-indigo-300 rounded-lg p-1.5 text-xs font-mono font-bold"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-bold text-slate-700 mb-1">تاريخ الاستحقاق</label>
                                    <input
                                      type="date"
                                      value={editInstForm.dueDate}
                                      onChange={e => setEditInstForm({ ...editInstForm, dueDate: e.target.value })}
                                      className="w-full bg-white border border-indigo-300 rounded-lg p-1.5 text-xs font-mono"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-bold text-slate-700 mb-1">تاريخ الدفع الفعلي (إن دُفع)</label>
                                    <input
                                      type="date"
                                      value={editInstForm.paidDate}
                                      onChange={e => setEditInstForm({ ...editInstForm, paidDate: e.target.value })}
                                      className="w-full bg-white border border-indigo-300 rounded-lg p-1.5 text-xs font-mono"
                                    />
                                  </div>
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="submit"
                                      className="flex-1 flex items-center justify-center gap-1 px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                                    >
                                      <Save className="w-3 h-3" />
                                      <span>حفظ</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingInstId(null)}
                                      className="px-2 py-1.5 bg-white border border-slate-300 text-slate-700 rounded-lg text-xs font-bold cursor-pointer"
                                    >
                                      إلغاء
                                    </button>
                                  </div>
                                </form>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Payments History Table */}
          <div>
            <h4 className="font-black text-slate-900 mb-2">
              سجل الدفعات والتحصيلات المعتمدة ({(contract.payments || []).length})
            </h4>
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] text-right text-xs">
                  <thead className="bg-slate-50 font-bold text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">تاريخ الدفع</th>
                      <th className="py-2.5 px-3">المبلغ</th>
                      <th className="py-2.5 px-3">طريقة الدفع</th>
                      <th className="py-2.5 px-3">رقم الحوالة</th>
                      <th className="py-2.5 px-3">المستلم</th>
                      <th className="py-2.5 px-3">ملاحظات</th>
                      <th className="py-2.5 px-3 text-center">حذف</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                    {(contract.payments || []).length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-4 text-center text-slate-400">
                          لا توجد دفعات مسجلة حتى الآن
                        </td>
                      </tr>
                    ) : (
                      (contract.payments || []).map((p, idx) => (
                        <tr key={p.id || idx}>
                          <td className="py-2 px-3 font-mono font-bold text-slate-900">{p.paymentDate}</td>
                          <td className="py-2 px-3 font-mono font-black text-emerald-600">
                            +{p.amount.toLocaleString()} {p.currency}
                          </td>
                          <td className="py-2 px-3">{p.paymentMethod}</td>
                          <td className="py-2 px-3 font-mono">{p.referenceNumber || '-'}</td>
                          <td className="py-2 px-3">{p.receivedBy || 'المدير'}</td>
                          <td className="py-2 px-3 text-slate-500">{p.note || '-'}</td>
                          <td className="py-2 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => onDeletePayment(contract.id, p.id)}
                              className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                              title="حذف الدفعة وإعادة حساب الأقساط"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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
        </div>

        {/* Footer */}
        <div className="p-3.5 border-t border-slate-100 bg-slate-50 flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={() => {
              const records = (contract.payments || []).map(p => ({
                date: p.paymentDate,
                documentType: p.installmentNumber ? `سداد قسط ${p.installmentNumber}` : 'سند تحصيل',
                documentNumber: p.referenceNumber || p.id,
                description: p.note || `تحصيل دفعة - ${contract.clientName}`,
                debit: 0,
                credit: p.amount,
                balance: contract.remainingBalance,
                paymentMethod: p.paymentMethod,
                referenceNumber: p.referenceNumber
              }));
              exportClientStatementToExcel(
                contract.clientName,
                contract.companyName,
                records,
                contract.remainingBalance,
                contract.currency,
                brandName
              );
            }}
            className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>تصدير كشف الحساب إكسيل</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-xl text-xs font-bold transition-all cursor-pointer"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
};
