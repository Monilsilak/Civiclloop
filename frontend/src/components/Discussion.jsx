import { useState } from 'react';
import { api, errorMessage } from '../api/client';
import { useUI } from '../context/UIContext';
import { useApi } from '../hooks/useApi';
import { Pager, muted } from './complaints';
import { Button, Card, ErrorState, Field, Skeleton } from './ui';

export default function Discussion({ complaintId }) {
  const { toast } = useUI();
  const [page, setPage] = useState(1);
  const { data, meta, error, reload } = useApi(`/complaints/${complaintId}/comments`, { page, limit: 50 });
  const [body, setBody] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const [flag, setFlag] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (fn, message) => {
    setBusy(true);
    try { await fn(); toast(message); reload(); } catch (e) { toast(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  const post = (e) => {
    e.preventDefault();
    run(async () => {
      await api.post(`/complaints/${complaintId}/comments`, { body, ...(replyTo && { parent: replyTo.id }) });
      setBody(''); setReplyTo(null);
    }, 'Comment posted');
  };
  const sendFlag = (e) => {
    e.preventDefault();
    run(async () => {
      await api.post('/reports', { targetType: flag.type, target: flag.id, reason });
      setFlag(null); setReason('');
    }, 'Thanks. A moderator will review it.');
  };
  const item = (m, depth) => (
    <li key={m.id} className={depth ? 'ml-4 border-l border-slate-200 pl-3 dark:border-slate-700' : ''}>
      <p className={`text-xs ${muted}`}>{m.author.name}{m.author.role && m.author.role !== 'resident' && ` (${m.author.role.replaceAll('_', ' ')})`} · {new Date(m.createdAt).toLocaleString()}</p>
      <p className="mt-1 text-sm whitespace-pre-wrap break-words">{m.body}</p>
      <div className="flex gap-4 text-xs">
        {!depth && <button type="button" className="min-h-11 underline" onClick={() => setReplyTo(m)}>Reply</button>}
        <button type="button" className="min-h-11 underline" onClick={() => setFlag({ type: 'Comment', id: m.id })}>Report</button>
      </div>
      {!depth && <ul className="space-y-2">{data.filter((x) => x.parent === m.id).map((x) => item(x, 1))}</ul>}
    </li>
  );
  return (
    <Card title="Discussion">
      {error ? <ErrorState message={error} onRetry={reload} /> : !data ? <Skeleton rows={2} /> : (
        <div className="space-y-4">
          {data.length === 0 && <p className={`text-sm ${muted}`}>No comments yet.</p>}
          <ul className="space-y-3">{data.filter((m) => !m.parent || !data.some((x) => x.id === m.parent)).map((m) => item(m, 0))}</ul>
          <Pager meta={meta} onChange={setPage} />
          <form onSubmit={post} className="space-y-3">
            <Field label={replyTo ? `Reply to ${replyTo.author.name}` : 'Add a comment'} required value={body} maxLength={2000} onChange={(e) => setBody(e.target.value)} />
            <div className="flex flex-wrap gap-2">
              <Button loading={busy}>Post</Button>
              {replyTo && <Button type="button" variant="secondary" onClick={() => setReplyTo(null)}>Cancel reply</Button>}
              <Button type="button" variant="secondary" onClick={() => setFlag({ type: 'Complaint', id: complaintId })}>Report this complaint</Button>
            </div>
          </form>
          {flag && (
            <form onSubmit={sendFlag} className="space-y-3 rounded-lg border border-amber-300 p-3 dark:border-amber-800">
              <Field label={`Why are you reporting this ${flag.type.toLowerCase()}?`} required minLength={5} value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} />
              <div className="flex gap-2">
                <Button loading={busy}>Send report</Button>
                <Button type="button" variant="secondary" onClick={() => setFlag(null)}>Cancel</Button>
              </div>
            </form>
          )}
        </div>
      )}
    </Card>
  );
}
