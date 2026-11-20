export type ReviewType = 'POSITIVE' | 'NEGATIVE';

export interface Review {
  id: number;
  uid: string;
  bookingId: string;
  tripId: string;
  passengerUid: string;
  passengerName: string;
  passengerEmail: string;
  passengerPhone: string;
  driverUid: string;
  driverName: string;
  driverEmail: string;
  driverPhone: string;
  rating: number;
  reviewType: ReviewType;
  tags: string[];
  comment?: string;
  active: boolean;
  createdAt: string;
}

export interface ReviewStats {
  totalReviews: number;
  platformAverageRating: number;
  positiveCount: number;
  negativeCount: number;
  countByRating: Record<'1' | '2' | '3' | '4' | '5', number>;
}

export interface DriverReviewStats {
  averageRating: number;
  totalReviews: number;
  countByRating: Record<'1' | '2' | '3' | '4' | '5', number>;
  topTags?: Record<string, number>;
}
