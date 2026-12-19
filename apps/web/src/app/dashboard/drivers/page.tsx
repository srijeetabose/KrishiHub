'use client';
import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  ChevronLeft, User, Plus, Loader2, RefreshCw, CheckCircle2,
  Star, Phone, MapPin, Truck, AlertTriangle, ChevronDown, ChevronUp
} from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

const STATUS_CFG: Record<string, { color: string; bg: string }> = {
  available:   { color: 'text-emerald-600', bg: 'bg-emerald-100' },
  assigned:    { color: 'text-blue-600',    bg: 'bg-blue-100' },
  on_duty:     { color: 'text-purple-600',  bg: 'bg-purple-100' },
  off_duty:    { color: 'text-gray-500',    bg: 'bg-gray-100' },
  on_leave:    { color: 'text-amber-600',   bg: 'bg-amber-100' },
  unavailable: { color: 'text-red-500',     bg: 'bg-red-100' },
  suspended:   { color: 'text-red-700',     bg: 'bg-red-200' },
};

export default function DriversPage() {
  const [drivers, setDrivers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok'|'err'; text: string } | null>(null);
  const [form, setForm] = useState({
    full_name: '', phone: '', district: '', state: '',
    license_number: '', license_type: '', experience_years: 0,
    authorized_machine_types: [] as string[],
  });

  const loadDrivers = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`${API}/api/v1/drivers`);
      const d = await r.json();
      setDrivers(Array.isArray(d) ? d : []);
    } catch {}
    setLoading(false);
  }, []);

  useEffect(() => { loadDrivers(); }, [loadDrivers]);

  const toggleMachineType = (type: string) => {
    setForm(f => ({
      ...f,
      authorized_machine_types: f.authorized_machine_types.includes(type)
        ? f.authorized_machine_types.filter(t => t !== type)
        : [...f.authorized_machine_types, type],
    }));
  };

  const submitDriver = async () => {
    if (!form.full_name || !form.phone) {
      setMsg({ type: 'err', text: 'Name and phone are required' }); return;
    }
    setSubmitting(true); setMsg(null);
    try {
      const r = await fetch(`${API}/api/v1/drivers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setMsg({ type: 'ok', text: `Driver ${form.full_name} added.` });
      setShowForm(false);
      setForm({ full_name:'', phone:'', district:'', state:'', license_number:'', license_type:'', experience_years:0, authorized_machine_types:[] });
      loadDrivers();
    } catch (e: any) { setMsg({ type: 'err', text: e.message }); }
    setSubmitting(false);
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b shadow-sm sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/dashboard" className="p-2 rounded-lg hover:bg-gray-100">
              <ChevronLeft className="w-5 h-5" />
            </Link>
            <div>
              <h1 className="font-bold text-gray-900 flex items-center gap-2">
                <User className="w-5 h-5 text-blue-600" /> Driver Management
              </h1>
              <p className="text-xs text-gray-500">{drivers.length} drivers registered</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={loadDrivers} className="p-2 rounded-lg hover:bg-gray-100">
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button onClick={() => setShowForm(!showForm)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700">
              <Plus className="w-4 h-4" /> Add Driver
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-5 space-y-4">
        {msg && (
          <div className={`rounded-xl p-3 text-sm flex items-center gap-2 ${msg.type === 'ok' ? 'bg-emerald-50 border border-emerald-200 text-emerald-700' : 'bg-red-50 border border-red-200 text-red-700'}`}>
            {msg.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            {msg.text}
            <button onClick={() => setMsg(null)} className="ml-auto">×</button>
          </div>
        )}

        {/* Add driver form */}
        {showForm && (
          <div className="bg-white border rounded-2xl p-5">
            <div className="font-semibold text-gray-800 mb-4">Add New Driver</div>
            <div className="grid md:grid-cols-2 gap-3">
              {[
                { key: 'full_name', label: 'Full Name *', type: 'text' },
                { key: 'phone', label: 'Phone *', type: 'tel' },
                { key: 'district', label: 'District', type: 'text' },
                { key: 'state', label: 'State', type: 'text' },
                { key: 'license_number', label: 'License Number', type: 'text' },
                { key: 'experience_years', label: 'Experience (years)', type: 'number' },
              ].map(({ key, label, type }) => (
                <div key={key}>
                  <label className="text-xs font-medium text-gray-600 block mb-1">{label}</label>
                  <input type={type} value={(form as any)[key]}
                    onChange={e => setForm(f => ({ ...f, [key]: type === 'number' ? parseInt(e.target.value) : e.target.value }))}
                    className="w-full border rounded-xl px-3 py-2 text-sm outline-none focus:border-blue-400" />
                </div>
              ))}
            </div>
            <div className="mt-3">
              <label className="text-xs font-medium text-gray-600 block mb-2">Authorized Machine Types</label>
              <div className="flex flex-wrap gap-2">
                {['happy_seeder','super_seeder','tractor','harvester','baler','rotavator','mulcher'].map(t => (
                  <button key={t} onClick={() => toggleMachineType(t)}
                    className={`text-xs px-3 py-1.5 rounded-lg border-2 capitalize transition-colors ${
                      form.authorized_machine_types.includes(t) ? 'border-blue-500 bg-blue-50 text-blue-700 font-medium' : 'border-gray-200 text-gray-600'
                    }`}>
                    {t.replace(/_/g,' ')}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-3 mt-4">
              <button onClick={() => setShowForm(false)} className="flex-1 py-2.5 border rounded-xl text-sm text-gray-600">Cancel</button>
              <button onClick={submitDriver} disabled={submitting}
                className="flex-1 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2">
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                Add Driver
              </button>
            </div>
          </div>
        )}

        {/* Drivers grid */}
        {loading ? (
          <div className="flex justify-center py-16"><Loader2 className="w-7 h-7 animate-spin text-blue-500" /></div>
        ) : drivers.length === 0 ? (
          <div className="text-center py-16 text-gray-400">
            <User className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <div>No drivers registered yet</div>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {drivers.map(d => {
              const cfg = STATUS_CFG[d.status] || STATUS_CFG.available;
              return (
                <div key={d.id} className="bg-white border rounded-2xl p-4 hover:shadow-md transition-shadow">
                  <div className="flex items-start justify-between mb-2">
                    <div>
                      <div className="font-semibold text-gray-800">{d.full_name}</div>
                      <div className="flex items-center gap-1 text-xs text-gray-500">
                        <Phone className="w-3 h-3" /> {d.phone}
                      </div>
                    </div>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium capitalize ${cfg.bg} ${cfg.color}`}>
                      {d.status?.replace(/_/g,' ')}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 text-xs text-gray-500 mb-2">
                    <MapPin className="w-3 h-3" /> {d.district || '—'}, {d.state || '—'}
                  </div>
                  {d.avg_rating && (
                    <div className="flex items-center gap-1 text-xs text-amber-600 mb-2">
                      <Star className="w-3 h-3 fill-amber-400" />
                      {d.avg_rating.toFixed(1)} · {d.total_jobs} jobs
                    </div>
                  )}
                  {d.authorized_machine_types?.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {d.authorized_machine_types.map((t: string) => (
                        <span key={t} className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full capitalize">
                          {t.replace(/_/g,' ')}
                        </span>
                      ))}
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
