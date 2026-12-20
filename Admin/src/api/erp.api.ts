import axios, { InternalAxiosRequestConfig } from 'axios';
import type {
  ErpAccount,
  ErpAdminConfig,
  ErpAuditLog,
  ErpCurrencyItem,
  ErpEmailDomain,
  ErpEmailProvisionLog,
  ErpMailbox,
  ErpNotification,
  ErpOutboxItem,
  ErpPasswordResetRequest,
  ErpProxyHealthResponse,
  ErpRole,
  ErpServiceMeta,
} from '../types/erp';

export const ERP_TOKEN_STORAGE_KEY = 'uyol_erp_access_token';
export const ERP_USER_STORAGE_KEY = 'uyol_erp_user';

export const getStoredErpToken = (): string | null =>
  localStorage.getItem(ERP_TOKEN_STORAGE_KEY);

export const setStoredErpSession = (token: string, user?: ErpAccount | null) => {
  localStorage.setItem(ERP_TOKEN_STORAGE_KEY, token);
  if (user) {
    localStorage.setItem(ERP_USER_STORAGE_KEY, JSON.stringify(user));
  }
};

export const clearStoredErpSession = () => {
  localStorage.removeItem(ERP_TOKEN_STORAGE_KEY);
  localStorage.removeItem(ERP_USER_STORAGE_KEY);
};

export const getStoredErpUser = (): ErpAccount | null => {
  try {
    const raw = localStorage.getItem(ERP_USER_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ErpAccount) : null;
  } catch {
    return null;
  }
};

const erpClient = axios.create({
  baseURL: '/tasks-api/erp-proxy',
  headers: { 'Content-Type': 'application/json' },
  timeout: 25000,
});

erpClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const uyolToken = localStorage.getItem('uyol_access_token');
  if (uyolToken && config.headers) {
    config.headers.Authorization = `Bearer ${uyolToken}`;
  }
  const erpToken = getStoredErpToken();
  if (erpToken && config.headers) {
    config.headers['X-ERP-Authorization'] = `Bearer ${erpToken}`;
  }
  return config;
});

export function extractErpError(err: unknown, fallback = 'ERP sorğusu zamanı xəta baş verdi'): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as Record<string, unknown> | undefined;
    const detail = data?.detail;
    if (typeof detail === 'string' && detail.trim()) return detail;
    if (detail && typeof detail === 'object' && 'message' in detail) {
      return String((detail as { message: unknown }).message);
    }
    if (typeof data?.message === 'string' && data.message.trim()) return data.message;
    if (err.message) return err.message;
  }
  return err instanceof Error ? err.message : fallback;
}

export const erpApi = {
  // Health across all 10 ERP microservices
  getProxyHealth: async (): Promise<ErpProxyHealthResponse> => {
    const { data } = await erpClient.get<ErpProxyHealthResponse>('/_health');
    return data;
  },

  // Auth
  login: async (email: string, password: string): Promise<{ access_token: string; user: ErpAccount }> => {
    const { data } = await erpClient.post<{ access_token: string; user: ErpAccount }>(
      '/admin/api/v1/auth/login',
      { email, password },
    );
    return data;
  },

  getMe: async (): Promise<{ user: ErpAccount; session_id: string }> => {
    const { data } = await erpClient.get<{ user: ErpAccount; session_id: string }>(
      '/admin/api/v1/auth/me',
    );
    return data;
  },

  logout: async (): Promise<void> => {
    try {
      await erpClient.post('/admin/api/v1/auth/logout');
    } catch {
      // Ignore upstream errors on local logout
    } finally {
      clearStoredErpSession();
    }
  },

  // Platform config & currencies & statistics
  getConfig: async (): Promise<ErpAdminConfig> => {
    const { data } = await erpClient.get<ErpAdminConfig>('/admin/api/v1/admin/config');
    return data;
  },

  patchConfig: async (payload: Partial<ErpAdminConfig>): Promise<ErpAdminConfig> => {
    const { data } = await erpClient.patch<ErpAdminConfig>('/admin/api/v1/admin/config', payload);
    return data;
  },

  getCurrencies: async (): Promise<{
    base_currency: string;
    finance_service_enabled: boolean;
    fx_source: string;
    fx_is_live: boolean;
    currencies: ErpCurrencyItem[];
  }> => {
    const { data } = await erpClient.get('/admin/api/v1/admin/currencies');
    return data;
  },

  getStatistics: async (): Promise<{
    connected_services: string[];
    base_currency: string;
    summary: Record<string, number>;
  }> => {
    const { data } = await erpClient.get('/admin/api/v1/admin/statistics');
    return data;
  },

  // Accounts (Owners & Employees)
  listAccounts: async (): Promise<{
    total: number;
    accounts: ErpAccount[];
    all_services: ErpServiceMeta[];
  }> => {
    const { data } = await erpClient.get('/admin/api/v1/auth/accounts');
    return data;
  },

  createOwner: async (payload: {
    company_name: string;
    subdomain?: string;
    full_name: string;
    email: string;
    personal_email?: string;
    phone?: string;
    position?: string;
  }): Promise<{
    account: ErpAccount;
    invite_url: string;
    email_delivery_status: string;
    mailbox_sync?: Record<string, unknown>;
  }> => {
    const { data } = await erpClient.post('/admin/api/v1/auth/accounts/owner', payload);
    return data;
  },

  createEmployee: async (payload: {
    full_name: string;
    email: string;
    personal_email?: string;
    phone?: string;
    department?: string;
    position?: string;
    role_code: string;
    custom_allowed_services: string[];
  }): Promise<{
    account: ErpAccount;
    invite_url: string;
    email_delivery_status: string;
    mailbox_sync?: Record<string, unknown>;
  }> => {
    const { data } = await erpClient.post('/admin/api/v1/auth/accounts/employee', payload);
    return data;
  },

  updateAccount: async (
    userId: string,
    payload: {
      full_name?: string;
      personal_email?: string;
      phone?: string;
      department?: string;
      position?: string;
      role_code?: string;
      custom_allowed_services?: string[];
      status?: 'active' | 'suspended';
    },
  ): Promise<{ account: ErpAccount }> => {
    const { data } = await erpClient.patch(`/admin/api/v1/auth/accounts/${userId}`, payload);
    return data;
  },

  resendInvite: async (
    userId: string,
    purpose: 'invite' | 'reset' = 'invite',
  ): Promise<{ sent: boolean; invite_url: string; email_delivery_status: string }> => {
    const { data } = await erpClient.post(
      `/admin/api/v1/auth/accounts/${userId}/resend-invite`,
      undefined,
      { params: { purpose } },
    );
    return data;
  },

  revokeUserSessions: async (userId: string): Promise<{ revoked: number }> => {
    const { data } = await erpClient.post(`/admin/api/v1/auth/accounts/${userId}/revoke-sessions`);
    return data;
  },

  deleteAccount: async (userId: string): Promise<{ deleted: boolean }> => {
    const { data } = await erpClient.delete(`/admin/api/v1/auth/accounts/${userId}`);
    return data;
  },

  // Roles
  listRoles: async (): Promise<{ roles: ErpRole[]; all_services: ErpServiceMeta[] }> => {
    const { data } = await erpClient.get('/admin/api/v1/auth/roles');
    return data;
  },

  createRole: async (payload: {
    code: string;
    name: string;
    description?: string;
    allowed_services: string[];
    can_manage_employees?: boolean;
    can_manage_roles?: boolean;
    can_view_audit_logs?: boolean;
    can_export_data?: boolean;
  }): Promise<ErpRole> => {
    const { data } = await erpClient.post('/admin/api/v1/auth/roles', payload);
    return data;
  },

  updateRole: async (
    roleId: string,
    payload: Partial<{
      name: string;
      description: string;
      allowed_services: string[];
      can_manage_employees: boolean;
      can_manage_roles: boolean;
      can_view_audit_logs: boolean;
      can_export_data: boolean;
    }>,
  ): Promise<ErpRole> => {
    const { data } = await erpClient.patch(`/admin/api/v1/auth/roles/${roleId}`, payload);
    return data;
  },

  deleteRole: async (roleId: string): Promise<{ deleted: boolean }> => {
    const { data } = await erpClient.delete(`/admin/api/v1/auth/roles/${roleId}`);
    return data;
  },

  // Outbox & Password Reset Approvals & Audit Logs & Notifications
  listOutbox: async (limit = 40): Promise<{ smtp_configured: boolean; total: number; emails: ErpOutboxItem[] }> => {
    const { data } = await erpClient.get('/admin/api/v1/auth/outbox', { params: { limit } });
    return data;
  },

  listPasswordResetRequests: async (
    status?: string,
  ): Promise<{ total: number; pending_count: number; requests: ErpPasswordResetRequest[] }> => {
    const { data } = await erpClient.get('/admin/api/v1/auth/password-reset-requests', {
      params: status ? { status } : undefined,
    });
    return data;
  },

  approvePasswordReset: async (
    reqId: string,
    payload: { target_email?: string; decision_note?: string } = {},
  ): Promise<{ approved: boolean; email_sent_to: string; reset_url: string; email_delivery_status: string }> => {
    const { data } = await erpClient.post(
      `/admin/api/v1/auth/password-reset-requests/${reqId}/approve`,
      payload,
    );
    return data;
  },

  rejectPasswordReset: async (reqId: string, decisionNote = ''): Promise<{ rejected: boolean }> => {
    const { data } = await erpClient.post(
      `/admin/api/v1/auth/password-reset-requests/${reqId}/reject`,
      { decision_note: decisionNote },
    );
    return data;
  },

  listAuditLogs: async (params?: {
    source_service?: string;
    action?: string;
    limit?: number;
  }): Promise<{ owner_only: boolean; deletion_allowed: boolean; total: number; logs: ErpAuditLog[] }> => {
    const { data } = await erpClient.get('/admin/api/v1/admin/logs', { params });
    return data;
  },

  exportAuditLogsBlob: async (format: 'csv' | 'xlsx' | 'json' = 'csv'): Promise<Blob> => {
    const { data } = await erpClient.get('/admin/api/v1/admin/logs/export', {
      params: { format },
      responseType: 'blob',
    });
    return data as Blob;
  },

  listNotifications: async (limit = 50): Promise<{
    total: number;
    unread_count: number;
    pending_approvals_count: number;
    notifications: ErpNotification[];
  }> => {
    const { data } = await erpClient.get('/admin/api/v1/notifications', { params: { limit } });
    return data;
  },

  broadcastNotification: async (payload: {
    title: string;
    message: string;
    severity?: string;
    recipient_user_id?: string | null;
  }): Promise<{ sent_count: number }> => {
    const { data } = await erpClient.post('/admin/api/v1/notifications/broadcast', payload);
    return data;
  },

  // 08-email (mail.uyol.app integration inside ERP)
  listEmailDomains: async (): Promise<{ domains: ErpEmailDomain[] }> => {
    const { data } = await erpClient.get('/email/api/v1/email/domains');
    return data;
  },

  addEmailDomain: async (payload: { domain: string; company_name?: string }): Promise<{ domain: ErpEmailDomain }> => {
    const { data } = await erpClient.post('/email/api/v1/email/domains', payload);
    return data;
  },

  deleteEmailDomain: async (domainId: string): Promise<{ deleted: boolean }> => {
    const { data } = await erpClient.delete(`/email/api/v1/email/domains/${domainId}`);
    return data;
  },

  listMailboxes: async (): Promise<{
    provisioner_type: string;
    mailboxes: ErpMailbox[];
    logs: ErpEmailProvisionLog[];
  }> => {
    const { data } = await erpClient.get('/email/api/v1/email/mailboxes');
    return data;
  },

  retryProvisionMailbox: async (
    mailboxId: string,
  ): Promise<{ mailbox: ErpMailbox; result: { status: string; message: string } }> => {
    const { data } = await erpClient.post(`/email/api/v1/email/mailboxes/${mailboxId}/provision`);
    return data;
  },
};
