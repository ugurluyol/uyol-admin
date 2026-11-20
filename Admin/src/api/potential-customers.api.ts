import { api } from './axios';
import { PageResponse } from '../types/api';
import {
  PotentialCustomer,
  PotentialCustomerStats,
  ExcelImportResponse,
  LeadStatus,
  LeadType,
} from '../types/potential-customer';

export interface GetPotentialCustomersParams {
  page: number;
  size: number;
  search?: string;
  leadType?: LeadType | '';
  status?: LeadStatus | '';
  assignedAdminId?: number | '';
  direction?: string;
}

export interface CreatePotentialCustomerDto {
  fullName?: string | null;
  phoneNumber: string;
  leadType: LeadType;
  direction?: string;
  notes?: string;
}

export interface UpdatePotentialCustomerStatusDto {
  status: LeadStatus;
  notes?: string;
}

export const potentialCustomersApi = {
  getPotentialCustomers: async (
    params: GetPotentialCustomersParams
  ): Promise<PageResponse<PotentialCustomer>> => {
    // Strip empty strings from request params
    const cleanParams = Object.entries(params).reduce((acc, [key, val]) => {
      if (val !== '') {
        acc[key] = val;
      }
      return acc;
    }, {} as any);

    const response = await api.get<PageResponse<PotentialCustomer>>(
      '/api/v1/admin/potential-customers',
      { params: cleanParams }
    );
    return response.data;
  },

  getPotentialCustomerById: async (uid: string): Promise<PotentialCustomer> => {
    const response = await api.get<PotentialCustomer>(
      `/api/v1/admin/potential-customers/${uid}`
    );
    return response.data;
  },

  createPotentialCustomer: async (
    data: CreatePotentialCustomerDto
  ): Promise<PotentialCustomer> => {
    const response = await api.post<PotentialCustomer>(
      '/api/v1/admin/potential-customers',
      data
    );
    return response.data;
  },

  updatePotentialCustomer: async (
    uid: string,
    data: CreatePotentialCustomerDto
  ): Promise<PotentialCustomer> => {
    const response = await api.put<PotentialCustomer>(
      `/api/v1/admin/potential-customers/${uid}`,
      data
    );
    return response.data;
  },

  deletePotentialCustomer: async (uid: string): Promise<void> => {
    await api.delete(`/api/v1/admin/potential-customers/${uid}`);
  },

  updateStatus: async (
    uid: string,
    data: UpdatePotentialCustomerStatusDto
  ): Promise<PotentialCustomer> => {
    const response = await api.patch<PotentialCustomer>(
      `/api/v1/admin/potential-customers/${uid}/status`,
      data
    );
    return response.data;
  },

  assignAdmin: async (uid: string, adminId: number): Promise<PotentialCustomer> => {
    const response = await api.patch<PotentialCustomer>(
      `/api/v1/admin/potential-customers/${uid}/assign`,
      { adminId }
    );
    return response.data;
  },

  getStats: async (): Promise<PotentialCustomerStats> => {
    const response = await api.get<PotentialCustomerStats>(
      '/api/v1/admin/potential-customers/stats'
    );
    return response.data;
  },

  importExcel: async (file: File): Promise<ExcelImportResponse> => {
    const formData = new FormData();
    formData.append('file', file);
    const response = await api.post<ExcelImportResponse>(
      '/api/v1/admin/potential-customers/import-excel',
      formData,
      {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      }
    );
    return response.data;
  },

  exportExcel: async (params: Partial<GetPotentialCustomersParams>): Promise<Blob> => {
    const cleanParams = Object.entries(params).reduce((acc, [key, val]) => {
      if (val !== '') {
        acc[key] = val;
      }
      return acc;
    }, {} as any);

    const response = await api.get('/api/v1/admin/potential-customers/export-excel', {
      params: cleanParams,
      responseType: 'blob',
    });
    return response.data;
  },

  downloadTemplate: async (): Promise<Blob> => {
    const response = await api.get(
      '/api/v1/admin/potential-customers/template-excel',
      {
        responseType: 'blob',
      }
    );
    return response.data;
  },

  getMyAssignedLeads: async (params: {
    page: number;
    size: number;
    search?: string;
    leadType?: LeadType | '';
    status?: LeadStatus | '';
    direction?: string;
  }): Promise<PageResponse<PotentialCustomer>> => {
    const cleanParams = Object.entries(params).reduce((acc, [key, val]) => {
      if (val !== '') {
        acc[key] = val;
      }
      return acc;
    }, {} as any);

    const response = await api.get<PageResponse<PotentialCustomer>>(
      '/api/v1/employee/leads/my',
      { params: cleanParams }
    );
    return response.data;
  },
};
