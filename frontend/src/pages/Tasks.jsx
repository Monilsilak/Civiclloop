import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorMessage } from '../api/client';
import { Pager, StatusBadge, card, muted } from '../components/complaints';
import { Button, EmptyState, ErrorState, Field, Skeleton } from '../components/ui';
import { useUI } from '../context/UIContext';
import { useApi } from '../hooks/useApi';

function Task({ a, reload }) {
  const { toast } = useUI();
  const [text, setText] = useState('');
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const run = async (fn, message) => {
    setBusy(true);
    try { await fn(); toast(message); setText(''); setFiles([]); reload(); } catch (e) { toast(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  const url = `/assignments/${a.id}`;
  const form = (extra = {}) => {
    const fd = new FormData();
    Object.entries(extra).forEach(([k, v]) => fd.append(k, v));
    files.forEach((f) => fd.append('images', f));
    return fd;
  };
  const c = a.complaint;
  const picker = (label) => (
    <label className="block space-y-1.5 text-sm font-medium">{label}
      <input key={files.length} type="file" multiple accept="image/jpeg,image/png,image/webp" className="block min-h-11 w-full text-sm" onChange={(e) => setFiles([...e.target.files])} />
      {files.length > 0 && <span className={`block text-xs ${muted}`}>{files.map((f) => f.name).join(', ')}</span>}
    </label>
  );
  return (
    <li className={`${card} space-y-4 border-l-4 !border-l-teal`}>
      <div>
        <StatusBadge status={c.status} />
        <h2 className="mt-2 font-semibold break-words">{c.title}</h2>
        <p className={`text-sm break-words ${muted}`}>{c.address}{c.landmark && ` · near ${c.landmark}`}</p>
        <div className="mt-2 flex flex-wrap gap-4 text-sm">
          <Link className="inline-flex min-h-11 items-center underline" to={`/app/complaints/${c.id}`}>Details and timeline</Link>
          <a className="inline-flex min-h-11 items-center underline" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${c.lat}&mlon=${c.lng}#map=17/${c.lat}/${c.lng}`}>Open location</a>
        </div>
      </div>
      {a.status === 'PENDING' && (
        <div className="space-y-3">
          <Field label="Reason (required to decline)" value={text} onChange={(e) => setText(e.target.value)} />
          <div className="grid grid-cols-2 gap-2">
            <Button loading={busy} onClick={() => run(() => api.post(`${url}/respond`, { accept: true }), 'Assignment accepted')}>Accept</Button>
            <Button variant="danger" loading={busy} onClick={() => run(() => api.post(`${url}/respond`, { accept: false, reason: text }), 'Assignment declined')}>Decline</Button>
          </div>
        </div>
      )}
      {a.status === 'ACCEPTED' && c.status === 'ASSIGNED' && (
        <Button className="w-full" loading={busy} onClick={() => run(() => api.post(`${url}/start`), 'Work started')}>Start work</Button>
      )}
      {a.status === 'ACCEPTED' && c.status === 'IN_PROGRESS' && (
        <div className="space-y-3">
          <Field label="Work note or description of the completed work" value={text} onChange={(e) => setText(e.target.value)} />
          {picker('Photos')}
          <div className="grid gap-2 sm:grid-cols-3">
            <Button variant="secondary" loading={busy} onClick={() => run(() => api.post(`${url}/notes`, { body: text }), 'Note added')}>Add note</Button>
            <Button variant="secondary" loading={busy} onClick={() => run(() => api.post(`${url}/before-photos`, form(), { timeout: 60000 }), 'Before photos added')}>Upload as “before”</Button>
            <Button loading={busy} onClick={() => run(() => api.post(`${url}/complete`, form({ resolutionDescription: text }), { timeout: 60000 }), 'Resolution submitted for review')}>Submit as completed</Button>
          </div>
        </div>
      )}
      {a.rejectionReason && <p className="text-sm">Declined: {a.rejectionReason}</p>}
    </li>
  );
}

export default function Tasks() {
  const [q, setQ] = useState({ page: 1, history: 'false' });
  const { data, meta, error, reload } = useApi('/assignments', q);
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">My assignments</h1>
      <div className="grid grid-cols-2 gap-2">
        {[['false', 'Active'], ['true', 'History']].map(([v, l]) => (
          <Button key={v} variant={q.history === v ? 'primary' : 'secondary'} aria-pressed={q.history === v} onClick={() => setQ({ page: 1, history: v })}>{l}</Button>
        ))}
      </div>
      {error ? <ErrorState message={error} onRetry={reload} /> : !data ? <Skeleton /> : data.length === 0 ? (
        <EmptyState title="Nothing here">Assignments from your community manager will appear here.</EmptyState>
      ) : (
        <ul className="space-y-4">{data.map((a) => <Task key={`${a.id}-${a.status}-${a.complaint.status}`} a={a} reload={reload} />)}</ul>
      )}
      <Pager meta={meta} onChange={(page) => setQ({ ...q, page })} />
    </div>
  );
}
