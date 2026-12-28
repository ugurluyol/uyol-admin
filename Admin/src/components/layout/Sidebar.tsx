import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { usePanelMode } from '../../context/PanelModeContext';
import BrandLogo from '../ui/BrandLogo';
import {
  LayoutDashboard,
  Users,
  Car,
  ShieldAlert,
  ShieldCheck,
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
  Star,
  MessageSquare,
  Package,
  UserCheck,
  Calculator,
  AlertTriangle,
  UserX,
  Map,
  Globe,
  ChevronDown,
  ChevronRight,
  Search,
  Building2,
  Mail,
  Megaphone,
  Activity,
  Inbox,
  Receipt,
  CreditCard,
  Truck,
  Coins,
  Wifi,
  Smartphone,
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
  const { logout, user, isSuperAdmin } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { panelMode } = usePanelMode();
  const navigate = useNavigate();
  const location = useLocation();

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

  // ERP Mode Sidebar (SuperAdmin only — Road SaaS Admin + UYOL ERP Live Controls)
  const erpGroups: NavGroup[] = [
    {
      id: 'erp-core',
      label: 'ERP Platforma',
      icon: Building2,
      items: [
        { to: '/erp/overview', label: 'Panel (Ümumi baxış)', icon: LayoutDashboard },
        { to: '/erp/requests', label: 'Müraciətlər', icon: Inbox },
        { to: '/erp/landing-stats', label: 'Landing Statistikası', icon: BarChart3 },
        { to: '/erp/tenants', label: 'Şirkətlər & Biznes Admin', icon: Building2 },
        { to: '/erp/global-roles', label: 'Qlobal Rollar & İcazələr', icon: ShieldCheck },
        { to: '/erp/releases', label: 'Yeniliklər & Versiyalar', icon: Megaphone },
        { to: '/erp/invoices', label: 'Hesab-faktura və Aktlar', icon: Receipt },
        { to: '/erp/payments', label: 'Ödənişlər', icon: CreditCard },
        { to: '/erp/drivers', label: 'Sürücülər (ERP)', icon: Truck },
        { to: '/erp/users', label: 'ERP İstifadəçiləri', icon: Users },
        { to: '/erp/email', label: 'E-poçt', icon: Mail },
      ],
    },
    {
      id: 'erp-settings',
      label: 'Ayarlar & Audit',
      icon: Settings,
      items: [
        { to: '/erp/tariffs', label: 'Standart Tariflər', icon: Tags },
        { to: '/erp/currencies', label: 'Valyutalar və Məzənnə', icon: Coins },
        { to: '/erp/esim', label: 'e-SIM Paketləri', icon: Wifi },
        { to: '/erp/vpn', label: 'VPN Ölkələri', icon: Globe },
        { to: '/erp/app-distribution', label: 'Tətbiqin Paylanması', icon: Smartphone },
        { to: '/erp/requisites', label: 'Bizim Rekvizitlər', icon: FileText },
        { to: '/erp/audit', label: 'Audit və Dəstək', icon: Activity },
        { to: '/admin/accounts', label: 'Mərkəzi Hesablar', icon: ShieldAlert },
      ],
    },
  ];

  // UYOL Mode Sidebar (Tapşırıqlar, E-mail, Canlı Dəstək moved to Topbar!)
  const uyolGroups: NavGroup[] = isEmployee
    ? [
        {
          id: 'analytics',
          label: 'Analitika',
          icon: BarChart3,
          items: [{ to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard }],
        },
        {
          id: 'operations',
          label: 'Əməliyyatlar',
          icon: ShieldAlert,
          items: [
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
            { to: '/admin/accounts', label: 'Mərkəzi Hesablar', icon: ShieldAlert },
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
            { to: '/notifications', label: 'Bildirişlər', icon: Bell },
            { to: '/chat-templates', label: 'Çat Şablonları', icon: MessageSquare },
          ],
        },
      ];

  const groups = panelMode === 'erp' && isSuperAdmin ? erpGroups : uyolGroups;

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => ({
    'erp-core': true,
    'erp-settings': true,
    analytics: true,
    ocm: true,
    'users-drivers': false,
    services: false,
    operations: true,
  }));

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
        {/* Brand Book Logo Header */}
        <div className="flex items-center justify-between px-5 h-16 bg-[#1E1E1E] border-b border-[#333333]">
          <button
            type="button"
            onClick={() => {
              navigate(panelMode === 'erp' && isSuperAdmin ? '/erp/overview' : '/dashboard');
              onClose();
            }}
            className="focus:outline-none text-left"
          >
            <BrandLogo
              variant="dark"
              size="md"
              showBadge={false}
              subtitle={panelMode === 'erp' && isSuperAdmin ? 'ERP Admin Panel' : 'Admin Panel'}
            />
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
            const active = isGroupActive(group);
            const groupIsOpen = openGroups[group.id] ?? active;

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
                          <span className="flex items-center min-w-0">
                            <sub.icon
                              className={`h-3.5 w-3.5 mr-2 shrink-0 ${
                                isActive ? 'text-[#1E1E1E]' : 'opacity-75'
                              }`}
                            />
                            <span className="truncate">{sub.label}</span>
                          </span>
                        )}
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {!isEmployee && panelMode === 'uyol' && (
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
