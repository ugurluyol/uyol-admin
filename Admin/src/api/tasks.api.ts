import axios, { InternalAxiosRequestConfig } from 'axios';

const tasksClient = axios.create({
  baseURL: '/tasks-api',
  headers: { 'Content-Type': 'application/json' },
});

tasksClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = localStorage.getItem('uyol_access_token');
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskRole = 'admin' | 'manager' | 'employee';

export interface TaskStatusConfig {
  key: string;
  label: string;
  color: string;
  order: number;
  isTerminal: boolean;
  requiresReason: boolean;
}

export interface TeamMember {
  id: number;
  uid: string;
  fullName: string;
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber: string;
  roles: string[];
  taskRole: TaskRole;
  whatsapp: {
    phoneE164?: string | null;
    status: 'not_linked' | 'pending' | 'verified' | 'disconnected';
    verifiedAt?: string | null;
    lastActivityAt?: string | null;
    lastInboundAt?: string | null;
  };
}

export interface TaskPersonRef {
  id: number;
  fullName: string;
  email: string;
}

export interface TaskTag {
  id?: number;
  name: string;
  color: string;
}

export interface TaskRecurrence {
  frequency: 'daily' | 'weekly' | 'monthly';
  intervalVal: number;
  isActive: boolean;
  nextRunAt?: string | null;
}

export interface TaskItem {
  id: number;
  code: string;
  title: string;
  description: string;
  status: string;
  statusReason?: string | null;
  priority: TaskPriority;
  deadline?: string | null;
  isOverdue: boolean;
  category?: string | null;
  createdBy: number;
  creatorName: string;
  assigneeIds: number[];
  assignees: TaskPersonRef[];
  watcherIds: number[];
  watchers: TaskPersonRef[];
  tags: TaskTag[];
  checklistSummary: { total: number; done: number };
  commentsCount: number;
  attachmentsCount: number;
  relatedEntityType?: string | null;
  relatedEntityId?: string | null;
  estimatedMinutes?: number | null;
  actualMinutes?: number | null;
  source: string;
  recurrence?: TaskRecurrence | null;
  completedAt?: string | null;
  archivedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface TaskChecklistItem {
  id: number;
  title: string;
  isDone: boolean;
  position: number;
  completedAt?: string | null;
}

export interface TaskComment {
  id: number;
  authorId: number;
  authorName: string;
  body: string;
  mentions: number[];
  source: string;
  createdAt: string;
}

export interface TaskAttachment {
  id: number;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  source: string;
  uploadedBy: number;
  uploaderName: string;
  downloadUrl: string;
  createdAt: string;
}

export interface TaskActivityItem {
  id: number;
  actorId?: number | null;
  actorName: string;
  action: string;
  fieldName?: string | null;
  oldValue?: string | null;
  newValue?: string | null;
  source: string;
  createdAt: string;
}

export interface TaskDetail extends TaskItem {
  checklist: TaskChecklistItem[];
  comments: TaskComment[];
  attachments: TaskAttachment[];
  activity: TaskActivityItem[];
}

export interface TaskFilterParams {
  q?: string;
  status?: string;
  priority?: string;
  assigneeId?: number;
  category?: string;
  tag?: string;
  deadlineFrom?: string;
  deadlineTo?: string;
  overdueOnly?: boolean;
  mine?: boolean;
  createdByMe?: boolean;
  watching?: boolean;
  includeArchived?: boolean;
  sortBy?: 'created_at' | 'deadline' | 'priority' | 'status' | 'updated_at' | 'code';
  sortDir?: 'asc' | 'desc';
}

export interface TaskCreatePayload {
  title: string;
  description?: string;
  status?: string;
  statusReason?: string | null;
  priority: TaskPriority;
  deadline?: string | null;
  category?: string | null;
  assigneeIds: number[];
  watcherIds?: number[];
  tags?: string[];
  checklist?: string[];
  relatedEntityType?: string | null;
  relatedEntityId?: string | null;
  estimatedMinutes?: number | null;
  actualMinutes?: number | null;
  recurrence?: { frequency: 'daily' | 'weekly' | 'monthly'; intervalVal: number; isActive: boolean } | null;
}

export interface TaskMeResponse {
  actor: { id: number; email: string; fullName: string; roles: string[]; taskRole: TaskRole };
  whatsapp: TeamMember['whatsapp'];
  canAssignOthers: boolean;
  canHardDelete: boolean;
  canManageTeam: boolean;
  canConfigureBot: boolean;
}

export interface WorkspaceSettings {
  statuses: TaskStatusConfig[];
  categories: string[];
  employeeCanAssign: boolean;
  botEnabled: boolean;
  nluEnabled: boolean;
  sttEnabled: boolean;
  morningDigestTime: string;
  skipWeekendsDigest: boolean;
  reminder24hEnabled: boolean;
  reminder1hEnabled: boolean;
  defaultQuietStart: string;
  defaultQuietEnd: string;
  whatsappEvents: Record<string, boolean>;
}

export interface EmployeeNotificationSettings {
  inAppEnabled: boolean;
  whatsappEnabled: boolean;
  emailEnabled: boolean;
  quietHoursEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  morningDigestEnabled: boolean;
  events: Record<string, boolean>;
}

export interface TaskNotificationItem {
  id: number;
  taskId?: number | null;
  taskCode?: string | null;
  eventType: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

export interface TaskReportsResponse {
  kpis: {
    openTasks: number;
    overdueTasks: number;
    completedThisWeek: number;
    avgCompletionHours: number;
    onTimeRatePct: number;
  };
  workload: { employeeId: number; name: string; open: number; overdue: number; completed: number }[];
  monthly: { month: string; label: string; created: number; completed: number }[];
  byStatus: { key: string; label: string; value: number }[];
  byPriority: { key: string; label: string; value: number }[];
  byCategory: { label: string; value: number }[];
}

export interface WhatsAppStatusResponse {
  connectionStatus: 'active' | 'disabled' | 'not_configured';
  apiConfigured: boolean;
  webhookSecretConfigured: boolean;
  webhookUrl: string;
  apiVersion: string;
  botEnabled: boolean;
  lastWebhookAt?: string | null;
  lastWebhookError?: string | null;
  verifiedLinks: number;
  pendingLinks: number;
  messagesLast24h: number;
  failedLast24h: number;
  unrecognizedLast24h: number;
}

export interface WhatsAppTemplateItem {
  id: number;
  name: string;
  category: string;
  language: string;
  bodyText: string;
  variables: string[];
  buttons: { type: string; text: string }[];
  status: 'PENDING_META' | 'APPROVED' | 'REJECTED';
  metaTemplateId?: string | null;
  updatedAt?: string | null;
}

export interface WhatsAppLogItem {
  id: number;
  direction: 'inbound' | 'outbound';
  waMessageId?: string | null;
  messageType: string;
  status: string;
  phoneMasked: string;
  preview: string;
  taskCode?: string | null;
  employeeName?: string | null;
  errorMessage?: string | null;
  isUnrecognized: boolean;
  retries: number;
  createdAt: string;
}

export interface SupportAccessMe {
  employeeId: number;
  isSuperAdmin: boolean;
  isAssignedAgent: boolean;
  canViewSupport: boolean;
  canServeSupport: boolean;
}

export interface SupportAgentCandidate {
  id: number;
  uid: string;
  fullName: string;
  email: string;
  roles: string[];
  taskRole: TaskRole;
  isAssigned: boolean;
  assignedAt?: string | null;
}

export const tasksApi = {
  getMe: async (): Promise<TaskMeResponse> => (await tasksClient.get('/me')).data,
  getTeam: async (): Promise<TeamMember[]> => (await tasksClient.get('/team')).data.items,
  getTags: async (): Promise<TaskTag[]> => (await tasksClient.get('/tags')).data.items,

  listTasks: async (params: TaskFilterParams = {}): Promise<{ items: TaskItem[]; total: number }> => {
    const clean: Record<string, unknown> = {};
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '' && v !== false) {
        clean[k] = v;
      }
    });
    return (await tasksClient.get('/tasks', { params: clean })).data;
  },

  getTaskDetail: async (codeOrId: string | number): Promise<TaskDetail> =>
    (await tasksClient.get(`/tasks/${encodeURIComponent(String(codeOrId))}`)).data,

  createTask: async (payload: TaskCreatePayload): Promise<TaskItem> =>
    (await tasksClient.post('/tasks', payload)).data,

  updateTask: async (codeOrId: string | number, payload: Partial<TaskCreatePayload> & { clearDeadline?: boolean; clearRecurrence?: boolean }): Promise<TaskItem> =>
    (await tasksClient.patch(`/tasks/${encodeURIComponent(String(codeOrId))}`, payload)).data,

  moveStatus: async (codeOrId: string | number, status: string, statusReason?: string): Promise<TaskItem> =>
    (await tasksClient.patch(`/tasks/${encodeURIComponent(String(codeOrId))}/status`, { status, statusReason })).data,

  deleteOrArchiveTask: async (codeOrId: string | number, hard = false): Promise<{ ok: boolean; mode: string }> =>
    (await tasksClient.delete(`/tasks/${encodeURIComponent(String(codeOrId))}`, { params: { hard } })).data,

  bulkAction: async (payload: {
    taskIds: number[];
    action: 'assign' | 'status' | 'archive' | 'restore' | 'delete';
    assigneeIds?: number[];
    status?: string;
    statusReason?: string;
  }): Promise<{ ok: boolean; affected: number }> =>
    (await tasksClient.post('/tasks/bulk', payload)).data,

  addChecklistItem: async (codeOrId: string | number, title: string): Promise<TaskChecklistItem> =>
    (await tasksClient.post(`/tasks/${encodeURIComponent(String(codeOrId))}/checklist`, { title })).data,

  updateChecklistItem: async (codeOrId: string | number, itemId: number, payload: { isDone?: boolean; title?: string }): Promise<TaskChecklistItem> =>
    (await tasksClient.patch(`/tasks/${encodeURIComponent(String(codeOrId))}/checklist/${itemId}`, payload)).data,

  deleteChecklistItem: async (codeOrId: string | number, itemId: number): Promise<void> => {
    await tasksClient.delete(`/tasks/${encodeURIComponent(String(codeOrId))}/checklist/${itemId}`);
  },

  addComment: async (codeOrId: string | number, body: string): Promise<TaskComment> =>
    (await tasksClient.post(`/tasks/${encodeURIComponent(String(codeOrId))}/comments`, { body })).data,

  uploadAttachment: async (codeOrId: string | number, file: File): Promise<TaskAttachment> => {
    const fd = new FormData();
    fd.append('file', file);
    return (
      await tasksClient.post(`/tasks/${encodeURIComponent(String(codeOrId))}/attachments`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
    ).data;
  },

  downloadAttachmentBlob: async (attachmentId: number): Promise<Blob> => {
    const resp = await tasksClient.get(`/attachments/${attachmentId}`, { responseType: 'blob' });
    return resp.data;
  },

  getReports: async (): Promise<TaskReportsResponse> => (await tasksClient.get('/reports')).data,

  exportReportsCsv: async (): Promise<Blob> =>
    (await tasksClient.get('/reports/export.csv', { responseType: 'blob' })).data,

  getNotifications: async (): Promise<{ items: TaskNotificationItem[]; unreadCount: number }> =>
    (await tasksClient.get('/notifications')).data,

  markAllNotificationsRead: async (): Promise<void> => {
    await tasksClient.post('/notifications/read-all');
  },

  getNotificationSettings: async (): Promise<EmployeeNotificationSettings> =>
    (await tasksClient.get('/notification-settings')).data,

  updateNotificationSettings: async (payload: EmployeeNotificationSettings): Promise<void> => {
    await tasksClient.put('/notification-settings', payload);
  },

  getSettings: async (): Promise<WorkspaceSettings> => (await tasksClient.get('/settings')).data,

  updateSettings: async (payload: Partial<WorkspaceSettings>): Promise<void> => {
    await tasksClient.put('/settings', payload);
  },

  getWhatsAppStatus: async (): Promise<WhatsAppStatusResponse> =>
    (await tasksClient.get('/whatsapp/status')).data,

  initiateWhatsAppLink: async (phone: string, employeeId?: number): Promise<{
    employeeId: number;
    phoneE164: string;
    verificationCode: string;
    expiresAt: string;
    expiresInMinutes: number;
    instruction: string;
  }> => (await tasksClient.post('/whatsapp/link/initiate', { phone, employeeId })).data,

  disconnectWhatsAppLink: async (employeeId: number): Promise<void> => {
    await tasksClient.delete(`/whatsapp/links/${employeeId}`);
  },

  sendWhatsAppTest: async (phone: string, message: string): Promise<{ ok: boolean; error?: string; waMessageId?: string }> =>
    (await tasksClient.post('/whatsapp/test', { phone, message })).data,

  getWhatsAppTemplates: async (): Promise<WhatsAppTemplateItem[]> =>
    (await tasksClient.get('/whatsapp/templates')).data.items,

  updateWhatsAppTemplate: async (id: number, payload: { status?: string; metaTemplateId?: string }): Promise<void> => {
    await tasksClient.patch(`/whatsapp/templates/${id}`, payload);
  },

  getWhatsAppLogs: async (filterType: 'all' | 'failed' | 'unrecognized' | 'inbound' | 'outbound' = 'all'): Promise<WhatsAppLogItem[]> =>
    (await tasksClient.get('/whatsapp/logs', { params: { filterType, limit: 80 } })).data.items,

  getSupportAccessMe: async (): Promise<SupportAccessMe> =>
    (await tasksClient.get('/support-agents/me')).data,

  listSupportAgents: async (): Promise<SupportAgentCandidate[]> =>
    (await tasksClient.get('/support-agents')).data.items,

  assignSupportAgent: async (employeeId: number): Promise<void> => {
    await tasksClient.post(`/support-agents/${employeeId}`);
  },

  removeSupportAgent: async (employeeId: number): Promise<void> => {
    await tasksClient.delete(`/support-agents/${employeeId}`);
  },
};
