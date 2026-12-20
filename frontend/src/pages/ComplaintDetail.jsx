import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, errorMessage } from '../api/client';
import MapPicker from '../components/MapPicker';
import { StatusBadge, label, muted } from '../components/complaints';
import { Button, Card, ErrorState, Skeleton } from '../components/ui';
import { useUI } from '../context/UIContext';
import { useApi } from '../hooks/useApi';
import Workflow from '../components/Workflow';
import Discussion from '../components/Discussion';

export default function ComplaintDetail() {
  const { id } = useParams();
  const { toast } = useUI();
  const { data: c, error, reload } = useApi(`/complaints/${id}`);
  const [busy, setBusy] = useState(false);
  const toggle = async (kind, on) => {
    setBusy(true);
    try {
      await api[on ? 'delete' : 'put'](`/complaints/${id}/${kind}`);
      reload();
    } catch (e) { toast(errorMessage(e), 'error'); } finally { setBusy(false); }
  };
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: c.title, url: location.href });
      else { await navigator.clipboard.writeText(location.href); toast('Link copied'); }
    } catch (e) { if (e.name !== 'AbortError') toast('Could not share the link', 'error'); }
  };

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!c) return <Skeleton rows={6} />;
  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-center gap-2"><StatusBadge status={c.status} /><span className={`text-xs ${muted}`}>{label(c.priority.level)} priority</span></div>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight break-words">{c.title}</h1>
        <p className={`mt-1 text-sm ${muted}`}>{c.address}{c.landmark && ` · near ${c.landmark}`} · {new Date(c.occurredAt).toLocaleString()}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {!c.mine && <Button variant={c.supported ? 'secondary' : 'primary'} loading={busy} onClick={() => toggle('support', c.supported)}>{c.supported ? 'Withdraw support' : 'Support'} ({c.supporterCount})</Button>}
        <Button variant="secondary" loading={busy} onClick={() => toggle('follow', c.following)}>{c.following ? 'Unfollow' : 'Follow'}</Button>
        <Button variant="secondary" onClick={share}>Share</Button>
      </div>
      <Card>
        <p className="text-sm whitespace-pre-wrap break-words">{c.description}</p>
        {c.supportingInfo && <p className={`mt-4 text-sm whitespace-pre-wrap break-words ${muted}`}>Private note: {c.supportingInfo}</p>}
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {c.images.map((img) => (
            <a key={img.url} href={img.url} target="_blank" rel="noreferrer"><img src={img.url} alt={img.alt} loading="lazy" className="aspect-square w-full rounded-lg object-cover" /></a>
          ))}
        </div>
      </Card>
      <Card title="Why this priority?" description="An automated estimate to help order the work. It is not an official emergency assessment. In an emergency, call 112.">
        <ul className="list-disc space-y-1 pl-5 text-sm">{c.priority.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
      </Card>
      <Workflow complaint={c} onChange={reload} />
      <Discussion complaintId={c.id} />
      <MapPicker value={{ lat: c.lat, lng: c.lng }} />
    </div>
  );
}
