-- =====================================================
-- PHASE 6: AI Research Feature Migrations
-- KrishiHub AI — Work Verification, ML Features
-- =====================================================

-- ─── 1. Add missing columns to sensor_logs ───────────────────────────────────
-- The simulator already publishes fuel_level and engine_hours but the
-- canonical schema lacks these columns. Add them now.

ALTER TABLE sensor_logs
  ADD COLUMN IF NOT EXISTS fuel_level     DECIMAL(5,2),
  ADD COLUMN IF NOT EXISTS engine_hours   DECIMAL(10,2),
  ADD COLUMN IF NOT EXISTS heading        DECIMAL(6,2),   -- degrees 0-360
  ADD COLUMN IF NOT EXISTS vib_magnitude  DECIMAL(10,6),  -- √(x²+y²+z²) pre-computed
  ADD COLUMN IF NOT EXISTS activity_label VARCHAR(50);    -- working|turning|transit|idle|unknown

-- ─── 2. Work Verification Records ────────────────────────────────────────────
-- Stores per-booking evidence-based verification results from the
-- multimodal AI engine.

CREATE TABLE IF NOT EXISTS work_verifications (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  booking_id      UUID REFERENCES bookings(id) ON DELETE CASCADE,
  machine_id      UUID REFERENCES machines(id),
  farmer_id       UUID REFERENCES users(id),

  -- Verification decision
  verification_status  VARCHAR(50) NOT NULL CHECK (
    verification_status IN (
      'consistent',          -- Evidence supports claimed work
      'inconsistent',        -- Evidence contradicts claimed work
      'insufficient',        -- Not enough data to decide
      'disputed',            -- Satellite fire detected on field
      'pending'              -- Awaiting photo proof
    )
  ),
  confidence_score DECIMAL(5,4) NOT NULL DEFAULT 0,  -- 0.0 – 1.0

  -- GPS evidence
  field_entry_time        TIMESTAMPTZ,
  field_exit_time         TIMESTAMPTZ,
  total_in_field_minutes  INTEGER DEFAULT 0,
  estimated_coverage_acres DECIMAL(8,2),
  gps_track_points        INTEGER DEFAULT 0,

  -- Activity classification summary
  working_minutes  INTEGER DEFAULT 0,
  turning_minutes  INTEGER DEFAULT 0,
  transit_minutes  INTEGER DEFAULT 0,
  idle_minutes     INTEGER DEFAULT 0,
  dominant_activity VARCHAR(50),

  -- Sensor evidence
  avg_vib_during_work   DECIMAL(10,6),
  avg_temp_during_work  DECIMAL(5,2),
  avg_speed_during_work DECIMAL(6,2),
  fuel_consumed_estimate DECIMAL(5,2),

  -- Model metadata
  model_version        VARCHAR(50),
  feature_importance   JSONB,   -- { "gps_overlap": 0.35, "vib_work_ratio": 0.28, ... }
  evidence_summary     JSONB,   -- human-readable evidence list

  -- Proof-of-work photo reference
  proof_photo_id    UUID,  -- references proof_of_work if uploaded
  satellite_verified BOOLEAN DEFAULT FALSE,

  created_at  TIMESTAMPTZ DEFAULT NOW(),
  updated_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_work_verifications_booking  ON work_verifications(booking_id);
CREATE INDEX IF NOT EXISTS idx_work_verifications_machine  ON work_verifications(machine_id);
CREATE INDEX IF NOT EXISTS idx_work_verifications_status   ON work_verifications(verification_status);
CREATE INDEX IF NOT EXISTS idx_work_verifications_created  ON work_verifications(created_at DESC);

-- ─── 3. Activity Segments (fine-grained GPS track analysis) ──────────────────
-- Each row represents one continuous activity segment extracted from the
-- GPS/IMU time-series for a machine during a booking window.

CREATE TABLE IF NOT EXISTS activity_segments (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  booking_id  UUID REFERENCES bookings(id) ON DELETE CASCADE,
  machine_id  UUID REFERENCES machines(id),
  verification_id UUID REFERENCES work_verifications(id) ON DELETE CASCADE,

  segment_start  TIMESTAMPTZ NOT NULL,
  segment_end    TIMESTAMPTZ NOT NULL,
  duration_min   INTEGER,

  activity_label VARCHAR(50) NOT NULL,  -- working|turning|transit|idle
  confidence     DECIMAL(5,4),

  -- GPS summary for this segment
  start_lat DECIMAL(10,7),
  start_lng DECIMAL(10,7),
  end_lat   DECIMAL(10,7),
  end_lng   DECIMAL(10,7),
  distance_m DECIMAL(10,2),

  -- Sensor summary
  avg_speed    DECIMAL(6,2),
  avg_vib_mag  DECIMAL(10,6),
  avg_temp     DECIMAL(5,2),
  turn_rate    DECIMAL(8,4),

  -- Model inputs used
  feature_vector JSONB,

  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_activity_segments_booking ON activity_segments(booking_id);
CREATE INDEX IF NOT EXISTS idx_activity_segments_machine ON activity_segments(machine_id);

-- ─── 4. ML Model Registry ────────────────────────────────────────────────────
-- Tracks trained model versions so we can compare baselines.

CREATE TABLE IF NOT EXISTS ml_models (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  model_name      VARCHAR(100) NOT NULL,  -- 'gps_only_rf', 'vib_only_rf', 'multimodal_xgb', 'cnn_lstm'
  model_type      VARCHAR(50)  NOT NULL,  -- 'random_forest', 'xgboost', 'cnn_lstm', 'isolation_forest'
  task            VARCHAR(100) NOT NULL,  -- 'activity_classification', 'anomaly_detection', 'work_verification'
  version         VARCHAR(20)  NOT NULL,

  -- Performance metrics on test split
  accuracy        DECIMAL(6,4),
  precision_macro DECIMAL(6,4),
  recall_macro    DECIMAL(6,4),
  f1_macro        DECIMAL(6,4),
  confusion_matrix JSONB,

  -- Metadata
  feature_names   JSONB,   -- ordered list of features used
  training_samples INTEGER,
  test_samples     INTEGER,
  training_hours  DECIMAL(5,2),
  dataset_source  VARCHAR(255),  -- 'simulator', 'gnss_can_public', 'field_collected'

  is_active  BOOLEAN DEFAULT FALSE,  -- current production model
  model_path VARCHAR(500),           -- file path or S3 key
  notes      TEXT,

  trained_at  TIMESTAMPTZ DEFAULT NOW(),
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ─── 5. Fraud Risk Scores ─────────────────────────────────────────────────────
-- Per-booking risk flags for review by district officials.

CREATE TABLE IF NOT EXISTS fraud_risk_scores (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  booking_id  UUID REFERENCES bookings(id) ON DELETE CASCADE UNIQUE,
  machine_id  UUID REFERENCES machines(id),
  farmer_id   UUID REFERENCES users(id),

  risk_score     DECIMAL(5,4) NOT NULL DEFAULT 0,  -- 0.0–1.0
  risk_level     VARCHAR(20)  NOT NULL DEFAULT 'low' CHECK (risk_level IN ('low','medium','high','critical')),
  risk_flags     JSONB,     -- array of human-readable flag strings
  anomaly_details JSONB,   -- isolation forest scores etc.

  reviewed          BOOLEAN DEFAULT FALSE,
  reviewer_id       UUID REFERENCES users(id),
  reviewer_decision VARCHAR(50),  -- 'cleared', 'confirmed_fraud', 'needs_investigation'
  review_notes      TEXT,

  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fraud_risk_booking  ON fraud_risk_scores(booking_id);
CREATE INDEX IF NOT EXISTS idx_fraud_risk_level    ON fraud_risk_scores(risk_level);
CREATE INDEX IF NOT EXISTS idx_fraud_risk_reviewed ON fraud_risk_scores(reviewed);

-- ─── 6. Scheme Knowledge Base (for RAG assistant) ────────────────────────────

CREATE TABLE IF NOT EXISTS scheme_documents (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  scheme_name VARCHAR(500) NOT NULL,
  source_url  TEXT,
  state       VARCHAR(100),   -- 'Punjab', 'Haryana', 'National' etc.
  year        INTEGER,
  chunk_index INTEGER DEFAULT 0,
  chunk_text  TEXT NOT NULL,
  -- For vector similarity search (pgvector when available; fallback: full-text)
  metadata    JSONB,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_scheme_docs_state  ON scheme_documents(state);
CREATE INDEX IF NOT EXISTS idx_scheme_docs_name   ON scheme_documents(scheme_name);

-- Full-text search index on chunk_text
CREATE INDEX IF NOT EXISTS idx_scheme_docs_fts ON scheme_documents USING GIN (to_tsvector('english', chunk_text));

COMMENT ON TABLE work_verifications  IS 'Evidence-based booking verification using multimodal sensor fusion';
COMMENT ON TABLE activity_segments   IS 'Fine-grained GPS/IMU activity segments per booking';
COMMENT ON TABLE ml_models           IS 'ML model registry for reproducible research comparison';
COMMENT ON TABLE fraud_risk_scores   IS 'AI-generated booking fraud risk flags for human review';
COMMENT ON TABLE scheme_documents    IS 'Government scheme text chunks for RAG-based query answering';
