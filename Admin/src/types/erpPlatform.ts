export type ErpTaxRegime = 'vat_18' | 'simplified' | 'foreign_0' | 'exempt' | string;

export type ErpEntityStatus = 'active' | 'standby' | 'frozen' | string;

export interface ErpLegalEntity {
  id: string;
  code: string;
  name: string;
  short_name: string;
  voen: string;
  country: string;
  tax_regime: ErpTaxRegime;
  annual_tax_limit_azn: number;
  status: ErpEntityStatus;
  is_default: boolean;
  color: string;
  frozen_reason: string;
  created_at: string;
}

export interface ErpTenantEntitiesSummary {
  tenant_id: string;
  total_entities: number;
  active_count: number;
  standby_count: number;
  frozen_count: number;
  entities: ErpLegalEntity[];
}

export interface ErpPlatformCompaniesOverviewResponse {
  total_tenants: number;
  total_legal_entities: number;
  tenants: ErpTenantEntitiesSummary[];
}

export type ErpReleaseCategory = 'feature' | 'improvement' | 'fix' | 'announcement';

export interface ErpReleaseItem {
  id: string;
  version: string;
  title: string;
  summary: string;
  category: ErpReleaseCategory | string;
  highlights: string[];
  is_pinned: boolean;
  published_by?: string;
  created_by?: string;
  created_at?: string;
  published_at?: string;
  updated_at?: string;
}

export interface ErpReleasesListResponse {
  total: number;
  current_version?: string;
  releases: ErpReleaseItem[];
}

export interface CreateErpReleasePayload {
  version: string;
  title: string;
  summary: string;
  category: ErpReleaseCategory;
  highlights: string[];
  is_pinned: boolean;
}

export const ERP_TAX_REGIME_LABELS: Record<string, string> = {
  vat_18: 'ƏDV 18%',
  simplified: 'Sadələşdirilmiş vergi',
  foreign_0: 'Xarici (0%)',
  exempt: 'Vergidən azad',
};

export const ERP_ENTITY_STATUS_META: Record<
  string,
  { label: string; variant: 'success' | 'warning' | 'danger' | 'slate' }
> = {
  active: { label: 'Aktiv', variant: 'success' },
  standby: { label: 'Ehtiyat (Standby)', variant: 'warning' },
  frozen: { label: 'Dondurulub', variant: 'danger' },
};

export const ERP_RELEASE_CATEGORY_META: Record<
  ErpReleaseCategory,
  { label: string; variant: 'brand' | 'info' | 'warning' | 'success' | 'slate' }
> = {
  feature: { label: 'Yeni Funksiya', variant: 'brand' },
  improvement: { label: 'Təkmilləşdirmə', variant: 'success' },
  fix: { label: 'Xəta Düzəlişi', variant: 'warning' },
  announcement: { label: 'Elan', variant: 'info' },
};

export function formatTaxRegimeLabel(regime?: string): string {
  if (!regime) return '—';
  return ERP_TAX_REGIME_LABELS[regime] || regime;
}

export function formatTenantEntitiesBadgeText(summary: ErpTenantEntitiesSummary): string {
  const parts: string[] = [];
  if (summary.active_count > 0) parts.push(`${summary.active_count} aktiv`);
  if (summary.standby_count > 0) parts.push(`${summary.standby_count} ehtiyat`);
  if (summary.frozen_count > 0) parts.push(`${summary.frozen_count} dondurulub`);
  const detail = parts.length > 0 ? ` · ${parts.join(' / ')}` : '';
  return `${summary.total_entities} MMC${detail}`;
}
