import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Package,
  Calculator,
  Search,
  Calendar,
  Eye,
  Ban,
  MessageSquare,
  Clock,
  CheckCircle2,
  AlertCircle,
  XCircle,
  TrendingDown,
  RefreshCw,
  X,
  User,
  Phone,
  MapPin,
  FileText,
  DollarSign,
  Send,
  Scale,
  Truck,
  ArrowRight,
} from 'lucide-react';
import { ocmApi } from '../../api/ocm.api';
import {
  OcmOrder,
  OcmOrderDetail,
  OrderStatus,
  GetOcmOrdersParams,
} from '../../types/ocm';
import { DataTable, Column } from '../../components/table/DataTable';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { useDebounce } from '../../hooks/useDebounce';

export const Packages: React.FC = () => {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  // Filters & State
  const [page, setPage] = useState(0);
  const [pageSize] = useState(15);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 500);
  const [status, setStatus] = useState<OrderStatus | ''>('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Selected Package for Details Drawer
  const [selectedPackageUid, setSelectedPackageUid] = useState<string | null>(null);

  // Cancellation Modal State
  const [cancelModalTarget, setCancelModalTarget] = useState<{
    uid: string;
    refNumber: string;
  } | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Add Note State inside Detail Modal
  const [newNote, setNewNote] = useState('');
  const [activeTab, setActiveTab] = useState<'details' | 'timeline' | 'notes'>('details');

  // 1. Fetch Stats
  const { data: stats, isLoading: isLoadingStats } = useQuery({
    queryKey: ['ocm-order-stats', dateFrom, dateTo],
    queryFn: () =>
      ocmApi.getOrderStats({
        dateFrom: dateFrom ? new Date(dateFrom).toISOString() : undefined,
        dateTo: dateTo ? new Date(dateTo).toISOString() : undefined,
      }),
  });

  // 2. Fetch Packages List
  const queryParams: GetOcmOrdersParams = {
    page,
    size: pageSize,
    orderType: 'PACKAGE',
    status: status || undefined,
    search: debouncedSearch || undefined,
    dateFrom: dateFrom ? new Date(dateFrom).toISOString() : undefined,
    dateTo: dateTo ? new Date(dateTo).toISOString() : undefined,
  };

  const { data: packagesData, isLoading, error, refetch } = useQuery({
    queryKey: ['ocm-packages', queryParams],
    queryFn: () => ocmApi.getOrders(queryParams),
    placeholderData: (prev) => prev,
  });

  // 3. Fetch Single Package Details when selected
  const {
    data: packageDetail,
    isLoading: isLoadingDetail,
    refetch: refetchDetail,
  } = useQuery({
    queryKey: ['ocm-package-detail', selectedPackageUid],
    queryFn: () => (selectedPackageUid ? ocmApi.getOrderById(selectedPackageUid, 'PACKAGE') : null),
    enabled: !!selectedPackageUid,
  });

  // 4. Cancel Mutation
  const cancelMutation = useMutation({
    mutationFn: ({ uid, reason }: { uid: string; reason: string }) =>
      ocmApi.cancelOrder(uid, 'PACKAGE', reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ocm-packages'] });
      queryClient.invalidateQueries({ queryKey: ['ocm-order-stats'] });
      if (selectedPackageUid) {
        refetchDetail();
      }
      toast('success', 'Bağlama çatdırılması uğurla ləğv edildi');
      setCancelModalTarget(null);
      setCancelReason('');
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Ləğv edilərkən xəta baş verdi');
    },
  });

  // 5. Add Note Mutation
  const addNoteMutation = useMutation({
    mutationFn: ({ uid, note }: { uid: string; note: string }) =>
      ocmApi.addOrderNote(uid, 'PACKAGE', note),
    onSuccess: () => {
      refetchDetail();
      toast('success', 'Admin qeydi əlavə olundu');
      setNewNote('');
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Qeyd əlavə edilərkən xəta baş verdi');
    },
  });

  const handleCancelSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelModalTarget || !cancelReason.trim()) return;
    cancelMutation.mutate({
      uid: cancelModalTarget.uid,
      reason: cancelReason.trim(),
    });
  };

  const handleAddNoteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPackageUid || !newNote.trim()) return;
    addNoteMutation.mutate({
      uid: selectedPackageUid,
      note: newNote.trim(),
    });
  };

  const renderStatusBadge = (orderStatus: OrderStatus) => {
    switch (orderStatus) {
      case 'DELIVERED':
      case 'COMPLETED':
      case 'PAID':
        return <Badge variant="success">{orderStatus}</Badge>;
      case 'PENDING_PAYMENT':
        return <Badge variant="warning">{orderStatus}</Badge>;
      case 'IN_TRANSIT':
      case 'ACTIVE':
        return <Badge variant="info">{orderStatus}</Badge>;
      case 'CANCELLED':
      case 'REFUNDED':
        return <Badge variant="danger">{orderStatus}</Badge>;
      default:
        return <Badge variant="slate">{orderStatus}</Badge>;
    }
  };

  const columns: Column<OcmOrder>[] = [
    {
      header: 'Bağlama No',
      accessor: (row) => (
        <div className="flex flex-col">
          <span className="font-mono font-bold text-slate-900 dark:text-slate-100 text-xs">
            {row.referenceNumber}
          </span>
          <span className="text-[11px] text-slate-400 font-mono">
            {row.uid.slice(0, 8)}...
          </span>
        </div>
      ),
    },
    {
      header: 'Göndərən (Müştəri)',
      accessor: (row) => (
        <div>
          <p className="font-medium text-slate-900 dark:text-slate-100">{row.customerName}</p>
          <p className="text-xs text-slate-400 font-mono">{row.customerPhone}</p>
        </div>
      ),
    },
    {
      header: 'Kuryer / Sürücü',
      accessor: (row) =>
        row.driverName ? (
          <div>
            <p className="font-medium text-slate-900 dark:text-slate-100">{row.driverName}</p>
            {row.driverPhone && (
              <p className="text-xs text-slate-400 font-mono">{row.driverPhone}</p>
            )}
          </div>
        ) : (
          <span className="text-xs text-slate-400 italic">Təyin olunmayıb</span>
        ),
    },
    {
      header: 'Marşrut',
      accessor: (row) => (
        <span className="font-medium text-slate-800 dark:text-slate-200">{row.route}</span>
      ),
    },
    {
      header: 'Çatdırılma Haqqı',
      accessor: (row) => (
        <span className="font-bold text-purple-600 dark:text-purple-450">
          {Number(row.totalAmount).toFixed(2)} ₼
        </span>
      ),
    },
    {
      header: 'Status',
      accessor: (row) => renderStatusBadge(row.status),
    },
    {
      header: 'Tarix',
      accessor: (row) => (
        <span className="text-xs text-slate-500 whitespace-nowrap">
          {new Date(row.createdAt).toLocaleDateString('az-AZ', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </span>
      ),
    },
    {
      header: 'Əməliyyatlar',
      accessor: (row) => (
        <div className="flex items-center space-x-1.5" onClick={(e) => e.stopPropagation()}>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setSelectedPackageUid(row.uid)}
            title="Detallara bax"
            className="h-8 px-2.5 text-xs"
          >
            <Eye className="h-3.5 w-3.5 mr-1" />
            Bax
          </Button>
          {row.status !== 'CANCELLED' && row.status !== 'REFUNDED' && (
            <Button
              size="sm"
              variant="danger"
              onClick={() =>
                setCancelModalTarget({
                  uid: row.uid,
                  refNumber: row.referenceNumber,
                })
              }
              title="Bağlamanı ləğv et"
              className="h-8 px-2.5 text-xs bg-red-50 text-red-600 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-400 dark:hover:bg-red-900/50 border-red-200 dark:border-red-800/50"
            >
              <Ban className="h-3.5 w-3.5 mr-1" />
              Ləğv
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
            <Package className="h-7 w-7 text-purple-600 dark:text-purple-450" />
            Bağlama Çatdırılmaları (U-Send)
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Şəhərlərarası və daxili poçt/bağlama daşımalarının izlənməsi və idarəsi
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/ocm/package-pricing">
            <Button
              size="sm"
              className="flex items-center gap-1.5 bg-purple-600 hover:bg-purple-700 text-white"
            >
              <Calculator className="h-4 w-4" />
              Qiymət Tənzimləmələri & Kalkulyator
            </Button>
          </Link>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              refetch();
              queryClient.invalidateQueries({ queryKey: ['ocm-order-stats'] });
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
              Ümumi Bağlamalar
            </span>
            <div className="p-2 rounded-lg bg-purple-50 text-purple-600 dark:bg-purple-950/60 dark:text-purple-400">
              <Package className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-slate-100">
              {isLoadingStats ? '...' : stats?.totalPackages ?? 0}
            </span>
            <span className="text-xs text-slate-400">bağlama</span>
          </div>
        </Card>

        <Card className="p-4 border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Tamamlanan Bağlamalar
            </span>
            <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-black text-slate-900 dark:text-slate-100">
              {isLoadingStats ? '...' : stats?.completedPackages ?? 0}
            </span>
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-full">
              Çatdırıldı
            </span>
          </div>
        </Card>

        <Card className="p-4 border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Daşıma Şəbəkəsi
            </span>
            <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <Truck className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-slate-100">
              U-Send
            </span>
            <span className="text-xs text-slate-400">Express Çatdırılma</span>
          </div>
        </Card>

        <Card className="p-4 border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Ləğv Faizi (Ümumi)
            </span>
            <div className="p-2 rounded-lg bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
              <TrendingDown className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-black text-slate-900 dark:text-slate-100">
              {isLoadingStats ? '...' : `${stats?.cancellationRatePercent ?? 0}%`}
            </span>
            <span className="text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 px-2 py-0.5 rounded-full">
              Ləğvlər
            </span>
          </div>
        </Card>
      </div>

      {/* Filter Section */}
      <Card className="p-5 border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3.5">
          {/* Status Filter */}
          <div>
            <label className="block text-xs font-medium text-slate-650 dark:text-slate-350 mb-1.5">
              Status
            </label>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as OrderStatus | '');
                setPage(0);
              }}
              className="w-full h-10 px-3 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg text-sm text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
            >
              <option value="">Hamısı (Bütün Statuslar)</option>
              <option value="DELIVERED">DELIVERED (Çatdırılıb)</option>
              <option value="COMPLETED">COMPLETED (Tamamlanıb)</option>
              <option value="IN_TRANSIT">IN_TRANSIT (Yoldadır / Daşınır)</option>
              <option value="ACTIVE">ACTIVE (Aktiv)</option>
              <option value="PAID">PAID (Ödənilib)</option>
              <option value="PENDING_PAYMENT">PENDING_PAYMENT (Gözləyir)</option>
              <option value="CANCELLED">CANCELLED (Ləğv olunub)</option>
              <option value="REFUNDED">REFUNDED (Geri qaytarılıb)</option>
            </select>
          </div>

          {/* Date From */}
          <div>
            <label className="block text-xs font-medium text-slate-650 dark:text-slate-350 mb-1.5">
              Başlanğıc Tarix
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(0);
              }}
              className="w-full h-10 px-3 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg text-sm text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
            />
          </div>

          {/* Date To */}
          <div>
            <label className="block text-xs font-medium text-slate-650 dark:text-slate-350 mb-1.5">
              Son Tarix
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(0);
              }}
              className="w-full h-10 px-3 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg text-sm text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
            />
          </div>

          {/* Reset Filters */}
          <div className="flex items-end">
            <Button
              variant="secondary"
              className="w-full h-10"
              onClick={() => {
                setStatus('');
                setSearch('');
                setDateFrom('');
                setDateTo('');
                setPage(0);
              }}
            >
              Filterləri Sıfırla
            </Button>
          </div>
        </div>
      </Card>

      {/* Packages Table */}
      <DataTable
        columns={columns}
        data={packagesData?.content || []}
        isLoading={isLoading}
        error={error ? 'Bağlamalar yüklənərkən xəta baş verdi' : null}
        page={page}
        totalPages={packagesData?.totalPages || 1}
        onPageChange={setPage}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(0);
        }}
        searchPlaceholder="Bağlama No, Göndərən adı və ya telefon ilə axtar..."
        onRowClick={(row) => setSelectedPackageUid(row.uid)}
      />

      {/* DETAIL DRAWER */}
      {selectedPackageUid && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 h-full min-h-screen shadow-2xl flex flex-col border-l border-slate-200 dark:border-slate-800 animate-in slide-in-from-right duration-200">
            {/* Header */}
            <div className="p-6 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between sticky top-0 bg-white dark:bg-slate-900 z-10">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-purple-50 text-purple-600 dark:bg-purple-950/60 dark:text-purple-400">
                  <Package className="h-6 w-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                      {packageDetail?.referenceNumber || selectedPackageUid}
                    </h2>
                    {packageDetail && renderStatusBadge(packageDetail.status)}
                  </div>
                  <p className="text-xs text-slate-400 font-mono mt-0.5">
                    UID: {selectedPackageUid}
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  setSelectedPackageUid(null);
                  setActiveTab('details');
                }}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-slate-200 dark:border-slate-800 px-6 bg-slate-50 dark:bg-slate-950/50">
              <button
                onClick={() => setActiveTab('details')}
                className={`py-3 px-4 text-xs font-semibold border-b-2 transition-all flex items-center gap-1.5 ${
                  activeTab === 'details'
                    ? 'border-purple-600 text-purple-600 dark:border-purple-450 dark:text-purple-450'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <FileText className="h-4 w-4" />
                Bağlama Təfərrüatları
              </button>
              <button
                onClick={() => setActiveTab('timeline')}
                className={`py-3 px-4 text-xs font-semibold border-b-2 transition-all flex items-center gap-1.5 ${
                  activeTab === 'timeline'
                    ? 'border-purple-600 text-purple-600 dark:border-purple-450 dark:text-purple-450'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Clock className="h-4 w-4" />
                Status Tarixçəsi ({packageDetail?.timeline?.length || 0})
              </button>
              <button
                onClick={() => setActiveTab('notes')}
                className={`py-3 px-4 text-xs font-semibold border-b-2 transition-all flex items-center gap-1.5 ${
                  activeTab === 'notes'
                    ? 'border-purple-600 text-purple-600 dark:border-purple-450 dark:text-purple-450'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <MessageSquare className="h-4 w-4" />
                Admin Qeydləri ({packageDetail?.adminNotes?.length || 0})
              </button>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {isLoadingDetail ? (
                <div className="flex flex-col items-center justify-center py-20 space-y-3">
                  <RefreshCw className="h-8 w-8 text-purple-500 animate-spin" />
                  <p className="text-sm text-slate-400">Bağlama məlumatları yüklənir...</p>
                </div>
              ) : packageDetail ? (
                <>
                  {activeTab === 'details' && (
                    <div className="space-y-6">
                      {packageDetail.status === 'CANCELLED' && (
                        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300 space-y-1">
                          <div className="flex items-center gap-2 font-bold text-sm">
                            <XCircle className="h-4 w-4 text-red-600 dark:text-red-400" />
                            Bağlama daşınması ləğv edilmişdir
                          </div>
                          {packageDetail.cancelReason && (
                            <p className="text-xs">
                              <span className="font-semibold">Səbəb:</span>{' '}
                              {packageDetail.cancelReason}
                            </p>
                          )}
                          {packageDetail.cancelledAt && (
                            <p className="text-[11px] text-red-500 dark:text-red-400">
                              Tarix: {new Date(packageDetail.cancelledAt).toLocaleString('az-AZ')}
                            </p>
                          )}
                        </div>
                      )}

                      {/* Sender & Recipient / Driver Grid */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-2">
                          <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-wider">
                            <User className="h-4 w-4 text-purple-600" />
                            Göndərən (Müştəri)
                          </div>
                          <p className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                            {packageDetail.customerName}
                          </p>
                          <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 font-mono">
                            <Phone className="h-3.5 w-3.5 text-slate-400" />
                            {packageDetail.customerPhone}
                          </div>
                        </div>

                        <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-2">
                          <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-wider">
                            <Truck className="h-4 w-4 text-blue-600" />
                            Daşıyıcı Sürücü
                          </div>
                          {packageDetail.driverName ? (
                            <>
                              <p className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                                {packageDetail.driverName}
                              </p>
                              {packageDetail.driverPhone && (
                                <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 font-mono">
                                  <Phone className="h-3.5 w-3.5 text-slate-400" />
                                  {packageDetail.driverPhone}
                                </div>
                              )}
                            </>
                          ) : (
                            <p className="text-xs text-slate-400 italic py-2">
                              Kuryer/Sürücü təyin olunmayıb
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Package Specifications & Route */}
                      <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-3">
                        <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-wider">
                          <MapPin className="h-4 w-4 text-emerald-600" />
                          Çatdırılma və Bağlama Xüsusiyyətləri
                        </div>

                        <div className="flex items-center justify-between py-2 border-b border-slate-200/60 dark:border-slate-800">
                          <span className="text-xs text-slate-500">Marşrut:</span>
                          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {packageDetail.route}
                          </span>
                        </div>

                        {packageDetail.orderDetails?.recipientName && (
                          <div className="flex items-center justify-between py-1.5 border-b border-slate-200/60 dark:border-slate-800">
                            <span className="text-xs text-slate-500">Qəbul Edən:</span>
                            <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                              {packageDetail.orderDetails.recipientName}{' '}
                              {packageDetail.orderDetails.recipientPhone &&
                                `(${packageDetail.orderDetails.recipientPhone})`}
                            </span>
                          </div>
                        )}

                        {packageDetail.orderDetails?.packageWeight && (
                          <div className="flex items-center justify-between py-1.5 border-b border-slate-200/60 dark:border-slate-800">
                            <span className="text-xs text-slate-500">Bağlama Çəkisi:</span>
                            <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1">
                              <Scale className="h-3.5 w-3.5 text-purple-500" />
                              {packageDetail.orderDetails.packageWeight} kq
                            </span>
                          </div>
                        )}

                        {packageDetail.orderDetails?.packageDescription && (
                          <div className="flex items-center justify-between py-1.5 border-b border-slate-200/60 dark:border-slate-800">
                            <span className="text-xs text-slate-500">Təsvir:</span>
                            <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                              {packageDetail.orderDetails.packageDescription}
                            </span>
                          </div>
                        )}

                        <div className="flex items-center justify-between pt-2">
                          <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            Çatdırılma Haqqı:
                          </span>
                          <span className="text-lg font-black text-purple-600 dark:text-purple-450">
                            {Number(packageDetail.totalAmount).toFixed(2)} ₼
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {activeTab === 'timeline' && (
                    <div className="space-y-4">
                      {packageDetail.timeline && packageDetail.timeline.length > 0 ? (
                        <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-800">
                          {packageDetail.timeline.map((item, idx) => (
                            <div key={idx} className="relative">
                              <div className="absolute -left-[23px] top-1 h-4 w-4 rounded-full border-2 border-purple-500 bg-white dark:bg-slate-900" />
                              <div className="bg-slate-50 dark:bg-slate-950/60 p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-1">
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-bold font-mono text-purple-600 dark:text-purple-400">
                                    {item.toStatus}
                                  </span>
                                  <span className="text-[11px] text-slate-400">
                                    {new Date(item.changedAt).toLocaleString('az-AZ')}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-600 dark:text-slate-300">
                                  {item.reason || 'Status dəyişikliyi'}
                                </p>
                                <p className="text-[10px] text-slate-400">
                                  Dəyişən: {item.changedByName}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="py-12 text-center text-slate-400 text-sm">
                          Hələlik status dəyişikliyi qeydə alınmayıb
                        </div>
                      )}
                    </div>
                  )}

                  {activeTab === 'notes' && (
                    <div className="space-y-4">
                      <form onSubmit={handleAddNoteSubmit} className="space-y-2">
                        <label className="block text-xs font-bold text-slate-600 dark:text-slate-400">
                          Yeni Daxili Admin Qeydi
                        </label>
                        <textarea
                          value={newNote}
                          onChange={(e) => setNewNote(e.target.value)}
                          placeholder="Bağlama ilə bağlı daxili qeydinizi yazın..."
                          rows={2}
                          className="w-full p-2.5 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                        />
                        <div className="flex justify-end">
                          <Button
                            size="sm"
                            type="submit"
                            disabled={!newNote.trim() || addNoteMutation.isPending}
                            className="flex items-center gap-1.5 text-xs bg-purple-600 hover:bg-purple-700 text-white"
                          >
                            <Send className="h-3.5 w-3.5" />
                            {addNoteMutation.isPending ? 'Əlavə edilir...' : 'Qeyd Əlavə Et'}
                          </Button>
                        </div>
                      </form>

                      <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                        {packageDetail.adminNotes && packageDetail.adminNotes.length > 0 ? (
                          packageDetail.adminNotes.map((note) => (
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
                            Hələlik admin qeydi yoxdur
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </>
              ) : null}
            </div>

            {/* Footer */}
            {packageDetail && (
              <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between">
                {packageDetail.status !== 'CANCELLED' && packageDetail.status !== 'REFUNDED' ? (
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() =>
                      setCancelModalTarget({
                        uid: packageDetail.uid,
                        refNumber: packageDetail.referenceNumber,
                      })
                    }
                    className="flex items-center gap-1.5"
                  >
                    <Ban className="h-4 w-4" />
                    Bağlamanı Ləğv Et
                  </Button>
                ) : (
                  <span className="text-xs text-slate-400 font-medium">Bağlama ləğv olunub</span>
                )}

                <Button variant="secondary" size="sm" onClick={() => setSelectedPackageUid(null)}>
                  Bağla
                </Button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* CANCEL MODAL */}
      {cancelModalTarget && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5 text-red-600 dark:text-red-400 font-bold">
                <AlertCircle className="h-5 w-5" />
                <span>Bağlama Daşınmasını Ləğv Et</span>
              </div>
              <button
                onClick={() => setCancelModalTarget(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400">
              <span className="font-bold text-slate-900 dark:text-slate-100">
                {cancelModalTarget.refNumber}
              </span>{' '}
              nömrəli bağlama sifarişini ləğv etmək istədiyinizdən əminsiniz?
            </p>

            <form onSubmit={handleCancelSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Ləğv Səbəbi *
                </label>
                <textarea
                  required
                  rows={3}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Göndərən imtina etdi / çatdırılma mümkün olmadı və s."
                  className="w-full p-3 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setCancelModalTarget(null)}
                >
                  İmtina
                </Button>
                <Button
                  type="submit"
                  variant="danger"
                  size="sm"
                  disabled={!cancelReason.trim() || cancelMutation.isPending}
                >
                  {cancelMutation.isPending ? 'Ləğv edilir...' : 'Bəli, Ləğv Et'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Packages;
