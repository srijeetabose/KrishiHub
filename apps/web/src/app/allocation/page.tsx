'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Tractor, MapPin, Clock, Loader2, ChevronLeft, RefreshCw,
  CheckCircle2, AlertTriangle, Zap, TrendingUp, ArrowRight,
  BarChart3, Calendar, Fuel, Activity, Brain, Info
} from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

interface Assignment {
  booking_id: string;
  machine_id: string;
  machine_name: string;
  machine_type: string;
  travel_distance_km: number;
  estimated_travel_min: number;
  estimated_work_min: number;
  estimated_start: string;
  estimated_end: string;
  score: number;
  type_matched: boolean;
  health_ok: boolean;
  reasoning: string;
}

interface KPIs {
  allocated: number;
  unallocated: number;
  allocation_rate: string;
  avg_travel_distance_km: number;
  total_travel_distance_km: number;
  avg_farmer_wait_min: number;
  type_match_rate: string;
  health_ok_rate: string;
  algorithm: string;
  ortools_available: boolean;
}

interface AllocationPlan {
  generated_at: string;
  algorithm: string;
  assignments: Assignment[];
  unallocated_booking_ids: string[];
  kpis: KPIs;
}

function ScoreBadge({ score }: { score: number }) {
  const pct = Math.round(score);
  const color = pct >= 70 ? 'bg-emerald-100 text-emerald-700' :
                pct >= 40 ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700';
  return <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${color}`}>{pct}</span>;
}

function AssignmentCard({ a }: { a: Assignment }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="border rounded-xl bg-white hover:shadow-md transition-shadow">
      <div className="p-4" onClick={() => setExpanded(!expanded)} style={{ cursor: 'pointer' }}>
        <div className="flex items-start justify-between mb-2">
          <div>
            <div className="font-semibold text-gray-800 text-sm flex items-center gap-2">
              <Tractor className="w-4 h-4 text-blue-500" />
              {a.machine_name}
            </div>
            <div className="text-xs text-gray-500 mt-0.5 capitalize">
              {a.machine_type.replace(/_/g, ' ')} · Booking #{a.booking_id.slice(-6)}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ScoreBadge score={a.score} />
            {a.type_matched && (
              <span title="Type matched"><CheckCircle2 className="w-4 h-4 text-emerald-500" /></span>
            )}
            {!a.health_ok && (
              <span title="Health degraded"><AlertTriangle className="w-4 h-4 text-amber-500" /></span>
            )}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 text-xs">
          <div className="flex items-center gap-1 text-gray-600">
            <MapPin className="w-3 h-3" />
            {a.travel_distance_km.toFixed(1)} km
          </div>
          <div className="flex items-center gap-1 text-gray-600">
            <Clock className="w-3 h-3" />
            {a.estimated_travel_min.toFixed(0)} min travel
          </div>
          <div className="flex items-center gap-1 text-gray-600">
            <Activity className="w-3 h-3" />
            {a.estimated_work_min.toFixed(0)} min work
          </div>
        </div>
      </div>
      {expanded && (
        <div className="px-4 pb-4 border-t pt-3">
          <div className="grid grid-cols-2 gap-3 mb-3">
            <div className="bg-gray-50 rounded-lg p-2 text-xs">
              <div className="text-gray-500">Start</div>
              <div className="font-medium text-gray-800">
                {new Date(a.estimated_start).toLocaleString()}
              </div>
            </div>
            <div className="bg-gray-50 rounded-lg p-2 text-xs">
              <div className="text-gray-500">End</div>
              <div className="font-medium text-gray-800">
                {new Date(a.estimated_end).toLocaleString()}
              </div>
            </div>
          </div>
          <div className="bg-blue-50 border border-blue-100 rounded-lg p-2 text-xs text-blue-700 flex items-start gap-1.5">
            <Info className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
            {a.reasoning}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AllocationPage() {
  const [plan, setPlan] = useState<AllocationPlan | null>(null);
  const [loading, setLoading] = useState(false);
  const [autoLoading, setAutoLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [machineCount, setMachineCount] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);

  const fetchCounts = useCallback(async () => {
    try {
      const [mRes, bRes] = await Promise.all([
        fetch(`${API}/api/v1/machines?status=available`),
        fetch(`${API}/api/v1/bookings?status=pending&limit=1`),
      ]);
      if (mRes.ok) {
        const md = await mRes.json();
        setMachineCount(Array.isArray(md) ? md.length : md.total || 0);
      }
      if (bRes.ok) {
        const bd = await bRes.json();
        setPendingCount(bd.total || (Array.isArray(bd) ? bd.length : 0));
      }
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { fetchCounts(); }, [fetchCounts]);

  const runAutoAllocation = async () => {
    setAutoLoading(true);
    setError(null);
    try {
      const r = await fetch(`${API}/api/v1/allocation/auto`);
      if (!r.ok) {
        const err = await r.json();
        throw new Error(err.detail || err.error || 'Auto-allocation failed');
      }
      const data: AllocationPlan = await r.json();
      setPlan(data);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setAutoLoading(false);
    }
  };

  const kpis = plan?.kpis;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-indigo-50">
      {/* Header */}
      <div className="bg-white border-b shadow-sm sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/farmer" className="p-2 rounded-lg hover:bg-gray-100 transition-colors">
              <ChevronLeft className="w-5 h-5 text-gray-600" />
            </Link>
            <div>
              <h1 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                <Brain className="w-5 h-5 text-indigo-600" />
                AI Machinery Allocation
              </h1>
              <p className="text-xs text-gray-500">Greedy + 2-opt · geography + health + harvest-window aware</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={fetchCounts}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-gray-50 text-gray-700 border rounded-lg hover:bg-gray-100 transition-colors">
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
            <button
              onClick={runAutoAllocation}
              disabled={autoLoading}
              className="flex items-center gap-1.5 px-4 py-1.5 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium">
              {autoLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
              {autoLoading ? 'Allocating…' : 'Run Auto-Allocation'}
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {/* Status cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Available Machines', value: machineCount, icon: Tractor, color: 'text-blue-600', bg: 'bg-blue-50' },
            { label: 'Pending Bookings', value: pendingCount, icon: Calendar, color: 'text-amber-600', bg: 'bg-amber-50' },
            { label: 'Allocated', value: kpis?.allocated ?? '—', icon: CheckCircle2, color: 'text-emerald-600', bg: 'bg-emerald-50' },
            { label: 'Unallocated', value: kpis?.unallocated ?? '—', icon: AlertTriangle, color: 'text-red-600', bg: 'bg-red-50' },
          ].map(({ label, value, icon: Ico, color, bg }) => (
            <div key={label} className={`${bg} rounded-xl p-4 border border-white/50 shadow-sm`}>
              <Ico className={`w-6 h-6 ${color} mb-2`} />
              <div className={`text-2xl font-bold ${color}`}>{value}</div>
              <div className="text-xs text-gray-600 mt-0.5">{label}</div>
            </div>
          ))}
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-700 text-sm flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            {error}
          </div>
        )}

        {/* KPI bar */}
        {kpis && (
          <div className="bg-white rounded-xl border shadow-sm p-5">
            <div className="font-semibold text-gray-700 mb-4 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-indigo-500" />
              Allocation KPIs
            </div>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              {[
                { label: 'Allocation Rate', value: kpis.allocation_rate },
                { label: 'Avg Travel', value: `${kpis.avg_travel_distance_km} km` },
                { label: 'Avg Wait', value: `${kpis.avg_farmer_wait_min} min` },
                { label: 'Type Match', value: kpis.type_match_rate },
                { label: 'Health OK', value: kpis.health_ok_rate },
              ].map(({ label, value }) => (
                <div key={label} className="text-center p-3 bg-indigo-50 rounded-xl">
                  <div className="text-lg font-bold text-indigo-700">{value}</div>
                  <div className="text-xs text-gray-500 mt-0.5">{label}</div>
                </div>
              ))}
            </div>
            <div className="mt-3 text-xs text-gray-400 flex items-center gap-1">
              <Info className="w-3 h-3" />
              Algorithm: {kpis.algorithm}
              {kpis.ortools_available && ' · OR-Tools available for exact optimisation'}
            </div>
          </div>
        )}

        {/* Assignments list */}
        {!plan ? (
          <div className="bg-white rounded-xl border shadow-sm p-16 text-center">
            <Brain className="w-14 h-14 text-gray-200 mx-auto mb-4" />
            <div className="text-gray-500 font-medium mb-2">No allocation plan yet</div>
            <div className="text-sm text-gray-400 mb-6 max-w-md mx-auto">
              Click "Run Auto-Allocation" to fetch all pending bookings and available machines,
              then optimally assign machines using the greedy + 2-opt algorithm.
            </div>
            <button
              onClick={runAutoAllocation}
              disabled={autoLoading}
              className="inline-flex items-center gap-2 px-6 py-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 disabled:opacity-50 transition-colors text-sm font-medium">
              {autoLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
              {autoLoading ? 'Running…' : 'Run Auto-Allocation'}
            </button>
          </div>
        ) : (
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="font-semibold text-gray-800 flex items-center gap-2">
                <Tractor className="w-4 h-4 text-indigo-500" />
                {plan.assignments.length} Assignments
              </div>
              <div className="text-xs text-gray-400">
                Generated {new Date(plan.generated_at).toLocaleString()}
              </div>
            </div>
            <div className="grid md:grid-cols-2 gap-4">
              {plan.assignments.map(a => (
                <AssignmentCard key={`${a.booking_id}-${a.machine_id}`} a={a} />
              ))}
            </div>

            {plan.unallocated_booking_ids.length > 0 && (
              <div className="mt-4 bg-red-50 border border-red-200 rounded-xl p-4">
                <div className="font-medium text-red-700 text-sm flex items-center gap-2 mb-2">
                  <AlertTriangle className="w-4 h-4" />
                  {plan.unallocated_booking_ids.length} Unallocated Bookings
                </div>
                <div className="flex flex-wrap gap-2">
                  {plan.unallocated_booking_ids.map(id => (
                    <span key={id} className="bg-red-100 text-red-700 text-xs px-2 py-1 rounded-lg">
                      #{id.slice(-6)}
                    </span>
                  ))}
                </div>
                <p className="text-xs text-red-600 mt-2">
                  No compatible available machines found for these bookings. Add more machines or reschedule.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
