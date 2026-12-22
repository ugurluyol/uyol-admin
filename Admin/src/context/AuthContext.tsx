import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authApi } from '../api/auth.api';
import { usersApi } from '../api/users.api';
import {
  accountsApi,
  clearStoredAccountsSession,
  getStoredAccountsToken,
  getStoredAccountsUser,
  setStoredAccountsSession,
} from '../api/accounts.api';
import { SignInRequest, MfaVerifyRequest, AuthResponseDto } from '../types/auth';
import { UserProfileResponseDto } from '../types/user';
import type { CentralAccount } from '../types/accounts';

export interface LoginResult {
  mfaRequired?: boolean;
  mfaChallengeToken?: string;
}

interface AuthContextType {
  user: UserProfileResponseDto | null;
  accountsUser: CentralAccount | null;
  accountsConnected: boolean;
  isAuthenticated: boolean;
  isLoading: boolean;
  isSuperAdmin: boolean;
  mailSession: string | null;
  mailEmail: string | null;
  setMailConnection: (session: string, email: string) => void;
  clearMailConnection: () => void;
  login: (data: SignInRequest) => Promise<LoginResult>;
  completeMfaLogin: (data: MfaVerifyRequest) => Promise<void>;
  connectAccountsSession: (accessToken: string, refreshToken?: string | null, account?: CentralAccount | null) => void;
  disconnectAccountsSession: () => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshAccountsProfile: () => Promise<CentralAccount | null>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function mapCentralAccountToUserProfile(acc: CentralAccount): UserProfileResponseDto {
  const flatRoles: string[] = [];
  for (const r of acc.roles || []) {
    if (r.role === 'SUPER_ADMIN') {
      if (!flatRoles.includes('SUPER_ADMIN')) flatRoles.push('SUPER_ADMIN');
      if (!flatRoles.includes('ADMIN')) flatRoles.push('ADMIN');
    } else if (['UYOL_ADMIN', 'ERP_ADMIN', 'ERP_BUSINESS_ADMIN'].includes(r.role)) {
      if (!flatRoles.includes('ADMIN')) flatRoles.push('ADMIN');
    }
    if (!flatRoles.includes(r.role)) flatRoles.push(r.role);
  }
  return {
    uid: acc.uid,
    email: acc.email || undefined,
    phoneNumber: acc.phoneNumber || undefined,
    firstName: acc.firstName || undefined,
    lastName: acc.lastName || undefined,
    fullName: acc.fullName || acc.email || 'Admin',
    profilePictureUrl: acc.avatarUrl || undefined,
    roles: flatRoles.length ? flatRoles : ['ADMIN'],
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfileResponseDto | null>(null);
  const [accountsUser, setAccountsUser] = useState<CentralAccount | null>(() => getStoredAccountsUser());
  const [accountsConnected, setAccountsConnected] = useState<boolean>(() => Boolean(getStoredAccountsToken()));
  const [isLoading, setIsLoading] = useState(true);
  const [mailSession, setMailSession] = useState<string | null>(() =>
    localStorage.getItem('uyol_mail_session')
  );
  const [mailEmail, setMailEmail] = useState<string | null>(() =>
    localStorage.getItem('uyol_mail_email')
  );

  const setMailConnection = (session: string, email: string) => {
    localStorage.setItem('uyol_mail_session', session);
    localStorage.setItem('uyol_mail_email', email);
    setMailSession(session);
    setMailEmail(email);
  };

  const clearMailConnection = () => {
    localStorage.removeItem('uyol_mail_session');
    localStorage.removeItem('uyol_mail_email');
    setMailSession(null);
    setMailEmail(null);
  };

  const connectAccountsSession = useCallback(
    (accessToken: string, refreshToken?: string | null, account?: CentralAccount | null) => {
      setStoredAccountsSession(accessToken, refreshToken, account);
      setAccountsConnected(true);
      if (account) {
        setAccountsUser(account);
      }
    },
    [],
  );

  const disconnectAccountsSession = useCallback(async () => {
    await accountsApi.logout();
    setAccountsConnected(false);
    setAccountsUser(null);
  }, []);

  const refreshAccountsProfile = useCallback(async (): Promise<CentralAccount | null> => {
    if (!getStoredAccountsToken()) return null;
    try {
      const me = await accountsApi.getMe();
      setAccountsUser(me);
      setAccountsConnected(true);
      return me;
    } catch {
      return null;
    }
  }, []);

  const applyLoginResponse = async (response: AuthResponseDto) => {
    if (response.token?.accessToken) {
      localStorage.setItem('uyol_access_token', response.token.accessToken);
    }
    if (response.token?.refreshToken) {
      localStorage.setItem('uyol_refresh_token', response.token.refreshToken);
    }

    if (response.accountsToken?.accessToken) {
      connectAccountsSession(
        response.accountsToken.accessToken,
        response.accountsToken.refreshToken,
        response.accountsAccount || null,
      );
    }

    if (response.mailSession && response.mailEmail) {
      setMailConnection(response.mailSession, response.mailEmail);
    } else {
      clearMailConnection();
    }

    const partialUser: UserProfileResponseDto = response.accountsAccount
      ? mapCentralAccountToUserProfile(response.accountsAccount)
      : {
          uid: response.uid || '',
          email: response.email,
          phoneNumber: response.phoneNumber,
          fullName: response.fullName,
          roles: response.roles && response.roles.length > 0 ? response.roles : [response.source || 'ADMIN'],
        };

    setUser(partialUser);
    localStorage.setItem('uyol_user', JSON.stringify(partialUser));

    try {
      const fullProfile = await usersApi.getCurrentProfile();
      // Preserve central roles if accountsAccount was super admin
      const mergedRoles = Array.from(new Set([...(fullProfile.roles || []), ...(partialUser.roles || [])]));
      const merged: UserProfileResponseDto = {
        ...fullProfile,
        roles: mergedRoles,
      };
      setUser(merged);
      localStorage.setItem('uyol_user', JSON.stringify(merged));
    } catch {
      // Keep central accounts profile if legacy Spring Boot profile endpoint unavailable
    }
  };

  useEffect(() => {
    const initAuth = async () => {
      const token = localStorage.getItem('uyol_access_token');
      const accToken = getStoredAccountsToken();
      const storedUser = localStorage.getItem('uyol_user');

      if (token || accToken) {
        if (storedUser) {
          try {
            setUser(JSON.parse(storedUser));
          } catch {
            localStorage.removeItem('uyol_user');
          }
        }
        let loaded = false;
        if (accToken) {
          try {
            const me = await accountsApi.getMe();
            setAccountsUser(me);
            setAccountsConnected(true);
            if (!storedUser) {
              const mapped = mapCentralAccountToUserProfile(me);
              setUser(mapped);
              localStorage.setItem('uyol_user', JSON.stringify(mapped));
            }
            loaded = true;
          } catch {
            setAccountsConnected(false);
          }
        }
        if (token) {
          try {
            const profile = await usersApi.getCurrentProfile();
            setUser((prev) => {
              const mergedRoles = Array.from(new Set([...(profile.roles || []), ...(prev?.roles || [])]));
              const next = { ...profile, roles: mergedRoles };
              localStorage.setItem('uyol_user', JSON.stringify(next));
              return next;
            });
            loaded = true;
          } catch (err) {
            if (!loaded) {
              console.error('Failed to load profile, user might be unauthenticated:', err);
            }
          }
        }
      }
      setIsLoading(false);
    };

    void initAuth();
  }, []);

  const login = async (data: SignInRequest): Promise<LoginResult> => {
    setIsLoading(true);
    try {
      const response: AuthResponseDto = await authApi.login(data);
      if (response.mfaRequired && response.mfaChallengeToken) {
        return {
          mfaRequired: true,
          mfaChallengeToken: response.mfaChallengeToken,
        };
      }
      await applyLoginResponse(response);
      return { mfaRequired: false };
    } finally {
      setIsLoading(false);
    }
  };

  const completeMfaLogin = async (data: MfaVerifyRequest): Promise<void> => {
    setIsLoading(true);
    try {
      const response = await authApi.verifyMfaLogin(data);
      await applyLoginResponse(response);
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async () => {
    setIsLoading(true);
    try {
      await Promise.allSettled([authApi.logout(), accountsApi.logout()]);
    } catch {
      // Ignore upstream errors
    } finally {
      localStorage.removeItem('uyol_access_token');
      localStorage.removeItem('uyol_refresh_token');
      localStorage.removeItem('uyol_user');
      clearStoredAccountsSession();
      clearMailConnection();
      setAccountsConnected(false);
      setAccountsUser(null);
      setUser(null);
      setIsLoading(false);
    }
  };

  const refreshProfile = async () => {
    const [coreRes, accRes] = await Promise.allSettled([
      usersApi.getCurrentProfile(),
      getStoredAccountsToken() ? accountsApi.getMe() : Promise.resolve(null),
    ]);
    if (accRes.status === 'fulfilled' && accRes.value) {
      setAccountsUser(accRes.value);
      setAccountsConnected(true);
    }
    if (coreRes.status === 'fulfilled' && coreRes.value) {
      const profile = coreRes.value;
      const centralAcc = accRes.status === 'fulfilled' ? accRes.value : accountsUser;
      const centralMapped = centralAcc ? mapCentralAccountToUserProfile(centralAcc) : null;
      const mergedRoles = Array.from(
        new Set([...(profile.roles || []), ...(centralMapped?.roles || [])]),
      );
      const next: UserProfileResponseDto = {
        ...profile,
        firstName: centralAcc?.firstName || profile.firstName,
        lastName: centralAcc?.lastName || profile.lastName,
        roles: mergedRoles,
      };
      setUser(next);
      localStorage.setItem('uyol_user', JSON.stringify(next));
    } else if (accRes.status === 'fulfilled' && accRes.value) {
      const mapped = mapCentralAccountToUserProfile(accRes.value);
      setUser(mapped);
      localStorage.setItem('uyol_user', JSON.stringify(mapped));
    }
  };

  const isSuperAdmin = Boolean(
    user?.roles?.includes('SUPER_ADMIN') ||
      accountsUser?.roles?.some((r) => r.role === 'SUPER_ADMIN'),
  );

  const value: AuthContextType = {
    user,
    accountsUser,
    accountsConnected,
    isAuthenticated: !!user,
    isLoading,
    isSuperAdmin,
    mailSession,
    mailEmail,
    setMailConnection,
    clearMailConnection,
    login,
    completeMfaLogin,
    connectAccountsSession,
    disconnectAccountsSession,
    logout,
    refreshProfile,
    refreshAccountsProfile,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
