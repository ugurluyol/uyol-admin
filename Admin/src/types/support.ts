export type SupportStatus = 'OPEN' | 'WAITING_ADMIN' | 'IN_PROGRESS' | 'RESOLVED';

export type SupportChatFilter = 'MINE' | 'WAITING' | 'RESOLVED' | 'ALL';

export type SupportMessageSenderRole = 'USER' | 'DRIVER' | 'ADMIN' | 'SYSTEM';

export type SupportMessageContentType = 'TEXT' | 'IMAGE' | 'LOCATION' | 'SYSTEM';

export interface SupportChatSummary {
  conversationUid: string;
  conversationType?: 'SUPPORT' | 'DIRECT' | 'TRIP';
  activeSessionUid?: string | null;
  userUid?: string;
  participantUid?: string;
  userFullName?: string;
  participantName?: string;
  userPhoneNumber?: string;
  participantPhone?: string;
  userEmail?: string;
  participantImage?: string | null;
  userRole?: 'PASSENGER' | 'DRIVER' | string;
  supportStatus?: SupportStatus;
  status?: SupportStatus;
  assignedAdminUid?: string | null;
  assignedAdminFirstName?: string | null;
  assignedAdminName?: string | null;
  lastMessage?: string | null;
  lastMessageType?: SupportMessageContentType | string;
  lastMessageTime?: string | null;
  unreadCount: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface SupportMessage {
  id: string;
  messageId?: number | string;
  conversationUid: string;
  content: string;
  contentType: SupportMessageContentType | string;
  senderUid?: string;
  senderRole: SupportMessageSenderRole | string;
  senderName?: string;
  senderDisplayName?: string;
  isSentByCurrentUser?: boolean;
  time: string;
  createdAt?: string;
  isRead?: boolean;
}

export interface AdminAvailabilityStatus {
  adminUid?: string;
  adminFullName?: string;
  isOnline: boolean;
  isAvailable: boolean;
  activeChatCount: number;
  maxConcurrentChats: number;
  waitingQueueCount?: number;
  onlineAdminCount?: number;
  lastAssignedAt?: string;
  lastHeartbeatAt?: string;
  updatedAt?: string;
}

export interface SupportQueueStats {
  waitingCount: number;
  onlineAdminCount: number;
  timestamp?: string;
}

export interface OnlineAdminDto {
  adminUid: string;
  firstName?: string;
  fullName?: string;
  isOnline: boolean;
  isAvailable: boolean;
  activeChatCount: number;
  maxConcurrentChats: number;
}
