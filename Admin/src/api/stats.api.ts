import axios, { InternalAxiosRequestConfig } from 'axios';

const analyticsClient = axios.create({
  baseURL: '/analytics-api',
  headers: { 'Content-Type': 'application/json' },
});

analyticsClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = localStorage.getItem('uyol_access_token');
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export type GroupBy = 'day' | 'week' | 'month';
export type DatePreset = '7d' | '30d' | '3m' | '12m' | 'ytd' | 'custom';

export interface StatsFilterParams {
  from?: string;
  to?: string;
  groupBy?: GroupBy;
  regions?: number[];
  compare?: boolean;
  refresh?: boolean;
}

export interface KpiCardMetric {
  value: number;
  previousValue: number;
  changePct: number | null;
}

export interface DashboardSummaryResponse {
  cards: {
    users: KpiCardMetric;
    drivers: KpiCardMetric;
    entrepreneurs: KpiCardMetric;
    completedTrips: KpiCardMetric;
    activeTrips: KpiCardMetric;
    deliveredParcels: KpiCardMetric;
    undeliveredParcels: KpiCardMetric;
    deliveredPassengers: KpiCardMetric;
    undeliveredPassengers: KpiCardMetric;
  };
  total: number;
  previousPeriodTotal: number;
  updatedAt: string;
}

export interface UnifiedSeriesResponse<T = Record<string, any>> {
  metric?: string;
  type?: string;
  groupBy?: GroupBy;
  labels: string[];
  points: T[];
  previousPoints?: T[];
  series: string[];
  total: number;
  previousPeriodTotal: number;
  maxValue?: number;
  averageRating?: number;
  readRatePct?: number;
}

export interface RegionStatsItem {
  id: number;
  name: string;
  users: number;
  drivers: number;
  outgoingTrips: number;
  incomingTrips: number;
  parcelsSent: number;
  parcelsReceived: number;
  parcelsTotal: number;
  passengers: number;
}

export interface RegionFlowItem {
  fromId: number;
  fromName: string;
  toId: number;
  toName: string;
  trips: number;
}

export interface RegionsOverviewResponse {
  labels: string[];
  points: RegionStatsItem[];
  flows: RegionFlowItem[];
  series: string[];
  total: number;
  previousPeriodTotal: number;
}

export interface RegionDetailResponse {
  region: { id: number; name: string };
  kpis: {
    outgoingTrips: number;
    incomingTrips: number;
    drivers: number;
    users: number;
    passengers: number;
    parcels: number;
  };
  labels: string[];
  points: { key: string; label: string; outgoingTrips: number; incomingTrips: number }[];
  series: string[];
  connectedRegions: { id: number; name: string; trips: number }[];
  total: number;
  previousPeriodTotal: number;
}

export interface LandingSummaryResponse {
  cards: {
    pageviews: KpiCardMetric;
    uniqueVisitors: KpiCardMetric;
    humanViews: KpiCardMetric;
    botViews: KpiCardMetric;
    avgSessionSec: KpiCardMetric;
    storeClicks: KpiCardMetric & { appStore: number; googlePlay: number };
  };
  conversionRatePct: number;
  previousConversionRatePct: number;
  total: number;
  previousPeriodTotal: number;
  updatedAt: string;
}

export interface LandingGeoResponse {
  countries: { code: string; views: number; uniqueVisitors: number }[];
  cities: { city: string; country: string; views: number; uniqueVisitors: number }[];
  azRegions: { region: string; views: number; uniqueVisitors: number }[];
  total: number;
}

export interface LandingBreakdownResponse {
  trafficTypes: { key: string; label: string; value: number }[];
  topBots: { name: string; type: string; value: number }[];
  sources: { source: string; medium: string; campaign: string; label: string; value: number }[];
  devices: { label: string; value: number }[];
  operatingSystems: { label: string; value: number }[];
  browsers: { label: string; value: number }[];
  topPages: { path: string; views: number; uniqueVisitors: number }[];
  languages: { label: string; value: number }[];
  storeClicks: { key: string; label: string; value: number }[];
  total: number;
}

export interface LandingRealtimeResponse {
  windowMinutes: number;
  activeVisitors: number;
  activeHumans: number;
  activeBots: number;
  activePages: { path: string; visitors: number }[];
  updatedAt: string;
}

function buildQuery(params: StatsFilterParams) {
  return {
    from: params.from || undefined,
    to: params.to || undefined,
    groupBy: params.groupBy || undefined,
    regions: params.regions && params.regions.length > 0 ? params.regions.join(',') : undefined,
    compare: params.compare ? true : undefined,
    refresh: params.refresh ? true : undefined,
  };
}

export const statsApi = {
  getSummary: async (params: StatsFilterParams): Promise<DashboardSummaryResponse> => {
    const res = await analyticsClient.get<DashboardSummaryResponse>('/admin/stats/summary', {
      params: buildQuery(params),
    });
    return res.data;
  },

  getTimeseries: async (
    metric: string,
    params: StatsFilterParams
  ): Promise<UnifiedSeriesResponse> => {
    const res = await analyticsClient.get<UnifiedSeriesResponse>('/admin/stats/timeseries', {
      params: { metric, ...buildQuery(params) },
    });
    return res.data;
  },

  getDistribution: async (
    type: string,
    params: StatsFilterParams
  ): Promise<UnifiedSeriesResponse> => {
    const res = await analyticsClient.get<UnifiedSeriesResponse>('/admin/stats/distribution', {
      params: { type, ...buildQuery(params) },
    });
    return res.data;
  },

  getTopDrivers: async (
    params: StatsFilterParams,
    limit = 10
  ): Promise<UnifiedSeriesResponse> => {
    const res = await analyticsClient.get<UnifiedSeriesResponse>('/admin/stats/top-drivers', {
      params: { limit, ...buildQuery(params) },
    });
    return res.data;
  },

  getTopRoutes: async (
    params: StatsFilterParams,
    limit = 10
  ): Promise<UnifiedSeriesResponse> => {
    const res = await analyticsClient.get<UnifiedSeriesResponse>('/admin/stats/top-routes', {
      params: { limit, ...buildQuery(params) },
    });
    return res.data;
  },

  getRegions: async (params: StatsFilterParams): Promise<RegionsOverviewResponse> => {
    const res = await analyticsClient.get<RegionsOverviewResponse>('/admin/stats/regions', {
      params: buildQuery(params),
    });
    return res.data;
  },

  getRegionDetail: async (
    regionId: number,
    params: StatsFilterParams
  ): Promise<RegionDetailResponse> => {
    const res = await analyticsClient.get<RegionDetailResponse>(
      `/admin/stats/regions/${regionId}`,
      { params: buildQuery(params) }
    );
    return res.data;
  },

  // Landing Analytics (uyol.app)
  getLandingSummary: async (params: StatsFilterParams): Promise<LandingSummaryResponse> => {
    const res = await analyticsClient.get<LandingSummaryResponse>(
      '/admin/landing-analytics/summary',
      { params: buildQuery(params) }
    );
    return res.data;
  },

  getLandingTimeseries: async (params: StatsFilterParams): Promise<UnifiedSeriesResponse> => {
    const res = await analyticsClient.get<UnifiedSeriesResponse>(
      '/admin/landing-analytics/timeseries',
      { params: buildQuery(params) }
    );
    return res.data;
  },

  getLandingGeo: async (params: StatsFilterParams): Promise<LandingGeoResponse> => {
    const res = await analyticsClient.get<LandingGeoResponse>('/admin/landing-analytics/geo', {
      params: buildQuery(params),
    });
    return res.data;
  },

  getLandingBreakdown: async (params: StatsFilterParams): Promise<LandingBreakdownResponse> => {
    const res = await analyticsClient.get<LandingBreakdownResponse>(
      '/admin/landing-analytics/breakdown',
      { params: buildQuery(params) }
    );
    return res.data;
  },

  getLandingRealtime: async (): Promise<LandingRealtimeResponse> => {
    const res = await analyticsClient.get<LandingRealtimeResponse>(
      '/admin/landing-analytics/realtime'
    );
    return res.data;
  },
};
