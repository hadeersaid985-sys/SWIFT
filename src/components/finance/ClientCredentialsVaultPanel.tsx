import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  KeyRound,
  Lock,
  Plus,
  Eye,
  EyeOff,
  Copy,
  Check,
  Trash2,
  Edit3,
  ExternalLink,
  Search,
  ShieldCheck,
  AlertCircle
} from 'lucide-react';
import type { ClientCredentialCategory, ClientCredentialEntry, ClientRenewal } from '../../types/crm';
import { apiUrl } from '../../utils/apiConfig';
import { getFinanceVaultToken, setFinanceVaultToken } from './FinancePinGate';
import { useCRM } from '../../context/CRMContext';
import { sanitizeSafeExternalUrl } from '../../utils/swiftAdminOps';

interface ClientCredentialsVaultPanelProps {
  clientRenewals: ClientRenewal[];
  fixedClientId?: string;
}

const CATEGORY_META: Record<ClientCredentialCategory, { label: string; color: string }> = {
  social: { label: 'سوشيال ميديا', color: 'bg-pink-100 text-pink-800' },
  website: { label: 'الموقع والاستضافة', color: 'bg-blue-100 text-blue-800' },
  ads: { label: 'حسابات الإعلانات', color: 'bg-amber-100 text-amber-800' },
  tools: { label: 'أدوات وسيو وبريد', color: 'bg-indigo-100 text-indigo-800' },
  other: { label: 'أخرى', color: 'bg-slate-100 text-slate-700' }
};

export const ClientCredentialsVaultPanel: React.FC<ClientCredentialsVaultPanelProps> = ({
  clientRenewals,
  fixedClientId
}) => {
  const { currentUser, isStrictAdmin } = useCRM();
  const [entries, setEntries] = useState<ClientCredentialEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [requiresPin, setRequiresPin] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [encryptedAtRest, setEncryptedAtRest] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [notice, setNotice] = useState('');

  const [search, setSearch] = useState('');
  const [filterClientId, setFilterClientId] = useState<string>(fixedClientId || 'all');
  const [filterCategory, setFilterCategory] = useState<ClientCredentialCategory | 'all'>('all');
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<{
    clientId: string;
    category: ClientCredentialCategory;
    platform: string;
    loginUrl: string;
    usernameOrEmail: string;
    password: string;
    twoFactorNote: string;
    notes: string;
  }>({
    clientId: fixedClientId || clientRenewals[0]?.id || '',
    category: 'social',
    platform: '',
    loginUrl: '',
    usernameOrEmail: '',
    password: '',
    twoFactorNote: '',
    notes: ''
  });

  const loadVault = useCallback(async () => {
    if (!isStrictAdmin || !currentUser?.id) return;
    const token = getFinanceVaultToken();
    if (!token) {
      setRequiresPin(true);
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      const resp = await fetch(
        apiUrl(`/api/admin/credentials?actorId=${encodeURIComponent(currentUser.id)}`),
        {
          headers: { 'X-Vault-Token': token },
          cache: 'no-store'
        }
      );
      if (resp.status === 401) {
        setFinanceVaultToken('');
        setRequiresPin(true);
        return;
      }
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setErrorMsg(data.error || 'تعذر فتح خزنة حسابات العملاء');
        return;
      }
      setEntries(Array.isArray(data.entries) ? data.entries : []);
      setEncryptedAtRest(Boolean(data.encryptedAtRest));
      setRequiresPin(false);
    } catch {
      setErrorMsg('تعذر الاتصال بالخادم لتحميل الخزنة');
    } finally {
      setLoading(false);
    }
  }, [currentUser?.id, isStrictAdmin]);

  useEffect(() => {
    loadVault();
  }, [loadVault]);

  const handleVerifyInlinePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');
    try {
      const resp = await fetch(apiUrl('/api/finance/pin/verify'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actorId: currentUser?.id, pin: pinInput.trim() })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.vaultToken) {
        setPinError(data?.error || 'الرمز السري غير صحيح');
        return;
      }
      setFinanceVaultToken(data.vaultToken);
      setPinInput('');
      setRequiresPin(false);
      await loadVault();
    } catch {
      setPinError('تعذر الاتصال بالخادم');
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setForm({
      clientId: fixedClientId || clientRenewals[0]?.id || '',
      category: 'social',
      platform: '',
      loginUrl: '',
      usernameOrEmail: '',
      password: '',
      twoFactorNote: '',
      notes: ''
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser?.id) return;
    const token = getFinanceVaultToken();
    if (!token) {
      setRequiresPin(true);
      return;
    }
    const client = clientRenewals.find(c => c.id === form.clientId);
    setErrorMsg('');
    try {
      const resp = await fetch(apiUrl('/api/admin/credentials'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Vault-Token': token },
        body: JSON.stringify({
          actorId: currentUser.id,
          actorName: currentUser.name,
          action: 'upsert',
          entry: {
            ...(editingId ? { id: editingId } : {}),
            clientId: form.clientId,
            clientName: client?.company || client?.clientName || 'عميل',
            category: form.category,
            platform: form.platform.trim(),
            loginUrl: form.loginUrl.trim(),
            usernameOrEmail: form.usernameOrEmail.trim(),
            password: form.password,
            twoFactorNote: form.twoFactorNote.trim(),
            notes: form.notes.trim()
          }
        })
      });
      if (resp.status === 401) {
        setFinanceVaultToken('');
        setRequiresPin(true);
        return;
      }
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.ok) {
        setErrorMsg(data?.error || 'تعذر حفظ بيانات الحساب');
        return;
      }
      setShowForm(false);
      resetForm();
      setNotice('تم حفظ بيانات الدخول داخل الخزنة الآمنة ✅');
      setTimeout(() => setNotice(''), 3500);
      await loadVault();
    } catch {
      setErrorMsg('تعذر الاتصال بالخادم أثناء الحفظ');
    }
  };

  const handleDelete = async (id: string) => {
    if (!currentUser?.id) return;
    const token = getFinanceVaultToken();
    if (!token) {
      setRequiresPin(true);
      return;
    }
    try {
      const resp = await fetch(apiUrl('/api/admin/credentials'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Vault-Token': token },
        body: JSON.stringify({
          actorId: currentUser.id,
          actorName: currentUser.name,
          action: 'delete',
          id
        })
      });
      if (resp.ok) {
        setEntries(prev => prev.filter(item => item.id !== id));
        setNotice('تم حذف الحساب من الخزنة.');
        setTimeout(() => setNotice(''), 3000);
      }
    } catch {}
  };

  const toggleReveal = (id: string) => {
    setRevealedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCopy = (key: string, value: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter(e => {
      if (fixedClientId && e.clientId !== fixedClientId) return false;
      if (!fixedClientId && filterClientId !== 'all' && e.clientId !== filterClientId) return false;
      if (filterCategory !== 'all' && e.category !== filterCategory) return false;
      if (!q) return true;
      return (
        e.clientName.toLowerCase().includes(q) ||
        e.platform.toLowerCase().includes(q) ||
        e.usernameOrEmail.toLowerCase().includes(q)
      );
    });
  }, [entries, fixedClientId, filterClientId, filterCategory, search]);

  if (!isStrictAdmin) {
    return (
      <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center">
        <Lock className="w-8 h-8 text-rose-600 mx-auto mb-2" />
        <h3 className="text-sm font-black text-slate-900">خزنة حسابات العملاء للأدمن فقط</h3>
        <p className="text-xs text-slate-500 mt-1">غير مسموح لغير الأدمن بعرض أو تعديل بيانات دخول العملاء.</p>
      </div>
    );
  }

  if (requiresPin) {
    return (
      <form
        onSubmit={handleVerifyInlinePin}
        className="bg-white rounded-2xl border border-indigo-200 p-6 max-w-md mx-auto text-center space-y-3 shadow-xs"
      >
        <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-700 mx-auto flex items-center justify-center">
          <Lock className="w-6 h-6" />
        </div>
        <h3 className="text-sm font-black text-slate-900">تأكيد الرقم السري لفتح خزنة حسابات العملاء</h3>
        <p className="text-[11px] text-slate-500">
          لحماية كلمات مرور السوشيال والموقع والإعلانات، يتم التحقق من رقم الخزنة في كل جلسة.
        </p>
        <input
          type="password"
          inputMode="numeric"
          value={pinInput}
          onChange={e => setPinInput(e.target.value)}
          placeholder="••••"
          className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-center font-mono tracking-widest bg-slate-50"
          required
        />
        {pinError && <div className="text-xs font-bold text-rose-600">{pinError}</div>}
        <button
          type="submit"
          className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black cursor-pointer"
        >
          فتح خزنة الحسابات
        </button>
      </form>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-indigo-600" />
            <span>خزنة حسابات العملاء (Client Credentials Vault)</span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-900 text-amber-300 text-[10px] font-black">
              <ShieldCheck className="w-3 h-3" />
              للأدمن فقط
            </span>
          </h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            حفظ آمن لبيانات دخول السوشيال، الموقع، الاستضافة، والإعلانات بعيداً عن الشات.
            {encryptedAtRest ? ' • التشفير الفعلي مفعّل.' : ' • معزولة كلياً عن واجهة الفريق وبوابة العميل.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            resetForm();
            setShowForm(v => !v);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>إضافة بيانات دخول</span>
        </button>
      </div>

      {notice && (
        <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-black">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSave} className="bg-white p-4 rounded-2xl border border-indigo-200 shadow-xs space-y-3 text-xs">
          <h3 className="font-black text-slate-900">{editingId ? 'تعديل بيانات دخول' : 'إضافة حساب عميل جديد للخزنة'}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {!fixedClientId && (
              <label className="space-y-1 block">
                <span className="text-[11px] font-bold text-slate-600 block">العميل</span>
                <select
                  value={form.clientId}
                  onChange={e => setForm(f => ({ ...f, clientId: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold"
                  required
                >
                  {clientRenewals.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.company || c.clientName} ({c.clientName})
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="space-y-1 block">
              <span className="text-[11px] font-bold text-slate-600 block">الفئة</span>
              <select
                value={form.category}
                onChange={e => setForm(f => ({ ...f, category: e.target.value as ClientCredentialCategory }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold"
              >
                {Object.entries(CATEGORY_META).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="text-[11px] font-bold text-slate-600 block">المنصة / النظام</span>
              <input
                type="text"
                value={form.platform}
                onChange={e => setForm(f => ({ ...f, platform: e.target.value }))}
                placeholder="مثال: Instagram / WordPress / Meta Ads"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
                required
              />
            </label>

            <label className="space-y-1 block">
              <span className="text-[11px] font-bold text-slate-600 block">اسم المستخدم أو الإيميل</span>
              <input
                type="text"
                value={form.usernameOrEmail}
                onChange={e => setForm(f => ({ ...f, usernameOrEmail: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono"
                dir="ltr"
                required
              />
            </label>

            <label className="space-y-1 block">
              <span className="text-[11px] font-bold text-slate-600 block">كلمة المرور</span>
              <input
                type="password"
                value={form.password}
                onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono"
                dir="ltr"
                required
              />
            </label>

            <label className="space-y-1 block">
              <span className="text-[11px] font-bold text-slate-600 block">رابط تسجيل الدخول (اختياري)</span>
              <input
                type="url"
                value={form.loginUrl}
                onChange={e => setForm(f => ({ ...f, loginUrl: e.target.value }))}
                placeholder="https://..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono"
                dir="ltr"
              />
            </label>

            <label className="space-y-1 block sm:col-span-2">
              <span className="text-[11px] font-bold text-slate-600 block">ملاحظة التوثيق الثنائي 2FA / رقم الاسترداد</span>
              <input
                type="text"
                value={form.twoFactorNote}
                onChange={e => setForm(f => ({ ...f, twoFactorNote: e.target.value }))}
                placeholder="مثال: كود التحقق يصل على هاتف العميل أو تطبيق Authenticator"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
              />
            </label>

            <label className="space-y-1 block">
              <span className="text-[11px] font-bold text-slate-600 block">ملاحظات إضافية</span>
              <input
                type="text"
                value={form.notes}
                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black cursor-pointer"
            >
              حفظ بالخزنة
            </button>
          </div>
        </form>
      )}

      {/* Filters */}
      <div className="bg-white p-3 rounded-2xl border border-slate-200 flex flex-wrap items-center gap-2 text-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="بحث باسم العميل، المنصة، أو اسم المستخدم..."
            className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
          />
        </div>
        {!fixedClientId && (
          <select
            aria-label="تصفية حسب العميل"
            value={filterClientId}
            onChange={e => setFilterClientId(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold"
          >
            <option value="all">كل العملاء</option>
            {clientRenewals.map(c => (
              <option key={c.id} value={c.id}>{c.company || c.clientName}</option>
            ))}
          </select>
        )}
        <select
          aria-label="تصفية حسب الفئة"
          value={filterCategory}
          onChange={e => setFilterCategory(e.target.value as any)}
          className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-bold"
        >
          <option value="all">كل الفئات</option>
          {Object.entries(CATEGORY_META).map(([k, v]) => (
            <option key={k} value={k}>{v.label}</option>
          ))}
        </select>
      </div>

      {/* Vault List */}
      {loading ? (
        <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-xs text-slate-500">جاري تحميل الخزنة الآمنة...</div>
      ) : filtered.length === 0 ? (
        <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-xs text-slate-500">
          لا توجد حسابات محفوظة في الخزنة مطابقة للبحث.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filtered.map(item => {
            const isRevealed = revealedIds.has(item.id);
            const meta = CATEGORY_META[item.category] || CATEGORY_META.other;
            const safeUrl = sanitizeSafeExternalUrl(item.loginUrl);
            return (
              <div key={item.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5 text-xs shadow-2xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-black text-slate-900">{item.platform}</span>
                      <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${meta.color}`}>{meta.label}</span>
                    </div>
                    <div className="text-[11px] font-bold text-slate-500 mt-0.5">{item.clientName}</div>
                  </div>
                  <div className="flex items-center gap-1">
                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50"
                        title="فتح رابط تسجيل الدخول"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(item.id);
                        setForm({
                          clientId: item.clientId,
                          category: item.category,
                          platform: item.platform,
                          loginUrl: item.loginUrl || '',
                          usernameOrEmail: item.usernameOrEmail,
                          password: item.password,
                          twoFactorNote: item.twoFactorNote || '',
                          notes: item.notes || ''
                        });
                        setShowForm(true);
                      }}
                      className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                      aria-label={`تعديل ${item.platform}`}
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                      aria-label={`حذف ${item.platform}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 bg-slate-50 border border-slate-100 rounded-xl p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold text-slate-500">المستخدم:</span>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono font-bold text-slate-800 truncate" dir="ltr">{item.usernameOrEmail}</span>
                      <button
                        type="button"
                        onClick={() => handleCopy(`${item.id}-u`, item.usernameOrEmail)}
                        className="p-1 rounded hover:bg-slate-200 text-slate-600 cursor-pointer shrink-0"
                        aria-label="نسخ اسم المستخدم"
                      >
                        {copiedKey === `${item.id}-u` ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold text-slate-500">كلمة المرور:</span>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono font-bold text-slate-900 truncate" dir="ltr">
                        {isRevealed ? item.password : '••••••••••'}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleReveal(item.id)}
                        className="p-1 rounded hover:bg-slate-200 text-slate-600 cursor-pointer shrink-0"
                        aria-label={isRevealed ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                      >
                        {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopy(`${item.id}-p`, item.password)}
                        className="p-1 rounded hover:bg-slate-200 text-slate-600 cursor-pointer shrink-0"
                        aria-label="نسخ كلمة المرور"
                      >
                        {copiedKey === `${item.id}-p` ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>

                {(item.twoFactorNote || item.notes) && (
                  <div className="text-[11px] text-slate-500 space-y-0.5">
                    {item.twoFactorNote && <div>🔐 {item.twoFactorNote}</div>}
                    {item.notes && <div>📝 {item.notes}</div>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
