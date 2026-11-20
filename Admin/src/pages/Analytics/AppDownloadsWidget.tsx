import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { analyticsApi, AppDownloadQueryParams } from '../../api/analytics.api';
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
  DownloadCloud,
  Apple,
  Smartphone,
  Users,
  Car,
  Calendar,
  RefreshCw,
  TrendingUp,
  MapPin,
  AlertCircle,
  Filter,
} from 'lucide-react';

const PLATFORM_COLORS: Record<string, string> = {
  IOS: '#0EA5E9', // Sky blue
  ANDROID: '#10B981', // Green
  OTHER: '#94A3B8',
};

const APPTYPE_COLORS: Record<string, string> = {
  USER: '#6366F1', // Indigo
  DRIVER: '#F59E0B', // Amber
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

export const AppDownloadsWidget: React.FC = () => {
  const [periodPreset, setPeriodPreset] = useState<'7D' | '30D' | 'THIS_MONTH'>('30D');
  const [appTypeFilter, setAppTypeFilter] = useState<string>('');
  const [platformFilter, setPlatformFilter] = useState<string>('');

  const getQueryParams = (): AppDownloadQueryParams => {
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
      appType: appTypeFilter || undefined,
      platform: platformFilter || undefined,
    };
  };

  const {
    data: downloads,
    isLoading,
    isRefetching,
    error,
    refetch,
  } = useQuery({
    queryKey: ['app-downloads', periodPreset, appTypeFilter, platformFilter],
    queryFn: () => analyticsApi.getAppDownloads(getQueryParams()),
    refetchInterval: 30000,
    retry: 1,
  });

  const platformData = (downloads?.byPlatform || []).map((p) => ({
    name: p.label === 'IOS' ? 'iOS' : p.label === 'ANDROID' ? 'Android' : p.label,
    value: p.count,
    rawLabel: p.label,
  }));

  const appTypeData = (downloads?.byAppType || []).map((a) => ({
    name: a.label === 'USER' ? 'Sərnişin (User)' : a.label === 'DRIVER' ? 'Sürücü (Driver)' : a.label,
    value: a.count,
    rawLabel: a.label,
  }));

  const dailyTrendData = (downloads?.dailyTrend || []).map((d) => ({
    date: d.date,
    formattedDate: new Date(d.date).toLocaleDateString('az-AZ', { day: 'numeric', month: 'short' }),
    count: d.count,
  }));

  const iosCount = downloads?.byPlatform?.find((p) => p.label === 'IOS')?.count ?? 0;
  const androidCount = downloads?.byPlatform?.find((p) => p.label === 'ANDROID')?.count ?? 0;
  const userCount = downloads?.byAppType?.find((a) => a.label === 'USER')?.count ?? 0;
  const driverCount = downloads?.byAppType?.find((a) => a.label === 'DRIVER')?.count ?? 0;

  return (
    <div className="space-y-6">
      {/* Filters Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center space-x-2">
            <Filter className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Tətbiq:</span>
            <select
              value={appTypeFilter}
              onChange={(e) => setAppTypeFilter(e.target.value)}
              className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold focus:outline-none"
            >
              <option value="">Bütün Tətbiqlər</option>
              <option value="USER">Sərnişin (uyol)</option>
              <option value="DRIVER">Sürücü (uyol-driver)</option>
            </select>
          </div>

          <div className="flex items-center space-x-2">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Platforma:</span>
            <select
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value)}
              className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold focus:outline-none"
            >
              <option value="">Bütün Platformalar</option>
              <option value="IOS">iOS</option>
              <option value="ANDROID">Android</option>
            </select>
          </div>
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
            <p>Tətbiq yükləmələri analitikası gətirilərkən xəta baş verdi. Zəhmət olmasa internet bağlantınızı yoxlayın.</p>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Installs */}
        <Card className="p-5 flex items-center space-x-4">
          <div className="p-3.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border border-indigo-200/30">
            <DownloadCloud className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Ümumi Yükləmələr</p>
            {isLoading ? (
              <Skeleton className="h-8 w-20 mt-1" />
            ) : (
              <h3 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 mt-1">
                {(downloads?.totalInstalls ?? 0).toLocaleString()}
              </h3>
            )}
          </div>
        </Card>

        {/* iOS vs Android */}
        <Card className="p-5 flex items-center space-x-4">
          <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400 border border-sky-200/30">
            <Smartphone className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">iOS / Android</p>
            {isLoading ? (
              <Skeleton className="h-8 w-24 mt-1" />
            ) : (
              <h3 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 mt-1">
                {iosCount} <span className="text-xs font-normal text-slate-400">iOS</span> / {androidCount} <span className="text-xs font-normal text-slate-400">And</span>
              </h3>
            )}
          </div>
        </Card>

        {/* User App (Passenger) */}
        <Card className="p-5 flex items-center space-x-4">
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200/30">
            <Users className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Sərnişin Tətbiqi</p>
            {isLoading ? (
              <Skeleton className="h-8 w-20 mt-1" />
            ) : (
              <h3 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 mt-1">
                {userCount.toLocaleString()}
              </h3>
            )}
          </div>
        </Card>

        {/* Driver App */}
        <Card className="p-5 flex items-center space-x-4">
          <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border border-amber-200/30">
            <Car className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Sürücü Tətbiqi</p>
            {isLoading ? (
              <Skeleton className="h-8 w-20 mt-1" />
            ) : (
              <h3 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 mt-1">
                {driverCount.toLocaleString()}
              </h3>
            )}
          </div>
        </Card>
      </div>

      {/* Row 1: Daily Trend & Platform Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Daily Trend Line Chart */}
        <Card className="lg:col-span-2 space-y-4 p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <TrendingUp className="h-5 w-5 text-indigo-600" />
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Gündəlik Quraşdırma Dinamikası</h3>
            </div>
            <Badge variant="info">Real-vaxt</Badge>
          </div>

          {isLoading ? (
            <div className="h-64 flex items-center justify-center">
              <Skeleton className="h-56 w-full rounded-xl" />
            </div>
          ) : dailyTrendData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl text-xs">
              Göstərilən aralıqda yükləmə qeydə alınmayıb.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailyTrendData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="downloadGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6366F1" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#6366F1" stopOpacity={0.0} />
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
                    name="Quraşdırma sayı"
                    stroke="#6366F1"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#downloadGradient)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        {/* Platform Split Donut Chart */}
        <Card className="space-y-4 p-5 flex flex-col justify-between">
          <div className="flex items-center space-x-2">
            <Smartphone className="h-5 w-5 text-sky-600" />
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Platforma Bölgüsü</h3>
          </div>

          {isLoading ? (
            <div className="h-64 flex items-center justify-center">
              <Skeleton className="h-44 w-44 rounded-full" />
            </div>
          ) : platformData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl text-xs">
              Platforma məlumatı yoxdur.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={platformData}
                    cx="50%"
                    cy="45%"
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {platformData.map((entry, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={PLATFORM_COLORS[entry.rawLabel] || '#94A3B8'}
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

      {/* Row 2: App Type Split & Country Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* App Type Split */}
        <Card className="p-5 space-y-4 flex flex-col justify-between">
          <div className="flex items-center space-x-2">
            <Users className="h-5 w-5 text-indigo-600" />
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Tətbiq Növü Bölgüsü</h3>
          </div>

          {isLoading ? (
            <div className="h-60 flex items-center justify-center">
              <Skeleton className="h-40 w-40 rounded-full" />
            </div>
          ) : appTypeData.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl text-xs">
              Tətbiq növü məlumatı yoxdur.
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={appTypeData}
                    cx="50%"
                    cy="45%"
                    innerRadius={45}
                    outerRadius={75}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {appTypeData.map((entry, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={APPTYPE_COLORS[entry.rawLabel] || '#94A3B8'}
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

        {/* Country Breakdown Table */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <MapPin className="h-5 w-5 text-emerald-600" />
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Ölkələr Üzrə Yükləmə</h3>
            </div>
            <span className="text-xs text-slate-400 font-medium">Faiz</span>
          </div>

          {isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-10 w-full rounded-xl" />
              <Skeleton className="h-10 w-full rounded-xl" />
              <Skeleton className="h-10 w-full rounded-xl" />
            </div>
          ) : (downloads?.byCountry || []).length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-xs border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              Ölkə məlumatı tapılmadı.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {downloads?.byCountry.map((country, idx) => {
                const name = COUNTRY_NAMES[country.countryCode] || country.countryCode;
                const pct = country.percentage ?? Math.round((country.count / (downloads?.totalInstalls || 1)) * 100);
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
                          <div className="bg-indigo-500 h-1.5 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {country.count.toLocaleString()}
                      </span>
                      <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-semibold block">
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
export default AppDownloadsWidget;
