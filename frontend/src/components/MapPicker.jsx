import 'leaflet/dist/leaflet.css';
import { useEffect } from 'react';
import { CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet';

export const DEFAULT_CENTER = [22.7788, 73.6143];
export const Tiles = () => (
  <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' />
);

function Events({ value, onChange }) {
  const map = useMapEvents({ click: (e) => onChange?.({ lat: e.latlng.lat, lng: e.latlng.wrap().lng }) });
  useEffect(() => { if (value) map.setView([value.lat, value.lng], Math.max(map.getZoom(), 15)); }, [value, map]);
  return null;
}

function CenterButton({ onChange }) {
  const map = useMap();
  return (
    <button type="button" className="absolute bottom-3 left-3 z-[1000] min-h-11 rounded-lg bg-white px-3 text-xs font-medium text-slate-900 shadow"
      onClick={(e) => { e.stopPropagation(); const c = map.getCenter().wrap(); onChange({ lat: c.lat, lng: c.lng }); }}>
      Use map centre
    </button>
  );
}

/** Pass onChange for a picker; omit it for a read-only location preview. */
export default function MapPicker({ value, onChange }) {
  return (
    <div className="relative isolate h-64 overflow-hidden rounded-xl border border-slate-200 sm:h-80 dark:border-slate-800">
      <MapContainer center={value ? [value.lat, value.lng] : DEFAULT_CENTER} zoom={value ? 15 : 12} className="h-full w-full">
        <Tiles />
        <Events value={value} onChange={onChange} />
        {onChange && <CenterButton onChange={onChange} />}
        {value && <CircleMarker center={[value.lat, value.lng]} radius={10} pathOptions={{ color: '#2563eb', fillOpacity: 0.6 }} />}
      </MapContainer>
    </div>
  );
}
