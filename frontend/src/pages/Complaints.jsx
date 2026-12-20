import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ComplaintRow, Pager, STATUSES, label } from '../components/complaints';
import { EmptyState, ErrorState, Field, Select, Skeleton, buttonClass } from '../components/ui';
import { useApi } from '../hooks/useApi';

export default function Complaints() {
  const [f, setF] = useState({ page: 1, search: '', status: '', category: '', mine: '', from: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value, page: 1 });
  const params = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== ''));
  const { data, meta, error, reload } = useApi('/complaints', params);
  const lookups = useApi('/complaints/lookups');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Complaints</h1>
        <Link className={buttonClass()} to="/app/complaints/new">Report a problem</Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Search title or locality" type="search" value={f.search} maxLength={100} onChange={set('search')} />
        <Field label="Reported after" type="date" value={f.from} onChange={set('from')} />
        <label className="space-y-1.5 text-sm font-medium">Status
          <Select value={f.status} onChange={set('status')}>
            <option value="">All statuses</option>
            {STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
          </Select>
        </label>
        <label className="space-y-1.5 text-sm font-medium">Category
          <Select value={f.category} onChange={set('category')}>
            <option value="">All categories</option>
            {lookups.data?.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </label>
        <label className="space-y-1.5 text-sm font-medium">Reported by
          <Select value={f.mine} onChange={set('mine')}>
            <option value="">Everyone</option>
            <option value="true">Me</option>
          </Select>
        </label>
      </div>
      {error ? <ErrorState message={error} onRetry={reload} /> : !data ? <Skeleton /> : data.length === 0 ? (
        <EmptyState title="No complaints found">Change the filters, or report a problem in your neighbourhood.</EmptyState>
      ) : (
        <div className="space-y-3">{data.map((c) => <ComplaintRow key={c.id} c={c} />)}</div>
      )}
      <Pager meta={meta} onChange={(page) => setF({ ...f, page })} />
    </div>
  );
}
