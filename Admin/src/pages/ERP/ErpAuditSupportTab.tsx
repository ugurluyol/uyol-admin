import React, { useMemo, useState } from 'react';
import {
  Activity,
  Bell,
  Check,
  Copy,
  Download,
  KeyRound,
  Search,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { erpApi, extractErpError } from '../../api/erp.api';
import type {
  ErpAuditLog,
  ErpNotification,
  ErpPasswordResetRequest,
} from '../../types/erp';

interface ErpAuditSupportTabProps {
  auditLogs: ErpAuditLog[];
  resetRequests: ErpPasswordResetRequest[];
  notifications: ErpNotification[];
  onRefresh: () => Promise<void>;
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
  auditLogs,
  resetRequests,
  notifications,
  onRefresh,
}) => {
  const { toast } = useToast();
  const showToast = (msg: string, type: 'success' | 'error' | 'info' = 'info') => toast(type, msg);

  const [logSearch, setLogSearch] = useState('');
  const [serviceFilter, setServiceFilter] = useState('all');
  const [processingReqId, setProcessingReqId] = useState<string | null>(null);
  const [approvedLink, setApprovedLink] = useState<{ email: string; url: string } | null>(null);

  // Broadcast ERP notification
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMsg, setBroadcastMsg] = useState('');
  const [sendingBroadcast, setSendingBroadcast] = useState(false);

  const uniqueServices = useMemo(() => {
    const s = new Set<string>();
    auditLogs.forEach((l) => {
      if (l.source_service) s.add(l.source_service);
    });
    return Array.from(s).sort();
  }, [auditLogs]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return auditLogs.filter((l) => {
      if (serviceFilter !== 'all' && l.source_service !== serviceFilter) return false;
      if (!q) return true;
      return (
        l.summary.toLowerCase().includes(q) ||
        l.actor_name.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        (l.entity_ref || '').toLowerCase().includes(q)
      );
    });
  }, [auditLogs, logSearch, serviceFilter]);

  const handleApproveReset = async (req: ErpPasswordResetRequest) => {
    setProcessingReqId(req.id);
    try {
      const res = await erpApi.approvePasswordReset(req.id, {
        decision_note: 'UYOL Admin Paneldən təsdiqləndi',
      });
      if (res.reset_url) {
        setApprovedLink({ email: res.email_sent_to, url: res.reset_url });
      }
      showToast(`Şifrə yeniləmə təsdiqləndi (${res.email_sent_to})`, 'success');
      await onRefresh();
    } catch (err) {
      showToast(extractErpError(err), 'error');
    } finally {
      setProcessingReqId(null);
    }
  };

  const handleRejectReset = async (req: ErpPasswordResetRequest) => {
    setProcessingReqId(req.id);
    try {
      await erpApi.rejectPasswordReset(req.id, 'Super Admin tərəfindən rədd edildi');
      showToast('Şifrə yeniləmə sorğusu rədd edildi', 'success');
      await onRefresh();
    } catch (err) {
      showToast(extractErpError(err), 'error');
    } finally {
      setProcessingReqId(null);
    }
  };

  const handleExportLogs = async (format: 'csv' | 'xlsx') => {
    try {
      const blob = await erpApi.exportAuditLogsBlob(format);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `uyol_erp_audit_logs.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Audit logları ${format.toUpperCase()} olaraq yükləndi`, 'success');
    } catch (err) {
      showToast(extractErpError(err), 'error');
    }
  };

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastTitle.trim() || !broadcastMsg.trim()) {
      showToast('Başlıq və mesaj mətnini daxil edin', 'error');
      return;
    }
    setSendingBroadcast(true);
    try {
      const res = await erpApi.broadcastNotification({
        title: broadcastTitle.trim(),
        message: broadcastMsg.trim(),
        severity: 'info',
      });
      setBroadcastTitle('');
      setBroadcastMsg('');
      showToast(`Elan ${res.sent_count} ERP istifadəçisinə göndərildi`, 'success');
      await onRefresh();
    } catch (err) {
      showToast(extractErpError(err), 'error');
    } finally {
      setSendingBroadcast(false);
    }
  };

  const pendingResets = resetRequests.filter((r) => r.status === 'pending');

  return (
    <div className="space-y-6">
      {/* Password Reset Approval Queue */}
      <Card className="p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
              <KeyRound className="h-4 w-4" />
              Şifrə Yeniləmə Təsdiq Növbəsi
            </h3>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
              ERP istifadəçilərinin şifrə yeniləmə tələbləri təsdiqləndikdən sonra şəxsi e-poçtlarına link göndərilir
            </p>
          </div>
          <Badge variant={pendingResets.length > 0 ? 'warning' : 'success'}>
            {pendingResets.length} gözləyir
          </Badge>
        </div>

        {approvedLink && (
          <div className="p-3.5 rounded-[10px] bg-[#1E1E1E] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#DDF32C]">
                Təsdiqlənmiş şifrə yeniləmə linki ({approvedLink.email}):
              </p>
              <p className="text-xs text-[#E6E6E6] font-mono truncate mt-0.5">{approvedLink.url}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  navigator.clipboard.writeText(approvedLink.url);
                  showToast('Link kopyalandı', 'success');
                }}
              >
                <Copy className="h-3.5 w-3.5 mr-1" />
                Kopyala
              </Button>
              <button
                type="button"
                onClick={() => setApprovedLink(null)}
                className="p-1 text-[#CCCCCC] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        <div className="space-y-2.5">
          {resetRequests.map((req) => (
            <div
              key={req.id}
              className="p-4 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#F2F2F7]/50 dark:bg-[#1E1E1E]/50 flex flex-col md:flex-row md:items-center justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-[#333333] dark:text-[#F2F2F2]">
                    {req.requester_name}
                  </span>
                  <span className="text-xs text-[#666666] dark:text-[#B5B5B5]">
                    ({req.requester_email})
                  </span>
                  <Badge
                    variant={
                      req.status === 'pending'
                        ? 'warning'
                        : req.status === 'approved'
                          ? 'success'
                          : 'danger'
                    }
                  >
                    {req.status === 'pending'
                      ? 'Təsdiq gözləyir'
                      : req.status === 'approved'
                        ? 'Təsdiqləndi'
                        : 'Rədd edildi'}
                  </Badge>
                </div>
                <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
                  Hədəf şəxsi e-poçt: <span className="font-mono">{req.target_personal_email}</span> ·{' '}
                  {formatDate(req.created_at)}
                </p>
                {req.reason && (
                  <p className="text-xs text-[#3A3A3A] dark:text-[#CCCCCC]">Səbəb: {req.reason}</p>
                )}
              </div>

              {req.status === 'pending' && (
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="primary"
                    isLoading={processingReqId === req.id}
                    onClick={() => handleApproveReset(req)}
                  >
                    <Check className="h-3.5 w-3.5 mr-1" />
                    İcazə ver
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={processingReqId === req.id}
                    onClick={() => handleRejectReset(req)}
                  >
                    <X className="h-3.5 w-3.5 mr-1" />
                    Rədd et
                  </Button>
                </div>
              )}
            </div>
          ))}
          {resetRequests.length === 0 && (
            <p className="text-sm text-[#737373] text-center py-6">
              Şifrə yeniləmə sorğusu yoxdur.
            </p>
          )}
        </div>
      </Card>

      {/* Broadcast ERP Notification */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-6 space-y-4">
          <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
            <Send className="h-4 w-4" />
            ERP İstifadəçilərinə Elan Göndər
          </h3>
          <form onSubmit={handleBroadcast} className="space-y-3">
            <Input
              label="Elan başlığı *"
              placeholder="məs: Planlı texniki yenilənmə"
              value={broadcastTitle}
              onChange={(e) => setBroadcastTitle(e.target.value)}
              required
            />
            <div>
              <label className="block text-xs font-medium text-[#3A3A3A] dark:text-[#CCCCCC] mb-1.5">
                Mesaj mətni *
              </label>
              <textarea
                rows={3}
                value={broadcastMsg}
                onChange={(e) => setBroadcastMsg(e.target.value)}
                placeholder="Bütün aktiv ERP hesablarına bildiriş olaraq göndəriləcək..."
                className="w-full p-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm text-[#333333] dark:text-[#F2F2F2] focus:outline-none focus:ring-2 focus:ring-[#DDF32C]"
                required
              />
            </div>
            <div className="flex justify-end">
              <Button type="submit" variant="primary" size="sm" isLoading={sendingBroadcast}>
                <Send className="h-3.5 w-3.5 mr-1.5" />
                Hamıya Göndər
              </Button>
            </div>
          </form>
        </Card>

        <Card className="p-6 space-y-3">
          <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
            <Bell className="h-4 w-4" />
            Son ERP Bildirişləri ({notifications.length})
          </h3>
          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {notifications.map((n) => (
              <div
                key={n.id}
                className="p-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#333333] dark:text-[#F2F2F2]">{n.title}</span>
                  <span className="text-[10px] text-[#737373]">{formatDate(n.created_at)}</span>
                </div>
                <p className="text-[#666666] dark:text-[#B5B5B5] leading-relaxed">{n.message}</p>
              </div>
            ))}
            {notifications.length === 0 && (
              <p className="text-sm text-[#737373] text-center py-8">Bildiriş yoxdur.</p>
            )}
          </div>
        </Card>
      </div>

      {/* Immutable Audit Logs Table */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
              <Activity className="h-4 w-4" />
              Silinməz Mərkəzi Audit Logları ({filteredLogs.length})
            </h3>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5 flex items-center gap-1">
              <ShieldAlert className="h-3.5 w-3.5" />
              Bütün ERP mikroservislərindəki əməliyyatlar silinməz jurnalda qeydə alınır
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
              {filteredLogs.slice(0, 120).map((log) => (
                <tr key={log.id} className="hover:bg-[#F2F2F7]/50 dark:hover:bg-[#1E1E1E]/40">
                  <td className="py-2.5 pr-3 whitespace-nowrap text-[#666666] dark:text-[#B5B5B5]">
                    {formatDate(log.created_at)}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-[#333333] dark:text-[#F2F2F2]">
                    {log.source_service}
                  </td>
                  <td className="py-2.5 pr-3">
                    <span className="font-medium text-[#333333] dark:text-[#F2F2F2]">
                      {log.actor_name}
                    </span>
                    <span className="text-[#737373] ml-1">({log.actor_role})</span>
                  </td>
                  <td className="py-2.5 pr-3">
                    <Badge variant="slate">{log.action}</Badge>
                  </td>
                  <td className="py-2.5 pr-3 text-[#3A3A3A] dark:text-[#CCCCCC] max-w-md">
                    {log.summary}
                  </td>
                  <td className="py-2.5 font-mono text-[#737373]">{log.ip_address || '—'}</td>
                </tr>
              ))}
              {filteredLogs.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-sm text-[#737373]">
                    Audit log qeydi tapılmadı.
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
