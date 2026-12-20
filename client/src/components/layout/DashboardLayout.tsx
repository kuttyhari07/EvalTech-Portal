import React, { useState } from 'react';
import { Link, useLocation, useNavigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { LanguageSwitcher } from '../ui/LanguageSwitcher';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import {
  LayoutDashboard,
  BookOpen,
  Users,
  FileQuestion,
  ClipboardList,
  BarChart3,
  CreditCard,
  Settings,
  Shield,
  Building2,
  LogOut,
  Menu,
  X,
  Sparkles,
  UserCheck,
} from 'lucide-react';

export const DashboardLayout: React.FC = () => {
  const { user, organization, logout } = useAuth();
  const { t } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  // Role-based Nav items
  const getNavLinks = () => {
    if (user?.role === 'super_admin') {
      return [
        { name: t('sidebar.adminOverview'), path: '/admin', icon: LayoutDashboard },
        { name: t('sidebar.tenants'), path: '/admin/tenants', icon: Building2 },
        { name: t('sidebar.users'), path: '/admin/users', icon: Users },
        { name: t('sidebar.plans'), path: '/admin/plans', icon: CreditCard },
        { name: t('sidebar.auditLogs'), path: '/admin/audit-logs', icon: Shield },
        { name: t('sidebar.settings'), path: '/admin/settings', icon: Settings },
      ];
    }

    if (user?.role === 'org_admin') {
      return [
        { name: t('sidebar.orgOverview'), path: '/org', icon: LayoutDashboard },
        { name: t('sidebar.orgStaff'), path: '/org/staff', icon: UserCheck },
        { name: t('sidebar.orgClasses'), path: '/org/classes', icon: BookOpen },
        { name: t('sidebar.students'), path: '/org/students', icon: Users },
        { name: t('sidebar.billing'), path: '/org/billing', icon: CreditCard },
      ];
    }

    // Default: Staff / Teacher
    return [
      { name: t('sidebar.overview'), path: '/staff', icon: LayoutDashboard },
      { name: t('sidebar.classes'), path: '/staff/classes', icon: BookOpen },
      { name: t('sidebar.students'), path: '/staff/students', icon: Users },
      { name: t('sidebar.questions'), path: '/staff/questions', icon: FileQuestion },
      { name: t('sidebar.exams'), path: '/staff/exams', icon: ClipboardList },
      { name: t('sidebar.results'), path: '/staff/results', icon: BarChart3 },
      { name: t('sidebar.billing'), path: '/staff/billing', icon: CreditCard },
    ];
  };

  const navLinks = getNavLinks();

  const getRoleBadgeVariant = (role?: string) => {
    if (role === 'super_admin') return 'danger';
    if (role === 'org_admin') return 'purple';
    return 'info';
  };

  return (
    <div className="min-h-screen bg-pearl-50 flex flex-col lg:flex-row overflow-x-hidden">
      {/* Mobile Top Header */}
      <div className="lg:hidden flex items-center justify-between px-3 py-2.5 bg-gradient-to-r from-indigo-100/90 via-indigo-50 to-violet-100/90 text-midnight-950 border-b border-indigo-200/80 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-base sm:text-lg font-extrabold tracking-tight text-midnight-950 truncate">
            Eval<span className="text-indigo-brand">Tech</span>
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <LanguageSwitcher compact showGuideButton />
          <button
            type="button"
            onClick={() => setSidebarOpen(!sidebarOpen)}
            aria-label="Toggle sidebar navigation"
            className="p-2 rounded-lg bg-white/80 text-indigo-950 border border-indigo-200 hover:bg-white"
          >
            {sidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Backdrop Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-midnight-950/50 backdrop-blur-xs z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-gradient-to-b from-indigo-100/85 via-indigo-50/95 to-violet-50/90 text-midnight-800 flex flex-col justify-between border-r border-indigo-200/90 transform transition-transform duration-200 ease-in-out lg:translate-x-0 lg:static lg:inset-auto ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-5 flex flex-col flex-1 overflow-y-auto">
          {/* Brand */}
          <div className="hidden lg:flex items-center gap-2.5 pb-5 border-b border-indigo-200/75">
            <div>
              <span className="text-xl font-extrabold tracking-tight text-midnight-950 block">
                Eval<span className="text-indigo-brand">Tech</span>
              </span>
              <span className="text-[10px] text-indigo-900/70 font-mono tracking-wider uppercase font-semibold">
                {organization?.name || 'SaaS Examination'}
              </span>
            </div>
          </div>

          {/* Navigation Links */}
          <div className="mt-5 space-y-1">
            <p className="text-[10px] uppercase font-bold tracking-wider text-indigo-900/50 px-3 pb-2">
              {t('nav.menu')}
            </p>
            {navLinks.map((item) => {
              const Icon = item.icon;
              const isActive = location.pathname === item.path || (item.path !== '/staff' && item.path !== '/org' && item.path !== '/admin' && location.pathname.startsWith(item.path));

              return (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setSidebarOpen(false)}
                  className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                    isActive
                      ? 'bg-gradient-to-r from-indigo-brand to-electric-violet text-white shadow-md shadow-indigo-500/20'
                      : 'text-indigo-950/80 hover:bg-white/80 hover:text-indigo-brand'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-indigo-600/80'}`} />
                  {item.name}
                </Link>
              );
            })}
          </div>
        </div>

        {/* User Card & Logout */}
        <div className="p-4 border-t border-indigo-200/80 bg-white/70 backdrop-blur-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 overflow-hidden">
              <div className="w-8 h-8 rounded-full bg-indigo-100 border border-indigo-300 flex items-center justify-center text-indigo-brand font-bold text-xs shrink-0">
                {user?.name.charAt(0).toUpperCase()}
              </div>
              <div className="truncate">
                <p className="text-xs font-bold text-midnight-950 truncate">{user?.name}</p>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <Badge variant={getRoleBadgeVariant(user?.role)} className="text-[9px] px-1.5 py-0">
                    {user?.role.replace('_', ' ')}
                  </Badge>
                </div>
              </div>
            </div>
            <button
              onClick={handleLogout}
              title={t('nav.signOut')}
              aria-label={t('nav.signOut')}
              className="p-1.5 rounded-lg text-indigo-900/60 hover:text-rose-600 hover:bg-rose-50 transition-colors shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-20 bg-gradient-to-r from-indigo-50/95 via-white/95 to-violet-50/95 backdrop-blur-md border-b border-indigo-200/80 px-3 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 truncate">
            <h1 className="text-sm sm:text-base font-bold text-midnight-900 capitalize truncate">
              {location.pathname.split('/').pop()?.replace('-', ' ') || t('sidebar.overview')}
            </h1>
            {organization && (
              <span className="hidden md:inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-md bg-pearl-100 text-midnight-700 font-medium truncate max-w-[180px]">
                <Building2 className="w-3.5 h-3.5 text-indigo-brand shrink-0" />
                <span className="truncate">{organization.name}</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="hidden lg:block">
              <LanguageSwitcher showGuideButton compact />
            </div>
            <Link to="/exam/join">
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Sparkles className="w-3.5 h-3.5 text-indigo-brand" />}
                className="text-xs h-8 sm:h-9 px-2 sm:px-3"
              >
                <span className="hidden sm:inline">{t('nav.joinExamPreview')}</span>
                <span className="sm:hidden">{t('nav.attendExam')}</span>
              </Button>
            </Link>
          </div>
        </header>

        {/* Page Content View */}
        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
