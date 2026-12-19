/**
 * Fraud Analytics Routes
 * Proxies to Python AI engine fraud scoring endpoint
 */
const express = require('express');
const axios   = require('axios');
const router  = express.Router();

const AI_ENGINE_URL = process.env.AI_ENGINE_URL || 'http://localhost:8000';

// POST /api/v1/fraud/score  — score a single booking
router.post('/score', async (req, res) => {
  try {
    const { booking_id } = req.body;
    if (!booking_id) return res.status(400).json({ error: 'booking_id is required' });

    const r = await axios.post(`${AI_ENGINE_URL}/fraud/score`, { booking_id }, { timeout: 10000 });
    res.json(r.data);
  } catch (err) {
    res.status(err.response?.status || 500).json({
      error: 'Fraud scoring failed',
      detail: err.response?.data?.detail || err.message,
    });
  }
});

// POST /api/v1/fraud/batch  — score multiple bookings
router.post('/batch', async (req, res) => {
  try {
    const { booking_ids } = req.body;
    if (!Array.isArray(booking_ids) || !booking_ids.length) {
      return res.status(400).json({ error: 'booking_ids array is required' });
    }

    const results = await Promise.allSettled(
      booking_ids.map(id =>
        axios.post(`${AI_ENGINE_URL}/fraud/score`, { booking_id: id }, { timeout: 8000 })
          .then(r => r.data)
      )
    );

    const scores = results
      .filter(r => r.status === 'fulfilled')
      .map(r => r.value);

    scores.sort((a, b) => b.risk_score - a.risk_score);
    res.json({ scores, total: scores.length, failed: results.length - scores.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/v1/fraud/summary  — aggregate fraud stats across recent bookings
router.get('/summary', async (req, res) => {
  try {
    const { createClient } = require('@supabase/supabase-js');
    const supabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    );

    // Pull fraud scores from DB if stored
    const { data, error } = await supabase
      .from('fraud_risk_scores')
      .select('booking_id, risk_score, risk_level, risk_flags, created_at')
      .order('created_at', { ascending: false })
      .limit(200);

    if (error || !data?.length) {
      return res.json({ summary: null, message: 'No stored fraud scores yet — run a scan first' });
    }

    const counts = { critical: 0, high: 0, medium: 0, low: 0 };
    data.forEach(s => { if (counts[s.risk_level] !== undefined) counts[s.risk_level]++; });
    const avgRisk = data.reduce((acc, s) => acc + s.risk_score, 0) / data.length;

    res.json({
      total_scored: data.length,
      risk_counts: counts,
      avg_risk_score: Math.round(avgRisk * 100) / 100,
      high_risk_pct: (((counts.critical + counts.high) / data.length) * 100).toFixed(1),
      latest_scored_at: data[0]?.created_at,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
