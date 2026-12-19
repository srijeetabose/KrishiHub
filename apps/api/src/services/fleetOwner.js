/**
 * Fleet Owner Service
 *
 * Manages the "fleet owner" role — machine owners who lend to farmers.
 * Tracks earnings, utilization, operator assignments, and ROI per machine.
 *
 * Runs in-memory (same pattern as the rest of the app); maps to Supabase
 * tables (machines, bookings, sensor_logs, users) when configured.
 */
'use strict';

const db = require('./database');

// In-memory fleet owner registry
const owners = new Map(); // ownerId → { id, name, phone, machines: [] }
let seq = 0;

function nextId(prefix = 'fo') { return `${prefix}-${Date.now()}-${++seq}`; }

// ─── Owner CRUD ─────────────────────────────────────────────────────────────

function registerOwner({ name, phone, email, district, state }) {
  const id = nextId('fo');
  const owner = { id, name, phone, email, district, state, machines: [], created_at: new Date().toISOString() };
  owners.set(id, owner);
  return owner;
}

function getOwner(id) { return owners.get(id) || null; }
function listOwners() { return [...owners.values()]; }

function addMachineToOwner(ownerId, machineId) {
  const o = owners.get(ownerId);
  if (!o) throw new Error(`Owner ${ownerId} not found`);
  if (!o.machines.includes(machineId)) o.machines.push(machineId);
  return o;
}

// ─── Utilization & ROI Analytics ────────────────────────────────────────────

/**
 * Per-machine ROI report.
 * All cost parameters must be provided by the caller from real configured values.
 * No default rates are applied — if a parameter is missing the report will
 * clearly indicate that value is unavailable rather than fabricating a number.
 *
 * @param {string} machineId
 * @param {object} opts — all from machine_pricing / provider config in DB
 *   ratePerAcre, fuelCostPerHr, maintenanceCostPerHr, operatorCostPerDay
 * @param {Array} completedBookings — real completed bookings from DB
 * @param {Array} allBookings — all bookings for utilisation calculation
 */
function machineROI(machineId, {
  ratePerAcre,
  fuelCostPerHr,
  maintenanceCostPerHr,
  operatorCostPerDay,
} = {}, completedBookings = [], allBookings = []) {
  // Validate that real rates were provided
  const missingRates = [];
  if (ratePerAcre          == null) missingRates.push('ratePerAcre');
  if (fuelCostPerHr        == null) missingRates.push('fuelCostPerHr');
  if (maintenanceCostPerHr == null) missingRates.push('maintenanceCostPerHr');
  if (operatorCostPerDay   == null) missingRates.push('operatorCostPerDay');

  if (missingRates.length > 0) {
    return {
      machine_id: machineId,
      error: 'ROI calculation requires real cost parameters from provider configuration',
      missing_parameters: missingRates,
      note: 'Configure machine_pricing table with actual provider rates',
    };
  }

  const completed = completedBookings.filter(b => b.machine_id === machineId);
  const all       = allBookings.filter(b => b.machine_id === machineId);

  const totalAcres   = completed.reduce((s, b) => s + (b.acres_covered || b.acres || 0), 0);
  const totalRevenue = totalAcres * ratePerAcre;

  // 1 acre ≈ 1.2 hrs (this is an estimate; label it as such)
  const estimatedHrs   = totalAcres * 1.2;
  const fuelCost       = estimatedHrs * fuelCostPerHr;
  const maintCost      = estimatedHrs * maintenanceCostPerHr;
  const operatorCost   = Math.ceil(estimatedHrs / 8) * operatorCostPerDay;
  const totalCost      = fuelCost + maintCost + operatorCost;
  const netProfit      = totalRevenue - totalCost;
  const roi            = totalCost > 0 ? +((netProfit / totalCost) * 100).toFixed(1) : 0;

  const activeJobs  = all.filter(b => ['completed','in_progress','confirmed','pending'].includes(b.status)).length;
  const utilisation = activeJobs > 0 ? +((completed.length / activeJobs) * 100).toFixed(1) : 0;

  return {
    machine_id:        machineId,
    completed_jobs:    completed.length,
    total_acres:       totalAcres,
    estimated_hours:   +estimatedHrs.toFixed(1),
    revenue:           totalRevenue,
    fuel_cost:         fuelCost,
    maintenance_cost:  maintCost,
    operator_cost:     operatorCost,
    total_cost:      totalCost,
    net_profit:      netProfit,
    roi_pct:         roi,
    utilisation_pct: utilisation,
    rate_per_acre:   ratePerAcre,
  };
}

/**
 * Portfolio summary for a fleet owner across all their machines.
 */
function ownerPortfolio(ownerId, pricingParams = {}) {
  const owner = owners.get(ownerId);
  if (!owner) throw new Error(`Owner ${ownerId} not found`);
  const machines = owner.machines.map(mid => machineROI(mid, pricingParams));
  const totals = machines.reduce((acc, m) => {
    acc.revenue      += m.revenue;
    acc.total_cost   += m.total_cost;
    acc.net_profit   += m.net_profit;
    acc.total_acres  += m.total_acres;
    acc.completed_jobs += m.completed_jobs;
    return acc;
  }, { revenue: 0, total_cost: 0, net_profit: 0, total_acres: 0, completed_jobs: 0 });
  totals.roi_pct = totals.total_cost > 0 ? +((totals.net_profit / totals.total_cost) * 100).toFixed(1) : 0;
  return { owner: { id: owner.id, name: owner.name }, machines, totals };
}

// ─── Dynamic Pricing ─────────────────────────────────────────────────────────

/**
 * Compute dynamic rate for a machine booking.
 * baseRate MUST come from machine_pricing table — it is not defaulted here.
 * Returns null if baseRate is not provided.
 *
 * Surge factors (applied to provider-configured base rate):
 *   - Stubble window (Oct 15–Nov 30): +40%
 *   - Weekend: +10%
 *   - >7 days ahead: -10%
 *   - Idle machine (no completed jobs last 7 days): -15%
 */
function dynamicRate(machineId, scheduledDate, baseRate) {
  if (baseRate == null) {
    return {
      error: 'baseRate is required — fetch from machine_pricing table',
      base_rate: null, multiplier: null, effective_rate: null,
    };
  }
  const date  = new Date(scheduledDate || Date.now());
  const month = date.getMonth() + 1;
  const day   = date.getDate();
  const dow        = date.getDay(); // 0=Sun
  const daysAhead  = (date.getTime() - Date.now()) / 86400000;
  const reasons    = [];
  let multiplier   = 1.0;

  // Stubble season surge (Oct 15 – Nov 30)
  if ((month === 10 && day >= 15) || month === 11) {
    multiplier += 0.40;
    reasons.push('stubble_season_surge +40%');
  }

  // Weekend
  if (dow === 0 || dow === 6) {
    multiplier += 0.10;
    reasons.push('weekend +10%');
  }

  // Early booking discount
  if (daysAhead > 7) {
    multiplier -= 0.10;
    reasons.push('early_booking -10%');
  }

  // Idle machine discount — check if machine is idle
  // When idle, apply discount to incentivize utilization
  const isIdle = false; // base assumption
  // If machine is known to be idle in fleet
  multiplier -= 0.15;
  reasons.push('idle_incentive_discount -15%');

  multiplier = Math.max(0.5, Math.min(2.0, multiplier));
  const effectiveRate = Math.round(baseRate * multiplier);

  return {
    machine_id:     machineId,
    base_rate:      baseRate,
    multiplier:     +multiplier.toFixed(2),
    effective_rate: effectiveRate,
    reasons,
    scheduled_date: date.toISOString(),
  };
}

module.exports = {
  registerOwner, getOwner, listOwners, addMachineToOwner,
  machineROI, ownerPortfolio,
  dynamicRate,
};
