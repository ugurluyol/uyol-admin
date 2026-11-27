import { TaskPriority, TaskStatusConfig } from '../../api/tasks.api';

export const FALLBACK_STATUSES: TaskStatusConfig[] = [
  { key: 'new', label: 'Yeni', color: '#64748b', order: 1, isTerminal: false, requiresReason: false },
  { key: 'waiting', label: 'Gözləyir', color: '#f59e0b', order: 2, isTerminal: false, requiresReason: false },
  { key: 'in_progress', label: 'İcradadır', color: '#3b82f6', order: 3, isTerminal: false, requiresReason: false },
  { key: 'in_review', label: 'Yoxlamadadır', color: '#8b5cf6', order: 4, isTerminal: false, requiresReason: false },
  { key: 'completed', label: 'Tamamlandı', color: '#10b981', order: 5, isTerminal: true, requiresReason: false },
  { key: 'blocked', label: 'Blok olub', color: '#ef4444', order: 6, isTerminal: false, requiresReason: true },
  { key: 'cancelled', label: 'Ləğv edildi', color: '#94a3b8', order: 7, isTerminal: true, requiresReason: true },
];

export const PRIORITY_META: Record<TaskPriority, { label: string; bg: string; text: string; dot: string }> = {
  low: {
    label: 'Aşağı',
    bg: 'bg-slate-100 dark:bg-slate-800',
    text: 'text-slate-600 dark:text-slate-300',
    dot: 'bg-slate-400',
  },
  medium: {
    label: 'Orta',
    bg: 'bg-blue-50 dark:bg-blue-950/50',
    text: 'text-blue-700 dark:text-blue-300',
    dot: 'bg-blue-500',
  },
  high: {
    label: 'Yüksək',
    bg: 'bg-amber-50 dark:bg-amber-950/50',
    text: 'text-amber-700 dark:text-amber-300',
    dot: 'bg-amber-500',
  },
  urgent: {
    label: 'Təcili',
    bg: 'bg-red-50 dark:bg-red-950/50',
    text: 'text-red-700 dark:text-red-300',
    dot: 'bg-red-500',
  },
};

export const RELATED_ENTITY_OPTIONS = [
  { value: '', label: 'Əlaqəli obyekt yoxdur' },
  { value: 'trip', label: 'Gediş (Trip)' },
  { value: 'parcel', label: 'Bağlama (Parcel)' },
  { value: 'driver', label: 'Sürücü' },
  { value: 'user', label: 'İstifadəçi' },
];

export function getRelatedEntityRoute(type?: string | null, id?: string | null): string | null {
  if (!type || !id) return null;
  if (type === 'trip') return `/ocm/bookings?q=${encodeURIComponent(id)}`;
  if (type === 'parcel') return `/ocm/packages?q=${encodeURIComponent(id)}`;
  if (type === 'driver') return `/drivers?q=${encodeURIComponent(id)}`;
  if (type === 'user') return `/users?q=${encodeURIComponent(id)}`;
  return null;
}

const AZ_MONTHS = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'İyn', 'İyl', 'Avq', 'Sen', 'Okt', 'Noy', 'Dek'];

export function formatBakuDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Baku',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  const moIdx = Math.max(0, Math.min(11, parseInt(get('month'), 10) - 1));
  return `${get('day')} ${AZ_MONTHS[moIdx]} ${get('year')}, ${get('hour')}:${get('minute')}`;
}

export function toBakuDateTimeLocalInput(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Baku',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

export function fromBakuLocalToIso(localVal: string): string | null {
  if (!localVal) return null;
  return `${localVal}:00+04:00`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ACTIVITY_LABELS_AZ: Record<string, string> = {
  created: 'Tapşırıq yaradıldı',
  updated: 'Məlumat yeniləndi',
  status_changed: 'Status dəyişdirildi',
  priority_changed: 'Prioritet dəyişdirildi',
  deadline_changed: 'Son tarix yeniləndi',
  reassigned: 'Təyinat yeniləndi',
  comment_added: 'Şərh əlavə edildi',
  attachment_added: 'Fayl əlavə edildi',
  archived: 'Arxivləndi',
};

export const NOTIFICATION_EVENT_LABELS_AZ: Record<string, string> = {
  task_assigned: 'Yeni tapşırıq təyin olundu',
  status_changed: 'Status dəyişdi',
  comment_mention: 'Yeni şərh / @mention',
  deadline_24h: 'Son tarixə 24 saat qaldı',
  deadline_1h: 'Son tarixə 1 saat qaldı',
  deadline_overdue: 'Son tarix keçdi (gecikmə)',
  task_reassigned: 'Tapşırıq yenidən təyin olundu',
  morning_digest: 'Səhər xülasəsi',
};
