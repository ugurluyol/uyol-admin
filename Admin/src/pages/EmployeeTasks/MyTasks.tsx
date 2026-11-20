import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { 
  X, 
  Eye, 
  CheckCircle2, 
  Search, 
  Clock, 
  AlertTriangle,
  Play,
  CheckCircle,
  Ban
} from 'lucide-react';
import { 
  employeeTasksApi 
} from '../../api/employee-tasks.api';
import { 
  EmployeeTask, 
  TaskPriority, 
  TaskStatus 
} from '../../types/employee-task';
import { DataTable, Column } from '../../components/table/DataTable';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';

export const MyTasks: React.FC = () => {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  // Filter & Pagination States
  const [page, setPage] = useState(0);
  const [status, setStatus] = useState<TaskStatus | ''>('');
  const [priority, setPriority] = useState<TaskPriority | ''>('');

  // Modal target states
  const [detailsTarget, setDetailsTarget] = useState<EmployeeTask | null>(null);
  const [statusTarget, setStatusTarget] = useState<EmployeeTask | null>(null);

  // Status Change State
  const [statusForm, setStatusForm] = useState<{ status: TaskStatus; notes: string }>({
    status: 'IN_PROGRESS',
    notes: '',
  });

  // ----------------------------------------------------
  // Queries
  // ----------------------------------------------------

  const queryParams = {
    page,
    size: 15,
    status,
    priority,
  };

  const { data, isLoading, error } = useQuery({
    queryKey: ['my-employee-tasks', queryParams],
    queryFn: () => employeeTasksApi.getMyTasks(queryParams),
    placeholderData: (prev) => prev,
  });

  // ----------------------------------------------------
  // Mutations
  // ----------------------------------------------------

  const updateStatusMutation = useMutation({
    mutationFn: ({ uid, status, notes }: { uid: string; status: TaskStatus; notes?: string }) =>
      employeeTasksApi.updateMyTaskStatus(uid, { status, notes }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my-employee-tasks'] });
      toast('success', 'Tapşırıq statusu yeniləndi.');
      setStatusTarget(null);
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Status dəyişdirilərkən xəta baş verdi');
    },
  });

  // ----------------------------------------------------
  // Events
  // ----------------------------------------------------

  const openStatusModal = (task: EmployeeTask) => {
    setStatusTarget(task);
    setStatusForm({
      status: task.status === 'PENDING' ? 'IN_PROGRESS' : task.status,
      notes: task.notes || '',
    });
  };

  const handleStatusSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (statusTarget) {
      updateStatusMutation.mutate({
        uid: statusTarget.uid,
        status: statusForm.status,
        notes: statusForm.notes,
      });
    }
  };

  // Helpers
  const getPriorityBadge = (p: TaskPriority) => {
    const priorities: Record<TaskPriority, { text: string; variant: 'slate' | 'info' | 'warning' | 'danger'; className?: string }> = {
      LOW: { text: 'Aşağı', variant: 'slate' },
      MEDIUM: { text: 'Orta', variant: 'info' },
      HIGH: { text: 'Yüksək', variant: 'warning' },
      URGENT: { text: 'Təcili', variant: 'danger', className: 'animate-pulse' },
    };
    const current = priorities[p] || { text: p, variant: 'slate' };
    return <Badge variant={current.variant} className={current.className}>{current.text}</Badge>;
  };

  const getStatusBadge = (s: TaskStatus) => {
    const statuses: Record<TaskStatus, { text: string; variant: 'slate' | 'info' | 'warning' | 'success' | 'danger' }> = {
      PENDING: { text: 'Gözləmədə', variant: 'slate' },
      IN_PROGRESS: { text: 'İcrada', variant: 'info' },
      COMPLETED: { text: 'Tamamlandı', variant: 'success' },
      CANCELLED: { text: 'Ləğv edilib', variant: 'danger' },
    };
    const current = statuses[s] || { text: s, variant: 'slate' };
    return <Badge variant={current.variant}>{current.text}</Badge>;
  };

  const columns: Column<EmployeeTask>[] = [
    {
      header: 'ID',
      accessor: 'id',
      className: 'font-mono text-xs max-w-[60px]',
    },
    {
      header: 'Tapşırıq Başlığı',
      accessor: (row) => <span className="font-bold text-slate-800 dark:text-slate-200">{row.title}</span>,
    },
    {
      header: 'Prioritet',
      accessor: (row) => getPriorityBadge(row.priority),
    },
    {
      header: 'Status',
      accessor: (row) => getStatusBadge(row.status),
    },
    {
      header: 'Son İcra Tarixi',
      accessor: (row) => new Date(row.dueDate).toLocaleString('az-AZ', { dateStyle: 'short', timeStyle: 'short' }),
    },
    {
      header: 'Əməliyyatlar',
      accessor: (row) => (
        <div className="flex justify-end space-x-1.5" onClick={(e) => e.stopPropagation()}>
          <Button
            variant="outline"
            size="sm"
            className="p-1.5"
            title="Ətraflı Bax"
            onClick={() => setDetailsTarget(row)}
          >
            <Eye className="h-4 w-4 text-slate-500" />
          </Button>

          {row.status !== 'COMPLETED' && row.status !== 'CANCELLED' && (
            <Button
              variant="outline"
              size="sm"
              className="p-1.5"
              title="Statusu Dəyiş"
              onClick={() => openStatusModal(row)}
            >
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6 animate-fade-in pb-12">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">
          Mənim Tapşırıqlarım
        </h2>
        <p className="text-sm text-slate-400 mt-1">
          Sizə təhkim olunmuş fəaliyyət planı və tapşırıqlar. Statusları vaxtında yeniləməyi unutmayın.
        </p>
      </div>

      {/* Filter Bar */}
      <Card>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl">
          {/* Status filter */}
          <div>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as TaskStatus | '');
                setPage(0);
              }}
              className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:ring-brand-500/20 focus:border-brand-500 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 transition-all duration-200"
            >
              <option value="">Bütün Statuslar</option>
              <option value="PENDING">Gözləmədə (PENDING)</option>
              <option value="IN_PROGRESS">İcrada (IN_PROGRESS)</option>
              <option value="COMPLETED">Tamamlandı (COMPLETED)</option>
              <option value="CANCELLED">Ləğv Edildi (CANCELLED)</option>
            </select>
          </div>

          {/* Priority filter */}
          <div>
            <select
              value={priority}
              onChange={(e) => {
                setPriority(e.target.value as TaskPriority | '');
                setPage(0);
              }}
              className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:ring-brand-500/20 focus:border-brand-500 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 transition-all duration-200"
            >
              <option value="">Bütün Prioritetlər</option>
              <option value="LOW">Aşağı (LOW)</option>
              <option value="MEDIUM">Orta (MEDIUM)</option>
              <option value="HIGH">Yüksək (HIGH)</option>
              <option value="URGENT">Təcili (URGENT)</option>
            </select>
          </div>
        </div>
      </Card>

      {/* Grid List using DataTable */}
      <DataTable
        columns={columns}
        data={data?.content || []}
        isLoading={isLoading}
        error={error ? (error as any).message || 'Tapşırıqlar yüklənərkən xəta yarandı.' : null}
        page={page}
        totalPages={data?.totalPages || 1}
        onPageChange={(p) => setPage(p)}
        onRowClick={(row) => setDetailsTarget(row)}
      />

      {/* ----------------------------------------------------
          1. TAPŞIRIQ DETALLARI MODALI
         ---------------------------------------------------- */}
      {detailsTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setDetailsTarget(null)} />
          <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl p-6 overflow-hidden animate-zoom-in">
            <div className="flex justify-between items-center pb-4 border-b border-slate-100 dark:border-slate-850">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">Tapşırıq Məlumatı</h3>
              <button onClick={() => setDetailsTarget(null)} className="text-slate-400 hover:text-slate-600 transition-colors">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="py-4 space-y-4 text-sm">
              <div>
                <span className="text-slate-400 block text-xs">Başlıq</span>
                <span className="font-bold text-base text-slate-900 dark:text-slate-50">{detailsTarget.title}</span>
              </div>

              <div>
                <span className="text-slate-400 block text-xs">Təsvir</span>
                <p className="bg-slate-50 dark:bg-slate-950 p-3 rounded-lg text-slate-650 dark:text-slate-350 border border-slate-100 dark:border-slate-850 mt-1 max-h-32 overflow-y-auto whitespace-pre-wrap">
                  {detailsTarget.description}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <span className="text-slate-400 block text-xs">Prioritet</span>
                  <span className="mt-1 block">{getPriorityBadge(detailsTarget.priority)}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-xs">Tapşırıq Statusu</span>
                  <span className="mt-1 block">{getStatusBadge(detailsTarget.status)}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-xs">Son İcra Tarixi</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200 mt-1 block">
                    {new Date(detailsTarget.dueDate).toLocaleString('az-AZ')}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-xs">Tamamlanma Tarixi</span>
                  <span className="text-slate-800 dark:text-slate-200 mt-1 block">
                    {detailsTarget.completedAt ? new Date(detailsTarget.completedAt).toLocaleString('az-AZ') : <span className="text-slate-400 italic">Tamamlanmayıb</span>}
                  </span>
                </div>
              </div>

              {detailsTarget.notes && (
                <div>
                  <span className="text-slate-400 block text-xs">Mənim qeydlərim (Resolution Notes)</span>
                  <p className="bg-emerald-50/20 dark:bg-emerald-950/10 border border-emerald-100/50 p-3 rounded-lg text-emerald-800 dark:text-emerald-450 mt-1 whitespace-pre-wrap text-xs">
                    {detailsTarget.notes}
                  </p>
                </div>
              )}

              <div className="border-t border-slate-100 dark:border-slate-850 pt-4 space-y-2 text-xs text-slate-450">
                <div className="flex justify-between">
                  <span>Tapşırığı Verən Admin:</span>
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {detailsTarget.createdByUser?.fullName || (detailsTarget as any).createdBy?.fullName || 'Sistem'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Təyin Edilmə Tarixi:</span>
                  <span>{new Date(detailsTarget.createdAt).toLocaleString('az-AZ')}</span>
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
          2. STATUSU DƏYİŞDİR VƏ QEYD YAZ MODALI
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
              <p className="text-xs text-slate-500">
                Tapşırıq: <span className="font-bold text-slate-700 dark:text-slate-300">{statusTarget.title}</span>
              </p>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Yeni Status</label>
                <select
                  value={statusForm.status}
                  onChange={(e) => setStatusForm({ ...statusForm, status: e.target.value as TaskStatus })}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:ring-brand-500/20 focus:border-brand-500 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 transition-all duration-200"
                >
                  <option value="IN_PROGRESS">İcrada (IN_PROGRESS)</option>
                  <option value="COMPLETED">Tamamla (COMPLETED)</option>
                  <option value="CANCELLED">Ləğv et (CANCELLED)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Görülən İş Qeydi / Şərh</label>
                <textarea
                  value={statusForm.notes}
                  onChange={(e) => setStatusForm({ ...statusForm, notes: e.target.value })}
                  placeholder="Müştəri ilə əlaqə saxlanıldı, problem həll edildi..."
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

export default MyTasks;
