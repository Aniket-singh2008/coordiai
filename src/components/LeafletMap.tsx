import { useEffect, useRef } from 'react';
import L from 'leaflet';

export interface MapMarkerItem {
  id: string;
  trackingId: string;
  title: string;
  location: string;
  latitude: number;
  longitude: number;
  urgency: string;
  status: string;
  departments?: string;
  isDemo?: boolean;
}

interface LeafletMapProps {
  mode: 'picker' | 'markers';
  center?: [number, number];
  zoom?: number;
  selectedCoords?: { lat: number; lng: number } | null;
  onPickCoords?: (lat: number, lng: number) => void;
  markers?: MapMarkerItem[];
  onSelectMarker?: (id: string) => void;
  heightClass?: string;
}

const DEFAULT_CENTER: [number, number] = [22.556, 88.363]; // Kolkata Municipal Metro default

function urgencyColor(urgency: string): string {
  switch (urgency) {
    case 'Critical':
      return '#b91c1c';
    case 'High':
      return '#b45309';
    case 'Medium':
      return '#1d4ed8';
    default:
      return '#334155';
  }
}

export function LeafletMap({
  mode,
  center = DEFAULT_CENTER,
  zoom = 12,
  selectedCoords = null,
  onPickCoords,
  markers = [],
  onSelectMarker,
  heightClass = 'h-72',
}: LeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center,
      zoom,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    if (mode === 'picker' && onPickCoords) {
      map.on('click', (e: L.LeafletMouseEvent) => {
        onPickCoords(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
      });
    }

    // Ensure tiles size correctly once layout settles
    const timer = setTimeout(() => map.invalidateSize(), 150);

    return () => {
      clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update picker pin when selectedCoords changes
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group || mode !== 'picker') return;

    group.clearLayers();
    if (selectedCoords) {
      const marker = L.circleMarker([selectedCoords.lat, selectedCoords.lng], {
        radius: 9,
        fillColor: '#1d4ed8',
        color: '#ffffff',
        weight: 2.5,
        fillOpacity: 0.95,
      });
      marker.bindTooltip(`Pinned: ${selectedCoords.lat.toFixed(4)}, ${selectedCoords.lng.toFixed(4)}`, {
        direction: 'top',
      });
      marker.addTo(group);
      map.setView([selectedCoords.lat, selectedCoords.lng], Math.max(map.getZoom(), 14), { animate: true });
    }
  }, [mode, selectedCoords]);

  // Update markers layer when markers list changes
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group || mode !== 'markers') return;

    group.clearLayers();
    const bounds: L.LatLngExpression[] = [];

    for (const item of markers) {
      const color = urgencyColor(item.urgency);
      const circle = L.circleMarker([item.latitude, item.longitude], {
        radius: item.urgency === 'Critical' ? 10 : 8,
        fillColor: color,
        color: '#ffffff',
        weight: 2,
        fillOpacity: 0.9,
      });

      // Safe DOM creation inside Leaflet popup (no raw HTML injection from untrusted text)
      const popupEl = document.createElement('div');
      popupEl.className = 'text-xs text-slate-800 space-y-1 min-w-[200px]';

      const idLine = document.createElement('div');
      idLine.className = 'font-mono font-semibold text-slate-900';
      idLine.textContent = `${item.trackingId}${item.isDemo ? ' · Demo' : ''}`;
      popupEl.appendChild(idLine);

      const titleLine = document.createElement('div');
      titleLine.className = 'font-medium text-slate-900 leading-snug';
      titleLine.textContent = item.title;
      popupEl.appendChild(titleLine);

      const metaLine = document.createElement('div');
      metaLine.className = 'text-slate-600';
      metaLine.textContent = `${item.urgency} · ${item.status}`;
      popupEl.appendChild(metaLine);

      if (item.departments) {
        const deptLine = document.createElement('div');
        deptLine.className = 'text-slate-500';
        deptLine.textContent = `Departments: ${item.departments}`;
        popupEl.appendChild(deptLine);
      }

      if (onSelectMarker) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className =
          'mt-1.5 inline-flex items-center text-xs font-semibold text-blue-700 hover:underline cursor-pointer';
        btn.textContent = 'Open Intelligence Details →';
        btn.addEventListener('click', () => onSelectMarker(item.id));
        popupEl.appendChild(btn);
      }

      circle.bindPopup(popupEl);
      circle.addTo(group);
      bounds.push([item.latitude, item.longitude]);
    }

    if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [36, 36], maxZoom: 14 });
    } else if (bounds.length === 1) {
      map.setView(bounds[0], 14);
    }
  }, [mode, markers, onSelectMarker]);

  return (
    <div
      ref={containerRef}
      className={`w-full ${heightClass} rounded-lg border border-slate-200 overflow-hidden bg-slate-100`}
      aria-label={mode === 'picker' ? 'Interactive complaint location picker map' : 'Complaint locations map'}
    />
  );
}
