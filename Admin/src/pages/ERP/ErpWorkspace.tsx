import React, { useCallback, useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Building2,
  Calendar,
  Coins,
  CreditCard,
  ExternalLink,
  FileText,
  Globe,
  Inbox,
  LayoutDashboard,
  Mail,
  Megaphone,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Tags,
  Truck,
  Users,
  Wifi,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { usePanelMode } from '../../context/PanelModeContext';
import { useToast } from '../../components/ui/Toast';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import { erpApi } from '../../api/erp.api';
import { accountsApi } from '../../api/accounts.api';
import { headlessMailApi } from '../../api/headlessMail.api';
import {
  FALLBACK_ERP_SERVICES,
  type ErpAdminConfig,
  type ErpAuditLog,
  type ErpCurrencyItem,
  type ErpPlatformService,
  type ErpProxyHealthResponse,
  type ErpServiceCatalogResult,
} from '../../types/erp';
import type {
  CentralAccount,
  CentralAuditLog,
  CentralRoleDefinition,
} from '../../types/accounts';
import type { HeadlessMailbox, MailAlias } from '../../types/headlessMail';
import {
  addRoadAudit,
  cloneRoadState,
  dmy,
  loadRoadState,
  saveRoadState,
  tickCurrencies,
  type RoadDocLang,
  type RoadState,
} from '../../utils/roadBillingStore';
import ErpOverviewTab from './ErpOverviewTab';
import ErpTenantsDnsTab from './ErpTenantsDnsTab';
import ErpUsersTab from './ErpUsersTab';
import ErpEmailTab from './ErpEmailTab';
import ErpAuditSupportTab from './ErpAuditSupportTab';
import RoadRequestsTab from './RoadRequestsTab';
import RoadCompaniesTab from './RoadCompaniesTab';
import { RoadInvoicesTab, RoadPaymentsTab } from './RoadFinanceTabs';
import RoadDriversTab from './RoadDriversTab';
import {
  RoadAppDistTab,
  RoadCurrenciesTab,
  RoadEsimTab,
  RoadRequisitesTab,
  RoadTariffsTab,
  RoadVpnTab,
} from './RoadSettingsTabs';
import RoadDocumentModal, { type RoadDocSpec } from './RoadDocumentModal';
import { LogisticsLeadsTab } from './LogisticsLeadsTab';
import { LogisticsLandingStatsTab } from './LogisticsLandingStatsTab';
import { ErpGlobalRolesTab } from './ErpGlobalRolesTab';
import { ErpReleasesTab } from './ErpReleasesTab';

type ErpSectionKey =
  | 'overview'
  | 'requests'
  | 'landing-stats'
  | 'tenants'
  | 'global-roles'
  | 'releases'
  | 'invoices'
  | 'payments'
  | 'drivers'
  | 'users'
  | 'email'
  | 'tariffs'
  | 'currencies'
  | 'esim'
  | 'vpn'
  | 'app-distribution'
  | 'requisites'
  | 'audit';

const SECTIONS: {
  key: ErpSectionKey;
  path: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'core' | 'settings';
}[] = [
  {
    key: 'overview',
    path: '/erp/overview',
    title: 'Panel (Ümumi baxış)',
    description: 'Avans balansı gəliri, 6 aylıq hesabat, bütün ERP mikroservislərinin canlı statusu və platforma konfiqurasiyası.',
    icon: LayoutDashboard,
    group: 'core',
  },
  {
    key: 'requests',
    path: '/erp/requests',
    title: 'Müraciətlər',
    description: 'logistics.uyol.app canlı biznes müraciətləri, sürətli ERP_BUSINESS_ADMIN yaradılması, CSV ixracı və Road onboarding axını.',
    icon: Inbox,
    group: 'core',
  },
  {
    key: 'landing-stats',
    path: '/erp/landing-stats',
    title: 'Landing Statistikası',
    description: 'logistics.uyol.app baxışları, unikal ziyarətçilər, konversiya qıfı, dil/cihaz/bölmə və UTM/referrer analitikası.',
    icon: BarChart3,
    group: 'core',
  },
  {
    key: 'tenants',
    path: '/erp/tenants',
    title: 'Şirkətlər & Biznes Admin',
    description: 'Canlı Biznes Admin hesabları, 1 aylıq dinamik servis icazələri və Road SaaS şirkət balansı, tarif, reys və modulları.',
    icon: Building2,
    group: 'core',
  },
  {
    key: 'global-roles',
    path: '/erp/global-roles',
    title: 'Qlobal Rollar & İcazələr',
    description: 'Bütün ERP şirkətləri üçün standart qlobal rollar və dinamik atomar icazə matrisi (şirkət rollarına müdaxilə yoxdur).',
    icon: ShieldCheck,
    group: 'core',
  },
  {
    key: 'releases',
    path: '/erp/releases',
    title: 'Yeniliklər & Versiyalar',
    description: 'ERP Ana Səhifəsində bütün istifadəçilərə canlı görünən platforma versiyaları, yeniliklər və bərkidilmiş elanlar.',
    icon: Megaphone,
    group: 'core',
  },
  {
    key: 'invoices',
    path: '/erp/invoices',
    title: 'Hesab-faktura və Aktlar',
    description: 'Avans hesab-fakturaları, aylıq və aktivləşdirmə aktları, e-qaimə qeydiyyatı və AZ/EN/RU sənəd çapı.',
    icon: Receipt,
    group: 'core',
  },
  {
    key: 'payments',
    path: '/erp/payments',
    title: 'Ödənişlər',
    description: 'Bank köçürmələri, CIBPAY kart ödənişləri, storno əməliyyatları və şirkətlərə qaytarılan balanslar.',
    icon: CreditCard,
    group: 'core',
  },
  {
    key: 'drivers',
    path: '/erp/drivers',
    title: 'Sürücülər (ERP)',
    description: 'Şirkət işçiləri və müstəqil yük sürücüləri, GPS status, sənəd yoxlaması, maşın təsdiqi və e-SIM.',
    icon: Truck,
    group: 'core',
  },
  {
    key: 'users',
    path: '/erp/users',
    title: 'ERP İstifadəçiləri',
    description: 'accounts.uyol.app üzərindəki bütün ERP hesabları, rollar, tenantlar, OTP təsdiqi və sessiyalar.',
    icon: Users,
    group: 'core',
  },
  {
    key: 'email',
    path: '/erp/email',
    title: 'E-poçt',
    description: 'ERP şirkətləri üçün mail.uyol.app poçt qutuları və paylama qrupları.',
    icon: Mail,
    group: 'core',
  },
  {
    key: 'tariffs',
    path: '/erp/tariffs',
    title: 'Standart Tariflər',
    description: '6 valyuta (AZN, USD, EUR, RUB, TRY, CNY) üzrə standart aktivləşdirmə, reys haqqı (20 AZN) və aylıq minimum.',
    icon: Tags,
    group: 'settings',
  },
  {
    key: 'currencies',
    path: '/erp/currencies',
    title: 'Valyutalar və Məzənnə',
    description: 'Platforma billing məzənnələri (1 vahid = AZN) və canlı logistics.uyol.app hesabat valyutaları.',
    icon: Coins,
    group: 'settings',
  },
  {
    key: 'esim',
    path: '/erp/esim',
    title: 'e-SIM Paketləri',
    description: 'Sürücü tətbiqində marşruta görə təklif olunan regional e-SIM paketləri, maya dəyəri, satış qiyməti və marja.',
    icon: Wifi,
    group: 'settings',
  },
  {
    key: 'vpn',
    path: '/erp/vpn',
    title: 'VPN Ölkələri',
    description: 'Ölkələr üzrə VPN, rouminq e-SIM və lokal provayder bağlantı rejimləri.',
    icon: Globe,
    group: 'settings',
  },
  {
    key: 'app-distribution',
    path: '/erp/app-distribution',
    title: 'Tətbiqin Paylanması',
    description: 'UYOL Driver Android APK, iPhone TestFlight linkləri, cari versiya və SMS dəvət şablonu.',
    icon: Smartphone,
    group: 'settings',
  },
  {
    key: 'requisites',
    path: '/erp/requisites',
    title: 'Bizim Rekvizitlər',
    description: 'İcraçının hüquqi rekvizitləri (AZ/EN), ƏDV dərəcəsi və CIBPAY kart ödəniş valyutaları.',
    icon: FileText,
    group: 'settings',
  },
  {
    key: 'audit',
    path: '/erp/audit',
    title: 'Audit və Dəstək',
    description: 'Platforma billing auditi, accounts.uyol.app ERP hesab logları və logistics.uyol.app silinməz mikroservis jurnalı.',
    icon: Activity,
    group: 'settings',
  },
];

export const ErpWorkspace: React.FC = () => {
  const { isSuperAdmin, accountsConnected } = useAuth();
  const { setPanelMode } = usePanelMode();
  const { toast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(false);

  // Road Logistics SaaS Store (persisted in localStorage)
  const [roadState, setRoadState] = useState<RoadState>(() => loadRoadState());
  const [activeDoc, setActiveDoc] = useState<{ spec: RoadDocSpec; lang: RoadDocLang } | null>(null);
  const [selectedRoadCompanyId, setSelectedRoadCompanyId] = useState<string | null>(null);
  const [tenantsSubMode, setTenantsSubMode] = useState<'business-admins' | 'road-saas'>('business-admins');
  const [requestsSubMode, setRequestsSubMode] = useState<'logistics-leads' | 'logistics-stats' | 'road-pipeline'>('logistics-leads');

  // Live ERP server data + dynamic Service Discovery Catalog
  const [health, setHealth] = useState<ErpProxyHealthResponse | null>(null);
  const [config, setConfig] = useState<ErpAdminConfig | null>(null);
  const [currencies, setCurrencies] = useState<ErpCurrencyItem[]>([]);
  const [erpLogs, setErpLogs] = useState<ErpAuditLog[]>([]);
  const [serviceCatalog, setServiceCatalog] = useState<ErpPlatformService[]>(FALLBACK_ERP_SERVICES);
  const [catalogResult, setCatalogResult] = useState<ErpServiceCatalogResult | null>(null);
  const [syncingCatalog, setSyncingCatalog] = useState(false);

  // Live accounts.uyol.app ERP data
  const [erpAccounts, setErpAccounts] = useState<CentralAccount[]>([]);
  const [erpRoles, setErpRoles] = useState<CentralRoleDefinition[]>([]);
  const [accountsErpLogs, setAccountsErpLogs] = useState<CentralAuditLog[]>([]);

  // Live mail.uyol.app data
  const [mailboxes, setMailboxes] = useState<HeadlessMailbox[]>([]);
  const [aliases, setAliases] = useState<MailAlias[]>([]);

  const mutateRoad = useCallback(
    (fn: (draft: RoadState) => void, toastMsg?: string) => {
      setRoadState((prev) => {
        const next = cloneRoadState(prev);
        fn(next);
        tickCurrencies(next);
        saveRoadState(next);
        return next;
      });
      if (toastMsg) toast('success', toastMsg);
    },
    [toast],
  );

  const openRoadCompany = useCallback(
    (companyId: string) => {
      setSelectedRoadCompanyId(companyId);
      setTenantsSubMode('road-saas');
      navigate('/erp/tenants');
    },
    [navigate],
  );

  const syncServiceCatalog = useCallback(
    async (forceRefresh = true) => {
      setSyncingCatalog(true);
      try {
        const res = await erpApi.getPlatformServices(forceRefresh);
        setServiceCatalog(res.services);
        setCatalogResult(res);
        if (forceRefresh) {
          if (res.source === 'live') {
            toast('success', `ERP servis kataloqu yeniləndi (${res.services.length} servis tapıldı)`);
          } else {
            toast('info', res.error || `Keş/ehtiyat kataloq istifadə olunur (${res.services.length} servis)`);
          }
        }
      } finally {
        setSyncingCatalog(false);
      }
    },
    [toast],
  );

  const loadAllData = useCallback(async () => {
    setLoading(true);
    try {
      const [
        catalogRes,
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
        erpApi.getPlatformServices(false),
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

      if (catalogRes.status === 'fulfilled') {
        setServiceCatalog(catalogRes.value.services);
        setCatalogResult(catalogRes.value);
      }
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
      {/* Brand Book Dark Header Panel */}
      <div className="uyol-dark-panel px-6 py-5 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-[#DDF32C] mb-1">
            <Building2 className="h-3.5 w-3.5" />
            UYOL Logistics · ERP Platforma Admini (Super Admin)
            <span className="text-[#737373]">•</span>
            <a
              href={health?.erpBaseUrl || 'https://logistics.uyol.app'}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[#CCCCCC] hover:text-white normal-case"
            >
              {health?.erpBaseUrl || 'https://logistics.uyol.app'}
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
          {/* Road Simulation Date Control */}
          <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[10px] bg-white/10 border border-white/15 text-xs text-[#CCCCCC]">
            <Calendar className="h-3.5 w-3.5 text-[#DDF32C]" />
            <span className="hidden sm:inline">Billing tarixi:</span>
            <input
              type="date"
              value={roadState.today}
              onChange={(e) => {
                const v = e.target.value;
                if (!v) return;
                mutateRoad((S) => {
                  S.today = v;
                  addRoadAudit(S, `Test tarixi dəyişdi: ${dmy(v)}`);
                });
              }}
              className="bg-transparent text-white font-mono text-xs focus:outline-none [color-scheme:dark]"
            />
          </label>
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

      {!accountsConnected && (
        <Card className="p-4 border-l-4 border-l-[#DDF32C] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs sm:text-sm">
            <ShieldCheck className="h-5 w-5 text-[#333333] dark:text-[#DDF32C] shrink-0 mt-0.5" />
            <p className="text-[#3A3A3A] dark:text-[#CCCCCC]">
              Biznes admin hesabları və 1 aylıq servis icazələri <strong>accounts.uyol.app</strong> üzərində saxlanır. Mərkəzi Hesab sessiyanızı aktivləşdirin.
            </p>
          </div>
          <Button size="sm" variant="primary" onClick={() => navigate('/admin/accounts')}>
            accounts.uyol.app-a Qoşul
          </Button>
        </Card>
      )}

      {/* Quick Core Section Switcher */}
      <div className="flex flex-wrap gap-1.5">
        {SECTIONS.filter((s) => s.group === 'core').map((sec) => {
          const isActive = sec.key === activeSection.key;
          return (
            <button
              key={sec.key}
              type="button"
              onClick={() => navigate(sec.path)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-semibold transition-colors ${
                isActive
                  ? 'bg-[#DDF32C] text-[#1E1E1E]'
                  : 'bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] text-[#3A3A3A] dark:text-[#CCCCCC] hover:bg-[#F2F2F2] dark:hover:bg-[#333333]'
              }`}
            >
              <sec.icon className="h-3.5 w-3.5" />
              {sec.title}
            </button>
          );
        })}
      </div>

      {/* SECTION CONTENT */}
      {activeSection.key === 'overview' && (
        <ErpOverviewTab
          loading={loading}
          health={health}
          config={config}
          currencies={currencies}
          erpAccounts={erpAccounts}
          erpRoles={erpRoles}
          mailboxes={mailboxes}
          serviceCatalog={serviceCatalog}
          catalogResult={catalogResult}
          syncingCatalog={syncingCatalog}
          onSyncCatalog={() => void syncServiceCatalog(true)}
          roadState={roadState}
          mutateRoad={mutateRoad}
          onRefresh={loadAllData}
          onNavigateTab={(path) => navigate(path)}
          onOpenRoadCompany={openRoadCompany}
        />
      )}

      {activeSection.key === 'requests' && (
        <div className="space-y-5">
          {/* Sub-mode switcher inside Müraciətlər */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setRequestsSubMode('logistics-leads')}
              className={`px-4 py-2 rounded-[10px] text-xs font-semibold transition-colors ${
                requestsSubMode === 'logistics-leads'
                  ? 'bg-[#1E1E1E] text-[#DDF32C] border border-[#1E1E1E]'
                  : 'bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] text-[#3A3A3A] dark:text-[#CCCCCC]'
              }`}
            >
              logistics.uyol.app Müraciətləri (Canlı)
            </button>
            <button
              type="button"
              onClick={() => setRequestsSubMode('logistics-stats')}
              className={`px-4 py-2 rounded-[10px] text-xs font-semibold transition-colors ${
                requestsSubMode === 'logistics-stats'
                  ? 'bg-[#1E1E1E] text-[#DDF32C] border border-[#1E1E1E]'
                  : 'bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] text-[#3A3A3A] dark:text-[#CCCCCC]'
              }`}
            >
              logistics.uyol.app Statistikası
            </button>
            <button
              type="button"
              onClick={() => setRequestsSubMode('road-pipeline')}
              className={`px-4 py-2 rounded-[10px] text-xs font-semibold transition-colors ${
                requestsSubMode === 'road-pipeline'
                  ? 'bg-[#1E1E1E] text-[#DDF32C] border border-[#1E1E1E]'
                  : 'bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] text-[#3A3A3A] dark:text-[#CCCCCC]'
              }`}
            >
              Road SaaS Pipeline ({roadState.apps.length})
            </button>
          </div>

          {requestsSubMode === 'logistics-leads' && (
            <LogisticsLeadsTab
              serviceCatalog={serviceCatalog}
              onAccountCreated={loadAllData}
              onOpenConnectAccounts={() => navigate('/admin/accounts')}
            />
          )}

          {requestsSubMode === 'logistics-stats' && (
            <LogisticsLandingStatsTab
              onOpenLeads={() => setRequestsSubMode('logistics-leads')}
              onOpenConnectAccounts={() => navigate('/admin/accounts')}
            />
          )}

          {requestsSubMode === 'road-pipeline' && (
            <RoadRequestsTab
              state={roadState}
              mutate={mutateRoad}
              onOpenDoc={(spec, lang) => setActiveDoc({ spec, lang: lang || 'az' })}
              onOpenCompany={openRoadCompany}
            />
          )}
        </div>
      )}

      {activeSection.key === 'landing-stats' && (
        <LogisticsLandingStatsTab
          onOpenLeads={() => {
            setRequestsSubMode('logistics-leads');
            navigate('/erp/requests');
          }}
          onOpenConnectAccounts={() => navigate('/admin/accounts')}
        />
      )}

      {activeSection.key === 'tenants' && (
        <div className="space-y-5">
          {/* Dual Sub-Mode Switcher: Live Business Admins & 1-Month Service Access + Road SaaS Companies & Billing */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTenantsSubMode('business-admins')}
              className={`px-4 py-2 rounded-[10px] text-xs font-semibold transition-colors ${
                tenantsSubMode === 'business-admins'
                  ? 'bg-[#1E1E1E] text-[#DDF32C] border border-[#1E1E1E]'
                  : 'bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] text-[#3A3A3A] dark:text-[#CCCCCC]'
              }`}
            >
              Biznes Admin & 1 Aylıq Servis İcazələri (Canlı accounts.uyol.app)
            </button>
            <button
              type="button"
              onClick={() => setTenantsSubMode('road-saas')}
              className={`px-4 py-2 rounded-[10px] text-xs font-semibold transition-colors ${
                tenantsSubMode === 'road-saas'
                  ? 'bg-[#1E1E1E] text-[#DDF32C] border border-[#1E1E1E]'
                  : 'bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] text-[#3A3A3A] dark:text-[#CCCCCC]'
              }`}
            >
              SaaS Şirkətlər, Avans Balansı & Tariflər (Road · {roadState.cos.length})
            </button>
          </div>

          {tenantsSubMode === 'business-admins' ? (
            <ErpTenantsDnsTab
              erpAccounts={erpAccounts}
              serviceCatalog={serviceCatalog}
              catalogResult={catalogResult}
              syncingCatalog={syncingCatalog}
              onSyncCatalog={() => void syncServiceCatalog(true)}
              onRefresh={loadAllData}
              onOpenConnectAccounts={() => navigate('/admin/accounts')}
            />
          ) : (
            <RoadCompaniesTab
              state={roadState}
              mutate={mutateRoad}
              selectedCompanyId={selectedRoadCompanyId}
              onSelectCompany={setSelectedRoadCompanyId}
              onOpenDoc={(spec, lang) => setActiveDoc({ spec, lang: lang || 'az' })}
            />
          )}
        </div>
      )}

      {activeSection.key === 'global-roles' && (
        <ErpGlobalRolesTab onOpenConnectAccounts={() => navigate('/admin/accounts')} />
      )}

      {activeSection.key === 'releases' && (
        <ErpReleasesTab onOpenConnectAccounts={() => navigate('/admin/accounts')} />
      )}

      {activeSection.key === 'invoices' && (
        <RoadInvoicesTab
          state={roadState}
          mutate={mutateRoad}
          onOpenDoc={(spec, lang) => setActiveDoc({ spec, lang: lang || 'az' })}
          onOpenCompany={openRoadCompany}
        />
      )}

      {activeSection.key === 'payments' && (
        <RoadPaymentsTab
          state={roadState}
          mutate={mutateRoad}
          onOpenDoc={(spec, lang) => setActiveDoc({ spec, lang: lang || 'az' })}
          onOpenCompany={openRoadCompany}
        />
      )}

      {activeSection.key === 'drivers' && (
        <RoadDriversTab
          state={roadState}
          mutate={mutateRoad}
          onOpenCompany={openRoadCompany}
        />
      )}

      {activeSection.key === 'users' && (
        <ErpUsersTab
          erpAccounts={erpAccounts}
          erpRoles={erpRoles}
          serviceCatalog={serviceCatalog}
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

      {activeSection.key === 'tariffs' && (
        <RoadTariffsTab state={roadState} mutate={mutateRoad} />
      )}

      {activeSection.key === 'currencies' && (
        <RoadCurrenciesTab
          state={roadState}
          mutate={mutateRoad}
          liveCurrencies={currencies}
        />
      )}

      {activeSection.key === 'esim' && (
        <RoadEsimTab state={roadState} mutate={mutateRoad} />
      )}

      {activeSection.key === 'vpn' && (
        <RoadVpnTab state={roadState} mutate={mutateRoad} />
      )}

      {activeSection.key === 'app-distribution' && (
        <RoadAppDistTab state={roadState} mutate={mutateRoad} />
      )}

      {activeSection.key === 'requisites' && (
        <RoadRequisitesTab state={roadState} mutate={mutateRoad} />
      )}

      {activeSection.key === 'audit' && (
        <ErpAuditSupportTab
          erpLogs={erpLogs}
          accountsErpLogs={accountsErpLogs}
          roadAuditLogs={roadState.audit}
        />
      )}

      {/* Bilingual Document Viewer Modal (AZ / EN / RU + PDF Print) */}
      {activeDoc && (
        <RoadDocumentModal
          state={roadState}
          doc={activeDoc.spec}
          initialLang={activeDoc.lang}
          onClose={() => setActiveDoc(null)}
        />
      )}
    </div>
  );
};

export default ErpWorkspace;
