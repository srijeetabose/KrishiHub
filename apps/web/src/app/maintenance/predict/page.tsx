'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  ChevronLeft, RefreshCw, Loader2, AlertTriangle, CheckCircle2,
  TrendingUp, Clock, Activity, Wrench, Brain, Zap, Info,
  ChevronDown, ChevronUp, Calendar, Thermometer, Gauge
} from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

interface FeatureContrib {
  feature: string;
  contribution: number;
}

interface MaintenancePrediction {
  machine_id: string;
  machine_name: string;
  risk_level: 'low' | 'medium' | 'high' | 'critical';
  anomaly_score: number;
  predicted_failure_days: number | null;
  top_features: FeatureContrib[];
  recommendation: string;
  model_type: string;
  window_size: number;
  readings_used: number;
  generated_at: string;
}

interface Machine {
  id: string;
  name: string;
  type: string;
  status: string;
  device_id?: string;
}

const RISK_CONFIG = {
  low:      { color: 'text-emerald-600', bg: 'bg-emerald-50 border-emerald-200', bar: 'bg-emerald-500', label: 'Healthy' },
  medium:   { color: 'text-amber-600',   bg: 'bg-amber-50 border-amber-200',     bar: 'bg-amber-400',   label: 'Monitor' },
  high:     { color: 'text-orange-600',  bg: 'bg-orange-50 border-orange-200',   bar: 'bg-orange-500',  label: 'At Risk' },
  critical: { color: 'text-red-600',     bg: 'bg-red-50 border-red-200',         bar: 'bg-red-500',     label: 'Critical' },
};

function AnomalyBar({ score, riskLevel }: { score: number; riskLevel: string }) {
  const cfg = RISK_CONFIG[riskLevel as keyof typeof RISK_CONFIG] || RISK_CONFIG.low;
  const pct = Math.min(score * 100, 100);
  return (
    <div className="w-full bg-gray-100 rounded-full h-2 mt-1">
      <div
        className={`h-2 rounded-full transition-all duration-700 ${cfg.bar}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

function FeatureBar({ name, value }: { name: string; value: number }) {
  const pct = Math.min(Math.abs(value) * 200, 100);
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-32 text-gray-600 truncate capitalize">{name.replace(/_/g, ' ')}</span>
      <div className="flex-1 bg-gray-100 rounded-full h-1.5">
        <div
          className={`h-1.5 rounded-full ${value > 0 ? 'bg-red-400' : 'bg-blue-400'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className={`w-12 text-right font-mono ${value > 0 ? 'text-red-600' : 'text-blue-600'}`}>
        {value > 0 ? '+' : ''}{(value * 100).toFixed(1)}%
      </span>
    </div>
  );
}

function PredictionCard({ pred, onSelect }: { pred: MaintenancePrediction; onSelect: () => void }) {
  const cfg = RISK_CONFIG[pred.risk_level] || RISK_CONFIG.low;
  return (
    <div
      className={`border rounded-xl p-4 cursor-pointer hover:shadow-md transition-all ${cfg.bg}`}
      onClick={onSelect}
    >
      <div className="flex items-start justify-between mb-2">
        <div>
          <div className={`font-semibold text-sm ${cfg.color}`}>{pred.machine_name}</div>
          <div className="text-xs text-gray-500 mt-0.5">{pred.machine_id.slice(0, 8)}</div>
        </div>
        <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${cfg.color} bg-white/70 border`}>
          {cfg.label}
        </span>
      </div>
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs text-gray-500">Anomaly Score</span>
        <span className={`text-xs font-bold ${cfg.color}`}>{pred.anomaly_score.toFixed(4)}</span>
      </div>
      <AnomalyBar score={pred.anomaly_score} riskLevel={pred.risk_level} />
      {pred.predicted_failure_days != null && (
        <div className="mt-2 flex items-center gap-1.5 text-xs text-orange-600">
          <Calendar className="w-3 h-3" />
          Est. failure in <strong>{pred.predicted_failure_days}d</strong>
        </div>
      )}
      <div className="mt-2 text-xs text-gray-500 flex items-center gap-1">
        <Brain className="w-3 h-3" />
        {pred.model_type} · {pred.readings_used} readings
      </div>
    </div>
  );
}

function PredictionDetail({ pred, onClose }: { pred: MaintenancePrediction; onClose: () => void }) {
  const cfg = RISK_CONFIG[pred.risk_level] || RISK_CONFIG.low;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
      onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto"
        onClick={e => e.stopPropagation()}>
        <div className={`p-5 rounded-t-2xl ${cfg.bg} border-b`}>
          <div className="flex items-center justify-between">
            <div>
              <div className={`text-lg font-bold ${cfg.color}`}>{pred.machine_name}</div>
              <div className="text-sm text-gray-600">{cfg.label} · {pred.model_type}</div>
            </div>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-700 text-2xl">×</button>
          </div>
        </div>
        <div className="p-5 space-y-5">
          {/* Stats */}
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: 'Anomaly Score', value: pred.anomaly_score.toFixed(4), icon: Activity },
              { label: 'Readings', value: pred.readings_used, icon: Gauge },
              { label: 'Window', value: `${pred.window_size}pts`, icon: TrendingUp },
            ].map(({ label, value, icon: Ico }) => (
              <div key={label} className="bg-gray-50 rounded-xl p-3 text-center">
                <Ico className="w-4 h-4 text-gray-400 mx-auto mb-1" />
                <div className="font-bold text-gray-800 text-sm">{value}</div>
                <div className="text-xs text-gray-500">{label}</div>
              </div>
            ))}
          </div>

          {/* Failure prediction */}
          {pred.predicted_failure_days != null && (
            <div className="bg-orange-50 border border-orange-200 rounded-xl p-3 flex items-center gap-3">
              <Calendar className="w-6 h-6 text-orange-500 flex-shrink-0" />
              <div>
                <div className="font-semibold text-orange-700 text-sm">
                  Estimated failure in {pred.predicted_failure_days} days
                </div>
                <div className="text-xs text-orange-600">
                  Schedule maintenance before {new Date(Date.now() + pred.predicted_failure_days * 86400000).toLocaleDateString()}
                </div>
              </div>
            </div>
          )}

          {/* Top features */}
          {pred.top_features?.length > 0 && (
            <div>
              <div className="font-semibold text-gray-700 mb-3 text-sm flex items-center gap-2">
                <Brain className="w-4 h-4 text-purple-500" />
                LSTM Feature Contributions
              </div>
              <div className="space-y-2.5">
                {pred.top_features.map(f => (
                  <FeatureBar key={f.feature} name={f.feature} value={f.contribution} />
                ))}
              </div>
              <div className="text-xs text-gray-400 mt-2">
                Positive = anomaly contribution, Negative = normal behaviour
              </div>
            </div>
          )}

          {/* Recommendation */}
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-start gap-2">
            <Info className="w-4 h-4 text-blue-500 mt-0.5 flex-shrink-0" />
            <p className="text-sm text-blue-800">{pred.recommendation}</p>
          </div>

          <div className="text-xs text-gray-400">
            Generated: {new Date(pred.generated_at).toLocaleString()}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function MaintenancePredictPage() {
  const [machines, setMachines] = useState<Machine[]>([]);
  const [predictions, setPredictions] = useState<MaintenancePrediction[]>([]);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [selected, setSelected] = useState<MaintenancePrediction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });

  const fetchMachines = useCallback(async () => {
    try {
      const r = await fetch(`${API}/api/v1/machines`);
      if (!r.ok) throw new Error('Failed to fetch machines');
      const data = await r.json();
      return Array.isArray(data) ? data : data.machines || [];
    } catch {
      return [];
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    fetchMachines().then(m => { setMachines(m); setLoading(false); });
  }, [fetchMachines]);

  const scanAllMachines = async () => {
    setScanning(true);
    setError(null);
    const all = machines.length > 0 ? machines : await fetchMachines();
    if (all.length === 0) {
      setError('No machines found. Add machines first.');
      setScanning(false);
      return;
    }
    setProgress({ done: 0, total: all.length });
    const results: MaintenancePrediction[] = [];

    for (let i = 0; i < all.length; i++) {
      const machine = all[i];
      try {
        const r = await fetch(
          `${API}/api/v1/maintenance/predict/lstm/${machine.id}`
        );
        if (r.ok) {
          const pred = await r.json();
          results.push({ ...pred, machine_name: pred.machine_name || machine.name });
        }
      } catch { /* skip failed machines */ }
      setProgress({ done: i + 1, total: all.length });
    }

    // Sort by anomaly score descending (most urgent first)
    results.sort((a, b) => b.anomaly_score - a.anomaly_score);
    setPredictions(results);
    setScanning(false);
  };

  const riskCounts = {
    critical: predictions.filter(p => p.risk_level === 'critical').length,
    high:     predictions.filter(p => p.risk_level === 'high').length,
    medium:   predictions.filter(p => p.risk_level === 'medium').length,
    low:      predictions.filter(p => p.risk_level === 'low').length,
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-orange-50">
      {/* Header */}
      <div className="bg-white border-b shadow-sm sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/dashboard" className="p-2 rounded-lg hover:bg-gray-100 transition-colors">
              <ChevronLeft className="w-5 h-5 text-gray-600" />
            </Link>
            <div>
              <h1 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                <Brain className="w-5 h-5 text-purple-600" />
                Predictive Maintenance
              </h1>
              <p className="text-xs text-gray-500">LSTM Autoencoder · real-time anomaly scoring</p>
            </div>
          </div>
          <button
            onClick={scanAllMachines}
            disabled={scanning}
            className="flex items-center gap-1.5 px-4 py-1.5 text-sm bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium">
            {scanning
              ? <><Loader2 className="w-4 h-4 animate-spin" /> Scanning {progress.done}/{progress.total}…</>
              : <><Zap className="w-4 h-4" /> Scan All Machines</>
            }
          </button>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {/* Risk summary */}
        <div className="grid grid-cols-4 gap-4">
          {([
            { title: 'Critical', count: riskCounts.critical, color: RISK_CONFIG.critical.color, bg: RISK_CONFIG.critical.bg },
            { title: 'High',     count: riskCounts.high,     color: RISK_CONFIG.high.color,     bg: RISK_CONFIG.high.bg },
            { title: 'Medium',   count: riskCounts.medium,   color: RISK_CONFIG.medium.color,   bg: RISK_CONFIG.medium.bg },
            { title: 'Healthy',  count: riskCounts.low,      color: RISK_CONFIG.low.color,      bg: RISK_CONFIG.low.bg },
          ] as const).map(({ title, count, color, bg }) => (
            <div key={title} className={`border rounded-xl p-4 ${bg}`}>
              <div className={`text-3xl font-bold ${color}`}>{count || '—'}</div>
              <div className="text-sm text-gray-600 mt-0.5">{title}</div>
            </div>
          ))}
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-700 text-sm flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            {error}
          </div>
        )}

        {/* Machines awaiting scan */}
        {predictions.length === 0 && !scanning && (
          <div className="bg-white rounded-xl border shadow-sm p-10 text-center">
            <Activity className="w-14 h-14 text-gray-200 mx-auto mb-4" />
            <div className="text-gray-500 font-medium mb-1">No predictions yet</div>
            <div className="text-sm text-gray-400 mb-6 max-w-sm mx-auto">
              Click "Scan All Machines" to run the LSTM autoencoder on live sensor telemetry for each machine.
              Machines with insufficient data fall back to linear regression scoring.
            </div>
            <div className="flex flex-wrap justify-center gap-3">
              {loading ? (
                <Loader2 className="w-5 h-5 animate-spin text-gray-400" />
              ) : machines.map(m => (
                <div key={m.id} className="bg-gray-50 border rounded-lg px-3 py-2 text-xs text-gray-600">
                  <div className="font-medium">{m.name}</div>
                  <div className="text-gray-400 capitalize">{m.type}</div>
                </div>
              ))}
            </div>
            {machines.length > 0 && (
              <button
                onClick={scanAllMachines}
                className="mt-6 inline-flex items-center gap-2 px-6 py-2.5 bg-purple-600 text-white rounded-xl hover:bg-purple-700 transition-colors text-sm font-medium">
                <Zap className="w-4 h-4" />
                Scan {machines.length} Machine{machines.length !== 1 ? 's' : ''}
              </button>
            )}
          </div>
        )}

        {/* Predictions grid */}
        {predictions.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="font-semibold text-gray-800 flex items-center gap-2 text-sm">
                <Wrench className="w-4 h-4 text-purple-500" />
                {predictions.length} Machine{predictions.length !== 1 ? 's' : ''} Analysed
              </div>
              <button
                onClick={scanAllMachines}
                disabled={scanning}
                className="text-xs flex items-center gap-1 text-purple-600 hover:text-purple-800">
                <RefreshCw className="w-3 h-3" />
                Rescan
              </button>
            </div>
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {predictions.map(p => (
                <PredictionCard key={p.machine_id} pred={p} onSelect={() => setSelected(p)} />
              ))}
            </div>

            {/* Urgency table */}
            {predictions.some(p => p.predicted_failure_days != null) && (
              <div className="mt-6 bg-white rounded-xl border shadow-sm overflow-hidden">
                <div className="p-4 border-b font-semibold text-gray-700 text-sm flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-orange-500" />
                  Maintenance Schedule (by urgency)
                </div>
                <div className="divide-y">
                  {predictions
                    .filter(p => p.predicted_failure_days != null)
                    .sort((a, b) => (a.predicted_failure_days! - b.predicted_failure_days!))
                    .map(p => {
                      const cfg = RISK_CONFIG[p.risk_level] || RISK_CONFIG.low;
                      return (
                        <div key={p.machine_id} className="flex items-center justify-between p-3 hover:bg-gray-50">
                          <div>
                            <div className="text-sm font-medium text-gray-800">{p.machine_name}</div>
                            <div className="text-xs text-gray-500">{p.recommendation.slice(0, 60)}…</div>
                          </div>
                          <div className="text-right">
                            <div className={`text-sm font-bold ${cfg.color}`}>
                              {p.predicted_failure_days}d
                            </div>
                            <div className="text-xs text-gray-400">
                              {new Date(Date.now() + p.predicted_failure_days! * 86400000).toLocaleDateString()}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {selected && <PredictionDetail pred={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
