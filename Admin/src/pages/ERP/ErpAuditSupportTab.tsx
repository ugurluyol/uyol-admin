import React, { useMemo, useState } from 'react';
import { Activity, Download, Search, Shield, ShieldAlert } from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { erpApi, extractErpError } from '../../api/erp.api';
import type { ErpAuditLog } from '../../types/erp';
import type { CentralAuditLog } from '../../types/accounts';
import type { RoadAuditEntry } from '../../utils/roadBillingStore';

interface ErpAuditSupportTabProps {
  erpLogs: ErpAuditLog[];
  accountsErpLogs: CentralAuditLog[];
  roadAuditLogs: RoadAuditEntry[];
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

export const ErpAuditSupportTab: React.FC<ErpAuditSupportTabProps> = ({
  erpLogs,
  accountsErpLogs,
  roadAuditLogs,
}) => {
  const { toast } = useToast();
  const [logSearch, setLogSearch] = useState('');
  const [serviceFilter, setServiceFilter] = useState('all');

  const uniqueServices = useMemo(() => {
    const s = new Set<string>();
    erpLogs.forEach((l) => {
      if (l.source_service) s.add(l.source_service);
    });
    return Array.from(s).sort();
  }, [erpLogs]);

  const filteredErpLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return erpLogs.filter((l) => {
      if (serviceFilter !== 'all' && l.source_service !== serviceFilter) return false;
      if (!q) return true;
      return (
        l.summary.toLowerCase().includes(q) ||
        l.actor_name.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        (l.entity_ref || '').toLowerCase().includes(q)
      );
    });
  }, [erpLogs, logSearch, serviceFilter]);

  const handleExportLogs = async (format: 'csv' | 'xlsx') => {
    try {
      const blob = await erpApi.exportAuditLogsBlob(format);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `uyol_erp_audit_logs.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      toast('success', `Audit logları ${format.toUpperCase()} olaraq yükləndi`);
    } catch (err) {
      toast('error', extractErpError(err));
    }
  };

  return (
    <div className="space-y-6">
      {/* Road Platform SaaS Billing & Onboarding Audit */}
      <Card className="p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold flex items-center gap-2">
            <Activity className="h-4 w-4" />
            Platforma Billing & Onboarding Auditi ({roadAuditLogs.length})
          </h3>
          <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
            Müraciət, müqavilə, şirkət avans balansı, ödəniş, akt, sürücü sənəd yoxlaması və ayar əməliyyatları (silinmir)
          </p>
        </div>
        <div className="overflow-x-auto max-h-64 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E6E6E6] dark:border-[#333333] uppercase text-[#737373]">
                <th className="py-2 pr-3">Vaxt</th>
                <th className="py-2 pr-3">Kim</th>
                <th className="py-2">Nə edib</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
              {roadAuditLogs.map((a, idx) => (
                <tr key={idx}>
                  <td className="py-2 pr-3 whitespace-nowrap font-mono text-[#737373]">{a.ts}</td>
                  <td className="py-2 pr-3 font-medium">{a.who}</td>
                  <td className="py-2 text-[#3A3A3A] dark:text-[#CCCCCC]">{a.txt}</td>
                </tr>
              ))}
              {roadAuditLogs.length === 0 && (
                <tr>
                  <td colSpan={3} className="py-6 text-center text-[#737373]">
                    Qeyd yoxdur.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Central accounts.uyol.app ERP Account Audit Logs */}
      <Card className="p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold flex items-center gap-2">
            <Shield className="h-4 w-4" />
            ERP Hesab Əməliyyatları — accounts.uyol.app ({accountsErpLogs.length})
          </h3>
          <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
            ERP sisteminə aid giriş, biznes admin yaradılması, rol dəyişikliyi və şifrə sıfırlama qeydləri
          </p>
        </div>

        <div className="overflow-x-auto max-h-72 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E6E6E6] dark:border-[#333333] uppercase text-[#737373]">
                <th className="py-2 pr-3">Tarix</th>
                <th className="py-2 pr-3">Əməliyyat</th>
                <th className="py-2 pr-3">İcraçı</th>
                <th className="py-2 pr-3">Təsvir</th>
                <th className="py-2">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
              {accountsErpLogs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2 pr-3 whitespace-nowrap text-[#737373]">{formatDate(l.createdAt)}</td>
                  <td className="py-2 pr-3">
                    <Badge variant="info">{l.action}</Badge>
                  </td>
                  <td className="py-2 pr-3 font-mono">{l.actorUid.slice(0, 12)}</td>
                  <td className="py-2 pr-3 text-[#3A3A3A] dark:text-[#CCCCCC]">{l.details || '—'}</td>
                  <td className="py-2 font-mono text-[#737373]">{l.ipAddress || '—'}</td>
                </tr>
              ))}
              {accountsErpLogs.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-[#737373]">
                    ERP hesab audit qeydi yoxdur.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Immutable ERP Microservices Audit Logs */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold flex items-center gap-2">
              <Activity className="h-4 w-4" />
              Silinməz ERP Mikroservis Audit Logları ({filteredErpLogs.length})
            </h3>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5 flex items-center gap-1">
              <ShieldAlert className="h-3.5 w-3.5" />
              Bütün ERP mikroservislərindəki (00-admin .. 09-road) silinməz əməliyyatlar
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Log axtar..."
                className="h-9 pl-8 pr-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs"
              />
            </div>
            <select
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
              className="h-9 px-2.5 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs"
            >
              <option value="all">Bütün servislər</option>
              {uniqueServices.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <Button size="sm" variant="secondary" onClick={() => handleExportLogs('csv')}>
              <Download className="h-3.5 w-3.5 mr-1" />
              CSV
            </Button>
            <Button size="sm" variant="secondary" onClick={() => handleExportLogs('xlsx')}>
              <Download className="h-3.5 w-3.5 mr-1" />
              Excel
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E6E6E6] dark:border-[#333333] uppercase text-[#737373]">
                <th className="py-2 pr-3">Tarix</th>
                <th className="py-2 pr-3">Servis</th>
                <th className="py-2 pr-3">İstifadəçi</th>
                <th className="py-2 pr-3">Əməliyyat</th>
                <th className="py-2 pr-3">Təsvir</th>
                <th className="py-2">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
              {filteredErpLogs.slice(0, 120).map((log) => (
                <tr key={log.id}>
                  <td className="py-2.5 pr-3 whitespace-nowrap text-[#737373]">{formatDate(log.created_at)}</td>
                  <td className="py-2.5 pr-3 font-mono">{log.source_service}</td>
                  <td className="py-2.5 pr-3">
                    <span className="font-medium">{log.actor_name}</span>{' '}
                    <span className="text-[#737373]">({log.actor_role})</span>
                  </td>
                  <td className="py-2.5 pr-3">
                    <Badge variant="slate">{log.action}</Badge>
                  </td>
                  <td className="py-2.5 pr-3 max-w-md">{log.summary}</td>
                  <td className="py-2.5 font-mono text-[#737373]">{log.ip_address || '—'}</td>
                </tr>
              ))}
              {filteredErpLogs.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-sm text-[#737373]">
                    ERP mikroservis audit logu tapılmadı.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};

export default ErpAuditSupportTab;
