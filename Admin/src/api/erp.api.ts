import axios, { InternalAxiosRequestConfig } from 'axios';
import {
  ERP_SERVICE_ID_REGEX,
  FALLBACK_ERP_SERVICES,
  type ErpAccount,
  type ErpAdminConfig,
  type ErpAuditLog,
  type ErpCurrencyItem,
  type ErpEmailDomain,
  type ErpEmailProvisionLog,
  type ErpMailbox,
  type ErpNotification,
  type ErpOutboxItem,
  type ErpPasswordResetRequest,
  type ErpPlatformService,
  type ErpProxyHealthResponse,
  type ErpRole,
  type ErpServiceCatalogResult,
  type ErpServiceMeta,
} from '../types/erp';

export const ERP_CATALOG_URL: string =
  (import.meta.env.VITE_ERP_CATALOG_URL as string | undefined)?.trim() ||
  'https://logistics.uyol.app/svc/admin/api/v1/platform/services';

const ERP_CATALOG_CACHE_KEY = 'uyol_erp_services_catalog_v2';
const ERP_CATALOG_TTL_MS = 5 * 60 * 1000; // 5 minutes

let catalogMemCache: { result: ErpServiceCatalogResult; expiresAt: number } | null = null;

function normalizePlatformServices(rawServices: unknown): ErpPlatformService[] {
  if (!Array.isArray(rawServices)) return [];
  const seen = new Set<string>();
  const normalized: ErpPlatformService[] = [];
  for (const item of rawServices) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = String(rec.id || '').trim().toLowerCase();
    if (!ERP_SERVICE_ID_REGEX.test(id) || seen.has(id)) continue;
    if (rec.licensable === false) continue;
    seen.add(id);
    const order = typeof rec.order === 'number' ? rec.order : normalized.length;
    const name = String(rec.name || rec.shortName || id).trim();
    const rawSections = rec.sections;
    let sections: Record<string, string> | undefined;
    if (rawSections && typeof rawSections === 'object' && !Array.isArray(rawSections)) {
      const cleaned: Record<string, string> = {};
      for (const [secKey, secVal] of Object.entries(rawSections as Record<string, unknown>)) {
        if (typeof secVal === 'string' && secVal.trim()) {
          cleaned[secKey] = secVal.trim();
        }
      }
      if (Object.keys(cleaned).length > 0) sections = cleaned;
    }
    normalized.push({
      id,
      code: String(rec.code || id).trim(),
      order,
      port: typeof rec.port === 'number' ? rec.port : undefined,
      name,
      shortName: String(rec.shortName || name).trim(),
      category: String(rec.category || 'Digər').trim(),
      description: String(rec.description || '').trim(),
      defaultDurationMonths: Math.max(1, Number(rec.defaultDurationMonths) || 1),
      licensable: rec.licensable !== false,
      ...(typeof rec.sellable === 'boolean' ? { sellable: rec.sellable } : {}),
      ...(typeof rec.ownerOnly === 'boolean' ? { ownerOnly: rec.ownerOnly } : {}),
      status: String(rec.status || 'active').trim(),
      ...(sections ? { sections } : {}),
    });
  }
  return normalized.sort((a, b) => a.order - b.order);
}

function readStoredCatalog(): ErpServiceCatalogResult | null {
  try {
    const raw = localStorage.getItem(ERP_CATALOG_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ErpServiceCatalogResult;
    if (parsed && Array.isArray(parsed.services) && parsed.services.length > 0) {
      return parsed;
    }
  } catch {
    // ignore corrupt cache
  }
  return null;
}

function writeStoredCatalog(res: ErpServiceCatalogResult): void {
  try {
    localStorage.setItem(ERP_CATALOG_CACHE_KEY, JSON.stringify(res));
  } catch {
    // ignore storage quota errors
  }
}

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
  // Dynamic ERP Service Discovery Catalog (5-minute cache + localStorage + 12-service fallback)
  getPlatformServices: async (forceRefresh = false): Promise<ErpServiceCatalogResult> => {
    const now = Date.now();
    if (!forceRefresh && catalogMemCache && catalogMemCache.expiresAt > now) {
      return { ...catalogMemCache.result, source: 'cache' };
    }

    const tryParse = (data: unknown): ErpServiceCatalogResult | null => {
      if (!data || typeof data !== 'object') return null;
      const obj = data as Record<string, unknown>;
      const services = normalizePlatformServices(obj.services);
      if (services.length === 0) return null;
      return {
        platform: String(obj.platform || 'U YOL ERP'),
        version: String(obj.version || '1.0.0'),
        total: services.length,
        services,
        source: 'live',
        fetchedAt: new Date().toISOString(),
      };
    };

    let lastErr = '';
    // 1) Direct public CORS fetch to ERP Service Discovery endpoint
    try {
      const { data } = await axios.get(ERP_CATALOG_URL, { timeout: 8000 });
      const parsed = tryParse(data);
      if (parsed) {
        catalogMemCache = { result: parsed, expiresAt: now + ERP_CATALOG_TTL_MS };
        writeStoredCatalog(parsed);
        return parsed;
      }
    } catch (err) {
      lastErr = extractErpError(err, 'ERP kataloquna birbaşa qoşulmaq olmadı');
    }

    // 2) Fallback through our authenticated mail-api ERP proxy (in case direct browser network is restricted)
    try {
      const { data } = await erpClient.get('/admin/api/v1/platform/services', { timeout: 8000 });
      const parsed = tryParse(data);
      if (parsed) {
        catalogMemCache = { result: parsed, expiresAt: now + ERP_CATALOG_TTL_MS };
        writeStoredCatalog(parsed);
        return parsed;
      }
    } catch (err) {
      if (!lastErr) lastErr = extractErpError(err, 'ERP kataloq sorğusu uğursuz oldu');
    }

    // 3) Last successful cached catalog from memory or localStorage
    const cached = catalogMemCache?.result || readStoredCatalog();
    if (cached) {
      return {
        ...cached,
        source: 'cache',
        error: lastErr || 'ERP serveri müvəqqəti əlçatmazdır — son keşlənmiş kataloq göstərilir',
      };
    }

    // 4) Built-in fallback catalog so UI never crashes
    return {
      platform: 'U YOL ERP',
      version: 'fallback',
      total: FALLBACK_ERP_SERVICES.length,
      services: FALLBACK_ERP_SERVICES,
      source: 'fallback',
      fetchedAt: new Date().toISOString(),
      error: lastErr || `ERP serveri müvəqqəti əlçatmazdır — ehtiyat ${FALLBACK_ERP_SERVICES.length} servislik kataloq göstərilir`,
    };
  },

  // Health across all dynamically discovered ERP microservices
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
