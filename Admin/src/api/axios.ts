import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';

const baseURL = import.meta.env.VITE_API_BASE_URL || '';

export const api = axios.create({
  baseURL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Flag to prevent infinite retry loops
let isRefreshing = false;
let failedQueue: any[] = [];

const processQueue = (error: any, token: string | null = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

// Request interceptor to inject Authorization header
api.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const accessToken = localStorage.getItem('uyol_access_token');
    if (accessToken && config.headers) {
      config.headers.Authorization = `Bearer ${accessToken}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor to handle 401s and token refresh
api.interceptors.response.use(
  (response) => {
    // If response body is wrapped in a { status, message, data } envelope, unwrap it
    if (
      response.data &&
      typeof response.data === 'object' &&
      'status' in response.data &&
      'message' in response.data &&
      'data' in response.data
    ) {
      response.data = response.data.data;
    }
    return response;
  },
  async (error: AxiosError) => {
    const originalRequest = error.config as any;

    if (!error.response) {
      return Promise.reject(error);
    }

    // If 401 Unauthorized and not already retrying
    if (error.response.status === 401 && !originalRequest._retry) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            originalRequest.headers.Authorization = `Bearer ${token}`;
            return api(originalRequest);
          })
          .catch((err) => {
            return Promise.reject(err);
          });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      const refreshToken = localStorage.getItem('uyol_refresh_token');
      if (!refreshToken) {
        // No refresh token, force logout
        handleLogout();
        isRefreshing = false;
        return Promise.reject(error);
      }

      try {
        // Attempt token refresh
        const response = await axios.post(`${baseURL}/api/v1/auth/refresh-token`, {
          refreshToken,
        });

        // Handle wrapped refresh response if present
        const payload = response.data && typeof response.data === 'object' && 'data' in response.data ? response.data.data : response.data;
        const { accessToken, refreshToken: newRefreshToken } = payload;

        localStorage.setItem('uyol_access_token', accessToken);
        if (newRefreshToken) {
          localStorage.setItem('uyol_refresh_token', newRefreshToken);
        }

        api.defaults.headers.common['Authorization'] = `Bearer ${accessToken}`;
        originalRequest.headers.Authorization = `Bearer ${accessToken}`;

        processQueue(null, accessToken);
        isRefreshing = false;

        return api(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        handleLogout();
        isRefreshing = false;
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);

function handleLogout() {
  localStorage.removeItem('uyol_access_token');
  localStorage.removeItem('uyol_refresh_token');
  localStorage.removeItem('uyol_user');
  localStorage.removeItem('uyol_mail_session');
  localStorage.removeItem('uyol_mail_email');
  if (window.location.pathname !== '/login') {
    window.location.href = '/login';
  }
}
