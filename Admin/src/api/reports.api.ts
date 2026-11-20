import { api } from './axios';
import { PageResponse } from '../types/api';

export type ReportStatus = 'SUBMITTED' | 'REVIEWED';

export interface AdminWeeklyReport {
  uid: string;
  adminUid: string;
  adminFullName?: string;
  adminEmail?: string;
  title: string;
  content: string;
  startDate: string;
  endDate: string;
  status: ReportStatus;
  superAdminNotes?: string;
  reviewedByUid?: string;
  reviewedByFullName?: string;
  reviewedAt?: string;
  createdAt?: string;
}

export interface SubmitReportRequest {
  title: string;
  content: string;
  startDate: string;
  endDate: string;
}

export interface ReviewReportRequest {
  superAdminNotes: string;
  status: ReportStatus;
}

export const reportsApi = {
  submitReport: async (data: SubmitReportRequest): Promise<AdminWeeklyReport> => {
    const response = await api.post<AdminWeeklyReport>('/api/v1/admin/reports/weekly', data);
    return response.data;
  },

  getMyReports: async (params: { page: number; size: number }): Promise<PageResponse<AdminWeeklyReport>> => {
    const response = await api.get<PageResponse<AdminWeeklyReport>>('/api/v1/admin/reports/weekly/my', { params });
    return response.data;
  },

  getAllReports: async (params: { page: number; size: number }): Promise<PageResponse<AdminWeeklyReport>> => {
    const response = await api.get<PageResponse<AdminWeeklyReport>>('/api/v1/admin/reports/weekly', { params });
    return response.data;
  },

  getReportById: async (uid: string): Promise<AdminWeeklyReport> => {
    const response = await api.get<AdminWeeklyReport>(`/api/v1/admin/reports/weekly/${uid}`);
    return response.data;
  },

  reviewReport: async (uid: string, data: ReviewReportRequest): Promise<AdminWeeklyReport> => {
    const response = await api.patch<AdminWeeklyReport>(`/api/v1/admin/reports/weekly/${uid}/review`, data);
    return response.data;
  },
};
