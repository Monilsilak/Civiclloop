import axios from 'axios';

const configured = import.meta.env.VITE_API_URL;
if (!configured && import.meta.env.PROD) throw new Error('VITE_API_URL must be set for production builds');
const baseURL = `${(configured || 'http://localhost:5000').replace(/\/$/, '')}/api/v1`;

export const api = axios.create({
  baseURL,
  withCredentials: true,
  timeout: 15000,
  headers: { 'X-CivicLoop-Client': 'web' },
});

// The access token lives only in memory; it is never written to web storage.
let accessToken = null;
let onSessionLost = () => {};
let inFlight = null;

export const setAccessToken = (t) => { accessToken = t; };
export const setSessionLostHandler = (fn) => { onSessionLost = fn; };

async function doRefresh() {
  const { data } = await api.post('/auth/refresh');
  accessToken = data.data.accessToken;
  return data.data.user;
}

/** One refresh at a time, in this tab and (where Web Locks exist) across tabs. */
export function refreshSession() {
  inFlight ??= (navigator.locks ? navigator.locks.request('civicloop-refresh', doRefresh) : doRefresh())
    .finally(() => { inFlight = null; });
  return inFlight;
}

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

api.interceptors.response.use(undefined, async (error) => {
  const { config, response } = error;
  if (response?.status === 401 && response.data?.error?.code === 'UNAUTHENTICATED' && !config._retried) {
    config._retried = true;
    try {
      await refreshSession();
    } catch (e) {
      if (e.response?.status === 401) onSessionLost();
      throw error;
    }
    return api(config);
  }
  throw error;
});

export const errorMessage = (err) =>
  err.response?.data?.error?.message ??
  (err.request ? 'Cannot reach the server. Check your connection and try again.' : 'Something went wrong.');
