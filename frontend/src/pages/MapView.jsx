import L from 'leaflet';
import 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CircleMarker, MapContainer, useMap } from 'react-leaflet';
import { DEFAULT_CENTER, Tiles } from '../components/MapPicker';
import { ComplaintRow, STATUSES, label, muted } from '../components/complaints';
import { Button, EmptyState, ErrorState, Field, Select, Skeleton } from '../components/ui';
import { useUI } from '../context/UIContext';
import { useApi } from '../hooks/useApi';

const COLORS = ['#2563eb', '#0f766e', '#b45309', '#b91c1c', '#7c3aed', '#be185d', '#15803d', '#475569', '#0369a1', '#a16207'];

function Clusters({ items, colorOf }) {
  const map = useMap();
  const navigate = useNavigate();
  useEffect(() => {
    const group = L.markerClusterGroup({ showCoverageOnHover: false });
    for (const c of items) {
      const icon = L.divIcon({
        className: '', iconSize: [28, 28],
        html: `<span style="display:block;width:28px;height:28px;border-radius:50%;border:3px solid white;box-shadow:0 1px 4px rgb(0 0 0/.4);background:${colorOf(c.category)}"></span>`,
      });
      // Popup content is built from DOM nodes and textContent, so user text cannot inject HTML.
      const box = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = c.title;
      const info = document.createElement('p');
      info.textContent = `${label(c.status)} · ${c.address}`;
      const open = document.createElement('button');
      open.textContent = 'View details';
      open.style.cssText = 'text-decoration:underline;min-height:36px';
      open.onclick = () => navigate(`/app/complaints/${c.id}`);
      box.append(title, info, open);
      group.addLayer(L.marker([c.lat, c.lng], { icon, title: c.title, alt: c.title }).bindPopup(box));
    }
    map.addLayer(group);
    if (items.length) map.fitBounds(group.getBounds(), { padding: [30, 30], maxZoom: 16 });
    return () => { map.removeLayer(group); };
  }, [items, map, navigate, colorOf]);
  return null;
}

export default function MapView() {
  const { toast } = useUI();
  const [view, setView] = useState('map');
  const [f, setF] = useState({ search: '', status: '', category: '', from: '', to: '' });
  const [me, setMe] = useState(null);
  const params = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== ''));
  if (params.to) params.to = `${params.to}T23:59:59`;
  const { data, error, reload } = useApi('/map/complaints', params);
  const lookups = useApi('/complaints/lookups');
  const categories = lookups.data?.categories;
  const [colorOf, setColorOf] = useState(() => () => COLORS[0]);
  useEffect(() => {
    if (categories) setColorOf(() => (id) => COLORS[Math.max(0, categories.findIndex((c) => c.id === id)) % COLORS.length]);
  }, [categories]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const locate = () => navigator.geolocation?.getCurrentPosition(
    // Rounded to about 100 m: only an approximate position is shown, and it is never sent to the server.
    (p) => setMe([Math.round(p.coords.latitude * 1000) / 1000, Math.round(p.coords.longitude * 1000) / 1000]),
    () => toast('Location permission was not granted', 'error'),
  );
  const lbl = 'block space-y-1.5 text-sm font-medium';
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Neighbourhood map</h1>
        <div className="flex flex-wrap gap-2">
          <Button variant={view === 'map' ? 'primary' : 'secondary'} aria-pressed={view === 'map'} onClick={() => setView('map')}>Map</Button>
          <Button variant={view === 'list' ? 'primary' : 'secondary'} aria-pressed={view === 'list'} onClick={() => setView('list')}>List</Button>
          {view === 'map' && <Button variant="secondary" onClick={locate}>Show my location</Button>}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="Locality" type="search" value={f.search} maxLength={100} onChange={set('search')} />
        <label className={lbl}>Status
          <Select value={f.status} onChange={set('status')}><option value="">All</option>{STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</Select>
        </label>
        <label className={lbl}>Category
          <Select value={f.category} onChange={set('category')}><option value="">All</option>{categories?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        </label>
        <Field label="From" type="date" value={f.from} onChange={set('from')} />
        <Field label="To" type="date" value={f.to} onChange={set('to')} />
      </div>
      {error ? <ErrorState message={error} onRetry={reload} /> : !data ? <Skeleton rows={6} /> : view === 'map' ? (
        <>
          <div className="isolate h-[60vh] min-h-80 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
            <MapContainer center={DEFAULT_CENTER} zoom={12} className="h-full w-full">
              <Tiles />
              <Clusters items={data} colorOf={colorOf} />
              {me && <CircleMarker center={me} radius={14} pathOptions={{ color: '#0f1f3d', fillOpacity: 0.2 }} />}
            </MapContainer>
          </div>
          <ul aria-label="Category colours" className={`flex flex-wrap gap-x-4 gap-y-1 text-xs ${muted}`}>
            {categories?.map((c) => <li key={c.id} className="flex items-center gap-1.5"><span aria-hidden="true" className="size-3 rounded-full" style={{ background: colorOf(c.id) }} />{c.name}</li>)}
          </ul>
        </>
      ) : data.length === 0 ? <EmptyState title="No complaints match">Try widening the filters.</EmptyState> : (
        <div className="space-y-3">{data.map((c) => <ComplaintRow key={c.id} c={c} />)}</div>
      )}
    </div>
  );
}
