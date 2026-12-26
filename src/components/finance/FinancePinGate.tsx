import React, { useEffect, useState } from 'react';
import { Lock, ShieldCheck, KeyRound, Eye, EyeOff, CheckCircle2, AlertCircle } from 'lucide-react';
import { apiUrl } from '../../utils/apiConfig';
import { useCRM } from '../../context/CRMContext';

const FINANCE_PIN_STORAGE_KEY = 'swiftmynd_finance_pin_unlocked';
const FINANCE_LOCK_EVENT = 'swiftmynd:finance-vault-lock';

let memoryVaultToken = '';

export function getFinanceVaultToken(): string {
  return memoryVaultToken;
}

export function setFinanceVaultToken(token: string): void {
  memoryVaultToken = typeof token === 'string' ? token : '';
}

export function lockFinanceVault(): void {
  const prev = memoryVaultToken;
  memoryVaultToken = '';
  try {
    sessionStorage.removeItem(FINANCE_PIN_STORAGE_KEY);
    if (prev) {
      fetch(apiUrl('/api/finance/pin/lock'), {
        method: 'POST',
        headers: { 'X-Vault-Token': prev }
      }).catch(() => {});
    }
    window.dispatchEvent(new CustomEvent(FINANCE_LOCK_EVENT));
  } catch {}
}

interface FinancePinGateProps {
  children: React.ReactNode;
  title?: string;
}

export const FinancePinGate: React.FC<FinancePinGateProps> = ({
  children,
  title = 'الخزنة المالية والمرتبات'
}) => {
  const { currentUser, isStrictAdmin } = useCRM();

  const [unlocked, setUnlocked] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(FINANCE_PIN_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [usingDefaultHint, setUsingDefaultHint] = useState(false);

  // Change PIN form state
  const [showChangePin, setShowChangePin] = useState(false);
  const [currentPinForChange, setCurrentPinForChange] = useState('');
  const [newPinValue, setNewPinValue] = useState('');
  const [confirmPinValue, setConfirmPinValue] = useState('');
  const [changeStatus, setChangeStatus] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [changing, setChanging] = useState(false);

  useEffect(() => {
    const onLock = () => {
      setUnlocked(false);
      setPin('');
      setError('');
    };
    window.addEventListener(FINANCE_LOCK_EVENT, onLock);
    return () => window.removeEventListener(FINANCE_LOCK_EVENT, onLock);
  }, []);

  if (!isStrictAdmin) {
    return (
      <div className="p-8 text-center max-w-md mx-auto my-12 bg-white rounded-3xl border border-rose-200 shadow-sm">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mb-3">
          <Lock className="w-7 h-7" />
        </div>
        <h2 className="text-base font-black text-slate-900">قسم سري للأدمن فقط</h2>
        <p className="text-xs text-slate-500 mt-1.5">
          ليس لديك صلاحية للوصول إلى البيانات المالية أو المرتبات.
        </p>
      </div>
    );
  }

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim()) {
      setError('أدخل الرقم السري أولاً');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const resp = await fetch(apiUrl('/api/finance/pin/verify'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actorId: currentUser?.id, pin: pin.trim() })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.ok) {
        setError(data?.error || 'الرمز السري غير صحيح');
        return;
      }
      if (typeof data.vaultToken === 'string') {
        setFinanceVaultToken(data.vaultToken);
      }
      try {
        sessionStorage.setItem(FINANCE_PIN_STORAGE_KEY, 'true');
      } catch {}
      setUsingDefaultHint(Boolean(data.usingDefaultPin));
      setUnlocked(true);
      setPin('');
    } catch {
      setError('تعذر الاتصال بالخادم للتحقق من الرقم السري');
    } finally {
      setLoading(false);
    }
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangeStatus(null);
    if (!currentPinForChange.trim() || !newPinValue.trim()) {
      setChangeStatus({ type: 'err', msg: 'أدخل الرمز الحالي والرمز الجديد' });
      return;
    }
    if (newPinValue.trim().length < 4 || newPinValue.trim().length > 12) {
      setChangeStatus({ type: 'err', msg: 'الرمز الجديد يجب أن يكون بين 4 و 12 خانة' });
      return;
    }
    if (newPinValue.trim() !== confirmPinValue.trim()) {
      setChangeStatus({ type: 'err', msg: 'تأكيد الرمز الجديد غير متطابق' });
      return;
    }
    setChanging(true);
    try {
      const resp = await fetch(apiUrl('/api/finance/pin/update'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actorId: currentUser?.id,
          actorName: currentUser?.name,
          currentPin: currentPinForChange.trim(),
          newPin: newPinValue.trim()
        })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.ok) {
        setChangeStatus({ type: 'err', msg: data?.error || 'تعذر تغيير الرمز السري' });
        return;
      }
      setChangeStatus({ type: 'ok', msg: 'تم تغيير الرقم السري وحفظه بشكل مشفر ✅' });
      setCurrentPinForChange('');
      setNewPinValue('');
      setConfirmPinValue('');
      setUsingDefaultHint(false);
    } catch {
      setChangeStatus({ type: 'err', msg: 'تعذر الاتصال بالخادم' });
    } finally {
      setChanging(false);
    }
  };

  if (unlocked) {
    return (
      <div className="space-y-3">
        {usingDefaultHint && (
          <div className="mx-3 sm:mx-5 mt-3 p-3 rounded-2xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-amber-900">
              تذكير أمني: الخزنة تستخدم حالياً رمز الأدمن الافتراضي — يُنصح بتعيين رقم سري مخصص.
            </span>
            <button
              type="button"
              onClick={() => setShowChangePin(v => !v)}
              className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold cursor-pointer"
            >
              تغيير الرمز السري
            </button>
          </div>
        )}
        {showChangePin && (
          <form
            onSubmit={handleChangePin}
            className="mx-3 sm:mx-5 p-4 rounded-2xl bg-white border border-indigo-200 shadow-sm space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <h4 className="font-black text-slate-900 flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-indigo-600" />
                تغيير الرقم السري للخزنة المالية
              </h4>
              <button
                type="button"
                onClick={() => setShowChangePin(false)}
                className="text-slate-400 hover:text-slate-700 font-bold cursor-pointer"
              >
                إغلاق
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="password"
                value={currentPinForChange}
                onChange={e => setCurrentPinForChange(e.target.value)}
                placeholder="الرمز الحالي"
                className="px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-bold"
              />
              <input
                type="password"
                value={newPinValue}
                onChange={e => setNewPinValue(e.target.value)}
                placeholder="الرمز الجديد (4-12 خانة)"
                className="px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-bold"
              />
              <input
                type="password"
                value={confirmPinValue}
                onChange={e => setConfirmPinValue(e.target.value)}
                placeholder="تأكيد الرمز الجديد"
                className="px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-bold"
              />
            </div>
            {changeStatus && (
              <div
                className={`p-2.5 rounded-xl font-bold flex items-center gap-1.5 ${
                  changeStatus.type === 'ok'
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-rose-50 text-rose-700'
                }`}
              >
                {changeStatus.type === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <AlertCircle className="w-4 h-4" />
                )}
                <span>{changeStatus.msg}</span>
              </div>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={changing}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-xl font-black cursor-pointer"
              >
                {changing ? 'جاري الحفظ...' : 'حفظ الرمز الجديد'}
              </button>
            </div>
          </form>
        )}
        {children}
      </div>
    );
  }

  return (
    <div className="min-h-[70vh] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-xl overflow-hidden">
        <div className="p-6 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white text-center">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center mb-3">
            <Lock className="w-8 h-8 text-amber-300" />
          </div>
          <h2 className="text-lg font-black">{title}</h2>
          <p className="text-xs text-slate-300 mt-1">
            حماية إضافية برقم سري للأدمن فقط — لا تظهر هذه البيانات إلا بعد إدخال الرمز.
          </p>
        </div>

        <form onSubmit={handleVerify} className="p-6 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-black text-slate-700 block">
              أدخل الرقم السري للخزنة المالية (PIN)
            </label>
            <div className="relative">
              <input
                type={showPin ? 'text' : 'password'}
                inputMode="numeric"
                autoFocus
                value={pin}
                onChange={e => setPin(e.target.value)}
                placeholder="••••"
                className="w-full px-4 py-3 pl-11 rounded-2xl border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none text-center text-lg font-mono tracking-widest bg-slate-50"
              />
              <button
                type="button"
                onClick={() => setShowPin(v => !v)}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="إظهار أو إخفاء الرمز"
              >
                {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-black text-sm shadow-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{loading ? 'جاري التحقق...' : 'فتح الخزنة المالية'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowChangePin(v => !v)}
            className="w-full text-center text-xs font-bold text-slate-500 hover:text-indigo-600 cursor-pointer"
          >
            {showChangePin ? 'إخفاء تغيير الرقم السري' : 'تغيير الرقم السري للخزنة'}
          </button>

          {showChangePin && (
            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <input
                type="password"
                value={currentPinForChange}
                onChange={e => setCurrentPinForChange(e.target.value)}
                placeholder="الرمز الحالي"
                className="w-full px-3 py-2 text-xs font-bold border border-slate-200 rounded-xl bg-slate-50"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="password"
                  value={newPinValue}
                  onChange={e => setNewPinValue(e.target.value)}
                  placeholder="الرمز الجديد"
                  className="px-3 py-2 text-xs font-bold border border-slate-200 rounded-xl bg-slate-50"
                />
                <input
                  type="password"
                  value={confirmPinValue}
                  onChange={e => setConfirmPinValue(e.target.value)}
                  placeholder="تأكيد الرمز"
                  className="px-3 py-2 text-xs font-bold border border-slate-200 rounded-xl bg-slate-50"
                />
              </div>
              {changeStatus && (
                <div
                  className={`p-2 rounded-xl text-[11px] font-bold ${
                    changeStatus.type === 'ok'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  {changeStatus.msg}
                </div>
              )}
              <button
                type="button"
                disabled={changing}
                onClick={handleChangePin}
                className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
              >
                {changing ? 'جاري التحديث...' : 'حفظ الرمز الجديد'}
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
