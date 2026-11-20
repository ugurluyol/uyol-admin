export interface PromocodeResponse {
  id: number;
  name: string;
  discountPercentage: number;
  startsAt: string;
  expiresAt: string;
  usageCount: number;
  active: boolean;
}

export interface CreatePromocodeRequest {
  name: string;
  discountPercentage: number;
  startsAt: string;
  expiresAt: string;
  active: boolean;
}

export interface UpdatePromocodeRequest {
  name?: string;
  discountPercentage?: number;
  startsAt?: string;
  expiresAt?: string;
  isActive?: boolean;
}
