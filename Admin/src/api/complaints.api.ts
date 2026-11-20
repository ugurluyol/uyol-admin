import { api } from './axios';
import { PageResponse } from '../types/api';
import { Complaint, ComplaintStats, ComplaintStatus } from '../types/complaint';

export interface GetComplaintsParams {
  page: number;
  size: number;
  status?: ComplaintStatus | '';
  category?: string;
  search?: string;
}

const STORAGE_KEY = 'uyol_admin_complaints';

// Initial seed mock complaints if nothing in storage
const INITIAL_COMPLAINTS: Complaint[] = [
  {
    id: 'cmp-001',
    conversationUid: 'conv-101',
    driverUid: 'drv-01',
    driverName: 'Elgun Garayev',
    driverPhone: '+994501234567',
    passengerUid: 'usr-01',
    passengerName: 'Keklik Haciyeva',
    passengerPhone: '+994559876543',
    tripUid: 'trip-901',
    category: 'Kobud davranış',
    description: 'Sürücü səfər zamanı sərnişinlə kobud danışdı və yol boyu telefonla danışmağa davam etdi.',
    status: 'PENDING',
    createdAt: new Date(Date.now() - 3600000 * 2).toISOString(),
  },
  {
    id: 'cmp-002',
    conversationUid: 'conv-102',
    driverUid: 'drv-02',
    driverName: 'Zakir Asirli',
    driverPhone: '+994503332211',
    passengerUid: 'usr-02',
    passengerName: 'Rəşad Quliyev',
    passengerPhone: '+994702221100',
    tripUid: 'trip-902',
    category: 'Gəlmədi / çox gecikdi',
    description: 'Qeyd olunan ünvana 40 dəqiqə gecikdi, zənglərə cavab vermədi.',
    status: 'PENDING',
    createdAt: new Date(Date.now() - 3600000 * 24).toISOString(),
  },
  {
    id: 'cmp-003',
    conversationUid: 'conv-103',
    driverUid: 'drv-03',
    driverName: 'Azər Əliyev',
    driverPhone: '+994554443322',
    passengerUid: 'usr-03',
    passengerName: 'Nigar Məmmədova',
    passengerPhone: '+994518889900',
    tripUid: 'trip-903',
    category: 'Təhlükəli idarəetmə',
    description: 'Magistralda sürət həddini aşaraq təhlükəli manevrlər edirdi.',
    status: 'RESOLVED',
    createdAt: new Date(Date.now() - 3600000 * 72).toISOString(),
    resolvedAt: new Date(Date.now() - 3600000 * 48).toISOString(),
    adminNotes: 'Sürücü ilə əlaqə saxlanıldı və xəbərdarlıq edildi.',
  },
];

const getStoredComplaints = (): Complaint[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_COMPLAINTS));
    return INITIAL_COMPLAINTS;
  } catch {
    return INITIAL_COMPLAINTS;
  }
};

const saveStoredComplaints = (list: Complaint[]) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {}
};

export const complaintsApi = {
  getComplaints: async (params: GetComplaintsParams): Promise<PageResponse<Complaint>> => {
    try {
      const cleanParams = Object.entries(params).reduce((acc, [key, val]) => {
        if (val !== '') acc[key] = val;
        return acc;
      }, {} as any);
      const res = await api.get<PageResponse<Complaint>>('/api/v1/admin/complaints', { params: cleanParams });
      return res.data;
    } catch {
      // Fallback local storage filtering
      let list = getStoredComplaints();
      if (params.status) {
        list = list.filter((c) => c.status === params.status);
      }
      if (params.category) {
        list = list.filter((c) => c.category === params.category);
      }
      if (params.search) {
        const q = params.search.toLowerCase();
        list = list.filter(
          (c) =>
            (c.driverName && c.driverName.toLowerCase().includes(q)) ||
            (c.passengerName && c.passengerName.toLowerCase().includes(q)) ||
            (c.description && c.description.toLowerCase().includes(q))
        );
      }
      return {
        totalElements: list.length,
        totalPages: Math.ceil(list.length / params.size) || 1,
        size: params.size,
        number: params.page,
        content: list.slice(params.page * params.size, (params.page + 1) * params.size),
        empty: list.length === 0,
        first: params.page === 0,
        last: (params.page + 1) * params.size >= list.length,
      };
    }
  },

  getStats: async (): Promise<ComplaintStats> => {
    try {
      const res = await api.get<ComplaintStats>('/api/v1/admin/complaints/stats');
      return res.data;
    } catch {
      const list = getStoredComplaints();
      return {
        total: list.length,
        pending: list.filter((c) => c.status === 'PENDING').length,
        resolved: list.filter((c) => c.status === 'RESOLVED').length,
        rejected: list.filter((c) => c.status === 'REJECTED').length,
      };
    }
  },

  updateComplaintStatus: async (id: string, status: ComplaintStatus, adminNotes?: string): Promise<Complaint> => {
    try {
      const res = await api.patch<Complaint>(`/api/v1/admin/complaints/${id}/status`, { status, adminNotes });
      return res.data;
    } catch {
      const list = getStoredComplaints();
      const idx = list.findIndex((c) => c.id === id);
      if (idx !== -1) {
        list[idx] = {
          ...list[idx],
          status,
          adminNotes: adminNotes ?? list[idx].adminNotes,
          resolvedAt: status !== 'PENDING' ? new Date().toISOString() : undefined,
        };
        saveStoredComplaints(list);
        return list[idx];
      }
      throw new Error('Complaint not found');
    }
  },

  deleteComplaint: async (id: string): Promise<void> => {
    try {
      await api.delete(`/api/v1/admin/complaints/${id}`);
    } catch {}
    const list = getStoredComplaints().filter((c) => c.id !== id);
    saveStoredComplaints(list);
  },
};

