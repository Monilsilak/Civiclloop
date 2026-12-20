import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '../api/client';
import { Button, ConfirmDialog, EmptyState, ErrorState, Field, Select, Skeleton } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useUI } from '../context/UIContext';

const ROLES = { resident: 'Resident', field_worker: 'Field worker', community_manager: 'Community manager', admin: 'Administrator' };

function usePaged(path, params) {
  const [state, setState] = useState({ items: null, meta: null, error: '' });
  const key = JSON.stringify(params);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    api.get(path, { params: JSON.parse(key), signal: ctrl.signal })
      .then(({ data }) => setState({ items: data.data, meta: data.meta, error: '' }))
      .catch((e) => { if (!ctrl.signal.aborted) setState({ items: null, meta: null, error: errorMessage(e) }); });
    return () => ctrl.abort();
  }, [path, key, tick]);
  return { ...state, reload: useCallback(() => setTick((t) => t + 1), []) };
}

function Pager({ meta, onChange }) {
  if (!meta || meta.totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-2">
      <Button variant="secondary" disabled={meta.page <= 1} onClick={() => onChange(meta.page - 1)}>Previous</Button>
      <span className="text-sm">Page {meta.page} of {meta.totalPages}</span>
      <Button variant="secondary" disabled={meta.page >= meta.totalPages} onClick={() => onChange(meta.page + 1)}>Next</Button>
    </div>
  );
}

const row = 'rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900';

export function Users() {
  const { user: me } = useAuth();
  const { toast } = useUI();
  const [query, setQuery] = useState({ page: 1, search: '', role: '' });
  const [pending, setPending] = useState(null);
  const [busy, setBusy] = useState(false);
  const { items, meta, error, reload } = usePaged('/admin/users', {
    page: query.page, search: query.search || undefined, role: query.role || undefined,
  });

  const apply = async () => {
    setBusy(true);
    try {
      await api.patch(`/admin/users/${pending.user.id}/${pending.kind}`, pending.body);
      toast('User updated');
      reload();
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
      setPending(null);
    }
  };

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">Users and roles</h1>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <Field label="Search by name or email" type="search" maxLength={100} value={query.search} onChange={(e) => setQuery({ ...query, search: e.target.value, page: 1 })} />
        <Select aria-label="Filter by role" value={query.role} onChange={(e) => setQuery({ ...query, role: e.target.value, page: 1 })}>
          <option value="">All roles</option>
          {Object.entries(ROLES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select>
      </div>
      {error ? <ErrorState message={error} onRetry={reload} /> : !items ? <Skeleton /> : items.length === 0 ? (
        <EmptyState title="No users found">Try a different search or role.</EmptyState>
      ) : (
        <ul className="space-y-3">
          {items.map((u) => (
            <li key={u.id} className={`${row} flex flex-col gap-3 lg:flex-row lg:items-center`}>
              <div className="min-w-0 flex-1">
                <p className="font-medium break-words">{u.name} {!u.isActive && <span className="ml-1 rounded bg-red-100 px-2 py-0.5 text-xs text-red-800">Deactivated</span>}</p>
                <p className="text-sm break-all text-slate-600 dark:text-slate-400">{u.email}</p>
              </div>
              {u.id === me.id ? <span className="text-sm text-slate-600 dark:text-slate-400">This is you</span> : (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Select aria-label={`Role for ${u.name}`} value={u.role} className="sm:!w-52"
                    onChange={(e) => setPending({ user: u, kind: 'role', body: { role: e.target.value }, label: `make ${u.name} a ${ROLES[e.target.value].toLowerCase()}` })}>
                    {Object.entries(ROLES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </Select>
                  <Button variant="secondary" onClick={() => setPending({ user: u, kind: 'status', body: { isActive: !u.isActive }, label: `${u.isActive ? 'deactivate' : 'reactivate'} ${u.name}` })}>
                    {u.isActive ? 'Deactivate' : 'Reactivate'}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <Pager meta={meta} onChange={(page) => setQuery({ ...query, page })} />
      <ConfirmDialog open={Boolean(pending)} title="Confirm change" body={pending ? `This will ${pending.label}. It is recorded in the audit log.` : ''}
        confirmLabel="Confirm" loading={busy} onConfirm={apply} onCancel={() => setPending(null)} />
    </div>
  );
}

export function AuditLogs() {
  const [page, setPage] = useState(1);
  const { items, meta, error, reload } = usePaged('/admin/audit-logs', { page });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">Audit log</h1>
      {error ? <ErrorState message={error} onRetry={reload} /> : !items ? <Skeleton /> : items.length === 0 ? (
        <EmptyState title="Nothing recorded yet">Role changes and other sensitive actions will appear here.</EmptyState>
      ) : (
        <ul className="space-y-3">
          {items.map((l) => (
            <li key={l.id} className={row}>
              <p className="font-mono text-sm break-words">{l.action}{l.changes?.from && ` (${l.changes.from} → ${l.changes.to})`}</p>
              <p className="mt-1 text-xs break-words text-slate-600 dark:text-slate-400">
                {l.actor ? `${l.actor.name} (${l.actor.email})` : 'System or signed-out user'} · {new Date(l.createdAt).toLocaleString()}
              </p>
            </li>
          ))}
        </ul>
      )}
      <Pager meta={meta} onChange={setPage} />
    </div>
  );
}
