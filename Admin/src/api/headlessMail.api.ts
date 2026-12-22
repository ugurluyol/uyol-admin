import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import {
  getStoredAccountsRefreshToken,
  getStoredAccountsToken,
  setStoredAccountsSession,
} from './accounts.api';
import type {
  AccessibleMailbox,
  EmailRecipient,
  HeadlessAttachment,
  HeadlessFolder,
  HeadlessLabel,
  HeadlessMailHealth,
  HeadlessMailbox,
  HeadlessMessageDetail,
  MailAccountLink,
  MailAdminStats,
  MailAlias,
  MailApiKey,
  MailAppPassword,
  MailAuditLog,
  MailClientConfig,
  MailFilterAction,
  MailFilterCondition,
  MailFilterRule,
  MailWebhook,
  MailWebhookDelivery,
  MailboxMember,
  OutboundQueueItem,
  PaginatedMessages,
} from '../types/headlessMail';

const client = axios.create({
  baseURL: '/mail-api/headless/proxy',
  headers: { 'Content-Type': 'application/json' },
  timeout: 30000,
});

client.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const uyolToken = localStorage.getItem('uyol_access_token');
  if (uyolToken && config.headers) {
    config.headers.Authorization = `Bearer ${uyolToken}`;
  }
  const accToken = getStoredAccountsToken();
  if (accToken && config.headers) {
    config.headers['X-Accounts-Authorization'] = `Bearer ${accToken}`;
  }
  return config;
});

// Auto-refresh accounts.uyol.app JWT if mail.uyol.app returns 401
let isRefreshing = false;
client.interceptors.response.use(
  (r) => r,
  async (err: AxiosError) => {
    const orig = err.config as (InternalAxiosRequestConfig & { _mailRetry?: boolean }) | undefined;
    if (err.response?.status === 401 && orig && !orig._mailRetry && !isRefreshing) {
      const rt = getStoredAccountsRefreshToken();
      if (rt) {
        orig._mailRetry = true;
        isRefreshing = true;
        try {
          const r = await axios.post('/mail-api/accounts-hub/public/api/v1/auth/refresh', {
            refreshToken: rt,
          });
          setStoredAccountsSession(r.data.accessToken, r.data.refreshToken, r.data.account);
          if (orig.headers) {
            orig.headers['X-Accounts-Authorization'] = `Bearer ${r.data.accessToken}`;
          }
          return client(orig);
        } catch {
          // let caller show reconnect prompt
        } finally {
          isRefreshing = false;
        }
      }
    }
    return Promise.reject(err);
  },
);

export function extractMailError(err: unknown, fallback = 'Mail server sorğusunda xəta baş verdi'): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as Record<string, unknown> | undefined;
    const detail = data?.detail;
    if (typeof detail === 'string' && detail.trim()) return detail;
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0] as { msg?: string };
      if (first?.msg) return first.msg;
    }
    if (typeof data?.message === 'string' && data.message.trim()) return data.message;
    if (err.message) return err.message;
  }
  return err instanceof Error ? err.message : fallback;
}

export function parseRecipientsString(raw: string): EmailRecipient[] {
  return raw
    .split(/[,;]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((entry) => {
      const match = entry.match(/^(.+?)\s*<([^>]+)>$/);
      if (match) {
        return { name: match[1].replace(/^["']|["']$/g, '').trim(), address: match[2].trim() };
      }
      return { address: entry };
    })
    .filter((r) => r.address.includes('@'));
}

export const headlessMailApi = {
  // 1. System & Health
  getHealth: async (): Promise<HeadlessMailHealth> => {
    const { data } = await axios.get<HeadlessMailHealth>('/mail-api/headless/health');
    return data;
  },

  getClientConfig: async (): Promise<MailClientConfig> => {
    const { data } = await client.get<MailClientConfig>('/api/v1/client-config');
    return data;
  },

  // 2. Accounts & App Passwords
  getMe: async (): Promise<MailAccountLink> => {
    const { data } = await client.get<MailAccountLink>('/api/v1/accounts/me');
    return data;
  },

  listAccounts: async (): Promise<MailAccountLink[]> => {
    const { data } = await client.get<MailAccountLink[]>('/api/v1/accounts');
    return Array.isArray(data) ? data : [];
  },

  syncAccounts: async (): Promise<Record<string, unknown>> => {
    const { data } = await client.post('/api/v1/accounts/sync');
    return data;
  },

  listAppPasswords: async (): Promise<MailAppPassword[]> => {
    const { data } = await client.get<MailAppPassword[]>('/api/v1/accounts/me/app-passwords');
    return Array.isArray(data) ? data : [];
  },

  createAppPassword: async (payload: {
    name: string;
    scopes?: string[];
    expires_in_days?: number;
  }): Promise<MailAppPassword> => {
    const { data } = await client.post<MailAppPassword>('/api/v1/accounts/me/app-passwords', {
      name: payload.name,
      scopes: payload.scopes || ['imap', 'smtp'],
      expires_in_days: payload.expires_in_days,
    });
    return data;
  },

  revokeAppPassword: async (passwordId: string): Promise<void> => {
    await client.delete(`/api/v1/accounts/me/app-passwords/${passwordId}`);
  },

  // 3. Mailboxes, Shared Access & Aliases
  listMailboxes: async (): Promise<AccessibleMailbox[]> => {
    const { data } = await client.get<AccessibleMailbox[]>('/api/v1/mailboxes');
    return Array.isArray(data) ? data : [];
  },

  getMailbox: async (mailboxId: string): Promise<HeadlessMailbox> => {
    const { data } = await client.get<HeadlessMailbox>(`/api/v1/mailboxes/${mailboxId}`);
    return data;
  },

  updateMailboxSettings: async (
    mailboxId: string,
    payload: {
      display_name?: string;
      auto_reply_enabled?: boolean;
      auto_reply_subject?: string | null;
      auto_reply_body?: string | null;
      auto_reply_start?: string | null;
      auto_reply_end?: string | null;
      signature_html?: string | null;
      signature_text?: string | null;
      forward_to?: string[];
      forward_keep_copy?: boolean;
    },
  ): Promise<HeadlessMailbox> => {
    const { data } = await client.patch<HeadlessMailbox>(
      `/api/v1/mailboxes/${mailboxId}/settings`,
      payload,
    );
    return data;
  },

  listMailboxMembers: async (mailboxId: string): Promise<MailboxMember[]> => {
    const { data } = await client.get<MailboxMember[]>(`/api/v1/mailboxes/${mailboxId}/members`);
    return Array.isArray(data) ? data : [];
  },

  grantMailboxAccess: async (
    mailboxId: string,
    payload: {
      account_email?: string;
      external_account_id?: string;
      can_read?: boolean;
      can_send_as?: boolean;
      can_send_on_behalf?: boolean;
      can_manage?: boolean;
    },
  ): Promise<MailboxMember> => {
    const { data } = await client.post<MailboxMember>(`/api/v1/mailboxes/${mailboxId}/members`, payload);
    return data;
  },

  revokeMailboxAccess: async (mailboxId: string, accessId: string): Promise<void> => {
    await client.delete(`/api/v1/mailboxes/${mailboxId}/members/${accessId}`);
  },

  listAliases: async (): Promise<MailAlias[]> => {
    const { data } = await client.get<MailAlias[]>('/api/v1/mailboxes/aliases/all');
    return Array.isArray(data) ? data : [];
  },

  createAlias: async (payload: {
    source_address: string;
    destination_addresses: string[];
    is_group?: boolean;
    description?: string;
  }): Promise<MailAlias> => {
    const { data } = await client.post<MailAlias>('/api/v1/mailboxes/aliases', payload);
    return data;
  },

  updateAlias: async (
    aliasId: string,
    payload: {
      destination_addresses?: string[];
      is_group?: boolean;
      description?: string;
      is_active?: boolean;
    },
  ): Promise<MailAlias> => {
    const { data } = await client.patch<MailAlias>(`/api/v1/mailboxes/aliases/${aliasId}`, payload);
    return data;
  },

  deleteAlias: async (aliasId: string): Promise<void> => {
    await client.delete(`/api/v1/mailboxes/aliases/${aliasId}`);
  },

  // 4. Folders & Labels
  listFolders: async (mailboxId?: string): Promise<HeadlessFolder[]> => {
    const { data } = await client.get<HeadlessFolder[]>('/api/v1/folders', {
      params: mailboxId ? { mailbox_id: mailboxId } : undefined,
    });
    return Array.isArray(data) ? data : [];
  },

  createFolder: async (name: string, mailboxId?: string, parentId?: string): Promise<HeadlessFolder> => {
    const { data } = await client.post<HeadlessFolder>(
      '/api/v1/folders',
      { name, parent_id: parentId || null },
      { params: mailboxId ? { mailbox_id: mailboxId } : undefined },
    );
    return data;
  },

  renameFolder: async (folderId: string, name: string, mailboxId?: string): Promise<HeadlessFolder> => {
    const { data } = await client.patch<HeadlessFolder>(
      `/api/v1/folders/${folderId}`,
      { name },
      { params: mailboxId ? { mailbox_id: mailboxId } : undefined },
    );
    return data;
  },

  deleteFolder: async (folderId: string, mailboxId?: string): Promise<void> => {
    await client.delete(`/api/v1/folders/${folderId}`, {
      params: mailboxId ? { mailbox_id: mailboxId } : undefined,
    });
  },

  listLabels: async (mailboxId?: string): Promise<HeadlessLabel[]> => {
    const { data } = await client.get<HeadlessLabel[]>('/api/v1/labels', {
      params: mailboxId ? { mailbox_id: mailboxId } : undefined,
    });
    return Array.isArray(data) ? data : [];
  },

  createLabel: async (name: string, color: string, mailboxId?: string): Promise<HeadlessLabel> => {
    const { data } = await client.post<HeadlessLabel>(
      '/api/v1/labels',
      { name, color },
      { params: mailboxId ? { mailbox_id: mailboxId } : undefined },
    );
    return data;
  },

  deleteLabel: async (labelId: string, mailboxId?: string): Promise<void> => {
    await client.delete(`/api/v1/labels/${labelId}`, {
      params: mailboxId ? { mailbox_id: mailboxId } : undefined,
    });
  },

  // 5. Messages, Threads & Drafts
  listMessages: async (params: {
    mailbox_id?: string;
    folder_id?: string;
    folder_role?: string;
    label_id?: string;
    thread_id?: string;
    q?: string;
    is_read?: boolean;
    is_starred?: boolean;
    has_attachments?: boolean;
    from?: string;
    date_from?: string;
    date_to?: string;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedMessages> => {
    const { data } = await client.get<PaginatedMessages>('/api/v1/messages', { params });
    return data;
  },

  getThread: async (threadId: string, mailboxId?: string): Promise<HeadlessMessageDetail[]> => {
    const { data } = await client.get<HeadlessMessageDetail[]>(`/api/v1/messages/threads/${threadId}`, {
      params: mailboxId ? { mailbox_id: mailboxId } : undefined,
    });
    return Array.isArray(data) ? data : [];
  },

  getMessage: async (
    messageId: string,
    mailboxId?: string,
    markRead = true,
  ): Promise<HeadlessMessageDetail> => {
    const { data } = await client.get<HeadlessMessageDetail>(`/api/v1/messages/${messageId}`, {
      params: { ...(mailboxId ? { mailbox_id: mailboxId } : {}), mark_read: markRead },
    });
    return data;
  },

  downloadRawEml: async (messageId: string, mailboxId?: string): Promise<Blob> => {
    const { data } = await client.get(`/api/v1/messages/${messageId}/raw`, {
      params: mailboxId ? { mailbox_id: mailboxId } : undefined,
      responseType: 'blob',
    });
    return data as Blob;
  },

  sendMessage: async (payload: {
    mailbox_id?: string;
    to: EmailRecipient[];
    cc?: EmailRecipient[];
    bcc?: EmailRecipient[];
    reply_to?: string;
    subject: string;
    body_text?: string;
    body_html?: string;
    in_reply_to?: string;
    references?: string;
    attachment_ids?: string[];
    is_draft?: boolean;
    scheduled_at?: string | null;
    deliver_immediately?: boolean;
  }): Promise<HeadlessMessageDetail> => {
    const { data } = await client.post<HeadlessMessageDetail>('/api/v1/messages/send', payload);
    return data;
  },

  updateDraft: async (
    messageId: string,
    payload: {
      to?: EmailRecipient[];
      cc?: EmailRecipient[];
      bcc?: EmailRecipient[];
      reply_to?: string;
      subject?: string;
      body_text?: string;
      body_html?: string;
      scheduled_at?: string | null;
    },
    mailboxId?: string,
  ): Promise<HeadlessMessageDetail> => {
    const { data } = await client.patch<HeadlessMessageDetail>(
      `/api/v1/messages/drafts/${messageId}`,
      payload,
      { params: mailboxId ? { mailbox_id: mailboxId } : undefined },
    );
    return data;
  },

  sendDraft: async (messageId: string, mailboxId?: string): Promise<HeadlessMessageDetail> => {
    const { data } = await client.post<HeadlessMessageDetail>(
      `/api/v1/messages/drafts/${messageId}/send`,
      undefined,
      { params: { ...(mailboxId ? { mailbox_id: mailboxId } : {}), deliver_immediately: true } },
    );
    return data;
  },

  updateMessage: async (
    messageId: string,
    payload: {
      is_read?: boolean;
      is_starred?: boolean;
      folder_id?: string;
      folder_role?: string;
      add_label_ids?: string[];
      remove_label_ids?: string[];
      snoozed_until?: string | null;
    },
    mailboxId?: string,
  ): Promise<HeadlessMessageDetail> => {
    const { data } = await client.patch<HeadlessMessageDetail>(
      `/api/v1/messages/${messageId}`,
      payload,
      { params: mailboxId ? { mailbox_id: mailboxId } : undefined },
    );
    return data;
  },

  bulkAction: async (payload: {
    mailbox_id?: string;
    message_ids: string[];
    action:
      | 'mark_read'
      | 'mark_unread'
      | 'star'
      | 'unstar'
      | 'move'
      | 'delete'
      | 'permanent_delete'
      | 'add_label'
      | 'remove_label';
    folder_id?: string;
    folder_role?: string;
    label_id?: string;
  }): Promise<{ ok: boolean; count?: number }> => {
    const { data } = await client.post('/api/v1/messages/bulk', payload);
    return data;
  },

  deleteMessage: async (messageId: string, mailboxId?: string, permanent = false): Promise<void> => {
    await client.delete(`/api/v1/messages/${messageId}`, {
      params: { ...(mailboxId ? { mailbox_id: mailboxId } : {}), permanent },
    });
  },

  // 6. Attachments (ClamAV + S3)
  uploadAttachment: async (file: File, mailboxId?: string): Promise<HeadlessAttachment> => {
    const form = new FormData();
    form.append('file', file);
    const { data } = await client.post<HeadlessAttachment>('/api/v1/attachments', form, {
      params: mailboxId ? { mailbox_id: mailboxId } : undefined,
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000,
    });
    return data;
  },

  downloadAttachment: async (attachmentId: string, mailboxId?: string): Promise<Blob> => {
    const { data } = await client.get(`/api/v1/attachments/${attachmentId}/download`, {
      params: mailboxId ? { mailbox_id: mailboxId } : undefined,
      responseType: 'blob',
    });
    return data as Blob;
  },

  // 7. Filter Rules
  listFilters: async (mailboxId?: string): Promise<MailFilterRule[]> => {
    const { data } = await client.get<MailFilterRule[]>('/api/v1/filters', {
      params: mailboxId ? { mailbox_id: mailboxId } : undefined,
    });
    return Array.isArray(data) ? data : [];
  },

  createFilter: async (payload: {
    mailbox_id?: string;
    name: string;
    priority?: number;
    is_active?: boolean;
    match_all?: boolean;
    conditions: MailFilterCondition[];
    actions: MailFilterAction[];
    stop_processing?: boolean;
  }): Promise<MailFilterRule> => {
    const { data } = await client.post<MailFilterRule>('/api/v1/filters', payload);
    return data;
  },

  updateFilter: async (
    ruleId: string,
    payload: Partial<{
      name: string;
      priority: number;
      is_active: boolean;
      match_all: boolean;
      conditions: MailFilterCondition[];
      actions: MailFilterAction[];
      stop_processing: boolean;
    }>,
    mailboxId?: string,
  ): Promise<MailFilterRule> => {
    const { data } = await client.patch<MailFilterRule>(`/api/v1/filters/${ruleId}`, payload, {
      params: mailboxId ? { mailbox_id: mailboxId } : undefined,
    });
    return data;
  },

  deleteFilter: async (ruleId: string, mailboxId?: string): Promise<void> => {
    await client.delete(`/api/v1/filters/${ruleId}`, {
      params: mailboxId ? { mailbox_id: mailboxId } : undefined,
    });
  },

  // 9. Outgoing Webhooks (Admin)
  listWebhooks: async (): Promise<MailWebhook[]> => {
    const { data } = await client.get<MailWebhook[]>('/api/v1/webhooks');
    return Array.isArray(data) ? data : [];
  },

  createWebhook: async (payload: {
    name: string;
    url: string;
    events: string[];
    mailbox_id?: string | null;
  }): Promise<MailWebhook> => {
    const { data } = await client.post<MailWebhook>('/api/v1/webhooks', payload);
    return data;
  },

  updateWebhook: async (
    webhookId: string,
    payload: { name?: string; url?: string; events?: string[]; is_active?: boolean },
  ): Promise<MailWebhook> => {
    const { data } = await client.patch<MailWebhook>(`/api/v1/webhooks/${webhookId}`, payload);
    return data;
  },

  deleteWebhook: async (webhookId: string): Promise<void> => {
    await client.delete(`/api/v1/webhooks/${webhookId}`);
  },

  listWebhookDeliveries: async (webhookId: string): Promise<MailWebhookDelivery[]> => {
    const { data } = await client.get<MailWebhookDelivery[]>(`/api/v1/webhooks/${webhookId}/deliveries`);
    return Array.isArray(data) ? data : [];
  },

  testWebhook: async (webhookId: string): Promise<Record<string, unknown>> => {
    const { data } = await client.post(`/api/v1/webhooks/${webhookId}/test`);
    return data;
  },

  // 10. Admin Panel Control Plane (excluding Domains per instruction)
  getAdminStats: async (): Promise<MailAdminStats> => {
    const { data } = await client.get<MailAdminStats>('/api/v1/admin/stats');
    return data;
  },

  listAdminMailboxes: async (): Promise<HeadlessMailbox[]> => {
    const { data } = await client.get<HeadlessMailbox[]>('/api/v1/admin/mailboxes');
    return Array.isArray(data) ? data : [];
  },

  createAdminMailbox: async (payload: {
    address: string;
    mailbox_type: 'personal' | 'shared';
    external_account_id?: string | null;
    display_name?: string;
    quota_mb?: number;
  }): Promise<HeadlessMailbox> => {
    const { data } = await client.post<HeadlessMailbox>('/api/v1/admin/mailboxes', payload);
    return data;
  },

  updateAdminMailboxQuota: async (
    mailboxId: string,
    params: { quota_mb?: number; is_active?: boolean },
  ): Promise<HeadlessMailbox> => {
    const { data } = await client.patch<HeadlessMailbox>(
      `/api/v1/admin/mailboxes/${mailboxId}/quota`,
      undefined,
      { params },
    );
    return data;
  },

  listQueue: async (params?: { status?: string; limit?: number }): Promise<OutboundQueueItem[]> => {
    const { data } = await client.get<OutboundQueueItem[]>('/api/v1/admin/queue', { params });
    return Array.isArray(data) ? data : [];
  },

  retryQueueItem: async (queueId: string): Promise<Record<string, unknown>> => {
    const { data } = await client.post(`/api/v1/admin/queue/${queueId}/retry`);
    return data;
  },

  flushQueue: async (): Promise<Record<string, unknown>> => {
    const { data } = await client.post('/api/v1/admin/queue/flush');
    return data;
  },

  listApiKeys: async (): Promise<MailApiKey[]> => {
    const { data } = await client.get<MailApiKey[]>('/api/v1/admin/api-keys');
    return Array.isArray(data) ? data : [];
  },

  createApiKey: async (payload: {
    name: string;
    scopes: string[];
    allowed_domains?: string[];
    expires_in_days?: number;
  }): Promise<MailApiKey> => {
    const { data } = await client.post<MailApiKey>('/api/v1/admin/api-keys', payload);
    return data;
  },

  deleteApiKey: async (keyId: string): Promise<void> => {
    await client.delete(`/api/v1/admin/api-keys/${keyId}`);
  },

  listAuditLogs: async (params?: { limit?: number; action?: string }): Promise<MailAuditLog[]> => {
    const { data } = await client.get<MailAuditLog[]>('/api/v1/admin/audit-logs', { params });
    return Array.isArray(data) ? data : [];
  },
};

export function createMailWebSocket(mailboxId?: string): WebSocket | null {
  const token = getStoredAccountsToken();
  if (!token) return null;
  const params = new URLSearchParams({ token });
  if (mailboxId) params.set('mailbox_id', mailboxId);
  return new WebSocket(`wss://mail.uyol.app/api/v1/ws?${params.toString()}`);
}
