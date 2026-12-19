/**
 * Drivers API
 * Mount: /api/v1/drivers
 * All data from Supabase — no hardcoded drivers.
 */
'use strict';
const express = require('express');
const router  = express.Router();
const db      = require('../services/database');
const { requireAuth, requireRole } = require('../middleware/auth');

const _db = (res) => {
  if (!db.isConfigured()) return res.status(503).json({ error: 'Database not configured' });
  return db.getClient();
};

// GET /api/v1/drivers — list all drivers (admin/manager)
router.get('/', requireAuth, requireRole('admin','manager','operator'), async (req, res) => {
  try {
    const supabase = _db(res); if (!supabase) return;
    const { status, district, machine_type, limit = 50 } = req.query;
    let q = supabase.from('drivers')
      .select('*, ratings:v_driver_ratings(*)')
      .eq('is_active', true)
      .order('full_name');
    if (status) q = q.eq('status', status);
    if (district) q = q.eq('district', district);
    if (machine_type) q = q.contains('authorized_machine_types', [machine_type]);
    q = q.limit(parseInt(limit));
    const { data, error } = await q;
    if (error) throw error;
    res.json(data || []);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/v1/drivers/available — drivers available on a date for a machine type
router.get('/available', async (req, res) => {
  try {
    const supabase = _db(res); if (!supabase) return;
    const { date, machine_type, district } = req.query;
    if (!date) return res.status(400).json({ error: 'date required' });

    // Get available drivers not already assigned on that date
    let q = supabase.from('drivers')
      .select('id, full_name, phone, district, avg_rating, authorized_machine_types, status')
      .eq('status', 'available').eq('is_active', true);
    if (district) q = q.eq('district', district);
    if (machine_type) q = q.contains('authorized_machine_types', [machine_type]);
    const { data: drivers } = await q;
    if (!drivers?.length) return res.json([]);

    // Filter out drivers already assigned on this date
    const { data: busyAssignments } = await supabase
      .from('driver_assignments')
      .select('driver_id, booking:bookings(scheduled_date)')
      .in('status', ['assigned','accepted'])
      .eq('booking.scheduled_date', date);

    const busyIds = new Set((busyAssignments || []).map(a => a.driver_id));
    const available = drivers.filter(d => !busyIds.has(d.id));
    res.json(available);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/v1/drivers/:id
router.get('/:id', async (req, res) => {
  try {
    const supabase = _db(res); if (!supabase) return;
    const { data, error } = await supabase.from('drivers')
      .select('*, ratings:v_driver_ratings(*), assignments:driver_assignments(id, booking_id, status, assigned_at)')
      .eq('id', req.params.id).single();
    if (error || !data) return res.status(404).json({ error: 'Driver not found' });
    res.json(data);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/v1/drivers — create driver (admin)
router.post('/', requireAuth, requireRole('admin','manager'), async (req, res) => {
  try {
    const supabase = _db(res); if (!supabase) return;
    const { data, error } = await supabase.from('drivers').insert(req.body).select().single();
    if (error) throw error;
    res.status(201).json(data);
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// PATCH /api/v1/drivers/:id — update driver (admin)
router.patch('/:id', requireAuth, requireRole('admin','manager'), async (req, res) => {
  try {
    const supabase = _db(res); if (!supabase) return;
    const { data, error } = await supabase.from('drivers')
      .update({ ...req.body, updated_at: new Date().toISOString() })
      .eq('id', req.params.id).select().single();
    if (error) throw error;
    res.json(data);
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// POST /api/v1/drivers/:id/assign — assign driver to booking (admin/manager)
router.post('/:id/assign', requireAuth, requireRole('admin','manager'), async (req, res) => {
  try {
    const supabase = _db(res); if (!supabase) return;
    const { booking_id, assigned_by } = req.body;
    if (!booking_id) return res.status(400).json({ error: 'booking_id required' });

    // Verify driver is available
    const { data: driver } = await supabase.from('drivers').select('status').eq('id', req.params.id).single();
    if (!driver) return res.status(404).json({ error: 'Driver not found' });
    if (driver.status === 'suspended') return res.status(422).json({ error: 'Driver is suspended' });

    // Check for scheduling conflict
    const { data: booking } = await supabase.from('bookings').select('scheduled_date').eq('id', booking_id).single();
    if (!booking) return res.status(404).json({ error: 'Booking not found' });

    const { data: conflict } = await supabase.from('driver_assignments')
      .select('id')
      .eq('driver_id', req.params.id)
      .in('status', ['assigned','accepted'])
      .eq('booking.scheduled_date', booking.scheduled_date)
      .single();
    if (conflict) return res.status(409).json({ error: 'Driver already assigned on this date' });

    // Create assignment
    const { data: assign, error } = await supabase.from('driver_assignments').upsert({
      booking_id, driver_id: req.params.id, assigned_by: assigned_by || null, status: 'assigned',
    }, { onConflict: 'booking_id' }).select().single();
    if (error) throw error;

    // Update booking driver_id and status
    await supabase.from('bookings').update({
      driver_id: req.params.id, status: 'driver_assigned', updated_at: new Date().toISOString(),
    }).eq('id', booking_id);

    // Update booking status history
    await supabase.from('booking_status_history').insert({
      booking_id, prev_status: 'approved', new_status: 'driver_assigned',
      changed_by: assigned_by, reason: `Driver assigned: ${req.params.id}`,
    }).catch(() => {});

    // Notify via socket
    req.app.get('io')?.emit('driver_assigned', { booking_id, driver_id: req.params.id });
    res.status(201).json(assign);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/v1/drivers/:id/schedule — driver's schedule
router.get('/:id/schedule', async (req, res) => {
  try {
    const supabase = _db(res); if (!supabase) return;
    const { data } = await supabase.from('driver_assignments')
      .select('*, booking:bookings(id, scheduled_date, status, acres_covered, machine:machines(name,type))')
      .eq('driver_id', req.params.id)
      .in('status', ['assigned','accepted'])
      .order('created_at', { ascending: false }).limit(20);
    res.json(data || []);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
