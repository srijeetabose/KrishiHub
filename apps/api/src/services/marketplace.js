/**
 * Parts & Mechanic Marketplace Service
 *
 * Farmers / operators can:
 *   - Browse spare parts (oil, filters, tyres, belts…)
 *   - Place orders for delivery to their village
 *   - Book a mechanic visit for field repairs
 */
'use strict';

let seq = 0;
const nextId = (p = 'mk') => `${p}-${Date.now()}-${++seq}`;

// ─── Mock catalogue (production: Supabase `spare_parts` table) ───────────────
const PARTS = [
  { id: 'P001', name: 'Engine Oil 15W-40 (5L)',  category: 'oil',      price: 650,  unit: 'can'    },
  { id: 'P002', name: 'Air Filter — Universal',   category: 'filter',   price: 320,  unit: 'piece'  },
  { id: 'P003', name: 'Fuel Filter',              category: 'filter',   price: 180,  unit: 'piece'  },
  { id: 'P004', name: 'V-Belt Set',               category: 'belt',     price: 480,  unit: 'set'    },
  { id: 'P005', name: 'Clutch Plate — Tractor',   category: 'clutch',   price: 1800, unit: 'piece'  },
  { id: 'P006', name: 'Rear Tyre 18.4-30',        category: 'tyre',     price: 8500, unit: 'piece'  },
  { id: 'P007', name: 'Hydraulic Oil (10L)',       category: 'oil',      price: 1100, unit: 'can'    },
  { id: 'P008', name: 'Battery 12V 88Ah',         category: 'battery',  price: 3200, unit: 'piece'  },
  { id: 'P009', name: 'Happy Seeder Disc (set)',   category: 'seeder',   price: 2600, unit: 'set'    },
  { id: 'P010', name: 'Straw Baler Net (500m)',    category: 'baler',    price: 1900, unit: 'roll'   },
];

// In-memory order ledger
const orders   = [];
const bookings = [];   // mechanic bookings

// ─── Parts ───────────────────────────────────────────────────────────────────

function listParts({ category, search } = {}) {
  let p = [...PARTS];
  if (category) p = p.filter(x => x.category === category);
  if (search) {
    const s = search.toLowerCase();
    p = p.filter(x => x.name.toLowerCase().includes(s) || x.category.includes(s));
  }
  return p;
}

function getPart(id) { return PARTS.find(p => p.id === id) || null; }

function placeOrder({ farmer_id, items, delivery_address, delivery_date }) {
  if (!farmer_id) throw new Error('farmer_id required');
  if (!items || !items.length) throw new Error('items required');

  const resolvedItems = items.map(item => {
    const part = getPart(item.part_id);
    if (!part) throw new Error(`Part ${item.part_id} not found`);
    return { ...item, name: part.name, unit_price: part.price, subtotal: part.price * (item.qty || 1) };
  });

  const total = resolvedItems.reduce((s, i) => s + i.subtotal, 0);
  const order = {
    id: nextId('ord'),
    farmer_id,
    items: resolvedItems,
    total,
    delivery_address: delivery_address || 'Not specified',
    delivery_date:    delivery_date    || null,
    status:           'pending',
    created_at:       new Date().toISOString(),
  };
  orders.push(order);
  return order;
}

function getOrder(id)              { return orders.find(o => o.id === id) || null; }
function listOrders(farmer_id)     { return orders.filter(o => !farmer_id || o.farmer_id === farmer_id); }
function updateOrderStatus(id, st) {
  const o = orders.find(x => x.id === id);
  if (!o) throw new Error('Order not found');
  o.status = st;
  o.updated_at = new Date().toISOString();
  return o;
}

// ─── Mechanic Bookings ───────────────────────────────────────────────────────

const MECHANICS = [
  { id: 'M001', name: 'Ranjit Singh',    specialty: ['tractor','harvester'], district: 'Ludhiana',  rating: 4.8, rate_per_visit: 500 },
  { id: 'M002', name: 'Sukhwinder Kaur', specialty: ['seeder','baler'],     district: 'Amritsar',   rating: 4.6, rate_per_visit: 450 },
  { id: 'M003', name: 'Mukesh Sharma',   specialty: ['all'],                district: 'Karnal',     rating: 4.7, rate_per_visit: 480 },
  { id: 'M004', name: 'Harpreet Gill',   specialty: ['tractor','mulcher'],  district: 'Patiala',    rating: 4.5, rate_per_visit: 460 },
  { id: 'M005', name: 'Debabrata Sen',   specialty: ['all'],                district: 'North 24 Parganas', rating: 4.9, rate_per_visit: 400 },
];

function listMechanics({ district, specialty } = {}) {
  let m = [...MECHANICS];
  if (district) m = m.filter(x => x.district.toLowerCase().includes(district.toLowerCase()));
  if (specialty) m = m.filter(x => x.specialty.includes('all') || x.specialty.includes(specialty.toLowerCase()));
  return m;
}

function bookMechanic({ farmer_id, mechanic_id, machine_type, visit_date, description, location }) {
  if (!farmer_id || !mechanic_id || !visit_date) throw new Error('farmer_id, mechanic_id, visit_date required');
  const mechanic = MECHANICS.find(m => m.id === mechanic_id);
  if (!mechanic) throw new Error(`Mechanic ${mechanic_id} not found`);
  const bk = {
    id:           nextId('mb'),
    farmer_id,
    mechanic_id,
    mechanic_name: mechanic.name,
    machine_type,
    visit_date,
    description:  description || '',
    location:     location    || 'Not specified',
    rate:         mechanic.rate_per_visit,
    status:       'confirmed',
    created_at:   new Date().toISOString(),
  };
  bookings.push(bk);
  return bk;
}

function listMechanicBookings(farmer_id) {
  return bookings.filter(b => !farmer_id || b.farmer_id === farmer_id);
}

// ─── P2P Implement Sharing ("Uber for Farm Implements") ────────────────────────

const P2P_IMPLEMENTS = [
  {
    id: 'P2P-001',
    owner_name: 'Subrata Mondal',
    owner_phone: '+91 98301 23456',
    owner_farmer_id: 'subrata-rajarhat',
    name: 'Swaraj 744 FE + Rotavator',
    type: 'rotavator',
    model: 'Swaraj 744 FE (48 HP)',
    district: 'North 24 Parganas',
    village: 'Rajarhat Main Road',
    state: 'West Bengal',
    hourly_rate: 320,
    acre_rate: 350,
    available_from: 'Immediate',
    verified_owner: true,
    rating: 4.9,
    reviews_count: 14,
    description: 'Well-maintained tractor with 42-blade rotavator. Ideal for paddy stubble tilling.',
    image: '/assets/untitled folder/StockCake-Tractor_on_field_1765214401.jpg',
  },
  {
    id: 'P2P-002',
    owner_name: 'Anupam Ghosh',
    owner_phone: '+91 98312 98765',
    owner_farmer_id: 'anupam-barasat',
    name: 'Shaktiman Paddy Straw Baler',
    type: 'baler',
    model: 'Shaktiman Round Baler 45',
    district: 'North 24 Parganas',
    village: 'Barasat Nabapally',
    state: 'West Bengal',
    hourly_rate: 450,
    acre_rate: 380,
    available_from: 'Available Today',
    verified_owner: true,
    rating: 4.8,
    reviews_count: 9,
    description: 'Compact round baler, rolls 25kg straw bales. Perfect for cattle feed and mushroom farming.',
    image: '/assets/untitled folder/StockCake-Tractor_on_field_1765214418.jpg',
  },
  {
    id: 'P2P-003',
    owner_name: 'Bikash Das',
    owner_phone: '+91 97321 54321',
    owner_farmer_id: 'bikash-basirhat',
    name: 'Priya Multi-Crop Thresher',
    type: 'thresher',
    model: 'Priya T-200 Heavy Duty',
    district: 'North 24 Parganas',
    village: 'Basirhat College Para',
    state: 'West Bengal',
    hourly_rate: 280,
    acre_rate: 260,
    available_from: 'Immediate',
    verified_owner: true,
    rating: 4.7,
    reviews_count: 11,
    description: 'Separates grain and straw cleanly with 99% grain purity. Operator included.',
    image: '/assets/untitled folder/StockCake-Tractor_on_field_1765214418.jpg',
  },
  {
    id: 'P2P-004',
    owner_name: 'Debashis Roy',
    owner_phone: '+91 94330 11223',
    owner_farmer_id: 'debashis-hooghly',
    name: 'Fieldking Super Seeder',
    type: 'super_seeder',
    model: 'Fieldking SS-900',
    district: 'Hooghly',
    village: 'Singur',
    state: 'West Bengal',
    hourly_rate: 550,
    acre_rate: 620,
    available_from: 'Available Tomorrow',
    verified_owner: true,
    rating: 5.0,
    reviews_count: 22,
    description: 'Direct sowing of wheat immediately after paddy harvest without burning. 50% CRM compliant.',
    image: '/assets/untitled folder/StockCake-Tractor_on_field_1765214401.jpg',
  }
];

const p2pBookings = [];

function listP2PImplements({ district, state, type } = {}) {
  let list = [...P2P_IMPLEMENTS];
  if (district) {
    const d = district.toLowerCase();
    list = list.filter(i => i.district.toLowerCase().includes(d));
  }
  if (state) {
    const s = state.toLowerCase();
    list = list.filter(i => i.state.toLowerCase().includes(s));
  }
  if (type) {
    list = list.filter(i => i.type.toLowerCase().includes(type.toLowerCase()));
  }
  return list;
}

function addP2PImplement(data) {
  if (!data.name || !data.type) throw new Error('name and type required');
  const implement = {
    id: nextId('p2p'),
    owner_name: data.owner_name || 'Verified Farmer',
    owner_phone: data.owner_phone || '+91 91236 91332',
    owner_farmer_id: data.owner_farmer_id || 'peer-farmer',
    name: data.name,
    type: data.type,
    model: data.model || 'Standard Farm Implement',
    district: data.district || 'North 24 Parganas',
    village: data.village || 'Baguiati',
    state: data.state || 'West Bengal',
    hourly_rate: Number(data.hourly_rate) || 300,
    acre_rate: Number(data.acre_rate) || 350,
    available_from: data.available_from || 'Immediate',
    verified_owner: true,
    rating: 5.0,
    reviews_count: 1,
    description: data.description || 'Community farm equipment available for rent.',
    image: data.image || '/assets/untitled folder/StockCake-Tractor_on_field_1765214401.jpg',
    created_at: new Date().toISOString()
  };
  P2P_IMPLEMENTS.unshift(implement);
  return implement;
}

function bookP2PImplement({ farmer_id, farmer_name, farmer_phone, implement_id, date, acres, hours }) {
  if (!farmer_id || !implement_id) throw new Error('farmer_id and implement_id required');
  const imp = P2P_IMPLEMENTS.find(i => i.id === implement_id);
  if (!imp) throw new Error(`Implement ${implement_id} not found`);

  const totalCost = acres ? Number(acres) * imp.acre_rate : (Number(hours) || 2) * imp.hourly_rate;
  const booking = {
    id: nextId('p2pbk'),
    farmer_id,
    farmer_name: farmer_name || 'Farmer Sayan',
    farmer_phone: farmer_phone || '+91 91236 91332',
    implement_id,
    implement_name: imp.name,
    implement_type: imp.type,
    owner_name: imp.owner_name,
    owner_phone: imp.owner_phone,
    date: date || new Date().toISOString().split('T')[0],
    acres: acres ? Number(acres) : null,
    hours: hours ? Number(hours) : null,
    total_cost: totalCost,
    status: 'confirmed',
    otp: Math.floor(1000 + Math.random() * 9000).toString(),
    created_at: new Date().toISOString()
  };
  p2pBookings.unshift(booking);
  return booking;
}

function listP2PBookings(farmer_id) {
  return p2pBookings.filter(b => !farmer_id || b.farmer_id === farmer_id || b.owner_farmer_id === farmer_id);
}

module.exports = {
  listParts, getPart, placeOrder, getOrder, listOrders, updateOrderStatus,
  listMechanics, bookMechanic, listMechanicBookings,
  listP2PImplements, addP2PImplement, bookP2PImplement, listP2PBookings,
  PARTS, P2P_IMPLEMENTS
};
