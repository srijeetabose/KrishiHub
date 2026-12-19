'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  ChevronLeft, Loader2, RefreshCw, CheckCircle2, XCircle, AlertCircle,
  Clock, FileText, BarChart3, Users, Leaf, IndianRupee, TrendingUp,
  Eye, ChevronDown, ChevronUp, Settings, Shield, Info, Award, Gift
} from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

interface AdminStats {
  total_farmers: number;
  total_earned: number;
  total_redeemed: number;
  pending_claims: number;
  approved_claims: number;
  rejected_claims: number;
  total_submitted: number;
}

interface QueueItem {
  claim_id: string;
  claim_status: string;
  activity_code: string;
  claimed_acres: number;
  verified_acres: number | null;
  activity_date: string;
  submitted_at: string;
  farmer_name: string;
  farmer_phone: string;
  district: string;
  state: string;
  field_name: string | null;
  field_registered_acres: number | null;
  booking_id: string | null;
  machine_name: string | null;
  evidence_count: number;
  flag_count: number;
}

interface Activity {
  activity_code: string;
  activity_name: string;
  base_rate_per_acre: number;
  is_active: boolean;
}

function StatCard({ label, value, icon: Icon, color }: { label: string; value: string | number; icon: typeof BarChart3; color: string }) {
  return (
    <div className="bg-white rounded-xl border p-4 shadow-sm">
      <Icon className={`w-5 h-5 ${color} mb-2`} />
      <div className={`text-2xl font-black ${color}`}>{value}</div>
      <div className="text-xs text-gray-500 mt-0.5">{label}</div>
    </div>
  );
}

function ReviewModal({ item, onClose, onDecision }: {
  item: QueueItem;
  onClose: () => void;
  onDecision: (claimId: string, decision: string, verifiedAcres: number, notes: string, reason: string) => void;
}) {
  const [decision, setDecision] = useState('');
  const [verifiedAcres, setVerifiedAcres] = useState(String(item.claimed_acres));
  const [notes, setNotes] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    if (!decision) return;
    setSubmitting(true);
    await onDecision(item.claim_id, decision, parseFloat(verifiedAcres), notes, reason);
    setSubmitting(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto"
        onClick={e => e.stopPropagation()}>
        <div className="p-5 border-b">
          <div className="flex items-center justify-between">
            <div className="font-bold text-gray-800">Review Activity Claim</div>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-700 text-2xl">×</button>
          </div>
        </div>
        <div className="p-5 space-y-4">
          {/* Claim info */}
          <div className="grid grid-cols-2 gap-3 text-sm">
            {[
              { label: 'Farmer', value: item.farmer_name },
              { label: 'Phone', value: item.farmer_phone },
              { label: 'Activity', value: item.activity_code.replace(/_/g, ' ') },
              { label: 'District', value: `${item.district}, ${item.state}` },
              { label: 'Field', value: item.field_name || '—' },
              { label: 'Reg. Acres', value: item.field_registered_acres || '—' },
              { label: 'Claimed Acres', value: item.claimed_acres },
              { label: 'Evidence', value: `${item.evidence_count} items` },
              { label: 'Activity Date', value: new Date(item.activity_date).toLocaleDateString() },
              { label: 'Machine', value: item.machine_name || '—' },
            ].map(({ label, value }) => (
              <div key={label} className="bg-gray-50 rounded-lg p-2">
                <div className="text-xs text-gray-500">{label}</div>
                <div className="font-medium text-gray-800 text-sm truncate">{value}</div>
              </div>
            ))}
          </div>

          {/* Flag warning */}
          {item.flag_count > 0 && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-3 flex items-center gap-2 text-sm text-red-700">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              {item.flag_count} anomaly flag{item.flag_count > 1 ? 's' : ''} detected — review carefully before approving.
            </div>
          )}

          {/* Decision */}
          <div>
            <div className="text-sm font-semibold text-gray-700 mb-2">Decision</div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { val: 'approved', label: 'Approve', color: 'border-emerald-500 bg-emerald-50 text-emerald-700' },
                { val: 'rejected', label: 'Reject', color: 'border-red-500 bg-red-50 text-red-700' },
                { val: 'more_evidence_required', label: 'Need Evidence', color: 'border-amber-500 bg-amber-50 text-amber-700' },
              ].map(({ val, label, color }) => (
                <button key={val} onClick={() => setDecision(val)}
                  className={`py-2 text-xs font-semibold rounded-xl border-2 transition-all ${decision === val ? color : 'border-gray-200 bg-white text-gray-500'}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Verified acres (only for approve) */}
          {decision === 'approved' && (
            <div>
              <label className="text-sm font-semibold text-gray-700 block mb-1">
                Verified Acres (max: {item.field_registered_acres || item.claimed_acres})
              </label>
              <input type="number" value={verifiedAcres} onChange={e => setVerifiedAcres(e.target.value)}
                min="0" max={item.field_registered_acres || item.claimed_acres} step="0.1"
                className="w-full border rounded-xl px-3 py-2 text-sm outline-none focus:border-emerald-400" />
            </div>
          )}

          {/* Notes */}
          <div>
            <label className="text-sm font-semibold text-gray-700 block mb-1">Review Notes</label>
            <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2}
              className="w-full border rounded-xl px-3 py-2 text-sm outline-none focus:border-emerald-400 resize-none"
              placeholder="Optional notes visible to farmer" />
          </div>

          {/* Rejection reason */}
          {decision === 'rejected' && (
            <div>
              <label className="text-sm font-semibold text-gray-700 block mb-1">Rejection Reason</label>
              <input type="text" value={reason} onChange={e => setReason(e.target.value)}
                className="w-full border rounded-xl px-3 py-2 text-sm outline-none focus:border-red-400"
                placeholder="Reason shown to farmer" />
            </div>
          )}

          <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-xs text-blue-700 flex items-start gap-2">
            <Info className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
            Approving triggers an automatic wallet credit. All decisions are logged and irreversible (reversal requires a separate step).
          </div>

          <button onClick={submit} disabled={!decision || submitting}
            className="w-full py-3 bg-emerald-600 text-white rounded-xl font-semibold text-sm hover:bg-emerald-700 disabled:opacity-50 transition-colors">
            {submitting ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : `Submit: ${decision || 'Select decision first'}`}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AdminGreenCreditsPage() {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'queue' | 'catalogue'>('dashboard');
  const [reviewing, setReviewing] = useState<QueueItem | null>(null);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [statsRes, queueRes, actRes] = await Promise.allSettled([
      fetch(`${API}/api/v1/gc/wallet/admin/stats`).then(r => r.json()),
      fetch(`${API}/api/v1/gc/claims/queue`).then(r => r.json()),
      fetch(`${API}/api/v1/gc/wallet/catalogue/activities`).then(r => r.json()),
    ]);
    if (statsRes.status === 'fulfilled') setStats(statsRes.value);
    if (queueRes.status === 'fulfilled') setQueue(Array.isArray(queueRes.value) ? queueRes.value : []);
    if (actRes.status === 'fulfilled') setActivities(Array.isArray(actRes.value) ? actRes.value : []);
    setLoading(false);
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  const handleDecision = async (claimId: string, decision: string, verifiedAcres: number, notes: string, reason: string) => {
    // Get admin reviewer id from localStorage
    let reviewerId = 'admin';
    try { const u = JSON.parse(localStorage.getItem('krishihub_user') || '{}'); reviewerId = u.id || 'admin'; } catch {}
    try {
      const r = await fetch(`${API}/api/v1/gc/claims/${claimId}/review`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reviewer_id: reviewerId, decision, verified_acres: verifiedAcres, review_notes: notes, rejection_reason: reason }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setMsg({ type: 'ok', text: `Claim ${decision}. ${decision === 'approved' ? `${verifiedAcres} acres verified.` : ''}` });
      await loadAll();
    } catch (e: any) {
      setMsg({ type: 'err', text: e.message });
    }
  };

  const toggleActivity = async (code: string, isActive: boolean) => {
    try {
      await fetch(`${API}/api/v1/gc/wallet/admin/catalogue/${code}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: !isActive }),
      });
      await loadAll();
    } catch {}
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-emerald-50">
      {/* Header */}
      <div className="bg-white border-b shadow-sm sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/dashboard" className="p-2 rounded-lg hover:bg-gray-100">
              <ChevronLeft className="w-5 h-5 text-gray-600" />
            </Link>
            <div>
              <h1 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                <Leaf className="w-5 h-5 text-emerald-600" />
                Green Credits Admin
              </h1>
              <p className="text-xs text-gray-500">Verification queue · Wallet · Programme management</p>
            </div>
          </div>
          <button onClick={loadAll} disabled={loading}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-gray-50 border rounded-lg hover:bg-gray-100">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
        {/* Tabs */}
        <div className="max-w-7xl mx-auto px-4 flex gap-1 pb-0">
          {([
            { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
            { id: 'queue',     label: `Queue (${queue.length})`, icon: Clock },
            { id: 'catalogue', label: 'Activity Catalogue', icon: Settings },
          ] as const).map(({ id, label, icon: Icon }) => (
            <button key={id} onClick={() => setActiveTab(id)}
              className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${activeTab === id ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {/* Msg */}
        {msg && (
          <div className={`rounded-xl p-4 text-sm flex items-center gap-2 ${msg.type === 'ok' ? 'bg-emerald-50 border border-emerald-200 text-emerald-700' : 'bg-red-50 border border-red-200 text-red-700'}`}>
            {msg.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
            {msg.text}
            <button onClick={() => setMsg(null)} className="ml-auto text-lg">×</button>
          </div>
        )}

        {/* DASHBOARD */}
        {activeTab === 'dashboard' && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <StatCard label="Participating Farmers" value={stats?.total_farmers ?? '—'} icon={Users} color="text-blue-600" />
              <StatCard label="Total Points Issued" value={stats?.total_earned ?? '—'} icon={Award} color="text-emerald-600" />
              <StatCard label="Points Redeemed" value={stats?.total_redeemed ?? '—'} icon={Gift} color="text-purple-600" />
              <StatCard label="Pending Review" value={stats?.pending_claims ?? '—'} icon={Clock} color="text-amber-600" />
              <StatCard label="Claims Approved" value={stats?.approved_claims ?? '—'} icon={CheckCircle2} color="text-emerald-600" />
              <StatCard label="Claims Rejected" value={stats?.rejected_claims ?? '—'} icon={XCircle} color="text-red-600" />
              <StatCard label="Total Submitted" value={stats?.total_submitted ?? '—'} icon={FileText} color="text-gray-600" />
            </div>

            {/* Important disclaimer */}
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex items-start gap-3">
              <Shield className="w-6 h-6 text-amber-500 flex-shrink-0 mt-0.5" />
              <div className="text-sm text-amber-800">
                <div className="font-bold mb-1">Programme Disclaimer</div>
                KrishiHub Reward Points are an internal farmer incentive programme.
                They are <strong>not</strong> government-issued Green Credits or carbon credits
                under any official Indian environmental programme.
                Do not represent them as such to farmers, regulators, or the press.
              </div>
            </div>
          </div>
        )}

        {/* VERIFICATION QUEUE */}
        {activeTab === 'queue' && (
          <div>
            {loading ? (
              <div className="flex justify-center py-16"><Loader2 className="w-7 h-7 animate-spin text-emerald-500" /></div>
            ) : queue.length === 0 ? (
              <div className="text-center py-16 text-gray-400">
                <CheckCircle2 className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <div className="font-medium">Queue is empty — all caught up!</div>
              </div>
            ) : (
              <div className="bg-white rounded-xl border shadow-sm overflow-hidden">
                <div className="p-4 border-b flex items-center justify-between">
                  <div className="font-semibold text-gray-700 text-sm">
                    {queue.length} claim{queue.length !== 1 ? 's' : ''} awaiting review
                  </div>
                </div>
                <div className="divide-y">
                  {queue.map(item => (
                    <div key={item.claim_id} className="p-4 hover:bg-gray-50 transition-colors">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="font-semibold text-sm text-gray-800">{item.farmer_name}</span>
                            {item.flag_count > 0 && (
                              <span className="bg-red-100 text-red-700 text-xs px-1.5 py-0.5 rounded-full font-medium">
                                {item.flag_count} flag{item.flag_count > 1 ? 's' : ''}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-gray-500">
                            {item.activity_code.replace(/_/g, ' ')} · {item.claimed_acres} acres
                            · {item.district}, {item.state}
                            · {item.evidence_count} evidence item{item.evidence_count !== 1 ? 's' : ''}
                          </div>
                          <div className="text-xs text-gray-400 mt-0.5">
                            Submitted {new Date(item.submitted_at).toLocaleString()}
                          </div>
                        </div>
                        <button onClick={() => setReviewing(item)}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-medium hover:bg-emerald-700 transition-colors flex-shrink-0">
                          <Eye className="w-3.5 h-3.5" /> Review
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ACTIVITY CATALOGUE */}
        {activeTab === 'catalogue' && (
          <div className="bg-white rounded-xl border shadow-sm overflow-hidden">
            <div className="p-4 border-b">
              <div className="font-semibold text-gray-700 text-sm">Activity Catalogue</div>
              <div className="text-xs text-gray-400 mt-0.5">Configure eligible activities and reward rates</div>
            </div>
            <div className="divide-y">
              {activities.map(a => (
                <div key={a.activity_code} className="flex items-center justify-between p-4">
                  <div>
                    <div className="font-medium text-sm text-gray-800">{a.activity_name}</div>
                    <div className="text-xs text-gray-500">{a.activity_code} · {a.base_rate_per_acre} pts/acre</div>
                  </div>
                  <button onClick={() => toggleActivity(a.activity_code, a.is_active)}
                    className={`text-xs px-3 py-1.5 rounded-lg font-medium transition-colors ${
                      a.is_active ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                    }`}>
                    {a.is_active ? '✓ Active' : '✗ Inactive'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Review modal */}
      {reviewing && (
        <ReviewModal item={reviewing} onClose={() => setReviewing(null)} onDecision={handleDecision} />
      )}
    </div>
  );
}
