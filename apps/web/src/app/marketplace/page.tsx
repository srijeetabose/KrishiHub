'use client';
import { useState, useEffect } from 'react';
import { ShoppingCart, Wrench, Package, User } from 'lucide-react';
const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

interface Part { id:string; name:string; category:string; price:number; unit:string; }
interface Mechanic { id:string; name:string; specialty:string[]; district:string; rating:number; rate_per_visit:number; }

export default function MarketplacePage() {
  const [parts, setParts]       = useState<Part[]>([]);
  const [mechanics, setMechanics] = useState<Mechanic[]>([]);
  const [cart, setCart]         = useState<{part:Part;qty:number}[]>([]);
  const [farmerId]              = useState('FARMER123');
  const [search, setSearch]     = useState('');
  const [district, setDistrict] = useState('');
  const [msg, setMsg]           = useState('');
  const [tab, setTab]           = useState<'parts'|'mechanics'>('parts');

  useEffect(() => {
    fetch(`${API_URL}/api/v1/marketplace/parts`).then(r=>r.json()).then(setParts).catch(()=>{});
    fetch(`${API_URL}/api/v1/marketplace/mechanics`).then(r=>r.json()).then(setMechanics).catch(()=>{});
  }, []);

  const filtered = parts.filter(p => !search || p.name.toLowerCase().includes(search.toLowerCase()) || p.category.includes(search.toLowerCase()));
  const filteredM = mechanics.filter(m => !district || m.district.toLowerCase().includes(district.toLowerCase()));

  const addToCart = (part: Part) => setCart(c => {
    const ex = c.find(x => x.part.id === part.id);
    return ex ? c.map(x => x.part.id === part.id ? { ...x, qty: x.qty+1 } : x) : [...c, { part, qty:1 }];
  });

  const placeOrder = async () => {
    if (!cart.length) return;
    const r = await fetch(`${API_URL}/api/v1/marketplace/orders`, {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ farmer_id: farmerId, items: cart.map(c=>({ part_id: c.part.id, qty: c.qty })), delivery_address: 'Village, Punjab' }),
    });
    if (r.ok) { setMsg('✅ Order placed!'); setCart([]); }
    else setMsg('❌ ' + (await r.json()).error);
  };

  const bookMechanic = async (mechId: string) => {
    const r = await fetch(`${API_URL}/api/v1/marketplace/mechanics/book`, {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ farmer_id: farmerId, mechanic_id: mechId, machine_type:'tractor', visit_date: new Date(Date.now()+86400000).toISOString(), description:'General maintenance', location:'Village, Punjab' }),
    });
    if (r.ok) setMsg('✅ Mechanic booked!');
    else setMsg('❌ ' + (await r.json()).error);
  };

  const cartTotal = cart.reduce((s,c) => s + c.part.price * c.qty, 0);

  return (
    <div className="min-h-screen bg-gradient-to-br from-amber-50 via-white to-orange-50 p-6">
      <div className="max-w-6xl mx-auto">
        <header className="mb-6">
          <h1 className="text-3xl font-bold bg-gradient-to-r from-amber-600 to-orange-600 bg-clip-text text-transparent">🛒 Parts & Mechanic Marketplace</h1>
          <p className="text-muted-foreground mt-1">Order spare parts or book a field mechanic.</p>
        </header>

        <div className="flex gap-2 mb-6">
          {(['parts','mechanics'] as const).map(t => (
            <button key={t} onClick={()=>setTab(t)} className={`px-5 py-2 rounded-xl font-medium transition ${tab===t ? 'bg-amber-600 text-white' : 'bg-white border border-amber-200 text-amber-700 hover:bg-amber-50'}`}>
              {t === 'parts' ? <><Package className="inline w-4 h-4 mr-1"/>Parts</> : <><Wrench className="inline w-4 h-4 mr-1"/>Mechanics</>}
            </button>
          ))}
          {msg && <span className="ml-auto text-sm self-center text-amber-700">{msg}</span>}
        </div>

        {tab === 'parts' && (
          <div>
            <div className="flex gap-3 mb-4">
              <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search parts…" className="flex-1 px-3 py-2 rounded-lg border border-amber-200 focus:outline-none focus:ring-2 focus:ring-amber-400 text-sm" />
              {cart.length > 0 && (
                <button onClick={placeOrder} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-600 text-white font-medium hover:bg-amber-700">
                  <ShoppingCart className="w-4 h-4" /> Order (₹{cartTotal})
                </button>
              )}
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filtered.map(p => (
                <div key={p.id} className="bg-white/80 backdrop-blur-sm rounded-xl shadow-sm p-4 flex flex-col justify-between">
                  <div>
                    <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full">{p.category}</span>
                    <p className="font-semibold mt-2">{p.name}</p>
                    <p className="text-muted-foreground text-sm">per {p.unit}</p>
                  </div>
                  <div className="flex items-center justify-between mt-3">
                    <span className="text-lg font-bold text-amber-700">₹{p.price}</span>
                    <button onClick={()=>addToCart(p)} className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-sm hover:bg-amber-700">
                      {cart.find(c=>c.part.id===p.id) ? `+1 (${cart.find(c=>c.part.id===p.id)!.qty})` : '+ Add'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'mechanics' && (
          <div>
            <input value={district} onChange={e=>setDistrict(e.target.value)} placeholder="Filter by district…" className="mb-4 px-3 py-2 rounded-lg border border-amber-200 w-64 focus:outline-none focus:ring-2 focus:ring-amber-400 text-sm" />
            <div className="grid sm:grid-cols-2 gap-4">
              {filteredM.map(m => (
                <div key={m.id} className="bg-white/80 backdrop-blur-sm rounded-xl shadow-sm p-5">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-semibold text-lg">{m.name}</p>
                      <p className="text-sm text-muted-foreground">{m.district}</p>
                      <p className="text-xs mt-1">{m.specialty.join(' · ')}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-muted-foreground">Rating</p>
                      <p className="font-bold text-amber-600">⭐ {m.rating}</p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between mt-4">
                    <span className="font-semibold">₹{m.rate_per_visit}/visit</span>
                    <button onClick={()=>bookMechanic(m.id)} className="px-4 py-1.5 rounded-lg bg-amber-600 text-white text-sm font-medium hover:bg-amber-700">
                      Book Visit
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
