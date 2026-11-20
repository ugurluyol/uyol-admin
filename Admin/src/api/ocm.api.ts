import { api } from './axios';
import { PageResponse } from '../types/api';
import {
  OcmOrder,
  OcmOrderDetail,
  OcmCustomer,
  OcmCustomerDetail,
  OcmOrderStats,
  OcmCustomerStats,
  GetOcmOrdersParams,
  GetOcmCustomersParams,
  GetOcmOrderStatsParams,
  OrderType,
  TimelineItem,
  PackagePricingConfig,
  CalculatePackagePriceRequest,
  CalculatePackagePriceResponse,
} from '../types/ocm';

export const ocmApi = {
  // Orders
  getOrders: async (params: GetOcmOrdersParams): Promise<PageResponse<OcmOrder>> => {
    const cleanParams: Record<string, any> = {
      page: params.page,
      size: params.size,
    };
    if (params.orderType) cleanParams.orderType = params.orderType;
    if (params.status) cleanParams.status = params.status;
    if (params.search?.trim()) cleanParams.search = params.search.trim();
    if (params.dateFrom) cleanParams.dateFrom = params.dateFrom;
    if (params.dateTo) cleanParams.dateTo = params.dateTo;
    if (params.customerUid) cleanParams.customerUid = params.customerUid;
    if (params.driverUid) cleanParams.driverUid = params.driverUid;

    const response = await api.get<PageResponse<OcmOrder>>('/api/v1/admin/ocm/orders', {
      params: cleanParams,
    });
    return response.data;
  },

  getOrderById: async (uid: string, orderType: OrderType): Promise<OcmOrderDetail> => {
    const response = await api.get<OcmOrderDetail>(`/api/v1/admin/ocm/orders/${uid}`, {
      params: { orderType },
    });
    return response.data;
  },

  cancelOrder: async (uid: string, orderType: OrderType, reason: string): Promise<void> => {
    await api.post(
      `/api/v1/admin/ocm/orders/${uid}/cancel`,
      { reason },
      { params: { orderType } }
    );
  },

  addOrderNote: async (uid: string, orderType: OrderType, note: string): Promise<void> => {
    await api.post(
      `/api/v1/admin/ocm/orders/${uid}/note`,
      { note },
      { params: { orderType } }
    );
  },

  getOrderTimeline: async (uid: string, orderType: OrderType): Promise<TimelineItem[]> => {
    const response = await api.get<TimelineItem[]>(`/api/v1/admin/ocm/orders/${uid}/timeline`, {
      params: { orderType },
    });
    return response.data;
  },

  // Customers
  getCustomers: async (params: GetOcmCustomersParams): Promise<PageResponse<OcmCustomer>> => {
    const cleanParams: Record<string, any> = {
      page: params.page,
      size: params.size,
    };
    if (params.search?.trim()) cleanParams.search = params.search.trim();
    if (typeof params.isDriver === 'boolean') cleanParams.isDriver = params.isDriver;
    if (typeof params.active === 'boolean') cleanParams.active = params.active;

    const response = await api.get<PageResponse<OcmCustomer>>('/api/v1/admin/ocm/customers', {
      params: cleanParams,
    });
    return response.data;
  },

  getCustomerById: async (uid: string): Promise<OcmCustomerDetail> => {
    const response = await api.get<OcmCustomerDetail>(`/api/v1/admin/ocm/customers/${uid}`);
    return response.data;
  },

  getCustomerOrders: async (
    uid: string,
    params: { page: number; size: number }
  ): Promise<PageResponse<OcmOrder>> => {
    const response = await api.get<PageResponse<OcmOrder>>(
      `/api/v1/admin/ocm/customers/${uid}/orders`,
      { params }
    );
    return response.data;
  },

  addCustomerNote: async (uid: string, note: string): Promise<void> => {
    await api.post(`/api/v1/admin/ocm/customers/${uid}/note`, { note });
  },

  // Statistics
  getOrderStats: async (params?: GetOcmOrderStatsParams): Promise<OcmOrderStats> => {
    const response = await api.get<OcmOrderStats>('/api/v1/admin/ocm/stats/orders', {
      params,
    });
    return response.data;
  },

  getCustomerStats: async (): Promise<OcmCustomerStats> => {
    const response = await api.get<OcmCustomerStats>('/api/v1/admin/ocm/stats/customers');
    return response.data;
  },

  // Package Pricing Management & Calculator
  getPackagePricing: async (): Promise<PackagePricingConfig> => {
    const response = await api.get<PackagePricingConfig>('/api/v1/admin/package-pricing');
    return response.data;
  },

  updatePackagePricing: async (
    config: Omit<PackagePricingConfig, 'uid' | 'updatedAt'>
  ): Promise<PackagePricingConfig> => {
    const response = await api.put<PackagePricingConfig>('/api/v1/admin/package-pricing', config);
    return response.data;
  },

  calculatePackagePrice: async (
    request: CalculatePackagePriceRequest
  ): Promise<CalculatePackagePriceResponse> => {
    const response = await api.post<CalculatePackagePriceResponse>(
      '/api/v1/admin/package-pricing/calculate',
      request
    );
    return response.data;
  },
};

