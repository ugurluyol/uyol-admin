import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  ComposedChart,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { statsApi, StatsFilterParams } from '../../api/stats.api';
import ChartCard from '../../components/analytics/ChartCard';
import { formatAzNumber, formatAzPct } from '../../utils/analyticsFormat';

const TOOLTIP_STYLE = {
  backgroundColor: '#0f172a',
  border: '1px solid #334155',
  borderRadius: '10px',
  color: '#f8fafc',
  fontSize: '12px',
};

interface Props {
  params: StatsFilterParams;
  refreshTick: number;
}

export const DashboardTimeCharts: React.FC<Props> = ({ params, refreshTick }) => {
  const qOpts = { retry: 1, staleTime: 45_000 };

  const regQ = useQuery({
    queryKey: ['stats-ts', 'registrations', params, refreshTick],
    queryFn: () => statsApi.getTimeseries('registrations', params),
    ...qOpts,
  });

  const tripsQ = useQuery({
    queryKey: ['stats-ts', 'trips', params, refreshTick],
    queryFn: () => statsApi.getTimeseries('trips', params),
    ...qOpts,
  });

  const parcelsQ = useQuery({
    queryKey: ['stats-ts', 'parcels', params, refreshTick],
    queryFn: () => statsApi.getTimeseries('parcels', params),
    ...qOpts,
  });

  const paxQ = useQuery({
    queryKey: ['stats-ts', 'passengers', params, refreshTick],
    queryFn: () => statsApi.getTimeseries('passengers', params),
    ...qOpts,
  });

  const ratesQ = useQuery({
    queryKey: ['stats-ts', 'trip_rates', params, refreshTick],
    queryFn: () => statsApi.getTimeseries('trip_rates', params),
    ...qOpts,
  });

  const reassignQ = useQuery({
    queryKey: ['stats-ts', 'parcel_reassignment', params, refreshTick],
    queryFn: () => statsApi.getTimeseries('parcel_reassignment', params),
    ...qOpts,
  });

  const transfersQ = useQuery({
    queryKey: ['stats-ts', 'passenger_transfers', params, refreshTick],
    queryFn: () => statsApi.getTimeseries('passenger_transfers', params),
    ...qOpts,
  });

  const driverRatioQ = useQuery({
    queryKey: ['stats-ts', 'active_driver_ratio', params, refreshTick],
    queryFn: () => statsApi.getTimeseries('active_driver_ratio', params),
    ...qOpts,
  });

  const newRetQ = useQuery({
    queryKey: ['stats-ts', 'new_vs_returning', params, refreshTick],
    queryFn: () => statsApi.getTimeseries('new_vs_returning', params),
    ...qOpts,
  });

  const funnelQ = useQuery({
    queryKey: ['stats-dist', 'funnel', params, refreshTick],
    queryFn: () => statsApi.getDistribution('funnel', params),
    ...qOpts,
  });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* 1. Yeni qeydiyyatlar */}
      <ChartCard
        title="1. Yeni qeydiyyatlar (İstifadəçi / Sürücü / Sahibkar)"
        description="Seçilmiş dövr üzrə qeydiyyatdan keçən yeni İstifadəçi, Sürücü və Sahibkar sayı."
        isLoading={regQ.isLoading}
        isError={regQ.isError}
        onRetry={() => regQ.refetch()}
        isEmpty={!regQ.data?.points?.length}
        csvData={regQ.data?.points}
        exportName="yeni-qeydiyyatlar"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={regQ.data?.points || []} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#cbd5e1" strokeOpacity={0.35} />
            <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
            <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
            <Tooltip contentStyle={TOOLTIP_STYLE} />
            <Legend iconType="circle" wrapperStyle={{ fontSize: '11px' }} />
            <Bar dataKey="users" name="İstifadəçi" stackId="a" fill="#7c3aed" radius={[0, 0, 0, 0]} />
            <Bar dataKey="drivers" name="Sürücü" stackId="a" fill="#10b981" />
            <Bar dataKey="entrepreneurs" name="Sahibkar" stackId="a" fill="#f59e0b" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* 2. Gedişlər: Bitmiş / Ləğv / Aktiv */}
      <ChartCard
        title="2. Gedişlər (Bitmiş / Ləğv edilmiş / Aktiv)"
        description="Dövr üzrə yaradılan gedişlərin statuslara görə dinamikası."
        isLoading={tripsQ.isLoading}
        isError={tripsQ.isError}
        onRetry={() => tripsQ.refetch()}
        isEmpty={!tripsQ.data?.points?.length}
        csvData={tripsQ.data?.points}
        exportName="gedisler-dinamikasi"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={tripsQ.data?.points || []} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#cbd5e1" strokeOpacity={0.35} />
            <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
            <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
            <Tooltip contentStyle={TOOLTIP_STYLE} />
            <Legend iconType="circle" wrapperStyle={{ fontSize: '11px' }} />
            <Bar dataKey="completed" name="Bitmiş" stackId="t" fill="#10b981" />
            <Bar dataKey="active" name="Aktiv" stackId="t" fill="#3b82f6" />
            <Bar dataKey="cancelled" name="Ləğv edilmiş" stackId="t" fill="#ef4444" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* 3. Çatdırılmış və çatdırılmamış bağlamalar */}
      <ChartCard
        title="3. Çatdırılmış və çatdırılmamış bağlamalar"
        description="Sürücü tərəfindən 'Çatdırıldı' təsdiqlənmiş və hələ çatdırılmamış bağlamaların müqayisəsi."
        isLoading={parcelsQ.isLoading}
        isError={parcelsQ.isError}
        onRetry={() => parcelsQ.refetch()}
        isEmpty={!parcelsQ.data?.points?.length}
        csvData={parcelsQ.data?.points}
        exportName="baglamalar-catdirilma"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={parcelsQ.data?.points || []} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#cbd5e1" strokeOpacity={0.35} />
            <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
            <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
            <Tooltip contentStyle={TOOLTIP_STYLE} />
            <Legend iconType="circle" wrapperStyle={{ fontSize: '11px' }} />
            <Bar dataKey="delivered" name="Çatdırılmış" fill="#10b981" radius={[4, 4, 0, 0]} />
            <Bar dataKey="undelivered" name="Çatdırılmamış" fill="#f59e0b" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* 4. Daşınmış sərnişin sayı */}
      <ChartCard
        title="4. Daşınmış sərnişin sayı"
        description="Seçilmiş dövr üzrə bitmiş gedişlərlə daşınmış və ümumi bron olunmuş sərnişin sayı."
        isLoading={paxQ.isLoading}
        isError={paxQ.isError}
        onRetry={() => paxQ.refetch()}
        isEmpty={!paxQ.data?.points?.length}
        csvData={paxQ.data?.points}
        exportName="dasinmis-sernisinler"
      >
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={paxQ.data?.points || []} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
            <defs>
              <linearGradient id="paxGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#7c3aed" stopOpacity={0.35} />
                <stop offset="95%" stopColor="#7c3aed" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#cbd5e1" strokeOpacity={0.35} />
            <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
            <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
            <Tooltip contentStyle={TOOLTIP_STYLE} />
            <Legend iconType="circle" wrapperStyle={{ fontSize: '11px' }} />
            <Area type="monotone" dataKey="carried" name="Daşınmış sərnişin" stroke="#7c3aed" strokeWidth={2.5} fill="url(#paxGrad)" />
            <Line type="monotone" dataKey="booked" name="Ümumi bron" stroke="#0ea5e9" strokeWidth={2} strokeDasharray="4 4" dot={false} />
          </AreaChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* 5. Completion & Cancel Rate (%) */}
      <ChartCard
        title="5. Gediş tamamlanma və ləğv nisbəti (%)"
        description="Ümumi gedişlərdə bitmiş (completion rate) və ləğv edilmiş (cancel rate) gedişlərin faiz nisbəti."
        isLoading={ratesQ.isLoading}
        isError={ratesQ.isError}
        onRetry={() => ratesQ.refetch()}
        isEmpty={!ratesQ.data?.points?.length}
        csvData={ratesQ.data?.points}
        exportName="gedis-tamamlanma-legv-faizi"
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={ratesQ.data?.points || []} margin={{ top: 8, right: 12, left: -10, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#cbd5e1" strokeOpacity={0.35} />
            <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
            <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} unit="%" domain={[0, 100]} />
            <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: any) => formatAzPct(Number(v))} />
            <Legend iconType="circle" wrapperStyle={{ fontSize: '11px' }} />
            <Line type="monotone" dataKey="completionRate" name="Tamamlanma (%)" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} />
            <Line type="monotone" dataKey="cancelRate" name="Ləğv nisbəti (%)" stroke="#ef4444" strokeWidth={2.5} dot={{ r: 3 }} />
          </LineChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* 6. Sürücü ləğvindən sonra yeni sürücü tapılan bağlamalar */}
      <ChartCard
        title="6. Sürücü ləğvindən sonra yenidən təyin olunan bağlamalar"
        description="Sürücü gedişi ləğv etdikdən sonra sistem tərəfindən avtomatik yeni sürücü tapılan bağlamalar və uğur faizi."
        isLoading={reassignQ.isLoading}
        isError={reassignQ.isError}
        onRetry={() => reassignQ.refetch()}
        isEmpty={!reassignQ.data?.points?.length}
        csvData={reassignQ.data?.points}
        exportName="baglama-yeni-surucu-tapilmasi"
      >
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={reassignQ.data?.points || []} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#cbd5e1" strokeOpacity={0.35} />
            <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
            <YAxis yAxisId="left" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
            <YAxis yAxisId="right" orientation="right" stroke="#10b981" fontSize={11} tickLine={false} axisLine={false} unit="%" domain={[0, 100]} />
            <Tooltip contentStyle={TOOLTIP_STYLE} />
            <Legend iconType="circle" wrapperStyle={{ fontSize: '11px' }} />
            <Bar yAxisId="left" dataKey="affected" name="Ləğvdən təsirlənən" fill="#94a3b8" radius={[4, 4, 0, 0]} />
            <Bar yAxisId="left" dataKey="reassigned" name="Yeni sürücü tapılan" fill="#7c3aed" radius={[4, 4, 0, 0]} />
            <Line yAxisId="right" type="monotone" dataKey="successRate" name="Tapılma uğuru (%)" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} />
          </ComposedChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* 7. Sərnişinin başqa maşına ötürülmə sayı */}
      <ChartCard
        title="7. Sərnişinin başqa maşına ötürülmə sayı"
        description="Sürücü tərəfindən sərnişin bronunun başqa sürücüyə/maşına ötürülmə dinamikası."
        isLoading={transfersQ.isLoading}
        isError={transfersQ.isError}
        onRetry={() => transfersQ.refetch()}
        isEmpty={!transfersQ.data?.points?.length}
        csvData={transfersQ.data?.points}
        exportName="sernisin-oturme-sayi"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={transfersQ.data?.points || []} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#cbd5e1" strokeOpacity={0.35} />
            <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
            <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
            <Tooltip contentStyle={TOOLTIP_STYLE} />
            <Legend iconType="circle" wrapperStyle={{ fontSize: '11px' }} />
            <Bar dataKey="transfers" name="Ötürmə sayı" fill="#0ea5e9" radius={[4, 4, 0, 0]} maxBarSize={42} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* 8. Aktiv sürücü vs Qeydiyyatlı sürücü nisbəti */}
      <ChartCard
        title="8. Aktiv sürücü / qeydiyyatlı sürücü nisbəti"
        description="Hər dövrdə ən azı 1 gediş yaradan aktiv sürücülərin ümumi qeydiyyatlı sürücülərə nisbəti (%)."
        isLoading={driverRatioQ.isLoading}
        isError={driverRatioQ.isError}
        onRetry={() => driverRatioQ.refetch()}
        isEmpty={!driverRatioQ.data?.points?.length}
        csvData={driverRatioQ.data?.points}
        exportName="aktiv-surucu-nisbeti"
      >
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={driverRatioQ.data?.points || []} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#cbd5e1" strokeOpacity={0.35} />
            <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
            <YAxis yAxisId="left" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
            <YAxis yAxisId="right" orientation="right" stroke="#7c3aed" fontSize={11} tickLine={false} axisLine={false} unit="%" domain={[0, 100]} />
            <Tooltip contentStyle={TOOLTIP_STYLE} />
            <Legend iconType="circle" wrapperStyle={{ fontSize: '11px' }} />
            <Bar yAxisId="left" dataKey="activeDrivers" name="Aktiv sürücü" fill="#10b981" radius={[4, 4, 0, 0]} />
            <Line yAxisId="right" type="monotone" dataKey="ratioPct" name="Aktivlik nisbəti (%)" stroke="#7c3aed" strokeWidth={2.5} dot={{ r: 3 }} />
          </ComposedChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* 9. Yeni və təkrar istifadəçi */}
      <ChartCard
        title="9. Yeni və təkrar istifadəçilər"
        description="İlk dəfə rezervasiya edən yeni istifadəçilərlə əvvəlki dövrlərdən qayıdan təkrar istifadəçilərin müqayisəsi."
        isLoading={newRetQ.isLoading}
        isError={newRetQ.isError}
        onRetry={() => newRetQ.refetch()}
        isEmpty={!newRetQ.data?.points?.length}
        csvData={newRetQ.data?.points}
        exportName="yeni-ve-tekrar-istifadeciler"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={newRetQ.data?.points || []} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#cbd5e1" strokeOpacity={0.35} />
            <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
            <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
            <Tooltip contentStyle={TOOLTIP_STYLE} />
            <Legend iconType="circle" wrapperStyle={{ fontSize: '11px' }} />
            <Bar dataKey="newUsers" name="Yeni istifadəçi" stackId="nr" fill="#8b5cf6" />
            <Bar dataKey="returningUsers" name="Təkrar istifadəçi" stackId="nr" fill="#10b981" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* 10. Qeydiyyat və istifadə hunisi (Funnel) */}
      <ChartCard
        title="10. Qeydiyyat və istifadə hunisi (Funnel)"
        description="Tətbiqi quraşdıran → Gediş/sürücü axtaran → Qeydiyyatdan keçən → Rezervasiya edən → Tamamlanmış gediş mərhələləri."
        isLoading={funnelQ.isLoading}
        isError={funnelQ.isError}
        onRetry={() => funnelQ.refetch()}
        isEmpty={!funnelQ.data?.points?.length}
        csvData={funnelQ.data?.points}
        exportName="istifade-hunisi"
      >
        <div className="h-full flex flex-col justify-center space-y-3.5 px-1">
          {(funnelQ.data?.points || []).map((stage: any, idx: number) => {
            const colors = ['bg-sky-500', 'bg-indigo-500', 'bg-brand-500', 'bg-purple-600', 'bg-emerald-500'];
            return (
              <div key={stage.stage} className="space-y-1">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="text-slate-700 dark:text-slate-200">
                    {idx + 1}. {stage.label}
                  </span>
                  <span className="text-slate-900 dark:text-white font-bold">
                    {formatAzNumber(stage.value)}{' '}
                    <span className="text-slate-400 font-medium">({formatAzPct(stage.pct)})</span>
                  </span>
                </div>
                <div className="w-full h-3 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-3 rounded-full transition-all duration-500 ${colors[idx % colors.length]}`}
                    style={{ width: `${Math.max(4, Math.min(100, stage.pct))}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </ChartCard>
    </div>
  );
};

export default DashboardTimeCharts;
