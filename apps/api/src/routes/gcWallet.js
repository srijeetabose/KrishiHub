/**
 * Green Credits — Wallet + Redemption + Catalogue
 * Mount: /api/v1/gc/wallet
 */
'use strict';
const express = require('express');
const router  = express.Router();
const gc      = require('../services/gcWallet');
const db      = require('../services/database');
const { requireAuth, requireRole, requireOwnerOrAdmin } = require('../middleware/auth');

// ── GET /wallet/balance/:farmerId ──────────────────────────────────────────────
router.get('/balance/:farmerId', requireAuth, async (req, res) => {
  try {
    const balance = await gc.getBalance(req.params.farmerId);
    res.json(balance);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── GET /wallet/history/:farmerId ──────────────────────────────────────────────
router.get('/history/:farmerId', requireAuth, async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 200);
    const history = await gc.getTransactionHistory(req.params.farmerId, limit);
    res.json(history);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST /wallet/reserve — Reserve points during checkout ─────────────────────
router.post('/reserve', requireAuth, requireOwnerOrAdmin, async (req, res) => {
  try {
    const { farmer_id, points, booking_id } = req.body;
    if (!farmer_id || !points || !booking_id)
      return res.status(400).json({ error: 'farmer_id, points, booking_id required' });
    const tx = await gc.reserveForCheckout(farmer_id, parseInt(points), booking_id);
    res.status(201).json(tx);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ── POST /wallet/release — Release reserved points on booking cancel ──────────
router.post('/release', async (req, res) => {
  try {
    const { farmer_id, points, booking_id } = req.body;
    if (!farmer_id || !points || !booking_id)
      return res.status(400).json({ error: 'farmer_id, points, booking_id required' });
    const tx = await gc.releaseReserved(farmer_id, parseInt(points), booking_id);
    res.json(tx);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ── POST /wallet/finalise-redemption — Finalise after payment confirmed ────────
router.post('/finalise-redemption', async (req, res) => {
  try {
    const { farmer_id, points, booking_id, redemption_id } = req.body;
    if (!farmer_id || !points || !booking_id)
      return res.status(400).json({ error: 'farmer_id, points, booking_id required' });
    const tx = await gc.finaliseRedemption(farmer_id, parseInt(points), booking_id, redemption_id);
    res.json(tx);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ── GET /wallet/catalogue/activities — Eligible activities ────────────────────
router.get('/catalogue/activities', async (req, res) => {
  try {
    const catalogue = await gc.getActivityCatalogue();
    res.json(catalogue);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── GET /wallet/catalogue/rewards — Redemption marketplace ───────────────────
router.get('/catalogue/rewards', async (req, res) => {
  try {
    const rewards = await gc.getRewardCatalogue();
    res.json(rewards);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST /wallet/redeem — Redeem a reward ─────────────────────────────────────
router.post('/redeem', requireAuth, requireOwnerOrAdmin, async (req, res) => {
  try {
    const { farmer_id, reward_id, booking_id } = req.body;
    if (!farmer_id || !reward_id)
      return res.status(400).json({ error: 'farmer_id and reward_id required' });
    const result = await gc.initiateRedemption({ farmerId: farmer_id, rewardId: reward_id, bookingId: booking_id });
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ── GET /wallet/redemptions/:farmerId — Farmer's redemption history ───────────
router.get('/redemptions/:farmerId', async (req, res) => {
  try {
    if (!db.isConfigured()) return res.json([]);
    const supabase = db.getClient();
    const { data, error } = await supabase
      .from('gc_redemptions')
      .select('*, reward:gc_reward_catalogue(reward_name,category,discount_value)')
      .eq('farmer_id', req.params.farmerId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    res.json(data || []);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── GET /wallet/programme/active — Active programme rule ──────────────────────
router.get('/programme/active', async (req, res) => {
  try {
    const rule = await gc.getActiveRule();
    res.json(rule);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── GET /wallet/admin/stats — Admin aggregate stats ───────────────────────────
router.get('/admin/stats', requireAuth, requireRole('admin','manager'), async (req, res) => {
  try {
    const stats = await gc.adminStats();
    res.json(stats);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── GET /wallet/admin/leaderboard ─────────────────────────────────────────────
router.get('/admin/leaderboard', requireAuth, requireRole('admin','manager'), async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 20, 100);
    if (!db.isConfigured()) return res.json([]);
    const supabase = db.getClient();
    const { data, error } = await supabase
      .from('v_farmer_wallet')
      .select('farmer_id, full_name, district, state, available_points, total_earned, co2_prevented, straw_managed, tier')
      .order('available_points', { ascending: false })
      .limit(limit);
    if (error) throw error;
    res.json(data || []);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Admin: update activity catalogue ──────────────────────────────────────────
router.patch('/admin/catalogue/:code', async (req, res) => {
  try {
    if (!db.isConfigured()) return res.status(503).json({ error: 'DB not configured' });
    const supabase = db.getClient();
    const { data, error } = await supabase
      .from('gc_activity_catalogue')
      .update({ ...req.body, updated_at: new Date().toISOString() })
      .eq('activity_code', req.params.code)
      .select().single();
    if (error) throw error;
    // Audit log
    await supabase.from('gc_audit_log').insert({
      entity_type: 'catalogue', entity_id: data.id,
      action: 'updated', actor_id: req.body.updated_by,
      new_data: req.body,
    });
    res.json(data);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ── Admin: add reward to catalogue ────────────────────────────────────────────
router.post('/admin/rewards', async (req, res) => {
  try {
    if (!db.isConfigured()) return res.status(503).json({ error: 'DB not configured' });
    const supabase = db.getClient();
    const { data, error } = await supabase.from('gc_reward_catalogue').insert(req.body).select().single();
    if (error) throw error;
    res.status(201).json(data);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ── Admin: update redemption fulfilment ───────────────────────────────────────
router.patch('/admin/redemptions/:id/fulfil', async (req, res) => {
  try {
    if (!db.isConfigured()) return res.status(503).json({ error: 'DB not configured' });
    const supabase = db.getClient();
    const { data, error } = await supabase
      .from('gc_redemptions')
      .update({ status: 'fulfilled', fulfilled_by: req.body.fulfilled_by, fulfilled_at: new Date().toISOString() })
      .eq('id', req.params.id).select().single();
    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
