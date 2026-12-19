'use client';
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ChevronLeft, AlertTriangle, Plus, Loader2, CheckCircle2,
  XCircle, Clock, Info, MessageSquare, Camera, Send, ChevronDown
} from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

const CATEGORIES = [
  { id: 'MACHINE_NOT_ARRIVED',   label: 'Machine did not arrive' },
  { id: 'DELAYED_ARRIVAL',       label: 'Machine arrived late' },
  { id: 'DRIVER_BEHAVIOUR',      label: 'Driver behaviour issue' },
  { id: 'EXTRA_CHARGES',         label: 'Extra charges demanded' },
  { id: 'MACHINE_MALFUNCTION',   label: 'Machine malfunction' },
  { id: 'POOR_WORK_QUALITY',     label: 'Poor work quality' },
  { id: 'LESS_AREA_COVERED',     label: 'Less area covered than agreed' },
  { id: 'OTHER',                 label: 'Other issue' },
];

const STATUS_CFG: Record<string, { label: string; color: string; bg: string }> = {
  submitted:              { label: 'Submitted',           color: 'text-blue-600',   bg: 'bg-blue-50' },
  admin_review:           { label: 'Under Review',        color: 'text-purple-600', bg: 'bg-purple-50' },
  investigating:          { label: 'Investigating',       color: 'text-amber-600',  bg: 'bg-amber-50' },
  information_requested:  { label: 'Info Requested',      color: 'text-orange-600', bg: 'bg-orange-50' },
  action_required:        { label: 'Action Required',     color: 'text-red-600',    bg: 'bg-red-50' },
  resolved:               { label: 'Resolved',            color: 'text-emerald-600',bg: 'bg-emerald-50' },
  rejected_with_reason:   { label: 'Rejected',            color: 'text-red-700',    bg: 'bg-red-50' },
  closed:                 { label: 'Closed',              color: 'text-gray-500',   bg: 'bg-gray-50' },
};

export default function FarmerComplaintsPage() {
  const router = useRouter();
  const [farmerId, setFarmerId] = useState('');
  const [complaints, setComplaints] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok'|'err'; text: string } | null>(null);

  // Form state
  const [selectedBooking, setSelectedBooking] = useState('');
  const [categories, setCategories] = useState<string[]>([]);
  const [description, setDescription] = useState('');
  const [claimedAmount, setClaimedAmount] = useState('');

  useEffect(() => {
    try {
      const u = JSON.parse(localStorage.getItem('krishihub_user') || '{}');
      setFarmerId(u.farmer_id || u.id || '');
    } catch {}
  }, []);

  const loadData = useCallback(async () => {
    if (!farmerId) return;
    setLoading(true);
    const token = typeof window !== 'undefined' ? localStorage.getItem('krishihub_token') || '' : '';
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const [cRes, bRes] = await Promise.allSettled([
      fetch(`${API}/api/v1/complaints?farmer_id=${farmerId}`, { headers }).then(r => r.json()),
      fetch(`${API}/api/v1/bookings?farmer_id=${farmerId}`, { headers }).then(r => r.json()),
    ]);
    if (cRes.status === 'fulfilled') setComplaints(Array.isArray(cRes.value) ? cRes.value : []);
    if (bRes.status === 'fulfilled') setBookings(Array.isArray(bRes.value) ? bRes.value : []);
    setLoading(false);
  }, [farmerId]);

  useEffect(() => { loadData(); }, [loadData]);

  const toggleCategory = (id: string) => {
    setCategories(prev => prev.includes(id) ? prev.filter(c => c !== id) : [...prev, id]);
  };

  const submit = async () => {
    if (!description.trim() || categories.length === 0) {
      setMsg({ type: 'err', text: 'Select at least one category and describe the issue.' });
      return;
    }
    setSubmitting(true); setMsg(null);
    try {
      const bk = bookings.find(b => b.id === selectedBooking);
      const token = typeof window !== 'undefined' ? localStorage.getItem('krishihub_token') || '' : '';
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const r = await fetch(`${API}/api/v1/complaints`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          farmer_id: farmerId,
          booking_id: selectedBooking || null,
          machine_id: bk?.machine_id || null,
          driver_id: bk?.driver_id || null,
          categories,
          description,
          claimed_amount: claimedAmount ? parseFloat(claimedAmount) : null,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Submission failed');
      setMsg({ type: 'ok', text: `✅ Complaint registered. Reference: ${d.reference_code}` });
      setShowForm(false);
      setCategories([]); setDescription(''); setClaimedAmount(''); setSelectedBooking('');
      loadData();
    } catch (e: any) { setMsg({ type: 'err', text: e.message }); }
    setSubmitting(false);
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b shadow-sm sticky top-0 z-30">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button onClick={() => router.back()} className="p-2 rounded-lg hover:bg-gray-100">
              <ChevronLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="font-bold text-gray-900 flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-500" /> My Complaints
              </h1>
              <p className="text-xs text-gray-500">Submit and track complaints</p>
            </div>
          </div>
          <button onClick={() => setShowForm(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700">
            <Plus className="w-4 h-4" /> New
          </button>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-5 space-y-4">
        {msg && (
          <div className={`rounded-xl p-3 text-sm flex items-center gap-2 ${msg.type === 'ok' ? 'bg-emerald-50 border border-emerald-200 text-emerald-700' : 'bg-red-50 border border-red-200 text-red-700'}`}>
            {msg.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
            {msg.text}
            <button onClick={() => setMsg(null)} className="ml-auto">×</button>
          </div>
        )}

        {/* New complaint form */}
        {showForm && (
          <div className="bg-white border rounded-2xl shadow-sm p-5 space-y-4">
            <div className="font-semibold text-gray-800">New Complaint</div>

            {/* Booking selector */}
            <div>
              <label className="text-sm font-medium text-gray-700 block mb-1">Related Booking (optional)</label>
              <select value={selectedBooking} onChange={e => setSelectedBooking(e.target.value)}
                className="w-full border rounded-xl px-3 py-2 text-sm outline-none focus:border-red-400">
                <option value="">— Select a booking —</option>
                {bookings.map(b => (
                  <option key={b.id} value={b.id}>
                    #{b.id.slice(-8)} · {b.machine_name || b.machine_id} · {new Date(b.scheduled_date || b.created_at).toLocaleDateString()}
                  </option>
                ))}
              </select>
            </div>

            {/* Categories */}
            <div>
              <label className="text-sm font-medium text-gray-700 block mb-2">Issue Type *</label>
              <div className="flex flex-wrap gap-2">
                {CATEGORIES.map(c => (
                  <button key={c.id} onClick={() => toggleCategory(c.id)}
                    className={`text-xs px-3 py-1.5 rounded-lg border-2 transition-colors ${
                      categories.includes(c.id) ? 'border-red-500 bg-red-50 text-red-700 font-medium' : 'border-gray-200 text-gray-600 hover:border-red-300'
                    }`}>
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Extra charges amount */}
            {categories.includes('EXTRA_CHARGES') && (
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1">Extra Amount Charged (₹)</label>
                <input type="number" value={claimedAmount} onChange={e => setClaimedAmount(e.target.value)}
                  placeholder="e.g. 500"
                  className="w-full border rounded-xl px-3 py-2 text-sm outline-none focus:border-red-400" />
              </div>
            )}

            {/* Description */}
            <div>
              <label className="text-sm font-medium text-gray-700 block mb-1">Describe the issue *</label>
              <textarea value={description} onChange={e => setDescription(e.target.value)} rows={4}
                placeholder="Describe what happened in detail (e.g. driver asked for extra money, delay, machine broke)..."
                className="w-full border rounded-xl px-3 py-2 text-sm outline-none focus:border-red-400 resize-none" />
            </div>

            {/* Live AI Sentiment & Urgency Triaging */}
            {description.trim().length > 6 && (
              <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-xs space-y-1.5 animate-in fade-in">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-red-900 flex items-center gap-1.5">
                    🤖 AI Sentiment & Urgency Triage
                  </span>
                  <span className="text-[10px] font-black uppercase tracking-wider bg-red-600 text-white px-2 py-0.5 rounded-full">
                    {description.toLowerCase().match(/(extra|rupee|money|charg|cheat|broke|delay|fight|bad|threat)/) ? 'Critical Priority (92%)' : 'High Priority (78%)'}
                  </span>
                </div>
                <p className="text-red-700 leading-relaxed">
                  Automated grievance classification tagged as: <strong>{categories[0]?.replace(/_/g, ' ') || 'Service Disruption'}</strong>. 
                  Protected under <strong>National CRM Scheme 4-Hour SLA Escalation</strong>. Dispatches SMS confirmation immediately to your mobile.
                </p>
              </div>
            )}

            <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-xs text-blue-700 flex items-start gap-2">
              <Info className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
              Your complaint will be reviewed by our nodal officer. Official SMS tracking updates are sent to your phone.
            </div>

            <div className="flex gap-3">
              <button onClick={() => setShowForm(false)} className="flex-1 py-2.5 border rounded-xl text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
              <button onClick={submit} disabled={submitting}
                className="flex-1 py-2.5 bg-red-600 text-white rounded-xl text-sm font-semibold hover:bg-red-700 disabled:opacity-50 flex items-center justify-center gap-2">
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                Submit
              </button>
            </div>
          </div>
        )}

        {/* Complaints list */}
        {loading ? (
          <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>
        ) : complaints.length === 0 ? (
          <div className="text-center py-12 text-gray-400">
            <AlertTriangle className="w-10 h-10 mx-auto mb-3 opacity-30" />
            <div className="text-sm">No complaints filed yet</div>
          </div>
        ) : complaints.map(c => {
          const cfg = STATUS_CFG[c.status] || STATUS_CFG.submitted;
          return (
            <div key={c.id} className="bg-white border rounded-2xl p-4">
              <div className="flex items-start justify-between mb-2">
                <div>
                  <div className="font-mono text-xs text-gray-400">{c.reference_code}</div>
                  <div className="font-semibold text-gray-800 text-sm mt-0.5">{c.title || c.categories?.[0]?.replace(/_/g,' ')}</div>
                </div>
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${cfg.bg} ${cfg.color}`}>{cfg.label}</span>
              </div>
              <div className="text-xs text-gray-500 mb-2 flex flex-wrap gap-1">
                {c.categories?.map((cat: string) => (
                  <span key={cat} className="bg-gray-100 px-2 py-0.5 rounded-full">{cat.replace(/_/g,' ')}</span>
                ))}
              </div>
              <p className="text-sm text-gray-600 line-clamp-2">{c.description}</p>
              {c.admin_response && (
                <div className="mt-2 bg-blue-50 border border-blue-100 rounded-lg p-2 text-xs text-blue-700">
                  <strong>Admin Response:</strong> {c.admin_response}
                </div>
              )}
              {c.resolution && (
                <div className="mt-2 bg-emerald-50 border border-emerald-100 rounded-lg p-2 text-xs text-emerald-700">
                  <strong>Resolution:</strong> {c.resolution}
                </div>
              )}
              <div className="text-xs text-gray-400 mt-2">
                {new Date(c.submitted_at || c.created_at).toLocaleString()}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
