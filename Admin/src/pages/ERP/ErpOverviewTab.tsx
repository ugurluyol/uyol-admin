import React, { useState } from 'react';
import {
  Activity,
  Building2,
  CheckCircle2,
  Coins,
  Globe,
  KeyRound,
  Mail,
  RefreshCw,
  Server,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Skeleton from '../../components/ui/Skeleton';
import { useToast } from '../../components/ui/Toast';
import { erpApi, extractErpError } from '../../api/erp.api';
import {
  ERP_SERVICES_CATALOG,
  type ErpAccount,
  type ErpAdminConfig,
  type ErpCurrencyItem,
  type ErpEmailDomain,
  type ErpMailbox,
  type ErpPasswordResetRequest,
  type ErpProxyHealthResponse,
  type ErpRole,
} from '../../types/erp';

interface ErpOverviewTabProps {
  loading: boolean;
  health: ErpProxyHealthResponse | null;
  config: ErpAdminConfig | null;
  currencies: ErpCurrencyItem[];
  accounts: ErpAccount[];
  roles: ErpRole[];
  domains: ErpEmailDomain[];
  mailboxes: ErpMailbox[];
  resetRequests: ErpPasswordResetRequest[];
  onRefresh: () => Promise<void>;
  onNavigateTab: (path: string) => void;
}

const formatNum = (n: number) => new Intl.NumberFormat('az-AZ').format(n);

export const ErpOverviewTab: React.FC<ErpOverviewTabProps> = ({
  loading,
  health,
  config,
  currencies,
  accounts,
  roles,
  domains,
  mailboxes,
  resetRequests,
  onRefresh,
  onNavigateTab,
}) => {
  const { toast } = useToast();
  const showToast = (msg: string, type: 'success' | 'error' | 'info' = 'info') => toast(type, msg);
  const [savingConfig, setSavingConfig] = useState(false);

  const ownersCount = accounts.filter((a) => a.role_code === 'owner').length;
  const activeCount = accounts.filter((a) => a.status === 'active').length;
  const pendingPwCount = accounts.filter((a) => a.status === 'pending_password').length;
  const pendingResets = resetRequests.filter((r) => r.status === 'pending').length;

  const toggleModule = async (field: 'finance_service_enabled' | 'hr_service_enabled') => {
    if (!config) return;
    setSavingConfig(true);
    try {
      await erpApi.patchConfig({ [field]: !config[field] });
      showToast('ERP platforma konfiqurasiyası yeniləndi', 'success');
      await onRefresh();
    } catch (err) {
      showToast(extractErpError(err), 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-28 w-full rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  const kpis = [
    {
      label: 'Şirkət Sahibkarları',
      value: formatNum(ownersCount),
      sub: `${formatNum(accounts.length)} ümumi ERP hesabı`,
      icon: Building2,
      actionPath: '/erp/tenants',
    },
    {
      label: 'Aktiv İstifadəçilər',
      value: formatNum(activeCount),
      sub: `${formatNum(pendingPwCount)} şifrə təyini gözləyir`,
      icon: Users,
      actionPath: '/erp/users',
    },
    {
      label: 'E-poçt Qutuları & Domenlər',
      value: formatNum(mailboxes.length),
      sub: `${formatNum(domains.length)} qoşulmuş domen`,
      icon: Mail,
      actionPath: '/erp/email',
    },
    {
      label: 'Gözləyən Təsdiqlər',
      value: formatNum(pendingResets),
      sub: `${formatNum(roles.length)} aktiv RBAC rolu`,
      icon: KeyRound,
      actionPath: '/erp/audit',
    },
  ];

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((item) => (
          <Card
            key={item.label}
            className="p-5 cursor-pointer hover:border-[#DDF32C] transition-colors"
            onClick={() => onNavigateTab(item.actionPath)}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#666666] dark:text-[#B5B5B5]">
                  {item.label}
                </p>
                <p className="text-2xl font-bold text-[#333333] dark:text-[#F2F2F2] mt-1.5">
                  {item.value}
                </p>
                <p className="text-xs text-[#737373] dark:text-[#999999] mt-1">{item.sub}</p>
              </div>
              <div className="h-10 w-10 rounded-[10px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center shrink-0">
                <item.icon className="h-5 w-5" />
              </div>
            </div>
          </Card>
        ))}
      </div>

      {/* Microservices Live Health Grid */}
      <Card className="p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
              <Server className="h-4 w-4 text-[#333333] dark:text-[#DDF32C]" />
              ERP Mikroservislərin Canlı Vəziyyəti
            </h3>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
              Ayrı ERP serveri ({health?.erpBaseUrl || 'https://erp.uyol.app'}) üzərindəki 10 servisin statusu
            </p>
          </div>
          <div className="flex items-center gap-2">
            {health && (
              <Badge variant={health.onlineCount === health.totalCount ? 'success' : 'warning'}>
                {health.onlineCount} / {health.totalCount} aktiv
              </Badge>
            )}
            <Button variant="secondary" size="sm" onClick={onRefresh}>
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
              Yoxla
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {ERP_SERVICES_CATALOG.map((svcMeta) => {
            const probe = health?.services.find((s) => s.service === svcMeta.id);
            const isOnline = probe?.ok ?? false;
            return (
              <div
                key={svcMeta.id}
                className="p-3.5 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#F2F2F7]/60 dark:bg-[#1E1E1E]/60 flex flex-col justify-between gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold text-[#333333] dark:text-[#F2F2F2] leading-snug">
                    {svcMeta.label}
                  </span>
                  {isOnline ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <XCircle className="h-4 w-4 text-red-500 shrink-0" />
                  )}
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#737373] dark:text-[#999999]">
                  <span>/svc/{svcMeta.id}</span>
                  <span className={isOnline ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-red-500'}>
                    {isOnline ? (probe?.version ? `v${probe.version}` : 'Aktiv') : 'Əlçatmaz'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Platform Config & Currencies */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
              <ShieldCheck className="h-4 w-4" />
              Platforma Modulları & Konfiqurasiya
            </h3>
            <Badge variant="brand">{config?.base_currency || 'AZN'}</Badge>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between p-3.5 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333]">
              <div>
                <p className="text-sm font-medium text-[#333333] dark:text-[#F2F2F2]">
                  Maliyyə Modulu (03-finance)
                </p>
                <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
                  Aktiv olduqda valyutalar və hesabatlar Maliyyə servisindən idarə olunur
                </p>
              </div>
              <Button
                size="sm"
                variant={config?.finance_service_enabled ? 'primary' : 'secondary'}
                disabled={savingConfig || !config}
                onClick={() => toggleModule('finance_service_enabled')}
              >
                {config?.finance_service_enabled ? 'Aktivdir' : 'Deaktivdir'}
              </Button>
            </div>

            <div className="flex items-center justify-between p-3.5 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333]">
              <div>
                <p className="text-sm font-medium text-[#333333] dark:text-[#F2F2F2]">
                  İnsan Resursları Modulu (04-hr)
                </p>
                <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
                  Əməkdaş sənədləri, əməkhaqqı və HR idarəetməsi
                </p>
              </div>
              <Button
                size="sm"
                variant={config?.hr_service_enabled ? 'primary' : 'secondary'}
                disabled={savingConfig || !config}
                onClick={() => toggleModule('hr_service_enabled')}
              >
                {config?.hr_service_enabled ? 'Aktivdir' : 'Deaktivdir'}
              </Button>
            </div>
          </div>
        </Card>

        <Card className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
              <Coins className="h-4 w-4" />
              ERP Hesabat Valyutaları
            </h3>
            <span className="text-xs text-[#737373] dark:text-[#999999]">
              {currencies.length} valyuta
            </span>
          </div>

          {currencies.length === 0 ? (
            <p className="text-sm text-[#737373]">Valyuta məlumatı tapılmadı.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {currencies.map((cur) => (
                <div
                  key={cur.id}
                  className={`p-3 rounded-[10px] border ${
                    cur.is_base
                      ? 'border-[#DDF32C] bg-[#DDF32C]/15'
                      : 'border-[#E6E6E6] dark:border-[#333333] bg-[#F2F2F7]/50 dark:bg-[#1E1E1E]/50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-[#333333] dark:text-[#F2F2F2]">
                      {cur.code}
                    </span>
                    <span className="text-xs font-semibold text-[#666666] dark:text-[#B5B5B5]">
                      {cur.symbol}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#737373] dark:text-[#999999] truncate mt-0.5">
                    {cur.name}
                  </p>
                  <p className="text-[11px] font-medium text-[#333333] dark:text-[#CCCCCC] mt-1">
                    {cur.is_base ? 'Əsas valyuta' : `1 ${cur.code} = ${Number(cur.rate_to_base).toFixed(4)}`}
                  </p>
                </div>
              ))}
            </div>
          )}

          <div className="pt-2 border-t border-[#E6E6E6] dark:border-[#333333] flex flex-wrap gap-2">
            <Button size="sm" variant="primary" onClick={() => onNavigateTab('/erp/tenants')}>
              <Globe className="h-3.5 w-3.5 mr-1.5" />
              Yeni Şirkət / Sahibkar Yarat
            </Button>
            <Button size="sm" variant="secondary" onClick={() => onNavigateTab('/erp/audit')}>
              <Activity className="h-3.5 w-3.5 mr-1.5" />
              Audit Loglarına Bax
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
};

export default ErpOverviewTab;
