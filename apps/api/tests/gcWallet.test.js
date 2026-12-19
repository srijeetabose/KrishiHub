/**
 * Green Credits Wallet — Automated Tests
 * Run: node apps/api/tests/gcWallet.test.js
 * Or: npx jest apps/api/tests/gcWallet.test.js (if Jest configured)
 *
 * Tests 20 scenarios as specified in the KrishiHub Green Credits spec.
 * Uses in-memory mode (no DB required).
 */
'use strict';

// Force in-memory mode
process.env.SUPABASE_URL = '';
const gc = require('../src/services/gcWallet');

let passed = 0;
let failed = 0;
const results = [];

function assert(condition, label) {
  if (condition) {
    console.log(`  ✅ PASS: ${label}`);
    results.push({ pass: true, label });
    passed++;
  } else {
    console.error(`  ❌ FAIL: ${label}`);
    results.push({ pass: false, label });
    failed++;
  }
}

async function assertThrows(fn, label) {
  try {
    await fn();
    console.error(`  ❌ FAIL (no throw): ${label}`);
    results.push({ pass: false, label });
    failed++;
  } catch {
    console.log(`  ✅ PASS: ${label}`);
    results.push({ pass: true, label });
    passed++;
  }
}

async function runTests() {
  console.log('\n=== KrishiHub Green Credits Wallet Tests ===\n');

  // ── Test 1: Farmer can earn credits ───────────────────────────────────────
  console.log('1. Credit earning');
  const tx1 = await gc.applyTransaction({
    farmerId: 'farmer_A', type: 'EARN', amount: 100,
    idempotencyKey: 'earn-A-1', description: 'Test earn',
  });
  assert(tx1.amount === 100, 'EARN transaction created with correct amount');
  const bal1 = await gc.getBalance('farmer_A');
  assert(bal1.available_points === 100, 'Balance updated after EARN');

  // ── Test 2: Idempotency — duplicate EARN ignored ──────────────────────────
  console.log('2. Idempotency (duplicate earn)');
  const tx2 = await gc.applyTransaction({
    farmerId: 'farmer_A', type: 'EARN', amount: 100,
    idempotencyKey: 'earn-A-1',  // SAME key
    description: 'Duplicate earn',
  });
  const bal2 = await gc.getBalance('farmer_A');
  assert(bal2.available_points === 100, 'Balance unchanged after duplicate earn (idempotency)');
  assert(tx2.id === tx1.id, 'Returns same transaction on duplicate key');

  // ── Test 3: RESERVE reduces available, increases reserved ─────────────────
  console.log('3. Reserve during checkout');
  await gc.applyTransaction({ farmerId: 'farmer_A', type: 'EARN', amount: 200, idempotencyKey: 'earn-A-2' });
  const txR = await gc.applyTransaction({
    farmerId: 'farmer_A', type: 'RESERVE', amount: 50,
    idempotencyKey: 'reserve-A-booking1',
  });
  const bal3 = await gc.getBalance('farmer_A');
  assert(bal3.available_points === 250, 'Available decreases by reserved amount (100+200-50=250)');
  assert(bal3.reserved_points === 50, 'Reserved increases correctly');

  // ── Test 4: RELEASE restores reserved points ──────────────────────────────
  console.log('4. Release reserved (booking cancelled)');
  await gc.applyTransaction({
    farmerId: 'farmer_A', type: 'RELEASE', amount: 50,
    idempotencyKey: 'release-A-booking1',
  });
  const bal4 = await gc.getBalance('farmer_A');
  assert(bal4.available_points === 300, 'Available restored after RELEASE');
  assert(bal4.reserved_points === 0, 'Reserved back to zero after RELEASE');

  // ── Test 5: REDEEM reduces balance ────────────────────────────────────────
  console.log('5. Redemption');
  await gc.applyTransaction({
    farmerId: 'farmer_A', type: 'REDEEM', amount: 80,
    idempotencyKey: 'redeem-A-1',
  });
  const bal5 = await gc.getBalance('farmer_A');
  assert(bal5.available_points === 220, 'Balance reduced by redeemed amount (300-80=220)');
  assert(bal5.total_redeemed === 80, 'Total redeemed tracked correctly');

  // ── Test 6: Insufficient balance — RESERVE throws ─────────────────────────
  console.log('6. Insufficient balance for RESERVE');
  await assertThrows(
    () => gc.applyTransaction({
      farmerId: 'farmer_A', type: 'RESERVE', amount: 9999,
      idempotencyKey: 'reserve-A-toobig',
    }),
    'RESERVE throws when balance insufficient'
  );

  // ── Test 7: Insufficient balance — REDEEM throws ──────────────────────────
  console.log('7. Insufficient balance for REDEEM');
  await assertThrows(
    () => gc.applyTransaction({
      farmerId: 'farmer_A', type: 'REDEEM', amount: 9999,
      idempotencyKey: 'redeem-A-toobig',
    }),
    'REDEEM throws when balance insufficient'
  );

  // ── Test 8: Double redemption prevention ─────────────────────────────────
  console.log('8. Double redemption prevention (idempotency)');
  const tx8a = await gc.applyTransaction({ farmerId: 'farmer_A', type: 'REDEEM', amount: 10, idempotencyKey: 'redeem-A-double' });
  const tx8b = await gc.applyTransaction({ farmerId: 'farmer_A', type: 'REDEEM', amount: 10, idempotencyKey: 'redeem-A-double' });
  const bal8 = await gc.getBalance('farmer_A');
  assert(tx8a.id === tx8b.id, 'Same tx returned on duplicate redemption key');
  assert(bal8.available_points === 210, 'Balance only reduced once (220-10=210)');

  // ── Test 9: Reversal (satellite fire detected) ────────────────────────────
  console.log('9. Credit reversal (satellite burn detection)');
  await gc.applyTransaction({ farmerId: 'farmer_B', type: 'EARN', amount: 100, idempotencyKey: 'earn-B-noburn' });
  await gc.applyTransaction({ farmerId: 'farmer_B', type: 'REVERSAL', amount: -100, idempotencyKey: 'reversal-B-fire' });
  const bal9 = await gc.getBalance('farmer_B');
  assert(bal9.available_points === 0, 'Balance reversed to 0 after REVERSAL');

  // ── Test 10: Balance never negative after REVERSAL ────────────────────────
  console.log('10. Balance cannot go negative on REVERSAL');
  await gc.applyTransaction({ farmerId: 'farmer_C', type: 'EARN', amount: 50, idempotencyKey: 'earn-C-1' });
  await gc.applyTransaction({ farmerId: 'farmer_C', type: 'REVERSAL', amount: -200, idempotencyKey: 'reversal-C-big' });
  const bal10 = await gc.getBalance('farmer_C');
  assert(bal10.available_points >= 0, 'Available points never negative after REVERSAL');

  // ── Test 11: Activity claim creation ─────────────────────────────────────
  console.log('11. Activity claim creation');
  const claim = await gc.createActivityClaim({
    farmerId: 'farmer_D', bookingId: 'booking_X', activityCode: 'HAPPY_SEEDER_OPERATION',
    claimedAcres: 5, activityDate: '2026-11-01', cropSeason: 'Kharif 2026',
  });
  assert(claim.farmer_id === 'farmer_D', 'Claim created with correct farmer_id');
  assert(claim.claim_status === 'submitted', 'Claim starts in submitted status');
  assert(claim.claimed_acres === 5, 'Claimed acres stored correctly');

  // ── Test 12: Idempotent claim creation ────────────────────────────────────
  console.log('12. Idempotent claim creation');
  const claim2 = await gc.createActivityClaim({
    farmerId: 'farmer_D', bookingId: 'booking_X', activityCode: 'HAPPY_SEEDER_OPERATION',
    claimedAcres: 5, activityDate: '2026-11-01',
  });
  assert(claim.id === claim2.id, 'Duplicate claim returns same record (idempotent)');

  // ── Test 13: Award on verified activity ───────────────────────────────────
  console.log('13. Points awarded on verified activity approval');
  const awardTx = await gc.awardForActivity({
    farmerId: 'farmer_D', activityCode: 'HAPPY_SEEDER_OPERATION',
    verifiedAcres: 4, bookingId: 'booking_X', claimId: claim.id,
  });
  const bal13 = await gc.getBalance('farmer_D');
  assert(awardTx !== null, 'Award transaction created');
  assert(bal13.available_points > 0, 'Balance increased after award');
  assert(awardTx.amount === Math.floor(4 * 120), `Points = floor(4 acres × 120/acre) = ${4 * 120}`);

  // ── Test 14: Booking-only does NOT award large credits ────────────────────
  console.log('14. Booking creation only earns early-booking bonus');
  const earlyBooking = { id: 'bk_early', farmer_id: 'farmer_E',
    scheduled_date: new Date(Date.now() + 10 * 86400000).toISOString() };
  const earlyTx = await gc.awardEarlyBooking(earlyBooking);
  const bal14 = await gc.getBalance('farmer_E');
  assert(earlyTx !== null, 'Early booking bonus created');
  assert(bal14.available_points === 15, 'Only 15 pts for early booking (not full activity award)');

  // ── Test 15: First-time bonus only once ───────────────────────────────────
  console.log('15. First-time bonus idempotency');
  const ftBk = { id: 'bk_ft', farmer_id: 'farmer_F' };
  await gc.awardFirstTimeBonus(ftBk);
  await gc.awardFirstTimeBonus(ftBk);  // second call — same farmer
  const bal15 = await gc.getBalance('farmer_F');
  assert(bal15.available_points === 25, 'First-time bonus only awarded once (25 pts)');

  // ── Test 16: Provisional no-burning then reversal ─────────────────────────
  console.log('16. No-burning credit reversal on satellite fire');
  const nbBk = { id: 'bk_nb', farmer_id: 'farmer_G' };
  await gc.awardProvisionalNoBurning(nbBk);
  const bal16a = await gc.getBalance('farmer_G');
  assert(bal16a.available_points === 100, 'Provisional no-burning: +100 pts');
  await gc.reverseNoBurningCredit('bk_nb', 'farmer_G', 'Fire detected by satellite 2026-11-05');
  const bal16b = await gc.getBalance('farmer_G');
  assert(bal16b.available_points === 0, 'No-burning credit reversed after fire detection');

  // ── Test 17: Reward catalogue accessible ─────────────────────────────────
  console.log('17. Reward catalogue');
  const rewards = await gc.getRewardCatalogue();
  assert(Array.isArray(rewards) && rewards.length > 0, 'Reward catalogue returns items');
  assert(rewards.every(r => r.points_required > 0), 'All rewards have positive points_required');

  // ── Test 18: Activity catalogue accessible ────────────────────────────────
  console.log('18. Activity catalogue');
  const activities = await gc.getActivityCatalogue();
  assert(Array.isArray(activities) && activities.length > 0, 'Activity catalogue returns items');
  assert(activities.some(a => a.activity_code === 'HAPPY_SEEDER_OPERATION'), 'Contains HAPPY_SEEDER_OPERATION');

  // ── Test 19: CO2 impact calculation ──────────────────────────────────────
  console.log('19. CO₂ impact calculation');
  const impact = gc.computeImpact(10, 'rice');
  assert(impact.acres === 10, 'Acres preserved correctly');
  assert(impact.strawManaged === 30, 'Straw: 10 acres × 3.0 t/acre = 30 t');
  assert(impact.co2Prevented === 63, 'CO₂: 30 t × 2.1 t CO₂e/t = 63 t CO₂e');

  // ── Test 20: Booking cost calculation ─────────────────────────────────────
  console.log('20. Booking cost (no pricing configured)');
  const costCalc = await gc.calculateBookingCost('machine_NO_PRICING', 5);
  assert(costCalc.total_due === 0, 'Cost is 0 when no pricing configured');
  assert(costCalc.pricing_note !== undefined, 'Pricing note explains direct payment');

  // ── Summary ───────────────────────────────────────────────────────────────
  console.log('\n════════════════════════════════════════════');
  console.log(`  ${passed} passed   ${failed} failed   (${passed + failed} total)`);
  console.log('════════════════════════════════════════════\n');
  if (failed > 0) {
    console.error('Failed tests:');
    results.filter(r => !r.pass).forEach(r => console.error(`  ✗ ${r.label}`));
    process.exit(1);
  } else {
    console.log('All tests passed ✅');
    process.exit(0);
  }
}

runTests().catch(err => {
  console.error('Test runner error:', err);
  process.exit(1);
});
