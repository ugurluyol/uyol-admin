export interface UserProfileResponseDto {
  id?: number;
  uid: string;
  email?: string;
  phoneNumber?: string;
  firstName?: string;
  lastName?: string;
  fullName?: string;
  finCode?: string;
  address?: string;
  birthDate?: string;
  gender?: 'MALE' | 'FEMALE';
  profilePicture?: string;
  profilePictureUrl?: string;
  language?: 'AZ' | 'EN' | 'RU';
  isDriver?: boolean;
  roles?: ('USER' | 'DRIVER' | 'ADMIN' | 'SUPER_ADMIN' | 'OWNER' | 'MEMBER' | 'INDIVIDUAL' | 'LEGAL_ENTITY' | 'EMPLOYEE')[];
  active?: boolean;
  isAccountNonLocked?: boolean;
  accountLocked?: boolean;
}

// Since the backend might list users, we will use this interface for Users list.
export interface UserListItem {
  id?: number;
  uid: string;
  email?: string;
  phoneNumber?: string;
  firstName?: string;
  lastName?: string;
  fullName?: string;
  roles?: string[];
  active?: boolean;
  isAccountNonLocked?: boolean;
  accountLocked?: boolean;
  createdAt?: string;
}

export interface AdminDeletedUserItemDto {
  uid: string;
  firstName?: string;
  lastName?: string;
  fullName?: string;
  phoneNumber?: string;
  email?: string;
  role?: string;
  registeredAt?: string;
  deletedAt?: string;
  deletedReason?: string;
  deletedBy?: string;
}
