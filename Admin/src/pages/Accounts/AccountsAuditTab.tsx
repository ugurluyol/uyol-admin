import React, { useMemo, useState } from 'react';
import { Activity, Search } from 'lucide-react';
import Card from '../../components/ui/Card';
import Badge from '../../components/ui/Badge';
import { CENTRAL_SYSTEM_CODES, type CentralAuditLog } from '../../types/accounts';

interface AccountsAuditTabProps {
  logs: CentralAuditLog[];
}

const formatDate = (iso?: string | null) => {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('az-AZ', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Baku',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
};

export const AccountsAuditTab: React.FC<AccountsAuditTabProps> = ({ logs }) => {
  const [search, setSearch] = useState('');
  const [sysFilter, setSysFilter] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const fromMs = fromDate ? new Date(fromDate).getTime() : null;
    const toMs = toDate ? new Date(`${toDate}T23:59:59`).getTime() : null;
    return logs.filter((l) => {
      if (sysFilter !== 'ALL' && l.systemCode !== sysFilter) return false;
      if (fromMs && l.createdAt && new Date(l.createdAt).getTime() < fromMs) return false;
      if (toMs && l.createdAt && new Date(l.createdAt).getTime() > toMs) return false;
      if (!q) return true;
      return (
        l.action.toLowerCase().includes(q) ||
        l.actorUid.toLowerCase().includes(q) ||
        l.targetUid.toLowerCase().includes(q) ||
        (l.details || '').toLowerCase().includes(q) ||
        (l.ipAddress || '').toLowerCase().includes(q)
      );
    });
  }, [logs, search, sysFilter, fromDate, toDate]);

  return (
    <Card className="p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
            <Activity className="h-4 w-4" />
            Mərkəzi Hesab Audit Logları ({filtered.length})
          </h3>
          <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
            Giriş, şifrə, MFA, rol, sessiya və inteqrasiya əməliyyatlarının mərkəzi jurnalı
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Əməliyyat, UID və ya təsvir axtar..."
              className="h-9 pl-8 pr-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs"
            />
          </div>
          <select
            value={sysFilter}
            onChange={(e) => setSysFilter(e.target.value)}
            className="h-9 px-2.5 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs"
          >
            <option value="ALL">Bütün sistemlər</option>
            {CENTRAL_SYSTEM_CODES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            title="Başlanğıc tarix"
            className="h-9 px-2.5 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            title="Son tarix"
            className="h-9 px-2.5 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs"
          />
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#E6E6E6] dark:border-[#333333] uppercase text-[#737373]">
              <th className="py-2 pr-3">Tarix</th>
              <th className="py-2 pr-3">Sistem</th>
              <th className="py-2 pr-3">Əməliyyat</th>
              <th className="py-2 pr-3">İcraçı</th>
              <th className="py-2 pr-3">Hədəf</th>
              <th className="py-2 pr-3">Təsvir</th>
              <th className="py-2">IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
            {filtered.map((l) => (
              <tr key={l.id} className="hover:bg-[#F2F2F7]/50 dark:hover:bg-[#1E1E1E]/40">
                <td className="py-2.5 pr-3 whitespace-nowrap text-[#666666] dark:text-[#B5B5B5]">
                  {formatDate(l.createdAt)}
                </td>
                <td className="py-2.5 pr-3">
                  <Badge variant="slate">{l.systemCode}</Badge>
                </td>
                <td className="py-2.5 pr-3">
                  <Badge
                    variant={
                      l.action.includes('LOCKED') || l.action.includes('DELETE') || l.action.includes('REUSE')
                        ? 'danger'
                        : l.action.includes('LOGIN') || l.action.includes('CREATE')
                          ? 'success'
                          : 'info'
                    }
                  >
                    {l.action}
                  </Badge>
                </td>
                <td className="py-2.5 pr-3 font-mono text-[#333333] dark:text-[#F2F2F2]">
                  {l.actorUid.slice(0, 12)}
                  <span className="text-[#8C8C8C] ml-1">({l.actorType})</span>
                </td>
                <td className="py-2.5 pr-3 font-mono text-[#666666] dark:text-[#B5B5B5]">
                  {l.targetUid ? l.targetUid.slice(0, 18) : '—'}
                </td>
                <td className="py-2.5 pr-3 text-[#3A3A3A] dark:text-[#CCCCCC] max-w-sm">
                  {l.details || '—'}
                </td>
                <td className="py-2.5 font-mono text-[#737373]">{l.ipAddress || '—'}</td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-sm text-[#737373]">
                  Audit qeydi tapılmadı.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
};

export default AccountsAuditTab;
