import axios, { InternalAxiosRequestConfig } from 'axios';
import {
  CreateMailAccountRequest,
  MailAccountItem,
  MailAccountsResponse,
  MailFolder,
  MailListResponse,
  MailMessageDetail,
  MailSessionStatus,
  UpdateMailAccountRequest,
} from '../types/mail';

const mailClient = axios.create({
  baseURL: '',
  headers: {
    'Content-Type': 'application/json',
  },
});

mailClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const accessToken = localStorage.getItem('uyol_access_token');
  const mailSession = localStorage.getItem('uyol_mail_session');
  const accountsToken = localStorage.getItem('uyol_accounts_access_token');
  if (accessToken && config.headers) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  if (mailSession && config.headers) {
    config.headers['X-Mail-Session'] = mailSession;
  }
  if (accountsToken && config.headers) {
    config.headers['X-Accounts-Authorization'] = `Bearer ${accountsToken}`;
  }
  return config;
});

export const mailApi = {
  getSession: async (): Promise<MailSessionStatus> => {
    const res = await mailClient.get<MailSessionStatus>('/mail-api/auth/session');
    return res.data;
  },

  connectMailbox: async (
    email: string,
    password: string
  ): Promise<{ mailSession: string; mailEmail: string; isSuperAdmin: boolean }> => {
    const res = await mailClient.post('/mail-api/auth/connect-mailbox', { email, password });
    return res.data;
  },

  getFolders: async (): Promise<{ email: string; folders: MailFolder[] }> => {
    const res = await mailClient.get<{ email: string; folders: MailFolder[] }>('/mail-api/folders');
    return res.data;
  },

  getMessages: async (params: {
    folder?: string;
    page?: number;
    pageSize?: number;
    search?: string;
    filter?: 'all' | 'unread' | 'starred';
  }): Promise<MailListResponse> => {
    const res = await mailClient.get<MailListResponse>('/mail-api/messages', { params });
    return res.data;
  },

  getMessage: async (uid: string, folder: string, markSeen = true): Promise<MailMessageDetail> => {
    const res = await mailClient.get<MailMessageDetail>(`/mail-api/messages/${uid}`, {
      params: { folder, markSeen },
    });
    return res.data;
  },

  downloadAttachment: async (uid: string, index: number, folder: string, filename: string): Promise<void> => {
    const res = await mailClient.get(`/mail-api/messages/${uid}/attachments/${index}`, {
      params: { folder },
      responseType: 'blob',
    });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },

  sendMessage: async (formData: FormData): Promise<{ status: string; messageId: string }> => {
    const res = await mailClient.post('/mail-api/messages/send', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },

  saveDraft: async (formData: FormData): Promise<{ status: string }> => {
    const res = await mailClient.post('/mail-api/messages/draft', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },

  updateFlags: async (
    uid: string,
    payload: { folder: string; seen?: boolean; flagged?: boolean }
  ): Promise<void> => {
    await mailClient.patch(`/mail-api/messages/${uid}/flags`, payload);
  },

  bulkFlags: async (payload: {
    folder: string;
    uids: string[];
    seen?: boolean;
    flagged?: boolean;
  }): Promise<void> => {
    await mailClient.post('/mail-api/messages/bulk-flags', payload);
  },

  moveMessages: async (payload: {
    sourceFolder: string;
    targetFolder: string;
    uids: string[];
  }): Promise<void> => {
    await mailClient.post('/mail-api/messages/move', payload);
  },

  deleteMessages: async (payload: {
    folder: string;
    uids: string[];
    permanent?: boolean;
  }): Promise<void> => {
    await mailClient.post('/mail-api/messages/delete', payload);
  },

  emptyTrash: async (): Promise<{ status: string; deleted: number }> => {
    const res = await mailClient.post('/mail-api/folders/empty-trash');
    return res.data;
  },

  changeOwnPassword: async (
    currentPassword: string,
    newPassword: string
  ): Promise<{ status: string; message: string; mailSession: string }> => {
    const res = await mailClient.post('/mail-api/password/change', {
      currentPassword,
      newPassword,
    });
    return res.data;
  },

  updateOwnProfile: async (
    firstName: string,
    lastName: string
  ): Promise<{ status: string; message: string }> => {
    const res = await mailClient.patch('/mail-api/profile', { firstName, lastName });
    return res.data;
  },

  // Superadmin Mail Accounts Management
  getAccounts: async (): Promise<MailAccountsResponse> => {
    const res = await mailClient.get<MailAccountsResponse>('/mail-api/accounts');
    return res.data;
  },

  createAccount: async (
    data: CreateMailAccountRequest
  ): Promise<{ status: string; message: string; account: MailAccountItem }> => {
    const res = await mailClient.post('/mail-api/accounts', data);
    return res.data;
  },

  updateAccount: async (
    email: string,
    data: UpdateMailAccountRequest
  ): Promise<{ status: string; account: MailAccountItem }> => {
    const res = await mailClient.patch(`/mail-api/accounts/${encodeURIComponent(email)}`, data);
    return res.data;
  },

  resetAccountPassword: async (
    email: string,
    newPassword: string
  ): Promise<{ status: string; message: string }> => {
    const res = await mailClient.patch(
      `/mail-api/accounts/${encodeURIComponent(email)}/password`,
      { newPassword }
    );
    return res.data;
  },

  deleteAccount: async (email: string): Promise<{ status: string; message: string }> => {
    const res = await mailClient.delete(`/mail-api/accounts/${encodeURIComponent(email)}`);
    return res.data;
  },

  uploadAccountPhoto: async (
    email: string,
    file: File
  ): Promise<{ status: string; message: string; profilePictureUrl: string; account: MailAccountItem }> => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await mailClient.post(`/mail-api/accounts/${encodeURIComponent(email)}/photo`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },

  deleteAccountPhoto: async (
    email: string
  ): Promise<{ status: string; message: string; account: MailAccountItem }> => {
    const res = await mailClient.delete(`/mail-api/accounts/${encodeURIComponent(email)}/photo`);
    return res.data;
  },
};
