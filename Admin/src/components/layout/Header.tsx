import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Menu,
  Bell,
  User,
  Mail,
  Headset,
  CheckSquare,
  ArrowLeftRight,
  Server,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { usePanelMode } from '../../context/PanelModeContext';
import { headlessMailApi } from '../../api/headlessMail.api';
import { supportApi } from '../../api/support.api';
import { tasksApi } from '../../api/tasks.api';
import { monitoringApi } from '../../api/monitoring.api';

interface HeaderProps {
  onMenuClick: () => void;
}

export const Header: React.FC<HeaderProps> = ({ onMenuClick }) => {
  const { user, isSuperAdmin, accountsConnected } = useAuth();
  const { panelMode, setPanelMode } = usePanelMode();
  const location = useLocation();
  const navigate = useNavigate();

  const { data: mailFolders } = useQuery({
    queryKey: ['headless-mail-folders', 'topbar'],
    queryFn: () => headlessMailApi.listFolders(),
    enabled: accountsConnected,
    refetchInterval: 60000,
    retry: false,
  });

  const inboxUnread =
    mailFolders?.find((f) => f.system_role === 'inbox')?.unread_count ?? 0;

  // Check if current user is allowed to see Live Support (SuperAdmin or assigned by SuperAdmin)
  const { data: supportAccess } = useQuery({
    queryKey: ['support-access-me', user?.email],
    queryFn: () => tasksApi.getSupportAccessMe(),
    enabled: Boolean(user),
    staleTime: 60000,
    retry: false,
  });

  const canSeeSupport = isSuperAdmin || Boolean(supportAccess?.canViewSupport);

  const { data: supportQueueStats } = useQuery({
    queryKey: ['admin-support-queue-stats'],
    queryFn: () => supportApi.getQueueStats(),
    enabled: canSeeSupport,
    refetchInterval: 30000,
    retry: false,
  });

  const supportWaitingCount = supportQueueStats?.waitingCount ?? 0;

  // Live 4-server health status dot & alert badge in Topbar (SuperAdmin only)
  const { data: monitorSummary } = useQuery({
    queryKey: ['monitoring-summary-topbar'],
    queryFn: () => monitoringApi.getSummary(),
    enabled: isSuperAdmin,
    refetchInterval: 15000,
    retry: false,
  });

  const monitorOverall = monitorSummary?.overallStatus || 'healthy';
  const monitorAlertCount = monitorSummary?.totals?.activeAlerts ?? 0;

  const getPageTitle = () => {
    const path = location.pathname;
    if (path.startsWith('/erp/tenants')) return 'ERP — Şirkətlər & Biznes Adminlər';
    if (path.startsWith('/erp/users')) return 'ERP — İstifadəçilər';
    if (path.startsWith('/erp/email')) return 'ERP — E-poçt';
    if (path.startsWith('/erp/audit')) return 'ERP — Audit və Dəstək';
    if (path.startsWith('/erp')) return 'ERP — Ümumi baxış';
    if (path === '/dashboard') return 'Dashboard';
    if (path === '/admin/regions') return 'Regionlar';
    if (path === '/admin/landing-analytics') return 'Landing Analitikası';
    if (path.startsWith('/tasks/reports')) return 'Tapşırıqlar — Hesabatlar';
    if (path.startsWith('/tasks/settings')) return 'Tapşırıqlar — Ayarlar və WhatsApp Bot';
    if (path.startsWith('/tasks/calendar')) return 'Tapşırıqlar — Təqvim';
    if (path.startsWith('/tasks/list')) return 'Tapşırıqlar — Siyahı';
    if (path.startsWith('/tasks')) return 'Tapşırıqlar — Panom';
    if (path === '/mail') return 'E-mail';
    if (path === '/mail/accounts') return 'Mail İdarəetmə Mərkəzi';
    if (path === '/admin/accounts') return 'Mərkəzi Hesablar (accounts.uyol.app)';
    if (path.startsWith('/admin/servers')) return 'Serverlər — Real-Time Monitorinq';
    if (path.startsWith('/support')) return 'Canlı Dəstək';
    if (path.startsWith('/ocm/bookings')) return 'Gedişlər (U-Yol)';
    if (path.startsWith('/ocm/packages')) return 'Bağlamalar (U-Send)';
    if (path.startsWith('/ocm/package-pricing')) return 'Bağlama Tarifləri';
    if (path.startsWith('/ocm/customers')) return 'Müştəri 360°';
    if (path.startsWith('/deleted-users') || path.startsWith('/users/deleted')) return 'Silinən Profillər';
    if (path.startsWith('/users')) return 'İstifadəçilər';
    if (path.startsWith('/drivers')) return 'Sürücülər';
    if (path.startsWith('/promocodes')) return 'Promokodlar';
    if (path.startsWith('/cars')) return 'Avtomobillər';
    if (path.startsWith('/rules')) return 'Gediş Qaydaları';
    if (path.startsWith('/advantages')) return 'Komfort Üstünlükləri';
    if (path.startsWith('/reports')) return 'Həftəlik Hesabatlar';
    if (path.startsWith('/potential-customers') || path.startsWith('/employee/leads')) return 'Potensial Müştərilər';
    if (path.startsWith('/reviews')) return 'Rəylər';
    if (path.startsWith('/complaints')) return 'Şikayətlər';
    if (path.startsWith('/analytics')) return 'Axtarış Analitikası';
    if (path.startsWith('/notifications')) return 'Bildirişlər';
    if (path.startsWith('/chat-templates')) return 'Çat Şablonları';
    if (path === '/settings') return 'Ayarlar';
    return panelMode === 'erp' ? 'ERP Admin Panel' : 'Admin Panel';
  };

  const displayName =
    [user?.firstName, user?.lastName].filter((s) => s && s.trim()).join(' ').trim() ||
    user?.email ||
    'Administrator';

  const isTasksActive = location.pathname.startsWith('/tasks');
  const isMailActive = location.pathname.startsWith('/mail');
  const isSupportActive = location.pathname.startsWith('/support');
  const isServersActive = location.pathname.startsWith('/admin/servers');

  const handleTogglePanel = () => {
    if (panelMode === 'uyol') {
      setPanelMode('erp');
      navigate('/erp/overview');
    } else {
      setPanelMode('uyol');
      navigate('/dashboard');
    }
  };

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-3 px-4 sm:px-6 h-16 bg-[#FCFCFC]/95 dark:bg-[#1E1E1E]/95 backdrop-blur-md border-b border-[#E6E6E6] dark:border-[#333333]">
      {/* Left side: Hamburger + Page Title */}
      <div className="flex items-center space-x-3 min-w-0">
        <button
          type="button"
          onClick={onMenuClick}
          aria-label="Menyunu açın"
          className="lg:hidden p-2 rounded-[10px] text-[#3A3A3A] hover:bg-[#F2F2F2] dark:hover:bg-[#2A2A2A] dark:text-[#CCCCCC] focus:outline-none shrink-0"
        >
          <Menu className="h-5 w-5" />
        </button>
        <h1 className="text-base sm:text-lg font-semibold tracking-tight text-[#333333] dark:text-[#F2F2F2] truncate">
          {getPageTitle()}
        </h1>
      </div>

      {/* Right side: Shared Topbar Navigation (identical across UYOL & ERP panels) */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* SuperAdmin-only ERP <-> UYOL Panel Switcher */}
        {isSuperAdmin && (
          <button
            type="button"
            onClick={handleTogglePanel}
            title={panelMode === 'uyol' ? 'ERP Admin Panelinə keçin' : 'UYOL Admin Panelinə qayıdın'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-semibold bg-[#1E1E1E] hover:bg-[#333333] text-[#DDF32C] dark:bg-[#DDF32C] dark:hover:bg-[#CEE420] dark:text-[#1E1E1E] transition-colors focus-visible:outline-2 focus-visible:outline-[#DDF32C]"
          >
            <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{panelMode === 'uyol' ? 'ERP' : 'UYOL'}</span>
          </button>
        )}

        {/* SuperAdmin-only Real-Time Server Monitoring (Icon + Label + Live Status Dot) */}
        {isSuperAdmin && (
          <button
            type="button"
            onClick={() => navigate('/admin/servers')}
            title="4 Serverin Real-Time Texniki Vəziyyəti"
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-[10px] text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#DDF32C] ${
              isServersActive
                ? 'bg-[#DDF32C] text-[#1E1E1E]'
                : 'text-[#3A3A3A] dark:text-[#CCCCCC] hover:bg-[#F2F2F2] dark:hover:bg-[#2A2A2A]'
            }`}
          >
            <span className="relative flex items-center">
              <Server className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span
                className={`absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full ring-1 ring-white dark:ring-[#1E1E1E] ${
                  monitorOverall === 'critical'
                    ? 'bg-red-500 animate-pulse'
                    : monitorOverall === 'warning'
                      ? 'bg-amber-500 animate-pulse'
                      : 'bg-emerald-500'
                }`}
              />
            </span>
            <span className="hidden sm:inline">Serverlər</span>
            {monitorAlertCount > 0 && (
              <span
                className={`px-1.5 py-0.5 text-[10px] font-bold rounded-full leading-none ${
                  monitorOverall === 'critical'
                    ? 'bg-red-600 text-white'
                    : isServersActive
                      ? 'bg-[#1E1E1E] text-[#DDF32C]'
                      : 'bg-amber-500 text-[#1E1E1E]'
                }`}
              >
                {monitorAlertCount}
              </span>
            )}
          </button>
        )}

        {/* Tapşırıqlar (Icon + Label) */}
        <button
          type="button"
          onClick={() => navigate('/tasks/board')}
          className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-[10px] text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#DDF32C] ${
            isTasksActive
              ? 'bg-[#DDF32C] text-[#1E1E1E]'
              : 'text-[#3A3A3A] dark:text-[#CCCCCC] hover:bg-[#F2F2F2] dark:hover:bg-[#2A2A2A]'
          }`}
        >
          <CheckSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">Tapşırıqlar</span>
        </button>

        {/* E-mail (Icon + Label + Unread Badge) */}
        <button
          type="button"
          onClick={() => navigate('/mail')}
          className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-[10px] text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#DDF32C] ${
            isMailActive
              ? 'bg-[#DDF32C] text-[#1E1E1E]'
              : 'text-[#3A3A3A] dark:text-[#CCCCCC] hover:bg-[#F2F2F2] dark:hover:bg-[#2A2A2A]'
          }`}
        >
          <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">E-mail</span>
          {inboxUnread > 0 && (
            <span
              className={`px-1.5 py-0.5 text-[10px] font-bold rounded-full leading-none ${
                isMailActive
                  ? 'bg-[#1E1E1E] text-[#DDF32C]'
                  : 'bg-[#DDF32C] text-[#1E1E1E]'
              }`}
            >
              {inboxUnread}
            </span>
          )}
        </button>

        {/* Canlı Dəstək (Icon + Label + Waiting Badge — SuperAdmin or Assigned Support Agents ONLY) */}
        {canSeeSupport && (
          <button
            type="button"
            onClick={() => navigate('/support')}
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-[10px] text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#DDF32C] ${
              isSupportActive
                ? 'bg-[#DDF32C] text-[#1E1E1E]'
                : 'text-[#3A3A3A] dark:text-[#CCCCCC] hover:bg-[#F2F2F2] dark:hover:bg-[#2A2A2A]'
            }`}
          >
            <Headset className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Canlı Dəstək</span>
            {supportWaitingCount > 0 && (
              <span
                className={`px-1.5 py-0.5 text-[10px] font-bold rounded-full leading-none ${
                  isSupportActive
                    ? 'bg-[#1E1E1E] text-[#DDF32C]'
                    : 'bg-[#DDF32C] text-[#1E1E1E]'
                }`}
              >
                {supportWaitingCount}
              </span>
            )}
          </button>
        )}

        {/* Notifications */}
        <button
          type="button"
          onClick={() => navigate('/notifications')}
          title="Bildirişlər"
          aria-label="Bildirişlər"
          className="relative p-2 rounded-[10px] text-[#3A3A3A] dark:text-[#CCCCCC] hover:bg-[#F2F2F2] dark:hover:bg-[#2A2A2A] transition-colors focus-visible:outline-2 focus-visible:outline-[#DDF32C]"
        >
          <Bell className="h-4.5 w-4.5" />
          <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#DDF32C] ring-2 ring-[#1E1E1E]" />
        </button>

        <div className="h-6 w-px bg-[#E6E6E6] dark:bg-[#333333] mx-0.5" />

        {/* Profile indicator */}
        <button
          type="button"
          onClick={() => navigate('/settings')}
          title="Profil və şəkil tənzimləmələri"
          className="flex items-center space-x-2 p-1 pr-2 rounded-[10px] hover:bg-[#F2F2F2] dark:hover:bg-[#2A2A2A] transition-colors focus:outline-none"
        >
          <div className="h-8 w-8 rounded-[8px] overflow-hidden bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center font-semibold text-xs shrink-0">
            {user?.profilePictureUrl || user?.profilePicture ? (
              <img
                src={user.profilePictureUrl || user.profilePicture}
                alt={displayName}
                className="h-full w-full object-cover"
              />
            ) : (
              <User className="h-4 w-4" />
            )}
          </div>
          <span className="hidden xl:inline-block text-xs font-semibold text-[#333333] dark:text-[#F2F2F2] max-w-[140px] truncate">
            {displayName}
          </span>
        </button>
      </div>
    </header>
  );
};
