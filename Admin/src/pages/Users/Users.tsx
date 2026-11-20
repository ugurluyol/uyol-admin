import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { usersApi } from '../../api/users.api';
import { UserListItem } from '../../types/user';
import { DataTable, Column } from '../../components/table/DataTable';
import Badge from '../../components/ui/Badge';
import Card from '../../components/ui/Card';
import { UserDetailsModal } from './UserDetailsModal';
import DeletedUsers from './DeletedUsers';
import { useDebounce } from '../../hooks/useDebounce';
import { Search } from 'lucide-react';
import { WhatsAppIcon } from '../../components/icons/WhatsAppIcon';
import { getWhatsAppUrl } from '../../utils/whatsapp';

export const Users: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'active' | 'deleted'>('active');
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 500);
  const [role, setRole] = useState<string>('');
  const [active, setActive] = useState<string>('');
  const [selectedUser, setSelectedUser] = useState<UserListItem | null>(null);

  // TanStack Query for users list
  const { data, isLoading, error } = useQuery({
    queryKey: ['users', page, debouncedSearch, role, active],
    queryFn: () => {
      const activeParam = active === 'true' ? true : active === 'false' ? false : undefined;
      const roleParam = role || undefined;
      return usersApi.getUsers({
        page,
        size: 10,
        search: debouncedSearch,
        role: roleParam,
        active: activeParam,
      });
    },
    placeholderData: (prev) => prev,
    retry: 1, // Minimize retries on undocumented endpoints
  });

  const columns: Column<UserListItem>[] = [
    {
      header: 'UID',
      accessor: 'uid',
      className: 'font-mono text-xs max-w-[150px] truncate',
    },
    {
      header: 'Ad Soyad',
      accessor: (row) => row.fullName || `${row.firstName || ''} ${row.lastName || ''}`.trim() || 'Daxil edilməyib',
    },
    {
      header: 'E-poçt',
      accessor: (row) => row.email || 'Daxil edilməyib',
    },
    {
      header: 'Telefon',
      accessor: (row) => row.phoneNumber ? (
        <div className="flex items-center space-x-1.5 font-mono text-xs">
          <span>{row.phoneNumber}</span>
          <a
            href={getWhatsAppUrl(row.phoneNumber, "Salam, U-Yol platformasından yazırıq.")}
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
      header: 'Rollar',
      accessor: (row) => (
        <div className="flex flex-wrap gap-1">
          {row.roles?.map((r, i) => (
            <Badge key={i} variant={r === 'ADMIN' ? 'danger' : r === 'DRIVER' ? 'success' : 'info'}>
              {r}
            </Badge>
          )) || <Badge variant="slate">USER</Badge>}
        </div>
      ),
    },
    {
      header: 'Status',
      accessor: (row) => (
        <Badge variant={row.active ? 'success' : 'danger'}>
          {row.active ? 'Aktiv' : 'Deaktiv'}
        </Badge>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">
            İstifadəçilər
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            UYOL sisteminin real istifadəçi məlumatları. Uydurma/mock məlumat istifadəsi qadağandır.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('active')}
          className={`px-4 py-2 text-sm font-semibold rounded-lg transition-all ${
            activeTab === 'active'
              ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          Aktiv İstifadəçilər
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('deleted')}
          className={`px-4 py-2 text-sm font-semibold rounded-lg transition-all ${
            activeTab === 'deleted'
              ? 'bg-rose-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30'
          }`}
        >
          Silinən Profillər
        </button>
      </div>

      {activeTab === 'deleted' ? (
        <DeletedUsers />
      ) : (
        <>
          <Card>
            {/* Unified Search and Filter Bar */}
            <div className="flex flex-col sm:flex-row items-center gap-4 mb-5">
              {/* Search Input */}
              <div className="relative w-full sm:max-w-xs">
                <Search className="absolute left-3 top-2.5 h-4.5 w-4.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Ad, e-poçt və ya telefon..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(0);
                  }}
                  className="w-full pl-10 pr-4 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg text-sm placeholder-slate-400 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition-all"
                />
              </div>

              {/* Role Filter */}
              <div className="w-full sm:w-44">
                <select
                  value={role}
                  onChange={(e) => {
                    setRole(e.target.value);
                    setPage(0);
                  }}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:ring-brand-500/20 focus:border-brand-500 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 transition-all duration-200"
                >
                  <option value="">Bütün Rollar</option>
                  <option value="USER">USER</option>
                  <option value="DRIVER">DRIVER</option>
                  <option value="ADMIN">ADMIN</option>
                  <option value="OWNER">OWNER</option>
                  <option value="MEMBER">MEMBER</option>
                  <option value="INDIVIDUAL">INDIVIDUAL</option>
                  <option value="LEGAL_ENTITY">LEGAL_ENTITY</option>
                </select>
              </div>

              {/* Status Filter */}
              <div className="w-full sm:w-44">
                <select
                  value={active}
                  onChange={(e) => {
                    setActive(e.target.value);
                    setPage(0);
                  }}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:ring-brand-500/20 focus:border-brand-500 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 transition-all duration-200"
                >
                  <option value="">Bütün Statuslar</option>
                  <option value="true">Aktiv</option>
                  <option value="false">Deaktiv</option>
                </select>
              </div>
            </div>

            <DataTable
              columns={columns}
              data={data?.content || []}
              isLoading={isLoading}
              error={error ? (error as any).message || 'İstifadəçilər tapılmadı (API xətası)' : null}
              page={page}
              totalPages={data?.totalPages || 1}
              onPageChange={setPage}
              onRowClick={(row) => setSelectedUser(row)}
            />
          </Card>

          {/* User details viewer modal */}
          {selectedUser && (
            <UserDetailsModal
              isOpen={!!selectedUser}
              userId={selectedUser.uid}
              onClose={() => setSelectedUser(null)}
            />
          )}
        </>
      )}
    </div>
  );
};
export default Users;
