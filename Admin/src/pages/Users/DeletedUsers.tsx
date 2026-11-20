import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { usersApi } from '../../api/users.api';
import { driversApi } from '../../api/drivers.api';
import { AdminDeletedUserItemDto } from '../../types/user';
import { DataTable, Column } from '../../components/table/DataTable';
import Badge from '../../components/ui/Badge';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import { useDebounce } from '../../hooks/useDebounce';
import { Search, UserX, Car, Users, Eye } from 'lucide-react';
import { WhatsAppIcon } from '../../components/icons/WhatsAppIcon';
import { getWhatsAppUrl } from '../../utils/whatsapp';
import { DeletedUserDetailsModal } from './DeletedUserDetailsModal';
import { DriverDetailsModal } from '../Drivers/DriverDetailsModal';

export const DeletedUsers: React.FC = () => {
  const [targetType, setTargetType] = useState<'USERS' | 'DRIVERS'>('USERS');
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [selectedUser, setSelectedUser] = useState<AdminDeletedUserItemDto | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const debouncedSearch = useDebounce(search, 500);

  const { data, isLoading, error } = useQuery({
    queryKey: ['deletedAccounts', targetType, page, debouncedSearch],
    queryFn: () => {
      const params = {
        page,
        size: 10,
        search: debouncedSearch || undefined,
      };
      return targetType === 'DRIVERS'
        ? driversApi.getDeletedDrivers(params)
        : usersApi.getDeletedUsers(params);
    },
    placeholderData: (prev) => prev,
    retry: 1,
  });

  const formatDate = (isoString?: string) => {
    if (!isoString) return '-';
    try {
      const d = new Date(isoString);
      if (isNaN(d.getTime())) return isoString;
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      const hours = String(d.getHours()).padStart(2, '0');
      const minutes = String(d.getMinutes()).padStart(2, '0');
      return `${day}.${month}.${year}, ${hours}:${minutes}`;
    } catch {
      return isoString;
    }
  };

  const columns: Column<AdminDeletedUserItemDto>[] = [
    {
      header: 'UID',
      accessor: 'uid',
      className: 'font-mono text-xs max-w-[130px] truncate',
    },
    {
      header: 'Ad Soyad',
      accessor: (row) => (
        <div className="font-medium text-slate-900 dark:text-slate-100">
          {row.fullName || `${row.firstName || ''} ${row.lastName || ''}`.trim() || 'Daxil edilməyib'}
        </div>
      ),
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
      header: 'E-poçt',
      accessor: (row) => row.email || 'Daxil edilməyib',
    },
    {
      header: 'Rol',
      accessor: (row) => (
        <Badge variant={row.role === 'ADMIN' ? 'danger' : row.role === 'DRIVER' ? 'success' : 'info'}>
          {row.role || 'USER'}
        </Badge>
      ),
    },
    {
      header: 'Qeydiyyat Tarixi',
      accessor: (row) => (
        <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
          {formatDate(row.registeredAt)}
        </span>
      ),
    },
    {
      header: 'Silinmə Tarixi',
      accessor: (row) => (
        <span className="text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
          {formatDate(row.deletedAt)}
        </span>
      ),
    },
    {
      header: 'Silinmə Səbəbi',
      accessor: (row) => (
        <div className="max-w-[240px] truncate text-xs text-rose-600 dark:text-rose-400 font-medium" title={row.deletedReason}>
          {row.deletedReason || 'Qeyd edilməyib'}
        </div>
      ),
    },
    {
      header: 'Silən Tərəf',
      accessor: (row) => (
        <Badge variant={row.deletedBy === 'ADMIN' ? 'warning' : 'slate'}>
          {row.deletedBy || 'USER'}
        </Badge>
      ),
    },
    {
      header: 'Əməliyyat',
      accessor: (row) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setSelectedUser(row);
            setIsDetailsOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors"
        >
          <Eye className="h-3.5 w-3.5 text-slate-500" />
          <span>Gedişlər & Detallar</span>
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">
              Silinən Profillər
            </h2>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
              {data?.totalElements ?? 0} silinmiş
            </span>
          </div>
          <p className="text-sm text-slate-400 mt-1">
            İstifadəçilərin və ya inzibatçıların sildiyi hesabların arxivi, silinmə səbəbləri və tarixləri.
          </p>
        </div>
      </div>

      <Card>
        {/* Category Switcher & Search */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-5 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setTargetType('USERS');
                setPage(0);
              }}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                targetType === 'USERS'
                  ? 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>Silinən İstifadəçilər</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTargetType('DRIVERS');
                setPage(0);
              }}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                targetType === 'DRIVERS'
                  ? 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Car className="h-3.5 w-3.5" />
              <span>Silinən Sürücülər</span>
            </button>
          </div>

          <div className="relative w-full sm:max-w-md">
            <Search className="absolute left-3 top-2.5 h-4.5 w-4.5 text-slate-400" />
            <input
              type="text"
              placeholder={`${targetType === 'DRIVERS' ? 'Sürücü' : 'İstifadəçi'} adı, telefon və ya silinmə səbəbi ilə axtar...`}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              className="w-full pl-10 pr-4 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg text-sm placeholder-slate-400 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all"
            />
          </div>
        </div>

        <DataTable
          columns={columns}
          data={data?.content || []}
          isLoading={isLoading}
          error={error ? (error as any).message || 'Silinən profillər yüklənmədi' : null}
          page={page}
          totalPages={data?.totalPages || 1}
          onPageChange={setPage}
          onRowClick={(row) => {
            setSelectedUser(row);
            setIsDetailsOpen(true);
          }}
        />
      </Card>

      {targetType === 'DRIVERS' && selectedUser ? (
        <DriverDetailsModal
          isOpen={isDetailsOpen}
          driverId={selectedUser.uid}
          initialTab="trips"
          deletedMeta={{
            deleted: true,
            deletedAt: selectedUser.deletedAt,
            deletedReason: selectedUser.deletedReason,
            deletedBy: selectedUser.deletedBy,
            fullName:
              selectedUser.fullName ||
              `${selectedUser.firstName || ''} ${selectedUser.lastName || ''}`.trim() ||
              undefined,
            email: selectedUser.email,
            phoneNumber: selectedUser.phoneNumber,
          }}
          onClose={() => {
            setIsDetailsOpen(false);
            setSelectedUser(null);
          }}
        />
      ) : (
        <DeletedUserDetailsModal
          isOpen={isDetailsOpen}
          onClose={() => {
            setIsDetailsOpen(false);
            setSelectedUser(null);
          }}
          user={selectedUser}
          targetType={targetType}
        />
      )}
    </div>
  );
};

export default DeletedUsers;

