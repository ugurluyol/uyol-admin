export interface ErpServiceMeta {
  id: string;
  label: string;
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

export const ERP_SERVICES_CATALOG: ErpServiceMeta[] = [
  { id: 'admin', label: '0. Admin & Hesablar' },
  { id: 'logistics', label: '1. Lojistika' },
  { id: 'tasks', label: '2. Tapşırıqlar & Çat' },
  { id: 'finance', label: '3. Maliyyə (1C)' },
  { id: 'hr', label: '4. İnsan Resursları' },
  { id: 'crm', label: '5. CRM & Sosial Media' },
  { id: 'legal', label: '6. Hüquq & Gömrük' },
  { id: 'analytics', label: '7. Statistika & BI' },
  { id: 'email', label: '8. E-mail (mail.uyol.app)' },
  { id: 'road', label: '9. Road (Situasiya Reysləri)' },
];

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
