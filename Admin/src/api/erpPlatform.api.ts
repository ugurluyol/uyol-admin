import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import {
  clearStoredAccountsSession,
  getStoredAccountsRefreshToken,
  getStoredAccountsToken,
  setStoredAccountsSession,
} from './accounts.api';
import { ERP_ADMIN_API_URL, extractGlobalRolesError, type GlobalRolesErrorInfo } from './erpGlobalRoles.api';
import type { CentralAccount } from '../types/accounts';
import type {
  CreateErpReleasePayload,
  ErpPlatformCompaniesOverviewResponse,
  ErpReleaseItem,
  ErpReleasesListResponse,
} from '../types/erpPlatform';

function getAccountsBearerToken(): string | null {
  return getStoredAccountsToken() || localStorage.getItem('uyol_access_token');
}

const platformClient = axios.create({
  baseURL: ERP_ADMIN_API_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 25000,
});

platformClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = getAccountsBearerToken();
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let isRefreshingPlatformToken = false;

platformClient.interceptors.response.use(
  (res) => res,
  async (err: AxiosError) => {
    const orig = err.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    if (err.response?.status === 401 && orig && !orig._retry && !isRefreshingPlatformToken) {
      const rt = getStoredAccountsRefreshToken();
      if (rt) {
        orig._retry = true;
        isRefreshingPlatformToken = true;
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
          return platformClient(orig);
        } catch {
          clearStoredAccountsSession();
        } finally {
          isRefreshingPlatformToken = false;
        }
      }
    }
    return Promise.reject(err);
  },
);

export type ErpPlatformErrorInfo = GlobalRolesErrorInfo;

export function extractErpPlatformError(
  err: unknown,
  fallback = 'ERP platforma servisinə qoşulmaq mümkün olmadı',
): ErpPlatformErrorInfo {
  return extractGlobalRolesError(err, fallback);
}

function normalizeReleasesPayload(raw: unknown): ErpReleasesListResponse {
  if (Array.isArray(raw)) {
    const items = raw as ErpReleaseItem[];
    return {
      total: items.length,
      current_version: items[0]?.version,
      releases: items,
    };
  }
  const obj = (raw || {}) as Record<string, unknown>;
  const list = Array.isArray(obj.releases)
    ? (obj.releases as ErpReleaseItem[])
    : Array.isArray(obj.items)
      ? (obj.items as ErpReleaseItem[])
      : Array.isArray(obj.data)
        ? (obj.data as ErpReleaseItem[])
        : [];
  return {
    total: typeof obj.total === 'number' ? obj.total : list.length,
    current_version:
      typeof obj.current_version === 'string'
        ? obj.current_version
        : list[0]?.version,
    releases: list,
  };
}

export const erpPlatformApi = {
  /**
   * Read-only multi-company (holding legal entities / MMCs) overview across ERP tenants.
   */
  getCompaniesPlatformOverview: async (
    tenantId?: string,
  ): Promise<ErpPlatformCompaniesOverviewResponse> => {
    const cleanTenant = tenantId?.trim();
    const { data } = await platformClient.get<ErpPlatformCompaniesOverviewResponse>(
      '/api/v1/admin/companies/platform/overview',
      { params: cleanTenant ? { tenant_id: cleanTenant } : undefined },
    );
    return {
      total_tenants: Number(data?.total_tenants ?? data?.tenants?.length ?? 0),
      total_legal_entities: Number(
        data?.total_legal_entities ??
          (data?.tenants || []).reduce((sum, t) => sum + (t.total_entities || t.entities?.length || 0), 0),
      ),
      tenants: Array.isArray(data?.tenants) ? data.tenants : [],
    };
  },

  /**
   * List ERP platform releases & announcements shown on ERP Home page.
   */
  listReleases: async (): Promise<ErpReleasesListResponse> => {
    const { data } = await platformClient.get('/api/v1/admin/releases');
    return normalizeReleasesPayload(data);
  },

  /**
   * Publish a new ERP release / announcement (immediately visible on ERP Home page).
   */
  createRelease: async (payload: CreateErpReleasePayload): Promise<ErpReleaseItem> => {
    const { data } = await platformClient.post<ErpReleaseItem | { release?: ErpReleaseItem }>(
      '/api/v1/admin/releases',
      payload,
    );
    if (data && typeof data === 'object' && 'release' in data && data.release) {
      return data.release;
    }
    return data as ErpReleaseItem;
  },

  /**
   * Delete a release / announcement.
   */
  deleteRelease: async (releaseId: string): Promise<void> => {
    await platformClient.delete(`/api/v1/admin/releases/${encodeURIComponent(releaseId)}`);
  },
};
