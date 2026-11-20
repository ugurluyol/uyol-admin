import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { analyticsApi, RouteSummaryItem } from '../../api/analytics.api';
import Card from '../../components/ui/Card';
import Skeleton from '../../components/ui/Skeleton';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import WebsiteTrafficWidget from './WebsiteTrafficWidget';
import AppDownloadsWidget from './AppDownloadsWidget';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  Tooltip, 
  ResponsiveContainer, 
  CartesianGrid 
} from 'recharts';
import { 
  Activity, 
  Compass, 
  Users, 
  BarChart3, 
  RefreshCw, 
  Search, 
  ArrowRight,
  TrendingUp,
  AlertCircle,
  Globe,
  DownloadCloud
} from 'lucide-react';

export const Analytics: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'traffic' | 'downloads' | 'searches'>('traffic');
  const [limit, setLimit] = useState<number>(10);
  
  // Queries
  const { 
    data: summary, 
    isLoading: isSummaryLoading, 
    isRefetching: isSummaryRefetching,
    error: summaryError,
    refetch: refetchSummary 
  } = useQuery({
    queryKey: ['search-summary'],
    queryFn: analyticsApi.getSearchSummary,
    enabled: activeTab === 'searches',
    refetchInterval: 15000,
    retry: false,
  });

  const { 
    data: popularRoutes = [], 
    isLoading: isPopularLoading,
    error: popularError,
    refetch: refetchPopular 
  } = useQuery({
    queryKey: ['popular-routes', limit],
    queryFn: () => analyticsApi.getPopularRoutes(limit),
    enabled: activeTab === 'searches',
    retry: false,
  });

  const { 
    data: liveFeed = [], 
    isLoading: isFeedLoading, 
    isRefetching: isFeedRefetching,
    error: feedError,
    refetch: refetchFeed 
  } = useQuery({
    queryKey: ['live-feed'],
    queryFn: analyticsApi.getLiveFeed,
    enabled: activeTab === 'searches',
    refetchInterval: 5000,
    retry: false,
  });

  const handleRefreshAll = () => {
    refetchSummary();
    refetchPopular();
    refetchFeed();
  };

  const routesList = Array.isArray(popularRoutes) ? popularRoutes : [];
  const chartData = routesList.map((route) => ({
    name: `${route.fromLocationName} → ${route.toLocationName}`,
    searches: route.searchCount,
  }));

  const feedList = Array.isArray(liveFeed) ? liveFeed : [];
  const isAnyRefetching = isSummaryRefetching || isFeedRefetching;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header Section */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 flex items-center">
            <BarChart3 className="h-6 w-6 mr-2.5 text-emerald-600 dark:text-emerald-400" />
            Sistem Analitikası
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Vebsayt ziyarətçi axını, mobil tətbiq quraşdırmaları və reys axtarış tələbləri.
          </p>
        </div>

        {activeTab === 'searches' && (
          <Button 
            variant="outline" 
            onClick={handleRefreshAll}
            className="flex items-center self-start sm:self-auto"
          >
            <RefreshCw className={`h-4 w-4 mr-1.5 ${isAnyRefetching ? 'animate-spin' : ''}`} />
            Yenilə
          </Button>
        )}
      </div>

      {/* Main Tabs Navigation */}
      <div className="flex border-b border-slate-200 dark:border-slate-800 gap-2 overflow-x-auto">
        <button
          onClick={() => setActiveTab('traffic')}
          className={`flex items-center gap-2 py-3 px-4 text-sm font-bold border-b-2 transition-all whitespace-nowrap ${
            activeTab === 'traffic'
              ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/20 rounded-t-xl'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <Globe className="h-4 w-4" />
          Vebsayt Trafiki (uyol.app)
        </button>

        <button
          onClick={() => setActiveTab('downloads')}
          className={`flex items-center gap-2 py-3 px-4 text-sm font-bold border-b-2 transition-all whitespace-nowrap ${
            activeTab === 'downloads'
              ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400 bg-indigo-50/50 dark:bg-indigo-950/20 rounded-t-xl'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <DownloadCloud className="h-4 w-4" />
          Tətbiq Yükləmələri (uyol & driver)
        </button>

        <button
          onClick={() => setActiveTab('searches')}
          className={`flex items-center gap-2 py-3 px-4 text-sm font-bold border-b-2 transition-all whitespace-nowrap ${
            activeTab === 'searches'
              ? 'border-brand-500 text-brand-600 dark:text-brand-400 bg-brand-50/50 dark:bg-brand-950/20 rounded-t-xl'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <Search className="h-4 w-4" />
          Axtarış Tələbi Analitikası
        </button>
      </div>

      {/* Tab 1: Website Traffic Widget */}
      {activeTab === 'traffic' && <WebsiteTrafficWidget />}

      {/* Tab 2: App Downloads Widget */}
      {activeTab === 'downloads' && <AppDownloadsWidget />}

      {/* Tab 3: Search Analytics */}
      {activeTab === 'searches' && (
        <div className="space-y-6">
          {/* Error alert box */}
          {(summaryError || popularError || feedError) && (
            <div className="p-4 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 rounded-xl flex items-start space-x-3">
              <AlertCircle className="h-5 w-5 text-amber-500 flex-shrink-0 mt-0.5" />
              <div className="text-xs text-amber-800 dark:text-amber-400 space-y-1">
                <p className="font-bold uppercase tracking-wider text-amber-600 dark:text-amber-500">Axtarış Məlumatları Tapılmadı</p>
                <p>Bazada hələ heç bir axtarış tarixçəsi yoxdur və ya serverdə analitika xətası (500) baş verdi. Analitika hesabatlarının və qrafiklərin düzgün formalaşması üçün mobil/sərnişin tətbiqindən ən azı bir neçə reys axtarışı (məs. Bakı ➔ Qəbələ) edilməlidir.</p>
              </div>
            </div>
          )}

          {/* Metrics Summary cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {/* Total Searches card */}
            <Card className="flex items-center space-x-4 p-5 hover:-translate-y-0.5 transition-transform duration-200">
              <div className="p-3.5 rounded-xl text-brand-600 bg-brand-50 dark:bg-brand-950/30 border border-brand-200/20">
                <Search className="h-6 w-6" />
              </div>
              <div className="flex-1 space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-450 dark:text-slate-450">
                  Ümumi Axtarış Sayı
                </p>
                {isSummaryLoading ? (
                  <Skeleton className="h-8 w-16" />
                ) : (
                  <h3 className="text-3xl font-extrabold text-slate-900 dark:text-slate-50">
                    {summary?.totalSearches || 0}
                  </h3>
                )}
              </div>
            </Card>

            {/* Unique Users card */}
            <Card className="flex items-center space-x-4 p-5 hover:-translate-y-0.5 transition-transform duration-200">
              <div className="p-3.5 rounded-xl text-sky-600 bg-sky-50 dark:bg-sky-950/30 border border-sky-205/20">
                <Users className="h-6 w-6" />
              </div>
              <div className="flex-1 space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-450 dark:text-slate-450">
                  Unikal Axtarış Edən İstifadəçilər
                </p>
                {isSummaryLoading ? (
                  <Skeleton className="h-8 w-16" />
                ) : (
                  <h3 className="text-3xl font-extrabold text-slate-900 dark:text-slate-50">
                    {summary?.uniqueSearchingUsers || 0}
                  </h3>
                )}
              </div>
            </Card>
          </div>

          {/* Analytics Chart & Popular Routes Split view */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Popular Routes Chart */}
            <div className="lg:col-span-2">
              <Card className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center">
                    <TrendingUp className="h-5 w-5 mr-1.5 text-brand-500" />
                    Ən Çox Axtarılan Marşrutlar (Say)
                  </h3>
                  <div className="flex items-center space-x-2">
                    <select
                      value={limit}
                      onChange={(e) => setLimit(Number(e.target.value))}
                      className="px-2.5 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs font-semibold focus:outline-none"
                    >
                      <option value={5}>Top 5</option>
                      <option value={10}>Top 10</option>
                      <option value={20}>Top 20</option>
                    </select>
                  </div>
                </div>

                {isPopularLoading ? (
                  <div className="h-[300px] flex flex-col justify-center space-y-4">
                    <Skeleton className="h-6 w-full" />
                    <Skeleton className="h-6 w-full" />
                    <Skeleton className="h-6 w-full" />
                  </div>
                ) : routesList.length === 0 ? (
                  <div className="h-[300px] flex items-center justify-center text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                    Təhlil ediləcək axtarış məlumatı yoxdur.
                  </div>
                ) : (
                  <div className="h-[300px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData} layout="vertical" margin={{ top: 10, right: 10, left: 10, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E2E8F0" />
                        <XAxis type="number" stroke="#94A3B8" fontSize={11} tickLine={false} axisLine={false} />
                        <YAxis dataKey="name" type="category" stroke="#94A3B8" fontSize={11} width={120} tickLine={false} axisLine={false} />
                        <Tooltip />
                        <Bar dataKey="searches" fill="#10B981" radius={[0, 4, 4, 0]} name="Axtarış sayı" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>
            </div>

            {/* Popular Routes List breakdown */}
            <div>
              <Card className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center">
                    <Compass className="h-5 w-5 mr-1.5 text-sky-500" />
                    Populyar Marşrutlar
                  </h3>
                  <Badge variant="slate">Faiz Payı</Badge>
                </div>

                {isPopularLoading ? (
                  <div className="space-y-3">
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                  </div>
                ) : routesList.length === 0 ? (
                  <div className="h-[300px] flex items-center justify-center text-slate-400 text-xs">
                    Məlumat tapılmadı.
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
                    {routesList.map((route, idx) => (
                      <div key={idx} className="p-2.5 bg-slate-50 dark:bg-slate-850 rounded-xl flex items-center justify-between text-xs">
                        <div className="flex items-center space-x-1.5 font-semibold text-slate-700 dark:text-slate-300">
                          <span>{route.fromLocationName}</span>
                          <ArrowRight className="h-3 w-3 text-slate-400" />
                          <span>{route.toLocationName}</span>
                        </div>
                        <div className="flex items-center space-x-2">
                          <span className="font-extrabold text-slate-900 dark:text-slate-100">
                            {route.searchCount}
                          </span>
                          {route.percentage !== undefined && (
                            <span className="text-[10px] text-slate-400">
                              ({route.percentage}%)
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </div>

          {/* Live Search Feed Table */}
          <Card className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center">
                  <Activity className="h-5 w-5 mr-2 text-rose-500 animate-pulse" />
                  Canlı Axtarış Növbəsi (Real-Time Feed)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  İstifadəçilər tərəfindən icra edilən sonuncu axtarışların canlı axını.
                </p>
              </div>
              <Badge variant="warning">Hər 5 san yenilənir</Badge>
            </div>

            {isFeedLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : feedList.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-sm border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                Hazırda heç bir axtarış axını mövcud deyil.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-850 text-slate-500 font-semibold border-b border-slate-100 dark:border-slate-800">
                    <tr>
                      <th className="p-3">İstifadəçi</th>
                      <th className="p-3">Çıxış Yeri</th>
                      <th className="p-3">Təyinat Yeri</th>
                      <th className="p-3">Axtarış Zamanı</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {feedList.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-850/50 transition-colors">
                        <td className="p-3 font-medium text-slate-900 dark:text-slate-100">
                          {item.userFullName || 'Qonaq / Anonim'}
                          {item.userEmail && (
                            <span className="block text-[10px] text-slate-400">{item.userEmail}</span>
                          )}
                        </td>
                        <td className="p-3 text-slate-600 dark:text-slate-400 font-medium">
                          {item.fromLocationName}
                        </td>
                        <td className="p-3 text-slate-600 dark:text-slate-400 font-medium">
                          {item.toLocationName}
                        </td>
                        <td className="p-3 text-slate-400">
                          {new Date(item.searchedAt).toLocaleTimeString('az-AZ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
};

export default Analytics;
