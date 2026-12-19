const express = require('express');
const router = express.Router();
const db = require('../services/database');
const { calculateDistance, calculateETA, formatETA, getDirection } = require('../utils/location');
const { createTelemetryRecord } = require('../services/fleetTelemetry');

// GET /api/v1/machines/available - Get available machines for farmers (sorted by distance)
router.get('/available', async (req, res) => {
  try {
    const machineStates = req.app.get('machineStates');
    const { lat, lng, limit = 10, state, district } = req.query;
    
    // Get all machines
    let machines = [];
    
    if (db.isConfigured()) {
      const { data, error } = await db.getMachines();
      if (error) throw error;
      
      machines = (data || []).map((machine, idx) => {
        let rt = machineStates ? (machineStates.get(machine.device_id) || machineStates.get(machine.id)) : null;
        if (!rt) {
          rt = createTelemetryRecord(machine, idx);
          if (machineStates) machineStates.set(machine.device_id || machine.id, rt);
        }
        return {
          ...machine,
          ...(rt || {}),
          id: machine.id,
          name: machine.name,
          district: machine.district,
          state: machine.state,
          status: machine.status || 'available',
          last_location: machine.last_location,
          type: machine.type,
          model: machine.model,
          realtime: rt,
        };
      });
    } else {
      machines = Array.from((machineStates || new Map()).values());
    }
    
    // Filter only available/idle machines (not in maintenance, offline or error state)
    const availableMachines = machines.filter(m => {
      const st = (m.status || '').toLowerCase();
      const rtState = (m.state || '').toLowerCase();
      if (st === 'maintenance' || st === 'offline' || rtState === 'error') return false;
      return st === 'available' || st === 'idle' || rtState === 'idle' || rtState === 'active' || !st;
    });
    
    // Determine reference coordinates:
    let refLat = lat ? parseFloat(lat) : null;
    let refLng = lng ? parseFloat(lng) : null;

    // If no coordinates passed but user state/district indicates West Bengal, use Baguiati / North 24 Parganas center coords
    const isWB = (state || '').toLowerCase().includes('bengal') || 
                 (district || '').toLowerCase().includes('24 parganas') || 
                 (district || '').toLowerCase().includes('kolkata');
    if ((!refLat || !refLng) && isWB) {
      refLat = 22.6214;
      refLng = 88.4300;
    }

    availableMachines.forEach(machine => {
      let locCoords = null;
      if (machine.last_location) {
        try {
          const loc = typeof machine.last_location === 'string'
            ? JSON.parse(machine.last_location)
            : machine.last_location;
          if (loc?.lat && loc?.lng) locCoords = { lat: Number(loc.lat), lng: Number(loc.lng) };
        } catch {}
      }
      if (!locCoords && machine.gps?.lat && machine.gps?.lng) {
        locCoords = { lat: Number(machine.gps.lat), lng: Number(machine.gps.lng) };
      }
      machine.gps = locCoords;
      machine.coords = locCoords;

      if (refLat && refLng && locCoords) {
        const distance = calculateDistance(
          refLat, 
          refLng, 
          locCoords.lat, 
          locCoords.lng
        );
        
        const etaMinutes = calculateETA(distance, machine.speed || 0);
        
        machine.distance = {
          km: Math.round(distance * 10) / 10,
          direction: getDirection(refLat, refLng, locCoords.lat, locCoords.lng),
          eta: {
            minutes: etaMinutes,
            formatted: formatETA(etaMinutes)
          }
        };
      } else {
        machine.distance = null;
      }
    });

    // Smart priority sorting:
    // 1. Same district (e.g. North 24 Parganas)
    // 2. Same state (e.g. West Bengal)
    // 3. Distance in km (closest first)
    // 4. Alphabetical by name
    const targetDist = (district || '').toLowerCase();
    const targetSt = (state || '').toLowerCase();

    availableMachines.sort((a, b) => {
      if (targetDist) {
        const aDistMatch = (a.district || '').toLowerCase().includes(targetDist);
        const bDistMatch = (b.district || '').toLowerCase().includes(targetDist);
        if (aDistMatch && !bDistMatch) return -1;
        if (!aDistMatch && bDistMatch) return 1;
      }

      if (targetSt) {
        const aStateMatch = (a.state || '').toLowerCase().includes(targetSt);
        const bStateMatch = (b.state || '').toLowerCase().includes(targetSt);
        if (aStateMatch && !bStateMatch) return -1;
        if (!aStateMatch && bStateMatch) return 1;
      }

      if (a.distance && b.distance) {
        return a.distance.km - b.distance.km;
      }
      if (a.distance) return -1;
      if (b.distance) return 1;

      return (a.name || '').localeCompare(b.name || '');
    });
    
    // Limit results
    const limitedMachines = availableMachines.slice(0, parseInt(limit));
    
    res.json({
      machines: limitedMachines,
      total: availableMachines.length,
      showing: limitedMachines.length,
      userLocation: refLat && refLng ? { lat: refLat, lng: refLng } : null
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/v1/machines - List all machines (with pricing + optional distance sort)
router.get('/', async (req, res) => {
  try {
    const machineStates = req.app.get('machineStates');
    const { status, limit = 100, type, lat, lng, state, district } = req.query;
    let userLat = lat ? parseFloat(lat) : null;
    let userLng = lng ? parseFloat(lng) : null;

    // If user is from West Bengal and no coordinates were provided, use default North 24 Parganas / Baguiati coords
    const isWB = (state || '').toLowerCase().includes('bengal') || 
                 (district || '').toLowerCase().includes('24 parganas') || 
                 (district || '').toLowerCase().includes('kolkata');
    if ((!userLat || !userLng) && isWB) {
      userLat = 22.6214;
      userLng = 88.4300;
    }

    // Realistic fallback pricing by machine type when no DB pricing row exists.
    // Rates reflect 2024-25 Indian market / scheme rates (₹/acre).
    const TYPE_PRICING_FALLBACK = {
      happy_seeder:      { rate_per_acre: 650,  rate_per_hour: null, operator_included: true,  fuel_included: false, is_subsidised: true,  subsidy_note: 'CRM scheme rate' },
      super_seeder:      { rate_per_acre: 700,  rate_per_hour: null, operator_included: true,  fuel_included: false, is_subsidised: true,  subsidy_note: 'CRM scheme rate' },
      rotavator:         { rate_per_acre: 350,  rate_per_hour: 160,  operator_included: false, fuel_included: false, is_subsidised: false, subsidy_note: null },
      baler:             { rate_per_acre: 350,  rate_per_hour: null, operator_included: true,  fuel_included: false, is_subsidised: false, subsidy_note: null },
      mulcher:           { rate_per_acre: 400,  rate_per_hour: 175,  operator_included: false, fuel_included: false, is_subsidised: false, subsidy_note: null },
      combine_harvester: { rate_per_acre: 1300, rate_per_hour: 480,  operator_included: true,  fuel_included: true,  is_subsidised: false, subsidy_note: null },
      tractor:           { rate_per_acre: null, rate_per_hour: 175,  operator_included: false, fuel_included: false, is_subsidised: false, subsidy_note: null },
      zero_till_drill:   { rate_per_acre: 500,  rate_per_hour: null, operator_included: true,  fuel_included: false, is_subsidised: true,  subsidy_note: 'Zero-till promotion' },
      thresher:          { rate_per_acre: 280,  rate_per_hour: 130,  operator_included: true,  fuel_included: false, is_subsidised: false, subsidy_note: null },
    };

    if (db.isConfigured()) {
      const supabase = db.getClient();

      // Fetch all machines (up to 200) so we can accurately rank and sort by proximity
      let q = supabase
        .from('machines')
        .select(`
          id, device_id, name, type, model, district, state, status, last_location,
          machine_pricing(rate_per_acre, rate_per_hour, operator_included, fuel_included, is_subsidised, subsidy_note, pricing_note, transport_charge)
        `)
        .limit(200);

      if (status) q = q.eq('status', status);
      if (type)   q = q.eq('type', type);

      const { data, error } = await q;
      if (error) throw error;

      let machinesWithState = (data || []).map((machine, idx) => {
        let rt = machineStates ? (machineStates.get(machine.device_id) || machineStates.get(machine.id)) : null;
        if (!rt) {
          rt = createTelemetryRecord(machine, idx);
          if (machineStates) machineStates.set(machine.device_id || machine.id, rt);
        }

        // Parse last_location — stored as JSON string or object
        let locCoords = null;
        if (machine.last_location) {
          try {
            const loc = typeof machine.last_location === 'string'
              ? JSON.parse(machine.last_location)
              : machine.last_location;
            if (loc?.lat && loc?.lng) locCoords = { lat: Number(loc.lat), lng: Number(loc.lng) };
          } catch {}
        }
        // Fall back to realtime GPS
        if (!locCoords && rt?.gps?.lat) locCoords = { lat: Number(rt.gps.lat), lng: Number(rt.gps.lng) };

        // Compute distance + direction if user coords provided or inferred
        let distanceInfo = null;
        if (userLat && userLng && locCoords) {
          const km = calculateDistance(userLat, userLng, locCoords.lat, locCoords.lng);
          distanceInfo = {
            km: Math.round(km * 10) / 10,
            direction: getDirection(userLat, userLng, locCoords.lat, locCoords.lng),
            eta: { minutes: calculateETA(km, 0), formatted: formatETA(calculateETA(km, 0)) },
          };
        }

        return {
          ...machine,
          // If DB has no pricing row, fill in type-based fallback so UI always shows a rate
          machine_pricing: machine.machine_pricing?.length
            ? machine.machine_pricing
            : (TYPE_PRICING_FALLBACK[machine.type] ? [{ ...TYPE_PRICING_FALLBACK[machine.type], pricing_note: 'Estimated market rate', transport_charge: null }] : []),
          coords: locCoords,
          gps: locCoords,
          distance: distanceInfo,
          realtime: rt,
        };
      });

      // Smart sorting:
      // Priority 1: Match requested district (e.g. North 24 Parganas)
      // Priority 2: Match requested state (e.g. West Bengal)
      // Priority 3: Distance (closest first)
      // Priority 4: Alphabetical
      const targetDist = (district || '').toLowerCase();
      const targetSt = (state || '').toLowerCase();

      machinesWithState.sort((a, b) => {
        if (targetDist) {
          const aDistMatch = (a.district || '').toLowerCase().includes(targetDist);
          const bDistMatch = (b.district || '').toLowerCase().includes(targetDist);
          if (aDistMatch && !bDistMatch) return -1;
          if (!aDistMatch && bDistMatch) return 1;
        }

        if (targetSt) {
          const aStateMatch = (a.state || '').toLowerCase().includes(targetSt);
          const bStateMatch = (b.state || '').toLowerCase().includes(targetSt);
          if (aStateMatch && !bStateMatch) return -1;
          if (!aStateMatch && bStateMatch) return 1;
        }

        if (a.distance && b.distance) {
          return a.distance.km - b.distance.km;
        }
        if (a.distance) return -1;
        if (b.distance) return 1;

        return (a.name || '').localeCompare(b.name || '');
      });

      // Apply requested limit after sort
      return res.json(machinesWithState.slice(0, parseInt(limit)));
    }

    // No DB — return live IoT states only
    let machines = Array.from((machineStates || new Map()).values());
    if (status) machines = machines.filter(m => m.status === status || m.state === status);
    res.json(machines.slice(0, parseInt(limit)));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/v1/machines/realtime/all - Get all real-time states (must be before :id route)
router.get('/realtime/all', (req, res) => {
  const machineStates = req.app.get('machineStates');
  res.json(Array.from(machineStates.values()));
});

// GET /api/v1/machines/:id - Get single machine
router.get('/:id', async (req, res) => {
  try {
    const machineStates = req.app.get('machineStates');
    const realtimeState = machineStates.get(req.params.id);
    
    if (db.isConfigured()) {
      // Try to find by device_id first
      let { data, error } = await db.getMachineByDeviceId(req.params.id);

      if (!data) {
        // Try by UUID
        const { data: machines } = await db.getMachines();
        data = machines?.find(m => m.id === req.params.id);
      }

      if (data) {
        return res.json({
          ...data,
          realtime: machineStates.get(data.device_id) || realtimeState || null
        });
      }
    }
    
    if (realtimeState) {
      return res.json(realtimeState);
    }
    
    res.status(404).json({ error: 'Machine not found' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/v1/machines/:id/logs - Get sensor logs
router.get('/:id/logs', async (req, res) => {
  try {
    if (!db.isConfigured()) {
      return res.json({ message: 'Database not configured', logs: [] });
    }
    
    const { limit = 100, start_date, end_date } = req.query;
    
    const { data, error } = await db.getSensorLogs(req.params.id, {
      limit: parseInt(limit),
      startDate: start_date,
      endDate: end_date
    });

    if (error) throw error;
    res.json(data || []);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/v1/machines/:id/alerts - Get alerts for a machine
router.get('/:id/alerts', async (req, res) => {
  try {
    if (!db.isConfigured()) {
      return res.json({ message: 'Database not configured', alerts: [] });
    }
    
    const { limit = 50, unacknowledged } = req.query;
    
    // First get the machine UUID
    const { data: machine } = await db.getMachineByDeviceId(req.params.id);
    if (!machine) {
      return res.status(404).json({ error: 'Machine not found' });
    }

    const { data, error } = await db.getAlerts(machine.id, {
      limit: parseInt(limit),
      unacknowledgedOnly: unacknowledged === 'true'
    });

    if (error) throw error;
    res.json(data || []);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/v1/machines - Create a new machine
router.post('/', async (req, res) => {
  try {
    if (!db.isConfigured()) {
      return res.status(503).json({ error: 'Database not configured' });
    }

    const { device_id, name, type, model, district, state, status, owner_id } = req.body;

    if (!device_id || !name || !type) {
      return res.status(400).json({ error: 'device_id, name, and type are required' });
    }

    const { data, error } = await db.supabase
      .from('machines')
      .insert({
        device_id,
        name,
        type,
        model: model || null,
        district: district || null,
        state: state || null,
        status: status || 'available',
        owner_id: owner_id || null
      })
      .select()
      .single();

    if (error) {
      if (error.code === '23505') {
        return res.status(409).json({ error: 'Machine with this device_id already exists' });
      }
      throw error;
    }

    console.log(`🚜 Machine created: ${name} (${device_id})`);
    res.status(201).json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
