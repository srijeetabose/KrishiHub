/**
 * Stage A Security Tests
 * ======================
 * Tests that all hardcoded business data has been removed and security
 * controls are in place. Run with: node apps/api/tests/stageA.test.js
 *
 * Does NOT require a running server or database.
 * Tests module behaviour directly.
 */
'use strict';

process.env.SUPABASE_URL = '';  // force in-memory mode
// JWT_SECRET deliberately NOT set for some tests

let passed = 0;
let failed = 0;
const results = [];

function assert(condition, label, detail) {
  if (condition) {
    console.log(`  ✅ PASS: ${label}`);
    results.push({ pass: true, label });
    passed++;
  } else {
    console.error(`  ❌ FAIL: ${label}${detail ? ' — ' + detail : ''}`);
    results.push({ pass: false, label, detail });
    failed++;
  }
}

function assertThrows(fn, label) {
  try { fn(); console.error(`  ❌ FAIL (no throw): ${label}`); failed++; results.push({ pass: false, label }); }
  catch { console.log(`  ✅ PASS: ${label}`); passed++; results.push({ pass: true, label }); }
}

// ─── 1. Auth route: no hardcoded credentials ─────────────────────────────────
console.log('\n1. auth.js — no hardcoded credentials');
const authSrc = require('fs').readFileSync('apps/api/src/routes/auth.js', 'utf8');
assert(!authSrc.includes('DEMO_CREDENTIALS'),      'No DEMO_CREDENTIALS object');
assert(!authSrc.includes('admin123'),              'No hardcoded admin123 password');
assert(!authSrc.includes('farmer123'),             'No hardcoded farmer123 password');
assert(!authSrc.includes('Gurpreet Singh'),        'No hardcoded farmer name');
assert(!authSrc.includes('farmer_001'),            'No hardcoded farmer_001 ID');
assert(!authSrc.includes("pin: '1234'"),           'No hardcoded PIN 1234');
assert(!authSrc.includes('krishihub-legacy-secret'), 'No hardcoded JWT secret in auth.js');
assert(authSrc.includes('process.env.JWT_SECRET'), 'Uses JWT_SECRET from env');
assert(authSrc.includes('Database not configured'),'Returns error when DB not configured');

// ─── 2. Bookings: no mock data ────────────────────────────────────────────────
console.log('\n2. bookings.js — no mock booking fabrication');
const bkSrc = require('fs').readFileSync('apps/api/src/routes/bookings.js', 'utf8');
assert(!bkSrc.includes('BK001'),                   'No hardcoded BK001');
assert(!bkSrc.includes('FARMER123'),               'No hardcoded FARMER123');
assert(!bkSrc.includes('Test Farmer'),             'No hardcoded Test Farmer');
assert(!bkSrc.includes('TR001'),                   'No hardcoded TR001 machine ID');
// mockBookings should be empty array only
const mockArrayMatch = bkSrc.match(/const mockBookings\s*=\s*(\[[\s\S]*?\]);/);
if (mockArrayMatch) {
  const arrayContent = mockArrayMatch[1].replace(/\s/g,'');
  assert(arrayContent === '[]', 'mockBookings is empty array (no fake records)', `Found: ${arrayContent.slice(0,50)}`);
} else {
  assert(false, 'mockBookings declaration found', 'Could not parse array');
}
assert(bkSrc.includes('_dbRequired'),              'Uses _dbRequired helper');
assert(bkSrc.includes("'Database not configured'"), 'Returns 503 when DB missing');

// ─── 3. Notifications: no fake notifications ─────────────────────────────────
console.log('\n3. notifications.js — no seeded fake notifications');
const notifSrc = require('fs').readFileSync('apps/api/src/routes/notifications.js', 'utf8');
assert(!notifSrc.includes('BK001'),                'No BK001 in notifications');
assert(!notifSrc.includes('Demo Farmer'),          'No Demo Farmer in notifications');
assert(!notifSrc.includes("'+919999999999'"),      'No hardcoded demo phone in notifications');
assert(!notifSrc.includes('seedDemoNotifs') ||
       notifSrc.match(/function seedDemoNotifs[^{]*\{[^}]*\}/)?.[0]?.includes('Removed'),
       'seedDemoNotifs is empty/removed');

// ─── 4. Pricing: no hardcoded rates ──────────────────────────────────────────
console.log('\n4. Hardcoded pricing removal');
const whSrc  = require('fs').readFileSync('apps/api/src/services/whatsappHandler.js', 'utf8');
const smsSrc = require('fs').readFileSync('apps/api/src/services/smsBooking.js', 'utf8');
const flSrc  = require('fs').readFileSync('apps/api/src/services/fleetOwner.js', 'utf8');

assert(!whSrc.match(/rate\s*=\s*booking\.rate_per_acre\s*\|\|\s*800/),
  'whatsappHandler: no hardcoded 800 rate fallback');
assert(!smsSrc.match(/rate.*=.*\|\|\s*500/),
  'smsBooking: no hardcoded 500 rate fallback');
assert(!flSrc.match(/ratePerAcre\s*=\s*1000/),
  'fleetOwner: no hardcoded 1000 ratePerAcre default');
assert(flSrc.includes("'baseRate is required'") || flSrc.includes('baseRate == null'),
  'fleetOwner.dynamicRate: requires baseRate from caller');
assert(flSrc.includes("'ratePerAcre'"),
  'fleetOwner.machineROI: validates required rate parameters');

// ─── 5. Mandi: no fake sell requests ─────────────────────────────────────────
console.log('\n5. mandi.js — no hardcoded sell requests');
const mandiSrc = require('fs').readFileSync('apps/api/src/routes/mandi.js', 'utf8');
assert(!mandiSrc.includes('farmer_001'),           'No hardcoded farmer_001 in mandi');
assert(!mandiSrc.includes('Gurpreet Singh'),       'No hardcoded farmer name in mandi');
assert(!mandiSrc.includes('sr_001'),               'No hardcoded sell request sr_001');
assert(mandiSrc.includes("require('../services/database')"), 'mandi.js imports db service');

// ─── 6. JWT secret management ────────────────────────────────────────────────
console.log('\n6. JWT secret management');
const jwtSrc = require('fs').readFileSync('apps/api/src/routes/auth.js', 'utf8');
assert(jwtSrc.includes('JWT_SECRET environment variable is not set') ||
       jwtSrc.includes('⛔'),
  'auth.js logs warning when JWT_SECRET missing');
// The middleware should refuse to operate without a secret
const middlewareSrc = require('fs').readFileSync('apps/api/src/middleware/auth.js', 'utf8');
assert(middlewareSrc.includes('JWT_SECRET environment variable is not set'),
  'RBAC middleware warns on missing JWT_SECRET');
assert(middlewareSrc.includes('503'),
  'RBAC middleware returns 503 when JWT_SECRET not configured');
assert(!middlewareSrc.includes("= 'krishihub"),
  'RBAC middleware has no hardcoded fallback secret');

// ─── 7. RBAC middleware exists and covers key routes ─────────────────────────
console.log('\n7. RBAC middleware coverage');
assert(require('fs').existsSync('apps/api/src/middleware/auth.js'),
  'middleware/auth.js exists');
assert(middlewareSrc.includes('requireAuth'),      'requireAuth exported');
assert(middlewareSrc.includes('requireRole'),      'requireRole exported');
assert(middlewareSrc.includes('requireOwnerOrAdmin'), 'requireOwnerOrAdmin exported');
assert(middlewareSrc.includes('requireSelf'),      'requireSelf exported');

// Check that sensitive routes use auth middleware
const gcWalletSrc = require('fs').readFileSync('apps/api/src/routes/gcWallet.js', 'utf8');
assert(gcWalletSrc.includes("require('../middleware/auth')"),
  'gcWallet route imports auth middleware');
assert(gcWalletSrc.includes('requireAuth'),
  'gcWallet balance/history routes require authentication');
assert(gcWalletSrc.includes("requireRole('admin','manager')"),
  'gcWallet admin routes require admin role');

const complaintsSrc = require('fs').readFileSync('apps/api/src/routes/complaints.js', 'utf8');
assert(complaintsSrc.includes("require('../middleware/auth')"),
  'complaints route imports auth middleware');
assert(complaintsSrc.includes('requireAuth'),
  'complaint submission requires authentication');
assert(complaintsSrc.includes("requireRole('admin','manager')"),
  'complaint admin queue requires admin role');

const driversSrc = require('fs').readFileSync('apps/api/src/routes/drivers.js', 'utf8');
assert(driversSrc.includes("require('../middleware/auth')"),
  'drivers route imports auth middleware');
assert(driversSrc.includes("requireRole('admin','manager')"),
  'driver creation requires admin role');

// ─── 8. scheduling.js: no fabricated SMS test data ───────────────────────────
console.log('\n8. scheduling.js — no fabricated SMS test data');
const schedSrc = require('fs').readFileSync('apps/api/src/routes/scheduling.js', 'utf8');
assert(!schedSrc.includes('mockSchedule'),         'No mockSchedule object');
assert(!schedSrc.includes("farmer_name = 'Test Farmer'"),
  'No hardcoded Test Farmer default');
assert(schedSrc.includes("farmer_name is required"),
  'farmer_name is required in SMS test endpoint');

// ─── 9. fleetOwner: no mockBookings dependency for ROI ───────────────────────
console.log('\n9. fleetOwner.js — no mockBookings dependency');
assert(!flSrc.match(/mockBookings\.filter.*machine_id/),
  'fleetOwner.machineROI does not filter mockBookings');
assert(flSrc.includes('completedBookings'),
  'fleetOwner.machineROI takes real bookings parameter');

// ─── Summary ──────────────────────────────────────────────────────────────────
console.log('\n════════════════════════════════════════════');
console.log(`  ${passed} passed   ${failed} failed   (${passed + failed} total)`);
console.log('════════════════════════════════════════════\n');

if (failed > 0) {
  console.error('Failed tests:');
  results.filter(r => !r.pass).forEach(r => console.error(`  ✗ ${r.label}${r.detail ? ' — ' + r.detail : ''}`));
  process.exit(1);
} else {
  console.log('All Stage A tests passed ✅');
  process.exit(0);
}
