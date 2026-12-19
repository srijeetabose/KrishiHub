/**
 * Green Credits — Activity Claims + Evidence + Verification Queue
 * Mount: /api/v1/gc/claims
 */
'use strict';
const express = require('express');
const router  = express.Router();
const gc      = require('../services/gcWallet');
const db      = require('../services/database');

// ── POST /api/v1/gc/claims  — Farmer submits a new activity claim ─────────────
router.post('/', async (req, res) => {
  try {
    const { farmer_id, booking_id, field_id, machine_id, activity_code,
            claimed_acres, activity_date, crop_season, crop_type, operator_id } = req.body;
    if (!farmer_id || !activity_code || !claimed_acres || !activity_date)
      return res.status(400).json({ error: 'farmer_id, activity_code, claimed_acres, activity_date are required' });
    if (claimed_acres <= 0)
      return res.status(400).json({ error: 'claimed_acres must be positive' });

    // Field boundary check
    if (field_id && db.isConfigured()) {
      const supabase = db.getClient();
      const { data: field } = await supabase.from('farmer_fields').select('area_acres').eq('id', field_id).single();
      if (field && claimed_acres > field.area_acres * 1.05)
        return res.status(422).json({
          error: `Claimed acreage (${claimed_acres}) exceeds registered field area (${field.area_acres}). Flagged for manual review.`,
          flag: 'acreage_exceeds_field',
        });
    }

    const claim = await gc.createActivityClaim({
      farmerId: farmer_id, bookingId: booking_id, fieldId: field_id,
      machineId: machine_id, activityCode: activity_code,
      claimedAcres: parseFloat(claimed_acres), activityDate: activity_date,
      cropSeason: crop_season, cropType: crop_type, operatorId: operator_id,
    });

    // Auto-flag after creation
    if (field_id) {
      const supabase = db.isConfigured() && db.getClient();
      if (supabase) {
        const { data: field } = await supabase.from('farmer_fields').select('area_acres').eq('id', field_id).single();
        await gc.checkAndFlagClaim(claim.id, field?.area_acres);
      }
    }

    res.status(201).json(claim);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── GET /api/v1/gc/claims/farmer/:farmerId ─────────────────────────────────────
router.get('/farmer/:farmerId', async (req, res) => {
  try {
    const { status } = req.query;
    const claims = await gc.getFarmerClaims(req.params.farmerId, status || null);
    res.json(claims);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── GET /api/v1/gc/claims/queue — Admin verification queue ───────────────────
router.get('/queue', async (req, res) => {
  try {
    const queue = await gc.getVerificationQueue();
    res.json(queue);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── GET /api/v1/gc/claims/:id ──────────────────────────────────────────────────
router.get('/:id', async (req, res) => {
  try {
    if (!db.isConfigured()) return res.status(503).json({ error: 'DB not configured' });
    const supabase = db.getClient();
    const { data, error } = await supabase.from('gc_activity_claims').select(`
      *, activity:gc_activity_catalogue(activity_name, description, required_evidence),
      field:farmer_fields(name, area_acres, village, district),
      evidence:gc_evidence(*), flags:gc_claim_flags(*)
    `).eq('id', req.params.id).single();
    if (error) throw error;
    if (!data) return res.status(404).json({ error: 'Claim not found' });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── PATCH /api/v1/gc/claims/:id/review — Admin reviews a claim ───────────────
router.patch('/:id/review', async (req, res) => {
  try {
    const { reviewer_id, decision, verified_acres, review_notes, rejection_reason } = req.body;
    if (!reviewer_id || !decision)
      return res.status(400).json({ error: 'reviewer_id and decision required' });
    const result = await gc.reviewClaim({
      claimId: req.params.id, reviewerId: reviewer_id, decision,
      verifiedAcres: parseFloat(verified_acres || 0),
      reviewNotes: review_notes, rejectionReason: rejection_reason,
    });
    // Emit socket event
    const io = req.app.get('io');
    io?.emit('claim_reviewed', { claim_id: req.params.id, decision, farmer_id: result.farmer_id });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ── POST /api/v1/gc/claims/:id/evidence — Submit evidence ────────────────────
router.post('/:id/evidence', async (req, res) => {
  try {
    const { farmer_id, evidence_type, source_id, upload_url, file_name,
            mime_type, file_size_bytes, data_origin, submitted_by } = req.body;
    if (!farmer_id || !evidence_type)
      return res.status(400).json({ error: 'farmer_id and evidence_type required' });

    // Enforce synthetic data labelling
    if (data_origin === 'synthetic' && evidence_type === 'MACHINE_TELEMETRY') {
      return res.status(422).json({
        error: 'Synthetic telemetry cannot be submitted as MACHINE_TELEMETRY evidence. Use data_origin: synthetic only for simulation/testing records.',
      });
    }

    const evidence = await gc.submitEvidence({
      claimId: req.params.id, bookingId: req.body.booking_id,
      farmerId: farmer_id, evidenceType: evidence_type,
      sourceId: source_id, uploadUrl: upload_url,
      fileName: file_name, mimeType: mime_type,
      fileSizeBytes: file_size_bytes, dataOrigin: data_origin || 'self_reported',
      submittedBy: submitted_by,
    });

    // Update claim status to under_review when evidence arrives
    if (db.isConfigured()) {
      const supabase = db.getClient();
      await supabase.from('gc_activity_claims')
        .update({ claim_status: 'under_review', updated_at: new Date().toISOString() })
        .eq('id', req.params.id).eq('claim_status', 'submitted');
    }
    res.status(201).json(evidence);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
