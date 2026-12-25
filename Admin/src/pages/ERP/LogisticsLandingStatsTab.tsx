import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  AlertTriangle,
  ArrowRight,
  Calendar,
  Eye,
  Globe,
  Inbox,
  Info,
  LogIn,
  MousePointerClick,
  Percent,
  Radio,
  RefreshCw,
  ShieldCheck,
  Truck,
  Users,
} from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Skeleton from '../../components/ui/Skeleton';
import ChartCard from '../../components/analytics/ChartCard';
import {
  extractLogisticsLandingError,
  logisticsLandingApi,
  LOGISTICS_ADMIN_API_URL,
  type LogisticsApiErrorInfo,
} from '../../api/logisticsLanding.api';
import type {
  LogisticsLandingStatsResponse,
  LogisticsLeadStatus,
  LogisticsStatsDays,
} from '../../types/logisticsLanding';
import {
  LOGISTICS_LEAD_STATUS_META,
  LOGISTICS_LEAD_STATUS_ORDER,
} from '../../types/logisticsLanding';
import {
  formatAzDecimal,
  formatAzNumber,
  formatAzPct,
} from '../../utils/analyticsFormat';

interface LogisticsLandingStatsTabProps {
  onOpenLeads?: () => void;
  onOpenConnectAccounts?: () => void;
}

const TOOLTIP_STYLE = {
  backgroundColor: '#0f172a',
  border: '1px solid #334155',
  borderRadius: '10px',
  color: '#f8fafc',
  fontSize: '12px',
};

const STATUS_COLORS: Record<LogisticsLeadStatus, string> = {
  new: '#9EB316',
  contacted: '#3b82f6',
  qualified: '#f59e0b',
  converted: '#10b981',
  rejected: '#ef4444',
};

const PALETTE = ['#1E1E1E', '#9EB316', '#10b981', '#0284c7', '#f59e0b', '#ef4444', '#666666'];

const DAY_OPTIONS: { value: LogisticsStatsDays; label: string }[] = [
  { value: 7, label: 'Son 7 gün' },
  { value: 14, label: '14 gün' },
  { value: 30, label: '30 gün' },
  { value: 90, label: '3 ay' },
  { value: 365, label: '12 ay' },
];

const DEVICE_LABELS: Record<string, string> = {
  desktop: 'Masaüstü (Desktop)',
  mobile: 'Mobil',
  tablet: 'Planşet',
  bot: 'Bot',
  unknown: 'Naməlum',
};

const SECTION_LABELS: Record<string, string> = {
  funksiyalar: 'Funksiyalar',
  surucu: 'Sürücü tətbiqi',
  nece: 'Necə qoşulursunuz',
  muraciet: 'Müraciət forması',
  hero: 'Hero (Giriş)',
  top: 'Yuxarı ekran',
  facts: 'Əsas rəqəmlər',
};

function formatShortDate(isoDate: string): string {
  if (!isoDate) return '';
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  try {
    return new Intl.DateTimeFormat('az-AZ', { day: '2-digit', month: 'short' }).format(d);
  } catch {
    return isoDate.slice(5);
  }
}

function formatBakuClock(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat('az-AZ', {
      timeZone: 'Asia/Baku',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return d.toLocaleTimeString('az-AZ', { hour: '2-digit', minute: '2-digit' });
  }
}

export const LogisticsLandingStatsTab: React.FC<LogisticsLandingStatsTabProps> = ({
  onOpenLeads,
  onOpenConnectAccounts,
}) => {
  const [days, setDays] = useState<LogisticsStatsDays>(30);
  const [data, setData] = useState<LogisticsLandingStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<LogisticsApiErrorInfo | null>(null);

  const loadStats = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const res = await logisticsLandingApi.getStats(days);
      setData(res);
    } catch (err) {
      setApiError(extractLogisticsLandingError(err));
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const s = data?.summary;

  const kpis = useMemo(
    () => [
      {
        label: 'Ümumi baxış (Pageview)',
        val: formatAzNumber(s?.period_views ?? 0),
        sub: `Bu gün: ${formatAzNumber(s?.today_views ?? 0)} • 7 gün: ${formatAzNumber(s?.views_7d ?? 0)}`,
        footerLabel: 'Bütün zamanlar',
        footerVal: formatAzNumber(s?.total_views ?? 0),
        icon: Eye,
        bg: 'bg-brand-50 dark:bg-brand-950/50 text-brand-600 dark:text-brand-400',
      },
      {
        label: 'Unikal ziyarətçi',
        val: formatAzNumber(s?.unique_visitors ?? 0),
        sub: `Son ${days} gün üzrə unikal ziyarətçilər`,
        footerLabel: 'Bütün zamanlar unikal',
        footerVal: formatAzNumber(s?.unique_visitors_all_time ?? 0),
        icon: Users,
        bg: 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400',
      },
      {
        label: 'Müraciət sayı (Leads)',
        val: formatAzNumber(s?.period_leads ?? 0),
        sub: `Yeni: ${formatAzNumber(s?.new_leads ?? 0)} • Əlaqə: ${formatAzNumber(s?.contacted_leads ?? 0)}`,
        footerLabel: 'Cəmi müraciət',
        footerVal: formatAzNumber(s?.total_leads ?? 0),
        icon: Inbox,
        bg: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400',
      },
      {
        label: 'Konversiya faizi',
        val: formatAzPct(s?.conversion_rate_pct ?? 0),
        sub: `Müştəri oldu: ${formatAzNumber(s?.converted_leads ?? 0)} • Uyğun: ${formatAzNumber(s?.qualified_leads ?? 0)}`,
        footerLabel: 'Forma başlanğıcı',
        footerVal: formatAzNumber(s?.form_starts ?? 0),
        icon: Percent,
        bg: 'bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400',
      },
      {
        label: 'CTA vs «Daxil ol» klikləri',
        val: formatAzNumber((s?.cta_clicks ?? 0) + (s?.login_clicks ?? 0)),
        sub: `CTA: ${formatAzNumber(s?.cta_clicks ?? 0)} • Daxil ol: ${formatAzNumber(s?.login_clicks ?? 0)}`,
        footerLabel: '«Daxil ol» payı',
        footerVal:
          (s?.cta_clicks ?? 0) + (s?.login_clicks ?? 0) > 0
            ? `${Math.round(((s?.login_clicks ?? 0) / ((s?.cta_clicks ?? 0) + (s?.login_clicks ?? 0))) * 100)}%`
            : '0%',
        icon: MousePointerClick,
        bg: 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400',
      },
      {
        label: 'Potensial aylıq reys həcmi',
        val: formatAzNumber(s?.total_potential_monthly_trips ?? 0),
        sub: `Orta müraciət: ${formatAzDecimal(s?.avg_monthly_trips ?? 0, 1)} reys / ay`,
        footerLabel: 'İmtina edilmiş',
        footerVal: formatAzNumber(s?.rejected_leads ?? 0),
        icon: Truck,
        bg: 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400',
      },
    ],
    [s, days],
  );

  const dailySeries = useMemo(
    () =>
      (data?.daily_series || []).map((pt) => ({
        ...pt,
        label: formatShortDate(pt.date),
      })),
    [data],
  );

  const statusBreakdownData = useMemo(() => {
    const sb = data?.status_breakdown;
    if (!sb) return [];
    return LOGISTICS_LEAD_STATUS_ORDER.map((key) => ({
      key,
      label: LOGISTICS_LEAD_STATUS_META[key].label,
      value: sb[key] ?? 0,
    })).filter((x) => x.value > 0);
  }, [data]);

  const statusBreakdownTotal = useMemo(
    () => statusBreakdownData.reduce((acc, x) => acc + x.value, 0),
    [statusBreakdownData],
  );

  const topSectionsChart = useMemo(
    () =>
      (data?.top_sections || []).map((sec) => ({
        ...sec,
        label: SECTION_LABELS[sec.section.toLowerCase()] || sec.section,
      })),
    [data],
  );

  const deviceData = useMemo(
    () =>
      (data?.device_breakdown || []).map((d) => ({
        ...d,
        label: DEVICE_LABELS[d.device_type.toLowerCase()] || d.device_type,
      })),
    [data],
  );

  const referrerChart = useMemo(
    () =>
      (data?.top_referrers || []).slice(0, 10).map((r) => ({
        label: r.referrer || 'Birbaşa',
        value: r.views,
      })),
    [data],
  );

  const languageChart = useMemo(
    () =>
      (data?.language_breakdown || []).slice(0, 8).map((l) => ({
        label: l.lang,
        views: l.views,
        leads: l.leads,
      })),
    [data],
  );

  const funnelSteps = useMemo(() => {
    if (!s) return [];
    return [
      { key: 'views', label: 'Səhifə baxışı', value: s.period_views, color: 'bg-slate-800 dark:bg-slate-200' },
      { key: 'cta', label: 'CTA klikləri', value: s.cta_clicks, color: 'bg-sky-500' },
      { key: 'form', label: 'Formaya başlanğıc', value: s.form_starts, color: 'bg-amber-500' },
      { key: 'leads', label: 'Göndərilən müraciət', value: s.period_leads, color: 'bg-[#9EB316]' },
      { key: 'conv', label: 'Müştəri oldu (Converted)', value: s.converted_leads, color: 'bg-emerald-500' },
    ];
  }, [s]);

  const maxFunnel = Math.max(1, funnelSteps[0]?.value || 1);

  return (
    <div className="space-y-6 pb-10">
      {/* Header (mirrors UYOL LandingAnalytics) */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 flex items-center gap-2.5">
              <Globe className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
              Landing Analitikası (logistics.uyol.app)
            </h2>
            <Badge variant="success">Cookie-siz • Privacy-first</Badge>
          </div>
          <p className="text-sm text-slate-400 mt-1">
            U YOL Logistics landing səhifəsinin baxışları, CTA / «Daxil ol» klikləri, konversiya qıfı, dil/cihaz bölgüsü və canlı müraciətləri.
          </p>
        </div>

        {/* Live / Today Pulse Pill (mirrors UYOL Real-time Pill) */}
        <div className="inline-flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/60 shrink-0">
          <Radio className="h-4.5 w-4.5 text-emerald-600 animate-pulse" />
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              Bugünkü fəallıq (logistics.uyol.app)
            </p>
            <p className="text-sm font-extrabold text-slate-900 dark:text-white">
              {formatAzNumber(s?.today_views ?? 0)} baxış bu gün{' '}
              <span className="text-xs font-medium text-slate-500">
                ({formatAzNumber(s?.new_leads ?? 0)} yeni müraciət • {formatAzNumber(s?.login_clicks ?? 0)} daxil ol)
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* Filter Bar (mirrors GlobalFilterBar) */}
      <div className="sticky top-0 z-20 -mx-1 px-1 py-2 bg-[#F2F2F7]/90 dark:bg-[#1E1E1E]/90 backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 px-1.5">
              <Calendar className="h-3.5 w-3.5" />
              Dövr:
            </span>
            <div className="flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-slate-950 p-1 rounded-xl">
              {DAY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setDays(opt.value)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    days === opt.value
                      ? 'bg-[#1E1E1E] text-[#DDF32C] shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {data?.generated_at && (
              <span className="text-xs text-slate-400">
                Son yenilənmə: <strong className="text-slate-600 dark:text-slate-300">{formatBakuClock(data.generated_at)}</strong>
              </span>
            )}
            {onOpenLeads && (
              <Button size="sm" variant="secondary" onClick={onOpenLeads}>
                <Inbox className="h-3.5 w-3.5 mr-1.5" />
                Müraciətlər ({s?.total_leads ?? 0})
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              isLoading={loading}
              onClick={() => void loadStats()}
            >
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
              Yenilə
            </Button>
          </div>
        </div>
      </div>

      {/* Non-crashing Error Banner */}
      {apiError && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-red-800 dark:text-red-200">
                logistics.uyol.app statistika endpoint-inə qoşulmaq mümkün olmadı
              </p>
              <p className="text-xs text-red-700 dark:text-red-300 mt-0.5">{apiError.message}</p>
              <p className="text-[11px] text-red-600/80 dark:text-red-400/80 font-mono mt-1">
                {LOGISTICS_ADMIN_API_URL}/api/v1/admin/landing/stats?days={days}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {apiError.isAuthError && onOpenConnectAccounts && (
              <Button size="sm" variant="primary" onClick={onOpenConnectAccounts}>
                accounts.uyol.app-a Qoşul
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={() => void loadStats()}>
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
              Yenidən yoxla
            </Button>
          </div>
        </div>
      )}

      {/* Info Disclosure Banner (mirrors UYOL LandingAnalytics) */}
      <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/25 border border-indigo-200/60 dark:border-indigo-900/50 flex items-start gap-3 text-xs text-indigo-900 dark:text-indigo-200">
        <Info className="h-4 w-4 text-indigo-500 shrink-0 mt-0.5" />
        <p>
          <strong>Mənbə (logistics.uyol.app):</strong> Statistika birbaşa{' '}
          <code className="font-mono">logistics.uyol.app/svc/admin</code> PostgreSQL bazasından real vaxt rejimində oxunur. Baxışlar, unikal ziyarətçilər, CTA / «Daxil ol» klikləri, bölmə görüntüləmələri və biznes müraciətləri üçüncü tərəf cookie-ləri olmadan toplanır.
        </p>
      </div>

      {/* 6 KPI Cards (exact UYOL LandingAnalytics Card style) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {kpis.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label} className="p-5 flex flex-col justify-between gap-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {item.label}
                  </p>
                  {loading && !s ? (
                    <Skeleton className="h-8 w-24 mt-2" />
                  ) : (
                    <h3 className="text-3xl font-extrabold text-slate-900 dark:text-white mt-1.5">
                      {item.val}
                    </h3>
                  )}
                  {item.sub && !(loading && !s) && (
                    <p className="text-[11px] text-slate-400 mt-1">{item.sub}</p>
                  )}
                </div>
                <div className={`p-3 rounded-xl ${item.bg}`}>
                  <Icon className="h-5 w-5" />
                </div>
              </div>
              <div className="pt-2 border-t border-slate-150 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-400">{item.footerLabel}</span>
                <span className="font-bold text-slate-700 dark:text-slate-200">
                  {loading && !s ? '—' : item.footerVal}
                </span>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Charts Row 1: 1. Zaman üzrə Baxış/Unikal/Klik/Müraciət & 2. Müraciət Statusları Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <ChartCard
          title="1. Zaman üzrə baxış, unikal ziyarətçi və müraciətlər"
          description="Günlər üzrə landing səhifəsi baxışları, unikal ziyarətçilər, CTA klikləri, «Daxil ol» klikləri və göndərilən müraciətlər."
          isLoading={loading && !data}
          isError={Boolean(apiError) && !data}
          onRetry={() => void loadStats()}
          isEmpty={dailySeries.length === 0}
          csvData={dailySeries}
          exportName={`logistics-landing-gunluk-${days}g`}
          className="lg:col-span-2"
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={dailySeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#cbd5e1" strokeOpacity={0.35} />
              <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend iconType="circle" wrapperStyle={{ fontSize: '11px' }} />
              <Line type="monotone" dataKey="views" name="Baxışlar" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="unique_visitors" name="Unikal ziyarətçi" stroke="#3b82f6" strokeWidth={2} dot={{ r: 2 }} />
              <Line type="monotone" dataKey="cta_clicks" name="CTA klik" stroke="#f59e0b" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="login_clicks" name="Daxil ol klik" stroke="#8b5cf6" strokeWidth={2} strokeDasharray="4 4" dot={false} />
              <Line type="monotone" dataKey="leads" name="Müraciətlər" stroke="#9EB316" strokeWidth={2.5} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="2. Müraciət statusları paylanması"
          description="logistics.uyol.app-dan daxil olan müraciətlərin satış mərhələləri üzrə bölgüsü."
          isLoading={loading && !data}
          isError={Boolean(apiError) && !data}
          onRetry={() => void loadStats()}
          isEmpty={statusBreakdownTotal === 0}
          csvData={statusBreakdownData}
          exportName="logistics-landing-statuslar"
        >
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={statusBreakdownData}
                dataKey="value"
                nameKey="label"
                cx="50%"
                cy="43%"
                innerRadius={52}
                outerRadius={80}
                paddingAngle={3}
              >
                {statusBreakdownData.map((entry) => (
                  <Cell key={entry.key} fill={STATUS_COLORS[entry.key]} />
                ))}
              </Pie>
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend verticalAlign="bottom" iconType="circle" wrapperStyle={{ fontSize: '10.5px' }} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* Charts Row 2: 3. Konversiya Qıfı (Funnel) & 4. Ən Çox Oxunan Bölmələr */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard
          title="3. Konversiya qıfı (Funnel)"
          description="Səhifə baxışından CTA klikinə, formaya başlanğıca, müraciətə və müştəri çevrilməsinə (Converted) qədər addım-addım keçid."
          isLoading={loading && !s}
          isError={Boolean(apiError) && !s}
          onRetry={() => void loadStats()}
          isEmpty={!s || s.period_views === 0}
          csvData={funnelSteps.map((st, idx) => ({
            step: idx + 1,
            label: st.label,
            value: st.value,
          }))}
          exportName="logistics-landing-funnel"
          minHeight="min-h-[280px]"
        >
          <div className="space-y-3.5 py-1">
            {funnelSteps.map((step, idx) => {
              const widthPct = Math.max(4, Math.round((step.value / maxFunnel) * 100));
              const prevVal = idx > 0 ? funnelSteps[idx - 1].value : step.value;
              const stepPct = idx === 0 ? 100 : prevVal > 0 ? (step.value / prevVal) * 100 : 0;
              return (
                <div key={step.key} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {idx + 1}. {step.label}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      <strong className="text-slate-900 dark:text-white">
                        {formatAzNumber(step.value)}
                      </strong>
                      {idx > 0 && (
                        <span className="ml-1.5 text-[11px]">
                          ({formatAzDecimal(stepPct, 1)}%)
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-2.5 rounded-full transition-all duration-300 ${step.color}`}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </ChartCard>

        <ChartCard
          title="4. Ən çox oxunan bölmələr (Top Sections)"
          description="Ziyarətçilərin landing səhifəsində ən çox baxdığı bölmələr (scroll görünmə izləməsi)."
          isLoading={loading && !data}
          isError={Boolean(apiError) && !data}
          onRetry={() => void loadStats()}
          isEmpty={topSectionsChart.length === 0}
          csvData={topSectionsChart}
          exportName="logistics-landing-bolmeler"
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={topSectionsChart} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#cbd5e1" strokeOpacity={0.35} />
              <XAxis type="number" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
              <YAxis dataKey="label" type="category" width={135} stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Bar dataKey="views" name="Baxış sayı" fill="#10b981" radius={[0, 4, 4, 0]} barSize={18} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* Charts Row 3: 5. Trafik Mənbəyi (Referrer) & 6. Cihaz Bölgüsü + UTM Mənbələri */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard
          title="5. Trafik mənbəyi (Top Referrer-lər)"
          description="logistics.uyol.app landing səhifəsinə ziyarətçi yönləndirən əsas mənbələr."
          isLoading={loading && !data}
          isError={Boolean(apiError) && !data}
          onRetry={() => void loadStats()}
          isEmpty={referrerChart.length === 0}
          csvData={referrerChart}
          exportName="logistics-landing-referrers"
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={referrerChart} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#cbd5e1" strokeOpacity={0.35} />
              <XAxis type="number" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
              <YAxis dataKey="label" type="category" width={135} stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Bar dataKey="value" name="Baxış" fill="#333333" radius={[0, 4, 4, 0]} barSize={18} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="6. Cihaz bölgüsü & UTM mənbələri"
          description="Masaüstü, mobil və planşet istifadəçilərinin faiz payı və UTM kampaniya nəticələri."
          isLoading={loading && !data}
          isError={Boolean(apiError) && !data}
          onRetry={() => void loadStats()}
          isEmpty={deviceData.length === 0 && (data?.utm_sources || []).length === 0}
          csvData={deviceData}
          exportName="logistics-landing-cihaz-utm"
          minHeight="min-h-[280px]"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 h-full">
            <div className="space-y-2.5">
              <p className="text-[11px] font-bold uppercase text-slate-400">Cihaz Paylanması</p>
              {deviceData.length === 0 ? (
                <p className="text-xs text-slate-400">Cihaz məlumatı yoxdur.</p>
              ) : (
                deviceData.map((d, i) => {
                  const pct = Math.round(d.pct);
                  return (
                    <div key={d.device_type} className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                          {d.label}
                        </span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {formatAzNumber(d.views)} ({formatAzDecimal(d.pct, 1)}%)
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-1.5 rounded-full"
                          style={{
                            width: `${Math.min(100, pct)}%`,
                            backgroundColor: PALETTE[i % PALETTE.length],
                          }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase text-slate-400">UTM Kampaniya Mənbələri</p>
              {(data?.utm_sources || []).length === 0 ? (
                <p className="text-xs text-slate-400 py-2">Hələ UTM parametrli trafik qeydə alınmayıb.</p>
              ) : (
                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {(data?.utm_sources || []).slice(0, 8).map((u) => (
                    <div
                      key={u.utm_source}
                      className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 text-xs"
                    >
                      <span className="font-semibold text-slate-700 dark:text-slate-200 truncate pr-2">
                        {u.utm_source}
                      </span>
                      <span className="shrink-0 text-slate-500">
                        <strong className="text-slate-900 dark:text-white">{formatAzNumber(u.views)}</strong>
                        {' · '}
                        <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                          {u.leads} mür.
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </ChartCard>
      </div>

      {/* Charts Row 4: 7. Dil Bölgüsü, 8. Konversiya & Klik Xülasəsi, 9. Son Müraciətlər */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <ChartCard
          title="7. Dil bölgüsü (Baxışlar vs Müraciətlər)"
          description="AZ, RU, TR, EN, ZH, AR dil seçimi üzrə baxış və müraciət sayı."
          isLoading={loading && !data}
          isError={Boolean(apiError) && !data}
          onRetry={() => void loadStats()}
          isEmpty={languageChart.length === 0}
          csvData={languageChart}
          exportName="logistics-landing-diller"
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={languageChart} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#cbd5e1" strokeOpacity={0.35} />
              <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend iconType="circle" wrapperStyle={{ fontSize: '11px' }} />
              <Bar dataKey="views" name="Baxış" fill="#1E1E1E" radius={[4, 4, 0, 0]} maxBarSize={28} />
              <Bar dataKey="leads" name="Müraciət" fill="#9EB316" radius={[4, 4, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="8. Keçid konversiyası & Klik müqayisəsi"
          description="Ziyarətdən müraciətə konversiya faizi və CTA vs «Daxil ol» klik nisbəti."
          isLoading={loading && !s}
          isError={Boolean(apiError) && !s}
          onRetry={() => void loadStats()}
          isEmpty={false}
          csvData={
            s
              ? [
                  { metric: 'CTA Klikləri', value: s.cta_clicks },
                  { metric: 'Daxil ol Klikləri', value: s.login_clicks },
                  { metric: 'Forma Başlanğıcı', value: s.form_starts },
                  { metric: 'Müraciət Sayı', value: s.period_leads },
                  { metric: 'Müştəri Oldu', value: s.converted_leads },
                ]
              : []
          }
          exportName="logistics-landing-konversiya"
        >
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-gradient-to-br from-brand-50 to-emerald-50 dark:from-brand-950/50 dark:to-emerald-950/30 border border-brand-200/50 dark:border-brand-800/50">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Ziyarət → Müraciət konversiyası
              </p>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-3xl font-extrabold text-brand-700 dark:text-brand-300">
                  {formatAzPct(s?.conversion_rate_pct ?? 0)}
                </span>
                <span className="text-xs text-slate-400">
                  ({formatAzNumber(s?.period_leads ?? 0)} / {formatAzNumber(s?.period_views ?? 0)})
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/60 dark:border-slate-800">
                <p className="text-slate-400 flex items-center gap-1">
                  <MousePointerClick className="h-3.5 w-3.5 text-amber-500" />
                  CTA Klik
                </p>
                <p className="text-lg font-extrabold text-slate-900 dark:text-white mt-0.5">
                  {formatAzNumber(s?.cta_clicks ?? 0)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/60 dark:border-slate-800">
                <p className="text-slate-400 flex items-center gap-1">
                  <LogIn className="h-3.5 w-3.5 text-indigo-500" />
                  Daxil ol Klik
                </p>
                <p className="text-lg font-extrabold text-slate-900 dark:text-white mt-0.5">
                  {formatAzNumber(s?.login_clicks ?? 0)}
                </p>
              </div>
            </div>
          </div>
        </ChartCard>

        <ChartCard
          title="9. Son biznes müraciətləri"
          description="logistics.uyol.app landing formasından ən son daxil olan müraciətlər."
          isLoading={loading && !data}
          isError={Boolean(apiError) && !data}
          onRetry={() => void loadStats()}
          isEmpty={(data?.recent_leads || []).length === 0}
          csvData={data?.recent_leads}
          exportName="logistics-landing-son-muracietler"
        >
          <div className="flex flex-col justify-between h-full gap-3">
            <div className="space-y-2 overflow-y-auto max-h-[220px] pr-1">
              {(data?.recent_leads || []).slice(0, 6).map((l) => (
                <div
                  key={l.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {l.company_name}
                    </p>
                    <p className="text-[10px] text-slate-400 truncate">
                      {l.monthly_trips} reys/ay · {l.lang} · {l.email}
                    </p>
                  </div>
                  <Badge variant={LOGISTICS_LEAD_STATUS_META[l.status]?.badgeVariant || 'slate'}>
                    {LOGISTICS_LEAD_STATUS_META[l.status]?.shortLabel || l.status}
                  </Badge>
                </div>
              ))}
            </div>
            {onOpenLeads && (
              <Button size="sm" variant="secondary" className="w-full" onClick={onOpenLeads}>
                Bütün müraciətləri idarə et
                <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
              </Button>
            )}
          </div>
        </ChartCard>
      </div>

      {/* Privacy & Architecture Summary Card (mirrors UYOL LandingAnalytics footer card) */}
      <Card className="p-5 space-y-2 border-emerald-200/60 dark:border-emerald-900/50">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
          <ShieldCheck className="h-5 w-5 text-emerald-600" />
          logistics.uyol.app Məxfilik-yönümlü Analitika & Müraciət İzləməsi
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Bütün göstəricilər (<code className="font-mono">views</code>,{' '}
          <code className="font-mono">unique_visitors</code>,{' '}
          <code className="font-mono">cta_clicks</code>,{' '}
          <code className="font-mono">login_clicks</code>,{' '}
          <code className="font-mono">top_sections</code> və biznes müraciətləri) üçüncü tərəf reklam cookie-ləri olmadan birbaşa U YOL Logistics serverində toplanır və Admin Paneldən canlı izlənilir.
        </p>
      </Card>
    </div>
  );
};
