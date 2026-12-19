-- =====================================================================
-- PHASE 7: Green Credits & Farmer Rewards — Complete Production Schema
-- KrishiHub AI · 2026
-- =====================================================================
-- This migration builds on the existing green_credits, farmer_profiles,
-- farmer_fields, and bookings tables from phases 4 and 5.
-- It NEVER drops or overwrites existing data.
-- =====================================================================

-- ───────────────────────────────────────────────────────────────────
-- 1. EXTEND EXISTING TABLES
-- ───────────────────────────────────────────────────────────────────

-- Bookings: add payment + field linkage (all conditional)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='bookings' AND column_name='field_id') THEN
    ALTER TABLE bookings ADD COLUMN field_id UUID REFERENCES farmer_fields(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='bookings' AND column_name='crop_type') THEN
    ALTER TABLE bookings ADD COLUMN crop_type VARCHAR(50);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='bookings' AND column_name='activity_type') THEN
    ALTER TABLE bookings ADD COLUMN activity_type VARCHAR(50); -- e.g. HAPPY_SEEDER_OPERATION
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='bookings' AND column_name='payment_status') THEN
    ALTER TABLE bookings ADD COLUMN payment_status VARCHAR(30) DEFAULT 'not_required'
      CHECK (payment_status IN (
        'not_required','unpaid','payment_pending','paid',
        'partially_paid','refund_pending','refunded','failed'
      ));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='bookings' AND column_name='amount_due') THEN
    ALTER TABLE bookings ADD COLUMN amount_due DECIMAL(12,2) DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='bookings' AND column_name='amount_paid') THEN
    ALTER TABLE bookings ADD COLUMN amount_paid DECIMAL(12,2) DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='bookings' AND column_name='payment_method') THEN
    ALTER TABLE bookings ADD COLUMN payment_method VARCHAR(50); -- cash|upi|subsidised
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='bookings' AND column_name='payment_reference') THEN
    ALTER TABLE bookings ADD COLUMN payment_reference VARCHAR(255);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='bookings' AND column_name='payment_confirmed_at') THEN
    ALTER TABLE bookings ADD COLUMN payment_confirmed_at TIMESTAMPTZ;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='bookings' AND column_name='gc_reserved') THEN
    ALTER TABLE bookings ADD COLUMN gc_reserved INTEGER DEFAULT 0;      -- points reserved during checkout
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='bookings' AND column_name='gc_redeemed') THEN
    ALTER TABLE bookings ADD COLUMN gc_redeemed INTEGER DEFAULT 0;      -- points finalised on completion
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='bookings' AND column_name='gc_discount_value') THEN
    ALTER TABLE bookings ADD COLUMN gc_discount_value DECIMAL(10,2) DEFAULT 0;  -- ₹ discount applied
  END IF;
END $$;

-- Extend green_credits with idempotency + transaction type
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='green_credits' AND column_name='idempotency_key') THEN
    ALTER TABLE green_credits ADD COLUMN idempotency_key VARCHAR(255);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='green_credits' AND column_name='transaction_type') THEN
    ALTER TABLE green_credits ADD COLUMN transaction_type VARCHAR(20) DEFAULT 'EARN'
      CHECK (transaction_type IN ('EARN','REDEEM','EXPIRE','REVERSAL','ADJUSTMENT','RESERVE','RELEASE'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='green_credits' AND column_name='booking_id') THEN
    ALTER TABLE green_credits ADD COLUMN booking_id UUID REFERENCES bookings(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='green_credits' AND column_name='activity_claim_id') THEN
    ALTER TABLE green_credits ADD COLUMN activity_claim_id UUID; -- FK added after table creation below
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='green_credits' AND column_name='programme_rule_id') THEN
    ALTER TABLE green_credits ADD COLUMN programme_rule_id UUID;
  END IF;
END $$;

-- Add unique index on idempotency_key (prevents duplicate awards)
CREATE UNIQUE INDEX IF NOT EXISTS uq_green_credits_idempotency
  ON green_credits(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- ───────────────────────────────────────────────────────────────────
-- 2. ACTIVITY CATALOGUE (admin-configurable)
-- ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS gc_activity_catalogue (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  activity_code   VARCHAR(50) NOT NULL UNIQUE,  -- 'HAPPY_SEEDER_OPERATION' etc.
  activity_name   VARCHAR(200) NOT NULL,
  description     TEXT,
  eligibility     TEXT,
  base_rate_per_acre  DECIMAL(8,2) NOT NULL DEFAULT 100,
  max_seasonal_points INTEGER DEFAULT 1000,
  acreage_unit    VARCHAR(20) DEFAULT 'acre',
  required_evidence TEXT[],                     -- ['GPS_FIELD_BOUNDARY','GEO_TAGGED_PHOTO']
  is_active       BOOLEAN DEFAULT TRUE,
  note            TEXT,                         -- e.g. "not govt. issued — internal reward"
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO gc_activity_catalogue
  (activity_code, activity_name, description, base_rate_per_acre, required_evidence)
VALUES
  ('HAPPY_SEEDER_OPERATION','Happy Seeder Operation',
   'Direct wheat sowing into standing paddy stubble using Happy Seeder.',
   120, ARRAY['MACHINE_GPS_ROUTE','GEO_TAGGED_PHOTO']),
  ('SUPER_SEEDER_OPERATION','Super Seeder Operation',
   'Seed-cum-fertiliser drill that mulches and incorporates residue.',
   110, ARRAY['MACHINE_GPS_ROUTE','GEO_TAGGED_PHOTO']),
  ('RESIDUE_BALING','Residue Baling',
   'Collection of crop residue into bales for responsible use.',
   90, ARRAY['MACHINE_GPS_ROUTE','GEO_TAGGED_PHOTO','OPERATOR_CONFIRMATION']),
  ('RESIDUE_COLLECTION','Residue Collection',
   'Manual or mechanised residue collection with documented onward use.',
   80, ARRAY['GEO_TAGGED_PHOTO','OPERATOR_CONFIRMATION']),
  ('RESIDUE_INCORPORATION','Residue Incorporation',
   'Rotavation or disc-ploughing to incorporate residue into soil.',
   100, ARRAY['MACHINE_GPS_ROUTE','GEO_TAGGED_PHOTO']),
  ('MULCHING','Mulching',
   'Using residue as surface mulch to conserve moisture.',
   85, ARRAY['GEO_TAGGED_PHOTO']),
  ('OTHER_APPROVED_ACTIVITY','Other Approved Activity',
   'Activity approved individually by field officer.',
   70, ARRAY['FIELD_OFFICER_REPORT'])
ON CONFLICT (activity_code) DO NOTHING;

-- ───────────────────────────────────────────────────────────────────
-- 3. PROGRAMME RULES (versioned)
-- ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS gc_programme_rules (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_version    VARCHAR(20) NOT NULL UNIQUE,   -- 'v1.0', 'v1.1'
  description     TEXT,
  gc_per_acre     DECIMAL(8,4) NOT NULL DEFAULT 100,  -- base points per verified acre
  verification_factor DECIMAL(5,4) DEFAULT 1.0,       -- multiplier 0–1
  gc_to_inr_rate  DECIMAL(8,4) DEFAULT 1.0,            -- 1 point = ₹1
  max_points_per_farmer_per_season INTEGER DEFAULT 5000,
  expiry_days     INTEGER DEFAULT 365,
  rounding_rule   VARCHAR(20) DEFAULT 'floor'          -- 'floor', 'ceil', 'round'
    CHECK (rounding_rule IN ('floor','ceil','round')),
  is_active       BOOLEAN DEFAULT FALSE,
  effective_from  TIMESTAMPTZ DEFAULT NOW(),
  effective_until TIMESTAMPTZ,
  created_by      UUID REFERENCES users(id),
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO gc_programme_rules
  (rule_version, description, gc_per_acre, verification_factor, gc_to_inr_rate, is_active)
VALUES
  ('v1.0',
   'Initial KrishiHub Reward Points programme. '
   'IMPORTANT: These are internal reward points, NOT government Green Credits or carbon credits.',
   100, 1.0, 1.0, TRUE)
ON CONFLICT (rule_version) DO NOTHING;

-- ───────────────────────────────────────────────────────────────────
-- 4. FARMER ACTIVITY CLAIMS (Green Credit earning events)
-- ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS gc_activity_claims (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id       UUID NOT NULL REFERENCES farmer_profiles(id) ON DELETE CASCADE,
  booking_id      UUID REFERENCES bookings(id) ON DELETE SET NULL,
  field_id        UUID REFERENCES farmer_fields(id) ON DELETE SET NULL,
  machine_id      UUID REFERENCES machines(id) ON DELETE SET NULL,
  activity_code   VARCHAR(50) REFERENCES gc_activity_catalogue(activity_code),
  programme_rule_id UUID REFERENCES gc_programme_rules(id),

  -- Claim details
  claim_status    VARCHAR(30) NOT NULL DEFAULT 'draft'
    CHECK (claim_status IN (
      'draft','submitted','under_review','more_evidence_required',
      'approved','rejected','reversed'
    )),
  claimed_acres   DECIMAL(8,2) NOT NULL,
  verified_acres  DECIMAL(8,2),
  activity_date   DATE NOT NULL,
  crop_season     VARCHAR(50),               -- e.g. 'Kharif 2026'
  crop_type       VARCHAR(50),
  operator_id     UUID REFERENCES users(id),

  -- Award
  points_awarded  INTEGER DEFAULT 0,
  co2_prevented   DECIMAL(10,4),
  straw_managed   DECIMAL(10,4),

  -- Reviewer
  reviewed_by     UUID REFERENCES users(id),
  reviewed_at     TIMESTAMPTZ,
  review_notes    TEXT,
  rejection_reason TEXT,

  -- Idempotency
  idempotency_key VARCHAR(255) UNIQUE,

  -- Timestamps
  submitted_at    TIMESTAMPTZ,
  approved_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gc_claims_farmer   ON gc_activity_claims(farmer_id);
CREATE INDEX IF NOT EXISTS idx_gc_claims_booking  ON gc_activity_claims(booking_id);
CREATE INDEX IF NOT EXISTS idx_gc_claims_status   ON gc_activity_claims(claim_status);
CREATE INDEX IF NOT EXISTS idx_gc_claims_date     ON gc_activity_claims(activity_date DESC);

-- ───────────────────────────────────────────────────────────────────
-- 5. EVIDENCE SUBMISSIONS
-- ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS gc_evidence (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id        UUID NOT NULL REFERENCES gc_activity_claims(id) ON DELETE CASCADE,
  booking_id      UUID REFERENCES bookings(id) ON DELETE SET NULL,
  farmer_id       UUID NOT NULL REFERENCES farmer_profiles(id) ON DELETE CASCADE,

  evidence_type   VARCHAR(50) NOT NULL
    CHECK (evidence_type IN (
      'GPS_FIELD_BOUNDARY','MACHINE_GPS_ROUTE','MACHINE_TELEMETRY',
      'OPERATOR_CONFIRMATION','GEO_TAGGED_PHOTO','SATELLITE_OBSERVATION',
      'FIELD_OFFICER_REPORT','OTHER'
    )),
  source_id       VARCHAR(255),    -- booking_id, proof_of_work id, sensor_log batch etc.
  upload_url      TEXT,            -- Supabase Storage URL
  file_name       VARCHAR(500),
  mime_type       VARCHAR(100),
  file_size_bytes INTEGER,

  -- Provenance  — MUST be honest
  data_origin     VARCHAR(30) NOT NULL DEFAULT 'self_reported'
    CHECK (data_origin IN (
      'machine_generated',   -- direct IoT sensor data
      'satellite_derived',   -- from satellite imagery
      'independently_verified', -- field officer / 3rd party
      'self_reported',       -- submitted by farmer
      'synthetic'            -- simulator / test data ONLY
    )),

  -- Verification
  verified_status VARCHAR(30) DEFAULT 'pending'
    CHECK (verified_status IN ('pending','verified','rejected','inconclusive')),
  verified_by     UUID REFERENCES users(id),
  verified_at     TIMESTAMPTZ,
  verifier_notes  TEXT,

  submitted_by    UUID REFERENCES users(id),
  submitted_at    TIMESTAMPTZ DEFAULT NOW(),
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gc_evidence_claim   ON gc_evidence(claim_id);
CREATE INDEX IF NOT EXISTS idx_gc_evidence_farmer  ON gc_evidence(farmer_id);
CREATE INDEX IF NOT EXISTS idx_gc_evidence_type    ON gc_evidence(evidence_type);

-- ───────────────────────────────────────────────────────────────────
-- 6. WALLET TRANSACTION LEDGER (single source of truth)
-- ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS gc_wallet_transactions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id       UUID NOT NULL REFERENCES farmer_profiles(id) ON DELETE CASCADE,
  transaction_type VARCHAR(20) NOT NULL
    CHECK (transaction_type IN ('EARN','REDEEM','EXPIRE','REVERSAL','ADJUSTMENT','RESERVE','RELEASE')),

  -- Amount (+ve = credit, -ve = debit)
  amount          INTEGER NOT NULL CHECK (amount != 0),

  -- Running balance after this transaction (maintained by trigger)
  balance_after   INTEGER NOT NULL DEFAULT 0,

  -- References
  claim_id        UUID REFERENCES gc_activity_claims(id) ON DELETE SET NULL,
  booking_id      UUID REFERENCES bookings(id) ON DELETE SET NULL,
  redemption_id   UUID,   -- FK added below
  programme_rule_id UUID REFERENCES gc_programme_rules(id),

  -- Idempotency — prevents double-credit
  idempotency_key VARCHAR(255) NOT NULL UNIQUE,

  description     TEXT,
  expiry_at       TIMESTAMPTZ,
  reversed_by     UUID,   -- points to another transaction_id
  created_by      UUID REFERENCES users(id),
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gc_wallet_farmer   ON gc_wallet_transactions(farmer_id);
CREATE INDEX IF NOT EXISTS idx_gc_wallet_type     ON gc_wallet_transactions(transaction_type);
CREATE INDEX IF NOT EXISTS idx_gc_wallet_created  ON gc_wallet_transactions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_gc_wallet_idem     ON gc_wallet_transactions(idempotency_key);

-- ───────────────────────────────────────────────────────────────────
-- 7. WALLET BALANCE (materialized per farmer for fast reads)
-- ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS gc_wallet_balance (
  farmer_id         UUID PRIMARY KEY REFERENCES farmer_profiles(id) ON DELETE CASCADE,
  available_points  INTEGER NOT NULL DEFAULT 0,  -- earned - redeemed - reserved - expired
  reserved_points   INTEGER NOT NULL DEFAULT 0,  -- held during checkout
  total_earned      INTEGER NOT NULL DEFAULT 0,
  total_redeemed    INTEGER NOT NULL DEFAULT 0,
  total_expired     INTEGER NOT NULL DEFAULT 0,
  total_reversed    INTEGER NOT NULL DEFAULT 0,
  updated_at        TIMESTAMPTZ DEFAULT NOW(),

  CONSTRAINT chk_available_non_negative CHECK (available_points >= 0),
  CONSTRAINT chk_reserved_non_negative  CHECK (reserved_points >= 0)
);

-- ───────────────────────────────────────────────────────────────────
-- 8. FUNCTION: Update wallet balance (called from app layer)
-- ───────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION gc_apply_transaction(
  p_farmer_id      UUID,
  p_type           VARCHAR(20),
  p_amount         INTEGER,
  p_idempotency    VARCHAR(255),
  p_description    TEXT DEFAULT NULL,
  p_claim_id       UUID DEFAULT NULL,
  p_booking_id     UUID DEFAULT NULL,
  p_rule_id        UUID DEFAULT NULL,
  p_created_by     UUID DEFAULT NULL,
  p_expiry_at      TIMESTAMPTZ DEFAULT NULL
) RETURNS gc_wallet_transactions AS $$
DECLARE
  v_tx   gc_wallet_transactions;
  v_bal  gc_wallet_balance;
  v_new_avail  INTEGER;
  v_new_reserved INTEGER;
BEGIN
  -- Idempotency: return existing if already processed
  SELECT * INTO v_tx FROM gc_wallet_transactions WHERE idempotency_key = p_idempotency;
  IF FOUND THEN RETURN v_tx; END IF;

  -- Get or create balance row
  INSERT INTO gc_wallet_balance (farmer_id)
    VALUES (p_farmer_id)
    ON CONFLICT (farmer_id) DO NOTHING;
  SELECT * INTO v_bal FROM gc_wallet_balance WHERE farmer_id = p_farmer_id FOR UPDATE;

  -- Compute new balances
  CASE p_type
    WHEN 'EARN' THEN
      v_new_avail   := v_bal.available_points + p_amount;
      v_new_reserved := v_bal.reserved_points;
    WHEN 'RESERVE' THEN
      IF v_bal.available_points < p_amount THEN
        RAISE EXCEPTION 'Insufficient balance for reserve: have %, need %',
          v_bal.available_points, p_amount;
      END IF;
      v_new_avail   := v_bal.available_points - p_amount;
      v_new_reserved := v_bal.reserved_points + p_amount;
    WHEN 'RELEASE' THEN
      v_new_avail   := v_bal.available_points + p_amount;
      v_new_reserved := GREATEST(0, v_bal.reserved_points - p_amount);
    WHEN 'REDEEM' THEN
      -- Redeem uses reserved points first
      IF v_bal.reserved_points < p_amount AND
         (v_bal.available_points + v_bal.reserved_points) < p_amount THEN
        RAISE EXCEPTION 'Insufficient total balance for redeem: avail=%, reserved=%, need %',
          v_bal.available_points, v_bal.reserved_points, p_amount;
      END IF;
      v_new_reserved := GREATEST(0, v_bal.reserved_points - p_amount);
      v_new_avail   := v_bal.available_points - GREATEST(0, p_amount - v_bal.reserved_points);
    WHEN 'REVERSAL', 'EXPIRE', 'ADJUSTMENT' THEN
      v_new_avail   := GREATEST(0, v_bal.available_points + p_amount); -- amount is -ve for debit
      v_new_reserved := v_bal.reserved_points;
    ELSE
      RAISE EXCEPTION 'Unknown transaction type: %', p_type;
  END CASE;

  -- Insert transaction
  INSERT INTO gc_wallet_transactions (
    farmer_id, transaction_type, amount, balance_after,
    claim_id, booking_id, programme_rule_id,
    idempotency_key, description, expiry_at, created_by
  ) VALUES (
    p_farmer_id, p_type, p_amount, v_new_avail,
    p_claim_id, p_booking_id, p_rule_id,
    p_idempotency, p_description, p_expiry_at, p_created_by
  ) RETURNING * INTO v_tx;

  -- Update balance
  UPDATE gc_wallet_balance SET
    available_points = v_new_avail,
    reserved_points  = v_new_reserved,
    total_earned     = CASE WHEN p_type = 'EARN'   THEN total_earned + p_amount ELSE total_earned END,
    total_redeemed   = CASE WHEN p_type = 'REDEEM' THEN total_redeemed + p_amount ELSE total_redeemed END,
    total_expired    = CASE WHEN p_type = 'EXPIRE' THEN total_expired + ABS(p_amount) ELSE total_expired END,
    total_reversed   = CASE WHEN p_type = 'REVERSAL' THEN total_reversed + ABS(p_amount) ELSE total_reversed END,
    updated_at       = NOW()
  WHERE farmer_id = p_farmer_id;

  RETURN v_tx;
END;
$$ LANGUAGE plpgsql;

-- ───────────────────────────────────────────────────────────────────
-- 9. PROVIDER PRICING (machine owner configures rates)
-- ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS machine_pricing (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  machine_id        UUID NOT NULL REFERENCES machines(id) ON DELETE CASCADE UNIQUE,
  rate_per_acre     DECIMAL(10,2),
  rate_per_hour     DECIMAL(10,2),
  rate_per_day      DECIMAL(10,2),
  rate_per_operation DECIMAL(10,2),
  tractor_included  BOOLEAN DEFAULT TRUE,
  operator_included BOOLEAN DEFAULT FALSE,
  fuel_included     BOOLEAN DEFAULT FALSE,
  transport_charge  DECIMAL(10,2) DEFAULT 0,
  additional_charges JSONB,       -- [{label, amount}]
  is_subsidised     BOOLEAN DEFAULT FALSE,
  subsidy_note      TEXT,
  pricing_note      TEXT,
  is_active         BOOLEAN DEFAULT TRUE,
  updated_by        UUID REFERENCES users(id),
  created_at        TIMESTAMPTZ DEFAULT NOW(),
  updated_at        TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_machine_pricing_machine ON machine_pricing(machine_id);

-- ───────────────────────────────────────────────────────────────────
-- 10. BOOKING PAYMENTS (dedicated payment tracking)
-- ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS booking_payments (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id        UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE UNIQUE,
  farmer_id         UUID NOT NULL REFERENCES farmer_profiles(id),
  provider_id       UUID REFERENCES users(id),

  -- Amounts
  base_amount       DECIMAL(12,2) NOT NULL DEFAULT 0,
  transport_charge  DECIMAL(10,2) DEFAULT 0,
  additional_charge DECIMAL(10,2) DEFAULT 0,
  gc_discount_value DECIMAL(10,2) DEFAULT 0,
  total_due         DECIMAL(12,2) NOT NULL DEFAULT 0,
  amount_paid       DECIMAL(12,2) DEFAULT 0,
  amount_outstanding DECIMAL(12,2) GENERATED ALWAYS AS (total_due - amount_paid) STORED,

  -- Status
  payment_status    VARCHAR(30) NOT NULL DEFAULT 'unpaid'
    CHECK (payment_status IN (
      'not_required','unpaid','payment_pending','paid',
      'partially_paid','refund_pending','refunded','failed'
    )),

  -- Method (no fake gateway — real methods only)
  payment_method    VARCHAR(50)
    CHECK (payment_method IN ('cash','upi','subsidised','other', NULL)),
  payment_reference VARCHAR(255),
  paid_to_provider  BOOLEAN DEFAULT FALSE,
  provider_confirmed BOOLEAN DEFAULT FALSE,
  provider_confirmed_at TIMESTAMPTZ,
  payment_note      TEXT,

  -- Green Credits applied
  gc_reserved       INTEGER DEFAULT 0,
  gc_redeemed       INTEGER DEFAULT 0,
  gc_wallet_tx_id   UUID REFERENCES gc_wallet_transactions(id),

  created_at        TIMESTAMPTZ DEFAULT NOW(),
  updated_at        TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_booking_payments_booking ON booking_payments(booking_id);
CREATE INDEX IF NOT EXISTS idx_booking_payments_farmer  ON booking_payments(farmer_id);
CREATE INDEX IF NOT EXISTS idx_booking_payments_status  ON booking_payments(payment_status);

-- ───────────────────────────────────────────────────────────────────
-- 11. REWARD MARKETPLACE (admin-configurable)
-- ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS gc_reward_catalogue (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reward_code     VARCHAR(50) UNIQUE NOT NULL,
  reward_name     VARCHAR(200) NOT NULL,
  description     TEXT,
  category        VARCHAR(50)        -- 'booking_discount','input_voucher','seed','maintenance','spare_parts'
    CHECK (category IN (
      'booking_discount','input_voucher','seed_voucher',
      'soil_testing','maintenance_discount','spare_parts','other'
    )),
  partner_name    VARCHAR(200),
  points_required INTEGER NOT NULL,
  discount_value  DECIMAL(10,2),     -- ₹ value or % discount
  discount_type   VARCHAR(10) DEFAULT 'flat' CHECK (discount_type IN ('flat','percent')),
  stock_available INTEGER,           -- NULL = unlimited
  max_per_farmer  INTEGER DEFAULT 1,
  valid_from      TIMESTAMPTZ DEFAULT NOW(),
  valid_until     TIMESTAMPTZ,
  redemption_conditions TEXT,
  is_active       BOOLEAN DEFAULT TRUE,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO gc_reward_catalogue
  (reward_code, reward_name, category, points_required, discount_value, discount_type)
VALUES
  ('BOOKING_DISC_200','₹200 off next machine booking','booking_discount',200,200,'flat'),
  ('UREA_DISC_300','₹300 off Urea (50 kg bag)','input_voucher',80,300,'flat'),
  ('DAP_DISC_400','₹400 off DAP (50 kg bag)','input_voucher',100,400,'flat'),
  ('SEEDS_DISC_200','₹200 off wheat seeds (10 kg)','seed_voucher',60,200,'flat'),
  ('SOIL_TEST_FREE','Free soil testing (1 sample)','soil_testing',150,500,'flat'),
  ('MAINT_10PCT','10% off machinery maintenance','maintenance_discount',120,10,'percent'),
  ('PARTS_15PCT','15% off spare parts','spare_parts',200,15,'percent')
ON CONFLICT (reward_code) DO NOTHING;

-- ───────────────────────────────────────────────────────────────────
-- 12. REDEMPTIONS
-- ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS gc_redemptions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id       UUID NOT NULL REFERENCES farmer_profiles(id) ON DELETE CASCADE,
  reward_id       UUID NOT NULL REFERENCES gc_reward_catalogue(id),
  booking_id      UUID REFERENCES bookings(id) ON DELETE SET NULL,
  wallet_tx_id    UUID REFERENCES gc_wallet_transactions(id),

  points_redeemed INTEGER NOT NULL,
  discount_value  DECIMAL(10,2),
  redemption_code VARCHAR(50) UNIQUE,  -- generated code for partner

  status          VARCHAR(30) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','reserved','confirmed','fulfilled','cancelled','reversed')),

  idempotency_key VARCHAR(255) UNIQUE,
  fulfilled_by    UUID REFERENCES users(id),
  fulfilled_at    TIMESTAMPTZ,
  cancellation_reason TEXT,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gc_redemptions_farmer ON gc_redemptions(farmer_id);
CREATE INDEX IF NOT EXISTS idx_gc_redemptions_status ON gc_redemptions(status);

-- Back-fill FK in wallet_transactions
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='gc_wallet_transactions' AND column_name='redemption_id') THEN
    ALTER TABLE gc_wallet_transactions ADD COLUMN redemption_id UUID REFERENCES gc_redemptions(id) ON DELETE SET NULL;
  END IF;
END $$;

-- ───────────────────────────────────────────────────────────────────
-- 13. ANOMALY / FRAUD FLAGS (for claims review)
-- ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS gc_claim_flags (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id    UUID NOT NULL REFERENCES gc_activity_claims(id) ON DELETE CASCADE,
  flag_type   VARCHAR(50) NOT NULL
    CHECK (flag_type IN (
      'duplicate_claim','overlapping_field','acreage_exceeds_field',
      'route_outside_field','date_mismatch','missing_evidence',
      'identical_telemetry','unusual_repeat','other'
    )),
  flag_detail TEXT,
  severity    VARCHAR(20) DEFAULT 'medium' CHECK (severity IN ('low','medium','high','critical')),
  auto_flagged BOOLEAN DEFAULT TRUE,
  resolved    BOOLEAN DEFAULT FALSE,
  resolved_by UUID REFERENCES users(id),
  resolved_at TIMESTAMPTZ,
  resolution_note TEXT,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gc_flags_claim    ON gc_claim_flags(claim_id);
CREATE INDEX IF NOT EXISTS idx_gc_flags_resolved ON gc_claim_flags(resolved);

-- ───────────────────────────────────────────────────────────────────
-- 14. AUDIT LOG (immutable)
-- ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS gc_audit_log (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type VARCHAR(50) NOT NULL,   -- 'claim','wallet','redemption','rule','catalogue'
  entity_id   UUID NOT NULL,
  action      VARCHAR(50) NOT NULL,   -- 'created','updated','approved','rejected','reversed'
  actor_id    UUID REFERENCES users(id),
  actor_role  VARCHAR(30),
  old_data    JSONB,
  new_data    JSONB,
  ip_address  VARCHAR(45),
  user_agent  TEXT,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gc_audit_entity  ON gc_audit_log(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_gc_audit_actor   ON gc_audit_log(actor_id);
CREATE INDEX IF NOT EXISTS idx_gc_audit_created ON gc_audit_log(created_at DESC);

-- ───────────────────────────────────────────────────────────────────
-- 15. ENVIRONMENTAL PROJECT TRACKING (future official projects)
-- ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS gc_environmental_projects (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_ref     VARCHAR(100) UNIQUE,       -- official registration number if any
  project_name    VARCHAR(300) NOT NULL,
  programme_name  VARCHAR(200),              -- e.g. 'Govt. of India Green Credit Programme'
  methodology     VARCHAR(200),
  methodology_version VARCHAR(20),
  status          VARCHAR(30) DEFAULT 'planning'
    CHECK (status IN ('planning','registered','active','verification','issued','closed')),
  project_boundary JSONB,
  description     TEXT,
  disclaimer      TEXT DEFAULT 'This is a preparedness record only. KrishiHub does not issue government Green Credits or carbon credits.',
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ───────────────────────────────────────────────────────────────────
-- 16. ROW LEVEL SECURITY (enable on all new tables)
-- ───────────────────────────────────────────────────────────────────
ALTER TABLE gc_activity_catalogue     ENABLE ROW LEVEL SECURITY;
ALTER TABLE gc_programme_rules        ENABLE ROW LEVEL SECURITY;
ALTER TABLE gc_activity_claims        ENABLE ROW LEVEL SECURITY;
ALTER TABLE gc_evidence               ENABLE ROW LEVEL SECURITY;
ALTER TABLE gc_wallet_transactions    ENABLE ROW LEVEL SECURITY;
ALTER TABLE gc_wallet_balance         ENABLE ROW LEVEL SECURITY;
ALTER TABLE machine_pricing           ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_payments          ENABLE ROW LEVEL SECURITY;
ALTER TABLE gc_reward_catalogue       ENABLE ROW LEVEL SECURITY;
ALTER TABLE gc_redemptions            ENABLE ROW LEVEL SECURITY;
ALTER TABLE gc_claim_flags            ENABLE ROW LEVEL SECURITY;
ALTER TABLE gc_audit_log              ENABLE ROW LEVEL SECURITY;
ALTER TABLE gc_environmental_projects ENABLE ROW LEVEL SECURITY;

-- Public read policies (everyone can see catalogue and reward options)
CREATE POLICY "Public read activity catalogue"  ON gc_activity_catalogue  FOR SELECT USING (is_active = TRUE);
CREATE POLICY "Public read reward catalogue"    ON gc_reward_catalogue    FOR SELECT USING (is_active = TRUE);
CREATE POLICY "Public read programme rules"     ON gc_programme_rules     FOR SELECT USING (is_active = TRUE);

-- Farmers read their own data only
CREATE POLICY "Farmers read own claims"      ON gc_activity_claims     FOR SELECT USING (auth.uid()::text IN (SELECT u.clerk_id FROM users u JOIN farmer_profiles fp ON u.id=fp.user_id WHERE fp.id = farmer_id));
CREATE POLICY "Farmers read own wallet"      ON gc_wallet_transactions  FOR SELECT USING (auth.uid()::text IN (SELECT u.clerk_id FROM users u JOIN farmer_profiles fp ON u.id=fp.user_id WHERE fp.id = farmer_id));
CREATE POLICY "Farmers read own balance"     ON gc_wallet_balance       FOR SELECT USING (auth.uid()::text IN (SELECT u.clerk_id FROM users u JOIN farmer_profiles fp ON u.id=fp.user_id WHERE fp.id = farmer_id));
CREATE POLICY "Farmers read own redemptions" ON gc_redemptions          FOR SELECT USING (auth.uid()::text IN (SELECT u.clerk_id FROM users u JOIN farmer_profiles fp ON u.id=fp.user_id WHERE fp.id = farmer_id));
CREATE POLICY "Farmers read own payments"    ON booking_payments        FOR SELECT USING (auth.uid()::text IN (SELECT u.clerk_id FROM users u JOIN farmer_profiles fp ON u.id=fp.user_id WHERE fp.id = farmer_id));

-- Admins full access (service_role bypasses RLS; this is for ANON/AUTHENTICATED roles)
CREATE POLICY "Admin full access claims"     ON gc_activity_claims     FOR ALL USING (auth.uid()::text IN (SELECT clerk_id FROM users WHERE role='admin'));
CREATE POLICY "Admin full access wallet"     ON gc_wallet_transactions  FOR ALL USING (auth.uid()::text IN (SELECT clerk_id FROM users WHERE role='admin'));
CREATE POLICY "Admin full access catalogue"  ON gc_activity_catalogue  FOR ALL USING (auth.uid()::text IN (SELECT clerk_id FROM users WHERE role='admin'));
CREATE POLICY "Admin full access rules"      ON gc_programme_rules     FOR ALL USING (auth.uid()::text IN (SELECT clerk_id FROM users WHERE role='admin'));
CREATE POLICY "Admin full access flags"      ON gc_claim_flags         FOR ALL USING (auth.uid()::text IN (SELECT clerk_id FROM users WHERE role='admin'));
CREATE POLICY "Admin read audit"             ON gc_audit_log           FOR SELECT USING (auth.uid()::text IN (SELECT clerk_id FROM users WHERE role='admin'));

-- ───────────────────────────────────────────────────────────────────
-- 17. HELPER VIEW: Farmer wallet summary
-- ───────────────────────────────────────────────────────────────────
CREATE OR REPLACE VIEW v_farmer_wallet AS
SELECT
  fp.id              AS farmer_id,
  fp.full_name,
  fp.phone,
  fp.district,
  fp.state,
  COALESCE(wb.available_points, 0)  AS available_points,
  COALESCE(wb.reserved_points, 0)   AS reserved_points,
  COALESCE(wb.total_earned, 0)      AS total_earned,
  COALESCE(wb.total_redeemed, 0)    AS total_redeemed,
  COALESCE(wb.total_expired, 0)     AS total_expired,
  COALESCE(fgc.co2_prevented, 0)    AS co2_prevented,
  COALESCE(fgc.total_straw_managed, 0) AS straw_managed,
  COALESCE(fgc.tier, 'bronze')      AS tier,
  wb.updated_at                     AS wallet_updated_at
FROM farmer_profiles fp
LEFT JOIN gc_wallet_balance wb    ON wb.farmer_id = fp.id
LEFT JOIN farmer_green_certification fgc ON fgc.farmer_id = fp.id AND fgc.is_active = TRUE;

-- ───────────────────────────────────────────────────────────────────
-- 18. HELPER VIEW: Admin verification queue
-- ───────────────────────────────────────────────────────────────────
CREATE OR REPLACE VIEW v_verification_queue AS
SELECT
  c.id              AS claim_id,
  c.claim_status,
  c.activity_code,
  c.claimed_acres,
  c.verified_acres,
  c.activity_date,
  c.created_at      AS submitted_at,
  fp.full_name      AS farmer_name,
  fp.phone          AS farmer_phone,
  fp.district,
  fp.state,
  ff.name           AS field_name,
  ff.area_acres     AS field_registered_acres,
  b.id              AS booking_id,
  m.name            AS machine_name,
  m.type            AS machine_type,
  COUNT(e.id)       AS evidence_count,
  COUNT(f.id)       AS flag_count
FROM gc_activity_claims c
JOIN farmer_profiles fp ON fp.id = c.farmer_id
LEFT JOIN farmer_fields ff ON ff.id = c.field_id
LEFT JOIN bookings b ON b.id = c.booking_id
LEFT JOIN machines m ON m.id = c.machine_id
LEFT JOIN gc_evidence e ON e.claim_id = c.id
LEFT JOIN gc_claim_flags f ON f.claim_id = c.id AND f.resolved = FALSE
WHERE c.claim_status IN ('submitted','under_review','more_evidence_required')
GROUP BY c.id, fp.full_name, fp.phone, fp.district, fp.state,
         ff.name, ff.area_acres, b.id, m.name, m.type
ORDER BY c.created_at ASC;

COMMENT ON TABLE gc_activity_catalogue  IS 'Admin-configurable CRM activity types with reward rates';
COMMENT ON TABLE gc_programme_rules     IS 'Versioned programme rules — stored with every award for reproducibility';
COMMENT ON TABLE gc_activity_claims     IS 'Farmer claims for verified sustainable activities';
COMMENT ON TABLE gc_evidence            IS 'Evidence submitted to support activity claims';
COMMENT ON TABLE gc_wallet_transactions IS 'Immutable ledger — single source of truth for all credit movements';
COMMENT ON TABLE gc_wallet_balance      IS 'Materialised balance per farmer — maintained by gc_apply_transaction()';
COMMENT ON TABLE booking_payments       IS 'Payment records linked to bookings — no fake gateway';
COMMENT ON TABLE gc_reward_catalogue    IS 'Admin-configurable redemption options';
COMMENT ON TABLE gc_redemptions         IS 'Redemption records with partner fulfillment tracking';
COMMENT ON TABLE gc_claim_flags         IS 'Anomaly/fraud flags on claims — for human review only';
COMMENT ON TABLE gc_audit_log           IS 'Immutable audit trail — never delete';
COMMENT ON TABLE gc_environmental_projects IS 'Future official project readiness records — KrishiHub does NOT issue govt. credits';
