import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import {
  ClientOffboardingRecord,
  ClientQuote,
  ClientRenewal,
  CompanySubscription,
  EmployeeLoanAdvance,
  ExpenseBudgetLimit,
  LeavePermissionRequest,
  OffboardingChecklistItem,
  QuoteLineItem
} from '../types/crm';
import { useCRM, safeStorage } from './CRMContext';
import {
  buildDefaultOffboardingItems,
  buildQuoteInstallments,
  computeQuoteTotals,
  expandLeaveRequestToDates,
  getLeaveTypeLabel,
  isPermissionRequest
} from '../utils/operationsSuiteLogic';

const OPS_STORAGE_KEYS = {
  loans: 'swiftmynd_ops_loans_v1',
  leaves: 'swiftmynd_ops_leaves_v1',
  quotes: 'swiftmynd_ops_quotes_v1',
  budgets: 'swiftmynd_ops_budgets_v1',
  subscriptions: 'swiftmynd_ops_subscriptions_v1',
  offboarding: 'swiftmynd_ops_offboarding_v1'
};

function loadJsonArray<T>(key: string): T[] {
  try {
    const raw = safeStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export interface OperationsContextType {
  // 1. Loans & Custody Advances
  loansAdvances: EmployeeLoanAdvance[];
  submitLoanAdvance: (input: {
    memberId: string;
    memberName: string;
    type: EmployeeLoanAdvance['type'];
    amount: number;
    currency: string;
    deductMonth: string;
    reason: string;
  }) => void;
  approveLoanAdvance: (id: string, note?: string) => void;
  rejectLoanAdvance: (id: string, note?: string) => void;
  settleLoanAdvance: (id: string, amount?: number) => void;
  deleteLoanAdvance: (id: string) => void;

  // 2. Leave & Permission Requests
  leaveRequests: LeavePermissionRequest[];
  submitLeaveRequest: (input: {
    memberId: string;
    memberName: string;
    type: LeavePermissionRequest['type'];
    date: string;
    endDate?: string;
    hours?: number;
    isPaid: boolean;
    reason: string;
  }) => void;
  approveLeaveRequest: (id: string, adminNote?: string) => void;
  rejectLeaveRequest: (id: string, adminNote?: string) => void;
  deleteLeaveRequest: (id: string) => void;

  // 3. Client Quotes (PDF + Convert to Contract)
  clientQuotes: ClientQuote[];
  createQuote: (input: {
    clientName: string;
    companyName: string;
    phone?: string;
    whatsappNumber?: string;
    email?: string;
    serviceName: string;
    planCycle: ClientRenewal['planCycle'];
    installmentCount: number;
    currency: string;
    items: QuoteLineItem[];
    discountAmount: number;
    validUntil: string;
    paymentTerms: string;
    notes?: string;
  }) => ClientQuote;
  updateQuoteStatus: (id: string, status: ClientQuote['status']) => void;
  deleteQuote: (id: string) => void;
  convertQuoteToContract: (id: string) => { success: boolean; message: string };

  // 4. Expense Budget Limits
  expenseBudgets: ExpenseBudgetLimit[];
  saveExpenseBudget: (category: string, monthlyLimit: number, currency?: string, threshold?: number) => void;
  deleteExpenseBudget: (category: string) => void;

  // 5. Company Subscriptions & Tools
  companySubscriptions: CompanySubscription[];
  addSubscription: (input: Omit<CompanySubscription, 'id' | 'createdAt' | 'updatedAt'>) => void;
  updateSubscription: (id: string, updates: Partial<CompanySubscription>) => void;
  deleteSubscription: (id: string) => void;

  // 6. Client Offboarding Checklists
  offboardingRecords: ClientOffboardingRecord[];
  startClientOffboarding: (clientId: string) => ClientOffboardingRecord | null;
  toggleOffboardingItem: (recordId: string, itemId: string) => void;
  addCustomOffboardingItem: (recordId: string, label: string) => void;
  closeOpenTasksForClient: (clientId: string, recordId: string) => number;
  completeOffboardingAndSuspend: (recordId: string, finalNote?: string) => void;
  deleteOffboardingRecord: (recordId: string) => void;
}

const OperationsContext = createContext<OperationsContextType | undefined>(undefined);

export const OperationsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    currentUser,
    attendanceRecords,
    recordAttendance,
    updateAttendanceRecord,
    addClientRenewal,
    updateClientRenewal,
    addClientFinancialContract,
    addTask,
    updateTask,
    tasks,
    clientRenewals,
    clientFinancialContracts
  } = useCRM();

  const [loansAdvances, setLoansAdvances] = useState<EmployeeLoanAdvance[]>(() =>
    loadJsonArray<EmployeeLoanAdvance>(OPS_STORAGE_KEYS.loans)
  );
  const [leaveRequests, setLeaveRequests] = useState<LeavePermissionRequest[]>(() =>
    loadJsonArray<LeavePermissionRequest>(OPS_STORAGE_KEYS.leaves)
  );
  const [clientQuotes, setClientQuotes] = useState<ClientQuote[]>(() =>
    loadJsonArray<ClientQuote>(OPS_STORAGE_KEYS.quotes)
  );
  const [expenseBudgets, setExpenseBudgets] = useState<ExpenseBudgetLimit[]>(() =>
    loadJsonArray<ExpenseBudgetLimit>(OPS_STORAGE_KEYS.budgets)
  );
  const [companySubscriptions, setCompanySubscriptions] = useState<CompanySubscription[]>(() =>
    loadJsonArray<CompanySubscription>(OPS_STORAGE_KEYS.subscriptions)
  );
  const [offboardingRecords, setOffboardingRecords] = useState<ClientOffboardingRecord[]>(() =>
    loadJsonArray<ClientOffboardingRecord>(OPS_STORAGE_KEYS.offboarding)
  );

  useEffect(() => {
    safeStorage.setItem(OPS_STORAGE_KEYS.loans, JSON.stringify(loansAdvances));
  }, [loansAdvances]);

  useEffect(() => {
    safeStorage.setItem(OPS_STORAGE_KEYS.leaves, JSON.stringify(leaveRequests));
  }, [leaveRequests]);

  useEffect(() => {
    safeStorage.setItem(OPS_STORAGE_KEYS.quotes, JSON.stringify(clientQuotes));
  }, [clientQuotes]);

  useEffect(() => {
    safeStorage.setItem(OPS_STORAGE_KEYS.budgets, JSON.stringify(expenseBudgets));
  }, [expenseBudgets]);

  useEffect(() => {
    safeStorage.setItem(OPS_STORAGE_KEYS.subscriptions, JSON.stringify(companySubscriptions));
  }, [companySubscriptions]);

  useEffect(() => {
    safeStorage.setItem(OPS_STORAGE_KEYS.offboarding, JSON.stringify(offboardingRecords));
  }, [offboardingRecords]);

  // ---------- 1. Loans & Custody ----------
  const submitLoanAdvance: OperationsContextType['submitLoanAdvance'] = useCallback(input => {
    const now = new Date().toISOString();
    const record: EmployeeLoanAdvance = {
      id: makeId('loan'),
      memberId: input.memberId,
      memberName: input.memberName,
      type: input.type,
      amount: Math.max(0, Number(input.amount) || 0),
      settledAmount: 0,
      currency: input.currency || 'ج.م',
      deductMonth: input.deductMonth,
      requestDate: now.slice(0, 10),
      reason: input.reason.trim(),
      status: 'pending',
      createdAt: now,
      updatedAt: now
    };
    setLoansAdvances(prev => [record, ...prev]);
  }, []);

  const approveLoanAdvance = useCallback(
    (id: string, note?: string) => {
      const now = new Date().toISOString();
      setLoansAdvances(prev =>
        prev.map(item =>
          item.id === id
            ? {
                ...item,
                status: 'approved',
                approvedById: currentUser?.id,
                approvedByName: currentUser?.name,
                approvedAt: now,
                notes: note ?? item.notes,
                updatedAt: now
              }
            : item
        )
      );
    },
    [currentUser]
  );

  const rejectLoanAdvance = useCallback(
    (id: string, note?: string) => {
      const now = new Date().toISOString();
      setLoansAdvances(prev =>
        prev.map(item =>
          item.id === id
            ? {
                ...item,
                status: 'rejected',
                approvedById: currentUser?.id,
                approvedByName: currentUser?.name,
                approvedAt: now,
                notes: note ?? item.notes,
                updatedAt: now
              }
            : item
        )
      );
    },
    [currentUser]
  );

  const settleLoanAdvance = useCallback((id: string, amount?: number) => {
    const now = new Date().toISOString();
    setLoansAdvances(prev =>
      prev.map(item => {
        if (item.id !== id) return item;
        const nextSettled =
          typeof amount === 'number'
            ? Math.min(item.amount, Math.max(0, item.settledAmount + amount))
            : item.amount;
        return {
          ...item,
          settledAmount: nextSettled,
          status: nextSettled >= item.amount ? 'settled' : item.status,
          updatedAt: now
        };
      })
    );
  }, []);

  const deleteLoanAdvance = useCallback((id: string) => {
    setLoansAdvances(prev => prev.filter(item => item.id !== id));
  }, []);

  // ---------- 2. Leave & Permission Requests (Auto-synced to Attendance) ----------
  const submitLeaveRequest: OperationsContextType['submitLeaveRequest'] = useCallback(input => {
    const now = new Date().toISOString();
    const record: LeavePermissionRequest = {
      id: makeId('leave'),
      memberId: input.memberId,
      memberName: input.memberName,
      type: input.type,
      date: input.date,
      endDate: input.endDate || input.date,
      hours: input.hours,
      isPaid: input.isPaid,
      reason: input.reason.trim(),
      status: 'pending',
      syncedToAttendance: false,
      createdAt: now,
      updatedAt: now
    };
    setLeaveRequests(prev => [record, ...prev]);
  }, []);

  const approveLeaveRequest = useCallback(
    (id: string, adminNote?: string) => {
      const target = leaveRequests.find(r => r.id === id);
      if (!target) return;

      const dates = expandLeaveRequestToDates(target);
      const label = getLeaveTypeLabel(target.type);
      const isPerm = isPermissionRequest(target.type);

      for (const dateStr of dates) {
        const existing = attendanceRecords.find(
          a => a.memberId === target.memberId && a.date === dateStr
        );
        const autoNote = `${label} معتمد (${target.reason || 'بدون سبب إضافي'})`;
        if (existing) {
          updateAttendanceRecord(existing.id, {
            status: isPerm ? existing.status : 'leave',
            lateMinutes: isPerm ? 0 : existing.lateMinutes,
            isExcused: true,
            notes: autoNote
          });
        } else {
          recordAttendance({
            memberId: target.memberId,
            memberName: target.memberName,
            date: dateStr,
            status: isPerm ? 'present' : 'leave',
            lateMinutes: 0,
            isExcused: true,
            notes: autoNote
          });
        }
      }

      const now = new Date().toISOString();
      setLeaveRequests(prev =>
        prev.map(item =>
          item.id === id
            ? {
                ...item,
                status: 'approved',
                approvedById: currentUser?.id,
                approvedByName: currentUser?.name,
                approvedAt: now,
                adminNote: adminNote ?? item.adminNote,
                syncedToAttendance: true,
                updatedAt: now
              }
            : item
        )
      );
    },
    [leaveRequests, attendanceRecords, recordAttendance, updateAttendanceRecord, currentUser]
  );

  const rejectLeaveRequest = useCallback(
    (id: string, adminNote?: string) => {
      const now = new Date().toISOString();
      setLeaveRequests(prev =>
        prev.map(item =>
          item.id === id
            ? {
                ...item,
                status: 'rejected',
                approvedById: currentUser?.id,
                approvedByName: currentUser?.name,
                approvedAt: now,
                adminNote: adminNote ?? item.adminNote,
                updatedAt: now
              }
            : item
        )
      );
    },
    [currentUser]
  );

  const deleteLeaveRequest = useCallback((id: string) => {
    setLeaveRequests(prev => prev.filter(item => item.id !== id));
  }, []);

  // ---------- 3. Client Quotes (PDF + Convert to Contract) ----------
  const createQuote: OperationsContextType['createQuote'] = useCallback(
    input => {
      const now = new Date().toISOString();
      const { subtotal, discount, totalAmount } = computeQuoteTotals(input.items, input.discountAmount);
      const seq = String(clientQuotes.length + 1).padStart(3, '0');
      const year = now.slice(0, 4);
      const quote: ClientQuote = {
        id: makeId('qt'),
        quoteNumber: `QT-${year}-${seq}`,
        clientName: input.clientName.trim(),
        companyName: input.companyName.trim() || input.clientName.trim(),
        phone: input.phone?.trim(),
        whatsappNumber: input.whatsappNumber?.trim() || input.phone?.trim(),
        email: input.email?.trim(),
        serviceName: input.serviceName.trim(),
        planCycle: input.planCycle,
        installmentCount: Math.max(1, input.installmentCount || 1),
        currency: input.currency || 'ج.م',
        items: input.items,
        discountAmount: discount,
        subtotal,
        totalAmount,
        validUntil: input.validUntil,
        paymentTerms: input.paymentTerms.trim(),
        notes: input.notes?.trim(),
        status: 'draft',
        createdById: currentUser?.id,
        createdByName: currentUser?.name,
        createdAt: now,
        updatedAt: now
      };
      setClientQuotes(prev => [quote, ...prev]);
      return quote;
    },
    [clientQuotes.length, currentUser]
  );

  const updateQuoteStatus = useCallback((id: string, status: ClientQuote['status']) => {
    const now = new Date().toISOString();
    setClientQuotes(prev =>
      prev.map(q => (q.id === id ? { ...q, status, updatedAt: now } : q))
    );
  }, []);

  const deleteQuote = useCallback((id: string) => {
    setClientQuotes(prev => prev.filter(q => q.id !== id));
  }, []);

  const convertQuoteToContract = useCallback(
    (id: string): { success: boolean; message: string } => {
      const quote = clientQuotes.find(q => q.id === id);
      if (!quote) {
        return { success: false, message: 'لم يتم العثور على عرض السعر.' };
      }
      if (quote.status === 'converted') {
        return { success: false, message: 'تم تحويل عرض السعر هذا إلى عقد بالفعل.' };
      }

      const today = new Date().toISOString().slice(0, 10);
      const nextMonth = new Date();
      nextMonth.setMonth(nextMonth.getMonth() + (quote.planCycle === 'سنوي' ? 12 : quote.planCycle === 'نصف سنوي' ? 6 : quote.planCycle === 'ربع سنوي' ? 3 : 1));
      const renewalDate = nextMonth.toISOString().slice(0, 10);

      // 1) Create Client Renewal record
      addClientRenewal({
        clientName: quote.clientName,
        company: quote.companyName || quote.clientName,
        phone: quote.phone || '',
        whatsappNumber: quote.whatsappNumber || quote.phone || '',
        email: quote.email,
        serviceName: quote.serviceName,
        planCycle: quote.planCycle,
        amount: quote.totalAmount,
        currency: quote.currency,
        startDate: today,
        renewalDate,
        status: 'active',
        firstSubscribedAt: new Date().toISOString(),
        notes: `تم التحويل تلقائياً من عرض السعر رقم ${quote.quoteNumber}`,
        accountManagerId: currentUser?.id,
        accountManagerName: currentUser?.name
      });

      // 2) Create Financial Contract with installments
      const installments = buildQuoteInstallments(
        quote.totalAmount,
        quote.installmentCount,
        today
      );
      addClientFinancialContract({
        clientId: `qt-client-${quote.id}`,
        clientName: quote.clientName,
        companyName: quote.companyName || quote.clientName,
        serviceTitle: quote.serviceName,
        contractTotalValue: quote.totalAmount,
        currency: quote.currency,
        totalPaidAmount: 0,
        contractStartDate: today,
        contractEndDate: renewalDate,
        nextPaymentDueDate: installments[0]?.dueDate || today,
        paymentPlan:
          quote.installmentCount === 1
            ? 'دفعة واحدة'
            : quote.installmentCount === 2
            ? 'دفعتين'
            : 'أقساط شهرية',
        installmentCount: quote.installmentCount,
        installments,
        paymentStatus: 'متبقي مبالغ',
        phone: quote.phone,
        whatsappNumber: quote.whatsappNumber || quote.phone,
        notes: `عقد منشأ تلقائياً من عرض السعر ${quote.quoteNumber} — ${quote.paymentTerms}`
      });

      // 3) Create starter tasks for each quote line item
      const due = new Date();
      due.setDate(due.getDate() + 7);
      const dueStr = due.toISOString().slice(0, 10);

      for (const item of quote.items) {
        addTask({
          title: `${item.title} — ${quote.clientName}`,
          description: item.description || `مهمة تم إنشاؤها تلقائياً من عرض السعر ${quote.quoteNumber} (الكمية: ${item.quantity})`,
          assignedToId: currentUser?.id || 'user-1',
          priority: 'medium',
          status: 'todo',
          dueDate: dueStr,
          category: 'تسويق',
          clientName: quote.clientName,
          company: quote.companyName,
          timeLogs: [],
          subtasks: []
        });
      }

      const now = new Date().toISOString();
      setClientQuotes(prev =>
        prev.map(q =>
          q.id === id ? { ...q, status: 'converted', updatedAt: now } : q
        )
      );

      return {
        success: true,
        message: `تم تحويل ${quote.quoteNumber} بنجاح إلى عميل نشط + ملف مالي بجدول ${installments.length} أقساط + ${quote.items.length} مهام عمل.`
      };
    },
    [clientQuotes, addClientRenewal, addClientFinancialContract, addTask, currentUser]
  );

  // ---------- 4. Expense Budget Limits ----------
  const saveExpenseBudget = useCallback(
    (category: string, monthlyLimit: number, currency = 'ج.م', threshold = 80) => {
      const now = new Date().toISOString();
      setExpenseBudgets(prev => {
        const exists = prev.find(b => b.category === category);
        if (exists) {
          return prev.map(b =>
            b.category === category
              ? {
                  ...b,
                  monthlyLimit: Math.max(0, monthlyLimit),
                  currency,
                  alertThresholdPercent: threshold,
                  updatedAt: now
                }
              : b
          );
        }
        return [
          ...prev,
          {
            id: makeId('bgt'),
            category,
            monthlyLimit: Math.max(0, monthlyLimit),
            currency,
            alertThresholdPercent: threshold,
            updatedAt: now
          }
        ];
      });
    },
    []
  );

  const deleteExpenseBudget = useCallback((category: string) => {
    setExpenseBudgets(prev => prev.filter(b => b.category !== category));
  }, []);

  // ---------- 5. Company Subscriptions ----------
  const addSubscription: OperationsContextType['addSubscription'] = useCallback(input => {
    const now = new Date().toISOString();
    const record: CompanySubscription = {
      ...input,
      id: makeId('sub'),
      createdAt: now,
      updatedAt: now
    };
    setCompanySubscriptions(prev => [record, ...prev]);
  }, []);

  const updateSubscription = useCallback((id: string, updates: Partial<CompanySubscription>) => {
    const now = new Date().toISOString();
    setCompanySubscriptions(prev =>
      prev.map(s => (s.id === id ? { ...s, ...updates, updatedAt: now } : s))
    );
  }, []);

  const deleteSubscription = useCallback((id: string) => {
    setCompanySubscriptions(prev => prev.filter(s => s.id !== id));
  }, []);

  // ---------- 6. Client Offboarding ----------
  const startClientOffboarding = useCallback(
    (clientId: string): ClientOffboardingRecord | null => {
      const existing = offboardingRecords.find(r => r.clientId === clientId && r.status === 'in_progress');
      if (existing) return existing;

      const client = clientRenewals.find(c => c.id === clientId);
      if (!client) return null;

      const lowerName = (client.clientName || '').trim().toLowerCase();
      const openTasksCount = tasks.filter(
        t =>
          t.status !== 'completed' &&
          ((t.clientRenewalId && t.clientRenewalId === client.id) ||
            (lowerName && (t.clientName || t.relatedTo?.name || '').trim().toLowerCase() === lowerName))
      ).length;

      const contract = clientFinancialContracts.find(
        c => c.clientId === client.id || (lowerName && (c.clientName || '').trim().toLowerCase() === lowerName)
      );
      const remainingBalance = Math.max(0, Number(contract?.remainingBalance) || 0);

      const now = new Date().toISOString();
      const record: ClientOffboardingRecord = {
        id: makeId('ob'),
        clientId: client.id,
        clientName: client.clientName,
        companyName: client.company,
        status: 'in_progress',
        remainingBalanceSnapshot: remainingBalance,
        openTasksSnapshot: openTasksCount,
        items: buildDefaultOffboardingItems(openTasksCount, remainingBalance, client.currency || 'ج.م'),
        startedAt: now,
        updatedAt: now
      };
      setOffboardingRecords(prev => [record, ...prev]);
      return record;
    },
    [offboardingRecords, clientRenewals, tasks, clientFinancialContracts]
  );

  const toggleOffboardingItem = useCallback((recordId: string, itemId: string) => {
    const now = new Date().toISOString();
    setOffboardingRecords(prev =>
      prev.map(rec => {
        if (rec.id !== recordId) return rec;
        return {
          ...rec,
          items: rec.items.map(it =>
            it.id === itemId ? { ...it, completed: !it.completed } : it
          ),
          updatedAt: now
        };
      })
    );
  }, []);

  const addCustomOffboardingItem = useCallback((recordId: string, label: string) => {
    if (!label.trim()) return;
    const now = new Date().toISOString();
    const newItem: OffboardingChecklistItem = {
      id: makeId('obi'),
      key: 'custom',
      label: label.trim(),
      completed: false
    };
    setOffboardingRecords(prev =>
      prev.map(rec =>
        rec.id === recordId
          ? { ...rec, items: [...rec.items, newItem], updatedAt: now }
          : rec
      )
    );
  }, []);

  const closeOpenTasksForClient = useCallback(
    (clientId: string, recordId: string): number => {
      const client = clientRenewals.find(c => c.id === clientId);
      const lowerName = (client?.clientName || '').trim().toLowerCase();
      const matchingOpen = tasks.filter(
        t =>
          t.status !== 'completed' &&
          ((t.clientRenewalId && t.clientRenewalId === clientId) ||
            (lowerName && (t.clientName || t.relatedTo?.name || '').trim().toLowerCase() === lowerName))
      );

      const now = new Date().toISOString();
      for (const task of matchingOpen) {
        updateTask(task.id, {
          status: 'completed',
          completedAt: now,
          actualCompletionDate: now.slice(0, 10)
        });
      }

      setOffboardingRecords(prev =>
        prev.map(rec =>
          rec.id === recordId
            ? {
                ...rec,
                items: rec.items.map(it =>
                  it.key === 'close_tasks' ? { ...it, completed: true } : it
                ),
                updatedAt: now
              }
            : rec
        )
      );
      return matchingOpen.length;
    },
    [clientRenewals, tasks, updateTask]
  );

  const completeOffboardingAndSuspend = useCallback(
    (recordId: string, finalNote?: string) => {
      const rec = offboardingRecords.find(r => r.id === recordId);
      if (!rec) return;

      const now = new Date().toISOString();
      updateClientRenewal(rec.clientId, {
        status: 'suspended',
        suspendedAt: now.slice(0, 10),
        suspensionCategory: 'project_done',
        suspensionReason: finalNote?.trim() || 'تم إنهاء وإغلاق الحساب عبر قائمة التسليم والإغلاق.',
        suspendedBy: currentUser?.name
      });

      setOffboardingRecords(prev =>
        prev.map(item =>
          item.id === recordId
            ? {
                ...item,
                status: 'completed',
                finalNote: finalNote?.trim() || item.finalNote,
                completedAt: now,
                updatedAt: now
              }
            : item
        )
      );
    },
    [offboardingRecords, updateClientRenewal, currentUser]
  );

  const deleteOffboardingRecord = useCallback((recordId: string) => {
    setOffboardingRecords(prev => prev.filter(r => r.id !== recordId));
  }, []);

  return (
    <OperationsContext.Provider
      value={{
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
        deleteLeaveRequest,
        clientQuotes,
        createQuote,
        updateQuoteStatus,
        deleteQuote,
        convertQuoteToContract,
        expenseBudgets,
        saveExpenseBudget,
        deleteExpenseBudget,
        companySubscriptions,
        addSubscription,
        updateSubscription,
        deleteSubscription,
        offboardingRecords,
        startClientOffboarding,
        toggleOffboardingItem,
        addCustomOffboardingItem,
        closeOpenTasksForClient,
        completeOffboardingAndSuspend,
        deleteOffboardingRecord
      }}
    >
      {children}
    </OperationsContext.Provider>
  );
};

export const useOperations = () => {
  const ctx = useContext(OperationsContext);
  if (!ctx) {
    throw new Error('useOperations must be used within an OperationsProvider');
  }
  return ctx;
};
