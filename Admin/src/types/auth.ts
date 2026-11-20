export interface SignInRequest {
  emailOrPhone: string;
  password: string;
}

export interface JwtResponse {
  accessToken: string;
  refreshToken: string;
}

export interface AuthResponseDto {
  token: JwtResponse;
  phoneNumber?: string;
  email?: string;
  fullName?: string;
  uid: string;
  source: 'DRIVER' | 'USER' | 'ADMIN' | 'OWNER' | 'MEMBER' | 'INDIVIDUAL' | 'LEGAL_ENTITY';
  mailSession?: string;
  mailEmail?: string;
}
