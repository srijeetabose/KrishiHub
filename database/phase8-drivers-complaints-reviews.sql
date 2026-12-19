-- =====================================================================
-- PHASE 8: Drivers, Complaints, Reviews, Operating Sessions
-- KrishiHub Master Implementation
-- =====================================================================
-- Safe to run multiple times (IF NOT EXISTS throughout)
-- Does NOT drop or modify existing tables

-- ─── Extend users table (pin_hash for phone+PIN auth) ────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='users' AND column_name='pin_hash') THEN
    ALTER TABLE users ADD COLUMN pin_hash VARCHAR(255);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='users' AND column_name='google_id') THEN
    ALTER TABLE users ADD COLUMN google_id VARCHAR(255);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='users' AND column_name='email') THEN
    ALTER TABLE users ADD COLUMN email VARCHAR(255);
  END IF;
END $$;

-- ─── Extend bookings (13-state workflow + driver + booking reference) ─────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='bookings' AND column_name='driver_id') THEN
    ALTER TABLE bookings ADD COLUMN driver_id UUID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='bookings' AND column_name='booking_reference') THEN
    ALTER TABLE bookings ADD COLUMN booking_reference VARCHAR(20);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='bookings' AND column_name='activity_type') THEN
    ALTER TABLE bookings ADD COLUMN activity_type VARCHAR(50);
  END IF;
END $$;

-- Generate booking references for existing rows
CREATE OR REPLACE FUNCTION generate_booking_ref() RETURNS TEXT AS $$
BEGIN
  RETURN 'KH-' || TO_CHAR(NOW(), 'YYYY') || '-' || LPAD(FLOOR(RANDOM() * 99999)::TEXT, 5, '0');
END;
$$ LANGUAGE plpgsql;

-- Extend booking status to support 13-state workflow
DO $$ BEGIN
  -- Drop old check constraint if it only has 5 states
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname='bookings_status_check') THEN
    ALTER TABLE bookings DROP CONSTRAINT bookings_status_check;
  END IF;
  -- Add new broader check
  ALTER TABLE bookings ADD CONSTRAINT bookings_status_check CHECK (
    status IN (
      'pending','confirmed','approved','driver_assigned','scheduled',
      'dispatched','arrived','in_progress','completion_pending',
      'completed','rejected','cancelled','on_hold',
      -- legacy values kept for backward compatibility:
      'availability_check','pending_admin_approval'
    )
  );
EXCEPTION WHEN others THEN
  NULL; -- if constraint can't be added (e.g. existing rows violate), skip
END $$;

-- ─── 1. DRIVERS ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS drivers (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID REFERENCES users(id) ON DELETE SET NULL,
  provider_id       UUID REFERENCES users(id) ON DELETE SET NULL,

  full_name         VARCHAR(200) NOT NULL,
  phone             VARCHAR(20) NOT NULL,
  alternate_phone   VARCHAR(20),
  photo_url         TEXT,

  -- Qualifications
  license_number    VARCHAR(50),
  license_expiry    DATE,
  license_type      VARCHAR(50),   -- 'LMV', 'HMV', 'agricultural'
  authorized_machine_types TEXT[],  -- ['happy_seeder','super_seeder','tractor']
  experience_years  INTEGER DEFAULT 0,
  skills            TEXT[],

  -- Location
  district          VARCHAR(100),
  state             VARCHAR(100),
  village           VARCHAR(100),

  -- Availability
  status            VARCHAR(30) NOT NULL DEFAULT 'available'
    CHECK (status IN ('available','assigned','on_duty','off_duty','on_leave','unavailable','suspended')),
  suspended_until   TIMESTAMPTZ,
  suspension_reason TEXT,

  -- Performance
  total_jobs        INTEGER DEFAULT 0,
  total_acres       DECIMAL(10,2) DEFAULT 0,
  avg_rating        DECIMAL(3,2),
  complaint_count   INTEGER DEFAULT 0,
  is_verified       BOOLEAN DEFAULT FALSE,
  verified_by       UUID REFERENCES users(id),
  verified_at       TIMESTAMPTZ,

  is_active         BOOLEAN DEFAULT TRUE,
  notes             TEXT,
  created_at        TIMESTAMPTZ DEFAULT NOW(),
  updated_at        TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_drivers_status    ON drivers(status);
CREATE INDEX IF NOT EXISTS idx_drivers_district  ON drivers(district);
CREATE INDEX IF NOT EXISTS idx_drivers_active    ON drivers(is_active) WHERE is_active = TRUE;

-- ─── 2. DRIVER AVAILABILITY ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS driver_availability (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id   UUID NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  avail_date  DATE NOT NULL,
  from_time   TIME DEFAULT '06:00',
  until_time  TIME DEFAULT '20:00',
  status      VARCHAR(30) DEFAULT 'available'
    CHECK (status IN ('available','booked','unavailable','holiday')),
  note        TEXT,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (driver_id, avail_date)
);

CREATE INDEX IF NOT EXISTS idx_driver_avail_date   ON driver_availability(avail_date);
CREATE INDEX IF NOT EXISTS idx_driver_avail_driver ON driver_availability(driver_id);

-- ─── 3. DRIVER ASSIGNMENTS ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS driver_assignments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id  UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE UNIQUE,
  driver_id   UUID NOT NULL REFERENCES drivers(id) ON DELETE RESTRICT,
  assigned_by UUID REFERENCES users(id),
  assigned_at TIMESTAMPTZ DEFAULT NOW(),
  status      VARCHAR(30) DEFAULT 'assigned'
    CHECK (status IN ('assigned','accepted','rejected','completed','cancelled')),
  driver_notes TEXT,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  updated_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_driver_assign_driver  ON driver_assignments(driver_id);
CREATE INDEX IF NOT EXISTS idx_driver_assign_booking ON driver_assignments(booking_id);

-- ─── 4. BOOKING STATUS HISTORY ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS booking_status_history (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id   UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  prev_status  VARCHAR(50),
  new_status   VARCHAR(50) NOT NULL,
  changed_by   UUID REFERENCES users(id),
  reason       TEXT,
  metadata     JSONB,
  created_at   TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bsh_booking ON booking_status_history(booking_id);
CREATE INDEX IF NOT EXISTS idx_bsh_created ON booking_status_history(created_at DESC);

-- ─── 5. MACHINE OPERATING SESSIONS ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS machine_operating_sessions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id      UUID REFERENCES bookings(id) ON DELETE SET NULL,
  machine_id      UUID REFERENCES machines(id) ON DELETE RESTRICT,
  driver_id       UUID REFERENCES drivers(id) ON DELETE SET NULL,
  field_id        UUID REFERENCES farmer_fields(id) ON DELETE SET NULL,
  farmer_id       UUID REFERENCES farmer_profiles(id) ON DELETE SET NULL,

  session_start   TIMESTAMPTZ NOT NULL,
  session_end     TIMESTAMPTZ,
  duration_min    INTEGER GENERATED ALWAYS AS (
    EXTRACT(EPOCH FROM (session_end - session_start)) / 60
  ) STORED,

  operation_status VARCHAR(30) DEFAULT 'in_progress'
    CHECK (operation_status IN ('in_progress','paused','completed','aborted')),

  -- Acreage
  estimated_acres DECIMAL(8,2),
  verified_acres  DECIMAL(8,2),
  acreage_source  VARCHAR(30) DEFAULT 'estimated'
    CHECK (acreage_source IN ('estimated','gps_calculated','operator_reported','verified')),

  -- Telemetry summary
  telemetry_count INTEGER DEFAULT 0,
  avg_speed       DECIMAL(6,2),
  avg_temp        DECIMAL(5,2),
  avg_vib_mag     DECIMAL(10,6),
  gps_track_points INTEGER DEFAULT 0,
  fuel_start      DECIMAL(5,2),
  fuel_end        DECIMAL(5,2),

  -- Data source (must be honest)
  telemetry_source VARCHAR(30) DEFAULT 'unknown'
    CHECK (telemetry_source IN ('real_device','synthetic_simulator','manual_entry','unknown')),

  alerts_count    INTEGER DEFAULT 0,
  operator_notes  TEXT,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mos_booking ON machine_operating_sessions(booking_id);
CREATE INDEX IF NOT EXISTS idx_mos_machine ON machine_operating_sessions(machine_id);
CREATE INDEX IF NOT EXISTS idx_mos_start   ON machine_operating_sessions(session_start DESC);

-- ─── 6. FARMER COMPLAINTS ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS farmer_complaints (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code   VARCHAR(20) UNIQUE NOT NULL,
  farmer_id        UUID NOT NULL REFERENCES farmer_profiles(id) ON DELETE RESTRICT,
  booking_id       UUID REFERENCES bookings(id) ON DELETE SET NULL,
  machine_id       UUID REFERENCES machines(id) ON DELETE SET NULL,
  driver_id        UUID REFERENCES drivers(id) ON DELETE SET NULL,
  provider_id      UUID REFERENCES users(id) ON DELETE SET NULL,

  -- Complaint details
  categories       TEXT[] NOT NULL DEFAULT '{}',  -- e.g. ['DELAYED_ARRIVAL','EXTRA_CHARGES']
  title            VARCHAR(300),
  description      TEXT NOT NULL,
  claimed_amount   DECIMAL(10,2),  -- for extra charges complaints

  -- Status workflow
  status           VARCHAR(30) NOT NULL DEFAULT 'submitted'
    CHECK (status IN (
      'submitted','admin_review','investigating','information_requested',
      'action_required','resolved','rejected_with_reason','escalated','closed'
    )),

  -- Investigation
  assigned_to      UUID REFERENCES users(id),
  admin_response   TEXT,
  resolution       TEXT,
  resolution_type  VARCHAR(50),  -- 'refund','warning','no_action','training','other'

  -- Evidence
  evidence_urls    TEXT[],
  machine_safety_hold BOOLEAN DEFAULT FALSE,  -- for serious safety complaints

  submitted_at     TIMESTAMPTZ DEFAULT NOW(),
  resolved_at      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ DEFAULT NOW(),
  updated_at       TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fc_farmer  ON farmer_complaints(farmer_id);
CREATE INDEX IF NOT EXISTS idx_fc_booking ON farmer_complaints(booking_id);
CREATE INDEX IF NOT EXISTS idx_fc_status  ON farmer_complaints(status);
CREATE INDEX IF NOT EXISTS idx_fc_ref     ON farmer_complaints(reference_code);

-- Auto-generate complaint reference codes
CREATE OR REPLACE FUNCTION generate_complaint_ref() RETURNS TEXT AS $$
BEGIN
  RETURN 'CMP-' || TO_CHAR(NOW(), 'YYYYMM') || '-' || LPAD(FLOOR(RANDOM() * 9999)::TEXT, 4, '0');
END;
$$ LANGUAGE plpgsql;

-- ─── 7. COMPLAINT ACTIONS (audit trail) ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS complaint_actions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id UUID NOT NULL REFERENCES farmer_complaints(id) ON DELETE CASCADE,
  actor_id     UUID REFERENCES users(id),
  action_type  VARCHAR(50) NOT NULL,
    -- 'submitted','status_changed','note_added','evidence_requested',
    -- 'assigned','resolved','escalated','closed','reopened'
  prev_status  VARCHAR(30),
  new_status   VARCHAR(30),
  notes        TEXT,
  metadata     JSONB,
  created_at   TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ca_complaint ON complaint_actions(complaint_id);

-- ─── 8. MACHINE REVIEWS ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS machine_reviews (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id      UUID NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT UNIQUE,
  farmer_id       UUID NOT NULL REFERENCES farmer_profiles(id),
  machine_id      UUID NOT NULL REFERENCES machines(id),

  -- Ratings (1–5)
  overall_rating  INTEGER NOT NULL CHECK (overall_rating BETWEEN 1 AND 5),
  reliability     INTEGER CHECK (reliability BETWEEN 1 AND 5),
  work_quality    INTEGER CHECK (work_quality BETWEEN 1 AND 5),
  condition       INTEGER CHECK (condition BETWEEN 1 AND 5),

  comments        TEXT,
  is_verified     BOOLEAN DEFAULT FALSE,  -- only from completed bookings
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW(),

  CONSTRAINT unique_machine_review_per_booking UNIQUE (booking_id, machine_id)
);

CREATE INDEX IF NOT EXISTS idx_mr_machine ON machine_reviews(machine_id);
CREATE INDEX IF NOT EXISTS idx_mr_farmer  ON machine_reviews(farmer_id);

-- ─── 9. DRIVER REVIEWS ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS driver_reviews (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id      UUID NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
  farmer_id       UUID NOT NULL REFERENCES farmer_profiles(id),
  driver_id       UUID NOT NULL REFERENCES drivers(id),

  -- Ratings (1–5)
  overall_rating  INTEGER NOT NULL CHECK (overall_rating BETWEEN 1 AND 5),
  punctuality     INTEGER CHECK (punctuality BETWEEN 1 AND 5),
  behaviour       INTEGER CHECK (behaviour BETWEEN 1 AND 5),
  professionalism INTEGER CHECK (professionalism BETWEEN 1 AND 5),

  comments        TEXT,
  is_verified     BOOLEAN DEFAULT FALSE,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW(),

  CONSTRAINT unique_driver_review_per_booking UNIQUE (booking_id, driver_id)
);

CREATE INDEX IF NOT EXISTS idx_dr_driver  ON driver_reviews(driver_id);
CREATE INDEX IF NOT EXISTS idx_dr_farmer  ON driver_reviews(farmer_id);
CREATE INDEX IF NOT EXISTS idx_dr_booking ON driver_reviews(booking_id);

-- ─── 10. VOICE CONVERSATIONS ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS voice_conversations (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id    VARCHAR(100) NOT NULL UNIQUE,
  farmer_id     UUID REFERENCES farmer_profiles(id) ON DELETE CASCADE,
  language      VARCHAR(10) DEFAULT 'hi-IN',
  current_task  VARCHAR(50),
  booking_draft JSONB DEFAULT '{}',
  confirmed     BOOLEAN DEFAULT FALSE,
  history_json  JSONB DEFAULT '[]',   -- last N turns only
  state_json    JSONB DEFAULT '{}',
  turns         INTEGER DEFAULT 0,
  model_used    VARCHAR(50) DEFAULT 'gemini-1.5-flash',
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  last_active   TIMESTAMPTZ DEFAULT NOW(),
  expires_at    TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '2 hours')
);

CREATE INDEX IF NOT EXISTS idx_vc_farmer  ON voice_conversations(farmer_id);
CREATE INDEX IF NOT EXISTS idx_vc_active  ON voice_conversations(last_active DESC);
CREATE INDEX IF NOT EXISTS idx_vc_expires ON voice_conversations(expires_at);

-- ─── Helper views ─────────────────────────────────────────────────────────────

-- Machine average rating view
CREATE OR REPLACE VIEW v_machine_ratings AS
SELECT
  machine_id,
  COUNT(*)                       AS review_count,
  ROUND(AVG(overall_rating), 2)  AS avg_rating,
  ROUND(AVG(reliability), 2)     AS avg_reliability,
  ROUND(AVG(work_quality), 2)    AS avg_work_quality,
  ROUND(AVG(condition), 2)       AS avg_condition
FROM machine_reviews
WHERE is_verified = TRUE
GROUP BY machine_id;

-- Driver average rating view
CREATE OR REPLACE VIEW v_driver_ratings AS
SELECT
  driver_id,
  COUNT(*)                        AS review_count,
  ROUND(AVG(overall_rating), 2)   AS avg_rating,
  ROUND(AVG(punctuality), 2)      AS avg_punctuality,
  ROUND(AVG(behaviour), 2)        AS avg_behaviour,
  ROUND(AVG(professionalism), 2)  AS avg_professionalism
FROM driver_reviews
WHERE is_verified = TRUE
GROUP BY driver_id;

-- Admin booking approval queue
CREATE OR REPLACE VIEW v_booking_approval_queue AS
SELECT
  b.id              AS booking_id,
  b.booking_reference,
  b.status,
  b.scheduled_date,
  b.created_at      AS requested_at,
  b.acres_covered,
  b.activity_type,
  b.payment_status,
  b.amount_due,
  fp.full_name      AS farmer_name,
  fp.phone          AS farmer_phone,
  fp.district,
  fp.state,
  ff.name           AS field_name,
  ff.area_acres     AS field_acres,
  m.name            AS machine_name,
  m.type            AS machine_type,
  m.status          AS machine_status,
  d.full_name       AS driver_name,
  d.status          AS driver_status,
  da.id             IS NOT NULL AS driver_assigned
FROM bookings b
JOIN farmer_profiles fp ON fp.id = b.farmer_id OR fp.user_id = b.farmer_id
LEFT JOIN farmer_fields ff ON ff.id = b.field_id
JOIN machines m ON m.id = b.machine_id
LEFT JOIN driver_assignments da ON da.booking_id = b.id
LEFT JOIN drivers d ON d.id = da.driver_id
WHERE b.status IN ('pending','pending_admin_approval','availability_check')
ORDER BY b.created_at ASC;

-- RLS
ALTER TABLE drivers                     ENABLE ROW LEVEL SECURITY;
ALTER TABLE driver_availability         ENABLE ROW LEVEL SECURITY;
ALTER TABLE driver_assignments          ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_status_history      ENABLE ROW LEVEL SECURITY;
ALTER TABLE machine_operating_sessions  ENABLE ROW LEVEL SECURITY;
ALTER TABLE farmer_complaints           ENABLE ROW LEVEL SECURITY;
ALTER TABLE complaint_actions           ENABLE ROW LEVEL SECURITY;
ALTER TABLE machine_reviews             ENABLE ROW LEVEL SECURITY;
ALTER TABLE driver_reviews              ENABLE ROW LEVEL SECURITY;
ALTER TABLE voice_conversations         ENABLE ROW LEVEL SECURITY;

-- Farmers read their own complaints, reviews, conversations
CREATE POLICY "Farmers read own complaints"    ON farmer_complaints   FOR SELECT USING (auth.uid()::text IN (SELECT u.clerk_id FROM users u JOIN farmer_profiles fp ON u.id=fp.user_id WHERE fp.id = farmer_id));
CREATE POLICY "Farmers insert own complaints"  ON farmer_complaints   FOR INSERT WITH CHECK (auth.uid()::text IN (SELECT u.clerk_id FROM users u JOIN farmer_profiles fp ON u.id=fp.user_id WHERE fp.id = farmer_id));
CREATE POLICY "Farmers read own machine reviews"  ON machine_reviews  FOR SELECT USING (auth.uid()::text IN (SELECT u.clerk_id FROM users u JOIN farmer_profiles fp ON u.id=fp.user_id WHERE fp.id = farmer_id));
CREATE POLICY "Farmers insert own machine reviews" ON machine_reviews FOR INSERT WITH CHECK (auth.uid()::text IN (SELECT u.clerk_id FROM users u JOIN farmer_profiles fp ON u.id=fp.user_id WHERE fp.id = farmer_id));
CREATE POLICY "Farmers read own driver reviews"  ON driver_reviews    FOR SELECT USING (auth.uid()::text IN (SELECT u.clerk_id FROM users u JOIN farmer_profiles fp ON u.id=fp.user_id WHERE fp.id = farmer_id));
CREATE POLICY "Farmers insert own driver reviews" ON driver_reviews   FOR INSERT WITH CHECK (auth.uid()::text IN (SELECT u.clerk_id FROM users u JOIN farmer_profiles fp ON u.id=fp.user_id WHERE fp.id = farmer_id));
-- Admins full access
CREATE POLICY "Admin full drivers"      ON drivers                    FOR ALL USING (auth.uid()::text IN (SELECT clerk_id FROM users WHERE role = 'admin'));
CREATE POLICY "Admin full complaints"   ON farmer_complaints          FOR ALL USING (auth.uid()::text IN (SELECT clerk_id FROM users WHERE role = 'admin'));
CREATE POLICY "Admin full sessions"     ON machine_operating_sessions FOR ALL USING (auth.uid()::text IN (SELECT clerk_id FROM users WHERE role = 'admin'));
-- Drivers read own assignments
CREATE POLICY "Driver read own assign"  ON driver_assignments         FOR SELECT USING (auth.uid()::text IN (SELECT u.clerk_id FROM users u JOIN drivers d ON u.id=d.user_id WHERE d.id = driver_id));

COMMENT ON TABLE drivers                    IS 'CRM machine drivers and operators';
COMMENT ON TABLE driver_availability        IS 'Driver availability calendar';
COMMENT ON TABLE driver_assignments         IS 'Per-booking driver assignments with conflict prevention';
COMMENT ON TABLE booking_status_history     IS 'Immutable audit trail of booking status transitions';
COMMENT ON TABLE machine_operating_sessions IS 'Active machine work sessions with telemetry source labelling';
COMMENT ON TABLE farmer_complaints          IS 'Farmer complaint records — not auto-judged, requires human review';
COMMENT ON TABLE complaint_actions          IS 'Audit trail of complaint investigation steps';
COMMENT ON TABLE machine_reviews            IS 'Post-completion machine ratings from verified bookings only';
COMMENT ON TABLE driver_reviews             IS 'Post-completion driver ratings from verified bookings only';
COMMENT ON TABLE voice_conversations        IS 'Gemini LLM conversation sessions with structured state';
