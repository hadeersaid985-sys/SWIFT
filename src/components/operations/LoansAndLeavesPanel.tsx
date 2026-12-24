import React, { useMemo, useState } from 'react';
import {
  Wallet,
  CalendarCheck,
  CheckCircle2,
  XCircle,
  Plus,
  Trash2,
  Clock,
  Receipt
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { useOperations } from '../../context/OperationsContext';
import {
  computeEmployeeLoanSummary,
  getLeaveTypeLabel,
  getMonthlyLoanDeduction
} from '../../utils/operationsSuiteLogic';
import type { LeaveRequestType, LoanAdvanceType } from '../../types/crm';

export const LoansAndLeavesPanel: React.FC<{ subView: 'loans' | 'leaves' }> = ({ subView }) => {
  const { currentUser, isManager, team, monthlyPayrolls } = useCRM();
  const {
    loansAdvances,
    submitLoanAdvance,
    approveLoanAdvance,
    rejectLoanAdvance,
    settleLoanAdvance,
    deleteLoanAdvance,
    leaveRequests,
    submitLeaveRequest,
    approveLeaveRequest,
    rejectLeaveRequest,
    deleteLeaveRequest
  } = useOperations();

  const currentMonth = new Date().toISOString().slice(0, 7);
  const todayStr = new Date().toISOString().slice(0, 10);

  // Loan form state
  const [loanType, setLoanType] = useState<LoanAdvanceType>('loan');
  const [loanAmount, setLoanAmount] = useState('');
  const [loanMonth, setLoanMonth] = useState(currentMonth);
  const [loanMemberId, setLoanMemberId] = useState(currentUser?.id || '');
  const [loanReason, setLoanReason] = useState('');
  const [selectedStatementMemberId, setSelectedStatementMemberId] = useState(currentUser?.id || '');
  const [feedback, setFeedback] = useState<string>('');

  // Leave form state
  const [leaveType, setLeaveType] = useState<LeaveRequestType>('annual_leave');
  const [leaveMemberId, setLeaveMemberId] = useState(currentUser?.id || '');
  const [leaveDate, setLeaveDate] = useState(todayStr);
  const [leaveEndDate, setLeaveEndDate] = useState(todayStr);
  const [leaveHours, setLeaveHours] = useState('2');
  const [leavePaid, setLeavePaid] = useState(true);
  const [leaveReason, setLeaveReason] = useState('');

  const showNotice = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 5000);
  };

  const visibleLoans = useMemo(
    () => (isManager ? loansAdvances : loansAdvances.filter(l => l.memberId === currentUser.id)),
    [isManager, loansAdvances, currentUser.id]
  );

  const visibleLeaves = useMemo(
    () => (isManager ? leaveRequests : leaveRequests.filter(l => l.memberId === currentUser.id)),
    [isManager, leaveRequests, currentUser.id]
  );

  const statementMember =
    team.find(m => m.id === (isManager ? selectedStatementMemberId : currentUser.id)) || currentUser;

  const statementSummary = useMemo(
    () => computeEmployeeLoanSummary(loansAdvances, statementMember.id),
    [loansAdvances, statementMember.id]
  );

  const monthDeduction = useMemo(
    () => getMonthlyLoanDeduction(loansAdvances, statementMember.id, loanMonth),
    [loansAdvances, statementMember.id, loanMonth]
  );

  const matchedPayroll = useMemo(
    () => monthlyPayrolls.find(p => p.memberId === statementMember.id && p.month === loanMonth),
    [monthlyPayrolls, statementMember.id, loanMonth]
  );

  const estimatedBaseSalary = matchedPayroll?.baseSalary ?? (statementMember.salary || 0);
  const estimatedNetAfterLoans = Math.max(
    0,
    (matchedPayroll ? matchedPayroll.netPayable : estimatedBaseSalary) - monthDeduction
  );

  const handleLoanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(loanAmount);
    if (!numeric || numeric <= 0) return;
    const targetMember = team.find(m => m.id === (isManager ? loanMemberId : currentUser.id)) || currentUser;
    submitLoanAdvance({
      memberId: targetMember.id,
      memberName: targetMember.name,
      type: loanType,
      amount: numeric,
      currency: targetMember.salaryCurrency || 'ج.م',
      deductMonth: loanMonth,
      reason: loanReason || (loanType === 'loan' ? 'طلب سلفة' : 'طلب عهدة')
    });
    setLoanAmount('');
    setLoanReason('');
    showNotice('تم إرسال الطلب بنجاح وبانتظار الاعتماد.');
  };

  const handleLeaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveDate) return;
    const targetMember = team.find(m => m.id === (isManager ? leaveMemberId : currentUser.id)) || currentUser;
    const isPerm = leaveType === 'late_permission' || leaveType === 'early_leave';
    submitLeaveRequest({
      memberId: targetMember.id,
      memberName: targetMember.name,
      type: leaveType,
      date: leaveDate,
      endDate: isPerm ? leaveDate : leaveEndDate || leaveDate,
      hours: isPerm ? Number(leaveHours) || 1 : undefined,
      isPaid: leavePaid,
      reason: leaveReason
    });
    setLeaveReason('');
    showNotice('تم تسجيل طلب الإجازة / الإذن وبانتظار الموافقة.');
  };

  const statusBadge = (status: string) => {
    if (status === 'approved') return 'bg-emerald-100 text-emerald-800';
    if (status === 'settled') return 'bg-blue-100 text-blue-800';
    if (status === 'rejected') return 'bg-rose-100 text-rose-800';
    return 'bg-amber-100 text-amber-800';
  };

  const statusLabel = (status: string) => {
    if (status === 'approved') return 'معتمد';
    if (status === 'settled') return 'تم التسوية';
    if (status === 'rejected') return 'مرفوض';
    return 'بانتظار الموافقة';
  };

  if (subView === 'loans') {
    return (
      <div className="space-y-5">
        {feedback && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Submit Loan / Custody Form */}
          <form
            onSubmit={handleLoanSubmit}
            className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3.5 shadow-2xs"
          >
            <div className="flex items-center gap-2 text-slate-900 font-extrabold text-sm">
              <Wallet className="w-4 h-4 text-blue-600" />
              <span>تقديم طلب سلفة أو عهدة</span>
            </div>

            {isManager && (
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">الموظف</label>
                <select
                  value={loanMemberId}
                  onChange={e => setLoanMemberId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold bg-white"
                >
                  {team.map(m => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">النوع</label>
                <select
                  value={loanType}
                  onChange={e => setLoanType(e.target.value as LoanAdvanceType)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold bg-white"
                >
                  <option value="loan">سلفة على المرتب</option>
                  <option value="custody">عهدة مالية</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">المبلغ</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={loanAmount}
                  onChange={e => setLoanAmount(e.target.value)}
                  placeholder="مثال: 1500"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">شهر الخصم من المرتب</label>
              <input
                type="month"
                value={loanMonth}
                onChange={e => setLoanMonth(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">السبب / التفاصيل</label>
              <textarea
                rows={2}
                value={loanReason}
                onChange={e => setLoanReason(e.target.value)}
                placeholder="وضح سبب الطلب..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>إرسال الطلب</span>
            </button>
          </form>

          {/* Employee Statement Card */}
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-slate-900 font-extrabold text-sm">
                <Receipt className="w-4 h-4 text-emerald-600" />
                <span>كشف حساب السُلف والعُهد وخصم شهر {loanMonth}</span>
              </div>
              {isManager && (
                <select
                  value={selectedStatementMemberId}
                  onChange={e => setSelectedStatementMemberId(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-bold bg-white"
                >
                  {team.map(m => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                <div className="text-[11px] font-bold text-slate-500">إجمالي السُلف</div>
                <div className="text-lg font-black text-slate-900 mt-0.5">
                  {statementSummary.totalLoans.toLocaleString()}
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                <div className="text-[11px] font-bold text-slate-500">إجمالي العُهد</div>
                <div className="text-lg font-black text-indigo-700 mt-0.5">
                  {statementSummary.totalCustody.toLocaleString()}
                </div>
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                <div className="text-[11px] font-bold text-amber-800">المتبقي المفتوح</div>
                <div className="text-lg font-black text-amber-900 mt-0.5">
                  {statementSummary.outstandingBalance.toLocaleString()}
                </div>
              </div>
              <div className="bg-rose-50 border border-rose-200 rounded-xl p-3">
                <div className="text-[11px] font-bold text-rose-800">يُخصم هذا الشهر</div>
                <div className="text-lg font-black text-rose-900 mt-0.5">
                  {monthDeduction.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-emerald-900">
                صافي المرتب التقديري بعد خصم السُلف المعتمدة لشهر {loanMonth} ({statementMember.name}):
              </span>
              <span className="font-black text-emerald-950 text-sm">
                {estimatedNetAfterLoans.toLocaleString()} {statementMember.salaryCurrency || 'ج.م'}
              </span>
            </div>

            <div className="overflow-x-auto">
              {visibleLoans.length === 0 ? (
                <div className="text-center py-8 text-xs font-bold text-slate-400">
                  لا توجد طلبات سُلف أو عُهد مسجلة حتى الآن.
                </div>
              ) : (
                <table className="w-full text-xs text-right border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 px-2">الموظف</th>
                      <th className="py-2 px-2">النوع</th>
                      <th className="py-2 px-2">المبلغ</th>
                      <th className="py-2 px-2">شهر الخصم</th>
                      <th className="py-2 px-2">السبب</th>
                      <th className="py-2 px-2">الحالة</th>
                      {isManager && <th className="py-2 px-2">إجراءات</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleLoans.map(item => (
                      <tr key={item.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-2 font-bold text-slate-900">{item.memberName}</td>
                        <td className="py-2.5 px-2">{item.type === 'loan' ? 'سلفة' : 'عهدة'}</td>
                        <td className="py-2.5 px-2 font-bold">
                          {item.amount.toLocaleString()} {item.currency}
                        </td>
                        <td className="py-2.5 px-2 font-mono">{item.deductMonth}</td>
                        <td className="py-2.5 px-2 text-slate-600 max-w-[180px] truncate">{item.reason}</td>
                        <td className="py-2.5 px-2">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${statusBadge(item.status)}`}>
                            {statusLabel(item.status)}
                          </span>
                        </td>
                        {isManager && (
                          <td className="py-2.5 px-2">
                            <div className="flex items-center gap-1">
                              {item.status === 'pending' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      approveLoanAdvance(item.id);
                                      showNotice(`تم اعتماد ${item.type === 'loan' ? 'سلفة' : 'عهدة'} ${item.memberName} وربطها بخصم ${item.deductMonth}.`);
                                    }}
                                    className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer"
                                  >
                                    اعتماد
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => rejectLoanAdvance(item.id)}
                                    className="px-2 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-800 text-[10px] font-bold cursor-pointer"
                                  >
                                    رفض
                                  </button>
                                </>
                              )}
                              {item.status === 'approved' && (
                                <button
                                  type="button"
                                  onClick={() => settleLoanAdvance(item.id)}
                                  className="px-2 py-1 rounded-lg bg-blue-100 hover:bg-blue-200 text-blue-800 text-[10px] font-bold cursor-pointer"
                                >
                                  تسوية
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => deleteLoanAdvance(item.id)}
                                className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                title="حذف"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Submit Leave / Permission Request */}
        <form
          onSubmit={handleLeaveSubmit}
          className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3.5 shadow-2xs"
        >
          <div className="flex items-center gap-2 text-slate-900 font-extrabold text-sm">
            <CalendarCheck className="w-4 h-4 text-indigo-600" />
            <span>تقديم طلب إجازة أو إذن</span>
          </div>

          {isManager && (
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">الموظف</label>
              <select
                value={leaveMemberId}
                onChange={e => setLeaveMemberId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold bg-white"
              >
                {team.map(m => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">نوع الطلب</label>
            <select
              value={leaveType}
              onChange={e => setLeaveType(e.target.value as LeaveRequestType)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold bg-white"
            >
              <option value="annual_leave">إجازة سنوية</option>
              <option value="sick_leave">إجازة مرضية</option>
              <option value="emergency_leave">إجازة عارضة / طارئة</option>
              <option value="late_permission">إذن تأخير</option>
              <option value="early_leave">إذن انصراف مبكر</option>
            </select>
          </div>

          {leaveType === 'late_permission' || leaveType === 'early_leave' ? (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">التاريخ</label>
                <input
                  type="date"
                  required
                  value={leaveDate}
                  onChange={e => setLeaveDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">عدد الساعات</label>
                <input
                  type="number"
                  min={0.5}
                  step={0.5}
                  max={6}
                  value={leaveHours}
                  onChange={e => setLeaveHours(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">من تاريخ</label>
                <input
                  type="date"
                  required
                  value={leaveDate}
                  onChange={e => setLeaveDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">إلى تاريخ</label>
                <input
                  type="date"
                  required
                  value={leaveEndDate}
                  onChange={e => setLeaveEndDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
                />
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={leavePaid}
              onChange={e => setLeavePaid(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>إجازة / إذن مدفوع الأجر (بدون خصم)</span>
          </label>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">السبب</label>
            <textarea
              rows={2}
              value={leaveReason}
              onChange={e => setLeaveReason(e.target.value)}
              placeholder="اكتب سبب الإجازة أو الإذن..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <button
            type="submit"
            className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>إرسال الطلب</span>
          </button>
        </form>

        {/* Leave Requests List */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-slate-900 font-extrabold text-sm">
              <Clock className="w-4 h-4 text-blue-600" />
              <span>سجل الإجازات والأذونات (يُسمّع تلقائياً في الحضور)</span>
            </div>
          </div>

          {visibleLeaves.length === 0 ? (
            <div className="text-center py-10 text-xs font-bold text-slate-400">
              لا توجد طلبات إجازات أو أذونات مسجلة حتى الآن.
            </div>
          ) : (
            <div className="space-y-3">
              {visibleLeaves.map(req => (
                <div
                  key={req.id}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-slate-900">{req.memberName}</span>
                      <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                        {getLeaveTypeLabel(req.type)}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${statusBadge(req.status)}`}>
                        {statusLabel(req.status)}
                      </span>
                      {req.syncedToAttendance && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                          مربوط بالحضور ✓
                        </span>
                      )}
                    </div>
                    <div className="text-slate-600 font-semibold">
                      التاريخ: <span className="font-mono text-slate-800">{req.date}</span>
                      {req.endDate && req.endDate !== req.date && (
                        <> ← <span className="font-mono text-slate-800">{req.endDate}</span></>
                      )}
                      {req.hours ? ` • (${req.hours} ساعة)` : ''}
                      {' • '}
                      {req.isPaid ? 'بدون خصم' : 'يُراجع بالخصم'}
                    </div>
                    {req.reason && <div className="text-slate-500">{req.reason}</div>}
                  </div>

                  {isManager && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {req.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              approveLeaveRequest(req.id);
                              showNotice(`تم اعتماد طلب ${req.memberName} وتحديث سجل الحضور تلقائياً.`);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>اعتماد ومزامنة</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => rejectLeaveRequest(req.id)}
                            className="px-3 py-1.5 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>رفض</span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => deleteLeaveRequest(req.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                        title="حذف"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
