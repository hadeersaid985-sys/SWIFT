import React, { useMemo, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  ExternalLink,
  HeartPulse,
  Palette,
  Plus,
  Swords,
  Trash2
} from 'lucide-react';
import type {
  ClientBrandKit,
  ClientCompetitorCard,
  ClientContentCalendarItem,
  ClientFinancialContract,
  ClientOnboardingRecord,
  ClientRenewal,
  ShootPlanRecord,
  ShootStage,
  SiteSslBackupRecord,
  Task
} from '../../types/crm';
import {
  computeClientHealthScores,
  computeOnboardingProgress,
  DEFAULT_ONBOARDING_ITEMS,
  sanitizeAgencyUrl
} from '../../utils/agencyOpsLogic';

interface SharedProps {
  clients: ClientRenewal[];
  selectedClientId: string;
  saveItem: (collection: string, item: Record<string, any>) => Promise<boolean>;
  deleteItem: (collection: string, id: string) => Promise<boolean>;
}

// ============================================================================
// 4. CLIENT BRAND KIT PANEL
// ============================================================================
export const BrandKitPanel: React.FC<SharedProps & { brandKits: ClientBrandKit[] }> = ({
  clients,
  selectedClientId,
  brandKits,
  saveItem
}) => {
  const activeClientId = selectedClientId !== 'all' ? selectedClientId : clients[0]?.id || '';
  const activeClient = clients.find(c => c.id === activeClientId);
  const existing = brandKits.find(k => k.clientId === activeClientId);

  const [logoInput, setLogoInput] = useState('');
  const [colorName, setColorName] = useState('');
  const [colorHex, setColorHex] = useState('#4f46e5');
  const [copiedHex, setCopiedHex] = useState('');
  const [draft, setDraft] = useState<Partial<ClientBrandKit> | null>(null);

  const current: ClientBrandKit = useMemo(() => {
    if (draft && draft.clientId === activeClientId) return draft as ClientBrandKit;
    return (
      existing || {
        id: `bkit-${activeClientId}`,
        clientId: activeClientId,
        clientName: activeClient?.company || activeClient?.clientName || '-',
        logoUrls: [],
        colorPalette: [
          { name: 'أساسي', hex: '#0f172a' },
          { name: 'تمييز', hex: '#4f46e5' }
        ],
        fonts: '',
        toneOfVoice: '',
        dosList: '',
        dontsList: '',
        targetAudience: '',
        guidelinesUrl: '',
        competitorLinks: '',
        updatedAt: ''
      }
    );
  }, [draft, existing, activeClientId, activeClient]);

  const updateDraft = (patch: Partial<ClientBrandKit>) => {
    setDraft({ ...current, ...patch, clientId: activeClientId });
  };

  const handleSave = async () => {
    if (!activeClientId) return;
    const ok = await saveItem('brand_kits', {
      ...current,
      id: `bkit-${activeClientId}`,
      clientId: activeClientId,
      clientName: activeClient?.company || activeClient?.clientName || '-'
    });
    if (ok) setDraft(null);
  };

  const copyHex = (hex: string) => {
    navigator.clipboard?.writeText(hex).catch(() => {});
    setCopiedHex(hex);
    setTimeout(() => setCopiedHex(''), 1500);
  };

  if (!activeClientId) {
    return (
      <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center text-xs text-slate-400">
        أضيفي عميلاً أولاً لإعداد ملف الهوية (Brand Kit).
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <Palette className="w-4 h-4 text-fuchsia-600" />
            <span>ملف هوية العميل (Brand Kit) — {activeClient?.company || activeClient?.clientName}</span>
          </h3>
          <p className="text-[11px] text-slate-500">الألوان، اللوجوهات، الخطوط، نبرة الكتابة، والممنوعات كمرجع فوري للمصمم والكاتب.</p>
        </div>
        <button
          type="button"
          onClick={handleSave}
          className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer"
        >
          حفظ ملف الهوية
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Colors & Logos */}
        <div className="space-y-4">
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
            <div className="text-xs font-black text-slate-800">لوحة الألوان (انقري لنسخ الكود)</div>
            <div className="flex flex-wrap gap-2">
              {current.colorPalette.map((sw, idx) => (
                <div key={`${sw.hex}-${idx}`} className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl p-1.5 pr-2">
                  <span className="w-6 h-6 rounded-lg border border-black/10 shrink-0" style={{ backgroundColor: sw.hex }} />
                  <button
                    type="button"
                    onClick={() => copyHex(sw.hex)}
                    className="text-[11px] font-bold text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>{sw.name}</span>
                    <span className="font-mono text-slate-500" dir="ltr">{sw.hex}</span>
                    {copiedHex === sw.hex ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3 text-slate-400" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => updateDraft({ colorPalette: current.colorPalette.filter((_, i) => i !== idx) })}
                    className="text-slate-300 hover:text-rose-500 px-1 cursor-pointer"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="color"
                value={colorHex}
                onChange={e => setColorHex(e.target.value)}
                className="w-10 h-9 rounded-lg border border-slate-200 cursor-pointer"
              />
              <input
                type="text"
                placeholder="اسم اللون (مثال: ثانوي)"
                value={colorName}
                onChange={e => setColorName(e.target.value)}
                className="flex-1 min-w-[120px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  if (!colorHex) return;
                  updateDraft({
                    colorPalette: [...current.colorPalette, { name: colorName.trim() || 'لون', hex: colorHex }]
                  });
                  setColorName('');
                }}
                className="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                + لون
              </button>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
            <div className="text-xs font-black text-slate-800">روابط اللوجوهات</div>
            <div className="flex gap-2">
              <input
                type="url"
                placeholder="https://... رابط صورة اللوجو أو Google Drive"
                value={logoInput}
                onChange={e => setLogoInput(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const safe = sanitizeAgencyUrl(logoInput);
                  if (!safe) return;
                  updateDraft({ logoUrls: [...current.logoUrls, safe] });
                  setLogoInput('');
                }}
                className="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                إضافة
              </button>
            </div>
            <div className="space-y-1">
              {current.logoUrls.length === 0 ? (
                <div className="text-[11px] text-slate-400">لم يتم إضافة روابط لوجو بعد</div>
              ) : (
                current.logoUrls.map((url, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-[11px]">
                    <a href={sanitizeAgencyUrl(url)} target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:underline truncate flex items-center gap-1">
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span className="truncate">{url}</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => updateDraft({ logoUrls: current.logoUrls.filter((_, i) => i !== idx) })}
                      className="text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <label className="block text-[11px] font-bold text-slate-600 space-y-1">
            <span>رابط دليل الهوية (Brand Guidelines PDF)</span>
            <input
              type="url"
              value={current.guidelinesUrl || ''}
              onChange={e => updateDraft({ guidelinesUrl: e.target.value })}
              placeholder="https://..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
            />
          </label>
        </div>

        {/* Copy & Rules */}
        <div className="space-y-3">
          <label className="block text-[11px] font-bold text-slate-600 space-y-1">
            <span>الخطوط المعتمدة (Fonts)</span>
            <input
              type="text"
              value={current.fonts}
              onChange={e => updateDraft({ fonts: e.target.value })}
              placeholder="مثال: Cairo للعناوين، IBM Plex Sans Arabic للنصوص"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
            />
          </label>
          <label className="block text-[11px] font-bold text-slate-600 space-y-1">
            <span>نبرة الكتابة (Tone of Voice)</span>
            <textarea
              rows={2}
              value={current.toneOfVoice}
              onChange={e => updateDraft({ toneOfVoice: e.target.value })}
              placeholder="ودودة واحترافية بالعامية المصرية الخفيفة..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
            />
          </label>
          <label className="block text-[11px] font-bold text-emerald-700 space-y-1">
            <span>المُفضّل استخدامه (Do's)</span>
            <textarea
              rows={2}
              value={current.dosList}
              onChange={e => updateDraft({ dosList: e.target.value })}
              placeholder="إظهار السعر بوضوح، استخدام صور حقيقية للمنتج..."
              className="w-full px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50/40 text-xs outline-none"
            />
          </label>
          <label className="block text-[11px] font-bold text-rose-700 space-y-1">
            <span>الممنوعات (Don'ts)</span>
            <textarea
              rows={2}
              value={current.dontsList}
              onChange={e => updateDraft({ dontsList: e.target.value })}
              placeholder="عدم استخدام اللون الأحمر الفاقع، تجنب الوعود المبالغ فيها..."
              className="w-full px-3 py-2 rounded-xl border border-rose-200 bg-rose-50/40 text-xs outline-none"
            />
          </label>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 5. SHOOT PLANNER PANEL
// ============================================================================
const SHOOT_STAGES: Array<{ key: ShootStage; label: string; cls: string }> = [
  { key: 'planned', label: 'مجدول', cls: 'bg-slate-100 text-slate-700' },
  { key: 'shot', label: 'تم التصوير', cls: 'bg-sky-50 text-sky-700' },
  { key: 'editing', label: 'مونتاج', cls: 'bg-amber-50 text-amber-700' },
  { key: 'delivered', label: 'تم التسليم', cls: 'bg-emerald-50 text-emerald-700' }
];

export const ShootPlannerPanel: React.FC<SharedProps & { shoots: ShootPlanRecord[] }> = ({
  clients,
  selectedClientId,
  shoots,
  saveItem,
  deleteItem
}) => {
  const defaultCid = selectedClientId !== 'all' ? selectedClientId : clients[0]?.id || '';
  const [form, setForm] = useState({
    clientId: defaultCid,
    title: '',
    shootDate: new Date().toISOString().slice(0, 10),
    shootTime: '11:00',
    location: '',
    rawFilesUrl: '',
    shotListText: '',
    gearText: ''
  });

  const visible = shoots.filter(s => selectedClientId === 'all' || s.clientId === selectedClientId);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cid = form.clientId || defaultCid;
    const c = clients.find(x => x.id === cid);
    if (!cid || !form.title.trim()) return;
    const toList = (txt: string, prefix: string) =>
      txt
        .split('\n')
        .map(l => l.trim())
        .filter(Boolean)
        .map((label, i) => ({ id: `${prefix}-${Date.now()}-${i}`, label, done: false }));
    const ok = await saveItem('shoot_plans', {
      clientId: cid,
      clientName: c?.company || c?.clientName || '-',
      title: form.title.trim(),
      shootDate: form.shootDate,
      shootTime: form.shootTime,
      location: form.location.trim() || 'الاستوديو',
      stage: 'planned' as ShootStage,
      rawFilesUrl: form.rawFilesUrl.trim(),
      shotList: toList(form.shotListText, 'shot'),
      equipmentList: toList(form.gearText, 'gear')
    });
    if (ok) {
      setForm({ ...form, title: '', location: '', rawFilesUrl: '', shotListText: '', gearText: '' });
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-3xl p-4 space-y-3">
        <div className="text-xs font-black text-slate-900 flex items-center gap-1.5">
          <Camera className="w-4 h-4 text-indigo-600" />
          <span>جدولة يوم تصوير جديد</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <select
            value={form.clientId}
            onChange={e => setForm({ ...form, clientId: e.target.value })}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold outline-none"
          >
            {clients.map(c => (
              <option key={c.id} value={c.id}>{c.company || c.clientName}</option>
            ))}
          </select>
          <input
            type="text"
            required
            placeholder="عنوان جلسة التصوير..."
            value={form.title}
            onChange={e => setForm({ ...form, title: e.target.value })}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
          />
          <input
            type="date"
            value={form.shootDate}
            onChange={e => setForm({ ...form, shootDate: e.target.value })}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
          />
          <input
            type="time"
            value={form.shootTime}
            onChange={e => setForm({ ...form, shootTime: e.target.value })}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
          />
          <input
            type="text"
            placeholder="المكان / اللوكيشن"
            value={form.location}
            onChange={e => setForm({ ...form, location: e.target.value })}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
          />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <textarea
            rows={2}
            placeholder="قائمة اللقطات (Shot List) — كل لقطة في سطر"
            value={form.shotListText}
            onChange={e => setForm({ ...form, shotListText: e.target.value })}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
          />
          <textarea
            rows={2}
            placeholder="المعدات المطلوبة — كل معدة في سطر (مثال: كاميرا A7IV، إضاءة LED)"
            value={form.gearText}
            onChange={e => setForm({ ...form, gearText: e.target.value })}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            type="url"
            placeholder="رابط الملفات الخام (Google Drive — اختياري)"
            value={form.rawFilesUrl}
            onChange={e => setForm({ ...form, rawFilesUrl: e.target.value })}
            className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
          />
          <button type="submit" className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer inline-flex items-center gap-1.5">
            <Plus className="w-4 h-4" />
            <span>حفظ يوم التصوير</span>
          </button>
        </div>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {visible.length === 0 ? (
          <div className="col-span-full bg-white border border-slate-200 rounded-3xl p-10 text-center text-xs text-slate-400">
            لا توجد أيام تصوير مجدولة حالياً.
          </div>
        ) : (
          visible.map(sh => {
            const safeRaw = sanitizeAgencyUrl(sh.rawFilesUrl);
            return (
              <div key={sh.id} className="bg-white border border-slate-200 rounded-3xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-black text-slate-900">{sh.title}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {sh.clientName} • {sh.shootDate} {sh.shootTime || ''} • {sh.location}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={sh.stage}
                      onChange={e => saveItem('shoot_plans', { ...sh, stage: e.target.value })}
                      className={`text-[11px] font-black px-2.5 py-1 rounded-xl border border-slate-200 outline-none cursor-pointer ${
                        SHOOT_STAGES.find(x => x.key === sh.stage)?.cls || 'bg-slate-100'
                      }`}
                    >
                      {SHOOT_STAGES.map(st => (
                        <option key={st.key} value={st.key}>{st.label}</option>
                      ))}
                    </select>
                    <button type="button" onClick={() => deleteItem('shoot_plans', sh.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {sh.shotList.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[11px] font-black text-slate-700">قائمة اللقطات (Shot List)</div>
                    {sh.shotList.map(item => (
                      <label key={item.id} className="flex items-center gap-2 bg-slate-50 rounded-xl px-2.5 py-1.5 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={item.done}
                          onChange={() => {
                            const next = sh.shotList.map(x => (x.id === item.id ? { ...x, done: !x.done } : x));
                            saveItem('shoot_plans', { ...sh, shotList: next });
                          }}
                          className="accent-indigo-600"
                        />
                        <span className={item.done ? 'line-through text-slate-400' : 'text-slate-800'}>{item.label}</span>
                      </label>
                    ))}
                  </div>
                )}

                {sh.equipmentList.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[11px] font-black text-slate-700">المعدات</div>
                    <div className="flex flex-wrap gap-1.5">
                      {sh.equipmentList.map(eq => (
                        <button
                          key={eq.id}
                          type="button"
                          onClick={() => {
                            const next = sh.equipmentList.map(x => (x.id === eq.id ? { ...x, done: !x.done } : x));
                            saveItem('shoot_plans', { ...sh, equipmentList: next });
                          }}
                          className={`text-[11px] font-bold px-2.5 py-1 rounded-xl border cursor-pointer ${
                            eq.done ? 'bg-emerald-50 border-emerald-200 text-emerald-700 line-through' : 'bg-white border-slate-200 text-slate-700'
                          }`}
                        >
                          {eq.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {safeRaw && (
                  <a href={safeRaw} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 hover:underline">
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>فتح الملفات الخام (Raw Files)</span>
                  </a>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

// ============================================================================
// 6. CLIENT HEALTH SCOREBOARD (MANAGER / ADMIN)
// ============================================================================
export const ClientHealthPanel: React.FC<{
  clients: ClientRenewal[];
  contracts: ClientFinancialContract[];
  tasks: Task[];
  posts: ClientContentCalendarItem[];
  sslBackups: SiteSslBackupRecord[];
}> = ({ clients, contracts, tasks, posts, sslBackups }) => {
  const healthList = useMemo(
    () => computeClientHealthScores({ clients, contracts, tasks, posts, sslBackups }),
    [clients, contracts, tasks, posts, sslBackups]
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 text-center">
          <div className="text-[11px] font-bold text-rose-700">في خطر (أحمر)</div>
          <div className="text-2xl font-black text-rose-700 tabular-nums">{healthList.filter(h => h.level === 'red').length}</div>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-center">
          <div className="text-[11px] font-bold text-amber-700">يحتاج متابعة (أصفر)</div>
          <div className="text-2xl font-black text-amber-700 tabular-nums">{healthList.filter(h => h.level === 'yellow').length}</div>
        </div>
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 text-center">
          <div className="text-[11px] font-bold text-emerald-700">سليم (أخضر)</div>
          <div className="text-2xl font-black text-emerald-700 tabular-nums">{healthList.filter(h => h.level === 'green').length}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {healthList.map(h => (
          <div
            key={h.clientId}
            className={`bg-white border rounded-3xl p-4 space-y-2.5 ${
              h.level === 'red' ? 'border-rose-300' : h.level === 'yellow' ? 'border-amber-300' : 'border-emerald-200'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                  <HeartPulse
                    className={`w-4 h-4 shrink-0 ${
                      h.level === 'red' ? 'text-rose-500' : h.level === 'yellow' ? 'text-amber-500' : 'text-emerald-500'
                    }`}
                  />
                  <span className="truncate">{h.companyName}</span>
                </div>
                <div className="text-[11px] text-slate-500">{h.clientName}</div>
              </div>
              <span
                className={`text-xs font-black px-2.5 py-1 rounded-xl shrink-0 tabular-nums ${
                  h.level === 'red' ? 'bg-rose-600 text-white' : h.level === 'yellow' ? 'bg-amber-500 text-white' : 'bg-emerald-600 text-white'
                }`}
              >
                {h.score}% • {h.label}
              </span>
            </div>
            <div className="space-y-1">
              {h.reasons.map((r, i) => (
                <div key={i} className="text-[11px] text-slate-700 bg-slate-50 rounded-xl px-2.5 py-1.5">
                  • {r}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// ============================================================================
// 7. CLIENT ONBOARDING CHECKLIST PANEL
// ============================================================================
export const OnboardingPanel: React.FC<SharedProps & { onboardings: ClientOnboardingRecord[] }> = ({
  clients,
  selectedClientId,
  onboardings,
  saveItem,
  deleteItem
}) => {
  const defaultCid = selectedClientId !== 'all' ? selectedClientId : clients[0]?.id || '';
  const [clientId, setClientId] = useState(defaultCid);
  const [kickoffDate, setKickoffDate] = useState('');
  const visible = onboardings.filter(o => selectedClientId === 'all' || o.clientId === selectedClientId);

  const handleCreate = async () => {
    const cid = clientId || defaultCid;
    const c = clients.find(x => x.id === cid);
    if (!cid) return;
    await saveItem('onboardings', {
      id: `onb-${cid}`,
      clientId: cid,
      clientName: c?.company || c?.clientName || '-',
      startDate: new Date().toISOString().slice(0, 10),
      kickoffDate: kickoffDate || undefined,
      items: DEFAULT_ONBOARDING_ITEMS.map(item => ({ ...item }))
    });
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-3xl p-4 flex flex-wrap items-center gap-2.5">
        <select
          value={clientId}
          onChange={e => setClientId(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold outline-none min-w-[180px]"
        >
          {clients.map(c => (
            <option key={c.id} value={c.id}>{c.company || c.clientName}</option>
          ))}
        </select>
        <input
          type="date"
          title="موعد اجتماع الانطلاق (Kickoff)"
          value={kickoffDate}
          onChange={e => setKickoffDate(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
        />
        <button
          type="button"
          onClick={handleCreate}
          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ClipboardCheck className="w-4 h-4" />
          <span>تفعيل قائمة استقبال عميل</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {visible.length === 0 ? (
          <div className="col-span-full bg-white border border-slate-200 rounded-3xl p-10 text-center text-xs text-slate-400">
            لم يتم تفعيل قوائم استقبال (Onboarding) بعد — اختاري العميل بالأعلى واضغطي «تفعيل قائمة استقبال عميل».
          </div>
        ) : (
          visible.map(rec => {
            const prog = computeOnboardingProgress(rec);
            return (
              <div key={rec.id} className="bg-white border border-slate-200 rounded-3xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-black text-slate-900">{rec.clientName}</div>
                    <div className="text-[11px] text-slate-500">
                      بدأ في {rec.startDate} {rec.kickoffDate ? `• اجتماع الانطلاق: ${rec.kickoffDate}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-xs font-black px-2.5 py-1 rounded-xl ${prog.complete ? 'bg-emerald-600 text-white' : 'bg-indigo-50 text-indigo-700'}`}>
                      {prog.complete ? 'مكتمل ✓' : `${prog.done}/${prog.total}`}
                    </span>
                    <button type="button" onClick={() => deleteItem('onboardings', rec.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div className={`h-full transition-all ${prog.complete ? 'bg-emerald-500' : 'bg-indigo-500'}`} style={{ width: `${prog.percent}%` }} />
                </div>
                <div className="space-y-1.5">
                  {rec.items.map(item => (
                    <label key={item.id} className="flex items-center gap-2 bg-slate-50 hover:bg-slate-100 rounded-xl px-3 py-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={item.done}
                        onChange={() => {
                          const next = rec.items.map(x => (x.id === item.id ? { ...x, done: !x.done } : x));
                          saveItem('onboardings', { ...rec, items: next });
                        }}
                        className="w-4 h-4 accent-emerald-600"
                      />
                      <span className={item.done ? 'line-through text-slate-400' : 'font-bold text-slate-800'}>{item.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

// ============================================================================
// 8. COMPETITORS CARDS PANEL
// ============================================================================
export const CompetitorsPanel: React.FC<SharedProps & { competitors: ClientCompetitorCard[] }> = ({
  clients,
  selectedClientId,
  competitors,
  saveItem,
  deleteItem
}) => {
  const defaultCid = selectedClientId !== 'all' ? selectedClientId : clients[0]?.id || '';
  const [form, setForm] = useState({
    clientId: defaultCid,
    competitorName: '',
    websiteUrl: '',
    socialHandle: '',
    strengths: '',
    keyOffers: ''
  });

  const visible = competitors.filter(c => selectedClientId === 'all' || c.clientId === selectedClientId);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cid = form.clientId || defaultCid;
    const c = clients.find(x => x.id === cid);
    if (!cid || !form.competitorName.trim()) return;
    const ok = await saveItem('competitors', {
      clientId: cid,
      clientName: c?.company || c?.clientName || '-',
      competitorName: form.competitorName.trim(),
      websiteUrl: form.websiteUrl.trim(),
      socialHandle: form.socialHandle.trim(),
      strengths: form.strengths.trim(),
      keyOffers: form.keyOffers.trim()
    });
    if (ok) setForm({ ...form, competitorName: '', websiteUrl: '', socialHandle: '', strengths: '', keyOffers: '' });
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-3xl p-4 space-y-2.5">
        <div className="text-xs font-black text-slate-900 flex items-center gap-1.5">
          <Swords className="w-4 h-4 text-rose-500" />
          <span>إضافة بطاقة منافس</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <select
            value={form.clientId}
            onChange={e => setForm({ ...form, clientId: e.target.value })}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold outline-none"
          >
            {clients.map(c => (
              <option key={c.id} value={c.id}>{c.company || c.clientName}</option>
            ))}
          </select>
          <input
            type="text"
            required
            placeholder="اسم المنافس"
            value={form.competitorName}
            onChange={e => setForm({ ...form, competitorName: e.target.value })}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
          />
          <input
            type="text"
            placeholder="@حساب السوشيال"
            value={form.socialHandle}
            onChange={e => setForm({ ...form, socialHandle: e.target.value })}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
          />
          <input
            type="url"
            placeholder="https://... الموقع الإلكتروني"
            value={form.websiteUrl}
            onChange={e => setForm({ ...form, websiteUrl: e.target.value })}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
          />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <input
            type="text"
            placeholder="أبرز نقاط القوة والأسلوب الإعلاني"
            value={form.strengths}
            onChange={e => setForm({ ...form, strengths: e.target.value })}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
          />
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="أبرز العروض والحملات الحالية"
              value={form.keyOffers}
              onChange={e => setForm({ ...form, keyOffers: e.target.value })}
              className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
            />
            <button type="submit" className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black cursor-pointer inline-flex items-center gap-1 shrink-0">
              <Plus className="w-4 h-4" />
              <span>حفظ</span>
            </button>
          </div>
        </div>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {visible.length === 0 ? (
          <div className="col-span-full bg-white border border-slate-200 rounded-3xl p-10 text-center text-xs text-slate-400">
            لا توجد بطاقات منافسين مضافة بعد.
          </div>
        ) : (
          visible.map(c => {
            const safeSite = sanitizeAgencyUrl(c.websiteUrl);
            return (
              <div key={c.id} className="bg-white border border-slate-200 rounded-3xl p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-black text-slate-900">{c.competitorName}</div>
                    <div className="text-[11px] text-slate-500">
                      منافس لـ <b>{c.clientName}</b> {c.socialHandle ? `• ${c.socialHandle}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {safeSite && (
                      <a href={safeSite} target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:text-indigo-800">
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                    <button type="button" onClick={() => deleteItem('competitors', c.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                {c.strengths && (
                  <div className="bg-slate-50 rounded-xl p-2.5 text-[11px] text-slate-700">
                    <span className="font-black text-slate-900">نقاط القوة: </span>
                    {c.strengths}
                  </div>
                )}
                {c.keyOffers && (
                  <div className="bg-amber-50/70 border border-amber-100 rounded-xl p-2.5 text-[11px] text-amber-900">
                    <span className="font-black">العروض والحملات: </span>
                    {c.keyOffers}
                  </div>
                )}
                <div className="text-[10px] text-slate-400 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>مرجع جاهز لخطة المحتوى القادمة</span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
