import React, { useState, useEffect } from 'react';
import { X, Save, Trash2, Link2, BarChart3, Clock } from 'lucide-react';
import type {
  ClientContentCalendarItem,
  ClientRenewal,
  ContentCalendarItemType,
  SocialPostFormat,
  SocialPostStage,
  Task,
  TeamMember
} from '../../types/crm';
import { SOCIAL_WORKFLOW_STAGES, resolveEffectiveWorkflowStage, resolveEffectivePostFormat } from '../../utils/socialMediaLogic';

interface SocialPostModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (item: Partial<ClientContentCalendarItem>) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
  initialPost?: Partial<ClientContentCalendarItem> | null;
  clients: ClientRenewal[];
  team: TeamMember[];
  tasks: Task[];
  defaultClientId?: string;
  defaultMonth: string;
}

export const SocialPostModal: React.FC<SocialPostModalProps> = ({
  isOpen,
  onClose,
  onSave,
  onDelete,
  initialPost,
  clients,
  team,
  tasks,
  defaultClientId,
  defaultMonth
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    id: '',
    clientId: '',
    title: '',
    platform: 'Instagram',
    contentType: 'post' as ContentCalendarItemType,
    format: 'image' as SocialPostFormat,
    workflowStage: 'idea' as SocialPostStage,
    publishDate: todayIso,
    publishTime: '18:00',
    dueDate: '',
    captionOrBrief: '',
    hashtags: '',
    mediaUrl: '',
    carouselText: '',
    publishedUrl: '',
    writerId: '',
    designerId: '',
    linkedTaskIds: [] as string[],
    manualMinutes: 0,
    reach: 0,
    likes: 0,
    comments: 0,
    shares: 0,
    saves: 0
  });

  useEffect(() => {
    if (!isOpen) return;
    const p = initialPost || {};
    const cid = p.clientId || (defaultClientId && defaultClientId !== 'all' ? defaultClientId : '') || clients[0]?.id || '';
    const pubDate = p.publishDate || (defaultMonth ? `${defaultMonth}-01` : todayIso);
    setForm({
      id: p.id || '',
      clientId: cid,
      title: p.title || '',
      platform: p.platform || 'Instagram',
      contentType: p.contentType || 'post',
      format: p.id ? resolveEffectivePostFormat({ format: p.format, contentType: p.contentType || 'post' }) : (p.format || 'image'),
      workflowStage: p.id ? resolveEffectiveWorkflowStage({ workflowStage: p.workflowStage, status: p.status || 'draft' }) : (p.workflowStage || 'idea'),
      publishDate: pubDate,
      publishTime: p.publishTime || '18:00',
      dueDate: p.dueDate || '',
      captionOrBrief: p.captionOrBrief || '',
      hashtags: p.hashtags || '',
      mediaUrl: p.mediaUrl || '',
      carouselText: Array.isArray(p.carouselSlides) ? p.carouselSlides.join('\n') : '',
      publishedUrl: p.publishedUrl || '',
      writerId: p.writerId || '',
      designerId: p.designerId || '',
      linkedTaskIds: Array.isArray(p.linkedTaskIds) ? p.linkedTaskIds : [],
      manualMinutes: Number(p.manualMinutes) || 0,
      reach: Number(p.metrics?.reach) || 0,
      likes: Number(p.metrics?.likes) || 0,
      comments: Number(p.metrics?.comments) || 0,
      shares: Number(p.metrics?.shares) || 0,
      saves: Number(p.metrics?.saves) || 0
    });
  }, [isOpen, initialPost, clients, defaultClientId, defaultMonth, todayIso]);

  if (!isOpen) return null;

  const selectedClient = clients.find(c => c.id === form.clientId);
  const clientTasks = tasks
    .filter(t => {
      if (!selectedClient) return false;
      const needle = (selectedClient.company || selectedClient.clientName || '').trim().toLowerCase();
      const hay = `${t.clientName || ''} ${t.company || ''} ${t.title || ''}`.toLowerCase();
      return form.linkedTaskIds.includes(t.id) || (needle.length >= 2 && hay.includes(needle));
    })
    .slice(0, 30);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.clientId || !form.title.trim()) return;
    setSaving(true);
    try {
      const writer = team.find(m => m.id === form.writerId);
      const designer = team.find(m => m.id === form.designerId);
      const carouselSlides = form.carouselText
        .split('\n')
        .map(s => s.trim())
        .filter(Boolean);

      await onSave({
        ...(form.id ? { id: form.id } : {}),
        clientId: form.clientId,
        clientName: selectedClient?.company || selectedClient?.clientName || 'عميل',
        month: form.publishDate.slice(0, 7),
        publishDate: form.publishDate,
        publishTime: form.publishTime || undefined,
        dueDate: form.dueDate || undefined,
        platform: form.platform,
        contentType: form.format === 'reel' || form.format === 'video' ? 'reel' : form.format === 'story' ? 'story' : form.format === 'article' ? 'article' : form.contentType,
        format: form.format,
        workflowStage: form.workflowStage,
        title: form.title.trim(),
        captionOrBrief: form.captionOrBrief,
        hashtags: form.hashtags,
        mediaUrl: form.mediaUrl.trim(),
        carouselSlides,
        publishedUrl: form.publishedUrl.trim(),
        writerId: form.writerId,
        writerName: writer?.name || '',
        designerId: form.designerId,
        designerName: designer?.name || '',
        linkedTaskIds: form.linkedTaskIds,
        manualMinutes: Math.max(0, Number(form.manualMinutes) || 0),
        metrics: {
          reach: Math.max(0, Number(form.reach) || 0),
          likes: Math.max(0, Number(form.likes) || 0),
          comments: Math.max(0, Number(form.comments) || 0),
          shares: Math.max(0, Number(form.shares) || 0),
          saves: Math.max(0, Number(form.saves) || 0)
        }
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const toggleTaskLink = (tid: string) => {
    setForm(prev => ({
      ...prev,
      linkedTaskIds: prev.linkedTaskIds.includes(tid)
        ? prev.linkedTaskIds.filter(id => id !== tid)
        : [...prev.linkedTaskIds, tid]
    }));
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4" dir="rtl" role="dialog">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0 bg-slate-50">
          <div>
            <h2 className="text-base font-black text-slate-900">
              {form.id ? 'تعديل تفاصيل البوست' : 'إضافة بوست جديد لخطة السوشيال'}
            </h2>
            <p className="text-[11px] text-slate-500">يظهر تلقائياً في مراحل العمل والتقويم، وعند نقله لـ «موافقة العميل» يظهر في بوابته</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-500 hover:bg-slate-200 hover:text-slate-900 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">العميل *</label>
              <select
                required
                value={form.clientId}
                onChange={e => setForm(f => ({ ...f, clientId: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-200"
              >
                <option value="">اختر العميل...</option>
                {clients.map(c => (
                  <option key={c.id} value={c.id}>{c.company || c.clientName}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">عنوان البوست / الفكرة *</label>
              <input
                required
                value={form.title}
                onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                placeholder="مثال: ريل نصائح العناية بالبشرة"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">المنصة</label>
              <select
                value={form.platform}
                onChange={e => setForm(f => ({ ...f, platform: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
              >
                <option value="Instagram">Instagram</option>
                <option value="Facebook">Facebook</option>
                <option value="TikTok">TikTok</option>
                <option value="LinkedIn">LinkedIn</option>
                <option value="X">X</option>
                <option value="Snapchat">Snapchat</option>
                <option value="YouTube">YouTube</option>
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">نوع / شكل المحتوى</label>
              <select
                value={form.format}
                onChange={e => setForm(f => ({ ...f, format: e.target.value as SocialPostFormat }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
              >
                <option value="image">صورة (Post)</option>
                <option value="carousel">كاروسيل (Carousel)</option>
                <option value="reel">ريل (Reel)</option>
                <option value="story">ستوري (Story)</option>
                <option value="video">فيديو (Video)</option>
                <option value="article">مقال (Article)</option>
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">المرحلة الحالية (Workflow)</label>
              <select
                value={form.workflowStage}
                onChange={e => setForm(f => ({ ...f, workflowStage: e.target.value as SocialPostStage }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
              >
                {SOCIAL_WORKFLOW_STAGES.map(s => (
                  <option key={s.key} value={s.key}>{s.label}</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-bold text-slate-700 mb-1">تاريخ النشر</label>
                <input
                  type="date"
                  value={form.publishDate}
                  onChange={e => setForm(f => ({ ...f, publishDate: e.target.value }))}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">الوقت</label>
                <input
                  type="time"
                  value={form.publishTime}
                  onChange={e => setForm(f => ({ ...f, publishTime: e.target.value }))}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">كاتب المحتوى</label>
              <select
                value={form.writerId}
                onChange={e => setForm(f => ({ ...f, writerId: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
              >
                <option value="">— غير محدد —</option>
                {team.map(m => (
                  <option key={m.id} value={m.id}>{m.name} ({m.role})</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">المصمم / المونتير</label>
              <select
                value={form.designerId}
                onChange={e => setForm(f => ({ ...f, designerId: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
              >
                <option value="">— غير محدد —</option>
                {team.map(m => (
                  <option key={m.id} value={m.id}>{m.name} ({m.role})</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">تاريخ التسليم الداخلي (كوبي/تصميم)</label>
              <input
                type="date"
                value={form.dueDate}
                onChange={e => setForm(f => ({ ...f, dueDate: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-indigo-600" />
                <span>دقائق إضافية يدوية (لحساب الربحية)</span>
              </label>
              <input
                type="number"
                min={0}
                value={form.manualMinutes}
                onChange={e => setForm(f => ({ ...f, manualMinutes: Number(e.target.value) || 0 }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">الكابشن / البريف</label>
            <textarea
              rows={3}
              value={form.captionOrBrief}
              onChange={e => setForm(f => ({ ...f, captionOrBrief: e.target.value }))}
              placeholder="اكتب الكابشن النهائي أو ملاحظات الفكرة والتصميم..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">الهاشتاجات</label>
              <input
                value={form.hashtags}
                onChange={e => setForm(f => ({ ...f, hashtags: e.target.value }))}
                placeholder="#تسويق #سويفت_مايند #عروض"
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">رابط الصورة / التصميم الرئيسي</label>
              <input
                value={form.mediaUrl}
                onChange={e => setForm(f => ({ ...f, mediaUrl: e.target.value }))}
                placeholder="https://..."
                dir="ltr"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-left"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">رابط البوست بعد النشر (للواتساب)</label>
              <input
                value={form.publishedUrl}
                onChange={e => setForm(f => ({ ...f, publishedUrl: e.target.value }))}
                placeholder="https://instagram.com/p/..."
                dir="ltr"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-left"
              />
            </div>
            {form.format === 'carousel' && (
              <div>
                <label className="block font-bold text-slate-700 mb-1">شرائح الكاروسيل الإضافية (رابط في كل سطر)</label>
                <textarea
                  rows={2}
                  value={form.carouselText}
                  onChange={e => setForm(f => ({ ...f, carouselText: e.target.value }))}
                  placeholder="https://...&#10;https://..."
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-left"
                />
              </div>
            )}
          </div>

          {/* Linked CRM Tasks for Profitability */}
          {clientTasks.length > 0 && (
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="font-black text-slate-800 flex items-center gap-1.5">
                <Link2 className="w-4 h-4 text-indigo-600" />
                <span>ربط مهام التصميم/المونتاج والتايمر لحساب ربحية العميل</span>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                {clientTasks.map(t => {
                  const active = form.linkedTaskIds.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => toggleTaskLink(t.id)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                        active
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300'
                      }`}
                    >
                      {active ? '✓ ' : '+ '}{t.title}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Post Performance Metrics (for Top 3 Posts in Monthly PDF Report) */}
          <div className="p-3 rounded-2xl bg-indigo-50/60 border border-indigo-100 space-y-2">
            <div className="font-black text-indigo-900 flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4 text-indigo-600" />
              <span>نتائج البوست (تستخدم لتحديد أفضل 3 بوستات في تقرير PDF الشهري)</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {[
                { key: 'reach', label: 'الوصول' },
                { key: 'likes', label: 'إعجاب' },
                { key: 'comments', label: 'تعليق' },
                { key: 'shares', label: 'مشاركة' },
                { key: 'saves', label: 'حفظ' }
              ].map(m => (
                <div key={m.key}>
                  <label className="block text-[11px] font-bold text-slate-600 mb-0.5">{m.label}</label>
                  <input
                    type="number"
                    min={0}
                    value={(form as any)[m.key]}
                    onChange={e => setForm(f => ({ ...f, [m.key]: Number(e.target.value) || 0 }))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-white font-mono"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-3">
            {form.id && onDelete ? (
              <button
                type="button"
                onClick={async () => {
                  await onDelete(form.id);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>حذف البوست</span>
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-slate-50 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-black cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'جاري الحفظ...' : form.id ? 'حفظ التعديلات' : 'إضافة البوست'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
