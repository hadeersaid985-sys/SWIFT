import React from 'react';
import { X, Printer, MessageCircle, CheckCircle2, Receipt, ShieldCheck, Calendar, CreditCard } from 'lucide-react';
import { SwiftMyndLogo } from '../common/SwiftMyndLogo';
import { buildPaymentReceiptWhatsAppUrl, type PaymentReceiptData } from '../../utils/swiftSmartFeatures';

interface PaymentReceiptModalProps {
  receipt: PaymentReceiptData | null;
  brandName: string;
  onClose: () => void;
}

export const PaymentReceiptModal: React.FC<PaymentReceiptModalProps> = ({
  receipt,
  brandName,
  onClose
}) => {
  if (!receipt) return null;

  const waUrl = buildPaymentReceiptWhatsAppUrl(receipt, brandName);
  const progressPct =
    receipt.contractTotalValue > 0
      ? Math.min(100, Math.round((receipt.totalPaidToDate / receipt.contractTotalValue) * 100))
      : 100;

  return (
    <div
      className="fixed inset-0 z-[140] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto print:bg-white print:p-0"
      dir="rtl"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-auto print:shadow-none print:border-0 print:rounded-none"
        onClick={e => e.stopPropagation()}
      >
        {/* Top Action Bar (hidden on print) */}
        <div className="bg-slate-900 text-white p-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <div className="flex items-center gap-2">
            <Receipt className="w-5 h-5 text-emerald-400" />
            <h3 className="text-sm font-black">إيصال استلام رسمي</h3>
            <span className="text-[11px] font-mono bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-lg font-bold">
              {receipt.receiptNumber}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>إرسال واتساب للعميل</span>
            </a>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black cursor-pointer transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>طباعة / حفظ PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق الإيصال"
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Receipt Content */}
        <div className="p-6 sm:p-8 space-y-6 bg-white text-slate-900">
          {/* Header with Swift Logo */}
          <div className="flex items-start justify-between gap-4 pb-5 border-b border-slate-200">
            <div>
              <SwiftMyndLogo variant="full" size="md" />
              <p className="text-xs text-slate-500 mt-2 font-bold">
                إيصال استلام دفعة مالية رسمي — {brandName}
              </p>
            </div>
            <div className="text-left space-y-1">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-black">
                <CheckCircle2 className="w-3.5 h-3.5" />
                تم الاستلام
              </div>
              <div className="text-xs font-mono font-bold text-slate-800 mt-1">
                #{receipt.receiptNumber}
              </div>
              <div className="text-[11px] text-slate-500 font-mono flex items-center justify-end gap-1">
                <Calendar className="w-3 h-3" />
                {receipt.paymentDate}
              </div>
            </div>
          </div>

          {/* Client & Payment Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 rounded-2xl p-4 border border-slate-100 text-xs">
            <div className="space-y-1">
              <span className="text-[10px] font-bold text-slate-400 block">استلمنا من السيد / الشركة:</span>
              <div className="text-sm font-black text-slate-900">{receipt.clientName}</div>
              {receipt.companyName && receipt.companyName !== receipt.clientName && (
                <div className="font-bold text-slate-600">{receipt.companyName}</div>
              )}
              <div className="text-slate-500 font-semibold pt-1">
                الخدمة: <strong className="text-slate-800">{receipt.serviceTitle}</strong>
              </div>
            </div>

            <div className="space-y-1 sm:text-left">
              <span className="text-[10px] font-bold text-slate-400 block">تفاصيل السداد:</span>
              <div className="font-bold text-slate-800 flex items-center sm:justify-end gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-indigo-600" />
                <span>{receipt.paymentMethod}</span>
              </div>
              <div className="text-slate-500 font-semibold">
                المستلم: <strong className="text-slate-800">{receipt.receivedBy}</strong>
              </div>
              {receipt.note && <div className="text-slate-500 pt-0.5">{receipt.note}</div>}
            </div>
          </div>

          {/* Highlighted Financial Summary: Paid Today, Total Paid, Remaining */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-emerald-600 text-white rounded-2xl p-4 text-center shadow-xs">
              <div className="text-[11px] font-bold text-emerald-100">المدفوع اليوم</div>
              <div className="text-2xl font-black font-mono mt-1">
                {receipt.paidToday.toLocaleString()} {receipt.currency}
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-center">
              <div className="text-[11px] font-bold text-slate-500">إجمالي المدفوع حتى الآن</div>
              <div className="text-xl font-black font-mono text-slate-900 mt-1">
                {receipt.totalPaidToDate.toLocaleString()} {receipt.currency}
              </div>
              <div className="text-[10px] text-slate-400 font-bold mt-0.5">
                من أصل {receipt.contractTotalValue.toLocaleString()} {receipt.currency}
              </div>
            </div>

            <div
              className={`rounded-2xl p-4 text-center border ${
                receipt.remainingBalance > 0
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <div className="text-[11px] font-bold opacity-80">المتبقي على العقد</div>
              <div className="text-xl font-black font-mono mt-1">
                {receipt.remainingBalance.toLocaleString()} {receipt.currency}
              </div>
              <div className="text-[10px] font-bold mt-0.5">
                {receipt.remainingBalance === 0 ? 'خالص بالكامل' : 'رصيد مستحق'}
              </div>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-bold text-slate-600">
              <span>نسبة السداد من قيمة العقد</span>
              <span className="font-mono text-slate-900">{progressPct}%</span>
            </div>
            <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-500 rounded-full transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Footer Verification */}
          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <div className="flex items-center gap-1.5 font-bold text-slate-600">
              <ShieldCheck className="w-4 h-4 text-indigo-600" />
              <span>مستند صادر إلكترونياً من منظومة {brandName}</span>
            </div>
            <span className="font-mono">التاريخ: {receipt.paymentDate}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
