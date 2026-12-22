export interface CentralAccountRole {
  id?: string;
  systemCode: string;
  role: string;
  tenantId: string;
}

export type CentralCreatorType = 'ADMIN' | 'SERVICE' | 'SELF' | 'SYSTEM';

export interface CentralAccountCreator {
  type: CentralCreatorType | string;
  uid?: string | null;
  email?: string | null;
  label: string;
}

export interface CentralDeliveryResult {
  channel: 'email' | 'sms' | string;
  sent: boolean;
  provider: 'smtp' | 'webhook' | 'observer' | 'unconfigured' | string;
  error?: string | null;
}

export interface CentralNotificationStatus {
  email: {
    configured: boolean;
    provider: string;
    smtpHost?: string | null;
    smtpPort?: number | null;
    smtpUseTls?: boolean;
    smtpUseSsl?: boolean;
    fromEmail?: string | null;
    fromName?: string | null;
  };
  sms: {
    configured: boolean;
    provider: string;
  };
}

export interface CentralAccount {
  uid: string;
  email?: string | null;
  primaryEmail?: string | null;
  username?: string | null;
  phoneNumber?: string | null;
  firstName: string;
  lastName: string;
  fullName: string;
  avatarUrl?: string | null;
  language: string;
  isActive: boolean;
  isVerified: boolean;
  emailVerified: boolean;
  phoneVerified: boolean;
  mfaEnabled: boolean;
  metadata: Record<string, unknown>;
  roles: CentralAccountRole[];
  createdByUid?: string | null;
  createdByEmail?: string | null;
  createdByType?: CentralCreatorType | string;
  createdBy?: CentralAccountCreator | null;
  lastLoginAt?: string | null;
  lockedUntil?: string | null;
  deletedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  // Returned on POST /api/v1/admin/accounts when registration OTP is required
  verificationRequired?: boolean;
  targetEmail?: string | null;
  expiresInSeconds?: number;
  delivery?: CentralDeliveryResult;
  devOtp?: string;
}

export interface CentralRoleDefinition {
  code: string;
  name: string;
  description: string;
  defaultSystemCode: string;
  hierarchyLevel: number;
  isSystem: boolean;
  isActive: boolean;
  assignedAccountsCount?: number;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface CentralSession {
  id: string;
  systemCode: string;
  ipAddress: string;
  userAgent: string;
  deviceName: string;
  isCurrent: boolean;
  lastUsedAt?: string | null;
  expiresAt?: string | null;
  createdAt?: string | null;
}

export interface CentralServiceClient {
  id: string;
  clientName: string;
  systemCode: string;
  allowedScopes: string[];
  isActive: boolean;
  apiKey?: string;
  note?: string;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface CentralWebhook {
  id: string;
  name: string;
  systemCode: string;
  targetUrl: string;
  events: string[];
  isActive: boolean;
  signingSecret?: string;
  note?: string;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface CentralAuditLog {
  id: string;
  actorUid: string;
  actorType: string;
  action: string;
  targetUid: string;
  systemCode: string;
  ipAddress: string;
  details: string;
  createdAt?: string | null;
}

export interface CentralMfaSetupResponse {
  mfaEnabled: boolean;
  secret: string;
  otpauthUri: string;
  issuer: string;
  note?: string;
}

export interface AccountsHubHealth {
  ok: boolean;
  accountsBaseUrl: string;
  serviceKeyConfigured: boolean;
  upstream?: {
    status?: string;
    service?: string;
    version?: string;
    database?: string;
  };
  error?: string;
}

export const CENTRAL_SYSTEM_CODES = ['PLATFORM', 'UYOL', 'ERP'] as const;

export const OTP_REQUIRED_ROLE_CODES = [
  'ERP_ADMIN',
  'UYOL_ADMIN',
  'ERP_BUSINESS_ADMIN',
  'ERP_USER',
] as const;

export const CENTRAL_CREATOR_TYPES: { value: CentralCreatorType; label: string }[] = [
  { value: 'ADMIN', label: 'Admin tərəfindən' },
  { value: 'SERVICE', label: 'Servis tərəfindən' },
  { value: 'SELF', label: 'Özü qeydiyyatdan keçib' },
  { value: 'SYSTEM', label: 'Sistem (seed)' },
];

export const CENTRAL_SERVICE_SCOPES = [
  'verify',
  'accounts:read',
  'accounts:write',
  'roles:read',
  'roles:write',
  'service_clients:manage',
  'webhooks:manage',
  'audit:read',
  '*',
] as const;

export const CENTRAL_WEBHOOK_EVENTS = [
  '*',
  'account.created',
  'account.updated',
  'account.suspended',
  'account.deleted',
  'account.restored',
  'account.roles_updated',
  'account.sessions_revoked',
  'account.password_reset',
  'role.created',
  'role.updated',
  'role.deleted',
] as const;
