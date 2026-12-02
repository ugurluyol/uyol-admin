import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { mailApi } from '../../api/mail.api';
import { supportApi } from '../../api/support.api';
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
  Search,
  Headset,
} from 'lucide-react';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

interface NavSubItem {
  to: string;
  label: string;
  icon: React.ComponentType<any>;
  badge?: number;
  end?: boolean;
}

interface NavGroup {
  id: string;
  label: string;
  icon: React.ComponentType<any>;
  items: NavSubItem[];
}

export const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose }) => {
  const { logout, user, isSuperAdmin, mailSession, mailEmail } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const { data: mailFoldersData } = useQuery({
    queryKey: ['mail-folders', mailEmail],
    queryFn: () => mailApi.getFolders(),
    enabled: Boolean(mailSession),
    refetchInterval: 60000,
    retry: false,
  });

  const inboxUnread =
    mailFoldersData?.folders?.find((f) => f.type === 'inbox')?.unread ?? 0;

  const { data: supportQueueStats } = useQuery({
    queryKey: ['admin-support-queue-stats'],
    queryFn: () => supportApi.getQueueStats(),
    refetchInterval: 30000,
    retry: false,
  });

  const supportWaitingCount = supportQueueStats?.waitingCount ?? 0;

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const isEmployee =
    user?.roles?.includes('EMPLOYEE') && !user?.roles?.includes('ADMIN') && !isSuperAdmin;

  const displayName =
    [user?.firstName, user?.lastName].filter((s) => s && s.trim()).join(' ').trim() ||
    user?.email ||
    'Admin';

  const displayRole = isSuperAdmin
    ? 'SUPER_ADMIN'
    : user?.roles?.includes('ADMIN')
    ? 'ADMIN'
    : user?.roles?.[0] || 'ADMIN';

  // Navigation Groups Configuration
  const groups: NavGroup[] = isEmployee
    ? [
        {
          id: 'analytics',
          label: 'Analitika',
          icon: BarChart3,
          items: [{ to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard }],
        },
        {
          id: 'tasks',
          label: 'Tapşırıqlar',
          icon: CheckSquare,
          items: [
            { to: '/tasks/board', label: 'Panom (Kanban)', icon: Kanban },
            { to: '/tasks/list', label: 'Siyahı', icon: ListChecks },
            { to: '/tasks/calendar', label: 'Təqvim', icon: CalendarDays },
          ],
        },
        {
          id: 'operations',
          label: 'Əməliyyatlar',
          icon: ShieldAlert,
          items: [
            {
              to: '/support',
              label: 'Canlı Dəstək',
              icon: Headset,
              badge: supportWaitingCount > 0 ? supportWaitingCount : undefined,
            },
            { to: '/employee/leads', label: 'My Leads', icon: UserPlus },
            { to: '/rules', label: 'Trip Rules', icon: ShieldAlert },
          ],
        },
      ]
    : [
        // 1. Analitika (First as requested)
        {
          id: 'analytics',
          label: 'Analitika',
          icon: BarChart3,
          items: [
            { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
            { to: '/admin/regions', label: 'Regionlar', icon: Map },
            { to: '/admin/landing-analytics', label: 'Landing Analitikası', icon: Globe },
            { to: '/analytics', label: 'Axtarış Analitikası', icon: Search },
            { to: '/reports', label: 'Həftəlik Hesabatlar', icon: FileText },
          ],
        },
        // 2. Tapşırıqlar (Second as requested)
        {
          id: 'tasks',
          label: 'Tapşırıqlar',
          icon: CheckSquare,
          items: [
            { to: '/tasks/board', label: 'Panom (Kanban)', icon: Kanban },
            { to: '/tasks/list', label: 'Siyahı', icon: ListChecks },
            { to: '/tasks/calendar', label: 'Təqvim', icon: CalendarDays },
            { to: '/tasks/reports', label: 'Hesabatlar', icon: PieChart },
            { to: '/tasks/settings', label: 'Ayarlar', icon: SlidersHorizontal },
          ],
        },
        // 3. Əlaqə və Poçt (Right under Tapşırıqlar)
        {
          id: 'communication',
          label: 'Əlaqə və Poçt',
          icon: Mail,
          items: [
            {
              to: '/support',
              label: 'Canlı Dəstək (Support)',
              icon: Headset,
              badge: supportWaitingCount > 0 ? supportWaitingCount : undefined,
            },
            {
              to: '/mail',
              label: 'Mail (Poçt)',
              icon: Mail,
              badge: inboxUnread > 0 ? inboxUnread : undefined,
              end: true,
            },
            ...(isSuperAdmin
              ? [{ to: '/mail/accounts', label: 'Mail Hesabları', icon: MailPlus }]
              : []),
            { to: '/notifications', label: 'Bildirişlər', icon: Bell },
            { to: '/chat-templates', label: 'Chat Templates', icon: MessageSquare },
          ],
        },
        // 4. Sifarişlər və Gedişlər (OCM)
        {
          id: 'ocm',
          label: 'Gediş və Bağlamalar',
          icon: Car,
          items: [
            { to: '/ocm/bookings', label: 'Bookings (Gedişlər)', icon: Car },
            { to: '/ocm/packages', label: 'Packages (Bağlamalar)', icon: Package },
            { to: '/ocm/package-pricing', label: 'Package Pricing', icon: Calculator },
            { to: '/ocm/customers', label: 'Customer 360°', icon: UserCheck },
          ],
        },
        // 5. İstifadəçilər
        {
          id: 'users-drivers',
          label: 'İstifadəçilər',
          icon: Users,
          items: [
            { to: '/users', label: 'İstifadəçilər', icon: Users },
            { to: '/deleted-users', label: 'Silinən Profillər', icon: UserX },
            { to: '/drivers', label: 'Sürücülər', icon: CarFront },
            { to: '/cars', label: 'Avtomobillər', icon: CarFront },
            { to: '/potential-customers', label: 'Potensial Müştərilər', icon: UserPlus },
          ],
        },
        // 6. Xidmət və Qaydalar
        {
          id: 'services',
          label: 'Xidmət və Qaydalar',
          icon: ShieldAlert,
          items: [
            { to: '/promocodes', label: 'Promocodes', icon: Ticket },
            { to: '/rules', label: 'Trip Rules', icon: ShieldAlert },
            { to: '/advantages', label: 'Comfort Advantages', icon: Tags },
            { to: '/reviews', label: 'Reviews', icon: Star },
            { to: '/complaints', label: 'Complaints (Şikayətlər)', icon: AlertTriangle },
          ],
        },
      ];

  // Initialize open groups based on current URL path
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    const curPath = location.pathname;
    groups.forEach((g) => {
      const hasMatch = g.items.some((item) =>
        item.end ? curPath === item.to : curPath.startsWith(item.to)
      );
      // Keep Analytics and Tasks open by default, or if any route in the group is active
      initial[g.id] = hasMatch || g.id === 'analytics' || g.id === 'tasks';
    });
    return initial;
  });

  const toggleGroup = (groupId: string) => {
    setOpenGroups((prev) => ({
      ...prev,
      [groupId]: !prev[groupId],
    }));
  };

  const isGroupActive = (group: NavGroup) => {
    return group.items.some((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)
    );
  };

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
        className={`fixed inset-y-0 left-0 z-40 flex flex-col w-64 bg-white dark:bg-slate-900 border-r border-slate-200/60 dark:border-slate-800/80 transform lg:translate-x-0 lg:static transition-transform duration-200 ease-in-out ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Header/Logo */}
        <div className="flex items-center justify-between px-6 h-16 border-b border-slate-150 dark:border-slate-800">
          <div className="flex items-center space-x-2">
            <img
              src="/favicon.svg"
              alt="UYOL Logo"
              className="h-9 w-9 object-contain rounded-lg flex-shrink-0"
            />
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
              <p className="text-xs truncate text-slate-400">{displayRole}</p>
            </div>
          </button>
        </div>

        {/* Navigation list */}
        <nav className="flex-1 px-3 py-3 space-y-1.5 overflow-y-auto">
          {groups.map((group) => {
            const isOpen = Boolean(openGroups[group.id]);
            const active = isGroupActive(group);

            return (
              <div key={group.id} className="mb-1">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  className={`flex items-center justify-between w-full px-3.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider transition-all duration-150 ${
                    active
                      ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-400'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-850'
                  }`}
                >
                  <span className="flex items-center">
                    <group.icon className="h-4 w-4 mr-2.5 text-brand-600 dark:text-brand-400" />
                    <span>{group.label}</span>
                  </span>
                  {isOpen ? (
                    <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                  )}
                </button>

                {isOpen && (
                  <div className="mt-1 ml-3 pl-2.5 border-l border-slate-200 dark:border-slate-800 space-y-0.5">
                    {group.items.map((sub) => (
                      <NavLink
                        key={sub.to}
                        to={sub.to}
                        end={sub.end}
                        onClick={onClose}
                        className={({ isActive }) =>
                          `flex items-center justify-between px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                            isActive
                              ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-300 font-semibold'
                              : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-850 hover:text-slate-800 dark:hover:text-slate-200'
                          }`
                        }
                      >
                        <span className="flex items-center min-w-0">
                          <sub.icon className="h-3.5 w-3.5 mr-2 shrink-0 opacity-75" />
                          <span className="truncate">{sub.label}</span>
                        </span>
                        {sub.badge !== undefined && (
                          <span className="ml-1.5 px-1.5 py-0.2 text-[10px] font-bold rounded-full bg-brand-600 text-white">
                            {sub.badge}
                          </span>
                        )}
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {/* Settings as standalone bottom item for non-employees */}
          {!isEmployee && (
            <div className="pt-1">
              <NavLink
                to="/settings"
                onClick={onClose}
                className={({ isActive }) =>
                  `flex items-center px-3.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider transition-all duration-150 ${
                    isActive
                      ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-400'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-850'
                  }`
                }
              >
                <Settings className="h-4 w-4 mr-2.5 text-brand-600 dark:text-brand-400" />
                <span>Settings</span>
              </NavLink>
            </div>
          )}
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
