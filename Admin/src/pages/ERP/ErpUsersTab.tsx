import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  LogOut,
  MailCheck,
  Plus,
  RefreshCw,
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
  type CentralAccount,
  type CentralDeliveryResult,
  type CentralRoleDefinition,
} from '../../types/accounts';
import type { ErpPlatformService } from '../../types/erp';
import {
  computeActiveAllowedServices,
  extractBusinessLicenses,
  formatAzShortDate,
  mergeCatalogWithLegacyLicenses,
} from '../../utils/businessServices';

interface ErpUsersTabProps {
  erpAccounts: CentralAccount[];
  erpRoles: CentralRoleDefinition[];
  serviceCatalog: ErpPlatformService[];
  onRefresh: () => Promise<void>;
}

function generateStrongPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const all = upper + lower + digits + '!@#$%';
  let pw =
    upper[Math.floor(Math.random() * upper.length)] +
    lower[Math.floor(Math.random() * lower.length)] +
    digits[Math.floor(Math.random() * digits.length)];
  for (let i = 0; i < 9; i++) {
    pw += all[Math.floor(Math.random() * all.length)];
  }
  return pw.split('').sort(() => Math.random() - 0.5).join('');
}

export const ErpUsersTab: React.FC<ErpUsersTabProps> = ({
  erpAccounts,
  erpRoles,
  serviceCatalog,
  onRefresh,
}) => {
  const { toast } = useToast();

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [creatorTypeFilter, setCreatorTypeFilter] = useState('ALL');
  const [showCreate, setShowCreate] = useState(false);

  // Create ERP user form
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [primaryEmail, setPrimaryEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [roleCode, setRoleCode] = useState('ERP_BUSINESS_ADMIN');
  const [tenantId, setTenantId] = useState('');
  const [creating, setCreating] = useState(false);

  // Registration OTP Activation card
  const [otpPanel, setOtpPanel] = useState<{
    uid?: string;
    email: string;
    code: string;
    label: string;
    delivery?: CentralDeliveryResult;
  } | null>(null);
  const [otpBusy, setOtpBusy] = useState(false);

  // Role edit card
  const [roleTarget, setRoleTarget] = useState<CentralAccount | null>(null);
  const [addRoleCode, setAddRoleCode] = useState('ERP_BUSINESS_ADMIN');
  const [addTenantId, setAddTenantId] = useState('');
  const [addCompanyName, setAddCompanyName] = useState('');

  // Reset PW card
  const [pwTarget, setPwTarget] = useState<CentralAccount | null>(null);
  const [newPw, setNewPw] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return erpAccounts.filter((a) => {
      if (roleFilter !== 'ALL' && !a.roles.some((r) => r.role === roleFilter)) return false;
      if (creatorTypeFilter !== 'ALL' && (a.createdBy?.type || a.createdByType || '') !== creatorTypeFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (a.fullName || '').toLowerCase().includes(q) ||
        (a.email || '').toLowerCase().includes(q) ||
        (a.primaryEmail || '').toLowerCase().includes(q) ||
        (a.createdByEmail || '').toLowerCase().includes(q) ||
        String(a.metadata?.companyName || '').toLowerCase().includes(q) ||
        a.roles.some((r) => (r.tenantId || '').toLowerCase().includes(q))
      );
    });
  }, [erpAccounts, search, roleFilter, creatorTypeFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || password.length < 8) {
      toast('error', 'E-poçt və minimum 8 simvollu güclü şifrə mütləqdir');
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    const cleanPrimary = (primaryEmail.trim() || cleanEmail).toLowerCase();
    setCreating(true);
    try {
      const created = await accountsApi.createAccount({
        email: cleanEmail,
        primaryEmail: cleanPrimary,
        phoneNumber: phone.trim() || undefined,
        password,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        isActive: true,
        isVerified: true,
        roles: [
          {
            systemCode: 'ERP',
            role: roleCode,
            tenantId: tenantId.trim(),
          },
        ],
      });
      if (created.verificationRequired) {
        const target = created.targetEmail || cleanPrimary;
        const fb = formatDeliveryFeedback(
          created.delivery,
          target,
          'ERP hesabı yaradıldı və 6 rəqəmli OTP göndərildi',
        );
        toast(fb.ok ? 'info' : 'error', fb.message);
        setOtpPanel({
          uid: created.uid,
          email: target,
          code: created.devOtp || '',
          label: created.fullName || cleanEmail,
          delivery: created.delivery,
        });
      } else {
        toast('success', 'ERP istifadəçisi accounts.uyol.app sistemində yaradıldı');
      }
      setShowCreate(false);
      setFirstName('');
      setLastName('');
      setEmail('');
      setPrimaryEmail('');
      setPhone('');
      setPassword('');
      setTenantId('');
      await onRefresh();
    } catch (err) {
      toast('error', extractAccountsError(err));
    } finally {
      setCreating(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpPanel || !otpPanel.code.trim()) return;
    setOtpBusy(true);
    try {
      await accountsApi.verifyRegistrationOtp(otpPanel.email.trim().toLowerCase(), otpPanel.code.trim());
      toast('success', `OTP təsdiqləndi — ${otpPanel.label} aktivləşdirildi!`);
      setOtpPanel(null);
      await onRefresh();
    } catch (err) {
      toast('error', extractAccountsError(err, 'OTP kodu yanlışdır'));
    } finally {
      setOtpBusy(false);
    }
  };

  const handleResendOtp = async () => {
    if (!otpPanel) return;
    setOtpBusy(true);
    try {
      const res = otpPanel.uid
        ? await accountsApi.adminResendAccountOtp(otpPanel.uid)
        : await accountsApi.resendRegistrationOtp(otpPanel.email.trim().toLowerCase());
      setOtpPanel((p) =>
        p
          ? {
              ...p,
              email: res.targetEmail || p.email,
              code: res.devOtp || p.code,
              delivery: res.delivery,
            }
          : p,
      );
      const fb = formatDeliveryFeedback(
        res.delivery,
        res.targetEmail || otpPanel.email,
        'Yeni 6 rəqəmli OTP göndərildi',
      );
      toast(fb.ok ? 'success' : 'error', fb.message);
    } catch (err) {
      toast('error', extractAccountsError(err));
    } finally {
      setOtpBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="h-4 w-4 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Ad, e-poçt, şirkət və ya tenant ID axtar..."
                className="w-full h-10 pl-9 pr-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
              />
            </div>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
            >
              <option value="ALL">Bütün ERP rolları</option>
              {erpRoles.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.name} ({r.code})
                </option>
              ))}
            </select>

            <select
              value={creatorTypeFilter}
              onChange={(e) => setCreatorTypeFilter(e.target.value)}
              className="h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
            >
              <option value="ALL">Yaradan: Hamısı</option>
              {CENTRAL_CREATOR_TYPES.map((ct) => (
                <option key={ct.value} value={ct.value}>
                  {ct.label}
                </option>
              ))}
            </select>
          </div>

          <Button size="sm" variant="primary" onClick={() => setShowCreate((v) => !v)}>
            <UserPlus className="h-4 w-4 mr-1.5" />
            {showCreate ? 'Formu Bağla' : 'Yeni ERP İstifadəçisi'}
          </Button>
        </div>

        {showCreate && (
          <form
            onSubmit={handleCreate}
            className="pt-4 border-t border-[#E6E6E6] dark:border-[#333333] grid grid-cols-1 md:grid-cols-3 gap-3"
          >
            <Input label="Ad *" value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
            <Input label="Soyad" value={lastName} onChange={(e) => setLastName(e.target.value)} />
            <Input label="E-poçt *" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <Input
              label="Əsas E-poçt (primaryEmail — OTP)"
              type="email"
              placeholder="Boşsa e-poçt götürülür"
              value={primaryEmail}
              onChange={(e) => setPrimaryEmail(e.target.value)}
            />
            <Input label="Telefon" value={phone} onChange={(e) => setPhone(e.target.value)} />
            <div>
              <label className="block text-xs font-medium mb-1.5">ERP Rolu</label>
              <select
                value={roleCode}
                onChange={(e) => setRoleCode(e.target.value)}
                className="w-full h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
              >
                {erpRoles.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.name} ({r.code})
                  </option>
                ))}
              </select>
            </div>
            <Input
              label="Şirkət Tenant ID"
              placeholder="tenant-azlogistika"
              value={tenantId}
              onChange={(e) => setTenantId(e.target.value)}
            />
            <div className="space-y-1">
              <div className="flex justify-between">
                <label className="text-xs font-medium">Şifrə *</label>
                <button
                  type="button"
                  onClick={() => setPassword(generateStrongPassword())}
                  className="text-[11px] font-semibold inline-flex items-center gap-1 dark:text-[#DDF32C]"
                >
                  <Sparkles className="h-3 w-3" /> Generasiya
                </button>
              </div>
              <Input value={password} onChange={(e) => setPassword(e.target.value)} required />
            </div>
            <div className="md:col-span-2 flex items-end justify-end gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => setShowCreate(false)}>
                Ləğv et
              </Button>
              <Button type="submit" size="sm" variant="primary" isLoading={creating}>
                <Plus className="h-4 w-4 mr-1" />
                Yarat
              </Button>
            </div>
          </form>
        )}
      </Card>

      {otpPanel && (
        <Card className="p-5 border-2 border-[#DDF32C] bg-[#1E1E1E] text-white space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-[#DDF32C] flex items-center gap-2">
                <MailCheck className="h-4 w-4" />
                Qeydiyyat OTP Aktivləşdirməsi — {otpPanel.label}
              </h4>
              <p className="text-xs text-[#CCCCCC] mt-0.5">
                6 rəqəmli OTP kodu <strong>{otpPanel.email}</strong> ünvanına göndərilib.
              </p>
            </div>
            <button type="button" onClick={() => setOtpPanel(null)}>
              <X className="h-4 w-4 text-[#CCCCCC]" />
            </button>
          </div>
          {otpPanel.delivery && (
            <div
              className={`p-2 rounded-[8px] text-xs border ${
                otpPanel.delivery.sent
                  ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                  : 'bg-red-500/20 border-red-400/50 text-red-200'
              }`}
            >
              {otpPanel.delivery.sent
                ? `OTP göndərildi (${otpPanel.delivery.provider.toUpperCase()} → ${otpPanel.email})`
                : `OTP göndərilmədi (${otpPanel.delivery.provider}): ${otpPanel.delivery.error || 'SMTP xətası'}`}
            </div>
          )}
          <form onSubmit={handleVerifyOtp} className="flex flex-col sm:flex-row gap-2 items-end">
            <input
              type="text"
              placeholder="6 rəqəmli OTP"
              value={otpPanel.code}
              onChange={(e) => setOtpPanel({ ...otpPanel, code: e.target.value })}
              className="h-9 px-3 w-full sm:w-44 rounded-[10px] bg-[#2C2C2C] border border-[#444444] text-xs font-mono text-white"
              required
            />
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

      {roleTarget && (
        <Card className="p-5 border-2 border-[#DDF32C] space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold">
              ERP Rollarını İdarə Et — {roleTarget.fullName || roleTarget.email}
            </h4>
            <button type="button" onClick={() => setRoleTarget(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {roleTarget.roles.map((r, i) => (
              <div
                key={r.id || i}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[8px] bg-[#F2F2F7] dark:bg-[#1E1E1E] text-xs"
              >
                <Badge variant={r.role === 'ERP_BUSINESS_ADMIN' ? 'brand' : 'info'}>
                  {r.systemCode}:{r.role}
                </Badge>
                {r.tenantId && <span className="font-mono text-[#737373]">({r.tenantId})</span>}
                {r.id && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await accountsApi.removeAccountRole(roleTarget.uid, r.id!);
                        setRoleTarget({ ...roleTarget, roles: res.roles });
                        toast('success', 'Rol silindi');
                        await onRefresh();
                      } catch (err) {
                        toast('error', extractAccountsError(err));
                      }
                    }}
                    className="text-red-500"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <select
              value={addRoleCode}
              onChange={(e) => setAddRoleCode(e.target.value)}
              className="h-9 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs"
            >
              {erpRoles.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.name} ({r.code})
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Yeni Şirkət adı (opsional)"
              value={addCompanyName}
              onChange={(e) => setAddCompanyName(e.target.value)}
              className="h-9 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs"
            />
            <input
              type="text"
              placeholder="Tenant ID (məs: tenant-sirket)"
              value={addTenantId}
              onChange={(e) => setAddTenantId(e.target.value)}
              className="h-9 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs"
            />
            <Button
              size="sm"
              variant="primary"
              onClick={async () => {
                const cleanTid = addTenantId.trim();
                try {
                  const res = await accountsApi.addAccountRole(roleTarget.uid, {
                    systemCode: 'ERP',
                    role: addRoleCode,
                    tenantId: cleanTid,
                  });
                  let nextMeta = roleTarget.metadata;
                  if (cleanTid && addCompanyName.trim()) {
                    const prevCompanies =
                      roleTarget.metadata?.companies &&
                      typeof roleTarget.metadata.companies === 'object' &&
                      !Array.isArray(roleTarget.metadata.companies)
                        ? { ...(roleTarget.metadata.companies as Record<string, string>) }
                        : {};
                    prevCompanies[cleanTid] = addCompanyName.trim();
                    nextMeta = {
                      ...(roleTarget.metadata || {}),
                      companyName:
                        (typeof roleTarget.metadata?.companyName === 'string' &&
                          roleTarget.metadata.companyName.trim()) ||
                        addCompanyName.trim(),
                      companies: prevCompanies,
                    };
                    await accountsApi.updateAccount(roleTarget.uid, { metadata: nextMeta });
                  }
                  setRoleTarget({ ...roleTarget, roles: res.roles, metadata: nextMeta });
                  setAddTenantId('');
                  setAddCompanyName('');
                  toast('success', 'Yeni şirkət / ERP rolu əlavə edildi');
                  await onRefresh();
                } catch (err) {
                  toast('error', extractAccountsError(err));
                }
              }}
            >
              <Plus className="h-3.5 w-3.5 mr-1" />
              Rol / Şirkət Əlavə Et
            </Button>
          </div>
        </Card>
      )}

      {pwTarget && (
        <Card className="p-5 border-2 border-[#DDF32C] space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold">Şifrəni Sıfırla — {pwTarget.email}</h4>
            <button type="button" onClick={() => setPwTarget(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 items-end">
            <div className="flex-1">
              <Input label="Yeni şifrə" value={newPw} onChange={(e) => setNewPw(e.target.value)} />
            </div>
            <Button size="sm" variant="secondary" onClick={() => setNewPw(generateStrongPassword())}>
              Generasiya
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={async () => {
                try {
                  await accountsApi.resetAccountPassword(pwTarget.uid, newPw, true);
                  toast('success', 'Şifrə sıfırlandı');
                  setPwTarget(null);
                  setNewPw('');
                } catch (err) {
                  toast('error', extractAccountsError(err));
                }
              }}
            >
              Təsdiqlə
            </Button>
          </div>
        </Card>
      )}

      <Card className="p-6">
        <h3 className="text-base font-semibold mb-4">Bütün ERP Hesabları ({filtered.length})</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E6E6] dark:border-[#333333] text-xs uppercase text-[#737373]">
                <th className="py-2 pr-4">İstifadəçi</th>
                <th className="py-2 pr-4">ERP Rolları & Tenant</th>
                <th className="py-2 pr-4">Aktiv Servislər (1 ay)</th>
                <th className="py-2 pr-4">Yaradan</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2 text-right">Əməliyyatlar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
              {filtered.map((acc) => {
                const pendingOtp = !acc.isActive && !acc.emailVerified && !acc.deletedAt;
                const licenses = extractBusinessLicenses(acc.metadata);
                const mergedSvcs = mergeCatalogWithLegacyLicenses(serviceCatalog, licenses);
                const activeSvcs = computeActiveAllowedServices(licenses, new Date(), mergedSvcs);
                const earliestExp = activeSvcs
                  .map((id) => licenses[id]?.expiresAt)
                  .filter(Boolean)
                  .sort()[0];
                const creatorText =
                  acc.createdBy?.email ||
                  acc.createdByEmail ||
                  (acc.createdByType === 'SELF'
                    ? 'Özü qeydiyyat'
                    : acc.createdByType === 'SYSTEM'
                      ? 'Sistem'
                      : '—');
                return (
                <tr key={acc.uid} className="hover:bg-[#F2F2F7]/50 dark:hover:bg-[#1E1E1E]/40">
                  <td className="py-3 pr-4">
                    <p className="font-semibold">{acc.fullName || acc.username || '—'}</p>
                    <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">{acc.email || acc.phoneNumber}</p>
                    {acc.primaryEmail && acc.primaryEmail !== acc.email && (
                      <p className="text-[11px] text-[#737373]">Əsas: {acc.primaryEmail}</p>
                    )}
                  </td>
                  <td className="py-3 pr-4">
                    <div className="flex flex-wrap gap-1">
                      {acc.roles
                        .filter((r) => r.systemCode === 'ERP' || r.role === 'SUPER_ADMIN')
                        .map((r, i) => (
                          <Badge key={r.id || i} variant={r.role === 'ERP_BUSINESS_ADMIN' ? 'brand' : 'info'}>
                            {r.role}
                            {r.tenantId ? ` · ${r.tenantId}` : ''}
                          </Badge>
                        ))}
                    </div>
                  </td>
                  <td className="py-3 pr-4 text-xs">
                    <Badge variant={activeSvcs.length > 0 ? 'brand' : 'slate'}>
                      {activeSvcs.length} / {mergedSvcs.length} servis
                    </Badge>
                    {earliestExp && (
                      <p className="text-[10px] text-[#737373] mt-0.5">
                        Bitmə: {formatAzShortDate(earliestExp)}
                      </p>
                    )}
                  </td>
                  <td className="py-3 pr-4 text-xs text-[#666666] dark:text-[#B5B5B5]">
                    {creatorText}
                  </td>
                  <td className="py-3 pr-4">
                    <Badge variant={acc.isActive ? 'success' : pendingOtp ? 'warning' : 'danger'}>
                      {acc.isActive ? 'Aktiv' : pendingOtp ? 'OTP gözləyir' : 'Dayandırılıb'}
                    </Badge>
                  </td>
                  <td className="py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      {pendingOtp && (acc.primaryEmail || acc.email) && (
                        <button
                          type="button"
                          title="Qeydiyyat OTP-sini təsdiqlə / yenidən göndər"
                          onClick={() =>
                            setOtpPanel({
                              uid: acc.uid,
                              email: acc.primaryEmail || acc.email || '',
                              code: '',
                              label: acc.fullName || acc.email || '',
                            })
                          }
                          className="p-1.5 rounded-[8px] border border-[#DDF32C] bg-[#DDF32C]/20 hover:bg-[#DDF32C] hover:text-[#1E1E1E]"
                        >
                          <MailCheck className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        title="Rolları idarə et"
                        onClick={() => setRoleTarget(acc)}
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
                      <button
                        type="button"
                        title="Sessiyaları bağla"
                        onClick={async () => {
                          try {
                            const r = await accountsApi.revokeAccountSessions(acc.uid);
                            toast('success', `${r.revokedSessions} sessiya bağlandı`);
                          } catch (err) {
                            toast('error', extractAccountsError(err));
                          }
                        }}
                        className="p-1.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333]"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title={acc.isActive ? 'Dayandır' : 'Aktivləşdir'}
                        onClick={async () => {
                          try {
                            await accountsApi.updateAccount(acc.uid, { isActive: !acc.isActive });
                            toast('success', acc.isActive ? 'Hesab dayandırıldı' : 'Hesab aktivləşdirildi');
                            await onRefresh();
                          } catch (err) {
                            toast('error', extractAccountsError(err));
                          }
                        }}
                        className="p-1.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333]"
                      >
                        {acc.isActive ? (
                          <UserX className="h-3.5 w-3.5 text-amber-600" />
                        ) : (
                          <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                        )}
                      </button>
                      <button
                        type="button"
                        title="Sil"
                        onClick={async () => {
                          if (!window.confirm(`${acc.email} hesabını silmək istədiyinizə əminsiniz?`)) return;
                          try {
                            await accountsApi.deleteAccount(acc.uid);
                            toast('success', 'Hesab silindi');
                            await onRefresh();
                          } catch (err) {
                            toast('error', extractAccountsError(err));
                          }
                        }}
                        className="p-1.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-sm text-[#737373]">
                    ERP hesabı tapılmadı.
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

export default ErpUsersTab;
