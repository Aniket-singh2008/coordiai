import React, { Suspense, lazy, useEffect, useState, useCallback } from 'react';
import { motion } from 'motion/react';
import {
  LayoutDashboard,
  Building2,
  ClipboardList,
  GitBranch,
  BarChart3,
  Users,
  Bell,
  Settings,
  FilePlus2,
  Search,
  Menu,
  X,
  Briefcase,
  ShieldAlert,
  Home,
  Layers,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { apiRequest } from './lib/api';
import { LandingPage } from './pages/LandingPage';
import type { NotificationItem } from './types';

const SubmitComplaintPage = lazy(() =>
  import('./pages/SubmitComplaintPage').then((m) => ({ default: m.SubmitComplaintPage }))
);
const TrackComplaintPage = lazy(() =>
  import('./pages/TrackComplaintPage').then((m) => ({ default: m.TrackComplaintPage }))
);
const AdminDashboardPage = lazy(() =>
  import('./pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const ComplaintDetailPage = lazy(() =>
  import('./pages/ComplaintDetailPage').then((m) => ({ default: m.ComplaintDetailPage }))
);
const DepartmentsPage = lazy(() =>
  import('./pages/DepartmentsPage').then((m) => ({ default: m.DepartmentsPage }))
);
const TasksManagementPage = lazy(() =>
  import('./pages/TasksManagementPage').then((m) => ({ default: m.TasksManagementPage }))
);
const WorkflowDagPage = lazy(() =>
  import('./pages/WorkflowDagPage').then((m) => ({ default: m.WorkflowDagPage }))
);
const OfficerDashboardPage = lazy(() =>
  import('./pages/OfficerDashboardPage').then((m) => ({ default: m.OfficerDashboardPage }))
);
const AnalyticsMapPage = lazy(() =>
  import('./pages/AnalyticsMapPage').then((m) => ({ default: m.AnalyticsMapPage }))
);
const UsersManagementPage = lazy(() =>
  import('./pages/UsersManagementPage').then((m) => ({ default: m.UsersManagementPage }))
);
const NotificationsPage = lazy(() =>
  import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

function parseRoute(fullUrl: string): { path: string; params: URLSearchParams } {
  const [rawPath, rawSearch] = fullUrl.split('?');
  return {
    path: rawPath || '/',
    params: new URLSearchParams(rawSearch || ''),
  };
}

interface NavGroup {
  heading: string;
  items: Array<{
    label: string;
    route: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }>;
}

function AppShell() {
  const { user, ready, error: authError, perspectives, switching, switchPerspective, retryBootstrap } =
    useAuth();
  const [routeUrl, setRouteUrl] = useState<string>(() => {
    const initial = `${window.location.pathname}${window.location.search}`;
    return initial === '/login' ? '/admin' : initial || '/';
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const navigate = useCallback((nextUrl: string) => {
    const normalized = nextUrl === '/login' ? '/admin' : nextUrl;
    window.history.pushState({}, '', normalized);
    setRouteUrl(normalized);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const next = `${window.location.pathname}${window.location.search}`;
      setRouteUrl(next === '/login' ? '/admin' : next || '/');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (!user) {
      setUnreadCount(0);
      return;
    }
    apiRequest<{ notifications: NotificationItem[] }>('/api/notifications')
      .then((res) => {
        setUnreadCount((res.notifications || []).filter((n) => n.is_read === 0).length);
      })
      .catch(() => {});
  }, [user, routeUrl]);

  const handlePerspectiveChange = async (userId: string) => {
    const nextUser = await switchPerspective(userId);
    if (nextUser.role === 'admin') navigate('/admin');
    else if (nextUser.role === 'officer') navigate('/officer');
    else navigate('/submit');
  };

  const { path, params } = parseRoute(routeUrl);

  // Landing Page is directly accessible without waiting for session bootstrap
  if (path === '/' || path === '') {
    return <LandingPage onNavigate={navigate} />;
  }

  // Wait briefly for automatic session bootstrap; never trap the user on a dead screen if a request failed
  if (!ready || !user) {
    const failed = ready && !user;
    return (
      <div className="min-h-screen bg-[#070D1C] civic-command-surface text-slate-200 flex items-center justify-center p-6">
        <div className="max-w-sm w-full text-center space-y-4 bg-[#0B1429]/90 border border-slate-800 rounded-2xl p-7 shadow-2xl">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-sky-400 mx-auto">
            <Layers className="w-5 h-5 text-white" />
          </div>
          <div>
            <p className="font-display text-lg font-bold text-white tracking-tight">CoordiAI</p>
            <p className="mt-1 text-xs font-mono text-slate-400">
              {failed ? 'Workspace session could not connect.' : 'Initializing civic workspace...'}
            </p>
          </div>
          {!failed ? (
            <div className="w-6 h-6 border-2 border-sky-400 border-t-transparent rounded-full animate-spin mx-auto" />
          ) : (
            <div className="space-y-3 pt-1">
              {authError && (
                <p className="text-xs text-rose-300 bg-rose-950/50 border border-rose-800/60 rounded-lg px-3 py-2">
                  {authError}
                </p>
              )}
              <div className="flex items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void retryBootstrap()}
                  className="px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 rounded-lg cursor-pointer"
                >
                  Retry Workspace
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/')}
                  className="px-4 py-2 text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg cursor-pointer"
                >
                  Back to Home
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const navGroups: NavGroup[] =
    user.role === 'admin'
      ? [
          {
            heading: 'Command',
            items: [
              { label: 'Command Center', route: '/admin', icon: LayoutDashboard },
              { label: 'Dependency DAG', route: '/admin/workflows', icon: GitBranch },
              { label: 'Task Operations', route: '/admin/tasks', icon: ClipboardList },
              { label: 'Analytics & Map', route: '/admin/analytics', icon: BarChart3 },
            ],
          },
          {
            heading: 'Governance',
            items: [
              { label: 'Departments', route: '/admin/departments', icon: Building2 },
              { label: 'Directory & Roles', route: '/admin/users', icon: Users },
            ],
          },
          {
            heading: 'Citizen & Public',
            items: [
              { label: 'Submit Complaint', route: '/submit', icon: FilePlus2 },
              { label: 'Track Complaint', route: '/track', icon: Search },
            ],
          },
          {
            heading: 'Workspace',
            items: [
              { label: 'Notifications', route: '/notifications', icon: Bell, badge: unreadCount },
              { label: 'Settings', route: '/settings', icon: Settings },
            ],
          },
        ]
      : user.role === 'officer'
        ? [
            {
              heading: 'Department Desk',
              items: [
                { label: 'Department Queue', route: '/officer', icon: Briefcase },
                { label: 'Track Complaint', route: '/track', icon: Search },
              ],
            },
            {
              heading: 'Workspace',
              items: [
                { label: 'Notifications', route: '/notifications', icon: Bell, badge: unreadCount },
                { label: 'Settings', route: '/settings', icon: Settings },
              ],
            },
          ]
        : [
            {
              heading: 'Citizen Portal',
              items: [
                { label: 'Submit Complaint', route: '/submit', icon: FilePlus2 },
                { label: 'Track Complaint', route: '/track', icon: Search },
              ],
            },
            {
              heading: 'Updates',
              items: [
                { label: 'Notifications', route: '/notifications', icon: Bell, badge: unreadCount },
                { label: 'Settings', route: '/settings', icon: Settings },
              ],
            },
          ];

  const getBreadcrumb = (): string => {
    if (path === '/admin') return 'Administration / Command Center';
    if (path.startsWith('/admin/complaints/')) return 'Complaints / Intelligence & Workflow Approval';
    if (path === '/admin/workflows') return 'Administration / Dependency DAG Engine';
    if (path === '/admin/tasks') return 'Administration / Interdepartmental Tasks';
    if (path === '/admin/analytics') return 'Administration / Analytics & Geospatial Map';
    if (path === '/admin/departments') return 'Governance / Department Registry';
    if (path === '/admin/users') return 'Governance / Municipal Directory';
    if (path === '/officer') return `Department Desk / ${user.departmentName || 'Operations'}`;
    if (path === '/submit') return 'Citizen Portal / Submit Complaint';
    if (path === '/track') return 'Public Portal / Complaint Tracker';
    if (path === '/notifications') return 'Workspace / Alerts & Notifications';
    if (path === '/settings') return 'Workspace / Settings';
    return 'CoordiAI';
  };

  const renderMainContent = () => {
    const isAdminOnlyPath =
      path === '/admin' ||
      path === '/admin/workflows' ||
      path === '/admin/tasks' ||
      path === '/admin/analytics' ||
      path === '/admin/departments' ||
      path === '/admin/users';

    if (isAdminOnlyPath && user.role !== 'admin') {
      return (
        <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-xl mx-auto mt-10 text-center space-y-3">
          <ShieldAlert className="w-8 h-8 text-amber-700 mx-auto" />
          <h1 className="font-display text-xl font-bold text-slate-900">
            Administrator Perspective Required
          </h1>
          <p className="text-sm text-slate-600">
            You are currently viewing CoordiAI as{' '}
            <span className="font-semibold text-slate-900">
              {user.departmentName || user.role}
            </span>
            . Switch to the Administrator perspective to access municipal-wide controls.
          </p>
          <button
            type="button"
            onClick={() => handlePerspectiveChange('user-admin')}
            className="mt-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
          >
            Switch to Administrator
          </button>
        </div>
      );
    }

    if (path === '/admin') return <AdminDashboardPage onNavigate={navigate} />;
    if (path.startsWith('/admin/complaints/')) {
      const id = decodeURIComponent(path.replace('/admin/complaints/', ''));
      return <ComplaintDetailPage complaintId={id} onNavigate={navigate} />;
    }
    if (path === '/admin/workflows') {
      return (
        <WorkflowDagPage
          initialComplaintId={params.get('complaintId') || undefined}
          onNavigate={navigate}
        />
      );
    }
    if (path === '/admin/tasks') return <TasksManagementPage onNavigate={navigate} />;
    if (path === '/admin/analytics') return <AnalyticsMapPage onNavigate={navigate} />;
    if (path === '/admin/departments') return <DepartmentsPage />;
    if (path === '/admin/users') return <UsersManagementPage />;
    if (path === '/officer') {
      if (user.role !== 'officer' && user.role !== 'admin') {
        return (
          <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-xl mx-auto mt-10 text-center space-y-3">
            <ShieldAlert className="w-8 h-8 text-amber-700 mx-auto" />
            <h1 className="font-display text-xl font-bold text-slate-900">
              Department Officer Perspective Required
            </h1>
            <p className="text-sm text-slate-600">
              Select a Department Officer from the sidebar perspective switcher to view that agency&apos;s task queue.
            </p>
          </div>
        );
      }
      return <OfficerDashboardPage onNavigate={navigate} />;
    }
    if (path === '/submit') return <SubmitComplaintPage onNavigate={navigate} embedded />;
    if (path === '/track') {
      return (
        <TrackComplaintPage
          onNavigate={navigate}
          initialTrackingId={params.get('id') || ''}
          embedded
        />
      );
    }
    if (path === '/notifications') {
      return <NotificationsPage onNavigate={navigate} onUnreadChange={setUnreadCount} />;
    }
    if (path === '/settings') return <SettingsPage />;

    if (user.role === 'admin') return <AdminDashboardPage onNavigate={navigate} />;
    if (user.role === 'officer') return <OfficerDashboardPage onNavigate={navigate} />;
    return <SubmitComplaintPage onNavigate={navigate} embedded />;
  };

  const renderPerspectiveSwitcher = () => (
    <div className="p-4 border-t border-slate-800/90 bg-[#050A16]/85 space-y-2">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-medium text-slate-400">Active Perspective</span>
        <span className="font-mono text-sky-400 uppercase">{user.role}</span>
      </div>
      <select
        aria-label="Switch active role perspective"
        disabled={switching}
        value={user.id}
        onChange={(e) => handlePerspectiveChange(e.target.value)}
        className="w-full px-2.5 py-2 text-xs font-medium bg-[#0E1930] text-white border border-slate-700/90 hover:border-sky-400 focus:border-sky-400 rounded-lg transition-colors cursor-pointer"
      >
        {perspectives.map((p) => (
          <option key={p.id} value={p.id}>
            {p.role === 'admin'
              ? `Admin · ${p.full_name}`
              : p.role === 'officer'
                ? `${p.department_code} · ${p.department_name}`
                : `Citizen · ${p.full_name}`}
          </option>
        ))}
      </select>
      <p className="text-[11px] text-slate-500 leading-snug">
        Instant workspace switcher — zero login required.
      </p>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F4F7FB] flex">
      {/* Desktop Deep Luminous Navy Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 bg-gradient-to-b from-[#070D1C] via-[#0B1429] to-[#070E1E] text-slate-200 shrink-0 border-r border-slate-800/90">
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800/80">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-2.5 font-display text-lg font-bold text-white tracking-tight cursor-pointer"
          >
            <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-500 to-sky-400 flex items-center justify-center shadow-sm shadow-blue-500/30">
              <Layers className="w-4 h-4 text-white" />
            </span>
            <span>CoordiAI</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded-md transition-colors cursor-pointer"
            title="Home Overview"
          >
            <Home className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
          {navGroups.map((group) => (
            <div key={group.heading}>
              <p className="px-3 mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                {group.heading}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active =
                    path === item.route ||
                    (item.route === '/admin' && path.startsWith('/admin/complaints/'));
                  return (
                    <button
                      key={item.route}
                      type="button"
                      onClick={() => navigate(item.route)}
                      className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-all cursor-pointer ${
                        active
                          ? 'bg-gradient-to-r from-blue-600 to-sky-600 text-white shadow-md shadow-blue-950/50'
                          : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 truncate">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.badge !== undefined && item.badge > 0 && (
                        <span className="font-mono text-[11px] font-semibold text-sky-200 tabular-nums">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {renderPerspectiveSwitcher()}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-72 max-w-[84vw] bg-gradient-to-b from-[#070D1C] via-[#0B1429] to-[#070E1E] text-slate-200 flex flex-col h-full z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
              <button
                type="button"
                onClick={() => navigate('/')}
                className="inline-flex items-center gap-2.5 font-display text-lg font-bold text-white cursor-pointer"
              >
                <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-500 to-sky-400 flex items-center justify-center">
                  <Layers className="w-4 h-4 text-white" />
                </span>
                <span>CoordiAI</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
              {navGroups.map((group) => (
                <div key={group.heading}>
                  <p className="px-3 mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    {group.heading}
                  </p>
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = path === item.route;
                      return (
                        <button
                          key={item.route}
                          type="button"
                          onClick={() => navigate(item.route)}
                          className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 text-sm font-medium rounded-lg cursor-pointer ${
                            active
                              ? 'bg-gradient-to-r from-blue-600 to-sky-600 text-white shadow-md shadow-blue-950/50'
                              : 'text-slate-300 hover:bg-slate-800/70'
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            <Icon className="w-4 h-4" />
                            {item.label}
                          </span>
                          {item.badge !== undefined && item.badge > 0 && (
                            <span className="font-mono text-xs">{item.badge}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>
            {renderPerspectiveSwitcher()}
          </aside>
        </div>
      )}

      {/* Main Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-16 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <p className="text-sm font-medium text-slate-700 truncate">{getBreadcrumb()}</p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden md:inline text-xs text-slate-500 whitespace-nowrap">
              {user.fullName}
              {user.departmentCode ? ` · ${user.departmentCode}` : ''}
            </span>
            <button
              type="button"
              onClick={() => navigate('/submit')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 rounded-lg shadow-sm shadow-blue-900/20 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              New Complaint
            </button>
          </div>
        </header>

        <main className="flex-1 p-5 sm:p-7 max-w-[1380px] w-full mx-auto">
          <motion.div
            key={`${path}-${user.id}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          >
            <Suspense
              fallback={
                <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-500">
                  <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
                  <p className="text-xs font-mono">Loading workspace module...</p>
                </div>
              }
            >
              {renderMainContent()}
            </Suspense>
          </motion.div>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}
