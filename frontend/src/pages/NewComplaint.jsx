import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, errorMessage } from '../api/client';
import MapPicker from '../components/MapPicker';
import { card, muted } from '../components/complaints';
import { Alert, Button, ErrorState, Field, Select, Skeleton } from '../components/ui';
import { useApi } from '../hooks/useApi';
import { useUI } from '../context/UIContext';
import { useAuth } from '../context/AuthContext';
import { saveDraft } from '../offline/drafts';

const localNow = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const area = 'w-full rounded-lg border border-slate-300 bg-white p-3 text-base sm:text-sm dark:border-slate-700 dark:bg-slate-900';

export function validateComplaint(f, point, files) {
  if (f.title.trim().length < 5) return 'Title must be at least 5 characters';
  if (f.description.trim().length < 10) return 'Description must be at least 10 characters';
  if (!f.category) return 'Choose a category';
  if (!f.subcategory) return 'Choose a subcategory';
  if (!point) return 'Pin the location on the map';
  if (f.address.trim().length < 3) return 'Enter the address';
  if (!f.landmark.trim()) return 'Enter a nearby landmark';
  if (!f.occurredAt || new Date(f.occurredAt) > new Date()) return 'Enter a date and time that is not in the future';
  if (!files.length) return 'Add at least one photo';
  if (files.length > 5) return 'You can upload up to 5 photos';
  if (files.some((x) => !['image/jpeg', 'image/png', 'image/webp'].includes(x.type))) return 'Photos must be JPEG, PNG or WebP';
  if (files.some((x) => x.size > 5 * 1024 * 1024)) return 'Each photo must be 5 MB or smaller';
  return '';
}

export default function NewComplaint() {
  const navigate = useNavigate();
  const { toast } = useUI();
  const { user } = useAuth();
  const lookups = useApi('/complaints/lookups');
  const [f, setF] = useState({ title: '', description: '', category: '', subcategory: '', address: '', landmark: '', supportingInfo: '', area: '', occurredAt: localNow(), reportedPriority: 'MEDIUM' });
  const [point, setPoint] = useState(null);
  const [files, setFiles] = useState([]);
  const [key] = useState(() => crypto.randomUUID());
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [matches, setMatches] = useState(null);
  const previews = useMemo(() => files.map((x) => URL.createObjectURL(x)), [files]);
  useEffect(() => () => previews.forEach(URL.revokeObjectURL), [previews]);
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value, ...(k === 'category' && { subcategory: '' }) }); setMatches(null); };

  const locate = () => {
    if (!navigator.geolocation) return setError('Location is not available here. Pin it on the map instead.');
    navigator.geolocation.getCurrentPosition(
      (p) => { setPoint({ lat: p.coords.latitude, lng: p.coords.longitude }); setMatches(null); },
      () => setError('We could not get your location. Pin it on the map instead.'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const send = async () => {
    const form = new FormData();
    const fields = { ...f, ...point, occurredAt: new Date(f.occurredAt).toISOString(), idempotencyKey: key };
    if (!fields.area) delete fields.area;
    Object.entries(fields).forEach(([k, v]) => form.append(k, v));
    files.forEach((x) => form.append('images', x));
    const { data } = await api.post('/complaints', form, { timeout: 60000 });
    toast('Complaint reported');
    navigate(`/app/complaints/${data.data.id}`, { replace: true });
  };

  const keepAsDraft = async (confirmed) => {
    const problem = validateComplaint(f, point, files);
    setError(problem);
    if (problem) return;
    try {
      await saveDraft(user.id, { key, fields: f, point, files, confirmed });
      toast('Saved on this device. It will be sent when you are online.');
      navigate('/app/drafts', { replace: true });
    } catch {
      setError('This browser could not save the draft. Keep this page open and try again later.');
    }
  };

  const submit = async (e, confirmed = false) => {
    e?.preventDefault();
    const problem = validateComplaint(f, point, files);
    setError(problem);
    if (problem) return;
    if (!navigator.onLine) return keepAsDraft(false);
    setLoading(true);
    try {
      if (!confirmed) {
        const { data } = await api.post('/complaints/duplicates', { category: f.category, ...point, title: f.title, description: f.description });
        if (data.data.length) return setMatches(data.data);
      }
      await send();
    } catch (err) {
      if (!err.response) return keepAsDraft(confirmed);
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const support = async (id) => {
    try {
      await api.put(`/complaints/${id}/support`);
      toast('Your support was added');
      navigate(`/app/complaints/${id}`);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  if (lookups.error) return <ErrorState message={lookups.error} onRetry={lookups.reload} />;
  if (!lookups.data) return <Skeleton rows={6} />;
  const category = lookups.data.categories.find((c) => c.id === f.category);
  const lbl = 'block space-y-1.5 text-sm font-medium';

  return (
    <form onSubmit={submit} noValidate className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Report a problem</h1>
        <p className={`mt-1 text-sm ${muted}`}>If anyone is in immediate danger, call 112 first. CivicLoop is not an emergency service.</p>
      </div>
      <Field label="Title" value={f.title} maxLength={150} onChange={set('title')} />
      <label className={lbl}>Description
        <textarea className={area} rows={4} maxLength={5000} value={f.description} onChange={set('description')} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={lbl}>Category
          <Select value={f.category} onChange={set('category')}>
            <option value="">Choose…</option>
            {lookups.data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </label>
        <label className={lbl}>Subcategory
          <Select value={f.subcategory} disabled={!category} onChange={set('subcategory')}>
            <option value="">Choose…</option>
            {category?.subcategories.map((s) => <option key={s}>{s}</option>)}
          </Select>
        </label>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Location</legend>
        <p className={`text-xs ${muted}`}>Tap the map, move it and choose “Use map centre”, or use your device location.</p>
        <MapPicker value={point} onChange={(p) => { setPoint(p); setMatches(null); }} />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="secondary" onClick={locate}>Use my location</Button>
          {point && <span role="status" className={`text-xs ${muted}`}>Pinned: {point.lat.toFixed(5)}, {point.lng.toFixed(5)}</span>}
        </div>
      </fieldset>
      <Field label="Address" value={f.address} maxLength={500} onChange={set('address')} />
      <Field label="Landmark" value={f.landmark} maxLength={250} onChange={set('landmark')} />
      {lookups.data.areas.length > 0 && (
        <label className={lbl}>Area (optional)
          <Select value={f.area} onChange={set('area')}>
            <option value="">Not sure</option>
            {lookups.data.areas.map((a) => <option key={a.id} value={a.id}>{a.name}, {a.city}</option>)}
          </Select>
        </label>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date and time" type="datetime-local" value={f.occurredAt} onChange={set('occurredAt')} />
        <label className={lbl}>How serious does it seem?
          <Select value={f.reportedPriority} onChange={set('reportedPriority')}>
            <option value="LOW">Low</option><option value="MEDIUM">Medium</option><option value="HIGH">High</option><option value="CRITICAL">Critical</option>
          </Select>
        </label>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">Photos (1 to 5, up to 5 MB each)</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className={lbl}>Take a photo
            <input type="file" className="block min-h-11 w-full text-sm" accept="image/*" capture="environment" onChange={(e) => { setFiles([...files, ...e.target.files]); e.target.value = ''; }} />
          </label>
          <label className={lbl}>Choose from device
            <input type="file" className="block min-h-11 w-full text-sm" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => { setFiles([...files, ...e.target.files]); e.target.value = ''; }} />
          </label>
        </div>
        <ul className="grid grid-cols-3 gap-2">
          {previews.map((url, i) => (
            <li key={url} className="space-y-1">
              <img src={url} alt={`Selected photo ${i + 1}`} className="aspect-square w-full rounded-lg object-cover" />
              <Button type="button" variant="secondary" className="w-full !px-1" onClick={() => setFiles(files.filter((_, j) => j !== i))}>Remove</Button>
            </li>
          ))}
        </ul>
      </div>
      <label className={lbl}>Supporting information (optional, visible to you and staff only)
        <textarea className={area} rows={2} maxLength={2000} value={f.supportingInfo} onChange={set('supportingInfo')} />
      </label>
      <Alert>{error}</Alert>
      {matches ? (
        <section aria-live="polite" className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950">
          <h2 className="font-semibold">Is this the same problem?</h2>
          <p className="text-sm">Similar open complaints exist nearby. Supporting one helps it get attention faster.</p>
          {matches.map((m) => (
            <div key={m.id} className={`${card} flex flex-col gap-3 sm:flex-row sm:items-center`}>
              <div className="min-w-0 flex-1">
                <Link to={`/app/complaints/${m.id}`} target="_blank" className="font-medium break-words underline">{m.title}</Link>
                <p className={`text-xs ${muted}`}>{m.distanceMeters} m away · {m.supporters} supporting · match {m.score}%</p>
              </div>
              <Button type="button" variant="secondary" onClick={() => support(m.id)}>Support this one</Button>
            </div>
          ))}
          <Button type="button" loading={loading} onClick={() => submit(null, true)}>Mine is different, submit it</Button>
        </section>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button loading={loading}>Submit report</Button>
          <Button type="button" variant="secondary" disabled={loading} onClick={() => keepAsDraft(false)}>Save as draft</Button>
        </div>
      )}
    </form>
  );
}
