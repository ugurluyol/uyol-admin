import React from 'react';
import { ChevronLeft, ChevronRight, Search, AlertCircle, Inbox } from 'lucide-react';
import Skeleton from '../ui/Skeleton';

export interface Column<T> {
  header: string;
  accessor: keyof T | ((row: T) => React.ReactNode);
  className?: string;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  data: T[];
  isLoading?: boolean;
  error?: string | null;
  page?: number;
  totalPages?: number;
  onPageChange?: (page: number) => void;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  onRowClick?: (row: T) => void;
}

export function DataTable<T>({
  columns,
  data,
  isLoading = false,
  error = null,
  page = 0,
  totalPages = 1,
  onPageChange,
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Axtar...',
  onRowClick,
}: DataTableProps<T>) {
  return (
    <div className="space-y-4">
      {/* Search Input block */}
      {onSearchChange !== undefined && (
        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-2.5 h-4.5 w-4.5 text-slate-400" />
          <input
            type="text"
            placeholder={searchPlaceholder}
            value={searchValue || ''}
            onChange={(e) => onSearchChange(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg text-sm placeholder-slate-400 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition-all"
          />
        </div>
      )}

      {/* Main Table Grid container */}
      <div className="overflow-x-auto bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 rounded-xl shadow-sm">
        <table className="w-full border-collapse text-left text-sm text-slate-600 dark:text-slate-200">
          <thead className="bg-slate-50 dark:bg-slate-950 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
            <tr>
              {columns.map((col, idx) => (
                <th key={idx} className={`px-6 py-4 font-semibold ${col.className || ''}`}>
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-150 dark:divide-slate-800">
            {isLoading ? (
              // Loading Skeleton State
              Array.from({ length: 5 }).map((_, rIdx) => (
                <tr key={rIdx}>
                  {columns.map((_, cIdx) => (
                    <td key={cIdx} className="px-6 py-4">
                      <Skeleton className="h-4.5 w-3/4" />
                    </td>
                  ))}
                </tr>
              ))
            ) : error ? (
              // Error State
              <tr>
                <td colSpan={columns.length} className="px-6 py-12 text-center">
                  <div className="flex flex-col items-center justify-center space-y-2 text-red-500">
                    <AlertCircle className="h-8 w-8" />
                    <p className="font-semibold">Məlumat yüklənərkən xəta baş verdi</p>
                    <p className="text-xs text-slate-400">{error}</p>
                  </div>
                </td>
              </tr>
            ) : data.length === 0 ? (
              // Empty State
              <tr>
                <td colSpan={columns.length} className="px-6 py-12 text-center">
                  <div className="flex flex-col items-center justify-center space-y-2 text-slate-400 dark:text-slate-600">
                    <Inbox className="h-8 w-8" />
                    <p className="font-semibold">Məlumat tapılmadı</p>
                    <p className="text-xs">Uydurma/Mock data istifadəsi qadağandır.</p>
                  </div>
                </td>
              </tr>
            ) : (
              // Data Rows rendering
              data.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  onClick={() => onRowClick && onRowClick(row)}
                  className={`hover:bg-slate-50/50 dark:hover:bg-slate-850/50 transition-colors ${
                    onRowClick ? 'cursor-pointer' : ''
                  }`}
                >
                  {columns.map((col, cIdx) => {
                    let cellVal: React.ReactNode = '';
                    if (typeof col.accessor === 'function') {
                      cellVal = col.accessor(row);
                    } else {
                      const val = row[col.accessor];
                      cellVal = val !== undefined && val !== null ? String(val) : '';
                    }
                    return (
                      <td key={cIdx} className={`px-6 py-4 text-slate-900 dark:text-slate-350 font-medium ${col.className || ''}`}>
                        {cellVal}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Controls */}
      {!isLoading && !error && data.length > 0 && onPageChange && totalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 rounded-xl shadow-sm">
          <div className="flex items-center justify-between flex-1 sm:hidden">
            <button
              onClick={() => onPageChange(Math.max(0, page - 1))}
              disabled={page === 0}
              className="inline-flex items-center px-4 py-2 border border-slate-300 dark:border-slate-700 text-sm font-medium rounded-lg text-slate-750 dark:text-slate-300 bg-white dark:bg-slate-900 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none"
            >
              Əvvəlki
            </button>
            <button
              onClick={() => onPageChange(Math.min(totalPages - 1, page + 1))}
              disabled={page === totalPages - 1}
              className="inline-flex items-center px-4 py-2 ml-3 border border-slate-300 dark:border-slate-700 text-sm font-medium rounded-lg text-slate-750 dark:text-slate-300 bg-white dark:bg-slate-900 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none"
            >
              Növbəti
            </button>
          </div>
          <div className="hidden sm:flex-1 sm:flex sm:items-center sm:justify-between">
            <div>
              <p className="text-sm text-slate-700 dark:text-slate-400">
                Səhifə <span className="font-semibold">{page + 1}</span> /{' '}
                <span className="font-semibold">{totalPages}</span>
              </p>
            </div>
            <div>
              <nav className="relative z-0 inline-flex -space-x-px rounded-md shadow-sm" aria-label="Pagination">
                <button
                  onClick={() => onPageChange(Math.max(0, page - 1))}
                  disabled={page === 0}
                  className="relative inline-flex items-center px-2 py-2 rounded-l-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none"
                >
                  <span className="sr-only">Previous</span>
                  <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                </button>
                
                {/* Simplified page numbers drawer */}
                {Array.from({ length: totalPages }).map((_, pIdx) => {
                  // Only show current page, first, last, and a padding of 1
                  if (
                    pIdx === 0 ||
                    pIdx === totalPages - 1 ||
                    Math.abs(pIdx - page) <= 1
                  ) {
                    return (
                      <button
                        key={pIdx}
                        onClick={() => onPageChange(pIdx)}
                        className={`relative inline-flex items-center px-4 py-2 border text-sm font-medium ${
                          pIdx === page
                            ? 'z-10 bg-brand-50 border-brand-500 text-brand-600 dark:bg-brand-950/40 dark:text-brand-400'
                            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {pIdx + 1}
                      </button>
                    );
                  }
                  if (pIdx === 1 || pIdx === totalPages - 2) {
                    return (
                      <span
                        key={pIdx}
                        className="relative inline-flex items-center px-4 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium text-slate-500 dark:text-slate-400"
                      >
                        ...
                      </span>
                    );
                  }
                  return null;
                })}

                <button
                  onClick={() => onPageChange(Math.min(totalPages - 1, page + 1))}
                  disabled={page === totalPages - 1}
                  className="relative inline-flex items-center px-2 py-2 rounded-r-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none"
                >
                  <span className="sr-only">Next</span>
                  <ChevronRight className="h-5 w-5" aria-hidden="true" />
                </button>
              </nav>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
