import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { 
  X, 
  Eye, 
  UserCheck, 
  Search, 
  RefreshCw
} from 'lucide-react';
import { 
  potentialCustomersApi 
} from '../../api/potential-customers.api';
import { 
  PotentialCustomer, 
  LeadStatus, 
  LeadType 
} from '../../types/potential-customer';
import { DataTable, Column } from '../../components/table/DataTable';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { useDebounce } from '../../hooks/useDebounce';
import { WhatsAppIcon } from '../../components/icons/WhatsAppIcon';
import { getWhatsAppUrl } from '../../utils/whatsapp';

export const MyLeads: React.FC = () => {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  // Pagination & Filter States
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 500);
  const [leadType, setLeadType] = useState<LeadType | ''>('');
  const [status, setStatus] = useState<LeadStatus | ''>('');
  const [directionFilter, setDirectionFilter] = useState('');
  const debouncedDirection = useDebounce(directionFilter, 500);

  // Modal States
  const [detailsTarget, setDetailsTarget] = useState<PotentialCustomer | null>(null);
  const [statusTarget, setStatusTarget] = useState<PotentialCustomer | null>(null);

  // Status Change State
  const [statusFormState, setStatusFormState] = useState<{ status: LeadStatus; notes: string }>({
    status: 'NOT_CONTACTED',
    notes: '',
  });

  // ----------------------------------------------------
  // Queries
  // ----------------------------------------------------

  const queryParams = {
    page,
    size: 15,
    search: debouncedSearch,
    leadType,
    status,
    direction: debouncedDirection,
  };

  const { data, isLoading, error } = useQuery({
    queryKey: ['my-assigned-leads', queryParams],
    queryFn: () => potentialCustomersApi.getMyAssignedLeads(queryParams),
    placeholderData: (prev) => prev,
  });

  // ----------------------------------------------------
  // Mutations
  // ----------------------------------------------------

  const updateStatusMutation = useMutation({
    mutationFn: ({ uid, status, notes }: { uid: string; status: LeadStatus; notes?: string }) =>
      potentialCustomersApi.updateStatus(uid, { status, notes }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my-assigned-leads'] });
      toast('success', 'Müştəri statusu yeniləndi.');
      setStatusTarget(null);
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Status yenilənərkən xəta baş verdi');
    },
  });

  const handleStatusSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (statusTarget) {
      updateStatusMutation.mutate({
        uid: statusTarget.uid,
        status: statusFormState.status,
        notes: statusFormState.notes,
      });
    }
  };

  // Helpers
  const getStatusBadge = (s: LeadStatus) => {
    const statuses: Record<
      LeadStatus,
      {
        text: string;
        variant: 'slate' | 'info' | 'warning' | 'success' | 'danger';
        className?: string;
      }
    > = {
      NOT_CONTACTED: { text: 'Əlaqə Saxlanılmayıb', variant: 'slate' },
      CONTACTED: { text: 'Əlaqə Saxlanılıb', variant: 'info' },
      IN_NEGOTIATION: { text: 'Danışıqlar Aparılır', variant: 'warning' },
      ACCEPTED: { text: 'Qəbul Edildi', variant: 'success' },
      REJECTED: { text: 'İmtina Edildi', variant: 'danger' },
      CALLBACK_LATER: {
        text: 'Sonra Zəng Ediləcək',
        variant: 'slate',
        className:
          '!bg-purple-500/10 !text-purple-600 dark:!bg-purple-400/10 dark:!text-purple-400',
      },
    };
    const current = statuses[s] || { text: s, variant: 'slate' };
    return (
      <Badge variant={current.variant} className={current.className}>
        {current.text}
      </Badge>
    );
  };

  const getLeadTypeBadge = (t: LeadType) => {
    const types: Record<
      LeadType,
      {
        text: string;
        variant: 'success' | 'info' | 'slate';
        className?: string;
      }
    > = {
      DRIVER: { text: 'Sürücü', variant: 'success' },
      USER: { text: 'Sərnişin', variant: 'info' },
      OWNER: {
        text: 'Sahibkar',
        variant: 'slate',
        className:
          '!bg-amber-500/10 !text-amber-600 dark:!bg-amber-400/10 dark:!text-amber-400',
      },
    };
    const current = types[t] || { text: t, variant: 'info' };
    return (
      <Badge variant={current.variant} className={current.className}>
        {current.text}
      </Badge>
    );
  };

  const columns: Column<PotentialCustomer>[] = [
    {
      header: 'ID',
      accessor: 'id',
      className: 'font-mono text-xs max-w-[60px]',
    },
    {
      header: 'Ad Soyad',
      accessor: (row) => (
        <span className="font-bold text-slate-800 dark:text-slate-200">
          {row.fullName || <span className="text-slate-400 dark:text-slate-600 font-normal italic">Qeyd edilməyib</span>}
        </span>
      ),
    },
    {
      header: 'Telefon',
      accessor: (row) => (
        <div className="flex items-center space-x-1.5 font-mono text-xs">
          <span>{row.phoneNumber}</span>
          <a
            href={getWhatsAppUrl(row.phoneNumber, "Salam, U-Yol platformasından yazırıq.")}
            target="_blank"
            rel="noopener noreferrer"
            title="WhatsApp ilə Əlaqə"
            className="p-1 text-emerald-600 hover:text-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 rounded-md transition-colors"
            onClick={(e) => e.stopPropagation()}
          >
            <WhatsAppIcon className="h-4 w-4" />
          </a>
        </div>
      ),
    },
    {
      header: 'Növ',
      accessor: (row) => getLeadTypeBadge(row.leadType),
    },
    {
      header: 'İstiqamət',
      accessor: (row) => row.direction || <span className="text-slate-400 dark:text-slate-650">—</span>,
    },
    {
      header: 'Status',
      accessor: (row) => getStatusBadge(row.status),
    },
    {
      header: 'Yaranma Tarixi',
      accessor: (row) => new Date(row.createdAt).toLocaleDateString('az-AZ', { dateStyle: 'short' }),
    },
    {
      header: 'Əməliyyatlar',
      accessor: (row) => (
        <div className="flex justify-end space-x-1.5" onClick={(e) => e.stopPropagation()}>
          {/* WhatsApp click-to-chat */}
          <a
            href={getWhatsAppUrl(row.phoneNumber, "Salam, U-Yol platformasından yazırıq.")}
            target="_blank"
            rel="noopener noreferrer"
            title="WhatsApp ilə Əlaqə"
            className="inline-flex items-center justify-center p-1.5 border border-emerald-100 hover:border-emerald-250 bg-emerald-50/30 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 rounded-lg transition-all"
            onClick={(e) => e.stopPropagation()}
          >
            <WhatsAppIcon className="h-4 w-4" />
          </a>

          <Button
            variant="outline"
            size="sm"
            className="p-1.5"
            title="Ətraflı Bax"
            onClick={() => setDetailsTarget(row)}
          >
            <Eye className="h-4 w-4 text-slate-500" />
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="p-1.5"
            title="Statusu Yenilə"
            onClick={() => {
              setStatusTarget(row);
              setStatusFormState({ status: row.status, notes: row.notes || '' });
            }}
          >
            <UserCheck className="h-4 w-4 text-brand-650" />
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
          Mənə Təhkim Olunan Liderlər
        </h2>
        <p className="text-sm text-slate-400 mt-1">
          Sizinlə əlaqə qurmaq üçün gözləyən potensial sürücülər, sərnişinlər və sahibkarlar.
        </p>
      </div>

      {/* Filter panel */}
      <Card>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
          {/* Search Input */}
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4.5 w-4.5 text-slate-400" />
            <input
              type="text"
              placeholder="Ad, telefon..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              className="w-full pl-10 pr-4 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg text-sm placeholder-slate-400 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition-all"
            />
          </div>

          {/* Lead Type filter */}
          <div>
            <select
              value={leadType}
              onChange={(e) => {
                setLeadType(e.target.value as LeadType | '');
                setPage(0);
              }}
              className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:ring-brand-500/20 focus:border-brand-500 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 transition-all duration-200"
            >
              <option value="">Bütün Növlər</option>
              <option value="DRIVER">Sürücü (DRIVER)</option>
              <option value="USER">Sərnişin (USER)</option>
              <option value="OWNER">Sahibkar (OWNER)</option>
            </select>
          </div>

          {/* Lead Status filter */}
          <div>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as LeadStatus | '');
                setPage(0);
              }}
              className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:ring-brand-500/20 focus:border-brand-500 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 transition-all duration-200"
            >
              <option value="">Bütün Statuslar</option>
              <option value="NOT_CONTACTED">Əlaqə Saxlanılmayıb</option>
              <option value="CONTACTED">Əlaqə Saxlanılıb</option>
              <option value="IN_NEGOTIATION">Danışıqlar Aparılır</option>
              <option value="ACCEPTED">Qəbul Edildi</option>
              <option value="REJECTED">İmtina Edildi</option>
              <option value="CALLBACK_LATER">Sonra Zəng Ediləcək</option>
            </select>
          </div>

          {/* Direction Filter */}
          <div>
            <input
              type="text"
              placeholder="İstiqamət üzrə süzgəc..."
              value={directionFilter}
              onChange={(e) => {
                setDirectionFilter(e.target.value);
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
        error={error ? (error as any).message || 'Məlumatlar yüklənərkən xəta yarandı.' : null}
        page={page}
        totalPages={data?.totalPages || 1}
        onPageChange={(p) => setPage(p)}
        onRowClick={(row) => setDetailsTarget(row)}
      />

      {/* ----------------------------------------------------
          1. LİDER DETALLARI MODALI
         ---------------------------------------------------- */}
      {detailsTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setDetailsTarget(null)} />
          <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl p-6 overflow-hidden animate-zoom-in">
            <div className="flex justify-between items-center pb-4 border-b border-slate-100 dark:border-slate-850">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">Lider Məlumatı</h3>
              <button onClick={() => setDetailsTarget(null)} className="text-slate-400 hover:text-slate-600 transition-colors">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="py-4 space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <span className="text-slate-400 block text-xs">Ad Soyad</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    {detailsTarget.fullName || <span className="text-slate-400 dark:text-slate-600 font-normal italic">Qeyd edilməyib</span>}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-xs">Telefon nömrəsi</span>
                  <div className="flex items-center space-x-1.5 mt-0.5">
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{detailsTarget.phoneNumber}</span>
                    <a
                      href={getWhatsAppUrl(detailsTarget.phoneNumber, "Salam, U-Yol platformasından yazırıq.")}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="WhatsApp ilə Əlaqə"
                      className="p-1 text-emerald-600 hover:text-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 rounded-md transition-colors"
                    >
                      <WhatsAppIcon className="h-4 w-4" />
                    </a>
                  </div>
                </div>
                <div>
                  <span className="text-slate-400 block text-xs">Müraciət Növü</span>
                  <span className="mt-1 block">{getLeadTypeBadge(detailsTarget.leadType)}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-xs">Mövcud Status</span>
                  <span className="mt-1 block">{getStatusBadge(detailsTarget.status)}</span>
                </div>
              </div>

              <div>
                <span className="text-slate-400 block text-xs">İstiqamət</span>
                <span className="text-slate-800 dark:text-slate-200 font-medium">{detailsTarget.direction || 'Qeyd edilməyib'}</span>
              </div>

              <div>
                <span className="text-slate-400 block text-xs">Əlaqə Qeydləri</span>
                <p className="bg-slate-50 dark:bg-slate-950 p-3 rounded-lg text-slate-650 dark:text-slate-350 mt-1 border border-slate-100 dark:border-slate-850 max-h-24 overflow-y-auto whitespace-pre-wrap">
                  {detailsTarget.notes || 'Qeyd yoxdur'}
                </p>
              </div>

              <div className="border-t border-slate-100 dark:border-slate-850 pt-4 space-y-2 text-xs text-slate-455">
                <div className="flex justify-between">
                  <span>Yaranma Tarixi:</span>
                  <span>{new Date(detailsTarget.createdAt).toLocaleString('az-AZ')}</span>
                </div>
                <div className="flex justify-between">
                  <span>Son Yenilənmə:</span>
                  <span>{new Date(detailsTarget.updatedAt).toLocaleString('az-AZ')}</span>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-4 border-t border-slate-100 dark:border-slate-850">
              <Button variant="secondary" onClick={() => setDetailsTarget(null)}>Bağla</Button>
            </div>
          </div>
        </div>
      )}

      {/* ----------------------------------------------------
          2. STATUS VƏ QEYD YAZ MODALI
         ---------------------------------------------------- */}
      {statusTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setStatusTarget(null)} />
          <div className="relative w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl p-6 overflow-hidden animate-zoom-in">
            <div className="flex justify-between items-center pb-4 border-b border-slate-100 dark:border-slate-850">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">Statusu Yenilə</h3>
              <button onClick={() => setStatusTarget(null)} className="text-slate-400 hover:text-slate-600 transition-colors">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleStatusSubmit} className="py-4 space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Yeni Status</label>
                <select
                  value={statusFormState.status}
                  onChange={(e) => setStatusFormState({ ...statusFormState, status: e.target.value as LeadStatus })}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:ring-brand-500/20 focus:border-brand-500 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 transition-all duration-200"
                >
                  <option value="NOT_CONTACTED">Əlaqə Saxlanılmayıb</option>
                  <option value="CONTACTED">Əlaqə Saxlanılıb</option>
                  <option value="IN_NEGOTIATION">Danışıqlar Aparılır</option>
                  <option value="ACCEPTED">Qəbul Edildi</option>
                  <option value="REJECTED">İmtina Edildi</option>
                  <option value="CALLBACK_LATER">Sonra Zəng Ediləcək</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Danışıq Qeydi</label>
                <textarea
                  value={statusFormState.notes}
                  onChange={(e) => setStatusFormState({ ...statusFormState, notes: e.target.value })}
                  placeholder="Müştəri ilə danışıldı, təklifimizi qəbul etdi..."
                  rows={4}
                  className="w-full px-4 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition-all"
                />
              </div>

              <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-100 dark:border-slate-850">
                <Button variant="secondary" type="button" onClick={() => setStatusTarget(null)}>
                  Ləğv et
                </Button>
                <Button variant="primary" type="submit" isLoading={updateStatusMutation.isPending}>
                  Yadda Saxla
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default MyLeads;
