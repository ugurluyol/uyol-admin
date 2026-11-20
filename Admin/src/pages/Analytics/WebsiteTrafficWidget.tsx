import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { analyticsApi, TrafficQueryParams } from '../../api/analytics.api';
import Card from '../../components/ui/Card';
import Skeleton from '../../components/ui/Skeleton';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import {
  Globe,
  Users,
  Smartphone,
  Monitor,
  FileText,
  Calendar,
  RefreshCw,
  TrendingUp,
  MapPin,
  AlertCircle,
  Laptop,
} from 'lucide-react';

const DEVICE_COLORS: Record<string, string> = {
  MOBILE: '#10B981', // Brand Green
  DESKTOP: '#3B82F6', // Blue
  TABLET: '#8B5CF6', // Purple
  OTHER: '#94A3B8',
};

const COUNTRY_NAMES: Record<string, string> = {
  AZ: 'Azərbaycan',
  TR: 'Türkiyə',
  RU: 'Rusiya',
  GE: 'Gürcüstan',
  DE: 'Almaniya',
  US: 'ABŞ',
  GB: 'Böyük Britaniya',
};

export const WebsiteTrafficWidget: React.FC = () => {
  const [periodPreset, setPeriodPreset] = useState<'7D' | '30D' | 'THIS_MONTH'>('30D');
  const [siteFilter, setSiteFilter] = useState<string>('uyol.app');

  const getQueryParams = (): TrafficQueryParams => {
    const now = new Date();
    let start = new Date();
    if (periodPreset === '7D') {
      start.setDate(now.getDate() - 7);
    } else if (periodPreset === '30D') {
      start.setDate(now.getDate() - 30);
    } else if (periodPreset === 'THIS_MONTH') {
      start = new Date(now.getFullYear(), now.getMonth(), 1);
    }
    return {
      startDate: start.toISOString(),
      endDate: now.toISOString(),
      site: siteFilter || undefined,
    };
  };

  const {
    data: traffic,
    isLoading,
    isRefetching,
    error,
    refetch,
  } = useQuery({
    queryKey: ['website-traffic', periodPreset, siteFilter],
    queryFn: () => analyticsApi.getWebsiteTraffic(getQueryParams()),
    refetchInterval: 30000,
    retry: 1,
  });

  const deviceData = (traffic?.byDevice || []).map((d) => ({
    name: d.label === 'MOBILE' ? 'Mobil' : d.label === 'DESKTOP' ? 'Kompüter' : d.label,
    value: d.count,
    rawLabel: d.label,
  }));

  const dailyTrendData = (traffic?.dailyTrend || []).map((d) => ({
    date: d.date,
    formattedDate: new Date(d.date).toLocaleDateString('az-AZ', { day: 'numeric', month: 'short' }),
    count: d.count,
  }));

  return (
    <div className="space-y-6">
      {/* Filters Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs">
        <div className="flex items-center space-x-2">
          <Globe className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
          <span className="text-sm font-bold text-slate-900 dark:text-slate-100">Sayt:</span>
          <select
            value={siteFilter}
            onChange={(e) => setSiteFilter(e.target.value)}
            className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold focus:outline-none"
          >
            <option value="uyol.app">uyol.app</option>
            <option value="">Bütün saytlar</option>
          </select>
        </div>

        <div className="flex items-center space-x-2">
          <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-xs font-semibold">
            <button
              onClick={() => setPeriodPreset('7D')}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                periodPreset === '7D'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Son 7 gün
            </button>
            <button
              onClick={() => setPeriodPreset('30D')}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                periodPreset === '30D'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Son 30 gün
            </button>
            <button
              onClick={() => setPeriodPreset('THIS_MONTH')}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                periodPreset === 'THIS_MONTH'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Bu ay
            </button>
          </div>

          <Button variant="outline" size="sm" onClick={() => refetch()}>
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${isRefetching ? 'animate-spin' : ''}`} />
            Yenilə
          </Button>
        </div>
      </div>

      {/* Error state */}
      {error && (
        <div className="p-4 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 rounded-xl flex items-start space-x-3">
          <AlertCircle className="h-5 w-5 text-amber-500 flex-shrink-0 mt-0.5" />
          <div className="text-xs text-amber-800 dark:text-amber-400">
            <p className="font-bold">Məlumat yüklənmədi</p>
            <p>Vebsayt ziyarət analitikası gətirilərkən xəta baş verdi. Zəhmət olmasa internet bağlantınızı yoxlayın.</p>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Visits */}
        <Card className="p-5 flex items-center space-x-4">
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200/30">
            <Globe className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Ümumi Ziyarət</p>
            {isLoading ? (
              <Skeleton className="h-8 w-20 mt-1" />
            ) : (
              <h3 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 mt-1">
                {(traffic?.totalVisits ?? 0).toLocaleString()}
              </h3>
            )}
          </div>
        </Card>

        {/* Unique Visitors */}
        <Card className="p-5 flex items-center space-x-4">
          <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border border-blue-200/30">
            <Users className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Unikal Ziyarətçi</p>
            {isLoading ? (
              <Skeleton className="h-8 w-20 mt-1" />
            ) : (
              <h3 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 mt-1">
                {(traffic?.uniqueVisitors ?? 0).toLocaleString()}
              </h3>
            )}
          </div>
        </Card>

        {/* Mobile Visitors */}
        <Card className="p-5 flex items-center space-x-4">
          <div className="p-3.5 rounded-xl bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400 border border-purple-200/30">
            <Smartphone className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Mobil Cihazlar</p>
            {isLoading ? (
              <Skeleton className="h-8 w-20 mt-1" />
            ) : (
              <h3 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 mt-1">
                {(traffic?.byDevice?.find((d) => d.label === 'MOBILE')?.count ?? 0).toLocaleString()}
              </h3>
            )}
          </div>
        </Card>

        {/* Desktop Visitors */}
        <Card className="p-5 flex items-center space-x-4">
          <div className="p-3.5 rounded-xl bg-cyan-50 dark:bg-cyan-950/40 text-cyan-600 dark:text-cyan-400 border border-cyan-200/30">
            <Laptop className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Masaüstü (Desktop)</p>
            {isLoading ? (
              <Skeleton className="h-8 w-20 mt-1" />
            ) : (
              <h3 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 mt-1">
                {(traffic?.byDevice?.find((d) => d.label === 'DESKTOP')?.count ?? 0).toLocaleString()}
              </h3>
            )}
          </div>
        </Card>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Daily Trend Line/Area Chart */}
        <Card className="lg:col-span-2 space-y-4 p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <TrendingUp className="h-5 w-5 text-emerald-600" />
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Gündəlik Ziyarət Trendi</h3>
            </div>
            <Badge variant="success">Canlı Məlumat</Badge>
          </div>

          {isLoading ? (
            <div className="h-64 flex items-center justify-center">
              <Skeleton className="h-56 w-full rounded-xl" />
            </div>
          ) : dailyTrendData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl text-xs">
              Göstərilən aralıqda ziyarət trendi yoxdur.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailyTrendData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="trafficGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis dataKey="formattedDate" stroke="#94A3B8" fontSize={11} tickLine={false} />
                  <YAxis stroke="#94A3B8" fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#1E293B', borderRadius: '8px', border: 'none', color: '#fff', fontSize: '12px' }}
                    labelStyle={{ color: '#94A3B8', fontWeight: 'bold' }}
                  />
                  <Area
                    type="monotone"
                    dataKey="count"
                    name="Ziyarət sayı"
                    stroke="#10B981"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#trafficGradient)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        {/* Device Breakdown Donut Chart */}
        <Card className="space-y-4 p-5 flex flex-col justify-between">
          <div className="flex items-center space-x-2">
            <Smartphone className="h-5 w-5 text-emerald-600" />
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Cihaz Bölgüsü</h3>
          </div>

          {isLoading ? (
            <div className="h-64 flex items-center justify-center">
              <Skeleton className="h-44 w-44 rounded-full" />
            </div>
          ) : deviceData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl text-xs">
              Cihaz məlumatı yoxdur.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={deviceData}
                    cx="50%"
                    cy="45%"
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {deviceData.map((entry, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={DEVICE_COLORS[entry.rawLabel] || '#94A3B8'}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{ backgroundColor: '#1E293B', borderRadius: '8px', border: 'none', color: '#fff', fontSize: '12px' }}
                  />
                  <Legend
                    verticalAlign="bottom"
                    iconType="circle"
                    formatter={(value) => <span className="text-xs text-slate-600 dark:text-slate-300 font-medium">{value}</span>}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      {/* Row 2: Top Pages & Country Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Pages Table */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <FileText className="h-5 w-5 text-blue-600" />
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Ən Çox Baxılan Səhifələr</h3>
            </div>
            <span className="text-xs text-slate-400 font-medium">Baxış sayı</span>
          </div>

          {isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-10 w-full rounded-xl" />
              <Skeleton className="h-10 w-full rounded-xl" />
              <Skeleton className="h-10 w-full rounded-xl" />
            </div>
          ) : (traffic?.topPages || []).length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-xs border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              Səhifə baxış məlumatı tapılmadı.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {traffic?.topPages.map((page, idx) => {
                const total = traffic.totalVisits || 1;
                const pct = Math.round((page.count / total) * 100);
                return (
                  <div key={idx} className="py-3 flex items-center justify-between">
                    <div className="flex items-center space-x-3 flex-1 pr-4">
                      <span className="w-5 text-xs font-bold text-slate-400">{idx + 1}.</span>
                      <div className="flex-1">
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 font-mono">
                          {page.label}
                        </span>
                        <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full mt-1.5 overflow-hidden">
                          <div className="bg-blue-500 h-1.5 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {page.count.toLocaleString()}
                      </span>
                      <span className="text-[10px] text-slate-400 block">{pct}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* Country Breakdown Table */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <MapPin className="h-5 w-5 text-emerald-600" />
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Ölkələr Üzrə Bölgü</h3>
            </div>
            <span className="text-xs text-slate-400 font-medium">Faiz</span>
          </div>

          {isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-10 w-full rounded-xl" />
              <Skeleton className="h-10 w-full rounded-xl" />
              <Skeleton className="h-10 w-full rounded-xl" />
            </div>
          ) : (traffic?.byCountry || []).length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-xs border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              Ölkə məlumatı tapılmadı.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {traffic?.byCountry.map((country, idx) => {
                const name = COUNTRY_NAMES[country.countryCode] || country.countryCode;
                const pct = country.percentage ?? Math.round((country.count / (traffic?.totalVisits || 1)) * 100);
                return (
                  <div key={idx} className="py-3 flex items-center justify-between">
                    <div className="flex items-center space-x-3 flex-1 pr-4">
                      <span className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 rounded-md text-[11px] font-bold text-slate-700 dark:text-slate-300">
                        {country.countryCode}
                      </span>
                      <div className="flex-1">
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          {name}
                        </span>
                        <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full mt-1.5 overflow-hidden">
                          <div className="bg-emerald-500 h-1.5 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {country.count.toLocaleString()}
                      </span>
                      <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold block">
                        {pct}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};
export default WebsiteTrafficWidget;

