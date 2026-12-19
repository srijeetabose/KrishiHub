'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  ChevronLeft, AlertTriangle, CheckCircle2, Loader2, RefreshCw,
  Search, Filter, TrendingUp, Eye, Shield, Info, Clock,
  User, Tractor, MapPin, BarChart3, Brain, XCircle
} from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

interface FraudScore {
  booking_id: string;
  risk_score: number;
  risk_level: 'low' | 'medium' | 'high' | 'critical';
  risk_flags: string[];
  disclaimer: string;
  // extra context we fetch from bookings
  farmer_name?: string;
  machine_name?: string;
  area_acres?: number;
  scheduled_date?: string;
  status?: string;
}

const RISK_CONFIG = {
  low:      { color: 'text-emerald-600', bg: 'bg-emerald-50',  badge: 'bg-emerald-100 text-emerald-700', bar: 'bg-emerald-500',  label: 'Low Risk' },
  medium:   { color: 'text-amber-600',   bg: 'bg-amber-50',    badge: 'bg-amber-100 text-amber-700',    bar: 'bg-amber-400',    label: 'Medium Risk' },
  high:     { color: 'text-orange-600',  bg: 'bg-orange-50',   badge: 'bg-orange-100 text-orange-700',  bar: 'bg-orange-500',   label: 'High Risk' },
  critical: { color: 'text-red-600',     bg: 'bg-red-50',      badge: 'bg-red-100 text-red-700',        bar: 'bg-red-500',      label: 'Critical' },
};

function RiskBar({ score }: { score: number }) {
  const pct = Math.round(score * 100);
  const cfg = score >= 0.8 ? RISK_CONFIG.critical :
              score >= 0.6 ? RISK_CONFIG.high :
              score >= 0.3 ? RISK_CONFIG.medium : RISK_CONFIG.low;
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 bg-gray-100 rounded-full h-1.5">
        <div className={`h-1.5 rounded-full transition-all duration-500 ${cfg.bar}`}
          style={{ width: `${pct}%` }} />
      </div>
      <span className={`text-xs font-bold w-8 text-right ${cfg.color}`}>{pct}%</span>
    </div>
  );
}

function FraudRow({ score, onView }: { score: FraudScore; onView: (s: FraudScore) => void }) {
  const cfg = RISK_CONFIG[score.risk_level] || RISK_CONFIG.low;
  return (
    <tr className={`hover:${cfg.bg} transition-colors`}>
      <td className="px-4 py-3 text-sm font-mono text-gray-600">#{score.booking_id.slice(-8)}</td>
      <td className="px-4 py-3">
        <div className="text-sm text-gray-800">{score.farmer_name || 'Unknown'}</div>
        <div className="text-xs text-gray-400">{score.machine_name || '—'}</div>
      </td>
      <td className="px-4 py-3 text-sm text-gray-600">{score.area_acres ? `${score.area_acres} ac` : '—'}</td>
      <td className="px-4 py-3">
        <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${cfg.badge}`}>
          {cfg.label}
        </span>
      </td>
      <td className="px-4 py-3 min-w-[120px]">
        <RiskBar score={score.risk_score} />
      </td>
      <td className="px-4 py-3 text-xs text-gray-500 max-w-[180px]">
        <div className="truncate">{score.risk_flags[0] || '—'}</div>
        {score.risk_flags.length > 1 && (
          <div className="text-gray-400">+{score.risk_flags.length - 1} more</div>
        )}
      </td>
      <td className="px-4 py-3">
        <button onClick={() => onView(score)}
          className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition-colors">
          <Eye className="w-4 h-4" />
        </button>
      </td>
    </tr>
  );
}

function FraudDetail({ score, onClose }: { score: FraudScore; onClose: () => void }) {
  const cfg = RISK_CONFIG[score.risk_level] || RISK_CONFIG.low;
  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full"
        onClick={e => e.stopPropagation()}>
        <div className={`p-5 rounded-t-2xl ${cfg.bg} border-b`}>
          <div className="flex items-center justify-between">
            <div>
              <div className={`font-bold text-lg ${cfg.color}`}>{cfg.label}</div>
              <div className="text-sm text-gray-600">Booking #{score.booking_id.slice(-8)}</div>
            </div>
            <div className="text-right">
              <div className={`text-3xl font-black ${cfg.color}`}>
                {Math.round(score.risk_score * 100)}%
              </div>
              <div className="text-xs text-gray-500">risk score</div>
            </div>
          </div>
          <button onClick={onClose} className="absolute top-4 right-4 text-gray-400 hover:text-gray-700 text-2xl">×</button>
        </div>
        <div className="p-5 space-y-4">
          {/* Context */}
          <div className="grid grid-cols-2 gap-3">
            {[
              { icon: User,    label: 'Farmer', value: score.farmer_name || '—' },
              { icon: Tractor, label: 'Machine', value: score.machine_name || '—' },
              { icon: MapPin,  label: 'Area',   value: score.area_acres ? `${score.area_acres} acres` : '—' },
              { icon: Clock,   label: 'Date',   value: score.scheduled_date ? new Date(score.scheduled_date).toLocaleDateString() : '—' },
            ].map(({ icon: Ico, label, value }) => (
              <div key={label} className="bg-gray-50 rounded-xl p-3">
                <div className="flex items-center gap-1.5 text-xs text-gray-500 mb-0.5">
                  <Ico className="w-3 h-3" />
                  {label}
                </div>
                <div className="text-sm font-medium text-gray-800 truncate">{value}</div>
              </div>
            ))}
          </div>

          {/* Risk flags */}
          <div>
            <div className="font-semibold text-gray-700 text-sm mb-2 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              Risk Flags ({score.risk_flags.length})
            </div>
            <div className="space-y-1.5">
              {score.risk_flags.map((flag, i) => (
                <div key={i} className="flex items-start gap-2 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
                  <span className="text-amber-500 mt-0.5 flex-shrink-0">•</span>
                  <span className="text-sm text-amber-800">{flag}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Disclaimer */}
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 flex items-start gap-2">
            <Info className="w-3.5 h-3.5 text-blue-500 mt-0.5 flex-shrink-0" />
            <p className="text-xs text-blue-700">{score.disclaimer}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function FraudPage() {
  const [scores, setScores] = useState<FraudScore[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [selected, setSelected] = useState<FraudScore | null>(null);
  const [filter, setFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });

  const fetchBookings = useCallback(async () => {
    try {
      const r = await fetch(`${API}/api/v1/bookings?limit=50`);
      if (!r.ok) throw new Error('failed');
      const data = await r.json();
      return Array.isArray(data) ? data : data.bookings || [];
    } catch { return []; }
  }, []);

  useEffect(() => {
    setLoading(true);
    fetchBookings().then(b => { setBookings(b); setLoading(false); });
  }, [fetchBookings]);

  const scanAllBookings = async () => {
    setScanning(true);
    setError(null);
    const all = bookings.length > 0 ? bookings : await fetchBookings();
    if (!all.length) {
      setError('No bookings found.');
      setScanning(false);
      return;
    }
    setProgress({ done: 0, total: all.length });
    const results: FraudScore[] = [];

    for (let i = 0; i < all.length; i++) {
      const bk = all[i];
      try {
        const r = await fetch(`${API}/api/v1/fraud/score`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ booking_id: bk.id }),
        });
        if (r.ok) {
          const score: FraudScore = await r.json();
          results.push({
            ...score,
            farmer_name: bk.farmer_name || bk.farmer?.name || bk.farmer_id?.slice(0, 8),
            machine_name: bk.machine_name || bk.machine?.name,
            area_acres: bk.acres || bk.area_acres,
            scheduled_date: bk.scheduled_date,
            status: bk.status,
          });
        }
      } catch { /* skip */ }
      setProgress({ done: i + 1, total: all.length });
    }

    // Sort by risk score descending
    results.sort((a, b) => b.risk_score - a.risk_score);
    setScores(results);
    setScanning(false);
  };

  const filtered = scores.filter(s => {
    const matchFilter = filter === 'all' || s.risk_level === filter;
    const matchSearch = !search ||
      s.booking_id.includes(search) ||
      (s.farmer_name || '').toLowerCase().includes(search.toLowerCase());
    return matchFilter && matchSearch;
  });

  const counts = {
    critical: scores.filter(s => s.risk_level === 'critical').length,
    high:     scores.filter(s => s.risk_level === 'high').length,
    medium:   scores.filter(s => s.risk_level === 'medium').length,
    low:      scores.filter(s => s.risk_level === 'low').length,
  };

  const avgRisk = scores.length
    ? (scores.reduce((a, s) => a + s.risk_score, 0) / scores.length * 100).toFixed(1)
    : '—';

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-red-50">
      {/* Header */}
      <div className="bg-white border-b shadow-sm sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/dashboard" className="p-2 rounded-lg hover:bg-gray-100 transition-colors">
              <ChevronLeft className="w-5 h-5 text-gray-600" />
            </Link>
            <div>
              <h1 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                <Shield className="w-5 h-5 text-red-600" />
                Fraud Analytics
              </h1>
              <p className="text-xs text-gray-500">Isolation Forest + heuristic anomaly scoring</p>
            </div>
          </div>
          <button
            onClick={scanAllBookings}
            disabled={scanning}
            className="flex items-center gap-1.5 px-4 py-1.5 text-sm bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium">
            {scanning
              ? <><Loader2 className="w-4 h-4 animate-spin" /> Scanning {progress.done}/{progress.total}…</>
              : <><Brain className="w-4 h-4" /> Scan All Bookings</>}
          </button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {/* KPI strip */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          {([
            { title: 'Critical', value: counts.critical, color: RISK_CONFIG.critical.color, bg: RISK_CONFIG.critical.bg },
            { title: 'High',     value: counts.high,     color: RISK_CONFIG.high.color,     bg: RISK_CONFIG.high.bg },
            { title: 'Medium',   value: counts.medium,   color: RISK_CONFIG.medium.color,   bg: RISK_CONFIG.medium.bg },
            { title: 'Low',      value: counts.low,      color: RISK_CONFIG.low.color,      bg: RISK_CONFIG.low.bg },
            { title: 'Avg Risk', value: `${avgRisk}%`,   color: 'text-gray-700',            bg: 'bg-gray-50' },
          ] as const).map(({ title, value, color, bg }) => (
            <div key={title} className={`${bg} rounded-xl p-4 border border-white/50 shadow-sm`}>
              <div className={`text-2xl font-bold ${color}`}>{value || '—'}</div>
              <div className="text-xs text-gray-600 mt-0.5">{title}</div>
            </div>
          ))}
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-700 text-sm flex items-center gap-2">
            <XCircle className="w-4 h-4 flex-shrink-0" />
            {error}
          </div>
        )}

        {/* Empty state */}
        {scores.length === 0 && !scanning && (
          <div className="bg-white rounded-xl border shadow-sm p-12 text-center">
            <Shield className="w-14 h-14 text-gray-200 mx-auto mb-4" />
            <div className="text-gray-500 font-medium mb-1">No fraud scores yet</div>
            <div className="text-sm text-gray-400 mb-6 max-w-sm mx-auto">
              Scan all bookings to run the anomaly detection model. Flags include GPS spoofing,
              area exaggeration, duplicate bookings, and machine mismatch.
            </div>
            {!loading && bookings.length > 0 && (
              <button
                onClick={scanAllBookings}
                className="inline-flex items-center gap-2 px-6 py-2.5 bg-red-600 text-white rounded-xl hover:bg-red-700 transition-colors text-sm font-medium">
                <Brain className="w-4 h-4" />
                Scan {bookings.length} Booking{bookings.length !== 1 ? 's' : ''}
              </button>
            )}
          </div>
        )}

        {/* Results table */}
        {scores.length > 0 && (
          <div className="bg-white rounded-xl border shadow-sm overflow-hidden">
            {/* Table toolbar */}
            <div className="p-4 border-b flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search booking ID or farmer…"
                  className="w-full pl-9 pr-3 py-1.5 text-sm border rounded-lg outline-none focus:border-red-400"
                />
              </div>
              <div className="flex items-center gap-1">
                <Filter className="w-4 h-4 text-gray-400" />
                {(['all', 'critical', 'high', 'medium', 'low'] as const).map(f => (
                  <button key={f} onClick={() => setFilter(f)}
                    className={`text-xs px-3 py-1.5 rounded-lg capitalize transition-colors ${
                      filter === f ? 'bg-red-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                    }`}>
                    {f}
                  </button>
                ))}
              </div>
              <div className="text-xs text-gray-400 ml-auto">
                {filtered.length} of {scores.length} bookings
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                    <th className="px-4 py-3 text-left">Booking</th>
                    <th className="px-4 py-3 text-left">Farmer / Machine</th>
                    <th className="px-4 py-3 text-left">Area</th>
                    <th className="px-4 py-3 text-left">Risk Level</th>
                    <th className="px-4 py-3 text-left min-w-[120px]">Score</th>
                    <th className="px-4 py-3 text-left">Top Flag</th>
                    <th className="px-4 py-3 text-left">View</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filtered.map(s => (
                    <FraudRow key={s.booking_id} score={s} onView={setSelected} />
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Disclaimer banner */}
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-start gap-3 text-sm text-blue-800">
          <Info className="w-4 h-4 text-blue-500 mt-0.5 flex-shrink-0" />
          <div>
            <span className="font-semibold">For human review only.</span> Fraud scores are generated by
            an ML model and indicate anomaly likelihood — not proof of fraud. All flagged bookings must
            be reviewed by a human operator before any action is taken.
          </div>
        </div>
      </div>

      {selected && <FraudDetail score={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
