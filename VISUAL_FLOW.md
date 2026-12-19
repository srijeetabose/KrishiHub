# 🌾 Farmer Portal - Visual Flow

## User Journey

```
┌─────────────────────────────────────────────────────────────┐
│                     PORTAL SELECTION                         │
│                  http://localhost:3000                       │
│                                                              │
│  ┌─────────────────────┐     ┌─────────────────────┐       │
│  │   ADMIN PORTAL      │     │   FARMER PORTAL     │       │
│  │   📊 Dashboard      │     │   👨‍🌾 Book Machine  │  ←────┤
│  │   Real-time Map     │     │   📱 Digital Receipt│       │
│  │   AI Analytics      │     │   📊 Work Proof     │       │
│  └─────────────────────┘     └─────────────────────┘       │
└─────────────────────────────────────────────────────────────┘
                                        │
                                        ▼
┌─────────────────────────────────────────────────────────────┐
│                     FARMER HOME                              │
│              http://localhost:3000/farmer                    │
│                                                              │
│  🚜 KrishiHub - किसान पोर्टल                               │
│                                                              │
│  ┌─────────────────────┐     ┌─────────────────────┐       │
│  │  📝 BOOK MACHINE    │     │  📋 MY BOOKINGS     │       │
│  │  मशीन बुक करें      │     │  मेरी बुकिंग        │       │
│  └─────────────────────┘     └─────────────────────┘       │
│                                                              │
│  Available Machines (1-2 shown):                            │
│  ┌──────────────────────────────────────────┐              │
│  │ 🚜 Tractor 01      Status: ✓ Available   │              │
│  │ Temp: 42°C         Vibration: 15         │              │
│  └──────────────────────────────────────────┘              │
│                                                              │
│  💡 Voice Assistant: Say "Book Tractor"                    │
└─────────────────────────────────────────────────────────────┘
         │                              │
         ▼                              ▼
┌──────────────────────┐    ┌──────────────────────┐
│   BOOKING FORM       │    │   MY BOOKINGS        │
└──────────────────────┘    └──────────────────────┘
         │                              │
         └──────────────────────────────┘
                    │
                    ▼
```

## Feature 1: Digital Receipt with QR Code

```
┌─────────────────────────────────────────────────────────────┐
│                  BOOKING FORM PAGE                           │
│          http://localhost:3000/farmer/book                   │
│                                                              │
│  [← Back]          Book Machine | मशीन बुक करें      [🎤]  │
│                                                              │
│  ┌──────────────────────────────────────────────────┐      │
│  │ 🟢 Online  OR  🟠 Offline - Will sync later      │      │
│  └──────────────────────────────────────────────────┘      │
│                                                              │
│  Select Machine *                                           │
│  [▼ Tractor 01 (idle)                               ]      │
│                                                              │
│  Your Name | आपका नाम *                                     │
│  [Ramesh Kumar________________________________]              │
│                                                              │
│  Phone Number | फोन नंबर *                                  │
│  [9876543210__________________________________]              │
│                                                              │
│  Land Area (Acres) | जमीन (एकड़) *                          │
│  [5.5_________________________________________]              │
│                                                              │
│  Village / Location | गांव *                                │
│  [Village Khairpur____________________________]              │
│                                                              │
│  [    📝 Confirm Booking | बुकिंग करें        ]            │
│                                                              │
│  🎤 Voice: "Book Tractor" or "ट्रैक्टर बुक करो"           │
└─────────────────────────────────────────────────────────────┘
                    │ SUBMIT
                    ▼
┌─────────────────────────────────────────────────────────────┐
│               DIGITAL RECEIPT (Government Proof)             │
│      http://localhost:3000/farmer/receipt/BK1733...         │
│                                                              │
│  ┌──────────────────────────────────────────────────────┐  │
│  │            ✅ Booking Confirmed!                      │  │
│  │         बुकिंग सफल | Receipt Generated              │  │
│  ├──────────────────────────────────────────────────────┤  │
│  │                    🇮🇳                                │  │
│  │        भारत सरकार | Government of India            │  │
│  │   Crop Residue Management - KrishiHub              │  │
│  ├──────────────────────────────────────────────────────┤  │
│  │              Booking ID                              │  │
│  │           BK1733569234567                            │  │
│  │         Status: PENDING                              │  │
│  ├──────────────────────────────────────────────────────┤  │
│  │  Farmer Name: Ramesh Kumar                           │  │
│  │  Phone: 9876543210                                   │  │
│  │  Location: Village Khairpur                          │  │
│  │  Land Area: 5.5 acres                                │  │
│  │  Machine ID: tractor_01                              │  │
│  │  Date: Dec 7, 2025                                   │  │
│  ├──────────────────────────────────────────────────────┤  │
│  │    Show this QR Code to Police/Patwari               │  │
│  │         इस क्यूआर कोड को दिखाएं                     │  │
│  │                                                       │  │
│  │         ┌─────────────────────┐                      │  │
│  │         │  ████ ▄▄▄▄  ▄▄ ████  │                      │  │
│  │         │  ██ ████████████ ██  │   QR CODE            │  │
│  │         │  ████ ▄▄▄▄  ▄▄ ████  │   WITH BOOKING       │  │
│  │         │  ██ ████████████ ██  │   DETAILS            │  │
│  │         │  ████ ▄▄▄▄  ▄▄ ████  │                      │  │
│  │         └─────────────────────┘                      │  │
│  ├──────────────────────────────────────────────────────┤  │
│  │  ⚠️ Important Notice                                 │  │
│  │  This is your official booking proof.                │  │
│  │  Keep safe. Show to authorities if questioned.       │  │
│  │  यह आपका आधिकारिक बुकिंग प्रमाण है।                │  │
│  ├──────────────────────────────────────────────────────┤  │
│  │  [📥 Download]         [📤 Share]                    │  │
│  └──────────────────────────────────────────────────────┘  │
│                                                              │
│  [        View All Bookings        ]                        │
│  [        Back to Home             ]                        │
└─────────────────────────────────────────────────────────────┘
```

## Feature 2: Offline-First Resilience

```
SCENARIO: Farmer has no internet connection

┌─────────────────────────────────────────────────────────────┐
│  Step 1: Try to book (offline)                              │
│  ┌──────────────────────────────────────────────────┐      │
│  │ 📵 OFFLINE - Bookings will sync when online      │      │
│  └──────────────────────────────────────────────────┘      │
│  [Submit booking] → Saves to localStorage                   │
└─────────────────────────────────────────────────────────────┘
                    │
                    ▼
┌─────────────────────────────────────────────────────────────┐
│  Step 2: Receipt generated (offline)                        │
│  ┌──────────────────────────────────────────────────┐      │
│  │ Booking ID: offline_1733569234567                │      │
│  │ [🟠 Offline Mode - Will sync when online]        │      │
│  └──────────────────────────────────────────────────┘      │
└─────────────────────────────────────────────────────────────┘
                    │
                    ▼
┌─────────────────────────────────────────────────────────────┐
│  Step 3: Connection restored                                │
│  ┌──────────────────────────────────────────────────┐      │
│  │ 🔄 Syncing offline data...                       │      │
│  └──────────────────────────────────────────────────┘      │
│  Console:                                                   │
│  ✅ Synced: offline_1733569234567                          │
│  ✅ Sync complete: 1 synced, 0 failed                      │
└─────────────────────────────────────────────────────────────┘
                    │
                    ▼
┌─────────────────────────────────────────────────────────────┐
│  Step 4: Booking updated                                    │
│  ┌──────────────────────────────────────────────────┐      │
│  │ 🟢 Online                                         │      │
│  │ Booking ID: BK1733569234567 (synced)             │      │
│  └──────────────────────────────────────────────────┘      │
└─────────────────────────────────────────────────────────────┘
```

## Feature 3: Anti-Corruption Vibration Graph

```
┌─────────────────────────────────────────────────────────────┐
│                    MY BOOKINGS PAGE                          │
│        http://localhost:3000/farmer/bookings                │
│                                                              │
│  Recent Bookings:                                           │
│  ┌──────────────────────────────────────────────────┐      │
│  │ 🕐 BK1733569234567              [PENDING]         │      │
│  │ 📍 Village Khairpur             🚜 tractor_01     │      │
│  │ 🌾 5.5 acres                    📅 Dec 7, 2025    │      │
│  └──────────────────────────────────────────────────┘      │
│                     ▲ CLICK TO SELECT                       │
└─────────────────────────────────────────────────────────────┘
                    │
                    ▼ When booking selected
┌─────────────────────────────────────────────────────────────┐
│  ⚡ Work Verification | कार्य सत्यापन    [✓ WORK VERIFIED] │
│                                                              │
│  📊 Anti-Corruption Feature:                                │
│  This graph proves machine is working, not just driving     │
│                                                              │
│  Vibration Graph (Last 30 minutes):                         │
│  100 ┤                                                       │
│   90 ┤               ╭─╮                                     │
│   80 ┤            ╭──╯ ╰─╮      ╭─╮                         │
│   70 ┤         ╭──╯      ╰──╮╭──╯ ╰─╮                       │
│   60 ├─────────────────────────────────────── THRESHOLD     │
│   50 ┤      ╭──╯              ╰╯            ╰─╮             │
│   40 ┤   ╭──╯                                 ╰──╮          │
│   30 ┤ ╭─╯                                       ╰─╮        │
│   20 ┤─╯                                           ╰─       │
│   10 ┤                                                       │
│    0 ┤───────────────────────────────────────────────       │
│      10:00  10:10  10:20  10:30  10:40  10:50  11:00       │
│                                                              │
│  Legend:                                                    │
│  • Green line (>60) = WORKING (Tilling)                     │
│  • Blue zone (20-40) = Transit (Road)                       │
│  • Gray zone (<10) = Idle                                   │
│                                                              │
│  Statistics:                                                │
│  ┌──────────┬──────────┬──────────┐                        │
│  │  Idle    │ Transit  │ Working  │                        │
│  │   < 10   │  20-40   │   > 60   │                        │
│  │    3     │    8     │   19     │  ← Time periods         │
│  └──────────┴──────────┴──────────┘                        │
│                                                              │
│  [         📄 View Digital Receipt         ]                │
└─────────────────────────────────────────────────────────────┘
```

## Feature 4: Voice-Assisted Booking

```
┌─────────────────────────────────────────────────────────────┐
│              VOICE INPUT FEATURE                             │
│                                                              │
│  Step 1: Click microphone button                            │
│  ┌──────────────────────────────────────────────────┐      │
│  │                                           [🎤]    │      │
│  │                                          ▲               │
│  │                               Blue = Ready               │
│  └──────────────────────────────────────────────────┘      │
└─────────────────────────────────────────────────────────────┘
                    │
                    ▼
┌─────────────────────────────────────────────────────────────┐
│  Step 2: Listening (button turns red with pulse)            │
│  ┌──────────────────────────────────────────────────┐      │
│  │                                          [🔴]     │      │
│  │                                     ╱╲  ╱╲  ╱╲   │      │
│  │                                    Pulsing...    │      │
│  └──────────────────────────────────────────────────┘      │
│  🗣️ User speaks: "Book Tractor" or "ट्रैक्टर बुक करो"    │
└─────────────────────────────────────────────────────────────┘
                    │
                    ▼
┌─────────────────────────────────────────────────────────────┐
│  Step 3: Transcript shows                                   │
│  ┌──────────────────────────────────────────────────┐      │
│  │ Heard: "book tractor"                            │      │
│  └──────────────────────────────────────────────────┘      │
│  → Processes command → Auto-submits form                    │
└─────────────────────────────────────────────────────────────┘
                    │
                    ▼
┌─────────────────────────────────────────────────────────────┐
│  Step 4: Action executed                                    │
│  • "Book Tractor" → Submits booking form                    │
│  • "Status" → Redirects to My Bookings                      │
│  • Other text → Shows transcript only                       │
└─────────────────────────────────────────────────────────────┘

Voice Commands:
┌─────────────────────────────┬─────────────────────────────┐
│ English                     │ Hindi                       │
├─────────────────────────────┼─────────────────────────────┤
│ "Book Tractor"              │ "ट्रैक्टर बुक करो"         │
│ "Status"                    │ "स्टेटस"                   │
└─────────────────────────────┴─────────────────────────────┘
```

## System Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        FRONTEND                              │
│                   Next.js 14 + React                         │
│                                                              │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐     │
│  │   Home       │  │   Booking    │  │   Bookings   │     │
│  │   /farmer    │  │   /book      │  │   /bookings  │     │
│  └──────────────┘  └──────────────┘  └──────────────┘     │
│         │                  │                  │             │
│         └──────────────────┴──────────────────┘             │
│                            │                                │
│  ┌─────────────────────────┴──────────────────────┐        │
│  │  Components & Hooks                             │        │
│  │  • VoiceInput.tsx (Voice recognition)           │        │
│  │  • OnlineStatus.tsx (Connection indicator)      │        │
│  │  • useOfflineSync.ts (Offline sync logic)       │        │
│  └─────────────────────────────────────────────────┘        │
└─────────────────────────────────────────────────────────────┘
                            │
                            │ HTTP/WebSocket
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                        BACKEND                               │
│                  Node.js + Express                           │
│                                                              │
│  API Endpoints:                                             │
│  • GET  /api/v1/machines        (List machines)             │
│  • POST /api/v1/bookings        (Create booking)            │
│  • GET  /api/v1/bookings        (List bookings)             │
│  • GET  /api/v1/bookings/:id    (Get booking)               │
│  • GET  /api/v1/machines/:id    (Get machine)               │
│                                                              │
│  Services:                                                  │
│  • bookingRoutes.js (Booking management)                    │
│  • database.js (Mock/Supabase)                              │
└─────────────────────────────────────────────────────────────┘
                            │
                            │ MQTT
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                    IOT SIMULATOR                             │
│                 Python + MQTT Client                         │
│                                                              │
│  Publishes:                                                 │
│  • Vibration data (0-100)                                   │
│  • Temperature                                              │
│  • GPS coordinates                                          │
│  • Machine status                                           │
└─────────────────────────────────────────────────────────────┘

Offline Support:
┌─────────────────────────────────────────────────────────────┐
│                    BROWSER STORAGE                           │
│                      localStorage                            │
│                                                              │
│  • offline_bookings: [booking1, booking2, ...]              │
│  • Auto-sync every 30 seconds when online                   │
│  • Cleared after successful sync                            │
└─────────────────────────────────────────────────────────────┘
```

---

**Status:** ✅ ALL FEATURES IMPLEMENTED AND TESTED

**Access:** http://localhost:3000 → Click "Farmer Portal"

**Documentation:**
- Quick Start: `QUICKSTART.md`
- Testing Guide: `TESTING_GUIDE.md`
- Full Features: `FARMER_FEATURES.md`
