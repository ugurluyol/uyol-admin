import { api } from './axios';

export interface RouteSummaryItem {
  fromLocationId: number;
  fromLocationName: string;
  toLocationId: number;
  toLocationName: string;
  searchCount: number;
  percentage: number;
}

export interface SearchSummaryResponse {
  totalSearches: number;
  uniqueSearchingUsers: number;
  startDate?: string;
  endDate?: string;
  topRoutes: RouteSummaryItem[];
}

export interface PopularRoute {
  fromLocationId: number;
  fromLocationName: string;
  toLocationId: number;
  toLocationName: string;
  searchCount: number;
  percentage?: number;
}

export interface LiveSearchFeedItem {
  id: number;
  userUid: string;
  userFullName?: string;
  userEmail?: string;
  fromLocationId: string;
  fromLocationName: string;
  toLocationId: string;
  toLocationName: string;
  searchedAt: string;
}

export interface CountryCountDto {
  countryCode: string;
  count: number;
  percentage?: number;
}

export interface LabelCountDto {
  label: string;
  count: number;
}

export interface DailyCountDto {
  date: string;
  count: number;
}

export interface WebsiteTrafficAnalyticsDto {
  totalVisits: number;
  uniqueVisitors: number;
  byCountry: CountryCountDto[];
  byDevice: LabelCountDto[];
  topPages: LabelCountDto[];
  dailyTrend: DailyCountDto[];
}

export interface AppDownloadAnalyticsDto {
  totalInstalls: number;
  byCountry: CountryCountDto[];
  byPlatform: LabelCountDto[];
  byAppType: LabelCountDto[];
  dailyTrend: DailyCountDto[];
}

export interface TrafficQueryParams {
  startDate?: string;
  endDate?: string;
  site?: string;
}

export interface AppDownloadQueryParams {
  startDate?: string;
  endDate?: string;
  appType?: 'USER' | 'DRIVER' | string;
  platform?: 'IOS' | 'ANDROID' | string;
}

export const analyticsApi = {
  getSearchSummary: async (): Promise<SearchSummaryResponse> => {
    const response = await api.get<SearchSummaryResponse>('/api/v1/admin/analytics/searches/summary');
    return response.data;
  },

  getPopularRoutes: async (limit: number = 10): Promise<PopularRoute[]> => {
    const response = await api.get<PopularRoute[]>('/api/v1/admin/analytics/searches/popular-routes', {
      params: { limit },
    });
    return response.data;
  },

  getLiveFeed: async (): Promise<LiveSearchFeedItem[]> => {
    const response = await api.get<LiveSearchFeedItem[]>('/api/v1/admin/analytics/searches/live-feed');
    return response.data;
  },

  getWebsiteTraffic: async (params?: TrafficQueryParams): Promise<WebsiteTrafficAnalyticsDto> => {
    const response = await api.get<WebsiteTrafficAnalyticsDto>('/api/v1/admin/analytics/traffic', {
      params,
    });
    return response.data;
  },

  getAppDownloads: async (params?: AppDownloadQueryParams): Promise<AppDownloadAnalyticsDto> => {
    const response = await api.get<AppDownloadAnalyticsDto>('/api/v1/admin/analytics/app-downloads', {
      params,
    });
    return response.data;
  },
};
