'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  CheckCircle2, XCircle, AlertCircle, Brain, FileText, Loader2,
  ChevronLeft, RefreshCw, Upload, Activity, MapPin, Zap,
  TrendingUp, Clock, Shield, Info, ChevronDown, ChevronUp
} from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

type VerificationStatus = 'consistent' | 'inconsistent' | 'insufficient';

interface VerificationReport {
  booking_id: string;
  status: VerificationStatus;
  confidence: number;
  verified_acres: number;
  claimed_acres: number;
  gps_coverage_pct: number;
  field_overlap_pct: number;
  active_work_pct: number;
  anomaly_score: number;
  model_used: string;
  feature_importances: Record<string, number>;
  segment_summary: { label: string; count: number; pct: number }[];
  recommendation: string;
  generated_at: string;
}

interface MaintenancePrediction {
  machine_id: string;
  machine_name: string;
  risk_level: string;
  anomaly_score: number;
  predicted_failure_days: number | null;
  top_features: { feature: string; contribution: number }[];
  recommendation: string;
  generated_at: string;
}

const STATUS_CONFIG: Record<VerificationStatus, {
  icon: typeof CheckCircle2; color: string; bg: string; label: string; desc: string;
}> = {
  consistent: {
    icon: CheckCircle2, color: 'text-emerald-600', bg: 'bg-emerald-50 border-emerald-200',
    label: 'Work Verified', desc: 'GPS + sensor data is consistent with claimed work',
  },
  inconsistent: {
    icon: XCircle, color: 'text-red-600', bg: 'bg-red-50 border-red-200',
    label: 'Inconsistency Detected', desc: 'Sensor patterns do not match claimed work area',
  },
  insufficient: {
    icon: AlertCircle, color: 'text-amber-600', bg: 'bg-amber-50 border-amber-200',
    label: 'Insufficient Data', desc: 'Not enough sensor readings to verify',
  },
};

function ConfidenceBar({ value, color }: { value: number; color: string }) {
  return (
    <div className="w-full bg-gray-100 rounded-full h-2.5">
      <div
        className={`h-2.5 rounded-full transition-all duration-700 ${color}`}
        style={{ width: `${Math.min(value * 100, 100)}%` }}
      />
    </div>
  );
}

function FeatureImportanceRow({ name, value }: { name: string; value: number }) {
  const pct = Math.round(value * 100);
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="w-36 text-gray-600 capitalize truncate">{name.replace(/_/g, ' ')}</span>
      <div className="flex-1 bg-gray-100 rounded-full h-2">
        <div className="h-2 rounded-full bg-blue-500 transition-all duration-500" style={{ width: `${pct}%` }} />
      </div>
      <span className="w-10 text-right text-gray-700 font-medium">{pct}%</span>
    </div>
  );
}

function ReportCard({ report, onExpand }: { report: VerificationReport; onExpand: (r: VerificationReport) => void }) {
  const cfg = STATUS_CONFIG[report.status] || STATUS_CONFIG.insufficient;
  const Icon = cfg.icon;
  return (
    <div className={`border rounded-xl p-4 ${cfg.bg} cursor-pointer hover:shadow-md transition-shadow`}
      onClick={() => onExpand(report)}>
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2">
          <Icon className={`w-5 h-5 ${cfg.color}`} />
          <div>
            <div className={`font-semibold text-sm ${cfg.color}`}>{cfg.label}</div>
            <div className="text-xs text-gray-500 mt-0.5">Booking #{report.booking_id.slice(-8)}</div>
          </div>
        </div>
        <div className="text-right">
          <div className="text-sm font-bold text-gray-800">{Math.round(report.confidence * 100)}%</div>
          <div className="text-xs text-gray-500">confidence</div>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 mb-3">
        <div className="text-center bg-white/60 rounded-lg p-2">
          <div className="text-sm font-bold text-gray-800">{report.verified_acres.toFixed(1)}</div>
          <div className="text-xs text-gray-500">acres verified</div>
        </div>
        <div className="text-center bg-white/60 rounded-lg p-2">
          <div className="text-sm font-bold text-gray-800">{report.gps_coverage_pct.toFixed(0)}%</div>
          <div className="text-xs text-gray-500">GPS coverage</div>
        </div>
        <div className="text-center bg-white/60 rounded-lg p-2">
          <div className="text-sm font-bold text-gray-800">{report.active_work_pct.toFixed(0)}%</div>
          <div className="text-xs text-gray-500">active work</div>
        </div>
      </div>
      <ConfidenceBar value={report.confidence} color={
        report.status === 'consistent' ? 'bg-emerald-500' :
        report.status === 'inconsistent' ? 'bg-red-500' : 'bg-amber-400'
      } />
      <div className="mt-2 text-xs text-gray-500">
        Model: {report.model_used} · {new Date(report.generated_at).toLocaleString()}
      </div>
    </div>
  );
}

function ReportDetail({ report, onClose }: { report: VerificationReport; onClose: () => void }) {
  const cfg = STATUS_CONFIG[report.status] || STATUS_CONFIG.insufficient;
  const Icon = cfg.icon;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
      onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto"
        onClick={e => e.stopPropagation()}>
        <div className={`p-5 rounded-t-2xl ${cfg.bg} border-b`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Icon className={`w-7 h-7 ${cfg.color}`} />
              <div>
                <div className={`text-lg font-bold ${cfg.color}`}>{cfg.label}</div>
                <div className="text-sm text-gray-600">{cfg.desc}</div>
              </div>
            </div>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-700 text-2xl">×</button>
          </div>
        </div>

        <div className="p-5 space-y-5">
          {/* Stats grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { label: 'Confidence', value: `${Math.round(report.confidence * 100)}%`, icon: Shield },
              { label: 'Verified Acres', value: report.verified_acres.toFixed(1), icon: MapPin },
              { label: 'Claimed Acres', value: report.claimed_acres.toFixed(1), icon: FileText },
              { label: 'GPS Coverage', value: `${report.gps_coverage_pct.toFixed(0)}%`, icon: Activity },
              { label: 'Field Overlap', value: `${report.field_overlap_pct.toFixed(0)}%`, icon: MapPin },
              { label: 'Active Work', value: `${report.active_work_pct.toFixed(0)}%`, icon: Zap },
              { label: 'Anomaly Score', value: report.anomaly_score.toFixed(3), icon: TrendingUp },
              { label: 'Model', value: report.model_used, icon: Brain },
            ].map(({ label, value, icon: Ico }) => (
              <div key={label} className="bg-gray-50 rounded-xl p-3 text-center">
                <Ico className="w-4 h-4 text-gray-400 mx-auto mb-1" />
                <div className="font-bold text-gray-800 text-sm truncate">{value}</div>
                <div className="text-xs text-gray-500">{label}</div>
              </div>
            ))}
          </div>

          {/* Feature importances */}
          {report.feature_importances && Object.keys(report.feature_importances).length > 0 && (
            <div>
              <div className="font-semibold text-gray-700 mb-3 flex items-center gap-2">
                <Brain className="w-4 h-4" /> Feature Importances (XGBoost)
              </div>
              <div className="space-y-2">
                {Object.entries(report.feature_importances)
                  .sort((a, b) => b[1] - a[1])
                  .map(([name, val]) => (
                    <FeatureImportanceRow key={name} name={name} value={val} />
                  ))}
              </div>
            </div>
          )}

          {/* Activity segments */}
          {report.segment_summary?.length > 0 && (
            <div>
              <div className="font-semibold text-gray-700 mb-3 flex items-center gap-2">
                <Activity className="w-4 h-4" /> Activity Segments
              </div>
              <div className="flex flex-wrap gap-2">
                {report.segment_summary.map(s => (
                  <div key={s.label} className="bg-blue-50 border border-blue-100 rounded-lg px-3 py-2 text-sm">
                    <div className="font-medium text-blue-700 capitalize">{s.label.replace(/_/g, ' ')}</div>
                    <div className="text-xs text-blue-500">{s.count} pts · {s.pct.toFixed(0)}%</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Recommendation */}
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
            <div className="flex items-start gap-2">
              <Info className="w-4 h-4 text-blue-500 mt-0.5 flex-shrink-0" />
              <div className="text-sm text-blue-800">{report.recommendation}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function WorkVerificationPage() {
  const [reports, setReports] = useState<VerificationReport[]>([]);
  const [bookings, setBookings] = useState<{ id: string; status: string; farmer_name?: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState<string | null>(null);
  const [selected, setSelected] = useState<VerificationReport | null>(null);
  const [modelStatus, setModelStatus] = useState<Record<string, any>>({});
  const [error, setError] = useState<string | null>(null);

  const fetchBookings = useCallback(async () => {
    try {
      const r = await fetch(`${API}/api/v1/bookings?status=completed&limit=20`);
      if (r.ok) {
        const data = await r.json();
        setBookings(Array.isArray(data) ? data : data.bookings || []);
      }
    } catch { /* use empty list */ }
  }, []);

  const fetchModelStatus = useCallback(async () => {
    try {
      const r = await fetch(`${API}/api/v1/work-verification/model/status`);
      if (r.ok) setModelStatus(await r.json());
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    setLoading(true);
    Promise.all([fetchBookings(), fetchModelStatus()]).finally(() => setLoading(false));
  }, [fetchBookings, fetchModelStatus]);

  const verifyBooking = async (bookingId: string) => {
    setVerifying(bookingId);
    setError(null);
    try {
      const r = await fetch(`${API}/api/v1/work-verification/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ booking_id: bookingId }),
      });
      if (!r.ok) {
        const err = await r.json();
        throw new Error(err.detail || err.error || 'Verification failed');
      }
      const report: VerificationReport = await r.json();
      setReports(prev => {
        const next = prev.filter(x => x.booking_id !== bookingId);
        return [report, ...next];
      });
      setSelected(report);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setVerifying(null);
    }
  };

  const trainModels = async () => {
    setError(null);
    try {
      const r = await fetch(`${API}/api/v1/work-verification/train`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (!r.ok) throw new Error('Training failed');
      const result = await r.json();
      alert(`✅ Models trained!\nGPS F1: ${result.gps_f1?.toFixed(3) ?? 'N/A'}\nFusion F1: ${result.fusion_f1?.toFixed(3) ?? 'N/A'}`);
      fetchModelStatus();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const statusCounts = {
    consistent: reports.filter(r => r.status === 'consistent').length,
    inconsistent: reports.filter(r => r.status === 'inconsistent').length,
    insufficient: reports.filter(r => r.status === 'insufficient').length,
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      {/* Header */}
      <div className="bg-white border-b shadow-sm sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/farmer" className="p-2 rounded-lg hover:bg-gray-100 transition-colors">
              <ChevronLeft className="w-5 h-5 text-gray-600" />
            </Link>
            <div>
              <h1 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                <Shield className="w-5 h-5 text-blue-600" />
                AI Work Verification
              </h1>
              <p className="text-xs text-gray-500">GPS + IMU + Engine multimodal fusion · XGBoost</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={trainModels}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-purple-50 text-purple-700 border border-purple-200 rounded-lg hover:bg-purple-100 transition-colors">
              <Brain className="w-3.5 h-3.5" />
              Train Models
            </button>
            <button onClick={() => { fetchBookings(); fetchModelStatus(); }}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-gray-50 text-gray-700 border rounded-lg hover:bg-gray-100 transition-colors">
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {/* Model status banner */}
        {modelStatus.trained && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
            <div className="flex-1">
              <div className="font-medium text-emerald-800 text-sm">Multimodal Fusion Model Active</div>
              <div className="text-xs text-emerald-600 mt-0.5">
                GPS baseline · Vibration baseline · XGBoost fusion
                {modelStatus.last_trained && ` · Last trained ${new Date(modelStatus.last_trained).toLocaleString()}`}
              </div>
            </div>
            {modelStatus.fusion_f1 != null && (
              <div className="text-right">
                <div className="font-bold text-emerald-700">{(modelStatus.fusion_f1 * 100).toFixed(1)}%</div>
                <div className="text-xs text-emerald-600">F1 score</div>
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-2 text-red-700 text-sm">
            <XCircle className="w-4 h-4 flex-shrink-0" />
            {error}
          </div>
        )}

        {/* KPI strip */}
        <div className="grid grid-cols-3 gap-4">
          {[
            { label: 'Verified', count: statusCounts.consistent, color: 'text-emerald-600', bg: 'bg-emerald-50 border-emerald-200', icon: CheckCircle2 },
            { label: 'Inconsistent', count: statusCounts.inconsistent, color: 'text-red-600', bg: 'bg-red-50 border-red-200', icon: XCircle },
            { label: 'Insufficient', count: statusCounts.insufficient, color: 'text-amber-600', bg: 'bg-amber-50 border-amber-200', icon: AlertCircle },
          ].map(({ label, count, color, bg, icon: Ico }) => (
            <div key={label} className={`border rounded-xl p-4 ${bg}`}>
              <Ico className={`w-6 h-6 ${color} mb-2`} />
              <div className={`text-3xl font-bold ${color}`}>{count}</div>
              <div className="text-sm text-gray-600 mt-0.5">{label}</div>
            </div>
          ))}
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          {/* Bookings to verify */}
          <div className="bg-white rounded-xl border shadow-sm">
            <div className="p-4 border-b flex items-center justify-between">
              <div className="font-semibold text-gray-800 flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-500" />
                Completed Bookings
              </div>
              <span className="text-xs bg-blue-50 text-blue-700 px-2 py-1 rounded-full">
                {bookings.length} bookings
              </span>
            </div>
            <div className="divide-y max-h-[480px] overflow-y-auto">
              {loading ? (
                <div className="p-8 flex justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
                </div>
              ) : bookings.length === 0 ? (
                <div className="p-8 text-center text-gray-400 text-sm">
                  No completed bookings found.<br />Complete some bookings to verify work.
                </div>
              ) : bookings.map(b => {
                const alreadyVerified = reports.find(r => r.booking_id === b.id);
                const isVerifying = verifying === b.id;
                return (
                  <div key={b.id} className="p-3 flex items-center justify-between hover:bg-gray-50">
                    <div>
                      <div className="text-sm font-medium text-gray-800">#{b.id.slice(-8)}</div>
                      <div className="text-xs text-gray-500 capitalize">{b.status} · {b.farmer_name || 'Farmer'}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      {alreadyVerified && (
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                          alreadyVerified.status === 'consistent' ? 'bg-emerald-100 text-emerald-700' :
                          alreadyVerified.status === 'inconsistent' ? 'bg-red-100 text-red-700' :
                          'bg-amber-100 text-amber-700'
                        }`}>
                          {alreadyVerified.status}
                        </span>
                      )}
                      <button
                        onClick={() => verifyBooking(b.id)}
                        disabled={isVerifying}
                        className="flex items-center gap-1 px-3 py-1.5 text-xs bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
                        {isVerifying ? <Loader2 className="w-3 h-3 animate-spin" /> : <Shield className="w-3 h-3" />}
                        {isVerifying ? 'Verifying…' : alreadyVerified ? 'Re-verify' : 'Verify'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Verification results */}
          <div className="space-y-4">
            {reports.length === 0 ? (
              <div className="bg-white rounded-xl border shadow-sm p-10 text-center">
                <Shield className="w-12 h-12 text-gray-200 mx-auto mb-3" />
                <div className="text-gray-500 text-sm">Select a booking and click Verify</div>
                <div className="text-xs text-gray-400 mt-1">
                  The AI engine fuses GPS tracks, IMU vibrations, and engine data to produce a confidence score
                </div>
              </div>
            ) : reports.map(r => (
              <ReportCard key={r.booking_id} report={r} onExpand={setSelected} />
            ))}
          </div>
        </div>
      </div>

      {/* Detail modal */}
      {selected && <ReportDetail report={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
