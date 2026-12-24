import React, { useState } from 'react';
import {
  Wallet,
  CalendarCheck,
  FileText,
  BarChart3,
  BellRing,
  CreditCard,
  TrendingUp,
  Flame,
  ClipboardCheck,
  Layers
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { LoansAndLeavesPanel } from './LoansAndLeavesPanel';
import { QuotesAndReportsPanel } from './QuotesAndReportsPanel';
import { FinanceIntelligencePanel } from './FinanceIntelligencePanel';
import { SalesAlertsAndOffboardingPanel } from './SalesAlertsAndOffboardingPanel';

export type OperationsSectionKey =
  | 'loans'
  | 'leaves'
  | 'quotes'
  | 'reports'
  | 'budgets'
  | 'subscriptions'
  | 'pricing'
  | 'stale_leads'
  | 'offboarding';

export const OperationsSuiteView: React.FC<{ initialSection?: OperationsSectionKey }> = ({
  initialSection = 'loans'
}) => {
  const { isManager } = useCRM();

  const sections: Array<{
    key: OperationsSectionKey;
    label: string;
    icon: React.FC<{ className?: string }>;
    managerOnly?: boolean;
  }> = [
    { key: 'loans', label: 'السُلف والعُهد', icon: Wallet },
    { key: 'leaves', label: 'الإجازات والأذونات', icon: CalendarCheck },
    { key: 'quotes', label: 'عروض الأسعار PDF', icon: FileText, managerOnly: true },
    { key: 'reports', label: 'تقرير إنجاز العميل', icon: BarChart3, managerOnly: true },
    { key: 'budgets', label: 'ميزانية المصروفات', icon: BellRing, managerOnly: true },
    { key: 'subscriptions', label: 'اشتراكات الأدوات', icon: CreditCard, managerOnly: true },
    { key: 'pricing', label: 'فحص صحة التسعير', icon: TrendingUp, managerOnly: true },
    { key: 'stale_leads', label: 'الصفقات الراكدة', icon: Flame, managerOnly: true },
    { key: 'offboarding', label: 'تسليم وإغلاق عميل', icon: ClipboardCheck, managerOnly: true }
  ];

  const visibleSections = isManager ? sections : sections.filter(s => !s.managerOnly);
  const [activeSection, setActiveSection] = useState<OperationsSectionKey>(() => {
    const allowed = visibleSections.some(s => s.key === initialSection);
    return allowed ? initialSection : 'loans';
  });

  return (
    <div className="space-y-5 max-w-[1400px] mx-auto">
      {/* Header */}
      <div className="bg-gradient-to-l from-slate-900 via-blue-950 to-slate-900 text-white rounded-2xl p-5 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-blue-500/20 border border-blue-400/30 flex items-center justify-center shrink-0">
            <Layers className="w-5 h-5 text-cyan-300" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black">
              {isManager ? 'مركز العمليات والرقابة المتقدمة' : 'طلبات السُلف والإجازات'}
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              {isManager
                ? 'السُلف والعُهد، الإجازات المربوطة بالحضور، عروض الأسعار PDF، تقارير العملاء، الميزانيات، الاشتراكات، فحص التسعير، الصفقات الراكدة، وقوائم الإغلاق.'
                : 'قدّمي طلب سلفة أو عهدة أو إجازة أو إذن تأخير وتابعي حالة الاعتماد مباشرة.'}
            </p>
          </div>
        </div>
      </div>

      {/* Section Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200 p-2 flex flex-wrap gap-1.5 shadow-2xs">
        {visibleSections.map(sec => {
          const Icon = sec.icon;
          const isActive = activeSection === sec.key;
          return (
            <button
              key={sec.key}
              type="button"
              onClick={() => setActiveSection(sec.key)}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                isActive
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{sec.label}</span>
            </button>
          );
        })}
      </div>

      {/* Active Panel */}
      {(activeSection === 'loans' || activeSection === 'leaves') && (
        <LoansAndLeavesPanel subView={activeSection} />
      )}
      {(activeSection === 'quotes' || activeSection === 'reports') && isManager && (
        <QuotesAndReportsPanel subView={activeSection} />
      )}
      {(activeSection === 'budgets' ||
        activeSection === 'subscriptions' ||
        activeSection === 'pricing') &&
        isManager && <FinanceIntelligencePanel subView={activeSection} />}
      {(activeSection === 'stale_leads' || activeSection === 'offboarding') && isManager && (
        <SalesAlertsAndOffboardingPanel subView={activeSection} />
      )}
    </div>
  );
};
