import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Mail,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Webhook,
  X,
  XCircle,
} from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { accountsApi, extractAccountsError } from '../../api/accounts.api';
import {
  CENTRAL_SERVICE_SCOPES,
  CENTRAL_SYSTEM_CODES,
  CENTRAL_WEBHOOK_EVENTS,
  type CentralDeliveryResult,
  type CentralNotificationStatus,
  type CentralServiceClient,
  type CentralWebhook,
} from '../../types/accounts';

interface AccountsIntegrationsTabProps {
  serviceClients: CentralServiceClient[];
  webhooks: CentralWebhook[];
  notificationStatus: CentralNotificationStatus | null;
  onRefresh: () => Promise<void>;
}

export const AccountsIntegrationsTab: React.FC<AccountsIntegrationsTabProps> = ({
  serviceClients,
  webhooks,
  notificationStatus,
  onRefresh,
}) => {
  const { toast } = useToast();

  // SMTP / Notification Diagnostics & Test Email
  const [testEmailAddr, setTestEmailAddr] = useState('');
  const [sendingTestEmail, setSendingTestEmail] = useState(false);
  const [lastTestResult, setLastTestResult] = useState<{
    toEmail: string;
    delivery: CentralDeliveryResult;
  } | null>(null);

  // Service client form
  const [clientName, setClientName] = useState('');
  const [clientSys, setClientSys] = useState('UYOL');
  const [clientScopes, setClientScopes] = useState<string[]>(['verify', 'accounts:read', 'accounts:write']);
  const [creatingClient, setCreatingClient] = useState(false);
  const [revealedSecret, setRevealedSecret] = useState<{ label: string; value: string } | null>(null);

  // Webhook form
  const [whName, setWhName] = useState('');
  const [whSys, setWhSys] = useState('UYOL');
  const [whUrl, setWhUrl] = useState('');
  const [whEvents, setWhEvents] = useState<string[]>(['*']);
  const [creatingWh, setCreatingWh] = useState(false);

  const toggleItem = (list: string[], setList: (v: string[]) => void, item: string) => {
    setList(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  };

  const handleSendTestEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testEmailAddr.trim()) {
      toast('error', 'Test e-poçt ünvanını daxil edin');
      return;
    }
    setSendingTestEmail(true);
    setLastTestResult(null);
    try {
      const res = await accountsApi.sendTestEmail(testEmailAddr.trim().toLowerCase());
      setLastTestResult({ toEmail: res.toEmail, delivery: res.delivery });
      if (res.ok && res.delivery.sent) {
        toast('success', `Test e-poçtu göndərildi: ${res.toEmail} (${res.delivery.provider})`);
      } else {
        toast(
          'error',
          `Test e-poçtu göndərilmədi (${res.delivery.provider}): ${res.delivery.error || 'SMTP xətası'}`,
        );
      }
    } catch (err) {
      toast('error', extractAccountsError(err, 'Test e-poçtu göndərilmədi'));
    } finally {
      setSendingTestEmail(false);
    }
  };

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim()) {
      toast('error', 'Servis klient adı daxil edin');
      return;
    }
    setCreatingClient(true);
    try {
      const res = await accountsApi.createServiceClient({
        clientName: clientName.trim(),
        systemCode: clientSys,
        allowedScopes: clientScopes.length ? clientScopes : ['verify'],
      });
      if (res.apiKey) {
        setRevealedSecret({ label: `X-Service-Key (${res.clientName})`, value: res.apiKey });
      }
      setClientName('');
      toast('success', 'Servis klienti yaradıldı! API açarını indi yadda saxlayın.');
      await onRefresh();
    } catch (err) {
      toast('error', extractAccountsError(err));
    } finally {
      setCreatingClient(false);
    }
  };

  const handleRotateKey = async (sc: CentralServiceClient) => {
    if (!window.confirm(`"${sc.clientName}" üçün API açarı yenilənsin? Köhnə açar dərhal ləğv olacaq.`)) return;
    try {
      const res = await accountsApi.rotateServiceClientKey(sc.id);
      setRevealedSecret({ label: `Yeni X-Service-Key (${res.clientName})`, value: res.apiKey });
      toast('success', 'API açarı yeniləndi');
    } catch (err) {
      toast('error', extractAccountsError(err));
    }
  };

  const handleToggleClientActive = async (sc: CentralServiceClient) => {
    try {
      await accountsApi.updateServiceClient(sc.id, { isActive: !sc.isActive });
      toast('success', sc.isActive ? 'Servis klienti deaktiv edildi' : 'Servis klienti aktivləşdirildi');
      await onRefresh();
    } catch (err) {
      toast('error', extractAccountsError(err));
    }
  };

  const handleDeleteClient = async (sc: CentralServiceClient) => {
    if (!window.confirm(`"${sc.clientName}" servis klientini silmək istədiyinizə əminsiniz?`)) return;
    try {
      await accountsApi.deleteServiceClient(sc.id);
      toast('success', 'Servis klienti silindi');
      await onRefresh();
    } catch (err) {
      toast('error', extractAccountsError(err));
    }
  };

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whName.trim() || !whUrl.trim()) {
      toast('error', 'Webhook adı və URL daxil edin');
      return;
    }
    setCreatingWh(true);
    try {
      const res = await accountsApi.createWebhook({
        name: whName.trim(),
        systemCode: whSys,
        targetUrl: whUrl.trim(),
        events: whEvents.length ? whEvents : ['*'],
      });
      if (res.signingSecret) {
        setRevealedSecret({ label: `Webhook Secret (${res.name})`, value: res.signingSecret });
      }
      setWhName('');
      setWhUrl('');
      toast('success', 'Webhook abunəliyi yaradıldı');
      await onRefresh();
    } catch (err) {
      toast('error', extractAccountsError(err));
    } finally {
      setCreatingWh(false);
    }
  };

  const handleToggleWebhookActive = async (w: CentralWebhook) => {
    try {
      await accountsApi.updateWebhook(w.id, { isActive: !w.isActive });
      toast('success', w.isActive ? 'Webhook deaktiv edildi' : 'Webhook aktivləşdirildi');
      await onRefresh();
    } catch (err) {
      toast('error', extractAccountsError(err));
    }
  };

  const handleDeleteWebhook = async (w: CentralWebhook) => {
    if (!window.confirm(`"${w.name}" webhook-unu silmək istədiyinizə əminsiniz?`)) return;
    try {
      await accountsApi.deleteWebhook(w.id);
      toast('success', 'Webhook silindi');
      await onRefresh();
    } catch (err) {
      toast('error', extractAccountsError(err));
    }
  };

  return (
    <div className="space-y-6">
      {revealedSecret && (
        <div className="p-4 rounded-[10px] bg-[#1E1E1E] text-white border border-[#DDF32C] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#DDF32C]">
              {revealedSecret.label} — Yalnız bir dəfə göstərilir!
            </span>
            <button type="button" onClick={() => setRevealedSecret(null)}>
              <X className="h-4 w-4 text-[#CCCCCC]" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <code className="flex-1 px-3 py-2 rounded bg-[#2C2C2C] text-xs font-mono break-all">
              {revealedSecret.value}
            </code>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                navigator.clipboard.writeText(revealedSecret.value);
                toast('success', 'Gizli açar kopyalandı');
              }}
            >
              <Copy className="h-3.5 w-3.5 mr-1" />
              Kopyala
            </Button>
          </div>
        </div>
      )}

      {/* OTP & Notifications (SMTP / Webhook / SMS) Diagnostics */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
              <Mail className="h-4 w-4" />
              OTP & E-poçt Çatdırılma Diaqnostikası (accounts.uyol.app)
            </h3>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
              Qeydiyyat OTP, şifrə sıfırlama və dəvət məktublarının SMTP/Webhook konfiqurasiyasını yoxlayın və canlı test göndərin
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={onRefresh}>
            <RefreshCw className="h-3.5 w-3.5 mr-1" />
            Statusu Yenilə
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="p-4 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#F2F2F7]/60 dark:bg-[#1E1E1E]/60 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#333333] dark:text-[#F2F2F2]">E-poçt (OTP & Dəvət)</span>
              <Badge variant={notificationStatus?.email.configured ? 'success' : 'danger'}>
                {notificationStatus?.email.configured
                  ? `Aktiv (${notificationStatus.email.provider.toUpperCase()})`
                  : 'Konfiqurasiya olunmayıb'}
              </Badge>
            </div>
            <div className="grid grid-cols-2 gap-y-1 text-[#666666] dark:text-[#B5B5B5]">
              <span>SMTP Host:</span>
              <span className="font-mono text-right text-[#333333] dark:text-[#F2F2F2]">
                {notificationStatus?.email.smtpHost
                  ? `${notificationStatus.email.smtpHost}:${notificationStatus.email.smtpPort ?? ''}`
                  : '—'}
              </span>
              <span>Şifrələmə:</span>
              <span className="font-mono text-right text-[#333333] dark:text-[#F2F2F2]">
                {notificationStatus?.email.smtpUseSsl
                  ? 'SSL/TLS'
                  : notificationStatus?.email.smtpUseTls
                    ? 'STARTTLS'
                    : 'Yoxdur'}
              </span>
              <span>Göndərən:</span>
              <span className="font-mono text-right truncate text-[#333333] dark:text-[#F2F2F2]">
                {notificationStatus?.email.fromEmail || '—'}
              </span>
            </div>
          </div>

          <div className="p-4 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#F2F2F7]/60 dark:bg-[#1E1E1E]/60 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#333333] dark:text-[#F2F2F2]">SMS Provideri</span>
              <Badge variant={notificationStatus?.sms.configured ? 'success' : 'slate'}>
                {notificationStatus?.sms.configured
                  ? `Aktiv (${notificationStatus.sms.provider.toUpperCase()})`
                  : 'Konfiqurasiya olunmayıb'}
              </Badge>
            </div>
            <form onSubmit={handleSendTestEmail} className="pt-2 space-y-2">
              <label className="block text-[11px] font-medium text-[#3A3A3A] dark:text-[#CCCCCC]">
                Canlı SMTP Test E-poçtu Göndər
              </label>
              <div className="flex gap-2">
                <input
                  type="email"
                  value={testEmailAddr}
                  onChange={(e) => setTestEmailAddr(e.target.value)}
                  placeholder="test@uyol.app"
                  required
                  className="flex-1 h-9 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#262626] text-xs"
                />
                <Button type="submit" size="sm" variant="primary" isLoading={sendingTestEmail}>
                  <Send className="h-3.5 w-3.5 mr-1" />
                  Test Göndər
                </Button>
              </div>
            </form>
          </div>
        </div>

        {lastTestResult && (
          <div
            className={`p-3.5 rounded-[10px] border text-xs flex items-start gap-2.5 ${
              lastTestResult.delivery.sent
                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                : 'border-red-300 dark:border-red-800 bg-red-50/70 dark:bg-red-950/30 text-red-800 dark:text-red-200'
            }`}
          >
            {lastTestResult.delivery.sent ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
            )}
            <div className="space-y-0.5">
              <p className="font-semibold">
                {lastTestResult.delivery.sent
                  ? `Uğurla göndərildi → ${lastTestResult.toEmail} (${lastTestResult.delivery.provider})`
                  : `Göndərilmədi → ${lastTestResult.toEmail} (${lastTestResult.delivery.provider})`}
              </p>
              {lastTestResult.delivery.error && (
                <p className="font-mono text-[11px] break-all">{lastTestResult.delivery.error}</p>
              )}
            </div>
          </div>
        )}
      </Card>

      {/* Service Clients */}
      <Card className="p-6 space-y-5">
        <div>
          <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
            <KeyRound className="h-4 w-4" />
            Servis Klientləri (X-Service-Key — Cross-System İnteqrasiya)
          </h3>
          <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
            UYOL Backend, Admin Mail-API və ERP servislərinin accounts.uyol.app-a qoşulması üçün M2M açarları
          </p>
        </div>

        <form onSubmit={handleCreateClient} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
            <Input
              label="Klient adı *"
              placeholder="məs: uyol-mail-api"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              required
            />
            <div>
              <label className="block text-xs font-medium text-[#3A3A3A] dark:text-[#CCCCCC] mb-1.5">
                Sistem
              </label>
              <select
                value={clientSys}
                onChange={(e) => setClientSys(e.target.value)}
                className="w-full h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
              >
                {CENTRAL_SYSTEM_CODES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit" variant="primary" isLoading={creatingClient}>
              <Plus className="h-4 w-4 mr-1" />
              Servis Klienti Yarat
            </Button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {CENTRAL_SERVICE_SCOPES.map((sc) => {
              const active = clientScopes.includes(sc);
              return (
                <button
                  key={sc}
                  type="button"
                  onClick={() => toggleItem(clientScopes, setClientScopes, sc)}
                  className={`px-2.5 py-1 rounded-[8px] text-xs font-mono border inline-flex items-center gap-1 ${
                    active
                      ? 'bg-[#DDF32C] border-[#DDF32C] text-[#1E1E1E] font-semibold'
                      : 'bg-[#FCFCFC] dark:bg-[#1E1E1E] border-[#E6E6E6] dark:border-[#333333] text-[#666666] dark:text-[#B5B5B5]'
                  }`}
                >
                  {active && <Check className="h-3 w-3" />}
                  {sc}
                </button>
              );
            })}
          </div>
        </form>

        <div className="space-y-2.5">
          {serviceClients.map((sc) => (
            <div
              key={sc.id}
              className="p-4 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-[#333333] dark:text-[#F2F2F2]">
                    {sc.clientName}
                  </span>
                  <Badge variant="info">{sc.systemCode}</Badge>
                  <Badge variant={sc.isActive ? 'success' : 'danger'}>
                    {sc.isActive ? 'Aktiv' : 'Deaktiv'}
                  </Badge>
                </div>
                <div className="flex flex-wrap gap-1">
                  {sc.allowedScopes.map((s) => (
                    <span
                      key={s}
                      className="px-2 py-0.5 rounded bg-[#F2F2F7] dark:bg-[#2C2C2C] text-[10px] font-mono"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button size="sm" variant="secondary" onClick={() => handleToggleClientActive(sc)}>
                  {sc.isActive ? 'Deaktiv et' : 'Aktiv et'}
                </Button>
                <Button size="sm" variant="secondary" onClick={() => handleRotateKey(sc)}>
                  <RefreshCw className="h-3.5 w-3.5 mr-1" />
                  Açarı Yenilə
                </Button>
                <Button size="sm" variant="danger" onClick={() => handleDeleteClient(sc)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
          {serviceClients.length === 0 && (
            <p className="text-sm text-[#737373] text-center py-4">Servis klienti yaradılmayıb.</p>
          )}
        </div>
      </Card>

      {/* Webhooks */}
      <Card className="p-6 space-y-5">
        <div>
          <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
            <Webhook className="h-4 w-4" />
            Webhook Abunəlikləri (Avtomatik Sinxronizasiya)
          </h3>
          <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
            Hesab yaradıldıqda, dayandırıldıqda və ya rollar dəyişdikdə UYOL/ERP servislərinə real-time bildiriş
          </p>
        </div>

        <form onSubmit={handleCreateWebhook} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
            <Input
              label="Webhook adı *"
              placeholder="məs: erp-sync"
              value={whName}
              onChange={(e) => setWhName(e.target.value)}
              required
            />
            <div>
              <label className="block text-xs font-medium text-[#3A3A3A] dark:text-[#CCCCCC] mb-1.5">
                Sistem
              </label>
              <select
                value={whSys}
                onChange={(e) => setWhSys(e.target.value)}
                className="w-full h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
              >
                {CENTRAL_SYSTEM_CODES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <Input
              label="Hədəf URL *"
              placeholder="https://admin.uyol.app/..."
              value={whUrl}
              onChange={(e) => setWhUrl(e.target.value)}
              required
            />
            <Button type="submit" variant="primary" isLoading={creatingWh}>
              <Plus className="h-4 w-4 mr-1" />
              Webhook Əlavə Et
            </Button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {CENTRAL_WEBHOOK_EVENTS.map((ev) => {
              const active = whEvents.includes(ev);
              return (
                <button
                  key={ev}
                  type="button"
                  onClick={() => toggleItem(whEvents, setWhEvents, ev)}
                  className={`px-2.5 py-1 rounded-[8px] text-xs font-mono border inline-flex items-center gap-1 ${
                    active
                      ? 'bg-[#DDF32C] border-[#DDF32C] text-[#1E1E1E] font-semibold'
                      : 'bg-[#FCFCFC] dark:bg-[#1E1E1E] border-[#E6E6E6] dark:border-[#333333] text-[#666666] dark:text-[#B5B5B5]'
                  }`}
                >
                  {active && <Check className="h-3 w-3" />}
                  {ev}
                </button>
              );
            })}
          </div>
        </form>

        <div className="space-y-2.5">
          {webhooks.map((w) => (
            <div
              key={w.id}
              className="p-4 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-[#333333] dark:text-[#F2F2F2]">{w.name}</span>
                  <Badge variant="info">{w.systemCode}</Badge>
                  <Badge variant={w.isActive ? 'success' : 'danger'}>
                    {w.isActive ? 'Aktiv' : 'Deaktiv'}
                  </Badge>
                </div>
                <p className="text-xs font-mono text-[#666666] dark:text-[#B5B5B5] truncate">{w.targetUrl}</p>
                <div className="flex flex-wrap gap-1">
                  {w.events.map((ev) => (
                    <span key={ev} className="px-2 py-0.5 rounded bg-[#F2F2F7] dark:bg-[#2C2C2C] text-[10px] font-mono">
                      {ev}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button size="sm" variant="secondary" onClick={() => handleToggleWebhookActive(w)}>
                  {w.isActive ? 'Deaktiv et' : 'Aktiv et'}
                </Button>
                <Button size="sm" variant="danger" onClick={() => handleDeleteWebhook(w)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
          {webhooks.length === 0 && (
            <p className="text-sm text-[#737373] text-center py-4">Webhook abunəliyi yoxdur.</p>
          )}
        </div>
      </Card>
    </div>
  );
};

export default AccountsIntegrationsTab;
