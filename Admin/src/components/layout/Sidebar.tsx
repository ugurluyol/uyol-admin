import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { mailApi } from '../../api/mail.api';
import { supportApi } from '../../api/support.api';
import BrandLogo from '../ui/BrandLogo';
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
            { to: '/employee/leads', label: 'Müştəri müraciətləri', icon: UserPlus },
            { to: '/rules', label: 'Gediş Qaydaları', icon: ShieldAlert },
          ],
        },
      ]
    : [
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
        {
          id: 'communication',
          label: 'Əlaqə və Poçt',
          icon: Mail,
          items: [
            {
              to: '/support',
              label: 'Canlı Dəstək',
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
            { to: '/chat-templates', label: 'Çat Şablonları', icon: MessageSquare },
          ],
        },
        {
          id: 'ocm',
          label: 'Gediş və Bağlamalar',
          icon: Car,
          items: [
            { to: '/ocm/bookings', label: 'Gedişlər (U-Yol)', icon: Car },
            { to: '/ocm/packages', label: 'Bağlamalar (U-Send)', icon: Package },
            { to: '/ocm/package-pricing', label: 'Bağlama Tarifləri', icon: Calculator },
            { to: '/ocm/customers', label: 'Müştəri 360°', icon: UserCheck },
          ],
        },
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
        {
          id: 'services',
          label: 'Xidmət və Qaydalar',
          icon: ShieldAlert,
          items: [
            { to: '/promocodes', label: 'Promokodlar', icon: Ticket },
            { to: '/rules', label: 'Gediş Qaydaları', icon: ShieldAlert },
            { to: '/advantages', label: 'Komfort Üstünlükləri', icon: Tags },
            { to: '/reviews', label: 'Rəylər', icon: Star },
            { to: '/complaints', label: 'Şikayətlər', icon: AlertTriangle },
          ],
        },
      ];

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    const curPath = location.pathname;
    groups.forEach((g) => {
      const hasMatch = g.items.some((item) =>
        item.end ? curPath === item.to : curPath.startsWith(item.to)
      );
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

  const isGroupActive = (group: NavGroup) =>
    group.items.some((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)
    );

  return (
    <>
      {isOpen && (
        <div
          onClick={onClose}
          className="fixed inset-0 z-40 bg-[#1E1E1E]/55 backdrop-blur-xs lg:hidden transition-opacity duration-200"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col w-64 bg-[#FCFCFC] dark:bg-[#1E1E1E] border-r border-[#E6E6E6] dark:border-[#333333] transform lg:translate-x-0 lg:static transition-transform duration-200 ease-in-out ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Book Logo Header (Dark #1E1E1E splash cap with Lime «U» + White «YOL») */}
        <div className="flex items-center justify-between px-5 h-16 bg-[#1E1E1E] border-b border-[#333333]">
          <button
            type="button"
            onClick={() => {
              navigate('/dashboard');
              onClose();
            }}
            className="focus:outline-none"
          >
            <BrandLogo variant="dark" size="md" showBadge={false} subtitle="Admin Panel" />
          </button>
          <span className="h-1.5 w-6 rounded-full bg-[#DDF32C]" aria-hidden="true" />
        </div>

        {/* User profile snippet */}
        <div className="p-3.5 border-b border-[#E6E6E6] dark:border-[#333333]">
          <button
            type="button"
            onClick={() => {
              navigate('/settings');
              onClose();
            }}
            title="Profil və şəkil tənzimləmələri"
            className="w-full text-left flex items-center space-x-3 p-2 bg-[#F2F2F2] hover:bg-[#E6E6E6] dark:bg-[#262626] dark:hover:bg-[#333333] rounded-[10px] transition-colors"
          >
            <div className="h-9 w-9 rounded-[8px] overflow-hidden bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center font-semibold text-sm shrink-0">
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
              <p className="text-sm font-semibold truncate text-[#333333] dark:text-[#F2F2F2]">
                {displayName}
              </p>
              <p className="text-[11px] truncate text-[#666666] dark:text-[#8C8C8C]">{displayRole}</p>
            </div>
          </button>
        </div>

        {/* Navigation list */}
        <nav className="flex-1 px-3 py-3 space-y-1.5 overflow-y-auto support-scroller">
          {groups.map((group) => {
            const groupIsOpen = Boolean(openGroups[group.id]);
            const active = isGroupActive(group);

            return (
              <div key={group.id} className="mb-1">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  className={`flex items-center justify-between w-full px-3 py-2 rounded-[10px] text-xs font-semibold tracking-wide transition-all duration-150 ${
                    active
                      ? 'bg-[#F2F2F2] text-[#1E1E1E] dark:bg-[#262626] dark:text-[#DDF32C]'
                      : 'text-[#3A3A3A] dark:text-[#B5B5B5] hover:bg-[#F2F2F2] dark:hover:bg-[#262626]'
                  }`}
                >
                  <span className="flex items-center">
                    <group.icon
                      className={`h-4 w-4 mr-2.5 ${
                        active ? 'text-[#1E1E1E] dark:text-[#DDF32C]' : 'text-[#666666] dark:text-[#8C8C8C]'
                      }`}
                    />
                    <span>{group.label}</span>
                  </span>
                  {groupIsOpen ? (
                    <ChevronDown className="h-3.5 w-3.5 text-[#8C8C8C]" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 text-[#8C8C8C]" />
                  )}
                </button>

                {groupIsOpen && (
                  <div className="mt-1 ml-3 pl-2.5 border-l border-[#E6E6E6] dark:border-[#333333] space-y-0.5">
                    {group.items.map((sub) => (
                      <NavLink
                        key={sub.to}
                        to={sub.to}
                        end={sub.end}
                        onClick={onClose}
                        className={({ isActive }) =>
                          `flex items-center justify-between px-3 py-2 rounded-[10px] text-xs transition-colors ${
                            isActive
                              ? 'bg-[#DDF32C] text-[#1E1E1E] font-semibold'
                              : 'text-[#3A3A3A] dark:text-[#B5B5B5] font-normal hover:bg-[#F2F2F2] dark:hover:bg-[#262626] hover:text-[#1E1E1E] dark:hover:text-[#F2F2F2]'
                          }`
                        }
                      >
                        {({ isActive }) => (
                          <>
                            <span className="flex items-center min-w-0">
                              <sub.icon
                                className={`h-3.5 w-3.5 mr-2 shrink-0 ${
                                  isActive ? 'text-[#1E1E1E]' : 'opacity-75'
                                }`}
                              />
                              <span className="truncate">{sub.label}</span>
                            </span>
                            {sub.badge !== undefined && (
                              <span
                                className={`ml-1.5 px-1.5 py-0.5 text-[10px] font-semibold rounded-full ${
                                  isActive
                                    ? 'bg-[#1E1E1E] text-[#DDF32C]'
                                    : 'bg-[#DDF32C] text-[#1E1E1E]'
                                }`}
                              >
                                {sub.badge}
                              </span>
                            )}
                          </>
                        )}
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {!isEmployee && (
            <div className="pt-1">
              <NavLink
                to="/settings"
                onClick={onClose}
                className={({ isActive }) =>
                  `flex items-center px-3 py-2 rounded-[10px] text-xs font-semibold transition-all duration-150 ${
                    isActive
                      ? 'bg-[#DDF32C] text-[#1E1E1E]'
                      : 'text-[#3A3A3A] dark:text-[#B5B5B5] hover:bg-[#F2F2F2] dark:hover:bg-[#262626]'
                  }`
                }
              >
                <Settings className="h-4 w-4 mr-2.5" />
                <span>Ayarlar</span>
              </NavLink>
            </div>
          )}
        </nav>

        {/* Sidebar Footer Controls */}
        <div className="p-3.5 border-t border-[#E6E6E6] dark:border-[#333333] space-y-1.5">
          <button
            type="button"
            onClick={toggleTheme}
            className="flex items-center justify-between w-full px-3.5 py-2 text-xs font-medium rounded-[10px] text-[#3A3A3A] dark:text-[#CCCCCC] hover:bg-[#F2F2F2] dark:hover:bg-[#262626] transition-all duration-150"
          >
            <span className="flex items-center">
              {theme === 'dark' ? (
                <>
                  <Sun className="h-4 w-4 mr-2.5 text-[#DDF32C]" />
                  Açıq rejim
                </>
              ) : (
                <>
                  <Moon className="h-4 w-4 mr-2.5 text-[#333333]" />
                  Tünd rejim
                </>
              )}
            </span>
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="flex items-center w-full px-3.5 py-2 text-xs font-medium rounded-[10px] text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-all duration-150"
          >
            <LogOut className="h-4 w-4 mr-2.5" />
            Çıxış
          </button>
        </div>
      </aside>
    </>
  );
};
