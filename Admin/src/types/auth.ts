import type { CentralAccount } from './accounts';

export interface SignInRequest {
  emailOrPhone: string;
  password: string;
}

export interface MfaVerifyRequest {
  mfaChallengeToken: string;
  code: string;
  identifier?: string;
  password?: string;
}

export interface JwtResponse {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds?: number;
}

export interface AuthResponseDto {
  mfaRequired?: boolean;
  mfaChallengeToken?: string;
  expiresInSeconds?: number;
  token?: JwtResponse;
  phoneNumber?: string;
  email?: string;
  fullName?: string;
  uid?: string;
  roles?: string[];
  source?: 'DRIVER' | 'USER' | 'ADMIN' | 'OWNER' | 'MEMBER' | 'INDIVIDUAL' | 'LEGAL_ENTITY';
  mailSession?: string;
  mailEmail?: string;
  accountsToken?: JwtResponse;
  accountsAccount?: CentralAccount;
}
