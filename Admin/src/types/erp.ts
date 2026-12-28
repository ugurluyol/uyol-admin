export interface ErpServiceMeta {
  id: string;
  label: string;
}

export interface ErpPlatformService {
  id: string;
  code: string;
  order: number;
  port?: number;
  name: string;
  shortName: string;
  category: string;
  description: string;
  defaultDurationMonths: number;
  licensable: boolean;
  sellable?: boolean;
  ownerOnly?: boolean;
  status: string;
  sections?: Record<string, string>;
  /** True when preserved from existing account.metadata.serviceLicenses even if absent from live catalog */
  isLegacy?: boolean;
}

export interface ErpServiceCatalogResult {
  platform: string;
  version: string;
  total: number;
  services: ErpPlatformService[];
  source: 'live' | 'cache' | 'fallback';
  fetchedAt: string;
  error?: string;
}

export interface BusinessServiceLicense {
  serviceId: string;
  enabled: boolean;
  grantedAt: string;
  expiresAt: string;
  durationMonths: number;
  grantedBy?: string;
}

export type BusinessServiceLicenseMap = Record<string, BusinessServiceLicense>;

export const ERP_SERVICE_ID_REGEX = /^[a-z0-9_-]{2,40}$/;

/**
 * Fallback service catalog used ONLY when logistics.uyol.app is temporarily unreachable
 * and no previously cached catalog exists in memory or localStorage.
 */
export const FALLBACK_ERP_SERVICES: ErpPlatformService[] = [
  {
    id: 'admin',
    code: '00-admin',
    order: 0,
    port: 8000,
    name: 'Admin & İdarəetmə',
    shortName: 'Admin',
    category: 'İdarəetmə & Təhlükəsizlik',
    description: 'Hesablar, rollar (RBAC), bildirişlər, biznes balansı, servislər kataloqu, valyuta və silinməz audit logları.',
    defaultDurationMonths: 1,
    licensable: true,
    status: 'active',
  },
  {
    id: 'logistics',
    code: '01-logistics',
    order: 1,
    port: 8001,
    name: 'Lojistika & Daşımalar',
    shortName: 'Lojistika',
    category: 'Əməliyyat',
    description: 'Ucdan-uca TMS, Anbar (WMS), TIR Carnet, Avtopark, yük birləşdirmə, canlı xəritə və deadline idarəetməsi.',
    defaultDurationMonths: 1,
    licensable: true,
    status: 'active',
  },
  {
    id: 'tasks',
    code: '02-tasks',
    order: 2,
    port: 8002,
    name: 'Tapşırıqlar & Komanda Çatı',
    shortName: 'Tapşırıqlar',
    category: 'Əməkdaşlıq',
    description: 'Lojistikaya uyğunlaşdırılmış Kanban lövhəsi, fərdi və qrup çatları, təqvim, KPI hesabatları və parametrlər.',
    defaultDurationMonths: 1,
    licensable: true,
    status: 'active',
  },
  {
    id: 'finance',
    code: '03-finance',
    order: 3,
    port: 8003,
    name: 'Maliyyə & Mühasibatlıq',
    shortName: 'Maliyyə',
    category: 'Maliyyə',
    description: '1C standartlı Reys Rentabelliyi (P&L), e-Qaimə & ƏDV (0%/18%), Debitor/Kreditor (AR/AP), Üzləşdirmə Aktı, Bank/Kassa və FX.',
    defaultDurationMonths: 1,
    licensable: true,
    status: 'active',
  },
  {
    id: 'hr',
    code: '04-hr',
    order: 4,
    port: 8004,
    name: 'İnsan Resursları (HR)',
    shortName: 'İnsan Resursları',
    category: 'İnsan Resursları',
    description: 'Əməkdaşlar, Maaş mərkəzi (AR vergi/DSMF/İTS), sürücü sənəd arxivi, əmək müqavilələri, AETR, məzuniyyət və ad günləri.',
    defaultDurationMonths: 1,
    licensable: true,
    status: 'active',
  },
  {
    id: 'crm',
    code: '05-crm',
    order: 5,
    port: 8005,
    name: 'CRM & Sosial Media',
    shortName: 'CRM',
    category: 'Satış & Marketinq',
    description: 'VÖEN müştəri bazası, Kanban satış qıfı, qiymət təklifləri, omnichannel sosial media inbox, kampaniyalar və SLA.',
    defaultDurationMonths: 1,
    licensable: true,
    status: 'active',
  },
  {
    id: 'legal',
    code: '06-legal',
    order: 6,
    port: 8006,
    name: 'Hüquq & Gömrük (DGK)',
    shortName: 'Hüquq',
    category: 'Hüquq & Uyğunluq',
    description: 'Gömrük (DGK) bəyannamələri, vahid Müqavilələr mərkəzi + Şablon Studiyası, Sənəd Arxivi, E-İmza, CMR iddiaları və DOZVOL.',
    defaultDurationMonths: 1,
    licensable: true,
    status: 'active',
  },
  {
    id: 'analytics',
    code: '07-analytics',
    order: 7,
    port: 8007,
    name: 'Statistika & Analitika (BI)',
    shortName: 'Statistika',
    category: 'Analitika',
    description: 'Fərdiləşdirilən BI paneli, interaktiv qrafiklər, bütün datalar cədvəli və seçimli Excel/PDF ixrac studiyası.',
    defaultDurationMonths: 1,
    licensable: true,
    status: 'active',
  },
  {
    id: 'email',
    code: '08-email',
    order: 8,
    port: 8008,
    name: 'Korporativ E-mail',
    shortName: 'E-mail',
    category: 'Kommunikasiya',
    description: 'mail.uyol.app IMAP/SMTP inteqrasiyalı vebmail, şablonlar, korporativ imza və şirkət domenləri.',
    defaultDurationMonths: 1,
    licensable: true,
    status: 'active',
  },
  {
    id: 'road',
    code: '09-road',
    order: 9,
    port: 8009,
    name: 'Road (Situasiya Əsaslı Reys)',
    shortName: 'Road',
    category: 'Əməliyyat',
    description: 'Situasiya əsaslı operativ reys planlaması, yeni reys ustası, TIR Carnet, avtopark və soraqçalar.',
    defaultDurationMonths: 1,
    licensable: true,
    status: 'active',
  },
  {
    id: 'webpage',
    code: '10-webpage',
    order: 10,
    port: 8010,
    name: 'Web Page (Landing Studio)',
    shortName: 'Web Page',
    category: 'Satış & Marketinq',
    description: 'Kod yazmadan bir neçə dəqiqədə şirkət üçün landing page dizaynı, canlı dərc (/sites) və müraciət toplama.',
    defaultDurationMonths: 1,
    licensable: true,
    status: 'active',
  },
  {
    id: 'maru',
    code: '11-maru',
    order: 11,
    port: 8011,
    name: 'Maru (Tam Reys Platforması)',
    shortName: 'Maru',
    category: 'Əməliyyat',
    description: '9 mərhələli tam reys idarəetməsi, xərclər, invoice reyestri, bank CSV çıxarışı, bəyannamələr, müqavilələr, TIR Carnet, maaş və avtopark.',
    defaultDurationMonths: 1,
    licensable: true,
    status: 'active',
  },
  {
    id: 'studio',
    code: '15-studio',
    order: 15,
    port: 8015,
    name: 'Modul Studiyası (No-Code ERP Builder)',
    shortName: 'Modul Studiyası',
    category: 'İdarəetmə & Təhlükəsizlik',
    description: 'Kod yazmadan 5 addımda şirkətə özəl ERP bölmələri, cədvəllər (sıfırdan və ya Excel yükləyərək), iş tapşırıqları, qrafiklər və rol icazələri yaratmaq üçün studiya.',
    defaultDurationMonths: 1,
    licensable: true,
    sellable: true,
    ownerOnly: false,
    status: 'active',
    sections: {
      modules: 'Özəl Bölmələr & Sihirbaz',
      templates: 'Hazır Şablonlar',
    },
  },
  {
    id: 'update',
    code: '16-update',
    order: 16,
    name: 'Platforma Yenilikləri (Update)',
    shortName: 'Yeniliklər',
    category: 'İdarəetmə & Təhlükəsizlik',
    description: 'ERP Ana Səhifəsi, versiya buraxılışları, sistem yenilikləri və elanlar servisi.',
    defaultDurationMonths: 1,
    licensable: true,
    sellable: true,
    ownerOnly: false,
    status: 'active',
  },
];

export const ERP_SERVICES_CATALOG: ErpServiceMeta[] = FALLBACK_ERP_SERVICES.map((s) => ({
  id: s.id,
  label: `${s.order}. ${s.name}`,
}));

export interface ErpPermissions {
  can_manage_owners: boolean;
  can_manage_employees: boolean;
  can_manage_roles: boolean;
  can_view_audit_logs: boolean;
  can_export_data: boolean;
  can_manage_schema: boolean;
  can_view_trips_readonly?: boolean;
}

export interface ErpAccount {
  id: string;
  tenant_id: string;
  company_name: string;
  subdomain: string;
  full_name: string;
  email: string;
  personal_email: string;
  phone: string;
  department: string;
  position: string;
  role_code: string;
  role_name: string;
  allowed_services: string[];
  custom_allowed_services: string[];
  permissions: ErpPermissions;
  status: 'active' | 'pending_password' | 'suspended' | string;
  email_verified: boolean;
  last_login_at?: string | null;
  created_by_name?: string;
  created_at?: string | null;
}

export interface ErpRole {
  id: string;
  code: string;
  name: string;
  description: string;
  allowed_services: string[];
  can_manage_owners: boolean;
  can_manage_employees: boolean;
  can_manage_roles: boolean;
  can_view_audit_logs: boolean;
  can_export_data: boolean;
  can_manage_schema: boolean;
  can_view_trips_readonly?: boolean;
  is_system: boolean;
}

export interface ErpAdminConfig {
  tenant_id: string;
  company_name: string;
  base_currency: string;
  finance_service_enabled: boolean;
  hr_service_enabled: boolean;
}

export interface ErpCurrencyItem {
  id: string;
  code: string;
  symbol: string;
  name: string;
  is_base: boolean;
  rate_to_base: number;
}

export interface ErpAuditLog {
  id: string;
  source_service: string;
  actor_name: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_ref: string;
  summary: string;
  http_method: string;
  path: string;
  details: Record<string, unknown>;
  field_diffs: Record<string, unknown>;
  ip_address: string;
  created_at: string;
}

export interface ErpOutboxItem {
  id: string;
  recipient_email: string;
  recipient_name: string;
  recipient_role: string;
  subject: string;
  action_url: string;
  body_text: string;
  delivery_status: string;
  delivery_error: string;
  created_at?: string | null;
}

export interface ErpPasswordResetRequest {
  id: string;
  tenant_id: string;
  requester_user_id: string;
  requester_name: string;
  requester_email: string;
  requester_role: string;
  target_personal_email: string;
  reason: string;
  source: string;
  status: 'pending' | 'approved' | 'rejected' | string;
  approver_name?: string;
  decision_note?: string;
  email_sent_to?: string;
  created_at?: string | null;
  decided_at?: string | null;
}

export interface ErpNotification {
  id: string;
  category: string;
  severity: string;
  title: string;
  message: string;
  actor_name: string;
  actor_email: string;
  action_type: string;
  action_entity_id: string;
  action_status: string;
  action_url: string;
  is_read: boolean;
  created_at?: string | null;
}

export interface ErpDnsRecord {
  type: string;
  host: string;
  value: string;
  priority?: number;
  note?: string;
}

export interface ErpEmailDomain {
  id: string;
  tenant_id: string;
  company_name: string;
  domain: string;
  is_platform_default: boolean;
  mx_host: string;
  status: string;
  provision_message: string;
  dns_records: ErpDnsRecord[];
}

export interface ErpMailbox {
  id: string;
  tenant_id: string;
  user_id: string;
  company_name: string;
  display_name: string;
  email_address: string;
  domain: string;
  role_code: string;
  imap_host: string;
  imap_port: number;
  smtp_host: string;
  smtp_port: number;
  quota_mb: number;
  is_active: boolean;
  has_password: boolean;
  provision_status: string;
  provision_message: string;
  last_connected_at?: string | null;
  last_error?: string;
  created_at?: string | null;
}

export interface ErpEmailProvisionLog {
  id: string;
  action: string;
  target_email: string;
  driver: string;
  success: boolean;
  detail: string;
  created_at?: string | null;
}

export interface ErpServiceHealthItem {
  service: string;
  ok: boolean;
  statusCode: number;
  version?: string | null;
  error?: string;
}

export interface ErpProxyHealthResponse {
  erpBaseUrl: string;
  onlineCount: number;
  totalCount: number;
  services: ErpServiceHealthItem[];
}
