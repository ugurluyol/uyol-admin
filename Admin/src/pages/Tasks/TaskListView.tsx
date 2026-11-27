import React, { useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowUpDown,
  MessageCircle,
  Trash2,
  UserPlus,
  CheckCircle2,
} from 'lucide-react';
import { TaskFilterParams, TaskItem, TaskStatusConfig, TeamMember } from '../../api/tasks.api';
import Button from '../../components/ui/Button';
import { FALLBACK_STATUSES, formatBakuDateTime, PRIORITY_META } from './tasksConfig';

interface TaskListViewProps {
  tasks: TaskItem[];
  statuses: TaskStatusConfig[];
  team: TeamMember[];
  filters: TaskFilterParams;
  onChangeSort: (sortBy: TaskFilterParams['sortBy']) => void;
  onSelectTask: (code: string) => void;
  onBulkAction: (payload: {
    taskIds: number[];
    action: 'assign' | 'status' | 'archive' | 'restore' | 'delete';
    assigneeIds?: number[];
    status?: string;
    statusReason?: string;
  }) => Promise<void>;
  canManageTeam: boolean;
  canHardDelete: boolean;
}

export const TaskListView: React.FC<TaskListViewProps> = ({
  tasks,
  statuses,
  team,
  filters,
  onChangeSort,
  onSelectTask,
  onBulkAction,
  canManageTeam,
  canHardDelete,
}) => {
  const effectiveStatuses = statuses.length ? statuses : FALLBACK_STATUSES;
  const statusMap = Object.fromEntries(effectiveStatuses.map((s) => [s.key, s]));
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkStatus, setBulkStatus] = useState('');
  const [bulkAssignee, setBulkAssignee] = useState('');
  const [busy, setBusy] = useState(false);

  const allSelected = tasks.length > 0 && selectedIds.length === tasks.length;

  const toggleAll = () => {
    setSelectedIds(allSelected ? [] : tasks.map((t) => t.id));
  };

  const toggleOne = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const runBulk = async (
    action: 'assign' | 'status' | 'archive' | 'restore' | 'delete',
    extra: { assigneeIds?: number[]; status?: string; statusReason?: string } = {}
  ) => {
    if (!selectedIds.length) return;
    setBusy(true);
    try {
      await onBulkAction({ taskIds: selectedIds, action, ...extra });
      setSelectedIds([]);
      setBulkStatus('');
      setBulkAssignee('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Bulk toolbar */}
      {canManageTeam && selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 p-3 rounded-2xl bg-brand-50 dark:bg-brand-950/40 border border-brand-200 dark:border-brand-800 text-xs">
          <span className="font-bold text-brand-700 dark:text-brand-300 mr-2">
            {selectedIds.length} tapşırıq seçildi:
          </span>

          <div className="flex items-center gap-1">
            <select
              value={bulkStatus}
              onChange={(e) => setBulkStatus(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="">Status dəyiş...</option>
              {effectiveStatuses
                .filter((s) => !s.requiresReason)
                .map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
            </select>
            <Button
              size="sm"
              disabled={!bulkStatus || busy}
              onClick={() => runBulk('status', { status: bulkStatus })}
            >
              <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Tətbiq et
            </Button>
          </div>

          <div className="flex items-center gap-1">
            <select
              value={bulkAssignee}
              onChange={(e) => setBulkAssignee(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="">Əməkdaş təyin et...</option>
              {team.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              variant="secondary"
              disabled={!bulkAssignee || busy}
              onClick={() => runBulk('assign', { assigneeIds: [Number(bulkAssignee)] })}
            >
              <UserPlus className="h-3.5 w-3.5 mr-1" /> Təyin et
            </Button>
          </div>

          <Button size="sm" variant="secondary" disabled={busy} onClick={() => runBulk('archive')}>
            <Archive className="h-3.5 w-3.5 mr-1" /> Arxivlə
          </Button>

          {canHardDelete && (
            <Button
              size="sm"
              variant="danger"
              disabled={busy}
              onClick={() => {
                if (window.confirm(`Seçilmiş ${selectedIds.length} tapşırıq tam silinsin?`)) {
                  runBulk('delete');
                }
              }}
            >
              <Trash2 className="h-3.5 w-3.5 mr-1" /> Tam sil
            </Button>
          )}
        </div>
      )}

      {/* Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-400 bg-slate-50/70 dark:bg-slate-950/60">
              {canManageTeam && (
                <th className="py-3 px-3 w-10">
                  <input type="checkbox" checked={allSelected} onChange={toggleAll} className="rounded text-brand-600" />
                </th>
              )}
              <th className="py-3 px-3">
                <button type="button" onClick={() => onChangeSort('code')} className="inline-flex items-center gap-1 hover:text-slate-700">
                  Kod <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="py-3 px-3">Başlıq</th>
              <th className="py-3 px-3">
                <button type="button" onClick={() => onChangeSort('status')} className="inline-flex items-center gap-1 hover:text-slate-700">
                  Status <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="py-3 px-3">
                <button type="button" onClick={() => onChangeSort('priority')} className="inline-flex items-center gap-1 hover:text-slate-700">
                  Prioritet <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="py-3 px-3">Məsul əməkdaş</th>
              <th className="py-3 px-3">Layihə</th>
              <th className="py-3 px-3">
                <button type="button" onClick={() => onChangeSort('deadline')} className="inline-flex items-center gap-1 hover:text-slate-700">
                  Son tarix ({filters.sortBy === 'deadline' ? filters.sortDir : ''}) <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
            {tasks.length === 0 ? (
              <tr>
                <td colSpan={canManageTeam ? 8 : 7} className="py-12 text-center text-slate-400">
                  Filtrə uyğun tapşırıq tapılmadı.
                </td>
              </tr>
            ) : (
              tasks.map((task) => {
                const st = statusMap[task.status];
                const pr = PRIORITY_META[task.priority];
                return (
                  <tr
                    key={task.id}
                    className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors ${
                      task.archivedAt ? 'opacity-60' : ''
                    }`}
                  >
                    {canManageTeam && (
                      <td className="py-3 px-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(task.id)}
                          onChange={() => toggleOne(task.id)}
                          className="rounded text-brand-600"
                        />
                      </td>
                    )}
                    <td className="py-3 px-3 font-mono font-bold text-brand-600 dark:text-brand-400 whitespace-nowrap">
                      <button type="button" onClick={() => onSelectTask(task.code)} className="hover:underline">
                        {task.code}
                      </button>
                    </td>
                    <td className="py-3 px-3 max-w-sm">
                      <button
                        type="button"
                        onClick={() => onSelectTask(task.code)}
                        className="text-left font-semibold text-slate-900 dark:text-slate-100 hover:text-brand-600 flex items-center gap-1.5"
                      >
                        <span className="truncate">{task.title}</span>
                        {task.source === 'whatsapp' && (
                          <span title="WhatsApp-dan əlavə edildi" className="text-emerald-600 shrink-0">
                            <MessageCircle className="h-3.5 w-3.5" />
                          </span>
                        )}
                      </button>
                      {task.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {task.tags.slice(0, 3).map((tg) => (
                            <span key={tg.name} className="text-[10px] text-slate-400">
                              #{tg.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800"
                      >
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: st?.color || '#64748b' }} />
                        {st?.label || task.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${pr.bg} ${pr.text}`}>
                        {pr.label}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <span className="text-slate-700 dark:text-slate-300">
                        {task.assignees.map((a) => a.fullName).join(', ') || '—'}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-slate-500 whitespace-nowrap">{task.category || '—'}</td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className={`inline-flex items-center gap-1 ${task.isOverdue ? 'text-red-600 font-bold' : 'text-slate-600 dark:text-slate-300'}`}>
                        {task.isOverdue && <AlertTriangle className="h-3.5 w-3.5" />}
                        {formatBakuDateTime(task.deadline)}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
