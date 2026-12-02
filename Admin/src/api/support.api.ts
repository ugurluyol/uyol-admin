import { api } from './axios';
import {
  AdminAvailabilityStatus,
  OnlineAdminDto,
  SupportChatFilter,
  SupportChatSummary,
  SupportMessage,
  SupportQueueStats,
} from '../types/support';

const extractList = <T>(payload: any): T[] => {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.content)) return payload.content;
  if (Array.isArray(payload?.data?.content)) return payload.data.content;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.messages)) return payload.messages;
  return [];
};

const normalizeMessage = (m: any): SupportMessage => ({
  ...m,
  id: String(m.id ?? m.messageId ?? `${m.time || m.createdAt || Date.now()}_${Math.random()}`),
  content: m.content ?? m.message ?? '',
  contentType: m.contentType ?? 'TEXT',
  senderRole: m.senderRole ?? 'USER',
  time: m.time ?? m.createdAt ?? '',
});

export const supportApi = {
  getChats: async (params: {
    filter: SupportChatFilter;
    page?: number;
    size?: number;
  }): Promise<SupportChatSummary[]> => {
    const response = await api.get('/api/v1/admin/support/chats', {
      params: {
        filter: params.filter,
        page: params.page ?? 0,
        size: params.size ?? 50,
      },
    });
    return extractList<SupportChatSummary>(response.data);
  },

  getMessages: async (
    conversationUid: string,
    page = 0,
    size = 100
  ): Promise<SupportMessage[]> => {
    const response = await api.get(
      `/api/v1/admin/support/chats/${conversationUid}/messages`,
      { params: { page, size } }
    );
    return extractList<any>(response.data).map(normalizeMessage);
  },

  sendMessage: async (
    conversationUid: string,
    payload: { content: string; contentType?: 'TEXT' | 'IMAGE' | 'LOCATION' }
  ): Promise<SupportMessage> => {
    const response = await api.post<any>(
      `/api/v1/admin/support/chats/${conversationUid}/messages`,
      {
        content: payload.content,
        contentType: payload.contentType ?? 'TEXT',
      }
    );
    return normalizeMessage(response.data);
  },

  markAsRead: async (conversationUid: string): Promise<void> => {
    await api.patch(`/api/v1/admin/support/chats/${conversationUid}/read`);
  },

  resolveChat: async (conversationUid: string): Promise<SupportChatSummary> => {
    const response = await api.post<SupportChatSummary>(
      `/api/v1/admin/support/chats/${conversationUid}/resolve`
    );
    return response.data;
  },

  transferChat: async (
    conversationUid: string,
    targetAdminUid: string | null = null
  ): Promise<SupportChatSummary> => {
    const response = await api.post<SupportChatSummary>(
      `/api/v1/admin/support/chats/${conversationUid}/transfer`,
      { targetAdminUid }
    );
    return response.data;
  },

  claimChat: async (conversationUid: string): Promise<SupportChatSummary> => {
    const response = await api.post<SupportChatSummary>(
      `/api/v1/admin/support/chats/${conversationUid}/claim`
    );
    return response.data;
  },

  getAvailability: async (): Promise<AdminAvailabilityStatus> => {
    const response = await api.get<AdminAvailabilityStatus>(
      '/api/v1/admin/support/availability'
    );
    return response.data;
  },

  updateAvailability: async (payload: {
    isAvailable: boolean;
    maxConcurrentChats?: number;
  }): Promise<AdminAvailabilityStatus> => {
    const response = await api.patch<AdminAvailabilityStatus>(
      '/api/v1/admin/support/availability',
      payload
    );
    return response.data;
  },

  sendHeartbeat: async (): Promise<AdminAvailabilityStatus | void> => {
    const response = await api.post<AdminAvailabilityStatus>(
      '/api/v1/admin/support/heartbeat'
    );
    return response.data;
  },

  getQueueStats: async (): Promise<SupportQueueStats> => {
    const response = await api.get<SupportQueueStats>('/api/v1/admin/support/queue');
    return response.data;
  },

  getOnlineAgents: async (): Promise<OnlineAdminDto[]> => {
    const response = await api.get<OnlineAdminDto[]>('/api/v1/admin/support/agents');
    return extractList<OnlineAdminDto>(response.data);
  },
};
