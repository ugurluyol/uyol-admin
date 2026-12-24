import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Coins,
  Globe,
  Mail,
  RefreshCw,
  Server,
  ShieldCheck,
  TrendingUp,
  Users,
  XCircle,
} from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Skeleton from '../../components/ui/Skeleton';
import { useToast } from '../../components/ui/Toast';
import { erpApi, extractErpError } from '../../api/erp.api';
import type {
  ErpAdminConfig,
  ErpCurrencyItem,
  ErpPlatformService,
  ErpProxyHealthResponse,
  ErpServiceCatalogResult,
} from '../../types/erp';
import {
  computeActiveAllowedServices,
  extractBusinessLicenses,
  getServiceLicenseStatus,
  mergeCatalogWithLegacyLicenses,
} from '../../utils/businessServices';
import {
  addRoadAudit,
  bal,
  billable,
  calcMonth,
  closeMonth,
  companyStatus,
  mAdd,
  mName,
  money,
  openM,
  r2,
  toAZN,
  tripsIn,
  usedInMonth,
  type RoadState,
} from '../../utils/roadBillingStore';
import type { CentralAccount, CentralRoleDefinition } from '../../types/accounts';
import type { HeadlessMailbox } from '../../types/headlessMail';

interface ErpOverviewTabProps {
  loading: boolean;
  health: ErpProxyHealthResponse | null;
  config: ErpAdminConfig | null;
  currencies: ErpCurrencyItem[];
  erpAccounts: CentralAccount[];
  erpRoles: CentralRoleDefinition[];
  mailboxes: HeadlessMailbox[];
  serviceCatalog: ErpPlatformService[];
  catalogResult: ErpServiceCatalogResult | null;
  syncingCatalog: boolean;
  onSyncCatalog: () => void;
  roadState: RoadState;
  mutateRoad: (fn: (draft: RoadState) => void, toastMsg?: string) => void;
  onRefresh: () => Promise<void>;
  onNavigateTab: (path: string) => void;
  onOpenRoadCompany: (companyId: string) => void;
}

const formatNum = (n: number) => new Intl.NumberFormat('az-AZ').format(n);

export const ErpOverviewTab: React.FC<ErpOverviewTabProps> = ({
  loading,
  health,
  config,
  currencies,
  erpAccounts,
  erpRoles,
  mailboxes,
  serviceCatalog,
  catalogResult,
  syncingCatalog,
  onSyncCatalog,
  roadState,
  mutateRoad,
  onRefresh,
  onNavigateTab,
  onOpenRoadCompany,
}) => {
  const { toast } = useToast();
  const [savingConfig, setSavingConfig] = useState(false);

  const businessAdmins = erpAccounts.filter((a) =>
    a.roles.some((r) => r.role === 'ERP_BUSINESS_ADMIN'),
  );
  const businessAdminsCount = businessAdmins.length;
  const now = new Date();
  let activeServiceLicensesTotal = 0;
  let expiringOrExpiredTotal = 0;
  for (const ba of businessAdmins) {
    const lics = extractBusinessLicenses(ba.metadata);
    const merged = mergeCatalogWithLegacyLicenses(serviceCatalog, lics);
    activeServiceLicensesTotal += computeActiveAllowedServices(lics, now, merged).length;
    for (const svc of merged) {
      const st = getServiceLicenseStatus(lics[svc.id], now).state;
      if (st === 'expiring_soon' || st === 'expired') expiringOrExpiredTotal += 1;
    }
  }
  const uniqueTenantsCount = new Set(
    erpAccounts
      .flatMap((a) => a.roles)
      .filter((r) => r.systemCode === 'ERP' && r.tenantId)
      .map((r) => r.tenantId),
  ).size;
  const activeCount = erpAccounts.filter((a) => a.isActive && !a.deletedAt).length;

  const toggleModule = async (field: 'finance_service_enabled' | 'hr_service_enabled') => {
    if (!config) return;
    setSavingConfig(true);
    try {
      await erpApi.patchConfig({ [field]: !config[field] });
      toast('success', 'ERP platforma konfiqurasiyası yeniləndi');
      await onRefresh();
    } catch (err) {
      toast('error', extractErpError(err));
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
      label: 'Şirkət Biznes Adminləri',
      value: formatNum(businessAdminsCount),
      sub: `${formatNum(uniqueTenantsCount)} şirkət · ${formatNum(activeServiceLicensesTotal)} aktiv 1 aylıq servis${expiringOrExpiredTotal > 0 ? ` (${expiringOrExpiredTotal} bitir/bitib)` : ''}`,
      icon: Building2,
      actionPath: '/erp/tenants',
    },
    {
      label: 'Aktiv ERP Hesabları',
      value: formatNum(activeCount),
      sub: `${formatNum(erpAccounts.length)} ümumi ERP hesabı (accounts.uyol.app)`,
      icon: Users,
      actionPath: '/erp/users',
    },
    {
      label: 'Poçt Qutuları (mail.uyol.app)',
      value: formatNum(mailboxes.length),
      sub: 'Vahid accounts.uyol.app girişi',
      icon: Mail,
      actionPath: '/erp/email',
    },
    {
      label: 'ERP Rolları',
      value: formatNum(erpRoles.length),
      sub: `${health ? `${health.onlineCount}/${health.totalCount}` : '—'} mikroservis aktiv`,
      icon: ShieldCheck,
      actionPath: '/erp/audit',
    },
  ];

  // Road Advance-Balance SaaS Panel Calculations
  const curM = roadState.today.slice(0, 7);
  const liveCos = roadState.cos.filter((c) => !c.stop && c.activated);
  const calcMonthUsageAZN = (mm: string) => {
    let tr = 0;
    let ac = 0;
    let mn = 0;
    for (const c of roadState.cos) {
      const u = usedInMonth(c, mm);
      const rate = roadState.rates[u.cur] || 1;
      tr += u.trip * rate;
      ac += u.act * rate;
      mn += u.min * rate;
    }
    if (mm === curM) {
      for (const c of roadState.cos) {
        const C = calcMonth(c, curM);
        if (C) mn += toAZN(roadState, C.top, C.cur);
      }
    }
    return { tr: r2(tr), ac: r2(ac), mn: r2(mn) };
  };
  const revRows = Array.from({ length: 6 }, (_, i) => mAdd(curM, i - 5)).map((mm) => ({
    mm,
    ...calcMonthUsageAZN(mm),
  }));
  const curRev = revRows[5];
  const revTotal = (r: { tr: number; ac: number; mn: number }) => r2(r.tr + r.ac + r.mn);
  const maxRev = Math.max(1, ...revRows.map(revTotal));
  const sumBalancesAZN = r2(
    roadState.cos.reduce((a, c) => a + toAZN(roadState, Math.max(0, bal(c)), c.cur), 0),
  );
  const creditUsedAZN = r2(
    roadState.cos.reduce((a, c) => a + toAZN(roadState, Math.max(0, -bal(c)), c.cur), 0),
  );
  const tripsThisMonth = roadState.cos.reduce(
    (a, c) => a + tripsIn(c, curM).filter(billable).length,
    0,
  );
  const lowBalanceCos = roadState.cos.filter((c) => ['bad', 'low'].includes(companyStatus(roadState, c)[1]));
  const waitingCos = roadState.cos.filter((c) => companyStatus(roadState, c)[1] === 'wait');
  const unclosedCos = roadState.cos
    .map((c) => [c, openM(c, curM)] as const)
    .filter((x) => x[1].length > 0);

  const handleClosePastMonths = () => {
    let aktCount = 0;
    let minCount = 0;
    const months = new Set<string>();
    mutateRoad((S) => {
      for (const c of S.cos) {
        for (const m of openM(c, curM)) {
          const k = closeMonth(S, c, m);
          if (!k) continue;
          months.add(m);
          if ('empty' in k) {
            addRoadAudit(S, `Ay bağlandı: ${c.name}, ${mName(m)} — xidmət yoxdur`);
            continue;
          }
          aktCount++;
          const hasMin = k.lines.find((l) => l[0].startsWith('Aylıq'));
          if (hasMin) minCount++;
          addRoadAudit(S, `Ay bağlandı: ${c.name}, ${mName(m)} — akt ${k.no}, ${money(k.total, k.cur)}`);
        }
      }
    });
    if (months.size > 0) {
      toast('success', `${Array.from(months).sort().map(mName).join(', ')}: ${aktCount} akt, ${minCount} minimuma tamamlama`);
    } else {
      toast('info', 'Bağlanmamış keçmiş ay yoxdur');
    }
  };

  return (
    <div className="space-y-6">
      {/* Road SaaS Advance-Balance Revenue & Operations Overview */}
      <Card className="p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
              <TrendingUp className="h-5 w-5" />
              {mName(curM)}: {money(revTotal(curRev), 'AZN')} gəlir (Avans modeli)
            </h3>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
              Gəlir balansdan faktiki tutulan məbləğdir · {liveCos.length} aktiv SaaS şirkət · {tripsThisMonth} reys
            </p>
          </div>
          <Button size="sm" variant="primary" onClick={handleClosePastMonths}>
            Keçmiş ayları bağla — minimum və aktlar
          </Button>
        </div>

        {unclosedCos.length > 0 && (
          <div className="p-3.5 rounded-[10px] bg-amber-500/15 border border-amber-500/40 text-xs text-amber-900 dark:text-amber-200">
            <strong>Bağlanmamış ay var:</strong>{' '}
            {unclosedCos.map(([c, L]) => `${c.name} (${L.map(mName).join(', ')})`).join(' · ')}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="p-4 rounded-[12px] bg-[#1E1E1E] text-white border border-[#333333]">
            <p className="text-xs text-[#CCCCCC]">Gəlir, {mName(curM)}</p>
            <p className="text-2xl font-bold text-[#DDF32C] mt-1 font-mono">{money(revTotal(curRev), 'AZN')}</p>
            <p className="text-[11px] text-[#B5B5B5] mt-1">minimuma tamamlama daxil, ay sonu proqnozu</p>
          </div>
          <div className="p-4 rounded-[12px] bg-[#F2F2F7] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#333333]">
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">Şirkətlərin balansında</p>
            <p className="text-2xl font-bold mt-1 font-mono">{money(sumBalancesAZN, 'AZN')}</p>
            <p className="text-[11px] text-[#737373] mt-1">hələ xərclənməyən avans</p>
          </div>
          <div className="p-4 rounded-[12px] bg-[#F2F2F7] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#333333]">
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">Kreditlə istifadə</p>
            <p className="text-2xl font-bold mt-1 font-mono">{money(creditUsedAZN, 'AZN')}</p>
            <p className="text-[11px] text-[#737373] mt-1">mənfi limit daxilində</p>
          </div>
          <div className="p-4 rounded-[12px] bg-[#F2F2F7] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#333333]">
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">Bu ay reys (SaaS)</p>
            <p className="text-2xl font-bold mt-1">{tripsThisMonth}</p>
            <p className="text-[11px] text-[#737373] mt-1">
              {lowBalanceCos.length} şirkətdə balans az/bitib · {waitingCos.length} gözləmədə
            </p>
          </div>
        </div>

        {/* Low Balance Companies Alert */}
        {lowBalanceCos.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
              Balansı az / bitmiş şirkətlər
            </p>
            <div className="space-y-1.5">
              {lowBalanceCos.map((c) => {
                const [stLabel, stKey] = companyStatus(roadState, c);
                return (
                  <div
                    key={c.id}
                    className={`p-3 rounded-[10px] flex flex-wrap items-center justify-between gap-2 text-xs ${
                      stKey === 'bad'
                        ? 'bg-red-600 text-white'
                        : 'bg-[#F2F2F7] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#333333]'
                    }`}
                  >
                    <span>
                      <strong>{c.name}</strong> · {stLabel}
                    </span>
                    <span className="font-mono">
                      balans {money(bal(c), c.cur)}
                      {c.limit ? ` · limit ${money(c.limit, c.cur)}` : ''}
                    </span>
                    <Button
                      size="sm"
                      variant={stKey === 'bad' ? 'secondary' : 'primary'}
                      onClick={() => onOpenRoadCompany(c.id)}
                    >
                      Aç
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 6-Month Stacked Revenue Bars (Brand Book Palette) */}
        <div className="space-y-3 pt-2 border-t border-[#E6E6E6] dark:border-[#333333]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold">Aylıq gəlir, AZN (Son 6 ay)</h4>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#666666] dark:text-[#B5B5B5]">
              <span className="inline-flex items-center gap-1.5">
                <i className="h-2.5 w-2.5 rounded-xs bg-[#1E1E1E] dark:bg-[#F2F2F2] inline-block" />
                Reys haqları
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="h-2.5 w-2.5 rounded-xs bg-[#737373] inline-block" />
                Aktivləşdirmə
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="h-2.5 w-2.5 rounded-xs bg-[#DDF32C] border border-[#1E1E1E]/30 inline-block" />
                Minimuma tamamlama
              </span>
            </div>
          </div>
          <div className="space-y-2">
            {revRows.map((r) => {
              const total = revTotal(r);
              return (
                <div key={r.mm} className="grid grid-cols-[110px_1fr_115px] gap-3 items-center text-xs">
                  <span className="text-[#666666] dark:text-[#B5B5B5] truncate">{mName(r.mm)}</span>
                  <div className="h-5 rounded-[6px] bg-[#F2F2F7] dark:bg-[#1E1E1E] overflow-hidden flex">
                    <span
                      className="bg-[#1E1E1E] dark:bg-[#F2F2F2] h-full"
                      style={{ width: `${(r.tr / maxRev) * 100}%` }}
                    />
                    <span
                      className="bg-[#737373] h-full"
                      style={{ width: `${(r.ac / maxRev) * 100}%` }}
                    />
                    <span
                      className="bg-[#DDF32C] h-full"
                      style={{ width: `${(r.mn / maxRev) * 100}%` }}
                    />
                  </div>
                  <span className="text-right font-mono font-semibold">
                    {money(total, 'AZN')}
                    {r.mm === curM ? ' *' : ''}
                  </span>
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-[#737373]">
            * cari ay: minimuma tamamlama ay bağlananda tutulacaq (proqnoz). Balansa gələn ödəniş yalnız xərclənəndə gəlir sayılır.
          </p>
        </div>
      </Card>

      {/* Live Accounts & Platform KPI Cards */}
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
              Ayrı ERP serveri ({health?.erpBaseUrl || 'https://logistics.uyol.app'}) üzərindəki {serviceCatalog.length} dinamik servisin statusu
              {catalogResult?.source === 'live' ? ' · Canlı kataloq' : catalogResult?.source === 'cache' ? ' · Keş (5 dəq)' : ' · Ehtiyat kataloq'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {health && (
              <Badge variant={health.onlineCount === health.totalCount ? 'success' : 'warning'}>
                {health.onlineCount} / {health.totalCount} aktiv
              </Badge>
            )}
            <Button variant="secondary" size="sm" isLoading={syncingCatalog} onClick={onSyncCatalog}>
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
              Servisləri Yenilə (Sync)
            </Button>
            <Button variant="secondary" size="sm" onClick={onRefresh}>
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
              Yoxla
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-3">
          {serviceCatalog.map((svcMeta) => {
            const probe = health?.services.find((s) => s.service === svcMeta.id);
            const isOnline = probe?.ok ?? false;
            return (
              <div
                key={svcMeta.id}
                title={svcMeta.description || svcMeta.name}
                className="p-3.5 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#F2F2F7]/60 dark:bg-[#1E1E1E]/60 flex flex-col justify-between gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-[#333333] dark:text-[#F2F2F2] leading-snug block">
                      {svcMeta.shortName || svcMeta.name}
                    </span>
                    <span className="text-[10px] font-mono text-[#737373] block">{svcMeta.code}</span>
                  </div>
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
              Yeni Şirkət Biznes Admini Aç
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
