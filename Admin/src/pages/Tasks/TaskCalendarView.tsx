import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, AlertTriangle } from 'lucide-react';
import { TaskItem } from '../../api/tasks.api';
import { PRIORITY_META } from './tasksConfig';

interface TaskCalendarViewProps {
  tasks: TaskItem[];
  onSelectTask: (code: string) => void;
}

const WEEKDAYS_AZ = ['B.e', 'Ç.a', 'Ç', 'C.a', 'C', 'Ş', 'B'];
const MONTHS_AZ = [
  'Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'İyun',
  'İyul', 'Avqust', 'Sentyabr', 'Oktyabr', 'Noyabr', 'Dekabr',
];

function bakuDateKey(iso: string): string {
  const d = new Date(iso);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Baku',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const g = (t: string) => parts.find((p) => p.type === t)?.value || '';
  return `${g('year')}-${g('month')}-${g('day')}`;
}

function dateObjKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const TaskCalendarView: React.FC<TaskCalendarViewProps> = ({ tasks, onSelectTask }) => {
  const [mode, setMode] = useState<'month' | 'week'>('month');
  const [cursor, setCursor] = useState<Date>(() => new Date());

  const tasksByDay = useMemo(() => {
    const map: Record<string, TaskItem[]> = {};
    tasks.forEach((t) => {
      if (!t.deadline) return;
      const k = bakuDateKey(t.deadline);
      if (!map[k]) map[k] = [];
      map[k].push(t);
    });
    return map;
  }, [tasks]);

  const cells = useMemo(() => {
    const list: { date: Date; inMonth: boolean }[] = [];
    if (mode === 'month') {
      const year = cursor.getFullYear();
      const month = cursor.getMonth();
      const first = new Date(year, month, 1);
      const startOffset = (first.getDay() + 6) % 7; // Monday = 0
      const startDate = new Date(year, month, 1 - startOffset);
      for (let i = 0; i < 42; i++) {
        const d = new Date(startDate);
        d.setDate(startDate.getDate() + i);
        list.push({ date: d, inMonth: d.getMonth() === month });
      }
    } else {
      const mondayOffset = (cursor.getDay() + 6) % 7;
      const monday = new Date(cursor);
      monday.setDate(cursor.getDate() - mondayOffset);
      for (let i = 0; i < 7; i++) {
        const d = new Date(monday);
        d.setDate(monday.getDate() + i);
        list.push({ date: d, inMonth: true });
      }
    }
    return list;
  }, [cursor, mode]);

  const step = (dir: -1 | 1) => {
    const next = new Date(cursor);
    if (mode === 'month') next.setMonth(next.getMonth() + dir);
    else next.setDate(next.getDate() + dir * 7);
    setCursor(next);
  };

  const todayKey = dateObjKey(new Date());

  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => step(-1)}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white min-w-[140px] text-center">
            {MONTHS_AZ[cursor.getMonth()]} {cursor.getFullYear()}
          </h3>
          <button
            type="button"
            onClick={() => step(1)}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setCursor(new Date())}
            className="ml-2 px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
          >
            Bu gün
          </button>
        </div>

        <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setMode('month')}
            className={`px-3 py-1 rounded-lg ${mode === 'month' ? 'bg-white dark:bg-slate-900 shadow-xs text-brand-600' : 'text-slate-500'}`}
          >
            Ay
          </button>
          <button
            type="button"
            onClick={() => setMode('week')}
            className={`px-3 py-1 rounded-lg ${mode === 'week' ? 'bg-white dark:bg-slate-900 shadow-xs text-brand-600' : 'text-slate-500'}`}
          >
            Həftə
          </button>
        </div>
      </div>

      {/* Weekday headers */}
      <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-center text-[11px] font-bold text-slate-500 py-2">
        {WEEKDAYS_AZ.map((w) => (
          <div key={w}>{w}</div>
        ))}
      </div>

      {/* Days Grid */}
      <div className="grid grid-cols-7 divide-x divide-y divide-slate-100 dark:divide-slate-800">
        {cells.map((cell, idx) => {
          const k = dateObjKey(cell.date);
          const dayTasks = tasksByDay[k] || [];
          const isToday = k === todayKey;
          return (
            <div
              key={idx}
              className={`p-2 ${mode === 'week' ? 'min-h-[320px]' : 'min-h-[110px]'} ${
                cell.inMonth ? 'bg-white dark:bg-slate-900' : 'bg-slate-50/60 dark:bg-slate-950/60 text-slate-400'
              }`}
            >
              <div className="flex items-center justify-between mb-1.5">
                <span
                  className={`inline-flex items-center justify-center h-6 w-6 rounded-full text-xs font-bold ${
                    isToday ? 'bg-[#DDF32C] text-[#1E1E1E]' : 'text-[#333333] dark:text-[#CCCCCC]'
                  }`}
                >
                  {cell.date.getDate()}
                </span>
                {dayTasks.length > 0 && (
                  <span className="text-[10px] font-semibold text-slate-400">{dayTasks.length}</span>
                )}
              </div>

              <div className="space-y-1">
                {dayTasks.slice(0, mode === 'week' ? 12 : 3).map((t) => {
                  const pr = PRIORITY_META[t.priority];
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onSelectTask(t.code)}
                      className={`w-full text-left px-1.5 py-1 rounded-md text-[11px] font-medium truncate flex items-center gap-1 transition-opacity hover:opacity-85 ${
                        t.isOverdue
                          ? 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                          : `${pr.bg} ${pr.text}`
                      }`}
                    >
                      {t.isOverdue && <AlertTriangle className="h-3 w-3 shrink-0" />}
                      <span className="font-mono font-bold shrink-0">{t.code}</span>
                      <span className="truncate">{t.title}</span>
                    </button>
                  );
                })}
                {mode === 'month' && dayTasks.length > 3 && (
                  <p className="text-[10px] text-slate-400 pl-1">+{dayTasks.length - 3} tapşırıq</p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
