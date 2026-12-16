// Peta lokasi ringkas: Leaflet + tile OpenStreetMap, satu marker, tanpa
// kontrol zoom, dan scroll wheel dimatikan agar tidak mengganggu scroll drawer.
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';

export default function LocationMap({
  latitude,
  longitude,
  label = 'Lokasi input',
}: {
  latitude: number;
  longitude: number;
  label?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const map = L.map(el, {
      zoomControl: false,
      scrollWheelZoom: false,
      attributionControl: true,
    }).setView([latitude, longitude], 15);

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);

    // Ikon material, bukan aset marker Leaflet (path asetnya rusak di bundler).
    L.marker([latitude, longitude], {
      icon: L.divIcon({
        className: '',
        html: '<span class="material-symbols-outlined" style="color:#DC2626;font-size:34px;line-height:1">location_on</span>',
        iconSize: [34, 34],
        iconAnchor: [17, 32],
      }),
      title: label,
    })
      .addTo(map)
      .bindTooltip(label);

    // Drawer bisa di-resize: peta harus menyesuaikan ukuran kontainernya.
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(el);

    return () => {
      observer.disconnect();
      map.remove();
    };
  }, [latitude, longitude, label]);

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={`Peta ${label} di ${latitude}, ${longitude}`}
      className="h-44 w-full rounded border border-light-outline-variant bg-light-surface-container-low"
    />
  );
}
