import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { 
  Plus, 
  Trash2, 
  Edit3, 
  X, 
  Eye, 
  RefreshCw, 
  AlertCircle,
  Calendar,
  Clock,
  User,
  CheckCircle,
  AlertTriangle,
  Search
} from 'lucide-react';
import { 
  employeeTasksApi, 
  GetTasksParams 
} from '../../api/employee-tasks.api';
import { usersApi } from '../../api/users.api';
import { 
  EmployeeTask, 
  TaskPriority, 
  TaskStatus 
} from '../../types/employee-task';
import { DataTable, Column } from '../../components/table/DataTable';
import { ConfirmationModal } from '../../components/modal/ConfirmationModal';
import Card from '../../components/ui/Card';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../context/AuthContext';
import { useDebounce } from '../../hooks/useDebounce';

const taskSchema = z.object({
  title: z.string().min(2, 'Başlıq minimum 2 simvol olmalıdır').max(100, 'Maksimum 100 simvol'),
  description: z.string().min(1, 'Təsvir daxil edilməlidir'),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const),
  dueDate: z.string().min(1, 'Son icra tarixi daxil edilməlidir'),
  assignedToUserUid: z.string().min(1, 'İşçi seçilməlidir'),
});

type TaskFormValues = z.infer<typeof taskSchema>;

export const AdminTasks: React.FC = () => {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { isSuperAdmin } = useAuth();

  // Filter & Pagination States
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 500);
  const [status, setStatus] = useState<TaskStatus | ''>('');
  const [priority, setPriority] = useState<TaskPriority | ''>('');
  const [assignedToUserId, setAssignedToUserId] = useState<number | ''>('');

  // Modal target states
  const [detailsTarget, setDetailsTarget] = useState<EmployeeTask | null>(null);
  const [editTarget, setEditTarget] = useState<EmployeeTask | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<EmployeeTask | null>(null);

  // Forms setup
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(taskSchema),
    defaultValues: {
      title: '',
      description: '',
      priority: 'MEDIUM' as const,
      dueDate: '',
      assignedToUserUid: '',
    },
  });

  // ----------------------------------------------------
  // Queries
  // ----------------------------------------------------

  // Fetch Stats
  const { data: stats, isLoading: isLoadingStats } = useQuery({
    queryKey: ['employee-tasks-stats'],
    queryFn: employeeTasksApi.getAdminTaskStats,
  });

  // Fetch Tasks list
  const queryParams: GetTasksParams = {
    page,
    size: 15,
    search: debouncedSearch,
    status,
    priority,
    assignedToUserId,
  };

  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-employee-tasks', queryParams],
    queryFn: () => employeeTasksApi.getAdminTasks(queryParams),
    placeholderData: (prev) => prev,
  });

  // Fetch assignable users (SUPER_ADMIN sees all users/admins; ADMIN sees EMPLOYEE only)
  const { data: employeesData } = useQuery({
    queryKey: ['system-employees-list', isSuperAdmin],
    queryFn: () =>
      usersApi.getUsers({
        page: 0,
        size: 100,
        ...(isSuperAdmin ? {} : { role: 'EMPLOYEE' }),
      }),
  });

  const employeesList = employeesData?.content || [];

  // ----------------------------------------------------
  // Mutations
  // ----------------------------------------------------

  const createMutation = useMutation({
    mutationFn: employeeTasksApi.createTask,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-employee-tasks'] });
      queryClient.invalidateQueries({ queryKey: ['employee-tasks-stats'] });
      toast('success', 'Tapşırıq uğurla yaradıldı və təyin edildi.');
      setIsCreateOpen(false);
      reset();
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Tapşırıq yaradılarkən xəta baş verdi');
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ uid, data }: { uid: string; data: TaskFormValues }) =>
      employeeTasksApi.updateTask(uid, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-employee-tasks'] });
      queryClient.invalidateQueries({ queryKey: ['employee-tasks-stats'] });
      toast('success', 'Tapşırıq məlumatları uğurla yeniləndi.');
      setEditTarget(null);
      reset();
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Tapşırıq yenilənərkən xəta baş verdi');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: employeeTasksApi.deleteTask,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-employee-tasks'] });
      queryClient.invalidateQueries({ queryKey: ['employee-tasks-stats'] });
      toast('success', 'Tapşırıq uğurla silindi.');
      setDeleteTarget(null);
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Tapşırıq silinərkən xəta baş verdi');
      setDeleteTarget(null);
    },
  });

  // ----------------------------------------------------
  // Event Handlers
  // ----------------------------------------------------

  const openEditModal = (task: EmployeeTask) => {
    setEditTarget(task);
    setValue('title', task.title);
    setValue('description', task.description);
    setValue('priority', task.priority);
    setValue('dueDate', task.dueDate ? task.dueDate.substring(0, 16) : '');
    setValue('assignedToUserUid', task.assignedToUser?.uid || (task as any).assignedTo?.uid || '');
  };

  const onSubmitForm = (data: any) => {
    // Format due date to ISO datetime
    const formattedData = {
      title: data.title,
      description: data.description,
      priority: data.priority,
      dueDate: new Date(data.dueDate).toISOString(),
      assignedToUserUid: data.assignedToUserUid,
    };

    if (editTarget) {
      updateMutation.mutate({ uid: editTarget.uid, data: formattedData });
    } else {
      createMutation.mutate(formattedData);
    }
  };

  // Helper translations & color classes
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
      header: 'Məsul Şəxs',
      accessor: (row) => {
        const assignedUser = row.assignedToUser || (row as any).assignedTo;
        return (
          <div>
            <p className="font-semibold text-slate-700 dark:text-slate-350">{assignedUser?.fullName || 'Bilinməyən'}</p>
            <p className="text-[10px] text-slate-400 font-mono">{assignedUser?.email || ''}</p>
          </div>
        );
      },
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

          <Button
            variant="outline"
            size="sm"
            className="p-1.5"
            title="Redaktə et"
            onClick={() => openEditModal(row)}
          >
            <Edit3 className="h-4 w-4 text-brand-600" />
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="p-1.5 border-red-100 hover:bg-red-50 dark:hover:bg-red-950/20 text-red-650"
            title="Sil"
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
      {/* Header section */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">
            İşçi Tapşırıqlarının İdarə Edilməsi
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            İşçilərə/Operatorlara verilən tapşırıqların yaradılması, status izlənməsi və statistika paneli.
          </p>
        </div>

        <Button variant="primary" size="sm" onClick={() => { setIsCreateOpen(true); setEditTarget(null); reset(); }} className="gap-1.5 self-start">
          <Plus className="h-4 w-4" /> Yeni Tapşırıq Təyin et
        </Button>
      </div>

      {/* Stats Section */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <Card className="flex items-center space-x-4 p-5">
          <div className="p-3 rounded-xl text-brand-600 bg-brand-50 dark:bg-brand-950/20 border border-brand-200/20">
            <Clock className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Gözləmədə / Aktiv</p>
            <h3 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 mt-0.5">
              {isLoadingStats ? <RefreshCw className="h-5 w-5 animate-spin text-slate-300" /> : (stats?.countByStatus?.PENDING || 0) + (stats?.countByStatus?.IN_PROGRESS || 0)}
            </h3>
          </div>
        </Card>

        <Card className="flex items-center space-x-4 p-5">
          <div className="p-3 rounded-xl text-emerald-600 bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200/20">
            <CheckCircle className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Tamamlanan Tapşırıqlar</p>
            <h3 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 mt-0.5">
              {isLoadingStats ? <RefreshCw className="h-5 w-5 animate-spin text-slate-300" /> : stats?.completedTasksCount || 0}
            </h3>
          </div>
        </Card>

        <Card className="flex items-center space-x-4 p-5">
          <div className="p-3 rounded-xl text-red-650 bg-red-50 dark:bg-red-950/20 border border-red-200/20">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Gecikmiş / Overdue</p>
            <h3 className="text-2xl font-extrabold text-red-600 mt-0.5">
              {isLoadingStats ? <RefreshCw className="h-5 w-5 animate-spin text-slate-300" /> : stats?.overdueTasksCount || 0}
            </h3>
          </div>
        </Card>

        <Card className="flex items-center space-x-4 p-5">
          <div className="p-3 rounded-xl text-slate-600 bg-slate-50 dark:bg-slate-950/20 border border-slate-200/20">
            <User className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Ümumi Verilən Tapşırıqlar</p>
            <h3 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 mt-0.5">
              {isLoadingStats ? <RefreshCw className="h-5 w-5 animate-spin text-slate-300" /> : stats?.totalTasks || 0}
            </h3>
          </div>
        </Card>
      </div>

      {/* Filter panel */}
      <Card>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
          {/* Search Input */}
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4.5 w-4.5 text-slate-400" />
            <input
              type="text"
              placeholder="Başlıq və ya təsvir..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              className="w-full pl-10 pr-4 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg text-sm placeholder-slate-400 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition-all"
            />
          </div>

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

          {/* Assigned Employee filter */}
          <div>
            <select
              value={assignedToUserId}
              onChange={(e) => {
                setAssignedToUserId(e.target.value ? Number(e.target.value) : '');
                setPage(0);
              }}
              className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:ring-brand-500/20 focus:border-brand-500 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 transition-all duration-200"
            >
              <option value="">Bütün İşçilər</option>
              {employeesList.map((emp) => (
                <option key={emp.uid} value={emp.uid}>
                  {emp.fullName?.trim() || emp.email}
                </option>
              ))}
            </select>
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
          1. TAPŞIRIQ DETALLARI (VIEW DETAILS MODAL)
         ---------------------------------------------------- */}
      {detailsTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setDetailsTarget(null)} />
          <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl p-6 overflow-hidden animate-zoom-in">
            <div className="flex justify-between items-center pb-4 border-b border-slate-100 dark:border-slate-850">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">Tapşırıq Detalları</h3>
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
                <span className="text-slate-400 block text-xs">Ətraflı Təsvir</span>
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
                  <span className="text-slate-400 block text-xs">Mövcud Status</span>
                  <span className="mt-1 block">{getStatusBadge(detailsTarget.status)}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-xs">Son İcra Tarixi (Deadline)</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200 mt-1 block">
                    {new Date(detailsTarget.dueDate).toLocaleString('az-AZ')}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-xs">Tamamlanma Zamanı</span>
                  <span className="text-slate-800 dark:text-slate-200 mt-1 block">
                    {detailsTarget.completedAt ? new Date(detailsTarget.completedAt).toLocaleString('az-AZ') : <span className="text-slate-400 italic">Tamamlanmayıb</span>}
                  </span>
                </div>
              </div>

              {detailsTarget.notes && (
                <div>
                  <span className="text-slate-400 block text-xs">İcra Qeydləri / Nəticə (Resolution Notes)</span>
                  <p className="bg-emerald-50/20 dark:bg-emerald-950/10 border border-emerald-100/50 p-3 rounded-lg text-emerald-800 dark:text-emerald-450 mt-1 whitespace-pre-wrap text-xs">
                    {detailsTarget.notes}
                  </p>
                </div>
              )}

              <div className="border-t border-slate-100 dark:border-slate-850 pt-4 space-y-2 text-xs text-slate-450">
                <div className="flex justify-between">
                  <span>Məsul İşçi:</span>
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {detailsTarget.assignedToUser || (detailsTarget as any).assignedTo
                      ? `${(detailsTarget.assignedToUser || (detailsTarget as any).assignedTo).fullName} (${(detailsTarget.assignedToUser || (detailsTarget as any).assignedTo).email})`
                      : 'Təyin edilməyib'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Tapşırığı Verən Admin:</span>
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {detailsTarget.createdByUser || (detailsTarget as any).createdBy
                      ? `${(detailsTarget.createdByUser || (detailsTarget as any).createdBy).fullName} (${(detailsTarget.createdByUser || (detailsTarget as any).createdBy).email})`
                      : 'Sistem'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Yaradılma Tarixi:</span>
                  <span>{new Date(detailsTarget.createdAt).toLocaleString('az-AZ')}</span>
                </div>
                <div className="flex justify-between">
                  <span>Son Dəyişiklik:</span>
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
          2. YARATMA / REDAKTƏ MODALI (CREATE / EDIT TASK)
         ---------------------------------------------------- */}
      {(isCreateOpen || editTarget) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => { setIsCreateOpen(false); setEditTarget(null); }} />
          <div className="relative w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl p-6 overflow-hidden animate-zoom-in">
            <div className="flex justify-between items-center pb-4 border-b border-slate-100 dark:border-slate-850">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {editTarget ? 'Tapşırığı Redaktə Et' : 'Yeni Tapşırıq Yarat'}
              </h3>
              <button onClick={() => { setIsCreateOpen(false); setEditTarget(null); }} className="text-slate-400 hover:text-slate-600 transition-colors">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit(onSubmitForm)} className="py-4 space-y-4">
              <Input
                label="Tapşırıq Başlığı"
                id="title"
                placeholder="Müştəri şikayətini cavablandır"
                error={errors.title?.message}
                {...register('title')}
              />

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Tapşırıq Təsviri</label>
                <textarea
                  {...register('description')}
                  placeholder="Şikayətçi nömrəsi ilə əlaqə saxlayın, məsələni aydınlaşdırın..."
                  rows={3}
                  className={`w-full px-4 py-2 border ${
                    errors.description ? 'border-red-500 focus:ring-red-500/20' : 'border-slate-200 dark:border-slate-800'
                  } bg-white dark:bg-slate-900 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition-all`}
                />
                {errors.description?.message && (
                  <p className="text-xs font-medium text-red-500">{errors.description.message}</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Prioritet</label>
                  <select
                    {...register('priority')}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:ring-brand-500/20 focus:border-brand-500 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 transition-all duration-200"
                  >
                    <option value="LOW">Aşağı (LOW)</option>
                    <option value="MEDIUM">Orta (MEDIUM)</option>
                    <option value="HIGH">Yüksək (HIGH)</option>
                    <option value="URGENT">Təcili (URGENT)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Məsul İşçi</label>
                  <select
                    {...register('assignedToUserUid')}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:ring-brand-500/20 focus:border-brand-500 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 transition-all duration-200"
                  >
                    <option value="">İşçi Seçin...</option>
                    {employeesList.map((emp) => (
                      <option key={emp.uid} value={emp.uid}>
                        {emp.fullName?.trim() || emp.email}
                      </option>
                    ))}
                  </select>
                  {errors.assignedToUserUid?.message && (
                    <p className="text-xs font-medium text-red-500">{errors.assignedToUserUid.message as string}</p>
                  )}
                </div>
              </div>

              <Input
                label="Son İcra Tarixi (Deadline)"
                id="dueDate"
                type="datetime-local"
                error={errors.dueDate?.message}
                {...register('dueDate')}
              />

              <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-100 dark:border-slate-850">
                <Button variant="secondary" type="button" onClick={() => { setIsCreateOpen(false); setEditTarget(null); }}>
                  Ləğv et
                </Button>
                <Button variant="primary" type="submit" isLoading={createMutation.isPending || updateMutation.isPending}>
                  Yadda Saxla
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ----------------------------------------------------
          3. TAPŞIRIQ SİLMƏ MODALI (CONFIRM DELETE)
         ---------------------------------------------------- */}
      <ConfirmationModal
        isOpen={deleteTarget !== null}
        title="Tapşırığı Sil"
        message={`"${deleteTarget?.title}" tapşırığını silmək istədiyinizdən əminsiniz? Bu əməliyyat geri qaytarıla bilməz.`}
        isConfirming={deleteMutation.isPending}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.uid)}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};

export default AdminTasks;
