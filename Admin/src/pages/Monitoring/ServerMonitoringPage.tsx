import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Box,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  Globe,
  HardDrive,
  Lock,
  Mail,
  MemoryStick,
  Network,
  Pause,
  Play,
  RefreshCw,
  Send,
  Server,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Skeleton from '../../components/ui/Skeleton';
import { extractMonitoringError, monitoringApi } from '../../api/monitoring.api';
import type {
  HistoryRangeKey,
  MonitoredServer,
  MonitoringHistoryPoint,
  MonitoringSettings,
  MonitoringSettingsResponse,
  MonitoringSummaryResponse,
  ServerAlertItem,
  ServerStatusType,
} from '../../types/monitoring';

const RANGE_OPTIONS: { key: HistoryRangeKey; label: string }[] = [
  { key: '15m', label: '15 dəq' },
  { key: '1h', label: '1 saat' },
  { key: '6h', label: '6 saat' },
  { key: '24h', label: '24 saat' },
  { key: '7d', label: '7 gün' },
];

const STATUS_META: Record<
  ServerStatusType,
  { label: string; badge: 'success' | 'warning' | 'danger' | 'slate'; dot: string }
> = {
  healthy: { label: 'Sağlam', badge: 'success', dot: 'bg-emerald-500' },
  warning: { label: 'Xəbərdarlıq', badge: 'warning', dot: 'bg-amber-500' },
  critical: { label: 'Kritik', badge: 'danger', dot: 'bg-red-500' },
  offline: { label: 'Offline', badge: 'danger', dot: 'bg-red-600' },
  awaiting_agent: { label: 'Agent Gözləyir', badge: 'slate', dot: 'bg-sky-500' },
};

function formatUptime(sec?: number | null): string {
  if (!sec || sec <= 0) return '—';
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  if (days > 0) return `${days} gün ${hours} saat`;
  if (hours > 0) return `${hours} saat ${mins} dəq`;
  return `${mins} dəq`;
}

function formatKbps(kbps?: number | null): string {
  const v = Number(kbps || 0);
  if (v >= 1024) return `${(v / 1024).toFixed(2)} MB/s`;
  return `${v.toFixed(1)} KB/s`;
}

function formatMbToGb(mb?: number | null): string {
  const v = Number(mb || 0);
  if (v >= 1024) return `${(v / 1024).toFixed(2)} GB`;
  return `${v.toFixed(0)} MB`;
}

function formatBakuDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat('az-AZ', {
      timeZone: 'Asia/Baku',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(d);
  } catch {
    return iso;
  }
}

function barColor(pct: number): string {
  if (pct >= 90) return 'bg-red-500';
  if (pct >= 80) return 'bg-amber-500';
  return 'bg-emerald-500';
}

export const ServerMonitoringPage: React.FC = () => {
  const { isSuperAdmin } = useAuth();
  const { toast } = useToast();

  // Live summary state (fed by SSE stream + fallback polling)
  const [summary, setSummary] = useState<MonitoringSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [livePaused, setLivePaused] = useState(false);
  const [streamMode, setStreamMode] = useState<'sse' | 'polling' | 'paused'>('sse');
  const [probing, setProbing] = useState(false);

  // Selected server + 7-day history
  const [selectedServerId, setSelectedServerId] = useState<string>('uyol-admin');
  const [rangeKey, setRangeKey] = useState<HistoryRangeKey>('1h');
  const [history, setHistory] = useState<MonitoringHistoryPoint[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Container filter
  const [containerFilter, setContainerFilter] = useState('');

  // Alert log
  const [alertsLog, setAlertsLog] = useState<ServerAlertItem[]>([]);
  const [alertsOnlyActive, setAlertsOnlyActive] = useState(false);

  // Setup Guide & Settings Modals
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [installModeTab, setInstallModeTab] = useState<'auto' | 'docker' | 'systemd'>('auto');
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [settingsBundle, setSettingsBundle] = useState<MonitoringSettingsResponse | null>(null);
  const [draftSettings, setDraftSettings] = useState<MonitoringSettings | null>(null);
  const [draftSmtpPass, setDraftSmtpPass] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [sendingTestEmail, setSendingTestEmail] = useState(false);
  const [testEmailAddr, setTestEmailAddr] = useState('');
  const [rotatingToken, setRotatingToken] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const esRef = useRef<EventSource | null>(null);

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast('success', 'Buferə kopyalandı');
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      toast('error', 'Kopyalamaq mümkün olmadı');
    }
  };

  const fetchSummaryOnce = useCallback(async () => {
    try {
      const data = await monitoringApi.getSummary();
      setSummary(data);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(extractMonitoringError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchSettings = useCallback(async () => {
    try {
      const res = await monitoringApi.getSettings();
      setSettingsBundle(res);
      setDraftSettings(res.settings);
    } catch {
      // ignore if initial settings load fails
    }
  }, []);

  const fetchHistory = useCallback(async (sid: string, range: HistoryRangeKey) => {
    setLoadingHistory(true);
    try {
      const res = await monitoringApi.getServerDetail(sid, range);
      setHistory(res.history || []);
    } catch {
      // keep previous history on transient error
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  const fetchAlertsLog = useCallback(async (onlyActive: boolean) => {
    try {
      const res = await monitoringApi.listAlerts({ activeOnly: onlyActive, limit: 80 });
      setAlertsLog(res.alerts || []);
    } catch {
      // ignore
    }
  }, []);

  // Initial loads
  useEffect(() => {
    if (!isSuperAdmin) return;
    void fetchSummaryOnce();
    void fetchSettings();
    void fetchAlertsLog(false);
  }, [isSuperAdmin, fetchSummaryOnce, fetchSettings, fetchAlertsLog]);

  // Real-time SSE connection with graceful fallback polling
  useEffect(() => {
    if (!isSuperAdmin) return;
    if (livePaused) {
      if (esRef.current) {
        esRef.current.close();
        esRef.current = null;
      }
      setStreamMode('paused');
      return;
    }

    let fallbackTimer: number | null = null;
    const startPollingFallback = () => {
      setStreamMode('polling');
      if (fallbackTimer !== null) return;
      fallbackTimer = window.setInterval(() => {
        void fetchSummaryOnce();
      }, 5000);
    };

    const streamUrl = monitoringApi.getStreamUrl();
    if (streamUrl && typeof EventSource !== 'undefined') {
      try {
        const es = new EventSource(streamUrl);
        esRef.current = es;
        setStreamMode('sse');

        es.addEventListener('summary', (evt) => {
          try {
            const parsed = JSON.parse((evt as MessageEvent).data) as MonitoringSummaryResponse;
            setSummary(parsed);
            setErrorMsg(null);
            setLoading(false);
            setStreamMode('sse');
          } catch {
            // ignore malformed event
          }
        });

        es.onerror = () => {
          es.close();
          esRef.current = null;
          startPollingFallback();
        };
      } catch {
        startPollingFallback();
      }
    } else {
      startPollingFallback();
    }

    return () => {
      if (esRef.current) {
        esRef.current.close();
        esRef.current = null;
      }
      if (fallbackTimer !== null) {
        window.clearInterval(fallbackTimer);
      }
    };
  }, [isSuperAdmin, livePaused, fetchSummaryOnce]);

  // Refresh selected server history when serverId or range changes (and every 30s)
  useEffect(() => {
    if (!isSuperAdmin || !selectedServerId) return;
    void fetchHistory(selectedServerId, rangeKey);
    const id = window.setInterval(() => {
      if (!livePaused) void fetchHistory(selectedServerId, rangeKey);
    }, 30000);
    return () => window.clearInterval(id);
  }, [isSuperAdmin, selectedServerId, rangeKey, livePaused, fetchHistory]);

  // Refresh alert log when filter toggles
  useEffect(() => {
    if (!isSuperAdmin) return;
    void fetchAlertsLog(alertsOnlyActive);
  }, [isSuperAdmin, alertsOnlyActive, fetchAlertsLog]);

  const servers = useMemo(() => summary?.servers || [], [summary?.servers]);
  const selectedServer: MonitoredServer | null = useMemo(
    () => servers.find((s) => s.serverId === selectedServerId) || servers[0] || null,
    [servers, selectedServerId],
  );

  const selectedInstallCmd = useMemo(
    () => settingsBundle?.installCommands.find((c) => c.serverId === selectedServer?.serverId),
    [settingsBundle, selectedServer],
  );

  // Append live point onto the tail of short-range charts so the chart visibly breathes in real time
  const liveChartSeries = useMemo(() => {
    const base = [...history];
    if (
      selectedServer?.agentConnected &&
      selectedServer.cpu &&
      selectedServer.memory &&
      (rangeKey === '15m' || rangeKey === '1h')
    ) {
      const nowLabel = new Intl.DateTimeFormat('az-AZ', {
        timeZone: 'Asia/Baku',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(new Date());
      base.push({
        ts: summary?.generatedAt || new Date().toISOString(),
        label: nowLabel,
        cpuPct: selectedServer.cpu.percent,
        ramPct: selectedServer.memory.percent,
        diskPct: selectedServer.rootDisk?.percent || 0,
        load1m: selectedServer.cpu.load1,
        netRxKbps: selectedServer.network?.rxKbps || 0,
        netTxKbps: selectedServer.network?.txKbps || 0,
        diskReadKbps: selectedServer.diskIo?.readKbps || 0,
        diskWriteKbps: selectedServer.diskIo?.writeKbps || 0,
        httpLatencyMs: selectedServer.probe?.avgLatencyMs ?? null,
      });
    }
    return base;
  }, [history, selectedServer, rangeKey, summary?.generatedAt]);

  const filteredContainers = useMemo(() => {
    const list = selectedServer?.containers || [];
    const q = containerFilter.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.image.toLowerCase().includes(q) ||
        c.state.toLowerCase().includes(q),
    );
  }, [selectedServer, containerFilter]);

  if (!isSuperAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleProbeNow = async () => {
    setProbing(true);
    try {
      const next = await monitoringApi.probeNow();
      setSummary(next);
      void fetchAlertsLog(alertsOnlyActive);
      toast('success', 'Bütün domenlər üzrə HTTPS, TCP və SSL yoxlaması tamamlandı');
    } catch (err) {
      toast('error', extractMonitoringError(err, 'Yoxlama uğursuz oldu'));
    } finally {
      setProbing(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftSettings) return;
    setSavingSettings(true);
    try {
      const res = await monitoringApi.updateSettings({
        ...draftSettings,
        ...(draftSmtpPass.trim() ? { smtpPassword: draftSmtpPass.trim() } : {}),
      });
      setDraftSettings(res.settings);
      setDraftSmtpPass('');
      toast('success', 'Monitorinq və e-poçt xəbərdarlıq ayarları yadda saxlanıldı');
      void fetchSettings();
    } catch (err) {
      toast('error', extractMonitoringError(err, 'Ayarlar yadda saxlanılmadı'));
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSendTestEmail = async () => {
    setSendingTestEmail(true);
    try {
      const res = await monitoringApi.sendTestEmail({
        ...(testEmailAddr.trim() ? { toEmail: testEmailAddr.trim() } : {}),
        ...(draftSettings?.smtpHost ? { smtpHost: draftSettings.smtpHost } : {}),
        ...(draftSettings?.smtpPort ? { smtpPort: draftSettings.smtpPort } : {}),
        ...(draftSettings?.smtpUser ? { smtpUser: draftSettings.smtpUser } : {}),
        ...(draftSmtpPass.trim() ? { smtpPassword: draftSmtpPass.trim() } : {}),
      });
      toast('success', res.message || 'Test e-poçtu göndərildi');
    } catch (err) {
      toast('error', extractMonitoringError(err, 'Test e-poçtu göndərilmədi'));
    } finally {
      setSendingTestEmail(false);
    }
  };

  const handleRotateToken = async () => {
    if (
      !window.confirm(
        'Yeni ingest token yaradılsın? Mövcud server agentlərini yeni tokenlə yenidən quraşdırmalı olacaqsınız.',
      )
    ) {
      return;
    }
    setRotatingToken(true);
    try {
      await monitoringApi.rotateToken();
      await fetchSettings();
      toast('success', 'Yeni X-Monitor-Token yaradıldı');
    } catch (err) {
      toast('error', extractMonitoringError(err, 'Token yenilənmədi'));
    } finally {
      setRotatingToken(false);
    }
  };

  const totals = summary?.totals;

  return (
    <div className="space-y-6">
      {/* Brand Book Dark Hero Header */}
      <div className="uyol-dark-panel px-6 py-5 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-[#DDF32C] mb-1">
            <Server className="h-3.5 w-3.5" />
            UYOL İnfrastruktur & Real-Time Monitorinq (4 Server)
            <span className="text-[#737373]">•</span>
            <span className="inline-flex items-center gap-1.5 normal-case text-xs text-white">
              <span
                className={`h-2 w-2 rounded-full ${
                  streamMode === 'sse'
                    ? 'bg-emerald-400 animate-pulse'
                    : streamMode === 'polling'
                      ? 'bg-amber-400 animate-pulse'
                      : 'bg-[#737373]'
                }`}
              />
              {streamMode === 'sse'
                ? 'Canlı SSE axını (3 san)'
                : streamMode === 'polling'
                  ? 'Avto-yenilənmə (5 san)'
                  : 'Dayandırılıb'}
            </span>
          </div>
          <h2 className="text-2xl font-semibold text-white tracking-tight">
            Serverlərin Canlı Texniki Vəziyyəti
          </h2>
          <p className="text-xs sm:text-sm text-[#CCCCCC] mt-1">
            UYOL + Admin Panel, ERP (Logistics), Account (Identity Hub) və Mail serverlərinin CPU, RAM, Disk, Şəbəkə, Docker konteynerləri, SSL və kritik e-poçt bildirişləri.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setLivePaused((v) => !v)}
          >
            {livePaused ? (
              <>
                <Play className="h-3.5 w-3.5 mr-1.5" />
                Davam et
              </>
            ) : (
              <>
                <Pause className="h-3.5 w-3.5 mr-1.5" />
                Dayandır
              </>
            )}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            isLoading={probing}
            onClick={() => void handleProbeNow()}
          >
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
            İndi Yoxla (SSL/HTTP)
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              void fetchSettings();
              setSettingsModalOpen(true);
            }}
          >
            <Settings className="h-3.5 w-3.5 mr-1.5" />
            Ayarlar & E-poçt
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              void fetchSettings();
              setInstallModalOpen(true);
            }}
          >
            <Terminal className="h-4 w-4 mr-1.5" />
            Agent Quraşdır (4 Server)
          </Button>
        </div>
      </div>

      {/* Error Banner */}
      {errorMsg && (
        <Card className="p-4 border border-red-300 dark:border-red-500/40 bg-red-50/70 dark:bg-red-950/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2 text-xs sm:text-sm text-red-800 dark:text-red-300">
            <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
          <Button size="sm" variant="outline" onClick={() => void fetchSummaryOnce()}>
            Yenidən yoxla
          </Button>
        </Card>
      )}

      {/* 4 Global KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-[#666666] dark:text-[#A3A3A3]">Onlayn Server Agentləri</p>
            {loading ? (
              <Skeleton className="h-8 w-20 mt-1" />
            ) : (
              <p className="text-2xl font-bold text-[#1E1E1E] dark:text-[#F2F2F2] mt-1">
                {totals?.agentsOnline ?? 0} / {totals?.serversTotal ?? 4}
              </p>
            )}
            <p className="text-[11px] text-[#8C8C8C] mt-0.5">5s real-time telemetriya</p>
          </div>
          <div className="h-11 w-11 rounded-[12px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center shrink-0">
            <Server className="h-5 w-5" />
          </div>
        </Card>

        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-[#666666] dark:text-[#A3A3A3]">Docker Konteynerləri</p>
            {loading ? (
              <Skeleton className="h-8 w-20 mt-1" />
            ) : (
              <p className="text-2xl font-bold text-[#1E1E1E] dark:text-[#F2F2F2] mt-1">
                {totals?.containersRunning ?? 0} / {totals?.containersTotal ?? 0}
              </p>
            )}
            <p className="text-[11px] text-[#8C8C8C] mt-0.5">Bütün 4 server üzrə aktiv</p>
          </div>
          <div className="h-11 w-11 rounded-[12px] bg-[#DDF32C] text-[#1E1E1E] flex items-center justify-center shrink-0">
            <Box className="h-5 w-5" />
          </div>
        </Card>

        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-[#666666] dark:text-[#A3A3A3]">Aktiv Xəbərdarlıqlar</p>
            {loading ? (
              <Skeleton className="h-8 w-20 mt-1" />
            ) : (
              <p
                className={`text-2xl font-bold mt-1 ${
                  (totals?.criticalAlerts ?? 0) > 0
                    ? 'text-red-600 dark:text-red-400'
                    : (totals?.warningAlerts ?? 0) > 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {totals?.activeAlerts ?? 0}
              </p>
            )}
            <p className="text-[11px] text-[#8C8C8C] mt-0.5">
              {totals?.criticalAlerts ?? 0} kritik · {totals?.warningAlerts ?? 0} xəbərdarlıq
            </p>
          </div>
          <div className="h-11 w-11 rounded-[12px] bg-[#F2F2F7] dark:bg-[#2E2E2E] text-[#1E1E1E] dark:text-[#DDF32C] flex items-center justify-center shrink-0">
            <AlertTriangle className="h-5 w-5" />
          </div>
        </Card>

        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-[#666666] dark:text-[#A3A3A3]">Orta HTTPS Cavab</p>
            {loading ? (
              <Skeleton className="h-8 w-20 mt-1" />
            ) : (
              <p className="text-2xl font-bold text-[#1E1E1E] dark:text-[#F2F2F2] mt-1">
                {totals?.avgHttpLatencyMs != null ? `${totals.avgHttpLatencyMs} ms` : '—'}
              </p>
            )}
            <p className="text-[11px] text-[#8C8C8C] mt-0.5">
              Son yenilənmə: {summary?.generatedAt ? formatBakuDateTime(summary.generatedAt) : '—'}
            </p>
          </div>
          <div className="h-11 w-11 rounded-[12px] bg-[#F2F2F7] dark:bg-[#2E2E2E] text-[#1E1E1E] dark:text-[#DDF32C] flex items-center justify-center shrink-0">
            <Activity className="h-5 w-5" />
          </div>
        </Card>
      </div>

      {/* Active Critical/Warning Alerts Strip */}
      {summary && summary.activeAlerts.length > 0 && (
        <Card className="p-4 border-l-4 border-l-red-500 bg-red-50/60 dark:bg-red-950/20 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wide text-red-700 dark:text-red-300 flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4" />
              Aktiv Xəbərdarlıqlar ({summary.activeAlerts.length})
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {summary.activeAlerts.slice(0, 6).map((al) => (
              <button
                key={al.id}
                type="button"
                onClick={() => setSelectedServerId(al.serverId)}
                className="text-left p-2.5 rounded-[10px] bg-[#FCFCFC] dark:bg-[#1E1E1E] border border-red-200 dark:border-red-500/30 hover:border-red-400 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#1E1E1E] dark:text-[#F2F2F2] truncate">
                    {al.title}
                  </span>
                  <Badge variant={al.severity === 'critical' ? 'danger' : 'warning'}>
                    {al.severity === 'critical' ? 'Kritik' : 'Xəbərdarlıq'}
                  </Badge>
                </div>
                <p className="text-[11px] text-[#666666] dark:text-[#A3A3A3] mt-0.5 line-clamp-1">
                  {al.message}
                </p>
              </button>
            ))}
          </div>
        </Card>
      )}

      {/* 4 Server Master Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {loading
          ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-56 rounded-[14px]" />)
          : servers.map((srv) => {
              const stMeta = STATUS_META[srv.status] || STATUS_META.awaiting_agent;
              const isSelected = srv.serverId === selectedServer?.serverId;
              const cpuPct = srv.cpu?.percent ?? 0;
              const ramPct = srv.memory?.percent ?? 0;
              const diskPct = srv.rootDisk?.percent ?? 0;
              const sslDays = srv.probe?.ssl?.daysLeft;

              return (
                <button
                  key={srv.serverId}
                  type="button"
                  onClick={() => setSelectedServerId(srv.serverId)}
                  className={`text-left p-4 rounded-[14px] border transition-all bg-[#FCFCFC] dark:bg-[#222222] space-y-3.5 ${
                    isSelected
                      ? 'border-[#1E1E1E] dark:border-[#DDF32C] ring-2 ring-[#DDF32C]/80 shadow-md'
                      : 'border-[#E6E6E6] dark:border-[#333333] hover:border-[#BDBDBD] dark:hover:border-[#4A4A4A]'
                  }`}
                >
                  {/* Card Top */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2.5 w-2.5 rounded-full shrink-0 ${stMeta.dot} ${
                            srv.agentConnected ? 'animate-pulse' : ''
                          }`}
                        />
                        <h3 className="text-sm font-bold text-[#1E1E1E] dark:text-[#F2F2F2] truncate">
                          {srv.name}
                        </h3>
                      </div>
                      <p className="text-[11px] font-mono text-[#737373] truncate mt-0.5">
                        {srv.primaryDomain || srv.serverId}
                      </p>
                    </div>
                    <Badge variant={stMeta.badge} className="shrink-0 text-[10px]">
                      {stMeta.label}
                    </Badge>
                  </div>

                  {/* Resource Progress Bars */}
                  {srv.cpu && srv.memory ? (
                    <div className="space-y-2">
                      {[
                        { label: 'CPU', pct: cpuPct, sub: `${srv.cpu.cores} nüvə · L:${srv.cpu.load1}` },
                        {
                          label: 'RAM',
                          pct: ramPct,
                          sub: `${formatMbToGb(srv.memory.usedMb)} / ${formatMbToGb(srv.memory.totalMb)}`,
                        },
                        {
                          label: 'Disk',
                          pct: diskPct,
                          sub: srv.rootDisk
                            ? `${srv.rootDisk.usedGb}/${srv.rootDisk.totalGb} GB`
                            : '—',
                        },
                      ].map((bar) => (
                        <div key={bar.label} className="space-y-0.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-[#333333] dark:text-[#E6E6E6]">
                              {bar.label}{' '}
                              <span className="font-normal text-[#737373]">({bar.sub})</span>
                            </span>
                            <span className="font-mono font-bold text-[#1E1E1E] dark:text-[#F2F2F2]">
                              {bar.pct.toFixed(1)}%
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-[#E6E6E6] dark:bg-[#333333] overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${barColor(bar.pct)}`}
                              style={{ width: `${Math.min(100, Math.max(2, bar.pct))}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="py-3 px-3 rounded-[10px] bg-[#F2F2F7] dark:bg-[#1E1E1E] text-[11px] text-[#666666] dark:text-[#A3A3A3]">
                      Agent hələ qoşulmayıb — xarici HTTPS & SSL monitorinqi aktivdir.
                    </div>
                  )}

                  {/* Footer Pills */}
                  <div className="pt-2 border-t border-[#E6E6E6] dark:border-[#333333] flex flex-wrap items-center justify-between gap-1.5 text-[10px] text-[#666666] dark:text-[#A3A3A3]">
                    <span className="inline-flex items-center gap-1">
                      <Globe className="h-3 w-3" />
                      {srv.probe?.avgLatencyMs != null ? `${srv.probe.avgLatencyMs} ms` : '—'}
                    </span>
                    {typeof sslDays === 'number' && (
                      <span
                        className={`inline-flex items-center gap-0.5 font-semibold ${
                          sslDays <= 14 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        <Lock className="h-3 w-3" />
                        SSL {sslDays}g
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <Box className="h-3 w-3" />
                      {srv.containersRunning}/{srv.containersTotal}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {srv.lastSeenSecondsAgo != null ? `${srv.lastSeenSecondsAgo}s` : '—'}
                    </span>
                  </div>
                </button>
              );
            })}
      </div>

      {/* Selected Server Deep-Dive Telemetry */}
      {selectedServer && (
        <div className="space-y-5">
          {/* Server Detail Header + Time Range Selector */}
          <Card className="p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-bold text-[#1E1E1E] dark:text-[#F2F2F2]">
                    {selectedServer.name}
                  </h3>
                  <Badge variant={STATUS_META[selectedServer.status]?.badge || 'slate'}>
                    {STATUS_META[selectedServer.status]?.label}
                  </Badge>
                  {selectedServer.host?.mode && (
                    <Badge variant="info">
                      Agent: {selectedServer.host.mode} v{selectedServer.host.agentVersion}
                    </Badge>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#666666] dark:text-[#A3A3A3] mt-1">
                  <span>
                    Host: <strong className="font-mono">{selectedServer.host?.hostname || '—'}</strong>
                  </span>
                  <span>
                    IP: <strong className="font-mono">{selectedServer.host?.ip || '—'}</strong>
                  </span>
                  <span>OS: {selectedServer.host?.os || '—'}</span>
                  <span>Uptime: {formatUptime(selectedServer.host?.uptimeSeconds)}</span>
                  {selectedServer.network && (
                    <span>
                      TCP: <strong>{selectedServer.network.tcpEstablished}</strong> EST /{' '}
                      {selectedServer.network.tcpTimeWait} TW
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {RANGE_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setRangeKey(opt.key)}
                    className={`px-3 py-1.5 rounded-[10px] text-xs font-semibold transition-colors ${
                      rangeKey === opt.key
                        ? 'bg-[#DDF32C] text-[#1E1E1E]'
                        : 'bg-[#F2F2F7] dark:bg-[#262626] text-[#3A3A3A] dark:text-[#CCCCCC] hover:bg-[#E6E6E6] dark:hover:bg-[#333333]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Quick inline install banner if agent not connected yet */}
            {!selectedServer.agentConnected && selectedInstallCmd && (
              <div className="p-4 rounded-[12px] bg-[#1E1E1E] text-white border border-[#DDF32C] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#DDF32C]">
                    <Terminal className="h-4 w-4" />
                    «{selectedServer.name}» serverinə agent qoşmaq üçün SSH-da bu 1 əmri işlədin (Avto Docker/systemd):
                  </div>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => copyText(selectedInstallCmd.autoCommand, `quick-${selectedServer.serverId}`)}
                  >
                    {copiedKey === `quick-${selectedServer.serverId}` ? (
                      <>
                        <Check className="h-3.5 w-3.5 mr-1" />
                        Kopyalandı
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 mr-1" />
                        Əmri Kopyala
                      </>
                    )}
                  </Button>
                </div>
                <pre className="p-2.5 rounded-[8px] bg-black/50 text-[11px] font-mono text-[#E6E6E6] overflow-x-auto">
                  {selectedInstallCmd.autoCommand}
                </pre>
              </div>
            )}

            {/* Real-Time Historical Charts (7-Day Support) */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {/* Chart 1: CPU & RAM % */}
              <div className="p-4 rounded-[12px] border border-[#E6E6E6] dark:border-[#333333] bg-[#F7F7FA] dark:bg-[#1E1E1E]">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-[#333333] dark:text-[#E6E6E6] flex items-center gap-1.5">
                    <Cpu className="h-3.5 w-3.5" />
                    CPU & RAM İstifadəsi (%)
                  </h4>
                  {loadingHistory && <span className="text-[11px] text-[#737373]">Yüklənir...</span>}
                </div>
                {liveChartSeries.length === 0 ? (
                  <div className="h-56 flex items-center justify-center text-xs text-[#737373]">
                    Agent qoşulduqdan sonra real-time və 7 günlük qrafiklər burada yaranacaq.
                  </div>
                ) : (
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={liveChartSeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#33333325" />
                        <XAxis dataKey="label" tick={{ fontSize: 10 }} minTickGap={24} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} unit="%" />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Area
                          type="monotone"
                          dataKey="cpuPct"
                          name="CPU %"
                          stroke="#10B981"
                          fill="#10B981"
                          fillOpacity={0.18}
                          strokeWidth={2}
                          isAnimationActive={false}
                        />
                        <Area
                          type="monotone"
                          dataKey="ramPct"
                          name="RAM %"
                          stroke="#3B82F6"
                          fill="#3B82F6"
                          fillOpacity={0.16}
                          strokeWidth={2}
                          isAnimationActive={false}
                        />
                        <Area
                          type="monotone"
                          dataKey="diskPct"
                          name="Disk %"
                          stroke="#F59E0B"
                          fill="#F59E0B"
                          fillOpacity={0.08}
                          strokeWidth={1.5}
                          isAnimationActive={false}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              {/* Chart 2: Network & Disk IO */}
              <div className="p-4 rounded-[12px] border border-[#E6E6E6] dark:border-[#333333] bg-[#F7F7FA] dark:bg-[#1E1E1E]">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-[#333333] dark:text-[#E6E6E6] flex items-center gap-1.5">
                    <Network className="h-3.5 w-3.5" />
                    Şəbəkə (RX / TX) & Disk I/O (KB/s)
                  </h4>
                  {selectedServer.network && (
                    <span className="text-[11px] font-mono text-[#737373]">
                      ↓ {formatKbps(selectedServer.network.rxKbps)} · ↑{' '}
                      {formatKbps(selectedServer.network.txKbps)}
                    </span>
                  )}
                </div>
                {liveChartSeries.length === 0 ? (
                  <div className="h-56 flex items-center justify-center text-xs text-[#737373]">
                    Tarixçə məlumatı gözlənilir...
                  </div>
                ) : (
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={liveChartSeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#33333325" />
                        <XAxis dataKey="label" tick={{ fontSize: 10 }} minTickGap={24} />
                        <YAxis tick={{ fontSize: 10 }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Line
                          type="monotone"
                          dataKey="netRxKbps"
                          name="Net RX (KB/s)"
                          stroke="#10B981"
                          strokeWidth={2}
                          dot={false}
                          isAnimationActive={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="netTxKbps"
                          name="Net TX (KB/s)"
                          stroke="#8B5CF6"
                          strokeWidth={2}
                          dot={false}
                          isAnimationActive={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="diskWriteKbps"
                          name="Disk Write (KB/s)"
                          stroke="#F59E0B"
                          strokeWidth={1.5}
                          dot={false}
                          isAnimationActive={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>
          </Card>

          {/* Per-Core CPU & Disk Partitions */}
          {(selectedServer.cpu || selectedServer.disks.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Per-Core CPU & Memory Breakdown */}
              <Card className="p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold text-[#1E1E1E] dark:text-[#F2F2F2] flex items-center gap-2">
                    <Cpu className="h-4 w-4" />
                    CPU Nüvələri & Yaddaş Detalları
                  </h4>
                  {selectedServer.cpu && (
                    <span className="text-xs font-mono text-[#737373]">
                      Load: {selectedServer.cpu.load1} / {selectedServer.cpu.load5} /{' '}
                      {selectedServer.cpu.load15}
                    </span>
                  )}
                </div>

                {selectedServer.cpu && selectedServer.cpu.perCore.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {selectedServer.cpu.perCore.map((val, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-[10px] bg-[#F7F7FA] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#333333] space-y-1"
                      >
                        <div className="flex justify-between text-[11px]">
                          <span className="text-[#737373]">Core {idx}</span>
                          <span className="font-mono font-semibold">{val.toFixed(0)}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#E6E6E6] dark:bg-[#333333] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${barColor(val)}`}
                            style={{ width: `${Math.min(100, Math.max(2, val))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {selectedServer.memory && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-[#E6E6E6] dark:border-[#333333] text-xs">
                    <div className="p-2.5 rounded-[10px] bg-[#F7F7FA] dark:bg-[#1E1E1E]">
                      <span className="text-[10px] text-[#737373] block">İstifadə</span>
                      <strong>{formatMbToGb(selectedServer.memory.usedMb)}</strong>
                    </div>
                    <div className="p-2.5 rounded-[10px] bg-[#F7F7FA] dark:bg-[#1E1E1E]">
                      <span className="text-[10px] text-[#737373] block">Əlçatan</span>
                      <strong>{formatMbToGb(selectedServer.memory.availableMb)}</strong>
                    </div>
                    <div className="p-2.5 rounded-[10px] bg-[#F7F7FA] dark:bg-[#1E1E1E]">
                      <span className="text-[10px] text-[#737373] block">Cache/Buf</span>
                      <strong>{formatMbToGb(selectedServer.memory.cachedMb)}</strong>
                    </div>
                    <div className="p-2.5 rounded-[10px] bg-[#F7F7FA] dark:bg-[#1E1E1E]">
                      <span className="text-[10px] text-[#737373] block">Swap</span>
                      <strong>
                        {selectedServer.memory.swapTotalMb > 0
                          ? `${selectedServer.memory.swapPercent}%`
                          : 'Yoxdur'}
                      </strong>
                    </div>
                  </div>
                )}
              </Card>

              {/* Disk Partitions */}
              <Card className="p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold text-[#1E1E1E] dark:text-[#F2F2F2] flex items-center gap-2">
                    <HardDrive className="h-4 w-4" />
                    Disk Bölmələri & I/O
                  </h4>
                  {selectedServer.diskIo && (
                    <span className="text-xs font-mono text-[#737373]">
                      R: {formatKbps(selectedServer.diskIo.readKbps)} · W:{' '}
                      {formatKbps(selectedServer.diskIo.writeKbps)}
                    </span>
                  )}
                </div>

                {selectedServer.disks.length === 0 ? (
                  <p className="text-xs text-[#737373]">Disk məlumatı hələ daxil olmayıb.</p>
                ) : (
                  <div className="space-y-2.5">
                    {selectedServer.disks.map((d) => (
                      <div
                        key={d.mount}
                        className="p-3 rounded-[10px] bg-[#F7F7FA] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#333333] space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            <code className="font-mono font-bold text-[#1E1E1E] dark:text-[#DDF32C]">
                              {d.mount}
                            </code>
                            <span className="text-[11px] text-[#737373]">
                              {d.device} ({d.fsType})
                            </span>
                          </div>
                          <span className="font-mono text-xs font-semibold">
                            {d.usedGb} / {d.totalGb} GB ({d.percent}%)
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#E6E6E6] dark:bg-[#333333] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${barColor(d.percent)}`}
                            style={{ width: `${Math.min(100, Math.max(2, d.percent))}%` }}
                          />
                        </div>
                        <div className="flex justify-between text-[10px] text-[#737373]">
                          <span>Boş yer: {d.freeGb} GB</span>
                          <span>Inode istifadəsi: {d.inodePercent}%</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* Docker Containers Table */}
          <Card className="p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-[#1E1E1E] dark:text-[#F2F2F2] flex items-center gap-2">
                  <Box className="h-4 w-4" />
                  Docker Konteynerləri ({selectedServer.containersRunning} /{' '}
                  {selectedServer.containersTotal} aktiv)
                </h4>
                <p className="text-xs text-[#666666] dark:text-[#A3A3A3]">
                  Canlı CPU, RAM, sağlamlıq və restart sayğacı (read-only docker.sock)
                </p>
              </div>
              <input
                type="text"
                value={containerFilter}
                onChange={(e) => setContainerFilter(e.target.value)}
                placeholder="Konteyner adı və ya image axtar..."
                className="h-9 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs w-full sm:w-64"
              />
            </div>

            {filteredContainers.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#737373] border border-dashed border-[#E6E6E6] dark:border-[#333333] rounded-[10px]">
                {selectedServer.containers.length === 0
                  ? 'Bu serverdə Docker konteyneri tapılmadı və ya agent hələ qoşulmayıb.'
                  : 'Axtarışa uyğun konteyner tapılmadı.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E6E6E6] dark:border-[#333333] text-[11px] uppercase text-[#737373]">
                      <th className="py-2 pr-3">Konteyner</th>
                      <th className="py-2 pr-3">Status & Sağlamlıq</th>
                      <th className="py-2 pr-3">CPU</th>
                      <th className="py-2 pr-3">RAM</th>
                      <th className="py-2 pr-3">Restart</th>
                      <th className="py-2">Portlar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
                    {filteredContainers.map((c) => {
                      const isBad =
                        c.state !== 'running' || c.health === 'unhealthy';
                      return (
                        <tr
                          key={c.id}
                          className={isBad ? 'bg-red-500/5' : 'hover:bg-[#F2F2F7]/50 dark:hover:bg-[#1E1E1E]/40'}
                        >
                          <td className="py-2.5 pr-3">
                            <p className="font-semibold text-[#1E1E1E] dark:text-[#F2F2F2]">
                              {c.name}
                            </p>
                            <p className="text-[10px] font-mono text-[#737373] truncate max-w-[240px]">
                              {c.image}
                            </p>
                          </td>
                          <td className="py-2.5 pr-3">
                            <div className="flex flex-wrap items-center gap-1">
                              <Badge
                                variant={
                                  c.state === 'running'
                                    ? 'success'
                                    : c.state === 'restarting'
                                      ? 'warning'
                                      : 'danger'
                                }
                                className="text-[10px]"
                              >
                                {c.state}
                              </Badge>
                              {c.health && c.health !== 'none' && (
                                <Badge
                                  variant={c.health === 'healthy' ? 'success' : 'danger'}
                                  className="text-[10px]"
                                >
                                  {c.health}
                                </Badge>
                              )}
                            </div>
                            <p className="text-[10px] text-[#737373] mt-0.5">{c.status}</p>
                          </td>
                          <td className="py-2.5 pr-3 font-mono font-semibold">
                            {c.cpuPercent.toFixed(1)}%
                          </td>
                          <td className="py-2.5 pr-3 font-mono">
                            {formatMbToGb(c.ramMb)}
                            {c.ramPercent > 0 && (
                              <span className="text-[#737373]"> ({c.ramPercent}%)</span>
                            )}
                          </td>
                          <td className="py-2.5 pr-3">
                            <Badge variant={c.restartCount > 0 ? 'warning' : 'slate'} className="text-[10px]">
                              {c.restartCount}
                            </Badge>
                          </td>
                          <td className="py-2.5 font-mono text-[11px] text-[#666666] dark:text-[#A3A3A3]">
                            {c.ports || '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Bottom 2 Columns: External HTTPS/SSL Probes + Top Processes */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* External HTTPS, TCP & SSL Checks */}
            <Card className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-[#1E1E1E] dark:text-[#F2F2F2] flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4" />
                  Xarici HTTPS, Port & SSL Yoxlamaları
                </h4>
                {selectedServer.probe?.ssl?.daysLeft != null && (
                  <Badge
                    variant={
                      selectedServer.probe.ssl.daysLeft <= 5
                        ? 'danger'
                        : selectedServer.probe.ssl.daysLeft <= 14
                          ? 'warning'
                          : 'success'
                    }
                  >
                    SSL: {selectedServer.probe.ssl.daysLeft} gün qalıb
                  </Badge>
                )}
              </div>

              <div className="space-y-2">
                {(selectedServer.probe?.endpoints || []).map((ep) => (
                  <div
                    key={ep.url}
                    className="p-3 rounded-[10px] bg-[#F7F7FA] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#333333] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#1E1E1E] dark:text-[#F2F2F2]">
                        {ep.label}
                      </p>
                      <p className="text-[11px] font-mono text-[#737373] truncate">{ep.url}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {ep.latencyMs != null && (
                        <span className="text-xs font-mono text-[#666666] dark:text-[#CCCCCC]">
                          {ep.latencyMs} ms
                        </span>
                      )}
                      <Badge variant={ep.ok ? 'success' : 'danger'}>
                        {ep.ok ? `HTTP ${ep.statusCode}` : ep.error || 'Xəta'}
                      </Badge>
                    </div>
                  </div>
                ))}

                {(selectedServer.probe?.tcpPorts || []).map((tp) => (
                  <div
                    key={`${tp.host}:${tp.port}`}
                    className="p-3 rounded-[10px] bg-[#F7F7FA] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#333333] flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="text-xs font-semibold text-[#1E1E1E] dark:text-[#F2F2F2]">
                        {tp.label}
                      </p>
                      <p className="text-[11px] font-mono text-[#737373]">
                        {tp.host}:{tp.port}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {tp.latencyMs != null && (
                        <span className="text-xs font-mono">{tp.latencyMs} ms</span>
                      )}
                      <Badge variant={tp.ok ? 'success' : 'danger'}>
                        {tp.ok ? 'Açıq' : 'Əlçatmaz'}
                      </Badge>
                    </div>
                  </div>
                ))}

                {selectedServer.services.length > 0 && (
                  <div className="pt-2 border-t border-[#E6E6E6] dark:border-[#333333] flex flex-wrap gap-1.5">
                    {selectedServer.services.map((svc) => (
                      <Badge
                        key={svc.name}
                        variant={svc.status === 'active' ? 'success' : 'danger'}
                        className="text-[11px]"
                      >
                        {svc.name}: {svc.status}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            </Card>

            {/* Top Processes */}
            <Card className="p-5 space-y-3">
              <h4 className="text-sm font-semibold text-[#1E1E1E] dark:text-[#F2F2F2] flex items-center gap-2">
                <MemoryStick className="h-4 w-4" />
                Ən Çox Resurs İstifadə Edən Proseslər
              </h4>
              {selectedServer.processes.length === 0 ? (
                <p className="text-xs text-[#737373]">Proses məlumatı hələ daxil olmayıb.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E6E6E6] dark:border-[#333333] text-[11px] uppercase text-[#737373]">
                        <th className="py-1.5 pr-2">PID</th>
                        <th className="py-1.5 pr-2">Proses</th>
                        <th className="py-1.5 pr-2 text-right">CPU %</th>
                        <th className="py-1.5 text-right">RAM</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
                      {selectedServer.processes.map((p) => (
                        <tr key={p.pid}>
                          <td className="py-2 pr-2 font-mono text-[#737373]">{p.pid}</td>
                          <td className="py-2 pr-2 font-semibold text-[#1E1E1E] dark:text-[#F2F2F2]">
                            {p.name}
                          </td>
                          <td className="py-2 pr-2 text-right font-mono">{p.cpuPercent.toFixed(1)}%</td>
                          <td className="py-2 text-right font-mono">
                            {formatMbToGb(p.ramMb)} ({p.ramPercent}%)
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      {/* Alert History Log */}
      <Card className="p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold text-[#1E1E1E] dark:text-[#F2F2F2] flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" />
              Xəbərdarlıq Tarixçəsi ({alertsLog.length})
            </h4>
            <p className="text-xs text-[#666666] dark:text-[#A3A3A3]">
              Kritik hadisələr avtomatik olaraq təyin edilmiş e-poçtlara göndərilir.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAlertsOnlyActive((v) => !v)}
              className={`px-3 py-1.5 rounded-[10px] text-xs font-semibold border ${
                alertsOnlyActive
                  ? 'bg-[#1E1E1E] text-[#DDF32C] border-[#1E1E1E]'
                  : 'bg-[#FCFCFC] dark:bg-[#262626] border-[#E6E6E6] dark:border-[#333333] text-[#3A3A3A] dark:text-[#CCCCCC]'
              }`}
            >
              Yalnız aktivlər
            </button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void fetchAlertsLog(alertsOnlyActive)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {alertsLog.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#737373] border border-dashed border-[#E6E6E6] dark:border-[#333333] rounded-[10px] flex flex-col items-center gap-1.5">
            <CheckCircle2 className="h-6 w-6 text-emerald-500" />
            <span>Hazırda qeydə alınmış xəbərdarlıq yoxdur.</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E6E6E6] dark:border-[#333333] text-[11px] uppercase text-[#737373]">
                  <th className="py-2 pr-3">Server</th>
                  <th className="py-2 pr-3">Səviyyə</th>
                  <th className="py-2 pr-3">Hadisə</th>
                  <th className="py-2 pr-3">E-poçt</th>
                  <th className="py-2 pr-3">Başladı</th>
                  <th className="py-2">Vəziyyət</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
                {alertsLog.map((al) => (
                  <tr key={al.id}>
                    <td className="py-2.5 pr-3 font-mono font-semibold">{al.serverId}</td>
                    <td className="py-2.5 pr-3">
                      <Badge variant={al.severity === 'critical' ? 'danger' : 'warning'}>
                        {al.severity === 'critical' ? 'Kritik' : 'Xəbərdarlıq'}
                      </Badge>
                    </td>
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-[#1E1E1E] dark:text-[#F2F2F2]">{al.title}</p>
                      <p className="text-[11px] text-[#737373]">{al.message}</p>
                    </td>
                    <td className="py-2.5 pr-3">
                      {al.emailSent ? (
                        <Badge variant="info" className="gap-1">
                          <Mail className="h-3 w-3" />
                          Göndərildi
                        </Badge>
                      ) : (
                        <span className="text-[#8C8C8C]">—</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-[#666666] dark:text-[#A3A3A3]">
                      {formatBakuDateTime(al.startedAt)}
                    </td>
                    <td className="py-2.5">
                      {al.isActive ? (
                        <Badge variant="danger">Aktiv</Badge>
                      ) : (
                        <Badge variant="success">
                          Həll olundu ({formatBakuDateTime(al.resolvedAt)})
                        </Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* AGENT INSTALL GUIDE MODAL (4 SERVERS — AUTO / DOCKER / SYSTEMD) */}
      {installModalOpen && settingsBundle && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1E1E1E]/65 backdrop-blur-xs"
          onClick={() => setInstallModalOpen(false)}
        >
          <div
            className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-[16px] bg-[#FCFCFC] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#333333] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 bg-[#1E1E1E] text-white border-b border-[#333333]">
              <div>
                <div className="flex items-center gap-2">
                  <Terminal className="h-5 w-5 text-[#DDF32C]" />
                  <h3 className="text-base font-semibold">
                    4 Serverdə Real-Time Agent Quraşdırılması (v{settingsBundle.agentVersion})
                  </h3>
                </div>
                <p className="text-xs text-[#CCCCCC] mt-0.5">
                  Heç bir port açılmır, bütün mount-lar read-only (:ro) rejimindədir, sıfır pip asılılığı.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInstallModalOpen(false)}
                className="p-1.5 rounded-[8px] text-[#CCCCCC] hover:text-white hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 support-scroller">
              {/* Mode Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { key: 'auto', label: 'Avtomatik (Docker varsa Docker, yoxsa systemd)' },
                      { key: 'docker', label: 'Yalnız Docker (Read-Only)' },
                      { key: 'systemd', label: 'Yalnız systemd (Python 3)' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => setInstallModeTab(m.key)}
                      className={`px-3 py-1.5 rounded-[10px] text-xs font-semibold ${
                        installModeTab === m.key
                          ? 'bg-[#DDF32C] text-[#1E1E1E]'
                          : 'bg-[#F2F2F7] dark:bg-[#262626] text-[#3A3A3A] dark:text-[#CCCCCC]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                {!settingsBundle.tokenManagedByEnv && (
                  <Button
                    size="sm"
                    variant="outline"
                    isLoading={rotatingToken}
                    onClick={() => void handleRotateToken()}
                  >
                    <RefreshCw className="h-3.5 w-3.5 mr-1" />
                    Tokeni Yenilə
                  </Button>
                )}
              </div>

              {/* 4 Server Commands */}
              <div className="space-y-3">
                {settingsBundle.installCommands.map((item) => {
                  const cmd =
                    installModeTab === 'docker'
                      ? item.dockerCommand
                      : installModeTab === 'systemd'
                        ? item.systemdCommand
                        : item.autoCommand;
                  const liveSrv = servers.find((s) => s.serverId === item.serverId);

                  return (
                    <div
                      key={item.serverId}
                      className="p-4 rounded-[12px] border border-[#E6E6E6] dark:border-[#333333] bg-[#F7F7FA] dark:bg-[#262626] space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-[#1E1E1E] dark:text-[#F2F2F2]">
                            {item.name}
                          </span>
                          <code className="text-xs font-mono text-[#737373]">
                            {item.primaryDomain}
                          </code>
                          {liveSrv?.agentConnected && <Badge variant="success">Qoşulub</Badge>}
                        </div>
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => copyText(cmd, `cmd-${item.serverId}`)}
                        >
                          {copiedKey === `cmd-${item.serverId}` ? (
                            <>
                              <Check className="h-3.5 w-3.5 mr-1" />
                              Kopyalandı
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5 mr-1" />
                              Kopyala
                            </>
                          )}
                        </Button>
                      </div>
                      <pre className="p-3 rounded-[10px] bg-[#1E1E1E] text-[#DDF32C] text-[11px] font-mono overflow-x-auto">
                        {cmd}
                      </pre>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ALERT & CRITICAL EMAIL SETTINGS MODAL */}
      {settingsModalOpen && draftSettings && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1E1E1E]/65 backdrop-blur-xs"
          onClick={() => {
            if (!savingSettings) setSettingsModalOpen(false);
          }}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-[16px] bg-[#FCFCFC] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#333333] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 bg-[#1E1E1E] text-white border-b border-[#333333]">
              <div className="flex items-center gap-2">
                <Mail className="h-5 w-5 text-[#DDF32C]" />
                <h3 className="text-base font-semibold">
                  Xəbərdarlıq Hədləri & Kritik E-poçt Bildirişləri
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSettingsModalOpen(false)}
                className="p-1.5 rounded-[8px] text-[#CCCCCC] hover:text-white hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveSettings}
              className="flex-1 overflow-y-auto p-5 space-y-4 support-scroller"
            >
              <label className="flex items-center gap-2.5 p-3 rounded-[10px] bg-[#F7F7FA] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] cursor-pointer text-xs sm:text-sm">
                <input
                  type="checkbox"
                  checked={draftSettings.emailAlertsEnabled}
                  onChange={(e) =>
                    setDraftSettings({ ...draftSettings, emailAlertsEnabled: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-[#1E1E1E] dark:accent-[#DDF32C]"
                />
                <span>
                  <strong>Kritik xəbərdarlıqlarda avtomatik e-poçt göndər</strong> (server offline,
                  disk kritik dolu, konteyner dayandı, SSL &le; 5 gün)
                </span>
              </label>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  Alıcı E-poçt Ünvanları (vergüllə ayırın)
                </label>
                <input
                  type="text"
                  value={draftSettings.alertEmails}
                  onChange={(e) =>
                    setDraftSettings({ ...draftSettings, alertEmails: e.target.value })
                  }
                  placeholder="aliyevnariman@uyol.app, admin@uyol.app"
                  className="w-full px-3.5 py-2 text-sm rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#262626]"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold mb-1">CPU Xəbərdarlıq (%)</label>
                  <input
                    type="number"
                    value={draftSettings.cpuWarn}
                    onChange={(e) =>
                      setDraftSettings({ ...draftSettings, cpuWarn: Number(e.target.value) })
                    }
                    className="w-full px-3 py-1.5 text-sm rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#262626]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1">CPU Kritik (%)</label>
                  <input
                    type="number"
                    value={draftSettings.cpuCrit}
                    onChange={(e) =>
                      setDraftSettings({ ...draftSettings, cpuCrit: Number(e.target.value) })
                    }
                    className="w-full px-3 py-1.5 text-sm rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#262626]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Offline müddəti (san)</label>
                  <input
                    type="number"
                    value={draftSettings.offlineSeconds}
                    onChange={(e) =>
                      setDraftSettings({ ...draftSettings, offlineSeconds: Number(e.target.value) })
                    }
                    className="w-full px-3 py-1.5 text-sm rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#262626]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1">RAM Xəbərdarlıq (%)</label>
                  <input
                    type="number"
                    value={draftSettings.ramWarn}
                    onChange={(e) =>
                      setDraftSettings({ ...draftSettings, ramWarn: Number(e.target.value) })
                    }
                    className="w-full px-3 py-1.5 text-sm rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#262626]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1">RAM Kritik (%)</label>
                  <input
                    type="number"
                    value={draftSettings.ramCrit}
                    onChange={(e) =>
                      setDraftSettings({ ...draftSettings, ramCrit: Number(e.target.value) })
                    }
                    className="w-full px-3 py-1.5 text-sm rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#262626]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Disk Kritik (%)</label>
                  <input
                    type="number"
                    value={draftSettings.diskCrit}
                    onChange={(e) =>
                      setDraftSettings({ ...draftSettings, diskCrit: Number(e.target.value) })
                    }
                    className="w-full px-3 py-1.5 text-sm rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#262626]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Disk Xəbərdarlıq (%)</label>
                  <input
                    type="number"
                    value={draftSettings.diskWarn}
                    onChange={(e) =>
                      setDraftSettings({ ...draftSettings, diskWarn: Number(e.target.value) })
                    }
                    className="w-full px-3 py-1.5 text-sm rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#262626]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1">SSL Xəbərdarlıq (gün)</label>
                  <input
                    type="number"
                    value={draftSettings.sslWarnDays}
                    onChange={(e) =>
                      setDraftSettings({ ...draftSettings, sslWarnDays: Number(e.target.value) })
                    }
                    className="w-full px-3 py-1.5 text-sm rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#262626]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Tarixçə saxlama (gün)</label>
                  <input
                    type="number"
                    value={draftSettings.retentionDays}
                    onChange={(e) =>
                      setDraftSettings({ ...draftSettings, retentionDays: Number(e.target.value) })
                    }
                    className="w-full px-3 py-1.5 text-sm rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#262626]"
                  />
                </div>
              </div>

              {/* SMTP Settings */}
              <div className="pt-3 border-t border-[#E6E6E6] dark:border-[#333333] space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wide text-[#666666] dark:text-[#A3A3A3]">
                    SMTP E-poçt Göndərmə Ayarları
                  </h4>
                  <Badge variant={draftSettings.smtpPasswordConfigured ? 'success' : 'warning'}>
                    {draftSettings.smtpPasswordConfigured ? 'Şifrə təyin edilib' : 'Şifrə tələb olunur'}
                  </Badge>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">SMTP Host</label>
                    <input
                      type="text"
                      value={draftSettings.smtpHost}
                      onChange={(e) =>
                        setDraftSettings({ ...draftSettings, smtpHost: e.target.value })
                      }
                      placeholder="mail.uyol.app"
                      className="w-full px-3 py-1.5 text-sm rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#262626]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">SMTP Port</label>
                    <input
                      type="number"
                      value={draftSettings.smtpPort}
                      onChange={(e) =>
                        setDraftSettings({ ...draftSettings, smtpPort: Number(e.target.value) })
                      }
                      className="w-full px-3 py-1.5 text-sm rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#262626]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">SMTP İstifadəçi</label>
                    <input
                      type="text"
                      value={draftSettings.smtpUser}
                      onChange={(e) =>
                        setDraftSettings({ ...draftSettings, smtpUser: e.target.value })
                      }
                      placeholder="no-reply@uyol.app"
                      className="w-full px-3 py-1.5 text-sm rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#262626]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">
                      SMTP Şifrə (dəyişmək üçün yazın)
                    </label>
                    <input
                      type="password"
                      value={draftSmtpPass}
                      onChange={(e) => setDraftSmtpPass(e.target.value)}
                      placeholder={
                        draftSettings.smtpPasswordConfigured ? '•••••••• (saxlanılıb)' : 'SMTP şifrəsi'
                      }
                      className="w-full px-3 py-1.5 text-sm rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#262626]"
                    />
                  </div>
                </div>

                {/* Test Email Row */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                  <input
                    type="email"
                    value={testEmailAddr}
                    onChange={(e) => setTestEmailAddr(e.target.value)}
                    placeholder="Test e-poçt ünvanı (boşsa yuxarıdakı alıcılara göndərilir)"
                    className="flex-1 px-3 py-1.5 text-xs rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#262626]"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    isLoading={sendingTestEmail}
                    onClick={() => void handleSendTestEmail()}
                  >
                    <Send className="h-3.5 w-3.5 mr-1.5" />
                    Test E-poçtu Göndər
                  </Button>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#E6E6E6] dark:border-[#333333]">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSettingsModalOpen(false)}
                >
                  Bağla
                </Button>
                <Button type="submit" variant="primary" isLoading={savingSettings}>
                  Ayarları Yadda Saxla
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ServerMonitoringPage;
