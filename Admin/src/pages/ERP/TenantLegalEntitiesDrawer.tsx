import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Eye,
  Globe,
  RefreshCw,
  ShieldAlert,
  Star,
  X,
} from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Skeleton from '../../components/ui/Skeleton';
import {
  erpPlatformApi,
  extractErpPlatformError,
  type ErpPlatformErrorInfo,
} from '../../api/erpPlatform.api';
import {
  ERP_ENTITY_STATUS_META,
  formatTaxRegimeLabel,
  type ErpTenantEntitiesSummary,
} from '../../types/erpPlatform';

interface TenantLegalEntitiesDrawerProps {
  tenantId: string;
  companyName: string;
  initialSummary?: ErpTenantEntitiesSummary | null;
  onClose: () => void;
  onOpenConnectAccounts?: () => void;
}

function formatAznLimit(val?: number): string {
  if (typeof val !== 'number' || Number.isNaN(val) || val <= 0) return 'Limit yoxdur';
  return `${val.toLocaleString('az-AZ')} AZN`;
}

function formatBakuDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat('az-AZ', {
      timeZone: 'Asia/Baku',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(d);
  } catch {
    return iso;
  }
}

function safeHexColor(color?: string): string {
  const c = (color || '').trim();
  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(c)) return c;
  return '#1E1E1E';
}

export const TenantLegalEntitiesDrawer: React.FC<TenantLegalEntitiesDrawerProps> = ({
  tenantId,
  companyName,
  initialSummary,
  onClose,
  onOpenConnectAccounts,
}) => {
  const [summary, setSummary] = useState<ErpTenantEntitiesSummary | null>(initialSummary || null);
  const [loading, setLoading] = useState(!initialSummary);
  const [errorInfo, setErrorInfo] = useState<ErpPlatformErrorInfo | null>(null);

  const loadTenantOverview = useCallback(async () => {
    setLoading(true);
    setErrorInfo(null);
    try {
      const res = await erpPlatformApi.getCompaniesPlatformOverview(tenantId);
      const matched =
        res.tenants.find((t) => t.tenant_id === tenantId) || res.tenants[0] || null;
      setSummary(matched);
    } catch (err) {
      setErrorInfo(
        extractErpPlatformError(err, 'Hüquqi şəxslərin (MMC) siyahısı yüklənə bilmədi.'),
      );
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    void loadTenantOverview();
  }, [loadTenantOverview]);

  const entities = summary?.entities || [];

  return (
    <Card className="p-6 border-2 border-[#DDF32C] space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-base font-semibold text-[#1E1E1E] dark:text-[#F2F2F2] flex items-center gap-2">
              <Building2 className="h-4 w-4 text-[#1E1E1E] dark:text-[#DDF32C]" />
              Hüquqi Şəxslər (Holdinq MMC-lər) — {companyName}
            </h4>
            <Badge variant="slate" className="gap-1">
              <Eye className="h-3 w-3" />
              Yalnız Oxuma (Read-Only)
            </Badge>
            {summary && (
              <Badge variant="brand">
                {summary.total_entities} MMC
              </Badge>
            )}
          </div>
          <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-1">
            Tenant ID: <code className="font-mono">{tenantId}</code> · MMC yaratmaq, redaktə
            etmək və təcili şirkət keçidi (Failover) yalnız şirkət sahibkarının ERP panelində
            icra olunur.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            isLoading={loading}
            onClick={() => void loadTenantOverview()}
          >
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
            Yenilə
          </Button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Bağla"
            className="p-1.5 rounded-[8px] hover:bg-[#F2F2F7] dark:hover:bg-[#333333] text-[#666666] dark:text-[#CCCCCC]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Error banner */}
      {errorInfo && (
        <div className="p-3.5 rounded-[10px] border border-red-300 dark:border-red-500/40 bg-red-50/70 dark:bg-red-950/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2 text-xs text-red-700 dark:text-red-300">
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorInfo.message}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {errorInfo.isAuthError && onOpenConnectAccounts && (
              <Button size="sm" variant="primary" onClick={onOpenConnectAccounts}>
                accounts.uyol.app-a Qoşul
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => void loadTenantOverview()}>
              Yenidən yoxla
            </Button>
          </div>
        </div>
      )}

      {/* Summary KPI strip */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3 rounded-[10px] bg-[#F2F2F7] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333]">
            <p className="text-[11px] text-[#666666] dark:text-[#A3A3A3]">Ümumi MMC</p>
            <p className="text-xl font-bold text-[#1E1E1E] dark:text-[#F2F2F2] mt-0.5">
              {summary.total_entities.toLocaleString('az-AZ')}
            </p>
          </div>
          <div className="p-3 rounded-[10px] bg-emerald-500/8 border border-emerald-500/25">
            <p className="text-[11px] text-emerald-700 dark:text-emerald-300">Aktiv</p>
            <p className="text-xl font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">
              {summary.active_count.toLocaleString('az-AZ')}
            </p>
          </div>
          <div className="p-3 rounded-[10px] bg-amber-500/8 border border-amber-500/25">
            <p className="text-[11px] text-amber-800 dark:text-amber-300">Ehtiyat (Standby)</p>
            <p className="text-xl font-bold text-amber-800 dark:text-amber-300 mt-0.5">
              {summary.standby_count.toLocaleString('az-AZ')}
            </p>
          </div>
          <div className="p-3 rounded-[10px] bg-red-500/8 border border-red-500/25">
            <p className="text-[11px] text-red-700 dark:text-red-300">Dondurulub</p>
            <p className="text-xl font-bold text-red-700 dark:text-red-300 mt-0.5">
              {summary.frozen_count.toLocaleString('az-AZ')}
            </p>
          </div>
        </div>
      )}

      {/* Entities grid */}
      {loading && !summary ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Skeleton className="h-36 rounded-[12px]" />
          <Skeleton className="h-36 rounded-[12px]" />
        </div>
      ) : entities.length === 0 ? (
        <div className="py-8 px-4 text-center rounded-[12px] border border-dashed border-[#E6E6E6] dark:border-[#333333] text-xs text-[#666666] dark:text-[#A3A3A3]">
          Bu tenant üçün hələ qeydiyyatda olan hüquqi şəxs (MMC) tapılmadı.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {entities.map((ent) => {
            const swatch = safeHexColor(ent.color);
            const statusMeta = ERP_ENTITY_STATUS_META[ent.status] || {
              label: ent.status || 'Naməlum',
              variant: 'slate' as const,
            };
            const isFrozen = ent.status === 'frozen';

            return (
              <div
                key={ent.id}
                className={`p-4 rounded-[12px] border transition-colors space-y-3 ${
                  isFrozen
                    ? 'border-red-300 dark:border-red-500/40 bg-red-50/40 dark:bg-red-950/15'
                    : ent.is_default
                      ? 'border-[#1E1E1E] dark:border-[#DDF32C]/70 bg-[#FCFCFC] dark:bg-[#222222]'
                      : 'border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[7px] text-[11px] font-mono font-bold text-white shrink-0"
                        style={{ backgroundColor: swatch }}
                        title={`Rəng kodu: ${swatch}`}
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-white/80" />
                        {ent.code || 'MMC'}
                      </span>
                      {ent.is_default && (
                        <Badge variant="brand" className="gap-1 text-[11px]">
                          <Star className="h-3 w-3 fill-current" />
                          Əsas (Default)
                        </Badge>
                      )}
                      <Badge variant={statusMeta.variant} className="text-[11px]">
                        {statusMeta.label}
                      </Badge>
                    </div>
                    <h5 className="text-sm font-semibold text-[#1E1E1E] dark:text-[#F2F2F2] leading-snug">
                      {ent.name}
                    </h5>
                    {ent.short_name && ent.short_name !== ent.name && (
                      <p className="text-[11px] text-[#666666] dark:text-[#A3A3A3]">
                        Qısa ad: {ent.short_name}
                      </p>
                    )}
                  </div>
                </div>

                {/* Legal & Tax details */}
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#E6E6E6] dark:border-[#333333] text-xs">
                  <div>
                    <span className="text-[10px] uppercase tracking-wide text-[#737373] block">
                      VÖEN
                    </span>
                    <span className="font-mono font-semibold text-[#1E1E1E] dark:text-[#F2F2F2]">
                      {ent.voen || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase tracking-wide text-[#737373] block">
                      Vergi rejimi
                    </span>
                    <span className="font-medium text-[#1E1E1E] dark:text-[#F2F2F2]">
                      {formatTaxRegimeLabel(ent.tax_regime)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase tracking-wide text-[#737373] block">
                      İllik vergi limiti
                    </span>
                    <span className="font-medium text-[#1E1E1E] dark:text-[#F2F2F2]">
                      {formatAznLimit(ent.annual_tax_limit_azn)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase tracking-wide text-[#737373] block">
                      Ölkə / Yaranma
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#3A3A3A] dark:text-[#CCCCCC]">
                      <Globe className="h-3 w-3 text-[#737373]" />
                      {ent.country || 'AZ'} · {formatBakuDate(ent.created_at)}
                    </span>
                  </div>
                </div>

                {/* Frozen reason */}
                {(isFrozen || (ent.frozen_reason && ent.frozen_reason.trim())) && (
                  <div className="p-2.5 rounded-[8px] bg-red-500/12 border border-red-400/40 flex items-start gap-2 text-xs text-red-800 dark:text-red-300">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold">Dondurulma səbəbi: </span>
                      <span>{ent.frozen_reason?.trim() || 'Səbəb qeyd edilməyib'}</span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
};

export default TenantLegalEntitiesDrawer;
