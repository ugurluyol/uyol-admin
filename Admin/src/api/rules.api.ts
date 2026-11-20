import { api } from './axios';
import { RuleResponseDto, CreateRuleRequestDto } from '../types/rule';

export const rulesApi = {
  getRules: async (): Promise<RuleResponseDto[]> => {
    const response = await api.get<RuleResponseDto[]>('/api/v1/rules');
    return response.data;
  },

  createRule: async (data: CreateRuleRequestDto): Promise<RuleResponseDto> => {
    const response = await api.post<RuleResponseDto>('/api/v1/rules', data);
    return response.data;
  },

  deleteRule: async (id: string): Promise<void> => {
    await api.delete(`/api/v1/rules/${id}`);
  },
};
