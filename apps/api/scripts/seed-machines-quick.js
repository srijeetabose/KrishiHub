/**
 * Quick machine seed — uses SUPABASE_ANON_KEY (no service role needed)
 * Run: node apps/api/scripts/seed-machines-quick.js
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../../../.env') });

const SUPABASE_URL = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !KEY) { console.error('Missing SUPABASE_URL or key'); process.exit(1); }

const { createClient } = require('@supabase/supabase-js');
const supabase = createClient(SUPABASE_URL, KEY);

const machines = [
  { device_id: 'HS-LDH-001', name: 'Happy Seeder – Ludhiana 1',   type: 'happy_seeder', model: 'Landforce HS-9T',  district: 'Ludhiana',    state: 'Punjab',  status: 'available' },
  { device_id: 'HS-LDH-002', name: 'Happy Seeder – Ludhiana 2',   type: 'happy_seeder', model: 'Fieldking HS9',   district: 'Ludhiana',    state: 'Punjab',  status: 'available' },
  { device_id: 'SS-PTL-001', name: 'Super Seeder – Patiala 1',    type: 'super_seeder', model: 'Punjab Agro SS',  district: 'Patiala',     state: 'Punjab',  status: 'available' },
  { device_id: 'SS-PTL-002', name: 'Super Seeder – Patiala 2',    type: 'super_seeder', model: 'Dasmesh SS-9F',   district: 'Patiala',     state: 'Punjab',  status: 'available' },
  { device_id: 'RT-AMR-001', name: 'Rotavator – Amritsar 1',      type: 'rotavator',    model: 'Mahindra RT42',  district: 'Amritsar',    state: 'Punjab',  status: 'available' },
  { device_id: 'RT-AMR-002', name: 'Rotavator – Amritsar 2',      type: 'rotavator',    model: 'Sonalika RV245', district: 'Amritsar',    state: 'Punjab',  status: 'available' },
  { device_id: 'BL-JLD-001', name: 'Baler – Jalandhar 1',         type: 'baler',        model: 'John Deere B25', district: 'Jalandhar',   state: 'Punjab',  status: 'available' },
  { device_id: 'MC-SGR-001', name: 'Mulcher – Sangrur 1',         type: 'mulcher',      model: 'Fieldking FM250',district: 'Sangrur',     state: 'Punjab',  status: 'available' },
  { device_id: 'HS-KNL-001', name: 'Happy Seeder – Karnal 1',     type: 'happy_seeder', model: 'Preet HS-9',     district: 'Karnal',      state: 'Haryana', status: 'available' },
  { device_id: 'SS-KNL-001', name: 'Super Seeder – Kurukshetra 1',type: 'super_seeder', model: 'Dasmesh SS-9F',  district: 'Kurukshetra', state: 'Haryana', status: 'available' },
  { device_id: 'RT-AMB-001', name: 'Rotavator – Ambala 1',        type: 'rotavator',    model: 'Mahindra RT42',  district: 'Ambala',      state: 'Haryana', status: 'available' },
  { device_id: 'HS-MZN-001', name: 'Happy Seeder – Muzaffarnagar',type: 'happy_seeder', model: 'Landforce HS-9T',district: 'Muzaffarnagar',state: 'UP',     status: 'available' },
  { device_id: 'ZT-LDH-001', name: 'Zero-Till Drill – Ludhiana',  type: 'zero_till_drill', model: 'Happy ZT-9', district: 'Ludhiana',    state: 'Punjab',  status: 'available' },
  { device_id: 'CB-PTL-001', name: 'Combine – Patiala 1',         type: 'combine_harvester', model: 'John Deere W70', district: 'Patiala', state: 'Punjab', status: 'available' },
  { device_id: 'TR-BRN-001', name: 'Tractor – Barnala 1',         type: 'tractor',      model: 'Mahindra 575 DI',district: 'Barnala',    state: 'Punjab',  status: 'available' },
];

const pricing = [
  { rate_per_acre: 1200, rate_per_hour: null, operator_included: true,  fuel_included: false, is_subsidised: true,  subsidy_note: 'PPCB subsidised rate' },
  { rate_per_acre: 1400, rate_per_hour: null, operator_included: true,  fuel_included: false, is_subsidised: false, subsidy_note: null },
  { rate_per_acre: 1500, rate_per_hour: null, operator_included: true,  fuel_included: false, is_subsidised: true,  subsidy_note: 'Govt. scheme DSR' },
  { rate_per_acre: 1600, rate_per_hour: null, operator_included: true,  fuel_included: false, is_subsidised: false, subsidy_note: null },
  { rate_per_acre: 900,  rate_per_hour: 350,  operator_included: false, fuel_included: false, is_subsidised: false, subsidy_note: null },
  { rate_per_acre: 950,  rate_per_hour: 400,  operator_included: true,  fuel_included: false, is_subsidised: false, subsidy_note: null },
  { rate_per_acre: 800,  rate_per_hour: null, operator_included: true,  fuel_included: false, is_subsidised: false, subsidy_note: null },
  { rate_per_acre: 1000, rate_per_hour: null, operator_included: true,  fuel_included: false, is_subsidised: false, subsidy_note: null },
  { rate_per_acre: 1200, rate_per_hour: null, operator_included: true,  fuel_included: false, is_subsidised: true,  subsidy_note: 'Haryana Govt. subsidy' },
  { rate_per_acre: 1500, rate_per_hour: null, operator_included: true,  fuel_included: false, is_subsidised: true,  subsidy_note: 'Haryana Govt. subsidy' },
  { rate_per_acre: 900,  rate_per_hour: 350,  operator_included: false, fuel_included: false, is_subsidised: false, subsidy_note: null },
  { rate_per_acre: 1200, rate_per_hour: null, operator_included: true,  fuel_included: false, is_subsidised: false, subsidy_note: null },
  { rate_per_acre: 1100, rate_per_hour: null, operator_included: true,  fuel_included: false, is_subsidised: false, subsidy_note: null },
  { rate_per_acre: 2200, rate_per_hour: 800,  operator_included: true,  fuel_included: true,  is_subsidised: false, subsidy_note: null },
  { rate_per_acre: 500,  rate_per_hour: 200,  operator_included: false, fuel_included: false, is_subsidised: false, subsidy_note: null },
];

async function seed() {
  console.log('Seeding machines…');

  // Upsert machines (skip on conflict so re-runs are safe)
  const { data: inserted, error: mErr } = await supabase
    .from('machines')
    .upsert(machines, { onConflict: 'device_id', ignoreDuplicates: true })
    .select('id, device_id, name');

  if (mErr) { console.error('Machines error:', mErr.message); process.exit(1); }
  console.log(`✅ ${inserted?.length ?? 0} machines upserted`);

  if (!inserted?.length) {
    // Already existed — fetch them
    const { data: existing } = await supabase.from('machines').select('id, device_id').in('device_id', machines.map(m => m.device_id));
    inserted?.push(...(existing || []));
  }

  // Fetch all by device_id to get IDs for pricing
  const { data: allM } = await supabase.from('machines').select('id, device_id').in('device_id', machines.map(m => m.device_id));
  if (!allM?.length) { console.log('No machine IDs found — skipping pricing'); return; }

  console.log(`Found ${allM.length} machine records. Seeding pricing…`);
  const pricingRows = allM.map((m, i) => ({ machine_id: m.id, ...pricing[i % pricing.length] }));

  const { error: prErr } = await supabase
    .from('machine_pricing')
    .upsert(pricingRows, { onConflict: 'machine_id', ignoreDuplicates: true });

  if (prErr) console.error('Pricing error:', prErr.message);
  else console.log(`✅ ${pricingRows.length} pricing rows upserted`);

  console.log('\nDone! Machines are now visible in the booking page.');
}

seed().catch(e => { console.error(e); process.exit(1); });
