import React, { useCallback, useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  Building2,
  ExternalLink,
  Globe,
  LayoutDashboard,
  Mail,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { usePanelMode } from '../../context/PanelModeContext';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import { erpApi } from '../../api/erp.api';
import { accountsApi } from '../../api/accounts.api';
import { headlessMailApi } from '../../api/headlessMail.api';
import type {
  ErpAdminConfig,
  ErpAuditLog,
  ErpCurrencyItem,
  ErpProxyHealthResponse,
} from '../../types/erp';
import type {
  CentralAccount,
  CentralAuditLog,
  CentralRoleDefinition,
} from '../../types/accounts';
import type { HeadlessMailbox, MailAlias } from '../../types/headlessMail';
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
    description: 'ERP mikroservislərinin sağlamlığı, şirkət biznes admin göstəriciləri və platforma konfiqurasiyası.',
    icon: LayoutDashboard,
  },
  {
    key: 'tenants',
    path: '/erp/tenants',
    title: 'Şirkətlər & Biznes Adminlər',
    description: 'Şirkətlər üçün ERP Biznes Admin (ERP_BUSINESS_ADMIN) hesabları açın və idarə edin.',
    icon: Globe,
  },
  {
    key: 'users',
    path: '/erp/users',
    title: 'ERP İstifadəçiləri',
    description: 'accounts.uyol.app üzərindəki bütün ERP hesabları, rollar, tenantlar və sessiyalar.',
    icon: Users,
  },
  {
    key: 'email',
    path: '/erp/email',
    title: 'E-poçt',
    description: 'ERP şirkətləri üçün mail.uyol.app poçt qutuları və paylama qrupları.',
    icon: Mail,
  },
  {
    key: 'audit',
    path: '/erp/audit',
    title: 'Audit və Dəstək',
    description: 'accounts.uyol.app ERP hesab logları və erp.uyol.app silinməz mikroservis audit jurnalı.',
    icon: Activity,
  },
];

export const ErpWorkspace: React.FC = () => {
  const { isSuperAdmin, accountsConnected } = useAuth();
  const { setPanelMode } = usePanelMode();
  const location = useLocation();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(false);

  // Live ERP server data (no separate ERP login needed!)
  const [health, setHealth] = useState<ErpProxyHealthResponse | null>(null);
  const [config, setConfig] = useState<ErpAdminConfig | null>(null);
  const [currencies, setCurrencies] = useState<ErpCurrencyItem[]>([]);
  const [erpLogs, setErpLogs] = useState<ErpAuditLog[]>([]);

  // Live accounts.uyol.app ERP data (SSO via SuperAdmin's main session!)
  const [erpAccounts, setErpAccounts] = useState<CentralAccount[]>([]);
  const [erpRoles, setErpRoles] = useState<CentralRoleDefinition[]>([]);
  const [accountsErpLogs, setAccountsErpLogs] = useState<CentralAuditLog[]>([]);

  // Live mail.uyol.app data
  const [mailboxes, setMailboxes] = useState<HeadlessMailbox[]>([]);
  const [aliases, setAliases] = useState<MailAlias[]>([]);

  const loadAllData = useCallback(async () => {
    setLoading(true);
    try {
      const [
        healthRes,
        cfgRes,
        curRes,
        erpLogsRes,
        accRes,
        rolesRes,
        accLogsRes,
        mbRes,
        alRes,
      ] = await Promise.allSettled([
        erpApi.getProxyHealth(),
        erpApi.getConfig(),
        erpApi.getCurrencies(),
        erpApi.listAuditLogs({ limit: 250 }),
        accountsConnected ? accountsApi.listAccounts({ systemCode: 'ERP', limit: 200 }) : Promise.resolve(null),
        accountsConnected ? accountsApi.listRoles(false) : Promise.resolve(null),
        accountsConnected ? accountsApi.listAuditLogs({ systemCode: 'ERP', limit: 120 }) : Promise.resolve(null),
        accountsConnected ? headlessMailApi.listAdminMailboxes() : Promise.resolve([]),
        accountsConnected ? headlessMailApi.listAliases() : Promise.resolve([]),
      ]);

      if (healthRes.status === 'fulfilled') setHealth(healthRes.value);
      if (cfgRes.status === 'fulfilled') setConfig(cfgRes.value);
      if (curRes.status === 'fulfilled') setCurrencies(curRes.value.currencies || []);
      if (erpLogsRes.status === 'fulfilled') setErpLogs(erpLogsRes.value.logs || []);

      if (accRes.status === 'fulfilled' && accRes.value) {
        setErpAccounts(accRes.value.items || []);
      }
      if (rolesRes.status === 'fulfilled' && rolesRes.value) {
        const allRoles = rolesRes.value.roles || [];
        setErpRoles(
          allRoles.filter(
            (r) => r.defaultSystemCode === 'ERP' || r.code.startsWith('ERP_'),
          ),
        );
      }
      if (accLogsRes.status === 'fulfilled' && accLogsRes.value) {
        setAccountsErpLogs(accLogsRes.value.items || []);
      }
      if (mbRes.status === 'fulfilled') setMailboxes(mbRes.value || []);
      if (alRes.status === 'fulfilled') setAliases(alRes.value || []);
    } finally {
      setLoading(false);
    }
  }, [accountsConnected]);

  useEffect(() => {
    if (!isSuperAdmin) return;
    void loadAllData();
  }, [isSuperAdmin, loadAllData]);

  if (!isSuperAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  const activeSection =
    SECTIONS.find((s) => location.pathname.startsWith(s.path)) || SECTIONS[0];
  const ActiveIcon = activeSection.icon;

  return (
    <div className="space-y-6">
      {/* Brand Book Dark Header Panel — Direct SuperAdmin Access (NO separate ERP login!) */}
      <div className="uyol-dark-panel px-6 py-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-[#DDF32C] mb-1">
            <Building2 className="h-3.5 w-3.5" />
            ERP Admin Panel · Yalnız Super Admin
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
          <Button variant="secondary" size="sm" onClick={loadAllData} isLoading={loading}>
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
            Yenilə
          </Button>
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

      {/* Gentle banner only if user logged in with an old non-accounts.uyol.app legacy session */}
      {!accountsConnected && (
        <Card className="p-4 border-l-4 border-l-[#DDF32C] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs sm:text-sm">
            <ShieldCheck className="h-5 w-5 text-[#333333] dark:text-[#DDF32C] shrink-0 mt-0.5" />
            <p className="text-[#3A3A3A] dark:text-[#CCCCCC]">
              Biznes admin hesabları <strong>accounts.uyol.app</strong> üzərində yaradılır. Hesab yaratmaq üçün Mərkəzi Hesab sessiyanızı aktivləşdirin (çıxıb yenidən daxil olun və ya Mərkəzi Hesablar səhifəsindən qoşulun).
            </p>
          </div>
          <Button size="sm" variant="primary" onClick={() => navigate('/admin/accounts')}>
            accounts.uyol.app-a Qoşul
          </Button>
        </Card>
      )}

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
          erpAccounts={erpAccounts}
          erpRoles={erpRoles}
          mailboxes={mailboxes}
          onRefresh={loadAllData}
          onNavigateTab={(path) => navigate(path)}
        />
      )}

      {activeSection.key === 'tenants' && (
        <ErpTenantsDnsTab
          erpAccounts={erpAccounts}
          onRefresh={loadAllData}
        />
      )}

      {activeSection.key === 'users' && (
        <ErpUsersTab
          erpAccounts={erpAccounts}
          erpRoles={erpRoles}
          onRefresh={loadAllData}
        />
      )}

      {activeSection.key === 'email' && (
        <ErpEmailTab
          mailboxes={mailboxes}
          aliases={aliases}
          onRefresh={loadAllData}
        />
      )}

      {activeSection.key === 'audit' && (
        <ErpAuditSupportTab
          erpLogs={erpLogs}
          accountsErpLogs={accountsErpLogs}
        />
      )}
    </div>
  );
};

export default ErpWorkspace;
