'use client';

import { useEffect, useState } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

interface Proof {
  id: string;
  booking_id: string;
  farmer_id: string;
  stage: 'before' | 'after';
  lat: number | null;
  lng: number | null;
  captured_at: string;
  image_url: string;
  notes: string | null;
  created_at: string;
}

export default function ProofOfWorkPage() {
  const [bookingId, setBookingId] = useState('');
  const [farmerId, setFarmerId] = useState('');
  const [stage, setStage] = useState<'before' | 'after'>('after');
  const [file, setFile] = useState<File | null>(null);
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [notes, setNotes] = useState('');
  const [proofs, setProofs] = useState<Proof[]>([]);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [viewBooking, setViewBooking] = useState('');

  const useLocation = () => {
    if (!navigator.geolocation) {
      setMsg('Geolocation not available in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(String(pos.coords.latitude));
        setLng(String(pos.coords.longitude));
        setMsg('📍 Location captured.');
      },
      (err) => setMsg(`Location error: ${err.message}`),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const upload = async () => {
    if (!bookingId || !farmerId || !file) {
      setMsg('Booking ID, Farmer ID, and an image are required.');
      return;
    }
    setLoading(true);
    setMsg('');
    try {
      const fd = new FormData();
      fd.append('image', file);
      fd.append('booking_id', bookingId);
      fd.append('farmer_id', farmerId);
      fd.append('stage', stage);
      fd.append('lat', lat);
      fd.append('lng', lng);
      fd.append('notes', notes);
      const r = await fetch(`${API_URL}/api/v1/proof-of-work`, { method: 'POST', body: fd });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || `API Error ${r.status}`);
      const verified = data.verification?.verified_count;
      setMsg(`✅ Proof uploaded.${verified ? ` Verified ${verified} no_burning credit(s).` : ''}`);
      setFile(null);
      setNotes('');
      setViewBooking(bookingId);
    } catch (e: any) {
      setMsg(`❌ ${e.message}`);
    } finally {
      setLoading(false);
    }
  };

  const loadProofs = async (id: string) => {
    if (!id) return;
    try {
      const r = await fetch(`${API_URL}/api/v1/proof-of-work/booking/${encodeURIComponent(id)}`);
      if (!r.ok) throw new Error(`API Error ${r.status}`);
      setProofs(await r.json());
    } catch {
      setProofs([]);
    }
  };

  useEffect(() => {
    if (viewBooking) loadProofs(viewBooking);
  }, [viewBooking]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-white to-teal-50 p-6">
      <div className="max-w-4xl mx-auto">
        <header className="mb-6">
          <h1 className="text-3xl font-bold bg-gradient-to-r from-emerald-600 to-teal-600 bg-clip-text text-transparent">
            📷 Proof-of-Work
          </h1>
          <p className="text-muted-foreground mt-1">
            Capture geo-tagged before/after field photos. An <b>after</b> photo verifies the no-burning green credit.
          </p>
        </header>

        <div className="bg-white/80 backdrop-blur-sm rounded-xl shadow-sm p-5 space-y-3 mb-6">
          <div className="grid grid-cols-2 gap-3">
            <input value={bookingId} onChange={(e) => setBookingId(e.target.value)} placeholder="Booking ID" className="px-3 py-2 rounded-lg border border-emerald-200 focus:outline-none focus:ring-2 focus:ring-emerald-400" />
            <input value={farmerId} onChange={(e) => setFarmerId(e.target.value)} placeholder="Farmer ID" className="px-3 py-2 rounded-lg border border-emerald-200 focus:outline-none focus:ring-2 focus:ring-emerald-400" />
          </div>
          <div className="flex items-center gap-3">
            <select value={stage} onChange={(e) => setStage(e.target.value as 'before' | 'after')} className="px-3 py-2 rounded-lg border border-emerald-200">
              <option value="after">After (mulched) — verifies credit</option>
              <option value="before">Before (stubble standing)</option>
            </select>
            <input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input value={lat} onChange={(e) => setLat(e.target.value)} placeholder="Latitude" className="px-3 py-2 rounded-lg border border-emerald-200" />
            <input value={lng} onChange={(e) => setLng(e.target.value)} placeholder="Longitude" className="px-3 py-2 rounded-lg border border-emerald-200" />
          </div>
          <div className="flex items-center gap-2">
            <button onClick={useLocation} className="px-3 py-2 rounded-lg bg-slate-100 border border-slate-200 text-sm hover:bg-slate-200">📍 Use my location</button>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes (optional)" className="flex-1 px-3 py-2 rounded-lg border border-emerald-200" />
          </div>
          <button onClick={upload} disabled={loading} className="w-full px-4 py-2 rounded-lg bg-emerald-600 text-white font-medium hover:bg-emerald-700 disabled:opacity-50">
            {loading ? 'Uploading…' : 'Upload proof'}
          </button>
          {msg && <p className="text-sm text-emerald-700">{msg}</p>}
        </div>

        <div className="bg-white/80 backdrop-blur-sm rounded-xl shadow-sm p-5">
          <div className="flex items-center gap-2 mb-3">
            <h2 className="font-semibold text-lg">Proofs for booking</h2>
            <input value={viewBooking} onChange={(e) => setViewBooking(e.target.value)} placeholder="Booking ID" className="px-3 py-1 rounded-lg border border-emerald-200 text-sm w-48" />
            <button onClick={() => loadProofs(viewBooking)} className="px-3 py-1 rounded-lg bg-slate-100 border border-slate-200 text-sm hover:bg-slate-200">Refresh</button>
          </div>
          {proofs.length === 0 ? (
            <p className="text-muted-foreground text-sm">No proofs yet.</p>
          ) : (
            <div className="grid sm:grid-cols-2 gap-3">
              {proofs.map((p) => (
                <div key={p.id} className="border border-emerald-100 rounded-lg p-3">
                  <img src={`${API_URL}${p.image_url}`} alt={p.stage} className="w-full h-40 object-cover rounded mb-2" />
                  <p className="text-sm font-medium capitalize">{p.stage}</p>
                  <p className="text-xs text-muted-foreground">
                    {p.lat != null && p.lng != null ? `📍 ${p.lat}, ${p.lng}` : 'no geo'} · {new Date(p.captured_at).toLocaleString()}
                  </p>
                  {p.notes && <p className="text-xs mt-1">{p.notes}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
