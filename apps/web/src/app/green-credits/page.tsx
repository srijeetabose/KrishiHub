'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Leaf, Award, TrendingUp, Gift, ArrowLeft, ChevronRight,
  Clock, CheckCircle2, XCircle, AlertCircle, Info, Plus,
  Loader2, RefreshCw, IndianRupee, Mic, FileText, BarChart3,
  Zap, Shield
} from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

type Tier = 'bronze' | 'silver' | 'gold' | 'platinum';
type ClaimStatus = 'draft' | 'submitted' | 'under_review' | 'more_evidence_required' | 'approved' | 'rejected' | 'reversed';

interface WalletBalance {
  farmer_id: string;
  available_points: number;
  reserved_points: number;
  total_earned: number;
  total_redeemed: number;
  co2_prevented: number;
  straw_managed: number;
  tier: Tier;
}

interface WalletTx {
  id: string;
  transaction_type: 'EARN' | 'REDEEM' | 'RESERVE' | 'RELEASE' | 'REVERSAL' | 'EXPIRE' | 'ADJUSTMENT';
  amount: number;
  balance_after: number;
  description: string;
  created_at: string;
}

interface ActivityClaim {
  id: string;
  activity_code: string;
  claim_status: ClaimStatus;
  claimed_acres: number;
  verified_acres: number | null;
  activity_date: string;
  crop_season: string;
  points_awarded: number;
  co2_prevented: number | null;
  review_notes: string | null;
  rejection_reason: string | null;
  activity?: { activity_name: string };
  field?: { name: string; village: string };
}

interface Reward {
  id: string;
  reward_name: string;
  category: string;
  points_required: number;
  discount_value: number;
  discount_type: 'flat' | 'percent';
  is_active: boolean;
}

const TIER_CFG: Record<Tier, { label: string; color: string; grad: string; icon: string; nextCo2: number; next: string }> = {
  bronze:   { label: 'Bronze',   color: 'text-amber-700',  grad: 'from-amber-500 to-orange-600',  icon: '🥉', nextCo2: 10,  next: 'Silver' },
  silver:   { label: 'Silver',   color: 'text-slate-600',  grad: 'from-slate-400 to-slate-600',   icon: '🥈', nextCo2: 50,  next: 'Gold' },
  gold:     { label: 'Gold',     color: 'text-yellow-700', grad: 'from-yellow-400 to-amber-500',  icon: '🥇', nextCo2: 200, next: 'Platinum' },
  platinum: { label: 'Platinum', color: 'text-cyan-700',   grad: 'from-cyan-400 to-blue-500',     icon: '💎', nextCo2: 999, next: '' },
};

const STATUS_CFG: Record<ClaimStatus, { label: string; color: string; bg: string; icon: typeof CheckCircle2 }> = {
  draft:                   { label: 'Draft',                 color: 'text-gray-500',   bg: 'bg-gray-100',   icon: FileText },
  submitted:               { label: 'Submitted',             color: 'text-blue-600',   bg: 'bg-blue-100',   icon: Clock },
  under_review:            { label: 'Under Review',          color: 'text-purple-600', bg: 'bg-purple-100', icon: AlertCircle },
  more_evidence_required:  { label: 'More Evidence Needed',  color: 'text-amber-600',  bg: 'bg-amber-100',  icon: AlertCircle },
  approved:                { label: 'Approved',              color: 'text-emerald-600',bg: 'bg-emerald-100',icon: CheckCircle2 },
  rejected:                { label: 'Rejected',              color: 'text-red-600',    bg: 'bg-red-100',    icon: XCircle },
  reversed:                { label: 'Reversed',              color: 'text-orange-600', bg: 'bg-orange-100', icon: XCircle },
};

const TX_CFG: Record<string, { label: string; color: string; sign: string }> = {
  EARN:       { label: 'Earned',    color: 'text-emerald-600', sign: '+' },
  REDEEM:     { label: 'Redeemed',  color: 'text-red-500',     sign: '-' },
  RESERVE:    { label: 'Reserved',  color: 'text-amber-600',   sign: '-' },
  RELEASE:    { label: 'Released',  color: 'text-blue-600',    sign: '+' },
  REVERSAL:   { label: 'Reversed',  color: 'text-orange-600',  sign: '-' },
  EXPIRE:     { label: 'Expired',   color: 'text-gray-500',    sign: '-' },
  ADJUSTMENT: { label: 'Adjusted',  color: 'text-purple-600',  sign: '±' },
};

function ProgressBar({ value, max, color = 'bg-emerald-500' }: { value: number; max: number; color?: string }) {
  const pct = max > 0 ? Math.min((value / max) * 100, 100) : 0;
  return (
    <div className="w-full bg-white/20 rounded-full h-1.5">
      <div className={`h-1.5 rounded-full transition-all duration-700 ${color}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

function ClaimCard({ claim }: { claim: ActivityClaim }) {
  const cfg = STATUS_CFG[claim.claim_status] || STATUS_CFG.draft;
  const Icon = cfg.icon;
  return (
    <div className="bg-white border rounded-xl p-4 hover:shadow-sm transition-shadow">
      <div className="flex items-start justify-between mb-2">
        <div>
          <div className="font-semibold text-sm text-gray-800">
            {claim.activity?.activity_name || claim.activity_code.replace(/_/g, ' ')}
          </div>
          <div className="text-xs text-gray-500 mt-0.5">
            {claim.field?.name || 'Field'} · {claim.crop_season}
          </div>
        </div>
        <span className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium ${cfg.bg} ${cfg.color}`}>
          <Icon className="w-3 h-3" />
          {cfg.label}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-2 text-xs mt-3">
        <div className="bg-gray-50 rounded-lg p-2 text-center">
          <div className="font-bold text-gray-800">{claim.claimed_acres}</div>
          <div className="text-gray-500">claimed ac</div>
        </div>
        <div className="bg-gray-50 rounded-lg p-2 text-center">
          <div className="font-bold text-gray-800">{claim.verified_acres ?? '—'}</div>
          <div className="text-gray-500">verified ac</div>
        </div>
        <div className={`rounded-lg p-2 text-center ${claim.points_awarded > 0 ? 'bg-emerald-50' : 'bg-gray-50'}`}>
          <div className={`font-bold ${claim.points_awarded > 0 ? 'text-emerald-700' : 'text-gray-800'}`}>
            {claim.points_awarded > 0 ? `+${claim.points_awarded}` : '—'}
          </div>
          <div className="text-gray-500">pts</div>
        </div>
      </div>
      {claim.rejection_reason && (
        <div className="mt-2 text-xs text-red-600 bg-red-50 rounded-lg p-2 flex items-start gap-1">
          <XCircle className="w-3 h-3 mt-0.5 flex-shrink-0" />
          {claim.rejection_reason}
        </div>
      )}
      {claim.review_notes && claim.claim_status !== 'rejected' && (
        <div className="mt-2 text-xs text-blue-600 bg-blue-50 rounded-lg p-2 flex items-start gap-1">
          <Info className="w-3 h-3 mt-0.5 flex-shrink-0" />
          {claim.review_notes}
        </div>
      )}
      <div className="mt-2 text-xs text-gray-400">{new Date(claim.activity_date).toLocaleDateString()}</div>
    </div>
  );
}

function RewardCard({ reward, onRedeem, loading }: { reward: Reward; onRedeem: (r: Reward) => void; loading: boolean }) {
  const catColor: Record<string, string> = {
    booking_discount: 'bg-blue-50 border-blue-200',
    input_voucher: 'bg-green-50 border-green-200',
    seed_voucher: 'bg-amber-50 border-amber-200',
    soil_testing: 'bg-purple-50 border-purple-200',
    maintenance_discount: 'bg-orange-50 border-orange-200',
    spare_parts: 'bg-gray-50 border-gray-200',
  };
  return (
    <div className={`border rounded-xl p-4 ${catColor[reward.category] || 'bg-white border-gray-200'}`}>
      <div className="font-semibold text-sm text-gray-800 mb-1">{reward.reward_name}</div>
      <div className="flex items-center justify-between mt-3">
        <div className="text-lg font-bold text-emerald-700">{reward.points_required} pts</div>
        <div className="text-xs text-gray-500">
          {reward.discount_type === 'flat' ? `₹${reward.discount_value} off` : `${reward.discount_value}% off`}
        </div>
      </div>
      <button
        onClick={() => onRedeem(reward)}
        disabled={loading}
        className="mt-3 w-full py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50 transition-colors">
        {loading ? <Loader2 className="w-3 h-3 animate-spin mx-auto" /> : 'Redeem'}
      </button>
    </div>
  );
}

export default function GreenCreditsPage() {
  const router = useRouter();
  const [farmerId, setFarmerId] = useState('');
  const [balance, setBalance] = useState<WalletBalance | null>(null);
  const [txHistory, setTxHistory] = useState<WalletTx[]>([]);
  const [claims, setClaims] = useState<ActivityClaim[]>([]);
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [loading, setLoading] = useState(true);
  const [redeemLoading, setRedeemLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'claims' | 'rewards' | 'history'>('overview');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    try {
      const stored = localStorage.getItem('krishihub_user');
      if (stored) {
        const u = JSON.parse(stored);
        setFarmerId(u.farmer_id || u.id || '');
      }
    } catch {}
  }, []);

  const loadAll = useCallback(async () => {
    if (!farmerId) return;
    setLoading(true);
    try {
      const [balRes, txRes, claimRes, rewardRes] = await Promise.allSettled([
        fetch(`${API}/api/v1/gc/wallet/balance/${farmerId}`).then(r => r.json()),
        fetch(`${API}/api/v1/gc/wallet/history/${farmerId}?limit=30`).then(r => r.json()),
        fetch(`${API}/api/v1/gc/claims/farmer/${farmerId}`).then(r => r.json()),
        fetch(`${API}/api/v1/gc/wallet/catalogue/rewards`).then(r => r.json()),
      ]);
      if (balRes.status === 'fulfilled') setBalance(balRes.value);
      if (txRes.status === 'fulfilled') setTxHistory(Array.isArray(txRes.value) ? txRes.value : []);
      if (claimRes.status === 'fulfilled') setClaims(Array.isArray(claimRes.value) ? claimRes.value : []);
      if (rewardRes.status === 'fulfilled') setRewards(Array.isArray(rewardRes.value) ? rewardRes.value : []);
    } catch {}
    setLoading(false);
  }, [farmerId]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const handleRedeem = async (reward: Reward) => {
    if (!farmerId) return;
    if (!balance || balance.available_points < reward.points_required) {
      setMsg({ type: 'err', text: `Insufficient points. Need ${reward.points_required}, have ${balance?.available_points ?? 0}.` });
      return;
    }
    setRedeemLoading(true);
    setMsg(null);
    try {
      const r = await fetch(`${API}/api/v1/gc/wallet/redeem`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ farmer_id: farmerId, reward_id: reward.id }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Redemption failed');
      setMsg({ type: 'ok', text: `✅ Redeemed! Code: ${d.redemption_code || '—'}` });
      await loadAll();
    } catch (e: any) {
      setMsg({ type: 'err', text: e.message });
    }
    setRedeemLoading(false);
  };

  const tier = (balance?.tier || 'bronze') as Tier;
  const cfg  = TIER_CFG[tier];

  const pendingClaims  = claims.filter(c => ['submitted','under_review','more_evidence_required'].includes(c.claim_status));
  const approvedClaims = claims.filter(c => c.claim_status === 'approved');
  const rejectedClaims = claims.filter(c => ['rejected','reversed'].includes(c.claim_status));

  if (!farmerId) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center p-8">
          <Leaf className="w-12 h-12 text-emerald-400 mx-auto mb-3" />
          <div className="font-semibold text-gray-700 mb-2">Log in to view your Green Credits</div>
          <button onClick={() => router.push('/login')}
            className="mt-3 px-6 py-2 bg-emerald-600 text-white rounded-xl text-sm font-medium hover:bg-emerald-700">
            Login
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-50 to-green-50">
      {/* Header */}
      <div className={`bg-gradient-to-r ${cfg.grad} text-white`}>
        <div className="max-w-2xl mx-auto px-4 pt-4 pb-6">
          <div className="flex items-center gap-3 mb-5">
            <button onClick={() => router.back()} className="p-2 rounded-xl bg-white/10 hover:bg-white/20">
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <div className="text-lg font-black">KrishiHub Green Credits</div>
              <div className="text-xs opacity-70">Earn by farming sustainably</div>
            </div>
            <button onClick={loadAll} className="ml-auto p-2 rounded-xl bg-white/10 hover:bg-white/20">
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>

          {loading ? (
            <div className="flex justify-center py-6"><Loader2 className="w-7 h-7 animate-spin opacity-70" /></div>
          ) : balance ? (
            <div>
              {/* Tier badge */}
              <div className="flex items-center gap-2 mb-3">
                <span className="text-2xl">{cfg.icon}</span>
                <span className="font-bold text-sm">{cfg.label} Member</span>
                <span className="text-xs opacity-60 ml-auto">Farmer Reward Points</span>
              </div>

              {/* Balance */}
              <div className="text-5xl font-black mb-1">{balance.available_points.toLocaleString()}</div>
              <div className="text-sm opacity-80 mb-4">available points</div>

              {/* Stats row */}
              <div className="grid grid-cols-4 gap-2 mb-4">
                {[
                  { label: 'Earned',   value: balance.total_earned },
                  { label: 'Redeemed', value: balance.total_redeemed },
                  { label: 'Reserved', value: balance.reserved_points },
                  { label: 'CO₂ saved', value: `${balance.co2_prevented}t` },
                ].map(({ label, value }) => (
                  <div key={label} className="bg-white/10 rounded-xl p-2.5 text-center">
                    <div className="font-bold text-sm">{value}</div>
                    <div className="text-[10px] opacity-70">{label}</div>
                  </div>
                ))}
              </div>

              {/* Tier progress */}
              {cfg.next && (
                <div>
                  <div className="flex justify-between text-xs opacity-70 mb-1">
                    <span>Progress to {cfg.next}</span>
                    <span>{balance.co2_prevented.toFixed(1)}t / {cfg.nextCo2}t CO₂</span>
                  </div>
                  <ProgressBar value={balance.co2_prevented} max={cfg.nextCo2} color="bg-white/80" />
                </div>
              )}
            </div>
          ) : (
            <div className="text-center py-4 opacity-70 text-sm">Could not load wallet</div>
          )}
        </div>
      </div>

      {/* Important disclaimer */}
      <div className="max-w-2xl mx-auto px-4 mt-3">
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start gap-2 text-xs text-amber-700">
          <Info className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
          <span>
            <strong>KrishiHub Reward Points</strong> are an internal farmer incentive programme.
            They are <strong>not</strong> government-issued Green Credits or carbon credits.
          </span>
        </div>
      </div>

      {/* Msg banner */}
      {msg && (
        <div className="max-w-2xl mx-auto px-4 mt-3">
          <div className={`rounded-xl p-3 text-sm flex items-center gap-2 ${msg.type === 'ok' ? 'bg-emerald-50 border border-emerald-200 text-emerald-700' : 'bg-red-50 border border-red-200 text-red-700'}`}>
            {msg.type === 'ok' ? <CheckCircle2 className="w-4 h-4 flex-shrink-0" /> : <XCircle className="w-4 h-4 flex-shrink-0" />}
            {msg.text}
            <button onClick={() => setMsg(null)} className="ml-auto text-lg">×</button>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="max-w-2xl mx-auto px-4 mt-4">
        <div className="flex gap-1 bg-white rounded-2xl p-1 shadow-sm border">
          {([
            { id: 'overview', label: 'Overview',  icon: BarChart3 },
            { id: 'claims',   label: `Claims (${claims.length})`, icon: FileText },
            { id: 'rewards',  label: 'Rewards',   icon: Gift },
            { id: 'history',  label: 'History',   icon: Clock },
          ] as const).map(({ id, label, icon: Icon }) => (
            <button key={id} onClick={() => setActiveTab(id as any)}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-xl transition-colors ${
                activeTab === id ? 'bg-emerald-600 text-white shadow-sm' : 'text-gray-500 hover:text-gray-700'
              }`}>
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-5 space-y-4 pb-24">

        {/* OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="space-y-4">
            {/* Summary cards */}
            <div className="grid grid-cols-3 gap-3">
              {[
                { label: 'Pending', count: pendingClaims.length, color: 'text-amber-600', bg: 'bg-amber-50 border-amber-200', icon: Clock },
                { label: 'Approved', count: approvedClaims.length, color: 'text-emerald-600', bg: 'bg-emerald-50 border-emerald-200', icon: CheckCircle2 },
                { label: 'Rejected', count: rejectedClaims.length, color: 'text-red-600', bg: 'bg-red-50 border-red-200', icon: XCircle },
              ].map(({ label, count, color, bg, icon: Ico }) => (
                <div key={label} className={`border rounded-xl p-3 ${bg}`}>
                  <Ico className={`w-4 h-4 ${color} mb-1`} />
                  <div className={`text-2xl font-bold ${color}`}>{count}</div>
                  <div className="text-xs text-gray-600">{label}</div>
                </div>
              ))}
            </div>

            {/* Environmental impact */}
            {balance && (balance.co2_prevented > 0 || balance.straw_managed > 0) && (
              <div className="bg-gradient-to-br from-green-700 to-emerald-800 rounded-2xl p-5 text-white">
                <div className="font-bold mb-3 flex items-center gap-2 text-sm">
                  <Leaf className="w-4 h-4" /> Your Environmental Impact
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-white/10 rounded-xl p-3 text-center">
                    <div className="text-2xl font-black">{balance.co2_prevented.toFixed(1)}t</div>
                    <div className="text-xs opacity-70">CO₂e prevented</div>
                  </div>
                  <div className="bg-white/10 rounded-xl p-3 text-center">
                    <div className="text-2xl font-black">{balance.straw_managed.toFixed(1)}t</div>
                    <div className="text-xs opacity-70">straw managed</div>
                  </div>
                </div>
                <div className="mt-2 text-xs opacity-50">
                  Based on IPCC emission factors. For reference only.
                </div>
              </div>
            )}

            {/* How to earn */}
            <div className="bg-white border rounded-2xl p-4">
              <div className="font-semibold text-gray-700 text-sm mb-3">How to earn points</div>
              <div className="space-y-2">
                {[
                  { icon: '🌾', label: 'Book a Happy Seeder / Super Seeder', pts: '120 pts/acre' },
                  { icon: '🚜', label: 'Complete a residue baling operation',  pts: '90 pts/acre' },
                  { icon: '📅', label: 'Book 7+ days in advance',              pts: '+15 pts' },
                  { icon: '🎉', label: 'First completed booking',               pts: '+25 pts' },
                ].map(({ icon, label, pts }) => (
                  <div key={label} className="flex items-center gap-3 text-sm">
                    <span className="text-lg">{icon}</span>
                    <span className="flex-1 text-gray-600">{label}</span>
                    <span className="text-emerald-600 font-semibold text-xs">{pts}</span>
                  </div>
                ))}
              </div>
              <Link href="/farmer/book"
                className="mt-4 flex items-center justify-center gap-2 w-full py-2.5 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 transition-colors">
                <Zap className="w-4 h-4" /> Book a CRM Machine
              </Link>
            </div>

            {/* Recent claims */}
            {claims.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="font-semibold text-gray-700 text-sm">Recent Activity Claims</div>
                  <button onClick={() => setActiveTab('claims')} className="text-xs text-emerald-600">View all</button>
                </div>
                <div className="space-y-3">
                  {claims.slice(0, 3).map(c => <ClaimCard key={c.id} claim={c} />)}
                </div>
              </div>
            )}
          </div>
        )}

        {/* CLAIMS */}
        {activeTab === 'claims' && (
          <div className="space-y-3">
            <div className="text-sm text-gray-500 bg-white border rounded-xl p-3 flex items-start gap-2">
              <Shield className="w-4 h-4 text-blue-500 mt-0.5 flex-shrink-0" />
              Points are awarded only after a completed booking is verified by an admin.
              Submitting a booking does NOT automatically award points.
            </div>
            {claims.length === 0 ? (
              <div className="text-center py-10 text-gray-400 text-sm">
                No activity claims yet. Complete a CRM machine booking to start earning.
              </div>
            ) : claims.map(c => <ClaimCard key={c.id} claim={c} />)}
          </div>
        )}

        {/* REWARDS */}
        {activeTab === 'rewards' && (
          <div>
            <div className="text-sm text-gray-500 mb-3">
              Available: <strong className="text-emerald-700">{balance?.available_points || 0} points</strong>
            </div>
            {rewards.length === 0 ? (
              <div className="text-center py-10 text-gray-400 text-sm">No rewards available</div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                {rewards.map(r => (
                  <RewardCard key={r.id} reward={r} onRedeem={handleRedeem} loading={redeemLoading} />
                ))}
              </div>
            )}
          </div>
        )}

        {/* HISTORY */}
        {activeTab === 'history' && (
          <div className="bg-white border rounded-2xl overflow-hidden">
            <div className="p-4 border-b font-semibold text-gray-700 text-sm">Transaction History</div>
            {txHistory.length === 0 ? (
              <div className="text-center py-8 text-gray-400 text-sm">No transactions yet</div>
            ) : (
              <div className="divide-y">
                {txHistory.map(tx => {
                  const cfg2 = TX_CFG[tx.transaction_type] || { label: tx.transaction_type, color: 'text-gray-600', sign: '' };
                  return (
                    <div key={tx.id} className="flex items-center gap-3 p-4">
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-gray-800 truncate">
                          {tx.description || cfg2.label}
                        </div>
                        <div className="text-xs text-gray-400 mt-0.5">
                          {new Date(tx.created_at).toLocaleString()} · Balance: {tx.balance_after}
                        </div>
                      </div>
                      <div className={`text-sm font-bold ${cfg2.color} flex-shrink-0`}>
                        {cfg2.sign}{Math.abs(tx.amount)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
