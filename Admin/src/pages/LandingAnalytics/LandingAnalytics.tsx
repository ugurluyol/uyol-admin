import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Globe,
  Eye,
  Users,
  UserCheck,
  Bot,
  Clock,
  Smartphone,
  Radio,
  ShieldCheck,
  TrendingUp,
  TrendingDown,
  Minus,
  Info,
} from 'lucide-react';
import { statsApi } from '../../api/stats.api';
import Card from '../../components/ui/Card';
import Badge from '../../components/ui/Badge';
import Skeleton from '../../components/ui/Skeleton';
import ChartCard from '../../components/analytics/ChartCard';
import GlobalFilterBar, { useUrlAnalyticsFilters } from '../../components/analytics/GlobalFilterBar';
import {
  formatAzDecimal,
  formatAzNumber,
  formatAzPct,
  formatDurationSec,
} from '../../utils/analyticsFormat';
import { LogisticsLandingStatsTab } from '../ERP/LogisticsLandingStatsTab';

const TOOLTIP_STYLE = {
  backgroundColor: '#0f172a',
  border: '1px solid #334155',
  borderRadius: '10px',
  color: '#f8fafc',
  fontSize: '12px',
};

const TRAFFIC_COLORS: Record<string, string> = {
  human: '#10b981',
  verified_bot: '#3b82f6',
  ai_agent: '#8b5cf6',
  other_bot: '#f59e0b',
  unknown: '#94a3b8',
};

const PALETTE = ['#1E1E1E', '#9EB316', '#10b981', '#0284c7', '#f59e0b', '#ef4444', '#666666'];

const COUNTRY_NAMES: Record<string, string> = {
  AZ: 'Azərbaycan',
  TR: 'Türkiyə',
  RU: 'Rusiya',
  GE: 'Gürcüstan',
  DE: 'Almaniya',
  US: 'ABŞ',
  GB: 'Böyük Britaniya',
  NL: 'Niderland',
  FR: 'Fransa',
  UA: 'Ukrayna',
  AE: 'BƏƏ',
  UNKNOWN: 'Naməlum',
};

const DEVICE_LABELS: Record<string, string> = {
  mobile: 'Mobil',
  desktop: 'Masaüstü (Desktop)',
  tablet: 'Planşet',
  bot: 'Bot',
  unknown: 'Naməlum',
};

export const LandingAnalytics: React.FC = () => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeLanding = searchParams.get('source') === 'logistics' ? 'logistics' : 'uyol';

  const setActiveLanding = (next: 'uyol' | 'logistics') => {
    const p = new URLSearchParams(searchParams);
    if (next === 'logistics') p.set('source', 'logistics');
    else p.delete('source');
    setSearchParams(p, { replace: true });
  };

  const [filters, updateFilters, apiParams] = useUrlAnalyticsFilters('30d', 'day');
  const [refreshTick, setRefreshTick] = useState(0);

  const qOpts = { retry: 1, staleTime: 30_000, enabled: activeLanding === 'uyol' };

  const summaryQ = useQuery({
    queryKey: ['landing-summary', apiParams.from, apiParams.to, refreshTick],
    queryFn: () =>
      statsApi.getLandingSummary({
        from: apiParams.from,
        to: apiParams.to,
        refresh: refreshTick > 0,
      }),
    ...qOpts,
  });

  const tsQ = useQuery({
    queryKey: ['landing-ts', apiParams, refreshTick],
    queryFn: () =>
      statsApi.getLandingTimeseries({ ...apiParams, refresh: refreshTick > 0 }),
    ...qOpts,
  });

  const geoQ = useQuery({
    queryKey: ['landing-geo', apiParams.from, apiParams.to, refreshTick],
    queryFn: () =>
      statsApi.getLandingGeo({
        from: apiParams.from,
        to: apiParams.to,
        refresh: refreshTick > 0,
      }),
    ...qOpts,
  });

  const brkQ = useQuery({
    queryKey: ['landing-brk', apiParams.from, apiParams.to, refreshTick],
    queryFn: () =>
      statsApi.getLandingBreakdown({
        from: apiParams.from,
        to: apiParams.to,
        refresh: refreshTick > 0,
      }),
    ...qOpts,
  });

  // Real-time last 30 minutes (auto-refreshes every 30s)
  const rtQ = useQuery({
    queryKey: ['landing-realtime'],
    queryFn: () => statsApi.getLandingRealtime(),
    refetchInterval: 30_000,
    retry: 1,
    enabled: activeLanding === 'uyol',
  });

  const handleRefresh = () => {
    setRefreshTick((t) => t + 1);
    queryClient.invalidateQueries({ queryKey: ['landing-summary'] });
    queryClient.invalidateQueries({ queryKey: ['landing-ts'] });
    queryClient.invalidateQueries({ queryKey: ['landing-geo'] });
    queryClient.invalidateQueries({ queryKey: ['landing-brk'] });
    queryClient.invalidateQueries({ queryKey: ['landing-realtime'] });
  };

  const c = summaryQ.data?.cards;

  const kpis = [
    {
      label: 'Ümumi baxış (Pageview)',
      val: formatAzNumber(c?.pageviews.value ?? 0),
      pct: c?.pageviews.changePct ?? 0,
      icon: Eye,
      bg: 'bg-brand-50 dark:bg-brand-950/50 text-brand-600 dark:text-brand-400',
    },
    {
      label: 'Unikal ziyarətçi',
      val: formatAzNumber(c?.uniqueVisitors.value ?? 0),
      pct: c?.uniqueVisitors.changePct ?? 0,
      icon: Users,
      bg: 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400',
    },
    {
      label: 'İnsan baxışı',
      val: formatAzNumber(c?.humanViews.value ?? 0),
      pct: c?.humanViews.changePct ?? 0,
      icon: UserCheck,
      bg: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400',
    },
    {
      label: 'Bot / AI Agent baxışı',
      val: formatAzNumber(c?.botViews.value ?? 0),
      pct: c?.botViews.changePct ?? 0,
      icon: Bot,
      bg: 'bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400',
    },
    {
      label: 'Orta sessiya müddəti',
      val: formatDurationSec(c?.avgSessionSec.value ?? 0),
      pct: c?.avgSessionSec.changePct ?? 0,
      icon: Clock,
      bg: 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400',
    },
    {
      label: 'App Store / Google Play klik',
      val: formatAzNumber(c?.storeClicks.value ?? 0),
      pct: c?.storeClicks.changePct ?? 0,
      sub: `App Store: ${c?.storeClicks.appStore ?? 0} • Play: ${c?.storeClicks.googlePlay ?? 0}`,
      icon: Smartphone,
      bg: 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400',
    },
  ];

  const topCountriesChart = (geoQ.data?.countries || []).slice(0, 10).map((item) => ({
    ...item,
    label: COUNTRY_NAMES[item.code] || item.code,
  }));

  const deviceData = (brkQ.data?.devices || []).map((d) => ({
    label: DEVICE_LABELS[d.label] || d.label,
    value: d.value,
  }));

  return (
    <div className="space-y-6 pb-10">
      {/* Site Switcher: uyol.app vs logistics.uyol.app */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveLanding('uyol')}
          className={`px-4 py-2 rounded-[10px] text-xs font-semibold transition-colors ${
            activeLanding === 'uyol'
              ? 'bg-[#1E1E1E] text-[#DDF32C] border border-[#1E1E1E]'
              : 'bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] text-[#3A3A3A] dark:text-[#CCCCCC]'
          }`}
        >
          uyol.app (Əsas Platforma)
        </button>
        <button
          type="button"
          onClick={() => setActiveLanding('logistics')}
          className={`px-4 py-2 rounded-[10px] text-xs font-semibold transition-colors ${
            activeLanding === 'logistics'
              ? 'bg-[#1E1E1E] text-[#DDF32C] border border-[#1E1E1E]'
              : 'bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] text-[#3A3A3A] dark:text-[#CCCCCC]'
          }`}
        >
          logistics.uyol.app (U YOL Logistics ERP)
        </button>
      </div>

      {activeLanding === 'logistics' ? (
        <LogisticsLandingStatsTab
          onOpenLeads={() => navigate('/erp/requests')}
          onOpenConnectAccounts={() => navigate('/admin/accounts')}
        />
      ) : (
      <>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 flex items-center gap-2.5">
              <Globe className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
              Landing Analitikası (uyol.app)
            </h2>
            <Badge variant="success">Cookie-siz • Privacy-first</Badge>
          </div>
          <p className="text-sm text-slate-400 mt-1">
            İki qatlı toplama: Nginx server mirror (bot/AI crawler daxil) + &lt;2KB client beacon (real insan, sessiya, mağaza klikləri).
          </p>
        </div>

        {/* 9. Real-time Active Visitors Pill */}
        <div className="inline-flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/60">
          <Radio className="h-4.5 w-4.5 text-emerald-600 animate-pulse" />
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              Real vaxt (son 30 dəq)
            </p>
            <p className="text-sm font-extrabold text-slate-900 dark:text-white">
              {formatAzNumber(rtQ.data?.activeVisitors ?? 0)} aktiv ziyarətçi{' '}
              <span className="text-xs font-medium text-slate-500">
                ({rtQ.data?.activeHumans ?? 0} insan • {rtQ.data?.activeBots ?? 0} bot)
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* Filters */}
      <GlobalFilterBar
        state={filters}
        onChange={updateFilters}
        onRefresh={handleRefresh}
        isRefreshing={summaryQ.isFetching || tsQ.isFetching}
        lastUpdated={summaryQ.data?.updatedAt}
        showCompare={false}
        showRegionFilter={false}
      />

      {/* Probabilistic Bot Detection Disclosure */}
      <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/25 border border-indigo-200/60 dark:border-indigo-900/50 flex items-start gap-3 text-xs text-indigo-900 dark:text-indigo-200">
        <Info className="h-4 w-4 text-indigo-500 shrink-0 mt-0.5" />
        <p>
          <strong>Qeyd (Bot/İnsan təyini):</strong> İnsan, axtarış botu və AI agent təsnifatı User-Agent imzaları, JS icrası və istifadəçi hərəkətlərinə əsaslanan <strong>ehtimal modelidir</strong> (100% dəqiq deyil). Server tərəfində görünüb JS siqnalı göndərməyən brauzer sorğuları <em>“Qeyri-müəyyən”</em> kimi qeyd edilir. Xam IP heç vaxt saxlanılmır — gündəlik rotasiya olunan duzlu SHA-256 hash istifadə olunur.
        </p>
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {kpis.map((item) => {
          const Icon = item.icon;
          const isUp = item.pct > 0;
          const isDown = item.pct < 0;
          return (
            <Card key={item.label} className="p-5 flex flex-col justify-between gap-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {item.label}
                  </p>
                  {summaryQ.isLoading ? (
                    <Skeleton className="h-8 w-24 mt-2" />
                  ) : (
                    <h3 className="text-3xl font-extrabold text-slate-900 dark:text-white mt-1.5">
                      {item.val}
                    </h3>
                  )}
                  {item.sub && !summaryQ.isLoading && (
                    <p className="text-[11px] text-slate-400 mt-1">{item.sub}</p>
                  )}
                </div>
                <div className={`p-3 rounded-xl ${item.bg}`}>
                  <Icon className="h-5 w-5" />
                </div>
              </div>
              <div className="pt-2 border-t border-slate-150 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-400">Əvvəlki dövrlə müqayisə</span>
                <span
                  className={`inline-flex items-center gap-1 font-bold ${
                    isUp ? 'text-emerald-600' : isDown ? 'text-red-500' : 'text-slate-400'
                  }`}
                >
                  {isUp ? <TrendingUp className="h-3.5 w-3.5" /> : isDown ? <TrendingDown className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
                  {isUp ? '+' : ''}
                  {formatAzDecimal(item.pct, 1)}%
                </span>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Charts Row 1: 1. Zaman üzrə İnsan vs Bot & 4. Trafik növü Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <ChartCard
          title="1. Zaman üzrə baxış (İnsan vs Bot vs AI Agent)"
          description="Server və client qatından toplanmış baxışların insan, bot və AI crawler-lər üzrə müqayisəsi."
          isLoading={tsQ.isLoading}
          isError={tsQ.isError}
          onRetry={() => tsQ.refetch()}
          isEmpty={!tsQ.data?.points?.length}
          csvData={tsQ.data?.points}
          exportName="landing-insan-vs-bot"
          className="lg:col-span-2"
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={tsQ.data?.points || []} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#cbd5e1" strokeOpacity={0.35} />
              <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend iconType="circle" wrapperStyle={{ fontSize: '11px' }} />
              <Line type="monotone" dataKey="human" name="İnsan" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="bot" name="Bot (Axtarış / Digər)" stroke="#3b82f6" strokeWidth={2} dot={{ r: 2 }} />
              <Line type="monotone" dataKey="aiAgent" name="AI Agent / Crawler" stroke="#8b5cf6" strokeWidth={2.5} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="unknown" name="Qeyri-müəyyən" stroke="#94a3b8" strokeWidth={1.5} strokeDasharray="4 4" dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="4. Trafik növü paylanması"
          description="İnsan, Doğrulanmış axtarış botu (Googlebot, Bingbot), AI agent (GPTBot, ClaudeBot, PerplexityBot), Digər bot və Qeyri-müəyyən."
          isLoading={brkQ.isLoading}
          isError={brkQ.isError}
          onRetry={() => brkQ.refetch()}
          isEmpty={!brkQ.data?.total}
          csvData={brkQ.data?.trafficTypes}
          exportName="landing-trafik-novu"
        >
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={brkQ.data?.trafficTypes || []}
                dataKey="value"
                nameKey="label"
                cx="50%"
                cy="43%"
                innerRadius={52}
                outerRadius={80}
                paddingAngle={3}
              >
                {(brkQ.data?.trafficTypes || []).map((entry) => (
                  <Cell key={entry.key} fill={TRAFFIC_COLORS[entry.key] || '#94a3b8'} />
                ))}
              </Pie>
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend verticalAlign="bottom" iconType="circle" wrapperStyle={{ fontSize: '10.5px' }} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* Charts Row 2: 2. Ölkələr & 3. Şəhərlər + AZ Regionları */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard
          title="2. Ölkələr üzrə baxış (Top 10)"
          description="Cloudflare GeoIP / GeoLite2 məlumatına əsasən ziyarətlərin ölkələr üzrə paylanması."
          isLoading={geoQ.isLoading}
          isError={geoQ.isError}
          onRetry={() => geoQ.refetch()}
          isEmpty={topCountriesChart.length === 0}
          csvData={topCountriesChart}
          exportName="landing-olkeler"
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={topCountriesChart} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#cbd5e1" strokeOpacity={0.35} />
              <XAxis type="number" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
              <YAxis dataKey="label" type="category" width={110} stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Bar dataKey="views" name="Baxış sayı" fill="#10b981" radius={[0, 4, 4, 0]} barSize={18} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="3. Şəhər/ərazi (Top 15) və Azərbaycan daxili bölgü"
          description="Ən çox ziyarət gələn şəhərlər və Azərbaycan daxilində region paylanması."
          isLoading={geoQ.isLoading}
          isError={geoQ.isError}
          onRetry={() => geoQ.refetch()}
          isEmpty={(geoQ.data?.cities || []).length === 0}
          csvData={geoQ.data?.cities}
          exportName="landing-seherler"
          minHeight="min-h-[280px]"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 h-full overflow-y-auto max-h-[280px] pr-1">
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase text-slate-400">Top 15 Şəhər</p>
              {(geoQ.data?.cities || []).map((ct, i) => (
                <div key={i} className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 text-xs">
                  <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                    {ct.city} <span className="text-slate-400">({ct.country})</span>
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white">{formatAzNumber(ct.views)}</span>
                </div>
              ))}
            </div>
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase text-slate-400">Azərbaycan Regionları</p>
              {(geoQ.data?.azRegions || []).length === 0 ? (
                <p className="text-xs text-slate-400 py-4">AZ daxili region məlumatı hələ yoxdur.</p>
              ) : (
                (geoQ.data?.azRegions || []).map((ar, i) => (
                  <div key={i} className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-brand-50/50 dark:bg-brand-950/30 text-xs">
                    <span className="truncate font-semibold text-brand-700 dark:text-brand-300">{ar.region}</span>
                    <span className="font-bold text-slate-900 dark:text-white">{formatAzNumber(ar.views)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </ChartCard>
      </div>

      {/* Charts Row 3: 5. Trafik Mənbəyi & 6. Cihaz/OS/Brauzer */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard
          title="5. Trafik mənbəyi (Referrer / UTM)"
          description="Ziyarətçilərin gəldiyi domenlər və UTM kampaniya mənbələri."
          isLoading={brkQ.isLoading}
          isError={brkQ.isError}
          onRetry={() => brkQ.refetch()}
          isEmpty={(brkQ.data?.sources || []).length === 0}
          csvData={brkQ.data?.sources}
          exportName="landing-menbeler"
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={(brkQ.data?.sources || []).slice(0, 10)} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#cbd5e1" strokeOpacity={0.35} />
              <XAxis type="number" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
              <YAxis dataKey="label" type="category" width={135} stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Bar dataKey="value" name="Baxış" fill="#333333" radius={[0, 4, 4, 0]} barSize={18} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="6. Cihaz, Əməliyyat Sistemi və Brauzer bölgüsü"
          description="İnsan və brauzer ziyarətlərinin cihaz növü, OS və brauzerlər üzrə paylanması."
          isLoading={brkQ.isLoading}
          isError={brkQ.isError}
          onRetry={() => brkQ.refetch()}
          isEmpty={deviceData.length === 0}
          csvData={[...deviceData, ...(brkQ.data?.operatingSystems || []), ...(brkQ.data?.browsers || [])]}
          exportName="landing-cihaz-os-brauzer"
          minHeight="min-h-[280px]"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 h-full">
            {[
              { title: 'Cihaz', items: deviceData, color: 'bg-brand-500' },
              { title: 'Əməliyyat sistemi', items: brkQ.data?.operatingSystems || [], color: 'bg-emerald-500' },
              { title: 'Brauzer', items: brkQ.data?.browsers || [], color: 'bg-sky-500' },
            ].map((group) => {
              const tot = group.items.reduce((s, x) => s + x.value, 0) || 1;
              return (
                <div key={group.title} className="space-y-2">
                  <p className="text-[11px] font-bold uppercase text-slate-400">{group.title}</p>
                  <div className="space-y-2">
                    {group.items.slice(0, 6).map((item, i) => {
                      const pct = Math.round((item.value / tot) * 100);
                      return (
                        <div key={i} className="space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span className="font-medium text-slate-700 dark:text-slate-200 truncate">{item.label}</span>
                            <span className="font-bold text-slate-900 dark:text-white">{pct}%</span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div className={`h-1.5 rounded-full ${group.color}`} style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </ChartCard>
      </div>

      {/* Charts Row 4: 7. Top Səhifələr, 8. Dil bölgüsü, 10. Konversiya + Bot siyahısı */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <ChartCard
          title="7. Ən çox baxılan səhifələr"
          description="uyol.app daxilində ən çox ziyarət edilən URL yolları."
          isLoading={brkQ.isLoading}
          isError={brkQ.isError}
          onRetry={() => brkQ.refetch()}
          isEmpty={(brkQ.data?.topPages || []).length === 0}
          csvData={brkQ.data?.topPages}
          exportName="landing-top-sehifeler"
        >
          <div className="space-y-2 overflow-y-auto max-h-[270px] pr-1">
            {(brkQ.data?.topPages || []).map((p, i) => (
              <div key={i} className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 text-xs">
                <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 truncate">{p.path}</span>
                <div className="text-right shrink-0 ml-2">
                  <span className="font-bold text-slate-900 dark:text-white">{formatAzNumber(p.views)}</span>
                  <span className="block text-[10px] text-slate-400">{formatAzNumber(p.uniqueVisitors)} unikal</span>
                </div>
              </div>
            ))}
          </div>
        </ChartCard>

        <ChartCard
          title="8. Dil bölgüsü (Accept-Language)"
          description="Ziyarətçilərin brauzer dil seçimi."
          isLoading={brkQ.isLoading}
          isError={brkQ.isError}
          onRetry={() => brkQ.refetch()}
          isEmpty={(brkQ.data?.languages || []).length === 0}
          csvData={brkQ.data?.languages}
          exportName="landing-diller"
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={(brkQ.data?.languages || []).slice(0, 8)} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#cbd5e1" strokeOpacity={0.35} />
              <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Bar dataKey="value" name="Baxış" fill="#3b82f6" radius={[4, 4, 0, 0]} maxBarSize={36}>
                {(brkQ.data?.languages || []).slice(0, 8).map((_, idx) => (
                  <Cell key={idx} fill={PALETTE[idx % PALETTE.length]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 10. Keçid (Conversion) + Top Bots */}
        <ChartCard
          title="10. Mağaza keçid konversiyası & Bot/AI siyahısı"
          description="İnsan ziyarətindən App Store / Google Play düymə klikinə keçid faizi və aşkarlanan əsas bot/AI agentlər."
          isLoading={summaryQ.isLoading || brkQ.isLoading}
          isError={summaryQ.isError}
          onRetry={() => summaryQ.refetch()}
          isEmpty={false}
          csvData={brkQ.data?.storeClicks}
          exportName="landing-konversiya"
        >
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-gradient-to-br from-brand-50 to-emerald-50 dark:from-brand-950/50 dark:to-emerald-950/30 border border-brand-200/50 dark:border-brand-800/50">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Ziyarət → Mağaza klik konversiyası
              </p>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-3xl font-extrabold text-brand-700 dark:text-brand-300">
                  {formatAzPct(summaryQ.data?.conversionRatePct ?? 0)}
                </span>
                <span className="text-xs text-slate-400">
                  (əvvəlki: {formatAzPct(summaryQ.data?.previousConversionRatePct ?? 0)})
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase text-slate-400">Aşkarlanan Bot və AI Agentlər</p>
              {(brkQ.data?.topBots || []).length === 0 ? (
                <p className="text-xs text-slate-400">Hələ bot/AI trafiki qeydə alınmayıb.</p>
              ) : (
                <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                  {(brkQ.data?.topBots || []).slice(0, 6).map((b, i) => (
                    <div key={i} className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950">
                      <span className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                        <Bot className="h-3.5 w-3.5 text-purple-500" />
                        {b.name}
                      </span>
                      <Badge variant={b.type === 'ai_agent' ? 'info' : 'slate'}>{formatAzNumber(b.value)}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </ChartCard>
      </div>

      {/* Privacy Policy Suggested Clause */}
      <Card className="p-5 space-y-2 border-emerald-200/60 dark:border-emerald-900/50">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
          <ShieldCheck className="h-5 w-5 text-emerald-600" />
          uyol.app Məxfilik Siyasəti (Privacy Policy) üçün təklif olunan bənd
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          “<strong>Vebsayt Analitikası:</strong> uyol.app saytının keyfiyyətini yaxşılaşdırmaq üçün üçüncü tərəf cookie-ləri və reklam izləyiciləri olmadan, yalnız öz serverlərimizdə işləyən məxfilik-yönümlü analitikadan istifadə edirik. Xam IP ünvanı saxlanılmır; unikal ziyarətçilər yalnız hər gün yenilənən anonim hash vasitəsilə hesablanır. Yalnız baxılan səhifə, cihaz növü, təxmini ölkə/şəhər, brauzer dili və tətbiq mağazası keçid klikləri ümumiləşdirilmiş statistika məqsədilə toplanır.”
        </p>
      </Card>
      </>
      )}
    </div>
  );
};

export default LandingAnalytics;
