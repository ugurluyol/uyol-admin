import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { mailApi } from '../../api/mail.api';
import {
  LayoutDashboard,
  Users,
  Car,
  ShieldAlert,
  Tags,
  Ticket,
  CarFront,
  Settings,
  LogOut,
  Moon,
  Sun,
  FileText,
  BarChart3,
  Bell,
  UserPlus,
  CheckSquare,
  ClipboardList,
  Star,
  MessageSquare,
  Package,
  UserCheck,
  Calculator,
  AlertTriangle,
  UserX,
  Mail,
  MailPlus,
  Map,
  Globe,
  ChevronDown,
  ChevronRight,
  Kanban,
  ListChecks,
  CalendarDays,
  PieChart,
  SlidersHorizontal,
} from 'lucide-react';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose }) => {
  const { logout, user, isSuperAdmin, mailSession, mailEmail } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [tasksMenuOpen, setTasksMenuOpen] = useState(() => location.pathname.startsWith('/tasks'));

  const taskSubItems = [
    { to: '/tasks/board', label: 'Panom (Kanban)', icon: Kanban },
    { to: '/tasks/list', label: 'Siyahı', icon: ListChecks },
    { to: '/tasks/calendar', label: 'Təqvim', icon: CalendarDays },
    { to: '/tasks/reports', label: 'Hesabatlar', icon: PieChart },
    { to: '/tasks/settings', label: 'Ayarlar', icon: SlidersHorizontal },
  ];

  const { data: mailFoldersData } = useQuery({
    queryKey: ['mail-folders', mailEmail],
    queryFn: () => mailApi.getFolders(),
    enabled: Boolean(mailSession),
    refetchInterval: 60000,
    retry: false,
  });

  const inboxUnread =
    mailFoldersData?.folders?.find((f) => f.type === 'inbox')?.unread ?? 0;

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const isEmployee = user?.roles?.includes('EMPLOYEE') && !user?.roles?.includes('ADMIN') && !isSuperAdmin;

  const displayName =
    [user?.firstName, user?.lastName].filter((s) => s && s.trim()).join(' ').trim() ||
    user?.email ||
    'Admin';

  const displayRole = isSuperAdmin
    ? 'SUPER_ADMIN'
    : user?.roles?.includes('ADMIN')
    ? 'ADMIN'
    : user?.roles?.[0] || 'ADMIN';

  const navItems: { to: string; label: string; icon: React.ComponentType<any>; badge?: number; end?: boolean }[] = [];

  if (isEmployee) {
    navItems.push(
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/employee/tasks', label: 'My Tasks', icon: CheckSquare },
      { to: '/employee/leads', label: 'My Leads', icon: UserPlus },
      { to: '/rules', label: 'Trip Rules', icon: ShieldAlert }
    );
  } else {
    navItems.push(
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/admin/regions', label: 'Regionlar', icon: Map },
      { to: '/admin/landing-analytics', label: 'Landing Analitikası', icon: Globe },
      { to: '/mail', label: 'Mail (Poçt)', icon: Mail, badge: inboxUnread > 0 ? inboxUnread : undefined, end: true },
      ...(isSuperAdmin
        ? [{ to: '/mail/accounts', label: 'Mail Hesabları', icon: MailPlus }]
        : []),
      { to: '/ocm/bookings', label: 'Bookings (Gedişlər)', icon: Car },
      { to: '/ocm/packages', label: 'Packages (Bağlamalar)', icon: Package },
      { to: '/ocm/package-pricing', label: 'Package Pricing', icon: Calculator },
      { to: '/ocm/customers', label: 'Customer 360°', icon: UserCheck },
      { to: '/users', label: 'Users', icon: Users },
      { to: '/deleted-users', label: 'Silinən Profillər', icon: UserX },
      { to: '/drivers', label: 'Drivers', icon: CarFront },
      { to: '/promocodes', label: 'Promocodes', icon: Ticket },
      { to: '/cars', label: 'Cars Details', icon: CarFront },
      { to: '/rules', label: 'Trip Rules', icon: ShieldAlert },
      { to: '/advantages', label: 'Comfort Advantages', icon: Tags },
      { to: '/reports', label: 'Weekly Reports', icon: FileText },
      { to: '/potential-customers', label: 'Potential Customers', icon: UserPlus },
      { to: '/reviews', label: 'Reviews', icon: Star },
      { to: '/complaints', label: 'Complaints (Şikayətlər)', icon: AlertTriangle },
      { to: '/admin/tasks', label: 'Employee Tasks', icon: ClipboardList },
      { to: '/analytics', label: 'Search Analytics', icon: BarChart3 },
      { to: '/notifications', label: 'Notifications', icon: Bell },
      { to: '/chat-templates', label: 'Chat Templates', icon: MessageSquare },
      { to: '/settings', label: 'Settings', icon: Settings }
    );
  }

  return (
    <>
      {/* Mobile overlay backdrop */}
      {isOpen && (
        <div
          onClick={onClose}
          className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-sm lg:hidden transition-opacity duration-200"
        />
      )}

      {/* Sidebar container */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col w-64 bg-white dark:bg-slate-900 border-r border-slate-200/60 dark:border-slate-800/80 transform lg:translate-x-0 lg:static transition-transform duration-200 ease-in-out ${isOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
      >
        {/* Header/Logo */}
        <div className="flex items-center justify-between px-6 h-16 border-b border-slate-150 dark:border-slate-800">
          <div className="flex items-center space-x-2">
            <img src="/favicon.svg" alt="UYOL Logo" className="h-9 w-9 object-contain rounded-lg flex-shrink-0" />
            <span className="font-extrabold text-lg bg-gradient-to-r from-brand-650 to-brand-500 bg-clip-text text-transparent">
              UYOL Admin
            </span>
          </div>
        </div>

        {/* User profile snippet */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-850">
          <button
            type="button"
            onClick={() => {
              navigate('/settings');
              onClose();
            }}
            title="Profil və şəkil tənzimləmələri"
            className="w-full text-left flex items-center space-x-3 p-2 bg-slate-50 hover:bg-slate-100 dark:bg-slate-950 dark:hover:bg-slate-850 rounded-xl transition-colors"
          >
            <div className="h-9 w-9 rounded-full overflow-hidden bg-brand-100 text-brand-600 dark:bg-brand-950 dark:text-brand-400 flex items-center justify-center font-bold text-sm shrink-0">
              {user?.profilePictureUrl || user?.profilePicture ? (
                <img
                  src={user.profilePictureUrl || user.profilePicture}
                  alt={displayName}
                  className="h-full w-full object-cover"
                />
              ) : (
                displayName[0].toUpperCase()
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold truncate text-slate-800 dark:text-slate-200">
                {displayName}
              </p>
              <p className="text-xs truncate text-slate-400">
                {displayRole}
              </p>
            </div>
          </button>
        </div>

        {/* Navigation list */}
        <nav className="flex-1 px-4 py-4 space-y-1 overflow-y-auto">
          {/* Task Management Collapsible Group (All team roles: Admin, Manager, Employee) */}
          <div className="mb-1">
            <button
              type="button"
              onClick={() => setTasksMenuOpen((o) => !o)}
              className={`flex items-center justify-between w-full px-4 py-2.5 rounded-xl text-sm font-semibold transition-all duration-150 ${
                location.pathname.startsWith('/tasks')
                  ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-400'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-850'
              }`}
            >
              <span className="flex items-center">
                <CheckSquare className="h-5 w-5 mr-3 text-brand-600 dark:text-brand-400" />
                <span>Tapşırıqlar</span>
              </span>
              {tasksMenuOpen ? (
                <ChevronDown className="h-4 w-4 text-slate-400" />
              ) : (
                <ChevronRight className="h-4 w-4 text-slate-400" />
              )}
            </button>
            {tasksMenuOpen && (
              <div className="mt-1 ml-4 pl-3 border-l border-slate-200 dark:border-slate-800 space-y-0.5">
                {taskSubItems.map((sub) => (
                  <NavLink
                    key={sub.to}
                    to={sub.to}
                    onClick={onClose}
                    className={({ isActive }) =>
                      `flex items-center px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                        isActive
                          ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-300 font-semibold'
                          : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-850 hover:text-slate-800 dark:hover:text-slate-200'
                      }`
                    }
                  >
                    <sub.icon className="h-4 w-4 mr-2.5 shrink-0" />
                    <span className="truncate">{sub.label}</span>
                  </NavLink>
                ))}
              </div>
            )}
          </div>

          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onClose}
              className={({ isActive }) =>
                `flex items-center justify-between px-4 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 group ${isActive
                  ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-400'
                  : 'text-slate-550 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-850 hover:text-slate-800 dark:hover:text-slate-200'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span className="flex items-center min-w-0">
                    <item.icon
                      className={`h-5 w-5 mr-3 shrink-0 transition-colors ${isActive
                        ? 'text-brand-600 dark:text-brand-450'
                        : 'text-slate-400 group-hover:text-slate-550 dark:group-hover:text-slate-300'
                        }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span className="ml-2 px-2 py-0.5 text-[11px] font-bold rounded-full bg-brand-600 text-white">
                      {item.badge}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Sidebar Footer Controls */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-850 space-y-2">
          {/* Theme toggler */}
          <button
            onClick={toggleTheme}
            className="flex items-center justify-between w-full px-4 py-2 text-sm font-medium rounded-xl text-slate-550 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-850 transition-all duration-150"
          >
            <span className="flex items-center">
              {theme === 'dark' ? (
                <>
                  <Sun className="h-5 w-5 mr-3 text-amber-500" />
                  Light Mode
                </>
              ) : (
                <>
                  <Moon className="h-5 w-5 mr-3 text-indigo-500" />
                  Dark Mode
                </>
              )}
            </span>
          </button>

          {/* Logout */}
          <button
            onClick={handleLogout}
            className="flex items-center w-full px-4 py-2 text-sm font-medium rounded-xl text-red-650 hover:bg-red-50 dark:hover:bg-red-950/20 transition-all duration-150"
          >
            <LogOut className="h-5 w-5 mr-3 text-red-500" />
            Logout
          </button>
        </div>
      </aside>
    </>
  );
};
