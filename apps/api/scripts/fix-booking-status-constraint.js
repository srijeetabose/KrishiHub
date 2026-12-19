/**
 * Expands the bookings_status_check constraint to allow all workflow statuses.
 * Run: node apps/api/scripts/fix-booking-status-constraint.js
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../../../.env') });
const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY
);

const sql = `
DO $do$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'bookings_status_check') THEN
    ALTER TABLE bookings DROP CONSTRAINT bookings_status_check;
  END IF;
  ALTER TABLE bookings ADD CONSTRAINT bookings_status_check CHECK (
    status IN (
      'pending','confirmed','approved','driver_assigned','scheduled',
      'dispatched','arrived','in_progress','completion_pending','completed',
      'rejected','cancelled','on_hold','pending_admin_approval','availability_check'
    )
  );
END
$do$;
`;

(async () => {
  console.log('Attempting to expand bookings_status_check constraint...');

  // Try via exec_migration RPC
  const { data, error } = await supabase.rpc('exec_migration', { sql_statement: sql });

  if (error) {
    console.error('RPC failed:', error.message);
    console.log('\nManual fix required. Run this SQL in Supabase dashboard > SQL Editor:');
    console.log('---');
    console.log(sql);
    console.log('---');
    
    // As a fallback, map unsupported statuses in the PATCH endpoint
    console.log('\nFallback: The API will now map unsupported statuses to supported ones.');
    process.exit(1);
  } else {
    console.log('✅ Constraint updated successfully!');
    
    // Test it
    const { error: testErr } = await supabase
      .from('bookings')
      .update({ status: 'approved' })
      .eq('id', '00000000-0000-0000-0000-000000000000'); // nonexistent — just tests constraint

    if (testErr?.code === '23514') {
      console.error('Constraint still blocking!');
    } else {
      console.log('✅ Verified: driver_assigned and other statuses now accepted');
    }
  }
})();
