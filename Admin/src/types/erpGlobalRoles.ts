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

export interface PermissionSensitivityInfo {
  level: 'critical_delete' | 'sensitive';
  label: string;
  tooltip: string;
}

/**
 * Sensitive / critical permission keys highlighted with a visual warning badge in the matrix
 * (purely visual highlighting — the actual permission list is NEVER hardcoded and
 * is always loaded dynamically from GET /api/v1/admin/global-roles/permissions-catalog).
 */
export function getPermissionSensitivity(key: string): PermissionSensitivityInfo | null {
  const k = (key || '').toLowerCase();

  // Critical destructive / schema-deletion permissions
  if (k === 'tables.columns.delete') {
    return {
      level: 'critical_delete',
      label: 'Kritik / Silmə',
      tooltip: 'Cədvəl sütununu və həmin sütundakı DB datalarını silmə icazəsi',
    };
  }
  if (k === 'studio.modules.delete') {
    return {
      level: 'critical_delete',
      label: 'Kritik / Silmə',
      tooltip: 'Özəl ERP bölməsini və onun konfiqurasiyasını silmə icazəsi',
    };
  }
  if (k === 'tables.custom.delete') {
    return {
      level: 'critical_delete',
      label: 'Kritik / Silmə',
      tooltip: 'Yaradılmış özəl cədvəli və daxilindəki məlumatları silmə icazəsi',
    };
  }
  if (k === 'admin.companies.failover') {
    return {
      level: 'critical_delete',
      label: 'Kritik / Failover',
      tooltip: 'Təcili şirkət keçidi (Failover) — aktiv hüquqi şəxsi dəyişdirmə icazəsi',
    };
  }
  if (k === 'admin.recycle_bin.purge') {
    return {
      level: 'critical_delete',
      label: 'Kritik / Silmə',
      tooltip: 'Səbətdəki məlumatı vaxtından əvvəl birdəfəlik silmə icazəsi (geri qaytarıla bilməz)',
    };
  }
  if (k.includes('roles.delete') || k.includes('users.delete')) {
    return {
      level: 'critical_delete',
      label: 'Kritik / Silmə',
      tooltip: 'Kritik silmə əməliyyatı',
    };
  }

  // Sensitive financial / administrative permissions
  if (
    k === 'admin.balance.view' ||
    k === 'admin.balance.topup' ||
    k === 'hr.payroll.transfer' ||
    k === 'studio.modules.permissions' ||
    k === 'admin.companies.manage' ||
    k === 'admin.companies.user_scope' ||
    k === 'admin.recycle_bin.restore' ||
    k.includes('balance') ||
    k.includes('payroll.transfer') ||
    k.includes('payroll.approve') ||
    k.includes('cash.transfer') ||
    k.includes('roles.manage') ||
    k.includes('schema.manage') ||
    k.includes('billing')
  ) {
    return {
      level: 'sensitive',
      label: 'Həssas',
      tooltip:
        k === 'studio.modules.permissions'
          ? 'Özəl bölmənin rol icazələrini idarə etmə icazəsi'
          : k === 'admin.companies.manage'
            ? 'Hüquqi şəxs (MMC) yaratmaq və redaktə etmək icazəsi'
            : k === 'admin.companies.user_scope'
              ? 'İstifadəçilərin şirkət icazəsini (Scope) təyin etmək icazəsi'
              : k === 'admin.recycle_bin.restore'
                ? 'Səbətdən silinmiş ERP məlumatlarını bərpa etmə icazəsi'
                : 'Həssas maliyyə, balans və ya inzibati icazə',
    };
  }

  return null;
}

export function isSensitivePermissionKey(key: string): boolean {
  return getPermissionSensitivity(key) !== null;
}
