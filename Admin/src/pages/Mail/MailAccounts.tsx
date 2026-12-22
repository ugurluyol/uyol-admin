import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  Check,
  Copy,
  KeyRound,
  Mail,
  Play,
  Plus,
  RefreshCw,
  Send,
  Shield,
  ShieldAlert,
  Trash2,
  Users,
  Webhook,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { extractMailError, headlessMailApi } from '../../api/headlessMail.api';
import {
  MAIL_API_KEY_SCOPES,
  MAIL_WEBHOOK_EVENTS,
  type HeadlessMailbox,
  type MailAccountLink,
  type MailAdminStats,
  type MailAlias,
  type MailApiKey,
  type MailAuditLog,
  type MailWebhook,
  type MailWebhookDelivery,
  type OutboundQueueItem,
} from '../../types/headlessMail';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Input from '../../components/ui/Input';
import Skeleton from '../../components/ui/Skeleton';

type AdminMailTab = 'mailboxes' | 'aliases' | 'queue' | 'webhooks' | 'keys-audit';

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDate(iso?: string | null): string {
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
}

export const MailAccounts: React.FC = () => {
  const { user, isSuperAdmin, accountsConnected } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const isMailAdmin =
    isSuperAdmin || Boolean(user?.roles?.some((r) => ['UYOL_ADMIN', 'ERP_ADMIN', 'ADMIN'].includes(r)));

  const [tab, setTab] = useState<AdminMailTab>('mailboxes');
  const [loading, setLoading] = useState(false);
  const [syncingAccounts, setSyncingAccounts] = useState(false);

  // Admin data
  const [stats, setStats] = useState<MailAdminStats | null>(null);
  const [linkedAccounts, setLinkedAccounts] = useState<MailAccountLink[]>([]);
  const [mailboxes, setMailboxes] = useState<HeadlessMailbox[]>([]);
  const [aliases, setAliases] = useState<MailAlias[]>([]);
  const [queueItems, setQueueItems] = useState<OutboundQueueItem[]>([]);
  const [queueStatusFilter, setQueueStatusFilter] = useState<string>('');
  const [webhooks, setWebhooks] = useState<MailWebhook[]>([]);
  const [webhookDeliveries, setWebhookDeliveries] = useState<{ id: string; rows: MailWebhookDelivery[] } | null>(null);
  const [apiKeys, setApiKeys] = useState<MailApiKey[]>([]);
  const [auditLogs, setAuditLogs] = useState<MailAuditLog[]>([]);
  const [revealedSecret, setRevealedSecret] = useState<{ label: string; value: string } | null>(null);

  // Create Mailbox form
  const [mbAddress, setMbAddress] = useState('');
  const [mbType, setMbType] = useState<'shared' | 'personal'>('shared');
  const [mbDisplayName, setMbDisplayName] = useState('');
  const [mbQuotaMb, setMbQuotaMb] = useState('5120');
  const [mbExternalId, setMbExternalId] = useState('');
  const [creatingMb, setCreatingMb] = useState(false);

  // Create Alias form
  const [aliasSource, setAliasSource] = useState('');
  const [aliasDests, setAliasDests] = useState('');
  const [aliasIsGroup, setAliasIsGroup] = useState(true);
  const [aliasDesc, setAliasDesc] = useState('');
  const [creatingAlias, setCreatingAlias] = useState(false);

  // Create Webhook form
  const [whName, setWhName] = useState('');
  const [whUrl, setWhUrl] = useState('');
  const [whEvents, setWhEvents] = useState<string[]>(['*']);
  const [creatingWh, setCreatingWh] = useState(false);

  // Create API Key form
  const [keyName, setKeyName] = useState('');
  const [keyScopes, setKeyScopes] = useState<string[]>(['mail:read', 'mail:send']);
  const [keyDays, setKeyDays] = useState('365');
  const [creatingKey, setCreatingKey] = useState(false);

  const loadAll = useCallback(async () => {
    if (!accountsConnected || !isMailAdmin) return;
    setLoading(true);
    try {
      const [statsRes, accRes, mbRes, alRes, qRes, whRes, keyRes, logRes] = await Promise.allSettled([
        headlessMailApi.getAdminStats(),
        headlessMailApi.listAccounts(),
        headlessMailApi.listAdminMailboxes(),
        headlessMailApi.listAliases(),
        headlessMailApi.listQueue({ status: queueStatusFilter || undefined, limit: 100 }),
        headlessMailApi.listWebhooks(),
        headlessMailApi.listApiKeys(),
        headlessMailApi.listAuditLogs({ limit: 100 }),
      ]);
      if (statsRes.status === 'fulfilled') setStats(statsRes.value);
      if (accRes.status === 'fulfilled') setLinkedAccounts(accRes.value);
      if (mbRes.status === 'fulfilled') setMailboxes(mbRes.value);
      if (alRes.status === 'fulfilled') setAliases(alRes.value);
      if (qRes.status === 'fulfilled') setQueueItems(qRes.value);
      if (whRes.status === 'fulfilled') setWebhooks(whRes.value);
      if (keyRes.status === 'fulfilled') setApiKeys(keyRes.value);
      if (logRes.status === 'fulfilled') setAuditLogs(logRes.value);
    } catch (err) {
      toast('error', extractMailError(err));
    } finally {
      setLoading(false);
    }
  }, [accountsConnected, isMailAdmin, queueStatusFilter, toast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  if (!isMailAdmin) {
    return (
      <div className="max-w-lg mx-auto py-12">
        <Card className="p-8 text-center space-y-4">
          <div className="h-14 w-14 rounded-2xl bg-red-500/15 text-red-600 flex items-center justify-center mx-auto">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <h3 className="text-xl font-bold">Giriş Məhdudlaşdırılıb</h3>
          <p className="text-sm text-[#666666] dark:text-[#B5B5B5]">
            Mail İdarəetmə Mərkəzi yalnız Admin və Super Admin hesabları üçün əlçatandır.
          </p>
          <Button variant="secondary" onClick={() => navigate('/mail')}>
            <ArrowLeft className="h-4 w-4 mr-1.5" />
            Poçt Qutusuna Qayıt
          </Button>
        </Card>
      </div>
    );
  }

  if (!accountsConnected) {
    return (
      <div className="max-w-lg mx-auto py-12">
        <Card className="p-8 text-center space-y-4">
          <Mail className="h-10 w-10 mx-auto text-[#333333] dark:text-[#DDF32C]" />
          <h3 className="text-lg font-bold">accounts.uyol.app Sessiyası Tələb Olunur</h3>
          <p className="text-sm text-[#666666] dark:text-[#B5B5B5]">
            Mail İdarəetmə Mərkəzinə qoşulmaq üçün Mərkəzi Hesablar bölməsindən daxil olun.
          </p>
          <Button variant="primary" onClick={() => navigate('/admin/accounts')}>
            accounts.uyol.app-a Qoşul
          </Button>
        </Card>
      </div>
    );
  }

  const handleSyncAccounts = async () => {
    setSyncingAccounts(true);
    try {
      await headlessMailApi.syncAccounts();
      toast('success', 'accounts.uyol.app hesabları mail.uyol.app ilə sinxronlaşdırıldı');
      await loadAll();
    } catch (err) {
      toast('error', extractMailError(err));
    } finally {
      setSyncingAccounts(false);
    }
  };

  const handleCreateMailbox = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mbAddress.trim()) return;
    setCreatingMb(true);
    try {
      await headlessMailApi.createAdminMailbox({
        address: mbAddress.trim().toLowerCase(),
        mailbox_type: mbType,
        external_account_id: mbType === 'personal' ? mbExternalId.trim() || null : null,
        display_name: mbDisplayName.trim() || mbAddress.trim(),
        quota_mb: Number(mbQuotaMb) || 5120,
      });
      setMbAddress('');
      setMbDisplayName('');
      setMbExternalId('');
      toast('success', 'Poçt qutusu yaradıldı');
      await loadAll();
    } catch (err) {
      toast('error', extractMailError(err));
    } finally {
      setCreatingMb(false);
    }
  };

  const handleToggleMailbox = async (mb: HeadlessMailbox) => {
    try {
      await headlessMailApi.updateAdminMailboxQuota(mb.id, { is_active: !mb.is_active });
      toast('success', mb.is_active ? 'Poçt qutusu dayandırıldı' : 'Poçt qutusu aktivləşdirildi');
      await loadAll();
    } catch (err) {
      toast('error', extractMailError(err));
    }
  };

  const handleUpdateQuota = async (mb: HeadlessMailbox) => {
    const currentMb = Math.round((mb.quota_bytes || 0) / (1024 * 1024));
    const input = window.prompt(`${mb.address} üçün yeni kvota (MB):`, String(currentMb || 5120));
    if (!input) return;
    const val = Number(input);
    if (!Number.isFinite(val) || val < 10) return;
    try {
      await headlessMailApi.updateAdminMailboxQuota(mb.id, { quota_mb: val });
      toast('success', `Kvota ${val} MB olaraq yeniləndi`);
      await loadAll();
    } catch (err) {
      toast('error', extractMailError(err));
    }
  };

  const handleCreateAlias = async (e: React.FormEvent) => {
    e.preventDefault();
    const dests = aliasDests
      .split(/[,;]+/)
      .map((x) => x.trim().toLowerCase())
      .filter((x) => x.includes('@'));
    if (!aliasSource.trim() || dests.length === 0) {
      toast('error', 'Mənbə ünvanı və ən azı 1 hədəf e-poçtu daxil edin');
      return;
    }
    setCreatingAlias(true);
    try {
      await headlessMailApi.createAlias({
        source_address: aliasSource.trim().toLowerCase(),
        destination_addresses: dests,
        is_group: aliasIsGroup,
        description: aliasDesc.trim(),
      });
      setAliasSource('');
      setAliasDests('');
      setAliasDesc('');
      toast('success', 'Alias / paylama qrupu yaradıldı');
      await loadAll();
    } catch (err) {
      toast('error', extractMailError(err));
    } finally {
      setCreatingAlias(false);
    }
  };

  const handleToggleAlias = async (al: MailAlias) => {
    try {
      await headlessMailApi.updateAlias(al.id, { is_active: !al.is_active });
      await loadAll();
    } catch (err) {
      toast('error', extractMailError(err));
    }
  };

  const handleDeleteAlias = async (al: MailAlias) => {
    if (!window.confirm(`"${al.source_address}" aliasını silmək istədiyinizə əminsiniz?`)) return;
    try {
      await headlessMailApi.deleteAlias(al.id);
      toast('success', 'Alias silindi');
      await loadAll();
    } catch (err) {
      toast('error', extractMailError(err));
    }
  };

  const handleRetryQueue = async (id: string) => {
    try {
      await headlessMailApi.retryQueueItem(id);
      toast('success', 'Məktub yenidən göndərişə salındı');
      await loadAll();
    } catch (err) {
      toast('error', extractMailError(err));
    }
  };

  const handleFlushQueue = async () => {
    try {
      await headlessMailApi.flushQueue();
      toast('success', 'Bütün gözləyən növbə emal edildi');
      await loadAll();
    } catch (err) {
      toast('error', extractMailError(err));
    }
  };

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whName.trim() || !whUrl.trim()) return;
    setCreatingWh(true);
    try {
      const res = await headlessMailApi.createWebhook({
        name: whName.trim(),
        url: whUrl.trim(),
        events: whEvents.length ? whEvents : ['*'],
      });
      if (res.secret) setRevealedSecret({ label: `Mail Webhook Secret (${res.name})`, value: res.secret });
      setWhName('');
      setWhUrl('');
      toast('success', 'Mail webhook yaradıldı');
      await loadAll();
    } catch (err) {
      toast('error', extractMailError(err));
    } finally {
      setCreatingWh(false);
    }
  };

  const handleTestWebhook = async (wh: MailWebhook) => {
    try {
      await headlessMailApi.testWebhook(wh.id);
      toast('success', `Test webhook göndərildi: ${wh.name}`);
      const rows = await headlessMailApi.listWebhookDeliveries(wh.id);
      setWebhookDeliveries({ id: wh.id, rows });
    } catch (err) {
      toast('error', extractMailError(err));
    }
  };

  const handleViewDeliveries = async (wh: MailWebhook) => {
    try {
      const rows = await headlessMailApi.listWebhookDeliveries(wh.id);
      setWebhookDeliveries({ id: wh.id, rows });
    } catch (err) {
      toast('error', extractMailError(err));
    }
  };

  const handleCreateApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyName.trim()) return;
    setCreatingKey(true);
    try {
      const res = await headlessMailApi.createApiKey({
        name: keyName.trim(),
        scopes: keyScopes.length ? keyScopes : ['mail:read'],
        expires_in_days: Number(keyDays) || 365,
      });
      if (res.api_key) setRevealedSecret({ label: `Mail API Key (${res.name})`, value: res.api_key });
      setKeyName('');
      toast('success', 'API açarı yaradıldı! Yalnız 1 dəfə göstərilir.');
      await loadAll();
    } catch (err) {
      toast('error', extractMailError(err));
    } finally {
      setCreatingKey(false);
    }
  };

  const toggleArr = (arr: string[], setArr: (v: string[]) => void, val: string) =>
    setArr(arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val]);

  return (
    <div className="space-y-6">
      {/* Dark Brand Book Header */}
      <div className="uyol-dark-panel px-6 py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-[#DDF32C] mb-1">
            <Mail className="h-3.5 w-3.5" />
            U-Yol Headless Mail Server · Control Plane (mail.uyol.app)
          </div>
          <h2 className="text-2xl font-semibold text-white">Mail İdarəetmə Mərkəzi</h2>
          <p className="text-xs sm:text-sm text-[#CCCCCC] mt-1">
            Poçt qutuları, paylaşılan qutular, alias/qruplar, SMTP göndəriş növbəsi, outgoing webhook-lar, API açarları və audit jurnalı.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => navigate('/mail')}>
            <ArrowLeft className="h-4 w-4 mr-1" />
            Poçt Qutusu
          </Button>
          <Button size="sm" variant="secondary" onClick={() => navigate('/admin/accounts')}>
            <Shield className="h-4 w-4 mr-1" />
            accounts.uyol.app
          </Button>
          <Button size="sm" variant="primary" isLoading={syncingAccounts} onClick={handleSyncAccounts}>
            <RefreshCw className="h-4 w-4 mr-1" />
            Hesabları Sinxronlaşdır
          </Button>
        </div>
      </div>

      {/* Revealed one-time secret banner */}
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
            <code className="flex-1 px-3 py-1.5 rounded bg-[#2C2C2C] text-xs font-mono break-all">
              {revealedSecret.value}
            </code>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                navigator.clipboard.writeText(revealedSecret.value);
                toast('success', 'Kopyalandı');
              }}
            >
              <Copy className="h-3.5 w-3.5 mr-1" />
              Kopyala
            </Button>
          </div>
        </div>
      )}

      {/* Stats KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4">
          <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">Bağlı Hesablar</p>
          <p className="text-2xl font-bold mt-1">{Number(stats?.accounts ?? linkedAccounts.length)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">Poçt Qutuları</p>
          <p className="text-2xl font-bold mt-1">{Number(stats?.mailboxes ?? mailboxes.length)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">Ümumi Məktublar</p>
          <p className="text-2xl font-bold mt-1">{Number(stats?.messages ?? 0)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">İstifadə Yaddaşı</p>
          <p className="text-2xl font-bold mt-1">{formatBytes(Number(stats?.used_bytes ?? 0))}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">SMTP Növbə</p>
          <p className="text-2xl font-bold mt-1">{queueItems.length}</p>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'mailboxes' as AdminMailTab, label: `Poçt Qutuları (${mailboxes.length})`, icon: Mail },
          { key: 'aliases' as AdminMailTab, label: `Alias & Qruplar (${aliases.length})`, icon: Users },
          { key: 'queue' as AdminMailTab, label: `SMTP Növbə (${queueItems.length})`, icon: Send },
          { key: 'webhooks' as AdminMailTab, label: `Webhooks (${webhooks.length})`, icon: Webhook },
          { key: 'keys-audit' as AdminMailTab, label: 'API Açarları & Audit', icon: KeyRound },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] text-xs font-semibold transition-colors ${
              tab === t.key
                ? 'bg-[#DDF32C] text-[#1E1E1E]'
                : 'bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] text-[#3A3A3A] dark:text-[#CCCCCC]'
            }`}
          >
            <t.icon className="h-4 w-4" />
            {t.label}
          </button>
        ))}
      </div>

      {loading && mailboxes.length === 0 ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : (
        <>
          {/* TAB 1: Mailboxes */}
          {tab === 'mailboxes' && (
            <div className="space-y-6">
              <Card className="p-6 space-y-4">
                <h3 className="text-base font-semibold">Yeni Şəxsi və ya Paylaşılan Poçt Qutusu Yarat</h3>
                <form onSubmit={handleCreateMailbox} className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
                  <Input
                    label="E-poçt ünvanı *"
                    placeholder="support@uyol.app"
                    value={mbAddress}
                    onChange={(e) => setMbAddress(e.target.value)}
                    required
                  />
                  <div>
                    <label className="block text-xs font-medium mb-1.5">Növ</label>
                    <select
                      value={mbType}
                      onChange={(e) => setMbType(e.target.value as 'shared' | 'personal')}
                      className="w-full h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
                    >
                      <option value="shared">Paylaşılan (shared)</option>
                      <option value="personal">Şəxsi (personal)</option>
                    </select>
                  </div>
                  <Input
                    label="Görünən ad"
                    placeholder="UYOL Dəstək"
                    value={mbDisplayName}
                    onChange={(e) => setMbDisplayName(e.target.value)}
                  />
                  <Input
                    label="Kvota (MB)"
                    type="number"
                    min={50}
                    value={mbQuotaMb}
                    onChange={(e) => setMbQuotaMb(e.target.value)}
                  />
                  <Button type="submit" variant="primary" isLoading={creatingMb}>
                    <Plus className="h-4 w-4 mr-1" />
                    Yarat
                  </Button>
                  {mbType === 'personal' && (
                    <div className="md:col-span-5">
                      <select
                        value={mbExternalId}
                        onChange={(e) => setMbExternalId(e.target.value)}
                        className="w-full h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
                      >
                        <option value="">accounts.uyol.app hesabı seçin (istəyə bağlı)...</option>
                        {linkedAccounts.map((a) => (
                          <option key={a.id} value={a.external_id}>
                            {a.email} ({a.display_name})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </form>
              </Card>

              <Card className="p-6">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#E6E6E6] dark:border-[#333333] text-xs uppercase text-[#737373]">
                        <th className="py-2 pr-4">Poçt Qutusu</th>
                        <th className="py-2 pr-4">Növ</th>
                        <th className="py-2 pr-4">Yaddaş / Kvota</th>
                        <th className="py-2 pr-4">Status</th>
                        <th className="py-2 text-right">Əməliyyatlar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
                      {mailboxes.map((mb) => (
                        <tr key={mb.id}>
                          <td className="py-3 pr-4">
                            <p className="font-semibold">{mb.address}</p>
                            <p className="text-xs text-[#737373]">{mb.display_name}</p>
                          </td>
                          <td className="py-3 pr-4">
                            <Badge variant={mb.mailbox_type === 'shared' ? 'brand' : 'info'}>
                              {mb.mailbox_type}
                            </Badge>
                          </td>
                          <td className="py-3 pr-4 text-xs">
                            {formatBytes(mb.used_bytes)} / {formatBytes(mb.quota_bytes)}
                          </td>
                          <td className="py-3 pr-4">
                            <Badge variant={mb.is_active ? 'success' : 'danger'}>
                              {mb.is_active ? 'Aktiv' : 'Deaktiv'}
                            </Badge>
                          </td>
                          <td className="py-3 text-right space-x-1.5">
                            <Button size="sm" variant="secondary" onClick={() => handleUpdateQuota(mb)}>
                              Kvota
                            </Button>
                            <Button size="sm" variant="secondary" onClick={() => handleToggleMailbox(mb)}>
                              {mb.is_active ? 'Dayandır' : 'Aktivləşdir'}
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}

          {/* TAB 2: Aliases & Groups */}
          {tab === 'aliases' && (
            <div className="space-y-6">
              <Card className="p-6 space-y-4">
                <h3 className="text-base font-semibold">Yeni Alias və ya Paylama Qrupu</h3>
                <form onSubmit={handleCreateAlias} className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                  <Input
                    label="Mənbə ünvan *"
                    placeholder="team@uyol.app"
                    value={aliasSource}
                    onChange={(e) => setAliasSource(e.target.value)}
                    required
                  />
                  <Input
                    label="Hədəf ünvanlar (vergüllə) *"
                    placeholder="admin@uyol.app, support@uyol.app"
                    value={aliasDests}
                    onChange={(e) => setAliasDests(e.target.value)}
                    required
                  />
                  <Input
                    label="Təsvir"
                    placeholder="Komanda paylama qrupu"
                    value={aliasDesc}
                    onChange={(e) => setAliasDesc(e.target.value)}
                  />
                  <div className="md:col-span-3 flex items-center justify-between">
                    <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={aliasIsGroup}
                        onChange={(e) => setAliasIsGroup(e.target.checked)}
                      />
                      Paylama qrupu (`is_group`)
                    </label>
                    <Button type="submit" variant="primary" size="sm" isLoading={creatingAlias}>
                      <Plus className="h-4 w-4 mr-1" />
                      Alias Yarat
                    </Button>
                  </div>
                </form>
              </Card>

              <Card className="p-6 space-y-2.5">
                {aliases.map((al) => (
                  <div
                    key={al.id}
                    className="p-3.5 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm">{al.source_address}</span>
                        {al.is_group && <Badge variant="brand">Qrup</Badge>}
                        <Badge variant={al.is_active ? 'success' : 'danger'}>
                          {al.is_active ? 'Aktiv' : 'Deaktiv'}
                        </Badge>
                      </div>
                      <p className="text-[#666666] dark:text-[#B5B5B5] mt-0.5 font-mono">
                        → {al.destination_addresses.join(', ')}
                      </p>
                      {al.description && <p className="text-[#737373] mt-0.5">{al.description}</p>}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button size="sm" variant="secondary" onClick={() => handleToggleAlias(al)}>
                        {al.is_active ? 'Deaktiv et' : 'Aktiv et'}
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => handleDeleteAlias(al)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
                {aliases.length === 0 && (
                  <p className="text-sm text-[#737373] text-center py-6">Alias yoxdur.</p>
                )}
              </Card>
            </div>
          )}

          {/* TAB 3: Outbound SMTP Queue */}
          {tab === 'queue' && (
            <Card className="p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-semibold">Outbound SMTP Növbəsi</h3>
                  <select
                    value={queueStatusFilter}
                    onChange={(e) => setQueueStatusFilter(e.target.value)}
                    className="h-9 px-2.5 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs"
                  >
                    <option value="">Bütün statuslar</option>
                    <option value="queued">queued</option>
                    <option value="sending">sending</option>
                    <option value="delivered">delivered</option>
                    <option value="deferred">deferred</option>
                    <option value="bounced">bounced</option>
                    <option value="failed">failed</option>
                  </select>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={loadAll}>
                    <RefreshCw className="h-3.5 w-3.5 mr-1" />
                    Yenilə
                  </Button>
                  <Button size="sm" variant="primary" onClick={handleFlushQueue}>
                    <Play className="h-3.5 w-3.5 mr-1" />
                    Bütün Növbəni Emal Et (Flush)
                  </Button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E6E6E6] dark:border-[#333333] uppercase text-[#737373]">
                      <th className="py-2 pr-3">Göndərən → Alıcı</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Cəhd</th>
                      <th className="py-2 pr-3">Xəta / Cavab</th>
                      <th className="py-2 pr-3">Tarix</th>
                      <th className="py-2 text-right">Əməliyyat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
                    {queueItems.map((q) => (
                      <tr key={q.id}>
                        <td className="py-2.5 pr-3 font-mono">
                          {q.sender_address} → {q.recipient_address}
                        </td>
                        <td className="py-2.5 pr-3">
                          <Badge
                            variant={
                              q.status === 'delivered'
                                ? 'success'
                                : q.status === 'failed' || q.status === 'bounced'
                                  ? 'danger'
                                  : 'warning'
                            }
                          >
                            {q.status}
                          </Badge>
                        </td>
                        <td className="py-2.5 pr-3">
                          {q.attempts}/{q.max_attempts}
                        </td>
                        <td className="py-2.5 pr-3 max-w-xs truncate text-[#666666] dark:text-[#B5B5B5]">
                          {q.last_error || q.remote_response || '—'}
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">{formatDate(q.created_at)}</td>
                        <td className="py-2.5 text-right">
                          {q.status !== 'delivered' && (
                            <Button size="sm" variant="secondary" onClick={() => handleRetryQueue(q.id)}>
                              Yenidən göndər
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {queueItems.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-sm text-[#737373]">
                          Növbədə qeyd yoxdur.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {/* TAB 4: Outgoing Webhooks */}
          {tab === 'webhooks' && (
            <div className="space-y-6">
              <Card className="p-6 space-y-4">
                <h3 className="text-base font-semibold">Yeni Outgoing Mail Webhook</h3>
                <form onSubmit={handleCreateWebhook} className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                    <Input label="Ad *" placeholder="CRM Sync" value={whName} onChange={(e) => setWhName(e.target.value)} required />
                    <Input label="URL *" placeholder="https://..." value={whUrl} onChange={(e) => setWhUrl(e.target.value)} required />
                    <Button type="submit" variant="primary" isLoading={creatingWh}>
                      <Plus className="h-4 w-4 mr-1" />
                      Webhook Yarat
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {MAIL_WEBHOOK_EVENTS.map((ev) => {
                      const on = whEvents.includes(ev);
                      return (
                        <button
                          key={ev}
                          type="button"
                          onClick={() => toggleArr(whEvents, setWhEvents, ev)}
                          className={`px-2.5 py-1 rounded-[8px] text-xs font-mono border inline-flex items-center gap-1 ${
                            on
                              ? 'bg-[#DDF32C] border-[#DDF32C] text-[#1E1E1E] font-semibold'
                              : 'border-[#E6E6E6] dark:border-[#333333] text-[#666666]'
                          }`}
                        >
                          {on && <Check className="h-3 w-3" />}
                          {ev}
                        </button>
                      );
                    })}
                  </div>
                </form>
              </Card>

              <Card className="p-6 space-y-3">
                {webhooks.map((wh) => (
                  <div
                    key={wh.id}
                    className="p-4 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm">{wh.name}</span>
                        <Badge variant={wh.is_active ? 'success' : 'danger'}>
                          {wh.is_active ? 'Aktiv' : 'Deaktiv'}
                        </Badge>
                      </div>
                      <p className="font-mono text-[#666666] truncate">{wh.url}</p>
                      <p className="text-[11px] text-[#737373] font-mono">{wh.events.join(', ')}</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5 shrink-0">
                      <Button size="sm" variant="secondary" onClick={() => handleTestWebhook(wh)}>
                        Test Göndər
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => handleViewDeliveries(wh)}>
                        Loglar
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          await headlessMailApi.updateWebhook(wh.id, { is_active: !wh.is_active });
                          await loadAll();
                        }}
                      >
                        {wh.is_active ? 'Deaktiv' : 'Aktiv'}
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={async () => {
                          await headlessMailApi.deleteWebhook(wh.id);
                          await loadAll();
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
                {webhooks.length === 0 && (
                  <p className="text-sm text-[#737373] text-center py-6">Webhook yoxdur.</p>
                )}
              </Card>

              {webhookDeliveries && (
                <Card className="p-6 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold">Son Webhook Çatdırılmaları ({webhookDeliveries.rows.length})</h4>
                    <button type="button" onClick={() => setWebhookDeliveries(null)}>
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="space-y-1.5 max-h-60 overflow-y-auto text-xs">
                    {webhookDeliveries.rows.map((d) => (
                      <div key={d.id} className="p-2.5 rounded border border-[#E6E6E6] dark:border-[#333333] flex justify-between gap-2">
                        <span>
                          <strong>{d.event_type}</strong> · HTTP {d.http_status || '—'} · {d.status}
                        </span>
                        <span className="text-[#737373]">{formatDate(d.created_at)}</span>
                      </div>
                    ))}
                  </div>
                </Card>
              )}
            </div>
          )}

          {/* TAB 5: Service API Keys & Mail Audit Logs */}
          {tab === 'keys-audit' && (
            <div className="space-y-6">
              <Card className="p-6 space-y-4">
                <h3 className="text-base font-semibold flex items-center gap-2">
                  <KeyRound className="h-4 w-4" />
                  Servis API Açarları (`X-API-Key: uyol_sk_...`)
                </h3>
                <form onSubmit={handleCreateApiKey} className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                    <Input label="Açar adı *" placeholder="uyol-admin-backend" value={keyName} onChange={(e) => setKeyName(e.target.value)} required />
                    <Input label="Müddət (gün)" type="number" min={1} value={keyDays} onChange={(e) => setKeyDays(e.target.value)} />
                    <Button type="submit" variant="primary" isLoading={creatingKey}>
                      <Plus className="h-4 w-4 mr-1" />
                      API Açarı Yarat
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {MAIL_API_KEY_SCOPES.map((sc) => {
                      const on = keyScopes.includes(sc);
                      return (
                        <button
                          key={sc}
                          type="button"
                          onClick={() => toggleArr(keyScopes, setKeyScopes, sc)}
                          className={`px-2.5 py-1 rounded-[8px] text-xs font-mono border inline-flex items-center gap-1 ${
                            on
                              ? 'bg-[#DDF32C] border-[#DDF32C] text-[#1E1E1E] font-semibold'
                              : 'border-[#E6E6E6] dark:border-[#333333] text-[#666666]'
                          }`}
                        >
                          {on && <Check className="h-3 w-3" />}
                          {sc}
                        </button>
                      );
                    })}
                  </div>
                </form>

                <div className="space-y-2">
                  {apiKeys.map((k) => (
                    <div
                      key={k.id}
                      className="p-3.5 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold">
                          {k.name} <span className="font-mono text-[#737373]">({k.key_prefix}...)</span>
                        </p>
                        <p className="text-[11px] font-mono text-[#737373]">Scopes: {k.scopes.join(', ')}</p>
                      </div>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={async () => {
                          await headlessMailApi.deleteApiKey(k.id);
                          toast('success', 'API açarı ləğv edildi');
                          await loadAll();
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                  {apiKeys.length === 0 && (
                    <p className="text-xs text-[#737373] text-center py-4">API açarı yoxdur.</p>
                  )}
                </div>
              </Card>

              <Card className="p-6 space-y-3">
                <h3 className="text-base font-semibold flex items-center gap-2">
                  <Activity className="h-4 w-4" />
                  Mail Sistem Audit Logları ({auditLogs.length})
                </h3>
                <div className="overflow-x-auto max-h-80 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E6E6E6] dark:border-[#333333] uppercase text-[#737373]">
                        <th className="py-2 pr-3">Tarix</th>
                        <th className="py-2 pr-3">İcraçı</th>
                        <th className="py-2 pr-3">Əməliyyat</th>
                        <th className="py-2 pr-3">Resurs</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
                      {auditLogs.map((l) => (
                        <tr key={l.id}>
                          <td className="py-2 pr-3 whitespace-nowrap text-[#737373]">{formatDate(l.created_at)}</td>
                          <td className="py-2 pr-3">{l.actor_email || l.actor_type}</td>
                          <td className="py-2 pr-3">
                            <Badge variant="slate">{l.action}</Badge>
                          </td>
                          <td className="py-2 pr-3 font-mono text-[#666666]">
                            {l.resource_type || '—'} {l.resource_id ? `(${l.resource_id.slice(0, 10)})` : ''}
                          </td>
                        </tr>
                      ))}
                      {auditLogs.length === 0 && (
                        <tr>
                          <td colSpan={4} className="py-6 text-center text-[#737373]">
                            Audit qeydi yoxdur.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default MailAccounts;
