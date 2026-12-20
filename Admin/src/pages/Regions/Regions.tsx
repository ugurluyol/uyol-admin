import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Map as MapIcon,
  Search,
  Download,
  ArrowUpDown,
  X,
  ArrowRight,
  Compass,
} from 'lucide-react';
import { statsApi, RegionStatsItem } from '../../api/stats.api';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Skeleton from '../../components/ui/Skeleton';
import ChartCard from '../../components/analytics/ChartCard';
import GlobalFilterBar, { useUrlAnalyticsFilters } from '../../components/analytics/GlobalFilterBar';
import AzerbaijanMap, {
  REGION_METRIC_LABELS,
  RegionMetricKey,
} from '../../components/analytics/AzerbaijanMap';
import { downloadCsv, formatAzNumber } from '../../utils/analyticsFormat';

const TOOLTIP_STYLE = {
  backgroundColor: '#0f172a',
  border: '1px solid #334155',
  borderRadius: '10px',
  color: '#f8fafc',
  fontSize: '12px',
};

type SortCol = keyof Pick<
  RegionStatsItem,
  'name' | 'users' | 'drivers' | 'outgoingTrips' | 'incomingTrips' | 'parcelsSent' | 'parcelsReceived' | 'passengers'
>;

export const Regions: React.FC = () => {
  const queryClient = useQueryClient();
  const [filters, updateFilters, apiParams] = useUrlAnalyticsFilters('12m', 'month');
  const [refreshTick, setRefreshTick] = useState(0);
  const [metric, setMetric] = useState<RegionMetricKey>('outgoingTrips');
  const [selectedRegionId, setSelectedRegionId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [sortCol, setSortCol] = useState<SortCol>('outgoingTrips');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const regionsQ = useQuery({
    queryKey: ['stats-regions-page', apiParams.from, apiParams.to, refreshTick],
    queryFn: () =>
      statsApi.getRegions({ from: apiParams.from, to: apiParams.to, refresh: refreshTick > 0 }),
    retry: 1,
  });

  const detailQ = useQuery({
    queryKey: ['stats-region-detail', selectedRegionId, apiParams, refreshTick],
    queryFn: () =>
      statsApi.getRegionDetail(selectedRegionId!, {
        ...apiParams,
        refresh: refreshTick > 0,
      }),
    enabled: selectedRegionId !== null,
    retry: 1,
  });

  const allRegions = regionsQ.data?.points || [];
  const flows = regionsQ.data?.flows || [];

  const top10Regions = useMemo(() => {
    return [...allRegions]
      .sort((a, b) => Number(b[metric]) - Number(a[metric]))
      .slice(0, 10)
      .map((r) => ({
        name: r.name,
        value: Number(r[metric]),
        id: r.id,
      }));
  }, [allRegions, metric]);

  const tableRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = allRegions.filter(
      (r) => !q || r.name.toLowerCase().includes(q)
    );
    return filtered.sort((a, b) => {
      const av = a[sortCol];
      const bv = b[sortCol];
      if (typeof av === 'string' && typeof bv === 'string') {
        return sortDir === 'asc'
          ? av.localeCompare(bv, 'az')
          : bv.localeCompare(av, 'az');
      }
      return sortDir === 'asc' ? Number(av) - Number(bv) : Number(bv) - Number(av);
    });
  }, [allRegions, search, sortCol, sortDir]);

  // Build OD flow matrix for Top 8 regions in flows
  const flowMatrix = useMemo(() => {
    const topNames = Array.from(
      new Set(flows.flatMap((f) => [f.fromName, f.toName]))
    ).slice(0, 8);
    const lookup: Record<string, number> = {};
    let maxFlow = 1;
    flows.forEach((f) => {
      lookup[`${f.fromName}__${f.toName}`] = f.trips;
      if (f.trips > maxFlow) maxFlow = f.trips;
    });
    return { names: topNames, lookup, maxFlow };
  }, [flows]);

  const toggleSort = (col: SortCol) => {
    if (sortCol === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortCol(col);
      setSortDir(col === 'name' ? 'asc' : 'desc');
    }
  };

  const handleExportTableCsv = () => {
    downloadCsv(
      `uyol-regionlar-${filters.from}-${filters.to}`,
      tableRows.map((r) => ({
        Region: r.name,
        'İstifadəçi sayı': r.users,
        'Sürücü sayı': r.drivers,
        'Çıxan gediş': r.outgoingTrips,
        'Gələn gediş': r.incomingTrips,
        'Göndərilən bağlama': r.parcelsSent,
        'Qəbul edilən bağlama': r.parcelsReceived,
        'Sərnişin sayı': r.passengers,
      }))
    );
  };

  const handleRefresh = () => {
    setRefreshTick((t) => t + 1);
    queryClient.invalidateQueries({ queryKey: ['stats-regions-page'] });
    queryClient.invalidateQueries({ queryKey: ['stats-region-detail'] });
  };

  return (
    <div className="space-y-6 pb-10">
      <div>
        <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 flex items-center gap-2.5">
          <MapIcon className="h-6 w-6 text-brand-600 dark:text-brand-400" />
          Regionlar Analitikası
        </h2>
        <p className="text-sm text-slate-400 mt-1">
          Azərbaycan rayon və şəhərləri üzrə istifadəçi, sürücü, gediş, bağlama və sərnişin bölgüsü.
        </p>
      </div>

      {/* Sticky Filters */}
      <GlobalFilterBar
        state={filters}
        onChange={updateFilters}
        onRefresh={handleRefresh}
        isRefreshing={regionsQ.isFetching || detailQ.isFetching}
        showCompare={false}
        showRegionFilter={false}
      />

      {/* Map + Metric Switcher + Optional Drill-Down Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className={selectedRegionId !== null ? 'xl:col-span-7' : 'xl:col-span-12'}>
          <ChartCard
            title={`Azərbaycan Xəritəsi — ${REGION_METRIC_LABELS[metric]}`}
            description="Rayon/şəhər səviyyəsində interaktiv xəritə. İstənilən regionun üzərinə klikləyərək ətraflı statistikanı açın."
            isLoading={regionsQ.isLoading}
            isError={regionsQ.isError}
            onRetry={() => regionsQ.refetch()}
            isEmpty={allRegions.length === 0}
            csvData={allRegions}
            exportName={`azerbaycan-xerite-${metric}`}
            minHeight="min-h-[400px]"
            headerExtra={
              <div className="flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-slate-950 p-1 rounded-xl">
                {(Object.keys(REGION_METRIC_LABELS) as RegionMetricKey[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setMetric(k)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                      metric === k
                        ? 'bg-[#DDF32C] text-[#1E1E1E] font-semibold'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {REGION_METRIC_LABELS[k]}
                  </button>
                ))}
              </div>
            }
          >
            <AzerbaijanMap
              regions={allRegions}
              metric={metric}
              selectedRegionId={selectedRegionId}
              onSelectRegion={(id) =>
                setSelectedRegionId((prev) => (prev === id ? null : id))
              }
            />
          </ChartCard>
        </div>

        {/* Drill-Down Side Panel */}
        {selectedRegionId !== null && (
          <div className="xl:col-span-5">
            <Card className="p-5 h-full space-y-5 border-brand-200 dark:border-brand-900/60">
              <div className="flex items-center justify-between border-b border-slate-150 dark:border-slate-800 pb-3">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-brand-600 dark:text-brand-400">
                    Region Drill-Down
                  </span>
                  <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    {detailQ.data?.region.name || 'Yüklənir...'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedRegionId(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {detailQ.isLoading ? (
                <div className="space-y-3">
                  <Skeleton className="h-20 w-full" />
                  <Skeleton className="h-44 w-full" />
                </div>
              ) : detailQ.data ? (
                <>
                  {/* KPIs */}
                  <div className="grid grid-cols-3 gap-2.5">
                    {[
                      { label: 'Çıxan gediş', val: detailQ.data.kpis.outgoingTrips },
                      { label: 'Gələn gediş', val: detailQ.data.kpis.incomingTrips },
                      { label: 'Sürücü', val: detailQ.data.kpis.drivers },
                      { label: 'İstifadəçi', val: detailQ.data.kpis.users },
                      { label: 'Bağlama', val: detailQ.data.kpis.parcels },
                      { label: 'Sərnişin', val: detailQ.data.kpis.passengers },
                    ].map((k) => (
                      <div
                        key={k.label}
                        className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-150 dark:border-slate-800"
                      >
                        <p className="text-[10px] font-bold uppercase text-slate-400">{k.label}</p>
                        <p className="text-lg font-extrabold text-slate-900 dark:text-white mt-0.5">
                          {formatAzNumber(k.val)}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Region Trend */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Zaman üzrə trend (Çıxan vs Gələn gediş)
                    </h4>
                    <div className="h-[190px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={detailQ.data.points} margin={{ top: 6, right: 10, left: -18, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#cbd5e1" strokeOpacity={0.35} />
                          <XAxis dataKey="label" stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} />
                          <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} allowDecimals={false} />
                          <Tooltip contentStyle={TOOLTIP_STYLE} />
                          <Legend iconType="circle" wrapperStyle={{ fontSize: '10px' }} />
                          <Line type="monotone" dataKey="outgoingTrips" name="Çıxan" stroke="#1E1E1E" strokeWidth={2.5} dot={{ r: 3 }} />
                          <Line type="monotone" dataKey="incomingTrips" name="Gələn" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Connected Regions */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                      <Compass className="h-3.5 w-3.5 text-brand-500" />
                      Ən çox əlaqəli regionlar
                    </h4>
                    {detailQ.data.connectedRegions.length === 0 ? (
                      <p className="text-xs text-slate-400">Bu dövrdə əlaqəli gediş qeydə alınmayıb.</p>
                    ) : (
                      <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                        {detailQ.data.connectedRegions.map((cr) => (
                          <button
                            key={cr.id}
                            type="button"
                            onClick={() => setSelectedRegionId(cr.id)}
                            className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 hover:bg-brand-50 dark:bg-slate-950 dark:hover:bg-brand-950/30 text-xs transition-colors"
                          >
                            <span className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                              <span>{detailQ.data.region.name}</span>
                              <ArrowRight className="h-3 w-3 text-slate-400" />
                              <span>{cr.name}</span>
                            </span>
                            <Badge variant="info">{formatAzNumber(cr.trips)} gediş</Badge>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : null}
            </Card>
          </div>
        )}
      </div>

      {/* Top 10 Regions & Inter-Region Flow Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard
          title={`Top 10 Region (${REGION_METRIC_LABELS[metric]})`}
          description="Seçilmiş metrik üzrə lider olan ilk 10 region. Sütuna klikləyərək region detallarını açın."
          isLoading={regionsQ.isLoading}
          isError={regionsQ.isError}
          onRetry={() => regionsQ.refetch()}
          isEmpty={top10Regions.every((r) => r.value === 0)}
          csvData={top10Regions}
          exportName={`top-10-region-${metric}`}
          minHeight="h-[310px]"
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={top10Regions} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#cbd5e1" strokeOpacity={0.35} />
              <XAxis type="number" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
              <YAxis dataKey="name" type="category" width={110} stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Bar
                dataKey="value"
                name={REGION_METRIC_LABELS[metric]}
                fill="#333333"
                radius={[0, 4, 4, 0]}
                barSize={20}
                onClick={(d: any) => d?.id !== undefined && setSelectedRegionId(d.id)}
                className="cursor-pointer"
              />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* Regionlar arası axın (OD Matrix Heatmap) */}
        <ChartCard
          title="Regionlar arası axın (Marşrut cütləri matrisi)"
          description="Sətir = çıxış regionu, Sütun = təyinat regionu. Ən sıx işlənən şəhərlərarası istiqamətlər."
          isLoading={regionsQ.isLoading}
          isError={regionsQ.isError}
          onRetry={() => regionsQ.refetch()}
          isEmpty={flowMatrix.names.length === 0}
          csvData={flows}
          exportName="regionlar-arasi-axin"
          minHeight="min-h-[310px]"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-[11px] border-collapse text-center">
              <thead>
                <tr>
                  <th className="p-1.5 text-left text-slate-400 font-bold">Haradan \ Haraya</th>
                  {flowMatrix.names.map((col) => (
                    <th key={col} className="p-1.5 text-slate-500 dark:text-slate-400 font-bold truncate max-w-[70px]">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {flowMatrix.names.map((rowName) => (
                  <tr key={rowName}>
                    <td className="p-1.5 text-left font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      {rowName}
                    </td>
                    {flowMatrix.names.map((colName) => {
                      const v = flowMatrix.lookup[`${rowName}__${colName}`] || 0;
                      const ratio = v / flowMatrix.maxFlow;
                      const bg =
                        v === 0
                          ? 'bg-slate-50 dark:bg-slate-900 text-slate-300 dark:text-slate-700'
                          : ratio > 0.7
                          ? 'bg-[#1E1E1E] text-[#DDF32C]'
                          : ratio > 0.35
                          ? 'bg-[#DDF32C] text-[#1E1E1E]'
                          : 'bg-brand-100 dark:bg-brand-950 text-brand-700 dark:text-brand-300';
                      return (
                        <td key={colName} className="p-1">
                          <span
                            title={`${rowName} → ${colName}: ${v} gediş`}
                            className={`block rounded-md py-1.5 font-bold ${bg}`}
                          >
                            {v > 0 ? v : '·'}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ChartCard>
      </div>

      {/* Full Searchable, Sortable Region Table + CSV Export */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Bütün Regionlar Cədvəli ({tableRows.length})
            </h3>
            <p className="text-xs text-slate-400">
              Vahid normalizasiya olunmuş rayon/şəhər siyahısı. Sətirə klikləyərək drill-down panelini açın.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Region axtar..."
                className="pl-9 pr-3 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-500"
              />
            </div>
            <Button size="sm" variant="outline" onClick={handleExportTableCsv} disabled={tableRows.length === 0}>
              <Download className="h-3.5 w-3.5 mr-1.5" />
              CSV yüklə
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200/70 dark:border-slate-800 rounded-xl">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 uppercase font-bold border-b border-slate-200 dark:border-slate-800">
              <tr>
                {(
                  [
                    ['name', 'Region'],
                    ['users', 'İstifadəçi'],
                    ['drivers', 'Sürücü'],
                    ['outgoingTrips', 'Çıxan gediş'],
                    ['incomingTrips', 'Gələn gediş'],
                    ['parcelsSent', 'Göndərilən bağlama'],
                    ['parcelsReceived', 'Qəbul edilən bağlama'],
                    ['passengers', 'Sərnişin'],
                  ] as [SortCol, string][]
                ).map(([col, label]) => (
                  <th key={col} className="px-4 py-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort(col)}
                      className="inline-flex items-center gap-1 hover:text-brand-600 dark:hover:text-brand-400"
                    >
                      <span>{label}</span>
                      <ArrowUpDown className="h-3 w-3 opacity-60" />
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-150 dark:divide-slate-800">
              {regionsQ.isLoading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={8} className="px-4 py-3">
                      <Skeleton className="h-5 w-full" />
                    </td>
                  </tr>
                ))
              ) : (
                tableRows.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => setSelectedRegionId(r.id)}
                    className={`cursor-pointer transition-colors ${
                      selectedRegionId === r.id
                        ? 'bg-brand-50/70 dark:bg-brand-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-850/40'
                    }`}
                  >
                    <td className="px-4 py-3 font-bold text-slate-900 dark:text-slate-100">
                      {r.name}
                    </td>
                    <td className="px-4 py-3 font-semibold">{formatAzNumber(r.users)}</td>
                    <td className="px-4 py-3 font-semibold">{formatAzNumber(r.drivers)}</td>
                    <td className="px-4 py-3 font-bold text-brand-600 dark:text-brand-400">
                      {formatAzNumber(r.outgoingTrips)}
                    </td>
                    <td className="px-4 py-3 font-bold text-emerald-600 dark:text-emerald-400">
                      {formatAzNumber(r.incomingTrips)}
                    </td>
                    <td className="px-4 py-3">{formatAzNumber(r.parcelsSent)}</td>
                    <td className="px-4 py-3">{formatAzNumber(r.parcelsReceived)}</td>
                    <td className="px-4 py-3 font-semibold">{formatAzNumber(r.passengers)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};

export default Regions;
