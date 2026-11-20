export type ComplaintStatus = 'PENDING' | 'RESOLVED' | 'REJECTED';

export interface Complaint {
  id: string;
  conversationUid?: string;
  driverUid?: string;
  driverName?: string;
  driverPhone?: string;
  passengerUid?: string;
  passengerName?: string;
  passengerPhone?: string;
  tripUid?: string;
  category: string;
  description: string;
  status: ComplaintStatus;
  createdAt: string;
  resolvedAt?: string;
  adminNotes?: string;
}

export interface ComplaintStats {
  total: number;
  pending: number;
  resolved: number;
  rejected: number;
}

