export interface MailClientConfig {
  mail_hostname: string;
  primary_domain: string;
  accounts_provider: string;
  imap?: { host: string; tls_port: number; starttls_port: number; auth_methods: string[] };
  smtp?: { host: string; submission_starttls_port: number; submission_tls_port: number; auth_methods: string[] };
  api?: { base_url?: string; ws_url?: string };
}

export interface HeadlessMailHealth {
  ok: boolean;
  mailBaseUrl: string;
  apiKeyConfigured: boolean;
  health?: { status: string; service: string; hostname: string; accounts_provider: string };
  ready?: { status: string; database: string };
  clientConfig?: MailClientConfig;
}

export interface MailAccountLink {
  id: string;
  external_id: string;
  email: string;
  username?: string | null;
  display_name: string;
  avatar_url?: string | null;
  roles: string[];
  is_active: boolean;
  is_admin: boolean;
  last_synced_at?: string | null;
  created_at?: string | null;
}

export interface MailAppPassword {
  id: string;
  name: string;
  key_prefix: string;
  scopes: string[];
  last_used_at?: string | null;
  expires_at?: string | null;
  is_revoked: boolean;
  created_at?: string | null;
  password?: string;
}

export interface MailboxAccessInfo {
  can_read: boolean;
  can_send_as: boolean;
  can_send_on_behalf: boolean;
  can_manage: boolean;
}

export interface HeadlessMailbox {
  id: string;
  domain_id: string;
  account_link_id?: string | null;
  address: string;
  display_name: string;
  mailbox_type: 'personal' | 'shared' | string;
  is_active: boolean;
  quota_bytes: number;
  used_bytes: number;
  auto_reply_enabled: boolean;
  auto_reply_subject?: string | null;
  auto_reply_body?: string | null;
  auto_reply_start?: string | null;
  auto_reply_end?: string | null;
  signature_html?: string | null;
  signature_text?: string | null;
  forward_to: string[];
  forward_keep_copy: boolean;
  created_at?: string | null;
}

export interface AccessibleMailbox {
  mailbox: HeadlessMailbox;
  access: MailboxAccessInfo;
}

export interface MailboxMember {
  id: string;
  mailbox_id: string;
  account_link_id: string;
  account_email?: string | null;
  account_name?: string | null;
  can_read: boolean;
  can_send_as: boolean;
  can_send_on_behalf: boolean;
  can_manage: boolean;
  created_at?: string | null;
}

export interface MailAlias {
  id: string;
  domain_id: string;
  source_address: string;
  destination_addresses: string[];
  is_group: boolean;
  description?: string | null;
  is_active: boolean;
  created_at?: string | null;
}

export interface HeadlessFolder {
  id: string;
  mailbox_id: string;
  name: string;
  slug: string;
  system_role?: 'inbox' | 'sent' | 'drafts' | 'trash' | 'spam' | 'archive' | null;
  parent_id?: string | null;
  total_count: number;
  unread_count: number;
  created_at?: string | null;
}

export interface HeadlessLabel {
  id: string;
  mailbox_id: string;
  name: string;
  color: string;
  created_at?: string | null;
}

export interface EmailRecipient {
  name?: string | null;
  address: string;
}

export interface HeadlessAttachment {
  id: string;
  message_id?: string | null;
  filename: string;
  content_type: string;
  size_bytes: number;
  sha256?: string;
  is_inline?: boolean;
  content_id?: string | null;
  virus_status?: string | null;
}

export interface HeadlessMessageSummary {
  id: string;
  mailbox_id: string;
  folder_id: string;
  imap_uid?: number | null;
  thread_id?: string | null;
  rfc_message_id?: string | null;
  direction: 'inbound' | 'outbound' | string;
  from_address: string;
  from_name?: string | null;
  to_addresses: EmailRecipient[];
  cc_addresses: EmailRecipient[];
  subject: string;
  snippet: string;
  size_bytes: number;
  is_read: boolean;
  is_starred: boolean;
  is_draft: boolean;
  is_answered: boolean;
  has_attachments: boolean;
  spam_score?: number | null;
  spam_status?: string | null;
  virus_status?: string | null;
  scheduled_at?: string | null;
  snoozed_until?: string | null;
  sent_at?: string | null;
  received_at?: string | null;
  labels: HeadlessLabel[];
}

export interface HeadlessMessageDetail extends HeadlessMessageSummary {
  bcc_addresses?: EmailRecipient[];
  reply_to?: string | null;
  in_reply_to?: string | null;
  references_header?: string | null;
  body_text?: string | null;
  body_html?: string | null;
  headers_json?: Record<string, unknown>;
  auth_results?: Record<string, unknown>;
  attachments: HeadlessAttachment[];
}

export interface PaginatedMessages {
  items: HeadlessMessageSummary[];
  total: number;
  page: number;
  page_size: number;
}

export interface MailFilterCondition {
  field: string;
  operator: string;
  value: string;
}

export interface MailFilterAction {
  type: 'move_to_folder' | 'add_label' | 'mark_read' | 'star' | 'forward' | 'discard';
  value?: string | null;
}

export interface MailFilterRule {
  id: string;
  mailbox_id: string;
  name: string;
  priority: number;
  is_active: boolean;
  match_all: boolean;
  conditions: MailFilterCondition[];
  actions: MailFilterAction[];
  stop_processing: boolean;
  created_at?: string | null;
}

export interface MailWebhook {
  id: string;
  name: string;
  url: string;
  events: string[];
  mailbox_id?: string | null;
  domain_id?: string | null;
  is_active: boolean;
  secret?: string;
  created_at?: string | null;
}

export interface MailWebhookDelivery {
  id: string;
  subscription_id: string;
  event_type: string;
  status: string;
  http_status?: number | null;
  response_body?: string | null;
  attempts: number;
  created_at?: string | null;
  delivered_at?: string | null;
}

export interface OutboundQueueItem {
  id: string;
  message_id: string;
  mailbox_id: string;
  sender_address: string;
  recipient_address: string;
  status: string;
  attempts: number;
  max_attempts: number;
  next_attempt_at?: string | null;
  last_error?: string | null;
  remote_mx?: string | null;
  remote_response?: string | null;
  delivered_at?: string | null;
  created_at?: string | null;
}

export interface MailApiKey {
  id: string;
  name: string;
  key_prefix: string;
  scopes: string[];
  allowed_domains: string[];
  last_used_at?: string | null;
  expires_at?: string | null;
  is_active: boolean;
  created_at?: string | null;
  api_key?: string;
}

export interface MailAuditLog {
  id: string;
  actor_type: string;
  actor_id?: string | null;
  actor_email?: string | null;
  action: string;
  resource_type?: string | null;
  resource_id?: string | null;
  details?: Record<string, unknown> | string | null;
  created_at?: string | null;
}

export interface MailAdminStats {
  domains?: number;
  accounts?: number;
  mailboxes?: number;
  messages?: number;
  spam_messages?: number;
  used_bytes?: number;
  queue_pending?: number;
  queue_failed?: number;
  [key: string]: unknown;
}

export const MAIL_WEBHOOK_EVENTS = [
  '*',
  'message.received',
  'message.sent',
  'message.delivered',
  'message.bounced',
  'message.failed',
] as const;

export const MAIL_API_KEY_SCOPES = [
  'mail:read',
  'mail:send',
  'mail:manage',
  'admin:all',
  '*',
] as const;
