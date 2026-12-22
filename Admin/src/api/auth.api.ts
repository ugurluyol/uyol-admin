import { api } from './axios';
import { SignInRequest, MfaVerifyRequest, AuthResponseDto } from '../types/auth';

export const authApi = {
  login: async (data: SignInRequest): Promise<AuthResponseDto> => {
    const response = await api.post<AuthResponseDto>('/mail-api/auth/login', data);
    return response.data;
  },
  verifyMfaLogin: async (data: MfaVerifyRequest): Promise<AuthResponseDto> => {
    const response = await api.post<AuthResponseDto>('/mail-api/auth/login/mfa', data);
    return response.data;
  },
  logout: async (): Promise<void> => {
    await api.post('/api/v1/auth/logout');
  },
};
