export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type TaskStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export interface TaskUser {
  id: number;
  uid: string;
  fullName: string;
  email: string;
}

export interface EmployeeTask {
  id: number;
  uid: string;
  title: string;
  description: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string;
  assignedToUser: TaskUser;
  createdByUser: TaskUser;
  completedAt?: string;
  notes?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeTaskStats {
  totalTasks: number;
  countByStatus: Record<TaskStatus, number>;
  countByPriority: Record<TaskPriority, number>;
  overdueTasksCount: number;
  completedTasksCount: number;
}
