export interface ErpPermissionCategory {
  id: string;
  label: string;
}

export interface ErpAtomicPermission {
  key: string;
  category: string;
  service: string;
  label: string;
  description: string;
}

export interface ErpPermissionsCatalogResponse {
  total: number;
  categories: ErpPermissionCategory[];
  permissions: ErpAtomicPermission[];
}

export interface ErpGlobalRole {
  id: string;
  code: string;
  name: string;
  description: string;
  scope: 'global';
  is_global: boolean;
  is_system: boolean;
  is_admin_role: boolean;
  locked: boolean;
  deletable: boolean;
  assigned_users_count: number;
  permission_count: number;
  permissions_json: string[];
  allowed_services: string[];
  can_export_data?: boolean;
  can_manage_schema?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface ErpGlobalRolesListResponse {
  scope: 'global';
  total: number;
  roles: ErpGlobalRole[];
  permission_categories?: ErpPermissionCategory[];
  permissions_catalog?: ErpAtomicPermission[];
}

export interface CreateErpGlobalRolePayload {
  code: string;
  name: string;
  description: string;
  permissions_json: string[];
  can_export_data?: boolean;
  can_manage_schema?: boolean;
}

export interface UpdateErpGlobalRolePayload {
  name?: string;
  description?: string;
  permissions_json?: string[];
  can_export_data?: boolean;
  can_manage_schema?: boolean;
}

export interface GlobalRoleInUseConflict {
  code: 'GLOBAL_ROLE_IN_USE';
  assigned_users_count: number;
  message: string;
}

/**
 * Sensitive permission keys highlighted with a visual warning badge in the matrix
 * (purely visual highlighting — the actual permission list is NEVER hardcoded and
 * is always loaded dynamically from GET /api/v1/admin/global-roles/permissions-catalog).
 */
export function isSensitivePermissionKey(key: string): boolean {
  const k = (key || '').toLowerCase();
  if (
    k === 'admin.balance.view' ||
    k === 'admin.balance.topup' ||
    k === 'hr.payroll.transfer'
  ) {
    return true;
  }
  return (
    k.includes('balance') ||
    k.includes('payroll.transfer') ||
    k.includes('payroll.approve') ||
    k.includes('cash.transfer') ||
    k.includes('roles.delete') ||
    k.includes('roles.manage') ||
    k.includes('users.delete') ||
    k.includes('schema.manage') ||
    k.includes('billing')
  );
}
