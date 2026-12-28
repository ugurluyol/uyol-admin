export type ServerStatusType = 'healthy' | 'warning' | 'critical' | 'offline' | 'awaiting_agent';

export type HistoryRangeKey = '15m' | '1h' | '6h' | '24h' | '7d';

export interface ServerHostInfo {
  hostname: string;
  os: string;
  kernel: string;
  arch: string;
  ip: string;
  uptimeSeconds: number;
  agentVersion: string;
  mode: 'docker' | 'systemd' | string;
}

export interface ServerCpuInfo {
  percent: number;
  iowaitPercent: number;
  cores: number;
  perCore: number[];
  load1: number;
  load5: number;
  load15: number;
}

export interface ServerMemoryInfo {
  totalMb: number;
  usedMb: number;
  freeMb: number;
  availableMb: number;
  cachedMb: number;
  percent: number;
  swapTotalMb: number;
  swapUsedMb: number;
  swapPercent: number;
}

export interface ServerDiskInfo {
  mount: string;
  device: string;
  fsType: string;
  totalGb: number;
  usedGb: number;
  freeGb: number;
  percent: number;
  inodePercent: number;
}

export interface ServerDiskIoInfo {
  readKbps: number;
  writeKbps: number;
}

export interface ServerNetworkInterface {
  name: string;
  rxBytes: number;
  txBytes: number;
}

export interface ServerNetworkInfo {
  rxKbps: number;
  txKbps: number;
  totalRxGb: number;
  totalTxGb: number;
  tcpEstablished: number;
  tcpTimeWait: number;
  interfaces: ServerNetworkInterface[];
}

export interface ServerProcessInfo {
  pid: number;
  name: string;
  cpuPercent: number;
  ramMb: number;
  ramPercent: number;
  state: string;
}

export interface ServerContainerInfo {
  id: string;
  name: string;
  image: string;
  state: string;
  status: string;
  health: string;
  restartCount: number;
  cpuPercent: number;
  ramMb: number;
  ramLimitMb: number;
  ramPercent: number;
  ports: string;
}

export interface ServerSystemdServiceInfo {
  name: string;
  status: string;
}

export interface ServerEndpointProbe {
  label: string;
  url: string;
  ok: boolean;
  statusCode: number;
  latencyMs: number | null;
  error?: string;
}

export interface ServerTcpProbe {
  label: string;
  host: string;
  port: number;
  ok: boolean;
  latencyMs: number | null;
  error?: string;
}

export interface ServerSslProbe {
  valid?: boolean;
  daysLeft?: number | null;
  expiresAt?: string;
  error?: string;
}

export interface ServerProbeInfo {
  checkedAt?: string;
  allOk?: boolean;
  avgLatencyMs?: number | null;
  ssl?: ServerSslProbe;
  endpoints?: ServerEndpointProbe[];
  tcpPorts?: ServerTcpProbe[];
}

export interface ServerAlertItem {
  id: number;
  serverId: string;
  ruleKey: string;
  severity: 'warning' | 'critical' | string;
  title: string;
  message: string;
  isActive: boolean;
  emailSent: boolean;
  startedAt: string | null;
  resolvedAt: string | null;
}

export interface MonitoredServer {
  serverId: string;
  name: string;
  role: string;
  primaryDomain: string;
  status: ServerStatusType;
  agentConnected: boolean;
  lastSeenAt: string | null;
  lastSeenSecondsAgo: number | null;
  host: ServerHostInfo | null;
  cpu: ServerCpuInfo | null;
  memory: ServerMemoryInfo | null;
  rootDisk: ServerDiskInfo | null;
  disks: ServerDiskInfo[];
  diskIo: ServerDiskIoInfo | null;
  network: ServerNetworkInfo | null;
  processes: ServerProcessInfo[];
  containers: ServerContainerInfo[];
  services: ServerSystemdServiceInfo[];
  containersRunning: number;
  containersTotal: number;
  probe: ServerProbeInfo;
  activeAlerts: ServerAlertItem[];
}

export interface MonitoringSummaryResponse {
  generatedAt: string;
  overallStatus: 'healthy' | 'warning' | 'critical';
  totals: {
    serversTotal: number;
    agentsOnline: number;
    containersRunning: number;
    containersTotal: number;
    criticalAlerts: number;
    warningAlerts: number;
    activeAlerts: number;
    avgHttpLatencyMs: number | null;
  };
  servers: MonitoredServer[];
  activeAlerts: ServerAlertItem[];
}

export interface MonitoringHistoryPoint {
  ts: string | null;
  label: string;
  cpuPct: number;
  ramPct: number;
  diskPct: number;
  load1m: number;
  netRxKbps: number;
  netTxKbps: number;
  diskReadKbps: number;
  diskWriteKbps: number;
  httpLatencyMs: number | null;
}

export interface ServerDetailResponse {
  server: MonitoredServer;
  range: HistoryRangeKey;
  history: MonitoringHistoryPoint[];
  generatedAt: string;
}

export interface MonitoringSettings {
  alertEmails: string;
  emailAlertsEnabled: boolean;
  cpuWarn: number;
  cpuCrit: number;
  ramWarn: number;
  ramCrit: number;
  diskWarn: number;
  diskCrit: number;
  offlineSeconds: number;
  sslWarnDays: number;
  retentionDays: number;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPasswordConfigured: boolean;
}

export interface ServerInstallCommand {
  serverId: string;
  name: string;
  primaryDomain: string;
  autoCommand: string;
  dockerCommand: string;
  systemdCommand: string;
}

export interface MonitoringSettingsResponse {
  settings: MonitoringSettings;
  agentVersion: string;
  ingestUrl: string;
  ingestToken: string;
  tokenManagedByEnv: boolean;
  installCommands: ServerInstallCommand[];
}
