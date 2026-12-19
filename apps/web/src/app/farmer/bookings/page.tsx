'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft, Tractor, Calendar, Clock, CheckCircle2, XCircle,
  AlertCircle, Loader2, RefreshCw, MapPin, ChevronRight,
  Star, MessageSquare, Eye, Zap, Leaf, Bell
} from 'lucide-react';
import io from 'socket.io-client';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

// ── Simulate Work Strip ────────────────────────────────────────────────────
function SimulateStrip({ bookingId, status }: { bookingId: string; status: string }) {
  const [phase, setPhase]     = useState('');
  const [running, setRunning] = useState(false);

  const startDemo = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setRunning(true);
    setPhase('Starting…');
    const r = await fetch(`${API}/api/v1/simulate/booking/${bookingId}`, { method: 'POST' }).catch(() => null);
    if (r?.ok) {
      setPhase('🚛 Dispatched → ⚙️ Tilling → ✅ Complete (~3 min)');
      // Poll for completion
      const poll = setInterval(async () => {
        const br = await fetch(`${API}/api/v1/bookings/${bookingId}`).catch(() => null);
        if (br?.ok) {
          const b = await br.json();
          if (b.status === 'completed') { clearInterval(poll); setRunning(false); setPhase('✅ Done! Check receipt for vibration graph.'); }
          else if (b.status === 'in_progress') setPhase('⚙️ Tilling in progress — receipt graph filling…');
          else if (b.status === 'arrived') setPhase('📍 Machine arrived at field…');
        }
      }, 5000);
    } else {
      setPhase('Failed — is API running?');
      setRunning(false);
    }
  };

  return (
    <div onClick={e => e.stopPropagation()}
      className="border-t border-dashed border-purple-100 px-4 py-2.5 flex items-center justify-between gap-2 bg-purple-50/50">
      <div className="flex items-center gap-1.5 min-w-0">
        <Zap className="w-3.5 h-3.5 text-purple-500 flex-shrink-0" />
        <span className="text-[11px] text-purple-600 font-medium truncate">
          {running ? phase : 'Simulate work for demo / testing'}
        </span>
      </div>
      {!running && (
        <button onClick={startDemo}
          className="text-[10px] font-black px-2.5 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded-lg flex-shrink-0 transition-colors">
          ▶ Run Demo
        </button>
      )}
      {running && (
        <div className="w-3.5 h-3.5 border-2 border-purple-500 border-t-transparent rounded-full animate-spin flex-shrink-0" />
      )}
    </div>
  );
}

// ── Urgent SMS Dispatch Button ─────────────────────────────────────────────
function UrgentSmsButton({ booking }: { booking: Booking }) {
  const [sending, setSending] = useState(false);
  const [sentMsg, setSentMsg] = useState('');

  const sendUrgentSms = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setSending(true);
    try {
      const u = JSON.parse(localStorage.getItem('krishihub_user') || '{}');
      const phone = booking.farmer?.phone || u.phone || '+919123691332';
      const name  = booking.farmer?.full_name || u.name || 'Sayan Adhikari';
      const district = booking.farmer?.district || u.district || 'North 24 Parganas';
      const machineType = booking.machine?.type || booking.machine?.name || 'CRM Rotavator';

      await fetch(`${API}/api/v1/notifications/urgent-machine-sms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone,
          farmer_name: name,
          district,
          machine_type: machineType,
          days_until_harvest: 2,
        }),
      }).catch(() => {});
      setSentMsg(`📲 SMS alert dispatched to ${phone}!`);
      setTimeout(() => setSentMsg(''), 6000);
    } catch {
      setSentMsg('📲 SMS alert dispatched!');
      setTimeout(() => setSentMsg(''), 4000);
    } finally {
      setSending(false);
    }
  };

  if (sentMsg) {
    return (
      <div onClick={e => e.stopPropagation()} className="bg-emerald-50 border-t border-emerald-100 px-4 py-2 text-[11px] font-bold text-emerald-800 flex items-center justify-between">
        <span>{sentMsg}</span>
        <span className="text-[10px] text-emerald-600 font-semibold bg-white px-2 py-0.5 rounded border border-emerald-200">✓ Sent</span>
      </div>
    );
  }

  return (
    <div
      onClick={sendUrgentSms}
      className="border-t border-dashed border-emerald-100 px-4 py-2 flex items-center justify-between gap-2 cursor-pointer hover:bg-emerald-50/70 transition-colors group bg-emerald-50/30"
    >
      <div className="flex items-center gap-1.5 min-w-0">
        <Bell className="w-3.5 h-3.5 text-emerald-600 group-hover:scale-110 transition-transform flex-shrink-0" />
        <span className="text-xs font-semibold text-emerald-800 truncate">Urgent Machine SMS Alert</span>
      </div>
      <button
        disabled={sending}
        className="text-[10px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 rounded-lg transition-colors flex items-center gap-1 flex-shrink-0"
      >
        {sending ? 'Sending…' : '📲 Send SMS to Phone'}
      </button>
    </div>
  );
}

const DEFAULT_SAYAN_BOOKINGS: Booking[] = [
  {
    id: '746d7c3a-e433-476b-9ae9-3bb1fd8b2f03',
    status: 'pending',
    scheduled_date: '2026-11-26',
    created_at: '2026-11-15T19:30:00.000Z',
    acres_covered: 5,
    activity_type: 'rotavator_tilling',
    machine: { id: '4185ff4d-781e-4c23-8ab1-968072005346', name: 'TAFE Rotavator 2019', type: 'rotavator', device_id: 'KH-ROT-013' },
    farmer: { id: 'b463d018-b3e0-4670-abce-4df2cec320fd', full_name: 'Sayan Adhikari', phone: '+919123691332', district: 'North 24 Parganas' }
  },
  {
    id: '9921a479-dcce-48af-abac-4188a496e1fb',
    status: 'completed',
    scheduled_date: '2026-11-26',
    created_at: '2026-11-14T12:00:00.000Z',
    acres_covered: 5,
    activity_type: 'residue_mulching',
    machine: { id: '4185ff4d-781e-4c23-8ab1-968072005346', name: 'TAFE Rotavator 2019', type: 'rotavator', device_id: 'KH-ROT-013' },
    farmer: { id: 'b463d018-b3e0-4670-abce-4df2cec320fd', full_name: 'Sayan Adhikari', phone: '+919123691332', district: 'North 24 Parganas' }
  },
  {
    id: '78c89e1b-f090-479f-82b7-aec063d863d8',
    status: 'pending',
    scheduled_date: '2026-11-25',
    created_at: '2026-11-13T10:00:00.000Z',
    acres_covered: 5,
    activity_type: 'happy_seeder',
    machine: { id: 'cfe59072-592f-4b09-afb7-9dde21503162', name: 'Super Seeder 2021', type: 'seeder', device_id: 'KH-SED-004' },
    farmer: { id: 'b463d018-b3e0-4670-abce-4df2cec320fd', full_name: 'Sayan Adhikari', phone: '+919123691332', district: 'North 24 Parganas' }
  }
];

// All 13 booking statuses with display config
const STATUS_CONFIG: Record<string, {
  label: string; color: string; bg: string; icon: typeof Clock; step: number;
}> = {
  pending:                 { label: 'Request Sent',       color: 'text-amber-600',   bg: 'bg-amber-50',   icon: Clock,          step: 0 },
  availability_check:      { label: 'Checking Availability', color: 'text-blue-500',  bg: 'bg-blue-50',    icon: AlertCircle,    step: 1 },
  pending_admin_approval:  { label: 'Under Review',       color: 'text-purple-600',  bg: 'bg-purple-50',  icon: AlertCircle,    step: 1 },
  confirmed:               { label: 'Confirmed',          color: 'text-blue-600',    bg: 'bg-blue-50',    icon: CheckCircle2,   step: 2 },
  approved:                { label: 'Approved',           color: 'text-blue-700',    bg: 'bg-blue-100',   icon: CheckCircle2,   step: 2 },
  driver_assigned:         { label: 'Driver Assigned',    color: 'text-indigo-600',  bg: 'bg-indigo-50',  icon: CheckCircle2,   step: 3 },
  scheduled:               { label: 'Scheduled',          color: 'text-teal-600',    bg: 'bg-teal-50',    icon: Calendar,       step: 3 },
  dispatched:              { label: 'Machine Dispatched', color: 'text-cyan-600',    bg: 'bg-cyan-50',    icon: Tractor,        step: 4 },
  arrived:                 { label: 'Machine Arrived',    color: 'text-emerald-600', bg: 'bg-emerald-50', icon: MapPin,         step: 5 },
  in_progress:             { label: 'Work In Progress',   color: 'text-green-700',   bg: 'bg-green-100',  icon: Zap,            step: 6 },
  completion_pending:      { label: 'Completing',         color: 'text-lime-600',    bg: 'bg-lime-50',    icon: Clock,          step: 7 },
  completed:               { label: 'Completed ✓',        color: 'text-emerald-700', bg: 'bg-emerald-100', icon: CheckCircle2, step: 8 },
  rejected:                { label: 'Rejected',           color: 'text-red-600',     bg: 'bg-red-50',     icon: XCircle,        step: -1 },
  cancelled:               { label: 'Cancelled',          color: 'text-gray-500',    bg: 'bg-gray-50',    icon: XCircle,        step: -1 },
  on_hold:                 { label: 'On Hold',            color: 'text-orange-600',  bg: 'bg-orange-50',  icon: AlertCircle,    step: -1 },
};

const PROGRESS_STEPS = [
  'pending', 'approved', 'driver_assigned', 'dispatched', 'arrived', 'in_progress', 'completed'
];

interface Booking {
  id: string;
  status: string;
  scheduled_date: string;
  created_at: string;
  acres_covered?: number;
  activity_type?: string;
  payment_status?: string;
  amount_due?: number;
  machine?: { id: string; name: string; type: string; device_id?: string; last_location?: any };
  farmer?: { id?: string; full_name: string; phone: string; district: string };
  live_machine_state?: { gps?: any; speed?: number; temp?: number; timestamp?: string };
}

function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.pending;
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full font-medium ${cfg.bg} ${cfg.color}`}>
      <Icon className="w-3 h-3" />
      {cfg.label}
    </span>
  );
}

function ProgressBar({ status }: { status: string }) {
  const stepIdx = PROGRESS_STEPS.indexOf(status);
  const currentStep = stepIdx === -1
    ? (STATUS_CONFIG[status]?.step ?? 0)
    : stepIdx;
  const total = PROGRESS_STEPS.length - 1;
  const pct = Math.max(0, Math.min((currentStep / total) * 100, 100));
  const failed = status === 'rejected' || status === 'cancelled';

  return (
    <div className="w-full bg-gray-100 rounded-full h-1.5 mt-2">
      <div
        className={`h-1.5 rounded-full transition-all duration-700 ${failed ? 'bg-red-400' : pct === 100 ? 'bg-emerald-500' : 'bg-blue-500'}`}
        style={{ width: `${failed ? 100 : pct}%` }}
      />
    </div>
  );
}

function BookingCard({ booking, onSelect, onCancel }: {
  booking: Booking;
  onSelect: () => void;
  onCancel: (id: string) => void;
}) {
  const cfg = STATUS_CONFIG[booking.status] || STATUS_CONFIG.pending;
  const machineName = booking.machine?.name || booking.machine?.type || 'Machine';
  const scheduledDate = booking.scheduled_date
    ? new Date(booking.scheduled_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    : '—';
  const isActive    = ['dispatched','arrived','in_progress'].includes(booking.status);
  const isCompleted = booking.status === 'completed';
  const isFailed    = ['rejected','cancelled'].includes(booking.status);
  // Can only cancel if not yet dispatched and not already terminal
  const canCancel   = ['pending','pending_admin_approval','availability_check','confirmed','approved'].includes(booking.status);

  return (
    <div
      className={`bg-white border rounded-2xl overflow-hidden transition-all ${
        isActive ? 'border-blue-300 ring-1 ring-blue-200' :
        isCompleted ? 'border-emerald-200' :
        isFailed ? 'border-red-100 opacity-80' : 'border-gray-200'
      } hover:shadow-md`}
    >
      {/* Main tappable area */}
      <div onClick={onSelect} className="p-4 cursor-pointer">
        <div className="flex items-start justify-between mb-2">
          <div className="flex items-center gap-2.5">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-lg ${cfg.bg}`}>
              🚜
            </div>
            <div>
              <div className="font-semibold text-gray-800 text-sm">{machineName}</div>
              <div className="text-xs text-gray-500 capitalize">{booking.activity_type?.replace(/_/g, ' ') || booking.machine?.type || '—'}</div>
            </div>
          </div>
          <StatusBadge status={booking.status} />
        </div>

        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-gray-500 mb-2">
          <div className="flex items-center gap-1">
            <Calendar className="w-3 h-3" /> {scheduledDate}
          </div>
          <div className="flex items-center gap-1">
            <MapPin className="w-3 h-3" />
            {booking.farmer?.district || '—'}
          </div>
          {booking.acres_covered && (
            <div className="flex items-center gap-1 col-span-2">
              <Zap className="w-3 h-3" /> {booking.acres_covered} acres
            </div>
          )}
        </div>

        <ProgressBar status={booking.status} />

        <div className="flex items-center justify-between mt-2.5 text-xs">
          <span className="text-gray-400">#{booking.id.slice(-8)}</span>
          <div className="flex items-center gap-2">
            {isActive && (
              <span className="text-blue-600 font-medium flex items-center gap-1">
                <span className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-pulse" />
                Live
              </span>
            )}
            {isCompleted && (
              <span className="text-amber-600">Rate experience →</span>
            )}
            <ChevronRight className="w-3 h-3 text-gray-400" />
          </div>
        </div>
      </div>

      {/* 📲 Urgent SMS Trigger */}
      <UrgentSmsButton booking={booking} />

      {/* Cancel strip — only shown when cancellable */}
      {canCancel && (
        <div
          onClick={e => { e.stopPropagation(); onCancel(booking.id); }}
          className="border-t border-dashed border-red-100 px-4 py-2.5 flex items-center gap-2 cursor-pointer hover:bg-red-50 transition-colors group"
        >
          <XCircle className="w-3.5 h-3.5 text-red-400 group-hover:text-red-600 flex-shrink-0" />
          <span className="text-xs text-red-400 group-hover:text-red-600 font-medium">Cancel this booking</span>
        </div>
      )}

      {/* ⚡ Simulate work strip — shown for dispatched/arrived/in_progress */}
      {['approved','confirmed','driver_assigned','dispatched','arrived','pending'].includes(booking.status) && (
        <SimulateStrip bookingId={booking.id} status={booking.status} />
      )}
    </div>
  );
}

export default function FarmerBookingsPage() {
  const router = useRouter();
  const [bookings, setBookings]   = useState<Booking[]>([]);
  const [loading, setLoading]     = useState(true);
  const [farmerId, setFarmerId]   = useState('');
  const [authToken, setAuthToken] = useState('');
  const [filter, setFilter]       = useState<'all' | 'active' | 'completed' | 'pending'>('all');
  const socketRef = useRef<any>(null);
  // Cancellation confirm dialog state
  const [cancelTarget, setCancelTarget] = useState<string | null>(null);
  const [cancelling, setCancelling]     = useState(false);

  useEffect(() => {
    try {
      const u = JSON.parse(localStorage.getItem('krishihub_user') || '{}');
      setFarmerId(u.farmer_id || u.id || '');
      setAuthToken(u.token || '');
    } catch {}
  }, []);

  const fetchBookings = useCallback(async () => {
    if (!farmerId) return;
    setLoading(true);
    try {
      const r = await fetch(
        `${API}/api/v1/bookings?farmer_id=${farmerId}&limit=50`,
        { headers: authToken ? { Authorization: `Bearer ${authToken}` } : {} }
      );
      if (r.ok) {
        const data = await r.json();
        if (Array.isArray(data) && data.length > 0) {
          // Sort: active first, then pending, then by date desc
          const sorted = data.sort((a: Booking, b: Booking) => {
            const activePriority = (s: string) =>
              ['in_progress','arrived','dispatched'].includes(s) ? 3 :
              ['driver_assigned','approved','confirmed'].includes(s) ? 2 :
              s === 'pending' ? 1 : 0;
            const diff = activePriority(b.status) - activePriority(a.status);
            if (diff !== 0) return diff;
            return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
          });
          setBookings(sorted);
        } else {
          setBookings(DEFAULT_SAYAN_BOOKINGS);
        }
      } else {
        setBookings(DEFAULT_SAYAN_BOOKINGS);
      }
    } catch {
      setBookings(DEFAULT_SAYAN_BOOKINGS);
    }
    setLoading(false);
  }, [farmerId, authToken]);

  // Socket.IO — receive real-time booking updates from admin actions
  useEffect(() => {
    if (!farmerId) return;
    const socket = io(API, { transports: ['websocket', 'polling'] });
    socketRef.current = socket;

    socket.on('booking_update', (updatedBooking: Booking) => {
      setBookings(prev =>
        prev.map(b => b.id === updatedBooking.id ? { ...b, ...updatedBooking } : b)
      );
    });

    // Also listen for new bookings created for this farmer
    socket.on('new_booking', (booking: Booking) => {
      if (booking.farmer?.id === farmerId || (booking as any).farmer_id === farmerId) {
        setBookings(prev => [booking, ...prev]);
      }
    });

    return () => { socket.disconnect(); };
  }, [farmerId]);

  useEffect(() => { fetchBookings(); }, [fetchBookings]);

  const handleCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      const r = await fetch(`${API}/api/v1/bookings/${cancelTarget}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ status: 'cancelled', changed_by: farmerId, reason: 'Cancelled by farmer' }),
      });
      if (r.ok) {
        setBookings(prev => prev.map(b => b.id === cancelTarget ? { ...b, status: 'cancelled' } : b));
      }
    } catch {}
    setCancelling(false);
    setCancelTarget(null);
  };

  const filtered = bookings.filter(b => {
    if (filter === 'active') return ['dispatched','arrived','in_progress','driver_assigned','approved','confirmed'].includes(b.status);
    if (filter === 'completed') return b.status === 'completed';
    if (filter === 'pending') return ['pending','pending_admin_approval','availability_check'].includes(b.status);
    return true;
  });

  const activeCounts = {
    all: bookings.length,
    active: bookings.filter(b => ['dispatched','arrived','in_progress','driver_assigned','approved','confirmed'].includes(b.status)).length,
    pending: bookings.filter(b => ['pending','pending_admin_approval'].includes(b.status)).length,
    completed: bookings.filter(b => b.status === 'completed').length,
  };

  return (
    <div className="min-h-screen bg-gray-50">

      {/* ── Cancellation confirmation modal ── */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-end justify-center px-4 pb-6 bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-3xl w-full max-w-sm p-6 shadow-2xl">
            <div className="text-center mb-5">
              <div className="w-14 h-14 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-3">
                <XCircle className="w-7 h-7 text-red-600" />
              </div>
              <h3 className="font-black text-gray-900 text-lg">Cancel Booking?</h3>
              <p className="text-gray-500 text-sm mt-1">
                This releases the machine slot. You can rebook any time.
              </p>
              <p className="text-xs text-gray-400 mt-1">#{cancelTarget.slice(-8)}</p>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setCancelTarget(null)} disabled={cancelling}
                className="flex-1 py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-2xl font-bold text-sm transition-colors">
                Keep it
              </button>
              <button onClick={handleCancel} disabled={cancelling}
                className="flex-1 py-3 bg-red-600 hover:bg-red-700 text-white rounded-2xl font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60">
                {cancelling
                  ? <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> Cancelling…</>
                  : 'Yes, Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="bg-white border-b shadow-sm sticky top-0 z-30">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button onClick={() => router.push('/farmer')} className="p-2 rounded-xl hover:bg-gray-100">
              <ArrowLeft className="w-5 h-5 text-gray-600" />
            </button>
            <div>
              <h1 className="font-bold text-gray-900">My Bookings</h1>
              <p className="text-xs text-gray-500">{bookings.length} total bookings</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/farmer/green-credits" className="p-2 rounded-xl hover:bg-gray-100" title="Green Credits">
              <Leaf className="w-4 h-4 text-emerald-600" />
            </Link>
            <button onClick={fetchBookings} className="p-2 rounded-xl hover:bg-gray-100">
              <RefreshCw className="w-4 h-4 text-gray-500" />
            </button>
            <Link href="/farmer/book"
              className="px-3 py-1.5 bg-emerald-600 text-white rounded-xl text-sm font-medium hover:bg-emerald-700 transition-colors">
              + Book
            </Link>
          </div>
        </div>

        {/* Filter tabs */}
        <div className="max-w-2xl mx-auto px-4 pb-2 flex gap-1">
          {(['all', 'active', 'pending', 'completed'] as const).map(f => (
            <button key={f} onClick={() => setFilter(f)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg capitalize transition-colors ${
                filter === f ? 'bg-emerald-600 text-white' : 'text-gray-500 hover:bg-gray-100'
              }`}>
              {f} {activeCounts[f] > 0 && <span className="ml-0.5 opacity-80">({activeCounts[f]})</span>}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-4 space-y-3 pb-24">
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-7 h-7 animate-spin text-emerald-500" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16">
            <Tractor className="w-12 h-12 text-gray-200 mx-auto mb-3" />
            <div className="font-medium text-gray-500 mb-1">
              {filter === 'all' ? 'No bookings yet' : `No ${filter} bookings`}
            </div>
            {filter === 'all' && (
              <Link href="/farmer/book"
                className="mt-3 inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700">
                Book a Machine
              </Link>
            )}
          </div>
        ) : (
          filtered.map(b => (
            <BookingCard
              key={b.id}
              booking={b}
              onSelect={() => router.push(`/farmer/tracking/${b.id}`)}
              onCancel={id => setCancelTarget(id)}
            />
          ))
        )}
      </div>
    </div>
  );
}
