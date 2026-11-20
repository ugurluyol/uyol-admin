import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  Eye,
  Trash2,
  User,
  CarFront,
  RefreshCw,
  X,
  FileText,
} from 'lucide-react';
import { complaintsApi, GetComplaintsParams } from '../../api/complaints.api';
import { Complaint, ComplaintStatus } from '../../types/complaint';
import { DataTable, Column } from '../../components/table/DataTable';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { useDebounce } from '../../hooks/useDebounce';

export const Complaints: React.FC = () => {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 500);
  const [status, setStatus] = useState<ComplaintStatus | ''>('');
  const [category, setCategory] = useState<string>('');

  const [selectedComplaint, setSelectedComplaint] = useState<Complaint | null>(null);
  const [adminNotes, setAdminNotes] = useState('');

  // 1. Stats Query
  const { data: stats, isLoading: isLoadingStats } = useQuery({
    queryKey: ['complaints-stats'],
    queryFn: complaintsApi.getStats,
  });

  // 2. Complaints Query
  const queryParams: GetComplaintsParams = {
    page,
    size: 15,
    search: debouncedSearch,
    status,
    category,
  };

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['admin-complaints', queryParams],
    queryFn: () => complaintsApi.getComplaints(queryParams),
    placeholderData: (prev) => prev,
  });

  // 3. Mutations
  const updateStatusMutation = useMutation({
    mutationFn: ({ id, newStatus, notes }: { id: string; newStatus: ComplaintStatus; notes?: string }) =>
      complaintsApi.updateComplaintStatus(id, newStatus, notes),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['admin-complaints'] });
      queryClient.invalidateQueries({ queryKey: ['complaints-stats'] });
      toast('success', 'Şikayətin statusu yeniləndi');
      setSelectedComplaint(updated);
    },
    onError: () => {
      toast('error', 'Statusu yeniləmək mümkün olmadı');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: complaintsApi.deleteComplaint,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-complaints'] });
      queryClient.invalidateQueries({ queryKey: ['complaints-stats'] });
      toast('success', 'Şikayət silindi');
      setSelectedComplaint(null);
    },
    onError: () => {
      toast('error', 'Şikayəti silmək mümkün olmadı');
    },
  });

  const handleOpenDetail = (complaint: Complaint) => {
    setSelectedComplaint(complaint);
    setAdminNotes(complaint.adminNotes || '');
  };

  const handleStatusChange = (newStatus: ComplaintStatus) => {
    if (!selectedComplaint) return;
    updateStatusMutation.mutate({
      id: selectedComplaint.id,
      newStatus,
      notes: adminNotes,
    });
  };

  // Status Badge Component
  const renderStatusBadge = (st: ComplaintStatus) => {
    switch (st) {
      case 'PENDING':
        return (
          <Badge variant="warning" className="flex items-center gap-1">
            <Clock className="h-3 w-3" /> Gözləyir
          </Badge>
        );
      case 'RESOLVED':
        return (
          <Badge variant="success" className="flex items-center gap-1">
            <CheckCircle2 className="h-3 w-3" /> Həll edildi
          </Badge>
        );
      case 'REJECTED':
        return (
          <Badge variant="danger" className="flex items-center gap-1">
            <XCircle className="h-3 w-3" /> Rədd edildi
          </Badge>
        );
      default:
        return <Badge variant="slate">{st}</Badge>;
    }
  };

  // Columns for DataTable
  const columns: Column<Complaint>[] = [
    {
      header: 'Müştəri (Şikayətçi)',
      accessor: (complaint: Complaint) => (
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-full bg-slate-150 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-650 dark:text-slate-200">
            <User className="h-4.5 w-4.5" />
          </div>
          <div>
            <div className="font-bold text-slate-900 dark:text-white text-sm">
              {complaint.passengerName || 'Müştəri'}
            </div>
            {complaint.passengerPhone && (
              <div className="text-xs text-slate-500 dark:text-slate-300 font-mono mt-0.5">{complaint.passengerPhone}</div>
            )}
          </div>
        </div>
      ),
    },
    {
      header: 'Sürücü',
      accessor: (complaint: Complaint) => (
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-full bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/40 text-amber-600 dark:text-amber-400 flex items-center justify-center font-medium">
            <CarFront className="h-4.5 w-4.5" />
          </div>
          <div>
            <div className="font-bold text-slate-900 dark:text-white text-sm">
              {complaint.driverName || 'Sürücü'}
            </div>
            {complaint.driverPhone && (
              <div className="text-xs text-slate-500 dark:text-slate-300 font-mono mt-0.5">{complaint.driverPhone}</div>
            )}
          </div>
        </div>
      ),
    },
    {
      header: 'Səbəb',
      accessor: (complaint: Complaint) => (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/60">
          {complaint.category}
        </span>
      ),
    },
    {
      header: 'Şikayət Mətni',
      accessor: (complaint: Complaint) => (
        <div className="max-w-xs truncate text-sm font-medium text-slate-800 dark:text-slate-200" title={complaint.description}>
          {complaint.description}
        </div>
      ),
    },
    {
      header: 'Tarix',
      accessor: (complaint: Complaint) => (
        <div className="text-xs font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
          {new Date(complaint.createdAt).toLocaleDateString('az-AZ', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </div>
      ),
    },
    {
      header: 'Status',
      accessor: (complaint: Complaint) => renderStatusBadge(complaint.status),
    },
    {
      header: 'Əməliyyat',
      accessor: (complaint: Complaint) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => handleOpenDetail(complaint)}
            className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
            title="Ətraflı bax"
          >
            <Eye className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => deleteMutation.mutate(complaint.id)}
            className="p-1.5 text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-colors"
            title="Sil"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="p-6 space-y-6">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <AlertTriangle className="h-6 w-6 text-red-500" />
            Şikayətlər
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-300 mt-1">
            Müştərilərin sürücülər barəsində göndərdiyi şikayətlər və araşdırma paneli
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()} className="flex items-center gap-1 self-start">
          <RefreshCw className="h-4 w-4" /> Yenilə
        </Button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-600 dark:text-slate-300">Ümumi Şikayətlər</span>
            <div className="p-2 bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-600 dark:text-slate-300">
              <FileText className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-950 dark:text-white">
            {isLoadingStats ? <RefreshCw className="h-5 w-5 animate-spin text-slate-300" /> : stats?.total || 0}
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-600 dark:text-slate-300">Gözləmədə olan</span>
            <div className="p-2 bg-amber-50 dark:bg-amber-950/40 rounded-lg text-amber-600 dark:text-amber-400">
              <Clock className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-extrabold text-amber-600 dark:text-amber-400">
            {isLoadingStats ? <RefreshCw className="h-5 w-5 animate-spin text-slate-300" /> : stats?.pending || 0}
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-600 dark:text-slate-300">Həll edilmiş</span>
            <div className="p-2 bg-emerald-50 dark:bg-emerald-950/40 rounded-lg text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
            {isLoadingStats ? <RefreshCw className="h-5 w-5 animate-spin text-slate-300" /> : stats?.resolved || 0}
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-600 dark:text-slate-300">Rədd edilmiş</span>
            <div className="p-2 bg-red-50 dark:bg-red-950/40 rounded-lg text-red-600 dark:text-red-400">
              <XCircle className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-extrabold text-red-600 dark:text-red-400">
            {isLoadingStats ? <RefreshCw className="h-5 w-5 animate-spin text-slate-300" /> : stats?.rejected || 0}
          </div>
        </Card>
      </div>

      {/* Filters & Search */}
      <Card className="p-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center gap-4 justify-between">
          {/* Search Box */}
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400 dark:text-slate-400" />
            <input
              type="text"
              placeholder="Sürücü, müştəri və ya məzmun axtar..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              className="w-full pl-9 pr-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 transition-all"
            />
          </div>

          {/* Filter Dropdowns */}
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as any);
                setPage(0);
              }}
              className="text-sm border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 dark:[color-scheme:dark] focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Bütün Statuslar</option>
              <option value="PENDING" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Gözləyir (Pending)</option>
              <option value="RESOLVED" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Həll edildi (Resolved)</option>
              <option value="REJECTED" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Rədd edildi (Rejected)</option>
            </select>

            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(0);
              }}
              className="text-sm border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 dark:[color-scheme:dark] focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Bütün Səbəblər</option>
              <option value="Kobud davranış" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Kobud davranış</option>
              <option value="Təhlükəli idarəetmə" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Təhlükəli idarəetmə</option>
              <option value="Gəlmədi / çox gecikdi" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Gəlmədi / çox gecikdi</option>
              <option value="Avtomobilin texniki / təmizlik vəziyyəti" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Avtomobil vəziyyəti</option>
              <option value="Digər" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">Digər</option>
            </select>
          </div>
        </div>
      </Card>

      {/* Complaints Table */}
      <Card className="overflow-hidden p-0">
        <DataTable
          columns={columns}
          data={data?.content || []}
          isLoading={isLoading}
          page={page}
          totalPages={data?.totalPages || 1}
          onPageChange={setPage}
        />
      </Card>

      {/* Detail / Action Modal */}
      {selectedComplaint && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setSelectedComplaint(null)}
              className="absolute top-4 right-4 p-2 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-2 mb-4">
              <AlertTriangle className="h-5 w-5 text-red-500" />
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">Şikayət Təfərrüatları</h2>
            </div>

            <div className="space-y-4">
              {/* Status & Category */}
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Status</span>
                {renderStatusBadge(selectedComplaint.status)}
              </div>

              {/* Sürücü & Müştəri kartları */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-150 dark:border-slate-700">
                  <div className="text-xs text-slate-500 dark:text-slate-300 font-medium">Şikayətçi Müştəri</div>
                  <div className="font-bold text-slate-900 dark:text-white mt-1">{selectedComplaint.passengerName || 'Müştəri'}</div>
                  {selectedComplaint.passengerPhone && (
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-300 mt-0.5">{selectedComplaint.passengerPhone}</div>
                  )}
                </div>

                <div className="p-3 bg-amber-50/60 dark:bg-amber-950/30 rounded-xl border border-amber-200/60 dark:border-amber-800/50">
                  <div className="text-xs text-amber-700 dark:text-amber-400 font-medium">Şikayət olunan Sürücü</div>
                  <div className="font-bold text-slate-900 dark:text-white mt-1">{selectedComplaint.driverName || 'Sürücü'}</div>
                  {selectedComplaint.driverPhone && (
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-300 mt-0.5">{selectedComplaint.driverPhone}</div>
                  )}
                </div>
              </div>

              {/* Səbəb */}
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">Şikayətin Kateqoriyası</div>
                <div className="inline-flex px-3 py-1 rounded-full text-xs font-semibold bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/60">
                  {selectedComplaint.category}
                </div>
              </div>

              {/* Mətn */}
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">Müştərinin Şikayəti</div>
                <div className="p-3.5 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-150 dark:border-slate-700 text-sm font-medium text-slate-800 dark:text-slate-100 leading-relaxed">
                  {selectedComplaint.description}
                </div>
              </div>

              {/* Tarix */}
              <div className="text-xs font-mono text-slate-500 dark:text-slate-300">
                Göndərilmə tarixi:{' '}
                {new Date(selectedComplaint.createdAt).toLocaleString('az-AZ', {
                  day: '2-digit',
                  month: 'long',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </div>

              {/* Admin Qeydi */}
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">Admin Qeydi</div>
                <textarea
                  className="w-full text-sm border border-slate-200 dark:border-slate-700 rounded-xl p-3 bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
                  rows={2}
                  placeholder="Görülən tədbir və ya qeydlər..."
                  value={adminNotes}
                  onChange={(e) => setAdminNotes(e.target.value)}
                />
              </div>

              {/* Status Actions */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleStatusChange('REJECTED')}
                  disabled={updateStatusMutation.isPending}
                  className="text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 border-red-200 dark:border-red-900/50"
                >
                  Rədd et
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => handleStatusChange('RESOLVED')}
                  disabled={updateStatusMutation.isPending}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  Həll edildi kimi qeyd et
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Complaints;
