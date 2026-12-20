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
  searchPlaceholder = 'Axtarın...',
  onRowClick,
}: DataTableProps<T>) {
  return (
    <div className="space-y-4">
      {/* Brand Book Axtarış sahəsi (10px radius, Neutral 100 surface) */}
      {onSearchChange !== undefined && (
        <div className="relative max-w-sm">
          <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-[#666666] dark:text-[#8C8C8C]" />
          <input
            type="text"
            placeholder={searchPlaceholder}
            value={searchValue || ''}
            onChange={(e) => onSearchChange(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-[#E6E6E6]/70 dark:bg-[#2A2A2A] border border-transparent focus:border-[#333333] dark:focus:border-[#DDF32C] focus:bg-[#FCFCFC] dark:focus:bg-[#262626] rounded-[10px] text-sm placeholder-[#666666] dark:placeholder-[#8C8C8C] text-[#333333] dark:text-[#F2F2F2] focus:outline-none focus:ring-4 focus:ring-[#DDF32C]/20 transition-all"
          />
        </div>
      )}

      {/* Main Table Card (#FCFCFC / #262626, #E6E6E6 border) */}
      <div className="overflow-x-auto bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] rounded-2xl">
        <table className="w-full border-collapse text-left text-sm text-[#3A3A3A] dark:text-[#E6E6E6]">
          <thead className="bg-[#F2F2F2] dark:bg-[#1E1E1E] text-[11px] font-semibold uppercase tracking-wider text-[#3A3A3A] dark:text-[#B5B5B5] border-b border-[#E6E6E6] dark:border-[#333333]">
            <tr>
              {columns.map((col, idx) => (
                <th key={idx} className={`px-5 py-3.5 font-semibold ${col.className || ''}`}>
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
            {isLoading ? (
              Array.from({ length: 5 }).map((_, rIdx) => (
                <tr key={rIdx}>
                  {columns.map((_, cIdx) => (
                    <td key={cIdx} className="px-5 py-4">
                      <Skeleton className="h-4.5 w-3/4" />
                    </td>
                  ))}
                </tr>
              ))
            ) : error ? (
              <tr>
                <td colSpan={columns.length} className="px-6 py-12 text-center">
                  <div className="flex flex-col items-center justify-center space-y-2 text-red-600 dark:text-red-400">
                    <AlertCircle className="h-8 w-8" />
                    <p className="font-semibold">Məlumat yüklənərkən xəta baş verdi</p>
                    <p className="text-xs text-[#666666] dark:text-[#8C8C8C]">{error}</p>
                  </div>
                </td>
              </tr>
            ) : data.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-6 py-12 text-center">
                  <div className="flex flex-col items-center justify-center space-y-2 text-[#666666] dark:text-[#8C8C8C]">
                    <div className="p-3 rounded-2xl bg-[#E6E6E6]/60 dark:bg-[#333333]">
                      <Inbox className="h-6 w-6" />
                    </div>
                    <p className="font-semibold text-[#333333] dark:text-[#F2F2F2]">Məlumat tapılmadı</p>
                  </div>
                </td>
              </tr>
            ) : (
              data.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  onClick={() => onRowClick && onRowClick(row)}
                  className={`hover:bg-[#F2F2F7]/70 dark:hover:bg-[#2E2E2E] transition-colors ${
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
                      <td key={cIdx} className={`px-5 py-3.5 text-[#333333] dark:text-[#EAEAEA] font-normal ${col.className || ''}`}>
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
        <div className="flex items-center justify-between px-4 py-3 bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] rounded-2xl">
          <div className="flex items-center justify-between flex-1 sm:hidden">
            <button
              onClick={() => onPageChange(Math.max(0, page - 1))}
              disabled={page === 0}
              className="inline-flex items-center px-4 py-2 border border-[#E6E6E6] dark:border-[#3A3A3A] text-sm font-medium rounded-[10px] text-[#333333] dark:text-[#F2F2F2] bg-[#FCFCFC] dark:bg-[#262626] hover:bg-[#F2F2F2] disabled:opacity-40 disabled:pointer-events-none"
            >
              Əvvəlki
            </button>
            <button
              onClick={() => onPageChange(Math.min(totalPages - 1, page + 1))}
              disabled={page === totalPages - 1}
              className="inline-flex items-center px-4 py-2 ml-3 border border-[#E6E6E6] dark:border-[#3A3A3A] text-sm font-medium rounded-[10px] text-[#333333] dark:text-[#F2F2F2] bg-[#FCFCFC] dark:bg-[#262626] hover:bg-[#F2F2F2] disabled:opacity-40 disabled:pointer-events-none"
            >
              Növbəti
            </button>
          </div>
          <div className="hidden sm:flex-1 sm:flex sm:items-center sm:justify-between">
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
              Səhifə <span className="font-semibold text-[#333333] dark:text-white">{page + 1}</span> /{' '}
              <span className="font-semibold text-[#333333] dark:text-white">{totalPages}</span>
            </p>
            <nav className="inline-flex items-center gap-1" aria-label="Səhifələmə">
              <button
                onClick={() => onPageChange(Math.max(0, page - 1))}
                disabled={page === 0}
                className="inline-flex items-center p-2 rounded-[10px] border border-[#E6E6E6] dark:border-[#3A3A3A] bg-[#FCFCFC] dark:bg-[#262626] text-[#3A3A3A] dark:text-[#CCCCCC] hover:bg-[#F2F2F2] dark:hover:bg-[#333333] disabled:opacity-40 disabled:pointer-events-none"
              >
                <span className="sr-only">Əvvəlki</span>
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>

              {Array.from({ length: totalPages }).map((_, pIdx) => {
                if (pIdx === 0 || pIdx === totalPages - 1 || Math.abs(pIdx - page) <= 1) {
                  return (
                    <button
                      key={pIdx}
                      onClick={() => onPageChange(pIdx)}
                      className={`inline-flex items-center justify-center min-w-[34px] px-3 py-1.5 rounded-[10px] text-xs font-semibold transition-colors ${
                        pIdx === page
                          ? 'bg-[#DDF32C] text-[#1E1E1E] border border-[#DDF32C]'
                          : 'border border-[#E6E6E6] dark:border-[#3A3A3A] bg-[#FCFCFC] dark:bg-[#262626] text-[#3A3A3A] dark:text-[#CCCCCC] hover:bg-[#F2F2F2] dark:hover:bg-[#333333]'
                      }`}
                    >
                      {pIdx + 1}
                    </button>
                  );
                }
                if (pIdx === 1 || pIdx === totalPages - 2) {
                  return (
                    <span key={pIdx} className="px-2 text-xs text-[#8C8C8C]">
                      ...
                    </span>
                  );
                }
                return null;
              })}

              <button
                onClick={() => onPageChange(Math.min(totalPages - 1, page + 1))}
                disabled={page === totalPages - 1}
                className="inline-flex items-center p-2 rounded-[10px] border border-[#E6E6E6] dark:border-[#3A3A3A] bg-[#FCFCFC] dark:bg-[#262626] text-[#3A3A3A] dark:text-[#CCCCCC] hover:bg-[#F2F2F2] dark:hover:bg-[#333333] disabled:opacity-40 disabled:pointer-events-none"
              >
                <span className="sr-only">Növbəti</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </nav>
          </div>
        </div>
      )}
    </div>
  );
}
