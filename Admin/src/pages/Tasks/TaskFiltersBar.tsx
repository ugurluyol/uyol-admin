import React from 'react';
import { Search, Filter, RotateCcw, AlertTriangle, User, Eye, PenTool } from 'lucide-react';
import { TaskFilterParams, TaskPriority, TaskStatusConfig, TaskTag, TeamMember } from '../../api/tasks.api';
import { FALLBACK_STATUSES, PRIORITY_META } from './tasksConfig';

interface TaskFiltersBarProps {
  filters: TaskFilterParams;
  onChange: (next: TaskFilterParams) => void;
  team: TeamMember[];
  statuses: TaskStatusConfig[];
  categories: string[];
  tags: TaskTag[];
  canManageTeam: boolean;
}

export const TaskFiltersBar: React.FC<TaskFiltersBarProps> = ({
  filters,
  onChange,
  team,
  statuses,
  categories,
  tags,
  canManageTeam,
}) => {
  const effectiveStatuses = statuses.length ? statuses : FALLBACK_STATUSES;
  const set = (patch: Partial<TaskFilterParams>) => onChange({ ...filters, ...patch });

  const hasActive = Boolean(
    filters.q ||
      filters.status ||
      filters.priority ||
      filters.assigneeId ||
      filters.category ||
      filters.tag ||
      filters.deadlineFrom ||
      filters.deadlineTo ||
      filters.overdueOnly ||
      filters.mine ||
      filters.createdByMe ||
      filters.watching ||
      filters.includeArchived
  );

  return (
    <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-3">
      {/* Row 1: Search + Quick pills */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={filters.q || ''}
            onChange={(e) => set({ q: e.target.value })}
            placeholder="Kod (T-0001), başlıq və ya təsvir üzrə axtar..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
        </div>

        <button
          type="button"
          onClick={() => set({ mine: !filters.mine })}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
            filters.mine
              ? 'bg-[#DDF32C] text-[#1E1E1E]'
              : 'bg-[#F2F2F2] dark:bg-[#2A2A2A] text-[#3A3A3A] dark:text-[#CCCCCC] hover:bg-[#E6E6E6] dark:hover:bg-[#333333]'
          }`}
        >
          <User className="h-3.5 w-3.5" /> Mənim tapşırıqlarım
        </button>

        <button
          type="button"
          onClick={() => set({ overdueOnly: !filters.overdueOnly })}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
            filters.overdueOnly
              ? 'bg-red-600 text-white'
              : 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 hover:bg-red-100'
          }`}
        >
          <AlertTriangle className="h-3.5 w-3.5" /> Gecikmiş
        </button>

        <button
          type="button"
          onClick={() => set({ createdByMe: !filters.createdByMe })}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
            filters.createdByMe
              ? 'bg-indigo-600 text-white'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
          }`}
        >
          <PenTool className="h-3.5 w-3.5" /> Mənim yaratdıqlarım
        </button>

        <button
          type="button"
          onClick={() => set({ watching: !filters.watching })}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
            filters.watching
              ? 'bg-purple-600 text-white'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
          }`}
        >
          <Eye className="h-3.5 w-3.5" /> Müşahidə etdiklərim
        </button>

        {hasActive && (
          <button
            type="button"
            onClick={() => onChange({})}
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Sıfırla
          </button>
        )}
      </div>

      {/* Row 2: Dropdown filters */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="inline-flex items-center gap-1 text-slate-400 font-semibold mr-1">
          <Filter className="h-3.5 w-3.5" /> Filtrlər:
        </span>

        {canManageTeam && (
          <select
            value={filters.assigneeId || ''}
            onChange={(e) => set({ assigneeId: e.target.value ? Number(e.target.value) : undefined })}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="">Bütün əməkdaşlar</option>
            {team.map((m) => (
              <option key={m.id} value={m.id}>
                {m.fullName}
              </option>
            ))}
          </select>
        )}

        <select
          value={filters.status || ''}
          onChange={(e) => set({ status: e.target.value || undefined })}
          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        >
          <option value="">Bütün statuslar</option>
          {effectiveStatuses.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>

        <select
          value={filters.priority || ''}
          onChange={(e) => set({ priority: e.target.value || undefined })}
          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        >
          <option value="">Bütün prioritetlər</option>
          {(Object.keys(PRIORITY_META) as TaskPriority[]).map((p) => (
            <option key={p} value={p}>
              {PRIORITY_META[p].label}
            </option>
          ))}
        </select>

        <select
          value={filters.category || ''}
          onChange={(e) => set({ category: e.target.value || undefined })}
          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        >
          <option value="">Bütün layihələr</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        {tags.length > 0 && (
          <select
            value={filters.tag || ''}
            onChange={(e) => set({ tag: e.target.value || undefined })}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="">Bütün etiketlər</option>
            {tags.map((t) => (
              <option key={t.name} value={t.name}>
                #{t.name}
              </option>
            ))}
          </select>
        )}

        <input
          type="date"
          title="Son tarix (başlanğıc)"
          value={filters.deadlineFrom ? filters.deadlineFrom.slice(0, 10) : ''}
          onChange={(e) => set({ deadlineFrom: e.target.value ? `${e.target.value}T00:00:00+04:00` : undefined })}
          className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        />
        <span className="text-slate-400">–</span>
        <input
          type="date"
          title="Son tarix (son)"
          value={filters.deadlineTo ? filters.deadlineTo.slice(0, 10) : ''}
          onChange={(e) => set({ deadlineTo: e.target.value ? `${e.target.value}T23:59:59+04:00` : undefined })}
          className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        />

        <label className="inline-flex items-center gap-1.5 ml-auto text-slate-500 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(filters.includeArchived)}
            onChange={(e) => set({ includeArchived: e.target.checked || undefined })}
            className="rounded text-brand-600"
          />
          Arxivlənənləri göstər
        </label>
      </div>
    </div>
  );
};
