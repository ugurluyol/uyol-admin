export interface PageResponse<T> {
  totalElements: number;
  totalPages: number;
  size?: number;
  number?: number;
  content: T[];
  empty?: boolean;
  first?: boolean;
  last?: boolean;
  numberOfElements?: number;
  page?: number;
  pageNumber?: number;
  pageSize?: number;
  hasNext?: boolean;
}

export interface ApiError {
  message?: string;
  status?: number;
  errors?: {
    [key: string]: string;
  };
}
