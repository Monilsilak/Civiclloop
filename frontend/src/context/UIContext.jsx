import { createContext, useCallback, useContext, useEffect, useState } from 'react';

const UIContext = createContext({ toast: () => {}, dark: false, toggleTheme: () => {} });
export const useUI = () => useContext(UIContext);

function initialDark() {
  try {
    const saved = localStorage.getItem('civicloop-theme');
    if (saved) return saved === 'dark';
  } catch { /* storage unavailable */ }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}

export function UIProvider({ children }) {
  const [dark, setDark] = useState(initialDark);
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    try { localStorage.setItem('civicloop-theme', dark ? 'dark' : 'light'); } catch { /* ignore */ }
  }, [dark]);

  const toast = useCallback((message, type = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, message, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);

  return (
    <UIContext.Provider value={{ toast, dark, toggleTheme: () => setDark((d) => !d) }}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-center gap-2 sm:items-end">
        {toasts.map((t) => (
          <div key={t.id} className={`w-full max-w-sm rounded-lg px-4 py-3 text-sm font-medium text-white shadow-lg ${t.type === 'error' ? 'bg-red-700' : 'bg-green-700'}`}>
            {t.message}
          </div>
        ))}
      </div>
    </UIContext.Provider>
  );
}
