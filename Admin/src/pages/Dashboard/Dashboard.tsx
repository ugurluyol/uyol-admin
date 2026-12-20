import React, { Suspense, lazy, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Users,
  Car,
  Briefcase,
  CheckCircle2,
  Activity,
  PackageCheck,
  PackageOpen,
  UserCheck,
  Clock,
  TrendingUp,
  TrendingDown,
  Minus,
  Sparkles,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { statsApi, KpiCardMetric } from '../../api/stats.api';
import Card from '../../components/ui/Card';
import Skeleton from '../../components/ui/Skeleton';
import Button from '../../components/ui/Button';
import GlobalFilterBar, { useUrlAnalyticsFilters } from '../../components/analytics/GlobalFilterBar';
import { formatAzDecimal, formatAzNumber } from '../../utils/analyticsFormat';

const DashboardTimeCharts = lazy(() => import('./DashboardTimeCharts'));
const DashboardDistCharts = lazy(() => import('./DashboardDistCharts'));

export const Dashboard: React.FC = () => {
  const queryClient = useQueryClient();
  const [filters, updateFilters, apiParams] = useUrlAnalyticsFilters('12m', 'month');
  const [refreshTick, setRefreshTick] = useState(0);

  // Fetch region list once for the multi-select region filter
  const regionsListQ = useQuery({
    queryKey: ['stats-regions-catalog'],
    queryFn: () => statsApi.getRegions({ from: filters.from, to: filters.to }),
    staleTime: 5 * 60_000,
    retry: 1,
  });

  // 9 KPI summary cards — auto-refreshes every 60 seconds for live active trips count
  const summaryQ = useQuery({
    queryKey: ['stats-summary', apiParams, refreshTick],
    queryFn: () =>
      statsApi.getSummary({ ...apiParams, refresh: refreshTick > 0 }),
    refetchInterval: 60_000,
    retry: 1,
  });

  const handleManualRefresh = () => {
    setRefreshTick((t) => t + 1);
    queryClient.invalidateQueries({ queryKey: ['stats-summary'] });
    queryClient.invalidateQueries({ queryKey: ['stats-ts'] });
    queryClient.invalidateQueries({ queryKey: ['stats-dist'] });
    queryClient.invalidateQueries({ queryKey: ['stats-top-drivers'] });
    queryClient.invalidateQueries({ queryKey: ['stats-top-routes'] });
  };

  const cards = summaryQ.data?.cards;

  // EXACTLY 9 KPI Cards as specified
  const kpiList: {
    key: string;
    label: string;
    metric?: KpiCardMetric;
    icon: React.ComponentType<{ className?: string }>;
    iconBg: string;
    isLive?: boolean;
  }[] = [
    {
      key: 'users',
      label: 'İstifadəçi sayı',
      metric: cards?.users,
      icon: Users,
      iconBg: 'bg-brand-50 dark:bg-brand-950/50 text-brand-600 dark:text-brand-400',
    },
    {
      key: 'drivers',
      label: 'Sürücü sayı',
      metric: cards?.drivers,
      icon: Car,
      iconBg: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400',
    },
    {
      key: 'entrepreneurs',
      label: 'Sahibkar sayı',
      metric: cards?.entrepreneurs,
      icon: Briefcase,
      iconBg: 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400',
    },
    {
      key: 'completedTrips',
      label: 'Bitmiş gedişlərin sayı',
      metric: cards?.completedTrips,
      icon: CheckCircle2,
      iconBg: 'bg-teal-50 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400',
    },
    {
      key: 'activeTrips',
      label: 'Aktiv gedişlərin sayı',
      metric: cards?.activeTrips,
      icon: Activity,
      iconBg: 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400',
      isLive: true,
    },
    {
      key: 'deliveredParcels',
      label: 'Çatdırılmış bağlamaların sayı',
      metric: cards?.deliveredParcels,
      icon: PackageCheck,
      iconBg: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400',
    },
    {
      key: 'undeliveredParcels',
      label: 'Hələ çatdırılmamış bağlamaların sayı',
      metric: cards?.undeliveredParcels,
      icon: PackageOpen,
      iconBg: 'bg-orange-50 dark:bg-orange-950/50 text-orange-600 dark:text-orange-400',
    },
    {
      key: 'deliveredPassengers',
      label: 'Ümumi çatdırılmış sərnişin sayı',
      metric: cards?.deliveredPassengers,
      icon: UserCheck,
      iconBg: 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400',
    },
    {
      key: 'undeliveredPassengers',
      label: 'Hələ çatdırılmamış sərnişin sayı',
      metric: cards?.undeliveredPassengers,
      icon: Clock,
      iconBg: 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400',
    },
  ];

  return (
    <div className="space-y-6 pb-10">
      {/* Brand Book Dark Header Panel (Neutral 800 #333333 + Lime Accent #DDF32C) */}
      <div className="uyol-dark-panel px-6 py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-[#DDF32C] mb-1">
            <Sparkles className="h-3.5 w-3.5" />
            U-Yol · U-Send Analitika
          </div>
          <h2 className="text-2xl font-semibold text-white tracking-tight">
            Xoş gəldiniz — Dashboard
          </h2>
          <p className="text-xs sm:text-sm text-[#CCCCCC] mt-1">
            Şəhərlərarası sərnişin və bağlama daşıma platformasının əsas göstəriciləri (Asia/Baku).
          </p>
        </div>
        <div className="hidden sm:flex items-center gap-2 shrink-0">
          <span className="px-3 py-1.5 rounded-[10px] bg-[#DDF32C] text-[#1E1E1E] text-xs font-semibold">
            U-Yol · Gedişlər
          </span>
          <span className="px-3 py-1.5 rounded-[10px] bg-[#1E1E1E] border border-[#4A4A4A] text-white text-xs font-semibold">
            U-<span className="text-[#DDF32C]">Send</span> · Bağlamalar
          </span>
        </div>
      </div>

      {/* Sticky Global Filters */}
      <GlobalFilterBar
        state={filters}
        onChange={updateFilters}
        onRefresh={handleManualRefresh}
        isRefreshing={summaryQ.isFetching}
        lastUpdated={summaryQ.data?.updatedAt}
        showCompare
        showRegionFilter
        availableRegions={regionsListQ.data?.points || []}
      />

      {/* Summary Error Banner */}
      {summaryQ.isError && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-sm text-red-700 dark:text-red-300">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <span>Əsas göstəricilər yüklənərkən xəta baş verdi.</span>
          </div>
          <Button size="sm" variant="outline" onClick={() => summaryQ.refetch()}>
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
            Yenidən cəhd et
          </Button>
        </div>
      )}

      {/* A. EXACTLY 9 KPI NUMBER CARDS */}
      <section aria-label="Əsas göstəricilər" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {kpiList.map((item) => {
          const Icon = item.icon;
          const pct = item.metric?.changePct ?? 0;
          const isUp = pct > 0;
          const isDown = pct < 0;

          return (
            <Card
              key={item.key}
              className="p-5 flex flex-col justify-between gap-3 hover:-translate-y-0.5 transition-transform duration-200"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {item.label}
                    </p>
                    {item.isLive && (
                      <span
                        title="Hər 60 saniyədə avtomatik yenilənir"
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        Canlı
                      </span>
                    )}
                  </div>
                  {summaryQ.isLoading ? (
                    <Skeleton className="h-9 w-24 mt-2" />
                  ) : (
                    <h3 className="text-3xl font-extrabold text-slate-900 dark:text-white mt-1.5 tracking-tight">
                      {formatAzNumber(item.metric?.value ?? 0)}
                    </h3>
                  )}
                </div>
                <div className={`p-3 rounded-xl shrink-0 ${item.iconBg}`}>
                  <Icon className="h-5 w-5" />
                </div>
              </div>

              <div className="pt-2.5 border-t border-slate-150/80 dark:border-slate-800/80 flex items-center justify-between text-xs">
                <span className="text-slate-400">Əvvəlki dövrlə müqayisə</span>
                {summaryQ.isLoading ? (
                  <Skeleton className="h-4 w-16" />
                ) : (
                  <span
                    className={`inline-flex items-center gap-1 font-bold ${
                      isUp
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : isDown
                        ? 'text-red-500 dark:text-red-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {isUp ? (
                      <TrendingUp className="h-3.5 w-3.5" />
                    ) : isDown ? (
                      <TrendingDown className="h-3.5 w-3.5" />
                    ) : (
                      <Minus className="h-3.5 w-3.5" />
                    )}
                    {isUp ? '+' : ''}
                    {formatAzDecimal(pct, 1)}%
                  </span>
                )}
              </div>
            </Card>
          );
        })}
      </section>

      {/* B. CHARTS — Lazy-loaded sections */}
      <Suspense
        fallback={
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-[340px] w-full rounded-xl" />
            ))}
          </div>
        }
      >
        <DashboardTimeCharts params={apiParams} refreshTick={refreshTick} />
      </Suspense>

      <Suspense
        fallback={
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-[320px] w-full rounded-xl" />
            ))}
          </div>
        }
      >
        <DashboardDistCharts params={apiParams} refreshTick={refreshTick} />
      </Suspense>
    </div>
  );
};

export default Dashboard;
