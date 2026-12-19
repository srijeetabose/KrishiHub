/**
 * Complaints API
 * Mount: /api/v1/complaints
 * All data from Supabase.
 */
'use strict';
const express = require('express');
const router  = express.Router();
const db      = require('../services/database');
const { requireAuth, requireRole, requireOwnerOrAdmin, optionalAuth } = require('../middleware/auth');

const _db = (res) => {
  if (!db.isConfigured()) return res.status(503).json({ error: 'Database not configured' });
  return db.getClient();
};

const VALID_CATEGORIES = [
  'MACHINE_NOT_ARRIVED','DELAYED_ARRIVAL','DRIVER_BEHAVIOUR','EXTRA_CHARGES',
  'MACHINE_MALFUNCTION','OVERHEATING','ABNORMAL_VIBRATION','POOR_WORK_QUALITY',
  'LESS_AREA_COVERED','FUEL_OR_SERVICE_ISSUE','OTHER',
];

function genRef() {
  return `CMP-${new Date().getFullYear()}${String(new Date().getMonth()+1).padStart(2,'0')}-${Math.floor(1000+Math.random()*8999)}`;
}

// POST /api/v1/complaints — farmer submits complaint
router.post('/', optionalAuth, async (req, res) => {
  try {
    const supabase = _db(res); if (!supabase) return;
    const {
      farmer_id, booking_id, machine_id, driver_id, provider_id,
      categories, title, description, claimed_amount, evidence_urls,
    } = req.body;

    if (!farmer_id || !description) return res.status(400).json({ error: 'farmer_id and description required' });

    // If authenticated as farmer, check that token matches farmer_id
    if (req.user && req.user.role === 'farmer') {
      const tokenFarmerId = req.user.farmer_id || req.user.id;
      if (tokenFarmerId && tokenFarmerId !== farmer_id) {
        return res.status(403).json({ error: 'Access denied: cannot submit complaint for another farmer' });
      }
    }
    if (!Array.isArray(categories) || categories.length === 0)
      return res.status(400).json({ error: 'At least one category required' });

    const invalid = categories.filter(c => !VALID_CATEGORIES.includes(c));
    if (invalid.length) return res.status(400).json({ error: `Invalid categories: ${invalid.join(', ')}` });

    // Idempotency: check for existing complaint on same booking
    if (booking_id) {
      const { data: existing } = await supabase.from('farmer_complaints')
        .select('id, reference_code').eq('booking_id', booking_id).eq('farmer_id', farmer_id)
        .not('status', 'in', '("closed")').single();
      if (existing) return res.status(409).json({
        error: 'You already have an open complaint for this booking',
        existing_reference: existing.reference_code,
      });
    }

    const ref = genRef();
    const { data, error } = await supabase.from('farmer_complaints').insert({
      reference_code: ref, farmer_id, booking_id: booking_id || null,
      machine_id: machine_id || null, driver_id: driver_id || null,
      provider_id: provider_id || null,
      categories, title: title || categories[0].replace(/_/g,' '),
      description, claimed_amount: claimed_amount || null,
      evidence_urls: evidence_urls || [], status: 'submitted',
      submitted_at: new Date().toISOString(),
    }).select().single();
    if (error) throw error;

    // Log action
    try {
      await supabase.from('complaint_actions').insert({
        complaint_id: data.id, action_type: 'submitted', new_status: 'submitted',
        notes: `Complaint submitted by farmer ${farmer_id}`,
      });
    } catch {}

    // Notify admin via socket
    req.app.get('io')?.emit('admin_new_complaint', {
      complaint_id: data.id, reference_code: ref, farmer_id, categories,
    });

    res.status(201).json({ ...data, message: `Complaint registered. Reference: ${ref}` });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/v1/complaints — farmer gets own complaints
router.get('/', async (req, res) => {
  try {
    const supabase = _db(res); if (!supabase) return;
    const { farmer_id, status, limit = 20 } = req.query;
    let q = supabase.from('farmer_complaints')
      .select(`*, booking:bookings(id,scheduled_date,status), machine:machines(name,type), driver:drivers(full_name,phone)`)
      .order('created_at', { ascending: false }).limit(parseInt(limit));
    if (farmer_id) q = q.eq('farmer_id', farmer_id);
    if (status) q = q.eq('status', status);
    const { data, error } = await q;
    if (error) throw error;
    res.json(data || []);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/v1/complaints/admin/queue — admin complaint queue
router.get('/admin/queue', requireAuth, requireRole('admin','manager'), async (req, res) => {
  try {
    const supabase = _db(res); if (!supabase) return;
    const { status = 'submitted' } = req.query;
    const { data, error } = await supabase.from('farmer_complaints')
      .select(`*, farmer:farmer_profiles(full_name,phone,district), booking:bookings(scheduled_date, machine:machines(name)), driver:drivers(full_name)`)
      .eq('status', status)
      .order('submitted_at');
    if (error) throw error;
    res.json(data || []);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/v1/complaints/:id
router.get('/:id', async (req, res) => {
  try {
    const supabase = _db(res); if (!supabase) return;
    const { data, error } = await supabase.from('farmer_complaints')
      .select(`*, farmer:farmer_profiles(full_name,phone,district,state), booking:bookings(*, machine:machines(name,type,last_location)), driver:drivers(full_name,phone), actions:complaint_actions(*)`)
      .eq('id', req.params.id).single();
    if (error || !data) return res.status(404).json({ error: 'Complaint not found' });
    res.json(data);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/v1/complaints/ref/:code
router.get('/ref/:code', async (req, res) => {
  try {
    const supabase = _db(res); if (!supabase) return;
    const { data, error } = await supabase.from('farmer_complaints')
      .select('*').eq('reference_code', req.params.code).single();
    if (error || !data) return res.status(404).json({ error: 'Complaint not found' });
    res.json(data);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// PATCH /api/v1/complaints/:id — admin updates complaint
router.patch('/:id', requireAuth, requireRole('admin','manager'), async (req, res) => {
  try {
    const supabase = _db(res); if (!supabase) return;
    const { status, admin_response, resolution, resolution_type,
            assigned_to, machine_safety_hold, actor_id } = req.body;

    // Get current complaint for history
    const { data: current } = await supabase.from('farmer_complaints').select('status').eq('id', req.params.id).single();

    const updates = { updated_at: new Date().toISOString() };
    if (status) updates.status = status;
    if (admin_response) updates.admin_response = admin_response;
    if (resolution) { updates.resolution = resolution; updates.resolved_at = new Date().toISOString(); }
    if (resolution_type) updates.resolution_type = resolution_type;
    if (assigned_to) updates.assigned_to = assigned_to;
    if (machine_safety_hold !== undefined) updates.machine_safety_hold = machine_safety_hold;

    const { data, error } = await supabase.from('farmer_complaints').update(updates).eq('id', req.params.id).select().single();
    if (error) throw error;

    // Log action
    await supabase.from('complaint_actions').insert({
      complaint_id: req.params.id, actor_id: actor_id || null,
      action_type: status ? 'status_changed' : 'note_added',
      prev_status: current?.status, new_status: status || current?.status,
      notes: admin_response || resolution || null,
    }).catch(() => {});

    // Notify farmer via socket
    req.app.get('io')?.emit('complaint_updated', { complaint_id: req.params.id, status: data.status });

    // Real push/WhatsApp/SMS notification to farmer
    if (status && db.isConfigured()) {
      try {
        const notif = require('../services/notifications');
        const supabase = db.getClient();
        const { data: farmer } = await supabase
          .from('farmer_profiles')
          .select('full_name, phone, user_id')
          .eq('id', data.farmer_id).single();
        if (farmer) {
          const { data: tokens } = await supabase
            .from('push_tokens').select('token').eq('user_id', farmer.user_id).limit(1);
          notif.notifyComplaintUpdate(
            { ...farmer, name: farmer.full_name, fcm_token: tokens?.[0]?.token || null },
            data, status
          ).catch(() => {});
        }
      } catch (e) { console.error('Complaint notification error:', e.message); }
    }
    res.json(data);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
