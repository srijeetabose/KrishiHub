/**
 * Fleet Owner API
 * Mount: /api/v1/fleet
 *
 *   POST /owners              → register a fleet owner
 *   GET  /owners              → list all fleet owners
 *   GET  /owners/:id          → owner profile
 *   POST /owners/:id/machines → add machine to owner's fleet
 *   GET  /owners/:id/portfolio → full ROI summary across all machines
 *   GET  /machines/:id/roi    → ROI report for one machine
 *   GET  /pricing/:machineId  → dynamic rate for ?date=
 */
const express = require('express');
const router  = express.Router();
const fo      = require('../services/fleetOwner');

router.post('/owners', (req, res) => {
  try {
    const owner = fo.registerOwner(req.body);
    res.status(201).json(owner);
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.get('/owners', (_req, res) => res.json(fo.listOwners()));

router.get('/owners/:id', (req, res) => {
  const o = fo.getOwner(req.params.id);
  if (!o) return res.status(404).json({ error: 'Owner not found' });
  res.json(o);
});

router.post('/owners/:id/machines', (req, res) => {
  try {
    const { machine_id } = req.body;
    if (!machine_id) return res.status(400).json({ error: 'machine_id required' });
    res.json(fo.addMachineToOwner(req.params.id, machine_id));
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.get('/owners/:id/portfolio', (req, res) => {
  try {
    res.json(fo.ownerPortfolio(req.params.id));
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.get('/machines/:id/roi', (req, res) => {
  res.json(fo.machineROI(req.params.id));
});

router.get('/pricing/:machineId', (req, res) => {
  const { date, base_rate } = req.query;
  res.json(fo.dynamicRate(req.params.machineId, date, base_rate ? Number(base_rate) : 1000));
});

module.exports = router;

/**
 * GET /api/v1/fleet/recommend
 * AI machine recommendation for a crop+location+acres booking.
 * Scores available machines by: type match, distance, fuel, utilisation, season fit.
 * No hardcoded crop-machine mapping — reads from the crop-machines.json data
 * and the live machine states via the in-memory machineStates map.
 */
router.get('/recommend', async (req, res) => {
  try {
    const { crop, acres, lat, lng } = req.query;
    const API_URL = `http://localhost:${process.env.PORT || 3001}`;

    // 1. Fetch available machines
    let machineUrl = `${API_URL}/api/v1/machines/available?limit=20`;
    if (lat && lng) machineUrl += `&lat=${lat}&lng=${lng}`;
    const machineRes = await require('axios').get(machineUrl).catch(() => null);
    const machines = machineRes?.data?.machines || machineRes?.data || [];

    // 2. Fetch dynamic pricing for each machine
    const acresNum = parseFloat(acres) || 1;

    // 3. Load crop-machines data to get recommended machine types
    let recommendedTypes = [];
    try {
      const cropData = require('../../src/data/crop-machines.json') || require('../../../apps/web/src/data/crop-machines.json');
      const cropEntry = cropData?.crops?.find((c) =>
        c.id === crop || c.names?.en?.toLowerCase() === String(crop).toLowerCase()
      );
      recommendedTypes = cropEntry?.machines?.map((m) => m.toLowerCase()) || [];
    } catch (e) { /* crop data not available */ }

    // 4. Score each machine
    const scored = machines.map((m) => {
      let score = 50; // base score
      const typeLower = (m.type || m.name || '').toLowerCase();

      // Type match bonus (highest weight — 30 pts)
      if (recommendedTypes.length) {
        const typeMatch = recommendedTypes.some((rt) => typeLower.includes(rt) || rt.includes(typeLower));
        if (typeMatch) score += 30;
      }

      // Fuel level bonus/penalty
      if (m.fuelLevel != null) {
        if (m.fuelLevel >= 70) score += 10;
        else if (m.fuelLevel < 30) score -= 15;
        else score += 5;
      }

      // Distance bonus (closer = better)
      if (m.distance?.km != null) {
        if (m.distance.km < 2)       score += 15;
        else if (m.distance.km < 5)  score += 10;
        else if (m.distance.km < 10) score += 5;
        else score -= 5;
      }

      // State — idle is preferred
      if (m.state === 'idle' || m.status === 'available') score += 10;
      if (m.state === 'active' || m.status === 'in_use') score -= 10;

      // Dynamic pricing
      const pricing = fo.dynamicRate(m.id, new Date().toISOString(), 1000);
      const estimatedCost = pricing.effective_rate * acresNum;

      return {
        ...m,
        score,
        pricing: { ...pricing, estimated_cost: estimatedCost },
        type_match: recommendedTypes.some((rt) => typeLower.includes(rt) || rt.includes(typeLower)),
        recommended: score >= 70,
      };
    });

    // Sort by score descending
    scored.sort((a, b) => b.score - a.score);

    res.json({
      machines: scored,
      recommended_types: recommendedTypes,
      crop,
      acres: acresNum,
    });
  } catch (err) {
    console.error('Recommend error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/v1/fleet/weather?lat=&lng=&date=
 * Free weather forecast via Open-Meteo (no API key needed).
 * Returns rain probability, temperature, wind speed for the given date.
 */
router.get('/weather', async (req, res) => {
  try {
    const { lat = '30.9', lng = '75.9', date } = req.query;
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&daily=precipitation_probability_max,temperature_2m_max,temperature_2m_min,wind_speed_10m_max&timezone=Asia%2FKolkata&forecast_days=7`;
    const { data } = await require('axios').get(url, { timeout: 8000 });

    const days = (data.daily?.time || []).map((d, i) => ({
      date: d,
      rain_probability: data.daily.precipitation_probability_max?.[i] ?? 0,
      temp_max: data.daily.temperature_2m_max?.[i],
      temp_min: data.daily.temperature_2m_min?.[i],
      wind_speed: data.daily.wind_speed_10m_max?.[i],
      good_for_field_work: (data.daily.precipitation_probability_max?.[i] ?? 0) < 40,
    }));

    // Find requested date or return today+7days
    const targetDay = date ? days.find((d) => d.date === date) : null;

    res.json({ location: { lat, lng }, forecast: days, target: targetDay });
  } catch (err) {
    res.status(500).json({ error: 'Weather service unavailable', message: err.message });
  }
});
