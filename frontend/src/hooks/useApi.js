import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '../api/client';

const LOOKUPS = '/complaints/lookups';

/** GET a resource; re-fetches when the path or params change, or on reload(). */
export function useApi(path, params = {}) {
  const [state, setState] = useState({ data: null, meta: null, error: '' });
  const [tick, setTick] = useState(0);
  const key = JSON.stringify(params);
  useEffect(() => {
    const ctrl = new AbortController();
    api.get(path, { params: JSON.parse(key), signal: ctrl.signal })
      .then((r) => {
        if (path === LOOKUPS) try { localStorage.setItem(LOOKUPS, JSON.stringify(r.data.data)); } catch { /* ignore */ }
        setState({ data: r.data.data, meta: r.data.meta, error: '' });
      })
      .catch((e) => {
        if (ctrl.signal.aborted) return;
        let cached = null;
        if (path === LOOKUPS && !e.response) try { cached = JSON.parse(localStorage.getItem(LOOKUPS)); } catch { /* ignore */ }
        setState({ data: cached, meta: null, error: cached ? '' : errorMessage(e) });
      });
    return () => ctrl.abort();
  }, [path, key, tick]);
  return { ...state, reload: useCallback(() => setTick((t) => t + 1), []) };
}
