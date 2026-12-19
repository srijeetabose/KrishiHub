/**
 * Green Credits Wallet Service (v2)
 * ===================================
 * Production-ready ledger backed by Supabase.
 * Falls back to in-memory when DB not configured (same pattern as rest of app).
 *
 * Key design:
 *  - Every credit movement goes through applyTransaction()
 *  - Idempotency keys prevent duplicate awards
 *  - RESERVE → REDEEM two-phase for checkout (never negative balance)
 *  - gc_apply_transaction() Postgres function handles atomicity
 *  - In-memory fallback maintains exact same interface
 *
 * IMPORTANT: These are KrishiHub internal reward points.
 * They are NOT government Green Credits or carbon credits.
 */
'use strict';

const db = require('./database');
const crypto = require('crypto');

// ─── CO₂ impact model (IPCC / MoEFCC, conservative) ──────────────────────────
const RESIDUE_T_PER_ACRE = { rice: 3.0, wheat: 1.0, maize: 1.8, cotton: 1.5, sugarcane: 2.2 };
const CO2E_PER_T_BURNED   = 2.1;   // t CO₂e per tonne of residue burned (IPCC)
const DEFAULT_RESIDUE     = 2.5;

// ─── Tier thresholds (by CO₂e prevented, tonnes) ─────────────────────────────
const TIER_THRESHOLDS = [[200,'platinum'],[50,'gold'],[10,'silver'],[0,'bronze']];

// ─── In-memory fallback (mirrors Supabase schema) ─────────────────────────────
const _mem = {
  transactions: [],   // gc_wallet_transactions rows
  balances: {},       // farmer_id → {available,reserved,earned,redeemed,expired}
  claims: [],         // gc_activity_claims
  redemptions: [],    // gc_redemptions
  certifications: {}, // farmer_id → {co2,straw,tier}
};
let _seq = 0;
function _uid() { return `mem-${Date.now()}-${++_seq}`; }

// ─── Helpers ──────────────────────────────────────────────────────────────────
function normCrop(c) {
  if (!c) return 'rice';
  const s = String(c).toLowerCase();
  if (s.includes('wheat') || s.includes('गेहूं')) return 'wheat';
  if (s.includes('maize') || s.includes('corn')) return 'maize';
  if (s.includes('cotton')) return 'cotton';
  if (s.includes('sugar')) return 'sugarcane';
  return 'rice';
}

function computeImpact(acres, crop) {
  const c = normCrop(crop);
  const rpa = RESIDUE_T_PER_ACRE[c] ?? DEFAULT_RESIDUE;
  const a   = Math.max(0, Number(acres) || 0);
  return {
    crop: c, acres: a,
    strawManaged:  +(a * rpa).toFixed(2),
    co2Prevented:  +(a * rpa * CO2E_PER_T_BURNED).toFixed(2),
  };
}

function tierFor(co2) {
  for (const [min, t] of TIER_THRESHOLDS) if (co2 >= min) return t;
  return 'bronze';
}

function currentSeason() {
  const now = new Date(); const y = now.getFullYear(); const m = now.getMonth() + 1;
  return m >= 6 && m <= 10 ? `Kharif ${y}` : `Rabi ${y}-${y+1}`;
}

function makeIdempotencyKey(farmerId, type, ref) {
  return crypto.createHash('sha256')
    .update(`${farmerId}:${type}:${ref}`)
    .digest('hex').slice(0, 32);
}

// ─── In-memory balance engine ─────────────────────────────────────────────────
function _memBalance(farmerId) {
  if (!_mem.balances[farmerId]) {
    _mem.balances[farmerId] = { available: 0, reserved: 0, earned: 0, redeemed: 0, expired: 0 };
  }
  return _mem.balances[farmerId];
}

function _memApply(farmerId, type, amount, idem, opts = {}) {
  if (_mem.transactions.find(t => t.idempotency_key === idem)) {
    return _mem.transactions.find(t => t.idempotency_key === idem);
  }
  const bal = _memBalance(farmerId);
  if (type === 'RESERVE' && bal.available < amount)
    throw new Error(`Insufficient balance: have ${bal.available}, need ${amount}`);
  if (type === 'REDEEM' && (bal.available + bal.reserved) < amount)
    throw new Error(`Insufficient total balance: ${bal.available + bal.reserved} < ${amount}`);

  const prev = bal.available;
  if (type === 'EARN')    { bal.available += amount; bal.earned   += amount; }
  if (type === 'RESERVE') { bal.available -= amount; bal.reserved += amount; }
  if (type === 'RELEASE') { bal.available += amount; bal.reserved  = Math.max(0, bal.reserved - amount); }
  if (type === 'REDEEM')  { const fromRes = Math.min(bal.reserved, amount); bal.reserved -= fromRes; bal.available -= (amount - fromRes); bal.redeemed += amount; }
  if (type === 'REVERSAL'  || type === 'ADJUSTMENT') { bal.available = Math.max(0, bal.available + amount); }
  if (type === 'EXPIRE')  { bal.available = Math.max(0, bal.available + amount); bal.expired += Math.abs(amount); }

  const tx = {
    id: _uid(), farmer_id: farmerId, transaction_type: type,
    amount, balance_after: bal.available,
    idempotency_key: idem, description: opts.description,
    claim_id: opts.claimId, booking_id: opts.bookingId,
    created_at: new Date().toISOString(),
  };
  _mem.transactions.push(tx);
  return tx;
}

// ─── Main service ─────────────────────────────────────────────────────────────

/**
 * Apply an atomic wallet transaction.
 * Uses Postgres gc_apply_transaction() when DB available, in-memory otherwise.
 */
async function applyTransaction({ farmerId, type, amount, idempotencyKey, description,
  claimId, bookingId, ruleId, createdBy, expiryAt }) {
  if (!farmerId) throw new Error('farmerId required');
  if (!idempotencyKey) throw new Error('idempotencyKey required');
  if (!Number.isInteger(amount) || amount === 0) throw new Error('amount must be non-zero integer');

  if (!db.isConfigured()) {
    return _memApply(farmerId, type, amount, idempotencyKey,
      { description, claimId, bookingId });
  }
  const supabase = db.getClient();
  const { data, error } = await supabase.rpc('gc_apply_transaction', {
    p_farmer_id:   farmerId,
    p_type:        type,
    p_amount:      amount,
    p_idempotency: idempotencyKey,
    p_description: description || null,
    p_claim_id:    claimId || null,
    p_booking_id:  bookingId || null,
    p_rule_id:     ruleId || null,
    p_created_by:  createdBy || null,
    p_expiry_at:   expiryAt || null,
  });
  if (error) throw new Error(`Wallet transaction failed: ${error.message}`);
  return data;
}

/**
 * Award points for a verified activity.
 * Idempotent — safe to call multiple times with same booking.
 */
async function awardForActivity({ farmerId, activityCode, verifiedAcres, bookingId,
  claimId, ruleId, description }) {
  const baseRate = await getActivityRate(activityCode);
  const rule     = await getActiveRule();
  const points   = Math.floor(verifiedAcres * baseRate * (rule?.verification_factor ?? 1.0));
  if (points <= 0) return null;

  const idem = makeIdempotencyKey(farmerId, 'EARN_ACTIVITY', claimId || bookingId);
  return applyTransaction({
    farmerId, type: 'EARN', amount: points,
    idempotencyKey: idem,
    description: description || `Earned ${points} pts for ${activityCode} (${verifiedAcres} acres)`,
    claimId, bookingId, ruleId: ruleId || rule?.id,
  });
}

/**
 * Early-booking bonus (+15) when job is scheduled 7+ days ahead.
 */
async function awardEarlyBooking(booking) {
  if (!booking?.farmer_id) return null;
  const daysAhead = (new Date(booking.scheduled_date) - new Date()) / 86400000;
  if (daysAhead < 7) return null;
  const idem = makeIdempotencyKey(booking.farmer_id, 'EARLY_BOOKING', booking.id);
  return applyTransaction({
    farmerId: booking.farmer_id, type: 'EARN', amount: 15,
    idempotencyKey: idem,
    description: `Early booking bonus (${Math.round(daysAhead)} days ahead) — ${booking.id}`,
    bookingId: booking.id,
  });
}

/**
 * First-time bonus (+25) on farmer's first completed booking.
 */
async function awardFirstTimeBonus(booking) {
  if (!booking?.farmer_id) return null;
  const idem = makeIdempotencyKey(booking.farmer_id, 'FIRST_TIME_BONUS', booking.farmer_id);
  return applyTransaction({
    farmerId: booking.farmer_id, type: 'EARN', amount: 25,
    idempotencyKey: idem,
    description: `First completed booking bonus — ${booking.id}`,
    bookingId: booking.id,
  });
}

/**
 * Provisional no-burning credit (+100) on booking completion.
 * NOT a verified activity claim — just an incentive credit.
 */
async function awardProvisionalNoBurning(booking) {
  if (!booking?.farmer_id) return null;
  const idem = makeIdempotencyKey(booking.farmer_id, 'NO_BURNING_PROVISIONAL', booking.id);
  return applyTransaction({
    farmerId: booking.farmer_id, type: 'EARN', amount: 100,
    idempotencyKey: idem,
    description: `Provisional no-burning credit — awaiting verification (${booking.id})`,
    bookingId: booking.id,
  });
}

/**
 * Reverse a no-burning credit when satellite detects fire on field.
 */
async function reverseNoBurningCredit(bookingId, farmerId, reason) {
  if (!farmerId || !bookingId) return null;
  const idem = makeIdempotencyKey(farmerId, 'REVERSAL_NO_BURNING', bookingId);
  return applyTransaction({
    farmerId, type: 'REVERSAL', amount: -100,
    idempotencyKey: idem,
    description: `No-burning credit reversed: ${reason}`,
    bookingId,
  });
}

/**
 * Reserve points during booking checkout.
 * Returns transaction or throws if insufficient balance.
 */
async function reserveForCheckout(farmerId, points, bookingId) {
  if (points <= 0) return null;
  const idem = makeIdempotencyKey(farmerId, 'RESERVE_CHECKOUT', bookingId);
  return applyTransaction({
    farmerId, type: 'RESERVE', amount: points,
    idempotencyKey: idem,
    description: `Reserved ${points} pts for checkout — booking ${bookingId}`,
    bookingId,
  });
}

/**
 * Finalise redemption after booking confirmed.
 */
async function finaliseRedemption(farmerId, points, bookingId, redemptionId) {
  if (points <= 0) return null;
  const idem = makeIdempotencyKey(farmerId, 'REDEEM_BOOKING', bookingId);
  return applyTransaction({
    farmerId, type: 'REDEEM', amount: points,
    idempotencyKey: idem,
    description: `Redeemed ${points} pts against booking ${bookingId}`,
    bookingId,
  });
}

/**
 * Release reserved points when booking is cancelled.
 */
async function releaseReserved(farmerId, points, bookingId) {
  if (points <= 0) return null;
  const idem = makeIdempotencyKey(farmerId, 'RELEASE_CANCELLED', bookingId);
  return applyTransaction({
    farmerId, type: 'RELEASE', amount: points,
    idempotencyKey: idem,
    description: `Released ${points} reserved pts — booking cancelled ${bookingId}`,
    bookingId,
  });
}

// ─── Balance reads ────────────────────────────────────────────────────────────

async function getBalance(farmerId) {
  if (!db.isConfigured()) {
    const bal = _memBalance(farmerId);
    const cert = _mem.certifications[farmerId] || { co2: 0, straw: 0, tier: 'bronze' };
    return {
      farmer_id: farmerId,
      available_points: bal.available,
      reserved_points: bal.reserved,
      total_earned: bal.earned,
      total_redeemed: bal.redeemed,
      co2_prevented: cert.co2,
      straw_managed: cert.straw,
      tier: cert.tier,
    };
  }
  const supabase = db.getClient();
  const { data, error } = await supabase
    .from('v_farmer_wallet')
    .select('*')
    .eq('farmer_id', farmerId)
    .single();
  if (error) throw new Error(error.message);
  return data || { farmer_id: farmerId, available_points: 0, reserved_points: 0, total_earned: 0, total_redeemed: 0, co2_prevented: 0, straw_managed: 0, tier: 'bronze' };
}

async function getTransactionHistory(farmerId, limit = 50) {
  if (!db.isConfigured()) {
    return _mem.transactions
      .filter(t => t.farmer_id === farmerId)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(0, limit);
  }
  const supabase = db.getClient();
  const { data, error } = await supabase
    .from('gc_wallet_transactions')
    .select('*')
    .eq('farmer_id', farmerId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return data || [];
}

// ─── Activity catalogue ───────────────────────────────────────────────────────

async function getActivityCatalogue() {
  if (!db.isConfigured()) {
    return [
      { activity_code: 'HAPPY_SEEDER_OPERATION', activity_name: 'Happy Seeder Operation', base_rate_per_acre: 120, is_active: true },
      { activity_code: 'SUPER_SEEDER_OPERATION', activity_name: 'Super Seeder Operation', base_rate_per_acre: 110, is_active: true },
      { activity_code: 'RESIDUE_BALING',         activity_name: 'Residue Baling',          base_rate_per_acre: 90,  is_active: true },
      { activity_code: 'RESIDUE_COLLECTION',      activity_name: 'Residue Collection',      base_rate_per_acre: 80,  is_active: true },
      { activity_code: 'RESIDUE_INCORPORATION',   activity_name: 'Residue Incorporation',   base_rate_per_acre: 100, is_active: true },
      { activity_code: 'MULCHING',                activity_name: 'Mulching',                base_rate_per_acre: 85,  is_active: true },
      { activity_code: 'OTHER_APPROVED_ACTIVITY', activity_name: 'Other Approved Activity', base_rate_per_acre: 70,  is_active: true },
    ];
  }
  const supabase = db.getClient();
  const { data } = await supabase.from('gc_activity_catalogue').select('*').eq('is_active', true).order('activity_code');
  return data || [];
}

async function getActivityRate(activityCode) {
  const catalogue = await getActivityCatalogue();
  const activity = catalogue.find(a => a.activity_code === activityCode);
  return activity?.base_rate_per_acre ?? 100;
}

async function getActiveRule() {
  if (!db.isConfigured()) {
    return { id: null, rule_version: 'v1.0', gc_per_acre: 100, verification_factor: 1.0, gc_to_inr_rate: 1.0 };
  }
  const supabase = db.getClient();
  const { data } = await supabase.from('gc_programme_rules').select('*').eq('is_active', true).single();
  return data || { gc_per_acre: 100, verification_factor: 1.0, gc_to_inr_rate: 1.0 };
}

// ─── Activity claims ──────────────────────────────────────────────────────────

async function createActivityClaim({ farmerId, bookingId, fieldId, machineId,
  activityCode, claimedAcres, activityDate, cropSeason, cropType, operatorId }) {
  const idem = makeIdempotencyKey(farmerId, 'CLAIM', bookingId || `${activityCode}-${activityDate}`);
  const rule = await getActiveRule();
  const claimData = {
    farmer_id: farmerId, booking_id: bookingId || null,
    field_id: fieldId || null, machine_id: machineId || null,
    activity_code: activityCode, claimed_acres: claimedAcres,
    activity_date: activityDate,
    crop_season: cropSeason || currentSeason(), crop_type: cropType || null,
    operator_id: operatorId || null, claim_status: 'submitted',
    programme_rule_id: rule?.id || null,
    idempotency_key: idem, submitted_at: new Date().toISOString(),
  };

  if (!db.isConfigured()) {
    const existing = _mem.claims.find(c => c.idempotency_key === idem);
    if (existing) return existing;
    const claim = { id: _uid(), ...claimData, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    _mem.claims.push(claim);
    return claim;
  }
  const supabase = db.getClient();
  const { data, error } = await supabase
    .from('gc_activity_claims')
    .upsert(claimData, { onConflict: 'idempotency_key', ignoreDuplicates: false })
    .select().single();
  if (error) throw new Error(error.message);
  return data;
}

async function getFarmerClaims(farmerId, status = null) {
  if (!db.isConfigured()) {
    return _mem.claims.filter(c => c.farmer_id === farmerId && (!status || c.claim_status === status));
  }
  const supabase = db.getClient();
  let q = supabase.from('gc_activity_claims').select(`
    *, activity:gc_activity_catalogue(activity_name, description),
    field:farmer_fields(name, area_acres), evidence:gc_evidence(id, evidence_type, verified_status)
  `).eq('farmer_id', farmerId).order('created_at', { ascending: false });
  if (status) q = q.eq('claim_status', status);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data || [];
}

// ─── Evidence ─────────────────────────────────────────────────────────────────

async function submitEvidence({ claimId, bookingId, farmerId, evidenceType,
  sourceId, uploadUrl, fileName, mimeType, fileSizeBytes, dataOrigin, submittedBy }) {
  const evidenceData = {
    claim_id: claimId, booking_id: bookingId || null, farmer_id: farmerId,
    evidence_type: evidenceType, source_id: sourceId || null,
    upload_url: uploadUrl || null, file_name: fileName || null,
    mime_type: mimeType || null, file_size_bytes: fileSizeBytes || null,
    data_origin: dataOrigin || 'self_reported',
    verified_status: 'pending', submitted_by: submittedBy || null,
  };
  if (!db.isConfigured()) {
    const ev = { id: _uid(), ...evidenceData, created_at: new Date().toISOString() };
    return ev;
  }
  const supabase = db.getClient();
  const { data, error } = await supabase.from('gc_evidence').insert(evidenceData).select().single();
  if (error) throw new Error(error.message);
  return data;
}

// ─── Verification queue ───────────────────────────────────────────────────────

async function getVerificationQueue() {
  if (!db.isConfigured()) {
    return _mem.claims.filter(c => ['submitted','under_review'].includes(c.claim_status));
  }
  const supabase = db.getClient();
  const { data, error } = await supabase.from('v_verification_queue').select('*');
  if (error) throw new Error(error.message);
  return data || [];
}

async function reviewClaim({ claimId, reviewerId, decision, verifiedAcres, reviewNotes, rejectionReason }) {
  if (!['approved','rejected','more_evidence_required'].includes(decision))
    throw new Error('Invalid decision');

  const updateData = {
    claim_status: decision, reviewed_by: reviewerId,
    reviewed_at: new Date().toISOString(), review_notes: reviewNotes || null,
    rejection_reason: rejectionReason || null,
    verified_acres: decision === 'approved' ? verifiedAcres : null,
  };

  if (!db.isConfigured()) {
    const claim = _mem.claims.find(c => c.id === claimId);
    if (!claim) throw new Error('Claim not found');
    Object.assign(claim, updateData, { updated_at: new Date().toISOString() });

    if (decision === 'approved' && verifiedAcres > 0) {
      await awardForActivity({
        farmerId: claim.farmer_id, activityCode: claim.activity_code,
        verifiedAcres, bookingId: claim.booking_id, claimId: claim.id,
        description: `Approved: ${claim.activity_code} ${verifiedAcres} acres`,
      });
      claim.points_awarded = Math.floor(verifiedAcres * await getActivityRate(claim.activity_code));
      const impact = computeImpact(verifiedAcres, claim.crop_type);
      claim.co2_prevented = impact.co2Prevented;
      claim.straw_managed = impact.strawManaged;
    }
    return claim;
  }

  const supabase = db.getClient();
  const { data: claim, error: fetchErr } = await supabase
    .from('gc_activity_claims').select('*').eq('id', claimId).single();
  if (fetchErr) throw new Error(fetchErr.message);

  const { data, error } = await supabase
    .from('gc_activity_claims').update({ ...updateData, updated_at: new Date().toISOString() })
    .eq('id', claimId).select().single();
  if (error) throw new Error(error.message);

  if (decision === 'approved' && verifiedAcres > 0) {
    const rule = await getActiveRule();
    await awardForActivity({
      farmerId: claim.farmer_id, activityCode: claim.activity_code,
      verifiedAcres, bookingId: claim.booking_id, claimId: claim.id,
      ruleId: rule?.id,
    });
    const impact = computeImpact(verifiedAcres, claim.crop_type);
    await supabase.from('gc_activity_claims').update({
      points_awarded: Math.floor(verifiedAcres * await getActivityRate(claim.activity_code)),
      co2_prevented: impact.co2Prevented,
      straw_managed: impact.strawManaged,
    }).eq('id', claimId);
    // Write audit log
    await supabase.from('gc_audit_log').insert({
      entity_type: 'claim', entity_id: claimId, action: 'approved',
      actor_id: reviewerId, new_data: { verified_acres: verifiedAcres, notes: reviewNotes },
    });
  }
  return data;
}

// ─── Anomaly flags ────────────────────────────────────────────────────────────

async function checkAndFlagClaim(claimId, fieldRegisteredAcres) {
  if (!db.isConfigured()) return [];
  const supabase = db.getClient();
  const { data: claim } = await supabase.from('gc_activity_claims').select('*').eq('id', claimId).single();
  if (!claim) return [];

  const flags = [];
  // Check acreage exceeds registered field
  if (fieldRegisteredAcres && claim.claimed_acres > fieldRegisteredAcres * 1.05) {
    flags.push({ flag_type: 'acreage_exceeds_field', severity: 'high',
      flag_detail: `Claimed ${claim.claimed_acres} acres but field is ${fieldRegisteredAcres} acres` });
  }
  // Check for duplicate claims on same booking
  const { data: dups } = await supabase.from('gc_activity_claims')
    .select('id').eq('booking_id', claim.booking_id)
    .neq('id', claimId).limit(1);
  if (dups?.length > 0) {
    flags.push({ flag_type: 'duplicate_claim', severity: 'critical',
      flag_detail: `Another claim exists for booking ${claim.booking_id}` });
  }

  if (flags.length > 0) {
    await supabase.from('gc_claim_flags').insert(
      flags.map(f => ({ ...f, claim_id: claimId, auto_flagged: true }))
    );
  }
  return flags;
}

// ─── Redemption ───────────────────────────────────────────────────────────────

async function getRewardCatalogue() {
  if (!db.isConfigured()) {
    return [
      { id: 'r1', reward_code: 'BOOKING_DISC_200', reward_name: '₹200 off next machine booking', category: 'booking_discount', points_required: 200, discount_value: 200, discount_type: 'flat', is_active: true },
      { id: 'r2', reward_code: 'UREA_DISC_300',    reward_name: '₹300 off Urea (50 kg)',         category: 'input_voucher',    points_required: 80,  discount_value: 300, discount_type: 'flat', is_active: true },
      { id: 'r3', reward_code: 'DAP_DISC_400',     reward_name: '₹400 off DAP (50 kg)',          category: 'input_voucher',    points_required: 100, discount_value: 400, discount_type: 'flat', is_active: true },
      { id: 'r4', reward_code: 'SEEDS_DISC_200',   reward_name: '₹200 off wheat seeds (10 kg)',  category: 'seed_voucher',     points_required: 60,  discount_value: 200, discount_type: 'flat', is_active: true },
      { id: 'r5', reward_code: 'SOIL_TEST_FREE',   reward_name: 'Free soil testing (1 sample)',  category: 'soil_testing',     points_required: 150, discount_value: 500, discount_type: 'flat', is_active: true },
    ];
  }
  const supabase = db.getClient();
  const { data } = await supabase.from('gc_reward_catalogue').select('*').eq('is_active', true).order('points_required');
  return data || [];
}

async function initiateRedemption({ farmerId, rewardId, bookingId }) {
  const bal = await getBalance(farmerId);
  const catalogue = await getRewardCatalogue();
  const reward = catalogue.find(r => r.id === rewardId);
  if (!reward) throw new Error('Reward not found');
  if (bal.available_points < reward.points_required)
    throw new Error(`Insufficient points: have ${bal.available_points}, need ${reward.points_required}`);

  const idem = makeIdempotencyKey(farmerId, 'REDEEM_REWARD', `${rewardId}-${Date.now()}`);
  const code = `KH-${Date.now().toString(36).toUpperCase()}`;

  if (!db.isConfigured()) {
    await _memApply(farmerId, 'REDEEM', reward.points_required, idem,
      { description: `Redeemed: ${reward.reward_name}`, bookingId });
    const r = { id: _uid(), farmer_id: farmerId, reward_id: rewardId, booking_id: bookingId,
      points_redeemed: reward.points_required, discount_value: reward.discount_value,
      redemption_code: code, status: 'confirmed', idempotency_key: idem,
      created_at: new Date().toISOString() };
    _mem.redemptions.push(r);
    return r;
  }
  const supabase = db.getClient();
  const tx = await applyTransaction({
    farmerId, type: 'REDEEM', amount: reward.points_required,
    idempotencyKey: idem,
    description: `Redeemed: ${reward.reward_name}`,
    bookingId: bookingId || null,
  });
  const { data, error } = await supabase.from('gc_redemptions').insert({
    farmer_id: farmerId, reward_id: rewardId, booking_id: bookingId || null,
    wallet_tx_id: tx.id, points_redeemed: reward.points_required,
    discount_value: reward.discount_value, redemption_code: code,
    status: 'confirmed', idempotency_key: idem,
  }).select().single();
  if (error) throw new Error(error.message);
  return data;
}

// ─── Pricing ──────────────────────────────────────────────────────────────────

async function getMachinePricing(machineId) {
  if (!db.isConfigured()) return null;
  const supabase = db.getClient();
  const { data } = await supabase.from('machine_pricing').select('*').eq('machine_id', machineId).single();
  return data || null;
}

async function calculateBookingCost(machineId, acres) {
  const pricing = await getMachinePricing(machineId);
  if (!pricing) return { base_amount: 0, transport_charge: 0, total_due: 0, pricing_note: 'No pricing configured — payment collected directly by provider' };
  const base = pricing.rate_per_acre ? pricing.rate_per_acre * acres
    : pricing.rate_per_operation || 0;
  const transport = pricing.transport_charge || 0;
  const additional = pricing.additional_charges
    ? Object.values(pricing.additional_charges).reduce((s, c) => s + (c?.amount || 0), 0) : 0;
  return {
    base_amount: +base.toFixed(2),
    transport_charge: +transport.toFixed(2),
    additional_charge: +additional.toFixed(2),
    total_due: +(base + transport + additional).toFixed(2),
    is_subsidised: pricing.is_subsidised,
    subsidy_note: pricing.subsidy_note,
    pricing_note: pricing.pricing_note,
    rate_per_acre: pricing.rate_per_acre,
    tractor_included: pricing.tractor_included,
    operator_included: pricing.operator_included,
    fuel_included: pricing.fuel_included,
  };
}

// ─── Stats ────────────────────────────────────────────────────────────────────

async function adminStats() {
  if (!db.isConfigured()) {
    const farmers = new Set(_mem.transactions.map(t => t.farmer_id));
    return {
      total_farmers: farmers.size,
      total_earned: _mem.transactions.filter(t => t.transaction_type === 'EARN').reduce((s,t) => s + t.amount, 0),
      total_redeemed: _mem.transactions.filter(t => t.transaction_type === 'REDEEM').reduce((s,t) => s + t.amount, 0),
      pending_claims: _mem.claims.filter(c => ['submitted','under_review'].includes(c.claim_status)).length,
      approved_claims: _mem.claims.filter(c => c.claim_status === 'approved').length,
      rejected_claims: _mem.claims.filter(c => c.claim_status === 'rejected').length,
    };
  }
  const supabase = db.getClient();
  const [farmersRes, earnRes, redeemRes, claimsRes] = await Promise.all([
    supabase.from('gc_wallet_balance').select('farmer_id', { count: 'exact', head: true }),
    supabase.from('gc_wallet_transactions').select('amount').eq('transaction_type', 'EARN'),
    supabase.from('gc_wallet_transactions').select('amount').eq('transaction_type', 'REDEEM'),
    supabase.from('gc_activity_claims').select('claim_status'),
  ]);
  const claims = claimsRes.data || [];
  return {
    total_farmers: farmersRes.count || 0,
    total_earned:  (earnRes.data || []).reduce((s,r) => s + r.amount, 0),
    total_redeemed:(redeemRes.data || []).reduce((s,r) => s + r.amount, 0),
    total_submitted: claims.length,
    pending_claims: claims.filter(c => ['submitted','under_review'].includes(c.claim_status)).length,
    approved_claims: claims.filter(c => c.claim_status === 'approved').length,
    rejected_claims: claims.filter(c => c.claim_status === 'rejected').length,
  };
}

module.exports = {
  // Core
  applyTransaction, computeImpact, tierFor, currentSeason, makeIdempotencyKey,
  // Awards
  awardEarlyBooking, awardFirstTimeBonus, awardProvisionalNoBurning,
  awardForActivity, reverseNoBurningCredit,
  // Checkout flow
  reserveForCheckout, finaliseRedemption, releaseReserved,
  // Balance
  getBalance, getTransactionHistory,
  // Activity
  getActivityCatalogue, getActivityRate, getActiveRule,
  createActivityClaim, getFarmerClaims,
  // Evidence
  submitEvidence,
  // Verification
  getVerificationQueue, reviewClaim, checkAndFlagClaim,
  // Redemption
  getRewardCatalogue, initiateRedemption,
  // Pricing
  getMachinePricing, calculateBookingCost,
  // Admin
  adminStats,
};
