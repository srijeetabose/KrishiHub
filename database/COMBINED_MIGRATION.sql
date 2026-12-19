-- KrishiHub Combined Migration
-- Run this once in Supabase SQL Editor
-- Generated: 11/13/2026 22:38:07


-- ============================================================
-- FILE: CLEAN_SCHEMA.sql
-- ============================================================

-- =====================================================
-- KrishiHub Database Schema (Cleaned Version)
-- Only contains actively used tables
-- Run this in Supabase SQL Editor
-- =====================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- =====================================================
-- CORE TABLES
-- =====================================================

-- Users table (synced from Clerk)
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  clerk_id VARCHAR(255) UNIQUE NOT NULL,
  email VARCHAR(255),
  name VARCHAR(255),
  phone VARCHAR(20),
  role VARCHAR(50) DEFAULT 'farmer' CHECK (role IN ('farmer', 'admin', 'operator')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Machines table
CREATE TABLE machines (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  device_id VARCHAR(100) UNIQUE NOT NULL,
  name VARCHAR(255) NOT NULL,
  type VARCHAR(100) NOT NULL, -- 'tractor', 'harvester', 'baler', 'happy_seeder', etc.
  model VARCHAR(255),
  owner_id UUID REFERENCES users(id),
  district VARCHAR(255),
  state VARCHAR(255),
  status VARCHAR(50) DEFAULT 'available' CHECK (status IN ('available', 'in_use', 'maintenance', 'offline')),
  last_location JSONB, -- { lat, lng }
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- FARMER TABLES
-- =====================================================

-- Farmer Profiles (Enhanced user data for farmers)
CREATE TABLE farmer_profiles (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE UNIQUE,
  -- Personal Info
  full_name VARCHAR(255) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  alternate_phone VARCHAR(20),
  email VARCHAR(255),
  profile_image_url TEXT,
  -- Address
  address_line1 TEXT,
  address_line2 TEXT,
  village VARCHAR(255),
  district VARCHAR(255) NOT NULL,
  state VARCHAR(255) NOT NULL,
  pincode VARCHAR(10),
  -- Identification
  aadhaar_number VARCHAR(12),
  pan_number VARCHAR(10),
  -- Farming Info
  farming_experience_years INTEGER DEFAULT 0,
  primary_crops TEXT[],
  -- Preferences
  preferred_language VARCHAR(50) DEFAULT 'hindi',
  notification_language VARCHAR(50) DEFAULT 'hindi',
  -- Status
  is_verified BOOLEAN DEFAULT FALSE,
  verification_date TIMESTAMPTZ,
  is_active BOOLEAN DEFAULT TRUE,
  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Farmer Fields/Farms
CREATE TABLE farmer_fields (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  farmer_id UUID REFERENCES farmer_profiles(id) ON DELETE CASCADE NOT NULL,
  name VARCHAR(255) NOT NULL,
  area_acres DECIMAL(10, 2) NOT NULL,
  village VARCHAR(255),
  district VARCHAR(255),
  state VARCHAR(255),
  latitude DECIMAL(10, 7),
  longitude DECIMAL(10, 7),
  boundary_coords JSONB,
  soil_type VARCHAR(100),
  irrigation_type VARCHAR(100),
  current_crop VARCHAR(100),
  last_harvest_date DATE,
  next_sowing_date DATE,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- BOOKING TABLES
-- =====================================================

-- Bookings table
CREATE TABLE bookings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  machine_id UUID REFERENCES machines(id) NOT NULL,
  farmer_id UUID REFERENCES farmer_profiles(id),
  scheduled_date DATE NOT NULL,
  status VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'in_progress', 'completed', 'cancelled')),
  notes TEXT,
  acres_covered DECIMAL(10, 2),
  booking_source VARCHAR(20) DEFAULT 'web' CHECK (booking_source IN ('web', 'mobile', 'sms', 'whatsapp', 'call_center')),
  otp_verified BOOLEAN DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Booking OTP Codes
CREATE TABLE booking_otps (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  otp_code VARCHAR(6) NOT NULL,
  verified BOOLEAN DEFAULT FALSE,
  verified_at TIMESTAMPTZ,
  attempts INTEGER DEFAULT 0,
  max_attempts INTEGER DEFAULT 3,
  expires_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '24 hours'),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT unique_active_otp UNIQUE (booking_id, otp_code)
);

-- SMS Booking Sessions
CREATE TABLE sms_booking_sessions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  phone_number VARCHAR(20) NOT NULL,
  farmer_id UUID REFERENCES farmer_profiles(id) ON DELETE SET NULL,
  session_state VARCHAR(50) DEFAULT 'idle' CHECK (session_state IN (
    'idle', 'awaiting_date', 'awaiting_confirmation', 'awaiting_field_selection', 'completed', 'expired'
  )),
  pending_date DATE,
  pending_machine_id UUID REFERENCES machines(id),
  pending_field_id UUID REFERENCES farmer_fields(id),
  pending_acres DECIMAL(10, 2),
  suggested_dates JSONB,
  last_activity_at TIMESTAMPTZ DEFAULT NOW(),
  expires_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '30 minutes'),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- SMS Booking Logs
CREATE TABLE sms_booking_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  direction VARCHAR(10) NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  phone_number VARCHAR(20) NOT NULL,
  message_body TEXT NOT NULL,
  parsed_command VARCHAR(50),
  parsed_params JSONB,
  twilio_sid VARCHAR(100),
  twilio_status VARCHAR(50),
  farmer_id UUID REFERENCES farmer_profiles(id),
  booking_id UUID REFERENCES bookings(id),
  session_id UUID REFERENCES sms_booking_sessions(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- SENSOR & TELEMETRY TABLES
-- =====================================================

-- Sensor logs table (time-series data)
CREATE TABLE sensor_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  machine_id UUID REFERENCES machines(id) NOT NULL,
  device_id VARCHAR(100) NOT NULL,
  temperature DECIMAL(5, 2),
  vibration_x DECIMAL(10, 6),
  vibration_y DECIMAL(10, 6),
  vibration_z DECIMAL(10, 6),
  latitude DECIMAL(10, 7),
  longitude DECIMAL(10, 7),
  speed DECIMAL(6, 2),
  state VARCHAR(50),
  alerts JSONB,
  timestamp TIMESTAMPTZ DEFAULT NOW()
);

-- Alerts table
CREATE TABLE alerts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  machine_id UUID REFERENCES machines(id) NOT NULL,
  type VARCHAR(50) NOT NULL,
  severity VARCHAR(20) DEFAULT 'warning' CHECK (severity IN ('info', 'warning', 'critical')),
  message TEXT,
  acknowledged BOOLEAN DEFAULT FALSE,
  acknowledged_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- FUEL & MAINTENANCE TABLES
-- =====================================================

-- Fuel logs table
CREATE TABLE fuel_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  machine_id UUID REFERENCES machines(id) NOT NULL,
  fuel_level DECIMAL(5, 2) NOT NULL,
  previous_level DECIMAL(5, 2),
  consumption_rate DECIMAL(8, 4),
  latitude DECIMAL(10, 7),
  longitude DECIMAL(10, 7),
  engine_hours DECIMAL(10, 2),
  timestamp TIMESTAMPTZ DEFAULT NOW()
);

-- Refueling events table
CREATE TABLE refueling_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  machine_id UUID REFERENCES machines(id) NOT NULL,
  amount_liters DECIMAL(10, 2) NOT NULL,
  cost DECIMAL(10, 2),
  odometer_reading DECIMAL(10, 2),
  engine_hours DECIMAL(10, 2),
  latitude DECIMAL(10, 7),
  longitude DECIMAL(10, 7),
  notes TEXT,
  recorded_by UUID REFERENCES users(id),
  timestamp TIMESTAMPTZ DEFAULT NOW()
);

-- Maintenance schedules table
CREATE TABLE maintenance_schedules (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  machine_id UUID REFERENCES machines(id) NOT NULL,
  maintenance_type VARCHAR(100) NOT NULL,
  due_date DATE,
  due_mileage DECIMAL(10, 2),
  due_hours DECIMAL(10, 2),
  priority VARCHAR(20) DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  status VARCHAR(20) DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'in_progress', 'completed', 'cancelled', 'overdue')),
  notes TEXT,
  estimated_cost DECIMAL(10, 2),
  actual_cost DECIMAL(10, 2),
  assigned_to UUID REFERENCES users(id),
  completed_date TIMESTAMPTZ,
  recurring_interval_days INTEGER,
  reminder_sent BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Maintenance history table
CREATE TABLE maintenance_history (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  machine_id UUID REFERENCES machines(id) NOT NULL,
  schedule_id UUID REFERENCES maintenance_schedules(id),
  maintenance_type VARCHAR(100) NOT NULL,
  completed_date TIMESTAMPTZ NOT NULL,
  performed_by VARCHAR(255),
  cost DECIMAL(10, 2),
  notes TEXT,
  parts_replaced JSONB,
  mileage_at_service DECIMAL(10, 2),
  hours_at_service DECIMAL(10, 2),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- GEOFENCE TABLES
-- =====================================================

-- Geofences table
CREATE TABLE geofences (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(255) NOT NULL,
  description TEXT,
  owner_id UUID REFERENCES users(id),
  type VARCHAR(20) NOT NULL CHECK (type IN ('circle', 'polygon')),
  center_lat DECIMAL(10, 7),
  center_lng DECIMAL(10, 7),
  radius_meters DECIMAL(10, 2),
  polygon_coords JSONB,
  active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Geofence machine assignments
CREATE TABLE geofence_machines (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  geofence_id UUID REFERENCES geofences(id) ON DELETE CASCADE,
  machine_id UUID REFERENCES machines(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(geofence_id, machine_id)
);

-- Geofence breach logs
CREATE TABLE geofence_breaches (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  geofence_id UUID REFERENCES geofences(id),
  machine_id UUID REFERENCES machines(id),
  breach_type VARCHAR(20) CHECK (breach_type IN ('entered', 'exited')),
  latitude DECIMAL(10, 7),
  longitude DECIMAL(10, 7),
  timestamp TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- NOTIFICATION TABLES
-- =====================================================

-- Notification Preferences table
CREATE TABLE notification_preferences (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id) NOT NULL,
  alert_type VARCHAR(50) NOT NULL,
  sms_enabled BOOLEAN DEFAULT TRUE,
  push_enabled BOOLEAN DEFAULT TRUE,
  email_enabled BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, alert_type)
);

-- Push tokens table (for Firebase)
CREATE TABLE push_tokens (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id) NOT NULL,
  token TEXT NOT NULL,
  device_type VARCHAR(50),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- INDEXES
-- =====================================================

-- Core indexes
CREATE INDEX idx_machines_status ON machines(status);
CREATE INDEX idx_machines_district ON machines(district);
CREATE INDEX idx_bookings_farmer_id ON bookings(farmer_id);
CREATE INDEX idx_bookings_machine_id ON bookings(machine_id);
CREATE INDEX idx_bookings_status ON bookings(status);
CREATE INDEX idx_bookings_date ON bookings(scheduled_date);
CREATE INDEX idx_sensor_logs_machine_id ON sensor_logs(machine_id);
CREATE INDEX idx_sensor_logs_timestamp ON sensor_logs(timestamp DESC);
CREATE INDEX idx_alerts_machine_id ON alerts(machine_id);
CREATE INDEX idx_alerts_created_at ON alerts(created_at DESC);

-- Farmer indexes
CREATE INDEX idx_farmer_profiles_phone ON farmer_profiles(phone);
CREATE INDEX idx_farmer_profiles_district ON farmer_profiles(district);
CREATE INDEX idx_farmer_fields_farmer_id ON farmer_fields(farmer_id);

-- SMS indexes
CREATE INDEX idx_sms_sessions_phone ON sms_booking_sessions(phone_number);
CREATE INDEX idx_sms_logs_phone ON sms_booking_logs(phone_number);
CREATE INDEX idx_booking_otps_code ON booking_otps(otp_code) WHERE NOT verified;

-- Other indexes
CREATE INDEX idx_fuel_logs_machine_id ON fuel_logs(machine_id);
CREATE INDEX idx_maintenance_schedules_machine_id ON maintenance_schedules(machine_id);
CREATE INDEX idx_geofences_owner_id ON geofences(owner_id);

-- =====================================================
-- ROW LEVEL SECURITY
-- =====================================================

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE machines ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE farmer_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE farmer_fields ENABLE ROW LEVEL SECURITY;
ALTER TABLE sensor_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_otps ENABLE ROW LEVEL SECURITY;
ALTER TABLE sms_booking_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE sms_booking_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE fuel_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE refueling_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE maintenance_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE maintenance_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE geofences ENABLE ROW LEVEL SECURITY;
ALTER TABLE geofence_machines ENABLE ROW LEVEL SECURITY;
ALTER TABLE geofence_breaches ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_tokens ENABLE ROW LEVEL SECURITY;

-- Service role policies (full access for backend)
CREATE POLICY "Service role full access" ON users FOR ALL USING (true);
CREATE POLICY "Service role full access" ON machines FOR ALL USING (true);
CREATE POLICY "Service role full access" ON bookings FOR ALL USING (true);
CREATE POLICY "Service role full access" ON farmer_profiles FOR ALL USING (true);
CREATE POLICY "Service role full access" ON farmer_fields FOR ALL USING (true);
CREATE POLICY "Service role full access" ON sensor_logs FOR ALL USING (true);
CREATE POLICY "Service role full access" ON alerts FOR ALL USING (true);
CREATE POLICY "Service role full access" ON booking_otps FOR ALL USING (true);
CREATE POLICY "Service role full access" ON sms_booking_sessions FOR ALL USING (true);
CREATE POLICY "Service role full access" ON sms_booking_logs FOR ALL USING (true);
CREATE POLICY "Service role full access" ON fuel_logs FOR ALL USING (true);
CREATE POLICY "Service role full access" ON refueling_events FOR ALL USING (true);
CREATE POLICY "Service role full access" ON maintenance_schedules FOR ALL USING (true);
CREATE POLICY "Service role full access" ON maintenance_history FOR ALL USING (true);
CREATE POLICY "Service role full access" ON geofences FOR ALL USING (true);
CREATE POLICY "Service role full access" ON geofence_machines FOR ALL USING (true);
CREATE POLICY "Service role full access" ON geofence_breaches FOR ALL USING (true);
CREATE POLICY "Service role full access" ON notification_preferences FOR ALL USING (true);
CREATE POLICY "Service role full access" ON push_tokens FOR ALL USING (true);

-- =====================================================
-- TRIGGERS
-- =====================================================

CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER machines_updated_at BEFORE UPDATE ON machines FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER bookings_updated_at BEFORE UPDATE ON bookings FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER farmer_profiles_updated_at BEFORE UPDATE ON farmer_profiles FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER farmer_fields_updated_at BEFORE UPDATE ON farmer_fields FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER maintenance_schedules_updated_at BEFORE UPDATE ON maintenance_schedules FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER geofences_updated_at BEFORE UPDATE ON geofences FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- =====================================================
-- OTP GENERATION FUNCTION
-- =====================================================

CREATE OR REPLACE FUNCTION generate_booking_otp()
RETURNS VARCHAR(4) AS $$
DECLARE
  new_otp VARCHAR(4);
  otp_exists BOOLEAN;
BEGIN
  LOOP
    new_otp := LPAD(FLOOR(RANDOM() * 9000 + 1000)::TEXT, 4, '0');
    SELECT EXISTS(
      SELECT 1 FROM booking_otps 
      WHERE otp_code = new_otp AND NOT verified AND expires_at > NOW()
    ) INTO otp_exists;
    EXIT WHEN NOT otp_exists;
  END LOOP;
  RETURN new_otp;
END;
$$ LANGUAGE plpgsql;


-- ============================================================
-- FILE: phase3-farmers.sql
-- ============================================================

-- KrishiHub Phase 3: Enhanced Farmer Features
-- Run this in Supabase SQL Editor after the main schema

-- =====================================================
-- FARMER PROFILES (Enhanced user data for farmers)
-- =====================================================

CREATE TABLE farmer_profiles (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE UNIQUE,
  -- Personal Info
  full_name VARCHAR(255) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  alternate_phone VARCHAR(20),
  email VARCHAR(255),
  profile_image_url TEXT,
  -- Address
  address_line1 TEXT,
  address_line2 TEXT,
  village VARCHAR(255),
  district VARCHAR(255) NOT NULL,
  state VARCHAR(255) NOT NULL,
  pincode VARCHAR(10),
  -- Identification
  aadhaar_number VARCHAR(12), -- Last 4 digits stored or encrypted
  pan_number VARCHAR(10),
  -- Farming Info
  farming_experience_years INTEGER DEFAULT 0,
  primary_crops TEXT[], -- Array of crop types
  -- Preferences
  preferred_language VARCHAR(50) DEFAULT 'hindi',
  notification_language VARCHAR(50) DEFAULT 'hindi',
  -- Status
  is_verified BOOLEAN DEFAULT FALSE,
  verification_date TIMESTAMPTZ,
  is_active BOOLEAN DEFAULT TRUE,
  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- FARMER FIELDS/FARMS
-- =====================================================

CREATE TABLE farmer_fields (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  farmer_id UUID REFERENCES farmer_profiles(id) ON DELETE CASCADE NOT NULL,
  -- Field Info
  name VARCHAR(255) NOT NULL, -- e.g., "Main Field", "North Plot"
  area_acres DECIMAL(10, 2) NOT NULL,
  -- Location
  village VARCHAR(255),
  district VARCHAR(255),
  state VARCHAR(255),
  -- GPS Coordinates (center of field)
  latitude DECIMAL(10, 7),
  longitude DECIMAL(10, 7),
  -- Boundary polygon (optional)
  boundary_coords JSONB, -- Array of {lat, lng} for polygon
  -- Soil & Crop Info
  soil_type VARCHAR(100), -- 'alluvial', 'black', 'red', 'laterite', etc.
  irrigation_type VARCHAR(100), -- 'canal', 'tubewell', 'rainfed', etc.
  current_crop VARCHAR(100),
  last_harvest_date DATE,
  next_sowing_date DATE,
  -- Status
  is_active BOOLEAN DEFAULT TRUE,
  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- FARMER SERVICE HISTORY
-- =====================================================

CREATE TABLE farmer_service_history (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  farmer_id UUID REFERENCES farmer_profiles(id) ON DELETE CASCADE NOT NULL,
  booking_id UUID REFERENCES bookings(id),
  field_id UUID REFERENCES farmer_fields(id),
  machine_id UUID REFERENCES machines(id),
  -- Service Details
  service_type VARCHAR(100) NOT NULL, -- 'harvesting', 'baling', 'plowing', etc.
  service_date DATE NOT NULL,
  acres_serviced DECIMAL(10, 2),
  hours_worked DECIMAL(5, 2),
  -- Pricing
  rate_per_acre DECIMAL(10, 2),
  total_amount DECIMAL(12, 2),
  payment_status VARCHAR(50) DEFAULT 'pending' CHECK (payment_status IN ('pending', 'partial', 'completed', 'refunded')),
  payment_method VARCHAR(50), -- 'cash', 'upi', 'bank_transfer', etc.
  -- Feedback
  rating INTEGER CHECK (rating >= 1 AND rating <= 5),
  feedback TEXT,
  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- FARMER PAYMENTS/TRANSACTIONS
-- =====================================================

CREATE TABLE farmer_transactions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  farmer_id UUID REFERENCES farmer_profiles(id) ON DELETE CASCADE NOT NULL,
  booking_id UUID REFERENCES bookings(id),
  service_history_id UUID REFERENCES farmer_service_history(id),
  -- Transaction Details
  transaction_type VARCHAR(50) NOT NULL CHECK (transaction_type IN ('payment', 'refund', 'deposit', 'advance')),
  amount DECIMAL(12, 2) NOT NULL,
  payment_method VARCHAR(50),
  transaction_reference VARCHAR(255), -- UPI/Bank ref number
  -- Status
  status VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed', 'cancelled')),
  -- Timestamps
  transaction_date TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- FARMER NOTIFICATIONS LOG
-- =====================================================

CREATE TABLE farmer_notifications (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  farmer_id UUID REFERENCES farmer_profiles(id) ON DELETE CASCADE NOT NULL,
  -- Notification Details
  type VARCHAR(100) NOT NULL, -- 'booking_confirmed', 'machine_arriving', 'payment_due', etc.
  title VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  -- Delivery
  channel VARCHAR(50) NOT NULL CHECK (channel IN ('sms', 'push', 'email', 'whatsapp')),
  delivery_status VARCHAR(50) DEFAULT 'pending' CHECK (delivery_status IN ('pending', 'sent', 'delivered', 'failed')),
  -- Read Status
  is_read BOOLEAN DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- INDEXES
-- =====================================================

CREATE INDEX idx_farmer_profiles_user_id ON farmer_profiles(user_id);
CREATE INDEX idx_farmer_profiles_district ON farmer_profiles(district);
CREATE INDEX idx_farmer_profiles_phone ON farmer_profiles(phone);
CREATE INDEX idx_farmer_fields_farmer_id ON farmer_fields(farmer_id);
CREATE INDEX idx_farmer_fields_district ON farmer_fields(district);
CREATE INDEX idx_farmer_service_history_farmer_id ON farmer_service_history(farmer_id);
CREATE INDEX idx_farmer_service_history_date ON farmer_service_history(service_date DESC);
CREATE INDEX idx_farmer_transactions_farmer_id ON farmer_transactions(farmer_id);
CREATE INDEX idx_farmer_notifications_farmer_id ON farmer_notifications(farmer_id);
CREATE INDEX idx_farmer_notifications_created_at ON farmer_notifications(created_at DESC);

-- =====================================================
-- ROW LEVEL SECURITY
-- =====================================================

ALTER TABLE farmer_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE farmer_fields ENABLE ROW LEVEL SECURITY;
ALTER TABLE farmer_service_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE farmer_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE farmer_notifications ENABLE ROW LEVEL SECURITY;

-- Service role policies
CREATE POLICY "Service role full access on farmer_profiles" ON farmer_profiles FOR ALL USING (true);
CREATE POLICY "Service role full access on farmer_fields" ON farmer_fields FOR ALL USING (true);
CREATE POLICY "Service role full access on farmer_service_history" ON farmer_service_history FOR ALL USING (true);
CREATE POLICY "Service role full access on farmer_transactions" ON farmer_transactions FOR ALL USING (true);
CREATE POLICY "Service role full access on farmer_notifications" ON farmer_notifications FOR ALL USING (true);

-- =====================================================
-- TRIGGERS
-- =====================================================

CREATE TRIGGER farmer_profiles_updated_at BEFORE UPDATE ON farmer_profiles FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER farmer_fields_updated_at BEFORE UPDATE ON farmer_fields FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER farmer_service_history_updated_at BEFORE UPDATE ON farmer_service_history FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- =====================================================
-- SAMPLE DATA FOR TESTING
-- =====================================================

-- First, insert sample users as farmers
INSERT INTO users (id, clerk_id, email, name, phone, role) VALUES
  ('a1b2c3d4-e5f6-7890-abcd-ef1234567890', 'farmer_001', 'ranjit@example.com', 'Ranjit Singh', '+919876543210', 'farmer'),
  ('b2c3d4e5-f6a7-8901-bcde-f12345678901', 'farmer_002', 'gurpreet@example.com', 'Gurpreet Kaur', '+919876543211', 'farmer'),
  ('c3d4e5f6-a7b8-9012-cdef-123456789012', 'farmer_003', 'harinder@example.com', 'Harinder Pal', '+919876543212', 'farmer')
ON CONFLICT (clerk_id) DO NOTHING;

-- Insert farmer profiles
INSERT INTO farmer_profiles (user_id, full_name, phone, district, state, village, farming_experience_years, primary_crops, is_verified) VALUES
  ('a1b2c3d4-e5f6-7890-abcd-ef1234567890', 'Ranjit Singh', '+919876543210', 'Ludhiana', 'Punjab', 'Khanna', 15, ARRAY['wheat', 'rice', 'cotton'], true),
  ('b2c3d4e5-f6a7-8901-bcde-f12345678901', 'Gurpreet Kaur', '+919876543211', 'Amritsar', 'Punjab', 'Ajnala', 10, ARRAY['wheat', 'paddy'], true),
  ('c3d4e5f6-a7b8-9012-cdef-123456789012', 'Harinder Pal', '+919876543212', 'Karnal', 'Haryana', 'Nissing', 8, ARRAY['wheat', 'sugarcane'], false);

-- Insert farmer fields
INSERT INTO farmer_fields (farmer_id, name, area_acres, village, district, state, latitude, longitude, soil_type, irrigation_type, current_crop) 
SELECT 
  fp.id,
  'Main Field',
  12.5,
  fp.village,
  fp.district,
  fp.state,
  30.8990 + (random() * 0.1),
  75.8500 + (random() * 0.1),
  'alluvial',
  'tubewell',
  'wheat'
FROM farmer_profiles fp
WHERE fp.full_name = 'Ranjit Singh';

INSERT INTO farmer_fields (farmer_id, name, area_acres, village, district, state, latitude, longitude, soil_type, irrigation_type, current_crop) 
SELECT 
  fp.id,
  'North Plot',
  8.0,
  fp.village,
  fp.district,
  fp.state,
  31.6340 + (random() * 0.1),
  74.8723 + (random() * 0.1),
  'alluvial',
  'canal',
  'paddy'
FROM farmer_profiles fp
WHERE fp.full_name = 'Gurpreet Kaur';


-- ============================================================
-- FILE: phase4-scheduling.sql
-- ============================================================

-- =====================================================
-- KrishiHub Phase 4: Dynamic Harvest Scheduler Schema
-- =====================================================
-- This migration adds support for:
-- 1. Harvest scheduling with cluster-based windows
-- 2. Green credits incentive system
-- 3. Advisory SMS tracking
-- 4. Machine availability tracking
--
-- Run this in Supabase SQL Editor after phase3-farmers.sql

-- =====================================================
-- HELPER FUNCTION (if not exists)
-- =====================================================
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- =====================================================
-- HARVEST CLUSTERS TABLE
-- Groups districts/areas into harvest windows based on NDVI
-- =====================================================
CREATE TABLE IF NOT EXISTS harvest_clusters (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  cluster_name VARCHAR(100) NOT NULL,  -- e.g., "Cluster A - Ludhiana Early"
  region VARCHAR(100) NOT NULL,        -- e.g., "Punjab", "Haryana"
  districts TEXT[] NOT NULL,           -- Array of district names in this cluster
  
  -- Harvest window assignment
  window_start_date DATE NOT NULL,
  window_end_date DATE NOT NULL,
  
  -- NDVI-based prediction data
  avg_ndvi DECIMAL(5, 4),
  predicted_harvest_date DATE,
  priority_score INTEGER DEFAULT 5 CHECK (priority_score >= 1 AND priority_score <= 10),
  
  -- Machine allocation
  machines_allocated INTEGER DEFAULT 0,
  machines_required INTEGER DEFAULT 0,
  
  -- Season tracking
  season VARCHAR(50) NOT NULL DEFAULT 'Kharif 2025', -- e.g., "Kharif 2025", "Rabi 2025-26"
  crop_type VARCHAR(50) DEFAULT 'rice',
  
  -- Status
  status VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'completed', 'cancelled')),
  
  -- Metadata
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  created_by UUID REFERENCES users(id)
);

-- =====================================================
-- FARMER HARVEST SCHEDULES TABLE
-- Links farmers to their assigned harvest windows
-- =====================================================
CREATE TABLE IF NOT EXISTS farmer_harvest_schedules (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  farmer_id UUID NOT NULL REFERENCES farmer_profiles(id) ON DELETE CASCADE,
  cluster_id UUID REFERENCES harvest_clusters(id) ON DELETE SET NULL,
  field_id UUID REFERENCES farmer_fields(id) ON DELETE SET NULL,
  
  -- Crop information
  crop_type VARCHAR(100) NOT NULL DEFAULT 'rice',  -- 'rice', 'wheat', 'sugarcane', etc.
  crop_stage VARCHAR(50) DEFAULT 'growing',        -- 'growing', 'maturing', 'harvest_ready', 'harvested'
  
  -- NDVI data for this specific field
  current_ndvi DECIMAL(5, 4),
  ndvi_decline_rate DECIMAL(8, 6),
  last_ndvi_update TIMESTAMPTZ,
  
  -- Assigned harvest window
  assigned_window_start DATE,
  assigned_window_end DATE,
  optimal_harvest_date DATE,
  
  -- Farmer response
  farmer_accepted BOOLEAN DEFAULT FALSE,
  accepted_at TIMESTAMPTZ,
  preferred_date DATE,  -- If farmer requests different date
  rejection_reason TEXT,
  
  -- Booking priority (earned by following schedule)
  priority_level VARCHAR(20) DEFAULT 'normal' CHECK (priority_level IN ('normal', 'priority', 'premium')),
  priority_booking_enabled BOOLEAN DEFAULT FALSE,
  
  -- Status tracking
  status VARCHAR(50) DEFAULT 'pending' CHECK (status IN (
    'pending',      -- Waiting for NDVI analysis
    'scheduled',    -- Window assigned
    'notified',     -- SMS sent
    'accepted',     -- Farmer accepted
    'booking_open', -- Can book machines
    'in_progress',  -- Harvesting started
    'completed',    -- Harvesting done
    'missed'        -- Farmer missed window
  )),
  
  -- Season
  season VARCHAR(50) NOT NULL DEFAULT 'Kharif 2025',
  
  -- Metadata
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  
  -- Unique constraint per farmer per season
  UNIQUE(farmer_id, season, field_id)
);

-- =====================================================
-- GREEN CREDITS TABLE
-- Incentive system for farmers following schedules
-- =====================================================
CREATE TABLE IF NOT EXISTS green_credits (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  farmer_id UUID NOT NULL REFERENCES farmer_profiles(id) ON DELETE CASCADE,
  schedule_id UUID REFERENCES farmer_harvest_schedules(id) ON DELETE SET NULL,
  
  -- Credit details
  credits_earned INTEGER NOT NULL DEFAULT 0,
  credit_type VARCHAR(50) NOT NULL CHECK (credit_type IN (
    'schedule_accepted',    -- +10 credits for accepting schedule
    'on_time_harvest',      -- +50 credits for harvesting in window
    'no_burning',           -- +100 credits for verified no-burn
    'referral',             -- +20 credits for referring other farmers
    'early_booking',        -- +15 credits for booking 7+ days ahead
    'feedback_bonus',       -- +5 credits for providing feedback
    'first_time_bonus'      -- +25 credits for first-time users
  )),
  
  -- Description
  description TEXT,
  
  -- Redemption
  credits_redeemed INTEGER DEFAULT 0,
  redeemed_for VARCHAR(255),  -- e.g., "Discount on next booking"
  redeemed_at TIMESTAMPTZ,
  
  -- Verification (for no_burning credits)
  verified BOOLEAN DEFAULT FALSE,
  verified_by UUID REFERENCES users(id),
  verified_at TIMESTAMPTZ,
  verification_method VARCHAR(50), -- 'satellite', 'field_visit', 'auto'
  
  -- Metadata
  season VARCHAR(50) DEFAULT 'Kharif 2025',
  expires_at TIMESTAMPTZ, -- Credits expire after 1 year
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- ADVISORY SMS LOGS TABLE
-- Track all SMS sent for scheduling advisories
-- (NOT for machine faults - those stay on dashboard only)
-- =====================================================
CREATE TABLE IF NOT EXISTS advisory_sms_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  farmer_id UUID NOT NULL REFERENCES farmer_profiles(id) ON DELETE CASCADE,
  schedule_id UUID REFERENCES farmer_harvest_schedules(id) ON DELETE SET NULL,
  
  -- SMS details
  phone_number VARCHAR(20) NOT NULL,
  message_type VARCHAR(50) NOT NULL CHECK (message_type IN (
    'schedule_assigned',    -- Initial window assignment
    'reminder_3day',        -- Reminder 3 days before window
    'reminder_1day',        -- Reminder 1 day before window
    'booking_open',         -- Booking window opened
    'booking_confirmed',    -- Machine booking confirmed
    'weather_alert',        -- Weather affecting schedule
    'incentive_earned',     -- Green credits notification
    'window_closing',       -- Window closing soon
    'thank_you'             -- Post-harvest thank you
  )),
  message_content TEXT NOT NULL,
  language VARCHAR(20) DEFAULT 'hindi',
  
  -- Twilio response
  twilio_sid VARCHAR(100),
  delivery_status VARCHAR(50) DEFAULT 'pending' CHECK (delivery_status IN (
    'pending', 'queued', 'sent', 'delivered', 'failed', 'undelivered'
  )),
  error_code VARCHAR(20),
  error_message TEXT,
  
  -- Cost tracking
  message_segments INTEGER DEFAULT 1,
  cost_inr DECIMAL(10, 4),
  
  -- Timestamps
  sent_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- MACHINE AVAILABILITY TABLE
-- Track machine availability per region/date for scheduling
-- =====================================================
CREATE TABLE IF NOT EXISTS machine_availability (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  machine_id UUID NOT NULL REFERENCES machines(id) ON DELETE CASCADE,
  
  -- Availability window
  available_date DATE NOT NULL,
  available_from TIME DEFAULT '06:00',
  available_until TIME DEFAULT '18:00',
  
  -- Location
  district VARCHAR(100),
  state VARCHAR(100),
  cluster_id UUID REFERENCES harvest_clusters(id) ON DELETE SET NULL,
  
  -- Capacity
  max_acres_per_day DECIMAL(10, 2) DEFAULT 10,
  acres_booked DECIMAL(10, 2) DEFAULT 0,
  
  -- Status
  is_available BOOLEAN DEFAULT TRUE,
  booked_by UUID REFERENCES farmer_profiles(id),
  booking_id UUID REFERENCES bookings(id),
  
  -- Metadata
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  
  -- Prevent double booking
  UNIQUE(machine_id, available_date)
);

-- =====================================================
-- NDVI FIELD DATA TABLE
-- Store NDVI readings for farmer fields
-- =====================================================
CREATE TABLE IF NOT EXISTS field_ndvi_data (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  field_id UUID NOT NULL REFERENCES farmer_fields(id) ON DELETE CASCADE,
  farmer_id UUID NOT NULL REFERENCES farmer_profiles(id) ON DELETE CASCADE,
  
  -- NDVI reading
  ndvi_value DECIMAL(5, 4) NOT NULL CHECK (ndvi_value >= -1 AND ndvi_value <= 1),
  reading_date DATE NOT NULL,
  
  -- Source
  data_source VARCHAR(50) DEFAULT 'sentinel2', -- 'sentinel2', 'landsat', 'simulated'
  cloud_cover_percentage DECIMAL(5, 2),
  
  -- Derived values
  crop_health VARCHAR(20), -- 'excellent', 'good', 'moderate', 'poor', 'critical'
  growth_stage VARCHAR(50), -- 'vegetative', 'reproductive', 'ripening', 'harvest_ready'
  
  -- Metadata
  created_at TIMESTAMPTZ DEFAULT NOW(),
  
  -- One reading per field per day
  UNIQUE(field_id, reading_date)
);

-- =====================================================
-- INDEXES FOR PERFORMANCE
-- =====================================================
CREATE INDEX IF NOT EXISTS idx_harvest_clusters_dates 
  ON harvest_clusters(window_start_date, window_end_date);
CREATE INDEX IF NOT EXISTS idx_harvest_clusters_region 
  ON harvest_clusters(region);
CREATE INDEX IF NOT EXISTS idx_harvest_clusters_status 
  ON harvest_clusters(status);
CREATE INDEX IF NOT EXISTS idx_harvest_clusters_season 
  ON harvest_clusters(season);

CREATE INDEX IF NOT EXISTS idx_farmer_schedules_farmer 
  ON farmer_harvest_schedules(farmer_id);
CREATE INDEX IF NOT EXISTS idx_farmer_schedules_cluster 
  ON farmer_harvest_schedules(cluster_id);
CREATE INDEX IF NOT EXISTS idx_farmer_schedules_status 
  ON farmer_harvest_schedules(status);
CREATE INDEX IF NOT EXISTS idx_farmer_schedules_dates 
  ON farmer_harvest_schedules(assigned_window_start, assigned_window_end);
CREATE INDEX IF NOT EXISTS idx_farmer_schedules_crop 
  ON farmer_harvest_schedules(crop_type, crop_stage);
CREATE INDEX IF NOT EXISTS idx_farmer_schedules_season 
  ON farmer_harvest_schedules(season);

CREATE INDEX IF NOT EXISTS idx_green_credits_farmer 
  ON green_credits(farmer_id);
CREATE INDEX IF NOT EXISTS idx_green_credits_season 
  ON green_credits(season);
CREATE INDEX IF NOT EXISTS idx_green_credits_type 
  ON green_credits(credit_type);

CREATE INDEX IF NOT EXISTS idx_advisory_sms_farmer 
  ON advisory_sms_logs(farmer_id);
CREATE INDEX IF NOT EXISTS idx_advisory_sms_status 
  ON advisory_sms_logs(delivery_status);
CREATE INDEX IF NOT EXISTS idx_advisory_sms_type 
  ON advisory_sms_logs(message_type);

CREATE INDEX IF NOT EXISTS idx_machine_availability_date 
  ON machine_availability(available_date);
CREATE INDEX IF NOT EXISTS idx_machine_availability_district 
  ON machine_availability(district);
CREATE INDEX IF NOT EXISTS idx_machine_availability_cluster 
  ON machine_availability(cluster_id);

CREATE INDEX IF NOT EXISTS idx_field_ndvi_field 
  ON field_ndvi_data(field_id);
CREATE INDEX IF NOT EXISTS idx_field_ndvi_date 
  ON field_ndvi_data(reading_date);
CREATE INDEX IF NOT EXISTS idx_field_ndvi_farmer 
  ON field_ndvi_data(farmer_id);

-- =====================================================
-- TRIGGERS
-- =====================================================
DROP TRIGGER IF EXISTS harvest_clusters_updated_at ON harvest_clusters;
CREATE TRIGGER harvest_clusters_updated_at 
  BEFORE UPDATE ON harvest_clusters 
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

DROP TRIGGER IF EXISTS farmer_schedules_updated_at ON farmer_harvest_schedules;
CREATE TRIGGER farmer_schedules_updated_at 
  BEFORE UPDATE ON farmer_harvest_schedules 
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

DROP TRIGGER IF EXISTS machine_availability_updated_at ON machine_availability;
CREATE TRIGGER machine_availability_updated_at 
  BEFORE UPDATE ON machine_availability 
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- =====================================================
-- RLS POLICIES (Row Level Security)
-- =====================================================
ALTER TABLE harvest_clusters ENABLE ROW LEVEL SECURITY;
ALTER TABLE farmer_harvest_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE green_credits ENABLE ROW LEVEL SECURITY;
ALTER TABLE advisory_sms_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE machine_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE field_ndvi_data ENABLE ROW LEVEL SECURITY;

-- Service role full access
CREATE POLICY "Service role full access on harvest_clusters" 
  ON harvest_clusters FOR ALL USING (true);
CREATE POLICY "Service role full access on farmer_harvest_schedules" 
  ON farmer_harvest_schedules FOR ALL USING (true);
CREATE POLICY "Service role full access on green_credits" 
  ON green_credits FOR ALL USING (true);
CREATE POLICY "Service role full access on advisory_sms_logs" 
  ON advisory_sms_logs FOR ALL USING (true);
CREATE POLICY "Service role full access on machine_availability" 
  ON machine_availability FOR ALL USING (true);
CREATE POLICY "Service role full access on field_ndvi_data" 
  ON field_ndvi_data FOR ALL USING (true);

-- =====================================================
-- UPDATE FARMER_FIELDS TABLE
-- Add NDVI tracking columns if not exists
-- =====================================================
DO $$ 
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_name = 'farmer_fields' AND column_name = 'current_ndvi') THEN
    ALTER TABLE farmer_fields ADD COLUMN current_ndvi DECIMAL(5, 4);
  END IF;
  
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_name = 'farmer_fields' AND column_name = 'ndvi_history') THEN
    ALTER TABLE farmer_fields ADD COLUMN ndvi_history JSONB DEFAULT '[]';
  END IF;
  
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_name = 'farmer_fields' AND column_name = 'last_ndvi_update') THEN
    ALTER TABLE farmer_fields ADD COLUMN last_ndvi_update TIMESTAMPTZ;
  END IF;
  
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_name = 'farmer_fields' AND column_name = 'predicted_harvest_date') THEN
    ALTER TABLE farmer_fields ADD COLUMN predicted_harvest_date DATE;
  END IF;
  
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_name = 'farmer_fields' AND column_name = 'harvest_window_start') THEN
    ALTER TABLE farmer_fields ADD COLUMN harvest_window_start DATE;
  END IF;
  
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_name = 'farmer_fields' AND column_name = 'harvest_window_end') THEN
    ALTER TABLE farmer_fields ADD COLUMN harvest_window_end DATE;
  END IF;
END $$;

-- =====================================================
-- VIEWS FOR DASHBOARD
-- =====================================================

-- View: Cluster Overview with Machine Stats
CREATE OR REPLACE VIEW v_cluster_overview AS
SELECT 
  hc.id,
  hc.cluster_name,
  hc.region,
  hc.districts,
  hc.window_start_date,
  hc.window_end_date,
  hc.avg_ndvi,
  hc.priority_score,
  hc.status,
  hc.season,
  hc.machines_allocated,
  hc.machines_required,
  COUNT(DISTINCT fhs.farmer_id) as farmers_count,
  COUNT(DISTINCT CASE WHEN fhs.farmer_accepted THEN fhs.farmer_id END) as farmers_accepted,
  ROUND(
    COUNT(DISTINCT CASE WHEN fhs.farmer_accepted THEN fhs.farmer_id END)::NUMERIC / 
    NULLIF(COUNT(DISTINCT fhs.farmer_id), 0) * 100, 2
  ) as acceptance_rate
FROM harvest_clusters hc
LEFT JOIN farmer_harvest_schedules fhs ON fhs.cluster_id = hc.id
GROUP BY hc.id;

-- View: Farmer Schedule Summary with Green Credits
CREATE OR REPLACE VIEW v_farmer_schedule_summary AS
SELECT 
  fhs.id,
  fhs.farmer_id,
  fp.full_name as farmer_name,
  fp.phone as farmer_phone,
  fp.district,
  fhs.crop_type,
  fhs.crop_stage,
  fhs.current_ndvi,
  fhs.assigned_window_start,
  fhs.assigned_window_end,
  fhs.optimal_harvest_date,
  fhs.farmer_accepted,
  fhs.priority_level,
  fhs.status,
  fhs.season,
  hc.cluster_name,
  COALESCE(SUM(gc.credits_earned - gc.credits_redeemed), 0) as total_green_credits
FROM farmer_harvest_schedules fhs
JOIN farmer_profiles fp ON fp.id = fhs.farmer_id
LEFT JOIN harvest_clusters hc ON hc.id = fhs.cluster_id
LEFT JOIN green_credits gc ON gc.farmer_id = fhs.farmer_id AND gc.verified = true
GROUP BY fhs.id, fp.full_name, fp.phone, fp.district, hc.cluster_name;

-- View: Machine Availability Heatmap Data
CREATE OR REPLACE VIEW v_machine_availability_heatmap AS
SELECT 
  ma.available_date,
  ma.district,
  ma.state,
  COUNT(*) as total_machines,
  COUNT(CASE WHEN ma.is_available THEN 1 END) as available_machines,
  COUNT(CASE WHEN NOT ma.is_available THEN 1 END) as booked_machines,
  SUM(ma.max_acres_per_day) as total_capacity_acres,
  SUM(ma.acres_booked) as booked_acres,
  ROUND(
    COUNT(CASE WHEN ma.is_available THEN 1 END)::NUMERIC / 
    NULLIF(COUNT(*), 0) * 100, 2
  ) as availability_percentage
FROM machine_availability ma
GROUP BY ma.available_date, ma.district, ma.state
ORDER BY ma.available_date, ma.district;

-- View: Green Credits Leaderboard
CREATE OR REPLACE VIEW v_green_credits_leaderboard AS
SELECT 
  fp.id as farmer_id,
  fp.full_name,
  fp.district,
  fp.state,
  COALESCE(SUM(gc.credits_earned), 0) as total_earned,
  COALESCE(SUM(gc.credits_redeemed), 0) as total_redeemed,
  COALESCE(SUM(gc.credits_earned - gc.credits_redeemed), 0) as available_credits,
  COUNT(gc.id) as total_transactions,
  MAX(gc.created_at) as last_activity
FROM farmer_profiles fp
LEFT JOIN green_credits gc ON gc.farmer_id = fp.id
GROUP BY fp.id, fp.full_name, fp.district, fp.state
ORDER BY available_credits DESC;

-- View: SMS Campaign Stats
CREATE OR REPLACE VIEW v_sms_campaign_stats AS
SELECT 
  DATE(created_at) as date,
  message_type,
  COUNT(*) as total_sent,
  COUNT(CASE WHEN delivery_status = 'delivered' THEN 1 END) as delivered,
  COUNT(CASE WHEN delivery_status = 'failed' THEN 1 END) as failed,
  ROUND(
    COUNT(CASE WHEN delivery_status = 'delivered' THEN 1 END)::NUMERIC / 
    NULLIF(COUNT(*), 0) * 100, 2
  ) as delivery_rate,
  SUM(cost_inr) as total_cost
FROM advisory_sms_logs
GROUP BY DATE(created_at), message_type
ORDER BY date DESC, message_type;

-- =====================================================
-- FUNCTIONS FOR SCHEDULING
-- =====================================================

-- Function: Calculate farmer's total green credits
CREATE OR REPLACE FUNCTION get_farmer_green_credits(p_farmer_id UUID)
RETURNS INTEGER AS $$
BEGIN
  RETURN COALESCE(
    (SELECT SUM(credits_earned - credits_redeemed)
     FROM green_credits
     WHERE farmer_id = p_farmer_id
       AND verified = true
       AND (expires_at IS NULL OR expires_at > NOW())),
    0
  );
END;
$$ LANGUAGE plpgsql;

-- Function: Award green credits to farmer
CREATE OR REPLACE FUNCTION award_green_credits(
  p_farmer_id UUID,
  p_credit_type VARCHAR(50),
  p_credits INTEGER,
  p_schedule_id UUID DEFAULT NULL,
  p_description TEXT DEFAULT NULL
)
RETURNS UUID AS $$
DECLARE
  v_credit_id UUID;
BEGIN
  INSERT INTO green_credits (
    farmer_id, schedule_id, credits_earned, credit_type, 
    description, verified, verified_at, verification_method,
    expires_at, season
  ) VALUES (
    p_farmer_id, p_schedule_id, p_credits, p_credit_type,
    COALESCE(p_description, 'Awarded for ' || p_credit_type),
    true, NOW(), 'auto',
    NOW() + INTERVAL '1 year', 'Kharif 2025'
  )
  RETURNING id INTO v_credit_id;
  
  RETURN v_credit_id;
END;
$$ LANGUAGE plpgsql;

-- Function: Get farmer's current harvest schedule
CREATE OR REPLACE FUNCTION get_farmer_harvest_schedule(p_farmer_id UUID, p_season VARCHAR DEFAULT 'Kharif 2025')
RETURNS TABLE (
  schedule_id UUID,
  cluster_name VARCHAR,
  window_start DATE,
  window_end DATE,
  optimal_date DATE,
  status VARCHAR,
  priority_level VARCHAR,
  green_credits INTEGER,
  booking_enabled BOOLEAN
) AS $$
BEGIN
  RETURN QUERY
  SELECT 
    fhs.id,
    hc.cluster_name,
    fhs.assigned_window_start,
    fhs.assigned_window_end,
    fhs.optimal_harvest_date,
    fhs.status,
    fhs.priority_level,
    get_farmer_green_credits(p_farmer_id),
    fhs.priority_booking_enabled
  FROM farmer_harvest_schedules fhs
  LEFT JOIN harvest_clusters hc ON hc.id = fhs.cluster_id
  WHERE fhs.farmer_id = p_farmer_id
    AND fhs.season = p_season
  ORDER BY fhs.created_at DESC
  LIMIT 1;
END;
$$ LANGUAGE plpgsql;

-- =====================================================
-- SAMPLE DATA FOR TESTING (Optional)
-- =====================================================

-- Uncomment to insert sample clusters for testing
/*
INSERT INTO harvest_clusters (cluster_name, region, districts, window_start_date, window_end_date, avg_ndvi, priority_score, machines_required, machines_allocated, status) VALUES
('Cluster A - Ludhiana Early', 'Punjab', ARRAY['Ludhiana', 'Moga'], '2025-10-15', '2025-10-20', 0.42, 8, 15, 12, 'active'),
('Cluster B - Patiala Mid', 'Punjab', ARRAY['Patiala', 'Sangrur', 'Barnala'], '2025-10-20', '2025-10-25', 0.48, 7, 20, 18, 'pending'),
('Cluster C - Amritsar Late', 'Punjab', ARRAY['Amritsar', 'Tarn Taran', 'Gurdaspur'], '2025-10-25', '2025-10-30', 0.55, 5, 18, 15, 'pending'),
('Cluster D - Karnal Early', 'Haryana', ARRAY['Karnal', 'Kaithal'], '2025-10-18', '2025-10-23', 0.45, 7, 12, 10, 'pending'),
('Cluster E - Hisar Mid', 'Haryana', ARRAY['Hisar', 'Fatehabad', 'Sirsa'], '2025-10-23', '2025-10-28', 0.50, 6, 16, 14, 'pending');
*/

COMMENT ON TABLE harvest_clusters IS 'Groups districts into harvest windows based on NDVI analysis to normalize machine demand';
COMMENT ON TABLE farmer_harvest_schedules IS 'Individual farmer assignments to harvest clusters with status tracking';
COMMENT ON TABLE green_credits IS 'Incentive system rewarding farmers for following schedules and avoiding stubble burning';
COMMENT ON TABLE advisory_sms_logs IS 'Tracks SMS sent for harvest advisories (NOT machine faults)';
COMMENT ON TABLE machine_availability IS 'Daily machine availability by location for scheduling optimization';
COMMENT ON TABLE field_ndvi_data IS 'Historical NDVI readings for farmer fields from satellite data';


-- ============================================================
-- FILE: phase5-green-marketplace.sql
-- ============================================================

-- Phase 5: Green Farmers and Marketplace Schema
-- This migration adds tables for green certification and mandi integration

-- Table for farmer green certification
CREATE TABLE IF NOT EXISTS farmer_green_certification (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id UUID NOT NULL REFERENCES farmers(id),
    certificate_number VARCHAR(50) UNIQUE NOT NULL,
    issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
    expiry_date DATE NOT NULL,
    is_active BOOLEAN DEFAULT true,
    green_credits INTEGER DEFAULT 0,
    tier VARCHAR(20) DEFAULT 'bronze' CHECK (tier IN ('bronze', 'silver', 'gold', 'platinum')),
    total_straw_managed DECIMAL(10, 2) DEFAULT 0, -- in tonnes
    co2_prevented DECIMAL(10, 2) DEFAULT 0, -- in tonnes
    verified_by VARCHAR(255),
    verification_date TIMESTAMP,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Green farmer activities log
CREATE TABLE IF NOT EXISTS green_farmer_activities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id UUID NOT NULL REFERENCES farmers(id),
    activity_type VARCHAR(50) NOT NULL, -- 'booking', 'completion', 'referral', 'bonus'
    credits_earned INTEGER NOT NULL,
    description TEXT,
    booking_id UUID REFERENCES bookings(id),
    created_at TIMESTAMP DEFAULT NOW()
);

-- Mandi prices table (updated regularly)
CREATE TABLE IF NOT EXISTS mandi_prices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    commodity VARCHAR(100) NOT NULL,
    variety VARCHAR(100),
    market VARCHAR(100) NOT NULL,
    state VARCHAR(100) NOT NULL,
    district VARCHAR(100) NOT NULL,
    min_price DECIMAL(10, 2) NOT NULL,
    max_price DECIMAL(10, 2) NOT NULL,
    modal_price DECIMAL(10, 2) NOT NULL,
    unit VARCHAR(20) DEFAULT 'Quintal',
    arrival_date DATE NOT NULL,
    trend VARCHAR(10) DEFAULT 'stable' CHECK (trend IN ('up', 'down', 'stable')),
    trend_percent DECIMAL(5, 2) DEFAULT 0,
    green_premium_percent DECIMAL(5, 2) DEFAULT 20, -- Premium for green farmers
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Farmer sell requests through portal
CREATE TABLE IF NOT EXISTS farmer_sell_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id UUID NOT NULL REFERENCES farmers(id),
    commodity VARCHAR(100) NOT NULL,
    variety VARCHAR(100),
    quantity DECIMAL(10, 2) NOT NULL,
    unit VARCHAR(20) DEFAULT 'Quintal',
    requested_price DECIMAL(10, 2) NOT NULL,
    is_green_farmer BOOLEAN DEFAULT false,
    green_premium_applied BOOLEAN DEFAULT false,
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'completed', 'cancelled')),
    approved_price DECIMAL(10, 2),
    approved_by VARCHAR(255),
    approved_at TIMESTAMP,
    notes TEXT,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Green farmer benefits claimed
CREATE TABLE IF NOT EXISTS green_farmer_benefits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id UUID NOT NULL REFERENCES farmers(id),
    benefit_type VARCHAR(50) NOT NULL, -- 'premium_price', 'priority_booking', 'subsidy', 'equipment_discount'
    benefit_value DECIMAL(10, 2),
    benefit_description TEXT,
    claimed_at TIMESTAMP DEFAULT NOW(),
    reference_id UUID, -- Can reference booking_id, sell_request_id, etc.
    created_at TIMESTAMP DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_green_cert_farmer ON farmer_green_certification(farmer_id);
CREATE INDEX IF NOT EXISTS idx_green_cert_active ON farmer_green_certification(is_active) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_green_activities_farmer ON green_farmer_activities(farmer_id);
CREATE INDEX IF NOT EXISTS idx_mandi_commodity ON mandi_prices(commodity);
CREATE INDEX IF NOT EXISTS idx_mandi_market ON mandi_prices(market);
CREATE INDEX IF NOT EXISTS idx_mandi_date ON mandi_prices(arrival_date);
CREATE INDEX IF NOT EXISTS idx_sell_requests_farmer ON farmer_sell_requests(farmer_id);
CREATE INDEX IF NOT EXISTS idx_sell_requests_status ON farmer_sell_requests(status);

-- Insert sample mandi prices
INSERT INTO mandi_prices (commodity, variety, market, state, district, min_price, max_price, modal_price, arrival_date, trend, trend_percent, green_premium_percent)
VALUES 
    ('Wheat', 'Lokwan', 'Azadpur', 'Delhi', 'New Delhi', 2200, 2600, 2400, CURRENT_DATE, 'up', 3.5, 20),
    ('Rice', 'Basmati', 'Azadpur', 'Delhi', 'New Delhi', 4800, 5500, 5200, CURRENT_DATE, 'up', 2.1, 18),
    ('Paddy', 'Common', 'Ludhiana', 'Punjab', 'Ludhiana', 2100, 2300, 2183, CURRENT_DATE, 'stable', 0.5, 22),
    ('Mustard', 'Yellow', 'Jaipur', 'Rajasthan', 'Jaipur', 5200, 5800, 5500, CURRENT_DATE, 'down', 1.2, 15),
    ('Cotton', 'Medium Staple', 'Nagpur', 'Maharashtra', 'Nagpur', 6400, 6900, 6700, CURRENT_DATE, 'up', 4.2, 25),
    ('Sugarcane', 'Hybrid', 'Meerut', 'Uttar Pradesh', 'Meerut', 350, 380, 365, CURRENT_DATE, 'stable', 0.3, 18),
    ('Maize', 'Yellow', 'Guntur', 'Andhra Pradesh', 'Guntur', 1900, 2200, 2050, CURRENT_DATE, 'up', 1.8, 20),
    ('Soybean', 'Yellow', 'Indore', 'Madhya Pradesh', 'Indore', 4600, 5100, 4850, CURRENT_DATE, 'down', 2.5, 22),
    ('Potato', 'Red', 'Agra', 'Uttar Pradesh', 'Agra', 1200, 1500, 1350, CURRENT_DATE, 'up', 5.2, 15),
    ('Onion', 'Red', 'Nashik', 'Maharashtra', 'Nashik', 1800, 2200, 2000, CURRENT_DATE, 'up', 8.5, 18)
ON CONFLICT DO NOTHING;

-- Update farmers table to add green certification fields (if not exists)
DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'farmers' AND column_name = 'is_green_farmer') THEN
        ALTER TABLE farmers ADD COLUMN is_green_farmer BOOLEAN DEFAULT false;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'farmers' AND column_name = 'green_credits') THEN
        ALTER TABLE farmers ADD COLUMN green_credits INTEGER DEFAULT 0;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'farmers' AND column_name = 'green_tier') THEN
        ALTER TABLE farmers ADD COLUMN green_tier VARCHAR(20) DEFAULT 'bronze';
    END IF;
END $$;

-- Function to update green tier based on credits
CREATE OR REPLACE FUNCTION update_green_tier()
RETURNS TRIGGER AS $$
BEGIN
    NEW.green_tier := CASE
        WHEN NEW.green_credits >= 1001 THEN 'platinum'
        WHEN NEW.green_credits >= 501 THEN 'gold'
        WHEN NEW.green_credits >= 101 THEN 'silver'
        ELSE 'bronze'
    END;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to auto-update tier when credits change
DROP TRIGGER IF EXISTS trigger_update_green_tier ON farmers;
CREATE TRIGGER trigger_update_green_tier
BEFORE UPDATE OF green_credits ON farmers
FOR EACH ROW
EXECUTE FUNCTION update_green_tier();

-- Sample green certification for demo farmer
-- This will be inserted only if the demo farmer exists
DO $$
DECLARE
    demo_farmer_id UUID;
BEGIN
    SELECT id INTO demo_farmer_id FROM farmers WHERE phone = '+91 9876543210' LIMIT 1;
    IF demo_farmer_id IS NOT NULL THEN
        INSERT INTO farmer_green_certification (
            farmer_id, 
            certificate_number, 
            issue_date, 
            expiry_date, 
            green_credits, 
            tier,
            total_straw_managed,
            co2_prevented,
            verified_by,
            verification_date
        ) VALUES (
            demo_farmer_id,
            'GC-PB-2024-001234',
            CURRENT_DATE - INTERVAL '6 months',
            CURRENT_DATE + INTERVAL '18 months',
            750,
            'gold',
            45.5,
            82.0,
            'Punjab Agriculture Department',
            CURRENT_DATE - INTERVAL '6 months'
        ) ON CONFLICT (certificate_number) DO NOTHING;
        
        -- Update farmer as green
        UPDATE farmers SET is_green_farmer = true, green_credits = 750, green_tier = 'gold'
        WHERE id = demo_farmer_id;
    END IF;
END $$;

COMMENT ON TABLE farmer_green_certification IS 'Stores green certification details for farmers who practice sustainable farming';
COMMENT ON TABLE green_farmer_activities IS 'Logs activities that earn green credits for farmers';
COMMENT ON TABLE mandi_prices IS 'Real-time mandi prices fetched from data.gov.in API';
COMMENT ON TABLE farmer_sell_requests IS 'Farmers sell requests through the marketplace portal';
COMMENT ON TABLE green_farmer_benefits IS 'Benefits claimed by green certified farmers';


-- ============================================================
-- FILE: phase6-ai-research.sql
-- ============================================================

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


-- ============================================================
-- FILE: phase7-green-credits-v2.sql
-- ============================================================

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


-- ============================================================
-- FILE: phase8-drivers-complaints-reviews.sql
-- ============================================================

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


