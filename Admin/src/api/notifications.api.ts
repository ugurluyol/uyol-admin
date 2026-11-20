import { api } from './axios';

export interface SendNotificationRequest {
  targetUserUid?: string;
  targetRole?: string;
  title: string;
  content: string;
  notificationType?: string;
  sendPush?: boolean;
}

export const notificationsApi = {
  sendNotification: async (data: SendNotificationRequest): Promise<void> => {
    await api.post('/api/v1/admin/notifications/send', data);
  },
};
