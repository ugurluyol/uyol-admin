export interface CarDetailsResponseDto {
  id: number;
  carModelId?: number;
  make?: string;
  model?: string;
  year?: number;
  licenseNumber?: string;
  inspectionCertificate?: string;
  technicalPassport?: string;
  numberOfSeats?: number;
  bodyColor?: string;
  photoReferences?: string[];
  active?: boolean;
}

export interface CarDetailsRequestDto {
  carModelId: number;
  year: number;
  licenseNumber: string;
  inspectionCertificate: string;
  technicalPassport: string;
  numberOfSeats: number;
  bodyColor: string;
  photoReferences?: string[];
}

export interface CarUpdateRequest {
  carModelId: number;
  year: number;
  licenseNumber: string;
  inspectionCertificate: string;
  technicalPassport: string;
  numberOfSeats: number;
  bodyColor: string;
  photoReferences?: string[];
  active: boolean;
}

export interface CarBrandResponseDto {
  id: number;
  name: string;
}

export interface CarModelResponseDto {
  id: number;
  brandId: number;
  name: string;
}

export interface DriverCarResponseDto {
  id: number;
  carModelId?: number;
  brand?: string;
  model?: string;
  displayName?: string;
  year?: number;
  color?: string;
  licenseNumber?: string;
  numberOfSeats?: number;
  mainPhotoUrl?: string;
  photoUrls?: string[];
  defaultCar?: boolean;
  active?: boolean;
}
