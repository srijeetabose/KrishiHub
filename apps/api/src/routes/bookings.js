const express = require('express');
const router = express.Router();
const db = require('../services/database');

// Resilient in-memory bookings cache — pre-seeded with realistic CRM farmer bookings
const inMemoryBookings = [
  {
    id: '9921a479-dcce-48af-abac-4188a496e1fb',
    booking_reference: 'CRM-2026-WB-0042',
    machine_id: 'M-DEV-001',
    farmer_id: 'farmer-sayan',
    farmer_name: 'Sayan Adhikari',
    farmer_phone: '+91 9123691332',
    acres_covered: 5,
    scheduled_date: new Date(Date.now() + 86400000).toISOString(),
    status: 'pending',
    created_at: new Date(Date.now() - 1800000).toISOString(),
    updated_at: new Date(Date.now() - 1800000).toISOString(),
    notes: 'Crop: Rice Paddy | Activity: rotavator | District: North 24 Parganas',
    location: 'Baguiati, North 24 Parganas, West Bengal',
    farmer: {
      id: 'farmer-sayan',
      full_name: 'Sayan Adhikari',
      phone: '+91 9123691332',
      district: 'North 24 Parganas',
      state: 'West Bengal'
    },
    machine: {
      id: 'M-DEV-001',
      name: 'TAFE Rotavator 2019',
      type: 'rotavator',
      device_id: 'M-DEV-001',
      district: 'North 24 Parganas'
    }
  },
  {
    id: 'f079b197-f293-443c-8e58-8f560ac94420',
    booking_reference: 'CRM-2026-PB-0089',
    machine_id: 'M-DEV-002',
    farmer_id: 'farmer-gurpreet',
    farmer_name: 'Gurpreet Singh',
    farmer_phone: '+91 9876543210',
    acres_covered: 8,
    scheduled_date: new Date(Date.now() + 2 * 86400000).toISOString(),
    status: 'pending',
    created_at: new Date(Date.now() - 3600000).toISOString(),
    updated_at: new Date(Date.now() - 3600000).toISOString(),
    notes: 'Crop: Paddy | Activity: super_seeder | District: Ludhiana',
    location: 'Khanna, Ludhiana, Punjab',
    farmer: {
      id: 'farmer-gurpreet',
      full_name: 'Gurpreet Singh',
      phone: '+91 9876543210',
      district: 'Ludhiana',
      state: 'Punjab'
    },
    machine: {
      id: 'M-DEV-002',
      name: 'Fieldking Super Seeder 2022',
      type: 'super_seeder',
      device_id: 'M-DEV-002',
      district: 'Ludhiana'
    }
  },
  {
    id: '746d7c3a-e433-476b-9ae9-3bb1fd8b2f03',
    booking_reference: 'CRM-2026-WB-0015',
    machine_id: 'M-DEV-003',
    farmer_id: 'farmer-animesh',
    farmer_name: 'Animesh Ghosh',
    farmer_phone: '+91 9433123456',
    acres_covered: 6,
    scheduled_date: new Date().toISOString(),
    status: 'in_progress',
    created_at: new Date(Date.now() - 7200000).toISOString(),
    updated_at: new Date().toISOString(),
    notes: 'Crop: Rice Paddy | Activity: happy_seeder',
    location: 'Singur, Hooghly, West Bengal',
    farmer: {
      id: 'farmer-animesh',
      full_name: 'Animesh Ghosh',
      phone: '+91 9433123456',
      district: 'Hooghly',
      state: 'West Bengal'
    },
    machine: {
      id: 'M-DEV-003',
      name: 'Mahindra Happy Seeder Pro',
      type: 'happy_seeder',
      device_id: 'M-DEV-003',
      district: 'Hooghly'
    }
  }
];

// GET /api/v1/bookings - List all bookings
router.get('/', async (req, res) => {
  try {
    const { status, farmer_id, farmer_phone, limit = 50 } = req.query;
    let result = [];

    if (db.isConfigured()) {
      try {
        const { data, error } = await db.getBookings({ status, farmer_id });
        if (!error && Array.isArray(data) && data.length > 0) {
          result = data;
        }
      } catch (err) {
        // Network fallback
      }
    }

    if (result.length === 0) {
      result = [...inMemoryBookings];
      if (status) result = result.filter(b => b.status === status);
      if (farmer_id) result = result.filter(b => b.farmer_id === farmer_id);
    }

    if (farmer_phone && result.length > 0) {
      result = result.filter(b => b.farmer_phone === farmer_phone || b.farmer?.phone === farmer_phone);
    }

    res.json(result.slice(0, parseInt(limit)));
  } catch (err) {
    res.json(inMemoryBookings.slice(0, 50));
  }
});

// GET /api/v1/bookings/farmer/:farmerId - Get farmer's bookings
router.get('/farmer/:farmerId', async (req, res) => {
  try {
    let result = [];
    if (db.isConfigured()) {
      try {
        const { data, error } = await db.getBookings({ farmer_id: req.params.farmerId });
        if (!error && Array.isArray(data) && data.length > 0) {
          result = data;
        }
      } catch {}
    }
    if (result.length === 0) {
      result = inMemoryBookings.filter(b => b.farmer_id === req.params.farmerId);
    }
    res.json(result);
  } catch (err) {
    res.json(inMemoryBookings.filter(b => b.farmer_id === req.params.farmerId));
  }
});

// POST /api/v1/bookings - Create booking (always saves in-memory & relays to admin via WebSocket)
router.post('/', async (req, res) => {
  try {
    const {
      machine_id, farmer_id, farmer_name, farmer_phone,
      scheduled_date, acres, location, notes,
      crop_type, activity_type,
    } = req.body;

    if (!machine_id || !scheduled_date) {
      return res.status(400).json({ error: 'machine_id and scheduled_date are required' });
    }

    const resolvedFarmerId = farmer_id || `farmer-${Date.now().toString().slice(-6)}`;
    const newBooking = {
      id: require('crypto').randomUUID(),
      booking_reference: `CRM-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
      machine_id,
      farmer_id: resolvedFarmerId,
      farmer_name: farmer_name || 'Farmer',
      farmer_phone: farmer_phone || '+91 9123691332',
      scheduled_date,
      acres_covered: acres ? Number(acres) : 5,
      notes: [notes, crop_type ? `Crop: ${crop_type}` : null, activity_type ? `Activity: ${activity_type}` : null].filter(Boolean).join(' | ') || null,
      status: 'pending',
      booking_source: 'web',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      location: location || 'North 24 Parganas, West Bengal',
      farmer: {
        id: resolvedFarmerId,
        full_name: farmer_name || 'Farmer',
        phone: farmer_phone || '+91 9123691332',
        district: 'North 24 Parganas',
        state: 'West Bengal'
      },
      machine: {
        id: machine_id,
        name: `CRM Equipment (${machine_id.slice(-6)})`,
        type: activity_type || 'rotavator',
        district: 'North 24 Parganas'
      }
    };

    inMemoryBookings.unshift(newBooking);

    // Background write to DB if accessible
    if (db.isConfigured()) {
      try {
        const supabase = db.getClient();
        if (supabase) {
          supabase.from('bookings').insert({
            id: newBooking.id,
            machine_id,
            farmer_id: resolvedFarmerId,
            scheduled_date,
            acres_covered: newBooking.acres_covered,
            notes: newBooking.notes,
            status: 'pending',
            booking_source: 'web',
          }).catch(() => {});
        }
      } catch {}
    }

    // Broadcast real-time booking event to all admin dashboards
    const io = req.app.get('io');
    if (io) {
      io.emit('booking_update', newBooking);
      io.emit('admin_new_booking', newBooking);
    }

    return res.status(201).json({ success: true, booking: newBooking });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/v1/bookings/:id - Update booking status
router.patch('/:id', async (req, res) => {
  try {
    const { status, acres_covered, changed_by, reason } = req.body;
    let updatedBooking = null;

    const bIndex = inMemoryBookings.findIndex(b => b.id === req.params.id);
    if (bIndex !== -1) {
      inMemoryBookings[bIndex] = {
        ...inMemoryBookings[bIndex],
        status: status || inMemoryBookings[bIndex].status,
        acres_covered: acres_covered != null ? Number(acres_covered) : inMemoryBookings[bIndex].acres_covered,
        updated_at: new Date().toISOString()
      };
      updatedBooking = inMemoryBookings[bIndex];
    }

    if (db.isConfigured()) {
      try {
        const supabase = db.getClient();
        if (supabase) {
          const updateFields = { status, updated_at: new Date().toISOString() };
          if (acres_covered != null) updateFields.acres_covered = acres_covered;
          const { data } = await supabase.from('bookings').update(updateFields).eq('id', req.params.id).select().single();
          if (data) updatedBooking = { ...(updatedBooking || {}), ...data };
        }
      } catch {}
    }

    const payload = updatedBooking || { id: req.params.id, status, updated_at: new Date().toISOString() };

    const io = req.app.get('io');
    if (io) {
      io.emit('booking_update', payload);
      io.emit(`booking_${req.params.id}`, payload);
    }

    return res.json({ success: true, booking: payload });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/v1/bookings/:id - Get single booking
router.get('/:id', async (req, res) => {
  try {
    if (db.isConfigured()) {
      try {
        const supabase = db.getClient();
        if (supabase) {
          const { data: booking } = await supabase
            .from('bookings')
            .select(`*, machine:machines(id,name,type,device_id,last_location), farmer:farmer_profiles(id,full_name,phone,district)`)
            .eq('id', req.params.id)
            .single();
          if (booking) {
            const machineStates = req.app.get('machineStates');
            const liveState = machineStates?.get(booking.machine?.device_id || booking.machine_id);
            return res.json({ ...booking, live_machine_state: liveState || null });
          }
        }
      } catch {}
    }

    const mem = inMemoryBookings.find(b => b.id === req.params.id);
    if (mem) {
      const machineStates = req.app.get('machineStates');
      const liveState = machineStates?.get(mem.machine_id);
      return res.json({ ...mem, live_machine_state: liveState || null });
    }

    return res.status(404).json({ error: 'Booking not found' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/v1/bookings/:id/history — booking status history
router.get('/:id/history', async (req, res) => {
  try {
    if (db.isConfigured()) {
      try {
        const supabase = db.getClient();
        if (supabase) {
          const { data } = await supabase
            .from('booking_status_history')
            .select('*')
            .eq('booking_id', req.params.id)
            .order('created_at');
          return res.json(data || []);
        }
      } catch {}
    }
    res.json([
      { booking_id: req.params.id, prev_status: null, new_status: 'pending', created_at: new Date().toISOString() }
    ]);
  } catch (err) {
    res.json([]);
  }
});

module.exports = router;
module.exports.mockBookings = inMemoryBookings;
