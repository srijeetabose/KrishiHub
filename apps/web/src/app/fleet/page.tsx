'use client';
import { useState, useEffect, useCallback } from 'react';
const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

interface ROI { machine_id:string; completed_jobs:number; total_acres:number; estimated_hours:number; revenue:number; total_cost:number; net_profit:number; roi_pct:number; utilisation_pct:number; }
interface Owner { id:string; name:string; phone:string; district:string; machines:string[]; }
interface Pricing { machine_id:string; base_rate:number; multiplier:number; effective_rate:number; reasons:string[]; }

export default function FleetPage() {
  const [owners, setOwners]   = useState<Owner[]>([]);
  const [roi, setRoi]         = useState<ROI | null>(null);
  const [pricing, setPricing] = useState<Pricing | null>(null);
  const [form, setForm]       = useState({ name:'', phone:'', district:'', state:'' });
  const [machineId, setMachineId] = useState('HS-001');
  const [baseRate, setBaseRate]   = useState(1000);
  const [msg, setMsg]         = useState('');

  const loadOwners = useCallback(async () => {
    const r = await fetch(`${API_URL}/api/v1/fleet/owners`);
    if (r.ok) setOwners(await r.json());
  }, []);

  useEffect(() => { loadOwners(); }, [loadOwners]);

  const register = async () => {
    if (!form.name || !form.phone) { setMsg('Name and phone required'); return; }
    const r = await fetch(`${API_URL}/api/v1/fleet/owners`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(form) });
    if (r.ok) { setMsg('✅ Owner registered'); loadOwners(); setForm({ name:'', phone:'', district:'', state:'' }); }
    else setMsg('❌ ' + (await r.json()).error);
  };

  const loadROI = async () => {
    const r = await fetch(`${API_URL}/api/v1/fleet/machines/${machineId}/roi`);
    if (r.ok) setRoi(await r.json()); else setMsg('No data for ' + machineId);
  };

  const loadPricing = async () => {
    const r = await fetch(`${API_URL}/api/v1/fleet/pricing/${machineId}?base_rate=${baseRate}`);
    if (r.ok) setPricing(await r.json());
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-indigo-50 p-6">
      <div className="max-w-6xl mx-auto">
        <header className="mb-8">
          <h1 className="text-3xl font-bold bg-gradient-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent">🚜 Fleet Owner Portal</h1>
          <p className="text-muted-foreground mt-1">Machine utilisation, ROI analytics, dynamic pricing.</p>
        </header>

        <div className="grid md:grid-cols-2 gap-6 mb-6">
          {/* Register owner */}
          <div className="bg-white/80 backdrop-blur-sm rounded-xl shadow-sm p-5">
            <h2 className="font-semibold text-lg mb-3">Register Fleet Owner</h2>
            <div className="space-y-2">
              {(['name','phone','district','state'] as const).map(f => (
                <input key={f} value={form[f]} onChange={e=>setForm(p=>({...p,[f]:e.target.value}))}
                  placeholder={f.charAt(0).toUpperCase()+f.slice(1)}
                  className="w-full px-3 py-2 rounded-lg border border-blue-200 focus:outline-none focus:ring-2 focus:ring-blue-400 text-sm" />
              ))}
              <button onClick={register} className="w-full px-4 py-2 rounded-lg bg-blue-600 text-white font-medium hover:bg-blue-700">Register</button>
              {msg && <p className="text-sm text-blue-700">{msg}</p>}
            </div>
          </div>

          {/* Owner list */}
          <div className="bg-white/80 backdrop-blur-sm rounded-xl shadow-sm p-5">
            <h2 className="font-semibold text-lg mb-3">Registered Owners ({owners.length})</h2>
            {owners.length === 0 ? <p className="text-sm text-muted-foreground">No owners yet.</p> : (
              <ul className="space-y-2 text-sm">
                {owners.map(o => (
                  <li key={o.id} className="border-b border-blue-50 pb-2">
                    <span className="font-medium">{o.name}</span> · {o.phone} · {o.district}
                    <span className="ml-2 text-xs text-muted-foreground">{o.machines.length} machines</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* ROI + Pricing */}
        <div className="grid md:grid-cols-2 gap-6">
          <div className="bg-white/80 backdrop-blur-sm rounded-xl shadow-sm p-5">
            <h2 className="font-semibold text-lg mb-3">Machine ROI</h2>
            <div className="flex gap-2 mb-3">
              <input value={machineId} onChange={e=>setMachineId(e.target.value)} placeholder="Machine ID" className="flex-1 px-3 py-2 rounded-lg border border-blue-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
              <button onClick={loadROI} className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700">Load</button>
            </div>
            {roi && (
              <div className="grid grid-cols-2 gap-2 text-sm">
                {[
                  ['Jobs', roi.completed_jobs],['Acres', roi.total_acres],['Hours', roi.estimated_hours],
                  ['Revenue', '₹'+roi.revenue],['Cost', '₹'+roi.total_cost],['Profit', '₹'+roi.net_profit],
                  ['ROI', roi.roi_pct+'%'],['Utilisation', roi.utilisation_pct+'%'],
                ].map(([k,v]) => (
                  <div key={String(k)} className="bg-blue-50 rounded-lg p-2">
                    <p className="text-xs text-muted-foreground">{k}</p>
                    <p className="font-semibold text-blue-700">{v}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white/80 backdrop-blur-sm rounded-xl shadow-sm p-5">
            <h2 className="font-semibold text-lg mb-3">Dynamic Pricing</h2>
            <div className="flex gap-2 mb-3">
              <input type="number" value={baseRate} onChange={e=>setBaseRate(Number(e.target.value))} placeholder="Base rate ₹/acre" className="w-28 px-3 py-2 rounded-lg border border-blue-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
              <button onClick={loadPricing} className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700">Get Rate</button>
            </div>
            {pricing && (
              <div className="space-y-2 text-sm">
                <div className="flex justify-between bg-indigo-50 rounded-lg p-3">
                  <span>Base rate</span><span>₹{pricing.base_rate}/acre</span>
                </div>
                <div className="flex justify-between bg-indigo-50 rounded-lg p-3">
                  <span>Multiplier</span><span>×{pricing.multiplier}</span>
                </div>
                <div className="flex justify-between bg-indigo-100 rounded-lg p-3 font-semibold text-indigo-700">
                  <span>Effective rate</span><span>₹{pricing.effective_rate}/acre</span>
                </div>
                <div className="text-xs text-muted-foreground">
                  {pricing.reasons.map((r,i) => <span key={i} className="mr-2 bg-slate-100 px-2 py-0.5 rounded">{r}</span>)}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
