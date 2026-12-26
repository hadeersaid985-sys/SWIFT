import React, { useEffect, useState, useCallback } from 'react';
import {
  CheckCircle2,
  Clock,
  Calendar,
  RefreshCw,
  ShieldCheck,
  ExternalLink,
  Briefcase,
  UserCheck,
  Sparkles,
  AlertCircle,
  Layers,
  CalendarDays,
  MessageSquare,
  Send
} from 'lucide-react';
import { PublicClientPortalPayload } from '../../utils/crmPowerFeatures';
import { SwiftMyndLogo } from '../common/SwiftMyndLogo';
import { apiUrl } from '../../utils/apiConfig';

interface PublicClientPortalViewProps {
  token: string;
}

export const PublicClientPortalView: React.FC<PublicClientPortalViewProps> = ({ token }) => {
  const [data, setData] = useState<PublicClientPortalPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'completed'>('all');
  const [calendarFilter, setCalendarFilter] = useState<'all' | 'awaiting_approval' | 'approved' | 'revision_requested'>('all');
  const [revisionItemId, setRevisionItemId] = useState<string | null>(null);
  const [revisionNote, setRevisionNote] = useState('');
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [portalToast, setPortalToast] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const handleContentRespond = async (itemId: string, decision: 'approved' | 'revision_requested', noteText?: string) => {
    setSubmittingId(itemId);
    setPortalToast(null);
    try {
      const res = await fetch(
        apiUrl(`/api/public/client-portal/${encodeURIComponent(token)}/content/${encodeURIComponent(itemId)}/respond`),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ decision, note: noteText || '' })
        }
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) {
        setPortalToast({ type: 'err', msg: body.error || 'تعذر حفظ ردك حالياً، حاول مرة أخرى.' });
        return;
      }
      setData(prev => {
        if (!prev) return prev;
        return {
          ...prev,
          contentCalendar: (prev.contentCalendar || []).map(item =>
            item.id === itemId ? { ...item, ...body.item } : item
          )
        };
      });
      setRevisionItemId(null);
      setRevisionNote('');
      setPortalToast({
        type: 'ok',
        msg: decision === 'approved' ? 'تم تسجيل موافقتك بنجاح ✅' : 'تم إرسال ملاحظة التعديل لفريق العمل بنجاح ✏️'
      });
      setTimeout(() => setPortalToast(null), 4000);
    } catch {
      setPortalToast({ type: 'err', msg: 'تعذر الاتصال بالخادم، يرجى المحاولة بعد قليل.' });
    } finally {
      setSubmittingId(null);
    }
  };

  const fetchPortal = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(apiUrl(`/api/public/client-portal/${encodeURIComponent(token)}`), {
        cache: 'no-store'
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setErrorMsg(body.error || 'رابط المتابعة غير متاح حالياً أو تم إيقافه من قبل الشركة.');
        setData(null);
      } else {
        const payload: PublicClientPortalPayload = await res.json();
        setData(payload);
      }
    } catch {
      setErrorMsg('تعذر الاتصال بالخادم لتحميل حالة المشروع، يرجى المحاولة بعد قليل.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchPortal();
  }, [fetchPortal]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6" dir="rtl">
        <div className="bg-white rounded-3xl border border-slate-200 p-8 max-w-md w-full text-center shadow-sm space-y-3">
          <RefreshCw className="w-8 h-8 text-indigo-600 animate-spin mx-auto" />
          <h1 className="text-base font-black text-slate-900">جاري تحميل بوابة متابعة العمل...</h1>
          <p className="text-xs text-slate-500">يتم جلب أحدث نسبة إنجاز ومواعيد التسليم مباشرة من فريق العمل</p>
        </div>
      </div>
    );
  }

  if (errorMsg || !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6" dir="rtl">
        <div className="bg-white rounded-3xl border border-slate-200 p-8 max-w-md w-full text-center shadow-sm space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6 text-rose-600" />
          </div>
          <h1 className="text-lg font-black text-slate-900">بوابة المتابعة غير متاحة</h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            {errorMsg || 'تأكد من صحة رابط المتابعة المرسل إليك من مدير حسابك.'}
          </p>
          <button
            type="button"
            onClick={fetchPortal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>إعادة المحاولة</span>
          </button>
        </div>
      </div>
    );
  }

  const filteredDeliverables = data.deliverables.filter(d => {
    if (statusFilter === 'completed') return d.status === 'completed';
    if (statusFilter === 'active') return d.status !== 'completed';
    return true;
  });

  return (
    <div className="min-h-screen bg-[#f5f7fb] text-slate-900 flex flex-col" dir="rtl" data-testid="public-client-portal">
      {/* Top Brand Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {data.brand.logoType === 'custom_image' && data.brand.customLogoUrl ? (
              <img src={data.brand.customLogoUrl} alt={data.brand.brandName} className="h-9 object-contain" />
            ) : (
              <SwiftMyndLogo variant="icon" size="sm" />
            )}
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-black text-slate-900 truncate">{data.brand.brandName}</div>
              <div className="text-[11px] text-slate-500 truncate">بوابة متابعة حالة العمل للعملاء</div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-bold px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>بوابة خاصة بالعميل</span>
            </span>
            <button
              type="button"
              onClick={fetchPortal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>تحديث</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto w-full px-4 sm:px-6 py-6 sm:py-8 space-y-6 flex-1">
        {/* Hero Overview Card */}
        <section className="bg-gradient-to-l from-slate-900 via-indigo-950 to-slate-900 text-white rounded-3xl p-6 sm:p-8 shadow-lg">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-3 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-black px-3 py-1 rounded-full bg-white/15 text-indigo-100">
                  تقرير شهر {data.stats.currentMonthLabel}
                </span>
                {data.client.onboardingStage && (
                  <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/30">
                    {data.client.onboardingStage}
                  </span>
                )}
              </div>

              <div>
                <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
                  {data.client.company || data.client.clientName}
                </h1>
                <p className="text-sm text-indigo-200 mt-1 font-semibold flex flex-wrap items-center gap-2">
                  <span>مرحباً أ/ {data.client.clientName}</span>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1">
                    <Briefcase className="w-3.5 h-3.5" />
                    {data.client.serviceName}
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300 pt-1">
                {data.client.accountManagerName && (
                  <span className="inline-flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 text-indigo-300" />
                    <span>مدير الحساب: <strong className="text-white">{data.client.accountManagerName}</strong></span>
                  </span>
                )}
                {data.stats.nextDeliveryDate && (
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-amber-300" />
                    <span>أقرب موعد تسليم: <strong className="text-white font-mono">{data.stats.nextDeliveryDate}</strong></span>
                  </span>
                )}
                {data.client.websiteUrl && (
                  <a
                    href={data.client.websiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 underline font-bold"
                  >
                    <span>الموقع الإلكتروني</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>

            {/* Completion Progress Highlight */}
            <div className="bg-white/10 border border-white/15 rounded-2xl p-5 min-w-[230px] shrink-0 space-y-3">
              <div className="flex items-center justify-between text-xs text-indigo-200 font-bold">
                <span>نسبة إنجاز أعمال الشهر</span>
                <Sparkles className="w-4 h-4 text-amber-300" />
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-4xl font-black font-mono text-white" data-testid="portal-completion-percent">
                  {data.stats.completionPercent}%
                </span>
                <span className="text-xs text-slate-200 font-bold">
                  {data.stats.completedDeliverables} من {data.stats.totalDeliverables} مكتمل
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-l from-emerald-400 to-cyan-400 transition-all duration-500"
                  style={{ width: `${data.stats.completionPercent}%` }}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Summary KPI Strip */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500 font-bold">إجمالي المخرجات والمهام</div>
              <div className="text-2xl font-black text-slate-900 mt-1 font-mono">{data.stats.totalDeliverables}</div>
            </div>
            <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Layers className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500 font-bold">تم تسليمها وإنجازها</div>
              <div className="text-2xl font-black text-emerald-600 mt-1 font-mono">{data.stats.completedDeliverables}</div>
            </div>
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500 font-bold">جاري العمل عليها حالياً</div>
              <div className="text-2xl font-black text-amber-600 mt-1 font-mono">{data.stats.inProgressDeliverables}</div>
            </div>
            <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </div>
          </div>
        </section>

        {/* Deliverables Progress List */}
        <section className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-slate-900">خطة العمل والمخرجات الجارية</h2>
              <p className="text-xs text-slate-500 mt-0.5">متابعة مباشرة لحالة كل مهمة وموعد التسليم المتوقع</p>
            </div>

            <div className="flex items-center gap-1.5">
              {[
                { key: 'all', label: `الكل (${data.deliverables.length})` },
                { key: 'active', label: `قيد العمل (${data.stats.inProgressDeliverables})` },
                { key: 'completed', label: `تم التسليم (${data.stats.completedDeliverables})` }
              ].map(tab => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key as any)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                    statusFilter === tab.key
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {filteredDeliverables.length === 0 ? (
              <div className="p-10 text-center text-slate-500 text-xs font-bold">
                لا توجد مهام ضمن هذا الفلتر حالياً.
              </div>
            ) : (
              filteredDeliverables.map(item => {
                const isDone = item.status === 'completed';
                const isReview = item.status === 'review';
                return (
                  <div key={item.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 mt-0.5 ${
                          isDone
                            ? 'bg-emerald-100 text-emerald-700'
                            : isReview
                            ? 'bg-purple-100 text-purple-700'
                            : 'bg-amber-100 text-amber-700'
                        }`}
                      >
                        {isDone ? <CheckCircle2 className="w-5 h-5" /> : <Clock className="w-5 h-5" />}
                      </div>

                      <div className="min-w-0 space-y-1">
                        <h3 className={`text-sm font-black ${isDone ? 'text-slate-600' : 'text-slate-900'}`}>
                          {item.title}
                        </h3>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                          <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 font-bold">
                            {item.category}
                          </span>
                          {item.deliverableCount && (
                            <span className="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 font-bold">
                              {item.deliverableCount}
                            </span>
                          )}
                          {item.subtasksTotal > 0 && (
                            <span className="font-mono font-bold text-slate-600">
                              خطوات منجزة: {item.subtasksCompleted}/{item.subtasksTotal}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1.5 shrink-0">
                      <span
                        className={`px-3 py-1 rounded-full text-[11px] font-black ${
                          isDone
                            ? 'bg-emerald-100 text-emerald-800'
                            : isReview
                            ? 'bg-purple-100 text-purple-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {item.statusLabel}
                      </span>
                      {item.dueDate && (
                        <span className="text-[11px] font-mono text-slate-500 flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {isDone && item.completedAt ? `تاريخ الإنجاز: ${item.completedAt}` : `التسليم: ${item.dueDate}`}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Content Calendar & One-Click Client Approval */}
        {(data.contentCalendar && data.contentCalendar.length > 0) && (
          <section className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-xs" data-testid="portal-content-calendar">
            <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <CalendarDays className="w-5 h-5 text-indigo-600" />
                  <span>تقويم المحتوى وموافقة الشهر</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  راجع البوستات والمقالات واضغط «موافق» أو اكتب ملاحظة تعديل مباشرة لفريق العمل.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { key: 'all', label: `الكل (${data.contentCalendar.length})` },
                  { key: 'awaiting_approval', label: `بانتظار موافقتك (${data.contentCalendar.filter(c => c.status === 'awaiting_approval').length})` },
                  { key: 'approved', label: `موافق عليه (${data.contentCalendar.filter(c => c.status === 'approved').length})` },
                  { key: 'revision_requested', label: `طلب تعديل (${data.contentCalendar.filter(c => c.status === 'revision_requested').length})` }
                ].map(t => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setCalendarFilter(t.key as any)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                      calendarFilter === t.key ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {portalToast && (
              <div className={`mx-4 sm:mx-5 mt-4 p-3 rounded-2xl text-xs font-black border ${
                portalToast.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}>
                {portalToast.msg}
              </div>
            )}

            <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
              {data.contentCalendar
                .filter(c => calendarFilter === 'all' || c.status === calendarFilter)
                .map(item => {
                  const typeLabel =
                    item.contentType === 'reel' ? 'ريلز / فيديو' :
                    item.contentType === 'article' ? 'مقال SEO' :
                    item.contentType === 'story' ? 'ستوري' :
                    item.contentType === 'ad' ? 'إعلان' :
                    item.contentType === 'design' ? 'تصميم' : 'بوست';
                  const isApproved = item.status === 'approved';
                  const isRevReq = item.status === 'revision_requested';
                  const isPublished = item.status === 'published';
                  const isEditingThis = revisionItemId === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`rounded-2xl border p-4 space-y-3 ${
                        isApproved ? 'border-emerald-200 bg-emerald-50/20' :
                        isRevReq ? 'border-rose-200 bg-rose-50/20' :
                        'border-slate-200 bg-slate-50/40'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-bold text-slate-600">
                            {item.publishDate}{item.publishTime ? ` • ${item.publishTime}` : ''}
                          </span>
                          <span className="px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-slate-700 font-bold">
                            {item.format === 'carousel' ? 'كاروسيل' : typeLabel} • {item.platform}
                          </span>
                        </div>
                        <span className={`px-2.5 py-0.5 rounded-full font-black ${
                          isApproved ? 'bg-emerald-100 text-emerald-800' :
                          isRevReq ? 'bg-rose-100 text-rose-800' :
                          isPublished ? 'bg-indigo-100 text-indigo-800' :
                          'bg-amber-100 text-amber-800'
                        }`}>
                          {isApproved ? 'تمت الموافقة ✓' : isRevReq ? 'تم إرسال طلب تعديل' : isPublished ? 'تم النشر' : 'بانتظار موافقتك'}
                        </span>
                      </div>

                      {item.mediaUrl && /\.(png|jpe?g|webp|gif)(\?.*)?$/i.test(item.mediaUrl) && (
                        <img
                          src={item.mediaUrl}
                          alt={item.title}
                          className="w-full h-48 object-cover rounded-xl border border-slate-200 bg-slate-100"
                        />
                      )}

                      <div>
                        <h3 className="text-sm font-black text-slate-900">{item.title}</h3>
                        {item.captionOrBrief && (
                          <p className="text-xs text-slate-600 mt-1.5 leading-relaxed whitespace-pre-line">
                            {item.captionOrBrief}
                          </p>
                        )}
                        {item.hashtags && (
                          <p className="text-[11px] text-indigo-600 font-semibold mt-1.5" dir="auto">
                            {item.hashtags}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        {item.mediaUrl && (
                          <a
                            href={item.mediaUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 hover:underline"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>معاينة التصميم أو الملف</span>
                          </a>
                        )}
                        {item.publishedUrl && (
                          <a
                            href={item.publishedUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:underline"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>رابط البوست المنشور</span>
                          </a>
                        )}
                      </div>

                      {item.clientNote && (
                        <div className="p-2.5 rounded-xl bg-white border border-slate-200 text-xs text-slate-700">
                          <strong className="text-slate-900">ملاحظتك المرسلة: </strong>
                          <span>{item.clientNote}</span>
                        </div>
                      )}

                      {!isPublished && (
                        <div className="pt-2 border-t border-slate-200/80 space-y-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={submittingId === item.id || isApproved}
                              onClick={() => handleContentRespond(item.id, 'approved')}
                              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black cursor-pointer transition-colors ${
                                isApproved
                                  ? 'bg-emerald-100 text-emerald-800 cursor-default'
                                  : 'bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-60'
                              }`}
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              <span>{isApproved ? 'تمت الموافقة' : 'موافق ✓'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setRevisionItemId(isEditingThis ? null : item.id);
                                setRevisionNote(item.clientNote || '');
                              }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 text-xs font-black cursor-pointer"
                            >
                              <MessageSquare className="w-4 h-4" />
                              <span>طلب تعديل</span>
                            </button>
                          </div>

                          {isEditingThis && (
                            <div className="space-y-2">
                              <textarea
                                rows={2}
                                value={revisionNote}
                                onChange={e => setRevisionNote(e.target.value)}
                                placeholder="اكتب التعديل المطلوب باختصار..."
                                className="w-full px-3 py-2 rounded-xl border border-rose-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-rose-200"
                              />
                              <button
                                type="button"
                                disabled={submittingId === item.id || !revisionNote.trim()}
                                onClick={() => handleContentRespond(item.id, 'revision_requested', revisionNote.trim())}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-black cursor-pointer"
                              >
                                <Send className="w-3.5 h-3.5" />
                                <span>إرسال ملاحظة التعديل</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          </section>
        )}
      </main>

      <footer className="py-5 text-center text-[11px] text-slate-400 border-t border-slate-200 bg-white">
        تُحدّث هذه البوابة تلقائياً من فريق {data.brand.brandName} • آخر تحديث:{' '}
        <span className="font-mono">{new Date(data.generatedAt).toLocaleTimeString('ar-EG')}</span>
      </footer>
    </div>
  );
};
