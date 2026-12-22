import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import type {
  AccountsHubHealth,
  CentralAccount,
  CentralAccountRole,
  CentralAuditLog,
  CentralDeliveryResult,
  CentralMfaSetupResponse,
  CentralNotificationStatus,
  CentralRoleDefinition,
  CentralServiceClient,
  CentralSession,
  CentralWebhook,
} from '../types/accounts';

export const ACCOUNTS_ACCESS_TOKEN_KEY = 'uyol_accounts_access_token';
export const ACCOUNTS_REFRESH_TOKEN_KEY = 'uyol_accounts_refresh_token';
export const ACCOUNTS_USER_KEY = 'uyol_accounts_user';

export const getStoredAccountsToken = (): string | null =>
  localStorage.getItem(ACCOUNTS_ACCESS_TOKEN_KEY);

export const getStoredAccountsRefreshToken = (): string | null =>
  localStorage.getItem(ACCOUNTS_REFRESH_TOKEN_KEY);

export const getStoredAccountsUser = (): CentralAccount | null => {
  try {
    const raw = localStorage.getItem(ACCOUNTS_USER_KEY);
    return raw ? (JSON.parse(raw) as CentralAccount) : null;
  } catch {
    return null;
  }
};

export const setStoredAccountsSession = (
  accessToken: string,
  refreshToken?: string | null,
  account?: CentralAccount | null,
) => {
  localStorage.setItem(ACCOUNTS_ACCESS_TOKEN_KEY, accessToken);
  if (refreshToken) {
    localStorage.setItem(ACCOUNTS_REFRESH_TOKEN_KEY, refreshToken);
  }
  if (account) {
    localStorage.setItem(ACCOUNTS_USER_KEY, JSON.stringify(account));
  }
};

export const clearStoredAccountsSession = () => {
  localStorage.removeItem(ACCOUNTS_ACCESS_TOKEN_KEY);
  localStorage.removeItem(ACCOUNTS_REFRESH_TOKEN_KEY);
  localStorage.removeItem(ACCOUNTS_USER_KEY);
};

const accountsClient = axios.create({
  baseURL: '/mail-api/accounts-hub/proxy',
  headers: { 'Content-Type': 'application/json' },
  timeout: 40000,
});

const publicAccountsClient = axios.create({
  baseURL: '/mail-api/accounts-hub/public',
  headers: { 'Content-Type': 'application/json' },
  timeout: 40000,
});

accountsClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const uyolToken = localStorage.getItem('uyol_access_token');
  if (uyolToken && config.headers) {
    config.headers.Authorization = `Bearer ${uyolToken}`;
  }
  const accToken = getStoredAccountsToken();
  if (accToken && config.headers) {
    config.headers['X-Accounts-Authorization'] = `Bearer ${accToken}`;
  }
  return config;
});

// Auto-refresh accounts.uyol.app token on 401 when refresh token exists
let isRefreshingAccounts = false;
accountsClient.interceptors.response.use(
  (res) => res,
  async (err: AxiosError) => {
    const orig = err.config as (InternalAxiosRequestConfig & { _accRetry?: boolean }) | undefined;
    if (err.response?.status === 401 && orig && !orig._accRetry && !isRefreshingAccounts) {
      const rt = getStoredAccountsRefreshToken();
      if (rt) {
        orig._accRetry = true;
        isRefreshingAccounts = true;
        try {
          const r = await publicAccountsClient.post<{
            accessToken: string;
            refreshToken: string;
            account?: CentralAccount;
          }>('/api/v1/auth/refresh', { refreshToken: rt });
          setStoredAccountsSession(r.data.accessToken, r.data.refreshToken, r.data.account);
          if (orig.headers) {
            orig.headers['X-Accounts-Authorization'] = `Bearer ${r.data.accessToken}`;
          }
          return accountsClient(orig);
        } catch {
          clearStoredAccountsSession();
        } finally {
          isRefreshingAccounts = false;
        }
      }
    }
    return Promise.reject(err);
  },
);

export function extractAccountsError(err: unknown, fallback = 'accounts.uyol.app sorğusunda xəta baş verdi'): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as Record<string, unknown> | undefined;
    const detail = data?.detail;
    if (typeof detail === 'string' && detail.trim()) return detail;
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0] as { msg?: string };
      if (first?.msg) return first.msg;
    }
    if (typeof data?.message === 'string' && data.message.trim()) return data.message;
    if (err.message) return err.message;
  }
  return err instanceof Error ? err.message : fallback;
}

export function formatDeliveryFeedback(
  delivery?: CentralDeliveryResult,
  target?: string | null,
  defaultSuccess = 'OTP kodu göndərildi',
): { ok: boolean; message: string } {
  if (!delivery) {
    return {
      ok: true,
      message: target ? `${defaultSuccess} (${target})` : defaultSuccess,
    };
  }
  if (delivery.sent) {
    const via = delivery.provider ? ` [${delivery.provider.toUpperCase()}]` : '';
    return {
      ok: true,
      message: target ? `${defaultSuccess}: ${target}${via}` : `${defaultSuccess}${via}`,
    };
  }
  if (delivery.provider === 'unconfigured') {
    return {
      ok: false,
      message:
        'OTP yaradıldı, lakin accounts.uyol.app-da SMTP / Email provider konfiqurasiya olunmayıb. "Mərkəzi Hesablar → Servis Klientləri & Bildirişlər" bölməsindən SMTP statusunu yoxlayın.',
    };
  }
  return {
    ok: false,
    message: `OTP yaradıldı, lakin göndərilmədi (${delivery.provider || 'smtp'}): ${delivery.error || 'Naməlum SMTP xətası'}`,
  };
}

export const accountsApi = {
  // Health
  getHealth: async (): Promise<AccountsHubHealth> => {
    const { data } = await axios.get<AccountsHubHealth>('/mail-api/accounts-hub/health');
    return data;
  },

  // Direct accounts.uyol.app Auth (for connecting session or public flows)
  directLogin: async (identifier: string, password: string): Promise<{
    mfaRequired?: boolean;
    mfaChallengeToken?: string;
    accessToken?: string;
    refreshToken?: string;
    account?: CentralAccount;
  }> => {
    const { data } = await publicAccountsClient.post('/api/v1/auth/login', {
      identifier,
      password,
      systemCode: 'UYOL',
      deviceName: 'UYOL Admin Panel',
    });
    return data;
  },

  directLoginMfa: async (mfaChallengeToken: string, code: string): Promise<{
    accessToken: string;
    refreshToken: string;
    account: CentralAccount;
  }> => {
    const { data } = await publicAccountsClient.post('/api/v1/auth/login/mfa', {
      mfaChallengeToken,
      code,
    });
    return data;
  },

  forgotPassword: async (
    identifier: string,
  ): Promise<{
    ok: boolean;
    message?: string;
    targetEmail?: string;
    expiresInSeconds?: number;
    delivery?: CentralDeliveryResult;
    devOtp?: string;
    devResetToken?: string;
    devToken?: string;
  }> => {
    const { data } = await publicAccountsClient.post('/api/v1/auth/forgot-password', { identifier });
    return data;
  },

  resetPasswordConfirm: async (payload: {
    email?: string;
    otp?: string;
    token?: string;
    newPassword: string;
  }): Promise<{ ok: boolean; revokedSessions?: number }> => {
    const { data } = await publicAccountsClient.post('/api/v1/auth/reset-password', payload);
    return data;
  },

  verifyRegistrationOtp: async (
    email: string,
    code: string,
  ): Promise<{
    accessToken: string;
    refreshToken: string;
    tokenType?: string;
    expiresInSeconds?: number;
    sessionId?: string;
    account: CentralAccount;
  }> => {
    const { data } = await publicAccountsClient.post('/api/v1/auth/registration/verify-otp', {
      email,
      code,
    });
    return data;
  },

  resendRegistrationOtp: async (
    email: string,
  ): Promise<{
    ok: boolean;
    targetEmail: string;
    expiresInSeconds?: number;
    delivery?: CentralDeliveryResult;
    devOtp?: string;
  }> => {
    const { data } = await publicAccountsClient.post('/api/v1/auth/registration/resend-otp', {
      email,
    });
    return data;
  },

  acceptInvite: async (payload: {
    token: string;
    password: string;
    username?: string;
    firstName?: string;
    lastName?: string;
    phoneNumber?: string;
  }): Promise<{ accessToken: string; refreshToken: string; account: CentralAccount }> => {
    const { data } = await publicAccountsClient.post('/api/v1/auth/invitations/accept', payload);
    return data;
  },

  logout: async (): Promise<void> => {
    try {
      if (getStoredAccountsToken()) {
        await accountsClient.post('/api/v1/auth/logout');
      }
    } catch {
      // ignore upstream logout errors
    } finally {
      clearStoredAccountsSession();
    }
  },

  logoutAll: async (): Promise<{ ok: boolean; revokedSessions: number }> => {
    const { data } = await accountsClient.post('/api/v1/auth/logout-all');
    clearStoredAccountsSession();
    return data;
  },

  // Self-service (/api/v1/accounts/me)
  getMe: async (): Promise<CentralAccount> => {
    const { data } = await accountsClient.get<CentralAccount>('/api/v1/accounts/me');
    localStorage.setItem(ACCOUNTS_USER_KEY, JSON.stringify(data));
    return data;
  },

  updateMe: async (payload: {
    firstName?: string;
    lastName?: string;
    primaryEmail?: string;
    username?: string;
    phoneNumber?: string;
    avatarUrl?: string;
    language?: string;
    metadata?: Record<string, unknown>;
  }): Promise<CentralAccount> => {
    const { data } = await accountsClient.patch<CentralAccount>('/api/v1/accounts/me', payload);
    localStorage.setItem(ACCOUNTS_USER_KEY, JSON.stringify(data));
    return data;
  },

  changeMyPassword: async (payload: {
    currentPassword: string;
    newPassword: string;
    revokeOtherSessions?: boolean;
  }): Promise<{ ok: boolean; revokedOtherSessions: number }> => {
    const { data } = await accountsClient.post('/api/v1/accounts/me/change-password', payload);
    return data;
  },

  requestEmailVerify: async (): Promise<{
    ok: boolean;
    target?: string;
    delivery?: CentralDeliveryResult;
    devCode?: string;
  }> => {
    const { data } = await accountsClient.post('/api/v1/auth/verify-email/request');
    return data;
  },

  confirmEmailVerify: async (code: string): Promise<CentralAccount> => {
    const { data } = await accountsClient.post<CentralAccount>('/api/v1/auth/verify-email/confirm', { code });
    return data;
  },

  requestPhoneVerify: async (): Promise<{
    ok: boolean;
    target?: string;
    delivery?: CentralDeliveryResult;
    devCode?: string;
  }> => {
    const { data } = await accountsClient.post('/api/v1/auth/verify-phone/request');
    return data;
  },

  confirmPhoneVerify: async (code: string): Promise<CentralAccount> => {
    const { data } = await accountsClient.post<CentralAccount>('/api/v1/auth/verify-phone/confirm', { code });
    return data;
  },

  requestEmailChange: async (
    newEmail: string,
    currentPassword: string,
  ): Promise<{
    ok: boolean;
    target: string;
    expiresInSeconds: number;
    delivery?: CentralDeliveryResult;
    devCode?: string;
  }> => {
    const { data } = await accountsClient.post('/api/v1/accounts/me/change-email/request', {
      newEmail,
      currentPassword,
    });
    return data;
  },

  confirmEmailChange: async (code: string): Promise<CentralAccount> => {
    const { data } = await accountsClient.post<CentralAccount>('/api/v1/accounts/me/change-email/confirm', { code });
    localStorage.setItem(ACCOUNTS_USER_KEY, JSON.stringify(data));
    return data;
  },

  deleteMe: async (currentPassword: string): Promise<{ ok: boolean; revokedSessions: number }> => {
    const { data } = await accountsClient.delete('/api/v1/accounts/me', {
      data: { currentPassword },
    });
    clearStoredAccountsSession();
    return data;
  },

  listMySessions: async (): Promise<{ items: CentralSession[]; count: number }> => {
    const { data } = await accountsClient.get('/api/v1/accounts/me/sessions');
    return data;
  },

  revokeMySession: async (sessionId: string): Promise<{ ok: boolean }> => {
    const { data } = await accountsClient.delete(`/api/v1/accounts/me/sessions/${sessionId}`);
    return data;
  },

  // MFA / 2FA
  setupMfa: async (): Promise<CentralMfaSetupResponse> => {
    const { data } = await accountsClient.post<CentralMfaSetupResponse>('/api/v1/accounts/me/mfa/setup');
    return data;
  },

  enableMfa: async (code: string): Promise<{ ok: boolean; mfaEnabled: boolean; backupCodes: string[] }> => {
    const { data } = await accountsClient.post('/api/v1/accounts/me/mfa/enable', { code });
    return data;
  },

  disableMfa: async (currentPassword: string, code: string): Promise<{ ok: boolean; mfaEnabled: boolean }> => {
    const { data } = await accountsClient.post('/api/v1/accounts/me/mfa/disable', {
      currentPassword,
      code,
    });
    return data;
  },

  regenerateBackupCodes: async (
    currentPassword: string,
    code: string,
  ): Promise<{ ok: boolean; backupCodes: string[] }> => {
    const { data } = await accountsClient.post('/api/v1/accounts/me/mfa/backup-codes/regenerate', {
      currentPassword,
      code,
    });
    return data;
  },

  // Admin: Accounts CRUD & lifecycle
  listAccounts: async (params?: {
    search?: string;
    role?: string;
    systemCode?: string;
    tenantId?: string;
    createdBy?: string;
    createdByUid?: string;
    createdByType?: string;
    isActive?: boolean;
    isVerified?: boolean;
    includeDeleted?: boolean;
    limit?: number;
    offset?: number;
  }): Promise<{ items: CentralAccount[]; count: number; total: number }> => {
    const { data } = await accountsClient.get('/api/v1/admin/accounts', { params });
    return data;
  },

  getAccount: async (uid: string): Promise<CentralAccount> => {
    const { data } = await accountsClient.get<CentralAccount>(`/api/v1/admin/accounts/${uid}`);
    return data;
  },

  createAccount: async (payload: {
    email?: string;
    primaryEmail?: string;
    username?: string;
    phoneNumber?: string;
    password: string;
    firstName?: string;
    lastName?: string;
    language?: string;
    isActive?: boolean;
    isVerified?: boolean;
    metadata?: Record<string, unknown>;
    roles: CentralAccountRole[];
  }): Promise<CentralAccount> => {
    const { data } = await accountsClient.post<CentralAccount>('/api/v1/admin/accounts', payload);
    return data;
  },

  updateAccount: async (
    uid: string,
    payload: {
      email?: string;
      primaryEmail?: string;
      username?: string;
      phoneNumber?: string;
      firstName?: string;
      lastName?: string;
      isActive?: boolean;
      isVerified?: boolean;
      metadata?: Record<string, unknown>;
      roles?: CentralAccountRole[];
    },
  ): Promise<CentralAccount> => {
    const { data } = await accountsClient.patch<CentralAccount>(`/api/v1/admin/accounts/${uid}`, payload);
    return data;
  },

  deleteAccount: async (uid: string): Promise<{ ok: boolean; revokedSessions: number }> => {
    const { data } = await accountsClient.delete(`/api/v1/admin/accounts/${uid}`);
    return data;
  },

  restoreAccount: async (uid: string): Promise<CentralAccount> => {
    const { data } = await accountsClient.post<CentralAccount>(`/api/v1/admin/accounts/${uid}/restore`);
    return data;
  },

  addAccountRole: async (
    uid: string,
    role: CentralAccountRole,
  ): Promise<{ ok: boolean; roleId: string; roles: CentralAccountRole[] }> => {
    const { data } = await accountsClient.post(`/api/v1/admin/accounts/${uid}/roles`, role);
    return data;
  },

  removeAccountRole: async (
    uid: string,
    roleId: string,
  ): Promise<{ ok: boolean; roles: CentralAccountRole[] }> => {
    const { data } = await accountsClient.delete(`/api/v1/admin/accounts/${uid}/roles/${roleId}`);
    return data;
  },

  revokeAccountSessions: async (uid: string): Promise<{ ok: boolean; revokedSessions: number }> => {
    const { data } = await accountsClient.post(`/api/v1/admin/accounts/${uid}/revoke-sessions`);
    return data;
  },

  resetAccountPassword: async (
    uid: string,
    newPassword: string,
    revokeSessions = true,
  ): Promise<{ ok: boolean; revokedSessions: number }> => {
    const { data } = await accountsClient.post(`/api/v1/admin/accounts/${uid}/reset-password`, {
      newPassword,
      revokeSessions,
    });
    return data;
  },

  unlockAccount: async (uid: string): Promise<{ ok: boolean }> => {
    const { data } = await accountsClient.post(`/api/v1/admin/accounts/${uid}/unlock`);
    return data;
  },

  adminResendAccountOtp: async (
    uid: string,
  ): Promise<{
    ok: boolean;
    uid: string;
    targetEmail: string;
    expiresInSeconds: number;
    delivery?: CentralDeliveryResult;
    devOtp?: string;
  }> => {
    const { data } = await accountsClient.post(`/api/v1/admin/accounts/${uid}/resend-otp`);
    return data;
  },

  inviteAccount: async (payload: {
    email?: string;
    phoneNumber?: string;
    firstName?: string;
    lastName?: string;
    roles: CentralAccountRole[];
  }): Promise<{
    ok: boolean;
    invitationId: string;
    target: string;
    expiresAt: string;
    delivery?: CentralDeliveryResult;
    inviteToken?: string;
  }> => {
    const { data } = await accountsClient.post('/api/v1/admin/invitations', payload);
    return data;
  },

  // Notifications & SMTP Diagnostics (SuperAdmin)
  getNotificationStatus: async (): Promise<CentralNotificationStatus> => {
    const { data } = await accountsClient.get<CentralNotificationStatus>('/api/v1/admin/notifications/status');
    return data;
  },

  sendTestEmail: async (
    toEmail: string,
  ): Promise<{ ok: boolean; toEmail: string; delivery: CentralDeliveryResult }> => {
    const { data } = await accountsClient.post('/api/v1/admin/notifications/test-email', { toEmail });
    return data;
  },

  // Roles
  listRoles: async (includeInactive = true): Promise<{ roles: CentralRoleDefinition[]; count: number }> => {
    const { data } = await accountsClient.get('/api/v1/roles', {
      params: { includeInactive },
    });
    return data;
  },

  getRole: async (code: string): Promise<CentralRoleDefinition> => {
    const { data } = await accountsClient.get<CentralRoleDefinition>(`/api/v1/admin/roles/${code}`);
    return data;
  },

  createRole: async (payload: {
    code: string;
    name: string;
    description?: string;
    defaultSystemCode: string;
    hierarchyLevel: number;
  }): Promise<CentralRoleDefinition> => {
    const { data } = await accountsClient.post<CentralRoleDefinition>('/api/v1/admin/roles', payload);
    return data;
  },

  updateRole: async (
    code: string,
    payload: Partial<{
      name: string;
      description: string;
      defaultSystemCode: string;
      hierarchyLevel: number;
      isActive: boolean;
    }>,
  ): Promise<CentralRoleDefinition> => {
    const { data } = await accountsClient.patch<CentralRoleDefinition>(`/api/v1/admin/roles/${code}`, payload);
    return data;
  },

  deleteRole: async (code: string, force = false): Promise<{ ok: boolean }> => {
    const { data } = await accountsClient.delete(`/api/v1/admin/roles/${code}`, {
      params: { force },
    });
    return data;
  },

  // Service Clients (SuperAdmin)
  listServiceClients: async (): Promise<CentralServiceClient[]> => {
    const { data } = await accountsClient.get<CentralServiceClient[]>('/api/v1/admin/service-clients');
    return data;
  },

  createServiceClient: async (payload: {
    clientName: string;
    systemCode: string;
    allowedScopes: string[];
  }): Promise<CentralServiceClient> => {
    const { data } = await accountsClient.post<CentralServiceClient>('/api/v1/admin/service-clients', payload);
    return data;
  },

  updateServiceClient: async (
    id: string,
    payload: { clientName?: string; allowedScopes?: string[]; isActive?: boolean },
  ): Promise<CentralServiceClient> => {
    const { data } = await accountsClient.patch<CentralServiceClient>(`/api/v1/admin/service-clients/${id}`, payload);
    return data;
  },

  rotateServiceClientKey: async (id: string): Promise<{ id: string; clientName: string; apiKey: string }> => {
    const { data } = await accountsClient.post(`/api/v1/admin/service-clients/${id}/rotate-key`);
    return data;
  },

  deleteServiceClient: async (id: string): Promise<{ ok: boolean }> => {
    const { data } = await accountsClient.delete(`/api/v1/admin/service-clients/${id}`);
    return data;
  },

  // Webhooks (SuperAdmin)
  listWebhooks: async (): Promise<{ items: CentralWebhook[]; supportedEvents: string[] }> => {
    const { data } = await accountsClient.get('/api/v1/admin/webhooks');
    return data;
  },

  createWebhook: async (payload: {
    name: string;
    systemCode: string;
    targetUrl: string;
    events: string[];
  }): Promise<CentralWebhook> => {
    const { data } = await accountsClient.post<CentralWebhook>('/api/v1/admin/webhooks', payload);
    return data;
  },

  updateWebhook: async (
    id: string,
    payload: { targetUrl?: string; events?: string[]; isActive?: boolean },
  ): Promise<CentralWebhook> => {
    const { data } = await accountsClient.patch<CentralWebhook>(`/api/v1/admin/webhooks/${id}`, payload);
    return data;
  },

  deleteWebhook: async (id: string): Promise<{ ok: boolean }> => {
    const { data } = await accountsClient.delete(`/api/v1/admin/webhooks/${id}`);
    return data;
  },

  // Audit Logs
  listAuditLogs: async (params?: {
    action?: string;
    systemCode?: string;
    actorUid?: string;
    targetUid?: string;
    fromDate?: string;
    toDate?: string;
    limit?: number;
    offset?: number;
  }): Promise<{ items: CentralAuditLog[]; count: number; total: number }> => {
    const { data } = await accountsClient.get('/api/v1/admin/audit-logs', { params });
    return data;
  },
};
