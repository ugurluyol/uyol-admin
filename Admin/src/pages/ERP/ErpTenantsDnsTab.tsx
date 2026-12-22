import React, { useMemo, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  LogOut,
  MailCheck,
  MailPlus,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { accountsApi, extractAccountsError } from '../../api/accounts.api';
import { headlessMailApi } from '../../api/headlessMail.api';
import type { CentralAccount } from '../../types/accounts';

interface ErpTenantsDnsTabProps {
  erpAccounts: CentralAccount[];
  onRefresh: () => Promise<void>;
}

function slugifyTenant(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/ə/g, 'e')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  return cleaned ? `tenant-${cleaned}` : '';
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

export const ErpTenantsDnsTab: React.FC<ErpTenantsDnsTabProps> = ({
  erpAccounts,
  onRefresh,
}) => {
  const { toast } = useToast();

  // Create Business Admin (ERP_BUSINESS_ADMIN) form
  const [mode, setMode] = useState<'create' | 'invite'>('create');
  const [companyName, setCompanyName] = useState('');
  const [tenantId, setTenantId] = useState('');
  const [tenantManuallyEdited, setTenantManuallyEdited] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [primaryEmail, setPrimaryEmail] = useState('');
  const [username, setUsername] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [createMailbox, setCreateMailbox] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Created credentials/invite + OTP banner
  const [createdResult, setCreatedResult] = useState<{
    companyName: string;
    tenantId: string;
    email: string;
    primaryEmail?: string;
    password?: string;
    inviteUrl?: string;
    mailboxCreated?: boolean;
    verificationRequired?: boolean;
    otpCode?: string;
    otpVerified?: boolean;
  } | null>(null);
  const [otpBusy, setOtpBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Search & Reset password
  const [search, setSearch] = useState('');
  const [pwTarget, setPwTarget] = useState<CentralAccount | null>(null);
  const [resetPw, setResetPw] = useState('');
  const [resettingPw, setResettingPw] = useState(false);

  const businessAdmins = useMemo(() => {
    const q = search.trim().toLowerCase();
    return erpAccounts
      .filter((a) =>
        a.roles.some(
          (r) =>
            r.systemCode === 'ERP' &&
            (r.role === 'ERP_BUSINESS_ADMIN' || r.role === 'ERP_ADMIN'),
        ),
      )
      .filter((a) => {
        if (!q) return true;
        const company = String(a.metadata?.companyName || '').toLowerCase();
        const tid = a.roles.find((r) => r.systemCode === 'ERP')?.tenantId?.toLowerCase() || '';
        return (
          company.includes(q) ||
          tid.includes(q) ||
          (a.email || '').toLowerCase().includes(q) ||
          (a.fullName || '').toLowerCase().includes(q)
        );
      });
  }, [erpAccounts, search]);

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast('success', 'Kopyalandı');
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      toast('error', 'Kopyalamaq mümkün olmadı');
    }
  };

  const handleCompanyChange = (val: string) => {
    setCompanyName(val);
    if (!tenantManuallyEdited) {
      setTenantId(slugifyTenant(val));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedTenant = (tenantId.trim() || slugifyTenant(companyName)).trim();
    if (!companyName.trim() || !resolvedTenant || !email.trim()) {
      toast('error', 'Şirkət adı, Tenant ID və E-poçt ünvanı mütləqdir');
      return;
    }

    setSubmitting(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const cleanPrimaryEmail = (primaryEmail.trim() || cleanEmail).toLowerCase();

      if (mode === 'create') {
        if (password.length < 8) {
          toast('error', 'Şifrə minimum 8 simvol, böyük/kiçik hərf və rəqəmdən ibarət olmalıdır');
          setSubmitting(false);
          return;
        }

        const acc = await accountsApi.createAccount({
          email: cleanEmail,
          primaryEmail: cleanPrimaryEmail,
          username: username.trim() || undefined,
          phoneNumber: phoneNumber.trim() || undefined,
          password,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          isActive: true,
          isVerified: true,
          metadata: {
            companyName: companyName.trim(),
            tenantId: resolvedTenant,
            tier: 'business',
          },
          roles: [
            {
              systemCode: 'ERP',
              role: 'ERP_BUSINESS_ADMIN',
              tenantId: resolvedTenant,
            },
          ],
        });

        let mailboxCreated = false;
        if (createMailbox && cleanEmail.endsWith('@uyol.app')) {
          try {
            await headlessMailApi.createAdminMailbox({
              address: cleanEmail,
              mailbox_type: 'personal',
              external_account_id: acc.uid,
              display_name: `${firstName.trim()} ${lastName.trim()}`.trim() || companyName.trim(),
              quota_mb: 5120,
            });
            mailboxCreated = true;
          } catch {
            // Mailbox may auto-provision on first mail login
          }
        }

        setCreatedResult({
          companyName: companyName.trim(),
          tenantId: resolvedTenant,
          email: cleanEmail,
          primaryEmail: acc.targetEmail || cleanPrimaryEmail,
          password,
          mailboxCreated,
          verificationRequired: Boolean(acc.verificationRequired),
          otpCode: acc.devOtp || '',
          otpVerified: !acc.verificationRequired,
        });
        toast(
          acc.verificationRequired ? 'info' : 'success',
          acc.verificationRequired
            ? `Biznes Admin yaradıldı! Aktivləşdirmək üçün ${acc.targetEmail || cleanPrimaryEmail} ünvanına göndərilən 6 rəqəmli OTP təsdiqlənməlidir.`
            : `Şirkət Biznes Admin hesabı yaradıldı (${cleanEmail})`,
        );
      } else {
        const inv = await accountsApi.inviteAccount({
          email: cleanEmail,
          phoneNumber: phoneNumber.trim() || undefined,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          roles: [
            {
              systemCode: 'ERP',
              role: 'ERP_BUSINESS_ADMIN',
              tenantId: resolvedTenant,
            },
          ],
        });
        const inviteUrl = inv.inviteToken
          ? `${window.location.origin}/accept-invite?token=${inv.inviteToken}`
          : undefined;
        setCreatedResult({
          companyName: companyName.trim(),
          tenantId: resolvedTenant,
          email: cleanEmail,
          inviteUrl,
        });
        toast('success', `Biznes Admin dəvəti yaradıldı (${cleanEmail})`);
      }

      setCompanyName('');
      setTenantId('');
      setTenantManuallyEdited(false);
      setFirstName('');
      setLastName('');
      setEmail('');
      setPrimaryEmail('');
      setUsername('');
      setPhoneNumber('');
      setPassword('');
      await onRefresh();
    } catch (err) {
      toast('error', extractAccountsError(err, 'Biznes Admin hesabı yaradılmadı'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyBusinessOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createdResult?.primaryEmail || !createdResult.otpCode?.trim()) return;
    setOtpBusy(true);
    try {
      await accountsApi.verifyRegistrationOtp(createdResult.primaryEmail, createdResult.otpCode.trim());
      setCreatedResult((prev) =>
        prev ? { ...prev, otpVerified: true, verificationRequired: false } : prev,
      );
      toast('success', `OTP təsdiqləndi! ${createdResult.companyName} Biznes Admin hesabı aktivdir.`);
      await onRefresh();
    } catch (err) {
      toast('error', extractAccountsError(err, 'OTP kodu yanlışdır və ya vaxtı bitib'));
    } finally {
      setOtpBusy(false);
    }
  };

  const handleResendBusinessOtp = async () => {
    if (!createdResult?.primaryEmail) return;
    setOtpBusy(true);
    try {
      const res = await accountsApi.resendRegistrationOtp(createdResult.primaryEmail);
      if (res.devOtp) {
        setCreatedResult((prev) => (prev ? { ...prev, otpCode: res.devOtp || '' } : prev));
      }
      toast('success', `Yeni 6 rəqəmli OTP kodu göndərildi (${res.targetEmail})`);
    } catch (err) {
      toast('error', extractAccountsError(err, 'OTP yenidən göndərilmədi'));
    } finally {
      setOtpBusy(false);
    }
  };

  const handleToggleActive = async (acc: CentralAccount) => {
    try {
      await accountsApi.updateAccount(acc.uid, { isActive: !acc.isActive });
      toast('success', acc.isActive ? 'Biznes Admin dayandırıldı' : 'Biznes Admin aktivləşdirildi');
      await onRefresh();
    } catch (err) {
      toast('error', extractAccountsError(err));
    }
  };

  const handleRevokeSessions = async (acc: CentralAccount) => {
    try {
      const res = await accountsApi.revokeAccountSessions(acc.uid);
      toast('success', `${res.revokedSessions} aktiv sessiya bağlandı`);
    } catch (err) {
      toast('error', extractAccountsError(err));
    }
  };

  const handleResetPw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwTarget || resetPw.length < 8) {
      toast('error', 'Yeni şifrə min. 8 simvol, böyük/kiçik hərf və rəqəm olmalıdır');
      return;
    }
    setResettingPw(true);
    try {
      await accountsApi.resetAccountPassword(pwTarget.uid, resetPw, true);
      toast('success', `${pwTarget.email} şifrəsi sıfırlandı`);
      setPwTarget(null);
      setResetPw('');
    } catch (err) {
      toast('error', extractAccountsError(err));
    } finally {
      setResettingPw(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Create Company Business Admin (ERP_BUSINESS_ADMIN via accounts.uyol.app) */}
      <Card className="p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
              <Building2 className="h-4 w-4" />
              Şirkət üçün Biznes Admin Hesabı Aç (`ERP_BUSINESS_ADMIN`)
            </h3>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
              Hesab birbaşa <strong>accounts.uyol.app</strong> mərkəzində <code>ERP_BUSINESS_ADMIN</code> rolu və unikal şirkət <code>tenantId</code>-si ilə yaradılır. Biznes admin öz şirkətinin ERP əməkdaşlarını idarə edə bilir.
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setMode('create')}
              className={`px-3 py-1.5 rounded-[10px] text-xs font-semibold ${
                mode === 'create'
                  ? 'bg-[#DDF32C] text-[#1E1E1E]'
                  : 'bg-[#F2F2F7] dark:bg-[#1E1E1E] text-[#666666] dark:text-[#CCCCCC]'
              }`}
            >
              Birbaşa Yarat
            </button>
            <button
              type="button"
              onClick={() => setMode('invite')}
              className={`px-3 py-1.5 rounded-[10px] text-xs font-semibold ${
                mode === 'invite'
                  ? 'bg-[#DDF32C] text-[#1E1E1E]'
                  : 'bg-[#F2F2F7] dark:bg-[#1E1E1E] text-[#666666] dark:text-[#CCCCCC]'
              }`}
            >
              Dəvət Linki Göndər
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Input
            label="Şirkət adı *"
            placeholder="məs: AzLogistika MMC"
            value={companyName}
            onChange={(e) => handleCompanyChange(e.target.value)}
            required
          />
          <Input
            label="Şirkət Tenant ID *"
            placeholder="tenant-azlogistika"
            value={tenantId}
            onChange={(e) => {
              setTenantId(e.target.value);
              setTenantManuallyEdited(true);
            }}
            required
          />
          <Input
            label="Biznes Admin E-poçtu *"
            type="email"
            placeholder="owner@uyol.app və ya info@sirket.az"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <Input
            label="Ad *"
            placeholder="Ad"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            required
          />
          <Input
            label="Soyad"
            placeholder="Soyad"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
          />
          <Input
            label="Telefon nömrəsi"
            placeholder="+994501234567"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
          />

          {mode === 'create' && (
            <>
              <Input
                label="Əsas E-poçt (primaryEmail — OTP & bərpa)"
                type="email"
                placeholder="Boş buraxılsa biznes admin e-poçtu götürülür"
                value={primaryEmail}
                onChange={(e) => setPrimaryEmail(e.target.value)}
              />
              <Input
                label="İstifadəçi adı (istəyə bağlı)"
                placeholder="məs: azlogistika.admin"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[#3A3A3A] dark:text-[#CCCCCC]">
                    İlkin Şifrə * (min. 8 simvol)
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
                  placeholder="Güclü şifrə"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
              <div className="md:col-span-3 flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs text-[#3A3A3A] dark:text-[#CCCCCC] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createMailbox}
                    onChange={(e) => setCreateMailbox(e.target.checked)}
                  />
                  `@uyol.app` ünvanı üçün poçt qutusu aç
                </label>
                <span className="text-[11px] text-[#737373]">
                  Qeyd: `ERP_BUSINESS_ADMIN` hesabı yaradıldıqda `primaryEmail`-ə 6 rəqəmli aktivləşdirmə OTP kodu göndərilir.
                </span>
              </div>
            </>
          )}

          <div className="md:col-span-3 flex justify-end">
            <Button type="submit" variant="primary" isLoading={submitting}>
              {mode === 'create' ? (
                <>
                  <Plus className="h-4 w-4 mr-1.5" />
                  Biznes Admin Hesabı Yarat
                </>
              ) : (
                <>
                  <MailPlus className="h-4 w-4 mr-1.5" />
                  72 Saatlıq Biznes Admin Dəvəti Yarat
                </>
              )}
            </Button>
          </div>
        </form>

        {/* Created Result Banner */}
        {createdResult && (
          <div className="p-4 rounded-[10px] bg-[#1E1E1E] text-white space-y-2 border border-[#DDF32C]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#DDF32C]">
                Biznes Admin Hazırdır — {createdResult.companyName} ({createdResult.tenantId})
              </span>
              <button type="button" onClick={() => setCreatedResult(null)}>
                <X className="h-4 w-4 text-[#CCCCCC]" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
              <div className="p-2.5 rounded bg-[#2C2C2C] flex items-center justify-between gap-2">
                <span className="truncate">E-poçt: {createdResult.email}</span>
                <button
                  type="button"
                  onClick={() => copyText(createdResult.email, 'res-email')}
                  className="text-[#DDF32C]"
                >
                  {copiedKey === 'res-email' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              </div>
              {createdResult.password && (
                <div className="p-2.5 rounded bg-[#2C2C2C] flex items-center justify-between gap-2">
                  <span className="truncate">Şifrə: {createdResult.password}</span>
                  <button
                    type="button"
                    onClick={() => copyText(createdResult.password!, 'res-pw')}
                    className="text-[#DDF32C]"
                  >
                    {copiedKey === 'res-pw' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                </div>
              )}
            </div>
            {createdResult.inviteUrl && (
              <div className="flex items-center gap-2">
                <code className="flex-1 px-3 py-1.5 rounded bg-[#2C2C2C] text-xs break-all">
                  {createdResult.inviteUrl}
                </code>
                <Button size="sm" variant="primary" onClick={() => copyText(createdResult.inviteUrl!, 'res-inv')}>
                  <Copy className="h-3.5 w-3.5 mr-1" />
                  Linki Kopyala
                </Button>
              </div>
            )}
            {createdResult.verificationRequired && createdResult.primaryEmail && (
              <form
                onSubmit={handleVerifyBusinessOtp}
                className="pt-2.5 mt-2 border-t border-white/15 flex flex-col sm:flex-row items-end gap-2"
              >
                <div className="flex-1 text-xs text-[#CCCCCC]">
                  <p className="font-semibold text-[#DDF32C]">
                    OTP Təsdiqi Gözləyir ({createdResult.primaryEmail})
                  </p>
                  <p className="text-[11px] mt-0.5">
                    6 rəqəmli qeydiyyat OTP kodunu daxil edin ki, hesab dərhal aktivləşsin (`isActive: true`).
                  </p>
                </div>
                <input
                  type="text"
                  placeholder="6 rəqəmli OTP"
                  value={createdResult.otpCode || ''}
                  onChange={(e) =>
                    setCreatedResult((prev) => (prev ? { ...prev, otpCode: e.target.value } : prev))
                  }
                  className="h-9 px-3 w-36 rounded-[10px] bg-[#2C2C2C] border border-[#444444] text-xs font-mono text-white"
                  required
                />
                <Button type="button" size="sm" variant="secondary" isLoading={otpBusy} onClick={handleResendBusinessOtp}>
                  <RefreshCw className="h-3.5 w-3.5 mr-1" />
                  Yenidən Göndər
                </Button>
                <Button type="submit" size="sm" variant="primary" isLoading={otpBusy}>
                  <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                  Aktivləşdir
                </Button>
              </form>
            )}
            {createdResult.otpVerified && !createdResult.inviteUrl && (
              <p className="text-xs text-emerald-400 flex items-center gap-1.5 pt-1">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Hesab aktivdir və girişə hazırdır.
              </p>
            )}
          </div>
        )}
      </Card>

      {/* Reset Password Inline Card */}
      {pwTarget && (
        <Card className="p-5 border-2 border-[#DDF32C] space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold">
              Şifrəni Sıfırla — {pwTarget.fullName || pwTarget.email}
            </h4>
            <button type="button" onClick={() => setPwTarget(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
          <form onSubmit={handleResetPw} className="flex flex-col sm:flex-row gap-3 items-end">
            <div className="flex-1">
              <Input
                label="Yeni şifrə (min. 8 simvol, böyük/kiçik + rəqəm)"
                value={resetPw}
                onChange={(e) => setResetPw(e.target.value)}
                required
              />
            </div>
            <Button type="button" size="sm" variant="secondary" onClick={() => setResetPw(generateStrongPassword())}>
              <Sparkles className="h-3.5 w-3.5 mr-1" />
              Generasiya
            </Button>
            <Button type="submit" size="sm" variant="primary" isLoading={resettingPw}>
              Təsdiqlə
            </Button>
          </form>
        </Card>
      )}

      {/* Business Admins & Companies Table */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2]">
              Şirkət Biznes Adminləri ({businessAdmins.length})
            </h3>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
              `accounts.uyol.app` üzərindəki bütün `ERP_BUSINESS_ADMIN` və `ERP_ADMIN` hesabları
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Şirkət, tenant və ya e-poçt..."
                className="h-9 pl-8 pr-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs"
              />
            </div>
            <Button size="sm" variant="secondary" onClick={onRefresh}>
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E6E6] dark:border-[#333333] text-xs uppercase text-[#737373]">
                <th className="py-2.5 pr-4">Şirkət / Tenant ID</th>
                <th className="py-2.5 pr-4">Biznes Admin</th>
                <th className="py-2.5 pr-4">ERP Rolu</th>
                <th className="py-2.5 pr-4">Yaradan</th>
                <th className="py-2.5 pr-4">Status</th>
                <th className="py-2.5 pr-4">Son Giriş</th>
                <th className="py-2.5 text-right">Əməliyyatlar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
              {businessAdmins.map((acc) => {
                const erpRole = acc.roles.find((r) => r.systemCode === 'ERP');
                const compName = String(acc.metadata?.companyName || erpRole?.tenantId || '—');
                const pendingOtp = !acc.isActive && !acc.emailVerified && !acc.deletedAt;
                const creatorLabel =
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
                      <p className="font-semibold text-[#333333] dark:text-[#F2F2F2]">{compName}</p>
                      <p className="text-xs font-mono text-[#737373]">{erpRole?.tenantId || 'global'}</p>
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-[#333333] dark:text-[#F2F2F2]">
                        {acc.fullName || acc.username || '—'}
                      </p>
                      <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
                        {acc.email || acc.phoneNumber}
                      </p>
                      {acc.primaryEmail && acc.primaryEmail !== acc.email && (
                        <p className="text-[11px] text-[#737373]">Əsas: {acc.primaryEmail}</p>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      <Badge variant={erpRole?.role === 'ERP_BUSINESS_ADMIN' ? 'brand' : 'info'}>
                        {erpRole?.role || 'ERP_BUSINESS_ADMIN'}
                      </Badge>
                    </td>
                    <td className="py-3 pr-4 text-xs text-[#666666] dark:text-[#B5B5B5]">
                      {creatorLabel}
                    </td>
                    <td className="py-3 pr-4">
                      <Badge variant={acc.isActive ? 'success' : pendingOtp ? 'warning' : 'danger'}>
                        {acc.isActive ? 'Aktiv' : pendingOtp ? 'OTP gözləyir' : 'Dayandırılıb'}
                      </Badge>
                    </td>
                    <td className="py-3 pr-4 text-xs text-[#666666] dark:text-[#B5B5B5]">
                      {formatDate(acc.lastLoginAt)}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {pendingOtp && (acc.primaryEmail || acc.email) && (
                          <button
                            type="button"
                            title="Qeydiyyat OTP-sini təsdiqlə / yenidən göndər"
                            onClick={() =>
                              setCreatedResult({
                                companyName: compName,
                                tenantId: erpRole?.tenantId || 'global',
                                email: acc.email || '',
                                primaryEmail: acc.primaryEmail || acc.email || '',
                                verificationRequired: true,
                                otpCode: '',
                                otpVerified: false,
                              })
                            }
                            className="p-1.5 rounded-[8px] border border-[#DDF32C] bg-[#DDF32C]/20 hover:bg-[#DDF32C] hover:text-[#1E1E1E]"
                          >
                            <MailCheck className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          title="Şifrəni sıfırla"
                          onClick={() => {
                            setPwTarget(acc);
                            setResetPw('');
                          }}
                          className="p-1.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] hover:bg-[#DDF32C] hover:text-[#1E1E1E]"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Sessiyaları ləğv et"
                          onClick={() => handleRevokeSessions(acc)}
                          className="p-1.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] hover:bg-[#F2F2F2]"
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
                      </div>
                    </td>
                  </tr>
                );
              })}
              {businessAdmins.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-sm text-[#737373]">
                    Hələ şirkət biznes admin hesabı yaradılmayıb. Yuxarıdakı formdan ilk biznes admini açın.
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

export default ErpTenantsDnsTab;
