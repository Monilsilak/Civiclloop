import { useState } from 'react';
import { api, errorMessage } from '../api/client';
import { card, muted } from '../components/complaints';
import { Button, Card, EmptyState, ErrorState, Field, Skeleton } from '../components/ui';
import { useUI } from '../context/UIContext';
import { useApi } from '../hooks/useApi';

function People({ role, label, value, onChange }) {
  const { data } = useApi('/admin/users', { role, limit: 100 });
  return (
    <fieldset>
      <legend className="text-sm font-medium">{label}</legend>
      {data?.length === 0 && <p className={`mt-1 text-xs ${muted}`}>No users have this role yet. Assign it under “Users and roles”.</p>}
      {data?.filter((u) => u.isActive).map((u) => (
        <label key={u.id} className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" className="size-5" checked={value.includes(u.id)} onChange={(e) => onChange(e.target.checked ? [...value, u.id] : value.filter((x) => x !== u.id))} />
          <span className="min-w-0 break-words">{u.name} ({u.email})</span>
        </label>
      ))}
    </fieldset>
  );
}

const kinds = {
  categories: {
    title: 'Categories',
    blank: { name: '', slug: '', subcategories: '', safetyWeight: 3, slaHours: 168, photoRequiredForResolution: true },
    load: (d) => ({ name: d.name, slug: d.slug, subcategories: d.subcategories.join(', '), safetyWeight: d.safetyWeight, slaHours: d.slaHours, photoRequiredForResolution: d.photoRequiredForResolution !== false }),
    body: (f) => ({ ...f, subcategories: f.subcategories.split(',').map((s) => s.trim()).filter(Boolean), safetyWeight: Number(f.safetyWeight), slaHours: Number(f.slaHours) }),
    fields: (f, set) => (
      <>
        <Field label="Name" required value={f.name} onChange={(e) => set({ name: e.target.value })} />
        <Field label="Slug" required hint="Lowercase letters, numbers and dashes" value={f.slug} onChange={(e) => set({ slug: e.target.value })} />
        <Field label="Subcategories" required hint="Separate with commas" value={f.subcategories} onChange={(e) => set({ subcategories: e.target.value })} />
        <Field label="Public safety weight (0 to 10)" type="number" min={0} max={10} required value={f.safetyWeight} onChange={(e) => set({ safetyWeight: e.target.value })} />
        <Field label="Target resolution time (hours)" type="number" min={1} required value={f.slaHours} onChange={(e) => set({ slaHours: e.target.value })} />
        <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="size-5" checked={f.photoRequiredForResolution} onChange={(e) => set({ photoRequiredForResolution: e.target.checked })} />Require an “after” photo to submit a resolution</label>
      </>
    ),
  },
  areas: {
    title: 'Areas',
    blank: { name: '', city: '', managers: [] },
    load: (d) => ({ name: d.name, city: d.city, managers: d.managers ?? [] }),
    body: (f) => f,
    fields: (f, set) => (
      <>
        <Field label="Area name" required value={f.name} onChange={(e) => set({ name: e.target.value })} />
        <Field label="City" required value={f.city} onChange={(e) => set({ city: e.target.value })} />
        <People role="community_manager" label="Community managers" value={f.managers} onChange={(managers) => set({ managers })} />
      </>
    ),
  },
  departments: {
    title: 'Departments and teams',
    blank: { name: '', description: '', teams: [] },
    load: (d) => ({ name: d.name, description: d.description ?? '', teams: (d.teams ?? []).map((t) => ({ name: t.name, members: t.members })) }),
    body: (f) => f,
    fields: (f, set) => (
      <>
        <Field label="Department name" required value={f.name} onChange={(e) => set({ name: e.target.value })} />
        <Field label="Description" value={f.description} onChange={(e) => set({ description: e.target.value })} />
        {f.teams.map((team, i) => {
          const patch = (p) => set({ teams: f.teams.map((x, j) => (j === i ? { ...x, ...p } : x)) });
          return (
            <div key={i} className="space-y-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
              <Field label={`Team ${i + 1} name`} required value={team.name} onChange={(e) => patch({ name: e.target.value })} />
              <People role="field_worker" label="Members" value={team.members} onChange={(members) => patch({ members })} />
              <Button type="button" variant="secondary" onClick={() => set({ teams: f.teams.filter((_, j) => j !== i) })}>Remove team</Button>
            </div>
          );
        })}
        <Button type="button" variant="secondary" onClick={() => set({ teams: [...f.teams, { name: '', members: [] }] })}>Add team</Button>
      </>
    ),
  },
};

function Resource({ kind }) {
  const cfg = kinds[kind];
  const { toast } = useUI();
  const { data, error, reload } = useApi(`/admin/${kind}`);
  const [edit, setEdit] = useState(null);
  const run = async (fn) => {
    try { await fn(); toast('Saved'); setEdit(null); reload(); } catch (e) { toast(errorMessage(e), 'error'); }
  };
  if (edit) return (
    <Card title={edit.id ? 'Edit' : `New entry in ${cfg.title.toLowerCase()}`}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => (edit.id ? api.patch(`/admin/${kind}/${edit.id}`, cfg.body(edit.form)) : api.post(`/admin/${kind}`, cfg.body(edit.form)))); }}>
        {cfg.fields(edit.form, (p) => setEdit((x) => ({ ...x, form: { ...x.form, ...p } })))}
        <div className="flex gap-2"><Button>Save</Button><Button type="button" variant="secondary" onClick={() => setEdit(null)}>Cancel</Button></div>
      </form>
    </Card>
  );
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Skeleton />;
  return (
    <div className="space-y-3">
      <Button onClick={() => setEdit({ form: cfg.blank })}>Add new</Button>
      {data.length === 0 && <EmptyState title="Nothing here yet">Add the first entry.</EmptyState>}
      {data.map((d) => (
        <div key={d._id} className={`${card} flex flex-col gap-3 sm:flex-row sm:items-center`}>
          <p className="min-w-0 flex-1 font-medium break-words">{d.name}{d.city && `, ${d.city}`}{!d.isActive && <span className={`ml-2 text-xs ${muted}`}>(inactive)</span>}</p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setEdit({ id: d._id, form: cfg.load(d) })}>Edit</Button>
            <Button variant="secondary" onClick={() => run(() => api.patch(`/admin/${kind}/${d._id}`, { isActive: !d.isActive }))}>{d.isActive ? 'Deactivate' : 'Activate'}</Button>
          </div>
        </div>
      ))}
    </div>
  );
}

const settingFields = [
  ['confirmationsToResolve', 'Supporter confirmations needed to resolve (the reporter can resolve alone)'],
  ['disputesToReopen', 'Supporter disputes needed to reopen (the reporter can reopen alone)'],
  ['escalationGraceHours', 'Hours past the target time before automatic escalation'],
  ['priorityHighScore', 'Score at which priority becomes High'],
  ['priorityCriticalScore', 'Score at which priority becomes Critical'],
];

function SettingsForm({ initial }) {
  const { toast } = useUI();
  const [f, setF] = useState(initial);
  const save = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(settingFields.map(([k]) => [k, Number(f[k])]));
    try { await api.patch('/admin/settings', { ...body, escalationEnabled: f.escalationEnabled }); toast('Settings saved'); } catch (err) { toast(errorMessage(err), 'error'); }
  };
  return (
    <Card title="Workflow settings">
      <form onSubmit={save} className="space-y-4">
        {settingFields.map(([k, label]) => <Field key={k} label={label} type="number" min={0} required value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />)}
        <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="size-5" checked={f.escalationEnabled} onChange={(e) => setF({ ...f, escalationEnabled: e.target.checked })} />Automatically escalate overdue complaints</label>
        <Button>Save settings</Button>
      </form>
    </Card>
  );
}

export default function AdminConfig() {
  const [tab, setTab] = useState('categories');
  const settings = useApi('/admin/settings');
  const tabs = { ...Object.fromEntries(Object.entries(kinds).map(([k, v]) => [k, v.title])), settings: 'Settings' };
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">System configuration</h1>
      <div className="flex flex-wrap gap-2">
        {Object.entries(tabs).map(([k, label]) => <Button key={k} variant={k === tab ? 'primary' : 'secondary'} aria-pressed={k === tab} onClick={() => setTab(k)}>{label}</Button>)}
      </div>
      {tab !== 'settings' ? <Resource key={tab} kind={tab} /> : settings.error ? <ErrorState message={settings.error} onRetry={settings.reload} /> : settings.data ? <SettingsForm initial={settings.data} /> : <Skeleton />}
    </div>
  );
}
