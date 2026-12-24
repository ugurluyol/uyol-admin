import React, { useCallback, useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Bar,
  BarChart,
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
  BarChart3,
  Eye,
  Filter,
  Globe,
  Inbox,
  LogIn,
  MonitorSmartphone,
  Percent,
  RefreshCw,
  Truck,
  Users,
} from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Skeleton from '../../components/ui/Skeleton';
import {
  extractLogisticsLandingError,
  logisticsLandingApi,
  LOGISTICS_ADMIN_API_URL,
  type LogisticsApiErrorInfo,
} from '../../api/logisticsLanding.api';
import type {
  LogisticsLandingStatsResponse,
  LogisticsStatsDays,
} from '../../types/logisticsLanding';
import { LOGISTICS_LEAD_STATUS_META } from '../../types/logisticsLanding';
import { formatAzDecimal, formatAzNumber } from '../../utils/analyticsFormat';

interface LogisticsLandingStatsTabProps {
  onOpenLeads?: () => void;
  onOpenConnectAccounts?: () => void;
}

const DAY_OPTIONS: { value: LogisticsStatsDays; label: string }[] = [
  { value: 7, label: '7 gün' },
  { value: 14, label: '14 gün' },
  { value: 30, label: '30 gün' },
  { value: 90, label: '90 gün' },
  { value: 365, label: '365 gün' },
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

const DEVICE_COLORS = ['#1E1E1E', '#9EB316', '#0284C7', '#737373'];

const TOOLTIP_STYLE = {
  backgroundColor: '#1E1E1E',
  border: '1px solid #333333',
  borderRadius: '10px',
  color: '#F2F2F2',
  fontSize: '12px',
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

function formatBakuTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat('az-AZ', {
      timeZone: 'Asia/Baku',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return d.toLocaleTimeString('az-AZ');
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

  const dailyChartData = (data?.daily_series || []).map((pt) => ({
    ...pt,
    label: formatShortDate(pt.date),
  }));

  const deviceData = (data?.device_breakdown || []).map((d) => ({
    ...d,
    label: DEVICE_LABELS[d.device_type.toLowerCase()] || d.device_type,
  }));

  const sectionData = (data?.top_sections || []).map((sec) => ({
    ...sec,
    label: SECTION_LABELS[sec.section.toLowerCase()] || sec.section,
  }));

  const funnelSteps = s
    ? [
        { key: 'views', label: 'Səhifə baxışları', value: s.period_views, color: '#1E1E1E' },
        { key: 'cta', label: 'CTA klikləri', value: s.cta_clicks, color: '#333333' },
        { key: 'form', label: 'Formaya başlayanlar', value: s.form_starts, color: '#5A5A5A' },
        { key: 'leads', label: 'Göndərilən müraciətlər', value: s.period_leads, color: '#9EB316' },
        { key: 'conv', label: 'Müştəri oldu (Converted)', value: s.converted_leads, color: '#15803D' },
      ]
    : [];

  const maxFunnel = Math.max(1, funnelSteps[0]?.value || 1);

  return (
    <div className="space-y-6">
      {/* Top Toolbar: Period Selector + Refresh */}
      <Card className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
            <Globe className="h-4 w-4 text-[#333333] dark:text-[#DDF32C]" />
            logistics.uyol.app — Landing Statistikası
          </h3>
          <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
            Mənbə: <span className="font-mono">{data?.source || 'logistics.uyol.app'}</span>
            {data?.generated_at ? ` · Son yenilənmə: ${formatBakuTime(data.generated_at)}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 rounded-[10px] bg-[#F2F2F7] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#333333]">
            {DAY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setDays(opt.value)}
                className={`px-3 py-1 rounded-[8px] text-xs font-semibold transition-colors ${
                  days === opt.value
                    ? 'bg-[#1E1E1E] text-[#DDF32C] dark:bg-[#DDF32C] dark:text-[#1E1E1E]'
                    : 'text-[#666666] dark:text-[#B5B5B5] hover:text-[#1E1E1E] dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <Button size="sm" variant="secondary" isLoading={loading} onClick={() => void loadStats()}>
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
            Yenilə
          </Button>
        </div>
      </Card>

      {/* Non-crashing Error Banner */}
      {apiError && (
        <div className="p-4 rounded-[12px] bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        <KpiBox
          dark
          loading={loading && !s}
          icon={Eye}
          label={`Ümumi Baxış (${days} gün)`}
          value={formatAzNumber(s?.period_views ?? 0)}
          sub={`Bu gün: ${formatAzNumber(s?.today_views ?? 0)} · Bütün zamanlar: ${formatAzNumber(s?.total_views ?? 0)}`}
        />
        <KpiBox
          loading={loading && !s}
          icon={Users}
          label={`Unikal Ziyarətçilər (${days} gün)`}
          value={formatAzNumber(s?.unique_visitors ?? 0)}
          sub={`Bütün zamanlar: ${formatAzNumber(s?.unique_visitors_all_time ?? 0)}`}
        />
        <KpiBox
          loading={loading && !s}
          icon={Inbox}
          label={`Müraciət Sayı (${days} gün)`}
          value={formatAzNumber(s?.period_leads ?? 0)}
          sub={`Yeni: ${formatAzNumber(s?.new_leads ?? 0)} · Cəmi: ${formatAzNumber(s?.total_leads ?? 0)}`}
        />
        <KpiBox
          loading={loading && !s}
          icon={Percent}
          label="Konversiya Faizi"
          value={`${formatAzDecimal(s?.conversion_rate_pct ?? 0, 2)}%`}
          sub={`Müştəri oldu: ${formatAzNumber(s?.converted_leads ?? 0)} · Uyğun: ${formatAzNumber(s?.qualified_leads ?? 0)}`}
        />
        <KpiBox
          loading={loading && !s}
          icon={LogIn}
          label="CTA vs «Daxil ol» Klikləri"
          value={`${formatAzNumber(s?.cta_clicks ?? 0)} / ${formatAzNumber(s?.login_clicks ?? 0)}`}
          sub={`CTA: ${formatAzNumber(s?.cta_clicks ?? 0)} · Daxil ol: ${formatAzNumber(s?.login_clicks ?? 0)} · Forma başlanğıcı: ${formatAzNumber(s?.form_starts ?? 0)}`}
        />
        <KpiBox
          loading={loading && !s}
          icon={Truck}
          label="Potensial Aylıq Reys Həcmi"
          value={formatAzNumber(s?.total_potential_monthly_trips ?? 0)}
          sub={`Orta müraciət həcmi: ${formatAzDecimal(s?.avg_monthly_trips ?? 0, 1)} reys / ay`}
        />
      </div>

      {/* Daily Time Series Chart */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#333333] dark:text-[#DDF32C]" />
              Günlər üzrə Baxışlar, Unikal Ziyarətçilər və Müraciətlər
            </h4>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
              Son {days} gün ərzində landing trafiki və müraciət dinamikası
            </p>
          </div>
          <Badge variant="slate">{dailyChartData.length} gün</Badge>
        </div>

        {loading && !data ? (
          <Skeleton className="h-72 w-full" />
        ) : dailyChartData.length === 0 ? (
          <div className="h-64 flex items-center justify-center text-sm text-[#737373]">
            Seçilmiş dövr üçün gündəlik statistika yoxdur.
          </div>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={dailyChartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E6E6E6" opacity={0.6} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#737373' }} />
                <YAxis yAxisId="left" tick={{ fontSize: 11, fill: '#737373' }} />
                <YAxis yAxisId="right" orientation="right" allowDecimals={false} tick={{ fontSize: 11, fill: '#737373' }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area
                  yAxisId="left"
                  type="monotone"
                  dataKey="views"
                  name="Baxışlar"
                  stroke="#1E1E1E"
                  fill="#1E1E1E"
                  fillOpacity={0.12}
                  strokeWidth={2}
                />
                <Area
                  yAxisId="left"
                  type="monotone"
                  dataKey="unique_visitors"
                  name="Unikal ziyarətçi"
                  stroke="#0284C7"
                  fill="#0284C7"
                  fillOpacity={0.08}
                  strokeWidth={2}
                />
                <Bar
                  yAxisId="right"
                  dataKey="leads"
                  name="Müraciətlər"
                  fill="#9EB316"
                  radius={[4, 4, 0, 0]}
                  barSize={16}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      {/* Conversion Funnel */}
      <Card className="p-6 space-y-4">
        <div>
          <h4 className="text-sm font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
            <Filter className="h-4 w-4 text-[#333333] dark:text-[#DDF32C]" />
            Konversiya Qıfı (Funnel)
          </h4>
          <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
            Baxış → CTA klik → Formaya başlanğıc → Müraciət → Müştəri oldu (Converted)
          </p>
        </div>

        {loading && !s ? (
          <Skeleton className="h-44 w-full" />
        ) : (
          <div className="space-y-3">
            {funnelSteps.map((step, idx) => {
              const widthPct = Math.max(4, Math.round((step.value / maxFunnel) * 100));
              const prevVal = idx > 0 ? funnelSteps[idx - 1].value : step.value;
              const stepPct = idx === 0 ? 100 : prevVal > 0 ? (step.value / prevVal) * 100 : 0;
              return (
                <div key={step.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#333333] dark:text-[#F2F2F2]">
                      {idx + 1}. {step.label}
                    </span>
                    <span className="text-[#666666] dark:text-[#B5B5B5]">
                      <strong className="text-[#333333] dark:text-[#F2F2F2]">
                        {formatAzNumber(step.value)}
                      </strong>
                      {idx > 0 && (
                        <span className="ml-2 text-[11px]">
                          (əvvəlki mərhələdən {formatAzDecimal(stepPct, 1)}%)
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="h-3 rounded-full bg-[#F2F2F7] dark:bg-[#1E1E1E] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${widthPct}%`, backgroundColor: step.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* 2x2 Breakdown Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Language Breakdown */}
        <Card className="p-6 space-y-4">
          <h4 className="text-sm font-semibold text-[#333333] dark:text-[#F2F2F2]">
            Dil üzrə Bölgü (Baxışlar və Müraciətlər)
          </h4>
          {loading && !data ? (
            <Skeleton className="h-56 w-full" />
          ) : (data?.language_breakdown || []).length === 0 ? (
            <p className="text-xs text-[#737373] py-8 text-center">Məlumat yoxdur.</p>
          ) : (
            <div className="space-y-4">
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data?.language_breakdown || []} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E6E6E6" opacity={0.6} />
                    <XAxis dataKey="lang" tick={{ fontSize: 11, fill: '#737373' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#737373' }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="views" name="Baxış" fill="#1E1E1E" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="leads" name="Müraciət" fill="#9EB316" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                {(data?.language_breakdown || []).map((l) => (
                  <div
                    key={l.lang}
                    className="p-2.5 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] flex items-center justify-between"
                  >
                    <span className="font-bold">{l.lang}</span>
                    <span className="text-[#666666] dark:text-[#B5B5B5]">
                      {formatAzNumber(l.views)} · <strong>{l.leads}</strong> mür.
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>

        {/* 2. Device Breakdown */}
        <Card className="p-6 space-y-4">
          <h4 className="text-sm font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
            <MonitorSmartphone className="h-4 w-4 text-[#333333] dark:text-[#DDF32C]" />
            Cihaz üzrə Bölgü
          </h4>
          {loading && !data ? (
            <Skeleton className="h-56 w-full" />
          ) : deviceData.length === 0 ? (
            <p className="text-xs text-[#737373] py-8 text-center">Məlumat yoxdur.</p>
          ) : (
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <div className="h-52 w-52 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={deviceData}
                      dataKey="views"
                      nameKey="label"
                      innerRadius={48}
                      outerRadius={78}
                      paddingAngle={3}
                    >
                      {deviceData.map((_, i) => (
                        <Cell key={i} fill={DEVICE_COLORS[i % DEVICE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex-1 w-full space-y-2.5">
                {deviceData.map((d, i) => (
                  <div
                    key={d.device_type}
                    className="flex items-center justify-between p-2.5 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="h-3 w-3 rounded-xs"
                        style={{ backgroundColor: DEVICE_COLORS[i % DEVICE_COLORS.length] }}
                      />
                      <span className="font-semibold text-[#333333] dark:text-[#F2F2F2]">
                        {d.label}
                      </span>
                    </div>
                    <span className="text-[#666666] dark:text-[#B5B5B5]">
                      <strong className="text-[#333333] dark:text-[#F2F2F2]">
                        {formatAzNumber(d.views)}
                      </strong>{' '}
                      ({formatAzDecimal(d.pct, 1)}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>

        {/* 3. Top Sections */}
        <Card className="p-6 space-y-4">
          <h4 className="text-sm font-semibold text-[#333333] dark:text-[#F2F2F2]">
            Ən Çox Oxunan Bölmələr
          </h4>
          {loading && !data ? (
            <Skeleton className="h-56 w-full" />
          ) : sectionData.length === 0 ? (
            <p className="text-xs text-[#737373] py-8 text-center">Bölmə statistikası yoxdur.</p>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={sectionData}
                  layout="vertical"
                  margin={{ top: 4, right: 18, left: 20, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E6E6E6" opacity={0.6} />
                  <XAxis type="number" tick={{ fontSize: 11, fill: '#737373' }} />
                  <YAxis
                    type="category"
                    dataKey="label"
                    width={120}
                    tick={{ fontSize: 11, fill: '#737373' }}
                  />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="views" name="Baxış" fill="#1E1E1E" radius={[0, 6, 6, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        {/* 4. Traffic Sources (Referrers + UTM Sources) */}
        <Card className="p-6 space-y-4">
          <h4 className="text-sm font-semibold text-[#333333] dark:text-[#F2F2F2]">
            Trafik Mənbələri (Referrer & UTM)
          </h4>
          {loading && !data ? (
            <Skeleton className="h-56 w-full" />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="space-y-2">
                <p className="font-semibold text-[#666666] dark:text-[#B5B5B5] uppercase text-[11px]">
                  Top Referrer-lər
                </p>
                {(data?.top_referrers || []).length === 0 ? (
                  <p className="text-[#737373]">Məlumat yoxdur</p>
                ) : (
                  (data?.top_referrers || []).slice(0, 8).map((r) => (
                    <div
                      key={r.referrer}
                      className="flex items-center justify-between py-1.5 border-b border-[#E6E6E6] dark:border-[#333333]"
                    >
                      <span className="truncate pr-2 text-[#333333] dark:text-[#F2F2F2]">
                        {r.referrer}
                      </span>
                      <span className="font-semibold shrink-0">{formatAzNumber(r.views)}</span>
                    </div>
                  ))
                )}
              </div>

              <div className="space-y-2">
                <p className="font-semibold text-[#666666] dark:text-[#B5B5B5] uppercase text-[11px]">
                  UTM Mənbələri
                </p>
                {(data?.utm_sources || []).length === 0 ? (
                  <p className="text-[#737373]">UTM trafiki yoxdur</p>
                ) : (
                  (data?.utm_sources || []).slice(0, 8).map((u) => (
                    <div
                      key={u.utm_source}
                      className="flex items-center justify-between py-1.5 border-b border-[#E6E6E6] dark:border-[#333333]"
                    >
                      <span className="truncate pr-2 font-medium text-[#333333] dark:text-[#F2F2F2]">
                        {u.utm_source}
                      </span>
                      <span className="shrink-0 text-[#666666] dark:text-[#B5B5B5]">
                        {formatAzNumber(u.views)} · <strong>{u.leads}</strong> mür.
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Recent Leads Preview */}
      {data?.recent_leads && data.recent_leads.length > 0 && (
        <Card className="p-6 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-[#333333] dark:text-[#F2F2F2]">
              Son Müraciətlər ({data.recent_leads.length})
            </h4>
            {onOpenLeads && (
              <Button size="sm" variant="secondary" onClick={onOpenLeads}>
                Bütün müraciətlərə keç
                <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
              </Button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E6E6E6] dark:border-[#333333] text-[#737373] uppercase">
                  <th className="py-2 pr-3">Şirkət</th>
                  <th className="py-2 pr-3">Əlaqə</th>
                  <th className="py-2 pr-3 text-right">Reys/ay</th>
                  <th className="py-2 pr-3">Dil</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
                {data.recent_leads.slice(0, 6).map((l) => (
                  <tr key={l.id}>
                    <td className="py-2.5 pr-3 font-semibold text-[#333333] dark:text-[#F2F2F2]">
                      {l.company_name}
                    </td>
                    <td className="py-2.5 pr-3 text-[#666666] dark:text-[#B5B5B5]">
                      {l.email} · {l.phone}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-semibold">{l.monthly_trips}</td>
                    <td className="py-2.5 pr-3">{l.lang}</td>
                    <td className="py-2.5">
                      <Badge variant={LOGISTICS_LEAD_STATUS_META[l.status]?.badgeVariant || 'slate'}>
                        {LOGISTICS_LEAD_STATUS_META[l.status]?.shortLabel || l.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
};

interface KpiBoxProps {
  label: string;
  value: string;
  sub: string;
  icon: React.ComponentType<{ className?: string }>;
  loading?: boolean;
  dark?: boolean;
}

const KpiBox: React.FC<KpiBoxProps> = ({ label, value, sub, icon: Icon, loading, dark }) => (
  <div
    className={`p-5 rounded-[14px] border flex flex-col justify-between gap-2 ${
      dark
        ? 'bg-[#1E1E1E] text-white border-[#333333]'
        : 'bg-[#FCFCFC] dark:bg-[#262626] border-[#E6E6E6] dark:border-[#333333]'
    }`}
  >
    <div className="flex items-start justify-between gap-2">
      <p
        className={`text-xs font-semibold uppercase tracking-wider ${
          dark ? 'text-[#CCCCCC]' : 'text-[#666666] dark:text-[#B5B5B5]'
        }`}
      >
        {label}
      </p>
      <div
        className={`h-8 w-8 rounded-[8px] flex items-center justify-center shrink-0 ${
          dark
            ? 'bg-white/10 text-[#DDF32C]'
            : 'bg-[#F2F2F7] dark:bg-[#1E1E1E] text-[#1E1E1E] dark:text-[#DDF32C]'
        }`}
      >
        <Icon className="h-4 w-4" />
      </div>
    </div>
    {loading ? (
      <Skeleton className="h-8 w-28" />
    ) : (
      <p
        className={`text-3xl font-bold tracking-tight ${
          dark ? 'text-[#DDF32C]' : 'text-[#333333] dark:text-[#F2F2F2]'
        }`}
      >
        {value}
      </p>
    )}
    <p className={`text-xs ${dark ? 'text-[#B5B5B5]' : 'text-[#737373]'}`}>{sub}</p>
  </div>
);
