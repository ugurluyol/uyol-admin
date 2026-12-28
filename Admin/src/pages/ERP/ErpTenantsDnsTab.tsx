import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Landmark,
  Layers,
  LogOut,
  MailCheck,
  MailPlus,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Badge from '../../components/ui/Badge';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { accountsApi, extractAccountsError, formatDeliveryFeedback } from '../../api/accounts.api';
import { headlessMailApi } from '../../api/headlessMail.api';
import type {
  BusinessServiceLicenseMap,
  ErpPlatformService,
  ErpServiceCatalogResult,
} from '../../types/erp';
import {
  DEFAULT_BUSINESS_SERVICES,
  addOneMonth,
  buildBusinessServiceMetadata,
  buildOneMonthLicense,
  computeActiveAllowedServices,
  extendLicenseOneMonth,
  extractBusinessLicenses,
  formatAzShortDate,
  getServiceLicenseStatus,
  getServiceShortName,
  mergeCatalogWithLegacyLicenses,
} from '../../utils/businessServices';
import type { CentralAccount, CentralDeliveryResult } from '../../types/accounts';
import { erpPlatformApi } from '../../api/erpPlatform.api';
import {
  formatTenantEntitiesBadgeText,
  type ErpPlatformCompaniesOverviewResponse,
  type ErpTenantEntitiesSummary,
} from '../../types/erpPlatform';
import TenantLegalEntitiesDrawer from './TenantLegalEntitiesDrawer';

interface ErpTenantsDnsTabProps {
  erpAccounts: CentralAccount[];
  serviceCatalog: ErpPlatformService[];
  catalogResult: ErpServiceCatalogResult | null;
  syncingCatalog: boolean;
  onSyncCatalog: () => void;
  onRefresh: () => Promise<void>;
  onOpenConnectAccounts?: () => void;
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

function getAccountCompanies(acc: CentralAccount): { tenantId: string; companyName: string; role: string }[] {
  const metaCompanies =
    acc.metadata?.companies &&
    typeof acc.metadata.companies === 'object' &&
    !Array.isArray(acc.metadata.companies)
      ? (acc.metadata.companies as Record<string, string>)
      : {};
  const fallbackName = typeof acc.metadata?.companyName === 'string' ? acc.metadata.companyName.trim() : '';

  const erpRoles = acc.roles.filter((r) => r.systemCode === 'ERP');
  const seen = new Set<string>();
  const list: { tenantId: string; companyName: string; role: string }[] = [];

  for (const r of erpRoles) {
    const tid = (r.tenantId || '').trim();
    const key = tid.toLowerCase() || 'global';
    if (seen.has(key)) continue;
    seen.add(key);
    const mappedName =
      (tid && (metaCompanies[tid] || metaCompanies[key])) ||
      (list.length === 0 && fallbackName ? fallbackName : '') ||
      tid ||
      'global';
    list.push({
      tenantId: tid || 'global',
      companyName: mappedName,
      role: r.role,
    });
  }

  for (const [tid, cname] of Object.entries(metaCompanies)) {
    const cleanTid = tid.trim();
    const key = cleanTid.toLowerCase();
    if (!cleanTid || seen.has(key)) continue;
    seen.add(key);
    list.push({
      tenantId: cleanTid,
      companyName: String(cname || cleanTid),
      role: 'ERP_BUSINESS_ADMIN',
    });
  }

  return list;
}

export const ErpTenantsDnsTab: React.FC<ErpTenantsDnsTabProps> = ({
  erpAccounts,
  serviceCatalog,
  catalogResult,
  syncingCatalog,
  onSyncCatalog,
  onRefresh,
  onOpenConnectAccounts,
}) => {
  const { user } = useAuth();
  const { toast } = useToast();
  const formCardRef = useRef<HTMLDivElement | null>(null);

  // Create Business Admin (ERP_BUSINESS_ADMIN) or Attach Company to Existing User
  const [mode, setMode] = useState<'create' | 'existing' | 'invite'>('create');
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
  const [selectedServices, setSelectedServices] = useState<string[]>(DEFAULT_BUSINESS_SERVICES);
  const [submitting, setSubmitting] = useState(false);

  // Existing User Picker (assign a new company to an already registered accounts.uyol.app user)
  const [existingSearch, setExistingSearch] = useState('');
  const [existingCandidates, setExistingCandidates] = useState<CentralAccount[]>([]);
  const [searchingExisting, setSearchingExisting] = useState(false);
  const [selectedExistingUser, setSelectedExistingUser] = useState<CentralAccount | null>(null);
  const [existingAssignRole, setExistingAssignRole] = useState<'ERP_BUSINESS_ADMIN' | 'ERP_ADMIN'>('ERP_BUSINESS_ADMIN');
  const [conflictExistingUser, setConflictExistingUser] = useState<{
    email: string;
    account?: CentralAccount | null;
  } | null>(null);

  // Business Service Access Manager (1-month per-service licenses)
  const [serviceTarget, setServiceTarget] = useState<CentralAccount | null>(null);
  const [draftLicenses, setDraftLicenses] = useState<BusinessServiceLicenseMap>({});
  const [syncToTenantUsers, setSyncToTenantUsers] = useState(true);
  const [savingServices, setSavingServices] = useState(false);

  // Created credentials/invite + OTP banner
  const [createdResult, setCreatedResult] = useState<{
    uid?: string;
    companyName: string;
    tenantId: string;
    email: string;
    primaryEmail?: string;
    password?: string;
    inviteUrl?: string;
    mailboxCreated?: boolean;
    verificationRequired?: boolean;
    delivery?: CentralDeliveryResult;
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

  // Read-only Multi-Company (Holding Legal Entities / MMC) overview
  const [companiesOverview, setCompaniesOverview] =
    useState<ErpPlatformCompaniesOverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [entitiesTarget, setEntitiesTarget] = useState<{
    tenantId: string;
    companyName: string;
    initialSummary?: ErpTenantEntitiesSummary | null;
  } | null>(null);

  const loadCompaniesOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const res = await erpPlatformApi.getCompaniesPlatformOverview();
      setCompaniesOverview(res);
    } catch {
      // Non-blocking: tenant list remains usable even if logistics overview is temporarily unreachable
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    void loadCompaniesOverview();
  }, [loadCompaniesOverview]);

  // Live search across ALL accounts.uyol.app users when attaching a company to an existing user
  useEffect(() => {
    if (mode !== 'existing') return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearchingExisting(true);
      try {
        const res = await accountsApi.listAccounts({
          search: existingSearch.trim() || undefined,
          limit: 40,
        });
        if (!cancelled) {
          setExistingCandidates((res.items || []).filter((a) => !a.deletedAt));
        }
      } catch {
        if (!cancelled) {
          const q = existingSearch.trim().toLowerCase();
          setExistingCandidates(
            erpAccounts.filter(
              (a) =>
                !a.deletedAt &&
                (!q ||
                  (a.email || '').toLowerCase().includes(q) ||
                  (a.fullName || '').toLowerCase().includes(q) ||
                  (a.username || '').toLowerCase().includes(q)),
            ),
          );
        }
      } finally {
        if (!cancelled) setSearchingExisting(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [mode, existingSearch, erpAccounts]);

  const selectExistingUserForCompany = useCallback(
    (acc: CentralAccount, keepCompanyFields = false) => {
      setMode('existing');
      setSelectedExistingUser(acc);
      setConflictExistingUser(null);
      if (!keepCompanyFields) {
        setCompanyName('');
        setTenantId('');
        setTenantManuallyEdited(false);
      }
      const existingLicenses = extractBusinessLicenses(acc.metadata);
      const existingActive = computeActiveAllowedServices(existingLicenses, new Date(), serviceCatalog);
      setSelectedServices(
        existingActive.length > 0
          ? existingActive
          : DEFAULT_BUSINESS_SERVICES.filter((id) => serviceCatalog.some((s) => s.id === id)),
      );
      formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [serviceCatalog],
  );

  const tenantEntitiesMap = useMemo(() => {
    const map: Record<string, ErpTenantEntitiesSummary> = {};
    for (const item of companiesOverview?.tenants || []) {
      const key = (item.tenant_id || '').trim().toLowerCase();
      if (key) map[key] = item;
    }
    return map;
  }, [companiesOverview]);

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
        const extraCompanies = Object.values(
          (a.metadata?.companies && typeof a.metadata.companies === 'object'
            ? (a.metadata.companies as Record<string, string>)
            : {}) || {},
        )
          .join(' ')
          .toLowerCase();
        const tids = a.roles
          .filter((r) => r.systemCode === 'ERP')
          .map((r) => (r.tenantId || '').toLowerCase())
          .join(' ');
        return (
          company.includes(q) ||
          extraCompanies.includes(q) ||
          tids.includes(q) ||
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
    setConflictExistingUser(null);
    const resolvedTenant = (tenantId.trim() || slugifyTenant(companyName)).trim();

    if (mode === 'existing') {
      if (!selectedExistingUser) {
        toast('error', 'Zəhmət olmasa əvvəlcə mövcud istifadəçini seçin');
        return;
      }
      if (!companyName.trim() || !resolvedTenant) {
        toast('error', 'Yeni şirkət adı və Tenant ID mütləqdir');
        return;
      }

      const alreadyHasExact = selectedExistingUser.roles.some(
        (r) =>
          r.systemCode === 'ERP' &&
          r.role === existingAssignRole &&
          (r.tenantId || '').trim().toLowerCase() === resolvedTenant.toLowerCase(),
      );
      if (alreadyHasExact) {
        toast(
          'error',
          `Bu istifadəçidə «${resolvedTenant}» şirkəti (${existingAssignRole}) artıq mövcuddur.`,
        );
        return;
      }

      setSubmitting(true);
      try {
        await accountsApi.addAccountRole(selectedExistingUser.uid, {
          systemCode: 'ERP',
          role: existingAssignRole,
          tenantId: resolvedTenant,
        });

        const now = new Date();
        const existingLicenses = extractBusinessLicenses(selectedExistingUser.metadata);
        const mergedLicenses: BusinessServiceLicenseMap = { ...existingLicenses };
        for (const svcId of selectedServices) {
          const curStatus = getServiceLicenseStatus(mergedLicenses[svcId], now).state;
          if (curStatus !== 'active' && curStatus !== 'expiring_soon') {
            const svcDef = serviceCatalog.find((s) => s.id === svcId);
            mergedLicenses[svcId] = buildOneMonthLicense(
              svcId,
              user?.email,
              now,
              svcDef?.defaultDurationMonths || 1,
            );
          }
        }

        const prevCompanies =
          selectedExistingUser.metadata?.companies &&
          typeof selectedExistingUser.metadata.companies === 'object' &&
          !Array.isArray(selectedExistingUser.metadata.companies)
            ? { ...(selectedExistingUser.metadata.companies as Record<string, string>) }
            : {};

        const prevSingleTenant =
          selectedExistingUser.roles.find((r) => r.systemCode === 'ERP' && r.tenantId)?.tenantId ||
          (typeof selectedExistingUser.metadata?.tenantId === 'string'
            ? selectedExistingUser.metadata.tenantId
            : '');
        const prevSingleName =
          typeof selectedExistingUser.metadata?.companyName === 'string'
            ? selectedExistingUser.metadata.companyName.trim()
            : '';
        if (prevSingleTenant && prevSingleName && !prevCompanies[prevSingleTenant]) {
          prevCompanies[prevSingleTenant] = prevSingleName;
        }
        prevCompanies[resolvedTenant] = companyName.trim();

        const updatedMeta = buildBusinessServiceMetadata(
          {
            ...(selectedExistingUser.metadata || {}),
            companyName: prevSingleName || companyName.trim(),
            tenantId: prevSingleTenant || resolvedTenant,
            companies: prevCompanies,
            tier: 'business',
          },
          mergedLicenses,
          user?.email,
          now,
          mergeCatalogWithLegacyLicenses(serviceCatalog, mergedLicenses),
        );

        await accountsApi.updateAccount(selectedExistingUser.uid, { metadata: updatedMeta });

        setCreatedResult({
          uid: selectedExistingUser.uid,
          companyName: companyName.trim(),
          tenantId: resolvedTenant,
          email: selectedExistingUser.email || selectedExistingUser.username || selectedExistingUser.uid,
          primaryEmail: selectedExistingUser.primaryEmail || selectedExistingUser.email || undefined,
          otpVerified: true,
          verificationRequired: false,
        });

        toast(
          'success',
          `«${companyName.trim()}» (${resolvedTenant}) mövcud istifadəçiyə (${selectedExistingUser.email || selectedExistingUser.fullName}) əlavə edildi!`,
        );

        setCompanyName('');
        setTenantId('');
        setTenantManuallyEdited(false);
        setSelectedExistingUser(null);
        await onRefresh();
        void loadCompaniesOverview();
      } catch (err) {
        toast('error', extractAccountsError(err, 'Mövcud istifadəçiyə yeni şirkət əlavə edilmədi'));
      } finally {
        setSubmitting(false);
      }
      return;
    }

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

        const now = new Date();
        const initialLicenses: BusinessServiceLicenseMap = {};
        for (const svcId of selectedServices) {
          const svcDef = serviceCatalog.find((s) => s.id === svcId);
          initialLicenses[svcId] = buildOneMonthLicense(
            svcId,
            user?.email,
            now,
            svcDef?.defaultDurationMonths || 1,
          );
        }
        const businessMeta = buildBusinessServiceMetadata(
          {
            companyName: companyName.trim(),
            tenantId: resolvedTenant,
            companies: { [resolvedTenant]: companyName.trim() },
            tier: 'business',
          },
          initialLicenses,
          user?.email,
          now,
          serviceCatalog,
        );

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
          metadata: businessMeta,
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
          uid: acc.uid,
          companyName: companyName.trim(),
          tenantId: resolvedTenant,
          email: cleanEmail,
          primaryEmail: acc.targetEmail || cleanPrimaryEmail,
          password,
          mailboxCreated,
          verificationRequired: Boolean(acc.verificationRequired),
          delivery: acc.delivery,
          otpCode: acc.devOtp || '',
          otpVerified: !acc.verificationRequired,
        });
        if (acc.verificationRequired) {
          const fb = formatDeliveryFeedback(
            acc.delivery,
            acc.targetEmail || cleanPrimaryEmail,
            'Biznes Admin yaradıldı və 6 rəqəmli OTP göndərildi',
          );
          toast(fb.ok ? 'info' : 'error', fb.message);
        } else {
          toast('success', `Şirkət Biznes Admin hesabı yaradıldı (${cleanEmail})`);
        }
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
      setSelectedServices(DEFAULT_BUSINESS_SERVICES);
      await onRefresh();
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 409 && email.trim()) {
        const cleanEmail = email.trim().toLowerCase();
        try {
          const foundRes = await accountsApi.listAccounts({ search: cleanEmail, limit: 10 });
          const matched =
            (foundRes.items || []).find(
              (a) =>
                (a.email || '').toLowerCase() === cleanEmail ||
                (a.primaryEmail || '').toLowerCase() === cleanEmail,
            ) || foundRes.items?.[0] || null;
          setConflictExistingUser({ email: cleanEmail, account: matched });
        } catch {
          setConflictExistingUser({ email: cleanEmail, account: null });
        }
        toast(
          'info',
          `«${cleanEmail}» artıq mövcuddur — mövcud istifadəçiyə yeni şirkət əlavə etmək rejiminə keçə bilərsiniz.`,
        );
      } else {
        toast('error', extractAccountsError(err, 'Biznes Admin hesabı yaradılmadı'));
      }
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
    if (!createdResult || (!createdResult.uid && !createdResult.primaryEmail)) return;
    setOtpBusy(true);
    try {
      const res = createdResult.uid
        ? await accountsApi.adminResendAccountOtp(createdResult.uid)
        : await accountsApi.resendRegistrationOtp(createdResult.primaryEmail!);
      setCreatedResult((prev) =>
        prev
          ? {
              ...prev,
              primaryEmail: res.targetEmail || prev.primaryEmail,
              otpCode: res.devOtp || prev.otpCode,
              delivery: res.delivery,
            }
          : prev,
      );
      const fb = formatDeliveryFeedback(
        res.delivery,
        res.targetEmail || createdResult.primaryEmail,
        'Yeni 6 rəqəmli OTP kodu göndərildi',
      );
      toast(fb.ok ? 'success' : 'error', fb.message);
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

  // --- Business Service Access (1-Month License) Handlers ---
  const openServiceManager = (acc: CentralAccount) => {
    setServiceTarget(acc);
    setDraftLicenses(extractBusinessLicenses(acc.metadata));
    setSyncToTenantUsers(true);
  };

  const toggleCreateService = (svcId: string) => {
    setSelectedServices((prev) =>
      prev.includes(svcId) ? prev.filter((id) => id !== svcId) : [...prev, svcId],
    );
  };

  const toggleDraftService = (svc: ErpPlatformService) => {
    const now = new Date();
    setDraftLicenses((prev) => {
      const current = prev[svc.id];
      const status = getServiceLicenseStatus(current, now);
      if (status.state === 'active' || status.state === 'expiring_soon') {
        return {
          ...prev,
          [svc.id]: {
            ...current,
            serviceId: svc.id,
            enabled: false,
          },
        };
      }
      return {
        ...prev,
        [svc.id]: buildOneMonthLicense(svc.id, user?.email, now, svc.defaultDurationMonths || 1),
      };
    });
  };

  const extendDraftService = (svc: ErpPlatformService) => {
    const now = new Date();
    setDraftLicenses((prev) => ({
      ...prev,
      [svc.id]: extendLicenseOneMonth(prev[svc.id], svc.id, user?.email, now, svc.defaultDurationMonths || 1),
    }));
  };

  const mergedEditorServices = useMemo(
    () => mergeCatalogWithLegacyLicenses(serviceCatalog, draftLicenses),
    [serviceCatalog, draftLicenses],
  );

  const grantAllOneMonth = () => {
    const now = new Date();
    const next: BusinessServiceLicenseMap = { ...draftLicenses };
    for (const svc of mergedEditorServices) {
      const cur = next[svc.id];
      const st = getServiceLicenseStatus(cur, now);
      next[svc.id] =
        st.state === 'active' || st.state === 'expiring_soon'
          ? cur
          : buildOneMonthLicense(svc.id, user?.email, now, svc.defaultDurationMonths || 1);
    }
    setDraftLicenses(next);
  };

  const extendActiveOneMonth = () => {
    const now = new Date();
    setDraftLicenses((prev) => {
      const next: BusinessServiceLicenseMap = { ...prev };
      for (const svc of mergedEditorServices) {
        const cur = next[svc.id];
        if (cur?.enabled) {
          next[svc.id] = extendLicenseOneMonth(cur, svc.id, user?.email, now, svc.defaultDurationMonths || 1);
        }
      }
      return next;
    });
  };

  const revokeAllDraftServices = () => {
    setDraftLicenses((prev) => {
      const next: BusinessServiceLicenseMap = {};
      for (const svc of mergedEditorServices) {
        if (prev[svc.id]) {
          next[svc.id] = { ...prev[svc.id], enabled: false };
        }
      }
      return next;
    });
  };

  const handleSaveBusinessServices = async () => {
    if (!serviceTarget) return;
    setSavingServices(true);
    try {
      const now = new Date();
      const updatedMeta = buildBusinessServiceMetadata(
        serviceTarget.metadata,
        draftLicenses,
        user?.email,
        now,
        mergedEditorServices,
      );
      await accountsApi.updateAccount(serviceTarget.uid, { metadata: updatedMeta });

      // Optionally sync to all other ERP accounts under any of this user's tenantIds
      let syncedCount = 0;
      const targetTenants = new Set(
        serviceTarget.roles
          .filter((r) => r.systemCode === 'ERP' && r.tenantId)
          .map((r) => r.tenantId!),
      );
      if (syncToTenantUsers && targetTenants.size > 0) {
        const siblings = erpAccounts.filter(
          (a) =>
            a.uid !== serviceTarget.uid &&
            !a.deletedAt &&
            a.roles.some(
              (r) => r.systemCode === 'ERP' && r.tenantId && targetTenants.has(r.tenantId),
            ),
        );
        if (siblings.length > 0) {
          const results = await Promise.allSettled(
            siblings.map((sib) =>
              accountsApi.updateAccount(sib.uid, {
                metadata: buildBusinessServiceMetadata(
                  sib.metadata,
                  draftLicenses,
                  user?.email,
                  now,
                  mergedEditorServices,
                ),
              }),
            ),
          );
          syncedCount = results.filter((r) => r.status === 'fulfilled').length;
        }
      }

      const activeCnt = computeActiveAllowedServices(draftLicenses, now, mergedEditorServices).length;
      toast(
        'success',
        syncedCount > 0
          ? `Servis icazələri yadda saxlanıldı (${activeCnt} aktiv servis · ${syncedCount} şirkət hesabına sinxronlaşdırıldı)`
          : `Servis icazələri yadda saxlanıldı (${activeCnt} aktiv servis, 1 aylıq icazə)`,
      );
      setServiceTarget(null);
      await onRefresh();
    } catch (err) {
      toast('error', extractAccountsError(err, 'Servis icazələri yenilənmədi'));
    } finally {
      setSavingServices(false);
    }
  };

  return (
    <div className="space-y-6" ref={formCardRef}>
      {/* Create Company Business Admin OR Attach Company to Existing User */}
      <Card className="p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
              <Building2 className="h-4 w-4" />
              {mode === 'existing'
                ? 'Mövcud İstifadəçiyə Yeni Şirkət Əlavə Et (`ERP_BUSINESS_ADMIN`)'
                : 'Şirkət üçün Biznes Admin Hesabı Aç (`ERP_BUSINESS_ADMIN`)'}
            </h3>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
              {mode === 'existing'
                ? 'Artıq accounts.uyol.app sistemində qeydiyyatda olan istifadəçiyə dublikat hesab yaratmadan yeni şirkət (tenantId) və 1 aylıq servis icazələri əlavə edin.'
                : 'Hesab birbaşa accounts.uyol.app mərkəzində ERP_BUSINESS_ADMIN rolu və unikal şirkət tenantId-si ilə yaradılır. Mövcud istifadəçiyə yeni şirkət vermək üçün «Mövcud İstifadəçiyə Əlavə Et» rejimini seçin.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setMode('create');
                setConflictExistingUser(null);
              }}
              className={`px-3 py-1.5 rounded-[10px] text-xs font-semibold ${
                mode === 'create'
                  ? 'bg-[#DDF32C] text-[#1E1E1E]'
                  : 'bg-[#F2F2F7] dark:bg-[#1E1E1E] text-[#666666] dark:text-[#CCCCCC]'
              }`}
            >
              Yeni Hesab + Şirkət
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('existing');
                setConflictExistingUser(null);
              }}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-[10px] text-xs font-semibold ${
                mode === 'existing'
                  ? 'bg-[#DDF32C] text-[#1E1E1E]'
                  : 'bg-[#F2F2F7] dark:bg-[#1E1E1E] text-[#666666] dark:text-[#CCCCCC]'
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              Mövcud İstifadəçiyə Əlavə Et
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('invite');
                setConflictExistingUser(null);
              }}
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

        {/* Smart 409 Auto-Recovery Banner when user enters an existing email in Create mode */}
        {conflictExistingUser && mode !== 'existing' && (
          <div className="p-3.5 rounded-[10px] bg-amber-500/12 border border-amber-400/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-300" />
              <div>
                <p className="font-semibold">
                  «{conflictExistingUser.email}» hesabı artıq accounts.uyol.app-da mövcuddur!
                </p>
                <p className="mt-0.5">
                  Yeni hesab yaratmaq əvəzinə, birbaşa bu mövcud istifadəçiyə yeni şirkət (
                  <code className="font-mono">{tenantId || slugifyTenant(companyName) || 'tenant'}</code>)
                  əlavə edə bilərsiniz.
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="primary"
              onClick={() => {
                if (conflictExistingUser.account) {
                  selectExistingUserForCompany(conflictExistingUser.account, true);
                } else {
                  setMode('existing');
                  setExistingSearch(conflictExistingUser.email);
                  setConflictExistingUser(null);
                }
              }}
            >
              <UserPlus className="h-3.5 w-3.5 mr-1.5" />
              Bu İstifadəçiyə Şirkət Əlavə Et
            </Button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {mode === 'existing' ? (
            <>
              {/* Step 1: Pick Existing User */}
              <div className="md:col-span-3 space-y-2.5">
                <label className="block text-xs font-semibold text-[#333333] dark:text-[#E6E6E6]">
                  1. Mövcud İstifadəçini Seçin * (`accounts.uyol.app` — bütün hesablar)
                </label>

                {selectedExistingUser ? (
                  <div className="p-3.5 rounded-[12px] bg-[#1E1E1E] text-white border border-[#DDF32C] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-white">
                          {selectedExistingUser.fullName || selectedExistingUser.username || selectedExistingUser.email}
                        </span>
                        <code className="text-xs font-mono text-[#DDF32C]">
                          {selectedExistingUser.email || selectedExistingUser.phoneNumber}
                        </code>
                        <Badge variant={selectedExistingUser.isActive ? 'success' : 'warning'}>
                          {selectedExistingUser.isActive ? 'Aktiv' : 'Qeyri-aktiv'}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#CCCCCC]">
                        <span>Mövcud şirkətlər / rollar:</span>
                        {selectedExistingUser.roles.length === 0 ? (
                          <span className="text-[#8C8C8C]">Hələ rol yoxdur</span>
                        ) : (
                          selectedExistingUser.roles.map((r, i) => (
                            <span
                              key={r.id || i}
                              className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[10px]"
                            >
                              {r.systemCode}:{r.role}
                              {r.tenantId ? ` (${r.tenantId})` : ''}
                            </span>
                          ))
                        )}
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => setSelectedExistingUser(null)}
                    >
                      Başqa istifadəçi seç
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="relative">
                      <Search className="h-4 w-4 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={existingSearch}
                        onChange={(e) => setExistingSearch(e.target.value)}
                        placeholder="Ad, e-poçt, username və ya telefonla axtar..."
                        className="w-full h-10 pl-9 pr-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
                      />
                    </div>
                    <div className="max-h-52 overflow-y-auto rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] divide-y divide-[#E6E6E6] dark:divide-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] support-scroller">
                      {searchingExisting ? (
                        <div className="p-3 text-xs text-[#737373]">İstifadəçilər axtarılır...</div>
                      ) : existingCandidates.length === 0 ? (
                        <div className="p-3 text-xs text-[#737373]">
                          Uyğun mövcud istifadəçi tapılmadı.
                        </div>
                      ) : (
                        existingCandidates.map((cand) => {
                          const existingCos = getAccountCompanies(cand);
                          return (
                            <button
                              key={cand.uid}
                              type="button"
                              onClick={() => selectExistingUserForCompany(cand, true)}
                              className="w-full text-left px-3.5 py-2.5 hover:bg-[#DDF32C]/15 flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors"
                            >
                              <div className="min-w-0">
                                <p className="text-xs sm:text-sm font-semibold text-[#1E1E1E] dark:text-[#F2F2F2] truncate">
                                  {cand.fullName || cand.username || cand.email}
                                </p>
                                <p className="text-[11px] text-[#666666] dark:text-[#A3A3A3] truncate">
                                  {cand.email || cand.phoneNumber}
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-1 shrink-0">
                                {existingCos.length > 0 ? (
                                  existingCos.map((c) => (
                                    <Badge key={c.tenantId} variant="slate" className="text-[10px]">
                                      {c.companyName} ({c.tenantId})
                                    </Badge>
                                  ))
                                ) : (
                                  <Badge variant="info" className="text-[10px]">
                                    {cand.roles[0]?.role || 'Hesab'}
                                  </Badge>
                                )}
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Step 2: New Company Details */}
              <Input
                label="Yeni Şirkət adı *"
                placeholder="məs: Global Cargo MMC"
                value={companyName}
                onChange={(e) => handleCompanyChange(e.target.value)}
                required
              />
              <Input
                label="Yeni Şirkət Tenant ID *"
                placeholder="tenant-global-cargo"
                value={tenantId}
                onChange={(e) => {
                  setTenantId(e.target.value);
                  setTenantManuallyEdited(true);
                }}
                required
              />
              <div>
                <label className="block text-xs font-medium text-[#3A3A3A] dark:text-[#CCCCCC] mb-1.5">
                  Bu şirkət üzrə ERP Rolu
                </label>
                <select
                  value={existingAssignRole}
                  onChange={(e) =>
                    setExistingAssignRole(e.target.value as 'ERP_BUSINESS_ADMIN' | 'ERP_ADMIN')
                  }
                  className="w-full h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
                >
                  <option value="ERP_BUSINESS_ADMIN">Biznes Admin (ERP_BUSINESS_ADMIN)</option>
                  <option value="ERP_ADMIN">ERP Admin (ERP_ADMIN)</option>
                </select>
              </div>
            </>
          ) : (
            <>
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
            </>
          )}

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
            </>
          )}

          {(mode === 'create' || mode === 'existing') && (
            <div className="md:col-span-3 space-y-2.5 pt-2 border-t border-[#E6E6E6] dark:border-[#333333]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-1.5">
                    <Layers className="h-3.5 w-3.5" />
                    Giriş İcazəsi Veriləcək Servislər (Dinamik Kataloq · Avtomatik 1 Aylıq)
                  </p>
                  <p className="text-[11px] text-[#737373]">
                    {mode === 'existing'
                      ? `Mövcud aktiv lisenziyalar qorunur; yeni seçilən servislərə bu gündən 1 aylıq (${formatAzShortDate(addOneMonth().toISOString())}-dək) icazə əlavə olunur.`
                      : `Seçilmiş ${selectedServices.length} / ${serviceCatalog.length} servisə bu gündən etibarən 1 aylıq (bitmə: ${formatAzShortDate(addOneMonth().toISOString())}) giriş icazəsi veriləcək.`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={syncingCatalog}
                    onClick={onSyncCatalog}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[8px] text-[11px] font-semibold border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] hover:border-[#DDF32C]"
                  >
                    <RefreshCw className={`h-3 w-3 ${syncingCatalog ? 'animate-spin' : ''}`} />
                    Servisləri Yenilə (Sync)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedServices(serviceCatalog.map((s) => s.id))}
                    className="px-2.5 py-1 rounded-[8px] text-[11px] font-semibold bg-[#DDF32C] text-[#1E1E1E]"
                  >
                    Hamısını seç
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedServices(
                        DEFAULT_BUSINESS_SERVICES.filter((id) => serviceCatalog.some((s) => s.id === id)),
                      )
                    }
                    className="px-2.5 py-1 rounded-[8px] text-[11px] font-medium bg-[#F2F2F7] dark:bg-[#1E1E1E] text-[#333333] dark:text-[#CCCCCC]"
                  >
                    Standart
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedServices([])}
                    className="px-2.5 py-1 rounded-[8px] text-[11px] font-medium bg-[#F2F2F7] dark:bg-[#1E1E1E] text-[#737373]"
                  >
                    Təmizlə
                  </button>
                </div>
              </div>

              {catalogResult?.error && (
                <div className="p-2.5 rounded-[8px] bg-amber-500/15 border border-amber-500/35 text-[11px] text-amber-800 dark:text-amber-200 flex items-center gap-2">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>{catalogResult.error}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
                {serviceCatalog.map((svc) => {
                  const checked = selectedServices.includes(svc.id);
                  return (
                    <button
                      key={svc.id}
                      type="button"
                      onClick={() => toggleCreateService(svc.id)}
                      className={`p-3 rounded-[10px] border text-left transition-colors flex flex-col justify-between gap-1.5 ${
                        checked
                          ? 'bg-[#DDF32C] border-[#1E1E1E] text-[#1E1E1E]'
                          : 'bg-[#FCFCFC] dark:bg-[#1E1E1E] border-[#E6E6E6] dark:border-[#333333] text-[#3A3A3A] dark:text-[#CCCCCC] hover:border-[#999999]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 w-full">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold leading-snug">{svc.name}</p>
                          <p className={`text-[10px] font-mono mt-0.5 ${checked ? 'text-[#1E1E1E]/75' : 'text-[#737373]'}`}>
                            {svc.code} · {svc.category}
                          </p>
                        </div>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                            checked
                              ? 'bg-[#1E1E1E] text-[#DDF32C]'
                              : 'bg-[#F2F2F7] dark:bg-[#2C2C2C] text-[#737373]'
                          }`}
                        >
                          {checked ? `${svc.defaultDurationMonths} ay` : '—'}
                        </span>
                      </div>
                      {svc.description && (
                        <p
                          className={`text-[10px] leading-snug line-clamp-2 ${
                            checked ? 'text-[#1E1E1E]/85' : 'text-[#737373]'
                          }`}
                        >
                          {svc.description}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {mode === 'create' && (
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
          )}

          <div className="md:col-span-3 flex justify-end">
            <Button type="submit" variant="primary" isLoading={submitting}>
              {mode === 'create' ? (
                <>
                  <Plus className="h-4 w-4 mr-1.5" />
                  Biznes Admin Hesabı Yarat
                </>
              ) : mode === 'existing' ? (
                <>
                  <UserPlus className="h-4 w-4 mr-1.5" />
                  Mövcud İstifadəçiyə Şirkəti Əlavə Et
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
              <div className="pt-2.5 mt-2 border-t border-white/15 space-y-2">
                {createdResult.delivery && (
                  <div
                    className={`p-2 rounded-[8px] text-xs border ${
                      createdResult.delivery.sent
                        ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                        : 'bg-red-500/20 border-red-400/50 text-red-200'
                    }`}
                  >
                    {createdResult.delivery.sent
                      ? `OTP göndərildi (${createdResult.delivery.provider.toUpperCase()} → ${createdResult.primaryEmail})`
                      : `OTP göndərilmədi (${createdResult.delivery.provider}): ${createdResult.delivery.error || 'SMTP xətası'}`}
                  </div>
                )}
                <form
                  onSubmit={handleVerifyBusinessOtp}
                  className="flex flex-col sm:flex-row items-end gap-2"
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
              </div>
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

      {/* Business Service Permissions & 1-Month License Manager Panel */}
      {serviceTarget && (() => {
        const erpRole = serviceTarget.roles.find((r) => r.systemCode === 'ERP');
        const targetCompany = String(serviceTarget.metadata?.companyName || erpRole?.tenantId || serviceTarget.email);
        const now = new Date();
        const activeCount = computeActiveAllowedServices(draftLicenses, now, mergedEditorServices).length;
        return (
          <Card className="p-6 border-2 border-[#DDF32C] space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
                    <Layers className="h-4 w-4" />
                    Servis Giriş İcazələri (1 Aylıq) — {targetCompany}
                  </h4>
                  <Badge variant="brand">{activeCount} / {mergedEditorServices.length} aktiv</Badge>
                </div>
                <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
                  Biznes Admin: <strong>{serviceTarget.email}</strong> · Tenant: <code className="font-mono">{erpRole?.tenantId || 'global'}</code> · Bütün servislər canlı ERP kataloqundan dinamik oxunur.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" variant="secondary" isLoading={syncingCatalog} onClick={onSyncCatalog}>
                  <RefreshCw className="h-3.5 w-3.5 mr-1" />
                  Servisləri Yenilə (Sync)
                </Button>
                <Button type="button" size="sm" variant="primary" onClick={grantAllOneMonth}>
                  Hamısına 1 ay ver
                </Button>
                <Button type="button" size="sm" variant="secondary" onClick={extendActiveOneMonth}>
                  <CalendarClock className="h-3.5 w-3.5 mr-1" />
                  Aktivləri +1 ay uzat
                </Button>
                <Button type="button" size="sm" variant="secondary" onClick={revokeAllDraftServices}>
                  Hamısını bağla
                </Button>
                <button
                  type="button"
                  onClick={() => setServiceTarget(null)}
                  className="p-1.5 rounded-[8px] hover:bg-[#F2F2F7] dark:hover:bg-[#333333]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {catalogResult?.error && (
              <div className="p-2.5 rounded-[8px] bg-amber-500/15 border border-amber-500/35 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{catalogResult.error}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {mergedEditorServices.map((svc) => {
                const lic = draftLicenses[svc.id];
                const st = getServiceLicenseStatus(lic, now);
                const isOn = st.state === 'active' || st.state === 'expiring_soon';
                return (
                  <div
                    key={svc.id}
                    className={`p-3.5 rounded-[12px] border transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${
                      isOn
                        ? 'border-[#1E1E1E] dark:border-[#DDF32C] bg-[#DDF32C]/15 dark:bg-[#DDF32C]/10'
                        : st.state === 'expired'
                          ? 'border-red-300 dark:border-red-900 bg-red-50/60 dark:bg-red-950/20'
                          : 'border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E]'
                    }`}
                  >
                    <label className="flex items-start gap-3 cursor-pointer flex-1 min-w-0">
                      <input
                        type="checkbox"
                        checked={isOn}
                        onChange={() => toggleDraftService(svc)}
                        className="mt-1 h-4 w-4 rounded accent-[#1E1E1E]"
                      />
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-semibold text-[#333333] dark:text-[#F2F2F2]">
                            {svc.name}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-[#F2F2F7] dark:bg-[#2C2C2C] text-[10px] font-mono text-[#666666] dark:text-[#B5B5B5]">
                            {svc.code}
                          </span>
                          {svc.isLegacy && <Badge variant="warning">Əlavə / Köhnə Servis</Badge>}
                          {st.state === 'active' && (
                            <Badge variant="success">{st.daysLeft} gün qalıb</Badge>
                          )}
                          {st.state === 'expiring_soon' && (
                            <Badge variant="warning">Tezliklə bitir · {st.daysLeft} gün</Badge>
                          )}
                          {st.state === 'expired' && <Badge variant="danger">Vaxtı bitib</Badge>}
                          {st.state === 'inactive' && <Badge variant="slate">Bağlıdır</Badge>}
                        </div>
                        <p className="text-[11px] font-medium text-[#666666] dark:text-[#B5B5B5]">
                          {svc.category}
                          {svc.description ? ` — ${svc.description}` : ''}
                        </p>
                        {svc.sections && Object.keys(svc.sections).length > 0 && (
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            {Object.entries(svc.sections).map(([secKey, secLabel]) => (
                              <span
                                key={secKey}
                                className="px-1.5 py-0.5 rounded bg-[#F2F2F7] dark:bg-[#2C2C2C] text-[10px] font-medium text-[#525252] dark:text-[#CCCCCC]"
                              >
                                {secLabel}
                              </span>
                            ))}
                          </div>
                        )}
                        {lic?.expiresAt && st.state !== 'inactive' ? (
                          <p className="text-[11px] text-[#666666] dark:text-[#B5B5B5]">
                            Başlama: {formatAzShortDate(lic.grantedAt)} · Bitmə: <strong>{formatAzShortDate(lic.expiresAt)}</strong>
                          </p>
                        ) : (
                          <p className="text-[11px] text-[#737373]">
                            Seçildikdə {svc.defaultDurationMonths || 1} aylıq ({formatAzShortDate(addOneMonth(now).toISOString())}-dək) aktivləşir
                          </p>
                        )}
                      </div>
                    </label>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant={st.state === 'expired' ? 'primary' : 'secondary'}
                        onClick={() => extendDraftService(svc)}
                      >
                        <CalendarClock className="h-3.5 w-3.5 mr-1" />
                        +1 Ay
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[#E6E6E6] dark:border-[#333333]">
              <label className="inline-flex items-center gap-2 text-xs text-[#3A3A3A] dark:text-[#CCCCCC] cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncToTenantUsers}
                  onChange={(e) => setSyncToTenantUsers(e.target.checked)}
                />
                Bu şirkətin (<code>{erpRole?.tenantId || 'global'}</code>) bütün digər ERP hesablarına da sinxronlaşdır
              </label>
              <div className="flex items-center gap-2">
                <Button type="button" size="sm" variant="secondary" onClick={() => setServiceTarget(null)}>
                  Ləğv et
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  isLoading={savingServices}
                  onClick={handleSaveBusinessServices}
                >
                  <Save className="h-3.5 w-3.5 mr-1.5" />
                  İcazələri Yadda Saxla
                </Button>
              </div>
            </div>
          </Card>
        );
      })()}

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

      {/* Read-Only Holding Legal Entities (MMC-lər) Detail Panel */}
      {entitiesTarget && (
        <TenantLegalEntitiesDrawer
          tenantId={entitiesTarget.tenantId}
          companyName={entitiesTarget.companyName}
          initialSummary={entitiesTarget.initialSummary}
          onClose={() => setEntitiesTarget(null)}
          onOpenConnectAccounts={onOpenConnectAccounts}
        />
      )}

      {/* Business Admins & Companies Table */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2]">
                Şirkət Biznes Adminləri ({businessAdmins.length})
              </h3>
              {companiesOverview && (
                <Badge variant="info" className="gap-1">
                  <Landmark className="h-3 w-3" />
                  {companiesOverview.total_tenants} tenant · {companiesOverview.total_legal_entities} MMC
                </Badge>
              )}
            </div>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
              `accounts.uyol.app` üzərindəki bütün `ERP_BUSINESS_ADMIN` və `ERP_ADMIN` hesabları · Holdinq MMC icmalı (Read-Only)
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
            <Button
              size="sm"
              variant="secondary"
              isLoading={loadingOverview}
              onClick={() => {
                void onRefresh();
                void loadCompaniesOverview();
              }}
            >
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
                <th className="py-2.5 pr-4">Servis İcazələri (1 ay)</th>
                <th className="py-2.5 pr-4">ERP Rolu</th>
                <th className="py-2.5 pr-4">Yaradan</th>
                <th className="py-2.5 pr-4">Status</th>
                <th className="py-2.5 pr-4">Son Giriş</th>
                <th className="py-2.5 text-right">Əməliyyatlar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
              {businessAdmins.map((acc) => {
                const companiesList = getAccountCompanies(acc);
                const primaryComp = companiesList[0] || {
                  tenantId: 'global',
                  companyName: String(acc.metadata?.companyName || '—'),
                  role: 'ERP_BUSINESS_ADMIN',
                };
                const erpRole = acc.roles.find((r) => r.systemCode === 'ERP');
                const compName = primaryComp.companyName;
                const pendingOtp = !acc.isActive && !acc.emailVerified && !acc.deletedAt;
                const licenses = extractBusinessLicenses(acc.metadata);
                const now = new Date();
                const mergedSvcs = mergeCatalogWithLegacyLicenses(serviceCatalog, licenses);
                const activeIds = computeActiveAllowedServices(licenses, now, mergedSvcs);
                const expiredCount = mergedSvcs.filter(
                  (s) => getServiceLicenseStatus(licenses[s.id], now).state === 'expired',
                ).length;
                const earliestExp = activeIds
                  .map((id) => licenses[id]?.expiresAt)
                  .filter(Boolean)
                  .sort()[0];
                const creatorLabel =
                  acc.createdBy?.email ||
                  acc.createdByEmail ||
                  (acc.createdByType === 'SELF'
                    ? 'Özü qeydiyyat'
                    : acc.createdByType === 'SYSTEM'
                      ? 'Sistem'
                      : '—');
                const tidRaw = (primaryComp.tenantId || '').trim();
                const entitySummary = tidRaw ? tenantEntitiesMap[tidRaw.toLowerCase()] : undefined;
                const uniqueErpRoles = Array.from(
                  new Set(acc.roles.filter((r) => r.systemCode === 'ERP').map((r) => r.role)),
                );
                return (
                  <tr key={acc.uid} className="hover:bg-[#F2F2F7]/50 dark:hover:bg-[#1E1E1E]/40">
                    <td className="py-3 pr-4">
                      <div className="space-y-2">
                        {companiesList.map((co, idx) => {
                          const coSummary = tenantEntitiesMap[co.tenantId.toLowerCase()];
                          return (
                            <div
                              key={`${co.tenantId}-${idx}`}
                              className={idx > 0 ? 'pt-1.5 border-t border-[#E6E6E6] dark:border-[#333333]' : ''}
                            >
                              <p className="font-semibold text-[#333333] dark:text-[#F2F2F2]">
                                {co.companyName}
                              </p>
                              <p className="text-xs font-mono text-[#737373]">{co.tenantId}</p>
                              {coSummary && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEntitiesTarget({
                                      tenantId: coSummary.tenant_id || co.tenantId,
                                      companyName: co.companyName,
                                      initialSummary: coSummary,
                                    })
                                  }
                                  title="Hüquqi Şəxslər (Holdinq MMC-lər) icmalını aç"
                                  className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#1E1E1E] text-[#DDF32C] hover:opacity-90 transition-opacity"
                                >
                                  <Landmark className="h-3 w-3 shrink-0" />
                                  {formatTenantEntitiesBadgeText(coSummary)}
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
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
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1">
                          <Badge variant={activeIds.length > 0 ? 'brand' : 'slate'}>
                            {activeIds.length} / {mergedSvcs.length} aktiv
                          </Badge>
                          {expiredCount > 0 && (
                            <Badge variant="danger">{expiredCount} bitib</Badge>
                          )}
                        </div>
                        {activeIds.length > 0 ? (
                          <div className="flex flex-wrap gap-1 max-w-[240px]">
                            {activeIds.slice(0, 3).map((id) => (
                              <span
                                key={id}
                                className="px-1.5 py-0.5 rounded bg-[#F2F2F7] dark:bg-[#1E1E1E] text-[10px] font-medium text-[#3A3A3A] dark:text-[#CCCCCC]"
                              >
                                {getServiceShortName(id, mergedSvcs)}
                              </span>
                            ))}
                            {activeIds.length > 3 && (
                              <span className="text-[10px] text-[#737373]">
                                +{activeIds.length - 3}
                              </span>
                            )}
                          </div>
                        ) : (
                          <p className="text-[11px] text-[#8C8C8C]">Servis təyin edilməyib</p>
                        )}
                        {earliestExp && (
                          <p className="text-[10px] text-[#737373]">
                            Bitmə: {formatAzShortDate(earliestExp)}
                          </p>
                        )}
                      </div>
                    </td>
                    <td className="py-3 pr-4">
                      <div className="flex flex-wrap gap-1">
                        {(uniqueErpRoles.length > 0 ? uniqueErpRoles : ['ERP_BUSINESS_ADMIN']).map(
                          (roleName) => (
                            <Badge
                              key={roleName}
                              variant={roleName === 'ERP_BUSINESS_ADMIN' ? 'brand' : 'info'}
                            >
                              {roleName}
                            </Badge>
                          ),
                        )}
                      </div>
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
                        <button
                          type="button"
                          title="Bu mövcud istifadəçiyə yeni şirkət (tenant) əlavə et"
                          onClick={() => selectExistingUserForCompany(acc, false)}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-[8px] text-xs font-semibold bg-[#1E1E1E] text-[#DDF32C] hover:opacity-90"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Şirkət
                        </button>
                        <button
                          type="button"
                          title="Servis giriş icazələrini (1 aylıq) tənzimlə"
                          onClick={() => openServiceManager(acc)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] text-xs font-semibold bg-[#DDF32C] text-[#1E1E1E] hover:opacity-90"
                        >
                          <Layers className="h-3.5 w-3.5" />
                          Servislər
                        </button>
                        {tidRaw && (
                          <button
                            type="button"
                            title="Hüquqi Şəxslər (Holdinq MMC-lər) — Yalnız Oxuma"
                            onClick={() =>
                              setEntitiesTarget({
                                tenantId: entitySummary?.tenant_id || tidRaw,
                                companyName: compName,
                                initialSummary: entitySummary || null,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-[8px] text-xs font-semibold border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#262626] text-[#1E1E1E] dark:text-[#F2F2F2] hover:border-[#1E1E1E] dark:hover:border-[#DDF32C]"
                          >
                            <Landmark className="h-3.5 w-3.5" />
                            MMC
                          </button>
                        )}
                        {pendingOtp && (acc.primaryEmail || acc.email) && (
                          <button
                            type="button"
                            title="Qeydiyyat OTP-sini təsdiqlə / yenidən göndər"
                            onClick={() =>
                              setCreatedResult({
                                uid: acc.uid,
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
                  <td colSpan={8} className="py-8 text-center text-sm text-[#737373]">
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
