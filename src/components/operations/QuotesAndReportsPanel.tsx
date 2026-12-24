import React, { useMemo, useState } from 'react';
import {
  FileText,
  Printer,
  Plus,
  Trash2,
  ArrowLeftRight,
  MessageCircle,
  CheckCircle2,
  BarChart3
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { useOperations } from '../../context/OperationsContext';
import {
  buildWhatsAppUrl,
  computeMonthlyClientReport,
  computeQuoteTotals
} from '../../utils/operationsSuiteLogic';
import type { ClientQuote, ClientRenewal, QuoteLineItem } from '../../types/crm';

function printHtmlDocument(title: string, bodyHtml: string) {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(`<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>${title}</title>
<style>
  body { font-family: 'Segoe UI', Tahoma, Arial, sans-serif; color: #0f172a; padding: 32px; line-height: 1.6; }
  h1, h2, h3 { margin: 0 0 8px 0; }
  .header { display: flex; justify-content: space-between; border-bottom: 2px solid #0284c7; padding-bottom: 16px; margin-bottom: 24px; }
  table { width: 100%; border-collapse: collapse; margin: 16px 0; }
  th, td { border: 1px solid #cbd5e1; padding: 10px; text-align: right; font-size: 13px; }
  th { background: #f1f5f9; font-weight: 700; }
  .summary { margin-top: 20px; background: #f8fafc; padding: 16px; border: 1px solid #e2e8f0; border-radius: 8px; }
  .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; background: #e0f2fe; color: #0369a1; font-size: 12px; font-weight: 700; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 16px 0; }
  .card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; text-align: center; }
  .card .num { font-size: 22px; font-weight: 900; color: #0284c7; }
</style>
</head>
<body>${bodyHtml}</body>
</html>`);
  doc.close();
  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      document.body.removeChild(iframe);
    }, 1000);
  }, 200);
}

export const QuotesAndReportsPanel: React.FC<{ subView: 'quotes' | 'reports' }> = ({ subView }) => {
  const { brandConfig, clientRenewals, tasks } = useCRM();
  const { clientQuotes, createQuote, deleteQuote, convertQuoteToContract } = useOperations();

  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const flash = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 6000);
  };

  // Quote builder form state
  const [clientName, setClientName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [phone, setPhone] = useState('');
  const [serviceName, setServiceName] = useState('إدارة سوشيال ميديا وحملات إعلانية');
  const [planCycle, setPlanCycle] = useState<ClientRenewal['planCycle']>('شهري');
  const [installmentCount, setInstallmentCount] = useState(1);
  const [currency, setCurrency] = useState('ج.م');
  const [discountAmount, setDiscountAmount] = useState(0);
  const [validUntil, setValidUntil] = useState(() => {
    const dt = new Date();
    dt.setDate(dt.getDate() + 14);
    return dt.toISOString().slice(0, 10);
  });
  const [paymentTerms, setPaymentTerms] = useState('50% مقدم عند التعاقد والباقي عند التسليم أو حسب جدول الأقساط.');
  const [items, setItems] = useState<QuoteLineItem[]>([
    { id: 'qi-1', title: 'تصميم وإدارة محتوى شهري', quantity: 1, unitPrice: 5000 }
  ]);

  const quoteTotals = useMemo(() => computeQuoteTotals(items, discountAmount), [items, discountAmount]);

  const handleAddItem = () => {
    setItems(prev => [...prev, { id: `qi-${Date.now()}`, title: '', quantity: 1, unitPrice: 0 }]);
  };

  const handleUpdateItem = (id: string, patch: Partial<QuoteLineItem>) => {
    setItems(prev => prev.map(it => (it.id === id ? { ...it, ...patch } : it)));
  };

  const handleRemoveItem = (id: string) => {
    setItems(prev => (prev.length > 1 ? prev.filter(it => it.id !== id) : prev));
  };

  const handleSaveQuote = (e: React.FormEvent) => {
    e.preventDefault();
    const validItems = items.filter(it => it.title.trim() && it.unitPrice > 0);
    if (!clientName.trim() || validItems.length === 0) {
      flash('error', 'أدخل اسم العميل وبنداً واحداً على الأقل بسعر صحيح.');
      return;
    }
    const created = createQuote({
      clientName,
      companyName: companyName || clientName,
      phone,
      whatsappNumber: phone,
      serviceName,
      planCycle,
      installmentCount,
      currency,
      items: validItems,
      discountAmount,
      validUntil,
      paymentTerms
    });
    setClientName('');
    setCompanyName('');
    setPhone('');
    setDiscountAmount(0);
    setItems([{ id: `qi-${Date.now()}`, title: 'تصميم وإدارة محتوى شهري', quantity: 1, unitPrice: 5000 }]);
    flash('success', `تم إنشاء عرض السعر ${created.quoteNumber} بنجاح.`);
  };

  const handlePrintQuote = (q: ClientQuote) => {
    const rowsHtml = q.items
      .map(
        (it, i) => `<tr>
          <td>${i + 1}</td>
          <td><strong>${it.title}</strong></td>
          <td>${it.quantity}</td>
          <td>${it.unitPrice.toLocaleString()} ${q.currency}</td>
          <td>${(it.quantity * it.unitPrice).toLocaleString()} ${q.currency}</td>
        </tr>`
      )
      .join('');

    printHtmlDocument(
      `عرض سعر ${q.quoteNumber}`,
      `<div class="header">
        <div>
          <h1>${brandConfig?.brandName || 'SWIFTMYND'}</h1>
          <div>${brandConfig?.brandSubtitle || 'عرض سعر رسمي'}</div>
        </div>
        <div style="text-align:left">
          <div class="badge">${q.quoteNumber}</div>
          <div>التاريخ: ${q.createdAt.slice(0, 10)}</div>
          <div>صالح حتى: ${q.validUntil}</div>
        </div>
      </div>
      <h3>مقدم إلى: ${q.clientName} ${q.companyName && q.companyName !== q.clientName ? `— ${q.companyName}` : ''}</h3>
      <div>الخدمة الرئيسية: <strong>${q.serviceName}</strong> (${q.planCycle})</div>
      <table>
        <thead><tr><th>#</th><th>البند</th><th>الكمية</th><th>سعر الوحدة</th><th>الإجمالي</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <div class="summary">
        <div>الإجمالي قبل الخصم: <strong>${q.subtotal.toLocaleString()} ${q.currency}</strong></div>
        <div>الخصم: <strong>${q.discountAmount.toLocaleString()} ${q.currency}</strong></div>
        <div style="font-size:18px;margin-top:8px;">الإجمالي النهائي: <strong>${q.totalAmount.toLocaleString()} ${q.currency}</strong></div>
        <div style="margin-top:10px;">شروط الدفع: ${q.paymentTerms}</div>
        <div>عدد الأقساط المقترح: ${q.installmentCount}</div>
      </div>`
    );
  };

  // Monthly Client Report state
  const [selectedClientId, setSelectedClientId] = useState(clientRenewals[0]?.id || '');
  const [reportMonth, setReportMonth] = useState(new Date().toISOString().slice(0, 7));

  const selectedClient = clientRenewals.find(c => c.id === selectedClientId) || clientRenewals[0];
  const reportData = useMemo(() => {
    if (!selectedClient) return null;
    return computeMonthlyClientReport(tasks, selectedClient, reportMonth);
  }, [tasks, selectedClient, reportMonth]);

  const handlePrintClientReport = () => {
    if (!selectedClient || !reportData) return;
    const deliverablesHtml =
      reportData.deliverables.length > 0
        ? `<ul>${reportData.deliverables.map(d => `<li>${d}</li>`).join('')}</ul>`
        : '<p>لا توجد مهام مكتملة مسجلة لهذا الشهر.</p>';
    printHtmlDocument(
      `تقرير إنجاز ${selectedClient.clientName} - ${reportMonth}`,
      `<div class="header">
        <div>
          <h1>${brandConfig?.brandName || 'SWIFTMYND'}</h1>
          <div>تقرير الإنجاز الشهري للعميل</div>
        </div>
        <div style="text-align:left">
          <div class="badge">${reportMonth}</div>
          <div>${selectedClient.serviceName}</div>
        </div>
      </div>
      <h2>العميل: ${selectedClient.clientName}</h2>
      <div class="grid">
        <div class="card"><div class="num">${reportData.completedTasks} / ${reportData.totalTasks}</div><div>المهام المكتملة</div></div>
        <div class="card"><div class="num">${reportData.completionRate}%</div><div>نسبة الإنجاز</div></div>
        <div class="card"><div class="num">${reportData.totalHours}</div><div>ساعة عمل منفذة</div></div>
      </div>
      <h3>أبرز التسليمات المكتملة</h3>
      ${deliverablesHtml}
      <div class="summary">نشكركم على ثقتكم المستمرة ونتطلع لتحقيق نتائج أقوى معكم في الشهر القادم.</div>`
    );
  };

  if (subView === 'quotes') {
    return (
      <div className="space-y-5">
        {notice && (
          <div
            className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
              notice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice.text}</span>
          </div>
        )}

        <form onSubmit={handleSaveQuote} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-2xs">
          <div className="flex items-center gap-2 font-extrabold text-slate-900 text-sm">
            <FileText className="w-4 h-4 text-blue-600" />
            <span>منشئ عروض الأسعار الرسمي (PDF + تحويل تلقائي لعقد وأقساط ومهام)</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              required
              placeholder="اسم العميل *"
              value={clientName}
              onChange={e => setClientName(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
            />
            <input
              placeholder="اسم الشركة"
              value={companyName}
              onChange={e => setCompanyName(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
            />
            <input
              placeholder="رقم الهاتف / واتساب"
              value={phone}
              onChange={e => setPhone(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
            />
            <input
              placeholder="اسم الباقة / الخدمة"
              value={serviceName}
              onChange={e => setServiceName(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
            />
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-bold text-slate-500">بنود عرض السعر</div>
            {items.map(it => (
              <div key={it.id} className="grid grid-cols-12 gap-2 items-center">
                <input
                  placeholder="وصف البند"
                  value={it.title}
                  onChange={e => handleUpdateItem(it.id, { title: e.target.value })}
                  className="col-span-6 rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  type="number"
                  min={1}
                  placeholder="الكمية"
                  value={it.quantity}
                  onChange={e => handleUpdateItem(it.id, { quantity: Number(e.target.value) || 1 })}
                  className="col-span-2 rounded-xl border border-slate-300 px-2 py-2 text-xs"
                />
                <input
                  type="number"
                  min={0}
                  placeholder="السعر"
                  value={it.unitPrice}
                  onChange={e => handleUpdateItem(it.id, { unitPrice: Number(e.target.value) || 0 })}
                  className="col-span-3 rounded-xl border border-slate-300 px-2 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={() => handleRemoveItem(it.id)}
                  className="col-span-1 flex justify-center text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={handleAddItem}
              className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة بند جديد</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <select
              value={planCycle}
              onChange={e => setPlanCycle(e.target.value as ClientRenewal['planCycle'])}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold bg-white"
            >
              <option value="شهري">شهري</option>
              <option value="ربع سنوي">ربع سنوي</option>
              <option value="نصف سنوي">نصف سنوي</option>
              <option value="سنوي">سنوي</option>
            </select>
            <input
              type="number"
              min={1}
              max={12}
              value={installmentCount}
              onChange={e => setInstallmentCount(Number(e.target.value) || 1)}
              placeholder="عدد الأقساط"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
              title="عدد الأقساط"
            />
            <input
              type="number"
              min={0}
              value={discountAmount}
              onChange={e => setDiscountAmount(Number(e.target.value) || 0)}
              placeholder="قيمة الخصم"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
            />
            <select
              value={currency}
              onChange={e => setCurrency(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold bg-white"
            >
              <option value="ج.م">ج.م</option>
              <option value="ر.س">ر.س</option>
              <option value="$">$</option>
            </select>
            <input
              type="date"
              value={validUntil}
              onChange={e => setValidUntil(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
            />
          </div>

          <input
            value={paymentTerms}
            onChange={e => setPaymentTerms(e.target.value)}
            placeholder="شروط الدفع"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div className="text-xs font-bold text-slate-700">
              الإجمالي النهائي:{' '}
              <span className="text-base font-black text-blue-700">
                {quoteTotals.totalAmount.toLocaleString()} {currency}
              </span>
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer"
            >
              حفظ عرض السعر
            </button>
          </div>
        </form>

        {/* Quotes List */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-2xs">
          <h4 className="font-extrabold text-slate-900 text-sm">عروض الأسعار المحفوظة ({clientQuotes.length})</h4>
          {clientQuotes.length === 0 ? (
            <div className="text-center py-8 text-xs font-bold text-slate-400">
              لم تقم بإنشاء أي عرض سعر بعد.
            </div>
          ) : (
            <div className="space-y-3">
              {clientQuotes.map(q => (
                <div
                  key={q.id}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-black text-blue-700">{q.quoteNumber}</span>
                      <span className="font-extrabold text-slate-900">{q.clientName}</span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-800 text-[10px] font-bold">
                        {q.status === 'converted' ? 'تم التحويل لعقد ✓' : q.planCycle}
                      </span>
                    </div>
                    <div className="text-slate-600">
                      {q.serviceName} • الإجمالي: <strong>{q.totalAmount.toLocaleString()} {q.currency}</strong> • {q.installmentCount} قسط
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handlePrintQuote(q)}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>طباعة PDF</span>
                    </button>
                    {q.status !== 'converted' && (
                      <button
                        type="button"
                        onClick={() => {
                          const res = convertQuoteToContract(q.id);
                          flash(res.success ? 'success' : 'error', res.message);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                        <span>تحويل لعقد + أقساط + مهام</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => deleteQuote(q.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 font-extrabold text-slate-900 text-sm">
          <BarChart3 className="w-4 h-4 text-emerald-600" />
          <span>تقرير إنجاز شهري جاهز للعميل (PDF + واتساب)</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedClient?.id || ''}
            onChange={e => setSelectedClientId(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold bg-white"
          >
            {clientRenewals.map(c => (
              <option key={c.id} value={c.id}>
                {c.clientName}
              </option>
            ))}
          </select>
          <input
            type="month"
            value={reportMonth}
            onChange={e => setReportMonth(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold"
          />
        </div>
      </div>

      {!selectedClient || !reportData ? (
        <div className="text-center py-10 text-xs font-bold text-slate-400">
          لا يوجد عملاء متاحون لإنشاء التقرير.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-4 rounded-xl bg-blue-50 border border-blue-200">
              <div className="text-[11px] font-bold text-blue-700">إجمالي المهام</div>
              <div className="text-2xl font-black text-blue-900 mt-1">{reportData.totalTasks}</div>
            </div>
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
              <div className="text-[11px] font-bold text-emerald-700">المكتملة</div>
              <div className="text-2xl font-black text-emerald-900 mt-1">{reportData.completedTasks}</div>
            </div>
            <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200">
              <div className="text-[11px] font-bold text-indigo-700">نسبة الإنجاز</div>
              <div className="text-2xl font-black text-indigo-900 mt-1">{reportData.completionRate}%</div>
            </div>
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200">
              <div className="text-[11px] font-bold text-amber-700">ساعات العمل</div>
              <div className="text-2xl font-black text-amber-900 mt-1">{reportData.totalHours}</div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-extrabold text-slate-800">أبرز التسليمات المكتملة</div>
            {reportData.deliverables.length === 0 ? (
              <div className="text-xs text-slate-500 p-3 rounded-xl bg-slate-50 border border-slate-200">
                لا توجد مهام مكتملة مربوطة بهذا العميل في شهر {reportMonth}.
              </div>
            ) : (
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {reportData.deliverables.map((d, idx) => (
                  <li key={idx} className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-emerald-950 font-semibold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="truncate">{d}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-2">
            <div className="text-xs font-extrabold text-slate-800">نص رسالة واتساب الجاهزة</div>
            <pre className="whitespace-pre-wrap text-xs bg-slate-50 border border-slate-200 rounded-xl p-4 text-slate-700 font-sans">
              {reportData.whatsAppMessage}
            </pre>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handlePrintClientReport}
              className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة / حفظ التقرير PDF</span>
            </button>
            <a
              href={buildWhatsAppUrl(selectedClient.whatsappNumber || selectedClient.phone, reportData.whatsAppMessage)}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              <MessageCircle className="w-4 h-4" />
              <span>إرسال عبر واتساب</span>
            </a>
          </div>
        </>
      )}
    </div>
  );
};
