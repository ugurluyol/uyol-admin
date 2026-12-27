import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import {
  clearStoredAccountsSession,
  getStoredAccountsRefreshToken,
  getStoredAccountsToken,
  setStoredAccountsSession,
} from './accounts.api';
import type { CentralAccount } from '../types/accounts';
import type {
  CreateErpGlobalRolePayload,
  ErpGlobalRole,
  ErpGlobalRolesListResponse,
  ErpPermissionsCatalogResponse,
  GlobalRoleInUseConflict,
  UpdateErpGlobalRolePayload,
} from '../types/erpGlobalRoles';

export const ERP_ADMIN_API_URL: string =
  (
    (import.meta.env.VITE_ERP_ADMIN_API_URL as string | undefined) ||
    (import.meta.env.VITE_LOGISTICS_ADMIN_API_URL as string | undefined)
  )
    ?.trim()
    .replace(/\/+$/, '') || 'https://logistics.uyol.app/svc/admin';

function getAccountsBearerToken(): string | null {
  return getStoredAccountsToken() || localStorage.getItem('uyol_access_token');
}

const globalRolesClient = axios.create({
  baseURL: ERP_ADMIN_API_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 25000,
});

globalRolesClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = getAccountsBearerToken();
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let isRefreshingRolesToken = false;

globalRolesClient.interceptors.response.use(
  (res) => res,
  async (err: AxiosError) => {
    const orig = err.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    if (err.response?.status === 401 && orig && !orig._retry && !isRefreshingRolesToken) {
      const rt = getStoredAccountsRefreshToken();
      if (rt) {
        orig._retry = true;
        isRefreshingRolesToken = true;
        try {
          const r = await axios.post<{
            accessToken: string;
            refreshToken: string;
            account?: CentralAccount;
          }>(
            '/mail-api/accounts-hub/public/api/v1/auth/refresh',
            { refreshToken: rt },
            { timeout: 15000 },
          );
          setStoredAccountsSession(r.data.accessToken, r.data.refreshToken, r.data.account);
          if (orig.headers) {
            orig.headers.Authorization = `Bearer ${r.data.accessToken}`;
          }
          return globalRolesClient(orig);
        } catch {
          clearStoredAccountsSession();
        } finally {
          isRefreshingRolesToken = false;
        }
      }
    }
    return Promise.reject(err);
  },
);

export interface GlobalRolesErrorInfo {
  status?: number;
  isAuthError: boolean;
  conflict?: GlobalRoleInUseConflict;
  message: string;
}

export function extractGlobalRolesError(
  err: unknown,
  fallback = 'Qlobal rollar servisinə qoşulmaq mümkün olmadı',
): GlobalRolesErrorInfo {
  if (axios.isAxiosError(err)) {
    const status = err.response?.status;
    const data = err.response?.data as Record<string, unknown> | undefined;
    const detail = data?.detail;

    // 409 Conflict with structured GLOBAL_ROLE_IN_USE payload
    if (status === 409 && detail && typeof detail === 'object' && !Array.isArray(detail)) {
      const d = detail as Record<string, unknown>;
      if (d.code === 'GLOBAL_ROLE_IN_USE') {
        const count = Number(d.assigned_users_count ?? 0);
        const msg =
          (typeof d.message === 'string' && d.message.trim()) ||
          `Bu qlobal rol hazırda ${count} istifadəçiyə təyin olunub.`;
        return {
          status: 409,
          isAuthError: false,
          conflict: {
            code: 'GLOBAL_ROLE_IN_USE',
            assigned_users_count: count,
            message: msg,
          },
          message: msg,
        };
      }
    }

    // FastAPI 422 validation errors array
    if (status === 422 && Array.isArray(detail) && detail.length > 0) {
      const messages = detail
        .map((item) => {
          const rec = item as { loc?: unknown[]; msg?: string };
          const field = Array.isArray(rec.loc) ? String(rec.loc[rec.loc.length - 1] || '') : '';
          return field ? `${field}: ${rec.msg || 'yanlış dəyər'}` : rec.msg || '';
        })
        .filter(Boolean);
      return {
        status: 422,
        isAuthError: false,
        message: messages.join(' · ') || 'Göndərilən məlumatlarda validasiya xətası var (422).',
      };
    }

    const detailStr =
      (typeof detail === 'string' && detail.trim()) ||
      (detail && typeof detail === 'object' && typeof (detail as Record<string, unknown>).message === 'string'
        ? String((detail as Record<string, unknown>).message).trim()
        : '') ||
      (typeof data?.message === 'string' && data.message.trim()) ||
      '';

    if (status === 401 || status === 403) {
      return {
        status,
        isAuthError: true,
        message:
          detailStr ||
          'İcazə təsdiqlənmədi (401/403). Zəhmət olmasa accounts.uyol.app Super Admin sessiyanızla daxil olun.',
      };
    }

    if (status === 409) {
      return {
        status: 409,
        isAuthError: false,
        message: detailStr || 'Bu kodla qlobal rol artıq mövcuddur və ya ziddiyyət var (409).',
      };
    }

    if (status && status >= 500) {
      return {
        status,
        isAuthError: false,
        message: detailStr || `ERP serveri müvəqqəti xəta qaytardı (HTTP ${status}).`,
      };
    }

    if (!err.response) {
      return {
        isAuthError: false,
        message: 'logistics.uyol.app müvəqqəti əlçatan deyil (şəbəkə və ya vaxt aşımı). Yenidən yoxlayın.',
      };
    }

    return {
      status,
      isAuthError: false,
      message: detailStr || err.message || fallback,
    };
  }

  if (err instanceof Error && err.message) {
    return { isAuthError: false, message: err.message };
  }
  return { isAuthError: false, message: fallback };
}

export const erpGlobalRolesApi = {
  getPermissionsCatalog: async (): Promise<ErpPermissionsCatalogResponse> => {
    try {
      const { data } = await globalRolesClient.get<ErpPermissionsCatalogResponse>(
        '/api/v1/admin/global-roles/permissions-catalog',
      );
      return data;
    } catch (primaryErr) {
      // Fallback to public/auth permissions catalog if admin catalog endpoint is unavailable
      try {
        const { data } = await globalRolesClient.get<ErpPermissionsCatalogResponse>(
          '/api/v1/auth/permissions-catalog',
        );
        return data;
      } catch {
        throw primaryErr;
      }
    }
  },

  listGlobalRoles: async (includeLocked = true): Promise<ErpGlobalRolesListResponse> => {
    const { data } = await globalRolesClient.get<ErpGlobalRolesListResponse>(
      '/api/v1/admin/global-roles',
      { params: { include_locked: includeLocked } },
    );
    // Strict client-side guard in addition to backend enforcement: only global scope roles
    const safeRoles = (data.roles || []).filter(
      (r) => r.scope === 'global' || r.is_global !== false,
    );
    return { ...data, roles: safeRoles, total: safeRoles.length };
  },

  createGlobalRole: async (payload: CreateErpGlobalRolePayload): Promise<ErpGlobalRole> => {
    const { data } = await globalRolesClient.post<ErpGlobalRole>(
      '/api/v1/admin/global-roles',
      payload,
    );
    return data;
  },

  updateGlobalRole: async (
    roleId: string,
    payload: UpdateErpGlobalRolePayload,
  ): Promise<ErpGlobalRole> => {
    const { data } = await globalRolesClient.patch<ErpGlobalRole>(
      `/api/v1/admin/global-roles/${encodeURIComponent(roleId)}`,
      payload,
    );
    return data;
  },

  deleteGlobalRole: async (roleId: string, force = false): Promise<void> => {
    await globalRolesClient.delete(
      `/api/v1/admin/global-roles/${encodeURIComponent(roleId)}`,
      { params: force ? { force: true } : undefined },
    );
  },
};
