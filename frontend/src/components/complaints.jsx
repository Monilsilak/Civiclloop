import { Link } from 'react-router-dom';
import { Button } from './ui';

export const STATUSES = ['REPORTED', 'UNDER_REVIEW', 'APPROVED', 'ASSIGNED', 'IN_PROGRESS', 'RESOLUTION_SUBMITTED', 'COMMUNITY_VERIFICATION', 'RESOLVED', 'REJECTED', 'DUPLICATE', 'ESCALATED', 'REOPENED', 'CLOSED'];
export const label = (s) => s.charAt(0) + s.slice(1).toLowerCase().replaceAll('_', ' ');

const tones = {
  RESOLVED: 'bg-green-100 text-green-900', CLOSED: 'bg-slate-200 text-slate-800',
  REJECTED: 'bg-red-100 text-red-900', ESCALATED: 'bg-red-100 text-red-900', REOPENED: 'bg-amber-100 text-amber-900',
  COMMUNITY_VERIFICATION: 'bg-teal-100 text-teal-900',
};
export const StatusBadge = ({ status }) => (
  <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${tones[status] ?? 'bg-blue-100 text-blue-900'}`}>{label(status)}</span>
);

export const card = 'rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900';
export const muted = 'text-slate-600 dark:text-slate-400';

export function ComplaintRow({ c }) {
  return (
    <Link to={`/app/complaints/${c.id}`} className={`${card} flex gap-4 transition-colors hover:border-electric`}>
      {c.images[0] && <img src={c.images[0].url} alt={c.images[0].alt} loading="lazy" className="size-20 shrink-0 rounded-lg object-cover" />}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={c.status} />
          {c.isDemo && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">Sample data</span>}
        </div>
        <p className="mt-1 font-medium break-words">{c.title}</p>
        <p className={`truncate text-sm ${muted}`}>{c.address}</p>
        <p className={`mt-1 text-xs ${muted}`}>{new Date(c.createdAt).toLocaleDateString()} · {c.supporterCount} supporting · {label(c.priority.level)} priority</p>
      </div>
    </Link>
  );
}

export function Pager({ meta, onChange }) {
  if (!meta || meta.totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-2">
      <Button variant="secondary" disabled={meta.page <= 1} onClick={() => onChange(meta.page - 1)}>Previous</Button>
      <span className="text-sm">Page {meta.page} of {meta.totalPages}</span>
      <Button variant="secondary" disabled={meta.page >= meta.totalPages} onClick={() => onChange(meta.page + 1)}>Next</Button>
    </div>
  );
}
