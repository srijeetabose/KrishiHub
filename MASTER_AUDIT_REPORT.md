# KRISHIHUB MASTER AUDIT REPORT
## Phase 0 — Complete Repository Audit
**Audit Date:** 2026-11-13  
**Status:** READY FOR IMPLEMENTATION  

---

## SECTION 1 — TECHNOLOGY STACK (VERIFIED)

| Layer | Specified | Verified | Notes |
|---|---|---|---|
| Frontend | Next.js 14, React, TypeScript, Tailwind, shadcn/ui | ✅ | Clerk ^4.31.0 installed |
| Backend | Node.js + Express | ✅ | Running on port 3001 |
| Database | Supabase PostgreSQL | ✅ | @supabase/supabase-js ^2.39.0 |
| Auth | Clerk | ⚠️ PARTIAL | Clerk SDK installed but auth.js uses hardcoded demo credentials instead of Clerk |
| Real-time | Socket.IO | ✅ | socket.io ^4.7.2 |
| AI | Python + FastAPI | ✅ | Running on port 8000 |
| IoT | MQTT/Mosquitto | ✅ | Configured in index.js |
| Mobile | React + Vite + Capacitor | ✅ | Capacitor TTS + SpeechRecognition |

---

## SECTION 2 — EXISTING IMPLEMENTED FEATURES

### 2.1 Database Tables (CLEAN_SCHEMA.sql + phases 2–7)
| Table | Status |
|---|---|
| users | ✅ EXISTS — id, clerk_id, email, name, phone, role(farmer/admin/operator) |
| machines | ✅ EXISTS — device_id, name, type, model, owner_id, district, state, status, last_location |
| farmer_profiles | ✅ EXISTS — full profile with Aadhaar, language, crops, district |
| farmer_fields | ✅ EXISTS — GPS, boundary_coords JSONB, area_acres, crop |
| bookings | ⚠️ PARTIAL — id, machine_id, farmer_id, scheduled_date, status(5 states), notes, acres_covered. MISSING: driver_id, field_id (added in phase7 migration), booking_reference, status history |
| sensor_logs | ✅ EXISTS — temperature, vib_x/y/z, lat/lng, speed, state |
| alerts | ✅ EXISTS |
| maintenance_schedules | ✅ EXISTS |
| maintenance_history | ✅ EXISTS |
| geofences + breaches | ✅ EXISTS |
| green_credits | ✅ EXISTS (phase4) |
| farmer_green_certification | ✅ EXISTS (phase5) |
| gc_wallet_transactions | ✅ EXISTS (phase7) — full ledger with idempotency |
| gc_activity_claims | ✅ EXISTS (phase7) |
| gc_evidence | ✅ EXISTS (phase7) |
| booking_payments | ✅ EXISTS (phase7) |
| machine_pricing | ✅ EXISTS (phase7) |
| gc_reward_catalogue | ✅ EXISTS (phase7) |
| work_verifications | ✅ EXISTS (phase6) — GPS+IMU fusion results |
| fraud_risk_scores | ✅ EXISTS (phase6) |
| scheme_documents | ✅ EXISTS (phase6) |
| **MISSING** | ❌ drivers | ❌ driver_assignments | ❌ driver_availability |
| **MISSING** | ❌ machine_operating_sessions | ❌ machine_health_alerts (beyond basic alerts) |
| **MISSING** | ❌ farmer_complaints | ❌ complaint_evidence | ❌ complaint_actions |
| **MISSING** | ❌ machine_reviews | ❌ driver_reviews |
| **MISSING** | ❌ booking_status_history | ❌ voice_conversations | ❌ voice_session_state |

### 2.2 API Routes
| Route | Status |
|---|---|
| /api/v1/machines | ✅ Full CRUD + available/nearest |
| /api/v1/bookings | ✅ Create, list, patch status (but uses mockBookings when DB not configured) |
| /api/v1/farmers | ✅ CRUD + fields |
| /api/v1/analytics | ✅ Real-time stats from machineStates |
| /api/v1/notifications | ✅ Socket.IO + DB persistence |
| /api/v1/green-credits | ✅ balance/leaderboard/stats/award/redeem |
| /api/v1/gc/wallet | ✅ Full wallet (phase7) |
| /api/v1/gc/claims | ✅ Full claims + evidence (phase7) |
| /api/v1/gc/payments | ✅ Full checkout + GC discount (phase7) |
| /api/v1/nlp | ✅ Proxies Python NLP + JS fallback |
| /api/v1/work-verification | ✅ GPS+IMU fusion |
| /api/v1/fraud | ✅ Anomaly scoring |
| /api/v1/allocation | ✅ Greedy + 2-opt |
| /api/v1/schemes | ✅ Scheme RAG |
| /api/v1/burning | ✅ VIIRS + Sentinel-2 NBR |
| /api/v1/mandi | ✅ Live mandi prices |
| /api/v1/fuel | ✅ |
| /api/v1/maintenance | ✅ + LSTM predict |
| /api/v1/geofences | ✅ |
| /api/v1/marketplace | ✅ Parts + mechanics |
| /api/v1/research | ✅ Dataset + ML training |
| **MISSING** | ❌ /api/v1/drivers |
| **MISSING** | ❌ /api/v1/complaints |
| **MISSING** | ❌ /api/v1/reviews |
| **MISSING** | ❌ /api/v1/bookings/:id/status-history |
| **MISSING** | ❌ /api/v1/voice/session |
| **MISSING** | ❌ /api/v1/machine-sessions |

### 2.3 Frontend Pages
| Page | Status |
|---|---|
| /farmer | ✅ Full dashboard — mandi, green credits, burning, AI features |
| /farmer/book | ✅ Voice + form booking (TTS now fixed) |
| /farmer/bookings | ⚠️ PARTIAL — shows bookings, vibration data, but no driver/tracking |
| /farmer/checkout/[id] | ✅ GC discount checkout |
| /farmer/receipt/[id] | ✅ |
| /dashboard | ✅ Admin — machines, stats, map, alerts |
| /dashboard/bookings | ✅ Admin booking list |
| /dashboard/machines | ✅ Machine list |
| /dashboard/machines/[id] | ✅ Machine detail |
| /dashboard/analytics | ✅ Charts |
| /dashboard/scheduling | ✅ Scheduling |
| /green-credits | ✅ Full wallet dashboard (phase7) |
| /admin/green-credits | ✅ Admin verification queue |
| /work-verification | ✅ AI verification |
| /allocation | ✅ AI allocation |
| /schemes | ✅ Scheme RAG |
| /maintenance/predict | ✅ LSTM predictions |
| /fraud | ✅ Fraud analytics |
| /research | ✅ Research lab |
| /burning | ✅ Burn detection |
| /marketplace | ✅ Parts + mechanics |
| **MISSING** | ❌ /farmer/complaints |
| **MISSING** | ❌ /farmer/tracking/[bookingId] |
| **MISSING** | ❌ /dashboard/drivers |
| **MISSING** | ❌ /dashboard/complaints |
| **MISSING** | ❌ /dashboard/reviews |
| **MISSING** | ❌ /dashboard/operating-sessions |

### 2.4 AI Engine (Python/FastAPI — port 8000)
| Feature | Status |
|---|---|
| NLP — language detection | ✅ Unicode heuristic + langdetect |
| NLP — intent classification | ✅ 9 intents (keyword scoring, NOT LLM) |
| NLP — entity extraction | ✅ Regex + alias tables |
| NLP — dialog state machine | ✅ Slot-filling, in-memory |
| Work verification | ✅ GPS+IMU+engine XGBoost fusion |
| Allocation engine | ✅ Greedy + 2-opt |
| Maintenance LSTM | ✅ PyTorch autoencoder + fallback |
| Fraud scoring | ✅ Isolation Forest |
| Scheme RAG | ✅ Keyword search + pgvector ready |
| Satellite burn | ✅ VIIRS + NBR |
| Dataset pipeline | ✅ Lindia GNSS+CAN download |
| ML training pipeline | ✅ RF + XGBoost + SVM |
| **MISSING** | ❌ TRUE LLM integration (no OpenAI/Anthropic/Gemini key configured) |
| **MISSING** | ❌ Voice session persistence |
| **MISSING** | ❌ Tool-calling framework |
| **MISSING** | ❌ Correction/context intelligence beyond slot-filling |

### 2.5 Mobile App
| Feature | Status |
|---|---|
| Login page | ✅ |
| Home page | ✅ |
| Book machine | ✅ Voice + form + Capacitor TTS |
| Bookings list | ✅ |
| Machine detail | ✅ |
| Green certificate | ✅ |
| Marketplace | ✅ |
| Document wallet | ✅ |
| Profile | ✅ |
| **MISSING** | ❌ Complaints page |
| **MISSING** | ❌ Driver tracking |
| **MISSING** | ❌ Reviews |

---

## SECTION 3 — HARDCODED BUSINESS DATA (CRITICAL VIOLATIONS)

### 3.1 auth.js — SEVERE
```
DEMO_CREDENTIALS with 4+ hardcoded farmer accounts:
- farmer_001: Gurpreet Singh, +919876543210, PIN 1234, green_credits: 250
- farmer_002: Rajender Kumar, +919123456789, PIN 5678
- farmer_003: Harjinder Kaur, +918765432109
- farmer_004: ...
Admin: admin@krishihub.in / admin123, manager@krishihub.in / manager123
```
**Action:** Remove all hardcoded credentials. Route auth through Clerk only.

### 3.2 bookings.js — SEVERE  
```
mockBookings array with hardcoded BK001, BK002, FARMER123, Test Farmer
Used as fallback when DB not configured — this is in production code path
```
**Action:** When DB not configured, return empty list with clear error. Never fabricate bookings.

### 3.3 fleetOwner.js — MEDIUM
```
ratePerAcre = 1000 (₹ per acre hardcoded default)
fuelCostPerHr = 150 (hardcoded)
maintenanceCostPerHr = 50 (hardcoded)
1 acre ≈ 1.2 hrs (hardcoded estimate)
```
**Action:** These are fallback defaults — acceptable only if clearly labelled as estimates. Must come from machine_pricing table when DB is configured.

### 3.4 whatsappHandler.js — MEDIUM
```
rate = booking.rate_per_acre || 800 (hardcoded ₹800 fallback)
```
**Action:** Show "pricing not configured" instead of hardcoded fallback.

### 3.5 smsBooking.js — MEDIUM
```
ratePerAcre = booking.machine?.rate_per_acre || 500 (hardcoded ₹500 fallback)
```
**Action:** Same as above.

### 3.6 auth.js — MEDIUM
```
JWT_SECRET = 'hardcoded-jwt-secret-key' (hardcoded fallback)
```
**Action:** Fail hard if JWT_SECRET not set via env var.

### 3.7 auth.js pin check
```
'9876543210': { pin: '1234', password: 'farmer123' }
```
**Action:** Remove entirely.

---

## SECTION 4 — PARTIALLY IMPLEMENTED FEATURES

| Feature | What Exists | What's Missing |
|---|---|---|
| Voice assistant | Keyword NLP + slot-filling, TTS + STT working | True LLM, correction intelligence, context, tool-calling |
| Booking workflow | 5 statuses (pending/confirmed/in_progress/completed/cancelled) | 13-status workflow, driver_id column, status history table, booking reference |
| Machine tracking | Real MQTT GPS from simulator, machineStates in-memory | Arrival ETA from actual route, driver location separate from machine |
| Admin dashboard | Machine monitoring, booking list, analytics | Driver management, complaint queue, operating sessions, review management |
| Green Credits | Complete wallet + claims (phase7) | Missing integration with complaint resolution (auto-reversal on dispute) |
| Payments | booking_payments table, GC checkout | No payment confirmation from provider, no refund tracking |
| Notifications | Socket.IO + DB persistence | Missing: driver assigned, machine dispatched, complaint update events |
| Auth | Clerk installed | Not enforcing Clerk in API routes (custom JWT used instead) |
| NLP | 9-intent classifier + slot-filling | Not LLM — no correction intelligence, no context window, no tool-calling |

---

## SECTION 5 — MISSING FEATURES (NOT YET STARTED)

1. **Drivers module** — zero implementation. No table, no route, no UI.
2. **Complaint system** — zero implementation. No table, no route, no UI.
3. **Machine/Driver reviews** — zero implementation.
4. **Machine operating sessions** — sensor_logs exist but no session boundary tracking.
5. **Booking status history** — no audit trail of status changes.
6. **LLM-powered voice assistant** — NLP is keyword-based, not LLM.
7. **Admin booking approval workflow** — basic booking list exists but no approve/reject/assign flow.
8. **Driver assignment + conflict detection** — missing entirely.
9. **True machine tracking page** (farmer-facing with ETA) — partial in bookings page.
10. **Voice conversation persistence** — no voice_conversations table.

---

## SECTION 6 — REUSABLE COMPONENTS

| Component | Location | Reusable For |
|---|---|---|
| shadcn/ui full library | apps/web/src/components/ui | All new pages |
| StatsCards | dashboard/stats-cards | Admin complaint/driver dashboards |
| AlertsFeed | dashboard/alerts-feed | Complaint notifications |
| MachineList | dashboard/machine-list | Driver assignment page |
| FeedbackForm | components/FeedbackForm | Reviews |
| useSocket hook | hooks/use-socket | Complaint real-time updates |
| gcWallet service | services/gcWallet.js | GC reversal on complaint |
| notifications service | services/notifications.js | Complaint notifications |

---

## SECTION 7 — REQUIRED DATABASE MIGRATIONS (Phase 8)

```sql
-- New tables needed:
1. drivers (id, name, phone, provider_id, qualifications, authorized_machines[], 
            experience_years, avg_rating, complaint_count, status, suspended_until)
2. driver_availability (driver_id, date, from_time, to_time, status)
3. driver_assignments (booking_id, driver_id, assigned_at, assigned_by, status)
4. machine_operating_sessions (booking_id, machine_id, driver_id, field_id, 
                                start_time, end_time, operation_status,
                                estimated_acres, verified_acres, telemetry_count)
5. booking_status_history (booking_id, prev_status, new_status, changed_by, 
                           timestamp, reason)
6. farmer_complaints (id, farmer_id, booking_id, machine_id, driver_id,
                     categories[], description, evidence_urls[], status,
                     reference_code, submitted_at, resolved_at, resolution)
7. complaint_actions (complaint_id, actor_id, action_type, notes, created_at)
8. machine_reviews (booking_id, farmer_id, machine_id, rating, reliability,
                   work_quality, condition, comments, created_at)
9. driver_reviews (booking_id, farmer_id, driver_id, rating, punctuality,
                  behaviour, professionalism, comments, created_at)
10. voice_conversations (id, farmer_id, session_id, language, state_json,
                        created_at, last_active, expires_at)

-- Alter bookings:
ALTER TABLE bookings ADD driver_id UUID REFERENCES drivers(id);
ALTER TABLE bookings ADD field_id UUID (already in phase7 migration);
ALTER TABLE bookings ADD booking_reference VARCHAR(20) UNIQUE; -- e.g. KH-2026-00123
ALTER TABLE bookings ALTER COLUMN status TYPE VARCHAR(50);
-- Extend status CHECK to 13-state workflow
```

---

## SECTION 8 — EXTERNAL DEPENDENCIES AND CREDENTIALS

| Dependency | Status | Required For |
|---|---|---|
| Supabase URL + keys | Configured via env | All DB operations |
| Clerk keys | Configured via env | Auth (but NOT being used in API routes currently) |
| MQTT broker | test.mosquitto.org (public) | Sensor telemetry |
| Twilio | Needs SID + token | SMS booking |
| Firebase | Needs project credentials | Push notifications |
| **LLM API key** | ❌ NOT CONFIGURED | True conversational AI |
| FIRMS MAP_KEY | Optional | Live satellite fire data |
| Copernicus | Optional | Sentinel-2 bands |

**BLOCKER:** No LLM API key is configured. The voice assistant cannot be truly LLM-powered without one. Options:
- OpenAI GPT-4o (recommended — best Indic language support via whisper + gpt-4o)  
- Google Gemini 1.5 Flash (free tier, good Hindi/Bengali)
- Groq (fast, free tier, llama3)
- Ollama local (no cost, works offline)

---

## SECTION 9 — IMPLEMENTATION RISKS

| Risk | Severity | Mitigation |
|---|---|---|
| Clerk not enforced in API — custom JWT used | HIGH | Migrate API auth to Clerk middleware |
| Hardcoded demo credentials in production path | HIGH | Remove immediately |
| mockBookings used when DB not configured | HIGH | Return empty + clear error |
| No LLM configured — voice is keyword-based | HIGH | Add LLM key (Gemini free tier works) |
| Duplicate balance in farmer_profiles vs ledger | MEDIUM | Phase7 migration handles this |
| No driver table — blocking booking workflow | HIGH | Add in phase 8 migration |
| No complaint table — blocking complaint flow | HIGH | Add in phase 8 migration |
| No booking status history — no audit trail | MEDIUM | Add in phase 8 migration |

---

## SECTION 10 — IMPLEMENTATION ROADMAP (Approved Stages)

### Stage A — Immediate fixes (no new features, blocks removed)
1. Remove hardcoded credentials from auth.js — Clerk only
2. Remove mockBookings fabrication — empty list + DB error on no config
3. Fix hardcoded rate fallbacks — show "pricing not configured"
4. Add missing env vars to .env.example (LLM_API_KEY, LLM_PROVIDER)

### Stage B — Database migrations
1. Phase 8 SQL: drivers, driver_assignments, driver_availability
2. Phase 8 SQL: farmer_complaints, complaint_actions, complaint_evidence
3. Phase 8 SQL: machine_reviews, driver_reviews
4. Phase 8 SQL: machine_operating_sessions, booking_status_history
5. Phase 8 SQL: voice_conversations
6. Alter bookings: driver_id, booking_reference, 13-state status

### Stage C — LLM Voice Assistant
1. Connect LLM (Gemini / OpenAI / Groq) to Python AI engine
2. Build tool-calling framework (12 tools)
3. Build voice session persistence
4. Build correction + context intelligence
5. Connect to booking page (web + mobile)

### Stage D — Driver Management
1. Driver CRUD + admin UI
2. Driver availability calendar
3. Driver assignment with conflict detection
4. Driver notification on assignment

### Stage E — Booking Approval Workflow
1. 13-status booking workflow
2. Admin approval dashboard
3. Driver assignment during approval
4. Booking status history
5. Farmer notification at each step

### Stage F — Complaint System
1. Complaint submission (voice + form + photo)
2. Admin complaint dashboard
3. Complaint → machine safety hold integration
4. Status notifications to farmer

### Stage G — Reviews
1. Machine review (post-completion)
2. Driver review (post-completion)
3. Rating aggregation in machine/driver profiles
4. Admin review moderation

### Stage H — Machine Operating Sessions + Tracking
1. Session start/end from booking lifecycle
2. Telemetry linked to session
3. Farmer-facing tracking page with real GPS
4. Voice: "where is my machine?"

### Stage I — Testing
1. All automated tests for stages A–H
2. End-to-end journey test

---

## SECTION 11 — CONCLUSION

**KrishiHub has a strong foundation.** The IoT pipeline, Green Credits ledger (phase7), AI ML engine, satellite burn detection, scheme RAG, work verification, and existing farmer/admin UIs are all solid.

**Critical gaps before this qualifies as a production platform:**
1. Remove all hardcoded business data (auth.js, bookings.js)
2. Add LLM for true conversational AI
3. Add drivers, complaints, reviews (zero implementation)
4. Connect Clerk to API layer properly
5. Add booking status history + 13-state workflow

**Recommendation:** Proceed with Stage A immediately (hardcoded data removal), then Stage B (DB), then Stage C (LLM) in parallel with Stage D (Drivers).

---
*Audit complete. Ready for implementation approval.*
