import React, { useState, useEffect, useMemo, useRef } from 'react';
import { CRMProvider, useCRM } from './context/CRMContext';
import { OperationsProvider } from './context/OperationsContext';
import { getInstallmentAlerts } from './utils/swiftFinanceExtras';
import { ChatProvider, useChat } from './context/ChatContext';
import { Sidebar } from './components/Sidebar';
import { TopNavbar } from './components/TopNavbar';
import { ReportsListView } from './components/reports/ReportsListView';
import { SeoDailyExcelView } from './components/reports/SeoDailyExcelView';
import { TeamDailyExcelView } from './components/reports/TeamDailyExcelView';
import { HomeDashboard } from './components/dashboard/HomeDashboard';
import { TasksView } from './components/tasks/TasksView';
import { TeamView } from './components/team/TeamView';
import { MailView } from './components/mail/MailView';
import { TeamChatView } from './components/chat/TeamChatView';
import { FloatingChatButton } from './components/chat/FloatingChatButton';
import { TopChatAlertBanner } from './components/chat/TopChatAlertBanner';
import { DealsView } from './components/deals/DealsView';
import { LeadsView } from './components/leads/LeadsView';
import { MeetingsView } from './components/meetings/MeetingsView';
import { AnalyticsView } from './components/analytics/AnalyticsView';
import { ProjectsView } from './components/projects/ProjectsView';
import { MarketingBoardView } from './components/marketing/MarketingBoardView';
import { ClientRenewalsView } from './components/renewals/ClientRenewalsView';
import { SuspendedContractsView } from './components/clients/SuspendedContractsView';
import { HostMigrationView } from './components/host/HostMigrationView';
import { SystemSettingsView } from './components/settings/SystemSettingsView';
import { PayrollAttendanceView } from './components/payroll/PayrollAttendanceView';
import { FinancialSystemView } from './components/finance/FinancialSystemView';
import { SalesCommissionView } from './components/sales/SalesCommissionView';
import { MarketingIdeasThoughtsView } from './components/marketing/MarketingIdeasThoughtsView';
import { PerformanceEvaluationView } from './components/performance/PerformanceEvaluationView';
import { OperationsSuiteView } from './components/operations/OperationsSuiteView';
import { SocialMediaHubView } from './components/social/SocialMediaHubView';
import { QuickModals } from './components/modals/QuickModals';
import { LoginModal } from './components/auth/LoginModal';
import { EmployeeLoginPage } from './components/auth/EmployeeLoginPage';
import { SystemLandingPage } from './components/landing/SystemLandingPage';
import { DataResetModal } from './components/modals/DataResetModal';
import { BrandSettingsModal } from './components/modals/BrandSettingsModal';
import { AdminPinModal } from './components/modals/AdminPinModal';
import { DailyDigestModal } from './components/digest/DailyDigestModal';
import { ProfileView } from './components/profile/ProfileView';
import { GitHubSyncModal } from './components/modals/GitHubSyncModal';
import { SwiftMyndLogo } from './components/common/SwiftMyndLogo';
import { MobileBottomNav } from './components/navigation/MobileBottomNav';
import { WorkQueueView } from './components/workqueue/WorkQueueView';
import { GlobalLiveNotification } from './components/common/GlobalLiveNotification';
import { NotificationPermissionBanner } from './components/common/NotificationPermissionBanner';
import { MeetingAlarmModal } from './components/meetings/MeetingAlarmModal';
import { LeadFollowUpAlarmModal } from './components/leads/LeadFollowUpAlarmModal';
import { PublicClientPortalView } from './components/clients/PublicClientPortalView';
import { CompanyPulseView } from './components/agency/CompanyPulseView';
import { AgencyOperationsHubView } from './components/agency/AgencyOperationsHubView';
import { ShieldAlert, ArrowLeft, UserCheck, KeyRound, LogIn, LogOut, BellRing, Sparkles } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.warn('App ErrorBoundary caught and recovered smoothly:', error, errorInfo);
  }

  componentDidUpdate(_prevProps: ErrorBoundaryProps, prevState: ErrorBoundaryState) {
    if (this.state.hasError && !prevState.hasError) {
      setTimeout(() => {
        this.setState({ hasError: false, error: null });
      }, 50);
    }
  }

  render() {
    return this.props.children;
  }
}

const getPublicPortalTokenFromUrl = (): string | null => {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const queryToken = params.get('portal') || params.get('clientPortal');
    if (queryToken && queryToken.trim().length >= 12) return queryToken.trim();

    const pathMatch = window.location.pathname.match(/^\/portal\/([A-Za-z0-9_-]{12,80})\/?$/);
    if (pathMatch && pathMatch[1]) return pathMatch[1];
  } catch {}
  return null;
};

const checkIsLoginUrl = () => {
  if (typeof window === 'undefined') return false;
  try {
    const path = window.location.pathname.toLowerCase();
    const hash = window.location.hash.toLowerCase();
    const search = window.location.search.toLowerCase();
    return (
      path === '/login' ||
      path === '/login/' ||
      path.startsWith('/login') ||
      path.includes('/login') ||
      hash === '#/login' ||
      hash === '#login' ||
      hash.includes('login') ||
      search.includes('login') ||
      search.includes('login=true')
    );
  } catch {
    return false;
  }
};

const AppContent: React.FC = () => {
  const {
    activeTab,
    setActiveTab,
    orgId,
    orgName,
    currentUser,
    isAuthenticated,
    logoutUser,
    isImpersonating,
    returnToAdmin,
    brandConfig,
    isManager,
    isStrictAdmin,
    isSalesUser,
    isCurrentUserInSeoTeam,
    renewalsDueSoonCount,
    clientFinancialContracts,
    notifications
  } = useCRM();
  const { unreadCount: unreadChatCount } = useChat();

  const unreadNotifsForBadge = useMemo(() => {
    if (!isAuthenticated || !currentUser) return 0;
    const list = Array.isArray(notifications) ? notifications : [];
    const visible = isManager
      ? list
      : list.filter(n => {
          if (n.recipientUserId) {
            return (
              n.recipientUserId === currentUser.id ||
              n.recipientUserId === currentUser.username ||
              n.recipientUserId === currentUser.employeeCode
            );
          }
          if (n.mentionedUserId) {
            return (
              n.mentionedUserId === currentUser.id ||
              n.mentionedUserId === currentUser.username ||
              n.mentionedUserId === currentUser.employeeCode
            );
          }
          return true;
        });
    return visible.filter(n => !n.isRead).length;
  }, [isAuthenticated, currentUser, notifications, isManager]);

  // WhatsApp-style blinking browser tab title counter & PWA app icon badge
  useEffect(() => {
    const baseTitle = brandConfig?.brandName
      ? `${brandConfig.brandName} | نظام المهام وإدارة الفريق`
      : 'سويفت مايند - swiftmynd | نظام المهام وإدارة الفريق';
    const totalUnread = isAuthenticated ? unreadChatCount + unreadNotifsForBadge : 0;
    const unreadTitle = totalUnread > 0 ? `(${totalUnread > 99 ? '99+' : totalUnread}) ${baseTitle}` : baseTitle;

    if (typeof document !== 'undefined') {
      document.title = unreadTitle;
    }

    if (typeof navigator !== 'undefined') {
      const nav = navigator as Navigator & {
        setAppBadge?: (count?: number) => Promise<void>;
        clearAppBadge?: () => Promise<void>;
      };
      try {
        if (totalUnread > 0 && typeof nav.setAppBadge === 'function') {
          void nav.setAppBadge(totalUnread).catch(() => {});
        } else if (totalUnread === 0 && typeof nav.clearAppBadge === 'function') {
          void nav.clearAppBadge().catch(() => {});
        }
      } catch {}
    }

    if (!isAuthenticated || unreadChatCount <= 0 || typeof document === 'undefined') {
      return;
    }

    // Alternate tab title just like WhatsApp Web so the team notices unread messages even in background tabs
    let flip = false;
    const alertTitle = `(${unreadChatCount > 99 ? '99+' : unreadChatCount}) رسالة جديدة!`;
    const timer = window.setInterval(() => {
      flip = !flip;
      document.title = flip ? alertTitle : unreadTitle;
    }, 1400);

    return () => {
      window.clearInterval(timer);
      document.title = unreadTitle;
    };
  }, [isAuthenticated, unreadChatCount, unreadNotifsForBadge, brandConfig?.brandName]);

  const installmentAlerts = useMemo(
    () => (isStrictAdmin ? getInstallmentAlerts(clientFinancialContracts || []) : { overdue: [], dueSoon: [], all: [] }),
    [isStrictAdmin, clientFinancialContracts]
  );
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [isLoginPage, setIsLoginPage] = useState(checkIsLoginUrl);
  const [showLoginView, setShowLoginView] = useState(checkIsLoginUrl);
  const [publicPortalToken, setPublicPortalToken] = useState<string | null>(getPublicPortalTokenFromUrl);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [isMobileHeaderHidden, setIsMobileHeaderHidden] = useState(false);
  const mainRef = useRef<HTMLElement | null>(null);
  const lastScrollTopByElRef = useRef<WeakMap<EventTarget, number>>(new WeakMap());
  const lastHeaderToggleTimeRef = useRef(0);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e: MediaQueryListEvent) => {
      setIsMobileViewport(e.matches);
      if (!e.matches) setIsMobileHeaderHidden(false);
    };
    setIsMobileViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Automatically close mobile menu and reveal header when tab changes
  useEffect(() => {
    setIsMobileMenuOpen(false);
    setIsMobileHeaderHidden(false);
    lastScrollTopByElRef.current = new WeakMap();
    lastHeaderToggleTimeRef.current = Date.now();
  }, [activeTab]);

  // Listen to browser navigation (/login URL)
  useEffect(() => {
    const handleUrlChange = () => {
      const isLogin = checkIsLoginUrl();
      setIsLoginPage(isLogin);
      setShowLoginView(isLogin);
      setPublicPortalToken(getPublicPortalTokenFromUrl());
    };
    window.addEventListener('popstate', handleUrlChange);
    window.addEventListener('hashchange', handleUrlChange);
    return () => {
      window.removeEventListener('popstate', handleUrlChange);
      window.removeEventListener('hashchange', handleUrlChange);
    };
  }, []);

  // Sync custom favicon dynamically
  useEffect(() => {
    if (brandConfig?.customFaviconUrl) {
      try {
        let link: HTMLLinkElement | null = document.querySelector("link[rel*='icon']");
        if (!link) {
          link = document.createElement('link');
          link.rel = 'icon';
          document.head.appendChild(link);
        }
        link.href = brandConfig.customFaviconUrl;
      } catch (e) {}
    }
  }, [brandConfig?.customFaviconUrl]);

  // Security & Role check: Non-admin employees ONLY see their allowed personal tabs
  // موظف المبيعات (مثل مايبل Maibel) يظهر له قسم العملاء المحتملين 'leads'
  // تم إلغاء المكالمات 'calls' من الموظفين وجعلها مقتصرة على الأدمن فقط
  const allowedEmployeeTabs = [
    'work_queue',
    'tasks',
    'renewals',
    'meetings',
    'mail',
    'chat',
    'social_media',
    'agency_ops',
    'operations',
    'profile',
    ...(isSalesUser ? ['leads'] : []),
    ...(isCurrentUserInSeoTeam ? ['seo_daily_report'] : [])
  ];
  
  // Compute safe effective tab immediately to prevent blank content on role switch
  const effectiveTab = React.useMemo(() => {
    if (!isAuthenticated) return 'work_queue';
    if (!isManager && !allowedEmployeeTabs.includes(activeTab)) {
      return 'work_queue';
    }
    return activeTab || (isManager ? 'reports' : 'work_queue');
  }, [isAuthenticated, isManager, activeTab, isSalesUser, isCurrentUserInSeoTeam]);

  useEffect(() => {
    if (isAuthenticated && !isManager && !allowedEmployeeTabs.includes(activeTab)) {
      setActiveTab('work_queue');
    }
  }, [isAuthenticated, isManager, activeTab, setActiveTab, isSalesUser, isCurrentUserInSeoTeam]);

  // Smooth scroll-to-hide top header on mobile (captures scrolling in <main> and nested chat/task containers)
  useEffect(() => {
    const mainEl = mainRef.current;
    if (!mainEl || !isAuthenticated || !isMobileViewport) {
      setIsMobileHeaderHidden(false);
      return;
    }

    const onScroll = (event: Event) => {
      if (isMobileMenuOpen) {
        setIsMobileHeaderHidden(false);
        return;
      }
      const target = event.target as HTMLElement | null;
      if (!target || !(target instanceof HTMLElement)) return;
      if (target.closest('[role="dialog"]')) return;
      // Ignore horizontal or non-scrollable containers
      if (target.scrollHeight <= target.clientHeight + 24) return;

      const currentTop = target.scrollTop;
      const lastMap = lastScrollTopByElRef.current;
      const prevTop = lastMap.has(target) ? lastMap.get(target)! : currentTop;
      lastMap.set(target, currentTop);

      // Ignore iOS negative top bounce
      if (currentTop < 0) return;

      // Always reveal header near the top of the scroll container
      if (currentTop <= 16) {
        setIsMobileHeaderHidden(prev => {
          if (prev) lastHeaderToggleTimeRef.current = Date.now();
          return false;
        });
        return;
      }

      // Ignore bottom rubber-band bounce to prevent flicker
      if (currentTop + target.clientHeight >= target.scrollHeight - 8) return;

      const delta = currentTop - prevTop;
      if (Math.abs(delta) < 10) return;

      const now = Date.now();
      if (now - lastHeaderToggleTimeRef.current < 220) return;

      if (delta > 0 && currentTop > 48) {
        setIsMobileHeaderHidden(prev => {
          if (!prev) {
            lastHeaderToggleTimeRef.current = now;
            return true;
          }
          return prev;
        });
      } else if (delta < 0) {
        setIsMobileHeaderHidden(prev => {
          if (prev) {
            lastHeaderToggleTimeRef.current = now;
            return false;
          }
          return prev;
        });
      }
    };

    mainEl.addEventListener('scroll', onScroll, { passive: true, capture: true });
    return () => {
      mainEl.removeEventListener('scroll', onScroll, { capture: true });
    };
  }, [isAuthenticated, isMobileViewport, isMobileMenuOpen, effectiveTab]);

  const renderTopAlertBanners = () => (
    <>
      {/* 4-Day Renewal Alert Proactive Notification Banner for Admin */}
      {isManager && renewalsDueSoonCount > 0 && effectiveTab !== 'renewals' && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-3 sm:px-4 py-1.5 sm:py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2 text-xs font-medium shrink-0 z-30">
          <div className="flex items-center gap-2 min-w-0">
            <span className="p-1 bg-amber-100 rounded text-amber-800 shrink-0">
              <BellRing className="w-3.5 h-3.5" />
            </span>
            <span className="leading-snug">
              تنبيه تجديد اشتراكات: يوجد <strong className="font-bold text-amber-950 underline">{renewalsDueSoonCount} اشتراكات</strong> موعد تجديدها مستحق خلال 4 أيام أو أقل.
            </span>
          </div>

          <button
            onClick={() => setActiveTab('renewals')}
            className="bg-amber-800 hover:bg-amber-900 text-white px-3 py-1 rounded text-xs font-semibold transition-colors cursor-pointer shrink-0 self-start sm:self-auto"
          >
            متابعة التجديدات ←
          </button>
        </div>
      )}

      {/* Strict Admin-Only Proactive Installment Alerts Banner */}
      {isStrictAdmin && installmentAlerts.all.length > 0 && effectiveTab !== 'finance' && (
        <div className="bg-rose-600 text-white px-3 sm:px-5 py-1.5 sm:py-2 text-xs font-bold flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2 shadow-sm shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span>🔔 تنبيه أقساط عملاء (للأدمن فقط):</span>
            {installmentAlerts.overdue.length > 0 && (
              <span className="bg-white/20 px-2 py-0.5 rounded-md">
                {installmentAlerts.overdue.length} متأخر
              </span>
            )}
            {installmentAlerts.dueSoon.length > 0 && (
              <span className="bg-white/20 px-2 py-0.5 rounded-md">
                {installmentAlerts.dueSoon.length} مستحق خلال 3 أيام
              </span>
            )}
          </div>
          <button
            onClick={() => setActiveTab('finance')}
            className="bg-white text-rose-700 hover:bg-rose-50 px-3 py-1 rounded text-xs font-black transition-colors cursor-pointer shrink-0 self-start sm:self-auto"
          >
            مراجعة الأقساط والتذكير ←
          </button>
        </div>
      )}

      {/* Notification Permission & Audio Chimes Banner for Mobile & PC */}
      <NotificationPermissionBanner />
    </>
  );

  const handleLogout = () => {
    // Return directly to the main landing/home page (https://tazkoraio.com / /)
    setShowLoginView(false);
    setIsLoginPage(false);
    if (typeof window !== 'undefined' && window.history) {
      try {
        window.history.replaceState({}, '', '/');
      } catch (e) {
        console.warn('History replaceState error', e);
      }
    }
    logoutUser();
  };

  // Public Client Shareable Status Portal (Works read-only WITHOUT login)
  if (publicPortalToken) {
    return <PublicClientPortalView token={publicPortalToken} />;
  }

  // حماية السيستم وخصوصية البيانات: إذا لم يكن المستخدم مسجل الدخول
  if (!isAuthenticated) {
    if (isLoginPage || showLoginView) {
      return (
        <EmployeeLoginPage
          onSuccessLogin={() => {
            setIsLoginPage(false);
            setShowLoginView(false);
            if (typeof window !== 'undefined' && window.history) {
              try {
                const url = new URL(window.location.href);
                url.pathname = '/';
                window.history.replaceState({}, '', url.toString());
              } catch (e) {}
            }
          }}
          onBackToLanding={() => {
            setIsLoginPage(false);
            setShowLoginView(false);
            if (typeof window !== 'undefined' && window.history) {
              try {
                window.history.replaceState({}, '', '/');
              } catch (e) {}
            }
          }}
        />
      );
    }

    return (
      <SystemLandingPage
        onGoToLogin={() => {
          setShowLoginView(true);
          setIsLoginPage(true);
          if (typeof window !== 'undefined' && window.history) {
            try {
              window.history.replaceState({}, '', '/login');
            } catch (e) {}
          }
        }}
      />
    );
  }

  return (
    <div className="h-[100dvh] max-h-[100dvh] w-full overflow-hidden bg-[#f4f6f9] text-slate-800 flex flex-row selection:bg-blue-600 selection:text-white">
      {/* Right Navigation Sidebar (SwiftMynd style) */}
      <Sidebar isMobileOpen={isMobileMenuOpen} onCloseMobile={() => setIsMobileMenuOpen(false)} />

      {/* Main View Area */}
      <div className="flex-1 flex flex-col h-full overflow-hidden min-w-0">

        {/* Desktop Top Alert Banners (Stay above navbar on desktop; on mobile they scroll inside <main> and stay hidden on Chat) */}
        {!isMobileViewport && renderTopAlertBanners()}

        {/* Top Navbar (Smoothly hides on mobile scroll down so Chat and Tasks get full screen space) */}
        <div
          data-mobile-header-wrapper
          data-hidden={isMobileViewport && isMobileHeaderHidden ? 'true' : 'false'}
          className={`shrink-0 z-50 relative transition-all duration-300 ease-out will-change-transform md:transition-none md:max-h-none md:opacity-100 md:translate-y-0 md:pointer-events-auto md:overflow-visible ${
            isMobileViewport && isMobileHeaderHidden
              ? 'max-h-0 opacity-0 -translate-y-full pointer-events-none overflow-hidden'
              : 'max-h-16 opacity-100 translate-y-0 overflow-visible'
          }`}
        >
          <TopNavbar
            onOpenLoginModal={() => setIsLoginModalOpen(true)}
            onLogout={handleLogout}
            onToggleMobileMenu={() => {
              setIsMobileHeaderHidden(false);
              setIsMobileMenuOpen(prev => !prev);
            }}
          />
        </div>

        {/* Always-visible Top Unread Chat Alert Banner (Desktop & Mobile) so team never misses incoming messages */}
        <TopChatAlertBanner />

        {/* Content Body */}
        <main
          ref={mainRef}
          className={
            effectiveTab === 'chat'
              ? 'flex-1 min-h-0 flex flex-col overflow-hidden p-1.5 sm:p-3 pb-[4.5rem] md:pb-3'
              : 'flex-1 overflow-y-auto p-2.5 sm:p-5 pb-28 sm:pb-24 md:pb-5 scrollbar-thin'
          }
        >
          {/* On mobile (non-Chat tabs), render alert banners inside the scrolling area so they never freeze over content */}
          {isMobileViewport && effectiveTab !== 'chat' && (
            <div className="-mx-2.5 -mt-2.5 mb-2.5 sm:-mx-5 sm:-mt-5 sm:mb-4 overflow-hidden">
              {renderTopAlertBanners()}
            </div>
          )}
          {/* Employee only sees personal work queue, tasks, meetings, calls, mail, renewals, chat, and profile */}
          {!isManager ? (
            <>
              {effectiveTab === 'work_queue' && <WorkQueueView />}
              {effectiveTab === 'profile' && <ProfileView />}
              {effectiveTab === 'renewals' && <ClientRenewalsView />}
              {effectiveTab === 'meetings' && <MeetingsView />}
              {effectiveTab === 'calls' && <MeetingsView />}
              {effectiveTab === 'mail' && <MailView />}
              {effectiveTab === 'chat' && <TeamChatView />}
              {effectiveTab === 'leads' && isSalesUser && <LeadsView />}
              {effectiveTab === 'seo_daily_report' && isCurrentUserInSeoTeam && <SeoDailyExcelView />}
              {effectiveTab === 'social_media' && <SocialMediaHubView />}
              {effectiveTab === 'agency_ops' && <AgencyOperationsHubView />}
              {effectiveTab === 'operations' && <OperationsSuiteView />}
              {effectiveTab === 'tasks' && <TasksView />}
              {!['work_queue', 'profile', 'renewals', 'meetings', 'calls', 'mail', 'chat', 'social_media', 'agency_ops', 'operations', 'tasks', ...(isSalesUser ? ['leads'] : []), ...(isCurrentUserInSeoTeam ? ['seo_daily_report'] : [])].includes(effectiveTab) && (
                <WorkQueueView />
              )}
            </>
          ) : (
            <>
              {effectiveTab === 'work_queue' && <WorkQueueView />}
              {effectiveTab === 'profile' && <ProfileView />}
              {(effectiveTab === 'performance' || effectiveTab === 'company_rules' || effectiveTab === 'delays') && (
                <PerformanceEvaluationView key={effectiveTab} initialTab={effectiveTab === 'company_rules' ? 'rules' : effectiveTab === 'delays' ? 'delays' : 'dashboard'} />
              )}
              {effectiveTab === 'marketing' && <MarketingBoardView />}
              {effectiveTab === 'renewals' && <ClientRenewalsView />}
              {effectiveTab === 'suspended_contracts' && <SuspendedContractsView />}
              {effectiveTab === 'host_migration' && <HostMigrationView />}
              {effectiveTab === 'reports' && <ReportsListView />}
              {effectiveTab === 'seo_daily_report' && <SeoDailyExcelView />}
              {effectiveTab === 'team_daily_report' && isManager && <TeamDailyExcelView />}
              {effectiveTab === 'tasks' && <TasksView />}
              {effectiveTab === 'team' && <TeamView />}
              {effectiveTab === 'mail' && <MailView />}
              {effectiveTab === 'chat' && <TeamChatView />}
              {effectiveTab === 'home' && <HomeDashboard />}
              {effectiveTab === 'analytics' && <AnalyticsView />}
              {effectiveTab === 'deals' && <DealsView />}
              {effectiveTab === 'leads' && <LeadsView />}
              {effectiveTab === 'meetings' && <MeetingsView />}
              {effectiveTab === 'calls' && <MeetingsView />}
              {effectiveTab === 'projects' && <ProjectsView />}
              {effectiveTab === 'inventory' && <ProjectsView />}
              {effectiveTab === 'support' && <ProjectsView />}
              {effectiveTab === 'integrations' && <ProjectsView />}
              {effectiveTab === 'system_settings' && <SystemSettingsView />}
              {(effectiveTab === 'payroll' || effectiveTab === 'salaries') && (
                isStrictAdmin ? <PayrollAttendanceView /> : <WorkQueueView />
              )}
              {effectiveTab === 'finance' && (
                isStrictAdmin ? <FinancialSystemView /> : <WorkQueueView />
              )}
              {effectiveTab === 'sales_commissions' && <SalesCommissionView />}
              {effectiveTab === 'marketing_ideas' && <MarketingIdeasThoughtsView />}
              {effectiveTab === 'social_media' && <SocialMediaHubView />}
              {effectiveTab === 'agency_ops' && <AgencyOperationsHubView />}
              {effectiveTab === 'company_pulse' && <CompanyPulseView />}
              {effectiveTab === 'operations' && <OperationsSuiteView />}

              {/* Sub-views from Sales menu */}
              {effectiveTab === 'contacts' && <LeadsView />}
              {effectiveTab === 'accounts' && (
                isStrictAdmin ? <FinancialSystemView /> : <WorkQueueView />
              )}
              {effectiveTab === 'forecasts' && <AnalyticsView />}
              {effectiveTab === 'documents' && <ReportsListView />}
              {effectiveTab === 'campaigns' && <ReportsListView />}

              {/* Fallback for unlisted manager tabs */}
              {!['work_queue', 'profile', 'performance', 'company_rules', 'delays', 'marketing', 'renewals', 'suspended_contracts', 'host_migration', 'reports', 'seo_daily_report', 'team_daily_report', 'tasks', 'team', 'mail', 'chat', 'home', 'analytics', 'deals', 'leads', 'meetings', 'calls', 'projects', 'inventory', 'support', 'integrations', 'system_settings', 'payroll', 'salaries', 'finance', 'sales_commissions', 'marketing_ideas', 'social_media', 'agency_ops', 'company_pulse', 'operations', 'contacts', 'accounts', 'forecasts', 'documents', 'campaigns'].includes(effectiveTab) && (
                <ReportsListView />
              )}
            </>
          )}
        </main>

        {/* Mobile Bottom Navigation Bar (Fast 1-tap switching on phones) */}
        <MobileBottomNav
          onOpenMenu={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          isMenuOpen={isMobileMenuOpen}
        />

        {/* Desktop Floating Bottom Chat Button with live unread count */}
        <FloatingChatButton />

        {/* Bottom subtle status bar (Desktop only) */}
        <footer className="hidden md:flex h-7 bg-white border-t border-slate-200/90 px-4 items-center justify-between text-[11px] text-slate-400 shrink-0">
          <div className="flex items-center gap-2">
            <SwiftMyndLogo variant="icon" size="xs" />
            <span className="font-bold text-slate-700">{brandConfig?.brandName || 'SWIFTMYND'}</span>
            <span>|</span>
            <span>مساحة فريق CRM ({orgId})</span>
            <span>|</span>
            <span>المستخدم المسجل: <strong className="text-slate-700">{currentUser?.name || 'مستخدم'}</strong> ({currentUser?.username || ''})</span>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={handleLogout}
              className="text-slate-500 hover:text-rose-700 font-bold flex items-center gap-1 cursor-pointer transition-colors"
              title="تسجيل الخروج والعودة للرئيسية مباشرة"
            >
              <LogOut className="w-3 h-3" />
              <span>تسجيل الخروج</span>
            </button>
            <span className="text-slate-300">|</span>
            <div className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span>المزامنة السحابية متصلة ومباشرة</span>
            </div>
          </div>
        </footer>
      </div>

      {/* Quick Modals Manager */}
      <QuickModals />

      {/* Login & User Switcher Modal */}
      <LoginModal
        isOpen={isLoginModalOpen}
        onClose={() => setIsLoginModalOpen(false)}
      />

      {/* Data Reset & Wipe Modal */}
      <DataResetModal />

      {/* Brand & Logo Customization Modal for Admin */}
      <BrandSettingsModal />

      {/* Admin Security PIN Modal for Employee Account Lock */}
      <AdminPinModal />

      {/* Daily Digest Modal for Employee Login Summary */}
      <DailyDigestModal />

      {/* GitHub Export & Import Sync Modal */}
      <GitHubSyncModal />

      {/* Global Live Notification Toasts (Instant Alerts for Tasks & Chat Messages) */}
      <GlobalLiveNotification />

      {/* Meeting Alarm & Reminders Modal (Alerts 1h, 30m, and start time like an alarm clock) */}
      <MeetingAlarmModal />

      {/* Lead Follow-up Alarm Modal (Alerts Sales & Admin 3 times per day on contact dates with sound & popup) */}
      <LeadFollowUpAlarmModal />
    </div>
  );
};

export default function App() {
  return (
    <CRMProvider>
      <OperationsProvider>
        <ChatProvider>
          <ErrorBoundary>
            <AppContent />
          </ErrorBoundary>
        </ChatProvider>
      </OperationsProvider>
    </CRMProvider>
  );
}

