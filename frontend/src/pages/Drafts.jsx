import { useCallback, useEffect, useState } from 'react';
import { card, muted } from '../components/complaints';
import { Button, EmptyState, Skeleton } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useUI } from '../context/UIContext';
import { listDrafts, removeDraft, syncDrafts } from '../offline/drafts';

const labels = { waiting: 'Waiting to sync', review: 'Needs your confirmation', failed: 'Could not be sent' };

export default function Drafts() {
  const { user } = useAuth();
  const { toast } = useUI();
  const [drafts, setDrafts] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => listDrafts(user.id).then(setDrafts).catch(() => { setDrafts([]); toast('Drafts are not available in this browser', 'error'); }), [user.id, toast]);
  useEffect(() => {
    load();
    const timer = setInterval(load, 3000);
    return () => clearInterval(timer);
  }, [load]);

  const sync = async (confirmKey) => {
    if (!navigator.onLine) return toast('You are offline. Drafts will sync when the connection returns.', 'error');
    setBusy(true);
    try { await syncDrafts(user.id, { confirmKey }); } finally { setBusy(false); load(); }
  };
  const remove = (key) => {
    if (window.confirm('Delete this draft and its photos?')) removeDraft(user.id, key).then(load);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Saved drafts</h1>
        <Button variant="secondary" loading={busy} onClick={() => sync()}>Sync now</Button>
      </div>
      {!drafts ? <Skeleton /> : drafts.length === 0 ? (
        <EmptyState title="Everything is synced">Reports you save while offline will wait here until they can be sent.</EmptyState>
      ) : (
        <ul className="space-y-3">
          {drafts.map((d) => (
            <li key={d.key} className={`${card} space-y-3`}>
              <div>
                <p className="font-medium break-words">{d.fields.title}</p>
                <p role="status" className={`text-sm ${muted}`}>{labels[d.status]}{d.message && `: ${d.message}`}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {d.status !== 'waiting' && <Button disabled={busy} onClick={() => sync(d.key)}>{d.status === 'review' ? 'Mine is different, submit it' : 'Try again'}</Button>}
                <Button variant="secondary" disabled={busy} onClick={() => remove(d.key)}>Delete</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
