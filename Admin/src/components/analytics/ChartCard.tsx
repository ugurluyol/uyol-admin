import React, { useRef } from 'react';
import { Info, Download, Image as ImageIcon, AlertCircle, RefreshCw, Inbox } from 'lucide-react';
import Card from '../ui/Card';
import Skeleton from '../ui/Skeleton';
import Button from '../ui/Button';
import { downloadChartContainerPng, downloadCsv } from '../../utils/analyticsFormat';

interface ChartCardProps {
  title: string;
  description: string;
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
  isEmpty?: boolean;
  emptyText?: string;
  csvData?: Record<string, any>[];
  exportName?: string;
  headerExtra?: React.ReactNode;
  className?: string;
  minHeight?: string;
  children: React.ReactNode;
}

export const ChartCard: React.FC<ChartCardProps> = ({
  title,
  description,
  isLoading = false,
  isError = false,
  onRetry,
  isEmpty = false,
  emptyText = 'Seçilmiş dövr üzrə məlumat tapılmadı',
  csvData,
  exportName,
  headerExtra,
  className = '',
  minHeight = 'h-[280px]',
  children,
}) => {
  const chartRef = useRef<HTMLDivElement>(null);
  const safeFile = exportName || title.toLowerCase().replace(/[^a-z0-9]+/gi, '-');

  return (
    <Card className={`p-5 flex flex-col justify-between gap-4 ${className}`}>
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
            {title}
          </h3>
          <div className="relative group shrink-0">
            <button
              type="button"
              aria-label={`${title} — izah`}
              className="p-0.5 text-slate-400 hover:text-brand-600 dark:hover:text-brand-400 focus:outline-none"
            >
              <Info className="h-4 w-4" />
            </button>
            <div className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity absolute left-0 sm:left-1/2 sm:-translate-x-1/2 top-6 z-40 w-64 p-2.5 rounded-xl bg-slate-900 text-slate-100 text-xs shadow-xl border border-slate-700 leading-relaxed">
              {description}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {headerExtra}
          {!isLoading && !isError && !isEmpty && (
            <>
              <button
                type="button"
                onClick={() => downloadChartContainerPng(chartRef.current, safeFile, title)}
                title="PNG olaraq yüklə"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-brand-600 dark:hover:text-brand-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">PNG</span>
              </button>
              {csvData && csvData.length > 0 && (
                <button
                  type="button"
                  onClick={() => downloadCsv(safeFile, csvData)}
                  title="CSV olaraq yüklə"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-brand-600 dark:hover:text-brand-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">CSV</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Body */}
      <div ref={chartRef} className={`w-full ${minHeight}`}>
        {isLoading ? (
          <div className="w-full h-full flex flex-col justify-center gap-3">
            <Skeleton className="h-6 w-1/3" />
            <Skeleton className="h-full w-full rounded-xl" />
          </div>
        ) : isError ? (
          <div className="w-full h-full flex flex-col items-center justify-center text-center gap-2.5 border border-dashed border-red-200 dark:border-red-900/50 rounded-xl p-4">
            <AlertCircle className="h-7 w-7 text-red-500" />
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Məlumat yüklənərkən xəta baş verdi
            </p>
            {onRetry && (
              <Button size="sm" variant="outline" onClick={onRetry}>
                <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                Yenidən cəhd et
              </Button>
            )}
          </div>
        ) : isEmpty ? (
          <div className="w-full h-full flex flex-col items-center justify-center text-center gap-2 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl p-4 text-slate-400">
            <Inbox className="h-7 w-7 opacity-50" />
            <p className="text-xs font-medium">{emptyText}</p>
          </div>
        ) : (
          children
        )}
      </div>
    </Card>
  );
};

export default ChartCard;
