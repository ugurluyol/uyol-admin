import axios, { InternalAxiosRequestConfig } from 'axios';
import type {
  HistoryRangeKey,
  MonitoringSettings,
  MonitoringSettingsResponse,
  MonitoringSummaryResponse,
  ServerAlertItem,
  ServerDetailResponse,
} from '../types/monitoring';

const monitoringClient = axios.create({
  baseURL: '/tasks-api/monitoring',
  headers: { 'Content-Type': 'application/json' },
  timeout: 20000,
});

monitoringClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = localStorage.getItem('uyol_access_token');
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export function extractMonitoringError(
  err: unknown,
  fallback = 'Server monitorinq məlumatları yüklənə bilmədi',
): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as Record<string, unknown> | undefined;
    if (typeof data?.detail === 'string' && data.detail.trim()) return data.detail;
    if (typeof data?.message === 'string' && data.message.trim()) return data.message;
    if (err.message) return err.message;
  }
  return err instanceof Error ? err.message : fallback;
}

export const monitoringApi = {
  getSummary: async (): Promise<MonitoringSummaryResponse> => {
    const { data } = await monitoringClient.get<MonitoringSummaryResponse>('/summary');
    return data;
  },

  getServerDetail: async (
    serverId: string,
    range: HistoryRangeKey = '1h',
  ): Promise<ServerDetailResponse> => {
    const { data } = await monitoringClient.get<ServerDetailResponse>(
      `/servers/${encodeURIComponent(serverId)}`,
      { params: { range } },
    );
    return data;
  },

  listAlerts: async (params?: {
    activeOnly?: boolean;
    serverId?: string;
    limit?: number;
  }): Promise<{ total: number; alerts: ServerAlertItem[] }> => {
    const { data } = await monitoringClient.get<{ total: number; alerts: ServerAlertItem[] }>(
      '/alerts',
      { params },
    );
    return data;
  },

  probeNow: async (): Promise<MonitoringSummaryResponse> => {
    const { data } = await monitoringClient.post<MonitoringSummaryResponse>('/probe-now');
    return data;
  },

  getSettings: async (): Promise<MonitoringSettingsResponse> => {
    const { data } = await monitoringClient.get<MonitoringSettingsResponse>('/settings');
    return data;
  },

  updateSettings: async (
    payload: Partial<MonitoringSettings> & { smtpPassword?: string },
  ): Promise<{ ok: boolean; settings: MonitoringSettings }> => {
    const { data } = await monitoringClient.patch<{ ok: boolean; settings: MonitoringSettings }>(
      '/settings',
      payload,
    );
    return data;
  },

  sendTestEmail: async (payload?: {
    toEmail?: string;
    smtpHost?: string;
    smtpPort?: number;
    smtpUser?: string;
    smtpPassword?: string;
  }): Promise<{ ok: boolean; message: string }> => {
    const { data } = await monitoringClient.post<{ ok: boolean; message: string }>(
      '/test-email',
      payload || {},
      { timeout: 45000 },
    );
    return data;
  },

  rotateToken: async (): Promise<{ ok: boolean; ingestToken: string }> => {
    const { data } = await monitoringClient.post<{ ok: boolean; ingestToken: string }>(
      '/rotate-token',
    );
    return data;
  },

  getStreamUrl: (): string | null => {
    const token = localStorage.getItem('uyol_access_token');
    if (!token) return null;
    return `/tasks-api/monitoring/stream?token=${encodeURIComponent(token)}`;
  },
};
