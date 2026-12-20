import { useState } from 'react';
import { api, errorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useUI } from '../context/UIContext';
import { useApi } from '../hooks/useApi';
import { label, muted } from './complaints';
import { Alert, Button, Card, ErrorState, Field, Select, Skeleton } from './ui';

function Event({ e }) {
  const titles = {
    status: e.from ? `${label(e.from)} → ${label(e.to)}` : 'Original report',
    note: 'Work note', before: 'Before-work photos',
    resolution: `Resolution submitted${e.worker ? ` by ${e.worker}` : ''}`,
    verification: e.decision === 'CONFIRM' ? 'Resident confirmed the fix' : 'Resident disputed the fix',
  };
  return (
    <li className="relative border-l-2 border-slate-200 pb-5 pl-5 last:pb-0 dark:border-slate-700">
      <span aria-hidden="true" className="absolute top-1 -left-[7px] size-3 rounded-full bg-teal" />
      <p className="text-sm font-medium">{titles[e.kind]}</p>
      <p className={`text-xs ${muted}`}>{new Date(e.at).toLocaleString()}{e.by && ` · by ${e.by.replaceAll('_', ' ')}`}</p>
      {e.text && <p className="mt-1 text-sm whitespace-pre-wrap break-words">{e.text}</p>}
      {e.images?.length > 0 && (
        <div className="mt-2 grid grid-cols-3 gap-2">
          {e.images.map((i) => <a key={i.url} href={i.url} target="_blank" rel="noreferrer"><img src={i.url} alt={i.alt} loading="lazy" className="aspect-square w-full rounded-lg object-cover" /></a>)}
        </div>
      )}
    </li>
  );
}

function StaffPanel({ c, actions, run, busy }) {
  const [to, setTo] = useState('');
  const [explanation, setExplanation] = useState('');
  const [duplicateOf, setDuplicateOf] = useState('');
  const [workerId, setWorkerId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const options = useApi('/manage/assignment-options');
  const submit = (e) => {
    e.preventDefault();
    if (to === 'ASSIGNED') return run(() => api.post(`/complaints/${c.id}/assign`, { workerId, ...(departmentId && { departmentId }) }));
    run(() => api.post(`/complaints/${c.id}/status`, { to, explanation, ...(to === 'DUPLICATE' && { duplicateOf: duplicateOf.trim().split('/').pop() }) }));
  };
  return (
    <Card title="Manage this complaint">
      <form onSubmit={submit} className="space-y-4">
        <label className="block space-y-1.5 text-sm font-medium">Next step
          <Select value={to} required onChange={(e) => setTo(e.target.value)}>
            <option value="">Choose…</option>
            {actions.map((a) => <option key={a} value={a}>{a === 'ASSIGNED' ? 'Assign to a field worker' : label(a)}</option>)}
          </Select>
        </label>
        {to === 'ASSIGNED' ? (
          <>
            <label className="block space-y-1.5 text-sm font-medium">Field worker
              <Select value={workerId} required onChange={(e) => setWorkerId(e.target.value)}>
                <option value="">Choose…</option>
                {options.data?.workers.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </Select>
            </label>
            <label className="block space-y-1.5 text-sm font-medium">Department (optional)
              <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                <option value="">None</option>
                {options.data?.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </label>
          </>
        ) : (
          <Field label="Explanation (shown in the public history)" value={explanation} maxLength={2000} onChange={(e) => setExplanation(e.target.value)} />
        )}
        {to === 'DUPLICATE' && <Field label="Link or ID of the original complaint" required value={duplicateOf} onChange={(e) => setDuplicateOf(e.target.value)} />}
        <Button loading={busy} disabled={!to}>Apply</Button>
      </form>
    </Card>
  );
}

function ResidentPanel({ c, run, busy }) {
  const [comment, setComment] = useState('');
  const send = (path, body) => run(() => api.post(`/complaints/${c.id}/${path}`, body));
  if (c.status === 'COMMUNITY_VERIFICATION' && (c.mine || c.supported)) return (
    <Card title="Was this actually fixed?" description="Look at the evidence in the timeline, then confirm or dispute it.">
      <div className="space-y-4">
        <Field label="Comment (required to dispute)" value={comment} maxLength={2000} onChange={(e) => setComment(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          <Button loading={busy} onClick={() => send('verify', { decision: 'CONFIRM', comment })}>Yes, it’s fixed</Button>
          <Button variant="danger" loading={busy} onClick={() => send('verify', { decision: 'DISPUTE', comment })}>No, dispute</Button>
        </div>
      </div>
    </Card>
  );
  if (c.status === 'RESOLVED' && c.mine) return (
    <Card title="Problem back again?">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); send('reopen', { reason: comment }); }}>
        <Field label="Why should this be reopened?" required minLength={5} value={comment} onChange={(e) => setComment(e.target.value)} />
        <Button variant="secondary" loading={busy}>Request reopening</Button>
      </form>
    </Card>
  );
  return null;
}

/** Evidence timeline plus whichever actions the current user may take. */
export default function Workflow({ complaint: c, onChange }) {
  const { user } = useAuth();
  const { toast } = useUI();
  const { data, error, reload } = useApi(`/complaints/${c.id}/timeline`);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const run = async (fn) => {
    setBusy(true);
    setProblem('');
    try { await fn(); toast('Complaint updated'); reload(); onChange(); } catch (e) { setProblem(errorMessage(e)); } finally { setBusy(false); }
  };
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Skeleton rows={3} />;
  return (
    <>
      <Alert>{problem}</Alert>
      {['admin', 'community_manager'].includes(user.role) && data.staffActions.length > 0 && <StaffPanel key={c.status} c={c} actions={data.staffActions} run={run} busy={busy} />}
      <ResidentPanel key={`r-${c.status}`} c={c} run={run} busy={busy} />
      <Card title="Evidence timeline"><ol>{data.events.map((e, i) => <Event key={i} e={e} />)}</ol></Card>
    </>
  );
}
