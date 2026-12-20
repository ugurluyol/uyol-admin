import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  KeyRound,
  LogOut,
  Plus,
  Search,
  Shield,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { erpApi, extractErpError } from '../../api/erp.api';
import {
  ERP_SERVICES_CATALOG,
  type ErpAccount,
  type ErpRole,
} from '../../types/erp';

interface ErpUsersTabProps {
  accounts: ErpAccount[];
  roles: ErpRole[];
  onRefresh: () => Promise<void>;
}

const ALL_SERVICE_IDS = ERP_SERVICES_CATALOG.map((s) => s.id);

export const ErpUsersTab: React.FC<ErpUsersTabProps> = ({ accounts, roles, onRefresh }) => {
  const { toast } = useToast();
  const showToast = (msg: string, type: 'success' | 'error' | 'info' = 'info') => toast(type, msg);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'pending_password' | 'suspended'>('all');
  const [roleFilter, setRoleFilter] = useState<string>('all');

  // Create Employee panel
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [empName, setEmpName] = useState('');
  const [empEmail, setEmpEmail] = useState('');
  const [empPersonalEmail, setEmpPersonalEmail] = useState('');
  const [empPhone, setEmpPhone] = useState('');
  const [empDept, setEmpDept] = useState('Əməliyyat');
  const [empPosition, setEmpPosition] = useState('');
  const [empRoleCode, setEmpRoleCode] = useState('manager');
  const [empCustomServices, setEmpCustomServices] = useState<string[]>([...ALL_SERVICE_IDS]);
  const [creatingEmp, setCreatingEmp] = useState(false);
  const [lastInviteLink, setLastInviteLink] = useState<{ email: string; url: string } | null>(null);

  // Edit account services/role modal
  const [editingAccount, setEditingAccount] = useState<ErpAccount | null>(null);
  const [editRoleCode, setEditRoleCode] = useState('');
  const [editServices, setEditServices] = useState<string[]>([]);
  const [savingEdit, setSavingEdit] = useState(false);

  const assignableRoles = useMemo(
    () => roles.filter((r) => r.code !== 'super_admin' && r.code !== 'owner'),
    [roles],
  );

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((a) => {
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (roleFilter !== 'all' && a.role_code !== roleFilter) return false;
      if (!q) return true;
      return (
        a.full_name.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        (a.company_name || '').toLowerCase().includes(q) ||
        (a.role_name || a.role_code).toLowerCase().includes(q)
      );
    });
  }, [accounts, search, statusFilter, roleFilter]);

  const toggleService = (list: string[], setList: (v: string[]) => void, svcId: string) => {
    if (list.includes(svcId)) {
      setList(list.filter((s) => s !== svcId));
    } else {
      setList([...list, svcId]);
    }
  };

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empName.trim() || !empEmail.trim()) {
      showToast('Ad soyad və e-poçt mütləqdir', 'error');
      return;
    }
    setCreatingEmp(true);
    try {
      const res = await erpApi.createEmployee({
        full_name: empName.trim(),
        email: empEmail.trim().toLowerCase(),
        personal_email: empPersonalEmail.trim().toLowerCase() || empEmail.trim().toLowerCase(),
        phone: empPhone.trim(),
        department: empDept.trim() || 'Əməliyyat',
        position: empPosition.trim(),
        role_code: empRoleCode,
        custom_allowed_services: empCustomServices,
      });
      setLastInviteLink({ email: res.account.email, url: res.invite_url });
      setEmpName('');
      setEmpEmail('');
      setEmpPersonalEmail('');
      setEmpPhone('');
      setEmpPosition('');
      setShowCreateForm(false);
      showToast('ERP əməkdaş hesabı yaradıldı', 'success');
      await onRefresh();
    } catch (err) {
      showToast(extractErpError(err), 'error');
    } finally {
      setCreatingEmp(false);
    }
  };

  const openEdit = (acc: ErpAccount) => {
    setEditingAccount(acc);
    setEditRoleCode(acc.role_code);
    setEditServices(acc.custom_allowed_services?.length ? [...acc.custom_allowed_services] : [...acc.allowed_services]);
  };

  const handleSaveEdit = async () => {
    if (!editingAccount) return;
    setSavingEdit(true);
    try {
      await erpApi.updateAccount(editingAccount.id, {
        role_code: editRoleCode,
        custom_allowed_services: editServices,
      });
      showToast('Hesab icazələri yeniləndi', 'success');
      setEditingAccount(null);
      await onRefresh();
    } catch (err) {
      showToast(extractErpError(err), 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleSuspend = async (acc: ErpAccount) => {
    const nextStatus = acc.status === 'suspended' ? 'active' : 'suspended';
    try {
      await erpApi.updateAccount(acc.id, { status: nextStatus });
      showToast(nextStatus === 'suspended' ? 'Hesab dayandırıldı' : 'Hesab aktivləşdirildi', 'success');
      await onRefresh();
    } catch (err) {
      showToast(extractErpError(err), 'error');
    }
  };

  const handleResendLink = async (acc: ErpAccount) => {
    try {
      const res = await erpApi.resendInvite(acc.id, acc.status === 'pending_password' ? 'invite' : 'reset');
      setLastInviteLink({ email: acc.email, url: res.invite_url });
      showToast('Şifrə linki yaradıldı', 'success');
    } catch (err) {
      showToast(extractErpError(err), 'error');
    }
  };

  const handleRevokeSessions = async (acc: ErpAccount) => {
    try {
      const res = await erpApi.revokeUserSessions(acc.id);
      showToast(`${res.revoked} aktiv sessiya ləğv edildi`, 'success');
    } catch (err) {
      showToast(extractErpError(err), 'error');
    }
  };

  const handleDeleteAccount = async (acc: ErpAccount) => {
    if (!window.confirm(`${acc.full_name} (${acc.email}) hesabını silmək istədiyinizə əminsiniz?`)) return;
    try {
      await erpApi.deleteAccount(acc.id);
      showToast('Hesab silindi', 'success');
      await onRefresh();
    } catch (err) {
      showToast(extractErpError(err), 'error');
    }
  };

  const copyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      showToast('Link kopyalandı', 'success');
    } catch {
      showToast('Kopyalamaq mümkün olmadı', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Action & Search Bar */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="h-4 w-4 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Ad, e-poçt, şirkət və ya rol axtar..."
                className="w-full h-10 pl-9 pr-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm text-[#333333] dark:text-[#F2F2F2] focus:outline-none focus:ring-2 focus:ring-[#DDF32C]"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm text-[#333333] dark:text-[#F2F2F2]"
            >
              <option value="all">Bütün statuslar</option>
              <option value="active">Aktiv</option>
              <option value="pending_password">Şifrə gözləyir</option>
              <option value="suspended">Dayandırılıb</option>
            </select>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm text-[#333333] dark:text-[#F2F2F2]"
            >
              <option value="all">Bütün rollar</option>
              {roles.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          <Button variant="primary" size="sm" onClick={() => setShowCreateForm((v) => !v)}>
            <UserPlus className="h-4 w-4 mr-1.5" />
            {showCreateForm ? 'Formu Bağla' : 'Yeni Əməkdaş Hesabı'}
          </Button>
        </div>

        {/* Last invite link alert */}
        {lastInviteLink && (
          <div className="p-3.5 rounded-[10px] bg-[#1E1E1E] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#DDF32C]">
                Şifrə təyin linki ({lastInviteLink.email}):
              </p>
              <p className="text-xs text-[#E6E6E6] truncate font-mono mt-0.5">
                {lastInviteLink.url}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button size="sm" variant="primary" onClick={() => copyUrl(lastInviteLink.url)}>
                <Copy className="h-3.5 w-3.5 mr-1" />
                Kopyala
              </Button>
              <button
                type="button"
                onClick={() => setLastInviteLink(null)}
                className="p-1.5 rounded-[8px] text-[#CCCCCC] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Create Employee Form */}
        {showCreateForm && (
          <form
            onSubmit={handleCreateEmployee}
            className="pt-4 border-t border-[#E6E6E6] dark:border-[#333333] space-y-4"
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Input
                label="Ad Soyad *"
                value={empName}
                onChange={(e) => setEmpName(e.target.value)}
                placeholder="məs: Kamran Əliyev"
                required
              />
              <Input
                label="Korporativ E-poçt *"
                type="email"
                value={empEmail}
                onChange={(e) => setEmpEmail(e.target.value)}
                placeholder="kamran@uyol.app"
                required
              />
              <Input
                label="Şəxsi E-poçt"
                type="email"
                value={empPersonalEmail}
                onChange={(e) => setEmpPersonalEmail(e.target.value)}
                placeholder="şifrə bərpası üçün"
              />
              <Input
                label="Telefon"
                value={empPhone}
                onChange={(e) => setEmpPhone(e.target.value)}
                placeholder="+994..."
              />
              <Input
                label="Şöbə"
                value={empDept}
                onChange={(e) => setEmpDept(e.target.value)}
              />
              <div>
                <label className="block text-xs font-medium text-[#3A3A3A] dark:text-[#CCCCCC] mb-1.5">
                  ERP Rolu
                </label>
                <select
                  value={empRoleCode}
                  onChange={(e) => setEmpRoleCode(e.target.value)}
                  className="w-full h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm text-[#333333] dark:text-[#F2F2F2]"
                >
                  {assignableRoles.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Service checkboxes */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#333333] dark:text-[#F2F2F2]">
                  İcazəli ERP Servisləri ({empCustomServices.length} / 10)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEmpCustomServices([...ALL_SERVICE_IDS])}
                    className="text-xs font-medium text-[#333333] dark:text-[#DDF32C] underline"
                  >
                    Hamısını seç
                  </button>
                  <button
                    type="button"
                    onClick={() => setEmpCustomServices([])}
                    className="text-xs text-[#737373] underline"
                  >
                    Təmizlə
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                {ERP_SERVICES_CATALOG.map((svc) => {
                  const checked = empCustomServices.includes(svc.id);
                  return (
                    <button
                      key={svc.id}
                      type="button"
                      onClick={() => toggleService(empCustomServices, setEmpCustomServices, svc.id)}
                      className={`px-3 py-2 rounded-[10px] text-xs font-medium border text-left flex items-center gap-2 transition-colors ${
                        checked
                          ? 'bg-[#DDF32C] border-[#DDF32C] text-[#1E1E1E] font-semibold'
                          : 'bg-[#FCFCFC] dark:bg-[#1E1E1E] border-[#E6E6E6] dark:border-[#333333] text-[#3A3A3A] dark:text-[#CCCCCC]'
                      }`}
                    >
                      <Check className={`h-3.5 w-3.5 shrink-0 ${checked ? 'opacity-100' : 'opacity-20'}`} />
                      <span className="truncate">{svc.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setShowCreateForm(false)}>
                Ləğv et
              </Button>
              <Button type="submit" variant="primary" size="sm" isLoading={creatingEmp}>
                <Plus className="h-4 w-4 mr-1" />
                Əməkdaş Yarat
              </Button>
            </div>
          </form>
        )}
      </Card>

      {/* Edit Account Modal Inline Card */}
      {editingAccount && (
        <Card className="p-6 border-2 border-[#DDF32C] space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2]">
                İcazələri Redaktə Et — {editingAccount.full_name}
              </h3>
              <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">{editingAccount.email}</p>
            </div>
            <button
              type="button"
              onClick={() => setEditingAccount(null)}
              className="p-1.5 rounded-[8px] hover:bg-[#F2F2F2] dark:hover:bg-[#333333]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#3A3A3A] dark:text-[#CCCCCC] mb-1.5">
                Rol
              </label>
              <select
                value={editRoleCode}
                onChange={(e) => setEditRoleCode(e.target.value)}
                className="w-full h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
              >
                {roles.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end gap-2">
              <Button size="sm" variant="secondary" onClick={() => setEditServices([...ALL_SERVICE_IDS])}>
                Bütün 10 servisi seç
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setEditServices([])}>
                Rol default-una qaytar
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            {ERP_SERVICES_CATALOG.map((svc) => {
              const checked = editServices.includes(svc.id);
              return (
                <button
                  key={svc.id}
                  type="button"
                  onClick={() => toggleService(editServices, setEditServices, svc.id)}
                  className={`px-3 py-2 rounded-[10px] text-xs font-medium border text-left flex items-center gap-2 transition-colors ${
                    checked
                      ? 'bg-[#DDF32C] border-[#DDF32C] text-[#1E1E1E] font-semibold'
                      : 'bg-[#FCFCFC] dark:bg-[#1E1E1E] border-[#E6E6E6] dark:border-[#333333] text-[#3A3A3A] dark:text-[#CCCCCC]'
                  }`}
                >
                  <Check className={`h-3.5 w-3.5 shrink-0 ${checked ? 'opacity-100' : 'opacity-20'}`} />
                  <span className="truncate">{svc.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => setEditingAccount(null)}>
              Ləğv et
            </Button>
            <Button size="sm" variant="primary" isLoading={savingEdit} onClick={handleSaveEdit}>
              Yadda saxla
            </Button>
          </div>
        </Card>
      )}

      {/* Accounts Table */}
      <Card className="p-6">
        <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] mb-4">
          ERP İstifadəçi Hesabları ({filteredAccounts.length})
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E6E6] dark:border-[#333333] text-xs uppercase text-[#737373]">
                <th className="py-2.5 pr-4">İstifadəçi</th>
                <th className="py-2.5 pr-4">Şirkət / Şöbə</th>
                <th className="py-2.5 pr-4">Rol & Servislər</th>
                <th className="py-2.5 pr-4">Status</th>
                <th className="py-2.5 text-right">Əməliyyatlar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
              {filteredAccounts.map((acc) => (
                <tr key={acc.id} className="hover:bg-[#F2F2F7]/50 dark:hover:bg-[#1E1E1E]/40">
                  <td className="py-3 pr-4">
                    <p className="font-semibold text-[#333333] dark:text-[#F2F2F2]">{acc.full_name}</p>
                    <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">{acc.email}</p>
                  </td>
                  <td className="py-3 pr-4">
                    <p className="text-xs font-medium text-[#333333] dark:text-[#F2F2F2]">
                      {acc.company_name || '—'}
                    </p>
                    <p className="text-xs text-[#737373]">{acc.department || acc.position || '—'}</p>
                  </td>
                  <td className="py-3 pr-4">
                    <Badge variant={acc.role_code === 'super_admin' || acc.role_code === 'owner' ? 'brand' : 'info'}>
                      {acc.role_name || acc.role_code}
                    </Badge>
                    <p className="text-[11px] text-[#737373] mt-1">
                      {acc.allowed_services.length} servis: {acc.allowed_services.slice(0, 4).join(', ')}
                      {acc.allowed_services.length > 4 ? ` +${acc.allowed_services.length - 4}` : ''}
                    </p>
                  </td>
                  <td className="py-3 pr-4">
                    <Badge
                      variant={
                        acc.status === 'active'
                          ? 'success'
                          : acc.status === 'pending_password'
                            ? 'warning'
                            : 'danger'
                      }
                    >
                      {acc.status === 'active'
                        ? 'Aktiv'
                        : acc.status === 'pending_password'
                          ? 'Şifrə gözləyir'
                          : 'Dayandırılıb'}
                    </Badge>
                  </td>
                  <td className="py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        title="Rol və servisləri redaktə et"
                        onClick={() => openEdit(acc)}
                        className="p-1.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] hover:bg-[#DDF32C] hover:text-[#1E1E1E]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Şifrə təyin / sıfırlama linki göndər"
                        onClick={() => handleResendLink(acc)}
                        className="p-1.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] hover:bg-[#DDF32C] hover:text-[#1E1E1E]"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Bütün aktiv sessiyaları ləğv et"
                        onClick={() => handleRevokeSessions(acc)}
                        className="p-1.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] hover:bg-[#F2F2F2] dark:hover:bg-[#333333]"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                      </button>
                      {acc.role_code !== 'super_admin' && (
                        <>
                          <button
                            type="button"
                            title={acc.status === 'suspended' ? 'Aktivləşdir' : 'Dayandır'}
                            onClick={() => handleToggleSuspend(acc)}
                            className="p-1.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] hover:bg-amber-500/15"
                          >
                            {acc.status === 'suspended' ? (
                              <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <UserX className="h-3.5 w-3.5 text-amber-600" />
                            )}
                          </button>
                          <button
                            type="button"
                            title="Hesabı sil"
                            onClick={() => handleDeleteAccount(acc)}
                            className="p-1.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] hover:bg-red-500/15 text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filteredAccounts.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sm text-[#737373]">
                    Axtarışa uyğun ERP hesabı tapılmadı.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* RBAC Roles Overview */}
      <Card className="p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-[#333333] dark:text-[#DDF32C]" />
          <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2]">
            ERP RBAC Rollar Matrisi ({roles.length})
          </h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {roles.map((r) => (
            <div
              key={r.id}
              className="p-4 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#F2F2F7]/50 dark:bg-[#1E1E1E]/50 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[#333333] dark:text-[#F2F2F2]">
                  {r.name}
                </span>
                <Badge variant={r.is_system ? 'slate' : 'brand'}>{r.code}</Badge>
              </div>
              <p className="text-xs text-[#666666] dark:text-[#B5B5B5] leading-relaxed">
                {r.description || '—'}
              </p>
              <div className="flex flex-wrap gap-1 pt-1">
                {r.allowed_services.map((s) => (
                  <span
                    key={s}
                    className="px-2 py-0.5 rounded-md bg-[#E6E6E6] dark:bg-[#2C2C2C] text-[10px] font-medium text-[#333333] dark:text-[#CCCCCC]"
                  >
                    {s}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
};

export default ErpUsersTab;
