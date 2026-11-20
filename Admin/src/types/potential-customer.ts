export type LeadType = 'DRIVER' | 'USER' | 'OWNER';

export type LeadStatus = 
  | 'NOT_CONTACTED'
  | 'CONTACTED'
  | 'IN_NEGOTIATION'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'CALLBACK_LATER';

export interface AssignedAdmin {
  id: number;
  uid: string;
  fullName?: string | null;
  email: string;
  phoneNumber?: string;
}

export interface CreatedByAdmin {
  id: number;
  fullName?: string | null;
  email: string;
}

export interface PotentialCustomer {
  id: number;
  uid: string;
  fullName?: string | null;
  phoneNumber: string;
  leadType: LeadType;
  direction?: string;
  status: LeadStatus;
  notes?: string;
  assignedAdmin?: AssignedAdmin;
  createdByAdmin?: CreatedByAdmin;
  contactedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PotentialCustomerStats {
  totalLeads: number;
  countByStatus: Record<LeadStatus, number>;
  countByType: Record<LeadType, number>;
  countByAssignedAdmin: Record<string, number>;
}

export interface ExcelImportResponse {
  totalRows: number;
  importedCount: number;
  failedCount: number;
  errors: string[];
}
