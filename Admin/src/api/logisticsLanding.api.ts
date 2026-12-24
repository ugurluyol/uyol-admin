import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import {
  clearStoredAccountsSession,
  getStoredAccountsRefreshToken,
  getStoredAccountsToken,
  setStoredAccountsSession,
} from './accounts.api';
import type { CentralAccount } from '../types/accounts';
import type {
  LogisticsLandingStatsResponse,
  LogisticsLead,
  LogisticsLeadPatchPayload,
  LogisticsLeadsQuery,
  LogisticsLeadsResponse,
  LogisticsStatsDays,
} from '../types/logisticsLanding';

export const LOGISTICS_ADMIN_API_URL: string =
  (import.meta.env.VITE_LOGISTICS_ADMIN_API_URL as string | undefined)
    ?.trim()
    .replace(/\/+$/, '') || 'https://logistics.uyol.app/svc/admin';

function getLandingBearerToken(): string | null {
  return getStoredAccountsToken() || localStorage.getItem('uyol_access_token');
}

const logisticsLandingClient = axios.create({
  baseURL: LOGISTICS_ADMIN_API_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 20000,
});

logisticsLandingClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = getLandingBearerToken();
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let isRefreshingForLogistics = false;

logisticsLandingClient.interceptors.response.use(
  (res) => res,
  async (err: AxiosError) => {
    const orig = err.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    if (err.response?.status === 401 && orig && !orig._retry && !isRefreshingForLogistics) {
      const rt = getStoredAccountsRefreshToken();
      if (rt) {
        orig._retry = true;
        isRefreshingForLogistics = true;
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
          return logisticsLandingClient(orig);
        } catch {
          clearStoredAccountsSession();
        } finally {
          isRefreshingForLogistics = false;
        }
      }
    }
    return Promise.reject(err);
  },
);

export interface LogisticsApiErrorInfo {
  status?: number;
  isAuthError: boolean;
  message: string;
}

export function extractLogisticsLandingError(
  err: unknown,
  fallback = 'logistics.uyol.app servisinə qoşulmaq mümkün olmadı',
): LogisticsApiErrorInfo {
  if (axios.isAxiosError(err)) {
    const status = err.response?.status;
    const data = err.response?.data as Record<string, unknown> | undefined;
    const detail =
      (typeof data?.detail === 'string' && data.detail.trim()) ||
      (typeof data?.message === 'string' && data.message.trim()) ||
      (typeof data?.error === 'string' && data.error.trim()) ||
      '';

    if (status === 401 || status === 403) {
      return {
        status,
        isAuthError: true,
        message:
          detail ||
          'Sessiya təsdiqlənmədi (401/403). Zəhmət olmasa accounts.uyol.app hesabınızla yenidən qoşulun.',
      };
    }
    if (status && status >= 500) {
      return {
        status,
        isAuthError: false,
        message:
          detail ||
          `logistics.uyol.app serveri müvəqqəti xəta qaytardı (HTTP ${status}). Bir az sonra yenidən yoxlayın.`,
      };
    }
    if (err.code === 'ECONNABORTED' || err.message?.toLowerCase().includes('timeout')) {
      return {
        status,
        isAuthError: false,
        message: 'logistics.uyol.app cavab müddəti bitdi (timeout). Serveri yenidən yoxlayın.',
      };
    }
    if (!err.response) {
      return {
        status: undefined,
        isAuthError: false,
        message:
          'logistics.uyol.app müvəqqəti əlçatan deyil (şəbəkə və ya CORS xətası). Yenidən yoxlayın.',
      };
    }
    return {
      status,
      isAuthError: false,
      message: detail || err.message || fallback,
    };
  }
  if (err instanceof Error && err.message) {
    return { isAuthError: false, message: err.message };
  }
  return { isAuthError: false, message: fallback };
}

export const logisticsLandingApi = {
  getStats: async (days: LogisticsStatsDays = 30): Promise<LogisticsLandingStatsResponse> => {
    const { data } = await logisticsLandingClient.get<LogisticsLandingStatsResponse>(
      '/api/v1/admin/landing/stats',
      { params: { days } },
    );
    return data;
  },

  getLeads: async (query: LogisticsLeadsQuery = {}): Promise<LogisticsLeadsResponse> => {
    const { data } = await logisticsLandingClient.get<LogisticsLeadsResponse>(
      '/api/v1/admin/landing/leads',
      {
        params: {
          status: query.status || 'all',
          lang: query.lang || 'all',
          search: query.search?.trim() || '',
          limit: query.limit ?? 50,
          offset: query.offset ?? 0,
        },
      },
    );
    return data;
  },

  updateLead: async (
    leadId: string,
    payload: LogisticsLeadPatchPayload,
  ): Promise<LogisticsLead> => {
    const { data } = await logisticsLandingClient.patch<LogisticsLead>(
      `/api/v1/admin/landing/leads/${encodeURIComponent(leadId)}`,
      payload,
    );
    return data;
  },

  deleteLead: async (leadId: string): Promise<void> => {
    await logisticsLandingClient.delete(
      `/api/v1/admin/landing/leads/${encodeURIComponent(leadId)}`,
    );
  },

  exportLeadsCsv: async (status: string = 'all'): Promise<void> => {
    const token = getLandingBearerToken();
    const url = `${LOGISTICS_ADMIN_API_URL}/api/v1/admin/landing/leads/export?status=${encodeURIComponent(status)}`;
    const resp = await fetch(url, {
      method: 'GET',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      mode: 'cors',
    });
    if (!resp.ok) {
      throw new Error(`CSV ixracı uğursuz oldu (HTTP ${resp.status})`);
    }
    const blob = await resp.blob();
    const dlUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = dlUrl;
    const stamp = new Date().toISOString().slice(0, 10);
    a.download = `logistics-landing-leads-${status}-${stamp}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(dlUrl);
  },
};
