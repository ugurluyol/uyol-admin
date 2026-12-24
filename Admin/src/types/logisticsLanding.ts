export type LogisticsLeadStatus =
  | 'new'
  | 'contacted'
  | 'qualified'
  | 'converted'
  | 'rejected';

export type LogisticsStatsDays = 7 | 14 | 30 | 90 | 365;

export interface LogisticsLead {
  id: string;
  company_name: string;
  email: string;
  phone: string;
  monthly_trips: number;
  lang: string;
  status: LogisticsLeadStatus;
  admin_notes: string;
  assigned_to: string;
  source: string;
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  referrer: string;
  created_at: string;
  updated_at: string;
}

export interface LogisticsLeadCountsByStatus {
  new: number;
  contacted: number;
  qualified: number;
  converted: number;
  rejected: number;
}

export interface LogisticsLeadsResponse {
  total: number;
  limit: number;
  offset: number;
  counts_by_status: LogisticsLeadCountsByStatus;
  leads: LogisticsLead[];
}

export interface LogisticsLeadsQuery {
  status?: 'all' | LogisticsLeadStatus;
  lang?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface LogisticsLeadPatchPayload {
  status?: LogisticsLeadStatus;
  admin_notes?: string;
  assigned_to?: string;
}

export interface LogisticsLandingStatsSummary {
  total_views: number;
  period_views: number;
  today_views: number;
  views_7d: number;
  views_30d: number;
  unique_visitors: number;
  unique_visitors_all_time: number;
  cta_clicks: number;
  login_clicks: number;
  form_starts: number;
  total_leads: number;
  period_leads: number;
  new_leads: number;
  contacted_leads: number;
  qualified_leads: number;
  converted_leads: number;
  rejected_leads: number;
  conversion_rate_pct: number;
  avg_monthly_trips: number;
  total_potential_monthly_trips: number;
}

export interface LogisticsDailySeriesPoint {
  date: string;
  views: number;
  unique_visitors: number;
  cta_clicks: number;
  login_clicks: number;
  leads: number;
}

export interface LogisticsLanguageBreakdownItem {
  lang: string;
  views: number;
  leads: number;
}

export interface LogisticsDeviceBreakdownItem {
  device_type: string;
  views: number;
  pct: number;
}

export interface LogisticsReferrerItem {
  referrer: string;
  views: number;
}

export interface LogisticsUtmSourceItem {
  utm_source: string;
  views: number;
  leads: number;
}

export interface LogisticsTopSectionItem {
  section: string;
  views: number;
}

export interface LogisticsLandingStatsResponse {
  source: string;
  period_days: number;
  generated_at: string;
  summary: LogisticsLandingStatsSummary;
  status_breakdown: LogisticsLeadCountsByStatus;
  daily_series: LogisticsDailySeriesPoint[];
  language_breakdown: LogisticsLanguageBreakdownItem[];
  device_breakdown: LogisticsDeviceBreakdownItem[];
  top_referrers: LogisticsReferrerItem[];
  utm_sources: LogisticsUtmSourceItem[];
  top_sections: LogisticsTopSectionItem[];
  recent_leads: LogisticsLead[];
}

export const LOGISTICS_LEAD_STATUS_META: Record<
  LogisticsLeadStatus,
  {
    label: string;
    shortLabel: string;
    badgeVariant: 'brand' | 'info' | 'warning' | 'success' | 'danger' | 'slate';
  }
> = {
  new: { label: 'Yeni', shortLabel: 'Yeni', badgeVariant: 'brand' },
  contacted: { label: 'Əlaqə saxlanıldı', shortLabel: 'Əlaqə', badgeVariant: 'info' },
  qualified: { label: 'Uyğun (Qualified)', shortLabel: 'Uyğun', badgeVariant: 'warning' },
  converted: { label: 'Müştəri oldu (Converted)', shortLabel: 'Müştəri oldu', badgeVariant: 'success' },
  rejected: { label: 'İmtina', shortLabel: 'İmtina', badgeVariant: 'danger' },
};

export const LOGISTICS_LEAD_STATUS_ORDER: LogisticsLeadStatus[] = [
  'new',
  'contacted',
  'qualified',
  'converted',
  'rejected',
];

export const LOGISTICS_LANG_OPTIONS = ['all', 'AZ', 'RU', 'TR', 'EN', 'ZH', 'AR'] as const;
