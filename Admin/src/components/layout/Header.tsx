import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Menu, Bell, User, Mail, Headset } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface HeaderProps {
  onMenuClick: () => void;
}

export const Header: React.FC<HeaderProps> = ({ onMenuClick }) => {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const getPageTitle = () => {
    const path = location.pathname;
    if (path === '/dashboard') return 'Dashboard';
    if (path === '/admin/regions') return 'Regionlar';
    if (path === '/admin/landing-analytics') return 'Landing Analitikası';
    if (path.startsWith('/tasks/reports')) return 'Tapşırıqlar — Hesabatlar';
    if (path.startsWith('/tasks/settings')) return 'Tapşırıqlar — Ayarlar və WhatsApp Bot';
    if (path.startsWith('/tasks/calendar')) return 'Tapşırıqlar — Təqvim';
    if (path.startsWith('/tasks/list')) return 'Tapşırıqlar — Siyahı';
    if (path.startsWith('/tasks')) return 'Tapşırıqlar — Panom';
    if (path === '/mail') return 'Poçt (Mail)';
    if (path === '/mail/accounts') return 'Poçt Hesabları';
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
    return 'Admin Panel';
  };

  const displayName =
    [user?.firstName, user?.lastName].filter((s) => s && s.trim()).join(' ').trim() ||
    user?.email ||
    'Administrator';

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between px-6 h-16 bg-[#FCFCFC]/95 dark:bg-[#1E1E1E]/95 backdrop-blur-md border-b border-[#E6E6E6] dark:border-[#333333]">
      {/* Left side: Hamburger button + Page Title */}
      <div className="flex items-center space-x-3.5">
        <button
          type="button"
          onClick={onMenuClick}
          aria-label="Menyunu açın"
          className="lg:hidden p-2 rounded-[10px] text-[#3A3A3A] hover:bg-[#F2F2F2] dark:hover:bg-[#2A2A2A] dark:text-[#CCCCCC] focus:outline-none"
        >
          <Menu className="h-5 w-5" />
        </button>
        <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-[#333333] dark:text-[#F2F2F2]">
          {getPageTitle()}
        </h1>
      </div>

      {/* Right side: Support + Mail + Bell icon + Profile card */}
      <div className="flex items-center space-x-2">
        <button
          type="button"
          onClick={() => navigate('/support')}
          title="Canlı Dəstək"
          aria-label="Canlı Dəstək"
          className="relative p-2 rounded-[10px] text-[#3A3A3A] dark:text-[#CCCCCC] hover:bg-[#F2F2F2] dark:hover:bg-[#2A2A2A] transition-colors focus-visible:outline-2 focus-visible:outline-[#DDF32C]"
        >
          <Headset className="h-5 w-5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => navigate('/mail')}
          title="U YOL Poçt"
          aria-label="Poçt"
          className="relative p-2 rounded-[10px] text-[#3A3A3A] dark:text-[#CCCCCC] hover:bg-[#F2F2F2] dark:hover:bg-[#2A2A2A] transition-colors focus-visible:outline-2 focus-visible:outline-[#DDF32C]"
        >
          <Mail className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => navigate('/notifications')}
          title="Bildirişlər"
          aria-label="Bildirişlər"
          className="relative p-2 rounded-[10px] text-[#3A3A3A] dark:text-[#CCCCCC] hover:bg-[#F2F2F2] dark:hover:bg-[#2A2A2A] transition-colors focus-visible:outline-2 focus-visible:outline-[#DDF32C]"
        >
          <Bell className="h-5 w-5" />
          <span className="absolute top-2 right-2 h-2 w-2 rounded-full bg-[#DDF32C] ring-2 ring-[#1E1E1E]" />
        </button>

        <div className="h-6 w-px bg-[#E6E6E6] dark:bg-[#333333] mx-1" />

        <button
          type="button"
          onClick={() => navigate('/settings')}
          title="Profil və şəkil tənzimləmələri"
          className="flex items-center space-x-2.5 p-1 pr-2.5 rounded-[10px] hover:bg-[#F2F2F2] dark:hover:bg-[#2A2A2A] transition-colors focus:outline-none"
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
          <span className="hidden md:inline-block text-sm font-medium text-[#333333] dark:text-[#F2F2F2] max-w-[180px] truncate">
            {displayName}
          </span>
        </button>
      </div>
    </header>
  );
};
