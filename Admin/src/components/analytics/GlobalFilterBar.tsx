import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Calendar, RefreshCw, MapPin, ChevronDown, Check, X, GitCompare } from 'lucide-react';
import Button from '../ui/Button';
import { DatePreset, GroupBy, RegionStatsItem, StatsFilterParams } from '../../api/stats.api';
import { formatHHmm } from '../../utils/analyticsFormat';

export interface AnalyticsFilterState {
  preset: DatePreset;
  from: string;
  to: string;
  groupBy: GroupBy;
  compare: boolean;
  regions: number[];
}

function isoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function computePresetDates(preset: DatePreset): { from: string; to: string } {
  const now = new Date();
  const to = isoDate(now);
  const start = new Date(now);
  if (preset === '7d') {
    start.setDate(now.getDate() - 7);
  } else if (preset === '30d') {
    start.setDate(now.getDate() - 30);
  } else if (preset === '3m') {
    start.setMonth(now.getMonth() - 3);
  } else if (preset === '12m') {
    start.setFullYear(now.getFullYear() - 1);
  } else if (preset === 'ytd') {
    start.setMonth(0, 1);
  } else {
    start.setFullYear(now.getFullYear() - 1);
  }
  return { from: isoDate(start), to };
}

export function useUrlAnalyticsFilters(
  defaultPreset: DatePreset = '12m',
  defaultGroupBy: GroupBy = 'month'
): [AnalyticsFilterState, (patch: Partial<AnalyticsFilterState>) => void, StatsFilterParams] {
  const [searchParams, setSearchParams] = useSearchParams();

  const state: AnalyticsFilterState = useMemo(() => {
    const presetParam = (searchParams.get('preset') as DatePreset) || defaultPreset;
    const preset: DatePreset = ['7d', '30d', '3m', '12m', 'ytd', 'custom'].includes(presetParam)
      ? presetParam
      : defaultPreset;
    const defaults = computePresetDates(preset === 'custom' ? defaultPreset : preset);
    const from = searchParams.get('from') || defaults.from;
    const to = searchParams.get('to') || defaults.to;
    const gbParam = (searchParams.get('groupBy') as GroupBy) || defaultGroupBy;
    const groupBy: GroupBy = ['day', 'week', 'month'].includes(gbParam) ? gbParam : defaultGroupBy;
    const compare = searchParams.get('compare') === '1';
    const regRaw = searchParams.get('regions') || '';
    const regions = regRaw
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n > 0);
    return { preset, from, to, groupBy, compare, regions };
  }, [searchParams, defaultPreset, defaultGroupBy]);

  const updateState = (patch: Partial<AnalyticsFilterState>) => {
    const next: AnalyticsFilterState = { ...state, ...patch };
    if (patch.preset && patch.preset !== 'custom') {
      const d = computePresetDates(patch.preset);
      next.from = d.from;
      next.to = d.to;
      if (patch.preset === '7d' && !patch.groupBy) next.groupBy = 'day';
      else if (patch.preset === '30d' && !patch.groupBy) next.groupBy = 'day';
      else if ((patch.preset === '12m' || patch.preset === 'ytd') && !patch.groupBy) next.groupBy = 'month';
    }
    const params = new URLSearchParams();
    params.set('preset', next.preset);
    params.set('from', next.from);
    params.set('to', next.to);
    params.set('groupBy', next.groupBy);
    if (next.compare) params.set('compare', '1');
    if (next.regions.length > 0) params.set('regions', next.regions.join(','));
    setSearchParams(params, { replace: true });
  };

  const apiParams: StatsFilterParams = useMemo(
    () => ({
      from: state.from,
      to: state.to,
      groupBy: state.groupBy,
      compare: state.compare,
      regions: state.regions,
    }),
    [state.from, state.to, state.groupBy, state.compare, state.regions]
  );

  return [state, updateState, apiParams];
}

interface GlobalFilterBarProps {
  state: AnalyticsFilterState;
  onChange: (patch: Partial<AnalyticsFilterState>) => void;
  onRefresh: () => void;
  isRefreshing?: boolean;
  lastUpdated?: string | null;
  showCompare?: boolean;
  showRegionFilter?: boolean;
  availableRegions?: RegionStatsItem[];
}

export const GlobalFilterBar: React.FC<GlobalFilterBarProps> = ({
  state,
  onChange,
  onRefresh,
  isRefreshing = false,
  lastUpdated,
  showCompare = true,
  showRegionFilter = false,
  availableRegions = [],
}) => {
  const [regOpen, setRegOpen] = useState(false);
  const [regSearch, setRegSearch] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setRegOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const filteredRegions = useMemo(() => {
    const q = regSearch.trim().toLowerCase();
    return availableRegions
      .filter((r) => r.id > 0)
      .filter((r) => !q || r.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name, 'az'));
  }, [availableRegions, regSearch]);

  const toggleRegion = (id: number) => {
    const exists = state.regions.includes(id);
    const next = exists ? state.regions.filter((x) => x !== id) : [...state.regions, id];
    onChange({ regions: next });
  };

  const presets: { id: DatePreset; label: string }[] = [
    { id: '7d', label: 'Son 7 gün' },
    { id: '30d', label: 'Son 30 gün' },
    { id: '3m', label: 'Son 3 ay' },
    { id: '12m', label: 'Son 12 ay' },
    { id: 'ytd', label: 'Bu il' },
    { id: 'custom', label: 'Xüsusi' },
  ];

  return (
    <div className="sticky top-0 z-20 -mx-1 px-3 py-3 rounded-2xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200/70 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-3">
      {/* Left: Date Presets & Custom Range */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center bg-slate-100 dark:bg-slate-950 p-1 rounded-xl border border-slate-200/50 dark:border-slate-800 overflow-x-auto">
          <Calendar className="h-3.5 w-3.5 text-slate-400 ml-2 mr-1 shrink-0" />
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onChange({ preset: p.id })}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                state.preset === p.id
                  ? 'bg-[#DDF32C] text-[#1E1E1E] font-semibold'
                  : 'text-[#3A3A3A] dark:text-[#B5B5B5] hover:text-[#1E1E1E] dark:hover:text-white'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {state.preset === 'custom' && (
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={state.from}
              onChange={(e) => onChange({ preset: 'custom', from: e.target.value })}
              className="px-2.5 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-800 dark:text-slate-200 focus:outline-none focus:border-brand-500"
            />
            <span className="text-slate-400 text-xs">→</span>
            <input
              type="date"
              value={state.to}
              onChange={(e) => onChange({ preset: 'custom', to: e.target.value })}
              className="px-2.5 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-800 dark:text-slate-200 focus:outline-none focus:border-brand-500"
            />
          </div>
        )}

        {/* GroupBy Switcher */}
        <div className="flex items-center bg-slate-100 dark:bg-slate-950 p-1 rounded-xl border border-slate-200/50 dark:border-slate-800">
          {([
            { id: 'day', label: 'Gün' },
            { id: 'week', label: 'Həftə' },
            { id: 'month', label: 'Ay' },
          ] as { id: GroupBy; label: string }[]).map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => onChange({ groupBy: g.id })}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                state.groupBy === g.id
                  ? 'bg-[#DDF32C] text-[#1E1E1E] font-semibold'
                  : 'text-[#3A3A3A] dark:text-[#B5B5B5] hover:text-[#1E1E1E] dark:hover:text-white'
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>

        {/* Region Multi-Select */}
        {showRegionFilter && (
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setRegOpen(!regOpen)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                state.regions.length > 0
                  ? 'bg-brand-50 dark:bg-brand-950/40 border-brand-300 dark:border-brand-800 text-brand-700 dark:text-brand-300'
                  : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-850'
              }`}
            >
              <MapPin className="h-3.5 w-3.5" />
              <span>
                {state.regions.length === 0
                  ? 'Bütün regionlar'
                  : `${state.regions.length} region seçilib`}
              </span>
              <ChevronDown className="h-3.5 w-3.5 opacity-60" />
            </button>

            {regOpen && (
              <div className="absolute left-0 mt-2 w-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl p-2.5 z-50 space-y-2">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={regSearch}
                    onChange={(e) => setRegSearch(e.target.value)}
                    placeholder="Region axtar..."
                    className="flex-1 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-500"
                  />
                  {state.regions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onChange({ regions: [] })}
                      title="Seçimi təmizlə"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="max-h-56 overflow-y-auto space-y-0.5 pr-1">
                  {filteredRegions.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-4">Region tapılmadı</p>
                  ) : (
                    filteredRegions.map((reg) => {
                      const selected = state.regions.includes(reg.id);
                      return (
                        <button
                          key={reg.id}
                          type="button"
                          onClick={() => toggleRegion(reg.id)}
                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium text-left transition-colors ${
                            selected
                              ? 'bg-brand-50 dark:bg-brand-950/50 text-brand-700 dark:text-brand-300'
                              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <span className="truncate">{reg.name}</span>
                          {selected && <Check className="h-3.5 w-3.5 text-brand-600 shrink-0" />}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right: Compare Toggle + Last Updated + Refresh */}
      <div className="flex flex-wrap items-center gap-2.5">
        {showCompare && (
          <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={state.compare}
              onChange={(e) => onChange({ compare: e.target.checked })}
              className="h-3.5 w-3.5 accent-brand-600 rounded"
            />
            <GitCompare className="h-3.5 w-3.5 text-brand-500" />
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Əvvəlki dövrlə müqayisə et
            </span>
          </label>
        )}

        <span className="text-[11px] font-medium text-slate-400">
          Son yenilənmə: <strong className="text-slate-600 dark:text-slate-300">{formatHHmm(lastUpdated)}</strong>
        </span>

        <Button
          size="sm"
          variant="outline"
          onClick={onRefresh}
          isLoading={isRefreshing}
        >
          <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          Yenilə
        </Button>
      </div>
    </div>
  );
};

export default GlobalFilterBar;
