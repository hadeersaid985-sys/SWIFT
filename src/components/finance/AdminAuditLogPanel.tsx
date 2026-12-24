import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { History, RefreshCw, Search, Shield } from 'lucide-react';
import { AdminAuditLogEntry } from '../../types/crm';
import { apiUrl } from '../../utils/apiConfig';
import { useCRM } from '../../context/CRMContext';

const CATEGORY_META: Record<AdminAuditLogEntry['category'], { label: string; className: string }> = {
  finance: { label: 'مالية وعقود', className: 'bg-indigo-100 text-indigo-800' },
  salary: { label: 'مرتبات', className: 'bg-blue-100 text-blue-800' },
  installment: { label: 'أقساط ودفعات', className: 'bg-emerald-100 text-emerald-800' },
  expense: { label: 'مصروفات', className: 'bg-rose-100 text-rose-800' },
  commission: { label: 'عمولات سيلز', className: 'bg-amber-100 text-amber-800' },
  task_date: { label: 'مواعيد تاسكات', className: 'bg-violet-100 text-violet-800' },
  pin: { label: 'قفل PIN', className: 'bg-slate-200 text-slate-800' }
};

export const AdminAuditLogPanel: React.FC = () => {
  const { currentUser, isStrictAdmin, adminAuditLogs } = useCRM();
  const [serverLogs, setServerLogs] = useState<AdminAuditLogEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const fetchLogs = useCallback(async () => {
    if (!isStrictAdmin || !currentUser?.id) return;
    setLoading(true);
    try {
      const resp = await fetch(
        apiUrl(`/api/audit-logs?actorId=${encodeURIComponent(currentUser.id)}`)
      );
      if (resp.ok) {
        const data = await resp.json();
        if (Array.isArray(data?.logs)) {
          setServerLogs(data.logs);
        }
      }
    } catch {}
    finally {
      setLoading(false);
    }
  }, [isStrictAdmin, currentUser?.id]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const mergedLogs = useMemo(() => {
    const map = new Map<string, AdminAuditLogEntry>();
    [...adminAuditLogs, ...serverLogs].forEach(entry => {
      if (entry && entry.id) map.set(entry.id, entry);
    });
    return Array.from(map.values()).sort((a, b) =>
      (b.timestamp || '').localeCompare(a.timestamp || '')
    );
  }, [adminAuditLogs, serverLogs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mergedLogs.filter(entry => {
      if (categoryFilter !== 'all' && entry.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        (entry.action || '').toLowerCase().includes(q) ||
        (entry.targetName || '').toLowerCase().includes(q) ||
        (entry.actorName || '').toLowerCase().includes(q) ||
        (entry.beforeValue || '').toLowerCase().includes(q) ||
        (entry.afterValue || '').toLowerCase().includes(q) ||
        (entry.summary || '').toLowerCase().includes(q)
      );
    });
  }, [mergedLogs, search, categoryFilter]);

  const formatTimestamp = (iso: string) => {
    try {
      return new Date(iso).toLocaleString('ar-EG', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return iso;
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <History className="w-4 h-4 text-slate-800" />
            <span>سجل تعديلات الأدمن (Audit Log 🔒)</span>
          </h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            توثيق كل تعديل مالي أو راتب أو قسط أو مصروف أو عمولة أو تغيير مواعيد التاسكات (من قام به، متى، قبل → بعد).
          </p>
        </div>

        <button
          type="button"
          onClick={fetchLogs}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer self-start lg:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>تحديث السجل</span>
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white p-3 rounded-2xl border border-slate-200/80 space-y-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="بحث باسم العميل، الموظف، الإجراء، أو القيمة..."
            className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
              categoryFilter === 'all' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            الكل ({mergedLogs.length})
          </button>
          {Object.entries(CATEGORY_META).map(([key, meta]) => (
            <button
              key={key}
              type="button"
              onClick={() => setCategoryFilter(key)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                categoryFilter === key ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {meta.label}
            </button>
          ))}
        </div>
      </div>

      {/* Log Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-right text-xs">
            <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
              <tr>
                <th className="py-3 px-3">التاريخ والوقت</th>
                <th className="py-3 px-3">بواسطة</th>
                <th className="py-3 px-3">التصنيف</th>
                <th className="py-3 px-3">الإجراء</th>
                <th className="py-3 px-3">العنصر</th>
                <th className="py-3 px-3">قبل ← بعد</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400 font-semibold">
                    <Shield className="w-7 h-7 mx-auto mb-1.5 text-slate-300" />
                    لا توجد تعديلات مسجلة مطابقة للبحث حالياً.
                  </td>
                </tr>
              ) : (
                filtered.map(entry => {
                  const meta = CATEGORY_META[entry.category] || CATEGORY_META.finance;
                  return (
                    <tr key={entry.id} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        {formatTimestamp(entry.timestamp)}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-slate-900 whitespace-nowrap">
                        {entry.actorName}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${meta.className}`}>
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-bold text-slate-800">{entry.action}</td>
                      <td className="py-2.5 px-3 text-slate-700 font-semibold">{entry.targetName}</td>
                      <td className="py-2.5 px-3 text-[11px]">
                        {entry.beforeValue && (
                          <div className="text-rose-700 line-through font-mono">{entry.beforeValue}</div>
                        )}
                        {entry.afterValue && (
                          <div className="text-emerald-700 font-bold font-mono">{entry.afterValue}</div>
                        )}
                        {entry.summary && (
                          <div className="text-slate-500 mt-0.5">{entry.summary}</div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
