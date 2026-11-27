import React, { useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckSquare,
  MessageSquare,
  Paperclip,
  MessageCircle,
  GripVertical,
} from 'lucide-react';
import { TaskItem, TaskStatusConfig } from '../../api/tasks.api';
import Button from '../../components/ui/Button';
import { FALLBACK_STATUSES, formatBakuDateTime, PRIORITY_META } from './tasksConfig';

interface TaskKanbanViewProps {
  tasks: TaskItem[];
  statuses: TaskStatusConfig[];
  onMoveStatus: (task: TaskItem, newStatus: string, reason?: string) => void;
  onSelectTask: (code: string) => void;
}

export const TaskKanbanView: React.FC<TaskKanbanViewProps> = ({
  tasks,
  statuses,
  onMoveStatus,
  onSelectTask,
}) => {
  const columns = (statuses.length ? statuses : FALLBACK_STATUSES).slice().sort((a, b) => a.order - b.order);
  const [draggedTask, setDraggedTask] = useState<TaskItem | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);
  const [reasonModal, setReasonModal] = useState<{ task: TaskItem; targetStatus: TaskStatusConfig; reason: string } | null>(null);

  const handleDropOnColumn = (col: TaskStatusConfig) => {
    setDragOverCol(null);
    if (!draggedTask || draggedTask.status === col.key) {
      setDraggedTask(null);
      return;
    }
    if (col.requiresReason) {
      setReasonModal({ task: draggedTask, targetStatus: col, reason: '' });
      setDraggedTask(null);
      return;
    }
    onMoveStatus(draggedTask, col.key);
    setDraggedTask(null);
  };

  return (
    <>
      <div className="flex gap-4 overflow-x-auto pb-4 -mx-1 px-1">
        {columns.map((col) => {
          const colTasks = tasks.filter((t) => t.status === col.key);
          const isOver = dragOverCol === col.key;
          return (
            <div
              key={col.key}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverCol(col.key);
              }}
              onDragLeave={() => setDragOverCol(null)}
              onDrop={() => handleDropOnColumn(col)}
              className={`flex-shrink-0 w-72 rounded-2xl border transition-colors flex flex-col max-h-[72vh] ${
                isOver
                  ? 'border-brand-500 bg-brand-50/40 dark:bg-brand-950/20'
                  : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60'
              }`}
            >
              {/* Column Header */}
              <div className="flex items-center justify-between px-3.5 py-3 border-b border-slate-200/70 dark:border-slate-800">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: col.color }} />
                  <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">{col.label}</h3>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700">
                  {colTasks.length}
                </span>
              </div>

              {/* Cards */}
              <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
                {colTasks.length === 0 ? (
                  <div className="py-8 text-center text-[11px] text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                    Tapşırıq yoxdur
                  </div>
                ) : (
                  colTasks.map((task) => {
                    const pr = PRIORITY_META[task.priority];
                    return (
                      <div
                        key={task.id}
                        draggable
                        onDragStart={() => setDraggedTask(task)}
                        onDragEnd={() => {
                          setDraggedTask(null);
                          setDragOverCol(null);
                        }}
                        onClick={() => onSelectTask(task.code)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectTask(task.code);
                          }
                        }}
                        className={`group p-3 rounded-xl bg-white dark:bg-slate-900 border shadow-xs hover:shadow-md transition-all cursor-pointer select-none ${
                          task.isOverdue
                            ? 'border-red-300 dark:border-red-800 ring-1 ring-red-200/60 dark:ring-red-900/40'
                            : 'border-slate-200/80 dark:border-slate-800 hover:border-brand-300 dark:hover:border-brand-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <div className="flex items-center gap-1.5">
                            <GripVertical className="h-3.5 w-3.5 text-slate-300 group-hover:text-slate-400" />
                            <span className="font-mono text-[11px] font-bold text-brand-600 dark:text-brand-400">
                              {task.code}
                            </span>
                            {task.source === 'whatsapp' && (
                              <span title="WhatsApp-dan əlavə edildi" className="text-emerald-600">
                                <MessageCircle className="h-3.5 w-3.5" />
                              </span>
                            )}
                          </div>
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${pr.bg} ${pr.text}`}>
                            {pr.label}
                          </span>
                        </div>

                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 line-clamp-2 mb-2">
                          {task.title}
                        </p>

                        {task.category && (
                          <span className="inline-block px-2 py-0.5 mb-2 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                            {task.category}
                          </span>
                        )}

                        {task.deadline && (
                          <div
                            className={`flex items-center gap-1 text-[11px] mb-2 ${
                              task.isOverdue ? 'text-red-600 font-bold' : 'text-slate-500'
                            }`}
                          >
                            {task.isOverdue ? (
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                            ) : (
                              <Calendar className="h-3 w-3 shrink-0" />
                            )}
                            <span>{formatBakuDateTime(task.deadline)}</span>
                          </div>
                        )}

                        <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800/70">
                          <div className="flex -space-x-1.5">
                            {task.assignees.slice(0, 3).map((a) => (
                              <span
                                key={a.id}
                                title={a.fullName}
                                className="h-6 w-6 rounded-full bg-brand-100 dark:bg-brand-950 text-brand-700 dark:text-brand-300 border border-white dark:border-slate-900 flex items-center justify-center text-[10px] font-bold"
                              >
                                {a.fullName[0]?.toUpperCase() || '?'}
                              </span>
                            ))}
                            {task.assignees.length > 3 && (
                              <span className="h-6 w-6 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-white dark:border-slate-900 flex items-center justify-center text-[10px] font-bold">
                                +{task.assignees.length - 3}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 text-[11px] text-slate-400">
                            {task.checklistSummary.total > 0 && (
                              <span className="inline-flex items-center gap-0.5">
                                <CheckSquare className="h-3 w-3" />
                                {task.checklistSummary.done}/{task.checklistSummary.total}
                              </span>
                            )}
                            {task.commentsCount > 0 && (
                              <span className="inline-flex items-center gap-0.5">
                                <MessageSquare className="h-3 w-3" />
                                {task.commentsCount}
                              </span>
                            )}
                            {task.attachmentsCount > 0 && (
                              <span className="inline-flex items-center gap-0.5">
                                <Paperclip className="h-3 w-3" />
                                {task.attachmentsCount}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Blocked/Cancelled reason modal on drag-drop */}
      {reasonModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {reasonModal.task.code} → {reasonModal.targetStatus.label}
            </h3>
            <p className="text-xs text-slate-500">
              Bu statusa keçmək üçün səbəb yazmaq məcburidir:
            </p>
            <textarea
              rows={3}
              autoFocus
              value={reasonModal.reason}
              onChange={(e) => setReasonModal({ ...reasonModal, reason: e.target.value })}
              placeholder="Səbəbi ətraflı yazın..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setReasonModal(null)}>
                Ləğv et
              </Button>
              <Button
                disabled={!reasonModal.reason.trim()}
                onClick={() => {
                  onMoveStatus(reasonModal.task, reasonModal.targetStatus.key, reasonModal.reason.trim());
                  setReasonModal(null);
                }}
              >
                Təsdiqlə
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
