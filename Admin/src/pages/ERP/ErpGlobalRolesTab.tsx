import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Globe,
  Info,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Skeleton from '../../components/ui/Skeleton';
import { useToast } from '../../components/ui/Toast';
import {
  ERP_ADMIN_API_URL,
  erpGlobalRolesApi,
  extractGlobalRolesError,
  type GlobalRolesErrorInfo,
} from '../../api/erpGlobalRoles.api';
import type {
  ErpAtomicPermission,
  ErpGlobalRole,
  ErpPermissionCategory,
  GlobalRoleInUseConflict,
} from '../../types/erpGlobalRoles';
import AtomicPermissionMatrix from './AtomicPermissionMatrix';

interface ErpGlobalRolesTabProps {
  onOpenConnectAccounts?: () => void;
}

function slugifyRoleCode(input: string): string {
  const azMap: Record<string, string> = {
    ə: 'e',
    Ə: 'e',
    ğ: 'g',
    Ğ: 'g',
    ı: 'i',
    İ: 'i',
    ö: 'o',
    Ö: 'o',
    ş: 's',
    Ş: 's',
    ü: 'u',
    Ü: 'u',
    ç: 'c',
    Ç: 'c',
  };
  return input
    .split('')
    .map((ch) => azMap[ch] || ch)
    .join('')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_')
    .slice(0, 48);
}

function areArraysEqualAsSets(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  if (setA.size !== b.length) return false;
  return b.every((item) => setA.has(item));
}

export const ErpGlobalRolesTab: React.FC<ErpGlobalRolesTabProps> = ({
  onOpenConnectAccounts,
}) => {
  const { toast } = useToast();

  // Remote catalog & roles state (NEVER hardcoded)
  const [loading, setLoading] = useState(true);
  const [errorInfo, setErrorInfo] = useState<GlobalRolesErrorInfo | null>(null);
  const [categories, setCategories] = useState<ErpPermissionCategory[]>([]);
  const [permissions, setPermissions] = useState<ErpAtomicPermission[]>([]);
  const [catalogTotal, setCatalogTotal] = useState<number>(0);
  const [roles, setRoles] = useState<ErpGlobalRole[]>([]);

  // Master list filter & selection
  const [roleSearch, setRoleSearch] = useState('');
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);

  // Selected role editable draft
  const [draftName, setDraftName] = useState('');
  const [draftDescription, setDraftDescription] = useState('');
  const [draftPermissions, setDraftPermissions] = useState<string[]>([]);
  const [draftCanExport, setDraftCanExport] = useState<boolean>(false);
  const [draftCanManageSchema, setDraftCanManageSchema] = useState<boolean>(false);
  const [savingRole, setSavingRole] = useState(false);

  // Create / Clone Modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createCode, setCreateCode] = useState('');
  const [createCodeTouched, setCreateCodeTouched] = useState(false);
  const [createDescription, setCreateDescription] = useState('');
  const [createPermissions, setCreatePermissions] = useState<string[]>(['email.inbox.use']);
  const [createCanExport, setCreateCanExport] = useState(true);
  const [createCanManageSchema, setCreateCanManageSchema] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [cloneSourceName, setCloneSourceName] = useState<string | null>(null);

  // Delete & 409 Conflict Modal state
  const [deleteTarget, setDeleteTarget] = useState<ErpGlobalRole | null>(null);
  const [deleteConflict, setDeleteConflict] = useState<GlobalRoleInUseConflict | null>(null);
  const [deleting, setDeleting] = useState(false);

  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedRoleId) || null,
    [roles, selectedRoleId],
  );

  // Sync draft whenever selectedRole changes
  useEffect(() => {
    if (!selectedRole) {
      setDraftName('');
      setDraftDescription('');
      setDraftPermissions([]);
      setDraftCanExport(false);
      setDraftCanManageSchema(false);
      return;
    }
    setDraftName(selectedRole.name || '');
    setDraftDescription(selectedRole.description || '');
    setDraftPermissions([...(selectedRole.permissions_json || [])]);
    setDraftCanExport(Boolean(selectedRole.can_export_data));
    setDraftCanManageSchema(Boolean(selectedRole.can_manage_schema));
  }, [selectedRole]);

  const loadData = useCallback(
    async (preferRoleId?: string) => {
      setLoading(true);
      setErrorInfo(null);
      try {
        const [catalogRes, rolesRes] = await Promise.allSettled([
          erpGlobalRolesApi.getPermissionsCatalog(),
          erpGlobalRolesApi.listGlobalRoles(true),
        ]);

        if (rolesRes.status === 'rejected') {
          const parsed = extractGlobalRolesError(rolesRes.reason);
          setErrorInfo(parsed);
          // Even if roles failed, populate catalog if it succeeded
          if (catalogRes.status === 'fulfilled') {
            setCategories(catalogRes.value.categories || []);
            setPermissions(catalogRes.value.permissions || []);
            setCatalogTotal(
              catalogRes.value.total ?? catalogRes.value.permissions?.length ?? 0,
            );
          }
          return;
        }

        const rolesPayload = rolesRes.value;
        const nextRoles = rolesPayload.roles || [];
        setRoles(nextRoles);

        // Dynamically merge categories & permissions from BOTH GET /api/v1/admin/global-roles
        // and GET /api/v1/admin/global-roles/permissions-catalog so every new permission is always visible
        const catMap = new Map<string, ErpPermissionCategory>();
        const permMap = new Map<string, ErpAtomicPermission>();

        const addCatalogChunk = (
          cats?: ErpPermissionCategory[],
          perms?: ErpAtomicPermission[],
        ) => {
          for (const c of cats || []) {
            if (c?.id && !catMap.has(c.id)) catMap.set(c.id, c);
          }
          for (const p of perms || []) {
            if (p?.key) permMap.set(p.key, p);
          }
        };

        if (catalogRes.status === 'fulfilled') {
          addCatalogChunk(catalogRes.value.categories, catalogRes.value.permissions);
        }
        addCatalogChunk(rolesPayload.permission_categories, rolesPayload.permissions_catalog);

        const mergedCats = Array.from(catMap.values());
        const mergedPerms = Array.from(permMap.values());
        setCategories(mergedCats);
        setPermissions(mergedPerms);
        setCatalogTotal(
          Math.max(
            mergedPerms.length,
            catalogRes.status === 'fulfilled' ? Number(catalogRes.value.total || 0) : 0,
          ),
        );

        setSelectedRoleId((prev) => {
          if (preferRoleId && nextRoles.some((r) => r.id === preferRoleId)) {
            return preferRoleId;
          }
          if (prev && nextRoles.some((r) => r.id === prev)) {
            return prev;
          }
          // Prefer first editable role or first role
          const firstEditable = nextRoles.find((r) => !r.locked);
          return firstEditable?.id || nextRoles[0]?.id || null;
        });
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // KPI metrics
  const kpis = useMemo(() => {
    const totalRoles = roles.length;
    const totalPermissions = catalogTotal || permissions.length;
    const adminRolesCount = roles.filter((r) => r.is_admin_role).length;
    const lockedCount = roles.filter((r) => r.locked).length;
    return { totalRoles, totalPermissions, adminRolesCount, lockedCount };
  }, [roles, catalogTotal, permissions.length]);

  const filteredRoles = useMemo(() => {
    const q = roleSearch.trim().toLowerCase();
    if (!q) return roles;
    return roles.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.code.toLowerCase().includes(q) ||
        (r.description || '').toLowerCase().includes(q),
    );
  }, [roles, roleSearch]);

  const isDirty = useMemo(() => {
    if (!selectedRole || selectedRole.locked) return false;
    if (draftName.trim() !== (selectedRole.name || '').trim()) return true;
    if (draftDescription.trim() !== (selectedRole.description || '').trim()) return true;
    if (!areArraysEqualAsSets(draftPermissions, selectedRole.permissions_json || [])) return true;
    if (
      typeof selectedRole.can_export_data === 'boolean' &&
      draftCanExport !== selectedRole.can_export_data
    ) {
      return true;
    }
    if (
      typeof selectedRole.can_manage_schema === 'boolean' &&
      draftCanManageSchema !== selectedRole.can_manage_schema
    ) {
      return true;
    }
    return false;
  }, [
    selectedRole,
    draftName,
    draftDescription,
    draftPermissions,
    draftCanExport,
    draftCanManageSchema,
  ]);

  const handleSaveSelectedRole = async () => {
    if (!selectedRole || selectedRole.locked) return;
    if (!draftName.trim()) {
      toast('error', 'Rol adı boş ola bilməz.');
      return;
    }

    setSavingRole(true);
    try {
      const updated = await erpGlobalRolesApi.updateGlobalRole(selectedRole.id, {
        name: draftName.trim(),
        description: draftDescription.trim(),
        permissions_json: draftPermissions,
        ...(typeof selectedRole.can_export_data === 'boolean'
          ? { can_export_data: draftCanExport }
          : {}),
        ...(typeof selectedRole.can_manage_schema === 'boolean'
          ? { can_manage_schema: draftCanManageSchema }
          : {}),
      });

      setRoles((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setDraftName(updated.name || '');
      setDraftDescription(updated.description || '');
      setDraftPermissions([...(updated.permissions_json || [])]);
      toast(
        'success',
        `«${updated.name}» qlobal rolu yeniləndi və bütün ERP şirkətlərində aktiv edildi.`,
      );
    } catch (err) {
      const parsed = extractGlobalRolesError(err, 'Qlobal rol yenilənərkən xəta baş verdi.');
      toast('error', parsed.message);
    } finally {
      setSavingRole(false);
    }
  };

  const openCreateModal = (sourceRole?: ErpGlobalRole) => {
    setCreateError(null);
    if (sourceRole) {
      const nextName = `${sourceRole.name} (Kopya)`;
      const nextCode = slugifyRoleCode(`${sourceRole.code}_copy`);
      setCloneSourceName(sourceRole.name);
      setCreateName(nextName);
      setCreateCode(nextCode);
      setCreateCodeTouched(false);
      setCreateDescription(sourceRole.description || '');
      const basePerms = new Set(sourceRole.permissions_json || []);
      basePerms.add('email.inbox.use');
      setCreatePermissions(Array.from(basePerms));
      setCreateCanExport(sourceRole.can_export_data ?? true);
      setCreateCanManageSchema(sourceRole.can_manage_schema ?? false);
    } else {
      setCloneSourceName(null);
      setCreateName('');
      setCreateCode('');
      setCreateCodeTouched(false);
      setCreateDescription('');
      setCreatePermissions(['email.inbox.use']);
      setCreateCanExport(true);
      setCreateCanManageSchema(false);
    }
    setCreateOpen(true);
  };

  const handleCreateNameChange = (val: string) => {
    setCreateName(val);
    if (!createCodeTouched) {
      setCreateCode(slugifyRoleCode(val));
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    const name = createName.trim();
    const code = createCode.trim().toLowerCase();

    if (name.length < 2) {
      setCreateError('Rol adı ən azı 2 simvoldan ibarət olmalıdır.');
      return;
    }
    if (!/^[a-z0-9][a-z0-9_]{1,47}$/.test(code)) {
      setCreateError(
        'Rol kodu yalnız kiçik latın hərfləri (a-z), rəqəmlər (0-9) və alt xətdən (_) ibarət olmalı, 2-48 simvol uzunluğunda olmalıdır.',
      );
      return;
    }

    setCreating(true);
    try {
      const created = await erpGlobalRolesApi.createGlobalRole({
        code,
        name,
        description: createDescription.trim(),
        permissions_json: createPermissions,
        can_export_data: createCanExport,
        can_manage_schema: createCanManageSchema,
      });

      setCreateOpen(false);
      toast(
        'success',
        `«${created.name}» qlobal rolu yaradıldı və bütün ERP şirkətlərində dərhal istifadəyə hazırdır.`,
      );
      await loadData(created.id);
    } catch (err) {
      const parsed = extractGlobalRolesError(err, 'Yeni qlobal rol yaradıla bilmədi.');
      setCreateError(parsed.message);
      toast('error', parsed.message);
    } finally {
      setCreating(false);
    }
  };

  const openDeleteModal = (role: ErpGlobalRole) => {
    if (role.locked || !role.deletable) return;
    setDeleteTarget(role);
    setDeleteConflict(null);
  };

  const handleConfirmDelete = async (force = false) => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await erpGlobalRolesApi.deleteGlobalRole(deleteTarget.id, force);
      const deletedName = deleteTarget.name;
      setDeleteTarget(null);
      setDeleteConflict(null);
      toast('success', `«${deletedName}» qlobal rolu silindi.`);
      await loadData();
    } catch (err) {
      const parsed = extractGlobalRolesError(err, 'Qlobal rol silinərkən xəta baş verdi.');
      if (parsed.conflict && parsed.conflict.code === 'GLOBAL_ROLE_IN_USE' && !force) {
        setDeleteConflict(parsed.conflict);
      } else {
        toast('error', parsed.message);
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Global Scope Info Banner */}
      <Card className="p-4 border-l-4 border-l-[#DDF32C] bg-[#FCFCFC] dark:bg-[#222222]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 rounded-[10px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center shrink-0 mt-0.5">
              <Globe className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-[#1E1E1E] dark:text-[#F2F2F2]">
                  ERP Qlobal Rollar və Atomar İcazələr Studiyası
                </h3>
                <Badge variant="brand">Yalnız Qlobal Scope</Badge>
              </div>
              <p className="text-xs sm:text-sm text-[#3A3A3A] dark:text-[#CCCCCC] leading-relaxed">
                Burada yaradılan və yenilənən rollar <strong>qlobal</strong> olaraq bütün ERP
                şirkətlərində görünür. Şirkətlərin öz daxilində yaratdığı fərdi rollar burada
                görünmür və onlara müdaxilə edilmir.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadData()}
              isLoading={loading}
            >
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
              Kataloqu Yenilə
            </Button>
            <Button variant="primary" size="sm" onClick={() => openCreateModal()}>
              <Plus className="h-4 w-4 mr-1.5" />
              Yeni Qlobal Rol
            </Button>
          </div>
        </div>
      </Card>

      {/* Non-crashing Error Banner */}
      {errorInfo && (
        <Card className="p-4 border border-red-300 dark:border-red-500/40 bg-red-50/70 dark:bg-red-950/25">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="h-5 w-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-red-800 dark:text-red-300">
                  ERP Qlobal Rollar API bağlantısı uğursuz oldu
                  {errorInfo.status ? ` (HTTP ${errorInfo.status})` : ''}
                </p>
                <p className="text-xs text-red-700 dark:text-red-300/90">{errorInfo.message}</p>
                <p className="text-[11px] font-mono text-red-600/80 dark:text-red-400/80">
                  Endpoint: {ERP_ADMIN_API_URL}/api/v1/admin/global-roles
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {errorInfo.isAuthError && onOpenConnectAccounts && (
                <Button size="sm" variant="primary" onClick={onOpenConnectAccounts}>
                  accounts.uyol.app-a Qoşul
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={() => void loadData()}>
                <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                Yenidən yoxla
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* 3 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[#666666] dark:text-[#A3A3A3]">
              Ümumi Qlobal Rol sayı
            </p>
            {loading ? (
              <Skeleton className="h-8 w-16 mt-1.5" />
            ) : (
              <p className="text-2xl font-bold text-[#1E1E1E] dark:text-[#F2F2F2] mt-1">
                {kpis.totalRoles.toLocaleString('az-AZ')}
              </p>
            )}
            <p className="text-[11px] text-[#8C8C8C] mt-0.5">
              {kpis.lockedCount} kilidli sistem şablonu · bütün şirkətlər üçün
            </p>
          </div>
          <div className="h-11 w-11 rounded-[12px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center shrink-0">
            <ShieldCheck className="h-5 w-5" />
          </div>
        </Card>

        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[#666666] dark:text-[#A3A3A3]">
              Ümumi Atomar İcazə sayı
            </p>
            {loading ? (
              <Skeleton className="h-8 w-16 mt-1.5" />
            ) : (
              <p className="text-2xl font-bold text-[#1E1E1E] dark:text-[#F2F2F2] mt-1">
                {kpis.totalPermissions.toLocaleString('az-AZ')}
              </p>
            )}
            <p className="text-[11px] text-[#8C8C8C] mt-0.5">
              {categories.length} biznes kateqoriyası (dinamik API kataloqu)
            </p>
          </div>
          <div className="h-11 w-11 rounded-[12px] bg-[#DDF32C] text-[#1E1E1E] flex items-center justify-center shrink-0">
            <KeyRound className="h-5 w-5" />
          </div>
        </Card>

        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[#666666] dark:text-[#A3A3A3]">
              Çoxlu Admin icazəli rollar
            </p>
            {loading ? (
              <Skeleton className="h-8 w-16 mt-1.5" />
            ) : (
              <p className="text-2xl font-bold text-[#1E1E1E] dark:text-[#F2F2F2] mt-1">
                {kpis.adminRolesCount.toLocaleString('az-AZ')}
              </p>
            )}
            <p className="text-[11px] text-[#8C8C8C] mt-0.5">
              İnzibati yetkili qlobal şablonlar (<code className="font-mono">is_admin_role</code>)
            </p>
          </div>
          <div className="h-11 w-11 rounded-[12px] bg-[#F2F2F7] dark:bg-[#2E2E2E] text-[#1E1E1E] dark:text-[#DDF32C] flex items-center justify-center shrink-0">
            <Sparkles className="h-5 w-5" />
          </div>
        </Card>
      </div>

      {/* 2-Column Master-Detail Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT PANEL: Global Roles List */}
        <Card className="lg:col-span-4 p-4 space-y-3 lg:sticky lg:top-20">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-[#1E1E1E] dark:text-[#F2F2F2]">
                Qlobal Rollar ({filteredRoles.length})
              </h4>
              <p className="text-[11px] text-[#666666] dark:text-[#8C8C8C]">
                Redaktə üçün rol seçin
              </p>
            </div>
            <Button size="sm" variant="primary" onClick={() => openCreateModal()}>
              <Plus className="h-3.5 w-3.5 mr-1" />
              Yeni
            </Button>
          </div>

          <div className="relative">
            <Search className="h-3.5 w-3.5 text-[#8C8C8C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={roleSearch}
              onChange={(e) => setRoleSearch(e.target.value)}
              placeholder="Rol adı və ya kodu ilə axtar..."
              className="w-full pl-8 pr-7 py-2 text-xs rounded-[10px] bg-[#F7F7FA] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#3A3A3A] text-[#1E1E1E] dark:text-[#F2F2F2] placeholder:text-[#8C8C8C] focus:outline-none focus:ring-2 focus:ring-[#DDF32C]"
            />
            {roleSearch && (
              <button
                type="button"
                onClick={() => setRoleSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8C8C8C] hover:text-[#1E1E1E] dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {loading ? (
            <div className="space-y-2.5">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-20 w-full rounded-[12px]" />
              ))}
            </div>
          ) : filteredRoles.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#666666] dark:text-[#8C8C8C] border border-dashed border-[#E6E6E6] dark:border-[#333333] rounded-[12px]">
              {roles.length === 0
                ? 'Hələ qlobal rol yoxdur.'
                : 'Axtarışa uyğun qlobal rol tapılmadı.'}
            </div>
          ) : (
            <div className="space-y-2 max-h-[68vh] overflow-y-auto pr-1 support-scroller">
              {filteredRoles.map((role) => {
                const isSelected = role.id === selectedRoleId;
                const permCount = role.permission_count ?? role.permissions_json?.length ?? 0;

                return (
                  <button
                    key={role.id}
                    type="button"
                    onClick={() => setSelectedRoleId(role.id)}
                    className={`w-full text-left p-3 rounded-[12px] border transition-all ${
                      isSelected
                        ? 'bg-[#1E1E1E] text-white border-[#1E1E1E] ring-2 ring-[#DDF32C]/70'
                        : 'bg-[#FCFCFC] dark:bg-[#262626] text-[#1E1E1E] dark:text-[#F2F2F2] border-[#E6E6E6] dark:border-[#333333] hover:border-[#BDBDBD] dark:hover:border-[#4A4A4A]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          {role.locked && (
                            <Lock
                              className={`h-3.5 w-3.5 shrink-0 ${
                                isSelected ? 'text-[#DDF32C]' : 'text-[#8C8C8C]'
                              }`}
                            />
                          )}
                          <span className="text-xs sm:text-sm font-semibold truncate">
                            {role.name}
                          </span>
                        </div>
                        <code
                          className={`text-[11px] font-mono block mt-0.5 truncate ${
                            isSelected ? 'text-[#DDF32C]/90' : 'text-[#666666] dark:text-[#A3A3A3]'
                          }`}
                        >
                          {role.code}
                        </code>
                      </div>

                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                          isSelected
                            ? 'bg-[#DDF32C] text-[#1E1E1E]'
                            : 'bg-[#F2F2F7] dark:bg-[#333333] text-[#333333] dark:text-[#E6E6E6]'
                        }`}
                      >
                        {permCount} icazə
                      </span>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1">
                        {role.is_admin_role && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              isSelected
                                ? 'bg-amber-400/20 text-amber-300'
                                : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                            }`}
                          >
                            Çoxlu Admin
                          </span>
                        )}
                        {role.locked && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                              isSelected
                                ? 'bg-white/15 text-[#CCCCCC]'
                                : 'bg-[#E6E6E6] dark:bg-[#333333] text-[#525252] dark:text-[#CCCCCC]'
                            }`}
                          >
                            Kilidli
                          </span>
                        )}
                        {role.is_system && !role.locked && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                              isSelected
                                ? 'bg-white/10 text-[#CCCCCC]'
                                : 'bg-[#F2F2F7] dark:bg-[#333333] text-[#666666] dark:text-[#A3A3A3]'
                            }`}
                          >
                            Sistem
                          </span>
                        )}
                      </div>

                      <span
                        className={`inline-flex items-center gap-1 text-[11px] ${
                          isSelected ? 'text-[#CCCCCC]' : 'text-[#666666] dark:text-[#A3A3A3]'
                        }`}
                        title="Bu qlobal rolun təyin edildiyi ümumi istifadəçi sayı"
                      >
                        <Users className="h-3 w-3" />
                        {(role.assigned_users_count ?? 0).toLocaleString('az-AZ')} istifadəçi
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        {/* RIGHT PANEL: Selected Global Role Editor */}
        <Card className="lg:col-span-8 p-5 space-y-5">
          {loading ? (
            <div className="space-y-4">
              <Skeleton className="h-10 w-1/2" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-64 w-full" />
            </div>
          ) : !selectedRole ? (
            <div className="py-16 text-center space-y-3">
              <ShieldCheck className="h-10 w-10 text-[#8C8C8C] mx-auto" />
              <p className="text-sm font-semibold text-[#1E1E1E] dark:text-[#F2F2F2]">
                Qlobal rol seçilməyib
              </p>
              <p className="text-xs text-[#666666] dark:text-[#A3A3A3]">
                Sol siyahıdan bir qlobal rol seçin və ya yeni qlobal rol yaradın.
              </p>
              <Button variant="primary" size="sm" onClick={() => openCreateModal()}>
                <Plus className="h-4 w-4 mr-1.5" />
                Yeni Qlobal Rol
              </Button>
            </div>
          ) : (
            <>
              {/* Role Header + Action Buttons */}
              <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4 pb-4 border-b border-[#E6E6E6] dark:border-[#333333]">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-bold text-[#1E1E1E] dark:text-[#F2F2F2] truncate">
                      {selectedRole.name}
                    </h3>
                    <code className="px-2 py-0.5 rounded-[7px] bg-[#F2F2F7] dark:bg-[#2E2E2E] text-xs font-mono text-[#333333] dark:text-[#DDF32C]">
                      {selectedRole.code}
                    </code>
                    {selectedRole.is_admin_role && (
                      <Badge variant="warning">Çoxlu Admin</Badge>
                    )}
                    {selectedRole.locked && (
                      <Badge variant="slate" className="gap-1">
                        <Lock className="h-3 w-3" />
                        Kilidli (Yalnız Baxış)
                      </Badge>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-[#666666] dark:text-[#A3A3A3]">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" />
                      <strong>
                        {(selectedRole.assigned_users_count ?? 0).toLocaleString('az-AZ')}
                      </strong>{' '}
                      istifadəçi təyin olunub
                    </span>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1">
                      <KeyRound className="h-3.5 w-3.5" />
                      <strong>{draftPermissions.length}</strong> / {kpis.totalPermissions} atomar
                      icazə
                    </span>
                    {isDirty && (
                      <>
                        <span>•</span>
                        <span className="text-amber-700 dark:text-amber-300 font-semibold">
                          Yadda saxlanmamış dəyişikliklər var
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openCreateModal(selectedRole)}
                  >
                    <Copy className="h-3.5 w-3.5 mr-1.5" />
                    Kopyala (Yeni Qlobal Rol)
                  </Button>

                  {!selectedRole.locked && (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => void handleSaveSelectedRole()}
                      isLoading={savingRole}
                      disabled={!isDirty && !savingRole}
                    >
                      <Save className="h-3.5 w-3.5 mr-1.5" />
                      İcazələri Yadda Saxla
                    </Button>
                  )}

                  {selectedRole.deletable && !selectedRole.locked && (
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => openDeleteModal(selectedRole)}
                    >
                      <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                      Sil
                    </Button>
                  )}
                </div>
              </div>

              {/* Locked Notice */}
              {selectedRole.locked && (
                <div className="flex items-start gap-2.5 p-3.5 rounded-[10px] bg-[#F2F2F7] dark:bg-[#2A2A2A] border border-[#E6E6E6] dark:border-[#3A3A3A] text-xs text-[#3A3A3A] dark:text-[#CCCCCC]">
                  <Lock className="h-4 w-4 text-[#1E1E1E] dark:text-[#DDF32C] shrink-0 mt-0.5" />
                  <div>
                    <strong>Bu sistem şablonu kilidlidir (yalnız baxış).</strong>{' '}
                    <code className="font-mono">{selectedRole.code}</code> rolu redaktə edilə və
                    ya silinə bilməz. Eyni icazələr əsasında yeni qlobal rol yaratmaq üçün
                    yuxarıdakı <strong>«Kopyala (Yeni Qlobal Rol)»</strong> düyməsindən istifadə
                    edin.
                  </div>
                </div>
              )}

              {/* Non-deletable but editable hint (e.g. company_admin, dispatcher) */}
              {!selectedRole.locked && !selectedRole.deletable && (
                <div className="flex items-start gap-2 p-3 rounded-[10px] bg-amber-500/8 border border-amber-400/40 text-xs text-amber-900 dark:text-amber-200">
                  <Info className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-300" />
                  <span>
                    <code className="font-mono">{selectedRole.code}</code> əsas sistem qlobal
                    roludur — silinə bilməz, lakin adını, təsvirini və atomar icazələrini redaktə
                    edib yadda saxlaya bilərsiniz.
                  </span>
                </div>
              )}

              {/* Name & Description Form */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#333333] dark:text-[#E6E6E6] mb-1.5">
                    Rol adı
                  </label>
                  <input
                    type="text"
                    value={draftName}
                    disabled={selectedRole.locked}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder="Məs: Baş Mühasib / Maliyyəçi"
                    className="w-full px-3.5 py-2 text-sm rounded-[10px] bg-[#FCFCFC] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#3A3A3A] text-[#1E1E1E] dark:text-[#F2F2F2] disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-[#DDF32C]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#333333] dark:text-[#E6E6E6] mb-1.5">
                    Qısa təsvir
                  </label>
                  <input
                    type="text"
                    value={draftDescription}
                    disabled={selectedRole.locked}
                    onChange={(e) => setDraftDescription(e.target.value)}
                    placeholder="Rolun məsuliyyət sahəsi..."
                    className="w-full px-3.5 py-2 text-sm rounded-[10px] bg-[#FCFCFC] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#3A3A3A] text-[#1E1E1E] dark:text-[#F2F2F2] disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-[#DDF32C]"
                  />
                </div>
              </div>

              {/* Computed Allowed Services + Extra Flags */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-[10px] bg-[#F7F7FA] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-[#666666] dark:text-[#A3A3A3] mr-1">
                    Aktiv ERP Servisləri:
                  </span>
                  {(selectedRole.allowed_services || []).length === 0 ? (
                    <span className="text-[11px] text-[#8C8C8C]">—</span>
                  ) : (
                    selectedRole.allowed_services.map((svc) => (
                      <span
                        key={svc}
                        className="px-2 py-0.5 rounded-md text-[11px] font-mono font-medium bg-[#1E1E1E] text-[#DDF32C]"
                      >
                        {svc}
                      </span>
                    ))
                  )}
                </div>

                {!selectedRole.locked &&
                  (typeof selectedRole.can_export_data === 'boolean' ||
                    typeof selectedRole.can_manage_schema === 'boolean') && (
                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      {typeof selectedRole.can_export_data === 'boolean' && (
                        <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#333333] dark:text-[#E6E6E6]">
                          <input
                            type="checkbox"
                            checked={draftCanExport}
                            onChange={(e) => setDraftCanExport(e.target.checked)}
                            className="h-3.5 w-3.5 rounded accent-[#1E1E1E] dark:accent-[#DDF32C]"
                          />
                          Məlumat ixracı
                        </label>
                      )}
                      {typeof selectedRole.can_manage_schema === 'boolean' && (
                        <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#333333] dark:text-[#E6E6E6]">
                          <input
                            type="checkbox"
                            checked={draftCanManageSchema}
                            onChange={(e) => setDraftCanManageSchema(e.target.checked)}
                            className="h-3.5 w-3.5 rounded accent-[#1E1E1E] dark:accent-[#DDF32C]"
                          />
                          Sxem idarəetməsi
                        </label>
                      )}
                    </div>
                  )}
              </div>

              {/* Searchable Atomic Permission Matrix */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold text-[#1E1E1E] dark:text-[#F2F2F2]">
                    Atomar İcazə Matrisi ({categories.length} kateqoriya · {kpis.totalPermissions}{' '}
                    icazə)
                  </h4>
                  {!selectedRole.locked && isDirty && (
                    <button
                      type="button"
                      onClick={() => {
                        setDraftName(selectedRole.name || '');
                        setDraftDescription(selectedRole.description || '');
                        setDraftPermissions([...(selectedRole.permissions_json || [])]);
                        setDraftCanExport(Boolean(selectedRole.can_export_data));
                        setDraftCanManageSchema(Boolean(selectedRole.can_manage_schema));
                      }}
                      className="text-xs font-medium text-[#666666] hover:text-[#1E1E1E] dark:text-[#A3A3A3] dark:hover:text-white underline"
                    >
                      Dəyişiklikləri ləğv et
                    </button>
                  )}
                </div>

                <AtomicPermissionMatrix
                  categories={categories}
                  permissions={permissions}
                  selectedKeys={draftPermissions}
                  onChange={setDraftPermissions}
                  readOnly={selectedRole.locked}
                />
              </div>

              {/* Sticky Bottom Save Bar when Dirty */}
              {!selectedRole.locked && isDirty && (
                <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-[12px] bg-[#1E1E1E] text-white shadow-lg border border-[#333333]">
                  <div className="flex items-center gap-2 text-xs">
                    <CheckCircle2 className="h-4 w-4 text-[#DDF32C] shrink-0" />
                    <span>
                      <strong>{selectedRole.name}</strong> üzrə{' '}
                      <strong>{draftPermissions.length}</strong> icazə seçilib — yadda saxlandıqda
                      bütün ERP şirkətlərində dərhal yenilənəcək.
                    </span>
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => void handleSaveSelectedRole()}
                    isLoading={savingRole}
                  >
                    <Save className="h-3.5 w-3.5 mr-1.5" />
                    İcazələri Yadda Saxla
                  </Button>
                </div>
              )}
            </>
          )}
        </Card>
      </div>

      {/* CREATE / CLONE GLOBAL ROLE MODAL */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1E1E1E]/65 backdrop-blur-xs"
          onClick={() => {
            if (!creating) setCreateOpen(false);
          }}
        >
          <div
            className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-[16px] bg-[#FCFCFC] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#333333] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-5 py-4 bg-[#1E1E1E] text-white border-b border-[#333333]">
              <div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-[#DDF32C]" />
                  <h3 className="text-base font-semibold">
                    {cloneSourceName
                      ? `Qlobal Rolu Kopyala — «${cloneSourceName}»`
                      : 'Yeni Qlobal ERP Rolu Yarat'}
                  </h3>
                </div>
                <p className="text-xs text-[#CCCCCC] mt-0.5">
                  Yaradılan rol dərhal bütün ERP şirkətlərində görünəcək və istifadəyə hazır
                  olacaq.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!creating) setCreateOpen(false);
                }}
                className="p-1.5 rounded-[8px] text-[#CCCCCC] hover:text-white hover:bg-white/10"
                aria-label="Bağla"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Form Body */}
            <form
              onSubmit={handleCreateSubmit}
              className="flex-1 overflow-y-auto p-5 space-y-4 support-scroller"
            >
              {createError && (
                <div className="p-3 rounded-[10px] bg-red-500/10 border border-red-400/50 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{createError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#333333] dark:text-[#E6E6E6] mb-1">
                    Rol adı <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={createName}
                    onChange={(e) => handleCreateNameChange(e.target.value)}
                    placeholder="Məs: Böyük Gömrük Brokeri"
                    className="w-full px-3.5 py-2 text-sm rounded-[10px] bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#3A3A3A] text-[#1E1E1E] dark:text-[#F2F2F2] focus:outline-none focus:ring-2 focus:ring-[#DDF32C]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-[#333333] dark:text-[#E6E6E6]">
                      Texniki kod (slug) <span className="text-red-500">*</span>
                    </label>
                    {createCodeTouched && createName.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          setCreateCodeTouched(false);
                          setCreateCode(slugifyRoleCode(createName));
                        }}
                        className="text-[11px] font-medium text-[#666666] hover:text-[#1E1E1E] dark:text-[#DDF32C] underline"
                      >
                        Addan avtomatik yarat
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    value={createCode}
                    onChange={(e) => {
                      setCreateCodeTouched(true);
                      setCreateCode(
                        e.target.value
                          .toLowerCase()
                          .replace(/[^a-z0-9_]/g, '_')
                          .slice(0, 48),
                      );
                    }}
                    placeholder="senior_customs_broker"
                    className="w-full px-3.5 py-2 text-sm font-mono rounded-[10px] bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#3A3A3A] text-[#1E1E1E] dark:text-[#F2F2F2] focus:outline-none focus:ring-2 focus:ring-[#DDF32C]"
                  />
                  <p className="text-[11px] text-[#8C8C8C] mt-1">
                    Yalnız kiçik hərf, rəqəm və alt xətt (<code className="font-mono">a-z</code>,{' '}
                    <code className="font-mono">0-9</code>, <code className="font-mono">_</code>)
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#333333] dark:text-[#E6E6E6] mb-1">
                  Qısa təsvir
                </label>
                <input
                  type="text"
                  value={createDescription}
                  onChange={(e) => setCreateDescription(e.target.value)}
                  placeholder="Gömrük bəyannamələri, müqavilələr və TIR Carnet idarəetməsi"
                  className="w-full px-3.5 py-2 text-sm rounded-[10px] bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#3A3A3A] text-[#1E1E1E] dark:text-[#F2F2F2] focus:outline-none focus:ring-2 focus:ring-[#DDF32C]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-5 px-3.5 py-2.5 rounded-[10px] bg-[#F7F7FA] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer text-[#1E1E1E] dark:text-[#F2F2F2]">
                  <input
                    type="checkbox"
                    checked={createCanExport}
                    onChange={(e) => setCreateCanExport(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#1E1E1E] dark:accent-[#DDF32C]"
                  />
                  Məlumat ixracına icazə (<code className="font-mono">can_export_data</code>)
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer text-[#1E1E1E] dark:text-[#F2F2F2]">
                  <input
                    type="checkbox"
                    checked={createCanManageSchema}
                    onChange={(e) => setCreateCanManageSchema(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#1E1E1E] dark:accent-[#DDF32C]"
                  />
                  Sxem idarəetməsi (<code className="font-mono">can_manage_schema</code>)
                </label>
              </div>

              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wide text-[#666666] dark:text-[#A3A3A3] mb-2">
                  Atomar İcazələri Seçin ({createPermissions.length} seçilib)
                </h4>
                <AtomicPermissionMatrix
                  categories={categories}
                  permissions={permissions}
                  selectedKeys={createPermissions}
                  onChange={setCreatePermissions}
                  compact
                />
              </div>

              {/* Modal Footer */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E6E6E6] dark:border-[#333333]">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCreateOpen(false)}
                  disabled={creating}
                >
                  Ləğv et
                </Button>
                <Button type="submit" variant="primary" isLoading={creating}>
                  <Plus className="h-4 w-4 mr-1.5" />
                  Qlobal Rolu Yarat
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE & 409 CONFLICT CONFIRMATION MODAL */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1E1E1E]/65 backdrop-blur-xs"
          onClick={() => {
            if (!deleting) {
              setDeleteTarget(null);
              setDeleteConflict(null);
            }
          }}
        >
          <div
            className="w-full max-w-md rounded-[16px] bg-[#FCFCFC] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#333333] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 space-y-4">
              <div className="flex items-start gap-3">
                <div
                  className={`h-10 w-10 rounded-[12px] flex items-center justify-center shrink-0 ${
                    deleteConflict
                      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                      : 'bg-red-500/12 text-red-600 dark:text-red-400'
                  }`}
                >
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-[#1E1E1E] dark:text-[#F2F2F2]">
                    {deleteConflict
                      ? 'Rol Aktiv İstifadəçilərə Təyin Olunub'
                      : 'Qlobal Rolu Silmək İstəyirsiniz?'}
                  </h3>
                  {deleteConflict ? (
                    <p className="text-xs sm:text-sm text-[#3A3A3A] dark:text-[#CCCCCC] leading-relaxed">
                      Bu qlobal rol hazırda{' '}
                      <strong>
                        {deleteConflict.assigned_users_count.toLocaleString('az-AZ')} istifadəçiyə
                      </strong>{' '}
                      təyin olunub. Silərsinizsə onlar default <strong>«Dispetçer»</strong> roluna
                      keçiriləcək. Davam edilsin?
                    </p>
                  ) : (
                    <p className="text-xs sm:text-sm text-[#3A3A3A] dark:text-[#CCCCCC] leading-relaxed">
                      <strong>«{deleteTarget.name}»</strong> (
                      <code className="font-mono">{deleteTarget.code}</code>) qlobal rolu bütün ERP
                      şirkətlərindən silinəcək.
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E6E6E6] dark:border-[#333333]">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={deleting}
                  onClick={() => {
                    setDeleteTarget(null);
                    setDeleteConflict(null);
                  }}
                >
                  Ləğv et
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  isLoading={deleting}
                  onClick={() => void handleConfirmDelete(Boolean(deleteConflict))}
                >
                  <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                  {deleteConflict ? 'Bəli, Dispetçerə Keçir və Sil' : 'Qlobal Rolu Sil'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ErpGlobalRolesTab;
