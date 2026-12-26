import React, { useState, useEffect } from 'react';
import {
  Globe,
  Server,
  FileText,
  Upload,
  AlertTriangle,
  CheckCircle2,
  Download,
  Save,
  Trash2
} from 'lucide-react';
import { daysBetweenIsoDates, getTodayIsoDate } from '../../utils/swiftSmartFeatures';

interface DomainHostingTrackerCardProps {
  domainName?: string;
  domainExpiryDate?: string;
  hostingProvider?: string;
  hostingExpiryDate?: string;
  contractPdfUrl?: string;
  contractPdfName?: string;
  canEdit: boolean;
  onSave: (updates: {
    domainName?: string;
    domainExpiryDate?: string;
    hostingProvider?: string;
    hostingExpiryDate?: string;
    contractPdfUrl?: string;
    contractPdfName?: string;
  }) => void;
}

export const DomainHostingTrackerCard: React.FC<DomainHostingTrackerCardProps> = ({
  domainName: propDomainName,
  domainExpiryDate: propDomainExpiry,
  hostingProvider: propHostingProvider,
  hostingExpiryDate: propHostingExpiry,
  contractPdfUrl: propPdfUrl,
  contractPdfName: propPdfName,
  canEdit,
  onSave
}) => {
  const [domainName, setDomainName] = useState(propDomainName || '');
  const [domainExpiryDate, setDomainExpiryDate] = useState(propDomainExpiry || '');
  const [hostingProvider, setHostingProvider] = useState(propHostingProvider || '');
  const [hostingExpiryDate, setHostingExpiryDate] = useState(propHostingExpiry || '');
  const [contractPdfUrl, setContractPdfUrl] = useState(propPdfUrl || '');
  const [contractPdfName, setContractPdfName] = useState(propPdfName || '');
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setDomainName(propDomainName || '');
    setDomainExpiryDate(propDomainExpiry || '');
    setHostingProvider(propHostingProvider || '');
    setHostingExpiryDate(propHostingExpiry || '');
    setContractPdfUrl(propPdfUrl || '');
    setContractPdfName(propPdfName || '');
  }, [propDomainName, propDomainExpiry, propHostingProvider, propHostingExpiry, propPdfUrl, propPdfName]);

  const today = getTodayIsoDate();
  const domainDays = domainExpiryDate ? daysBetweenIsoDates(today, domainExpiryDate) : null;
  const hostingDays = hostingExpiryDate ? daysBetweenIsoDates(today, hostingExpiryDate) : null;

  const renderExpiryBadge = (days: number | null) => {
    if (days === null || Number.isNaN(days) || days === 999) return null;
    if (days < 0) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-100 text-rose-800 text-[10px] font-black">
          <AlertTriangle className="w-3 h-3" />
          منتهي منذ {Math.abs(days)} يوم
        </span>
      );
    }
    if (days <= 15) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900 text-[10px] font-black">
          <AlertTriangle className="w-3 h-3" />
          ينتهي خلال {days} يوم
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 text-[10px] font-black">
        <CheckCircle2 className="w-3 h-3" />
        ساري ({days} يوم)
      </span>
    );
  };

  const handlePdfUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      setContractPdfUrl(result);
      setContractPdfName(file.name);
      onSave({
        domainName: domainName.trim() || undefined,
        domainExpiryDate: domainExpiryDate || undefined,
        hostingProvider: hostingProvider.trim() || undefined,
        hostingExpiryDate: hostingExpiryDate || undefined,
        contractPdfUrl: result || undefined,
        contractPdfName: file.name
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    };
    reader.readAsDataURL(file);
  };

  const handleSave = () => {
    onSave({
      domainName: domainName.trim() || undefined,
      domainExpiryDate: domainExpiryDate || undefined,
      hostingProvider: hostingProvider.trim() || undefined,
      hostingExpiryDate: hostingExpiryDate || undefined,
      contractPdfUrl: contractPdfUrl.trim() || undefined,
      contractPdfName: contractPdfName.trim() || undefined
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 3000);
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
            <Server className="w-4 h-4 text-indigo-600" />
            <span>أرشيف العقد وتنبيهات تجديد الدومين والاستضافة (قبل 15 يوم)</span>
          </h4>
          <p className="text-[11px] text-slate-500 mt-0.5">
            حفظ تواريخ انتهاء الدومين والسيرفر ونسخة العقد PDF لتجنب أي توقف مفاجئ لموقع العميل.
          </p>
        </div>
        {savedNotice && (
          <span className="px-2.5 py-1 rounded-xl bg-emerald-100 text-emerald-800 text-[11px] font-black">
            تم الحفظ بنجاح
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        {/* Domain */}
        <div className="bg-slate-50 rounded-xl p-3 border border-slate-100 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-black text-slate-800 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-blue-600" />
              الدومين (Domain)
            </span>
            {renderExpiryBadge(domainDays)}
          </div>
          <input
            type="text"
            disabled={!canEdit}
            value={domainName}
            onChange={e => setDomainName(e.target.value)}
            placeholder="مثال: example.com"
            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-mono text-xs disabled:opacity-70"
          />
          <label className="block space-y-1">
            <span className="text-[10px] font-bold text-slate-500">تاريخ انتهاء الدومين</span>
            <input
              type="date"
              disabled={!canEdit}
              value={domainExpiryDate}
              onChange={e => setDomainExpiryDate(e.target.value)}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-mono text-xs disabled:opacity-70"
            />
          </label>
        </div>

        {/* Hosting */}
        <div className="bg-slate-50 rounded-xl p-3 border border-slate-100 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-black text-slate-800 flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5 text-indigo-600" />
              الاستضافة / السيرفر (Hosting)
            </span>
            {renderExpiryBadge(hostingDays)}
          </div>
          <input
            type="text"
            disabled={!canEdit}
            value={hostingProvider}
            onChange={e => setHostingProvider(e.target.value)}
            placeholder="مثال: Hostinger Cloud / AWS"
            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold disabled:opacity-70"
          />
          <label className="block space-y-1">
            <span className="text-[10px] font-bold text-slate-500">تاريخ انتهاء الاستضافة</span>
            <input
              type="date"
              disabled={!canEdit}
              value={hostingExpiryDate}
              onChange={e => setHostingExpiryDate(e.target.value)}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-mono text-xs disabled:opacity-70"
            />
          </label>
        </div>
      </div>

      {/* Contract PDF Archive */}
      <div className="bg-indigo-50/50 rounded-xl p-3 border border-indigo-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="font-black text-slate-900 truncate">
              {contractPdfName || (contractPdfUrl ? 'نسخة العقد المرفوعة (PDF)' : 'لم يتم رفع نسخة العقد PDF بعد')}
            </div>
            <div className="text-[10px] text-slate-500 font-semibold">
              يدعم رفع ملف PDF مباشر (حتى 3 ميجا) أو لصق رابط خارجي
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {contractPdfUrl && (
            <a
              href={contractPdfUrl}
              download={contractPdfName || 'contract.pdf'}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-indigo-200 text-indigo-700 font-black hover:bg-indigo-50"
            >
              <Download className="w-3.5 h-3.5" />
              عرض / تحميل
            </a>
          )}
          {canEdit && (
            <>
              <label className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                رفع عقد PDF
                <input type="file" accept="application/pdf,.pdf" className="hidden" onChange={handlePdfUpload} />
              </label>
              {contractPdfUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setContractPdfUrl('');
                    setContractPdfName('');
                  }}
                  aria-label="إزالة ملف العقد"
                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {canEdit && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            حفظ بيانات الدومين والاستضافة والعقد
          </button>
        </div>
      )}
    </div>
  );
};
