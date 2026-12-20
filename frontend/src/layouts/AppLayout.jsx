import { useEffect, useState } from 'react';
import { LANGUAGES, useI18n } from '../context/I18nContext';
import { syncDrafts } from '../offline/drafts';
import { NavLink, Outlet } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { Button } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useUI } from '../context/UIContext';

export const NAV_ITEMS = [
  { to: '/app/complaints', label: 'Complaints' },
  { to: '/app/map', label: 'Map' },
  { to: '/app/notifications', label: 'Notifications' },
  { to: '/app/drafts', label: 'Saved drafts' },
  { to: '/app/tasks', label: 'My assignments', roles: ['field_worker'] },
  { to: '/app/manage', label: 'Complaint queue', roles: ['community_manager', 'admin'] },
  { to: '/app/moderation', label: 'Flagged content', roles: ['community_manager', 'admin'] },
  { to: '/app/analytics', label: 'Analytics', roles: ['community_manager', 'admin'] },
  { to: '/public', label: 'Public dashboard' },
  { to: '/app/profile', label: 'My account' },
  { to: '/app/admin/users', label: 'Users and roles', roles: ['admin'] },
  { to: '/app/admin/config', label: 'System configuration', roles: ['admin'] },
  { to: '/app/admin/audit-logs', label: 'Audit log', roles: ['admin'] },
];

export default function AppLayout() {
  const { user, logout } = useAuth();
  const { dark, toggleTheme, toast } = useUI();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const { lang, setLang, t } = useI18n();
  useEffect(() => {
    if (!user.id) return;
    const sync = () => { if (navigator.onLine) syncDrafts(user.id).catch(() => {}); };
    sync();
    window.addEventListener('online', sync);
    return () => window.removeEventListener('online', sync);
  }, [user.id]);
  const items = NAV_ITEMS.filter((i) => !i.roles || i.roles.includes(user.role));

  const nav = (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {items.map((i) => (
        <NavLink key={i.to} to={i.to} onClick={() => setMobileOpen(false)}
          className={({ isActive }) => `flex min-h-11 items-center rounded-lg px-3 text-sm font-medium ${isActive ? 'bg-white/15 text-white' : 'text-slate-300 hover:bg-white/10'}`}>
          {t(i.label)}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen md:flex">
      <a href="#main" className="sr-only z-50 rounded-lg bg-white p-3 text-slate-900 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>
      <aside className={`hidden shrink-0 bg-navy p-4 ${collapsed ? '' : 'md:block md:w-60'}`}>
        <p className="mb-6 px-3 text-lg font-semibold text-white">CivicLoop</p>
        {nav}
      </aside>
      <div className="min-w-0 flex-1">
        <header className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-2 dark:border-slate-800">
          <Button variant="secondary" className="md:hidden" aria-expanded={mobileOpen} onClick={() => setMobileOpen((o) => !o)}>{t('Menu')}</Button>
          <Button variant="secondary" className="!hidden md:!inline-flex" aria-expanded={!collapsed} onClick={() => setCollapsed((c) => !c)}>
            {collapsed ? 'Show sidebar' : 'Hide sidebar'}
          </Button>
          <div className="flex-1" />
          <select aria-label="Language" value={lang} onChange={(e) => setLang(e.target.value)} className="min-h-11 rounded-lg border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900">
            {Object.entries(LANGUAGES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <Button variant="secondary" onClick={toggleTheme}>{dark ? 'Light' : 'Dark'} mode</Button>
          <Button variant="secondary" onClick={() => logout().catch((e) => toast(errorMessage(e), 'error'))}>{t('Log out')}</Button>
        </header>
        {mobileOpen && <div className="bg-navy p-3 md:hidden">{nav}</div>}
        <main id="main" className="mx-auto max-w-5xl p-4 sm:p-8"><Outlet /></main>
      </div>
    </div>
  );
}
