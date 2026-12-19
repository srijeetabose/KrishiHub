/**
 * Reviews API — Machine + Driver reviews
 * Mount: /api/v1/reviews
 * Only farmers with COMPLETED bookings can submit reviews.
 */
'use strict';
const express = require('express');
const router  = express.Router();
const db      = require('../services/database');

const _db = (res) => {
  if (!db.isConfigured()) return res.status(503).json({ error: 'Database not configured' });
  return db.getClient();
};

// POST /api/v1/reviews/machine — submit machine review
router.post('/machine', async (req, res) => {
  try {
    const supabase = _db(res); if (!supabase) return;
    const { booking_id, farmer_id, machine_id, overall_rating,
            reliability, work_quality, condition, comments } = req.body;

    if (!booking_id || !farmer_id || !machine_id || !overall_rating)
      return res.status(400).json({ error: 'booking_id, farmer_id, machine_id, overall_rating required' });
    if (overall_rating < 1 || overall_rating > 5)
      return res.status(400).json({ error: 'Rating must be 1–5' });

    // Verify booking is completed and belongs to farmer
    const { data: booking } = await supabase.from('bookings')
      .select('id, status, farmer_id').eq('id', booking_id).single();
    if (!booking) return res.status(404).json({ error: 'Booking not found' });
    if (booking.status !== 'completed') return res.status(422).json({ error: 'Can only review completed bookings' });
    if (booking.farmer_id !== farmer_id) return res.status(403).json({ error: 'Not your booking' });

    const { data, error } = await supabase.from('machine_reviews').upsert({
      booking_id, farmer_id, machine_id,
      overall_rating, reliability: reliability || null,
      work_quality: work_quality || null, condition: condition || null,
      comments: comments || null, is_verified: true,
    }, { onConflict: 'booking_id,machine_id' }).select().single();
    if (error) throw error;

    // Update machine avg_rating
    const { data: stats } = await supabase.from('v_machine_ratings').select('avg_rating').eq('machine_id', machine_id).single();
    if (stats) await supabase.from('machines').update({ updated_at: new Date().toISOString() }).eq('id', machine_id);

    res.status(201).json(data);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/v1/reviews/driver — submit driver review
router.post('/driver', async (req, res) => {
  try {
    const supabase = _db(res); if (!supabase) return;
    const { booking_id, farmer_id, driver_id, overall_rating,
            punctuality, behaviour, professionalism, comments } = req.body;

    if (!booking_id || !farmer_id || !driver_id || !overall_rating)
      return res.status(400).json({ error: 'booking_id, farmer_id, driver_id, overall_rating required' });
    if (overall_rating < 1 || overall_rating > 5)
      return res.status(400).json({ error: 'Rating must be 1–5' });

    // Verify booking is completed + driver was assigned
    const { data: booking } = await supabase.from('bookings').select('id, status, farmer_id, driver_id').eq('id', booking_id).single();
    if (!booking) return res.status(404).json({ error: 'Booking not found' });
    if (booking.status !== 'completed') return res.status(422).json({ error: 'Can only review completed bookings' });
    if (booking.farmer_id !== farmer_id) return res.status(403).json({ error: 'Not your booking' });

    const { data, error } = await supabase.from('driver_reviews').upsert({
      booking_id, farmer_id, driver_id,
      overall_rating, punctuality: punctuality || null,
      behaviour: behaviour || null, professionalism: professionalism || null,
      comments: comments || null, is_verified: true,
    }, { onConflict: 'booking_id,driver_id' }).select().single();
    if (error) throw error;

    // Update driver avg_rating in drivers table
    const { data: stats } = await supabase.from('v_driver_ratings').select('avg_rating,review_count').eq('driver_id', driver_id).single();
    if (stats) await supabase.from('drivers').update({
      avg_rating: stats.avg_rating, updated_at: new Date().toISOString()
    }).eq('id', driver_id);

    res.status(201).json(data);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/v1/reviews/machine/:machineId
router.get('/machine/:machineId', async (req, res) => {
  try {
    const supabase = _db(res); if (!supabase) return;
    const { data: reviews } = await supabase.from('machine_reviews')
      .select('*, farmer:farmer_profiles(full_name,district)')
      .eq('machine_id', req.params.machineId).eq('is_verified', true)
      .order('created_at', { ascending: false }).limit(50);
    const { data: stats } = await supabase.from('v_machine_ratings').select('*').eq('machine_id', req.params.machineId).single();
    res.json({ reviews: reviews || [], stats: stats || null });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/v1/reviews/driver/:driverId
router.get('/driver/:driverId', async (req, res) => {
  try {
    const supabase = _db(res); if (!supabase) return;
    const { data: reviews } = await supabase.from('driver_reviews')
      .select('*, farmer:farmer_profiles(full_name,district)')
      .eq('driver_id', req.params.driverId).eq('is_verified', true)
      .order('created_at', { ascending: false }).limit(50);
    const { data: stats } = await supabase.from('v_driver_ratings').select('*').eq('driver_id', req.params.driverId).single();
    res.json({ reviews: reviews || [], stats: stats || null });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/v1/reviews/booking/:bookingId — check if reviewed
router.get('/booking/:bookingId', async (req, res) => {
  try {
    const supabase = _db(res); if (!supabase) return;
    const [{ data: mr }, { data: dr }] = await Promise.all([
      supabase.from('machine_reviews').select('id,overall_rating').eq('booking_id', req.params.bookingId).single(),
      supabase.from('driver_reviews').select('id,overall_rating').eq('booking_id', req.params.bookingId).single(),
    ]);
    res.json({ machine_reviewed: !!mr, driver_reviewed: !!dr, machine_review: mr, driver_review: dr });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
