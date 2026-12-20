import React, { createContext, useContext, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';

export type AdminPanelMode = 'uyol' | 'erp';

interface PanelModeContextType {
  panelMode: AdminPanelMode;
  setPanelMode: (mode: AdminPanelMode) => void;
}

const STORAGE_KEY = 'uyol_admin_panel_mode';

const PanelModeContext = createContext<PanelModeContextType | undefined>(undefined);

export const PanelModeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isSuperAdmin } = useAuth();
  const location = useLocation();

  const [panelMode, setPanelModeState] = useState<AdminPanelMode>(() => {
    const saved = sessionStorage.getItem(STORAGE_KEY);
    return saved === 'erp' ? 'erp' : 'uyol';
  });

  // Non-superadmins are always locked to UYOL mode
  useEffect(() => {
    if (!isSuperAdmin && panelMode !== 'uyol') {
      setPanelModeState('uyol');
      sessionStorage.setItem(STORAGE_KEY, 'uyol');
    }
  }, [isSuperAdmin, panelMode]);

  // Sync mode automatically when navigating directly to /erp* or UYOL-specific routes
  useEffect(() => {
    if (!isSuperAdmin) return;
    const p = location.pathname;
    if (p.startsWith('/erp')) {
      setPanelModeState('erp');
      sessionStorage.setItem(STORAGE_KEY, 'erp');
    } else if (
      !p.startsWith('/tasks') &&
      !p.startsWith('/mail') &&
      !p.startsWith('/support') &&
      !p.startsWith('/settings') &&
      !p.startsWith('/notifications')
    ) {
      setPanelModeState('uyol');
      sessionStorage.setItem(STORAGE_KEY, 'uyol');
    }
  }, [location.pathname, isSuperAdmin]);

  const setPanelMode = (mode: AdminPanelMode) => {
    const next: AdminPanelMode = isSuperAdmin ? mode : 'uyol';
    setPanelModeState(next);
    sessionStorage.setItem(STORAGE_KEY, next);
  };

  return (
    <PanelModeContext.Provider value={{ panelMode: isSuperAdmin ? panelMode : 'uyol', setPanelMode }}>
      {children}
    </PanelModeContext.Provider>
  );
};

export const usePanelMode = (): PanelModeContextType => {
  const ctx = useContext(PanelModeContext);
  if (!ctx) {
    throw new Error('usePanelMode must be used within PanelModeProvider');
  }
  return ctx;
};
