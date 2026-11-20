export interface DriverSummaryDto {
  fullName?: string;
  profilePictureUrl?: string;
  carModel?: string;
  licenseNumber?: string;
  color?: string;
}

export interface DriverPublicProfileResponseDto {
  driverId: string;
  fullName?: string;
  profilePictureUrl?: string;
  licenseNumber?: string;
  carMake?: string;
  carModel?: string;
  carYear?: number;
  carColor?: string;
  carPhotoReferences?: string[];
}

export interface DriverListItem {
  uid: string;
  firstName?: string;
  lastName?: string;
  fullName?: string;
  email?: string;
  phoneNumber?: string;
  whatsappUrl?: string;
  active?: boolean;
  deleted?: boolean;
  accountLocked?: boolean;
  profilePictureUrl?: string;
  ownsCar?: boolean;
  licenseNumber?: string;
  carId?: number;
  carName?: string;
  balance?: number | null;
  createdAt?: string;
  deletedAt?: string;
  deletedReason?: string;
}

export interface DriverCarDto {
  id: number;
  carModelId?: number;
  brand?: string;
  model?: string;
  displayName?: string;
  year?: number;
  color?: string;
  licenseNumber?: string;
  numberOfSeats?: number;
  mainPhoto?: string;
  mainPhotoUrl?: string;
  photos?: string[];
  photoUrls?: string[];
  inspectionCertificate?: string;
  inspectionCertificateUrl?: string;
  technicalPassport?: string;
  technicalPassportUrl?: string;
  defaultCar?: boolean;
  active?: boolean;
}

export interface AdminDriverDetailsDto {
  uid: string;
  firstName?: string;
  lastName?: string;
  fullName?: string;
  email?: string;
  phoneNumber?: string;
  whatsappUrl?: string;
  finCode?: string;
  active?: boolean;
  deleted?: boolean;
  accountLocked?: boolean;
  createdAt?: string;
  deletedAt?: string;
  deletedReason?: string;
  deletedBy?: string;
  profilePictureUrl?: string;
  ownsCar?: boolean;
  licenseNumber?: string;
  balance?: number | null;
  pinCode?: string;
  selfPhoto?: string;
  driverLicenseFront?: string;
  driverLicenseBack?: string;
  criminalRecord?: string;
  identityCard?: string;
  registrationCertificateFront?: string;
  registrationCertificateBack?: string;
  inspectionCertificate?: string;
  currentCarId?: number;
  currentCarMake?: string;
  currentCarModel?: string;
  currentCarYear?: number;
  currentCarColor?: string;
  currentCarPhotoReferences?: string[];
  cars?: DriverCarDto[];
}

export type AdminDriverTripStatus = 'DRAFT' | 'PUBLISHED' | 'CANCELLED' | 'COMPLETED';

export interface AdminDriverTripDto {
  tripId: string;
  route?: string;
  departureTime?: string;
  arrivalTime?: string;
  price?: number;
  totalSeats?: number;
  availableSeats?: number;
  status?: AdminDriverTripStatus;
  cancelReason?: string;
  cancelledAt?: string;
  carModel?: string;
  carPlate?: string;
}
