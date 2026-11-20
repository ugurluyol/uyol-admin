export type OrderType = 'BOOKING' | 'PACKAGE';

export type OrderStatus =
  | 'PENDING_PAYMENT'
  | 'PAID'
  | 'ACTIVE'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'REFUNDED'
  | 'IN_TRANSIT'
  | 'DELIVERED';

export interface AdminNote {
  uid: string;
  note: string;
  createdByName?: string;
  createdAt: string;
}

export interface TimelineItem {
  fromStatus: string | null;
  toStatus: string;
  changedByName: string;
  changedAt: string;
  reason?: string;
}

export interface OcmOrder {
  uid: string;
  orderType: OrderType;
  referenceNumber: string;
  customerName: string;
  customerPhone: string;
  customerUid: string;
  driverName?: string;
  driverPhone?: string;
  driverUid?: string;
  route: string;
  totalAmount: number;
  status: OrderStatus;
  createdAt: string;
  updatedAt?: string;
}

export interface OcmOrderDetail extends OcmOrder {
  cancelReason?: string | null;
  cancelledAt?: string | null;
  orderDetails?: {
    passengerCount?: number;
    subtotalAmount?: number;
    discountAmount?: number;
    bookingType?: string;
    tripUid?: string;
    departureTime?: string;
    arrivalTime?: string;
    packageWeight?: number;
    packageDescription?: string;
    recipientName?: string;
    recipientPhone?: string;
    [key: string]: any;
  };
  adminNotes?: AdminNote[];
  timeline?: TimelineItem[];
}

export interface OcmCustomer {
  uid: string;
  fullName: string;
  phone: string;
  email?: string;
  isDriver: boolean;
  totalBookings: number;
  totalPackages: number;
  totalSpent: number;
  joinedAt: string;
  isActive: boolean;
}

export interface CustomerReviewStats {
  reviewCount: number;
  averageRating: number;
}

export interface OcmCustomerDetail extends OcmCustomer {
  reviewStats?: CustomerReviewStats;
  recentOrders?: OcmOrder[];
  adminNotes?: AdminNote[];
}

export interface OcmOrderStats {
  totalOrders: number;
  totalBookings: number;
  totalPackages: number;
  cancelledOrders: number;
  cancellationRatePercent: number;
  paidBookings: number;
  completedPackages: number;
}

export interface OcmCustomerStats {
  totalCustomers: number;
  activeCustomers: number;
  newThisMonth: number;
  driverCount: number;
  passengerCount: number;
}

export interface GetOcmOrdersParams {
  page: number;
  size: number;
  orderType?: OrderType | '';
  status?: OrderStatus | string;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  customerUid?: string;
  driverUid?: string;
}

export interface GetOcmCustomersParams {
  page: number;
  size: number;
  search?: string;
  isDriver?: boolean | '';
  active?: boolean | '';
}

export interface GetOcmOrderStatsParams {
  dateFrom?: string;
  dateTo?: string;
}

export type PackageSize = 'SMALL' | 'MEDIUM' | 'LARGE';

export interface PackagePricingConfig {
  uid?: string;
  bakuFee: number;
  regionFee: number;
  pricePerKm: number;
  minPrice: number;
  smallMultiplier: number;
  mediumMultiplier: number;
  largeMultiplier: number;
  updatedAt?: string;
}

export interface CalculatePackagePriceRequest {
  departureAddress: string;
  destinationAddress: string;
  packageSize: PackageSize;
  manualDistanceKm?: number;
}

export interface CalculatePackagePriceResponse {
  totalPrice: number;
  departureFee: number;
  isDepartureBaku: boolean;
  destinationFee: number;
  isDestinationBaku: boolean;
  totalPickupDropoffFee: number;
  distanceKm: number;
  distanceFee: number;
  subtotalBeforeMultiplier: number;
  packageSize: PackageSize;
  sizeMultiplier: number;
  minPriceApplied: boolean;
  minPrice: number;
  breakdownFormula: string;
}

