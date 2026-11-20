import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { 
  Star, 
  Trash2, 
  Search, 
  MessageSquare, 
  ThumbsUp, 
  ThumbsDown, 
  RefreshCw,
  AlertTriangle
} from 'lucide-react';
import { reviewsApi, GetReviewsParams } from '../../api/reviews.api';
import { Review, ReviewType } from '../../types/review';
import { DataTable, Column } from '../../components/table/DataTable';
import { ConfirmationModal } from '../../components/modal/ConfirmationModal';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { useDebounce } from '../../hooks/useDebounce';

export const Reviews: React.FC = () => {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  // Pagination & Filter States
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 500);
  const [rating, setRating] = useState<number | ''>('');
  const [reviewType, setReviewType] = useState<ReviewType | ''>('');
  const [driverId, setDriverId] = useState('');
  const debouncedDriverId = useDebounce(driverId, 500);

  // Moderation state
  const [deleteTarget, setDeleteTarget] = useState<Review | null>(null);

  // ----------------------------------------------------
  // Queries
  // ----------------------------------------------------

  // Fetch Platform Review Stats
  const { data: stats, isLoading: isLoadingStats } = useQuery({
    queryKey: ['reviews-stats'],
    queryFn: reviewsApi.getReviewStats,
  });

  // Fetch Reviews List
  const queryParams: GetReviewsParams = {
    page,
    size: 15,
    search: debouncedSearch,
    rating,
    reviewType,
    driverId: debouncedDriverId || undefined,
  };

  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-reviews', queryParams],
    queryFn: () => reviewsApi.getReviews(queryParams),
    placeholderData: (prev) => prev,
  });

  // ----------------------------------------------------
  // Mutations
  // ----------------------------------------------------

  const deleteMutation = useMutation({
    mutationFn: reviewsApi.deleteReview,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-reviews'] });
      queryClient.invalidateQueries({ queryKey: ['reviews-stats'] });
      toast('success', 'Rəy uğurla silindi / moderasiya edildi.');
      setDeleteTarget(null);
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Rəy silinərkən xəta baş verdi');
      setDeleteTarget(null);
    },
  });

  // Helpers
  const renderStars = (count: number) => {
    return (
      <div className="flex items-center space-x-0.5 text-amber-500">
        {[...Array(5)].map((_, i) => (
          <Star key={i} className={`h-4 w-4 ${i < count ? 'fill-current' : 'text-slate-200 dark:text-slate-800'}`} />
        ))}
      </div>
    );
  };

  const columns: Column<Review>[] = [
    {
      header: 'ID',
      accessor: 'id',
      className: 'font-mono text-xs max-w-[60px]',
    },
    {
      header: 'Sərnişin',
      accessor: (row) => (
        <div>
          <p className="font-bold text-slate-800 dark:text-slate-200">{row.passengerName || 'Naməlum sərnişin'}</p>
          <p className="text-xs text-slate-400 font-mono">{row.passengerPhone || row.passengerEmail}</p>
        </div>
      ),
    },
    {
      header: 'Sürücü',
      accessor: (row) => (
        <div>
          <p className="font-semibold text-slate-700 dark:text-slate-350">{row.driverName || 'Naməlum sürücü'}</p>
          <p className="text-[10px] text-slate-400 font-mono select-all">{row.driverUid}</p>
        </div>
      ),
    },
    {
      header: 'Qiymətləndirmə',
      accessor: (row) => (
        <div className="space-y-1">
          {renderStars(row.rating)}
          <Badge variant={row.reviewType === 'POSITIVE' ? 'success' : 'danger'} className="text-[10px] px-1.5 py-0.5">
            {row.reviewType === 'POSITIVE' ? 'Müsbət' : 'Narazı'}
          </Badge>
        </div>
      ),
    },
    {
      header: 'Seçilmiş Şablonlar (Teqlər)',
      accessor: (row) => (
        <div className="flex flex-wrap gap-1 max-w-[200px]">
          {row.tags && row.tags.length > 0 ? (
            row.tags.map((t, idx) => (
              <Badge key={idx} variant="slate" className="text-[10px] bg-slate-100 dark:bg-slate-800 dark:text-slate-400">
                {t}
              </Badge>
            ))
          ) : (
            <span className="text-slate-400 text-xs italic">Seçim yoxdur</span>
          )}
        </div>
      ),
    },
    {
      header: 'Mətn / Şərh',
      accessor: (row) => (
        <p className="text-xs text-slate-650 dark:text-slate-350 max-w-[250px] whitespace-normal break-words">
          {row.comment || <span className="text-slate-400 italic">Şərh yazılmayıb</span>}
        </p>
      ),
    },
    {
      header: 'Tarix',
      accessor: (row) => new Date(row.createdAt).toLocaleDateString('az-AZ', { dateStyle: 'short' }),
    },
    {
      header: 'Əməliyyatlar',
      accessor: (row) => (
        <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
          <Button
            variant="outline"
            size="sm"
            className="p-1.5 border-red-100 hover:bg-red-50 dark:hover:bg-red-950/20 text-red-650"
            title="Rəyi Sil / Moderasiya et"
            onClick={() => setDeleteTarget(row)}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6 animate-fade-in pb-12">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">
          Rəylər və Moderasiya
        </h2>
        <p className="text-sm text-slate-400 mt-1">
          Sərnişinlərin sürücülərə yazdığı rəylərin siyahısı, filtrlənməsi və saxta/qeyri-etik rəylərin silinməsi paneli.
        </p>
      </div>

      {/* Stats Dashboard */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <Card className="flex items-center space-x-4 p-5">
          <div className="p-3 rounded-xl text-brand-600 bg-brand-50 dark:bg-brand-950/20 border border-brand-200/20">
            <MessageSquare className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Ümumi Rəylər</p>
            <h3 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 mt-0.5">
              {isLoadingStats ? <RefreshCw className="h-5 w-5 animate-spin text-slate-300" /> : stats?.totalReviews || 0}
            </h3>
          </div>
        </Card>

        <Card className="flex items-center space-x-4 p-5">
          <div className="p-3 rounded-xl text-amber-500 bg-amber-50 dark:bg-amber-950/20 border border-amber-200/20">
            <Star className="h-6 w-6 fill-current" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Orta Reytinq</p>
            <h3 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 mt-0.5">
              {isLoadingStats ? <RefreshCw className="h-5 w-5 animate-spin text-slate-300" /> : stats?.platformAverageRating?.toFixed(2) || '0.00'} ★
            </h3>
          </div>
        </Card>

        <Card className="flex items-center space-x-4 p-5">
          <div className="p-3 rounded-xl text-emerald-600 bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200/20">
            <ThumbsUp className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Müsbət Rəylər</p>
            <h3 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 mt-0.5">
              {isLoadingStats ? <RefreshCw className="h-5 w-5 animate-spin text-slate-300" /> : stats?.positiveCount || 0}
            </h3>
          </div>
        </Card>

        <Card className="flex items-center space-x-4 p-5">
          <div className="p-3 rounded-xl text-red-650 bg-red-50 dark:bg-red-950/20 border border-red-200/20">
            <ThumbsDown className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Narazı Rəylər</p>
            <h3 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 mt-0.5">
              {isLoadingStats ? <RefreshCw className="h-5 w-5 animate-spin text-slate-300" /> : stats?.negativeCount || 0}
            </h3>
          </div>
        </Card>
      </div>

      {/* Ratings distribution bar indicators */}
      {stats && !isLoadingStats && (
        <Card className="p-5">
          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider mb-4">Ulduz Bölgüsü (Platforma üzrə)</h4>
          <div className="space-y-2.5 max-w-md">
            {(['5', '4', '3', '2', '1'] as const).map((star) => {
              const count = stats.countByRating?.[star] || 0;
              const percent = stats.totalReviews > 0 ? (count / stats.totalReviews) * 100 : 0;
              return (
                <div key={star} className="flex items-center text-xs text-slate-600 dark:text-slate-350 space-x-3">
                  <span className="w-8 font-semibold flex items-center">{star} ★</span>
                  <div className="flex-1 h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-amber-500 rounded-full transition-all duration-500" 
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                  <span className="w-12 text-right font-mono font-semibold">{count} rəy</span>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Filters card */}
      <Card>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
          {/* Text Search Input */}
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4.5 w-4.5 text-slate-400" />
            <input
              type="text"
              placeholder="Şərh, ad axtar..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              className="w-full pl-10 pr-4 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg text-sm placeholder-slate-400 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition-all"
            />
          </div>

          {/* Rating filter */}
          <div>
            <select
              value={rating}
              onChange={(e) => {
                setRating(e.target.value ? Number(e.target.value) : '');
                setPage(0);
              }}
              className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:ring-brand-500/20 focus:border-brand-500 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 transition-all duration-200"
            >
              <option value="">Bütün Reytinqlər</option>
              <option value="5">5 Ulduz (★★★★★)</option>
              <option value="4">4 Ulduz (★★★★☆)</option>
              <option value="3">3 Ulduz (★★★☆☆)</option>
              <option value="2">2 Ulduz (★★☆☆☆)</option>
              <option value="1">1 Ulduz (★☆☆☆☆)</option>
            </select>
          </div>

          {/* Review Type filter */}
          <div>
            <select
              value={reviewType}
              onChange={(e) => {
                setReviewType(e.target.value as ReviewType | '');
                setPage(0);
              }}
              className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:ring-brand-500/20 focus:border-brand-500 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 transition-all duration-200"
            >
              <option value="">Bütün Qiymət Tipləri</option>
              <option value="POSITIVE">Müsbət Rəy (POSITIVE)</option>
              <option value="NEGATIVE">Narazı Rəy (NEGATIVE)</option>
            </select>
          </div>

          {/* Driver ID filter */}
          <div>
            <input
              type="text"
              placeholder="Xüsusi Sürücü ID (UUID)..."
              value={driverId}
              onChange={(e) => {
                setDriverId(e.target.value);
                setPage(0);
              }}
              className="w-full px-4 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg text-sm placeholder-slate-400 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition-all"
            />
          </div>
        </div>
      </Card>

      {/* Main DataTable */}
      <DataTable
        columns={columns}
        data={data?.content || []}
        isLoading={isLoading}
        error={error ? (error as any).message || 'Rəylər yüklənərkən xəta yarandı.' : null}
        page={page}
        totalPages={data?.totalPages || 1}
        onPageChange={setPage}
      />

      {/* Moderation confirmation modal */}
      <ConfirmationModal
        isOpen={deleteTarget !== null}
        title="Rəyi Sil / Moderasiya et"
        message={`"${deleteTarget?.passengerName}" sərnişininin "${deleteTarget?.driverName}" sürücüsü haqqında yazdığı rəyi silmək istədiyinizdən əminsiniz? Bu rəy platformada deaktiv ediləcək.`}
        isConfirming={deleteMutation.isPending}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.uid)}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};

export default Reviews;
