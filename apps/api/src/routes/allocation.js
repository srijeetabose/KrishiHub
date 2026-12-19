/**
 * Intelligent Machinery Allocation Routes
 * Proxies to Python AI allocation engine (greedy + 2-opt)
 */
const express = require('express');
const axios = require('axios');
const router = express.Router();

const AI_ENGINE_URL = process.env.AI_ENGINE_URL || 'http://localhost:8000';

// POST /api/v1/allocation/plan
// Body: { bookings: [], machines: [] }
// Returns: AllocationPlan with per-booking assignments + KPIs
router.post('/plan', async (req, res) => {
  try {
    const { bookings, machines } = req.body;
    if (!Array.isArray(bookings) || !Array.isArray(machines)) {
      return res.status(400).json({ error: 'bookings and machines arrays are required' });
    }

    const response = await axios.post(`${AI_ENGINE_URL}/allocation/plan`, req.body, {
      timeout: 15000,
    });
    res.json(response.data);
  } catch (error) {
    console.error('Allocation error:', error.response?.data || error.message);
    res.status(error.response?.status || 500).json({
      error: 'Allocation planning failed',
      detail: error.response?.data?.detail || error.message,
    });
  }
});

// GET /api/v1/allocation/auto - Auto-allocate pending bookings from DB
router.get('/auto', async (req, res) => {
  try {
    const { createClient } = require('@supabase/supabase-js');
    const supabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    );

    // Fetch pending bookings
    const { data: rawBookings, error: bErr } = await supabase
      .from('bookings')
      .select('id, farmer_id, machine_type, acres, field_lat, field_lng, district, state, scheduled_date, notes')
      .eq('status', 'pending')
      .limit(50);

    if (bErr) throw bErr;

    // Fetch available machines
    const { data: rawMachines, error: mErr } = await supabase
      .from('machines')
      .select('id, device_id, name, type, status, district, state, latitude, longitude, fuel_level, engine_hours')
      .eq('status', 'available');

    if (mErr) throw mErr;

    if (!rawBookings?.length || !rawMachines?.length) {
      return res.json({
        message: 'No pending bookings or available machines',
        assignments: [],
        unallocated_booking_ids: [],
        kpis: { allocated: 0, unallocated: 0 },
      });
    }

    // Fetch latest maintenance risk for each machine
    const { data: riskData } = await supabase
      .from('maintenance_logs')
      .select('machine_id, risk_level')
      .order('created_at', { ascending: false })
      .limit(rawMachines.length * 2);

    const riskMap = {};
    (riskData || []).forEach(r => {
      if (!riskMap[r.machine_id]) riskMap[r.machine_id] = r.risk_level;
    });

    const bookings = rawBookings.map(b => ({
      id: b.id,
      farmer_id: b.farmer_id,
      machine_type: b.machine_type || 'tractor',
      acres: b.acres || 1,
      field_lat: b.field_lat || 30.9,
      field_lng: b.field_lng || 75.8,
      earliest_start: b.scheduled_date || new Date().toISOString(),
      latest_end: new Date(Date.now() + 7 * 86400000).toISOString(),
      district: b.district || '',
      state: b.state || '',
    }));

    const machines = rawMachines.map(m => ({
      id: m.id,
      device_id: m.device_id || m.id,
      name: m.name,
      type: m.type || 'tractor',
      status: m.status,
      lat: m.latitude || 30.9,
      lng: m.longitude || 75.8,
      district: m.district || '',
      state: m.state || '',
      fuel_level: m.fuel_level || 80,
      engine_hours: m.engine_hours || 0,
      health_risk: riskMap[m.id] || 'low',
    }));

    const response = await axios.post(`${AI_ENGINE_URL}/allocation/plan`,
      { bookings, machines }, { timeout: 15000 });

    res.json(response.data);
  } catch (error) {
    console.error('Auto allocation error:', error.response?.data || error.message);
    res.status(error.response?.status || 500).json({
      error: 'Auto allocation failed',
      detail: error.response?.data?.detail || error.message,
    });
  }
});

module.exports = router;
