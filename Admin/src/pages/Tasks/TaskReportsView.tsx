import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  Legend,
  LineChart,
  Line,
} from 'recharts';
import {
  Download,
  ClipboardList,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Target,
  Loader2,
} from 'lucide-react';
import { tasksApi } from '../../api/tasks.api';
import Button from '../../components/ui/Button';
import Skeleton from '../../components/ui/Skeleton';
import { useToast } from '../../components/ui/Toast';

const PIE_COLORS = ['#1E1E1E', '#9EB316', '#10b981', '#0284c7', '#f59e0b', '#ef4444', '#666666'];

export const TaskReportsView: React.FC = () => {
  const { toast } = useToast();
  const [exporting, setExporting] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['tasks-reports'],
    queryFn: tasksApi.getReports,
  });

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const blob = await tasksApi.exportReportsCsv();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `uyol_tapsiriqlar_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast('success', 'CSV hesabatı yükləndi');
    } catch {
      toast('error', 'CSV yüklənərkən xəta baş verdi');
    } finally {
      setExporting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {[1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-28 w-full rounded-2xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Skeleton className="h-72 w-full rounded-2xl" />
          <Skeleton className="h-72 w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-3">
        <p className="text-sm text-red-600">Hesabat məlumatları yüklənmədi.</p>
        <Button variant="secondary" onClick={() => refetch()}>
          Yenidən cəhd et
        </Button>
      </div>
    );
  }

  const fmtNum = (n: number) => new Intl.NumberFormat('az-AZ').format(n);

  const kpiCards = [
    {
      label: 'Açıq tapşırıqlar',
      value: fmtNum(data.kpis.openTasks),
      icon: ClipboardList,
      tone: 'text-blue-600 bg-blue-50 dark:bg-blue-950/40',
    },
    {
      label: 'Gecikmiş tapşırıqlar',
      value: fmtNum(data.kpis.overdueTasks),
      icon: AlertTriangle,
      tone: 'text-red-600 bg-red-50 dark:bg-red-950/40',
    },
    {
      label: 'Bu həftə tamamlanan',
      value: fmtNum(data.kpis.completedThisWeek),
      icon: CheckCircle2,
      tone: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40',
    },
    {
      label: 'Orta tamamlanma müddəti',
      value: `${data.kpis.avgCompletionHours} saat`,
      icon: Clock,
      tone: 'text-amber-600 bg-amber-50 dark:bg-amber-950/40',
    },
    {
      label: 'Vaxtında tamamlanma',
      value: `${data.kpis.onTimeRatePct}%`,
      icon: Target,
      tone: 'text-purple-600 bg-purple-50 dark:bg-purple-950/40',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header + CSV Export */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Tapşırıq Hesabatları və Performans</h2>
          <p className="text-xs text-slate-500">Komandanın tapşırıq yükü, vaxtında tamamlanma və kateqoriya analitikası</p>
        </div>
        <Button variant="secondary" onClick={handleExportCsv} disabled={exporting}>
          {exporting ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <Download className="h-4 w-4 mr-1.5" />}
          CSV yüklə
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {kpiCards.map((c) => (
          <div
            key={c.label}
            className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between"
          >
            <div>
              <p className="text-xs font-medium text-slate-500">{c.label}</p>
              <p className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">{c.value}</p>
            </div>
            <div className={`p-3 rounded-xl ${c.tone}`}>
              <c.icon className="h-5 w-5" />
            </div>
          </div>
        ))}
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. Workload by Employee */}
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4">Əməkdaş üzrə tapşırıq yükü</h3>
          {data.workload.length === 0 ? (
            <p className="py-16 text-center text-xs text-slate-400">Hələ məlumat yoxdur.</p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.workload} layout="vertical" margin={{ left: 10, right: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis dataKey="name" type="category" width={110} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="open" name="Açıq" fill="#3b82f6" radius={[0, 4, 4, 0]} />
                  <Bar dataKey="overdue" name="Gecikmiş" fill="#ef4444" radius={[0, 4, 4, 0]} />
                  <Bar dataKey="completed" name="Tamamlanan" fill="#10b981" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 2. Monthly Created vs Completed */}
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4">Aylıq yaradılan və tamamlanan</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.monthly}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="created" name="Yaradılan" stroke="#3b82f6" strokeWidth={2.5} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="completed" name="Tamamlanan" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 3. Status distribution */}
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4">Status paylanması</h3>
          {data.byStatus.length === 0 ? (
            <p className="py-16 text-center text-xs text-slate-400">Hələ məlumat yoxdur.</p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data.byStatus} dataKey="value" nameKey="label" innerRadius={55} outerRadius={88} paddingAngle={3}>
                    {data.byStatus.map((_, i) => (
                      <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 4. Priority & Category */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4">Prioritet paylanması</h3>
            {data.byPriority.length === 0 ? (
              <p className="py-16 text-center text-xs text-slate-400">Məlumat yoxdur</p>
            ) : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.byPriority}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="value" name="Say" fill="#333333" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4">Layihə / Kateqoriya</h3>
            {data.byCategory.length === 0 ? (
              <p className="py-16 text-center text-xs text-slate-400">Məlumat yoxdur</p>
            ) : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.byCategory} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                    <YAxis dataKey="label" type="category" width={90} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="value" name="Say" fill="#06b6d4" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
