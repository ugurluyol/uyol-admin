import { api } from './axios';
import {
  AdminDriverDetailsDto,
  AdminDriverTripDto,
  DriverListItem,
  DriverPublicProfileResponseDto,
} from '../types/driver';
import { AdminDeletedUserItemDto } from '../types/user';
import { PageResponse } from '../types/api';

export const driversApi = {
  getDrivers: async (params: {
    page: number;
    size: number;
    search?: string;
    active?: boolean;
    status?: string;
    deleted?: boolean;
  }): Promise<PageResponse<DriverListItem>> => {
    const response = await api.get<PageResponse<DriverListItem>>('/api/v1/admin/drivers', { params });
    return response.data;
  },

  getDeletedDrivers: async (params: {
    page: number;
    size: number;
    search?: string;
  }): Promise<PageResponse<AdminDeletedUserItemDto>> => {
    const response = await api.get<PageResponse<AdminDeletedUserItemDto>>(
      '/api/v1/admin/drivers/deleted',
      { params }
    );
    return response.data;
  },

  getDriverById: async (id: string): Promise<DriverPublicProfileResponseDto> => {
    const response = await api.get<DriverPublicProfileResponseDto>(`/api/v1/admin/drivers/${id}`);
    return response.data;
  },

  getDriverDetails: async (id: string): Promise<AdminDriverDetailsDto> => {
    const response = await api.get<AdminDriverDetailsDto>(`/api/v1/admin/drivers/${id}/details`);
    return response.data;
  },

  getDriverTrips: async (
    driverId: string,
    params: { page?: number; size?: number } = { page: 0, size: 50 }
  ): Promise<PageResponse<AdminDriverTripDto>> => {
    const response = await api.get<PageResponse<AdminDriverTripDto>>(
      `/api/v1/admin/drivers/${driverId}/trips`,
      { params }
    );
    return response.data;
  },

  updateBalance: async (
    id: string,
    data: { amount: number; operationType: 'TOP_UP' | 'DEDUCT' | 'SET' }
  ): Promise<void> => {
    await api.patch(`/api/v1/admin/drivers/${id}/balance`, data);
  },

  deleteDriver: async (id: string, reason?: string): Promise<void> => {
    await api.delete(`/api/v1/admin/drivers/${id}`, {
      data: reason ? { reason } : undefined,
    });
  },
};
