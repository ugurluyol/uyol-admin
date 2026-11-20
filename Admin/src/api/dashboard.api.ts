import { api } from './axios';

// Period Type
export type DashboardPeriod = 'TODAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'THIS_YEAR' | 'ALL_TIME' | 'CUSTOM';

export interface DashboardParams {
  period?: DashboardPeriod;
  startDate?: string;
  endDate?: string;
}

// 👑 A. Master Overview Model
export interface MasterOverviewResponse {
  packages: {
    totalPackages: number;
    deliveredPackages: number;
    inTransitPackages: number;
    pendingPackages: number;
    cancelledPackages: number;
    deliverySuccessRatePercentage: number;
  };
  drivers: {
    totalDrivers: number;
    activeDrivers: number;
    newDriversThisPeriod: number;
    pendingOnboardingDrivers: number;
    blockedDrivers: number;
  };
  users: {
    totalUsers: number;
    newUsersThisPeriod: number;
    activeUsers: number;
    blockedUsers: number;
    passengerToDriverRatio: number;
  };
  reviews: {
    averageRating: number;
    totalReviews: number;
    positiveReviewPercentage: number;
  };
}

// 📦 B. Package Flow Model
export interface PackageStatusDistributionItem {
  status: 'COMPLETED' | 'ACCEPTED_BY_DRIVER' | 'PENDING_CONFIRMATION' | 'DRAFT' | 'CANCELLED' | string;
  count: number;
}

export interface PackageSizeDistributionItem {
  size: 'SMALL' | 'MEDIUM' | 'LARGE' | string;
  count: number;
}

export interface PackageVolumeTrendItem {
  date: string;
  count: number;
}

export interface PackageRouteItem {
  fromLocationName: string;
  toLocationName: string;
  count: number;
}

export interface PackageFlowResponse {
  totalPackages: number;
  deliveredPackages: number;
  inTransitPackages: number;
  pendingPackages: number;
  cancelledPackages: number;
  deliverySuccessRatePercentage: number;
  statusDistribution: PackageStatusDistributionItem[];
  sizeDistribution: PackageSizeDistributionItem[];
  packageVolumeTrend: PackageVolumeTrendItem[];
  topPackageRoutes: PackageRouteItem[];
}

// 🚗 C. Drivers Flow Model
export interface DriverGrowthTrendItem {
  date: string;
  newRegistrations: number;
  activeDrivers: number;
}

export interface DriverOnboardingFunnel {
  registered: number;
  carAdded: number;
  firstTripCompleted: number;
}

export interface TopDriverItem {
  id: string | number;
  fullName: string;
  completedTrips: number;
  packagesCount: number;
  averageRating: number;
  carModel: string;
}

export interface DriversFlowResponse {
  totalDrivers: number;
  activeDrivers: number;
  newDriversThisPeriod: number;
  pendingOnboardingDrivers: number;
  blockedDrivers: number;
  driverGrowthAndActivityTrend: DriverGrowthTrendItem[];
  onboardingFunnel: DriverOnboardingFunnel;
  topDrivers: TopDriverItem[];
}

// 🧍 D. Users Tracking Model
export interface UserGrowthTrendItem {
  date: string;
  count: number;
}

export interface UserRoleDistributionItem {
  role: 'Sərnişin' | 'Sürücü' | 'Admin' | string;
  count: number;
}

export interface UserConversionFunnel {
  searchers: number;
  bookers: number;
  completers: number;
}

export interface UsersTrackingResponse {
  totalUsers: number;
  newUsersThisPeriod: number;
  activeUsers: number;
  blockedUsers: number;
  passengerToDriverRatio: number;
  userGrowthTrend: UserGrowthTrendItem[];
  roleDistribution: UserRoleDistributionItem[];
  conversionFunnel: UserConversionFunnel;
}

// ⭐ E. Ratings & Reviews Tracking Model
export interface RatingDistributionItem {
  rating: number; // 1, 2, 3, 4, 5
  count: number;
  percentage: number;
}

export interface RatingTrendItem {
  date: string;
  averageRating: number;
}

export interface ReviewTagItem {
  tag: string;
  count: number;
}

export interface HighestRatedDriverItem {
  id: string | number;
  fullName: string;
  averageRating: number;
  reviewsCount: number;
  carModel?: string;
}

export interface RatingsReviewsResponse {
  averageRating: number;
  totalReviews: number;
  positiveReviewPercentage: number;
  ratingDistribution: RatingDistributionItem[];
  ratingTrend: RatingTrendItem[];
  topReviewTags: ReviewTagItem[];
  highestRatedDrivers: HighestRatedDriverItem[];
}

export const dashboardApi = {
  getOverview: async (params: DashboardParams): Promise<MasterOverviewResponse> => {
    const response = await api.get<MasterOverviewResponse>('/api/v1/admin/dashboard/overview', { params });
    return response.data;
  },

  getPackages: async (params: DashboardParams): Promise<PackageFlowResponse> => {
    const response = await api.get<PackageFlowResponse>('/api/v1/admin/dashboard/packages', { params });
    return response.data;
  },

  getDrivers: async (params: DashboardParams): Promise<DriversFlowResponse> => {
    const response = await api.get<DriversFlowResponse>('/api/v1/admin/dashboard/drivers', { params });
    return response.data;
  },

  getUsers: async (params: DashboardParams): Promise<UsersTrackingResponse> => {
    const response = await api.get<UsersTrackingResponse>('/api/v1/admin/dashboard/users', { params });
    return response.data;
  },

  getReviews: async (params: DashboardParams): Promise<RatingsReviewsResponse> => {
    const response = await api.get<RatingsReviewsResponse>('/api/v1/admin/dashboard/reviews', { params });
    return response.data;
  },
};
