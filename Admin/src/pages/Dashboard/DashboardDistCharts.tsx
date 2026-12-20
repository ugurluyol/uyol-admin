import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { statsApi, StatsFilterParams } from '../../api/stats.api';
import ChartCard from '../../components/analytics/ChartCard';
import { formatAzCurrency, formatAzNumber, formatAzPct } from '../../utils/analyticsFormat';

const TOOLTIP_STYLE = {
  backgroundColor: '#0f172a',
  border: '1px solid #334155',
  borderRadius: '10px',
  color: '#f8fafc',
  fontSize: '12px',
};

const PIE_COLORS = ['#10b981', '#1E1E1E', '#9EB316', '#f59e0b', '#0284c7', '#666666'];

interface Props {
  params: StatsFilterParams;
  refreshTick: number;
}

export const DashboardDistCharts: React.FC<Props> = ({ params, refreshTick }) => {
  const qOpts = { retry: 1, staleTime: 45_000 };

  const tripStatusQ = useQuery({
    queryKey: ['stats-dist', 'trip_status', params, refreshTick],
    queryFn: () => statsApi.getDistribution('trip_status', params),
    ...qOpts,
  });

  const parcelStatusQ = useQuery({
    queryKey: ['stats-dist', 'parcel_status', params, refreshTick],
    queryFn: () => statsApi.getDistribution('parcel_status', params),
    ...qOpts,
  });

  const platformQ = useQuery({
    queryKey: ['stats-dist', 'platform', params, refreshTick],
    queryFn: () => statsApi.getDistribution('platform', params),
    ...qOpts,
  });

  const parcelSizeQ = useQuery({
    queryKey: ['stats-dist', 'parcel_size', params, refreshTick],
    queryFn: () => statsApi.getDistribution('parcel_size', params),
    ...qOpts,
  });

  const heatmapQ = useQuery({
    queryKey: ['stats-dist', 'heatmap', params, refreshTick],
    queryFn: () => statsApi.getDistribution('heatmap', params),
    ...qOpts,
  });

  const occupancyQ = useQuery({
    queryKey: ['stats-ts', 'occupancy', params, refreshTick],
    queryFn: () => statsApi.getTimeseries('occupancy', params),
    ...qOpts,
  });

  const durationsQ = useQuery({
    queryKey: ['stats-ts', 'durations', params, refreshTick],
    queryFn: () => statsApi.getTimeseries('durations', params),
    ...qOpts,
  });

  const topDriversQ = useQuery({
    queryKey: ['stats-top-drivers', params, refreshTick],
    queryFn: () => statsApi.getTopDrivers(params, 10),
    ...qOpts,
  });

  const topRoutesQ = useQuery({
    queryKey: ['stats-top-routes', params, refreshTick],
    queryFn: () => statsApi.getTopRoutes(params, 10),
    ...qOpts,
  });

  const reservationsQ = useQuery({
    queryKey: ['stats-ts', 'reservations', params, refreshTick],
    queryFn: () => statsApi.getTimeseries('reservations', params),
    ...qOpts,
  });

  // Optional Extra Metrics (#21–24) — rendered cleanly when data exists
  const ratingsQ = useQuery({
    queryKey: ['stats-dist', 'ratings', params, refreshTick],
    queryFn: () => statsApi.getDistribution('ratings', params),
    ...qOpts,
  });

  const revenueQ = useQuery({
    queryKey: ['stats-ts', 'revenue', params, refreshTick],
    queryFn: () => statsApi.getTimeseries('revenue', params),
    ...qOpts,
  });

  const notifQ = useQuery({
    queryKey: ['stats-dist', 'notifications', params, refreshTick],
    queryFn: () => statsApi.getDistribution('notifications', params),
    ...qOpts,
  });

  const retentionQ = useQuery({
    queryKey: ['stats-dist', 'retention', params, refreshTick],
    queryFn: () => statsApi.getDistribution('retention', params),
    ...qOpts,
  });

  const heatmapMax = heatmapQ.data?.maxValue || 1;
  const heatmapGrid: Record<string, number> = {};
  (heatmapQ.data?.points || []).forEach((p: any) => {
    heatmapGrid[`${p.dayIndex}-${p.hour}`] = p.value;
  });

  return (
    <div className="space-y-6">
      {/* Row: Paylanmalar (#11 - #14) */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
        {/* 11. Gediş statusları */}
        <ChartCard
          title="11. Gediş statusları"
          description="Gedişlərin statuslar üzrə paylanması."
          isLoading={tripStatusQ.isLoading}
          isError={tripStatusQ.isError}
          onRetry={() => tripStatusQ.refetch()}
          isEmpty={!tripStatusQ.data?.total}
          csvData={tripStatusQ.data?.points}
          exportName="gedis-statuslari"
        >
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={tripStatusQ.data?.points || []} dataKey="value" nameKey="label" cx="50%" cy="45%" innerRadius={52} outerRadius={80} paddingAngle={3}>
                {(tripStatusQ.data?.points || []).map((_: any, i: number) => (
                  <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend verticalAlign="bottom" iconType="circle" wrapperStyle={{ fontSize: '11px' }} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 12. Bağlama statusları */}
        <ChartCard
          title="12. Bağlama statusları"
          description="Bağlamaların cari statuslar üzrə paylanması."
          isLoading={parcelStatusQ.isLoading}
          isError={parcelStatusQ.isError}
          onRetry={() => parcelStatusQ.refetch()}
          isEmpty={!parcelStatusQ.data?.total}
          csvData={parcelStatusQ.data?.points}
          exportName="baglama-statuslari"
        >
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={parcelStatusQ.data?.points || []} dataKey="value" nameKey="label" cx="50%" cy="45%" innerRadius={52} outerRadius={80} paddingAngle={3}>
                {(parcelStatusQ.data?.points || []).map((_: any, i: number) => (
                  <Cell key={i} fill={PIE_COLORS[(i + 1) % PIE_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend verticalAlign="bottom" iconType="circle" wrapperStyle={{ fontSize: '11px' }} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 13. Platforma bölgüsü (iOS / Android — User & Driver ayrı) */}
        <ChartCard
          title="13. Platforma bölgüsü (iOS / Android)"
          description="İstifadəçi və Sürücü tətbiqlərinin iOS və Android üzrə quraşdırma paylanması."
          isLoading={platformQ.isLoading}
          isError={platformQ.isError}
          onRetry={() => platformQ.refetch()}
          isEmpty={!platformQ.data?.total}
          csvData={platformQ.data?.points}
          exportName="platforma-bolgusu"
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={platformQ.data?.points || []} margin={{ top: 8, right: 8, left: -18, bottom: 20 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#cbd5e1" strokeOpacity={0.35} />
              <XAxis dataKey="label" stroke="#94a3b8" fontSize={10} interval={0} angle={-15} textAnchor="end" tickLine={false} axisLine={false} />
              <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Bar dataKey="value" name="Quraşdırma" radius={[4, 4, 0, 0]} maxBarSize={36}>
                {(platformQ.data?.points || []).map((_: any, i: number) => (
                  <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 14. Bağlama ölçü kateqoriyaları */}
        <ChartCard
          title="14. Bağlama ölçü kateqoriyaları"
          description="Kiçik, Orta və Böyük bağlama kateqoriyalarının paylanması."
          isLoading={parcelSizeQ.isLoading}
          isError={parcelSizeQ.isError}
          onRetry={() => parcelSizeQ.refetch()}
          isEmpty={!parcelSizeQ.data?.total}
          csvData={parcelSizeQ.data?.points}
          exportName="baglama-olculeri"
        >
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={parcelSizeQ.data?.points || []} dataKey="value" nameKey="label" cx="50%" cy="45%" innerRadius={52} outerRadius={80} paddingAngle={3}>
                {(parcelSizeQ.data?.points || []).map((_: any, i: number) => (
                  <Cell key={i} fill={PIE_COLORS[(i + 2) % PIE_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend verticalAlign="bottom" iconType="circle" wrapperStyle={{ fontSize: '11px' }} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* 15. Heatmap: Həftənin günləri × Günün saatları */}
      <ChartCard
        title="15. Həftənin günləri × günün saatları üzrə gediş intensivliyi"
        description="Bakı vaxtı (Asia/Baku) ilə həftənin günləri və saatlara görə gediş sıxlığı xəritəsi."
        isLoading={heatmapQ.isLoading}
        isError={heatmapQ.isError}
        onRetry={() => heatmapQ.refetch()}
        isEmpty={!heatmapQ.data?.total}
        csvData={heatmapQ.data?.points}
        exportName="gedis-intensivliyi-heatmap"
        minHeight="min-h-[240px]"
      >
        <div className="overflow-x-auto pb-2">
          <div className="min-w-[680px] space-y-1">
            <div className="grid grid-cols-[48px_repeat(24,minmax(0,1fr))] gap-1 text-[10px] text-slate-400 text-center font-semibold pb-1">
              <div />
              {Array.from({ length: 24 }).map((_, hr) => (
                <div key={hr}>{String(hr).padStart(2, '0')}</div>
              ))}
            </div>
            {(heatmapQ.data?.labels || []).map((dayLabel, dIdx) => (
              <div key={dayLabel} className="grid grid-cols-[48px_repeat(24,minmax(0,1fr))] gap-1 items-center">
                <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 pr-2 text-right">
                  {dayLabel}
                </span>
                {Array.from({ length: 24 }).map((_, hr) => {
                  const val = heatmapGrid[`${dIdx}-${hr}`] || 0;
                  const ratio = heatmapMax > 0 ? val / heatmapMax : 0;
                  const bg =
                    val === 0
                      ? 'bg-slate-100 dark:bg-slate-800/70'
                      : ratio > 0.75
                      ? 'bg-[#1E1E1E] text-[#DDF32C]'
                      : ratio > 0.45
                      ? 'bg-[#DDF32C] text-[#1E1E1E]'
                      : ratio > 0.2
                      ? 'bg-brand-300 text-slate-900'
                      : 'bg-brand-100 dark:bg-brand-950 text-brand-700 dark:text-brand-300';
                  return (
                    <div
                      key={hr}
                      title={`${dayLabel} ${String(hr).padStart(2, '0')}:00 — ${val} gediş`}
                      className={`h-6 rounded-md flex items-center justify-center text-[10px] font-bold transition-colors ${bg}`}
                    >
                      {val > 0 ? val : ''}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </ChartCard>

      {/* Row: #16 - #20 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 16. Orta oturacaq doluluğu (%) */}
        <ChartCard
          title="16. Orta oturacaq doluluğu (Occupancy %)"
          description="Gedişlərdə tutulan oturacaqların ümumi oturacaqlara orta faiz nisbəti."
          isLoading={occupancyQ.isLoading}
          isError={occupancyQ.isError}
          onRetry={() => occupancyQ.refetch()}
          isEmpty={!occupancyQ.data?.points?.length}
          csvData={occupancyQ.data?.points}
          exportName="oturacaq-dolulugu"
        >
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={occupancyQ.data?.points || []} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id="occGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#cbd5e1" strokeOpacity={0.35} />
              <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} unit="%" domain={[0, 100]} />
              <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: any) => formatAzPct(Number(v))} />
              <Area type="monotone" dataKey="occupancyPct" name="Doluluq (%)" stroke="#10b981" strokeWidth={2.5} fill="url(#occGrad)" />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 17. Orta gediş müddəti və orta bağlama çatdırılma müddəti */}
        <ChartCard
          title="17. Orta gediş və bağlama çatdırılma müddəti (dəq)"
          description="Gedişlərin planlanan/faktiki müddəti və bağlamaların qəbuldan çatdırılmaya qədər orta müddəti (dəqiqə)."
          isLoading={durationsQ.isLoading}
          isError={durationsQ.isError}
          onRetry={() => durationsQ.refetch()}
          isEmpty={!durationsQ.data?.points?.length}
          csvData={durationsQ.data?.points}
          exportName="orta-muddetler"
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={durationsQ.data?.points || []} margin={{ top: 8, right: 12, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#cbd5e1" strokeOpacity={0.35} />
              <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} unit=" d" />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend iconType="circle" wrapperStyle={{ fontSize: '11px' }} />
              <Line type="monotone" dataKey="tripMinutes" name="Orta gediş (dəq)" stroke="#1E1E1E" strokeWidth={2.5} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="parcelMinutes" name="Bağlama çatdırılması (dəq)" stroke="#f59e0b" strokeWidth={2.5} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 18. Top 10 Sürücü (bitmiş gedişə görə) */}
        <ChartCard
          title="18. Top 10 sürücü (bitmiş gediş sayına görə)"
          description="Seçilmiş dövrdə ən çox gediş tamamlayan 10 sürücü."
          isLoading={topDriversQ.isLoading}
          isError={topDriversQ.isError}
          onRetry={() => topDriversQ.refetch()}
          isEmpty={!topDriversQ.data?.points?.length}
          csvData={topDriversQ.data?.points}
          exportName="top-10-surucu"
          minHeight="h-[310px]"
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={topDriversQ.data?.points || []} layout="vertical" margin={{ top: 4, right: 18, left: 10, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#cbd5e1" strokeOpacity={0.35} />
              <XAxis type="number" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
              <YAxis dataKey="label" type="category" width={130} stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Bar dataKey="completedTrips" name="Bitmiş gediş" fill="#10b981" radius={[0, 4, 4, 0]} barSize={18} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 19. Top 10 Marşrut */}
        <ChartCard
          title="19. Top 10 marşrut (haradan → haraya)"
          description="Ən çox gediş yaradılan 10 şəhərlərarası/regionlararası marşrut."
          isLoading={topRoutesQ.isLoading}
          isError={topRoutesQ.isError}
          onRetry={() => topRoutesQ.refetch()}
          isEmpty={!topRoutesQ.data?.points?.length}
          csvData={topRoutesQ.data?.points}
          exportName="top-10-marsrut"
          minHeight="h-[310px]"
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={topRoutesQ.data?.points || []} layout="vertical" margin={{ top: 4, right: 18, left: 10, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#cbd5e1" strokeOpacity={0.35} />
              <XAxis type="number" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
              <YAxis dataKey="label" type="category" width={145} stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Bar dataKey="trips" name="Gediş sayı" fill="#333333" radius={[0, 4, 4, 0]} barSize={18} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 20. Rezervasiya sayı (sərnişin vs bağlama) */}
        <ChartCard
          title="20. Rezervasiya sayı (sərnişin və bağlama ayrıca)"
          description="Sərnişin və bağlama rezervasiyalarının zaman üzrə müqayisəsi."
          isLoading={reservationsQ.isLoading}
          isError={reservationsQ.isError}
          onRetry={() => reservationsQ.refetch()}
          isEmpty={!reservationsQ.data?.points?.length}
          csvData={reservationsQ.data?.points}
          exportName="rezervasiya-sayi"
          className="lg:col-span-2"
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={reservationsQ.data?.points || []} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#cbd5e1" strokeOpacity={0.35} />
              <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend iconType="circle" wrapperStyle={{ fontSize: '11px' }} />
              <Bar dataKey="passenger" name="Sərnişin rezervasiyası" fill="#3b82f6" radius={[4, 4, 0, 0]} />
              <Bar dataKey="parcel" name="Bağlama rezervasiyası" fill="#9EB316" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* Extra Available Metrics (#21 - #24) — shown only when data is available */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 21. Reytinq paylanması */}
        {(ratingsQ.isLoading || (ratingsQ.data?.total ?? 0) > 0) && (
          <ChartCard
            title={`21. Reytinq paylanması (Orta: ${ratingsQ.data?.averageRating ?? 0} ★)`}
            description="Gediş və tətbiq rəylərinin 1–5 ulduz üzrə paylanması."
            isLoading={ratingsQ.isLoading}
            isError={ratingsQ.isError}
            onRetry={() => ratingsQ.refetch()}
            isEmpty={!ratingsQ.data?.total}
            csvData={ratingsQ.data?.points}
            exportName="reytinq-paylanmasi"
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ratingsQ.data?.points || []} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#cbd5e1" strokeOpacity={0.35} />
                <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="value" name="Rəy sayı" fill="#f59e0b" radius={[4, 4, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
        )}

        {/* 22. Gəlir / Ödənişlər (AZN) */}
        {(revenueQ.isLoading || (revenueQ.data?.total ?? 0) > 0) && (
          <ChartCard
            title={`22. Ödəniş həcmi (Cəmi: ${formatAzCurrency(revenueQ.data?.total)})`}
            description="Uğurla ödənilmiş (PAID) əməliyyatların zaman üzrə həcmi (AZN)."
            isLoading={revenueQ.isLoading}
            isError={revenueQ.isError}
            onRetry={() => revenueQ.refetch()}
            isEmpty={!revenueQ.data?.total}
            csvData={revenueQ.data?.points}
            exportName="odenis-hecmi-azn"
          >
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={revenueQ.data?.points || []} margin={{ top: 8, right: 12, left: -6, bottom: 0 }}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#cbd5e1" strokeOpacity={0.35} />
                <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: any) => formatAzCurrency(Number(v))} />
                <Area type="monotone" dataKey="revenue" name="Həcm (AZN)" stroke="#10b981" strokeWidth={2.5} fill="url(#revGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </ChartCard>
        )}

        {/* 23. Bildiriş çatdırılma / oxunma nisbəti */}
        {(notifQ.isLoading || (notifQ.data?.total ?? 0) > 0) && (
          <ChartCard
            title={`23. Bildiriş oxunma nisbəti (${formatAzPct(notifQ.data?.readRatePct)})`}
            description="Göndərilmiş sistem bildirişlərinin oxunma vəziyyəti."
            isLoading={notifQ.isLoading}
            isError={notifQ.isError}
            onRetry={() => notifQ.refetch()}
            isEmpty={!notifQ.data?.total}
            csvData={notifQ.data?.points}
            exportName="bildiris-oxunma"
          >
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={notifQ.data?.points || []} dataKey="value" nameKey="label" cx="50%" cy="45%" innerRadius={52} outerRadius={80} paddingAngle={3}>
                  <Cell fill="#10b981" />
                  <Cell fill="#94a3b8" />
                </Pie>
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend verticalAlign="bottom" iconType="circle" wrapperStyle={{ fontSize: '11px' }} />
              </PieChart>
            </ResponsiveContainer>
          </ChartCard>
        )}

        {/* 24. İstifadəçi saxlanması (Retention Cohort) */}
        {(retentionQ.isLoading || (retentionQ.data?.points?.length ?? 0) > 0) && (
          <ChartCard
            title="24. İstifadəçi saxlanması (Retention Cohort)"
            description="Qeydiyyat ayına görə istifadəçilərin sonrakı aylarda təkrar aktivlik faizi."
            isLoading={retentionQ.isLoading}
            isError={retentionQ.isError}
            onRetry={() => retentionQ.refetch()}
            isEmpty={!retentionQ.data?.points?.length}
            csvData={(retentionQ.data?.points || []).map((c: any) => ({
              Kohort: c.cohort,
              Say: c.size,
              'Ay 0 (%)': c.months?.m0 ?? 0,
              'Ay 1 (%)': c.months?.m1 ?? 0,
              'Ay 2 (%)': c.months?.m2 ?? 0,
              'Ay 3 (%)': c.months?.m3 ?? 0,
              'Ay 4 (%)': c.months?.m4 ?? 0,
              'Ay 5 (%)': c.months?.m5 ?? 0,
            }))}
            exportName="istifadeci-retention-cohort"
            minHeight="min-h-[240px]"
          >
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-center border-collapse">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2 text-left font-bold">Kohort</th>
                    <th className="py-2 font-bold">Say</th>
                    {['Ay 0', 'Ay 1', 'Ay 2', 'Ay 3', 'Ay 4', 'Ay 5'].map((m) => (
                      <th key={m} className="py-2 font-bold">{m}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(retentionQ.data?.points || []).map((c: any) => (
                    <tr key={c.cohortKey}>
                      <td className="py-2 text-left font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        {c.cohort}
                      </td>
                      <td className="py-2 font-bold text-slate-500">{formatAzNumber(c.size)}</td>
                      {['m0', 'm1', 'm2', 'm3', 'm4', 'm5'].map((mk) => {
                        const pct = c.months?.[mk];
                        const bg =
                          pct === undefined
                            ? 'bg-transparent text-slate-300 dark:text-slate-700'
                            : pct >= 50
                            ? 'bg-[#DDF32C] text-[#1E1E1E]'
                            : pct >= 25
                            ? 'bg-brand-400 text-white'
                            : pct > 0
                            ? 'bg-brand-100 dark:bg-brand-950 text-brand-700 dark:text-brand-300'
                            : 'bg-slate-50 dark:bg-slate-900 text-slate-400';
                        return (
                          <td key={mk} className="p-1">
                            <span className={`block rounded-md py-1 font-bold ${bg}`}>
                              {pct !== undefined ? `${pct}%` : '—'}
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
        )}
      </div>
    </div>
  );
};

export default DashboardDistCharts;
