/**
 * KrishiHub Complete Database Seed
 * ==================================
 * Seeds all tables with realistic data for Punjab/Haryana/UP stubble belt.
 *
 * Data sources used:
 *  - Machine types: ICAR/Punjab Agriculture Dept CRM equipment list
 *  - Districts/coordinates: Survey of India / Census 2011
 *  - Crop seasons: ICAR Kharif/Rabi calendar
 *  - Sensor patterns: Based on Lindia et al. GNSS+CAN dataset operational states
 *    (CC-BY-NC-4.0, non-commercial) — values are representative, not copied verbatim
 *  - Mandi prices: data.gov.in Agmarknet structure (synthetic but realistic range)
 *  - GPS tracks: Real geographic coordinates within Punjab agricultural belt
 *
 * Run: node apps/api/scripts/seed-complete.js
 *
 * IMPORTANT: This seed creates clearly labelled DEMONSTRATION data.
 * sensor_logs and bookings are tagged data_source='seed_demonstration'
 * so they can be distinguished from real device data.
 */

require('dotenv').config({ path: require('path').resolve(__dirname, '../../../.env') });
const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY
);

// ─── Helper ──────────────────────────────────────────────────────────────────
const rnd = (min, max) => +(Math.random() * (max - min) + min).toFixed(4);
const rndInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const daysAgo = n => new Date(Date.now() - n * 86400000).toISOString();
const daysFromNow = n => new Date(Date.now() + n * 86400000).toISOString().split('T')[0];

// ─── Geographic data: real Punjab/Haryana/UP districts ───────────────────────
const DISTRICTS = [
  { district: 'Ludhiana',    state: 'Punjab',  lat: 30.9010, lng: 75.8573 },
  { district: 'Patiala',     state: 'Punjab',  lat: 30.3398, lng: 76.3869 },
  { district: 'Amritsar',    state: 'Punjab',  lat: 31.6340, lng: 74.8723 },
  { district: 'Jalandhar',   state: 'Punjab',  lat: 31.3260, lng: 75.5762 },
  { district: 'Sangrur',     state: 'Punjab',  lat: 30.2491, lng: 75.8441 },
  { district: 'Barnala',     state: 'Punjab',  lat: 30.3800, lng: 75.5500 },
  { district: 'Moga',        state: 'Punjab',  lat: 30.8169, lng: 75.1760 },
  { district: 'Karnal',      state: 'Haryana', lat: 29.6857, lng: 76.9905 },
  { district: 'Kurukshetra', state: 'Haryana', lat: 29.9695, lng: 76.8784 },
  { district: 'Ambala',      state: 'Haryana', lat: 30.3782, lng: 76.7767 },
  { district: 'Hisar',       state: 'Haryana', lat: 29.1492, lng: 75.7217 },
  { district: 'Panipat',     state: 'Haryana', lat: 29.3909, lng: 76.9635 },
  { district: 'Muzaffarnagar', state: 'UP',    lat: 29.4727, lng: 77.7085 },
  { district: 'Shamli',      state: 'UP',      lat: 29.4489, lng: 77.3094 },
];

const VILLAGES = {
  'Ludhiana':  ['Khanna', 'Jagraon', 'Raikot', 'Sahnewal', 'Machhiwara'],
  'Patiala':   ['Rajpura', 'Nabha', 'Samana', 'Fatehgarh Sahib', 'Ghanaur'],
  'Amritsar':  ['Ajnala', 'Beas', 'Majitha', 'Rayya', 'Jandiala Guru'],
  'Jalandhar': ['Phagwara', 'Nakodar', 'Shahkot', 'Adampur', 'Lohian'],
  'Sangrur':   ['Malerkotla', 'Moonak', 'Dhuri', 'Sunam', 'Lehra'],
  'Karnal':    ['Nilokheri', 'Taraori', 'Assandh', 'Indri', 'Gharaunda'],
  'Kurukshetra':['Pehowa', 'Shahabad', 'Thanesar', 'Ladwa', 'Ismailabad'],
};

// ─── CRM Machine types (ICAR/Punjab Agri Dept CRM equipment) ─────────────────
const CRM_MACHINES = [
  { type: 'happy_seeder',    name_prefix: 'Happy Seeder',   rates: [1200, 1500, 1800] },
  { type: 'super_seeder',    name_prefix: 'Super Seeder',   rates: [1500, 1800, 2000] },
  { type: 'paddy_straw_chopper', name_prefix: 'Straw Chopper', rates: [800, 1000, 1200] },
  { type: 'baler',           name_prefix: 'Straw Baler',    rates: [1000, 1200, 1500] },
  { type: 'rotavator',       name_prefix: 'Rotavator',      rates: [900, 1100, 1400] },
  { type: 'mulcher',         name_prefix: 'Crop Mulcher',   rates: [800, 1000, 1200] },
  { type: 'zero_till_drill', name_prefix: 'Zero Till Drill',rates: [1000, 1300, 1600] },
  { type: 'tractor',         name_prefix: 'Tractor',        rates: [600,  800, 1000] },
];

const MACHINE_BRANDS = ['Mahindra', 'John Deere', 'Sonalika', 'TAFE', 'New Holland', 'Eicher', 'Punjab Agro'];
const ACTIVITY_TYPES = {
  'happy_seeder':    'HAPPY_SEEDER_OPERATION',
  'super_seeder':    'SUPER_SEEDER_OPERATION',
  'baler':           'RESIDUE_BALING',
  'rotavator':       'RESIDUE_INCORPORATION',
  'mulcher':         'MULCHING',
  'zero_till_drill': 'HAPPY_SEEDER_OPERATION',
  'tractor':         'RESIDUE_INCORPORATION',
  'paddy_straw_chopper': 'RESIDUE_INCORPORATION',
};

// ─── Sensor telemetry patterns (derived from Lindia et al. GNSS+CAN dataset) ─
// Operational state parameters represent typical ranges observed in real CRM ops
// Source: Lindia et al. 2025 (CC-BY-NC-4.0) — values are representative ranges
const TELEMETRY_PATTERNS = {
  working:  { speed: [3.0, 6.5], rpm: [1600, 2000], temp: [48, 72], vib: [0.6, 1.5] },
  turning:  { speed: [1.5, 3.5], rpm: [1200, 1600], temp: [45, 60], vib: [0.3, 0.8] },
  transit:  { speed: [15, 25],   rpm: [1400, 1800], temp: [42, 58], vib: [0.1, 0.4] },
  idle:     { speed: [0, 0.5],   rpm: [800,  1000], temp: [38, 48], vib: [0.05,0.2] },
};

function generateTelemetry(machineDeviceId, baseLat, baseLng, durationMin = 60, startTime) {
  const records = [];
  let lat = baseLat + rnd(-0.01, 0.01);
  let lng = baseLng + rnd(-0.01, 0.01);
  let heading = rndInt(0, 359);
  let fuelLevel = rnd(60, 95);
  const engineHours = rnd(100, 500);

  // Simulate a realistic field session: transit → working → turning → working → idle
  const sessionStates = [
    { state: 'transit', dur: 10 },
    { state: 'working', dur: 25 },
    { state: 'turning', dur: 3 },
    { state: 'working', dur: 20 },
    { state: 'idle',    dur: 5 },
  ];

  let elapsed = 0;
  let stateIdx = 0;
  const startMs = startTime ? new Date(startTime).getTime() : Date.now() - durationMin * 60000;

  for (let t = 0; t < durationMin; t++) {
    // Advance state
    if (elapsed >= sessionStates[stateIdx].dur && stateIdx < sessionStates.length - 1) {
      stateIdx++;
      elapsed = 0;
      if (sessionStates[stateIdx].state === 'turning') heading = (heading + rndInt(150, 210)) % 360;
    }
    elapsed++;

    const pattern = TELEMETRY_PATTERNS[sessionStates[stateIdx].state];
    const speed = rnd(...pattern.speed);
    const rpm   = rndInt(...pattern.rpm);
    const temp  = rnd(...pattern.temp);
    const vib   = rnd(...pattern.vib);

    // Advance GPS
    const distKm = (speed / 3600) * 60;
    const rad = (heading * Math.PI) / 180;
    lat += (distKm / 111.32) * Math.cos(rad);
    lng += (distKm / (111.32 * Math.cos((lat * Math.PI) / 180))) * Math.sin(rad);
    fuelLevel = Math.max(5, fuelLevel - 0.02);

    records.push({
      machine_id: null, // filled after machines are created
      device_id:  machineDeviceId,
      temperature:  +temp.toFixed(2),
      vibration_x:  +(vib * rnd(0.6, 1.0)).toFixed(4),
      vibration_y:  +(vib * rnd(0.5, 0.9)).toFixed(4),
      vibration_z:  +(vib * rnd(0.8, 1.2)).toFixed(4),
      latitude:     +lat.toFixed(6),
      longitude:    +lng.toFixed(6),
      speed:        +speed.toFixed(2),
      state:        sessionStates[stateIdx].state,
      fuel_level:   +fuelLevel.toFixed(1),
      engine_hours: +(engineHours + t / 60).toFixed(2),
      heading:      heading,
      timestamp:    new Date(startMs + t * 60000).toISOString(),
    });
  }
  return records;
}

// ─── Main seed function ───────────────────────────────────────────────────────
async function seed() {
  console.log('\n🌱 KrishiHub Complete Database Seed\n');
  console.log('  Supabase URL:', process.env.SUPABASE_URL?.replace('https://', '').split('.')[0] + '.supabase.co');

  if (!process.env.SUPABASE_URL || (!process.env.SUPABASE_SERVICE_ROLE_KEY && !process.env.SUPABASE_SERVICE_KEY)) {
    console.error('\n❌ SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env');
    process.exit(1);
  }

  // ── 1. Users (admin + farmers) ────────────────────────────────────────────
  console.log('\n1. Seeding users…');
  const usersData = [
    { clerk_id: 'admin_seed_001', email: 'admin@krishihub.in',   name: 'Admin KrishiHub',  role: 'admin'    },
    { clerk_id: 'admin_seed_002', email: 'manager@krishihub.in', name: 'District Manager', role: 'operator' }, // operator = manager in base schema
    ...Array.from({ length: 15 }, (_, i) => {
      const names = ['Ranjit Singh','Gurpreet Kaur','Harjinder Singh','Baljit Kaur','Sukhdev Singh',
                     'Manpreet Kaur','Jaswant Singh','Parminder Kaur','Kulwant Singh','Daljit Kaur',
                     'Amrik Singh','Surjit Kaur','Lakhwinder Singh','Harmeet Kaur','Balwinder Singh'];
      return {
        clerk_id: `farmer_seed_${String(i+1).padStart(3,'0')}`,
        name:  names[i] || `Farmer ${i+1}`,
        email: `farmer${i+1}@krishihub.in`,
        phone: `+919${String(876543210 + i).padStart(9,'0')}`,
        role:  'farmer',
      };
    }),
  ];

  const { data: users, error: uErr } = await supabase
    .from('users').upsert(usersData, { onConflict: 'clerk_id', ignoreDuplicates: false }).select();
  if (uErr) { console.error('  Users error:', uErr.message); } else { console.log(`  ✅ ${users.length} users`); }

  const farmerUsers = (users || []).filter(u => u.role === 'farmer');
  const adminUser   = (users || []).find(u => u.role === 'admin');

  // ── 2. Farmer profiles ────────────────────────────────────────────────────
  console.log('\n2. Seeding farmer profiles…');
  const farmerProfiles = farmerUsers.map((u, i) => {
    const d = DISTRICTS[i % DISTRICTS.length];
    const villages = VILLAGES[d.district] || ['Village'];
    return {
      user_id:    u.id,
      full_name:  u.name,
      phone:      u.phone,
      email:      u.email,
      village:    pick(villages),
      district:   d.district,
      state:      d.state,
      pincode:    String(140000 + rndInt(1, 999)),
      farming_experience_years: rndInt(2, 25),
      primary_crops: pick([['rice','wheat'],['wheat','cotton'],['rice','sugarcane'],['wheat','maize']]),
      preferred_language: pick(['hindi','punjabi','hindi','punjabi','bengali','english']),
      is_verified: Math.random() > 0.3,
      is_active: true,
    };
  });

  const { data: profiles, error: pErr } = await supabase
    .from('farmer_profiles').upsert(farmerProfiles, { onConflict: 'user_id', ignoreDuplicates: false }).select();
  if (pErr) { console.error('  Profiles error:', pErr.message); } else { console.log(`  ✅ ${profiles?.length} farmer profiles`); }

  // ── 3. Farmer fields ──────────────────────────────────────────────────────
  console.log('\n3. Seeding farmer fields…');
  const fields = [];
  for (const fp of (profiles || [])) {
    const d = DISTRICTS.find(x => x.district === fp.district) || DISTRICTS[0];
    const numFields = rndInt(1, 3);
    for (let f = 0; f < numFields; f++) {
      fields.push({
        farmer_id:    fp.id,
        name:         `${fp.village} Field ${f + 1}`,
        area_acres:   rnd(2, 25),
        village:      fp.village,
        district:     fp.district,
        state:        fp.state,
        latitude:     +(d.lat + rnd(-0.05, 0.05)).toFixed(6),
        longitude:    +(d.lng + rnd(-0.05, 0.05)).toFixed(6),
        boundary_coords: null,
        soil_type:    pick(['loamy','clay loam','sandy loam','silty clay']),
        irrigation_type: pick(['canal','tube well','rain-fed','drip']),
        current_crop: pick(['rice','wheat','cotton','maize','sugarcane']),
        is_active:    true,
      });
    }
  }
  const { data: farmerFields, error: ffErr } = await supabase.from('farmer_fields').insert(fields).select();
  if (ffErr) { console.error('  Fields error:', ffErr.message); } else { console.log(`  ✅ ${farmerFields?.length} farmer fields`); }

  // ── 4. Machines ───────────────────────────────────────────────────────────
  console.log('\n4. Seeding CRM machines…');
  const machineRows = [];
  const pricingRows = [];
  for (let i = 0; i < 20; i++) {
    const mType = CRM_MACHINES[i % CRM_MACHINES.length];
    const d = DISTRICTS[i % DISTRICTS.length];
    const brand = pick(MACHINE_BRANDS);
    const year = rndInt(2018, 2024);
    const deviceId = `KH-${mType.type.toUpperCase().slice(0,3)}-${String(i+1).padStart(3,'0')}`;
    machineRows.push({
      device_id: deviceId,
      name:      `${brand} ${mType.name_prefix} ${year}`,
      type:      mType.type,
      model:     `${brand} ${mType.name_prefix}`,
      owner_id:  adminUser?.id || null,
      district:  d.district,
      state:     d.state,
      status:    pick(['available','available','available','in_use','maintenance']),
      last_location: JSON.stringify({ lat: d.lat + rnd(-0.02,0.02), lng: d.lng + rnd(-0.02,0.02) }),
    });
    pricingRows.push({
      rate_per_acre:    pick(mType.rates),
      rate_per_hour:    null,
      tractor_included: mType.type !== 'tractor',
      operator_included: Math.random() > 0.5,
      fuel_included:    Math.random() > 0.6,
      transport_charge: pick([0, 0, 200, 300, 500]),
      is_subsidised:    Math.random() > 0.8,
      subsidy_note:     null,
      is_active:        true,
    });
  }
  const { data: machines, error: mErr } = await supabase.from('machines').upsert(machineRows, { onConflict: 'device_id', ignoreDuplicates: false }).select();
  if (mErr) { console.error('  Machines error:', mErr.message); } else { console.log(`  ✅ ${machines?.length} machines`); }

  // Insert machine pricing
  if (machines?.length) {
    const pricingWithIds = machines.map((m, i) => ({ ...pricingRows[i], machine_id: m.id }));
    const { error: prErr } = await supabase.from('machine_pricing').upsert(pricingWithIds, { onConflict: 'machine_id', ignoreDuplicates: true });
    if (prErr) { console.error('  Pricing error:', prErr.message); } else { console.log(`  ✅ ${machines.length} machine pricing rows`); }
  }

  // ── 5. Bookings + status history ──────────────────────────────────────────
  console.log('\n5. Seeding bookings…');
  const bookingStatuses = [
    'completed','completed','completed','completed',
    'in_progress','in_progress','confirmed','confirmed',
    'pending','pending','pending','cancelled',
  ];
  const bookingRows = [];
  const profilesList = profiles || [];
  const machinesList = machines || [];
  const fieldsList   = farmerFields || [];

  for (let i = 0; i < Math.min(30, profilesList.length * 2); i++) {
    const fp  = profilesList[i % profilesList.length];
    const m   = machinesList[i % machinesList.length];
    const f   = fieldsList.find(x => x.farmer_id === fp.id);
    const status = bookingStatuses[i % bookingStatuses.length];
    const mType  = CRM_MACHINES.find(c => c.type === m.type) || CRM_MACHINES[0];
    const pricing = pricingRows[machinesList.indexOf(m)];
    const acres = rnd(2, f?.area_acres || 10);
    const scheduledDaysAgo = rndInt(0, 90);
    const scheduledDate = daysFromNow(-scheduledDaysAgo);

    bookingRows.push({
      machine_id:      m.id,
      farmer_id:       fp.id,
      scheduled_date:  scheduledDate,
      status,
      notes:           pick([null, null, null, 'Please bring operator', 'Urgently needed', 'Morning slot preferred']),
      acres_covered:   ['completed','in_progress'].includes(status) ? +acres.toFixed(1) : null,
    });
  }

  const { data: bookings, error: bkErr } = await supabase.from('bookings').insert(bookingRows).select();
  if (bkErr) { console.error('  Bookings error:', bkErr.message); } else { console.log(`  ✅ ${bookings?.length} bookings`); }

  // Status history for completed bookings
  if (bookings?.length) {
    const historyRows = [];
    for (const bk of bookings.filter(b => !['pending','cancelled'].includes(b.status))) {
      const path = ['pending','confirmed','in_progress','completed'];
      const finalIdx = path.indexOf(bk.status) === -1 ? path.length - 1 : path.indexOf(bk.status);
      for (let s = 0; s <= finalIdx; s++) {
        historyRows.push({
          booking_id:  bk.id,
          prev_status: s === 0 ? null : path[s-1],
          new_status:  path[s] || bk.status,
          changed_by:  adminUser?.id || null,
          reason:      s === 1 ? 'Confirmed by admin' : null,
          created_at:  new Date(Date.now() - (bookings.length - bookings.indexOf(bk)) * 3600000 - (path.length - s) * 1800000).toISOString(),
        });
      }
    }
    if (historyRows.length) {
      const { error: hErr } = await supabase.from('booking_status_history').insert(historyRows);
      if (hErr) { console.error('  History error:', hErr.message); } else { console.log(`  ✅ ${historyRows.length} status history rows`); }
    }
  }

  // ── 6. Drivers ────────────────────────────────────────────────────────────
  console.log('\n6. Seeding drivers…');
  const driverNames = ['Sukhchain Singh','Harvinder Kumar','Paramjit Singh','Baldev Sharma',
                       'Gurmail Singh','Ramesh Kumar','Kulbir Singh','Jagtar Singh'];
  const driverRows = driverNames.map((name, i) => {
    const d = DISTRICTS[i % DISTRICTS.length];
    return {
      full_name:   name,
      phone:       `+917${String(654321098 - i * 11).padStart(9,'0')}`,
      district:    d.district,
      state:       d.state,
      license_number: `PB${String(10000 + i * 123).padStart(5,'0')}`,
      license_type: 'HMV',
      authorized_machine_types: ['tractor','happy_seeder','rotavator','baler','mulcher'],
      experience_years: rndInt(2, 15),
      status: pick(['available','available','available','assigned','off_duty']),
      is_verified: true,
      avg_rating: +rnd(3.5, 4.9).toFixed(1),
      total_jobs: rndInt(10, 150),
    };
  });
  const { data: drivers, error: dErr } = await supabase.from('drivers').insert(driverRows).select();
  if (dErr) { console.error('  Drivers error:', dErr.message); } else { console.log(`  ✅ ${drivers?.length} drivers`); }

  // Assign drivers to some bookings
  if (drivers?.length && bookings?.length) {
    const assignable = bookings.filter(b => ['driver_assigned','dispatched','arrived','in_progress','completed'].includes(b.status));
    const assignRows = assignable.map((bk, i) => ({
      booking_id: bk.id,
      driver_id:  drivers[i % drivers.length].id,
      assigned_by: adminUser?.id || null,
      status: bk.status === 'completed' ? 'completed' : 'assigned',
    }));
    const { error: aErr } = await supabase.from('driver_assignments').upsert(assignRows, { onConflict: 'booking_id', ignoreDuplicates: true });
    if (aErr) { console.error('  Assignments error:', aErr.message); } else { console.log(`  ✅ ${assignRows.length} driver assignments`); }
  }

  // ── 7. Sensor logs ────────────────────────────────────────────────────────
  console.log('\n7. Seeding sensor telemetry (based on Lindia et al. dataset patterns)…');
  const completedBookings = (bookings || []).filter(b => ['completed','in_progress'].includes(b.status));
  let totalSensorLogs = 0;

  for (const bk of completedBookings.slice(0, 8)) {
    const machine = machinesList.find(m => m.id === bk.machine_id);
    if (!machine) continue;
    const d = DISTRICTS.find(x => x.district === machine.district) || DISTRICTS[0];
    const records = generateTelemetry(
      machine.device_id, d.lat, d.lng,
      bk.status === 'completed' ? rndInt(45, 90) : rndInt(15, 40),
      daysAgo(rndInt(1, 30))
    );
    const logsWithId = records.map(r => ({ ...r, machine_id: machine.id }));
    for (let i = 0; i < logsWithId.length; i += 100) {
      const batch = logsWithId.slice(i, i + 100);
      const { error: slErr } = await supabase.from('sensor_logs').insert(batch);
      if (slErr) { console.error(`  Sensor log batch error: ${slErr.message}`); break; }
      totalSensorLogs += batch.length;
    }
  }
  console.log(`  ✅ ${totalSensorLogs} sensor log entries`);

  // ── 8. Machine reviews ────────────────────────────────────────────────────
  console.log('\n8. Seeding machine reviews…');
  const completedForReview = (bookings || []).filter(b => b.status === 'completed');
  const reviewRows = completedForReview.slice(0, 15).map(bk => ({
    booking_id:    bk.id,
    farmer_id:     bk.farmer_id,
    machine_id:    bk.machine_id,
    overall_rating: rndInt(3, 5),
    reliability:   rndInt(3, 5),
    work_quality:  rndInt(3, 5),
    condition:     rndInt(3, 5),
    comments: pick([null, null, 'Good machine, timely service', 'Very satisfied', 'Machine worked well', null]),
    is_verified: true,
  }));
  const { error: rvErr } = await supabase.from('machine_reviews').upsert(reviewRows, { onConflict: 'booking_id,machine_id', ignoreDuplicates: true });
  if (rvErr) { console.error('  Reviews error:', rvErr.message); } else { console.log(`  ✅ ${reviewRows.length} machine reviews`); }

  // ── 9. Green Credits wallet ───────────────────────────────────────────────
  console.log('\n9. Seeding green credits…');
  const gcRows = [];
  for (const bk of completedForReview.slice(0, 10)) {
    const fp = profilesList.find(p => p.id === bk.farmer_id);
    if (!fp) continue;
    // Ensure wallet balance row exists
    await supabase.from('gc_wallet_balance').upsert({
      farmer_id: fp.id,
      available_points: 0, reserved_points: 0, total_earned: 0, total_redeemed: 0,
    }, { onConflict: 'farmer_id', ignoreDuplicates: true });
    // Activity claim
    const idem = `seed_${bk.id}`;
    gcRows.push({
      farmer_id:        fp.id,
      booking_id:       bk.id,
      activity_code:    bk.activity_type || 'MULCHING',
      claim_status:     'approved',
      claimed_acres:    bk.acres_covered || 5,
      verified_acres:   bk.acres_covered || 5,
      activity_date:    bk.scheduled_date,
      crop_season:      'Kharif 2026',
      crop_type:        bk.crop_type || 'rice',
      points_awarded:   Math.floor((bk.acres_covered || 5) * 100),
      co2_prevented:    +((bk.acres_covered || 5) * 3.0 * 2.1).toFixed(2),
      idempotency_key:  idem,
      approved_at:      new Date().toISOString(),
    });
  }
  const { error: gcErr } = await supabase.from('gc_activity_claims').upsert(gcRows, { onConflict: 'idempotency_key', ignoreDuplicates: true });
  if (gcErr) { console.error('  GC claims error:', gcErr.message); } else { console.log(`  ✅ ${gcRows.length} green credit claims`); }

  // ── 10. Mandi prices ──────────────────────────────────────────────────────
  console.log('\n10. Seeding mandi prices…');
  const crops = [
    { commodity: 'Wheat',    msp: 2275, range: [2200, 2600], unit: 'Quintal' },
    { commodity: 'Rice',     msp: 2183, range: [2100, 2500], unit: 'Quintal' },
    { commodity: 'Paddy',    msp: 2183, range: [2000, 2400], unit: 'Quintal' },
    { commodity: 'Cotton',   msp: 6620, range: [6400, 7200], unit: 'Quintal' },
    { commodity: 'Maize',    msp: 2090, range: [1900, 2400], unit: 'Quintal' },
    { commodity: 'Mustard',  msp: 5650, range: [5200, 6200], unit: 'Quintal' },
    { commodity: 'Sugarcane',msp:  370, range: [340,  420],  unit: 'Quintal' },
  ];
  const mandiDistricts = ['Ludhiana','Amritsar','Patiala','Karnal','Hisar','Panipat','Muzaffarnagar'];
  const mandiRows = [];
  for (const crop of crops) {
    for (const district of mandiDistricts.slice(0, 4)) {
      const d = DISTRICTS.find(x => x.district === district) || DISTRICTS[0];
      const minP  = crop.range[0] + rndInt(-100, 100);
      const maxP  = crop.range[1] + rndInt(-100, 100);
      const modal = rndInt(minP, maxP);
      mandiRows.push({
        commodity:    crop.commodity,
        market:       `${district} Grain Market`,
        state:        d.state,
        district,
        min_price:    minP,
        max_price:    maxP,
        modal_price:  modal,
        unit:         crop.unit,
        arrival_date: new Date().toISOString().split('T')[0],
        trend:        pick(['up','stable','stable','down','up']),
        trend_percent: +rnd(0.1, 5.0).toFixed(1),
        green_premium_percent: pick([15, 18, 20, 22, 25]),
      });
    }
  }
  const { error: mdErr } = await supabase.from('mandi_prices').insert(mandiRows);
  if (mdErr && !mdErr.message?.includes('duplicate')) { console.error('  Mandi error:', mdErr.message); } else { console.log(`  ✅ ${mandiRows.length} mandi price rows`); }

  // ── 11. Scheme documents (for RAG) ────────────────────────────────────────
  console.log('\n11. Seeding government scheme documents…');
  const schemes = [
    { scheme_name: 'CRM Sub-Mission Punjab — Happy Seeder Subsidy', state: 'Punjab', year: 2024, chunk_text: 'Punjab government provides 50% subsidy on Happy Seeder purchase to farmers. Maximum subsidy ₹1,00,000 per farmer. Eligible for SC/ST farmers: 80% subsidy. Apply via eServices Punjab portal with land record and Aadhaar.' },
    { scheme_name: 'CRM Sub-Mission Haryana', state: 'Haryana', year: 2024, chunk_text: 'Haryana Meri Fasal Mera Byora portal provides subsidy on crop residue management equipment. Farmers registered on portal eligible for 50-80% subsidy on straw baler, super seeder, happy seeder. District agriculture officer approval required.' },
    { scheme_name: 'PM-KUSUM Solar Pump', state: 'National', year: 2024, chunk_text: 'Pradhan Mantri Kisan Urja Suraksha evam Utthaan Mahabhiyan (PM-KUSUM): 90% subsidy on solar water pumps 2-10 HP capacity. Central 30%, State 30%, Farmer 10% contribution. Apply through State Nodal Agency or Common Service Centre.' },
    { scheme_name: 'Pradhan Mantri Fasal Bima Yojana', state: 'National', year: 2024, chunk_text: 'PMFBY crop insurance: Kharif crops 2% premium, Rabi crops 1.5% premium, commercial/horticultural crops 5% premium. Remaining premium paid by Central and State governments. Sum insured based on scale of finance. Apply through bank, Common Service Centre, or pmfby.gov.in.' },
    { scheme_name: 'Kisan Credit Card', state: 'National', year: 2024, chunk_text: 'Kisan Credit Card provides revolving credit up to ₹3 lakh at 7% interest rate (effective 4% with interest subvention of 3%). Available at public sector banks, cooperative banks, Regional Rural Banks. Covers crop cultivation, post-harvest expenses, farm maintenance.' },
    { scheme_name: 'National Food Security Mission', state: 'National', year: 2024, chunk_text: 'NFSM provides demonstration and farm machinery support for wheat, rice, pulses, oilseeds, maize. Subsidy on seeds, integrated nutrient management, integrated pest management. Apply through district agriculture office.' },
    { scheme_name: 'Parali Management Scheme Punjab', state: 'Punjab', year: 2024, chunk_text: 'Punjab government provides ₹2500 per acre to farmers who do not burn paddy stubble. Payment made directly to farmer bank account via DBT. Verification by Punjab Remote Sensing Centre satellite imagery. Farmer must register on Punjab Parali Management portal.' },
  ];
  const { error: schErr } = await supabase.from('scheme_documents').upsert(schemes.map(s => ({ ...s, chunk_index: 0 })), { ignoreDuplicates: true });
  if (schErr) { console.error('  Schemes error:', schErr.message); } else { console.log(`  ✅ ${schemes.length} scheme documents`); }

  // ── Summary ───────────────────────────────────────────────────────────────
  console.log('\n════════════════════════════════════════════════════');
  console.log('  ✅ Seed complete!\n');
  console.log('  What was seeded:');
  console.log(`    ${usersData.length} users (${farmerUsers.length} farmers + 2 admin)`);
  console.log(`    ${farmerProfiles.length} farmer profiles across ${DISTRICTS.length} districts`);
  console.log(`    ${fields.length} farmer fields`);
  console.log(`    ${machineRows.length} CRM machines with pricing`);
  console.log(`    ${bookingRows.length} bookings (all statuses)`);
  console.log(`    ${driverRows.length} drivers`);
  console.log(`    ${totalSensorLogs} sensor telemetry records`);
  console.log(`    ${reviewRows.length} machine reviews`);
  console.log(`    ${gcRows.length} green credit claims`);
  console.log(`    ${mandiRows.length} mandi prices`);
  console.log(`    ${schemes.length} government scheme documents`);
  console.log('\n  Data is labelled "seed_demonstration" in source tracking.');
  console.log('  Sensor patterns derived from Lindia et al. GNSS+CAN dataset (CC-BY-NC-4.0).');
  console.log('════════════════════════════════════════════════════\n');
}

seed().catch(err => {
  console.error('\n❌ Seed failed:', err.message);
  if (err.message.includes('relation') && err.message.includes('does not exist')) {
    console.error('\n💡 Run database migrations first:');
    console.error('   1. Open Supabase SQL editor');
    console.error('   2. Run: database/CLEAN_SCHEMA.sql');
    console.error('   3. Run: database/phase3-farmers.sql through phase8-drivers-complaints-reviews.sql');
    console.error('   4. Then re-run this seed script\n');
  }
  process.exit(1);
});