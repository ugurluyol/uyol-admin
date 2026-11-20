export type TemplateCategory = 'GENERAL' | 'GREETING' | 'ARRIVAL' | 'DELAY' | 'LUGGAGE';
export type TemplateTargetRole = 'ALL' | 'DRIVER' | 'PASSENGER';
export type TemplateLanguage = 'az' | 'en' | 'ru';

export interface ChatTemplateResponse {
  id: number;
  uid: string;
  title: string;
  content: string;
  category: TemplateCategory;
  targetRole: TemplateTargetRole;
  language: TemplateLanguage;
  displayOrder: number;
  isActive?: boolean;
  active?: boolean;
  createdAt?: string;
  updatedAt?: string;
  createdBy?: string;
  updatedBy?: string;
}

export interface CreateChatTemplateRequest {
  title: string;
  content: string;
  category: TemplateCategory;
  targetRole: TemplateTargetRole;
  language: TemplateLanguage;
  displayOrder: number;
  isActive?: boolean;
  active?: boolean;
}

export interface UpdateChatTemplateRequest {
  title?: string;
  content?: string;
  category?: TemplateCategory;
  targetRole?: TemplateTargetRole;
  language?: TemplateLanguage;
  displayOrder?: number;
  isActive?: boolean;
  active?: boolean;
}
