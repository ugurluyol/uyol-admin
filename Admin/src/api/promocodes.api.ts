import { api } from './axios';
import { PromocodeResponse, CreatePromocodeRequest, UpdatePromocodeRequest } from '../types/promocode';

export const promocodesApi = {
  getPromocodes: async (): Promise<PromocodeResponse[]> => {
    const response = await api.get<PromocodeResponse[]>('/api/v1/admin/promocodes');
    return response.data;
  },

  getPromocodeById: async (id: number): Promise<PromocodeResponse> => {
    const response = await api.get<PromocodeResponse>(`/api/v1/admin/promocodes/${id}`);
    return response.data;
  },

  createPromocode: async (data: CreatePromocodeRequest): Promise<PromocodeResponse> => {
    const response = await api.post<PromocodeResponse>('/api/v1/admin/promocodes', data);
    return response.data;
  },

  updatePromocode: async (id: number, data: UpdatePromocodeRequest): Promise<PromocodeResponse> => {
    const response = await api.put<PromocodeResponse>(`/api/v1/admin/promocodes/${id}`, data);
    return response.data;
  },

  deletePromocode: async (id: number): Promise<void> => {
    await api.delete(`/api/v1/admin/promocodes/${id}`);
  },
};
