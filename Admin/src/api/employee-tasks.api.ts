import { api } from './axios';
import { PageResponse } from '../types/api';
import { 
  EmployeeTask, 
  EmployeeTaskStats, 
  TaskPriority, 
  TaskStatus 
} from '../types/employee-task';

export interface GetTasksParams {
  page: number;
  size: number;
  search?: string;
  status?: TaskStatus | '';
  priority?: TaskPriority | '';
  assignedToUserId?: number | '';
}

export interface CreateTaskDto {
  title: string;
  description: string;
  priority: TaskPriority;
  dueDate: string;
  assignedToUserId?: number;
  assignedToUserUid?: string;
}

export interface UpdateTaskStatusDto {
  status: TaskStatus;
  notes?: string;
}

export const employeeTasksApi = {
  // ----------------------------------------------------
  // Employee Endpoints
  // ----------------------------------------------------
  getMyTasks: async (params: { page: number; size: number; status?: TaskStatus | ''; priority?: TaskPriority | '' }): Promise<PageResponse<EmployeeTask>> => {
    const cleanParams = Object.entries(params).reduce((acc, [key, val]) => {
      if (val !== '') acc[key] = val;
      return acc;
    }, {} as any);

    const response = await api.get<PageResponse<EmployeeTask>>('/api/v1/employee/tasks/my', { params: cleanParams });
    return response.data;
  },

  getEmployeeTaskById: async (uid: string): Promise<EmployeeTask> => {
    const response = await api.get<EmployeeTask>(`/api/v1/employee/tasks/${uid}`);
    return response.data;
  },

  updateMyTaskStatus: async (uid: string, data: UpdateTaskStatusDto): Promise<EmployeeTask> => {
    const response = await api.patch<EmployeeTask>(`/api/v1/employee/tasks/${uid}/status`, data);
    return response.data;
  },

  // ----------------------------------------------------
  // Admin Endpoints
  // ----------------------------------------------------
  getAdminTasks: async (params: GetTasksParams): Promise<PageResponse<EmployeeTask>> => {
    const cleanParams = Object.entries(params).reduce((acc, [key, val]) => {
      if (val !== '') acc[key] = val;
      return acc;
    }, {} as any);

    const response = await api.get<PageResponse<EmployeeTask>>('/api/v1/admin/employee-tasks', { params: cleanParams });
    return response.data;
  },

  getAdminTaskById: async (uid: string): Promise<EmployeeTask> => {
    const response = await api.get<EmployeeTask>(`/api/v1/admin/employee-tasks/${uid}`);
    return response.data;
  },

  createTask: async (data: CreateTaskDto): Promise<EmployeeTask> => {
    const response = await api.post<EmployeeTask>('/api/v1/admin/employee-tasks', data);
    return response.data;
  },

  updateTask: async (uid: string, data: Partial<CreateTaskDto>): Promise<EmployeeTask> => {
    const response = await api.put<EmployeeTask>(`/api/v1/admin/employee-tasks/${uid}`, data);
    return response.data;
  },

  deleteTask: async (uid: string): Promise<void> => {
    await api.delete(`/api/v1/admin/employee-tasks/${uid}`);
  },

  getAdminTaskStats: async (): Promise<EmployeeTaskStats> => {
    const response = await api.get<EmployeeTaskStats>('/api/v1/admin/employee-tasks/stats');
    return response.data;
  },
};
