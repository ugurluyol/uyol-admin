import React, { createContext, useContext, useState, useEffect } from 'react';
import { authApi } from '../api/auth.api';
import { usersApi } from '../api/users.api';
import { SignInRequest, AuthResponseDto } from '../types/auth';
import { UserProfileResponseDto } from '../types/user';

interface AuthContextType {
  user: UserProfileResponseDto | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isSuperAdmin: boolean;
  mailSession: string | null;
  mailEmail: string | null;
  setMailConnection: (session: string, email: string) => void;
  clearMailConnection: () => void;
  login: (data: SignInRequest) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfileResponseDto | null>(null);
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

  const initAuth = async () => {
    const token = localStorage.getItem('uyol_access_token');
    const storedUser = localStorage.getItem('uyol_user');

    if (token) {
      if (storedUser) {
        try {
          setUser(JSON.parse(storedUser));
        } catch {
          localStorage.removeItem('uyol_user');
        }
      }
      try {
        const profile = await usersApi.getCurrentProfile();
        setUser(profile);
        localStorage.setItem('uyol_user', JSON.stringify(profile));
      } catch (err) {
        console.error('Failed to load profile, user might be unauthenticated:', err);
      }
    }
    setIsLoading(false);
  };

  useEffect(() => {
    initAuth();
  }, []);

  const login = async (data: SignInRequest) => {
    setIsLoading(true);
    try {
      const response: AuthResponseDto = await authApi.login(data);
      localStorage.setItem('uyol_access_token', response.token.accessToken);
      localStorage.setItem('uyol_refresh_token', response.token.refreshToken);

      if (response.mailSession && response.mailEmail) {
        setMailConnection(response.mailSession, response.mailEmail);
      } else {
        clearMailConnection();
      }

      const partialUser: UserProfileResponseDto = {
        uid: response.uid,
        email: response.email,
        phoneNumber: response.phoneNumber,
        fullName: response.fullName,
        roles: [response.source],
      };

      setUser(partialUser);
      localStorage.setItem('uyol_user', JSON.stringify(partialUser));

      try {
        const fullProfile = await usersApi.getCurrentProfile();
        setUser(fullProfile);
        localStorage.setItem('uyol_user', JSON.stringify(fullProfile));
      } catch (e) {
        console.warn('Could not retrieve full profile details after login:', e);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async () => {
    setIsLoading(true);
    try {
      await authApi.logout();
    } catch (e) {
      console.warn('Logout request failed on backend:', e);
    } finally {
      localStorage.removeItem('uyol_access_token');
      localStorage.removeItem('uyol_refresh_token');
      localStorage.removeItem('uyol_user');
      clearMailConnection();
      setUser(null);
      setIsLoading(false);
    }
  };

  const refreshProfile = async () => {
    try {
      const profile = await usersApi.getCurrentProfile();
      setUser(profile);
      localStorage.setItem('uyol_user', JSON.stringify(profile));
    } catch (e) {
      console.error('Failed to refresh profile:', e);
    }
  };

  const isSuperAdmin = Boolean(user?.roles?.includes('SUPER_ADMIN'));

  const value: AuthContextType = {
    user,
    isAuthenticated: !!user,
    isLoading,
    isSuperAdmin,
    mailSession,
    mailEmail,
    setMailConnection,
    clearMailConnection,
    login,
    logout,
    refreshProfile,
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
