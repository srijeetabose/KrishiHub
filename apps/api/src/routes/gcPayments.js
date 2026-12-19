/**
 * Booking Payments + Green Credit Checkout Integration
 * Mount: /api/v1/gc/payments
 *
 * Business rules:
 *  - Booking request itself is free
 *  - Machine rental is a paid service (provider-configured rate)
 *  - No fake payment gateway — cash/UPI confirmed manually
 *  - Green Credits discount applied at checkout (reserve → finalise on confirm)
 *  - Booking total can never go below zero
 *  - Points redeemed only after booking is confirmed
 */
'use strict';
const express = require('express');
const router  = express.Router();
const gc      = require('../services/gcWallet');
const db      = require('../services/database');

// ── GET /payments/pricing/:machineId — Get machine pricing ───────────────────
router.get('/pricing/:machineId', async (req, res) => {
  try {
    const pricing = await gc.getMachinePricing(req.params.machineId);
    if (!pricing) return res.json({
      machine_id: req.params.machineId,
      pricing_note: 'No pricing configured. Payment is collected directly by the provider.',
      total_due: 0,
    });
    res.json(pricing);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST /payments/calculate — Calculate booking cost + GC discount ──────────
router.post('/calculate', async (req, res) => {
  try {
    const { machine_id, acres, farmer_id, gc_points_to_redeem = 0 } = req.body;
    if (!machine_id || !acres)
      return res.status(400).json({ error: 'machine_id and acres required' });

    const cost = await gc.calculateBookingCost(machine_id, parseFloat(acres));
    const rule = await gc.getActiveRule();
    const gcRate = rule?.gc_to_inr_rate ?? 1.0;

    let pointsAvailable = 0;
    let discountValue   = 0;
    let pointsToRedeem  = 0;

    if (farmer_id) {
      const bal = await gc.getBalance(farmer_id);
      pointsAvailable = bal.available_points;
      // Cap redemption: cannot exceed total_due, cannot exceed available balance
      const maxPoints = Math.min(
        parseInt(gc_points_to_redeem) || 0,
        pointsAvailable,
        Math.floor(cost.total_due / gcRate)
      );
      pointsToRedeem = Math.max(0, maxPoints);
      discountValue  = +(pointsToRedeem * gcRate).toFixed(2);
    }

    const finalPayable = Math.max(0, cost.total_due - discountValue);

    res.json({
      machine_id,
      acres: parseFloat(acres),
      base_amount:         cost.base_amount,
      transport_charge:    cost.transport_charge,
      additional_charge:   cost.additional_charge ?? 0,
      total_before_discount: cost.total_due,
      gc_points_available: pointsAvailable,
      gc_points_to_redeem: pointsToRedeem,
      gc_discount_value:   discountValue,
      gc_rate_per_point:   gcRate,
      final_payable:       finalPayable,
      is_subsidised:       cost.is_subsidised ?? false,
      subsidy_note:        cost.subsidy_note ?? null,
      pricing_note:        cost.pricing_note ?? null,
      rate_per_acre:       cost.rate_per_acre,
      tractor_included:    cost.tractor_included,
      operator_included:   cost.operator_included,
      fuel_included:       cost.fuel_included,
      disclaimer: 'Payment is collected directly by the machine provider. KrishiHub does not process payments.',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST /payments/checkout — Initiate booking with GC reservation ────────────
router.post('/checkout', async (req, res) => {
  try {
    const {
      booking_id, farmer_id, machine_id, acres,
      gc_points_to_redeem = 0, payment_method,
    } = req.body;
    if (!booking_id || !farmer_id || !machine_id)
      return res.status(400).json({ error: 'booking_id, farmer_id, machine_id required' });

    const cost = await gc.calculateBookingCost(machine_id, parseFloat(acres || 0));
    const rule = await gc.getActiveRule();
    const gcRate = rule?.gc_to_inr_rate ?? 1.0;

    const bal = await gc.getBalance(farmer_id);
    const pointsToRedeem = Math.max(0, Math.min(
      parseInt(gc_points_to_redeem) || 0,
      bal.available_points,
      Math.floor(cost.total_due / gcRate)
    ));
    const discountValue = +(pointsToRedeem * gcRate).toFixed(2);
    const finalPayable  = Math.max(0, cost.total_due - discountValue);

    // Reserve GC points
    let reserveTx = null;
    if (pointsToRedeem > 0) {
      reserveTx = await gc.reserveForCheckout(farmer_id, pointsToRedeem, booking_id);
    }

    // Create payment record
    const paymentData = {
      booking_id, farmer_id,
      base_amount:       cost.base_amount,
      transport_charge:  cost.transport_charge,
      additional_charge: cost.additional_charge ?? 0,
      gc_discount_value: discountValue,
      total_due:         finalPayable,
      payment_status:    finalPayable === 0 ? 'not_required' : 'unpaid',
      payment_method:    payment_method || null,
      gc_reserved:       pointsToRedeem,
      gc_wallet_tx_id:   reserveTx?.id || null,
    };

    if (db.isConfigured()) {
      const supabase = db.getClient();
      await supabase.from('booking_payments').upsert(paymentData, { onConflict: 'booking_id' });
      // Update booking with payment fields
      await supabase.from('bookings').update({
        payment_status: paymentData.payment_status,
        amount_due:     finalPayable,
        gc_reserved:    pointsToRedeem,
        gc_discount_value: discountValue,
      }).eq('id', booking_id);
    }

    res.status(201).json({
      booking_id, payment_status: paymentData.payment_status,
      total_due: finalPayable, gc_points_reserved: pointsToRedeem,
      gc_discount_value: discountValue,
      message: finalPayable > 0
        ? `Pay ₹${finalPayable} to the provider by ${payment_method || 'cash/UPI'}. KrishiHub does not process this payment.`
        : 'No payment required.',
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ── POST /payments/:bookingId/confirm — Provider/farmer confirms payment ──────
router.post('/:bookingId/confirm', async (req, res) => {
  try {
    const { farmer_id, amount_paid, payment_method, payment_reference, confirmed_by_provider } = req.body;
    if (!farmer_id || !amount_paid)
      return res.status(400).json({ error: 'farmer_id and amount_paid required' });

    if (!db.isConfigured()) {
      return res.json({ booking_id: req.params.bookingId, payment_status: 'paid', amount_paid });
    }
    const supabase = db.getClient();

    // Get payment record
    const { data: payment } = await supabase
      .from('booking_payments').select('*').eq('booking_id', req.params.bookingId).single();
    if (!payment) return res.status(404).json({ error: 'Payment record not found' });

    const paid   = parseFloat(amount_paid);
    const status = paid >= payment.total_due ? 'paid' : 'partially_paid';

    // Finalise GC redemption
    if (payment.gc_reserved > 0 && status === 'paid') {
      await gc.finaliseRedemption(farmer_id, payment.gc_reserved, req.params.bookingId, null);
    }

    await supabase.from('booking_payments').update({
      amount_paid: paid, payment_status: status,
      payment_method: payment_method || payment.payment_method,
      payment_reference: payment_reference || null,
      paid_to_provider: true,
      provider_confirmed: confirmed_by_provider || false,
      provider_confirmed_at: confirmed_by_provider ? new Date().toISOString() : null,
      gc_redeemed: status === 'paid' ? payment.gc_reserved : 0,
      updated_at: new Date().toISOString(),
    }).eq('booking_id', req.params.bookingId);

    await supabase.from('bookings').update({
      payment_status: status, amount_paid: paid,
      gc_redeemed: status === 'paid' ? payment.gc_reserved : 0,
      payment_confirmed_at: new Date().toISOString(),
    }).eq('id', req.params.bookingId);

    res.json({ booking_id: req.params.bookingId, payment_status: status, amount_paid: paid });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ── GET /payments/:bookingId — Get payment details ────────────────────────────
router.get('/:bookingId', async (req, res) => {
  try {
    if (!db.isConfigured()) return res.json({ booking_id: req.params.bookingId, payment_status: 'unpaid' });
    const supabase = db.getClient();
    const { data, error } = await supabase
      .from('booking_payments').select('*').eq('booking_id', req.params.bookingId).single();
    if (error || !data) return res.status(404).json({ error: 'Payment record not found' });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST /payments/:bookingId/cancel — Cancel + release reserved points ───────
router.post('/:bookingId/cancel', async (req, res) => {
  try {
    const { farmer_id } = req.body;
    if (!db.isConfigured()) return res.json({ cancelled: true });
    const supabase = db.getClient();
    const { data: payment } = await supabase
      .from('booking_payments').select('*').eq('booking_id', req.params.bookingId).single();

    if (payment?.gc_reserved > 0 && farmer_id) {
      await gc.releaseReserved(farmer_id, payment.gc_reserved, req.params.bookingId);
    }
    await supabase.from('booking_payments')
      .update({ payment_status: 'failed', updated_at: new Date().toISOString() })
      .eq('booking_id', req.params.bookingId);
    res.json({ booking_id: req.params.bookingId, gc_released: payment?.gc_reserved || 0 });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ── Admin: set machine pricing ────────────────────────────────────────────────
router.put('/admin/pricing/:machineId', async (req, res) => {
  try {
    if (!db.isConfigured()) return res.status(503).json({ error: 'DB not configured' });
    const supabase = db.getClient();
    const { data, error } = await supabase
      .from('machine_pricing')
      .upsert({ ...req.body, machine_id: req.params.machineId, updated_at: new Date().toISOString() },
        { onConflict: 'machine_id' })
      .select().single();
    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
