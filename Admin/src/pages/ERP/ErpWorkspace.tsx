import React, { useCallback, useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  Activity,
  ArrowLeft,
  Building2,
  CheckCircle2,
  ExternalLink,
  Globe,
  LayoutDashboard,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  Server,
  Users,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { usePanelMode } from '../../context/PanelModeContext';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import {
  clearStoredErpSession,
  erpApi,
  extractErpError,
  getStoredErpToken,
  getStoredErpUser,
  setStoredErpSession,
} from '../../api/erp.api';
import type {
  ErpAccount,
  ErpAdminConfig,
  ErpAuditLog,
  ErpCurrencyItem,
  ErpEmailDomain,
  ErpEmailProvisionLog,
  ErpMailbox,
  ErpNotification,
  ErpOutboxItem,
  ErpPasswordResetRequest,
  ErpProxyHealthResponse,
  ErpRole,
} from '../../types/erp';
import ErpOverviewTab from './ErpOverviewTab';
import ErpTenantsDnsTab from './ErpTenantsDnsTab';
import ErpUsersTab from './ErpUsersTab';
import ErpEmailTab from './ErpEmailTab';
import ErpAuditSupportTab from './ErpAuditSupportTab';

type ErpSectionKey = 'overview' | 'tenants' | 'users' | 'email' | 'audit';

const SECTIONS: {
  key: ErpSectionKey;
  path: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    key: 'overview',
    path: '/erp/overview',
    title: 'Ümumi baxış',
    description: 'Ayrı serverdəki ERP mikroservislərinin sağlamlığı, şirkət göstəriciləri və platforma konfiqurasiyası.',
    icon: LayoutDashboard,
  },
  {
    key: 'tenants',
    path: '/erp/tenants',
    title: 'Tenantlar və DNS',
    description: 'Yeni şirkət / sahibkar hesabı yaratmaq (48 saatlıq link + mail sinxronu) və korporativ DNS idarəetməsi.',
    icon: Globe,
  },
  {
    key: 'users',
    path: '/erp/users',
    title: 'İstifadəçilər',
    description: 'ERP hesabları, 10 servis üzrə icazə matrisi, sessiya ləğvi və RBAC rollar.',
    icon: Users,
  },
  {
    key: 'email',
    path: '/erp/email',
    title: 'E-poçt',
    description: 'mail.uyol.app korporativ poçt qutuları, dəvət linkləri (outbox) və sinxron jurnalı.',
    icon: Mail,
  },
  {
    key: 'audit',
    path: '/erp/audit',
    title: 'Audit və Dəstək',
    description: 'Silinməz audit logları, şifrə yeniləmə təsdiq növbəsi və ERP elan bildirişləri.',
    icon: Activity,
  },
];

export const ErpWorkspace: React.FC = () => {
  const { isSuperAdmin, user: uyolUser } = useAuth();
  const { setPanelMode } = usePanelMode();
  const { toast } = useToast();
  const showToast = useCallback(
    (msg: string, type: 'success' | 'error' | 'info' | 'warning' = 'info') =>
      toast(type === 'warning' ? 'info' : type, msg),
    [toast],
  );
  const location = useLocation();
  const navigate = useNavigate();

  const [erpToken, setErpToken] = useState<string | null>(() => getStoredErpToken());
  const [erpUser, setErpUser] = useState<ErpAccount | null>(() => getStoredErpUser());

  // Login state for connecting to separate ERP server (erp.uyol.app)
  const [loginEmail, setLoginEmail] = useState(() => uyolUser?.email || 'admin@uyol.app');
  const [loginPassword, setLoginPassword] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  // Live ERP Data
  const [loading, setLoading] = useState(false);
  const [health, setHealth] = useState<ErpProxyHealthResponse | null>(null);
  const [config, setConfig] = useState<ErpAdminConfig | null>(null);
  const [currencies, setCurrencies] = useState<ErpCurrencyItem[]>([]);
  const [accounts, setAccounts] = useState<ErpAccount[]>([]);
  const [roles, setRoles] = useState<ErpRole[]>([]);
  const [domains, setDomains] = useState<ErpEmailDomain[]>([]);
  const [mailboxes, setMailboxes] = useState<ErpMailbox[]>([]);
  const [provisionerType, setProvisionerType] = useState('');
  const [provisionLogs, setProvisionLogs] = useState<ErpEmailProvisionLog[]>([]);
  const [outbox, setOutbox] = useState<ErpOutboxItem[]>([]);
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [auditLogs, setAuditLogs] = useState<ErpAuditLog[]>([]);
  const [resetRequests, setResetRequests] = useState<ErpPasswordResetRequest[]>([]);
  const [notifications, setNotifications] = useState<ErpNotification[]>([]);

  const loadHealth = useCallback(async () => {
    try {
      const h = await erpApi.getProxyHealth();
      setHealth(h);
    } catch {
      // Keep previous health state if proxy unreachable
    }
  }, []);

  const loadAllErpData = useCallback(async () => {
    if (!getStoredErpToken()) return;
    setLoading(true);
    try {
      const meRes = await erpApi.getMe();
      setErpUser(meRes.user);
      setStoredErpSession(getStoredErpToken() || '', meRes.user);

      const [
        healthRes,
        cfgRes,
        curRes,
        accRes,
        rolesRes,
        domRes,
        mbRes,
        outboxRes,
        logsRes,
        resetRes,
        notifRes,
      ] = await Promise.allSettled([
        erpApi.getProxyHealth(),
        erpApi.getConfig(),
        erpApi.getCurrencies(),
        erpApi.listAccounts(),
        erpApi.listRoles(),
        erpApi.listEmailDomains(),
        erpApi.listMailboxes(),
        erpApi.listOutbox(50),
        erpApi.listAuditLogs({ limit: 300 }),
        erpApi.listPasswordResetRequests(),
        erpApi.listNotifications(40),
      ]);

      if (healthRes.status === 'fulfilled') setHealth(healthRes.value);
      if (cfgRes.status === 'fulfilled') setConfig(cfgRes.value);
      if (curRes.status === 'fulfilled') setCurrencies(curRes.value.currencies || []);
      if (accRes.status === 'fulfilled') setAccounts(accRes.value.accounts || []);
      if (rolesRes.status === 'fulfilled') setRoles(rolesRes.value.roles || []);
      if (domRes.status === 'fulfilled') setDomains(domRes.value.domains || []);
      if (mbRes.status === 'fulfilled') {
        setMailboxes(mbRes.value.mailboxes || []);
        setProvisionerType(mbRes.value.provisioner_type || '');
        setProvisionLogs(mbRes.value.logs || []);
      }
      if (outboxRes.status === 'fulfilled') {
        setOutbox(outboxRes.value.emails || []);
        setSmtpConfigured(Boolean(outboxRes.value.smtp_configured));
      }
      if (logsRes.status === 'fulfilled') setAuditLogs(logsRes.value.logs || []);
      if (resetRes.status === 'fulfilled') setResetRequests(resetRes.value.requests || []);
      if (notifRes.status === 'fulfilled') setNotifications(notifRes.value.notifications || []);
    } catch (err) {
      if (axios.isAxiosError(err) && (err.response?.status === 401 || err.response?.status === 403)) {
        clearStoredErpSession();
        setErpToken(null);
        setErpUser(null);
        showToast('ERP sessiyası bitib. Zəhmət olmasa yenidən daxil olun.', 'warning');
      } else {
        showToast(extractErpError(err), 'error');
      }
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (!isSuperAdmin) return;
    void loadHealth();
    if (erpToken) {
      void loadAllErpData();
    }
  }, [isSuperAdmin, erpToken, loadHealth, loadAllErpData]);

  if (!isSuperAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  const activeSection =
    SECTIONS.find((s) => location.pathname.startsWith(s.path)) || SECTIONS[0];
  const ActiveIcon = activeSection.icon;

  const handleErpLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginEmail.trim() || !loginPassword) {
      showToast('ERP e-poçt və şifrəsini daxil edin', 'error');
      return;
    }
    setLoggingIn(true);
    try {
      const res = await erpApi.login(loginEmail.trim().toLowerCase(), loginPassword);
      setStoredErpSession(res.access_token, res.user);
      setErpToken(res.access_token);
      setErpUser(res.user);
      setLoginPassword('');
      showToast(`ERP serverinə qoşuldu: ${res.user.full_name}`, 'success');
    } catch (err) {
      showToast(extractErpError(err, 'ERP giriş uğursuz oldu'), 'error');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleErpLogout = async () => {
    await erpApi.logout();
    setErpToken(null);
    setErpUser(null);
    showToast('ERP sessiyası bağlandı', 'info');
  };

  const pendingResetCount = resetRequests.filter((r) => r.status === 'pending').length;

  return (
    <div className="space-y-6">
      {/* Brand Book Dark Header Panel for ERP Admin */}
      <div className="uyol-dark-panel px-6 py-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-[#DDF32C] mb-1">
            <Building2 className="h-3.5 w-3.5" />
            ERP Admin Panel · Super Admin
            <span className="text-[#737373]">•</span>
            <a
              href={health?.erpBaseUrl || 'https://erp.uyol.app'}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[#CCCCCC] hover:text-white normal-case"
            >
              {health?.erpBaseUrl || 'https://erp.uyol.app'}
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <h2 className="text-2xl font-semibold text-white tracking-tight flex items-center gap-2.5">
            <ActiveIcon className="h-6 w-6 text-[#DDF32C]" />
            {activeSection.title}
          </h2>
          <p className="text-xs sm:text-sm text-[#CCCCCC] mt-1">{activeSection.description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {erpUser && (
            <div className="px-3 py-1.5 rounded-[10px] bg-white/10 border border-white/15 text-xs text-white flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#DDF32C]" />
              <span className="font-medium">{erpUser.email}</span>
              <span className="text-[#CCCCCC]">({erpUser.role_code})</span>
            </div>
          )}

          {erpToken && (
            <>
              <Button variant="secondary" size="sm" onClick={loadAllErpData} isLoading={loading}>
                <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                Yenilə
              </Button>
              <Button variant="secondary" size="sm" onClick={handleErpLogout}>
                <LogOut className="h-3.5 w-3.5 mr-1.5" />
                ERP Çıxış
              </Button>
            </>
          )}

          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setPanelMode('uyol');
              navigate('/dashboard');
            }}
          >
            <ArrowLeft className="h-4 w-4 mr-1.5" />
            UYOL Panelinə qayıdın
          </Button>
        </div>
      </div>

      {/* Not Connected -> ERP Server Authentication Card */}
      {!erpToken ? (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <Card className="p-6 lg:col-span-3 space-y-5">
            <div className="flex items-start gap-3.5">
              <div className="h-11 w-11 rounded-[10px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center shrink-0">
                <Lock className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-[#333333] dark:text-[#F2F2F2]">
                  ERP Serverinə Daxil Olun (erp.uyol.app)
                </h3>
                <p className="text-xs sm:text-sm text-[#666666] dark:text-[#B5B5B5] mt-1 leading-relaxed">
                  ERP sistemi ayrı serverdə işlədiyi üçün şirkət hesabları açmaq, istifadəçiləri və mail domenlərini idarə etmək üçün ERP Super Admin hesabınızla qoşulun.
                </p>
              </div>
            </div>

            <form onSubmit={handleErpLogin} className="space-y-4">
              <Input
                label="ERP Super Admin E-poçtu"
                type="email"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="admin@uyol.app"
                required
              />
              <Input
                label="ERP Şifrəsi"
                type="password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="••••••••••••"
                required
              />
              <div className="flex items-center justify-between gap-3 pt-1">
                <a
                  href="https://erp.uyol.app"
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-medium text-[#666666] hover:text-[#333333] dark:text-[#B5B5B5] inline-flex items-center gap-1"
                >
                  erp.uyol.app portalını yeni tabda aç
                  <ExternalLink className="h-3 w-3" />
                </a>
                <Button type="submit" variant="primary" isLoading={loggingIn}>
                  ERP Serverinə Qoşul
                </Button>
              </div>
            </form>
          </Card>

          <Card className="p-6 lg:col-span-2 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
                <Server className="h-4 w-4" />
                Uzaq ERP Server Statusu
              </h4>
              <button
                type="button"
                onClick={loadHealth}
                className="text-xs text-[#666666] hover:text-[#333333] dark:text-[#B5B5B5]"
              >
                Yenilə
              </button>
            </div>

            {health ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between p-3 rounded-[10px] bg-[#F2F2F7] dark:bg-[#1E1E1E]">
                  <span className="text-xs font-medium text-[#3A3A3A] dark:text-[#CCCCCC]">
                    {health.erpBaseUrl}
                  </span>
                  <Badge variant={health.onlineCount > 0 ? 'success' : 'danger'}>
                    {health.onlineCount} / {health.totalCount} aktiv
                  </Badge>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {health.services.map((s) => (
                    <div
                      key={s.service}
                      className="px-2.5 py-2 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] flex items-center justify-between text-xs"
                    >
                      <span className="font-mono text-[#333333] dark:text-[#F2F2F2]">{s.service}</span>
                      {s.ok ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-red-500" />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#737373]">
                Server statusu yoxlanılır... Proxy hazır olduqdan sonra burada bütün 10 servisin statusu görünəcək.
              </p>
            )}
          </Card>
        </div>
      ) : (
        <>
          {/* Section quick switcher */}
          <div className="flex flex-wrap gap-2">
            {SECTIONS.map((sec) => {
              const isActive = sec.key === activeSection.key;
              return (
                <button
                  key={sec.key}
                  type="button"
                  onClick={() => navigate(sec.path)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-[10px] text-xs font-semibold transition-colors ${
                    isActive
                      ? 'bg-[#DDF32C] text-[#1E1E1E]'
                      : 'bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] text-[#3A3A3A] dark:text-[#CCCCCC] hover:bg-[#F2F2F2] dark:hover:bg-[#333333]'
                  }`}
                >
                  <sec.icon className="h-4 w-4" />
                  {sec.title}
                  {sec.key === 'audit' && pendingResetCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-[#1E1E1E] text-[#DDF32C]">
                      {pendingResetCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {activeSection.key === 'overview' && (
            <ErpOverviewTab
              loading={loading}
              health={health}
              config={config}
              currencies={currencies}
              accounts={accounts}
              roles={roles}
              domains={domains}
              mailboxes={mailboxes}
              resetRequests={resetRequests}
              onRefresh={loadAllErpData}
              onNavigateTab={(path) => navigate(path)}
            />
          )}

          {activeSection.key === 'tenants' && (
            <ErpTenantsDnsTab
              accounts={accounts}
              domains={domains}
              onRefresh={loadAllErpData}
            />
          )}

          {activeSection.key === 'users' && (
            <ErpUsersTab
              accounts={accounts}
              roles={roles}
              onRefresh={loadAllErpData}
            />
          )}

          {activeSection.key === 'email' && (
            <ErpEmailTab
              mailboxes={mailboxes}
              provisionerType={provisionerType}
              provisionLogs={provisionLogs}
              outbox={outbox}
              smtpConfigured={smtpConfigured}
              onRefresh={loadAllErpData}
            />
          )}

          {activeSection.key === 'audit' && (
            <ErpAuditSupportTab
              auditLogs={auditLogs}
              resetRequests={resetRequests}
              notifications={notifications}
              onRefresh={loadAllErpData}
            />
          )}
        </>
      )}
    </div>
  );
};

export default ErpWorkspace;
