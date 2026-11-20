import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { driversApi } from '../../api/drivers.api';
import { DriverListItem } from '../../types/driver';
import { DataTable, Column } from '../../components/table/DataTable';
import Badge from '../../components/ui/Badge';
import Card from '../../components/ui/Card';
import { DriverDetailsModal } from './DriverDetailsModal';
import { useDebounce } from '../../hooks/useDebounce';
import { Search } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { WhatsAppIcon } from '../../components/icons/WhatsAppIcon';
import { getWhatsAppUrl } from '../../utils/whatsapp';

export const Drivers: React.FC = () => {
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 500);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [selectedDriver, setSelectedDriver] = useState<DriverListItem | null>(null);
  const { user } = useAuth();
  const isSuperAdmin = user?.roles?.includes('SUPER_ADMIN');

  const { data, isLoading, error } = useQuery({
    queryKey: ['drivers', page, debouncedSearch, statusFilter],
    queryFn: () => {
      const isDeletedFilter = statusFilter === 'DELETED';
      const activeParam =
        statusFilter === 'true' ? true : statusFilter === 'false' ? false : undefined;
      return driversApi.getDrivers({
        page,
        size: 10,
        search: debouncedSearch || undefined,
        active: activeParam,
        status: isDeletedFilter ? 'DELETED' : undefined,
        deleted: isDeletedFilter ? true : undefined,
      });
    },
    placeholderData: (prev) => prev,
    retry: 1,
  });

  const columns: Column<DriverListItem>[] = [
    {
      header: 'UID',
      accessor: 'uid',
      className: 'font-mono text-xs max-w-[150px] truncate',
    },
    {
      header: 'Ad Soyad',
      accessor: (row) =>
        row.fullName ||
        `${row.firstName || ''} ${row.lastName || ''}`.trim() ||
        'Daxil edilməyib',
    },
    {
      header: 'E-poçt',
      accessor: (row) => row.email || 'Daxil edilməyib',
    },
    {
      header: 'Telefon',
      accessor: (row) =>
        row.phoneNumber ? (
          <div className="flex items-center space-x-1.5 font-mono text-xs">
            <span>{row.phoneNumber}</span>
            <a
              href={getWhatsAppUrl(row.phoneNumber, 'Salam, U-Yol platformasından yazırıq.')}
              target="_blank"
              rel="noopener noreferrer"
              title="WhatsApp ilə Əlaqə"
              className="p-1 text-emerald-600 hover:text-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 rounded-md transition-colors"
              onClick={(e) => e.stopPropagation()}
            >
              <WhatsAppIcon className="h-4 w-4" />
            </a>
          </div>
        ) : (
          'Daxil edilməyib'
        ),
    },
    {
      header: 'Sürücülük Vəsiqəsi',
      accessor: (row) => row.licenseNumber || 'Daxil edilməyib',
    },
    {
      header: 'Status',
      accessor: (row) =>
        row.deleted ? (
          <div className="flex flex-col gap-0.5">
            <Badge variant="danger">Silinib (Arxiv)</Badge>
            {row.deletedReason && (
              <span
                className="text-[11px] text-rose-500 max-w-[160px] truncate"
                title={row.deletedReason}
              >
                {row.deletedReason}
              </span>
            )}
          </div>
        ) : (
          <Badge variant={row.active ? 'success' : 'warning'}>
            {row.active ? 'Aktiv' : 'Deaktiv'}
          </Badge>
        ),
    },
  ];

  if (isSuperAdmin) {
    columns.splice(5, 0, {
      header: 'Balans',
      accessor: (row) => (
        <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
          {row.balance !== null && row.balance !== undefined ? `${row.balance.toFixed(2)} AZN` : '—'}
        </span>
      ),
    });
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">
          Sürücülər
        </h2>
        <p className="text-sm text-slate-400 mt-1">
          UYOL sisteminin real sürücü məlumatları və silinmiş sürücülərin arxivi.
        </p>
      </div>

      <Card>
        {/* Unified Search and Filter Bar */}
        <div className="flex flex-col sm:flex-row items-center gap-4 mb-5">
          {/* Search Input */}
          <div className="relative w-full sm:max-w-xs">
            <Search className="absolute left-3 top-2.5 h-4.5 w-4.5 text-slate-400" />
            <input
              type="text"
              placeholder="Ad, vəsiqə və ya telefon..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              className="w-full pl-10 pr-4 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg text-sm placeholder-slate-400 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition-all"
            />
          </div>

          {/* Status Filter */}
          <div className="w-full sm:w-52">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(0);
              }}
              className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:ring-brand-500/20 focus:border-brand-500 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 transition-all duration-200"
            >
              <option value="">Aktiv və Deaktiv</option>
              <option value="true">Yalnız Aktiv</option>
              <option value="false">Yalnız Deaktiv</option>
              <option value="DELETED">Silinmiş Sürücülər (Arxiv)</option>
            </select>
          </div>
        </div>

        <DataTable
          columns={columns}
          data={data?.content || []}
          isLoading={isLoading}
          error={error ? (error as any).message || 'Sürücülər tapılmadı (API xətası)' : null}
          page={page}
          totalPages={data?.totalPages || 1}
          onPageChange={setPage}
          onRowClick={(row) => setSelectedDriver(row)}
        />
      </Card>

      {/* Driver details view modal */}
      {selectedDriver && (
        <DriverDetailsModal
          isOpen={!!selectedDriver}
          driverId={selectedDriver.uid}
          initialBalance={selectedDriver.balance}
          deletedMeta={
            selectedDriver.deleted
              ? {
                  deleted: true,
                  deletedAt: selectedDriver.deletedAt,
                  deletedReason: selectedDriver.deletedReason,
                }
              : undefined
          }
          onClose={() => setSelectedDriver(null)}
        />
      )}
    </div>
  );
};
export default Drivers;
