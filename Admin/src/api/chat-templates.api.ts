import { api } from './axios';
import { PageResponse } from '../types/api';
import {
  ChatTemplateResponse,
  CreateChatTemplateRequest,
  UpdateChatTemplateRequest
} from '../types/chat-template';

export const chatTemplatesApi = {
  getChatTemplates: async (params: {
    page: number;
    size: number;
    search?: string;
    targetRole?: string;
    language?: string;
    category?: string;
    isActive?: boolean;
    active?: boolean;
  }): Promise<PageResponse<ChatTemplateResponse>> => {
    const response = await api.get<PageResponse<ChatTemplateResponse>>('/api/v1/admin/chat-templates', { params });
    return response.data;
  },

  getChatTemplateById: async (id: number): Promise<ChatTemplateResponse> => {
    const response = await api.get<ChatTemplateResponse>(`/api/v1/admin/chat-templates/${id}`);
    return response.data;
  },

  createChatTemplate: async (data: CreateChatTemplateRequest): Promise<ChatTemplateResponse> => {
    const response = await api.post<ChatTemplateResponse>('/api/v1/admin/chat-templates', data);
    return response.data;
  },

  updateChatTemplate: async (id: number, data: UpdateChatTemplateRequest): Promise<ChatTemplateResponse> => {
    const response = await api.put<ChatTemplateResponse>(`/api/v1/admin/chat-templates/${id}`, data);
    return response.data;
  },

  deleteChatTemplate: async (id: number): Promise<void> => {
    await api.delete(`/api/v1/admin/chat-templates/${id}`);
  },

  toggleActiveTemplate: async (id: number): Promise<ChatTemplateResponse> => {
    const response = await api.patch<ChatTemplateResponse>(`/api/v1/admin/chat-templates/${id}/toggle-active`);
    return response.data;
  }
};
