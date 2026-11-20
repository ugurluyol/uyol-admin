import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Users,
  UserCheck,
  Search,
  Car,
  User,
  Package,
  Star,
  DollarSign,
  Calendar,
  Eye,
  MessageSquare,
  RefreshCw,
  X,
  Phone,
  Mail,
  Send,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { ocmApi } from '../../api/ocm.api';
import {
  OcmCustomer,
  OcmCustomerDetail,
  GetOcmCustomersParams,
  OrderStatus,
} from '../../types/ocm';
import { DataTable, Column } from '../../components/table/DataTable';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { useDebounce } from '../../hooks/useDebounce';

export const Customers: React.FC = () => {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  // Filters & State
  const [page, setPage] = useState(0);
  const [pageSize] = useState(15);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 500);
  const [isDriverFilter, setIsDriverFilter] = useState<string>('');
  const [activeFilter, setActiveFilter] = useState<string>('');

  // 360 Profile Drawer/Modal
  const [selectedCustomerUid, setSelectedCustomerUid] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'orders' | 'notes'>('overview');
  const [newCrmNote, setNewCrmNote] = useState('');

  // 1. Fetch Customer Stats
  const { data: stats, isLoading: isLoadingStats } = useQuery({
    queryKey: ['ocm-customer-stats'],
    queryFn: ocmApi.getCustomerStats,
  });

  // 2. Fetch Customers List
  const queryParams: GetOcmCustomersParams = {
    page,
    size: pageSize,
    search: debouncedSearch || undefined,
    isDriver: isDriverFilter === '' ? undefined : isDriverFilter === 'true',
    active: activeFilter === '' ? undefined : activeFilter === 'true',
  };

  const { data: customersData, isLoading, error, refetch } = useQuery({
    queryKey: ['ocm-customers', queryParams],
    queryFn: () => ocmApi.getCustomers(queryParams),
    placeholderData: (prev) => prev,
  });

  // 3. Fetch Selected Customer 360 Detail
  const {
    data: customerDetail,
    isLoading: isLoadingDetail,
    refetch: refetchDetail,
  } = useQuery({
    queryKey: ['ocm-customer-detail', selectedCustomerUid],
    queryFn: () => (selectedCustomerUid ? ocmApi.getCustomerById(selectedCustomerUid) : null),
    enabled: !!selectedCustomerUid,
  });

  // 4. Add CRM Note Mutation
  const addNoteMutation = useMutation({
    mutationFn: ({ uid, note }: { uid: string; note: string }) =>
      ocmApi.addCustomerNote(uid, note),
    onSuccess: () => {
      refetchDetail();
      toast('success', 'Müştəriyə daxili CRM qeydi əlavə olundu');
      setNewCrmNote('');
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Qeyd əlavə edilərkən xəta baş verdi');
    },
  });

  const handleAddNoteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomerUid || !newCrmNote.trim()) return;
    addNoteMutation.mutate({
      uid: selectedCustomerUid,
      note: newCrmNote.trim(),
    });
  };

  const renderStatusBadge = (orderStatus: OrderStatus) => {
    switch (orderStatus) {
      case 'PAID':
      case 'COMPLETED':
      case 'DELIVERED':
        return <Badge variant="success">{orderStatus}</Badge>;
      case 'PENDING_PAYMENT':
        return <Badge variant="warning">{orderStatus}</Badge>;
      case 'ACTIVE':
      case 'IN_TRANSIT':
        return <Badge variant="info">{orderStatus}</Badge>;
      case 'CANCELLED':
      case 'REFUNDED':
        return <Badge variant="danger">{orderStatus}</Badge>;
      default:
        return <Badge variant="slate">{orderStatus}</Badge>;
    }
  };

  const columns: Column<OcmCustomer>[] = [
    {
      header: 'Müştəri',
      accessor: (row) => (
        <div className="flex items-center space-x-3">
          <div className="h-9 w-9 rounded-full bg-brand-100 dark:bg-brand-950/60 text-brand-700 dark:text-brand-400 font-bold flex items-center justify-center text-sm flex-shrink-0">
            {row.fullName ? row.fullName.charAt(0).toUpperCase() : 'U'}
          </div>
          <div>
            <p className="font-bold text-slate-900 dark:text-slate-100 text-sm">{row.fullName}</p>
            <p className="text-xs text-slate-400 font-mono">{row.phone}</p>
          </div>
        </div>
      ),
    },
    {
      header: 'Rol',
      accessor: (row) =>
        row.isDriver ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-400 border border-blue-200/50 dark:border-blue-800/40">
            <Car className="h-3.5 w-3.5" />
            Sürücü
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400 border border-emerald-200/50 dark:border-emerald-800/40">
            <User className="h-3.5 w-3.5" />
            Sərnişin
          </span>
        ),
    },
    {
      header: 'Gediş / Bağlama',
      accessor: (row) => (
        <div className="flex items-center gap-3 text-xs">
          <span className="flex items-center gap-1 text-slate-700 dark:text-slate-300 font-medium">
            <Car className="h-3.5 w-3.5 text-blue-500" />
            {row.totalBookings || 0}
          </span>
          <span className="flex items-center gap-1 text-slate-700 dark:text-slate-300 font-medium">
            <Package className="h-3.5 w-3.5 text-purple-500" />
            {row.totalPackages || 0}
          </span>
        </div>
      ),
    },
    {
      header: 'Ümumi Xərcləmə (LTV)',
      accessor: (row) => (
        <span className="font-extrabold text-brand-600 dark:text-brand-450">
          {Number(row.totalSpent || 0).toFixed(2)} ₼
        </span>
      ),
    },
    {
      header: 'Qeydiyyat Tarixi',
      accessor: (row) => (
        <span className="text-xs text-slate-500 whitespace-nowrap">
          {row.joinedAt
            ? new Date(row.joinedAt).toLocaleDateString('az-AZ', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
              })
            : '—'}
        </span>
      ),
    },
    {
      header: 'Status',
      accessor: (row) =>
        row.isActive ? (
          <Badge variant="success">Aktiv</Badge>
        ) : (
          <Badge variant="danger">Deaktiv</Badge>
        ),
    },
    {
      header: 'Əməliyyatlar',
      accessor: (row) => (
        <div onClick={(e) => e.stopPropagation()}>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setSelectedCustomerUid(row.uid)}
            className="h-8 px-2.5 text-xs flex items-center gap-1"
          >
            <Sparkles className="h-3.5 w-3.5 text-brand-500" />
            360° Profil
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
            <UserCheck className="h-7 w-7 text-brand-600 dark:text-brand-450" />
            Müştəri İdarəetməsi (360° Profil)
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Bütün müştərilərin fəaliyyət tarixçəsi, xərcləmə göstəriciləri (LTV) və CRM idarəetməsi
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              refetch();
              queryClient.invalidateQueries({ queryKey: ['ocm-customer-stats'] });
            }}
            className="flex items-center gap-1.5"
          >
            <RefreshCw className="h-4 w-4" />
            Yenilə
          </Button>
        </div>
      </div>

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Ümumi Müştərilər
            </span>
            <div className="p-2 rounded-lg bg-brand-50 text-brand-600 dark:bg-brand-950/60 dark:text-brand-400">
              <Users className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-slate-100">
              {isLoadingStats ? '...' : stats?.totalCustomers ?? 0}
            </span>
            <span className="text-xs text-slate-400">qeydiyyat</span>
          </div>
        </Card>

        <Card className="p-4 border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Aktiv Müştərilər
            </span>
            <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <UserCheck className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-black text-slate-900 dark:text-slate-100">
              {isLoadingStats ? '...' : stats?.activeCustomers ?? 0}
            </span>
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-full">
              {stats?.totalCustomers
                ? Math.round(((stats.activeCustomers || 0) / stats.totalCustomers) * 100)
                : 0}
              % aktivlik
            </span>
          </div>
        </Card>

        <Card className="p-4 border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Bu Ay Qoşulanlar
            </span>
            <div className="p-2 rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
              <TrendingUp className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-slate-100">
              {isLoadingStats ? '...' : stats?.newThisMonth ?? 0}
            </span>
            <span className="text-xs text-slate-400">yeni istifadəçi</span>
          </div>
        </Card>

        <Card className="p-4 border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Sürücü / Sərnişin
            </span>
            <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <Car className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline justify-between text-xs">
            <span className="font-bold text-slate-800 dark:text-slate-200">
              🚗 {stats?.driverCount ?? 0} Sürücü
            </span>
            <span className="font-bold text-slate-800 dark:text-slate-200">
              👤 {stats?.passengerCount ?? 0} Sərnişin
            </span>
          </div>
        </Card>
      </div>

      {/* Filters Section */}
      <Card className="p-5 border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3.5">
          {/* Driver Filter */}
          <div>
            <label className="block text-xs font-medium text-slate-650 dark:text-slate-350 mb-1.5">
              İstifadəçi Növü
            </label>
            <select
              value={isDriverFilter}
              onChange={(e) => {
                setIsDriverFilter(e.target.value);
                setPage(0);
              }}
              className="w-full h-10 px-3 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg text-sm text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            >
              <option value="">Hamısı (Sürücü və Sərnişinlər)</option>
              <option value="true">Yalnız Sürücülər</option>
              <option value="false">Yalnız Sərnişinlər</option>
            </select>
          </div>

          {/* Active Filter */}
          <div>
            <label className="block text-xs font-medium text-slate-650 dark:text-slate-350 mb-1.5">
              Status
            </label>
            <select
              value={activeFilter}
              onChange={(e) => {
                setActiveFilter(e.target.value);
                setPage(0);
              }}
              className="w-full h-10 px-3 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg text-sm text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            >
              <option value="">Hamısı</option>
              <option value="true">Yalnız Aktivlər</option>
              <option value="false">Yalnız Deaktivlər</option>
            </select>
          </div>

          {/* Reset Filters */}
          <div className="flex items-end">
            <Button
              variant="secondary"
              className="w-full h-10"
              onClick={() => {
                setIsDriverFilter('');
                setActiveFilter('');
                setSearch('');
                setPage(0);
              }}
            >
              Filterləri Sıfırla
            </Button>
          </div>
        </div>
      </Card>

      {/* Main Customers Table */}
      <DataTable
        columns={columns}
        data={customersData?.content || []}
        isLoading={isLoading}
        error={error ? 'Müştərilər yüklənərkən xəta baş verdi' : null}
        page={page}
        totalPages={customersData?.totalPages || 1}
        onPageChange={setPage}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(0);
        }}
        searchPlaceholder="Müştəri adı, telefon və ya email ilə axtar..."
        onRowClick={(row) => setSelectedCustomerUid(row.uid)}
      />

      {/* CUSTOMER 360° DRAWER / MODAL */}
      {selectedCustomerUid && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 h-full min-h-screen shadow-2xl flex flex-col border-l border-slate-200 dark:border-slate-800 animate-in slide-in-from-right duration-200">
            {/* Drawer Header */}
            <div className="p-6 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between sticky top-0 bg-white dark:bg-slate-900 z-10">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-2xl bg-brand-100 dark:bg-brand-950/60 text-brand-700 dark:text-brand-400 font-extrabold flex items-center justify-center text-lg flex-shrink-0 shadow-inner">
                  {customerDetail?.fullName ? customerDetail.fullName.charAt(0).toUpperCase() : 'U'}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                      {customerDetail?.fullName || 'Müştəri Profili'}
                    </h2>
                    {customerDetail &&
                      (customerDetail.isActive ? (
                        <Badge variant="success">Aktiv</Badge>
                      ) : (
                        <Badge variant="danger">Deaktiv</Badge>
                      ))}
                  </div>
                  <p className="text-xs text-slate-400 font-mono mt-0.5">
                    UID: {selectedCustomerUid}
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  setSelectedCustomerUid(null);
                  setActiveTab('overview');
                }}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Navigation Tabs */}
            <div className="flex border-b border-slate-200 dark:border-slate-800 px-6 bg-slate-50 dark:bg-slate-950/50">
              <button
                onClick={() => setActiveTab('overview')}
                className={`py-3 px-4 text-xs font-semibold border-b-2 transition-all flex items-center gap-1.5 ${
                  activeTab === 'overview'
                    ? 'border-brand-600 text-brand-600 dark:border-brand-450 dark:text-brand-450'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Sparkles className="h-4 w-4" />
                360° İcmal
              </button>
              <button
                onClick={() => setActiveTab('orders')}
                className={`py-3 px-4 text-xs font-semibold border-b-2 transition-all flex items-center gap-1.5 ${
                  activeTab === 'orders'
                    ? 'border-brand-600 text-brand-600 dark:border-brand-450 dark:text-brand-450'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Package className="h-4 w-4" />
                Son Sifarişlər ({customerDetail?.recentOrders?.length || 0})
              </button>
              <button
                onClick={() => setActiveTab('notes')}
                className={`py-3 px-4 text-xs font-semibold border-b-2 transition-all flex items-center gap-1.5 ${
                  activeTab === 'notes'
                    ? 'border-brand-600 text-brand-600 dark:border-brand-450 dark:text-brand-450'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <MessageSquare className="h-4 w-4" />
                CRM Qeydləri ({customerDetail?.adminNotes?.length || 0})
              </button>
            </div>

            {/* Drawer Body Content */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {isLoadingDetail ? (
                <div className="flex flex-col items-center justify-center py-20 space-y-3">
                  <RefreshCw className="h-8 w-8 text-brand-500 animate-spin" />
                  <p className="text-sm text-slate-400">Müştəri profili yüklənir...</p>
                </div>
              ) : customerDetail ? (
                <>
                  {/* TAB 1: 360 OVERVIEW */}
                  {activeTab === 'overview' && (
                    <div className="space-y-6">
                      {/* Metric Cards Grid */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40">
                          <span className="text-[11px] font-semibold text-slate-500 uppercase">
                            Ümumi LTV
                          </span>
                          <p className="text-lg font-black text-brand-600 dark:text-brand-450 mt-1">
                            {Number(customerDetail.totalSpent || 0).toFixed(2)} ₼
                          </p>
                        </div>
                        <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40">
                          <span className="text-[11px] font-semibold text-slate-500 uppercase">
                            Gedişlər
                          </span>
                          <p className="text-lg font-black text-slate-900 dark:text-slate-100 mt-1">
                            {customerDetail.totalBookings || 0}
                          </p>
                        </div>
                        <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40">
                          <span className="text-[11px] font-semibold text-slate-500 uppercase">
                            Bağlamalar
                          </span>
                          <p className="text-lg font-black text-slate-900 dark:text-slate-100 mt-1">
                            {customerDetail.totalPackages || 0}
                          </p>
                        </div>
                        <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40">
                          <span className="text-[11px] font-semibold text-slate-500 uppercase">
                            Reytinq
                          </span>
                          <div className="flex items-center gap-1 mt-1">
                            <Star className="h-4 w-4 text-amber-500 fill-current" />
                            <span className="text-lg font-black text-slate-900 dark:text-slate-100">
                              {customerDetail.reviewStats?.averageRating || 5.0}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              ({customerDetail.reviewStats?.reviewCount || 0})
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Contact & Personal Info */}
                      <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-3">
                        <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                          Əlaqə Məlumatları
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                          <div>
                            <span className="text-slate-400">Telefon:</span>
                            <p className="font-semibold text-slate-800 dark:text-slate-200 font-mono mt-0.5">
                              {customerDetail.phone}
                            </p>
                          </div>
                          <div>
                            <span className="text-slate-400">Email:</span>
                            <p className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                              {customerDetail.email || '—'}
                            </p>
                          </div>
                          <div>
                            <span className="text-slate-400">Rol:</span>
                            <p className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                              {customerDetail.isDriver ? 'Sürücü' : 'Sərnişin'}
                            </p>
                          </div>
                          <div>
                            <span className="text-slate-400">Qoşulma Tarixi:</span>
                            <p className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                              {customerDetail.joinedAt
                                ? new Date(customerDetail.joinedAt).toLocaleString('az-AZ')
                                : '—'}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 2: RECENT ORDERS */}
                  {activeTab === 'orders' && (
                    <div className="space-y-3">
                      {customerDetail.recentOrders && customerDetail.recentOrders.length > 0 ? (
                        customerDetail.recentOrders.map((order) => (
                          <div
                            key={order.uid}
                            className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 space-y-2 hover:border-brand-500/40 transition"
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                {order.orderType === 'BOOKING' ? (
                                  <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400">
                                    BOOKING
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-400">
                                    PACKAGE
                                  </span>
                                )}
                                <span className="font-mono font-bold text-xs text-slate-900 dark:text-slate-100">
                                  {order.referenceNumber}
                                </span>
                              </div>
                              {renderStatusBadge(order.status)}
                            </div>

                            <div className="flex items-center justify-between text-xs pt-1">
                              <span className="font-medium text-slate-700 dark:text-slate-300">
                                {order.route}
                              </span>
                              <span className="font-black text-brand-600 dark:text-brand-450">
                                {Number(order.totalAmount).toFixed(2)} ₼
                              </span>
                            </div>

                            <div className="text-[10px] text-slate-400 pt-1 border-t border-slate-200/60 dark:border-slate-800">
                              {new Date(order.createdAt).toLocaleString('az-AZ')}
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="py-12 text-center text-slate-400 text-xs">
                          Son sifariş tapılmadı
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 3: CRM NOTES */}
                  {activeTab === 'notes' && (
                    <div className="space-y-4">
                      {/* Add Note Form */}
                      <form onSubmit={handleAddNoteSubmit} className="space-y-2">
                        <label className="block text-xs font-bold text-slate-600 dark:text-slate-400">
                          Müştəriyə Yeni Daxili CRM Qeydi
                        </label>
                        <div className="flex gap-2">
                          <textarea
                            value={newCrmNote}
                            onChange={(e) => setNewCrmNote(e.target.value)}
                            placeholder="VIP müştəri, xüsusi tələblər, zəng tarixçəsi və s."
                            rows={2}
                            className="w-full p-2.5 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                          />
                        </div>
                        <div className="flex justify-end">
                          <Button
                            size="sm"
                            type="submit"
                            disabled={!newCrmNote.trim() || addNoteMutation.isPending}
                            className="flex items-center gap-1.5 text-xs"
                          >
                            <Send className="h-3.5 w-3.5" />
                            {addNoteMutation.isPending ? 'Əlavə edilir...' : 'CRM Qeydi Əlavə Et'}
                          </Button>
                        </div>
                      </form>

                      {/* Notes List */}
                      <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                        {customerDetail.adminNotes && customerDetail.adminNotes.length > 0 ? (
                          customerDetail.adminNotes.map((note) => (
                            <div
                              key={note.uid}
                              className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 space-y-1.5"
                            >
                              <p className="text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                                {note.note}
                              </p>
                              <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-850">
                                <span>{note.createdByName || 'Admin'}</span>
                                <span>{new Date(note.createdAt).toLocaleString('az-AZ')}</span>
                              </div>
                            </div>
                          ))
                        ) : (
                          <div className="py-8 text-center text-slate-400 text-xs">
                            Hələlik müştəri haqqında CRM qeydi yoxdur
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </>
              ) : null}
            </div>

            {/* Drawer Footer */}
            <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex justify-end">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setSelectedCustomerUid(null)}
              >
                Bağla
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Customers;
