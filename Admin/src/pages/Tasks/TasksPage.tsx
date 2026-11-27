import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Kanban,
  List,
  Calendar as CalendarIcon,
  BarChart2,
  Settings as SettingsIcon,
  Plus,
  Bell,
  RefreshCw,
  CheckCheck,
} from 'lucide-react';
import {
  TaskCreatePayload,
  TaskDetail,
  TaskFilterParams,
  TaskItem,
  tasksApi,
} from '../../api/tasks.api';
import Button from '../../components/ui/Button';
import Skeleton from '../../components/ui/Skeleton';
import { useToast } from '../../components/ui/Toast';
import { FALLBACK_STATUSES, formatBakuDateTime } from './tasksConfig';
import { TaskFiltersBar } from './TaskFiltersBar';
import { TaskKanbanView } from './TaskKanbanView';
import { TaskListView } from './TaskListView';
import { TaskCalendarView } from './TaskCalendarView';
import { TaskReportsView } from './TaskReportsView';
import { TaskSettingsView } from './TaskSettingsView';
import { TaskFormModal } from './TaskFormModal';
import { TaskDetailDrawer } from './TaskDetailDrawer';

type ViewMode = 'board' | 'list' | 'calendar' | 'reports' | 'settings';

export const TasksPage: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { code: routeCode } = useParams<{ code?: string }>();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const resolveView = (): ViewMode => {
    if (location.pathname.endsWith('/list')) return 'list';
    if (location.pathname.endsWith('/calendar')) return 'calendar';
    if (location.pathname.endsWith('/reports')) return 'reports';
    if (location.pathname.endsWith('/settings')) return 'settings';
    return 'board';
  };
  const activeView = resolveView();

  const [filters, setFilters] = useState<TaskFilterParams>({ sortBy: 'created_at', sortDir: 'desc' });
  const [initializedMineDefault, setInitializedMineDefault] = useState(false);
  const [selectedCode, setSelectedCode] = useState<string | null>(routeCode || null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    if (routeCode) setSelectedCode(routeCode);
  }, [routeCode]);

  const { data: me } = useQuery({
    queryKey: ['tasks-me'],
    queryFn: tasksApi.getMe,
  });

  // Default "Mənim tapşırıqlarım" for employee role
  useEffect(() => {
    if (me && !initializedMineDefault) {
      if (me.actor.taskRole === 'employee') {
        setFilters((prev) => ({ ...prev, mine: true }));
      }
      setInitializedMineDefault(true);
    }
  }, [me, initializedMineDefault]);

  const { data: team = [] } = useQuery({
    queryKey: ['tasks-team'],
    queryFn: tasksApi.getTeam,
  });

  const { data: tags = [] } = useQuery({
    queryKey: ['tasks-tags'],
    queryFn: tasksApi.getTags,
  });

  const { data: wsSettings } = useQuery({
    queryKey: ['tasks-settings'],
    queryFn: tasksApi.getSettings,
  });

  const {
    data: tasksData,
    isLoading: isTasksLoading,
    isFetching: isTasksFetching,
    refetch: refetchTasks,
  } = useQuery({
    queryKey: ['tasks-list', filters],
    queryFn: () => tasksApi.listTasks(filters),
    refetchInterval: 15000, // Real-time 15s polling for WhatsApp/team updates
    enabled: activeView === 'board' || activeView === 'list' || activeView === 'calendar',
  });

  const { data: notifData } = useQuery({
    queryKey: ['tasks-notifications'],
    queryFn: tasksApi.getNotifications,
    refetchInterval: 20000,
  });

  const markReadMut = useMutation({
    mutationFn: tasksApi.markAllNotificationsRead,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['tasks-notifications'] }),
  });

  const createMut = useMutation({
    mutationFn: tasksApi.createTask,
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['tasks-list'] });
      queryClient.invalidateQueries({ queryKey: ['tasks-reports'] });
      queryClient.invalidateQueries({ queryKey: ['tasks-tags'] });
      setIsFormOpen(false);
      toast('success', `${created.code} tapşırığı yaradıldı`);
    },
  });

  const updateMut = useMutation({
    mutationFn: ({ code, payload }: { code: string; payload: Partial<TaskCreatePayload> & { clearDeadline?: boolean; clearRecurrence?: boolean } }) =>
      tasksApi.updateTask(code, payload),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['tasks-list'] });
      queryClient.invalidateQueries({ queryKey: ['task-detail', updated.code] });
      queryClient.invalidateQueries({ queryKey: ['tasks-reports'] });
      queryClient.invalidateQueries({ queryKey: ['tasks-tags'] });
      setIsFormOpen(false);
      setEditingTask(null);
      toast('success', `${updated.code} yeniləndi`);
    },
  });

  // Optimistic Kanban Drag-and-Drop status move
  const moveStatusMut = useMutation({
    mutationFn: ({ task, status, reason }: { task: TaskItem; status: string; reason?: string }) =>
      tasksApi.moveStatus(task.code, status, reason),
    onMutate: async ({ task, status }) => {
      await queryClient.cancelQueries({ queryKey: ['tasks-list', filters] });
      const prev = queryClient.getQueryData<{ items: TaskItem[]; total: number }>(['tasks-list', filters]);
      if (prev) {
        queryClient.setQueryData(['tasks-list', filters], {
          ...prev,
          items: prev.items.map((item) => (item.id === task.id ? { ...item, status } : item)),
        });
      }
      return { prev };
    },
    onError: (err: any, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(['tasks-list', filters], ctx.prev);
      toast('error', err?.response?.data?.detail || 'Status dəyişdirilə bilmədi');
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks-list'] });
      queryClient.invalidateQueries({ queryKey: ['tasks-reports'] });
    },
  });

  const bulkMut = useMutation({
    mutationFn: tasksApi.bulkAction,
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['tasks-list'] });
      queryClient.invalidateQueries({ queryKey: ['tasks-reports'] });
      toast('success', `${res.affected} tapşırıq üzərində əməliyyat tamamlandı`);
    },
    onError: (e: any) => toast('error', e?.response?.data?.detail || 'Toplu əməliyyat alınmadı'),
  });

  const statuses = wsSettings?.statuses?.length ? wsSettings.statuses : FALLBACK_STATUSES;
  const categories = wsSettings?.categories || ['Tətbiq', 'Landing', 'Sürücü dəstəyi', 'Marketinq', 'Hüquqi', 'Əməliyyat'];
  const tasks = tasksData?.items || [];

  const handleSortToggle = (sortBy: TaskFilterParams['sortBy']) => {
    setFilters((prev) => ({
      ...prev,
      sortBy,
      sortDir: prev.sortBy === sortBy && prev.sortDir === 'asc' ? 'desc' : 'asc',
    }));
  };

  const navTabs: { key: ViewMode; to: string; label: string; icon: React.ComponentType<any> }[] = [
    { key: 'board', to: '/tasks/board', label: 'Panom (Kanban)', icon: Kanban },
    { key: 'list', to: '/tasks/list', label: 'Siyahı', icon: List },
    { key: 'calendar', to: '/tasks/calendar', label: 'Təqvim', icon: CalendarIcon },
    { key: 'reports', to: '/tasks/reports', label: 'Hesabatlar', icon: BarChart2 },
    { key: 'settings', to: '/tasks/settings', label: 'Ayarlar', icon: SettingsIcon },
  ];

  return (
    <div className="space-y-5">
      {/* Top Workspace Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
          {navTabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => navigate(t.to)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
                activeView === t.key
                  ? 'bg-brand-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <t.icon className="h-4 w-4" />
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {/* Task In-App Notification Bell */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((o) => !o)}
              className="relative p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50"
              title="Tapşırıq bildirişləri"
            >
              <Bell className="h-4 w-4" />
              {(notifData?.unreadCount || 0) > 0 && (
                <span className="absolute -top-1 -right-1 px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold">
                  {notifData!.unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-80 max-h-96 overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl z-40 p-3 space-y-2">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100">Tapşırıq Bildirişləri</span>
                  <button
                    type="button"
                    onClick={() => markReadMut.mutate()}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-600 hover:underline"
                  >
                    <CheckCheck className="h-3.5 w-3.5" /> Hamısını oxu
                  </button>
                </div>
                {!notifData?.items.length ? (
                  <p className="py-6 text-center text-xs text-slate-400">Yeni bildiriş yoxdur.</p>
                ) : (
                  notifData.items.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        if (n.taskCode) setSelectedCode(n.taskCode);
                      }}
                      className={`w-full text-left p-2.5 rounded-xl text-xs transition-colors ${
                        n.isRead ? 'hover:bg-slate-50 dark:hover:bg-slate-800/40' : 'bg-brand-50/70 dark:bg-brand-950/30'
                      }`}
                    >
                      <p className="font-bold text-slate-800 dark:text-slate-100">{n.title}</p>
                      <p className="text-slate-600 dark:text-slate-300 line-clamp-2 mt-0.5">{n.body}</p>
                      <span className="block text-[10px] text-slate-400 mt-1">{formatBakuDateTime(n.createdAt)}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {(activeView === 'board' || activeView === 'list' || activeView === 'calendar') && (
            <button
              type="button"
              onClick={() => refetchTasks()}
              className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-500 hover:bg-slate-50"
              title="Yenilə"
            >
              <RefreshCw className={`h-4 w-4 ${isTasksFetching ? 'animate-spin text-brand-600' : ''}`} />
            </button>
          )}

          <Button
            onClick={() => {
              setEditingTask(null);
              setIsFormOpen(true);
            }}
          >
            <Plus className="h-4 w-4 mr-1.5" /> Yeni Tapşırıq
          </Button>
        </div>
      </div>

      {/* Filters for Kanban / List / Calendar */}
      {(activeView === 'board' || activeView === 'list' || activeView === 'calendar') && (
        <TaskFiltersBar
          filters={filters}
          onChange={setFilters}
          team={team}
          statuses={statuses}
          categories={categories}
          tags={tags}
          canManageTeam={Boolean(me?.canManageTeam)}
        />
      )}

      {/* Active View Body */}
      {activeView === 'reports' ? (
        <TaskReportsView />
      ) : activeView === 'settings' ? (
        <TaskSettingsView me={me} team={team} workspaceSettings={wsSettings} />
      ) : isTasksLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-80 w-full rounded-2xl" />
          ))}
        </div>
      ) : activeView === 'board' ? (
        <TaskKanbanView
          tasks={tasks}
          statuses={statuses}
          onMoveStatus={(task, status, reason) => moveStatusMut.mutate({ task, status, reason })}
          onSelectTask={(code) => setSelectedCode(code)}
        />
      ) : activeView === 'list' ? (
        <TaskListView
          tasks={tasks}
          statuses={statuses}
          team={team}
          filters={filters}
          onChangeSort={handleSortToggle}
          onSelectTask={(code) => setSelectedCode(code)}
          onBulkAction={async (payload) => {
            await bulkMut.mutateAsync(payload);
          }}
          canManageTeam={Boolean(me?.canManageTeam)}
          canHardDelete={Boolean(me?.canHardDelete)}
        />
      ) : (
        <TaskCalendarView tasks={tasks} onSelectTask={(code) => setSelectedCode(code)} />
      )}

      {/* Create / Edit Modal */}
      <TaskFormModal
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setEditingTask(null);
        }}
        initialTask={editingTask}
        team={team}
        statuses={statuses}
        categories={categories}
        canAssignOthers={Boolean(me?.canAssignOthers)}
        currentEmployeeId={me?.actor.id}
        isSubmitting={createMut.isPending || updateMut.isPending}
        onSubmit={async (payload) => {
          if (editingTask) {
            await updateMut.mutateAsync({ code: editingTask.code, payload });
          } else {
            await createMut.mutateAsync(payload);
          }
        }}
      />

      {/* Detail Slide-over Drawer */}
      <TaskDetailDrawer
        taskCode={selectedCode}
        onClose={() => {
          setSelectedCode(null);
          if (routeCode) navigate('/tasks/board');
        }}
        onEdit={(task: TaskDetail) => {
          setEditingTask(task);
          setIsFormOpen(true);
        }}
        statuses={statuses}
        canManageTeam={Boolean(me?.canManageTeam)}
        canHardDelete={Boolean(me?.canHardDelete)}
      />
    </div>
  );
};

export default TasksPage;
