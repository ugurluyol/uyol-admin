import { api } from './axios';
import { ComfortAdvantageResponseDto, CreateComfortAdvantageRequestDto } from '../types/advantage';

export const comfortAdvantagesApi = {
  getComfortAdvantages: async (): Promise<ComfortAdvantageResponseDto[]> => {
    const response = await api.get<ComfortAdvantageResponseDto[]>('/api/v1/comfort-advantages');
    return response.data;
  },

  createComfortAdvantage: async (data: CreateComfortAdvantageRequestDto): Promise<ComfortAdvantageResponseDto> => {
    const response = await api.post<ComfortAdvantageResponseDto>('/api/v1/comfort-advantages', data);
    return response.data;
  },

  deleteComfortAdvantage: async (id: string): Promise<void> => {
    await api.delete(`/api/v1/comfort-advantages/${id}`);
  },
};
