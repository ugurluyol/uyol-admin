import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import {
  Activity,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  Server,
  Shield,
  ShieldCheck,
  Users,
  Webhook,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Badge from '../../components/ui/Badge';
import Skeleton from '../../components/ui/Skeleton';
import {
  accountsApi,
  extractAccountsError,
  getStoredAccountsToken,
} from '../../api/accounts.api';
import type {
  AccountsHubHealth,
  CentralAccount,
  CentralAuditLog,
  CentralNotificationStatus,
  CentralRoleDefinition,
  CentralServiceClient,
  CentralWebhook,
} from '../../types/accounts';
import AccountsListTab from './AccountsListTab';
import AccountsRolesTab from './AccountsRolesTab';
import AccountsIntegrationsTab from './AccountsIntegrationsTab';
import AccountsAuditTab from './AccountsAuditTab';

type TabKey = 'accounts' | 'roles' | 'integrations' | 'audit';

export const AccountsHub: React.FC = () => {
  const {
    user,
    accountsUser,
    accountsConnected,
    isSuperAdmin,
    connectAccountsSession,
    disconnectAccountsSession,
  } = useAuth();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<TabKey>('accounts');
  const [health, setHealth] = useState<AccountsHubHealth | null>(null);
  const [loading, setLoading] = useState(false);

  // Connect form (when logged in via legacy token and not yet signed into accounts.uyol.app)
  const [connIdentifier, setConnIdentifier] = useState(() => user?.email || '');
  const [connPassword, setConnPassword] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [mfaChallengeToken, setMfaChallengeToken] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');

  // Central Accounts Data
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const [createdByFilter, setCreatedByFilter] = useState('');
  const [createdByTypeFilter, setCreatedByTypeFilter] = useState('');
  const [accounts, setAccounts] = useState<CentralAccount[]>([]);
  const [totalAccounts, setTotalAccounts] = useState(0);
  const [roles, setRoles] = useState<CentralRoleDefinition[]>([]);
  const [serviceClients, setServiceClients] = useState<CentralServiceClient[]>([]);
  const [webhooks, setWebhooks] = useState<CentralWebhook[]>([]);
  const [notificationStatus, setNotificationStatus] = useState<CentralNotificationStatus | null>(null);
  const [auditLogs, setAuditLogs] = useState<CentralAuditLog[]>([]);

  const loadHealth = useCallback(async () => {
    try {
      const h = await accountsApi.getHealth();
      setHealth(h);
    } catch {
      // ignore
    }
  }, []);

  const loadAll = useCallback(async () => {
    const hasToken = Boolean(getStoredAccountsToken());
    const hasServiceKey = Boolean(health?.serviceKeyConfigured);
    if (!hasToken && !hasServiceKey) return;

    setLoading(true);
    try {
      const [accRes, rolesRes, logsRes, scRes, whRes, notifRes] = await Promise.allSettled([
        accountsApi.listAccounts({
          limit: 200,
          includeDeleted,
          createdBy: createdByFilter.trim() || undefined,
          createdByType: createdByTypeFilter || undefined,
        }),
        accountsApi.listRoles(true),
        accountsApi.listAuditLogs({ limit: 150 }),
        isSuperAdmin ? accountsApi.listServiceClients() : Promise.resolve([]),
        isSuperAdmin ? accountsApi.listWebhooks() : Promise.resolve({ items: [], supportedEvents: [] }),
        isSuperAdmin ? accountsApi.getNotificationStatus() : Promise.resolve(null),
      ]);

      if (accRes.status === 'fulfilled') {
        setAccounts(accRes.value.items || []);
        setTotalAccounts(accRes.value.total || 0);
      } else if (axios.isAxiosError(accRes.reason) && accRes.reason.response?.status === 401) {
        await disconnectAccountsSession();
        toast('info', 'accounts.uyol.app sessiyası bitib. Zəhmət olmasa yenidən qoşulun.');
        return;
      }

      if (rolesRes.status === 'fulfilled') setRoles(rolesRes.value.roles || []);
      if (logsRes.status === 'fulfilled') setAuditLogs(logsRes.value.items || []);
      if (scRes.status === 'fulfilled') setServiceClients(scRes.value || []);
      if (whRes.status === 'fulfilled') setWebhooks(whRes.value.items || []);
      if (notifRes.status === 'fulfilled') setNotificationStatus(notifRes.value);
    } catch (err) {
      toast('error', extractAccountsError(err));
    } finally {
      setLoading(false);
    }
  }, [
    includeDeleted,
    createdByFilter,
    createdByTypeFilter,
    isSuperAdmin,
    health?.serviceKeyConfigured,
    disconnectAccountsSession,
    toast,
  ]);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  useEffect(() => {
    if (accountsConnected || health?.serviceKeyConfigured) {
      void loadAll();
    }
  }, [accountsConnected, health?.serviceKeyConfigured, loadAll]);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!connIdentifier.trim() || !connPassword) {
      toast('error', 'E-poçt/username və şifrə daxil edin');
      return;
    }
    setConnecting(true);
    try {
      const res = await accountsApi.directLogin(connIdentifier.trim(), connPassword);
      if (res.mfaRequired && res.mfaChallengeToken) {
        setMfaChallengeToken(res.mfaChallengeToken);
        setMfaCode('');
        toast('info', '2FA kodu tələb olunur');
        return;
      }
      if (res.accessToken) {
        connectAccountsSession(res.accessToken, res.refreshToken, res.account);
        setConnPassword('');
        toast('success', 'accounts.uyol.app sisteminə qoşuldu');
      }
    } catch (err) {
      toast('error', extractAccountsError(err, 'accounts.uyol.app giriş uğursuz oldu'));
    } finally {
      setConnecting(false);
    }
  };

  const handleConnectMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaChallengeToken || !mfaCode.trim()) return;
    setConnecting(true);
    try {
      const res = await accountsApi.directLoginMfa(mfaChallengeToken, mfaCode.trim());
      connectAccountsSession(res.accessToken, res.refreshToken, res.account);
      setMfaChallengeToken(null);
      setConnPassword('');
      toast('success', '2FA təsdiqləndi, accounts.uyol.app qoşuldu');
    } catch (err) {
      toast('error', extractAccountsError(err, '2FA kodu yanlışdır'));
    } finally {
      setConnecting(false);
    }
  };

  const isReady = accountsConnected || Boolean(health?.serviceKeyConfigured);
  const activeCount = accounts.filter((a) => a.isActive && !a.deletedAt).length;
  const mfaCount = accounts.filter((a) => a.mfaEnabled).length;

  const tabs: { key: TabKey; label: string; icon: React.ComponentType<{ className?: string }>; superOnly?: boolean }[] = [
    { key: 'accounts', label: `Hesablar (${totalAccounts})`, icon: Users },
    { key: 'roles', label: `Rollar (${roles.length})`, icon: Shield },
    { key: 'integrations', label: 'SMTP / OTP & İnteqrasiyalar', icon: Webhook, superOnly: true },
    { key: 'audit', label: 'Audit Logları', icon: Activity },
  ];

  return (
    <div className="space-y-6">
      {/* Brand Book Dark Header */}
      <div className="uyol-dark-panel px-6 py-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-[#DDF32C] mb-1">
            <ShieldCheck className="h-3.5 w-3.5" />
            Mərkəzi Hesab & İdentifikasiya Sistemi
            <span className="text-[#737373]">•</span>
            <a
              href={`${health?.accountsBaseUrl || 'https://accounts.uyol.app'}/docs`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[#CCCCCC] hover:text-white normal-case"
            >
              {health?.accountsBaseUrl || 'https://accounts.uyol.app'}
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <h2 className="text-2xl font-semibold text-white tracking-tight">
            Hesab İdarəetməsi (Accounts Hub)
          </h2>
          <p className="text-xs sm:text-sm text-[#CCCCCC] mt-1">
            Bütün U-Yol, ERP və Platforma hesabları, rollar, 2FA/sessiyalar, servis açarları və audit jurnalı vahid accounts.uyol.app mərkəzində idarə olunur.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {health && (
            <Badge variant={health.ok ? 'success' : 'danger'}>
              {health.ok ? `Canlı v${health.upstream?.version || '2.0'}` : 'Əlçatmaz'}
            </Badge>
          )}
          {accountsUser && (
            <div className="px-3 py-1.5 rounded-[10px] bg-white/10 border border-white/15 text-xs text-white flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#DDF32C]" />
              <span>{accountsUser.email || accountsUser.username}</span>
            </div>
          )}
          {isReady && (
            <Button size="sm" variant="secondary" isLoading={loading} onClick={loadAll}>
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
              Yenilə
            </Button>
          )}
          {accountsConnected && (
            <Button
              size="sm"
              variant="secondary"
              onClick={async () => {
                await disconnectAccountsSession();
                toast('info', 'accounts.uyol.app sessiyası bağlandı');
              }}
            >
              <LogOut className="h-3.5 w-3.5 mr-1.5" />
              Sessiyanı Bağla
            </Button>
          )}
        </div>
      </div>

      {/* Not Connected -> Connect Card */}
      {!isReady ? (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <Card className="p-6 lg:col-span-3 space-y-5">
            <div className="flex items-start gap-3.5">
              <div className="h-11 w-11 rounded-[10px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center shrink-0">
                <Lock className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-[#333333] dark:text-[#F2F2F2]">
                  accounts.uyol.app Hesabınızla Qoşulun
                </h3>
                <p className="text-xs sm:text-sm text-[#666666] dark:text-[#B5B5B5] mt-1 leading-relaxed">
                  Mərkəzi hesabları, rolları, servis klientlərini və audit loglarını idarə etmək üçün accounts.uyol.app admin hesabınızla təsdiq edin.
                </p>
              </div>
            </div>

            {mfaChallengeToken ? (
              <form onSubmit={handleConnectMfa} className="space-y-4">
                <Input
                  label="6 rəqəmli 2FA / Ehtiyat kodu"
                  placeholder="123456"
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  required
                />
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="secondary" onClick={() => setMfaChallengeToken(null)}>
                    Ləğv et
                  </Button>
                  <Button type="submit" variant="primary" isLoading={connecting}>
                    2FA Təsdiqlə
                  </Button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleConnect} className="space-y-4">
                <Input
                  label="E-poçt, istifadəçi adı və ya telefon"
                  placeholder="asirlizakir@gmail.com və ya admin@uyol.app"
                  value={connIdentifier}
                  onChange={(e) => setConnIdentifier(e.target.value)}
                  required
                />
                <Input
                  label="Şifrə"
                  type="password"
                  placeholder="••••••••"
                  value={connPassword}
                  onChange={(e) => setConnPassword(e.target.value)}
                  required
                />
                <div className="flex justify-end">
                  <Button type="submit" variant="primary" isLoading={connecting}>
                    <KeyRound className="h-4 w-4 mr-1.5" />
                    accounts.uyol.app-a Qoşul
                  </Button>
                </div>
              </form>
            )}
          </Card>

          <Card className="p-6 lg:col-span-2 space-y-4">
            <h4 className="text-sm font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
              <Server className="h-4 w-4" />
              Mərkəzi Servis Vəziyyəti
            </h4>
            {health ? (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between p-3 rounded-[10px] bg-[#F2F2F7] dark:bg-[#1E1E1E]">
                  <span>Status</span>
                  <span className="inline-flex items-center gap-1 font-semibold">
                    {health.ok ? (
                      <>
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        Aktivdir
                      </>
                    ) : (
                      <>
                        <XCircle className="h-4 w-4 text-red-500" />
                        Əlçatmaz
                      </>
                    )}
                  </span>
                </div>
                <div className="flex items-center justify-between p-3 rounded-[10px] bg-[#F2F2F7] dark:bg-[#1E1E1E]">
                  <span>Servis</span>
                  <span className="font-medium">{health.upstream?.service || 'U-Yol Central Account API'}</span>
                </div>
                <div className="flex items-center justify-between p-3 rounded-[10px] bg-[#F2F2F7] dark:bg-[#1E1E1E]">
                  <span>Verilənlər Bazası</span>
                  <span className="font-mono">{health.upstream?.database || 'postgresql'}</span>
                </div>
              </div>
            ) : (
              <Skeleton className="h-28 w-full" />
            )}
          </Card>
        </div>
      ) : (
        <>
          {/* Warning banner if accounts.uyol.app SMTP / Email provider is NOT configured */}
          {isSuperAdmin && notificationStatus && !notificationStatus.email.configured && (
            <Card className="p-4 border-l-4 border-l-red-500 bg-red-50/70 dark:bg-red-950/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs sm:text-sm text-red-800 dark:text-red-200">
                <strong>Diqqət — OTP E-poçt Provideri Konfiqurasiya Olunmayıb:</strong>{' '}
                <code>accounts.uyol.app</code> serverində <code>SMTP_HOST</code> və ya{' '}
                <code>EMAIL_WEBHOOK_URL</code> təyin edilmədiyinə görə OTP kodları e-poçtla getməyəcək.
              </div>
              <Button size="sm" variant="primary" onClick={() => setActiveTab('integrations')}>
                SMTP Diaqnostikasına Bax
              </Button>
            </Card>
          )}

          {/* Summary KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-4">
              <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">Ümumi Hesablar</p>
              <p className="text-2xl font-bold text-[#333333] dark:text-[#F2F2F2] mt-1">{totalAccounts}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">Aktiv Hesablar</p>
              <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">{activeCount}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">2FA Aktiv Olanlar</p>
              <p className="text-2xl font-bold text-[#333333] dark:text-[#F2F2F2] mt-1">{mfaCount}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">Sistem & Xüsusi Rollar</p>
              <p className="text-2xl font-bold text-[#333333] dark:text-[#F2F2F2] mt-1">{roles.length}</p>
            </Card>
          </div>

          {/* Tabs */}
          <div className="flex flex-wrap gap-2">
            {tabs
              .filter((t) => !t.superOnly || isSuperAdmin)
              .map((t) => {
                const isActive = activeTab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setActiveTab(t.key)}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-[10px] text-xs font-semibold transition-colors ${
                      isActive
                        ? 'bg-[#DDF32C] text-[#1E1E1E]'
                        : 'bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] text-[#3A3A3A] dark:text-[#CCCCCC] hover:bg-[#F2F2F2] dark:hover:bg-[#333333]'
                    }`}
                  >
                    <t.icon className="h-4 w-4" />
                    {t.label}
                  </button>
                );
              })}
          </div>

          {loading && accounts.length === 0 ? (
            <div className="space-y-4">
              <Skeleton className="h-24 w-full rounded-xl" />
              <Skeleton className="h-64 w-full rounded-xl" />
            </div>
          ) : (
            <>
              {activeTab === 'accounts' && (
                <AccountsListTab
                  accounts={accounts}
                  roles={roles}
                  includeDeleted={includeDeleted}
                  onToggleIncludeDeleted={setIncludeDeleted}
                  createdByFilter={createdByFilter}
                  onChangeCreatedByFilter={setCreatedByFilter}
                  createdByTypeFilter={createdByTypeFilter}
                  onChangeCreatedByTypeFilter={setCreatedByTypeFilter}
                  onRefresh={loadAll}
                />
              )}
              {activeTab === 'roles' && (
                <AccountsRolesTab
                  roles={roles}
                  isSuperAdmin={isSuperAdmin}
                  onRefresh={loadAll}
                />
              )}
              {activeTab === 'integrations' && isSuperAdmin && (
                <AccountsIntegrationsTab
                  serviceClients={serviceClients}
                  webhooks={webhooks}
                  notificationStatus={notificationStatus}
                  onRefresh={loadAll}
                />
              )}
              {activeTab === 'audit' && <AccountsAuditTab logs={auditLogs} />}
            </>
          )}
        </>
      )}
    </div>
  );
};

export default AccountsHub;
