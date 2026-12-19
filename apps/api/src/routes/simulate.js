/**
 * IoT Simulator API
 * =================
 * Injects synthetic sensor data directly into machineStates (in-memory)
 * and emits Socket.io `device_update` events — exactly as if the data
 * came from a real MQTT device.
 *
 * Also persists a sensor_log row so the vibration graph on the receipt
 * page populates.
 *
 * Endpoints:
 *   POST /api/v1/simulate/push          — inject one reading
 *   POST /api/v1/simulate/start/:id     — start auto-loop for a machine
 *   POST /api/v1/simulate/stop/:id      — stop auto-loop
 *   GET  /api/v1/simulate/running       — list active loops
 *   POST /api/v1/simulate/booking/:id   — run a full work session
 *                                         for a booking (idle→tilling→done)
 *
 * States and their sensor profiles:
 *   idle      — engine on, low vibration, stationary
 *   transit   — moving on road, medium vibration, speed 15–30 km/h
 *   tilling   — working in field, high vibration, slow speed 2–5 km/h
 *   overheat  — tilling but temp > 90°C (triggers alerts)
 */

'use strict';

const express = require('express');
const router  = express.Router();
const db      = require('../services/database');

// Active simulation loops  machineId → NodeJS interval handle
const loops = new Map();

// ── Sensor profiles ───────────────────────────────────────────────────────
const PROFILES = {
  idle: () => ({
    temp:        40 + Math.random() * 5,
    vib_x:       (Math.random() - 0.5) * 0.05,
    vib_y:       (Math.random() - 0.5) * 0.05,
    vib_z:       (Math.random() - 0.5) * 0.05,
    speed:       0,
    fuel_level:  65 + Math.random() * 20,
    engine_hours:1200 + Math.floor(Math.random() * 100),
    state:       'idle',
  }),
  transit: () => ({
    temp:        52 + Math.random() * 8,
    vib_x:       0.15 + Math.random() * 0.15,
    vib_y:       0.10 + Math.random() * 0.10,
    vib_z:       0.08 + Math.random() * 0.08,
    speed:       15 + Math.random() * 20,
    fuel_level:  55 + Math.random() * 15,
    engine_hours:1210 + Math.floor(Math.random() * 100),
    state:       'active',
  }),
  tilling: () => ({
    temp:        65 + Math.random() * 10,
    vib_x:       0.55 + Math.random() * 0.3,
    vib_y:       0.50 + Math.random() * 0.3,
    vib_z:       0.45 + Math.random() * 0.3,
    speed:       2.5 + Math.random() * 3,
    fuel_level:  45 + Math.random() * 20,
    engine_hours:1220 + Math.floor(Math.random() * 100),
    state:       'active',
  }),
  overheat: () => ({
    temp:        92 + Math.random() * 10,
    vib_x:       0.60 + Math.random() * 0.3,
    vib_y:       0.55 + Math.random() * 0.3,
    vib_z:       0.50 + Math.random() * 0.3,
    speed:       1.5 + Math.random() * 2,
    fuel_level:  20 + Math.random() * 15,
    engine_hours:1300 + Math.floor(Math.random() * 100),
    state:       'active',
  }),
};

// ── Core inject function ──────────────────────────────────────────────────
function injectReading(app, machineId, profile, gps) {
  const io           = app.get('io');
  const machineStates= app.get('machineStates');

  const p = PROFILES[profile] ? PROFILES[profile]() : PROFILES.idle();

  // Compute composite vibration magnitude → map to 0-100 scale
  const vibMag = Math.sqrt(p.vib_x ** 2 + p.vib_y ** 2 + p.vib_z ** 2);
  // 0-2 g range → 0-100
  const vibration = Math.min(Math.round(vibMag * 50), 100);

  // Build alerts
  const alerts = [];
  if (p.temp > 90) alerts.push({ type: 'overheat', message: `Temperature ${p.temp.toFixed(1)}°C exceeds safe limit`, severity: 'critical' });
  if (vibMag > 0.75) alerts.push({ type: 'high_vibration', message: `Vibration ${vibMag.toFixed(2)} g — check machine`, severity: 'warning' });
  if (p.fuel_level < 15) alerts.push({ type: 'low_fuel', message: `Fuel ${p.fuel_level.toFixed(0)}% — refuel soon`, severity: 'warning' });

  const machineData = {
    id:          machineId,
    temp:        +p.temp.toFixed(1),
    vibration:   { x: +p.vib_x.toFixed(3), y: +p.vib_y.toFixed(3), z: +p.vib_z.toFixed(3) },
    gps:         gps || { lat: 22.6214, lng: 88.4785 },
    speed:       +p.speed.toFixed(1),
    fuelLevel:   +p.fuel_level.toFixed(0),
    engineHours: p.engine_hours,
    state:       p.state,
    alerts,
    timestamp:   Date.now(),
    // Extra field for sensor_log persistence
    _vibration:  vibration,
  };

  // Inject into in-memory store
  machineStates.set(machineId, machineData);

  // Emit to all connected dashboards/farmers
  io.emit('device_update', machineData);

  // Persist to sensor_logs so the receipt vibration graph fills up
  // Use immediate insert (not batched) so receipt graph updates within seconds
  if (db.isConfigured()) {
    const supabase = db.getClient ? db.getClient() : null;
    if (supabase) {
      const log = {
        device_id:   machineId,
        temperature: machineData.temp,
        vibration_x: machineData.vibration.x,
        vibration_y: machineData.vibration.y,
        vibration_z: machineData.vibration.z,
        latitude:    machineData.gps?.lat || null,
        longitude:   machineData.gps?.lng || null,
        speed:       machineData.speed,
        state:       machineData.state,
        alerts:      machineData.alerts?.length > 0 ? machineData.alerts : null,
        timestamp:   new Date(machineData.timestamp).toISOString(),
      };
      supabase.from('sensor_logs').insert(log).then(({ error }) => {
        if (error && !error.message.includes('machine_id')) {
          // Fall back to batched write if direct insert fails
          db.queueSensorLog(machineData).catch(() => {});
        }
      }).catch(() => {
        db.queueSensorLog(machineData).catch(() => {});
      });
    } else {
      db.queueSensorLog(machineData).catch(() => {});
    }
  }

  return machineData;
}

// ── POST /api/v1/simulate/push ────────────────────────────────────────────
// Inject one reading immediately
router.post('/push', (req, res) => {
  const { machine_id, profile = 'tilling', gps } = req.body;
  if (!machine_id) return res.status(400).json({ error: 'machine_id required' });

  const data = injectReading(req.app, machine_id, profile, gps);
  res.json({ success: true, data });
});

// ── POST /api/v1/simulate/start/:id ──────────────────────────────────────
// Start auto-loop: inject a reading every `interval` ms
router.post('/start/:id', (req, res) => {
  const machineId = req.params.id;
  const { profile = 'tilling', interval_ms = 2000, gps } = req.body;

  // Clear any existing loop for this machine
  if (loops.has(machineId)) clearInterval(loops.get(machineId));

  const handle = setInterval(() => {
    injectReading(req.app, machineId, profile, gps);
  }, Math.max(500, parseInt(interval_ms) || 2000));

  loops.set(machineId, handle);

  // Inject one immediately so the UI responds right away
  const first = injectReading(req.app, machineId, profile, gps);
  res.json({ success: true, machine_id: machineId, profile, interval_ms, first });
});

// ── POST /api/v1/simulate/stop/:id ───────────────────────────────────────
router.post('/stop/:id', (req, res) => {
  const machineId = req.params.id;
  if (loops.has(machineId)) {
    clearInterval(loops.get(machineId));
    loops.delete(machineId);
    res.json({ success: true, message: `Simulation stopped for ${machineId}` });
  } else {
    res.json({ success: true, message: 'No active simulation for this machine' });
  }
});

// ── GET /api/v1/simulate/running ──────────────────────────────────────────
router.get('/running', (req, res) => {
  res.json({ running: [...loops.keys()] });
});

// ── POST /api/v1/simulate/booking/:bookingId ─────────────────────────────
// Runs a full demo session for a booking:
//   Phase 1 (30s): idle        — machine warming up
//   Phase 2 (60s): transit     — machine travelling to field
//   Phase 3 (120s): tilling    — work in progress (populates vibration graph)
//   Phase 4: idle → stops      — work done
// Also advances the booking status automatically.
router.post('/booking/:bookingId', async (req, res) => {
  const { bookingId } = req.params;
  if (!db.isConfigured()) return res.status(503).json({ error: 'Database required' });

  const supabase = db.getClient();

  // Fetch the booking to get machine_id + GPS of field
  const { data: booking, error: bErr } = await supabase
    .from('bookings').select('id, machine_id, status')
    .eq('id', bookingId).single();
  if (bErr || !booking) return res.status(404).json({ error: 'Booking not found' });

  const machineId = booking.machine_id;

  // Fetch machine GPS
  const { data: machine } = await supabase
    .from('machines').select('device_id, last_location').eq('id', machineId).single();
  const deviceId = machine?.device_id || machineId;
  let gps = { lat: 22.6214, lng: 88.4785 };
  try {
    const loc = typeof machine?.last_location === 'string'
      ? JSON.parse(machine.last_location) : machine?.last_location;
    if (loc?.lat) gps = { lat: loc.lat, lng: loc.lng };
  } catch {}

  // Helper: advance booking status
  const advanceStatus = async (newStatus) => {
    await supabase.from('bookings').update({ status: newStatus }).eq('id', bookingId);
    req.app.get('io').emit('booking_update', { id: bookingId, status: newStatus });
    req.app.get('io').emit(`booking_${bookingId}`, { id: bookingId, status: newStatus });
  };

  res.json({ success: true, message: 'Demo session started', bookingId, machineId: deviceId });

  // Run asynchronously so the response returns immediately
  // duration_s: total demo duration in seconds (default 30s for quick demo)
  const totalSecs = Math.max(10, parseInt(req.body?.duration_s) || 30);
  // Phase split: 15% idle, 20% transit, 55% tilling, 10% idle
  const p1 = Math.round(totalSecs * 0.15) * 1000;  // idle/dispatched
  const p2 = Math.round(totalSecs * 0.20) * 1000;  // transit/arrived
  const p3 = Math.round(totalSecs * 0.55) * 1000;  // tilling/in_progress
  const p4 = Math.round(totalSecs * 0.10) * 1000;  // idle/completing

  (async () => {
    console.log(`🎬 Demo started for booking ${bookingId} — ${totalSecs}s total`);

    // Phase 1: dispatched + idle readings
    await advanceStatus('dispatched');
    const h1 = setInterval(() => injectReading(req.app, deviceId, 'idle', gps), 1000);
    await new Promise(r => setTimeout(r, p1));
    clearInterval(h1);

    // Phase 2: arrived + transit readings
    await advanceStatus('arrived');
    const h2 = setInterval(() => injectReading(req.app, deviceId, 'transit', gps), 1000);
    await new Promise(r => setTimeout(r, p2));
    clearInterval(h2);

    // Phase 3: in_progress + tilling (THIS fills the green vibration graph)
    await advanceStatus('in_progress');
    const h3 = setInterval(() => injectReading(req.app, deviceId, 'tilling', gps), 1000);
    await new Promise(r => setTimeout(r, p3));
    clearInterval(h3);

    // Phase 4: completing + idle
    const h4 = setInterval(() => injectReading(req.app, deviceId, 'idle', gps), 1000);
    await new Promise(r => setTimeout(r, p4));
    clearInterval(h4);

    await advanceStatus('completed');
    req.app.get('io').emit(`booking_${bookingId}`, { id: bookingId, status: 'completed' });
    console.log(`✅ Demo complete for booking ${bookingId}`);
  })();
});

module.exports = router;
