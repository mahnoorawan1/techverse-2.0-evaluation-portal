import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
  timeout: 15000,
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const url = error.config?.url || '';
    const isAuthCheck = url.endsWith('/auth/login') || url.endsWith('/auth/me');
    if (error.response?.status === 401 && !isAuthCheck) {
      window.dispatchEvent(new Event('techverse:session-expired'));
    }
    return Promise.reject(error);
  },
);

export function apiErrorMessage(error, fallback = 'The request could not be completed. Please try again.') {
  return error.response?.data?.error || fallback;
}
