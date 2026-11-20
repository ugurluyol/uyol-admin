import { api } from './axios';
import { UserProfileResponseDto, UserListItem, AdminDeletedUserItemDto } from '../types/user';
import { PageResponse } from '../types/api';

export const usersApi = {
  getCurrentProfile: async (): Promise<UserProfileResponseDto> => {
    const response = await api.get<UserProfileResponseDto>('/api/v1/users/me');
    return response.data;
  },

  uploadProfilePhoto: async (file: File, replace = false): Promise<UserProfileResponseDto> => {
    const formData = new FormData();
    formData.append('file', file);
    const method = replace ? api.put : api.post;
    const response = await method<UserProfileResponseDto>('/api/v1/users/me/profile-photo', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return response.data;
  },

  deleteProfilePhoto: async (): Promise<UserProfileResponseDto> => {
    const response = await api.delete<UserProfileResponseDto>('/api/v1/users/me/profile-photo');
    return response.data;
  },
  
  getUsers: async (params: { page: number; size: number; search?: string; role?: string; active?: boolean }): Promise<PageResponse<UserListItem>> => {
    const response = await api.get<PageResponse<UserListItem>>('/api/v1/admin/users', { params });
    return response.data;
  },

  getDeletedUsers: async (params: { page: number; size: number; search?: string }): Promise<PageResponse<AdminDeletedUserItemDto>> => {
    const response = await api.get<PageResponse<AdminDeletedUserItemDto>>('/api/v1/admin/users/deleted', { params });
    return response.data;
  },

  getUserById: async (id: string): Promise<UserProfileResponseDto> => {
    const response = await api.get<UserProfileResponseDto>(`/api/v1/admin/users/${id}`);
    return response.data;
  },

  blockUser: async (id: string): Promise<void> => {
    await api.patch(`/api/v1/admin/users/${id}/block`);
  },

  unblockUser: async (id: string): Promise<void> => {
    await api.patch(`/api/v1/admin/users/${id}/unblock`);
  },

  deleteUser: async (id: string, reason?: string): Promise<void> => {
    await api.delete(`/api/v1/admin/users/${id}`, {
      data: reason ? { reason } : undefined,
    });
  },
};

