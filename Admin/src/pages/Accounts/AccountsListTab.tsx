import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  KeyRound,
  LockOpen,
  LogOut,
  MailCheck,
  MailPlus,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Sparkles,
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
import { accountsApi, extractAccountsError, formatDeliveryFeedback } from '../../api/accounts.api';
import {
  CENTRAL_CREATOR_TYPES,
  CENTRAL_SYSTEM_CODES,
  OTP_REQUIRED_ROLE_CODES,
  type CentralAccount,
  type CentralAccountRole,
  type CentralDeliveryResult,
  type CentralRoleDefinition,
} from '../../types/accounts';

interface AccountsListTabProps {
  accounts: CentralAccount[];
  roles: CentralRoleDefinition[];
  includeDeleted: boolean;
  onToggleIncludeDeleted: (v: boolean) => void;
  createdByFilter: string;
  onChangeCreatedByFilter: (v: string) => void;
  createdByTypeFilter: string;
  onChangeCreatedByTypeFilter: (v: string) => void;
  onRefresh: () => Promise<void>;
}

function creatorBadgeInfo(acc: CentralAccount): { label: string; sub: string; variant: 'brand' | 'info' | 'slate' | 'warning' } {
  const cType = (acc.createdBy?.type || acc.createdByType || '').toUpperCase();
  const cEmail = acc.createdBy?.email || acc.createdByEmail || '';
  const cLabel = acc.createdBy?.label || '';
  if (cType === 'SELF' || cLabel === 'SELF_REGISTERED') {
    return { label: 'Özü qeydiyyat', sub: 'SELF_REGISTERED', variant: 'slate' };
  }
  if (cType === 'SYSTEM' || cLabel === 'SYSTEM') {
    return { label: 'Sistem (seed)', sub: 'SYSTEM', variant: 'warning' };
  }
  if (cType === 'SERVICE') {
    return { label: 'Servis', sub: cEmail || cLabel || 'SERVICE', variant: 'info' };
  }
  if (cType === 'ADMIN' || cEmail) {
    return { label: 'Admin', sub: cEmail || cLabel || 'ADMIN', variant: 'brand' };
  }
  return { label: '—', sub: '', variant: 'slate' };
}

function generateStrongPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*';
  const all = upper + lower + digits + symbols;
  let pw =
    upper[Math.floor(Math.random() * upper.length)] +
    lower[Math.floor(Math.random() * lower.length)] +
    digits[Math.floor(Math.random() * digits.length)] +
    symbols[Math.floor(Math.random() * symbols.length)];
  for (let i = 0; i < 8; i++) {
    pw += all[Math.floor(Math.random() * all.length)];
  }
  return pw.split('').sort(() => Math.random() - 0.5).join('');
}

const formatDate = (iso?: string | null) => {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('az-AZ', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Baku',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
};

export const AccountsListTab: React.FC<AccountsListTabProps> = ({
  accounts,
  roles,
  includeDeleted,
  onToggleIncludeDeleted,
  createdByFilter,
  onChangeCreatedByFilter,
  createdByTypeFilter,
  onChangeCreatedByTypeFilter,
  onRefresh,
}) => {
  const { toast } = useToast();

  const [search, setSearch] = useState('');
  const [sysFilter, setSysFilter] = useState<string>('ALL');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'PENDING_OTP' | 'SUSPENDED' | 'DELETED'>('ALL');
  const [creatorQueryInput, setCreatorQueryInput] = useState(createdByFilter);

  // Create Account panel
  const [showCreate, setShowCreate] = useState(false);
  const [email, setEmail] = useState('');
  const [primaryEmail, setPrimaryEmail] = useState('');
  const [username, setUsername] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState('');
  const [createRoles, setCreateRoles] = useState<CentralAccountRole[]>([
    { systemCode: 'UYOL', role: 'UYOL_ADMIN', tenantId: '' },
  ]);
  const [creating, setCreating] = useState(false);

  // Registration OTP Activation Banner/Panel
  const [otpPanel, setOtpPanel] = useState<{
    uid?: string;
    email: string;
    code: string;
    accountLabel: string;
    delivery?: CentralDeliveryResult;
  } | null>(null);
  const [otpBusy, setOtpBusy] = useState(false);

  // Invite Account panel
  const [showInvite, setShowInvite] = useState(false);
  const [invEmail, setInvEmail] = useState('');
  const [invPhone, setInvPhone] = useState('');
  const [invFirst, setInvFirst] = useState('');
  const [invLast, setInvLast] = useState('');
  const [invSystem, setInvSystem] = useState('UYOL');
  const [invRole, setInvRole] = useState('UYOL_ADMIN');
  const [invTenant, setInvTenant] = useState('');
  const [inviting, setInviting] = useState(false);
  const [createdInviteInfo, setCreatedInviteInfo] = useState<{
    target: string;
    token?: string;
    expiresAt: string;
  } | null>(null);

  // Manage Roles & Details drawer/card
  const [selectedAccount, setSelectedAccount] = useState<CentralAccount | null>(null);
  const [addRoleSys, setAddRoleSys] = useState('UYOL');
  const [addRoleCode, setAddRoleCode] = useState('UYOL_ADMIN');
  const [addRoleTenant, setAddRoleTenant] = useState('');
  const [addingRole, setAddingRole] = useState(false);

  // Reset Password inline modal
  const [pwTarget, setPwTarget] = useState<CentralAccount | null>(null);
  const [newPw, setNewPw] = useState('');
  const [resettingPw, setResettingPw] = useState(false);

  // Edit Account inline modal
  const [editTarget, setEditTarget] = useState<CentralAccount | null>(null);
  const [editFirst, setEditFirst] = useState('');
  const [editLast, setEditLast] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPrimaryEmail, setEditPrimaryEmail] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editVerified, setEditVerified] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);

  const createRequiresOtp = useMemo(
    () =>
      createRoles.some((r) =>
        (OTP_REQUIRED_ROLE_CODES as readonly string[]).includes(r.role),
      ),
    [createRoles],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((a) => {
      const pendingOtp = !a.isActive && !a.emailVerified && !a.deletedAt;
      if (statusFilter === 'ACTIVE' && (!a.isActive || a.deletedAt)) return false;
      if (statusFilter === 'PENDING_OTP' && !pendingOtp) return false;
      if (statusFilter === 'SUSPENDED' && (a.isActive || a.deletedAt || pendingOtp)) return false;
      if (statusFilter === 'DELETED' && !a.deletedAt) return false;
      if (sysFilter !== 'ALL' && !a.roles.some((r) => r.systemCode === sysFilter)) return false;
      if (roleFilter !== 'ALL' && !a.roles.some((r) => r.role === roleFilter)) return false;
      if (!q) return true;
      return (
        (a.email || '').toLowerCase().includes(q) ||
        (a.primaryEmail || '').toLowerCase().includes(q) ||
        (a.username || '').toLowerCase().includes(q) ||
        (a.phoneNumber || '').toLowerCase().includes(q) ||
        (a.fullName || '').toLowerCase().includes(q) ||
        (a.createdByEmail || '').toLowerCase().includes(q) ||
        a.uid.toLowerCase().includes(q)
      );
    });
  }, [accounts, search, sysFilter, roleFilter, statusFilter]);

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedPrimary = (primaryEmail.trim() || email.trim()).toLowerCase();
    if (!email.trim() && !primaryEmail.trim() && !username.trim() && !phoneNumber.trim()) {
      toast('error', 'Ən azı e-poçt, əsas e-poçt, istifadəçi adı və ya telefon nömrəsi daxil edin');
      return;
    }
    if (createRequiresOtp && !resolvedPrimary) {
      toast('error', 'Seçilmiş rol üçün 6 rəqəmli OTP təsdiqi məcburidir — Əsas E-poçt (primaryEmail) daxil edin');
      return;
    }
    if (password.length < 8) {
      toast('error', 'Şifrə minimum 8 simvol, böyük/kiçik hərf və rəqəmdən ibarət olmalıdır');
      return;
    }
    setCreating(true);
    try {
      const created = await accountsApi.createAccount({
        email: email.trim().toLowerCase() || undefined,
        primaryEmail: resolvedPrimary || undefined,
        username: username.trim() || undefined,
        phoneNumber: phoneNumber.trim() || undefined,
        password,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        isActive: true,
        isVerified: true,
        roles: createRoles,
      });
      if (created.verificationRequired) {
        const target = created.targetEmail || resolvedPrimary;
        const fb = formatDeliveryFeedback(
          created.delivery,
          target,
          'Hesab yaradıldı və 6 rəqəmli OTP göndərildi',
        );
        toast(fb.ok ? 'info' : 'error', fb.message);
        setOtpPanel({
          uid: created.uid,
          email: target,
          code: created.devOtp || '',
          accountLabel: created.fullName || created.email || target,
          delivery: created.delivery,
        });
      } else {
        toast('success', 'Hesab accounts.uyol.app sistemində yaradıldı');
      }
      setShowCreate(false);
      setEmail('');
      setPrimaryEmail('');
      setUsername('');
      setPhoneNumber('');
      setFirstName('');
      setLastName('');
      setPassword('');
      await onRefresh();
    } catch (err) {
      toast('error', extractAccountsError(err, 'Hesab yaradılmadı'));
    } finally {
      setCreating(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpPanel || !otpPanel.email.trim() || !otpPanel.code.trim()) return;
    setOtpBusy(true);
    try {
      await accountsApi.verifyRegistrationOtp(otpPanel.email.trim().toLowerCase(), otpPanel.code.trim());
      toast('success', `OTP təsdiqləndi — ${otpPanel.accountLabel} aktivləşdirildi!`);
      setOtpPanel(null);
      await onRefresh();
    } catch (err) {
      toast('error', extractAccountsError(err, 'OTP kodu yanlışdır və ya vaxtı bitib'));
    } finally {
      setOtpBusy(false);
    }
  };

  const handleResendOtp = async () => {
    if (!otpPanel || (!otpPanel.uid && !otpPanel.email.trim())) return;
    setOtpBusy(true);
    try {
      const res = otpPanel.uid
        ? await accountsApi.adminResendAccountOtp(otpPanel.uid)
        : await accountsApi.resendRegistrationOtp(otpPanel.email.trim().toLowerCase());
      setOtpPanel((prev) =>
        prev
          ? {
              ...prev,
              email: res.targetEmail || prev.email,
              code: res.devOtp || prev.code,
              delivery: res.delivery,
            }
          : prev,
      );
      const fb = formatDeliveryFeedback(
        res.delivery,
        res.targetEmail || otpPanel.email,
        'Yeni 6 rəqəmli OTP kodu göndərildi',
      );
      toast(fb.ok ? 'success' : 'error', fb.message);
    } catch (err) {
      toast('error', extractAccountsError(err, 'OTP yenidən göndərilmədi'));
    } finally {
      setOtpBusy(false);
    }
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invEmail.trim() && !invPhone.trim()) {
      toast('error', 'Dəvət üçün e-poçt və ya telefon daxil edin');
      return;
    }
    setInviting(true);
    try {
      const res = await accountsApi.inviteAccount({
        email: invEmail.trim().toLowerCase() || undefined,
        phoneNumber: invPhone.trim() || undefined,
        firstName: invFirst.trim(),
        lastName: invLast.trim(),
        roles: [{ systemCode: invSystem, role: invRole, tenantId: invTenant.trim() }],
      });
      setCreatedInviteInfo({
        target: res.target,
        token: res.inviteToken,
        expiresAt: res.expiresAt,
      });
      setInvEmail('');
      setInvPhone('');
      setInvFirst('');
      setInvLast('');
      const fb = formatDeliveryFeedback(res.delivery, res.target, 'Dəvət yaradıldı və göndərildi');
      toast(fb.ok ? 'success' : 'error', fb.message);
    } catch (err) {
      toast('error', extractAccountsError(err, 'Dəvət yaradılmadı'));
    } finally {
      setInviting(false);
    }
  };

  const handleToggleActive = async (acc: CentralAccount) => {
    try {
      await accountsApi.updateAccount(acc.uid, { isActive: !acc.isActive });
      toast('success', acc.isActive ? 'Hesab dayandırıldı' : 'Hesab aktivləşdirildi');
      await onRefresh();
    } catch (err) {
      toast('error', extractAccountsError(err));
    }
  };

  const handleDelete = async (acc: CentralAccount) => {
    if (!window.confirm(`${acc.fullName || acc.email || acc.uid} hesabını silmək istədiyinizə əminsiniz?`)) return;
    try {
      await accountsApi.deleteAccount(acc.uid);
      toast('success', 'Hesab arxivləşdirildi (soft-delete) və sessiyaları ləğv edildi');
      if (selectedAccount?.uid === acc.uid) setSelectedAccount(null);
      await onRefresh();
    } catch (err) {
      toast('error', extractAccountsError(err));
    }
  };

  const handleRestore = async (acc: CentralAccount) => {
    try {
      await accountsApi.restoreAccount(acc.uid);
      toast('success', 'Hesab bərpa edildi');
      await onRefresh();
    } catch (err) {
      toast('error', extractAccountsError(err));
    }
  };

  const handleUnlock = async (acc: CentralAccount) => {
    try {
      await accountsApi.unlockAccount(acc.uid);
      toast('success', 'Hesab blokdan çıxarıldı');
      await onRefresh();
    } catch (err) {
      toast('error', extractAccountsError(err));
    }
  };

  const handleRevokeSessions = async (acc: CentralAccount) => {
    try {
      const res = await accountsApi.revokeAccountSessions(acc.uid);
      toast('success', `${res.revokedSessions} aktiv sessiya ləğv edildi`);
    } catch (err) {
      toast('error', extractAccountsError(err));
    }
  };

  const handleAddRoleToAccount = async () => {
    if (!selectedAccount) return;
    setAddingRole(true);
    try {
      const res = await accountsApi.addAccountRole(selectedAccount.uid, {
        systemCode: addRoleSys,
        role: addRoleCode,
        tenantId: addRoleTenant.trim(),
      });
      setSelectedAccount({ ...selectedAccount, roles: res.roles });
      toast('success', `Rol əlavə edildi: ${addRoleSys} / ${addRoleCode}`);
      await onRefresh();
    } catch (err) {
      toast('error', extractAccountsError(err));
    } finally {
      setAddingRole(false);
    }
  };

  const handleRemoveRoleFromAccount = async (roleId: string) => {
    if (!selectedAccount) return;
    try {
      const res = await accountsApi.removeAccountRole(selectedAccount.uid, roleId);
      setSelectedAccount({ ...selectedAccount, roles: res.roles });
      toast('success', 'Rol silindi');
      await onRefresh();
    } catch (err) {
      toast('error', extractAccountsError(err));
    }
  };

  const openEditAccount = (acc: CentralAccount) => {
    setEditTarget(acc);
    setEditFirst(acc.firstName || '');
    setEditLast(acc.lastName || '');
    setEditEmail(acc.email || '');
    setEditPrimaryEmail(acc.primaryEmail || acc.email || '');
    setEditUsername(acc.username || '');
    setEditPhone(acc.phoneNumber || '');
    setEditVerified(acc.isVerified);
  };

  const handleSaveEditAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setSavingEdit(true);
    try {
      await accountsApi.updateAccount(editTarget.uid, {
        firstName: editFirst.trim(),
        lastName: editLast.trim(),
        email: editEmail.trim().toLowerCase() || undefined,
        primaryEmail: editPrimaryEmail.trim().toLowerCase() || undefined,
        username: editUsername.trim() || undefined,
        phoneNumber: editPhone.trim() || undefined,
        isVerified: editVerified,
      });
      toast('success', 'Hesab məlumatları yeniləndi');
      setEditTarget(null);
      await onRefresh();
    } catch (err) {
      toast('error', extractAccountsError(err));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwTarget || newPw.length < 8) {
      toast('error', 'Yeni şifrə minimum 8 simvol, böyük/kiçik hərf və rəqəmdən ibarət olmalıdır');
      return;
    }
    setResettingPw(true);
    try {
      const res = await accountsApi.resetAccountPassword(pwTarget.uid, newPw, true);
      toast('success', `Şifrə sıfırlandı (${res.revokedSessions} sessiya bağlandı)`);
      setPwTarget(null);
      setNewPw('');
    } catch (err) {
      toast('error', extractAccountsError(err));
    } finally {
      setResettingPw(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="h-4 w-4 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="E-poçt, ad, username, telefon və ya UID axtar..."
                className="w-full h-10 pl-9 pr-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
              />
            </div>

            <select
              value={sysFilter}
              onChange={(e) => setSysFilter(e.target.value)}
              className="h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
            >
              <option value="ALL">Bütün sistemlər</option>
              {CENTRAL_SYSTEM_CODES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
            >
              <option value="ALL">Bütün rollar</option>
              {roles.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.name} ({r.code})
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
            >
              <option value="ALL">Bütün statuslar</option>
              <option value="ACTIVE">Aktiv</option>
              <option value="PENDING_OTP">OTP gözləyir</option>
              <option value="SUSPENDED">Dayandırılıb</option>
              <option value="DELETED">Silinmişlər</option>
            </select>

            <select
              value={createdByTypeFilter}
              onChange={(e) => onChangeCreatedByTypeFilter(e.target.value)}
              className="h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
            >
              <option value="">Yaradan növü: Hamısı</option>
              {CENTRAL_CREATOR_TYPES.map((ct) => (
                <option key={ct.value} value={ct.value}>
                  {ct.label}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={creatorQueryInput}
                onChange={(e) => setCreatorQueryInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    onChangeCreatedByFilter(creatorQueryInput.trim());
                  }
                }}
                placeholder="Yaradan (email, UID, SELF, SYSTEM)"
                className="h-10 px-3 w-56 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs"
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => onChangeCreatedByFilter(creatorQueryInput.trim())}
              >
                Filtr
              </Button>
              {createdByFilter && (
                <button
                  type="button"
                  title="Yaradan filtrini təmizlə"
                  onClick={() => {
                    setCreatorQueryInput('');
                    onChangeCreatedByFilter('');
                  }}
                  className="p-2 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] text-[#737373] hover:text-red-500"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <label className="inline-flex items-center gap-1.5 text-xs text-[#666666] dark:text-[#B5B5B5] cursor-pointer px-2">
              <input
                type="checkbox"
                checked={includeDeleted}
                onChange={(e) => onToggleIncludeDeleted(e.target.checked)}
                className="rounded border-[#CCCCCC]"
              />
              Silinmişləri göstər
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setShowInvite((v) => !v);
                setShowCreate(false);
              }}
            >
              <MailPlus className="h-4 w-4 mr-1.5" />
              Dəvət Göndər
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setShowCreate((v) => !v);
                setShowInvite(false);
              }}
            >
              <UserPlus className="h-4 w-4 mr-1.5" />
              Yeni Hesab Yarat
            </Button>
          </div>
        </div>

        {/* Create Account Form */}
        {showCreate && (
          <form
            onSubmit={handleCreateAccount}
            className="pt-4 border-t border-[#E6E6E6] dark:border-[#333333] space-y-4"
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Input
                label="E-poçt"
                type="email"
                placeholder="ad@uyol.app"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <Input
                label={`Əsas E-poçt (primaryEmail)${createRequiresOtp ? ' *' : ''}`}
                type="email"
                placeholder="OTP və şifrə bərpası üçün (boşsa e-poçt götürülür)"
                value={primaryEmail}
                onChange={(e) => setPrimaryEmail(e.target.value)}
              />
              <Input
                label="İstifadəçi adı (username)"
                placeholder="məs: kamran.aliyev"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
              <Input
                label="Telefon nömrəsi"
                placeholder="+994501234567"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
              />
              <Input
                label="Ad"
                placeholder="Ad"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
              />
              <Input
                label="Soyad"
                placeholder="Soyad"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
              />
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[#3A3A3A] dark:text-[#CCCCCC]">
                    Şifrə * (böyük/kiçik + rəqəm)
                  </label>
                  <button
                    type="button"
                    onClick={() => setPassword(generateStrongPassword())}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#333333] dark:text-[#DDF32C]"
                  >
                    <Sparkles className="h-3 w-3" />
                    Generasiya et
                  </button>
                </div>
                <Input
                  type="text"
                  placeholder="Min. 8 simvol"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
            </div>

            {createRequiresOtp && (
              <div className="p-3 rounded-[10px] bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-200">
                <strong>Qeydiyyat OTP qaydası:</strong> <code>UYOL_ADMIN</code>, <code>ERP_ADMIN</code>, <code>ERP_BUSINESS_ADMIN</code> və <code>ERP_USER</code> hesabları ilkin olaraq <strong>deaktiv (`isActive: false`)</strong> yaranır və <code>primaryEmail</code> ünvanına 6 rəqəmli aktivləşdirmə OTP kodu göndərilir.
              </div>
            )}

            {/* Multi-system role assignments */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#333333] dark:text-[#F2F2F2]">
                  İlkin Rol Təyinatları ({createRoles.length})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setCreateRoles((prev) => [
                      ...prev,
                      { systemCode: 'ERP', role: 'ERP_USER', tenantId: '' },
                    ])
                  }
                  className="text-xs font-semibold text-[#333333] dark:text-[#DDF32C] inline-flex items-center gap-1"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Rol əlavə et
                </button>
              </div>
              <div className="space-y-2">
                {createRoles.map((r, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-center">
                    <select
                      value={r.systemCode}
                      onChange={(e) =>
                        setCreateRoles((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, systemCode: e.target.value } : item,
                          ),
                        )
                      }
                      className="h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
                    >
                      {CENTRAL_SYSTEM_CODES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <select
                      value={r.role}
                      onChange={(e) =>
                        setCreateRoles((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, role: e.target.value } : item,
                          ),
                        )
                      }
                      className="h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
                    >
                      {roles.map((rd) => (
                        <option key={rd.code} value={rd.code}>
                          {rd.name} ({rd.code})
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      placeholder="Tenant ID (istəyə bağlı)"
                      value={r.tenantId}
                      onChange={(e) =>
                        setCreateRoles((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, tenantId: e.target.value } : item,
                          ),
                        )
                      }
                      className="h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
                    />
                    <div className="flex justify-end">
                      {createRoles.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setCreateRoles((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="p-2 rounded-[8px] text-red-600 hover:bg-red-500/10"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => setShowCreate(false)}>
                Ləğv et
              </Button>
              <Button type="submit" size="sm" variant="primary" isLoading={creating}>
                <Check className="h-4 w-4 mr-1" />
                Hesabı Yarat
              </Button>
            </div>
          </form>
        )}

        {/* Invite Form */}
        {showInvite && (
          <form
            onSubmit={handleSendInvite}
            className="pt-4 border-t border-[#E6E6E6] dark:border-[#333333] space-y-4"
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <Input
                label="E-poçt"
                type="email"
                placeholder="yeni@uyol.app"
                value={invEmail}
                onChange={(e) => setInvEmail(e.target.value)}
              />
              <Input
                label="Telefon"
                placeholder="+994501234567"
                value={invPhone}
                onChange={(e) => setInvPhone(e.target.value)}
              />
              <Input
                label="Ad / Soyad"
                placeholder="Ad"
                value={invFirst}
                onChange={(e) => setInvFirst(e.target.value)}
              />
              <select
                value={invSystem}
                onChange={(e) => setInvSystem(e.target.value)}
                className="h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
              >
                {CENTRAL_SYSTEM_CODES.map((s) => (
                  <option key={s} value={s}>
                    Sistem: {s}
                  </option>
                ))}
              </select>
              <select
                value={invRole}
                onChange={(e) => setInvRole(e.target.value)}
                className="h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
              >
                {roles.map((rd) => (
                  <option key={rd.code} value={rd.code}>
                    {rd.name} ({rd.code})
                  </option>
                ))}
              </select>
              <Input
                placeholder="Tenant ID (istəyə bağlı)"
                value={invTenant}
                onChange={(e) => setInvTenant(e.target.value)}
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => setShowInvite(false)}>
                Ləğv et
              </Button>
              <Button type="submit" size="sm" variant="primary" isLoading={inviting}>
                <MailPlus className="h-4 w-4 mr-1" />
                72 Saatlıq Dəvət Yarat
              </Button>
            </div>
          </form>
        )}

        {createdInviteInfo && (
          <div className="p-4 rounded-[10px] bg-[#1E1E1E] text-white space-y-2 border border-[#DDF32C]/50">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#DDF32C]">
                Dəvət hazırdır: {createdInviteInfo.target} (Etibarlıdır: {formatDate(createdInviteInfo.expiresAt)})
              </span>
              <button
                type="button"
                onClick={() => setCreatedInviteInfo(null)}
                className="text-[#CCCCCC] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {createdInviteInfo.token && (
              <div className="flex items-center gap-2">
                <code className="flex-1 px-3 py-1.5 rounded bg-[#2C2C2C] text-xs break-all">
                  {`${window.location.origin}/accept-invite?token=${createdInviteInfo.token}`}
                </code>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    navigator.clipboard.writeText(
                      `${window.location.origin}/accept-invite?token=${createdInviteInfo.token}`,
                    );
                    toast('success', 'Dəvət linki kopyalandı');
                  }}
                >
                  <Copy className="h-3.5 w-3.5 mr-1" />
                  Kopyala
                </Button>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Registration OTP Verification Panel */}
      {otpPanel && (
        <Card className="p-5 border-2 border-[#DDF32C] bg-[#1E1E1E] text-white space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-[#DDF32C] flex items-center gap-2">
                <MailCheck className="h-4 w-4" />
                Qeydiyyat OTP Aktivləşdirməsi — {otpPanel.accountLabel}
              </h4>
              <p className="text-xs text-[#CCCCCC] mt-0.5">
                6 rəqəmli OTP kodu <strong>{otpPanel.email}</strong> ünvanına göndərilib. Təsdiqləndikdə hesab aktivləşəcək (`isActive: true`).
              </p>
            </div>
            <button type="button" onClick={() => setOtpPanel(null)} className="text-[#CCCCCC] hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
          {otpPanel.delivery && (
            <div
              className={`p-2.5 rounded-[8px] text-xs border ${
                otpPanel.delivery.sent
                  ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                  : 'bg-red-500/20 border-red-400/50 text-red-200'
              }`}
            >
              {otpPanel.delivery.sent
                ? `Çatdırılma uğurludur (${otpPanel.delivery.provider.toUpperCase()} → ${otpPanel.email})`
                : `Çatdırılma xətası (${otpPanel.delivery.provider}): ${otpPanel.delivery.error || 'SMTP göndərişi uğursuz oldu'}`}
            </div>
          )}
          <form onSubmit={handleVerifyOtp} className="flex flex-col sm:flex-row gap-2.5 items-end">
            <div className="flex-1">
              <label className="block text-[11px] text-[#CCCCCC] mb-1">Əsas E-poçt (`primaryEmail`)</label>
              <input
                type="email"
                value={otpPanel.email}
                onChange={(e) => setOtpPanel({ ...otpPanel, email: e.target.value })}
                className="w-full h-10 px-3 rounded-[10px] bg-[#2C2C2C] border border-[#444444] text-sm text-white"
                required
              />
            </div>
            <div className="w-full sm:w-44">
              <label className="block text-[11px] text-[#CCCCCC] mb-1">6 rəqəmli OTP kodu</label>
              <input
                type="text"
                placeholder="482910"
                value={otpPanel.code}
                onChange={(e) => setOtpPanel({ ...otpPanel, code: e.target.value })}
                className="w-full h-10 px-3 rounded-[10px] bg-[#2C2C2C] border border-[#444444] text-sm font-mono text-white"
                required
              />
            </div>
            <Button type="button" size="sm" variant="secondary" isLoading={otpBusy} onClick={handleResendOtp}>
              <RefreshCw className="h-3.5 w-3.5 mr-1" />
              Yenidən Göndər
            </Button>
            <Button type="submit" size="sm" variant="primary" isLoading={otpBusy}>
              <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
              OTP Təsdiqlə
            </Button>
          </form>
        </Card>
      )}

      {/* Edit Account Inline Card */}
      {editTarget && (
        <Card className="p-5 border-2 border-[#DDF32C] space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-[#333333] dark:text-[#F2F2F2]">
              Hesabı Redaktə Et — {editTarget.fullName || editTarget.email || editTarget.uid}
            </h4>
            <button type="button" onClick={() => setEditTarget(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
          <form onSubmit={handleSaveEditAccount} className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Input label="Ad" value={editFirst} onChange={(e) => setEditFirst(e.target.value)} />
            <Input label="Soyad" value={editLast} onChange={(e) => setEditLast(e.target.value)} />
            <Input label="E-poçt" type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} />
            <Input
              label="Əsas E-poçt (primaryEmail)"
              type="email"
              value={editPrimaryEmail}
              onChange={(e) => setEditPrimaryEmail(e.target.value)}
            />
            <Input label="İstifadəçi adı" value={editUsername} onChange={(e) => setEditUsername(e.target.value)} />
            <Input label="Telefon" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} />
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-xs text-[#3A3A3A] dark:text-[#CCCCCC] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editVerified}
                  onChange={(e) => setEditVerified(e.target.checked)}
                />
                Təsdiqlənmiş hesab (`isVerified`)
              </label>
            </div>
            <div className="md:col-span-2 flex justify-end gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => setEditTarget(null)}>
                Ləğv et
              </Button>
              <Button type="submit" size="sm" variant="primary" isLoading={savingEdit}>
                Yadda saxla
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Reset Password Inline Card */}
      {pwTarget && (
        <Card className="p-5 border-2 border-[#DDF32C] space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-[#333333] dark:text-[#F2F2F2]">
              Şifrəni Sıfırla — {pwTarget.fullName || pwTarget.email || pwTarget.uid}
            </h4>
            <button type="button" onClick={() => setPwTarget(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
          <form onSubmit={handleResetPassword} className="flex flex-col sm:flex-row gap-3 items-end">
            <div className="flex-1">
              <Input
                label="Yeni şifrə (min. 8 simvol, böyük/kiçik hərf + rəqəm)"
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                required
              />
            </div>
            <Button type="button" size="sm" variant="secondary" onClick={() => setNewPw(generateStrongPassword())}>
              <Sparkles className="h-3.5 w-3.5 mr-1" />
              Generasiya
            </Button>
            <Button type="submit" size="sm" variant="primary" isLoading={resettingPw}>
              Təsdiqlə və Sessiyaları Bağla
            </Button>
          </form>
        </Card>
      )}

      {/* Role Management Card for Selected Account */}
      {selectedAccount && (
        <Card className="p-6 border-2 border-[#DDF32C] space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
                <Shield className="h-4 w-4" />
                Rolların İdarə Edilməsi — {selectedAccount.fullName || selectedAccount.email}
              </h4>
              <p className="text-xs text-[#666666] dark:text-[#B5B5B5] font-mono">
                UID: {selectedAccount.uid}
              </p>
            </div>
            <button type="button" onClick={() => setSelectedAccount(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {selectedAccount.roles.map((r, i) => (
              <div
                key={r.id || `${r.systemCode}-${r.role}-${i}`}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[10px] bg-[#F2F2F7] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#333333] text-xs"
              >
                <Badge variant={r.role === 'SUPER_ADMIN' ? 'brand' : 'info'}>{r.role}</Badge>
                <span className="font-mono text-[#666666] dark:text-[#B5B5B5]">{r.systemCode}</span>
                {r.tenantId && <span className="text-[#737373]">({r.tenantId})</span>}
                {r.id && (
                  <button
                    type="button"
                    title="Rolu sil"
                    onClick={() => handleRemoveRoleFromAccount(r.id!)}
                    className="text-red-500 hover:text-red-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-2 border-t border-[#E6E6E6] dark:border-[#333333]">
            <select
              value={addRoleSys}
              onChange={(e) => setAddRoleSys(e.target.value)}
              className="h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
            >
              {CENTRAL_SYSTEM_CODES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              value={addRoleCode}
              onChange={(e) => setAddRoleCode(e.target.value)}
              className="h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
            >
              {roles.map((rd) => (
                <option key={rd.code} value={rd.code}>
                  {rd.name} ({rd.code})
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Tenant ID (istəyə bağlı)"
              value={addRoleTenant}
              onChange={(e) => setAddRoleTenant(e.target.value)}
              className="h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
            />
            <Button size="sm" variant="primary" isLoading={addingRole} onClick={handleAddRoleToAccount}>
              <Plus className="h-4 w-4 mr-1" />
              Rol Əlavə Et
            </Button>
          </div>
        </Card>
      )}

      {/* Accounts Table */}
      <Card className="p-6">
        <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] mb-4">
          Mərkəzi Hesablar Siyahısı ({filtered.length})
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E6E6] dark:border-[#333333] text-xs uppercase text-[#737373]">
                <th className="py-2.5 pr-4">Hesab</th>
                <th className="py-2.5 pr-4">Sistem & Rollar</th>
                <th className="py-2.5 pr-4">Yaradan</th>
                <th className="py-2.5 pr-4">Status & 2FA</th>
                <th className="py-2.5 pr-4">Son Giriş</th>
                <th className="py-2.5 text-right">Əməliyyatlar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
              {filtered.map((acc) => {
                const isLocked = Boolean(acc.lockedUntil && new Date(acc.lockedUntil) > new Date());
                const pendingOtp = !acc.isActive && !acc.emailVerified && !acc.deletedAt;
                const creator = creatorBadgeInfo(acc);
                const otpTargetEmail = acc.primaryEmail || acc.email || '';
                return (
                  <tr key={acc.uid} className="hover:bg-[#F2F2F7]/50 dark:hover:bg-[#1E1E1E]/40">
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-[#333333] dark:text-[#F2F2F2]">
                        {acc.fullName || acc.username || acc.email || 'Adsız'}
                      </p>
                      <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
                        {acc.email || acc.phoneNumber || acc.username}
                      </p>
                      {acc.primaryEmail && acc.primaryEmail !== acc.email && (
                        <p className="text-[11px] text-[#737373]">
                          Əsas: <span className="font-mono">{acc.primaryEmail}</span>
                        </p>
                      )}
                      <p className="text-[10px] font-mono text-[#8C8C8C]">{acc.uid.slice(0, 12)}...</p>
                    </td>
                    <td className="py-3 pr-4">
                      <div className="flex flex-wrap gap-1">
                        {acc.roles.map((r, i) => (
                          <Badge
                            key={r.id || i}
                            variant={r.role === 'SUPER_ADMIN' ? 'brand' : 'info'}
                          >
                            {r.systemCode}:{r.role}
                          </Badge>
                        ))}
                        {acc.roles.length === 0 && <span className="text-xs text-[#999999]">Rolsus</span>}
                      </div>
                    </td>
                    <td className="py-3 pr-4">
                      <div className="space-y-0.5">
                        <Badge variant={creator.variant}>{creator.label}</Badge>
                        {creator.sub && (
                          <p className="text-[11px] text-[#666666] dark:text-[#B5B5B5] truncate max-w-[160px]" title={creator.sub}>
                            {creator.sub}
                          </p>
                        )}
                      </div>
                    </td>
                    <td className="py-3 pr-4">
                      <div className="flex flex-wrap gap-1.5">
                        {acc.deletedAt ? (
                          <Badge variant="danger">Silinib</Badge>
                        ) : acc.isActive ? (
                          <Badge variant="success">Aktiv</Badge>
                        ) : pendingOtp ? (
                          <Badge variant="warning">OTP gözləyir</Badge>
                        ) : (
                          <Badge variant="warning">Dayandırılıb</Badge>
                        )}
                        {acc.mfaEnabled && <Badge variant="brand">2FA</Badge>}
                        {isLocked && <Badge variant="danger">Bloklu</Badge>}
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-xs text-[#666666] dark:text-[#B5B5B5]">
                      {formatDate(acc.lastLoginAt)}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {acc.deletedAt ? (
                          <Button size="sm" variant="primary" onClick={() => handleRestore(acc)}>
                            <RotateCcw className="h-3.5 w-3.5 mr-1" />
                            Bərpa et
                          </Button>
                        ) : (
                          <>
                            {pendingOtp && otpTargetEmail && (
                              <button
                                type="button"
                                title="Qeydiyyat OTP-sini təsdiqlə / yenidən göndər"
                                onClick={() =>
                                  setOtpPanel({
                                    uid: acc.uid,
                                    email: otpTargetEmail,
                                    code: '',
                                    accountLabel: acc.fullName || acc.email || otpTargetEmail,
                                  })
                                }
                                className="p-1.5 rounded-[8px] border border-[#DDF32C] bg-[#DDF32C]/20 text-[#1E1E1E] dark:text-[#DDF32C] hover:bg-[#DDF32C] hover:text-[#1E1E1E]"
                              >
                                <MailCheck className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              title="Hesabı redaktə et"
                              onClick={() => openEditAccount(acc)}
                              className="p-1.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] hover:bg-[#DDF32C] hover:text-[#1E1E1E]"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Rolları idarə et"
                              onClick={() => setSelectedAccount(acc)}
                              className="p-1.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] hover:bg-[#DDF32C] hover:text-[#1E1E1E]"
                            >
                              <Shield className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Şifrəni sıfırla"
                              onClick={() => {
                                setPwTarget(acc);
                                setNewPw('');
                              }}
                              className="p-1.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] hover:bg-[#DDF32C] hover:text-[#1E1E1E]"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                            </button>
                            {isLocked && (
                              <button
                                type="button"
                                title="Blokdan çıxar"
                                onClick={() => handleUnlock(acc)}
                                className="p-1.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] hover:bg-emerald-500/15 text-emerald-600"
                              >
                                <LockOpen className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              title="Bütün sessiyaları ləğv et"
                              onClick={() => handleRevokeSessions(acc)}
                              className="p-1.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] hover:bg-[#F2F2F2] dark:hover:bg-[#333333]"
                            >
                              <LogOut className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title={acc.isActive ? 'Dayandır' : 'Aktivləşdir'}
                              onClick={() => handleToggleActive(acc)}
                              className="p-1.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] hover:bg-amber-500/15"
                            >
                              {acc.isActive ? (
                                <UserX className="h-3.5 w-3.5 text-amber-600" />
                              ) : (
                                <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                              )}
                            </button>
                            <button
                              type="button"
                              title="Sil (soft-delete)"
                              onClick={() => handleDelete(acc)}
                              className="p-1.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] hover:bg-red-500/15 text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-sm text-[#737373]">
                    Filtrə uyğun hesab tapılmadı.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};

export default AccountsListTab;
