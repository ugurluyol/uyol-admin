import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Mail,
  RefreshCw,
  Send,
  Server,
  XCircle,
} from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { erpApi, extractErpError } from '../../api/erp.api';
import type { ErpEmailProvisionLog, ErpMailbox, ErpOutboxItem } from '../../types/erp';

interface ErpEmailTabProps {
  mailboxes: ErpMailbox[];
  provisionerType: string;
  provisionLogs: ErpEmailProvisionLog[];
  outbox: ErpOutboxItem[];
  smtpConfigured: boolean;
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

export const ErpEmailTab: React.FC<ErpEmailTabProps> = ({
  mailboxes,
  provisionerType,
  provisionLogs,
  outbox,
  smtpConfigured,
  onRefresh,
}) => {
  const { toast } = useToast();
  const showToast = (msg: string, type: 'success' | 'error' | 'info' = 'info') => toast(type, msg);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleRetryProvision = async (mb: ErpMailbox) => {
    setRetryingId(mb.id);
    try {
      const res = await erpApi.retryProvisionMailbox(mb.id);
      showToast(res.result?.message || 'Poçt qutusu sinxronlaşdırıldı', 'success');
      await onRefresh();
    } catch (err) {
      showToast(extractErpError(err), 'error');
    } finally {
      setRetryingId(null);
    }
  };

  const copyLink = async (url: string, id: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      showToast('Link kopyalandı', 'success');
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      showToast('Kopyalamaq mümkün olmadı', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Mailboxes Table (08-email -> mail.uyol.app) */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
              <Mail className="h-4 w-4" />
              ERP Korporativ Poçt Qutuları ({mailboxes.length})
            </h3>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
              ERP hesabları ilə avtomatik bağlanan mail.uyol.app qutuları (Provisioner: {provisionerType || 'default'})
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={smtpConfigured ? 'success' : 'warning'}>
              SMTP: {smtpConfigured ? 'Aktiv' : 'Konfiqurasiya olunmayıb'}
            </Badge>
            <Button size="sm" variant="secondary" onClick={onRefresh}>
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
              Yenilə
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E6E6] dark:border-[#333333] text-xs uppercase text-[#737373]">
                <th className="py-2.5 pr-4">E-poçt & İstifadəçi</th>
                <th className="py-2.5 pr-4">Şirkət / Domen</th>
                <th className="py-2.5 pr-4">IMAP / SMTP</th>
                <th className="py-2.5 pr-4">Sinxron Statusu</th>
                <th className="py-2.5 text-right">Əməliyyat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
              {mailboxes.map((mb) => (
                <tr key={mb.id} className="hover:bg-[#F2F2F7]/50 dark:hover:bg-[#1E1E1E]/40">
                  <td className="py-3 pr-4">
                    <p className="font-semibold text-[#333333] dark:text-[#F2F2F2]">
                      {mb.email_address}
                    </p>
                    <p className="text-xs text-[#737373]">{mb.display_name}</p>
                  </td>
                  <td className="py-3 pr-4">
                    <p className="text-xs font-medium text-[#333333] dark:text-[#F2F2F2]">
                      {mb.company_name || '—'}
                    </p>
                    <p className="text-xs text-[#737373]">@{mb.domain}</p>
                  </td>
                  <td className="py-3 pr-4 text-xs font-mono text-[#666666] dark:text-[#B5B5B5]">
                    {mb.imap_host}:{mb.imap_port} / {mb.smtp_port}
                  </td>
                  <td className="py-3 pr-4">
                    <Badge
                      variant={
                        mb.provision_status === 'provisioned' || mb.provision_status === 'linked'
                          ? 'success'
                          : mb.provision_status === 'error'
                            ? 'danger'
                            : 'warning'
                      }
                    >
                      {mb.provision_status || 'gözləyir'}
                    </Badge>
                    {mb.provision_message && (
                      <p className="text-[11px] text-[#737373] mt-1 max-w-xs truncate" title={mb.provision_message}>
                        {mb.provision_message}
                      </p>
                    )}
                  </td>
                  <td className="py-3 text-right">
                    <Button
                      size="sm"
                      variant="secondary"
                      isLoading={retryingId === mb.id}
                      onClick={() => handleRetryProvision(mb)}
                    >
                      <RefreshCw className="h-3.5 w-3.5 mr-1" />
                      Sinxron et
                    </Button>
                  </td>
                </tr>
              ))}
              {mailboxes.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sm text-[#737373]">
                    ERP poçt qutusu tapılmadı.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Outbox (Invite & Password Reset Emails) */}
      <Card className="p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
            <Send className="h-4 w-4" />
            Dəvət və Şifrə Linkləri Jurnalı — Outbox ({outbox.length})
          </h3>
          <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
            SMTP müvəqqəti bağlı olarsa belə, bütün şifrə təyin linklərini buradan kopyalayıb istifadəçiyə göndərə bilərsiniz
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E6E6] dark:border-[#333333] text-xs uppercase text-[#737373]">
                <th className="py-2.5 pr-4">Alıcı</th>
                <th className="py-2.5 pr-4">Mövzu</th>
                <th className="py-2.5 pr-4">Çatdırılma</th>
                <th className="py-2.5 pr-4">Tarix</th>
                <th className="py-2.5 text-right">Link</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
              {outbox.map((item) => (
                <tr key={item.id} className="hover:bg-[#F2F2F7]/50 dark:hover:bg-[#1E1E1E]/40">
                  <td className="py-3 pr-4">
                    <p className="font-medium text-[#333333] dark:text-[#F2F2F2]">
                      {item.recipient_name}
                    </p>
                    <p className="text-xs text-[#737373]">{item.recipient_email}</p>
                  </td>
                  <td className="py-3 pr-4 text-xs text-[#3A3A3A] dark:text-[#CCCCCC]">
                    {item.subject}
                  </td>
                  <td className="py-3 pr-4">
                    <Badge
                      variant={
                        item.delivery_status === 'smtp_sent'
                          ? 'success'
                          : item.delivery_status?.includes('fail')
                            ? 'danger'
                            : 'warning'
                      }
                    >
                      {item.delivery_status}
                    </Badge>
                    {item.delivery_error && (
                      <p className="text-[11px] text-red-500 mt-0.5 max-w-xs truncate">
                        {item.delivery_error}
                      </p>
                    )}
                  </td>
                  <td className="py-3 pr-4 text-xs text-[#666666] dark:text-[#B5B5B5]">
                    {formatDate(item.created_at)}
                  </td>
                  <td className="py-3 text-right">
                    {item.action_url ? (
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => copyLink(item.action_url, item.id)}
                      >
                        {copiedId === item.id ? (
                          <Check className="h-3.5 w-3.5 mr-1" />
                        ) : (
                          <Copy className="h-3.5 w-3.5 mr-1" />
                        )}
                        Linki Kopyala
                      </Button>
                    ) : (
                      <span className="text-xs text-[#999999]">—</span>
                    )}
                  </td>
                </tr>
              ))}
              {outbox.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sm text-[#737373]">
                    Göndərilmiş dəvət/şifrə məktubu yoxdur.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Provisioning Logs */}
      <Card className="p-6 space-y-3">
        <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
          <Server className="h-4 w-4" />
          Mail Server Sinxronizasiya Jurnalı ({provisionLogs.length})
        </h3>
        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
          {provisionLogs.map((l) => (
            <div
              key={l.id}
              className="p-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] flex items-start justify-between gap-3 text-xs"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                {l.success ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <p className="font-semibold text-[#333333] dark:text-[#F2F2F2]">
                    {l.action} · <span className="font-mono">{l.target_email}</span>
                  </p>
                  <p className="text-[#666666] dark:text-[#B5B5B5] mt-0.5 break-words">{l.detail}</p>
                </div>
              </div>
              <span className="text-[11px] text-[#737373] shrink-0">{formatDate(l.created_at)}</span>
            </div>
          ))}
          {provisionLogs.length === 0 && (
            <p className="text-sm text-[#737373] text-center py-6">Sinxronizasiya qeydi yoxdur.</p>
          )}
        </div>
      </Card>
    </div>
  );
};

export default ErpEmailTab;
