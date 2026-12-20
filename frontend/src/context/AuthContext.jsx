import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api, refreshSession, setAccessToken, setSessionLostHandler } from '../api/client';

export const AuthContext = createContext(null);

// Profile only, never tokens. Lets the report form open while offline.
const CACHE_KEY = 'civicloop-user';
const readCached = () => { try { return JSON.parse(localStorage.getItem(CACHE_KEY)); } catch { return null; } };
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setSessionLostHandler(() => { setAccessToken(null); setUser(null); });
    refreshSession()
      .then(setUser)
      .catch((e) => setUser(e.response ? null : readCached()))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (loading) return;
    try {
      if (user) localStorage.setItem(CACHE_KEY, JSON.stringify(user));
      else localStorage.removeItem(CACHE_KEY);
    } catch { /* storage unavailable */ }
  }, [user, loading]);

  const value = useMemo(() => {
    const start = ({ data }) => {
      setAccessToken(data.data.accessToken);
      setUser(data.data.user);
    };
    const clear = () => { setAccessToken(null); setUser(null); };
    return {
      user, loading, setUser, clear,
      login: (body) => api.post('/auth/login', body).then(start),
      register: (body) => api.post('/auth/register', body).then(start),
      logout: () => api.post('/auth/logout').then(clear),
    };
  }, [user, loading]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
