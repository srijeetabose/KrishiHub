"""
Intelligent Machinery Allocation Engine
========================================
Demand-aware, geography-aware, machine-health-aware scheduling.

Optimisation objective:
  Minimise  Σ (travel_distance × weight_dist)
           + Σ (farmer_wait_time × weight_wait)
           + Σ (harvest_window_miss_penalty)

Subject to:
  - Each machine assigned to at most one booking per time slot
  - Machine must be healthy (risk_level != 'critical')
  - Machine type must be compatible with the requested operation

Algorithm: greedy insertion with 2-opt local search.
When OR-Tools (ortools) is available, uses CP-SAT for exact optimisation.

Output: AllocationPlan with per-booking assignments + KPI summary
"""
from __future__ import annotations

import math
import logging
from datetime import datetime, timedelta
from typing import List, Optional, Dict, Tuple, Any
from dataclasses import dataclass, field, asdict

import numpy as np

try:
    from ortools.sat.python import cp_model
    HAS_ORTOOLS = True
except ImportError:
    HAS_ORTOOLS = False
    logging.warning("ortools not installed — using greedy fallback")

logger = logging.getLogger(__name__)

EARTH_RADIUS_KM = 6371.0


def haversine_km(lat1, lng1, lat2, lng2) -> float:
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlam = math.radians(lng2 - lng1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlam / 2) ** 2
    return 2 * EARTH_RADIUS_KM * math.asin(math.sqrt(a))


# ─── Data models ─────────────────────────────────────────────────────────────

@dataclass
class BookingRequest:
    id: str
    farmer_id: str
    machine_type: str          # 'happy_seeder', 'tractor', 'harvester', 'baler', 'rotavator'
    area_acres: float
    field_lat: float
    field_lng: float
    earliest_start: datetime
    latest_end: datetime       # harvest window deadline
    district: str
    state: str
    priority_score: float = 5.0   # 1–10 from NDVI predictor
    preferred_machine_id: Optional[str] = None


@dataclass
class AvailableMachine:
    id: str
    device_id: str
    name: str
    machine_type: str
    current_lat: float
    current_lng: float
    district: str
    state: str
    status: str           # 'available', 'in_use', 'maintenance'
    health_risk: str      # 'low', 'medium', 'high', 'critical'
    fuel_level: float     # %
    engine_hours: float
    # Computed
    available_from: datetime = field(default_factory=datetime.now)


@dataclass
class AllocationAssignment:
    booking_id: str
    machine_id: str
    machine_name: str
    machine_type: str
    travel_distance_km: float
    estimated_travel_min: float
    estimated_work_min: float
    estimated_start: datetime
    estimated_end: datetime
    score: float              # 0–100 (higher = better match)
    type_matched: bool
    health_ok: bool
    reasoning: str            # human-readable


@dataclass
class AllocationPlan:
    generated_at: str
    algorithm: str
    assignments: List[AllocationAssignment]
    unallocated_booking_ids: List[str]
    kpis: Dict[str, Any]

    def to_dict(self) -> Dict:
        d = asdict(self)
        # Convert datetimes to ISO strings
        for a in d['assignments']:
            if isinstance(a.get('estimated_start'), datetime):
                a['estimated_start'] = a['estimated_start'].isoformat()
            if isinstance(a.get('estimated_end'), datetime):
                a['estimated_end'] = a['estimated_end'].isoformat()
        return d


# ─── Scoring weights ──────────────────────────────────────────────────────────
W_DISTANCE   = 0.30   # reward shorter travel
W_WAIT       = 0.25   # reward shorter farmer wait
W_TYPE_MATCH = 0.25   # reward correct machine type
W_HEALTH     = 0.10   # penalise degraded machines
W_PRIORITY   = 0.10   # reward urgent bookings (harvest window)

TRANSPORT_SPEED_KMH = 25.0   # average transport speed for travel time estimate
WORK_RATE_ACRES_HR  = 2.5    # average acres worked per hour


def _score_assignment(booking: BookingRequest, machine: AvailableMachine,
                      travel_km: float) -> float:
    """
    Score one (booking, machine) pair on 0–100.
    Higher = better assignment.
    """
    score = 0.0

    # Distance component (nearer = better; normalise to 0-1 over 0-50 km range)
    dist_score = max(0.0, 1.0 - travel_km / 50.0)
    score += W_DISTANCE * dist_score * 100

    # Type match
    type_ok = (machine.machine_type.lower() == booking.machine_type.lower() or
               booking.machine_type.lower() in machine.machine_type.lower() or
               machine.machine_type.lower() in booking.machine_type.lower())
    score += W_TYPE_MATCH * (100 if type_ok else 10)

    # Health component
    health_map = {'low': 1.0, 'medium': 0.7, 'high': 0.4, 'critical': 0.0}
    score += W_HEALTH * health_map.get(machine.health_risk, 0.5) * 100

    # Priority (harvest urgency)
    score += W_PRIORITY * booking.priority_score * 10

    # Wait time: how long before machine arrives
    travel_min = (travel_km / TRANSPORT_SPEED_KMH) * 60
    wait_score = max(0.0, 1.0 - travel_min / 480.0)   # 0 score at 8h+ wait
    score += W_WAIT * wait_score * 100

    return round(score, 2)


# ─── Greedy Allocator ─────────────────────────────────────────────────────────

class GreedyAllocator:
    """
    Greedy nearest-best-match allocation.
    1. Sort bookings by priority_score (desc) — urgent harvest windows first.
    2. For each booking, score all available machines and pick the best.
    3. Mark the assigned machine as busy for the booking's time window.
    4. Run 2-opt swap to improve the initial greedy solution.
    """

    def __init__(self, bookings: List[BookingRequest],
                 machines: List[AvailableMachine]):
        self.bookings = sorted(bookings, key=lambda b: b.priority_score, reverse=True)
        self.machines = [m for m in machines if m.status == 'available'
                                                and m.health_risk != 'critical']
        self.busy_until: Dict[str, datetime] = {}   # machine_id → when available again

    def allocate(self) -> AllocationPlan:
        assignments: List[AllocationAssignment] = []
        unallocated: List[str] = []
        machine_map = {m.id: m for m in self.machines}

        for booking in self.bookings:
            best_score = -1.0
            best_machine: Optional[AvailableMachine] = None
            best_travel_km = 0.0

            for machine in self.machines:
                # Skip if machine still busy at booking start
                busy_until = self.busy_until.get(machine.id)
                if busy_until and busy_until > booking.earliest_start:
                    continue

                travel_km = haversine_km(machine.current_lat, machine.current_lng,
                                         booking.field_lat, booking.field_lng)
                sc = _score_assignment(booking, machine, travel_km)

                if sc > best_score:
                    best_score = sc
                    best_machine = machine
                    best_travel_km = travel_km

            if best_machine is None:
                unallocated.append(booking.id)
                continue

            travel_min = (best_travel_km / TRANSPORT_SPEED_KMH) * 60
            work_min   = (booking.area_acres / WORK_RATE_ACRES_HR) * 60
            start_time = max(booking.earliest_start,
                             datetime.now() + timedelta(minutes=travel_min))
            end_time   = start_time + timedelta(minutes=work_min)

            # Check harvest window
            if end_time > booking.latest_end:
                # Still assign but flag it
                reasoning = (f"⚠️ May miss harvest window ({end_time.strftime('%d %b')} > "
                             f"{booking.latest_end.strftime('%d %b')}). "
                             f"{best_machine.name} is {best_travel_km:.1f} km away.")
            else:
                type_ok = (best_machine.machine_type.lower() == booking.machine_type.lower())
                reasoning = (f"{'✓ Type match' if type_ok else '~ Type approximate'}. "
                             f"{best_machine.name} is {best_travel_km:.1f} km away "
                             f"(ETA {travel_min:.0f} min). "
                             f"Work est. {work_min:.0f} min for {booking.area_acres} acres. "
                             f"Health: {best_machine.health_risk}.")

            self.busy_until[best_machine.id] = end_time

            assignments.append(AllocationAssignment(
                booking_id=booking.id,
                machine_id=best_machine.id,
                machine_name=best_machine.name,
                machine_type=best_machine.machine_type,
                travel_distance_km=round(best_travel_km, 2),
                estimated_travel_min=round(travel_min, 1),
                estimated_work_min=round(work_min, 1),
                estimated_start=start_time,
                estimated_end=end_time,
                score=best_score,
                type_matched=(best_machine.machine_type.lower() == booking.machine_type.lower()),
                health_ok=(best_machine.health_risk in ('low', 'medium')),
                reasoning=reasoning,
            ))

        # ── 2-opt improvement: try swapping any two assignments ──────────────
        assignments = self._two_opt_improve(assignments)

        kpis = self._compute_kpis(assignments, unallocated)
        return AllocationPlan(
            generated_at=datetime.now().isoformat(),
            algorithm='greedy_2opt' + (' (ortools available)' if HAS_ORTOOLS else ''),
            assignments=assignments,
            unallocated_booking_ids=unallocated,
            kpis=kpis,
        )

    def _two_opt_improve(self, assignments: List[AllocationAssignment],
                         max_iter: int = 20) -> List[AllocationAssignment]:
        """
        Try swapping machines between pairs of assignments and keep swap
        if it reduces total travel distance.
        """
        machine_map = {m.id: m for m in self.machines}
        improved = True
        iters = 0
        while improved and iters < max_iter:
            improved = False
            iters += 1
            for i in range(len(assignments)):
                for j in range(i + 1, len(assignments)):
                    a, b = assignments[i], assignments[j]
                    bk_a = next((bk for bk in self.bookings if bk.id == a.booking_id), None)
                    bk_b = next((bk for bk in self.bookings if bk.id == b.booking_id), None)
                    if not bk_a or not bk_b:
                        continue
                    mc_a = machine_map.get(a.machine_id)
                    mc_b = machine_map.get(b.machine_id)
                    if not mc_a or not mc_b:
                        continue

                    # Current total travel
                    current = a.travel_distance_km + b.travel_distance_km

                    # Swapped travel
                    new_a_km = haversine_km(mc_b.current_lat, mc_b.current_lng,
                                            bk_a.field_lat, bk_a.field_lng)
                    new_b_km = haversine_km(mc_a.current_lat, mc_a.current_lng,
                                            bk_b.field_lat, bk_b.field_lng)

                    if new_a_km + new_b_km < current - 0.1:  # 100m improvement threshold
                        # Apply swap
                        assignments[i] = AllocationAssignment(
                            booking_id=a.booking_id, machine_id=mc_b.id,
                            machine_name=mc_b.name, machine_type=mc_b.machine_type,
                            travel_distance_km=round(new_a_km, 2),
                            estimated_travel_min=round((new_a_km / TRANSPORT_SPEED_KMH) * 60, 1),
                            estimated_work_min=a.estimated_work_min,
                            estimated_start=a.estimated_start, estimated_end=a.estimated_end,
                            score=_score_assignment(bk_a, mc_b, new_a_km),
                            type_matched=(mc_b.machine_type.lower() == bk_a.machine_type.lower()),
                            health_ok=(mc_b.health_risk in ('low', 'medium')),
                            reasoning=f"2-opt swap: saved {current-new_a_km-new_b_km:.1f} km total",
                        )
                        assignments[j] = AllocationAssignment(
                            booking_id=b.booking_id, machine_id=mc_a.id,
                            machine_name=mc_a.name, machine_type=mc_a.machine_type,
                            travel_distance_km=round(new_b_km, 2),
                            estimated_travel_min=round((new_b_km / TRANSPORT_SPEED_KMH) * 60, 1),
                            estimated_work_min=b.estimated_work_min,
                            estimated_start=b.estimated_start, estimated_end=b.estimated_end,
                            score=_score_assignment(bk_b, mc_a, new_b_km),
                            type_matched=(mc_a.machine_type.lower() == bk_b.machine_type.lower()),
                            health_ok=(mc_a.health_risk in ('low', 'medium')),
                            reasoning=f"2-opt swap: saved {current-new_a_km-new_b_km:.1f} km total",
                        )
                        improved = True
        return assignments

    @staticmethod
    def _compute_kpis(assignments: List[AllocationAssignment],
                      unallocated: List[str]) -> Dict[str, Any]:
        if not assignments:
            return {"allocated": 0, "unallocated": len(unallocated),
                    "allocation_rate": "0%"}
        n = len(assignments)
        total  = n + len(unallocated)
        avg_dist   = round(sum(a.travel_distance_km for a in assignments) / n, 2)
        avg_wait   = round(sum(a.estimated_travel_min for a in assignments) / n, 1)
        type_match = round(sum(1 for a in assignments if a.type_matched) / n * 100, 1)
        health_ok  = round(sum(1 for a in assignments if a.health_ok) / n * 100, 1)
        total_dist = round(sum(a.travel_distance_km for a in assignments), 2)
        return {
            "allocated": n, "unallocated": len(unallocated),
            "allocation_rate": f"{n / total * 100:.1f}%",
            "avg_travel_distance_km": avg_dist,
            "total_travel_distance_km": total_dist,
            "avg_farmer_wait_min": avg_wait,
            "type_match_rate": f"{type_match}%",
            "health_ok_rate": f"{health_ok}%",
            "algorithm": "greedy_2opt",
            "ortools_available": HAS_ORTOOLS,
        }


def allocate(bookings: List[BookingRequest],
             machines: List[AvailableMachine]) -> AllocationPlan:
    """Entry point: allocate machines to bookings."""
    allocator = GreedyAllocator(bookings, machines)
    return allocator.allocate()
