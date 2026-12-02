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
    if (path.startsWith('/tasks/settings')) return 'Tapşırıqlar — Ayarlar & WhatsApp Bot';
    if (path.startsWith('/tasks/calendar')) return 'Tapşırıqlar — Təqvim';
    if (path.startsWith('/tasks/list')) return 'Tapşırıqlar — Siyahı';
    if (path.startsWith('/tasks')) return 'Tapşırıqlar — Panom (Kanban)';
    if (path === '/mail') return 'Mail (Poçt)';
    if (path === '/mail/accounts') return 'Mail Hesabları';
    if (path.startsWith('/support')) return 'Canlı Dəstək (Support)';
    if (path.startsWith('/users')) return 'Users Management';
    if (path.startsWith('/drivers')) return 'Drivers Management';
    if (path.startsWith('/promocodes')) return 'Promocodes Management';
    if (path.startsWith('/cars')) return 'Cars Details Catalog';
    if (path.startsWith('/rules')) return 'Trip Rules';
    if (path.startsWith('/advantages')) return 'Comfort Advantages';
    if (path === '/settings') return 'Settings';
    return 'Admin Panel';
  };

  const displayName =
    [user?.firstName, user?.lastName].filter((s) => s && s.trim()).join(' ').trim() ||
    user?.email ||
    'Administrator';

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between px-6 h-16 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-b border-slate-200/60 dark:border-slate-800/80 shadow-sm">
      {/* Left side: Hamburger button + Page Title */}
      <div className="flex items-center space-x-4">
        <button
          onClick={onMenuClick}
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-850 dark:text-slate-400 focus:outline-none"
        >
          <Menu className="h-6 w-6" />
        </button>
        <h1 className="text-xl font-bold bg-gradient-to-r from-slate-900 to-slate-700 dark:from-slate-100 dark:to-slate-350 bg-clip-text text-transparent">
          {getPageTitle()}
        </h1>
      </div>

      {/* Right side: Support + Mail + Bell icon + Profile card */}
      <div className="flex items-center space-x-3">
        {/* Quick Support Chat shortcut */}
        <button
          type="button"
          onClick={() => navigate('/support')}
          title="Canlı Dəstək (Support)"
          aria-label="Canlı Dəstək"
          className="relative p-1.5 rounded-lg text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-850 hover:text-brand-600 transition-colors focus-visible:outline-2 focus-visible:outline-brand-600"
        >
          <Headset className="h-5 w-5" aria-hidden="true" />
        </button>

        {/* Quick Mail shortcut */}
        <button
          onClick={() => navigate('/mail')}
          title="UYOL Mail"
          className="relative p-1.5 rounded-lg text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-850 hover:text-brand-600 transition-colors focus:outline-none"
        >
          <Mail className="h-5 w-5" />
        </button>

        {/* Notification badge */}
        <button className="relative p-1.5 rounded-lg text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-850 hover:text-slate-650 transition-colors focus:outline-none">
          <Bell className="h-5 w-5" />
          <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-brand-600 ring-2 ring-white dark:ring-slate-900 animate-pulse" />
        </button>

        {/* Divider */}
        <div className="h-6 w-px bg-slate-200 dark:bg-slate-800" />

        {/* Profile indicator */}
        <button
          type="button"
          onClick={() => navigate('/settings')}
          title="Profil və şəkil tənzimləmələri"
          className="flex items-center space-x-2.5 p-1 pr-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-850 transition-colors focus:outline-none"
        >
          <div className="h-8 w-8 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 flex items-center justify-center border border-slate-250 dark:border-slate-700 text-slate-600 dark:text-slate-300 shrink-0">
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
          <span className="hidden md:inline-block text-sm font-semibold text-slate-700 dark:text-slate-300 max-w-[180px] truncate">
            {displayName}
          </span>
        </button>
      </div>
    </header>
  );
};
