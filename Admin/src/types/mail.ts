export interface MailAddress {
  name: string;
  email: string;
}

export interface MailFolder {
  name: string;
  displayName: string;
  type: 'inbox' | 'sent' | 'drafts' | 'archive' | 'spam' | 'trash' | 'custom';
  order: number;
  total: number;
  unread: number;
}

export interface MailMessageSummary {
  uid: string;
  subject: string;
  from: MailAddress;
  to: MailAddress[];
  cc: MailAddress[];
  date: string;
  snippet: string;
  seen: boolean;
  flagged: boolean;
  answered: boolean;
  draft: boolean;
  hasAttachments: boolean;
  size: number;
  messageId: string;
}

export interface MailAttachment {
  index: number;
  filename: string;
  contentType: string;
  size: number;
  isInline: boolean;
  cid?: string | null;
}

export interface MailMessageDetail {
  uid: string;
  folder: string;
  subject: string;
  from: MailAddress;
  to: MailAddress[];
  cc: MailAddress[];
  replyTo: MailAddress[];
  date: string;
  messageId: string;
  references: string;
  inReplyTo: string;
  seen: boolean;
  flagged: boolean;
  answered: boolean;
  draft: boolean;
  size: number;
  bodyHtml: string;
  bodyText: string;
  attachments: MailAttachment[];
}

export interface MailListResponse {
  folder: string;
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  messages: MailMessageSummary[];
}

export interface MailSessionStatus {
  connected: boolean;
  mailEmail: string | null;
  userEmail: string;
  roles: string[];
  isSuperAdmin: boolean;
}

export type MailAdminRole = 'ADMIN' | 'SUPER_ADMIN' | 'NONE';

export interface MailAccountItem {
  email: string;
  username: string;
  uid: string | null;
  firstName: string;
  lastName: string;
  fullName: string;
  adminRole: MailAdminRole;
  roles: string[];
  isActive: boolean;
  hasAdminAccount: boolean;
  profilePictureUrl?: string | null;
  storageBytes: number;
  messageCount: number;
  createdAt: string | null;
}

export interface MailAccountsResponse {
  domain: string;
  accounts: MailAccountItem[];
  stats: {
    totalAccounts: number;
    superAdminCount: number;
    adminCount: number;
    totalStorageBytes: number;
    totalMessages: number;
  };
}

export interface CreateMailAccountRequest {
  username: string;
  password: string;
  firstName?: string;
  lastName?: string;
  role: 'ADMIN' | 'SUPER_ADMIN';
}

export interface UpdateMailAccountRequest {
  firstName?: string;
  lastName?: string;
  role?: 'ADMIN' | 'SUPER_ADMIN';
  isActive?: boolean;
}
