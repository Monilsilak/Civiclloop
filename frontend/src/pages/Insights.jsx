import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorMessage } from '../api/client';
import { card, muted } from '../components/complaints';
import { Button, Card, ErrorState, Field, Skeleton } from '../components/ui';
import { useUI } from '../context/UIContext';
import { useApi } from '../hooks/useApi';

function Stat({ label, value }) {
  return (
    <div className={card}>
      <p className={`text-xs font-medium ${muted}`}>{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value ?? '–'}</p>
    </div>
  );
}

function Bars({ title, rows }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <Card title={title}>
      {rows.length === 0 ? <p className={`text-sm ${muted}`}>No data yet.</p> : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.label}>
              <div className="flex justify-between gap-3 text-sm"><span className="min-w-0 break-words">{r.label}</span><span className="tabular-nums">{r.count}</span></div>
              <div aria-hidden="true" className="mt-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-2 rounded-full bg-teal" style={{ width: `${(r.count / max) * 100}%` }} /></div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Health({ areas }) {
  return (
    <Card title="Neighbourhood health score" description="100 minus penalties for unresolved work, delays, reopenings and unverified fixes. Calculated by CivicLoop. This is not a government rating.">
      {areas.length === 0 ? <p className={`text-sm ${muted}`}>No data yet.</p> : (
        <ul className="space-y-3">
          {areas.map((a) => (
            <li key={a.label}>
              <details>
                <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm font-medium"><span>{a.label}</span><span>{a.health.score ?? 'Not enough data'}</span></summary>
                {a.health.factors.length > 0 ? (
                  <ul className={`space-y-1 pb-2 text-xs ${muted}`}>{a.health.factors.map((f) => <li key={f.name}>{f.name}: −{f.penalty} (of up to −{f.max})</li>)}</ul>
                ) : <p className={`pb-2 text-xs ${muted}`}>A score needs at least 5 complaints.</p>}
              </details>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Hotspots({ items }) {
  return (
    <Card title="Recurring hotspots" description="Places with 3 or more reports of the same kind of problem.">
      {items.length === 0 ? <p className={`text-sm ${muted}`}>No recurring hotspots detected.</p> : (
        <ul className="space-y-2 text-sm">
          {items.map((h, i) => (
            <li key={i} className="flex flex-wrap justify-between gap-2">
              <span>{h.category}: {h.count} reports</span>
              {h.lat != null && <a className="underline" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${h.lat}&mlon=${h.lng}#map=17/${h.lat}/${h.lng}`}>{new Date(h.first).toLocaleDateString()} to {new Date(h.last).toLocaleDateString()}</a>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function Analytics() {
  const { toast } = useUI();
  const [f, setF] = useState({ from: '', to: '', includeDemo: false });
  const params = { ...(f.from && { from: f.from }), ...(f.to && { to: `${f.to}T23:59:59` }), includeDemo: String(f.includeDemo) };
  const { data, error, reload } = useApi('/analytics', params);
  const download = async () => {
    try {
      const res = await api.get('/analytics/export', { params, responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      Object.assign(document.createElement('a'), { href: url, download: 'civicloop-complaints.csv' }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { toast(errorMessage(e), 'error'); }
  };
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Analytics</h1>
        <Button variant="secondary" onClick={download}>Download CSV</Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-3 sm:items-end">
        <Field label="From" type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} />
        <Field label="To" type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} />
        <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="size-5" checked={f.includeDemo} onChange={(e) => setF({ ...f, includeDemo: e.target.checked })} />Include sample data</label>
      </div>
      {f.includeDemo && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">These figures include sample demonstration data.</p>}
      {error ? <ErrorState message={error} onRetry={reload} /> : !data ? <Skeleton rows={6} /> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Total complaints" value={data.total} />
            <Stat label="Open" value={data.unresolved} />
            <Stat label="Resolved" value={data.resolved} />
            <Stat label="Overdue" value={data.overdue} />
            <Stat label="Avg. resolution (days)" value={data.avgResolutionDays} />
            <Stat label="Reopened" value={`${data.reopenedRate}%`} />
            <Stat label="Verified resolutions" value={`${data.verificationRate}%`} />
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <Bars title="By category" rows={data.byCategory} />
            <Bars title="By area" rows={data.byArea} />
            <Bars title="Monthly trend" rows={data.byMonth} />
            <Hotspots items={data.hotspots} />
            <Health areas={data.byArea} />
            {data.workers.length > 0 && (
              <Card title="Worker assignments" description="All time.">
                <ul className="space-y-3 text-sm">{data.workers.map((w, i) => <li key={i}><span className="font-medium">{w.name}</span><span className={`block text-xs ${muted}`}>{w.COMPLETED} completed · {w.ACCEPTED + w.PENDING} active · {w.REJECTED} declined</span></li>)}</ul>
              </Card>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function PublicDashboard() {
  const { data, error, reload } = useApi('/public/stats');
  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-8">
      <div>
        <Link to="/" className="inline-flex min-h-11 items-center text-sm font-semibold text-teal dark:text-teal-400">CivicLoop</Link>
        <h1 className="text-2xl font-semibold tracking-tight">Public accountability dashboard</h1>
        <p className={`mt-1 text-sm ${muted}`}>Totals from problems reported on CivicLoop. No resident information is shown, and these are not official government statistics.</p>
      </div>
      {error ? <ErrorState message={error} onRetry={reload} /> : !data ? <Skeleton rows={6} /> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Reported" value={data.total} />
            <Stat label="Unresolved" value={data.unresolved} />
            <Stat label="Overdue" value={data.overdue} />
            <Stat label="Resolved" value={data.resolved} />
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <Bars title="By category" rows={data.byCategory} />
            <Health areas={data.byArea} />
            <Hotspots items={data.hotspots} />
          </div>
        </>
      )}
    </main>
  );
}
