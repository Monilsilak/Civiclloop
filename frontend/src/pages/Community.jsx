import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorMessage } from '../api/client';
import { Pager, card, muted } from '../components/complaints';
import { Button, EmptyState, ErrorState, Skeleton } from '../components/ui';
import { useUI } from '../context/UIContext';
import { useApi } from '../hooks/useApi';

export function Notifications() {
  const { toast } = useUI();
  const [page, setPage] = useState(1);
  const { data, meta, error, reload } = useApi('/notifications', { page });
  const markRead = () => api.post('/notifications/read').then(reload).catch((e) => toast(errorMessage(e), 'error'));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Notifications</h1>
        {meta?.unread > 0 && <Button variant="secondary" onClick={markRead}>Mark all as read ({meta.unread})</Button>}
      </div>
      {error ? <ErrorState message={error} onRetry={reload} /> : !data ? <Skeleton /> : data.length === 0 ? (
        <EmptyState title="You’re all caught up">Updates on complaints you follow will appear here.</EmptyState>
      ) : (
        <ul className="space-y-2">
          {data.map((n) => (
            <li key={n.id} className={`${card} ${n.read ? '' : 'border-l-4 !border-l-electric'}`}>
              {n.complaint ? <Link to={`/app/complaints/${n.complaint}`} className="block text-sm font-medium break-words">{n.message}</Link> : <p className="text-sm">{n.message}</p>}
              <p className={`mt-1 text-xs ${muted}`}>{new Date(n.createdAt).toLocaleString()}{n.isDemo && ' · sample data'}{!n.read && ' · unread'}</p>
            </li>
          ))}
        </ul>
      )}
      <Pager meta={meta} onChange={setPage} />
    </div>
  );
}

export function Moderation() {
  const { toast } = useUI();
  const [page, setPage] = useState(1);
  const { data, meta, error, reload } = useApi('/moderation/reports', { page });
  const act = (id, action) => api.post(`/moderation/reports/${id}`, { action })
    .then(() => { toast(action === 'hide' ? 'Content hidden' : 'Report dismissed'); reload(); })
    .catch((e) => toast(errorMessage(e), 'error'));
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">Flagged content</h1>
      {error ? <ErrorState message={error} onRetry={reload} /> : !data ? <Skeleton /> : data.length === 0 ? (
        <EmptyState title="Nothing to review">Reports from residents will appear here.</EmptyState>
      ) : (
        <ul className="space-y-3">
          {data.map((r) => (
            <li key={r.id} className={`${card} space-y-3`}>
              <p className={`text-xs ${muted}`}>{r.targetType} · {new Date(r.createdAt).toLocaleString()}</p>
              <p className="text-sm font-medium break-words">{r.preview}</p>
              <p className="text-sm break-words">Reason: {r.reason}</p>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="danger" onClick={() => act(r.id, 'hide')}>Hide content</Button>
                <Button variant="secondary" onClick={() => act(r.id, 'dismiss')}>Dismiss</Button>
                {r.complaintId && <Link className="inline-flex min-h-11 items-center text-sm underline" to={`/app/complaints/${r.complaintId}`}>Open complaint</Link>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Pager meta={meta} onChange={setPage} />
    </div>
  );
}
