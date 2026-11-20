import { api } from './axios';

export interface FileUploadResponse {
  fileName: string;
  fileUrl: string;
  originalFileName: string;
  contentType: string;
  fileSize: number;
}

export const filesApi = {
  uploadFile: async (file: File, folder: string = 'cars'): Promise<FileUploadResponse> => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('folder', folder);
    const response = await api.post<FileUploadResponse>('/api/v1/files/upload', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return response.data;
  },
};
