import React, { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Header } from './Header';

export const Layout: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const isWidePage = location.pathname === '/mail' || location.pathname.startsWith('/support');

  return (
    <div className="flex h-screen overflow-hidden bg-[#F2F2F7] dark:bg-[#1E1E1E] transition-colors duration-200">
      {/* Sidebar Navigation */}
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      {/* Main Content Area */}
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        {/* Top Header */}
        <Header onMenuClick={() => setSidebarOpen(true)} />

        {/* Content Body */}
        <main className="flex-1 overflow-y-auto px-6 py-6 focus:outline-none">
          <div className={`${isWidePage ? 'max-w-[1600px]' : 'max-w-7xl'} mx-auto space-y-6`}>
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
};
