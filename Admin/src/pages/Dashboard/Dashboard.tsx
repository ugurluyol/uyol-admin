import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { dashboardApi, DashboardPeriod } from '../../api/dashboard.api';
import { rulesApi } from '../../api/rules.api';
import { comfortAdvantagesApi } from '../../api/comfort-advantages.api';
import { promocodesApi } from '../../api/promocodes.api';
import { carsApi } from '../../api/cars.api';
import Card from '../../components/ui/Card';
import Skeleton from '../../components/ui/Skeleton';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import { 
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  PieChart, Pie, Cell, Legend, LineChart, Line, AreaChart, Area
} from 'recharts';
import { 
  ShieldAlert, Tags, Ticket, Car, Users, TrendingUp, Calendar, RefreshCw, 
  Package, UserCheck, Star, Sparkles, Navigation, ArrowRight, Award, MessageSquareHeart,
  LayoutDashboard
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export const Dashboard: React.FC = () => {
  const { user } = useAuth();
  const isEmployee = user?.roles?.includes('EMPLOYEE');

  // Filters State
  const [period, setPeriod] = useState<DashboardPeriod>('THIS_MONTH');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'overview' | 'packages' | 'drivers' | 'users' | 'reviews'>('overview');

  // Format date parameters for backend
  const params = {
    period,
    startDate: period === 'CUSTOM' && startDate ? new Date(startDate).toISOString() : undefined,
    endDate: period === 'CUSTOM' && endDate ? new Date(endDate).toISOString() : undefined,
  };

  // Queries for Dashboard Analytics (triggered based on active tab)
  const { data: overviewData, isLoading: isLoadingOverview, isRefetching: isRefetchingOverview, refetch: refetchOverview } = useQuery({
    queryKey: ['dashboard-overview', params],
    queryFn: () => dashboardApi.getOverview(params),
    enabled: activeTab === 'overview',
    retry: 1,
  });

  const { data: packagesData, isLoading: isLoadingPackages, isRefetching: isRefetchingPackages, refetch: refetchPackages } = useQuery({
    queryKey: ['dashboard-packages', params],
    queryFn: () => dashboardApi.getPackages(params),
    enabled: activeTab === 'packages',
    retry: 1,
  });

  const { data: driversData, isLoading: isLoadingDrivers, isRefetching: isRefetchingDrivers, refetch: refetchDrivers } = useQuery({
    queryKey: ['dashboard-drivers', params],
    queryFn: () => dashboardApi.getDrivers(params),
    enabled: activeTab === 'drivers',
    retry: 1,
  });

  const { data: usersData, isLoading: isLoadingUsers, isRefetching: isRefetchingUsers, refetch: refetchUsers } = useQuery({
    queryKey: ['dashboard-users', params],
    queryFn: () => dashboardApi.getUsers(params),
    enabled: activeTab === 'users',
    retry: 1,
  });

  const { data: reviewsData, isLoading: isLoadingReviews, isRefetching: isRefetchingReviews, refetch: refetchReviews } = useQuery({
    queryKey: ['dashboard-reviews', params],
    queryFn: () => dashboardApi.getReviews(params),
    enabled: activeTab === 'reviews',
    retry: 1,
  });

  // Catalog/Metadata queries (retained from original dashboard)
  const { data: rules = [], isLoading: isLoadingRules } = useQuery({
    queryKey: ['rules'],
    queryFn: rulesApi.getRules,
    enabled: activeTab === 'overview',
    retry: 1,
  });

  const { data: advantages = [], isLoading: isLoadingAdvantages } = useQuery({
    queryKey: ['comfort-advantages'],
    queryFn: comfortAdvantagesApi.getComfortAdvantages,
    enabled: activeTab === 'overview',
    retry: 1,
  });

  const { data: promocodes = [], isLoading: isLoadingPromos } = useQuery({
    queryKey: ['promocodes'],
    queryFn: promocodesApi.getPromocodes,
    enabled: activeTab === 'overview',
    retry: 1,
  });

  const { data: carsData, isLoading: isLoadingCars } = useQuery({
    queryKey: ['cars-summary'],
    queryFn: () => carsApi.getCars({ page: 0, size: 1 }),
    enabled: activeTab === 'overview',
    retry: 1,
  });

  // Handle manual refresh
  const handleRefresh = () => {
    if (activeTab === 'overview') {
      refetchOverview();
    } else if (activeTab === 'packages') {
      refetchPackages();
    } else if (activeTab === 'drivers') {
      refetchDrivers();
    } else if (activeTab === 'users') {
      refetchUsers();
    } else if (activeTab === 'reviews') {
      refetchReviews();
    }
  };

  const isAnyLoading = isLoadingOverview || isLoadingPackages || isLoadingDrivers || isLoadingUsers || isLoadingReviews;
  const isAnyRefetching = isRefetchingOverview || isRefetchingPackages || isRefetchingDrivers || isRefetchingUsers || isRefetchingReviews;

  // Premium colors
  const STATUS_COLORS = ['#10B981', '#3B82F6', '#F59E0B', '#6B7280', '#EF4444'];
  const ROLE_COLORS = ['#0EA5E9', '#10B981', '#F59E0B'];

  // Render status helper for Azerbaijani translations
  const translateStatus = (status: string) => {
    switch (status) {
      case 'COMPLETED': return 'Tamamlandı';
      case 'ACCEPTED_BY_DRIVER': return 'Sürücü tərəfindən qəbul edilib';
      case 'PENDING_CONFIRMATION': return 'Təsdiq gözləyir';
      case 'DRAFT': return 'Qaralama';
      case 'CANCELLED': return 'Ləğv edilib';
      default: return status;
    }
  };

  const translateSize = (size: string) => {
    switch (size) {
      case 'SMALL': return 'Kiçik';
      case 'MEDIUM': return 'Orta';
      case 'LARGE': return 'Böyük';
      default: return size;
    }
  };

  const translateRole = (role: string) => {
    switch (role) {
      case 'PASSENGER':
      case 'Sərnişin':
        return 'Sərnişin';
      case 'DRIVER':
      case 'Sürücü':
        return 'Sürücü';
      case 'ADMIN':
      case 'Admin':
        return 'Admin';
      default:
        return role || 'Digər';
    }
  };

  const safePercentage = (val: number | undefined | null, max: number | undefined | null) => {
    const numericVal = val ?? 0;
    const numericMax = max ?? 1;
    if (numericMax <= 0) return 0;
    return Math.min(100, Math.round((numericVal / numericMax) * 100));
  };

  return (
    <div className="space-y-6 animate-fade-in pb-10">
      {/* Header Section */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-5">
        <div>
          <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 flex items-center">
            <Sparkles className="h-6 w-6 mr-2.5 text-brand-600 dark:text-brand-400" />
            Dashboard & Analitika
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            UYOL layihəsinin fəaliyyət axını, bağlama və sürücü analitikasının real vaxt göstəriciləri.
          </p>
        </div>

        {/* Global Filters Panel */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center space-x-2 bg-slate-50 dark:bg-slate-950 p-1.5 rounded-xl border border-slate-150/50 dark:border-slate-850">
            <Calendar className="h-4 w-4 ml-2 text-slate-450" />
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value as DashboardPeriod)}
              className="bg-transparent border-none text-xs font-semibold focus:ring-0 text-slate-700 dark:text-slate-350 cursor-pointer pr-8"
            >
              <option value="TODAY">Bugün</option>
              <option value="THIS_WEEK">Bu Həftə</option>
              <option value="THIS_MONTH">Bu Ay</option>
              <option value="THIS_YEAR">Bu İl</option>
              <option value="ALL_TIME">Bütün Dövr</option>
              <option value="CUSTOM">Xüsusi</option>
            </select>
          </div>

          {/* Custom Date Pickers */}
          {period === 'CUSTOM' && (
            <div className="flex items-center space-x-2 animate-fade-in">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl focus:outline-none"
              />
              <span className="text-slate-400 text-xs">➔</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl focus:outline-none"
              />
            </div>
          )}

          <Button 
            variant="outline" 
            size="sm"
            onClick={handleRefresh}
            className="flex items-center"
            isLoading={isAnyLoading || isAnyRefetching}
          >
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${isAnyRefetching ? 'animate-spin' : ''}`} />
            Yenilə
          </Button>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="flex overflow-x-auto space-x-1.5 p-1 bg-slate-100 dark:bg-slate-950 rounded-xl border border-slate-150/40 dark:border-slate-850/60 max-w-fit">
        {[
          { id: 'overview', label: 'Ümumi Xülasə', icon: LayoutDashboard },
          { id: 'packages', label: 'Bağlama Axını', icon: Package },
          { id: 'drivers', label: 'Sürücü Fəallığı', icon: Car },
          { id: 'users', label: 'İstifadəçi Artımı', icon: Users },
          { id: 'reviews', label: 'Reytinq & Rəylər', icon: Star },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex items-center px-4 py-2 text-xs font-bold rounded-lg transition-all duration-200 whitespace-nowrap ${
                isActive
                  ? 'bg-white dark:bg-slate-900 text-brand-650 dark:text-brand-400 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="h-4 w-4 mr-2" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ========================================================================================= */}
      {/* 👑 TAB 1: MASTER OVERVIEW                                                                  */}
      {/* ========================================================================================= */}
      {activeTab === 'overview' && (
        <div className="space-y-6 animate-fade-in">
          {/* Main 4 Analytics Blocks */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
            {/* Packages Summary */}
            <Card className="hover:-translate-y-0.5 transition-transform duration-200 p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Bağlamalar</p>
                  {isLoadingOverview ? (
                    <Skeleton className="h-8 w-16 mt-1" />
                  ) : (
                    <h3 className="text-2xl font-extrabold text-slate-950 dark:text-white mt-1">
                      {overviewData?.packages?.totalPackages || 0}
                    </h3>
                  )}
                </div>
                <div className="p-3 bg-brand-50 dark:bg-brand-950/20 text-brand-600 dark:text-brand-400 rounded-xl">
                  <Package className="h-5 w-5" />
                </div>
              </div>
              <div className="border-t border-slate-100 dark:border-slate-850 mt-4 pt-3 flex items-center justify-between text-xs text-slate-400">
                <span>Çatdırılma Uğuru</span>
                {isLoadingOverview ? (
                  <Skeleton className="h-4 w-10" />
                ) : (
                  <Badge variant="success">{overviewData?.packages?.deliverySuccessRatePercentage || 0}%</Badge>
                )}
              </div>
            </Card>

            {/* Drivers Summary */}
            <Card className="hover:-translate-y-0.5 transition-transform duration-200 p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-450">Sürücülər</p>
                  {isLoadingOverview ? (
                    <Skeleton className="h-8 w-16 mt-1" />
                  ) : (
                    <h3 className="text-2xl font-extrabold text-slate-950 dark:text-white mt-1">
                      {overviewData?.drivers?.totalDrivers || 0}
                    </h3>
                  )}
                </div>
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 rounded-xl">
                  <Car className="h-5 w-5" />
                </div>
              </div>
              <div className="border-t border-slate-100 dark:border-slate-850 mt-4 pt-3 flex items-center justify-between text-xs text-slate-400">
                <span>Aktiv Sürücülər</span>
                {isLoadingOverview ? (
                  <Skeleton className="h-4 w-10" />
                ) : (
                  <span className="font-bold text-emerald-600">{overviewData?.drivers?.activeDrivers || 0}</span>
                )}
              </div>
            </Card>

            {/* Users Summary */}
            <Card className="hover:-translate-y-0.5 transition-transform duration-200 p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-450">İstifadəçilər</p>
                  {isLoadingOverview ? (
                    <Skeleton className="h-8 w-16 mt-1" />
                  ) : (
                    <h3 className="text-2xl font-extrabold text-slate-950 dark:text-white mt-1">
                      {overviewData?.users?.totalUsers || 0}
                    </h3>
                  )}
                </div>
                <div className="p-3 bg-sky-50 dark:bg-sky-950/20 text-sky-650 dark:text-sky-400 rounded-xl">
                  <Users className="h-5 w-5" />
                </div>
              </div>
              <div className="border-t border-slate-100 dark:border-slate-850 mt-4 pt-3 flex items-center justify-between text-xs text-slate-400">
                <span>Sərnişin/Sürücü</span>
                {isLoadingOverview ? (
                  <Skeleton className="h-4 w-10" />
                ) : (
                  <span className="font-bold text-sky-600">1 : {overviewData?.users?.passengerToDriverRatio?.toFixed(1) || '0'}</span>
                )}
              </div>
            </Card>

            {/* Reviews Summary */}
            <Card className="hover:-translate-y-0.5 transition-transform duration-200 p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-450">Reytinq & Rəylər</p>
                  {isLoadingOverview ? (
                    <Skeleton className="h-8 w-16 mt-1" />
                  ) : (
                    <h3 className="text-2xl font-extrabold text-slate-950 dark:text-white mt-1 flex items-center">
                      {overviewData?.reviews?.averageRating?.toFixed(2) || '0.0'}
                      <Star className="h-5 w-5 text-amber-500 fill-amber-500 ml-1.5" />
                    </h3>
                  )}
                </div>
                <div className="p-3 bg-amber-50 dark:bg-amber-950/20 text-amber-600 dark:text-amber-400 rounded-xl">
                  <Star className="h-5 w-5" />
                </div>
              </div>
              <div className="border-t border-slate-100 dark:border-slate-850 mt-4 pt-3 flex items-center justify-between text-xs text-slate-400">
                <span>Müsbət Rəy Payı</span>
                {isLoadingOverview ? (
                  <Skeleton className="h-4 w-10" />
                ) : (
                  <Badge variant="info">{overviewData?.reviews?.positiveReviewPercentage || 0}%</Badge>
                )}
              </div>
            </Card>
          </div>

          {/* Catalog stats (legacy) */}
          <div>
            <h4 className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-4">
              Kataloq və Sistem Göstəriciləri
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              <Card className="flex items-center space-x-4 p-5">
                <div className="p-3 rounded-xl text-rose-500 bg-rose-50 dark:bg-rose-950/20 border border-rose-200/20">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Aktiv Qaydalar</p>
                  {isLoadingRules ? <Skeleton className="h-6 w-10 mt-1" /> : <h4 className="text-xl font-extrabold">{rules.length}</h4>}
                </div>
              </Card>

              <Card className="flex items-center space-x-4 p-5">
                <div className="p-3 rounded-xl text-indigo-500 bg-indigo-50 dark:bg-indigo-950/20 border border-indigo-200/20">
                  <Tags className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Səfər Üstünlükləri</p>
                  {isLoadingAdvantages ? <Skeleton className="h-6 w-10 mt-1" /> : <h4 className="text-xl font-extrabold">{advantages.length}</h4>}
                </div>
              </Card>

              <Card className="flex items-center space-x-4 p-5">
                <div className="p-3 rounded-xl text-amber-500 bg-amber-50 dark:bg-amber-950/20 border border-amber-200/20">
                  <Ticket className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Promokodlar</p>
                  {isLoadingPromos ? <Skeleton className="h-6 w-10 mt-1" /> : <h4 className="text-xl font-extrabold">{promocodes.length}</h4>}
                </div>
              </Card>

              <Card className="flex items-center space-x-4 p-5">
                <div className="p-3 rounded-xl text-emerald-500 bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200/20">
                  <Car className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Kataloqdakı Avtomobillər</p>
                  {isLoadingCars ? <Skeleton className="h-6 w-10 mt-1" /> : <h4 className="text-xl font-extrabold">{carsData?.totalElements || 0}</h4>}
                </div>
              </Card>
            </div>
          </div>

          {/* Quick Actions (legacy) */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Promocodes Endirim Chart */}
            <div className="lg:col-span-2">
              <Card className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center">
                    <TrendingUp className="h-4.5 w-4.5 mr-1.5 text-brand-500" />
                    Aktiv Promokod Endirimləri (%)
                  </h3>
                  <Badge variant="info">{promocodes.filter((p) => p.active).length} Aktiv</Badge>
                </div>
                {promocodes.length === 0 ? (
                  <div className="h-[220px] flex items-center justify-center text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl text-xs">
                    Dəyərləndiriləcək promokod tapılmadı
                  </div>
                ) : (
                  <div className="h-[220px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={promocodes.map(promo => ({ name: promo.name, discount: promo.discountPercentage }))} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                        <XAxis dataKey="name" stroke="#94A3B8" fontSize={10} tickLine={false} axisLine={false} />
                        <YAxis stroke="#94A3B8" fontSize={10} tickLine={false} axisLine={false} unit="%" />
                        <Tooltip contentStyle={{ background: '#0F172A', border: 'none', borderRadius: '8px', color: '#F8FAFC', fontSize: '11px' }} />
                        <Bar dataKey="discount" fill="#7C3AED" radius={[4, 4, 0, 0]} barSize={35} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>
            </div>

            {/* Quick Actions Panel */}
            <div className="lg:col-span-1">
              <Card className="h-full space-y-4">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 border-b border-slate-100 dark:border-slate-850 pb-2">
                  Sürətli Keçidlər
                </h3>
                <div className="space-y-2.5">
                  {!isEmployee && (
                    <>
                      <a
                        href="/promocodes"
                        className="flex items-center justify-between p-2.5 bg-slate-50 hover:bg-slate-100 dark:bg-slate-850 dark:hover:bg-slate-750 rounded-xl transition-colors border border-slate-150/40 dark:border-slate-800 text-slate-700 dark:text-white group text-xs"
                      >
                        <div className="flex items-center">
                          <Ticket className="h-4.5 w-4.5 mr-2.5 text-amber-500" />
                          <span className="font-semibold">Promokod Yarat</span>
                        </div>
                        <span className="text-[10px] text-slate-400 group-hover:text-brand-500 font-semibold">Keçid &rarr;</span>
                      </a>
                      <a
                        href="/cars"
                        className="flex items-center justify-between p-2.5 bg-slate-50 hover:bg-slate-100 dark:bg-slate-850 dark:hover:bg-slate-750 rounded-xl transition-colors border border-slate-150/40 dark:border-slate-800 text-slate-700 dark:text-white group text-xs"
                      >
                        <div className="flex items-center">
                          <Car className="h-4.5 w-4.5 mr-2.5 text-emerald-500" />
                          <span className="font-semibold">Avtomobil Əlavə et</span>
                        </div>
                        <span className="text-[10px] text-slate-400 group-hover:text-brand-500 font-semibold">Keçid &rarr;</span>
                      </a>
                    </>
                  )}
                  <a
                    href="/rules"
                    className="flex items-center justify-between p-2.5 bg-slate-50 hover:bg-slate-100 dark:bg-slate-850 dark:hover:bg-slate-750 rounded-xl transition-colors border border-slate-150/40 dark:border-slate-800 text-slate-700 dark:text-white group text-xs"
                  >
                    <div className="flex items-center">
                      <ShieldAlert className="h-4.5 w-4.5 mr-2.5 text-rose-500" />
                      <span className="font-semibold">Qaydalara Bax</span>
                    </div>
                    <span className="text-[10px] text-slate-400 group-hover:text-brand-500 font-semibold">Keçid &rarr;</span>
                  </a>
                </div>
              </Card>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================================= */}
      {/* 📦 TAB 2: PACKAGE FLOW                                                                     */}
      {/* ========================================================================================= */}
      {activeTab === 'packages' && (
        <div className="space-y-6 animate-fade-in">
          {/* Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            {[
              { label: 'Ümumi Bağlama', value: packagesData?.totalPackages, icon: Package, color: 'text-brand-500' },
              { label: 'Çatdırıldı', value: packagesData?.deliveredPackages, icon: UserCheck, color: 'text-emerald-500' },
              { label: 'Yolda', value: packagesData?.inTransitPackages, icon: Car, color: 'text-blue-500' },
              { label: 'Gözləyən', value: packagesData?.pendingPackages, icon: RefreshCw, color: 'text-amber-500' },
              { label: 'Ləğv edilib', value: packagesData?.cancelledPackages, icon: ShieldAlert, color: 'text-red-500' },
              { label: 'Müvəffəqiyyət %', value: packagesData?.deliverySuccessRatePercentage ? `${packagesData.deliverySuccessRatePercentage}%` : '0%', icon: TrendingUp, color: 'text-indigo-500' },
            ].map((stat, idx) => (
              <Card key={idx} className="p-4 space-y-2 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 truncate">{stat.label}</span>
                  <stat.icon className={`h-4.5 w-4.5 ${stat.color}`} />
                </div>
                {isLoadingPackages ? (
                  <Skeleton className="h-6 w-12" />
                ) : (
                  <h4 className="text-lg font-black text-slate-900 dark:text-slate-50">{stat.value ?? 0}</h4>
                )}
              </Card>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Status Distribution (Pie Chart) */}
            <Card className="p-5 space-y-4">
              <h3 className="text-sm font-extrabold text-slate-950 dark:text-slate-50 uppercase tracking-wider">Status Paylanması</h3>
              {isLoadingPackages ? (
                <div className="h-[250px] flex items-center justify-center"><Skeleton className="h-[180px] w-[180px] rounded-full" /></div>
              ) : !packagesData?.statusDistribution || packagesData.statusDistribution.length === 0 ? (
                <div className="h-[250px] flex items-center justify-center text-xs text-slate-400">Məlumat tapılmadı</div>
              ) : (
                <div className="h-[250px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={packagesData.statusDistribution.map(item => {
                          const itemAny = item as any;
                          const statusName = itemAny.status || itemAny.name || 'Status';
                          const statusCount = itemAny.count ?? itemAny.value ?? 0;
                          return { name: translateStatus(statusName), value: statusCount };
                        })}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={80}
                        paddingAngle={3}
                        dataKey="value"
                      >
                        {packagesData.statusDistribution.map((_, index) => (
                          <Cell key={`cell-${index}`} fill={STATUS_COLORS[index % STATUS_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={{ background: '#0F172A', border: 'none', borderRadius: '8px', color: '#F8FAFC', fontSize: '11px' }} />
                      <Legend verticalAlign="bottom" height={36} iconType="circle" wrapperStyle={{ fontSize: '10px' }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            {/* Size Distribution (Bar Chart) */}
            <Card className="p-5 space-y-4">
              <h3 className="text-sm font-extrabold text-slate-950 dark:text-slate-50 uppercase tracking-wider">Ölçü Paylanması</h3>
              {isLoadingPackages ? (
                <div className="h-[250px] flex flex-col justify-center space-y-4"><Skeleton className="h-6 w-full" /><Skeleton className="h-6 w-full animate-pulse" /></div>
              ) : !packagesData?.sizeDistribution || packagesData.sizeDistribution.length === 0 ? (
                <div className="h-[250px] flex items-center justify-center text-xs text-slate-400">Məlumat tapılmadı</div>
              ) : (
                <div className="h-[250px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={packagesData.sizeDistribution.map(item => {
                       const itemAny = item as any;
                       const sizeName = itemAny.size || itemAny.name || 'Ölçü';
                       const sizeCount = itemAny.count ?? itemAny.value ?? 0;
                       return { name: translateSize(sizeName), count: sizeCount };
                     })} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                      <XAxis dataKey="name" stroke="#94A3B8" fontSize={10} tickLine={false} axisLine={false} />
                      <YAxis stroke="#94A3B8" fontSize={10} tickLine={false} axisLine={false} />
                      <Tooltip contentStyle={{ background: '#0F172A', border: 'none', borderRadius: '8px', color: '#F8FAFC', fontSize: '11px' }} />
                      <Bar dataKey="count" fill="#8B5CF6" radius={[4, 4, 0, 0]} barSize={40} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            {/* Top Routes */}
            <Card className="p-5 space-y-4">
              <h3 className="text-sm font-extrabold text-slate-950 dark:text-slate-50 uppercase tracking-wider flex items-center">
                <Navigation className="h-4.5 w-4.5 mr-1.5 text-brand-500" />
                Populyar 5 Marşrut
              </h3>
              {isLoadingPackages ? (
                <div className="space-y-3 pt-2">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                </div>
              ) : !packagesData?.topPackageRoutes || packagesData.topPackageRoutes.length === 0 ? (
                <div className="text-center py-10 text-xs text-slate-400">Məlumat yoxdur</div>
              ) : (
                <div className="space-y-3 pt-2">
                  {packagesData.topPackageRoutes.map((route, idx) => (
                    <div key={idx} className="flex items-center justify-between p-2.5 bg-slate-55/30 dark:bg-slate-950/40 border border-slate-100 dark:border-slate-850 rounded-xl text-xs">
                      <div className="flex items-center space-x-1.5 font-semibold text-slate-700 dark:text-slate-350">
                        <span>{route.fromLocationName}</span>
                        <ArrowRight className="h-3 w-3 text-slate-400" />
                        <span>{route.toLocationName}</span>
                      </div>
                      <Badge variant="info">{route.count} Bağlama</Badge>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {/* Volume Trend (Line Chart) */}
          <Card className="p-5 space-y-4">
            <h3 className="text-sm font-extrabold text-slate-950 dark:text-slate-50 uppercase tracking-wider">Bağlama Həcmi Trendi</h3>
            {isLoadingPackages ? (
              <div className="h-[250px] flex items-center justify-center"><Skeleton className="h-3/4 w-full" /></div>
            ) : !packagesData?.packageVolumeTrend || packagesData.packageVolumeTrend.length === 0 ? (
              <div className="h-[250px] flex items-center justify-center text-xs text-slate-400">Trend məlumatı yoxdur</div>
            ) : (
              <div className="h-[250px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={packagesData.packageVolumeTrend} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                    <XAxis dataKey="date" stroke="#94A3B8" fontSize={10} tickLine={false} axisLine={false} />
                    <YAxis stroke="#94A3B8" fontSize={10} tickLine={false} axisLine={false} />
                    <Tooltip contentStyle={{ background: '#0F172A', border: 'none', borderRadius: '8px', color: '#F8FAFC', fontSize: '11px' }} />
                    <Line type="monotone" dataKey="count" stroke="#10B981" strokeWidth={2.5} dot={{ r: 4 }} activeDot={{ r: 6 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ========================================================================================= */}
      {/* 🚗 TAB 3: DRIVERS FLOW                                                                     */}
      {/* ========================================================================================= */}
      {activeTab === 'drivers' && (
        <div className="space-y-6 animate-fade-in">
          {/* Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            {[
              { label: 'Ümumi Sürücü', value: driversData?.totalDrivers, color: 'text-indigo-500' },
              { label: 'Aktiv Sürücü', value: driversData?.activeDrivers, color: 'text-emerald-500' },
              { label: 'Yeni Qeydiyyat', value: driversData?.newDriversThisPeriod, color: 'text-brand-500' },
              { label: 'Sənəd Gözləyən', value: driversData?.pendingOnboardingDrivers, color: 'text-amber-500' },
              { label: 'Bloklanmış', value: driversData?.blockedDrivers, color: 'text-red-500' },
            ].map((stat, idx) => (
              <Card key={idx} className="p-4 space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{stat.label}</span>
                {isLoadingDrivers ? (
                  <Skeleton className="h-6 w-12 mt-1" />
                ) : (
                  <h4 className={`text-lg font-black ${stat.color}`}>{stat.value ?? 0}</h4>
                )}
              </Card>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Drivers Growth & Activity (Area Chart) */}
            <div className="lg:col-span-2">
              <Card className="p-5 space-y-4">
                <h3 className="text-sm font-extrabold text-slate-950 dark:text-slate-50 uppercase tracking-wider">Artım və Fəallıq Trendi</h3>
                {isLoadingDrivers ? (
                  <div className="h-[250px] flex items-center justify-center"><Skeleton className="h-3/4 w-full" /></div>
                ) : !driversData?.driverGrowthAndActivityTrend || driversData.driverGrowthAndActivityTrend.length === 0 ? (
                  <div className="h-[250px] flex items-center justify-center text-xs text-slate-400">Trend məlumatı yoxdur</div>
                ) : (
                  <div className="h-[250px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={driversData.driverGrowthAndActivityTrend} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                        <defs>
                          <linearGradient id="colorNew" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#7C3AED" stopOpacity={0.2}/>
                            <stop offset="95%" stopColor="#7C3AED" stopOpacity={0}/>
                          </linearGradient>
                          <linearGradient id="colorActive" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#10B981" stopOpacity={0.2}/>
                            <stop offset="95%" stopColor="#10B981" stopOpacity={0}/>
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                        <XAxis dataKey="date" stroke="#94A3B8" fontSize={10} tickLine={false} axisLine={false} />
                        <YAxis stroke="#94A3B8" fontSize={10} tickLine={false} axisLine={false} />
                        <Tooltip contentStyle={{ background: '#0F172A', border: 'none', borderRadius: '8px', color: '#F8FAFC', fontSize: '11px' }} />
                        <Area type="monotone" name="Yeni Qeydiyyat" dataKey="newRegistrations" stroke="#7C3AED" strokeWidth={2} fillOpacity={1} fill="url(#colorNew)" />
                        <Area type="monotone" name="Aktiv Sürücü" dataKey="activeDrivers" stroke="#10B981" strokeWidth={2} fillOpacity={1} fill="url(#colorActive)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>
            </div>

            {/* Onboarding Funnel (Horizontal Bar representation) */}
            <div className="lg:col-span-1">
              <Card className="p-5 h-full space-y-4">
                <h3 className="text-sm font-extrabold text-slate-950 dark:text-slate-50 uppercase tracking-wider">Qeydiyyat Qıfı</h3>
                {isLoadingDrivers ? (
                  <div className="space-y-4 pt-2">
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                  </div>
                ) : !driversData?.onboardingFunnel ? (
                  <div className="text-center py-10 text-xs text-slate-400">Qıf məlumatı yoxdur</div>
                ) : (
                  <div className="space-y-5 pt-2">
                    {[
                      { name: 'Qeydiyyatdan keçib', value: driversData.onboardingFunnel.registered ?? 0, percent: (driversData.onboardingFunnel.registered ?? 0) > 0 ? 100 : 0, color: 'bg-indigo-500' },
                      { name: 'Avtomobil əlavə edilib', value: driversData.onboardingFunnel.carAdded ?? 0, percent: safePercentage(driversData.onboardingFunnel.carAdded, driversData.onboardingFunnel.registered), color: 'bg-brand-500' },
                      { name: 'İlk səfər tamamlanıb', value: driversData.onboardingFunnel.firstTripCompleted ?? 0, percent: safePercentage(driversData.onboardingFunnel.firstTripCompleted, driversData.onboardingFunnel.registered), color: 'bg-emerald-500' },
                    ].map((step, idx) => (
                      <div key={idx} className="space-y-1.5">
                        <div className="flex justify-between text-xs font-bold text-slate-650 dark:text-slate-350">
                          <span>{step.name}</span>
                          <span>{step.value} ({step.percent}%)</span>
                        </div>
                        <div className="w-full bg-slate-100 dark:bg-slate-850 rounded-full h-3 overflow-hidden border border-slate-200/20">
                          <div 
                            className={`${step.color} h-3 rounded-full transition-all duration-500`}
                            style={{ width: `${step.percent}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </div>

          {/* Top Drivers List */}
          <Card className="p-5 space-y-4">
            <h3 className="text-sm font-extrabold text-slate-950 dark:text-slate-50 uppercase tracking-wider flex items-center">
              <Award className="h-4.5 w-4.5 mr-1.5 text-amber-500" />
              Ən Aktiv Top 5 Sürücü
            </h3>
            <div className="overflow-x-auto border border-slate-200/50 dark:border-slate-850 rounded-xl">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-55/60 dark:bg-slate-950 border-b border-slate-150 dark:border-slate-850 text-slate-450 uppercase font-black">
                  <tr>
                    <th className="px-5 py-3">Sürücü</th>
                    <th className="px-5 py-3">Maşın Modeli</th>
                    <th className="px-5 py-3 text-center">Tamamlanan Səfərlər</th>
                    <th className="px-5 py-3 text-center">Daşınan Bağlamalar</th>
                    <th className="px-5 py-3 text-center">Orta Reytinq</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-850 text-slate-650 dark:text-slate-350">
                  {isLoadingDrivers ? (
                    Array.from({ length: 3 }).map((_, rIdx) => (
                      <tr key={rIdx}>
                        <td className="px-5 py-3"><Skeleton className="h-4 w-28" /></td>
                        <td className="px-5 py-3"><Skeleton className="h-4 w-20" /></td>
                        <td className="px-5 py-3 text-center"><Skeleton className="h-4 w-8 mx-auto" /></td>
                        <td className="px-5 py-3 text-center"><Skeleton className="h-4 w-8 mx-auto" /></td>
                        <td className="px-5 py-3 text-center"><Skeleton className="h-4 w-12 mx-auto" /></td>
                      </tr>
                    ))
                  ) : !driversData?.topDrivers || driversData.topDrivers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-6 text-center text-slate-400">Aktiv sürücü məlumatı yoxdur</td>
                    </tr>
                  ) : (
                    driversData.topDrivers.map((drv, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/40 dark:hover:bg-slate-850/20 transition-colors">
                        <td className="px-5 py-3 font-bold text-slate-900 dark:text-white">{drv.fullName}</td>
                        <td className="px-5 py-3 font-medium">{drv.carModel}</td>
                        <td className="px-5 py-3 text-center font-extrabold">{drv.completedTrips}</td>
                        <td className="px-5 py-3 text-center font-extrabold">{drv.packagesCount}</td>
                        <td className="px-5 py-3 text-center">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-amber-500/10 text-amber-600 font-extrabold">
                            {drv.averageRating?.toFixed(2)}
                            <Star className="h-3 w-3 fill-amber-500 ml-1" />
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* ========================================================================================= */}
      {/* 🧍 TAB 4: USERS TRACKING                                                                   */}
      {/* ========================================================================================= */}
      {activeTab === 'users' && (
        <div className="space-y-6 animate-fade-in">
          {/* Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            {[
              { label: 'Ümumi İstifadəçi', value: usersData?.totalUsers, color: 'text-indigo-500' },
              { label: 'Yeni Qeydiyyat', value: usersData?.newUsersThisPeriod, color: 'text-brand-500' },
              { label: 'Aktiv İstifadəçi', value: usersData?.activeUsers, color: 'text-emerald-500' },
              { label: 'Bloklanmış', value: usersData?.blockedUsers, color: 'text-red-500' },
              { label: 'Sərnişin/Sürücü', value: usersData?.passengerToDriverRatio ? `1 : ${usersData.passengerToDriverRatio.toFixed(1)}` : '0', color: 'text-sky-500' },
            ].map((stat, idx) => (
              <Card key={idx} className="p-4 space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{stat.label}</span>
                {isLoadingUsers ? (
                  <Skeleton className="h-6 w-12 mt-1" />
                ) : (
                  <h4 className={`text-lg font-black ${stat.color}`}>{stat.value ?? 0}</h4>
                )}
              </Card>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* User Growth Trend (Line Chart) */}
            <div className="lg:col-span-2">
              <Card className="p-5 space-y-4">
                <h3 className="text-sm font-extrabold text-slate-950 dark:text-slate-50 uppercase tracking-wider">İstifadəçi Artım Trendi</h3>
                {isLoadingUsers ? (
                  <div className="h-[250px] flex items-center justify-center"><Skeleton className="h-3/4 w-full" /></div>
                ) : !usersData?.userGrowthTrend || usersData.userGrowthTrend.length === 0 ? (
                  <div className="h-[250px] flex items-center justify-center text-xs text-slate-400">Trend məlumatı yoxdur</div>
                ) : (
                  <div className="h-[250px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={usersData.userGrowthTrend} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                        <XAxis dataKey="date" stroke="#94A3B8" fontSize={10} tickLine={false} axisLine={false} />
                        <YAxis stroke="#94A3B8" fontSize={10} tickLine={false} axisLine={false} />
                        <Tooltip contentStyle={{ background: '#0F172A', border: 'none', borderRadius: '8px', color: '#F8FAFC', fontSize: '11px' }} />
                        <Line type="monotone" name="Qeydiyyat" dataKey="count" stroke="#0EA5E9" strokeWidth={2.5} dot={{ r: 4 }} activeDot={{ r: 6 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>
            </div>

            {/* Role Distribution (Pie Chart) */}
            <div className="lg:col-span-1">
              <Card className="p-5 space-y-4 h-full">
                <h3 className="text-sm font-extrabold text-slate-950 dark:text-slate-50 uppercase tracking-wider">Rol Paylanması</h3>
                {isLoadingUsers ? (
                  <div className="h-[230px] flex items-center justify-center"><Skeleton className="h-[160px] w-[160px] rounded-full" /></div>
                ) : !usersData?.roleDistribution || usersData.roleDistribution.length === 0 ? (
                  <div className="h-[230px] flex items-center justify-center text-xs text-slate-400">Məlumat tapılmadı</div>
                ) : (
                  <div className="h-[230px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={usersData.roleDistribution.map(item => {
                            const itemAny = item as any;
                            const roleName = itemAny.role || itemAny.roleName || itemAny.name || Object.keys(itemAny).find(k => k !== 'count' && k !== 'value') || 'Rol';
                            const roleCount = itemAny.count ?? itemAny.value ?? 0;
                            return {
                              name: translateRole(roleName),
                              value: roleCount
                            };
                          })}
                          cx="50%"
                          cy="50%"
                          innerRadius={55}
                          outerRadius={75}
                          paddingAngle={3}
                          dataKey="value"
                        >
                          {usersData.roleDistribution.map((_, index) => (
                            <Cell key={`cell-${index}`} fill={ROLE_COLORS[index % ROLE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip contentStyle={{ background: '#0F172A', border: 'none', borderRadius: '8px', color: '#F8FAFC', fontSize: '11px' }} />
                        <Legend verticalAlign="bottom" height={36} iconType="circle" wrapperStyle={{ fontSize: '10px' }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>
            </div>
          </div>

          {/* Conversion Funnel */}
          <Card className="p-5 space-y-4">
            <h3 className="text-sm font-extrabold text-slate-950 dark:text-slate-50 uppercase tracking-wider">İstifadəçi Konversiya Qıfı</h3>
            {isLoadingUsers ? (
              <div className="space-y-4 pt-2">
                <Skeleton className="h-8 w-full animate-pulse" />
                <Skeleton className="h-8 w-2/3" />
                <Skeleton className="h-8 w-1/3" />
              </div>
            ) : !usersData?.conversionFunnel ? (
              <div className="text-center py-10 text-xs text-slate-400">Konversiya məlumatı yoxdur</div>
            ) : (
              <div className="space-y-4 max-w-2xl pt-2">
                {(() => {
                  const funnelAny = usersData.conversionFunnel as any;
                  const searchersVal = funnelAny.searchers ?? funnelAny.search ?? funnelAny.searches ?? 0;
                  const bookersVal = funnelAny.bookers ?? funnelAny.book ?? funnelAny.bookings ?? 0;
                  const completersVal = funnelAny.completers ?? funnelAny.completed ?? funnelAny.completes ?? 0;

                  const stepsData = [
                    { label: 'Axtarış edənlər', value: searchersVal, color: 'bg-indigo-500/80', text: 'Tətbiqdə marşrut üzrə səfər axtaranlar' },
                    { label: 'Rezervasiya edənlər', value: bookersVal, color: 'bg-brand-500/80', text: 'Axtarış etdikdən sonra sifariş yaradanlar' },
                    { label: 'Səfəri tamamlayanlar', value: completersVal, color: 'bg-emerald-500/80', text: 'Ödəniş edib səfərini yekunlaşdıranlar' },
                  ];

                  const maxVal = searchersVal || 1;

                  return stepsData.map((step, idx) => {
                    const percentage = safePercentage(step.value, maxVal);
                    return (
                      <div key={idx} className="flex items-center space-x-4">
                        <div className="w-40 text-xs font-bold text-slate-700 dark:text-slate-350">{step.label}</div>
                        <div className="flex-1">
                          <div className="w-full bg-slate-100 dark:bg-slate-850 rounded-lg overflow-hidden h-9 flex items-center relative border border-slate-200/25">
                            <div 
                              className={`${step.color} h-9 transition-all duration-500 flex items-center pl-3`}
                              style={{ width: `${percentage}%` }}
                            >
                              <span className="text-xs font-black text-white z-10 whitespace-nowrap">
                                {step.value} ({percentage}%)
                              </span>
                            </div>
                            <span className="absolute right-3 text-[10px] text-slate-450 font-semibold truncate hidden sm:inline">
                              {step.text}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ========================================================================================= */}
      {/* ⭐ TAB 5: RATINGS & REVIEWS                                                                */}
      {/* ========================================================================================= */}
      {activeTab === 'reviews' && (
        <div className="space-y-6 animate-fade-in">
          {/* Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Avg Rating Card */}
            <Card className="p-5 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Orta Reytinq</p>
                {isLoadingReviews ? (
                  <Skeleton className="h-8 w-16 mt-1" />
                ) : (
                  <h3 className="text-3xl font-black text-slate-950 dark:text-white mt-1 flex items-center">
                    {reviewsData?.averageRating?.toFixed(2) || '0.0'}
                    <Star className="h-6 w-6 text-amber-500 fill-amber-500 ml-2" />
                  </h3>
                )}
              </div>
              <div className="h-12 w-12 bg-amber-50 dark:bg-amber-950/20 text-amber-600 dark:text-amber-400 flex items-center justify-center rounded-xl">
                <Star className="h-6 w-6" />
              </div>
            </Card>

            {/* Total Reviews Card */}
            <Card className="p-5 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Ümumi Rəylər</p>
                {isLoadingReviews ? (
                  <Skeleton className="h-8 w-16 mt-1" />
                ) : (
                  <h3 className="text-3xl font-black text-slate-950 dark:text-white mt-1">
                    {reviewsData?.totalReviews || 0}
                  </h3>
                )}
              </div>
              <div className="h-12 w-12 bg-indigo-50 dark:bg-indigo-950/20 text-indigo-650 dark:text-indigo-400 flex items-center justify-center rounded-xl">
                <MessageSquareHeart className="h-6 w-6" />
              </div>
            </Card>

            {/* Positive reviews % Card */}
            <Card className="p-5 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Müsbət Rəy Nisbəti (4-5 Ulduz)</p>
                {isLoadingReviews ? (
                  <Skeleton className="h-8 w-16 mt-1" />
                ) : (
                  <h3 className="text-3xl font-black text-slate-950 dark:text-white mt-1">
                    {reviewsData?.positiveReviewPercentage || 0}%
                  </h3>
                )}
              </div>
              <div className="h-12 w-12 bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center rounded-xl">
                <TrendingUp className="h-6 w-6" />
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Rating Distribution (Horizontal progress bars) */}
            <Card className="p-5 space-y-4">
              <h3 className="text-sm font-extrabold text-slate-950 dark:text-slate-50 uppercase tracking-wider">Ulduz Paylanması</h3>
              {isLoadingReviews ? (
                <div className="space-y-4 pt-2">
                  <Skeleton className="h-5 w-full" />
                  <Skeleton className="h-5 w-full" />
                  <Skeleton className="h-5 w-full" />
                </div>
              ) : !reviewsData?.ratingDistribution || reviewsData.ratingDistribution.length === 0 ? (
                <div className="text-center py-10 text-xs text-slate-400">Ulduz məlumatı yoxdur</div>
              ) : (
                <div className="space-y-3.5 pt-2">
                  {(() => {
                    const normalizedDistribution = reviewsData.ratingDistribution.map((dist, idx) => {
                      const distAny = dist as any;
                      const ratingVal = distAny.rating ?? distAny.stars ?? distAny.star ?? distAny.score ?? (5 - idx);
                      return {
                        rating: Number(ratingVal),
                        count: distAny.count ?? 0,
                        percentage: distAny.percentage ?? 0
                      };
                    }).sort((a, b) => b.rating - a.rating);

                    return normalizedDistribution.map((dist, idx) => (
                      <div key={idx} className="flex items-center space-x-3 text-xs">
                        <span className="w-12 font-semibold text-slate-600 dark:text-slate-400 flex items-center">
                          {dist.rating} ulduz
                        </span>
                        <div className="flex-1 bg-slate-100 dark:bg-slate-850 h-2.5 rounded-full overflow-hidden border border-slate-200/25">
                          <div 
                            className="bg-amber-500 h-2.5 rounded-full transition-all duration-500"
                            style={{ width: `${dist.percentage}%` }}
                          />
                        </div>
                        <span className="w-14 font-extrabold text-right text-slate-800 dark:text-slate-250">
                          {dist.count} ({dist.percentage.toFixed(0)}%)
                        </span>
                      </div>
                    ));
                  })()}
                </div>
              )}
            </Card>

            {/* Rating Trend (Line Chart) */}
            <div className="lg:col-span-2">
              <Card className="p-5 space-y-4">
                <h3 className="text-sm font-extrabold text-slate-950 dark:text-slate-50 uppercase tracking-wider">Orta Reytinq Trendi</h3>
                {isLoadingReviews ? (
                  <div className="h-[230px] flex items-center justify-center"><Skeleton className="h-3/4 w-full" /></div>
                ) : !reviewsData?.ratingTrend || reviewsData.ratingTrend.length === 0 ? (
                  <div className="h-[230px] flex items-center justify-center text-xs text-slate-400">Trend məlumatı yoxdur</div>
                ) : (
                  <div className="h-[230px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={reviewsData.ratingTrend} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                        <XAxis dataKey="date" stroke="#94A3B8" fontSize={10} tickLine={false} axisLine={false} />
                        <YAxis domain={[1, 5]} stroke="#94A3B8" fontSize={10} tickLine={false} axisLine={false} />
                        <Tooltip contentStyle={{ background: '#0F172A', border: 'none', borderRadius: '8px', color: '#F8FAFC', fontSize: '11px' }} />
                        <Line type="monotone" name="Reytinq" dataKey="averageRating" stroke="#F59E0B" strokeWidth={2.5} dot={{ r: 4 }} activeDot={{ r: 6 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Top Review Tags (Tag Cloud) */}
            <Card className="p-5 space-y-4 lg:col-span-1">
              <h3 className="text-sm font-extrabold text-slate-950 dark:text-slate-50 uppercase tracking-wider">Ən Çox Təkrarlanan Etiketlər</h3>
              {isLoadingReviews ? (
                <div className="flex flex-wrap gap-2 pt-2">
                  <Skeleton className="h-6 w-20" />
                  <Skeleton className="h-6 w-24" />
                  <Skeleton className="h-6 w-16" />
                </div>
              ) : !reviewsData?.topReviewTags || reviewsData.topReviewTags.length === 0 ? (
                <div className="text-center py-10 text-xs text-slate-400">Etiket məlumatı yoxdur</div>
              ) : (
                <div className="flex flex-wrap gap-2 pt-2">
                  {reviewsData.topReviewTags.map((tagItem, idx) => (
                    <span 
                      key={idx} 
                      className="inline-flex items-center px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-950 dark:hover:bg-slate-850 border border-slate-200/50 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-300 transition-colors"
                    >
                      {tagItem.tag}
                      <Badge variant="slate" className="ml-2 px-1.5 py-0">{tagItem.count}</Badge>
                    </span>
                  ))}
                </div>
              )}
            </Card>

            {/* Highest Rated Drivers */}
            <Card className="p-5 space-y-4 lg:col-span-2">
              <h3 className="text-sm font-extrabold text-slate-950 dark:text-slate-50 uppercase tracking-wider flex items-center">
                <Award className="h-4.5 w-4.5 mr-1.5 text-amber-500" />
                Ən Yüksək Reytinqli Sürücülər
              </h3>
              <div className="overflow-x-auto border border-slate-200/50 dark:border-slate-850 rounded-xl">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-55/60 dark:bg-slate-950 border-b border-slate-150 dark:border-slate-850 text-slate-450 uppercase font-black">
                    <tr>
                      <th className="px-5 py-3">Sürücü</th>
                      <th className="px-5 py-3">Avtomobil Modeli</th>
                      <th className="px-5 py-3 text-center">Rəy Sayı</th>
                      <th className="px-5 py-3 text-center">Orta Reytinq</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-850 text-slate-650 dark:text-slate-350">
                    {isLoadingReviews ? (
                      Array.from({ length: 3 }).map((_, rIdx) => (
                        <tr key={rIdx}>
                          <td className="px-5 py-3"><Skeleton className="h-4 w-28" /></td>
                          <td className="px-5 py-3"><Skeleton className="h-4 w-20" /></td>
                          <td className="px-5 py-3 text-center"><Skeleton className="h-4 w-8 mx-auto" /></td>
                          <td className="px-5 py-3 text-center"><Skeleton className="h-4 w-12 mx-auto" /></td>
                        </tr>
                      ))
                    ) : !reviewsData?.highestRatedDrivers || reviewsData.highestRatedDrivers.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-5 py-6 text-center text-slate-400">Yüksək reytinqli sürücü məlumatı yoxdur</td>
                      </tr>
                    ) : (
                      reviewsData.highestRatedDrivers.map((drv, idx) => (
                        <tr key={idx} className="hover:bg-slate-50/40 dark:hover:bg-slate-850/20 transition-colors">
                          <td className="px-5 py-3 font-bold text-slate-900 dark:text-white">{drv.fullName}</td>
                          <td className="px-5 py-3 font-medium">{drv.carModel || 'Məlumat yoxdur'}</td>
                          <td className="px-5 py-3 text-center font-extrabold">{drv.reviewsCount} rəy</td>
                          <td className="px-5 py-3 text-center">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-amber-500/10 text-amber-600 font-extrabold">
                              {drv.averageRating?.toFixed(2)}
                              <Star className="h-3 w-3 fill-amber-500 ml-1" />
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;
