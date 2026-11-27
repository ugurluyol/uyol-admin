import React, { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  X,
  Edit3,
  Archive,
  Trash2,
  CheckSquare,
  Square,
  Plus,
  Paperclip,
  Download,
  Send,
  History,
  MessageSquare,
  Clock,
  Calendar,
  ExternalLink,
  AlertTriangle,
  MessageCircle,
  Loader2,
} from 'lucide-react';
import { tasksApi, TaskDetail, TaskStatusConfig } from '../../api/tasks.api';
import Button from '../../components/ui/Button';
import Skeleton from '../../components/ui/Skeleton';
import { useToast } from '../../components/ui/Toast';
import {
  ACTIVITY_LABELS_AZ,
  FALLBACK_STATUSES,
  formatBakuDateTime,
  formatFileSize,
  getRelatedEntityRoute,
  PRIORITY_META,
} from './tasksConfig';

interface TaskDetailDrawerProps {
  taskCode: string | null;
  onClose: () => void;
  onEdit: (task: TaskDetail) => void;
  statuses: TaskStatusConfig[];
  canManageTeam: boolean;
  canHardDelete: boolean;
}

export const TaskDetailDrawer: React.FC<TaskDetailDrawerProps> = ({
  taskCode,
  onClose,
  onEdit,
  statuses,
  canManageTeam,
  canHardDelete,
}) => {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  const [newChecklist, setNewChecklist] = useState('');
  const [commentBody, setCommentBody] = useState('');
  const [activeTab, setActiveTab] = useState<'comments' | 'activity'>('comments');
  const [reasonPrompt, setReasonPrompt] = useState<{ status: string; reason: string } | null>(null);

  const effectiveStatuses = statuses.length ? statuses : FALLBACK_STATUSES;

  const { data: task, isLoading, error } = useQuery({
    queryKey: ['task-detail', taskCode],
    queryFn: () => tasksApi.getTaskDetail(taskCode!),
    enabled: Boolean(taskCode),
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['task-detail', taskCode] });
    queryClient.invalidateQueries({ queryKey: ['tasks-list'] });
    queryClient.invalidateQueries({ queryKey: ['tasks-reports'] });
  };

  const statusMut = useMutation({
    mutationFn: ({ st, reason }: { st: string; reason?: string }) =>
      tasksApi.moveStatus(taskCode!, st, reason),
    onSuccess: () => {
      invalidateAll();
      setReasonPrompt(null);
      toast('success', 'Status yeniləndi');
    },
    onError: (e: any) => toast('error', e?.response?.data?.detail || 'Status yenilənmədi'),
  });

  const addChecklistMut = useMutation({
    mutationFn: (title: string) => tasksApi.addChecklistItem(taskCode!, title),
    onSuccess: () => {
      setNewChecklist('');
      invalidateAll();
    },
  });

  const toggleChecklistMut = useMutation({
    mutationFn: ({ id, isDone }: { id: number; isDone: boolean }) =>
      tasksApi.updateChecklistItem(taskCode!, id, { isDone }),
    onSuccess: invalidateAll,
  });

  const delChecklistMut = useMutation({
    mutationFn: (id: number) => tasksApi.deleteChecklistItem(taskCode!, id),
    onSuccess: invalidateAll,
  });

  const commentMut = useMutation({
    mutationFn: (body: string) => tasksApi.addComment(taskCode!, body),
    onSuccess: () => {
      setCommentBody('');
      invalidateAll();
      toast('success', 'Şərh əlavə edildi');
    },
    onError: (e: any) => toast('error', e?.response?.data?.detail || 'Şərh göndərilmədi'),
  });

  const uploadMut = useMutation({
    mutationFn: (file: File) => tasksApi.uploadAttachment(taskCode!, file),
    onSuccess: () => {
      invalidateAll();
      toast('success', 'Fayl yükləndi');
    },
    onError: (e: any) => toast('error', e?.response?.data?.detail || 'Fayl yüklənmədi'),
  });

  const archiveMut = useMutation({
    mutationFn: (hard: boolean) => tasksApi.deleteOrArchiveTask(taskCode!, hard),
    onSuccess: (res) => {
      invalidateAll();
      toast('success', res.mode === 'hard_deleted' ? 'Tapşırıq tam silindi' : 'Tapşırıq arxivləndi');
      onClose();
    },
    onError: (e: any) => toast('error', e?.response?.data?.detail || 'Əməliyyat alınmadı'),
  });

  if (!taskCode) return null;

  const handleStatusSelect = (newSt: string) => {
    const cfg = effectiveStatuses.find((s) => s.key === newSt);
    if (cfg?.requiresReason) {
      setReasonPrompt({ status: newSt, reason: '' });
      return;
    }
    statusMut.mutate({ st: newSt });
  };

  const handleDownload = async (attId: number, fileName: string) => {
    try {
      const blob = await tasksApi.downloadAttachmentBlob(attId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast('error', 'Fayl endirilə bilmədi');
    }
  };

  const doneCount = task?.checklist.filter((c) => c.isDone).length || 0;
  const totalCheck = task?.checklist.length || 0;
  const relatedLink = getRelatedEntityRoute(task?.relatedEntityType, task?.relatedEntityId);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/45 backdrop-blur-xs">
      <div className="w-full max-w-2xl h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
        {/* Top bar */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="px-2.5 py-1 rounded-lg bg-brand-50 dark:bg-brand-950/50 text-brand-700 dark:text-brand-300 font-mono font-bold text-xs">
              {taskCode}
            </span>
            {task?.source === 'whatsapp' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                <MessageCircle className="h-3 w-3" /> WhatsApp-dan əlavə edildi
              </span>
            )}
            {task?.isOverdue && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 text-[11px] font-semibold">
                <AlertTriangle className="h-3 w-3" /> Gecikib
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {task && (
              <button
                type="button"
                onClick={() => onEdit(task)}
                title="Redaktə et"
                className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Edit3 className="h-4 w-4" />
              </button>
            )}
            {task && canManageTeam && (
              <button
                type="button"
                onClick={() => archiveMut.mutate(false)}
                title="Arxivlə (yumşaq silmə)"
                className="p-2 rounded-xl text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40"
              >
                <Archive className="h-4 w-4" />
              </button>
            )}
            {task && canHardDelete && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(`${task.code} tamamilə silinsin? Bu əməliyyat geri qaytarılmır.`)) {
                    archiveMut.mutate(true);
                  }
                }}
                title="Tam sil (yalnız Admin)"
                className="p-2 rounded-xl text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {isLoading ? (
            <div className="space-y-4">
              <Skeleton className="h-8 w-3/4" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-40 w-full" />
            </div>
          ) : error || !task ? (
            <div className="p-6 text-center text-red-600">Tapşırıq detalları yüklənmədi və ya icazəniz yoxdur.</div>
          ) : (
            <>
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white leading-snug">{task.title}</h2>
                {task.description && (
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                    {task.description}
                  </p>
                )}
              </div>

              {/* Status + Quick metadata */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
                <div>
                  <span className="block text-[11px] font-semibold text-slate-400 mb-1">Status</span>
                  <select
                    value={task.status}
                    onChange={(e) => handleStatusSelect(e.target.value)}
                    disabled={statusMut.isPending}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                  >
                    {effectiveStatuses.map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <span className="block text-[11px] font-semibold text-slate-400 mb-1">Prioritet</span>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold ${PRIORITY_META[task.priority].bg} ${PRIORITY_META[task.priority].text}`}
                  >
                    <span className={`h-2 w-2 rounded-full ${PRIORITY_META[task.priority].dot}`} />
                    {PRIORITY_META[task.priority].label}
                  </span>
                </div>

                <div>
                  <span className="block text-[11px] font-semibold text-slate-400 mb-1">Son tarix</span>
                  <span className={`inline-flex items-center gap-1 text-xs font-medium ${task.isOverdue ? 'text-red-600 font-bold' : 'text-slate-700 dark:text-slate-300'}`}>
                    <Calendar className="h-3.5 w-3.5" />
                    {formatBakuDateTime(task.deadline)}
                  </span>
                </div>

                <div>
                  <span className="block text-[11px] font-semibold text-slate-400 mb-1">Kateqoriya</span>
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {task.category || '—'}
                  </span>
                </div>
              </div>

              {reasonPrompt && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 space-y-2">
                  <p className="text-xs font-semibold text-red-700 dark:text-red-300">
                    Bu status üçün səbəb qeyd edin:
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={reasonPrompt.reason}
                      onChange={(e) => setReasonPrompt({ ...reasonPrompt, reason: e.target.value })}
                      placeholder="Səbəb..."
                      className="flex-1 px-3 py-1.5 rounded-lg border border-red-300 bg-white dark:bg-slate-900 text-xs"
                    />
                    <Button
                      size="sm"
                      onClick={() => {
                        if (!reasonPrompt.reason.trim()) return;
                        statusMut.mutate({ st: reasonPrompt.status, reason: reasonPrompt.reason.trim() });
                      }}
                    >
                      Təsdiqlə
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => setReasonPrompt(null)}>
                      Ləğv et
                    </Button>
                  </div>
                </div>
              )}

              {task.statusReason && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300">
                  <strong>Status səbəbi:</strong> {task.statusReason}
                </div>
              )}

              {/* People, Tags, Time, Related entity */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="text-slate-400 font-semibold block mb-1">Məsul əməkdaş(lar)</span>
                  <div className="flex flex-wrap gap-1.5">
                    {task.assignees.length ? (
                      task.assignees.map((a) => (
                        <span key={a.id} className="px-2.5 py-1 rounded-full bg-brand-50 dark:bg-brand-950/40 text-brand-700 dark:text-brand-300 font-medium">
                          {a.fullName}
                        </span>
                      ))
                    ) : (
                      <span className="text-slate-400">Təyin edilməyib</span>
                    )}
                  </div>
                </div>

                <div>
                  <span className="text-slate-400 font-semibold block mb-1">Müşahidəçilər & Yaradan</span>
                  <p className="text-slate-600 dark:text-slate-300">
                    Yaradan: <strong>{task.creatorName}</strong>
                  </p>
                  {task.watchers.length > 0 && (
                    <p className="text-slate-500 mt-0.5">
                      Müşahidəçilər: {task.watchers.map((w) => w.fullName).join(', ')}
                    </p>
                  )}
                </div>

                {(task.estimatedMinutes != null || task.actualMinutes != null) && (
                  <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                    <Clock className="h-4 w-4 text-slate-400" />
                    <span>
                      Təxmini: <strong>{task.estimatedMinutes ?? '—'} dəq</strong> · Faktiki:{' '}
                      <strong>{task.actualMinutes ?? '—'} dəq</strong>
                    </span>
                  </div>
                )}

                {relatedLink && (
                  <div>
                    <Link
                      to={relatedLink}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-semibold hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Əlaqəli {task.relatedEntityType}: #{task.relatedEntityId}
                    </Link>
                  </div>
                )}
              </div>

              {task.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {task.tags.map((t) => (
                    <span
                      key={t.name}
                      className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                    >
                      #{t.name}
                    </span>
                  ))}
                </div>
              )}

              {/* Checklist */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                    Alt tapşırıqlar ({doneCount}/{totalCheck})
                  </h3>
                  {totalCheck > 0 && (
                    <div className="w-28 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 transition-all"
                        style={{ width: `${Math.round((doneCount / totalCheck) * 100)}%` }}
                      />
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  {task.checklist.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/60 dark:border-slate-800"
                    >
                      <button
                        type="button"
                        onClick={() => toggleChecklistMut.mutate({ id: item.id, isDone: !item.isDone })}
                        className="flex items-center gap-2 text-left text-xs flex-1"
                      >
                        {item.isDone ? (
                          <CheckSquare className="h-4 w-4 text-emerald-500 shrink-0" />
                        ) : (
                          <Square className="h-4 w-4 text-slate-400 shrink-0" />
                        )}
                        <span className={item.isDone ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-200'}>
                          {item.title}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => delChecklistMut.mutate(item.id)}
                        className="text-slate-400 hover:text-red-500 ml-2"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (newChecklist.trim()) addChecklistMut.mutate(newChecklist.trim());
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={newChecklist}
                    onChange={(e) => setNewChecklist(e.target.value)}
                    placeholder="Yeni alt tapşırıq əlavə et..."
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                  <Button type="submit" size="sm" variant="secondary" disabled={addChecklistMut.isPending}>
                    <Plus className="h-4 w-4" />
                  </Button>
                </form>
              </div>

              {/* Attachments */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <Paperclip className="h-4 w-4" /> Əlavə fayllar ({task.attachments.length})
                  </h3>
                  <input
                    ref={fileRef}
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) uploadMut.mutate(f);
                      if (fileRef.current) fileRef.current.value = '';
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => fileRef.current?.click()}
                    disabled={uploadMut.isPending}
                  >
                    {uploadMut.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <Plus className="h-3.5 w-3.5 mr-1" />}
                    Fayl yüklə
                  </Button>
                </div>

                {task.attachments.length === 0 ? (
                  <p className="text-xs text-slate-400">Hələ fayl əlavə edilməyib (şəkil, PDF, səs, video — maks. 15 MB).</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {task.attachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">{att.fileName}</p>
                          <p className="text-[11px] text-slate-400">
                            {formatFileSize(att.sizeBytes)} · {att.uploaderName}
                            {att.source === 'whatsapp' && ' · WhatsApp'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDownload(att.id, att.fileName)}
                          className="p-1.5 rounded-lg text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-950/40 shrink-0"
                          title="Yüklə"
                        >
                          <Download className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Comments & Activity Tabs */}
              <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('comments')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold ${
                      activeTab === 'comments'
                        ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300'
                        : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <MessageSquare className="h-3.5 w-3.5" /> Şərhlər ({task.comments.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('activity')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold ${
                      activeTab === 'activity'
                        ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300'
                        : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <History className="h-3.5 w-3.5" /> Aktivlik tarixçəsi ({task.activity.length})
                  </button>
                </div>

                {activeTab === 'comments' ? (
                  <div className="space-y-3">
                    {task.comments.length === 0 ? (
                      <p className="text-xs text-slate-400">Hələ şərh yoxdur. @ad yazaraq əməkdaşı qeyd edə bilərsiniz.</p>
                    ) : (
                      task.comments.map((c) => (
                        <div key={c.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">{c.authorName}</span>
                              {c.source === 'whatsapp' && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                                  <MessageCircle className="h-2.5 w-2.5" /> WhatsApp-dan əlavə edildi
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-slate-400">{formatBakuDateTime(c.createdAt)}</span>
                          </div>
                          <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap">{c.body}</p>
                        </div>
                      ))
                    )}

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (commentBody.trim()) commentMut.mutate(commentBody.trim());
                      }}
                      className="flex gap-2"
                    >
                      <input
                        type="text"
                        value={commentBody}
                        onChange={(e) => setCommentBody(e.target.value)}
                        placeholder="Şərh yazın (@ad ilə qeyd etmək olar)..."
                        className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      />
                      <Button type="submit" size="sm" disabled={commentMut.isPending}>
                        <Send className="h-3.5 w-3.5 mr-1" /> Göndər
                      </Button>
                    </form>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {task.activity.map((act) => (
                      <div key={act.id} className="flex items-start justify-between gap-3 text-xs py-1.5 border-b border-slate-100 dark:border-slate-800/70">
                        <div>
                          <span className="font-semibold text-slate-800 dark:text-slate-200">{act.actorName}</span>{' '}
                          <span className="text-slate-500">{ACTIVITY_LABELS_AZ[act.action] || act.action}</span>
                          {act.newValue && (
                            <span className="text-slate-700 dark:text-slate-300">
                              {act.oldValue ? `: ${act.oldValue} → ${act.newValue}` : `: ${act.newValue}`}
                            </span>
                          )}
                          {act.source === 'whatsapp' && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                              WhatsApp vasitəsilə
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-400 shrink-0">{formatBakuDateTime(act.createdAt)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
