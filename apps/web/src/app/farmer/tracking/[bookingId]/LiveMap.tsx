'use client';

/**
 * LiveMap — Leaflet map rendered only on the client (no SSR).
 * This file is dynamically imported by the tracking page.
 *
 * Shows:
 *   • Machine marker (animated tractor icon — green if active, gray if idle)
 *   • Farmer's field pin (red)
 *   • Dashed line between them when both are present
 *   • Auto-fits bounds to show both markers
 *   • Smooth marker animation on position update
 */

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface LatLng { lat: number; lng: number }

interface LiveMapProps {
  machineCoords: LatLng | null;
  farmerCoords:  LatLng | null;
  machineName:   string;
  farmerName:    string;
}

// ── Custom icon factories ──────────────────────────────────────────────────
function makeMachineIcon(active: boolean): L.DivIcon {
  const color = active ? '#059669' : '#6b7280';
  const pulse = active ? `
    <style>
      @keyframes machine-pulse {
        0%, 100% { box-shadow: 0 0 0 0 ${color}66; }
        50%       { box-shadow: 0 0 0 8px transparent; }
      }
      .mp { animation: machine-pulse 1.8s ease infinite; }
    </style>` : '';
  return L.divIcon({
    className: '',
    html: `${pulse}
      <div class="mp" style="
        width:40px; height:40px; background:${color}; border-radius:50% 50% 50% 0;
        transform:rotate(-45deg); box-shadow:0 2px 8px ${color}88;
        display:flex; align-items:center; justify-content:center;">
        <span style="transform:rotate(45deg); font-size:18px; line-height:1;">🚜</span>
      </div>`,
    iconSize:   [40, 40],
    iconAnchor: [20, 40],
    popupAnchor:[0, -44],
  });
}

function makeFieldIcon(): L.DivIcon {
  return L.divIcon({
    className: '',
    html: `<div style="
      width:36px; height:36px; background:#dc2626; border-radius:50% 50% 50% 0;
      transform:rotate(-45deg); box-shadow:0 2px 8px #dc262688;
      display:flex; align-items:center; justify-content:center;">
      <span style="transform:rotate(45deg); font-size:16px; line-height:1;">📍</span>
    </div>`,
    iconSize:   [36, 36],
    iconAnchor: [18, 36],
    popupAnchor:[0, -40],
  });
}

// ── Default fallback coords (India centre) ─────────────────────────────────
const INDIA_CENTRE: LatLng = { lat: 22.5726, lng: 88.3639 }; // Kolkata

export default function LiveMap({ machineCoords, farmerCoords, machineName, farmerName }: LiveMapProps) {
  const mapRef      = useRef<L.Map | null>(null);
  const mapDivRef   = useRef<HTMLDivElement>(null);
  const machMarkRef = useRef<L.Marker | null>(null);
  const farmMarkRef = useRef<L.Marker | null>(null);
  const lineRef     = useRef<L.Polyline | null>(null);

  // ── Initialise map once ──────────────────────────────────────────────────
  useEffect(() => {
    if (!mapDivRef.current || mapRef.current) return;

    const map = L.map(mapDivRef.current, {
      center: [machineCoords?.lat ?? farmerCoords?.lat ?? INDIA_CENTRE.lat,
               machineCoords?.lng ?? farmerCoords?.lng ?? INDIA_CENTRE.lng],
      zoom:  machineCoords || farmerCoords ? 12 : 5,
      zoomControl: true,
      attributionControl: false,
    });

    // OpenStreetMap tiles — free, no API key
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap',
    }).addTo(map);

    mapRef.current = map;
    return () => { map.remove(); mapRef.current = null; };
  }, []);

  // ── Update / add machine marker ───────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (machineCoords) {
      const icon = makeMachineIcon(true);
      if (machMarkRef.current) {
        machMarkRef.current.setLatLng([machineCoords.lat, machineCoords.lng]);
        machMarkRef.current.setIcon(icon);
      } else {
        const m = L.marker([machineCoords.lat, machineCoords.lng], { icon })
          .bindPopup(`<b>🚜 ${machineName}</b><br/>
            <span style="font-size:11px;color:#555">
              ${machineCoords.lat.toFixed(5)}, ${machineCoords.lng.toFixed(5)}
            </span>`)
          .addTo(map);
        machMarkRef.current = m;
      }
    } else if (machMarkRef.current) {
      machMarkRef.current.remove();
      machMarkRef.current = null;
    }
  }, [machineCoords, machineName]);

  // ── Update / add farmer field marker ─────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (farmerCoords) {
      if (farmMarkRef.current) {
        farmMarkRef.current.setLatLng([farmerCoords.lat, farmerCoords.lng]);
      } else {
        const m = L.marker([farmerCoords.lat, farmerCoords.lng], { icon: makeFieldIcon() })
          .bindPopup(`<b>📍 ${farmerName}</b><br/><span style="font-size:11px;color:#555">Your field location</span>`)
          .addTo(map);
        farmMarkRef.current = m;
      }
    } else if (farmMarkRef.current) {
      farmMarkRef.current.remove();
      farmMarkRef.current = null;
    }
  }, [farmerCoords, farmerName]);

  // ── Draw dashed line between machine & field ──────────────────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (lineRef.current) { lineRef.current.remove(); lineRef.current = null; }

    if (machineCoords && farmerCoords) {
      lineRef.current = L.polyline(
        [[machineCoords.lat, machineCoords.lng], [farmerCoords.lat, farmerCoords.lng]],
        { color: '#3b82f6', weight: 2, dashArray: '8 6', opacity: 0.7 }
      ).addTo(map);
    }
  }, [machineCoords, farmerCoords]);

  // ── Fit bounds to show both markers ──────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (machineCoords && farmerCoords) {
      map.fitBounds(
        [[machineCoords.lat, machineCoords.lng], [farmerCoords.lat, farmerCoords.lng]],
        { padding: [40, 40], maxZoom: 14 }
      );
    } else if (machineCoords) {
      map.setView([machineCoords.lat, machineCoords.lng], 13);
    } else if (farmerCoords) {
      map.setView([farmerCoords.lat, farmerCoords.lng], 13);
    }
  }, [machineCoords?.lat, machineCoords?.lng, farmerCoords?.lat, farmerCoords?.lng]);

  return (
    <div ref={mapDivRef} style={{ width: '100%', height: '100%' }}>
      {/* Map renders here */}
    </div>
  );
}
