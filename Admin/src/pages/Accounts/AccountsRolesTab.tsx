import React, { useState } from 'react';
import { Edit3, Plus, Shield, Trash2, X } from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { accountsApi, extractAccountsError } from '../../api/accounts.api';
import { CENTRAL_SYSTEM_CODES, type CentralRoleDefinition } from '../../types/accounts';

interface AccountsRolesTabProps {
  roles: CentralRoleDefinition[];
  isSuperAdmin: boolean;
  onRefresh: () => Promise<void>;
}

export const AccountsRolesTab: React.FC<AccountsRolesTabProps> = ({
  roles,
  isSuperAdmin,
  onRefresh,
}) => {
  const { toast } = useToast();

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [defaultSystemCode, setDefaultSystemCode] = useState('UYOL');
  const [hierarchyLevel, setHierarchyLevel] = useState('30');
  const [creating, setCreating] = useState(false);

  // Edit role inline state
  const [editingRole, setEditingRole] = useState<CentralRoleDefinition | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editLevel, setEditLevel] = useState('20');
  const [editCount, setEditCount] = useState<number | null>(null);
  const [savingRole, setSavingRole] = useState(false);

  const openEditRole = async (r: CentralRoleDefinition) => {
    setEditingRole(r);
    setEditName(r.name);
    setEditDesc(r.description || '');
    setEditLevel(String(r.hierarchyLevel));
    setEditCount(null);
    try {
      const detail = await accountsApi.getRole(r.code);
      if (typeof detail.assignedAccountsCount === 'number') {
        setEditCount(detail.assignedAccountsCount);
      }
    } catch {
      // ignore if non-admin
    }
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRole) return;
    setSavingRole(true);
    try {
      await accountsApi.updateRole(editingRole.code, {
        name: editName.trim(),
        description: editDesc.trim(),
        hierarchyLevel:
          editingRole.code === 'SUPER_ADMIN'
            ? undefined
            : Math.min(99, Math.max(1, Number(editLevel) || editingRole.hierarchyLevel)),
      });
      toast('success', `Rol yeniləndi: ${editingRole.code}`);
      setEditingRole(null);
      await onRefresh();
    } catch (err) {
      toast('error', extractAccountsError(err));
    } finally {
      setSavingRole(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !name.trim()) {
      toast('error', 'Rol kodu və adı mütləqdir');
      return;
    }
    setCreating(true);
    try {
      await accountsApi.createRole({
        code: code.trim().toUpperCase(),
        name: name.trim(),
        description: description.trim(),
        defaultSystemCode,
        hierarchyLevel: Math.min(99, Math.max(1, Number(hierarchyLevel) || 20)),
      });
      toast('success', `Yeni rol yaradıldı: ${code.trim().toUpperCase()}`);
      setCode('');
      setName('');
      setDescription('');
      await onRefresh();
    } catch (err) {
      toast('error', extractAccountsError(err));
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (role: CentralRoleDefinition) => {
    try {
      await accountsApi.updateRole(role.code, { isActive: !role.isActive });
      toast('success', role.isActive ? 'Rol deaktiv edildi' : 'Rol aktivləşdirildi');
      await onRefresh();
    } catch (err) {
      toast('error', extractAccountsError(err));
    }
  };

  const handleDelete = async (role: CentralRoleDefinition) => {
    if (!window.confirm(`"${role.code}" xüsusi rolunu silmək istədiyinizə əminsiniz?`)) return;
    try {
      await accountsApi.deleteRole(role.code, true);
      toast('success', 'Rol silindi');
      await onRefresh();
    } catch (err) {
      toast('error', extractAccountsError(err));
    }
  };

  return (
    <div className="space-y-6">
      {isSuperAdmin && (
        <Card className="p-6 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
              <Shield className="h-4 w-4" />
              Yeni Dinamik Rol Yarat (accounts.uyol.app)
            </h3>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
              İstənilən U-Yol, ERP və ya Platforma alt-sistemi üçün xüsusi rol təyin edə bilərsiniz
            </p>
          </div>

          <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
            <Input
              label="Rol kodu *"
              placeholder="SUPPORT_AGENT"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
            />
            <Input
              label="Rol adı *"
              placeholder="Canlı Dəstək Operatoru"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <div>
              <label className="block text-xs font-medium text-[#3A3A3A] dark:text-[#CCCCCC] mb-1.5">
                Sistem
              </label>
              <select
                value={defaultSystemCode}
                onChange={(e) => setDefaultSystemCode(e.target.value)}
                className="w-full h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
              >
                {CENTRAL_SYSTEM_CODES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <Input
              label="Səviyyə (1–99)"
              type="number"
              min={1}
              max={99}
              value={hierarchyLevel}
              onChange={(e) => setHierarchyLevel(e.target.value)}
            />
            <Button type="submit" variant="primary" isLoading={creating}>
              <Plus className="h-4 w-4 mr-1" />
              Yarat
            </Button>
            <div className="md:col-span-5">
              <Input
                label="Təsvir"
                placeholder="Bu rolun səlahiyyət çərçivəsi..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          </form>
        </Card>
      )}

      {editingRole && (
        <Card className="p-5 border-2 border-[#DDF32C] space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-sm font-semibold text-[#333333] dark:text-[#F2F2F2]">
                Rolu Redaktə Et — {editingRole.code}
              </h4>
              {editCount !== null && (
                <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
                  Bu rola bağlı hesab sayı: <strong>{editCount}</strong>
                </p>
              )}
            </div>
            <button type="button" onClick={() => setEditingRole(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
          <form onSubmit={handleSaveRole} className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
            <Input label="Ad" value={editName} onChange={(e) => setEditName(e.target.value)} required />
            <Input label="Təsvir" value={editDesc} onChange={(e) => setEditDesc(e.target.value)} />
            {editingRole.code !== 'SUPER_ADMIN' && (
              <Input
                label="İyerarxiya səviyyəsi (1–99)"
                type="number"
                min={1}
                max={99}
                value={editLevel}
                onChange={(e) => setEditLevel(e.target.value)}
              />
            )}
            <div className="md:col-span-3 flex justify-end gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => setEditingRole(null)}>
                Ləğv et
              </Button>
              <Button type="submit" size="sm" variant="primary" isLoading={savingRole}>
                Yadda saxla
              </Button>
            </div>
          </form>
        </Card>
      )}

      <Card className="p-6 space-y-4">
        <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2]">
          Mövcud Sistem və Xüsusi Rollar ({roles.length})
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {roles.map((r) => (
            <div
              key={r.code}
              className="p-4 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#F2F2F7]/50 dark:bg-[#1E1E1E]/50 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-[#333333] dark:text-[#F2F2F2]">{r.name}</p>
                    <p className="text-xs font-mono text-[#737373]">{r.code}</p>
                  </div>
                  <Badge variant={r.code === 'SUPER_ADMIN' ? 'brand' : r.isSystem ? 'info' : 'slate'}>
                    Lv.{r.hierarchyLevel}
                  </Badge>
                </div>
                <p className="text-xs text-[#666666] dark:text-[#B5B5B5] leading-relaxed">
                  {r.description || '—'}
                </p>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[#E6E6E6] dark:border-[#333333]">
                <div className="flex items-center gap-1.5">
                  <Badge variant="slate">{r.defaultSystemCode}</Badge>
                  <Badge variant={r.isActive ? 'success' : 'danger'}>
                    {r.isActive ? 'Aktiv' : 'Deaktiv'}
                  </Badge>
                </div>
                {isSuperAdmin && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      title="Rolu redaktə et"
                      onClick={() => openEditRole(r)}
                      className="p-1 rounded text-[#333333] dark:text-[#CCCCCC] hover:bg-[#DDF32C] hover:text-[#1E1E1E]"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    {r.code !== 'SUPER_ADMIN' && (
                      <button
                        type="button"
                        onClick={() => handleToggleActive(r)}
                        className="text-xs font-medium text-[#333333] dark:text-[#DDF32C] hover:underline"
                      >
                        {r.isActive ? 'Deaktiv et' : 'Aktiv et'}
                      </button>
                    )}
                    {!r.isSystem && (
                      <button
                        type="button"
                        onClick={() => handleDelete(r)}
                        className="p-1 rounded text-red-600 hover:bg-red-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
};

export default AccountsRolesTab;
