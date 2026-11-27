import React, { useEffect, useState } from 'react';
import { X, Plus, Trash2, Calendar, Tag, Link2, Repeat, Clock } from 'lucide-react';
import {
  TaskCreatePayload,
  TaskItem,
  TaskPriority,
  TaskStatusConfig,
  TeamMember,
} from '../../api/tasks.api';
import Button from '../../components/ui/Button';
import {
  FALLBACK_STATUSES,
  fromBakuLocalToIso,
  PRIORITY_META,
  RELATED_ENTITY_OPTIONS,
  toBakuDateTimeLocalInput,
} from './tasksConfig';

interface TaskFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: TaskCreatePayload & { clearDeadline?: boolean; clearRecurrence?: boolean }) => Promise<void>;
  initialTask?: TaskItem | null;
  team: TeamMember[];
  statuses: TaskStatusConfig[];
  categories: string[];
  canAssignOthers: boolean;
  currentEmployeeId?: number;
  isSubmitting?: boolean;
}

export const TaskFormModal: React.FC<TaskFormModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  initialTask,
  team,
  statuses,
  categories,
  canAssignOthers,
  currentEmployeeId,
  isSubmitting = false,
}) => {
  const effectiveStatuses = statuses.length ? statuses : FALLBACK_STATUSES;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('new');
  const [statusReason, setStatusReason] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [deadlineLocal, setDeadlineLocal] = useState('');
  const [category, setCategory] = useState('');
  const [assigneeIds, setAssigneeIds] = useState<number[]>([]);
  const [watcherIds, setWatcherIds] = useState<number[]>([]);
  const [tagsInput, setTagsInput] = useState('');
  const [checklist, setChecklist] = useState<string[]>([]);
  const [newCheckItem, setNewCheckItem] = useState('');
  const [relatedEntityType, setRelatedEntityType] = useState('');
  const [relatedEntityId, setRelatedEntityId] = useState('');
  const [estimatedMinutes, setEstimatedMinutes] = useState('');
  const [actualMinutes, setActualMinutes] = useState('');
  const [recurrenceFreq, setRecurrenceFreq] = useState<'' | 'daily' | 'weekly' | 'monthly'>('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setFormError('');
    if (initialTask) {
      setTitle(initialTask.title);
      setDescription(initialTask.description || '');
      setStatus(initialTask.status);
      setStatusReason(initialTask.statusReason || '');
      setPriority(initialTask.priority);
      setDeadlineLocal(toBakuDateTimeLocalInput(initialTask.deadline));
      setCategory(initialTask.category || '');
      setAssigneeIds(initialTask.assigneeIds);
      setWatcherIds(initialTask.watcherIds);
      setTagsInput(initialTask.tags.map((t) => t.name).join(', '));
      setChecklist([]);
      setRelatedEntityType(initialTask.relatedEntityType || '');
      setRelatedEntityId(initialTask.relatedEntityId || '');
      setEstimatedMinutes(initialTask.estimatedMinutes != null ? String(initialTask.estimatedMinutes) : '');
      setActualMinutes(initialTask.actualMinutes != null ? String(initialTask.actualMinutes) : '');
      setRecurrenceFreq(initialTask.recurrence?.frequency || '');
    } else {
      setTitle('');
      setDescription('');
      setStatus('new');
      setStatusReason('');
      setPriority('medium');
      setDeadlineLocal('');
      setCategory(categories[0] || '');
      setAssigneeIds(currentEmployeeId ? [currentEmployeeId] : []);
      setWatcherIds([]);
      setTagsInput('');
      setChecklist([]);
      setNewCheckItem('');
      setRelatedEntityType('');
      setRelatedEntityId('');
      setEstimatedMinutes('');
      setActualMinutes('');
      setRecurrenceFreq('');
    }
  }, [isOpen, initialTask, currentEmployeeId, categories]);

  if (!isOpen) return null;

  const selectedStatusObj = effectiveStatuses.find((s) => s.key === status);
  const needsReason = Boolean(selectedStatusObj?.requiresReason);

  const toggleId = (list: number[], id: number, setter: (v: number[]) => void) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const handleAddChecklist = () => {
    const clean = newCheckItem.trim();
    if (!clean) return;
    setChecklist((prev) => [...prev, clean]);
    setNewCheckItem('');
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (title.trim().length < 2) {
      setFormError('Başlıq minimum 2 simvol olmalıdır');
      return;
    }
    if (needsReason && !statusReason.trim()) {
      setFormError('Blok və ya Ləğv statusu üçün səbəb yazılmalıdır');
      return;
    }

    const tags = tagsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const payload: TaskCreatePayload & { clearDeadline?: boolean; clearRecurrence?: boolean } = {
      title: title.trim(),
      description,
      status,
      statusReason: needsReason ? statusReason.trim() : null,
      priority,
      deadline: fromBakuLocalToIso(deadlineLocal),
      clearDeadline: Boolean(initialTask && !deadlineLocal),
      category: category || null,
      assigneeIds: canAssignOthers ? assigneeIds : currentEmployeeId ? [currentEmployeeId] : [],
      watcherIds,
      tags,
      checklist: initialTask ? undefined : checklist,
      relatedEntityType: relatedEntityType || null,
      relatedEntityId: relatedEntityType && relatedEntityId.trim() ? relatedEntityId.trim() : null,
      estimatedMinutes: estimatedMinutes ? Number(estimatedMinutes) : null,
      actualMinutes: actualMinutes ? Number(actualMinutes) : null,
      recurrence: recurrenceFreq ? { frequency: recurrenceFreq, intervalVal: 1, isActive: true } : null,
      clearRecurrence: Boolean(initialTask && !recurrenceFreq),
    };

    try {
      await onSubmit(payload);
    } catch (err: any) {
      setFormError(err?.response?.data?.detail || err?.response?.data?.message || 'Əməliyyat zamanı xəta baş verdi');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={initialTask ? 'Tapşırığı redaktə et' : 'Yeni tapşırıq yarat'}
        className="w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {initialTask ? `${initialTask.code} — Tapşırığı redaktə et` : 'Yeni Tapşırıq Yarat'}
            </h2>
            <p className="text-xs text-slate-500">Tarix və saat Asia/Baku vaxt zonası ilə saxlanılır</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="p-6 space-y-5">
          {formError && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-sm border border-red-200 dark:border-red-900">
              {formError}
            </div>
          )}

          {/* Title */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Başlıq *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Məs: Sürücü sənədlərinin təsdiqlənməsi..."
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-brand-500 focus:outline-none"
            />
          </div>

          {/* Description (Markdown) */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Təsvir (Markdown dəstəklənir)
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ətraflı izahat, addımlar və gözlənilən nəticə..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-brand-500 focus:outline-none"
            />
          </div>

          {/* Status, Priority, Category, Deadline */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {effectiveStatuses.map((st) => (
                  <option key={st.key} value={st.key}>
                    {st.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Prioritet</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {(Object.keys(PRIORITY_META) as TaskPriority[]).map((k) => (
                  <option key={k} value={k}>
                    {PRIORITY_META[k].label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Layihə / Kateqoriya</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="">Seçilməyib</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="flex items-center gap-1 text-xs font-semibold text-slate-500 mb-1">
                <Calendar className="h-3.5 w-3.5" /> Son tarix + saat
              </label>
              <input
                type="datetime-local"
                value={deadlineLocal}
                onChange={(e) => setDeadlineLocal(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
          </div>

          {needsReason && (
            <div>
              <label className="block text-xs font-semibold text-red-600 mb-1">
                Status səbəbi (məcburi) *
              </label>
              <input
                type="text"
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                placeholder="Blok və ya ləğv edilmə səbəbini qeyd edin..."
                required
                className="w-full px-3.5 py-2 rounded-xl border border-red-300 dark:border-red-800 bg-red-50/40 dark:bg-red-950/20 text-sm"
              />
            </div>
          )}

          {/* Assignees & Watchers */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1.5">
                Məsul əməkdaş(lar) {!canAssignOthers && '(yalnız özünüz)'}
              </label>
              <div className="max-h-36 overflow-y-auto p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950 space-y-1">
                {team.map((m) => {
                  const disabled = !canAssignOthers && m.id !== currentEmployeeId;
                  return (
                    <label
                      key={m.id}
                      className={`flex items-center gap-2 px-2 py-1 rounded-lg text-xs cursor-pointer ${
                        disabled ? 'opacity-40 cursor-not-allowed' : 'hover:bg-white dark:hover:bg-slate-800'
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={disabled}
                        checked={assigneeIds.includes(m.id)}
                        onChange={() => toggleId(assigneeIds, m.id, setAssigneeIds)}
                        className="rounded text-brand-600"
                      />
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate">{m.fullName}</span>
                      <span className="text-[11px] text-slate-400 truncate">({m.taskRole})</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1.5">Müşahidəçilər (Watchers)</label>
              <div className="max-h-36 overflow-y-auto p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950 space-y-1">
                {team.map((m) => (
                  <label
                    key={m.id}
                    className="flex items-center gap-2 px-2 py-1 rounded-lg text-xs cursor-pointer hover:bg-white dark:hover:bg-slate-800"
                  >
                    <input
                      type="checkbox"
                      checked={watcherIds.includes(m.id)}
                      onChange={() => toggleId(watcherIds, m.id, setWatcherIds)}
                      className="rounded text-brand-600"
                    />
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">{m.fullName}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          {/* Tags, Recurrence, Time Estimates */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="flex items-center gap-1 text-xs font-semibold text-slate-500 mb-1">
                <Tag className="h-3.5 w-3.5" /> Etiketlər (vergüllə)
              </label>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="sürücü, təcili, bug"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <div>
              <label className="flex items-center gap-1 text-xs font-semibold text-slate-500 mb-1">
                <Repeat className="h-3.5 w-3.5" /> Təkrarlanma
              </label>
              <select
                value={recurrenceFreq}
                onChange={(e) => setRecurrenceFreq(e.target.value as '' | 'daily' | 'weekly' | 'monthly')}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="">Təkrarlanmır</option>
                <option value="daily">Gündəlik</option>
                <option value="weekly">Həftəlik</option>
                <option value="monthly">Aylıq</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="flex items-center gap-1 text-xs font-semibold text-slate-500 mb-1">
                  <Clock className="h-3.5 w-3.5" /> Təxmini (dəq)
                </label>
                <input
                  type="number"
                  min={0}
                  value={estimatedMinutes}
                  onChange={(e) => setEstimatedMinutes(e.target.value)}
                  placeholder="60"
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Faktiki (dəq)</label>
                <input
                  type="number"
                  min={0}
                  value={actualMinutes}
                  onChange={(e) => setActualMinutes(e.target.value)}
                  placeholder="45"
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
            </div>
          </div>

          {/* Related UYOL entity */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
            <div>
              <label className="flex items-center gap-1 text-xs font-semibold text-slate-500 mb-1">
                <Link2 className="h-3.5 w-3.5" /> Əlaqəli UYOL obyekti (istəyə bağlı)
              </label>
              <select
                value={relatedEntityType}
                onChange={(e) => setRelatedEntityType(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              >
                {RELATED_ENTITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Obyekt ID-si</label>
              <input
                type="text"
                disabled={!relatedEntityType}
                value={relatedEntityId}
                onChange={(e) => setRelatedEntityId(e.target.value)}
                placeholder="Məs: 1042 və ya UID"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm disabled:opacity-50"
              />
            </div>
          </div>

          {/* Initial Checklist (Create only) */}
          {!initialTask && (
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1.5">Alt tapşırıqlar (Checklist)</label>
              <div className="flex gap-2 mb-2">
                <input
                  type="text"
                  value={newCheckItem}
                  onChange={(e) => setNewCheckItem(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddChecklist();
                    }
                  }}
                  placeholder="Alt tapşırıq əlavə et..."
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
                <Button type="button" variant="secondary" onClick={handleAddChecklist}>
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
              {checklist.length > 0 && (
                <ul className="space-y-1">
                  {checklist.map((item, idx) => (
                    <li
                      key={idx}
                      className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 text-xs"
                    >
                      <span>{item}</span>
                      <button
                        type="button"
                        onClick={() => setChecklist((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-red-500 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="secondary" onClick={onClose}>
              Ləğv et
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Yadda saxlanılır...' : initialTask ? 'Yadda saxla' : 'Tapşırıq yarat'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
