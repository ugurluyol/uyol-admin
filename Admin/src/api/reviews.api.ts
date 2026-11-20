import { api } from './axios';
import { PageResponse } from '../types/api';
import { Review, ReviewStats, DriverReviewStats } from '../types/review';

export interface GetReviewsParams {
  page: number;
  size: number;
  rating?: number | '';
  reviewType?: 'POSITIVE' | 'NEGATIVE' | '';
  driverId?: string;
  search?: string;
}

export const reviewsApi = {
  getReviews: async (params: GetReviewsParams): Promise<PageResponse<Review>> => {
    const cleanParams = Object.entries(params).reduce((acc, [key, val]) => {
      if (val !== '') acc[key] = val;
      return acc;
    }, {} as any);

    const response = await api.get<PageResponse<Review>>('/api/v1/admin/reviews', { params: cleanParams });
    return response.data;
  },

  getReviewStats: async (): Promise<ReviewStats> => {
    const response = await api.get<ReviewStats>('/api/v1/admin/reviews/stats');
    return response.data;
  },

  deleteReview: async (reviewUid: string): Promise<void> => {
    await api.delete(`/api/v1/admin/reviews/${reviewUid}`);
  },

  getDriverReviews: async (driverId: string): Promise<PageResponse<Review>> => {
    // Standard driver reviews listing (e.g. for drivers profile review list)
    const response = await api.get<PageResponse<Review>>(`/api/v1/drivers/${driverId}/reviews`);
    return response.data;
  },

  getDriverReviewStats: async (driverId: string): Promise<DriverReviewStats> => {
    const response = await api.get<DriverReviewStats>(`/api/v1/drivers/${driverId}/review-stats`);
    return response.data;
  },
};
