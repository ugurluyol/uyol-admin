import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { driversApi } from '../../api/drivers.api';
import { reviewsApi } from '../../api/reviews.api';
import { usersApi } from '../../api/users.api';
import {
  X,
  User,
  Shield,
  CreditCard,
  Car,
  Star,
  Image as ImageIcon,
  Ban,
  Unlock,
  Trash2,
  AlertTriangle,
  Route,
  CheckCircle,
  Clock,
  FileText,
  ExternalLink,
} from 'lucide-react';
import Skeleton from '../../components/ui/Skeleton';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { WhatsAppIcon } from '../../components/icons/WhatsAppIcon';
import { getWhatsAppUrl } from '../../utils/whatsapp';
import { AdminDriverTripStatus } from '../../types/driver';

export type DriverDetailsTab = 'info' | 'cars' | 'trips' | 'reviews';

interface DeletedDriverMeta {
  deleted?: boolean;
  deletedAt?: string;
  deletedReason?: string;
  deletedBy?: string;
  fullName?: string;
  email?: string;
  phoneNumber?: string;
}

interface DriverDetailsModalProps {
  isOpen: boolean;
  driverId: string;
  onClose: () => void;
  initialBalance?: number | null;
  initialTab?: DriverDetailsTab;
  deletedMeta?: DeletedDriverMeta;
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

function resolveMediaUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (API_BASE) {
    return trimmed.startsWith('/') ? `${API_BASE}${trimmed}` : `${API_BASE}/${trimmed}`;
  }
  return trimmed;
}

function formatDateTime(isoString?: string): string {
  if (!isoString) return '—';
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return isoString;
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    return `${day}.${month}.${year}, ${hours}:${minutes}`;
  } catch {
    return isoString;
  }
}

export const DriverDetailsModal: React.FC<DriverDetailsModalProps> = ({
  isOpen,
  driverId,
  onClose,
  initialBalance,
  initialTab = 'info',
  deletedMeta,
}) => {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { user: currentUser } = useAuth();
  const isSuperAdmin = currentUser?.roles?.includes('SUPER_ADMIN');

  const [activeTab, setActiveTab] = useState<DriverDetailsTab>(initialTab);
  const [tripsPage, setTripsPage] = useState(0);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setTripsPage(0);
    }
  }, [isOpen, driverId, initialTab]);

  // Local state for driver balance
  const [balance, setBalance] = useState<number | null | undefined>(initialBalance);
  const [isBalanceModalOpen, setIsBalanceModalOpen] = useState(false);
  const [amountInput, setAmountInput] = useState('');
  const [operationType, setOperationType] = useState<'TOP_UP' | 'DEDUCT' | 'SET'>('TOP_UP');

  // Query Full Driver Profile & Archived Details
  const { data, isLoading, error } = useQuery({
    queryKey: ['driver-full-details', driverId],
    queryFn: () => driversApi.getDriverDetails(driverId),
    enabled: isOpen && !!driverId,
    retry: 1,
  });

  useEffect(() => {
    if (data?.balance !== undefined) {
      setBalance(data.balance);
    } else {
      setBalance(initialBalance);
    }
  }, [data?.balance, initialBalance]);

  // Query Driver Trip History
  const {
    data: tripsData,
    isLoading: isLoadingTrips,
    error: tripsError,
  } = useQuery({
    queryKey: ['driver-trips', driverId, tripsPage],
    queryFn: () => driversApi.getDriverTrips(driverId, { page: tripsPage, size: 20 }),
    enabled: isOpen && !!driverId,
    retry: 1,
  });

  // Query User Account details for blocking/unblocking state (active drivers)
  const { data: userProfile, isLoading: isLoadingUserProfile } = useQuery({
    queryKey: ['user-profile', driverId],
    queryFn: () => usersApi.getUserById(driverId),
    enabled: isOpen && !!driverId && !deletedMeta?.deleted && !data?.deleted,
    retry: 1,
  });

  // Query Driver Reviews from Admin Reviews endpoint
  const { data: adminReviewsData, isLoading: isLoadingReviews } = useQuery({
    queryKey: ['driver-reviews-from-admin', driverId],
    queryFn: () =>
      reviewsApi.getReviews({
        page: 0,
        size: 100,
        driverId,
      }),
    enabled: isOpen && !!driverId,
    retry: 1,
  });

  const reviewsList = adminReviewsData?.content || [];
  const totalReviews = reviewsList.length;
  const countByRating = { '5': 0, '4': 0, '3': 0, '2': 0, '1': 0 };
  let sumRating = 0;
  const topTags: Record<string, number> = {};

  reviewsList.forEach((rev) => {
    const r = String(rev.rating) as '1' | '2' | '3' | '4' | '5';
    if (countByRating[r] !== undefined) {
      countByRating[r]++;
    }
    sumRating += rev.rating;
    if (rev.tags && Array.isArray(rev.tags)) {
      rev.tags.forEach((tag) => {
        topTags[tag] = (topTags[tag] || 0) + 1;
      });
    }
  });

  const averageRating = totalReviews > 0 ? sumRating / totalReviews : 0;

  const updateBalanceMutation = useMutation({
    mutationFn: () =>
      driversApi.updateBalance(driverId, {
        amount: Number(amountInput),
        operationType,
      }),
    onSuccess: () => {
      const amt = Number(amountInput);
      let newBal = balance || 0;
      if (operationType === 'SET') newBal = amt;
      else if (operationType === 'TOP_UP') newBal += amt;
      else if (operationType === 'DEDUCT') newBal -= amt;

      setBalance(newBal);
      toast('success', 'Sürücünün balansı uğurla yeniləndi.');
      queryClient.invalidateQueries({ queryKey: ['drivers'] });
      queryClient.invalidateQueries({ queryKey: ['driver-full-details', driverId] });
      setIsBalanceModalOpen(false);
      setAmountInput('');
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Balans yenilənərkən xəta baş verdi');
    },
  });

  const blockMutation = useMutation({
    mutationFn: () => usersApi.blockUser(driverId),
    onSuccess: () => {
      toast('success', 'Sürücü uğurla bloklandı.');
      queryClient.invalidateQueries({ queryKey: ['user-profile', driverId] });
      queryClient.invalidateQueries({ queryKey: ['driver-full-details', driverId] });
      queryClient.invalidateQueries({ queryKey: ['drivers'] });
    },
    onError: (err: any) => {
      toast('error', `Bloklama xətası: ${err.message || 'Bilinməyən xəta'}`);
    },
  });

  const unblockMutation = useMutation({
    mutationFn: () => usersApi.unblockUser(driverId),
    onSuccess: () => {
      toast('success', 'Sürücü uğurla aktivləşdirildi (blokdan çıxarıldı).');
      queryClient.invalidateQueries({ queryKey: ['user-profile', driverId] });
      queryClient.invalidateQueries({ queryKey: ['driver-full-details', driverId] });
      queryClient.invalidateQueries({ queryKey: ['drivers'] });
    },
    onError: (err: any) => {
      toast('error', `Aktivləşdirmə xətası: ${err.message || 'Bilinməyən xəta'}`);
    },
  });

  const deleteDriverMutation = useMutation({
    mutationFn: (reason?: string) => driversApi.deleteDriver(driverId, reason),
    onSuccess: () => {
      toast('success', 'Sürücü hesabı arxivləndi və aktiv reysləri ləğv edildi.');
      queryClient.invalidateQueries({ queryKey: ['drivers'] });
      queryClient.invalidateQueries({ queryKey: ['deletedAccounts'] });
      queryClient.invalidateQueries({ queryKey: ['deletedUsers'] });
      queryClient.invalidateQueries({ queryKey: ['driver-full-details', driverId] });
      onClose();
    },
    onError: (err: any) => {
      toast('error', `Silmə xətası: ${err.message || 'Bilinməyən xəta'}`);
    },
  });

  const handleBalanceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!amountInput || isNaN(Number(amountInput)) || Number(amountInput) <= 0) {
      toast('error', 'Düzgün məbləğ daxil edin (sıfırdan böyük)');
      return;
    }
    updateBalanceMutation.mutate();
  };

  const renderStars = (count: number) => (
    <div className="flex items-center space-x-0.5 text-amber-500">
      {[...Array(5)].map((_, i) => (
        <Star
          key={i}
          className={`h-3 w-3 ${i < count ? 'fill-current' : 'text-slate-200 dark:text-slate-800'}`}
        />
      ))}
    </div>
  );

  if (!isOpen) return null;

  const isDeleted = Boolean(data?.deleted ?? deletedMeta?.deleted);
  const displayName =
    data?.fullName ||
    `${data?.firstName || ''} ${data?.lastName || ''}`.trim() ||
    deletedMeta?.fullName ||
    'Daxil edilməyib';
  const displayEmail = data?.email || userProfile?.email || deletedMeta?.email;
  const displayPhone = data?.phoneNumber || userProfile?.phoneNumber || deletedMeta?.phoneNumber;
  const deletedAt = data?.deletedAt || deletedMeta?.deletedAt;
  const deletedReason = data?.deletedReason || deletedMeta?.deletedReason;
  const deletedBy = data?.deletedBy || deletedMeta?.deletedBy;

  const cars = data?.cars || [];
  const trips = tripsData?.content || [];
  const totalTripsCount = tripsData?.totalElements ?? trips.length;

  const documents = [
    { label: 'Sürücülük vəsiqəsi (Ön)', url: resolveMediaUrl(data?.driverLicenseFront) },
    { label: 'Sürücülük vəsiqəsi (Arxa)', url: resolveMediaUrl(data?.driverLicenseBack) },
    { label: 'Şəxsiyyət vəsiqəsi', url: resolveMediaUrl(data?.identityCard) },
    { label: 'Məhkumluq arayışı', url: resolveMediaUrl(data?.criminalRecord) },
    { label: 'Selfie foto', url: resolveMediaUrl(data?.selfPhoto) },
    { label: 'Texniki pasport (Ön)', url: resolveMediaUrl(data?.registrationCertificateFront) },
    { label: 'Texniki pasport (Arxa)', url: resolveMediaUrl(data?.registrationCertificateBack) },
    { label: 'Texniki baxış şəhadətnaməsi', url: resolveMediaUrl(data?.inspectionCertificate) },
  ].filter((doc): doc is { label: string; url: string } => Boolean(doc.url));

  const renderTripStatusBadge = (status?: AdminDriverTripStatus) => {
    switch (status) {
      case 'COMPLETED':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
            <CheckCircle className="h-3 w-3 mr-1" />
            Tamamlandı
          </span>
        );
      case 'CANCELLED':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
            <Ban className="h-3 w-3 mr-1" />
            Ləğv edildi
          </span>
        );
      case 'PUBLISHED':
        return <Badge variant="info">Aktiv / Yayımda</Badge>;
      case 'DRAFT':
        return <Badge variant="slate">Qaralama</Badge>;
      default:
        return <Badge variant="slate">{status || '—'}</Badge>;
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        {/* Backdrop */}
        <div onClick={onClose} className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" />

        {/* Modal Dialog */}
        <div className="relative w-full max-w-4xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden animate-zoom-in flex flex-col max-h-[90vh]">
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-150 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <Car className="h-5 w-5 text-brand-500" />
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Sürücü Məlumatları
              </h3>
              {isDeleted && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                  Silinib (Arxiv)
                </span>
              )}
            </div>
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-slate-655 dark:hover:text-slate-250 focus:outline-none"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Deletion Audit Banner */}
          {isDeleted && (
            <div className="px-6 py-3.5 bg-rose-50/80 dark:bg-rose-950/25 border-b border-rose-100 dark:border-rose-900/40">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <div className="flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-rose-900 dark:text-rose-300 uppercase tracking-wide">
                      Silinmə Səbəbi:
                    </span>
                    <span className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                      {deletedReason || 'Səbəb qeyd edilməyib'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
                    <span>
                      <strong>Silinmə Tarixi:</strong> {formatDateTime(deletedAt)}
                    </span>
                    <span>
                      <strong>Silən Tərəf:</strong>{' '}
                      <Badge variant={deletedBy === 'ADMIN' ? 'warning' : 'slate'}>
                        {deletedBy || 'DRIVER'}
                      </Badge>
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Sticky Tab Switcher */}
          <div className="flex border-b border-slate-150 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/20 overflow-x-auto">
            <button
              type="button"
              className={`flex-1 min-w-[140px] py-3 px-3 text-xs sm:text-sm font-bold border-b-2 transition-colors flex items-center justify-center gap-1.5 ${
                activeTab === 'info'
                  ? 'border-brand-500 text-brand-600'
                  : 'border-transparent text-slate-500 hover:text-slate-750 dark:hover:text-slate-300'
              }`}
              onClick={() => setActiveTab('info')}
            >
              <User className="h-4 w-4" />
              <span>Profil & Sənədlər</span>
            </button>
            <button
              type="button"
              className={`flex-1 min-w-[140px] py-3 px-3 text-xs sm:text-sm font-bold border-b-2 transition-colors flex items-center justify-center gap-1.5 ${
                activeTab === 'cars'
                  ? 'border-brand-500 text-brand-600'
                  : 'border-transparent text-slate-500 hover:text-slate-750 dark:hover:text-slate-300'
              }`}
              onClick={() => setActiveTab('cars')}
            >
              <Car className="h-4 w-4" />
              <span>Avtomobillər ({cars.length})</span>
            </button>
            <button
              type="button"
              className={`flex-1 min-w-[140px] py-3 px-3 text-xs sm:text-sm font-bold border-b-2 transition-colors flex items-center justify-center gap-1.5 ${
                activeTab === 'trips'
                  ? 'border-brand-500 text-brand-600'
                  : 'border-transparent text-slate-500 hover:text-slate-750 dark:hover:text-slate-300'
              }`}
              onClick={() => setActiveTab('trips')}
            >
              <Route className="h-4 w-4" />
              <span>Gedişlər ({totalTripsCount})</span>
            </button>
            <button
              type="button"
              className={`flex-1 min-w-[140px] py-3 px-3 text-xs sm:text-sm font-bold border-b-2 transition-colors flex items-center justify-center gap-1.5 ${
                activeTab === 'reviews'
                  ? 'border-brand-500 text-brand-600'
                  : 'border-transparent text-slate-500 hover:text-slate-750 dark:hover:text-slate-300'
              }`}
              onClick={() => setActiveTab('reviews')}
            >
              <Star className="h-4 w-4" />
              <span>Rəylər ({totalReviews})</span>
            </button>
          </div>

          {/* Body content */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {activeTab === 'trips' ? (
              /* TRIPS HISTORY TAB */
              <div className="space-y-4 animate-fade-in">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <p>
                    Sürücünün tamamlanmış (COMPLETED), ləğv edilmiş (CANCELLED) və aktiv səfərlər tarixçəsi:
                  </p>
                  <span className="font-semibold">{totalTripsCount} səfər</span>
                </div>

                {isLoadingTrips ? (
                  <div className="space-y-3">
                    <Skeleton className="h-20 w-full rounded-xl" />
                    <Skeleton className="h-20 w-full rounded-xl" />
                    <Skeleton className="h-20 w-full rounded-xl" />
                  </div>
                ) : tripsError ? (
                  <div className="text-center py-8 text-red-500 text-sm">
                    Səfərlər yüklənə bilmədi: {(tripsError as any)?.message || 'Xəta'}
                  </div>
                ) : trips.length === 0 ? (
                  <div className="text-center py-12 px-4 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl bg-slate-50/50 dark:bg-slate-950/50">
                    <Route className="h-10 w-10 mx-auto text-slate-300 dark:text-slate-600 mb-2" />
                    <h4 className="text-sm font-bold text-slate-700 dark:text-slate-300">
                      Səfər tarixçəsi boşdur
                    </h4>
                    <p className="text-xs text-slate-400 mt-1">
                      Bu sürücü üzrə qeydə alınmış səfər tapılmadı.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {trips.map((trip) => {
                      const isCancelled = trip.status === 'CANCELLED';
                      const isCompleted = trip.status === 'COMPLETED';
                      const occupiedSeats =
                        typeof trip.totalSeats === 'number' && typeof trip.availableSeats === 'number'
                          ? Math.max(0, trip.totalSeats - trip.availableSeats)
                          : undefined;

                      return (
                        <div
                          key={trip.tripId}
                          className={`p-4 rounded-xl border transition-all ${
                            isCancelled
                              ? 'bg-rose-50/40 dark:bg-rose-950/10 border-rose-200/60 dark:border-rose-900/40'
                              : isCompleted
                              ? 'bg-emerald-50/30 dark:bg-emerald-950/10 border-emerald-200/50 dark:border-emerald-900/30'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-2">
                                <Route className="h-4 w-4 text-brand-500 shrink-0" />
                                <span className="font-bold text-sm text-slate-900 dark:text-slate-100">
                                  {trip.route || 'Marşrut göstərilməyib'}
                                </span>
                              </div>
                              <p className="text-[11px] font-mono text-slate-400">
                                ID: {trip.tripId}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              {renderTripStatusBadge(trip.status)}
                              {typeof trip.price === 'number' && (
                                <span className="font-mono font-bold text-sm text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 rounded-lg">
                                  {trip.price.toFixed(2)} AZN
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-slate-600 dark:text-slate-400">
                            <div className="flex items-center gap-1.5">
                              <Clock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                              <span>
                                <strong>Çıxış:</strong> {formatDateTime(trip.departureTime)}
                              </span>
                            </div>
                            <div>
                              <strong>Sərnişin / Yer:</strong>{' '}
                              {typeof trip.totalSeats === 'number'
                                ? `${occupiedSeats ?? 0} / ${trip.totalSeats} yer`
                                : '—'}
                            </div>
                            <div>
                              <strong>Avtomobil:</strong>{' '}
                              {trip.carModel || trip.carPlate
                                ? `${trip.carModel || ''} ${trip.carPlate ? `(${trip.carPlate})` : ''}`.trim()
                                : '—'}
                            </div>
                          </div>

                          {isCancelled && (trip.cancelReason || trip.cancelledAt) && (
                            <div className="mt-2.5 pt-2.5 border-t border-rose-200/50 dark:border-rose-900/30 text-xs text-rose-700 dark:text-rose-300 flex flex-wrap items-center justify-between gap-2">
                              <span>
                                <strong>Ləğv səbəbi:</strong> {trip.cancelReason || 'Qeyd edilməyib'}
                              </span>
                              {trip.cancelledAt && (
                                <span className="text-rose-500">
                                  {formatDateTime(trip.cancelledAt)}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {(tripsData?.totalPages ?? 1) > 1 && (
                      <div className="flex items-center justify-end gap-2 pt-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={tripsPage === 0}
                          onClick={() => setTripsPage((p) => Math.max(0, p - 1))}
                        >
                          Əvvəlki
                        </Button>
                        <span className="text-xs text-slate-500">
                          {tripsPage + 1} / {tripsData?.totalPages ?? 1}
                        </span>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={tripsPage + 1 >= (tripsData?.totalPages ?? 1)}
                          onClick={() => setTripsPage((p) => p + 1)}
                        >
                          Sonrakı
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : isLoading ? (
              <div className="space-y-4">
                <div className="flex items-center space-x-4">
                  <Skeleton className="h-16 w-16 rounded-full" />
                  <div className="space-y-2 flex-1">
                    <Skeleton className="h-5 w-1/3" />
                    <Skeleton className="h-4 w-1/4" />
                  </div>
                </div>
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-32 w-full" />
              </div>
            ) : error ? (
              <div className="text-center py-8 text-red-500 space-y-2">
                <p className="font-semibold text-base">Ətraflı məlumat yüklənə bilmədi</p>
                <p className="text-xs text-slate-400">
                  {(error as any).message || 'API endpoint mövcud deyil və ya xəta baş verdi'}
                </p>
              </div>
            ) : data ? (
              activeTab === 'info' ? (
                /* INFO & DOCUMENTS TAB */
                <div className="space-y-6 animate-fade-in">
                  {/* Profile Card Summary */}
                  <div className="flex flex-col sm:flex-row items-center sm:items-start justify-between gap-4 p-4 bg-slate-50 dark:bg-slate-950 rounded-2xl border border-slate-100 dark:border-slate-800/40">
                    <div className="flex flex-col sm:flex-row items-center sm:items-start space-y-3 sm:space-y-0 sm:space-x-5">
                      <div className="h-16 w-16 rounded-full bg-brand-100 text-brand-600 dark:bg-brand-950 dark:text-brand-400 flex items-center justify-center font-bold text-2xl border border-brand-200/50 overflow-hidden shrink-0">
                        {resolveMediaUrl(data.profilePictureUrl || data.selfPhoto) ? (
                          <img
                            src={resolveMediaUrl(data.profilePictureUrl || data.selfPhoto)}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          displayName?.[0]?.toUpperCase() || 'S'
                        )}
                      </div>
                      <div className="text-center sm:text-left space-y-1">
                        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                          <h4 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                            {displayName}
                          </h4>
                          {data.deleted ? (
                            <Badge variant="danger">Silinib</Badge>
                          ) : data.accountLocked ? (
                            <Badge variant="danger">Bloklanıb</Badge>
                          ) : (
                            <Badge variant={data.active ? 'success' : 'warning'}>
                              {data.active ? 'Aktiv' : 'Deaktiv'}
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-slate-400">
                          Sürücü UID: <span className="font-mono select-all">{data.uid}</span>
                        </p>
                        {data.createdAt && (
                          <p className="text-xs text-slate-500">
                            Qeydiyyat tarixi: {formatDateTime(data.createdAt)}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Data Segment Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Personal & Contact Info */}
                    <div className="space-y-3 p-4 border border-slate-200/50 dark:border-slate-800/60 rounded-xl">
                      <h5 className="font-bold text-sm text-slate-900 dark:text-slate-100 border-b border-slate-100 dark:border-slate-850 pb-2 uppercase tracking-wide">
                        Şəxsi və Əlaqə Məlumatları
                      </h5>
                      <div className="space-y-2.5 text-sm text-slate-700 dark:text-slate-350">
                        <div>
                          <span className="font-semibold mr-1.5">Ad / Soyad:</span>
                          {data.firstName || data.lastName
                            ? `${data.firstName || ''} ${data.lastName || ''}`.trim()
                            : displayName}
                        </div>
                        <div>
                          <span className="font-semibold mr-1.5">E-poçt:</span>
                          {displayEmail || 'Daxil edilməyib'}
                        </div>
                        <div className="flex items-center">
                          <span className="font-semibold mr-1.5">Telefon:</span>
                          {displayPhone ? (
                            <div className="flex items-center space-x-1.5 font-mono">
                              <span>{displayPhone}</span>
                              <a
                                href={getWhatsAppUrl(displayPhone, 'Salam, U-Yol platformasından yazırıq.')}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="WhatsApp ilə Əlaqə"
                                className="p-1 text-emerald-600 hover:text-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 rounded-md transition-colors"
                              >
                                <WhatsAppIcon className="h-4 w-4" />
                              </a>
                            </div>
                          ) : (
                            'Daxil edilməyib'
                          )}
                        </div>
                        <div>
                          <span className="font-semibold mr-1.5">FİN Kod:</span>
                          <span className="font-mono">{data.finCode || data.pinCode || 'Daxil edilməyib'}</span>
                        </div>
                      </div>
                    </div>

                    {/* Driver License & Status */}
                    <div className="space-y-3 p-4 border border-slate-200/50 dark:border-slate-800/60 rounded-xl">
                      <h5 className="font-bold text-sm text-slate-900 dark:text-slate-100 border-b border-slate-100 dark:border-slate-850 pb-2 uppercase tracking-wide">
                        Sürücülük Məlumatları
                      </h5>
                      <div className="space-y-2.5 text-sm text-slate-700 dark:text-slate-350">
                        <div className="flex items-center">
                          <CreditCard className="h-4 w-4 mr-2 text-slate-400" />
                          <span className="font-semibold mr-1.5">Vəsiqə / Dövlət nömrəsi:</span>
                          {data.licenseNumber || 'Daxil edilməyib'}
                        </div>
                        <div className="flex items-center">
                          <Shield className="h-4 w-4 mr-2 text-slate-400" />
                          <span className="font-semibold mr-1.5">Avtomobil sahibi:</span>
                          {data.ownsCar === true ? 'Bəli' : data.ownsCar === false ? 'Xeyr' : '—'}
                        </div>
                        <div className="flex items-center">
                          <Car className="h-4 w-4 mr-2 text-slate-400" />
                          <span className="font-semibold mr-1.5">Cari Avtomobil:</span>
                          {data.currentCarMake || data.currentCarModel
                            ? `${data.currentCarMake || ''} ${data.currentCarModel || ''} ${data.currentCarYear ? `(${data.currentCarYear})` : ''}`.trim()
                            : 'Qeyd edilməyib'}
                        </div>
                      </div>
                    </div>

                    {/* Balance Section */}
                    {(isSuperAdmin || isDeleted) && (
                      <div className="space-y-3 p-4 border border-slate-200/50 dark:border-slate-800/60 rounded-xl col-span-1 md:col-span-2">
                        <h5 className="font-bold text-sm text-slate-900 dark:text-slate-100 border-b border-slate-100 dark:border-slate-850 pb-2 uppercase tracking-wide">
                          {isDeleted ? 'Arxivlənmiş Balans Məlumatı' : 'Sürücü Balansının İdarə Edilməsi'}
                        </h5>
                        <div className="flex items-center justify-between text-sm">
                          <div>
                            <span className="font-semibold text-slate-500 mr-1.5">Balans:</span>
                            <span className="font-mono font-extrabold text-base text-slate-900 dark:text-slate-50">
                              {balance !== null && balance !== undefined ? `${balance.toFixed(2)} AZN` : '0.00 AZN'}
                            </span>
                          </div>
                          {isSuperAdmin && !isDeleted && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="border-brand-200 hover:bg-brand-50 text-brand-600 dark:hover:bg-brand-950/20"
                              onClick={() => setIsBalanceModalOpen(true)}
                            >
                              Balansı Yenilə
                            </Button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Driver Documents Gallery */}
                  <div className="space-y-3 p-4 border border-slate-200/50 dark:border-slate-800/60 rounded-xl">
                    <h5 className="font-bold text-sm text-slate-900 dark:text-slate-100 border-b border-slate-100 dark:border-slate-850 pb-2 uppercase tracking-wide flex items-center">
                      <FileText className="h-4 w-4 mr-1.5 text-slate-400" />
                      Sürücülük və Qeydiyyat Sənədləri ({documents.length})
                    </h5>
                    {documents.length === 0 ? (
                      <p className="text-xs text-slate-400 italic py-2">
                        Yüklənmiş sənəd tapılmadı.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                        {documents.map((doc, idx) => (
                          <a
                            key={idx}
                            href={doc.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group block border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-slate-50 dark:bg-slate-950 hover:border-brand-400 transition-colors"
                          >
                            <div className="h-28 bg-slate-100 dark:bg-slate-900 overflow-hidden">
                              <img
                                src={doc.url}
                                alt={doc.label}
                                className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-200"
                              />
                            </div>
                            <div className="px-3 py-2 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                              <span className="truncate">{doc.label}</span>
                              <ExternalLink className="h-3.5 w-3.5 text-slate-400 shrink-0 ml-1" />
                            </div>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : activeTab === 'cars' ? (
                /* CARS TAB */
                <div className="space-y-5 animate-fade-in">
                  {(data.currentCarMake || data.currentCarModel || (data.currentCarPhotoReferences?.length ?? 0) > 0) && (
                    <div className="p-4 rounded-xl border border-brand-200/60 dark:border-brand-900/40 bg-brand-50/30 dark:bg-brand-950/10 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h5 className="font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                          <Car className="h-4 w-4 text-brand-500" />
                          Cari / Əsas Avtomobil
                        </h5>
                        {data.licenseNumber && (
                          <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                            {data.licenseNumber}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-slate-600 dark:text-slate-300">
                        <div>
                          <strong>Marka / Model:</strong>{' '}
                          {`${data.currentCarMake || ''} ${data.currentCarModel || ''}`.trim() || '—'}
                        </div>
                        <div>
                          <strong>İl:</strong> {data.currentCarYear || '—'}
                        </div>
                        <div>
                          <strong>Rəng:</strong> {data.currentCarColor || '—'}
                        </div>
                      </div>
                      {data.currentCarPhotoReferences && data.currentCarPhotoReferences.length > 0 && (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                          {data.currentCarPhotoReferences.map((ref, idx) => {
                            const src = resolveMediaUrl(ref);
                            if (!src) return null;
                            return (
                              <a
                                key={idx}
                                href={src}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="h-20 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-hidden border border-slate-200/40"
                              >
                                <img src={src} alt="" className="h-full w-full object-cover" />
                              </a>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {cars.length === 0 ? (
                    <div className="text-center py-10 px-4 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl bg-slate-50/50 dark:bg-slate-950/50">
                      <Car className="h-10 w-10 mx-auto text-slate-300 dark:text-slate-600 mb-2" />
                      <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                        Əlavə qeydiyyatda avtomobil tapılmadı
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {cars.map((car) => {
                        const carPhotos = (car.photoUrls?.length ? car.photoUrls : car.photos) || [];
                        const mainPhoto = resolveMediaUrl(car.mainPhotoUrl || car.mainPhoto);
                        const techUrl = resolveMediaUrl(car.technicalPassportUrl || car.technicalPassport);
                        const inspUrl = resolveMediaUrl(car.inspectionCertificateUrl || car.inspectionCertificate);

                        return (
                          <div
                            key={car.id}
                            className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-950/40 space-y-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5">
                                {mainPhoto ? (
                                  <img
                                    src={mainPhoto}
                                    alt=""
                                    className="h-12 w-16 rounded-lg object-cover border border-slate-200 dark:border-slate-800"
                                  />
                                ) : (
                                  <div className="h-12 w-16 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                                    <Car className="h-5 w-5 text-slate-400" />
                                  </div>
                                )}
                                <div>
                                  <h6 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                                    {car.displayName || `${car.brand || ''} ${car.model || ''}`.trim() || `Avtomobil #${car.id}`}
                                  </h6>
                                  <p className="text-xs text-slate-500 font-mono">
                                    {car.licenseNumber || 'Nömrə yoxdur'}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5">
                                {car.defaultCar && <Badge variant="info">Əsas</Badge>}
                                <Badge variant={car.active ? 'success' : 'slate'}>
                                  {car.active ? 'Aktiv' : 'Arxiv / Passiv'}
                                </Badge>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                              <div>
                                <strong>İl:</strong> {car.year || '—'}
                              </div>
                              <div>
                                <strong>Rəng:</strong> {car.color || '—'}
                              </div>
                              <div>
                                <strong>Yer sayı:</strong> {car.numberOfSeats ?? '—'}
                              </div>
                              <div className="flex items-center gap-2">
                                {techUrl && (
                                  <a
                                    href={techUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-brand-600 hover:underline inline-flex items-center gap-0.5"
                                  >
                                    Tex. pasport <ExternalLink className="h-3 w-3" />
                                  </a>
                                )}
                                {inspUrl && (
                                  <a
                                    href={inspUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-brand-600 hover:underline inline-flex items-center gap-0.5"
                                  >
                                    Tex. baxış <ExternalLink className="h-3 w-3" />
                                  </a>
                                )}
                              </div>
                            </div>

                            {carPhotos.length > 0 && (
                              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 pt-1">
                                {carPhotos.map((p, idx) => {
                                  const src = resolveMediaUrl(p);
                                  if (!src) return null;
                                  return (
                                    <a
                                      key={idx}
                                      href={src}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="h-16 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-hidden border border-slate-200/40"
                                    >
                                      <img src={src} alt="" className="h-full w-full object-cover" />
                                    </a>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                /* REVIEWS TAB */
                <div className="space-y-6 animate-fade-in">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="p-5 bg-slate-50 dark:bg-slate-950 border border-slate-200/40 dark:border-slate-800/40 rounded-xl flex flex-col items-center justify-center text-center">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Sürücü Orta Reytinqi
                      </span>
                      <span className="text-3xl font-extrabold text-slate-900 dark:text-slate-50 mt-1.5 flex items-center">
                        {isLoadingReviews ? <Skeleton className="h-8 w-16" /> : averageRating.toFixed(2)}{' '}
                        <Star className="h-6 w-6 text-amber-500 fill-current ml-1" />
                      </span>
                      <span className="text-xs text-slate-400 mt-1">Cəmi {totalReviews} rəy əsasında</span>
                    </div>

                    <div className="p-4 bg-slate-50 dark:bg-slate-950 border border-slate-200/40 dark:border-slate-800/40 rounded-xl col-span-1 md:col-span-2 space-y-1.5 text-xs">
                      {isLoadingReviews ? (
                        <div className="space-y-2 py-1">
                          <Skeleton className="h-3 w-full" />
                          <Skeleton className="h-3 w-full" />
                          <Skeleton className="h-3 w-full" />
                        </div>
                      ) : (
                        (['5', '4', '3', '2', '1'] as const).map((star) => {
                          const count = countByRating[star];
                          const percent = totalReviews > 0 ? (count / totalReviews) * 100 : 0;
                          return (
                            <div key={star} className="flex items-center text-slate-655 dark:text-slate-350 space-x-3">
                              <span className="w-6 font-semibold flex items-center">{star} ★</span>
                              <div className="flex-1 h-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                                <div className="h-full bg-amber-500 rounded-full" style={{ width: `${percent}%` }} />
                              </div>
                              <span className="w-8 text-right font-mono font-semibold">{count}</span>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {!isLoadingReviews && Object.keys(topTags).length > 0 && (
                    <div className="space-y-3 p-4 border border-slate-200/50 dark:border-slate-800/60 rounded-xl">
                      <h5 className="font-bold text-xs text-slate-900 dark:text-slate-100 border-b border-slate-100 dark:border-slate-850 pb-2 uppercase tracking-wide">
                        Ən Çox Alınan Müsbət/Mənfi Şərhlər
                      </h5>
                      <div className="flex flex-wrap gap-2">
                        {Object.entries(topTags).map(([tag, count]) => (
                          <Badge key={tag} variant="slate" className="text-xs bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-400">
                            {tag} <span className="font-bold ml-1 text-brand-600 font-mono">({count})</span>
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-4">
                    <h5 className="font-bold text-xs text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                      Yazılan Sərnişin Şərhləri
                    </h5>

                    {isLoadingReviews ? (
                      <div className="space-y-3">
                        <Skeleton className="h-16 w-full" />
                        <Skeleton className="h-16 w-full" />
                      </div>
                    ) : reviewsList.length === 0 ? (
                      <div className="text-center text-slate-400 italic py-8 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                        Bu sürücüyə hələ rəy və ya şərh yazılmayıb.
                      </div>
                    ) : (
                      <div className="space-y-3 max-h-[320px] overflow-y-auto pr-1">
                        {reviewsList.map((rev) => (
                          <div key={rev.uid} className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-850 rounded-xl space-y-2 text-xs">
                            <div className="flex justify-between items-start">
                              <div>
                                <span className="font-bold text-slate-800 dark:text-slate-200">
                                  {rev.passengerName || 'Anonim sərnişin'}
                                </span>
                                <span className="text-[10px] text-slate-455 ml-2 font-mono">
                                  {new Date(rev.createdAt).toLocaleDateString('az-AZ')}
                                </span>
                              </div>
                              {renderStars(rev.rating)}
                            </div>

                            {rev.tags && rev.tags.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {rev.tags.map((t, idx) => (
                                  <Badge key={idx} variant="slate" className="text-[9px] bg-slate-200/50 dark:bg-slate-800/80">
                                    {t}
                                  </Badge>
                                ))}
                              </div>
                            )}

                            {rev.comment && (
                              <p className="text-slate-655 dark:text-slate-350 italic font-medium whitespace-pre-wrap mt-1">
                                "{rev.comment}"
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )
            ) : (
              <p className="text-center text-slate-400 py-8">Məlumat mövcud deyil</p>
            )}
          </div>

          {/* Footer */}
          <div className="px-6 py-4 border-t border-slate-150 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950">
            <div className="flex items-center space-x-2">
              {isDeleted ? (
                <span className="text-xs font-medium text-slate-500">
                  Bu profil silinib və audit arxivi olaraq qorunur.
                </span>
              ) : (
                userProfile &&
                !isLoadingUserProfile && (
                  <>
                    {!(userProfile.accountLocked === true || userProfile.isAccountNonLocked === false) ? (
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => {
                          if (
                            window.confirm(
                              'Bu sürücünü bloklamaq istədiyinizdən əminsiniz? Bütün aktiv seansları sonlandırılacaq.'
                            )
                          ) {
                            blockMutation.mutate();
                          }
                        }}
                        isLoading={blockMutation.isPending}
                        className="flex items-center"
                      >
                        <Ban className="h-4 w-4 mr-1.5" />
                        Blokla
                      </Button>
                    ) : (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          if (window.confirm('Bu sürücünün blokunu açmaq istədiyinizdən əminsiniz?')) {
                            unblockMutation.mutate();
                          }
                        }}
                        isLoading={unblockMutation.isPending}
                        className="flex items-center bg-emerald-600 hover:bg-emerald-700 border-emerald-600 hover:border-emerald-700 text-white"
                      >
                        <Unlock className="h-4 w-4 mr-1.5" />
                        Blokdan çıxart
                      </Button>
                    )}
                    {isSuperAdmin && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="border-red-300 text-red-650 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/20 flex items-center"
                        onClick={() => {
                          const reason = window.prompt(
                            'Bu sürücünü silmək istədiyinizdən əminsiniz? Profil arxivə köçürüləcək və aktiv reysləri ləğv ediləcək.\n\nSilinmə səbəbini daxil edin:',
                            'Qaydaların kobud pozulması'
                          );
                          if (reason !== null) {
                            deleteDriverMutation.mutate(reason.trim() || undefined);
                          }
                        }}
                        isLoading={deleteDriverMutation.isPending}
                      >
                        <Trash2 className="h-4 w-4 mr-1.5" />
                        Sil
                      </Button>
                    )}
                  </>
                )
              )}
            </div>
            <Button variant="secondary" onClick={onClose}>
              Bağla
            </Button>
          </div>
        </div>
      </div>

      {/* Balance update Modal */}
      {isBalanceModalOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            onClick={() => setIsBalanceModalOpen(false)}
          />
          <div className="relative w-full max-w-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-6 overflow-hidden animate-zoom-in">
            <div className="flex justify-between items-center pb-4 border-b border-slate-100 dark:border-slate-850">
              <h4 className="font-bold text-slate-900 dark:text-slate-100">Balansı Yenilə</h4>
              <button
                onClick={() => setIsBalanceModalOpen(false)}
                className="text-slate-400 hover:text-slate-650"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleBalanceSubmit} className="py-4 space-y-4 text-sm">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-450 dark:text-slate-400">
                  Əməliyyat Növü
                </label>
                <select
                  value={operationType}
                  onChange={(e) => setOperationType(e.target.value as any)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-slate-900 dark:text-slate-100"
                >
                  <option value="TOP_UP">Artır (TOP_UP)</option>
                  <option value="DEDUCT">Azalt (DEDUCT)</option>
                  <option value="SET">Təyin Et (SET)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-455 dark:text-slate-400">
                  Məbləğ (AZN)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="w-full px-4 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                  placeholder="Məbləğ daxil edin"
                  required
                />
              </div>

              <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-100 dark:border-slate-850">
                <Button
                  variant="secondary"
                  type="button"
                  onClick={() => setIsBalanceModalOpen(false)}
                >
                  Ləğv et
                </Button>
                <Button variant="primary" type="submit" isLoading={updateBalanceMutation.isPending}>
                  Yadda Saxla
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};

export default DriverDetailsModal;
