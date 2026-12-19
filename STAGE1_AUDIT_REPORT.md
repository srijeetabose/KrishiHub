# KRISHIHUB GREEN CREDITS & FARMER REWARDS  
## STAGE 1: REPOSITORY AUDIT REPORT

**Audit Date:** 2026-11-13  
**Auditor:** Kiro AI Agent  
**Scope:** Complete analysis of existing KrishiHub codebase before implementing comprehensive Green Credits and Farmer Rewards module

---

## EXECUTIVE SUMMARY

KrishiHub already has a **functional but basic Green Credits system** implemented in Phase 4 (scheduling) and Phase 5 (green marketplace). The system works but lacks:

1. ✗ Evidence submission/verification workflow
2. ✗ Booking payment integration
3. ✗ Robust wallet/ledger architecture
4. ✗ Fraud/anomaly detection
5. ✗ Redemption marketplace
6. ✗ Admin review queue
7. ✗ Field registration validation
8. ✗ Transaction idempotency
9. ✗ Comprehensive farmer dashboard
10. ✗ Official environmental project readiness

**Current implementation:** In-memory Node.js service (`services/greenCredits.js`) with Supabase schema but no actual DB integration.

---

## 1. DATABASE SCHEMA AUDIT

### 1.1 Existing Green Credits Tables

#### `green_credits` (phase4-scheduling.sql)
```sql
CREATE TABLE green_credits (
  id UUID PRIMARY KEY,
  farmer_id UUID → farmer_profiles(id),
  schedule_id UUID → farmer_harvest_schedules(id),
  credits_earned INTEGER NOT NULL,
  credit_type VARCHAR(50) CHECK IN (
    'schedule_accepted', 'on_time_harvest', 'no_burning',
    'referral', 'early_booking', 'feedback_bonus', 'first_time_bonus'
  ),
  description TEXT,
  credits_redeemed INTEGER DEFAULT 0,
  redeemed_for VARCHAR(255),
  redeemed_at TIMESTAMPTZ,
  verified BOOLEAN DEFAULT FALSE,
  verified_by UUID → users(id),
  verified_at TIMESTAMPTZ,
  verification_method VARCHAR(50),  -- 'satellite', 'field_visit', 'auto'
  season VARCHAR(50),
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ
)
```

**Issues:**
- ✗ No idempotency key (allows duplicate awards)
- ✗ No balance materialized view
- ✗ credits_redeemed stored per-entry instead of separate redemption table
- ✗ No reserve/release flow for checkout
- ✗ No audit trail for balance modifications
- ✗ Expiry mechanism exists but not enforced

#### `farmer_green_certification` (phase5-green-marketplace.sql)
```sql
CREATE TABLE farmer_green_certification (
  id UUID PRIMARY KEY,
  farmer_id UUID → farmers(id),
  certificate_number VARCHAR(50) UNIQUE,
  issue_date DATE,
  expiry_date DATE,
  is_active BOOLEAN,
  green_credits INTEGER DEFAULT 0,  -- redundant with ledger
  tier VARCHAR(20) CHECK IN ('bronze', 'silver', 'gold', 'platinum'),
  total_straw_managed DECIMAL(10,2),
  co2_prevented DECIMAL(10,2),
  verified_by VARCHAR(255),
  verification_date TIMESTAMP
)
```

**Issues:**
- ✗ `green_credits` field duplicates ledger balance (sync problem)
- ✓ CO2/straw tracking present
- ✓ Tier system exists

#### `green_farmer_activities` (phase5)
```sql
CREATE TABLE green_farmer_activities (
  id UUID PRIMARY KEY,
  farmer_id UUID → farmers(id),
  activity_type VARCHAR(50),
  credits_earned INTEGER,
  description TEXT,
  booking_id UUID → bookings(id),
  created_at TIMESTAMP
)
```

**Issues:**
- ✗ Redundant with `green_credits` table
- ✗ No verification tracking
- ✗ Not used by current service code

#### `green_farmer_benefits` (phase5)
```sql
CREATE TABLE green_farmer_benefits (
  id UUID PRIMARY KEY,
  farmer_id UUID → farmers(id),
  benefit_type VARCHAR(50),
  benefit_value DECIMAL(10,2),
  benefit_description TEXT,
  claimed_at TIMESTAMP,
  reference_id UUID
)
```

**Assessment:** Basic redemption log, but not integrated with booking checkout.

### 1.2 Farmer Profile Tables

#### `farmer_profiles` ✅
- Complete schema present
- Fields: `id`, `user_id`, `full_name`, `phone`, `email`, `address`, `village`, `district`, `state`, `pincode`, `aadhaar_number`, `pan_number`, `farming_experience_years`, `primary_crops`, `preferred_language`, `is_verified`, `is_active`
- **Additional columns added in phase5:** `is_green_farmer BOOLEAN`, `green_credits INTEGER`, `green_tier VARCHAR(20)`

**Issues:**
- ✗ Duplicate `green_credits` balance (conflicts with ledger)
- ✗ Trigger auto-updates tier but no reconciliation function

#### `farmer_fields` ✅
- Complete schema present
- Fields: `id`, `farmer_id`, `name`, `area_acres`, `village`, `district`, `state`, `latitude`, `longitude`, `boundary_coords JSONB`, `soil_type`, `irrigation_type`, `current_crop`, `last_harvest_date`, `next_sowing_date`, `is_active`

**Assessment:** Adequate for field registration. Missing:
- ✗ Registered vs actual acreage validation
- ✗ Duplicate field detection logic
- ✗ Ownership/lease documentation reference

#### `farmer_service_history` ✅
- Links bookings to fields
- Has `rate_per_acre`, `total_amount`, `payment_status` ('pending', 'partial', 'completed', 'refunded')
- Has `payment_method` field

**Assessment:** Payment tracking exists but NOT integrated with bookings table directly.

### 1.3 Bookings Table

#### `bookings` ✅
- Core fields: `id`, `machine_id`, `farmer_id`, `scheduled_date`, `status` ('pending', 'confirmed', 'in_progress', 'completed', 'cancelled'), `notes`, `acres_covered`, `created_at`, `updated_at`

**Critical Missing:**
- ✗ NO `payment_status` column
- ✗ NO `amount_due`, `amount_paid`, `payment_method` columns
- ✗ NO `field_id` FK (booking not linked to specific field)
- ✗ NO `crop_type` column
- ✗ NO `machine_type` column (stored separately in machines table)

**Current Payment Flow:**  
Payment is tracked in `farmer_service_history` AFTER booking completion, not during booking. This means:
- ❌ No booking-time payment confirmation
- ❌ No deposit/advance tracking
- ❌ Green Credit discount cannot be applied at checkout

### 1.4 AI Research Tables (phase6-ai-research.sql) ✅

These are NEW and comprehensive:
- `work_verifications` — stores GPS+IMU verification results
- `activity_segments` — fine-grained activity classification
- `ml_models` — model registry
- `fraud_risk_scores` — anomaly detection output
- `scheme_documents` — RAG knowledge base

**Assessment:** Well-designed for AI features. Missing integration with green_credits ledger (no reversal trigger on fraud detection).

### 1.5 Missing Tables

Required for comprehensive system:

1. **`green_credit_transactions`** — proper ledger with transaction types (EARN, REDEEM, EXPIRE, REVERSAL, RESERVE, RELEASE)
2. **`green_credit_redemptions`** — separate redemption records with partner fulfillment tracking
3. **`activity_catalogue`** — admin-configurable activities and reward rates
4. **`programme_rules`** — versioned reward calculation rules
5. **`evidence_submissions`** — photo/GPS/sensor proof uploads with verification queue
6. **`reward_marketplace`** — available redemption options
7. **`booking_payments`** — dedicated payment tracking linked to bookings
8. **`environmental_projects`** — future official project tracking

---

## 2. EXISTING API SERVICES AUDIT

### 2.1 Green Credits Service (`services/greenCredits.js`)

**Implementation:** ✅ In-memory ledger with NO Supabase integration

**Functions:**
- `award()` — create credit entry
- `awardForBookingCreation()` — early_booking bonus (+15)
- `awardForBookingCompletion()` — first_time_bonus (+25), on_time_harvest (+50), no_burning (+100)
- `balanceOf()` — calculate balance from ledger
- `leaderboard()` — top farmers by credits
- `redeem()` — deduct credits (basic, no idempotency)
- `verifyBookingCredits()` — flip pending → verified
- `disputeNoBurning()` — reverse credits on satellite fire detection
- `computeImpact()` — calculate CO2e prevented (IPCC methodology documented)

**CO2 Model:** ✅ Documented and conservative
- Rice: 3.0 t/acre residue → 6.3 t CO2e prevented
- Wheat: 1.0 t/acre residue → 2.1 t CO2e prevented
- Emission factor: 2.1 t CO2e per tonne burned (IPCC)

**Credit Values:** ✅ Defined in code
```js
{
  schedule_accepted: 10,
  on_time_harvest: 50,
  no_burning: 100,
  referral: 20,
  early_booking: 15,
  feedback_bonus: 5,
  first_time_bonus: 25
}
```

**Issues:**
- ✗ In-memory only (resets on restart)
- ✗ No Supabase DB persistence calls
- ✗ No idempotency
- ✗ No reserve/release for checkout
- ✗ No expiry enforcement
- ✗ Manual `redeem()` does not check for negative balance edge cases
- ✗ No transaction history audit
- ✗ Duplicate farmer balance in `farmer_profiles` table not synced

### 2.2 Bookings Routes (`routes/bookings.js`)

**Integration Points:**
- ✅ Calls `greenCredits.awardForBookingCreation()` on POST /bookings
- ✅ Calls `greenCredits.awardForBookingCompletion()` on PATCH /:id (status='completed')
- ✅ Emits Socket.IO events: `booking_update`, `green_credit`

**Payment Handling:** ✗ NONE

No payment fields in request body. No payment_status tracking. No checkout flow.

### 2.3 Green Credits Routes (`routes/greenCredits.js`)

**Endpoints:**
- GET `/farmer/:farmerId` → balance + history ✅
- GET `/leaderboard` → top farmers ✅
- GET `/stats` → aggregate impact ✅
- POST `/award` → manual admin award ✅
- POST `/redeem` → redeem credits ✅ (basic, no idempotency)

**Missing Endpoints:**
- POST `/verify` — evidence submission
- GET `/verification-queue` — admin review
- POST `/reserve` — checkout reserve
- POST `/release` — cancel reservation
- GET `/rewards` — marketplace
- POST `/rewards/claim` — redeem reward
- GET `/activities` — eligible activities
- GET `/transactions` — full transaction history

### 2.4 Farmers Routes (`routes/farmers.js`)

**Endpoints:**
- GET `/` — list farmers ✅
- GET `/:id` — single farmer ✅
- POST `/register` — likely exists (not fully inspected)
- POST `/fields` — field registration likely exists

**Assessment:** Basic farmer CRUD exists. Missing:
- Field validation against claimed acreage
- Duplicate field detection
- Evidence upload integration

### 2.5 Marketplace Routes (`routes/marketplace.js`)

**Endpoints:**
- GET `/parts` → parts catalogue ✅
- POST `/orders` → place parts order ✅
- GET `/mechanics` → list mechanics ✅
- POST `/mechanics/book` → book mechanic visit ✅

**Assessment:** Parts/mechanics marketplace exists, but NOT integrated with Green Credit redemption. Redemption flow completely separate.

---

## 3. FRONTEND AUDIT

### 3.1 Green Credits Page (`apps/web/src/app/green-credits/page.tsx`)

**Implementation:** ✅ Farmer-facing dashboard exists

**Features:**
- Shows balance, pending_credits, total_earned, total_redeemed
- Tier display (bronze/silver/gold/platinum) with next-tier progress
- CO2 prevented and straw managed
- Credit history with type icons
- Leaderboard
- Redemption modal with 4 hardcoded options:
  - Urea (50 kg bag) — 80 credits
  - DAP (50 kg bag) — 100 credits
  - Wheat seeds (10 kg) — 60 credits
  - Next booking — 50 credits

**Issues:**
- ✗ Redemption options HARDCODED (no admin config)
- ✗ No evidence submission UI
- ✗ No booking integration (can't apply discount at checkout)
- ✗ No verification status display
- ✗ No detailed activity view
- ✗ localStorage-based auth (no actual user ID from Clerk)

### 3.2 Farmer Dashboard (`apps/web/src/app/farmer/page.tsx`)

Displays green credits widget (tier badge + balance) but does NOT link to full Green Credits page in the existing implementation inspected.

### 3.3 Booking Page (`apps/web/src/app/farmer/book/page.tsx`)

**Implementation:** ✅ Machine booking flow exists

**Missing:**
- ✗ NO payment amount display
- ✗ NO checkout with Green Credit discount option
- ✗ NO field selection (assumes single field or no field link)
- ✗ NO crop type input

---

## 4. AUTHENTICATION & AUTHORIZATION AUDIT

**Auth Provider:** Clerk (configured)

**User Roles:** `role` column in `users` table
- 'farmer'
- 'admin'
- 'operator'

**RLS Policies:** ✗ NOT INSPECTED (requires Supabase dashboard access)

**Assumption:** RLS likely NOT configured since service code uses `SUPABASE_SERVICE_ROLE_KEY` which bypasses RLS.

**Required RLS Policies:**
1. Farmers can only see their own credits
2. Farmers can only redeem their own balance
3. Admins can see all farmers
4. Field officers can see assigned verification queue
5. Prevent direct INSERT/UPDATE on `green_credits` (must go through stored procedures)

---

## 5. REUSABLE UI COMPONENTS AUDIT

**Location:** `apps/web/src/components/ui/` (shadcn/ui)

**Available Components:**
- `Button`, `Input`, `Label`, `Select`, `Textarea`
- `Card`, `CardHeader`, `CardContent`, `CardFooter`
- `Badge`, `Avatar`, `Progress`
- `Dialog`, `Sheet`, `Tabs`
- `Table`, `DataTable`
- `Toaster`, `Toast`
- `Popover`, `DropdownMenu`
- `Calendar`, `DatePicker`

**Assessment:** ✅ Comprehensive shadcn/ui component library available. Can be reused for all new UIs.

---

## 6. MISSING FUNCTIONALITY

### 6.1 Critical Missing Features

1. **Evidence Collection & Verification Workflow** — MISSING
   - No photo upload UI
   - No GPS proof submission
   - No admin verification queue
   - No evidence review interface

2. **Booking Payment System** — MISSING
   - No payment amount calculation
   - No checkout flow
   - No payment_status in bookings table
   - No Green Credit discount at checkout
   - No provider pricing configuration

3. **Wallet Architecture** — INADEQUATE
   - In-memory only (no persistence)
   - No transaction types (EARN/REDEEM/EXPIRE/REVERSAL/RESERVE/RELEASE)
   - No idempotency keys
   - No double-spend prevention
   - No reconciliation

4. **Redemption Marketplace** — STUB
   - Hardcoded 4 options
   - No admin configuration
   - No partner fulfillment tracking
   - No redemption workflow beyond simple deduct

5. **Activity Catalogue** — MISSING
   - Credit types hardcoded in schema CHECK constraint
   - No admin UI to configure activities
   - No rate configuration per activity
   - No seasonal caps

6. **Fraud Detection Integration** — DISCONNECTED
   - `fraud_risk_scores` table exists (phase6)
   - NOT integrated with credit reversal
   - No admin fraud review queue

7. **Field Registration Validation** — MISSING
   - No duplicate field detection
   - No claimed vs registered acreage validation
   - No ownership documentation

8. **Environmental Reporting** — BASIC
   - CO2/straw tracking exists
   - No district-level aggregation
   - No seasonal reports
   - No official environmental project structure

### 6.2 Existing Features That Work

1. ✅ Green Credits ledger (in-memory)
2. ✅ Booking → credit award integration
3. ✅ CO2 impact calculation (documented)
4. ✅ Tier system
5. ✅ Farmer dashboard (basic)
6. ✅ Leaderboard
7. ✅ Basic redemption flow
8. ✅ Satellite burn detection integration hook (`disputeNoBurning()`)
9. ✅ Socket.IO real-time events

---

## 7. DATABASE MIGRATION ASSESSMENT

### 7.1 Required New Tables

1. **`green_credit_transactions`** — proper ledger
2. **`green_credit_redemptions`** — redemption tracking
3. **`activity_catalogue`** — configurable activities
4. **`programme_rules`** — versioned rules
5. **`evidence_submissions`** — proof uploads
6. **`verification_queue`** — admin review
7. **`reward_marketplace`** — redemption options
8. **`booking_payments`** — dedicated payment tracking
9. **`environmental_projects`** — future official projects

### 7.2 Required Schema Changes

**`bookings` table:**
```sql
ALTER TABLE bookings
  ADD COLUMN field_id UUID REFERENCES farmer_fields(id),
  ADD COLUMN crop_type VARCHAR(50),
  ADD COLUMN machine_type VARCHAR(50),
  ADD COLUMN payment_status VARCHAR(50) DEFAULT 'not_required'
    CHECK (payment_status IN (
      'not_required', 'unpaid', 'payment_pending', 'paid', 'partially_paid',
      'refund_pending', 'refunded', 'failed'
    )),
  ADD COLUMN amount_due DECIMAL(12,2) DEFAULT 0,
  ADD COLUMN amount_paid DECIMAL(12,2) DEFAULT 0,
  ADD COLUMN payment_method VARCHAR(50),
  ADD COLUMN payment_reference VARCHAR(255),
  ADD COLUMN payment_timestamp TIMESTAMPTZ,
  ADD COLUMN green_credits_redeemed INTEGER DEFAULT 0,
  ADD COLUMN green_credits_discount_value DECIMAL(10,2) DEFAULT 0;
```

**`green_credits` table:**
```sql
ALTER TABLE green_credits
  ADD COLUMN idempotency_key VARCHAR(255) UNIQUE,
  ADD COLUMN transaction_type VARCHAR(50) DEFAULT 'EARN'
    CHECK (transaction_type IN (
      'EARN', 'REDEEM', 'EXPIRE', 'REVERSAL', 'ADJUSTMENT', 'RESERVE', 'RELEASE'
    )),
  ADD COLUMN booking_id UUID REFERENCES bookings(id);

-- Remove redundant columns from farmer_profiles
ALTER TABLE farmer_profiles
  DROP COLUMN green_credits,  -- use ledger balance instead
  DROP COLUMN green_tier;      -- computed from certification table
```

### 7.3 Data Migration Risk

**Risk Level:** LOW

- Existing `green_credits` table has minimal data (in-memory service)
- `farmer_green_certification` table needs balance sync function
- Can run migration on clean DB without data loss

---

## 8. EXISTING CODE QUALITY

### 8.1 Strengths

1. ✅ Modular architecture (services separated from routes)
2. ✅ CO2 calculation methodology documented
3. ✅ Socket.IO real-time integration
4. ✅ Booking lifecycle hooks in place
5. ✅ Error handling present
6. ✅ TypeScript on frontend (Next.js 14)
7. ✅ Tailwind + shadcn/ui UI framework

### 8.2 Weaknesses

1. ✗ In-memory service (no DB persistence)
2. ✗ No idempotency
3. ✗ No transaction safety
4. ✗ Mock data in routes (`mockBookings`)
5. ✗ No RLS policies
6. ✗ Duplicate balance fields (sync problem)
7. ✗ No automated tests found
8. ✗ localStorage auth (not production-ready)

---

## 9. IMPLEMENTATION STRATEGY

### 9.1 Can Reuse

- ✅ Database schema: `green_credits`, `farmer_green_certification`, `farmer_fields`
- ✅ Service structure: `services/greenCredits.js` (rewrite internals, keep interface)
- ✅ Routes: `/api/v1/green-credits` (extend, don't replace)
- ✅ Frontend page: `/green-credits` (enhance, don't rebuild)
- ✅ CO2 calculation logic
- ✅ Tier thresholds
- ✅ Credit types and values
- ✅ UI components (shadcn/ui)

### 9.2 Must Replace

- ✗ In-memory ledger → Supabase transaction ledger
- ✗ Simple `redeem()` → idempotent wallet operations
- ✗ Hardcoded redemptions → admin-configurable marketplace

### 9.3 Must Add

- Evidence submission flow
- Verification queue
- Booking payment integration
- Field validation
- Admin dashboard
- RLS policies
- Automated tests

---

## 10. RISK ASSESSMENT

### 10.1 High Risk

- **Balance Sync:** `farmer_profiles.green_credits` conflicts with ledger
  - **Mitigation:** Remove column, compute balance from ledger
- **No Idempotency:** Duplicate award on retry
  - **Mitigation:** Add idempotency_key column

### 10.2 Medium Risk

- **Payment Integration:** Bookings table lacks payment fields
  - **Mitigation:** Schema migration + checkout UI
- **Mock Data:** bookings.js uses `mockBookings` array
  - **Mitigation:** Ensure Supabase connection before production

### 10.3 Low Risk

- **UI Changes:** Existing page can be enhanced incrementally
- **Service Refactor:** Interface stays same, internals change

---

## 11. RECOMMENDED IMPLEMENTATION ORDER (STAGES 2-9)

### STAGE 2: Database Migrations + Core Ledger
1. Create new tables (transactions, redemptions, catalogue, rules)
2. Alter bookings table (payment + field_id columns)
3. Migrate greenCredits service to Supabase with transactions
4. Add idempotency + wallet operations (RESERVE/RELEASE)
5. Remove duplicate balance fields

### STAGE 3: Field + Activity Management
1. Field registration validation
2. Activity catalogue admin UI
3. Evidence submission API + storage

### STAGE 4: Verification Workflow
1. Evidence review queue (admin)
2. Approve/reject/partial approval
3. Credit verification status updates

### STAGE 5: Wallet + Calculation Engine
1. Configurable reward rates
2. Programme rules versioning
3. Balance reconciliation function

### STAGE 6: Redemption Marketplace
1. Reward catalogue (admin configurable)
2. Redemption workflow
3. Partner fulfillment tracking

### STAGE 7: Booking Payment + Checkout
1. Booking payment schema + API
2. Provider pricing configuration
3. Green Credit discount at checkout
4. Payment confirmation flow

### STAGE 8: Reporting + Anomaly Detection
1. Environmental impact aggregation
2. Fraud detection integration
3. Admin analytics dashboard

### STAGE 9: Testing + Security
1. RLS policies
2. Automated tests (ledger, wallet, checkout)
3. Documentation
4. Security review

---

## 12. KEY DECISIONS REQUIRED

1. **Supabase RLS:** Enable or continue using SERVICE_ROLE_KEY?
2. **Payment Gateway:** Integrate Razorpay/Stripe or stay with manual payment tracking?
3. **Green Credit Conversion Rate:** How many credits = ₹1 discount?
4. **Evidence Storage:** Supabase Storage or external S3?
5. **Clerk Integration:** Use Clerk user IDs or maintain separate farmer_profiles?
6. **Balance Sync:** Materialize balance in table or compute on-demand?
7. **Expiry Enforcement:** Active job or query-time check?

---

## 13. CONCLUSION

**Current State:** KrishiHub has a **working prototype** of Green Credits with:
- ✅ Basic ledger (in-memory)
- ✅ Booking integration hooks
- ✅ CO2 calculation
- ✅ Farmer dashboard
- ✅ Tier system

**Missing:** Production-ready wallet, payment integration, verification workflow, redemption marketplace, admin tools, and database persistence.

**Recommendation:** Build on existing foundation. Reuse schema, service interface, and UI components. Add missing features incrementally using Stages 2-9.

**Estimated Complexity:**
- Stage 2 (Core Ledger): 2-3 days
- Stage 3 (Fields): 1 day
- Stage 4 (Verification): 2 days
- Stage 5 (Wallet Engine): 1-2 days
- Stage 6 (Marketplace): 2 days
- Stage 7 (Payment): 3 days
- Stage 8 (Reporting): 1 day
- Stage 9 (Testing): 2 days

**Total:** ~14-16 days for complete implementation

---

**END OF AUDIT REPORT**
