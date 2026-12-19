/**
 * Seed West Bengal / Kolkata-region machines with pricing and simulated telemetry
 * Run: node apps/api/scripts/seed-wb-machines.js
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../../../.env') });
const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY;
const supabase = createClient(SUPABASE_URL, KEY);

// WB districts with realistic GPS coords
const WB_MACHINES = [
  // Kolkata urban fringe / South 24 Parganas (closest to Baguiati, Rajarhat)
  { device_id: 'HS-KOL-001', name: 'Happy Seeder – Rajarhat', type: 'happy_seeder', model: 'Landforce HS-9T',
    district: 'North 24 Parganas', state: 'West Bengal', status: 'available',
    last_location: JSON.stringify({ lat: 22.6214, lng: 88.4785 }), // ~8km from Baguiati
    telemetry: { temp: 42, fuelLevel: 78, engineHours: 1240, speed: 0, state: 'idle', kmWorked: 4820 } },

  { device_id: 'RT-KOL-001', name: 'Rotavator – Barasat', type: 'rotavator', model: 'Mahindra RT42',
    district: 'North 24 Parganas', state: 'West Bengal', status: 'available',
    last_location: JSON.stringify({ lat: 22.7225, lng: 88.4784 }), // ~15km
    telemetry: { temp: 38, fuelLevel: 55, engineHours: 890, speed: 0, state: 'idle', kmWorked: 3100 } },

  { device_id: 'TP-KOL-001', name: 'Thresher – Basirhat', type: 'thresher', model: 'Priya Agro T-200',
    district: 'North 24 Parganas', state: 'West Bengal', status: 'available',
    last_location: JSON.stringify({ lat: 22.6572, lng: 88.8679 }), // ~40km east
    telemetry: { temp: 35, fuelLevel: 90, engineHours: 540, speed: 0, state: 'idle', kmWorked: 1980 } },

  { device_id: 'CB-WB-001', name: 'Combine Harvester – Hooghly', type: 'combine_harvester', model: 'John Deere W70',
    district: 'Hooghly', state: 'West Bengal', status: 'available',
    last_location: JSON.stringify({ lat: 22.9000, lng: 88.3800 }), // ~35km NW
    telemetry: { temp: 55, fuelLevel: 40, engineHours: 2300, speed: 0, state: 'idle', kmWorked: 9200 } },

  { device_id: 'SS-WB-001', name: 'Super Seeder – Burdwan', type: 'super_seeder', model: 'Dasmesh SS-9F',
    district: 'Purba Bardhaman', state: 'West Bengal', status: 'available',
    last_location: JSON.stringify({ lat: 23.2600, lng: 87.8500 }), // ~90km NW
    telemetry: { temp: 44, fuelLevel: 65, engineHours: 1680, speed: 0, state: 'idle', kmWorked: 6400 } },

  { device_id: 'BL-WB-001', name: 'Baler – Nadia', type: 'baler', model: 'John Deere B25',
    district: 'Nadia', state: 'West Bengal', status: 'available',
    last_location: JSON.stringify({ lat: 23.4700, lng: 88.5600 }), // ~110km N
    telemetry: { temp: 39, fuelLevel: 82, engineHours: 740, speed: 0, state: 'idle', kmWorked: 2600 } },

  { device_id: 'MC-WB-001', name: 'Mulcher – Murshidabad', type: 'mulcher', model: 'Fieldking FM250',
    district: 'Murshidabad', state: 'West Bengal', status: 'available',
    last_location: JSON.stringify({ lat: 24.1800, lng: 88.2700 }), // ~185km N
    telemetry: { temp: 41, fuelLevel: 71, engineHours: 1020, speed: 0, state: 'idle', kmWorked: 3900 } },

  { device_id: 'TR-KOL-001', name: 'Tractor – South 24 Parganas', type: 'tractor', model: 'Mahindra 575 DI',
    district: 'South 24 Parganas', state: 'West Bengal', status: 'available',
    last_location: JSON.stringify({ lat: 22.4100, lng: 88.3700 }), // ~27km S
    telemetry: { temp: 46, fuelLevel: 30, engineHours: 3200, speed: 0, state: 'idle', kmWorked: 12400 } },

  { device_id: 'HS-WB-002', name: 'Happy Seeder – Bankura', type: 'happy_seeder', model: 'Fieldking HS9',
    district: 'Bankura', state: 'West Bengal', status: 'available',
    last_location: JSON.stringify({ lat: 23.2300, lng: 87.0700 }), // ~130km W
    telemetry: { temp: 43, fuelLevel: 60, engineHours: 1480, speed: 0, state: 'idle', kmWorked: 5500 } },

  { device_id: 'ZT-WB-001', name: 'Zero-Till Drill – Medinipur', type: 'zero_till_drill', model: 'Happy ZT-9',
    district: 'Paschim Medinipur', state: 'West Bengal', status: 'available',
    last_location: JSON.stringify({ lat: 22.4255, lng: 87.3194 }), // ~115km SW
    telemetry: { temp: 37, fuelLevel: 88, engineHours: 420, speed: 0, state: 'idle', kmWorked: 1500 } },
];

// Pricing per machine (index-matched)
// WB CRM actual rates (2024-25 WB Agriculture Dept / RKVY scheme):
// Happy Seeder: ₹500-600/ac subsidised, ₹700-800 market
// Rotavator:    ₹300-400/ac
// Thresher:     ₹250-350/ac
// Combine:      ₹1200-1500/ac (self-propelled, includes operator + fuel)
// Super Seeder: ₹600-700/ac subsidised
// Baler:        ₹300-400/ac
// Mulcher:      ₹350-450/ac
// Tractor hire: ₹150-200/hr
const PRICING = [
  { rate_per_acre: 580,  rate_per_hour: null, operator_included: true,  fuel_included: false, is_subsidised: true,  subsidy_note: 'WB Govt. CRM scheme 50% subsidy', pricing_note: 'Market rate ₹760/ac' },
  { rate_per_acre: 350,  rate_per_hour: 160,  operator_included: false, fuel_included: false, is_subsidised: false, subsidy_note: null,                             pricing_note: 'Hourly or per-acre' },
  { rate_per_acre: 280,  rate_per_hour: 130,  operator_included: true,  fuel_included: false, is_subsidised: false, subsidy_note: null,                             pricing_note: null },
  { rate_per_acre: 1250, rate_per_hour: 480,  operator_included: true,  fuel_included: true,  is_subsidised: false, subsidy_note: null,                             pricing_note: 'Operator + fuel included' },
  { rate_per_acre: 620,  rate_per_hour: null, operator_included: true,  fuel_included: false, is_subsidised: true,  subsidy_note: 'RKVY DSR incentive WB',          pricing_note: null },
  { rate_per_acre: 320,  rate_per_hour: null, operator_included: true,  fuel_included: false, is_subsidised: false, subsidy_note: null,                             pricing_note: null },
  { rate_per_acre: 390,  rate_per_hour: 170,  operator_included: false, fuel_included: false, is_subsidised: false, subsidy_note: null,                             pricing_note: null },
  { rate_per_acre: null, rate_per_hour: 175,  operator_included: false, fuel_included: false, is_subsidised: false, subsidy_note: null,                             pricing_note: 'Per hour only — driver extra' },
  { rate_per_acre: 540,  rate_per_hour: null, operator_included: true,  fuel_included: false, is_subsidised: false, subsidy_note: null,                             pricing_note: null },
  { rate_per_acre: 500,  rate_per_hour: null, operator_included: true,  fuel_included: false, is_subsidised: true,  subsidy_note: 'Zero-till promotion WB Agri Dept', pricing_note: null },
];

async function seed() {
  console.log('🌾 Seeding West Bengal machines…\n');

  const machineRows = WB_MACHINES.map(({ telemetry, ...m }) => m);

  const { data: inserted, error: mErr } = await supabase
    .from('machines')
    .upsert(machineRows, { onConflict: 'device_id', ignoreDuplicates: false })
    .select('id, device_id, name');

  if (mErr) { console.error('Machines error:', mErr.message); process.exit(1); }
  console.log(`✅ ${inserted?.length} WB machines upserted`);
  inserted?.forEach(m => console.log(`   ${m.name} (${m.device_id})`));

  // Insert pricing
  const { data: allM } = await supabase
    .from('machines')
    .select('id, device_id')
    .in('device_id', WB_MACHINES.map(m => m.device_id));

  if (allM?.length) {
    const pricingRows = allM.map((m, i) => ({ machine_id: m.id, ...PRICING[i % PRICING.length] }));
    const { error: prErr } = await supabase
      .from('machine_pricing')
      .upsert(pricingRows, { onConflict: 'machine_id', ignoreDuplicates: false });
    if (prErr) console.warn('Pricing RLS blocked (need service role key):', prErr.message);
    else console.log(`✅ ${pricingRows.length} pricing rows upserted`);
  }

  console.log('\n✅ Done. Restart the API server to reflect new machines.');
}

seed().catch(e => { console.error(e); process.exit(1); });
