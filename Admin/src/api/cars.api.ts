import { api } from './axios';
import { CarDetailsResponseDto, CarDetailsRequestDto, CarUpdateRequest, CarBrandResponseDto, CarModelResponseDto } from '../types/car';
import { PageResponse } from '../types/api';

export const carsApi = {
  getCars: async (params: { page: number; size: number; lang?: string }): Promise<PageResponse<CarDetailsResponseDto>> => {
    const response = await api.get<PageResponse<CarDetailsResponseDto>>('/api/v1/cars', { params });
    return response.data;
  },

  getCarById: async (id: number, lang?: string): Promise<CarDetailsResponseDto> => {
    const response = await api.get<CarDetailsResponseDto>(`/api/v1/cars/${id}`, { params: { lang } });
    return response.data;
  },

  createCar: async (data: CarDetailsRequestDto, lang?: string): Promise<CarDetailsResponseDto> => {
    const response = await api.post<CarDetailsResponseDto>('/api/v1/cars', data, { params: { lang } });
    return response.data;
  },

  updateCar: async (id: number, data: CarUpdateRequest, lang?: string): Promise<CarDetailsResponseDto> => {
    const response = await api.put<CarDetailsResponseDto>(`/api/v1/cars/${id}`, data, { params: { lang } });
    return response.data;
  },

  deleteCar: async (id: number, lang?: string): Promise<void> => {
    await api.delete(`/api/v1/cars/${id}`, { params: { lang } });
  },

  toggleActive: async (id: number): Promise<CarDetailsResponseDto> => {
    const response = await api.patch<CarDetailsResponseDto>(`/api/v1/cars/${id}/toggle-active`);
    return response.data;
  },

  createCarMultipart: async (formData: FormData, lang?: string): Promise<CarDetailsResponseDto> => {
    const response = await api.post<CarDetailsResponseDto>('/api/v1/cars/multipart', formData, {
      params: { lang },
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },

  updateCarMultipart: async (id: number, formData: FormData, lang?: string): Promise<CarDetailsResponseDto> => {
    const response = await api.put<CarDetailsResponseDto>(`/api/v1/cars/${id}/multipart`, formData, {
      params: { lang },
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },

  getBrands: async (): Promise<CarBrandResponseDto[]> => {
    const response = await api.get<CarBrandResponseDto[]>('/api/v1/car-catalog/brands');
    return response.data;
  },

  getModels: async (brandId: number): Promise<CarModelResponseDto[]> => {
    const response = await api.get<CarModelResponseDto[]>('/api/v1/car-catalog/models', { params: { brandId } });
    return response.data;
  },
};
