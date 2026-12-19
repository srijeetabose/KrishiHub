'use client';
import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  ChevronLeft, CheckCircle2, XCircle, Loader2, RefreshCw,
  Tractor, User, Calendar, MapPin, AlertTriangle, Clock, Truck
} from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export default function BookingApprovalsPage() {
  const [queue, setQueue] = useState<any[]>([]);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState<string | null>(null);
  const [selected, setSelected] = useState<any | null>(null);
  const [selectedDriver, setSelectedDriver] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [msg, setMsg] = useState<{ type: 'ok'|'err'; text: string } | null>(null);
  const [adminId, setAdminId] = useState('');

  useEffect(() => {
    try {
      const u = JSON.parse(localStorage.getItem('krishihub_user') || '{}');
      setAdminId(u.id || 'admin');
    } catch {}
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [qRes, dRes] = await Promise.allSettled([
      fetch(`${API}/api/v1/bookings?status=pending&limit=50`).then(r => r.json()),
      fetch(`${API}/api/v1/drivers/available?status=available`).then(r => r.json()),
    ]);
    if (qRes.status === 'fulfilled') setQueue(Array.isArray(qRes.value) ? qRes.value : []);
    if (dRes.status === 'fulfilled') setDrivers(Array.isArray(dRes.value) ? dRes.value : []);
    setLoading(false);
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const approve = async (bookingId: string) => {
    setProcessing(bookingId); setMsg(null);
    try {
      // 1. Approve booking
      const r = await fetch(`${API}/api/v1/bookings/${bookingId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'approved', changed_by: adminId, reason: 'Admin approved' }),
      });
      if (!r.ok) throw new Error((await r.json()).error);

      // 2. Assign driver if selected
      if (selectedDriver) {
        const dr = await fetch(`${API}/api/v1/drivers/${selectedDriver}/assign`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ booking_id: bookingId, assigned_by: adminId }),
        });
        if (!dr.ok) {
          const e = await dr.json();
          setMsg({ type: 'err', text: `Approved but driver assignment failed: ${e.error}` });
          setProcessing(null); setSelected(null); setSelectedDriver('');
          loadData(); return;
        }
      }
      setMsg({ type: 'ok', text: `Booking approved${selectedDriver ? ' and driver assigned' : ''}.` });
      setSelected(null); setSelectedDriver('');
      loadData();
    } catch (e: any) { setMsg({ type: 'err', text: e.message }); }
    setProcessing(null);
  };

  const reject = async (bookingId: string) => {
    if (!rejectReason.trim()) { setMsg({ type: 'err', text: 'Please enter a rejection reason.' }); return; }
    setProcessing(bookingId); setMsg(null);
    try {
      const r = await fetch(`${API}/api/v1/bookings/${bookingId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'rejected', changed_by: adminId, reason: rejectReason }),
      });
      if (!r.ok) throw new Error((await r.json()).error);
      setMsg({ type: 'ok', text: 'Booking rejected.' });
      setSelected(null); setRejectReason('');
      loadData();
    } catch (e: any) { setMsg({ type: 'err', text: e.message }); }
    setProcessing(null);
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b shadow-sm sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/dashboard" className="p-2 rounded-lg hover:bg-gray-100">
              <ChevronLeft className="w-5 h-5" />
            </Link>
            <div>
              <h1 className="font-bold text-gray-900 flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-blue-500" /> Booking Approvals
              </h1>
              <p className="text-xs text-gray-500">{queue.length} pending</p>
            </div>
          </div>
          <button onClick={loadData} disabled={loading}
            className="p-2 rounded-lg hover:bg-gray-100 disabled:opacity-50">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 py-5 space-y-4">
        {msg && (
          <div className={`rounded-xl p-3 text-sm flex items-center gap-2 ${msg.type === 'ok' ? 'bg-emerald-50 border border-emerald-200 text-emerald-700' : 'bg-red-50 border border-red-200 text-red-700'}`}>
            {msg.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
            {msg.text}
            <button onClick={() => setMsg(null)} className="ml-auto">×</button>
          </div>
        )}

        {loading ? (
          <div className="flex justify-center py-16"><Loader2 className="w-7 h-7 animate-spin text-blue-500" /></div>
        ) : queue.length === 0 ? (
          <div className="text-center py-16 text-gray-400">
            <CheckCircle2 className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <div className="font-medium">No pending bookings</div>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {queue.map(bk => {
              const isOpen = selected?.id === bk.id;
              return (
                <div key={bk.id} className="bg-white border rounded-2xl overflow-hidden hover:shadow-md transition-shadow">
                  <div className="p-4" onClick={() => setSelected(isOpen ? null : bk)} style={{ cursor: 'pointer' }}>
                    <div className="flex items-start justify-between mb-2">
                      <div>
                        <div className="font-semibold text-gray-800 text-sm">
                          {bk.farmer?.full_name || bk.farmer_name || 'Farmer'}
                        </div>
                        <div className="text-xs text-gray-500">
                          {bk.farmer?.phone || bk.farmer_phone || '—'} · {bk.farmer?.district || '—'}
                        </div>
                      </div>
                      <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full font-medium">
                        Pending
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs text-gray-600 mt-2">
                      <div className="flex items-center gap-1">
                        <Tractor className="w-3 h-3" />
                        {bk.machine?.name || bk.machine_id?.slice(-8)}
                      </div>
                      <div className="flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        {bk.scheduled_date ? new Date(bk.scheduled_date).toLocaleDateString() : '—'}
                      </div>
                      {bk.field_name && (
                        <div className="flex items-center gap-1 col-span-2">
                          <MapPin className="w-3 h-3" />
                          {bk.field_name} · {bk.field_registered_acres} ac registered
                        </div>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-3 pt-2.5 border-t">
                      <div className="text-xs text-gray-400">
                        Requested {new Date(bk.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                      <div className="flex items-center gap-1.5" onClick={e => e.stopPropagation()}>
                        <button
                          onClick={() => approve(bk.id)}
                          disabled={processing === bk.id}
                          className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg flex items-center gap-1 shadow-sm transition-all"
                        >
                          {processing === bk.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                          Approve
                        </button>
                        <button
                          onClick={() => setSelected(isOpen ? null : bk)}
                          className="px-2.5 py-1 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold rounded-lg transition-all"
                        >
                          {isOpen ? 'Close' : 'Details & Driver →'}
                        </button>
                      </div>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="border-t p-4 bg-gray-50 space-y-3">
                      {/* Driver assignment */}
                      <div>
                        <label className="text-xs font-semibold text-gray-600 block mb-1">Assign Driver (optional)</label>
                        <select value={selectedDriver} onChange={e => setSelectedDriver(e.target.value)}
                          className="w-full border rounded-xl px-3 py-2 text-sm outline-none focus:border-blue-400 bg-white">
                          <option value="">— No driver assigned yet —</option>
                          {drivers.map(d => (
                            <option key={d.id} value={d.id}>
                              {d.full_name} · {d.district} · ⭐ {d.avg_rating?.toFixed(1) || 'N/A'}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Actions */}
                      <div className="flex gap-2">
                        <button onClick={() => approve(bk.id)} disabled={processing === bk.id}
                          className="flex-1 py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 flex items-center justify-center gap-1">
                          {processing === bk.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                          Approve
                        </button>
                        <div className="flex-1 space-y-1">
                          <input type="text" value={rejectReason} onChange={e => setRejectReason(e.target.value)}
                            placeholder="Rejection reason..."
                            className="w-full border rounded-xl px-2 py-1.5 text-xs outline-none focus:border-red-400" />
                          <button onClick={() => reject(bk.id)} disabled={processing === bk.id}
                            className="w-full py-1.5 bg-red-600 text-white rounded-xl text-xs font-semibold hover:bg-red-700 disabled:opacity-50 flex items-center justify-center gap-1">
                            <XCircle className="w-3 h-3" /> Reject
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
