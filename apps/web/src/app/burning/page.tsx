'use client';

import { useState } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

interface Hotspot {
  lat: number;
  lng: number;
  acq_datetime: string;
  confidence: string;
  brightness: number;
  source: string;
  location?: string;
}

interface Incident {
  booking_id: string;
  farmer_id: string;
  field_lat: number;
  field_lng: number;
  field_status: string;
  hotspot: Hotspot;
  distance_km: number;
  type: string;
  severity: 'critical' | 'high' | 'medium';
  detected_at: string;
  credit_dispute?: { disputed_count: number };
}

const SEV_STYLE: Record<string, string> = {
  critical: 'bg-red-100 text-red-800 border-red-300',
  high: 'bg-orange-100 text-orange-800 border-orange-300',
  medium: 'bg-yellow-100 text-yellow-800 border-yellow-300',
};

export default function BurningPage() {
  const [hotspots, setHotspots] = useState<Hotspot[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const refresh = async () => {
    setBusy(true);
    setMsg('');
    try {
      const r = await fetch(`${API_URL}/api/v1/burning/refresh`, { method: 'POST' });
      const d = await r.json();
      setMsg(`Fetched ${d.count} hotspots (${d.source})`);
      const h = await (await fetch(`${API_URL}/api/v1/burning/hotspots`)).json();
      setHotspots(h.hotspots || []);
    } catch (e: any) {
      setMsg(`❌ ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const correlate = async () => {
    setBusy(true);
    setMsg('');
    try {
      const r = await fetch(`${API_URL}/api/v1/burning/correlate`, { method: 'POST' });
      const d = await r.json();
      setIncidents(d);
      setMsg(`Correlated: ${d.length} incident(s).`);
    } catch (e: any) {
      setMsg(`❌ ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-orange-50 via-white to-emerald-50 p-6">
      <div className="max-w-6xl mx-auto">
        <header className="mb-6">
          <h1 className="text-3xl font-bold bg-gradient-to-r from-orange-600 to-red-600 bg-clip-text text-transparent">
            🔥 Stubble-Burning Detection
          </h1>
          <p className="text-muted-foreground mt-1">
            VIIRS satellite fire hotspots correlated against booked fields. A fire on a completed mulching field disputes its green credit.
          </p>
        </header>

        <div className="flex items-center gap-2 mb-6">
          <button onClick={refresh} disabled={busy} className="px-4 py-2 rounded-lg bg-orange-600 text-white font-medium hover:bg-orange-700 disabled:opacity-50">
            {busy ? 'Working…' : '📡 Refresh hotspots'}
          </button>
          <button onClick={correlate} disabled={busy} className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-medium hover:bg-emerald-700 disabled:opacity-50">
            🔗 Correlate vs bookings
          </button>
          {msg && <span className="text-sm text-muted-foreground">{msg}</span>}
        </div>

        <div className="grid md:grid-cols-2 gap-4 mb-6">
          <div className="bg-white/80 backdrop-blur-sm rounded-xl shadow-sm p-5">
            <h2 className="font-semibold text-lg mb-3">Active fire hotspots ({hotspots.length})</h2>
            {hotspots.length === 0 ? (
              <p className="text-muted-foreground text-sm">Click “Refresh hotspots”. Without a FIRMS key, mock hotspots across the stubble belt are used.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {hotspots.map((h, i) => (
                  <li key={i} className="border-b border-orange-50 pb-1">
                    🔥 {h.location || `${h.lat}, ${h.lng}`} · conf <b>{h.confidence}</b> · {new Date(h.acq_datetime).toLocaleString()} · <span className="text-xs text-muted-foreground">{h.source}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="bg-white/80 backdrop-blur-sm rounded-xl shadow-sm p-5">
            <h2 className="font-semibold text-lg mb-3">Detected incidents ({incidents.length})</h2>
            {incidents.length === 0 ? (
              <p className="text-muted-foreground text-sm">No correlation run yet, or no fields matched a hotspot.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {incidents.map((it, i) => (
                  <li key={i} className="border-b border-orange-50 pb-2">
                    <span className={`inline-block px-2 py-0.5 rounded border text-xs font-semibold ${SEV_STYLE[it.severity]}`}>{it.severity}</span>{' '}
                    <b>{it.type.replace(/_/g, ' ')}</b>
                    <div className="text-xs text-muted-foreground mt-1">
                      Booking {it.booking_id} ({it.field_status}) · field {it.field_lat}, {it.field_lng} · {it.distance_km}km to fire · {it.farmer_id}
                    </div>
                    {it.credit_dispute?.disputed_count ? (
                      <div className="text-xs text-red-700">⚠️ Disputed {it.credit_dispute.disputed_count} no-burning credit(s).</div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
