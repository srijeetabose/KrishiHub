'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import io from 'socket.io-client';
import {
  Tractor, Calendar, Clock, CheckCircle2, XCircle, AlertCircle,
  Loader2, RefreshCw, Search, Filter, ChevronDown, ChevronUp,
  User, MapPin, Zap, Phone, MessageSquare, Eye, ChevronRight,
  Truck, Bell, BarChart3
} from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

// ── Inline booking work simulator ─────────────────────────────────────────
function SimulateBookingButton({ bookingId }: { bookingId: string }) {
  const [phase, setPhase]     = useState('');
  const [running, setRunning] = useState(false);

  const start = async () => {
    setRunning(true);
    setPhase('Starting demo session…');
    const r = await fetch(`${API}/api/v1/simulate/booking/${bookingId}`, { method: 'POST' }).catch(() => null);
    if (r?.ok) {
      setPhase('🚛 Dispatched · ⚙️ Tilling · ✅ Complete (~3 min)');
      const poll = setInterval(async () => {
        const br = await fetch(`${API}/api/v1/bookings/${bookingId}`).catch(() => null);
        if (!br?.ok) return;
        const b = await br.json();
        const labels: Record<string,string> = {
          dispatched:  '🚛 Machine dispatched…',
          arrived:     '📍 Machine arrived at field…',
          in_progress: '⚙️ Tilling — receipt vibration graph filling!',
          completed:   '✅ Done! Check farmer receipt for work proof.',
        };
        if (labels[b.status]) setPhase(labels[b.status]);
        if (b.status === 'completed') { clearInterval(poll); setRunning(false); }
      }, 5000);
    } else {
      setPhase('Failed to start. Is the API running?');
      setRunning(false);
    }
  };

  return (
    <div className="mt-3 flex items-center gap-2 bg-purple-50 border border-purple-100 rounded-xl px-3 py-2">
      <Zap className="w-3.5 h-3.5 text-purple-500 flex-shrink-0" />
      {running ? (
        <>
          <span className="text-xs text-purple-700 font-medium flex-1">{phase}</span>
          <div className="w-3.5 h-3.5 border-2 border-purple-500 border-t-transparent rounded-full animate-spin flex-shrink-0" />
        </>
      ) : (
        <>
          <span className="text-xs text-purple-600 flex-1">Simulate full work cycle for demo</span>
          <button onClick={start}
            className="text-[10px] font-black px-2.5 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded-lg flex-shrink-0 transition-colors">
            ▶ Run Demo
          </button>
        </>
      )}
    </div>
  );
}

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string; group: string }> = {
  pending:                 { label: 'Pending',           color: 'text-amber-700',   bg: 'bg-amber-100',   group: 'needs_action' },
  availability_check:      { label: 'Availability Check',color: 'text-blue-600',    bg: 'bg-blue-100',    group: 'needs_action' },
  pending_admin_approval:  { label: 'Needs Approval',    color: 'text-purple-700',  bg: 'bg-purple-100',  group: 'needs_action' },
  confirmed:               { label: 'Confirmed',         color: 'text-blue-700',    bg: 'bg-blue-100',    group: 'in_progress' },
  approved:                { label: 'Approved',          color: 'text-blue-800',    bg: 'bg-blue-200',    group: 'in_progress' },
  driver_assigned:         { label: 'Driver Assigned',   color: 'text-indigo-700',  bg: 'bg-indigo-100',  group: 'in_progress' },
  scheduled:               { label: 'Scheduled',         color: 'text-teal-700',    bg: 'bg-teal-100',    group: 'in_progress' },
  dispatched:              { label: 'Dispatched',        color: 'text-cyan-700',    bg: 'bg-cyan-100',    group: 'active' },
  arrived:                 { label: 'Arrived',           color: 'text-emerald-700', bg: 'bg-emerald-100', group: 'active' },
  in_progress:             { label: 'In Progress',       color: 'text-green-800',   bg: 'bg-green-200',   group: 'active' },
  completion_pending:      { label: 'Completing',        color: 'text-lime-700',    bg: 'bg-lime-100',    group: 'active' },
  completed:               { label: 'Completed',         color: 'text-emerald-800', bg: 'bg-emerald-200', group: 'done' },
  rejected:                { label: 'Rejected',          color: 'text-red-700',     bg: 'bg-red-100',     group: 'done' },
  cancelled:               { label: 'Cancelled',         color: 'text-gray-600',    bg: 'bg-gray-100',    group: 'done' },
  on_hold:                 { label: 'On Hold',           color: 'text-orange-700',  bg: 'bg-orange-100',  group: 'needs_action' },
};

// Valid status transitions admin can trigger
const STATUS_TRANSITIONS: Record<string, string[]> = {
  pending:                ['approved','rejected','on_hold'],
  availability_check:     ['approved','rejected'],
  pending_admin_approval: ['approved','rejected','on_hold'],
  confirmed:              ['driver_assigned','cancelled'],
  approved:               ['driver_assigned','cancelled'],
  driver_assigned:        ['scheduled','cancelled'],
  scheduled:              ['dispatched','cancelled'],
  dispatched:             ['arrived','cancelled'],
  arrived:                ['in_progress'],
  in_progress:            ['completion_pending','completed'],
  completion_pending:     ['completed'],
  on_hold:                ['approved','rejected','cancelled'],
};

interface Booking {
  id: string;
  status: string;
  scheduled_date: string;
  created_at: string;
  updated_at: string;
  acres_covered?: number;
  activity_type?: string;
  payment_status?: string;
  amount_due?: number;
  booking_reference?: string;
  machine?: { id: string; name: string; type: string; device_id?: string; district?: string };
  farmer?: { id: string; full_name: string; phone: string; district: string; state: string };
  driver?: { id: string; full_name: string; phone: string };
  live_machine_state?: any;
}

function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status] || { label: status, color: 'text-gray-600', bg: 'bg-gray-100' };
  return (
    <span className={`inline-flex items-center text-xs px-2 py-0.5 rounded-full font-medium ${cfg.bg} ${cfg.color}`}>
      {cfg.label}
    </span>
  );
}

function BookingRow({ booking, onStatusChange, expanded, onExpand }: {
  booking: Booking;
  onStatusChange: (id: string, status: string, reason?: string) => void;
  expanded: boolean;
  onExpand: () => void;
}) {
  const [reason,      setReason]      = useState('');
  const [updating,    setUpdating]    = useState(false);
  const [localStatus, setLocalStatus] = useState(booking.status);
  const [doneMsg,     setDoneMsg]     = useState('');
  const [driverName,  setDriverName]  = useState(booking.driver?.full_name || '');

  // Sync local status when parent updates booking
  useEffect(() => { setLocalStatus(booking.status); }, [booking.status]);

  const transitions = STATUS_TRANSITIONS[localStatus] || [];
  const cfg         = STATUS_CONFIG[localStatus] || { bg: 'bg-gray-100', color: 'text-gray-600', group: 'done' };
  const isNeedsAction = cfg.group === 'needs_action';

  const handleTransition = async (newStatus: string) => {
    setUpdating(true);
    // Build reason — include driver name if assigning
    const finalReason = newStatus === 'driver_assigned' && driverName.trim()
      ? `Driver: ${driverName.trim()}${reason ? ' · ' + reason : ''}`
      : reason;

    // Optimistic update — immediately hide old buttons and show new state
    setLocalStatus(newStatus);
    setDoneMsg(`✓ ${ACTION_LABEL[newStatus]?.label || newStatus} — ${newStatus === 'driver_assigned' && driverName ? `Driver: ${driverName}` : 'done'}`);
    await onStatusChange(booking.id, newStatus, finalReason);
    setReason('');
    setUpdating(false);
  };

  // ── LABEL MAPPING for action buttons ──────────────────────────────────
  const ACTION_LABEL: Record<string, { label: string; color: string; icon: string }> = {
    approved:           { label: 'Approve',      color: 'bg-emerald-600 hover:bg-emerald-700 text-white', icon: '✓' },
    rejected:           { label: 'Reject',       color: 'bg-red-100 hover:bg-red-200 text-red-700',       icon: '✗' },
    driver_assigned:    { label: 'Assign Driver',color: 'bg-indigo-600 hover:bg-indigo-700 text-white',   icon: '👷' },
    dispatched:         { label: 'Dispatch',     color: 'bg-cyan-600 hover:bg-cyan-700 text-white',       icon: '🚛' },
    arrived:            { label: 'Mark Arrived', color: 'bg-teal-600 hover:bg-teal-700 text-white',       icon: '📍' },
    in_progress:        { label: 'Start Work',   color: 'bg-green-600 hover:bg-green-700 text-white',     icon: '⚙️' },
    completed:          { label: 'Complete',     color: 'bg-emerald-700 hover:bg-emerald-800 text-white', icon: '✅' },
    cancelled:          { label: 'Cancel',       color: 'bg-gray-100 hover:bg-gray-200 text-gray-600',    icon: '✗' },
    on_hold:            { label: 'Hold',         color: 'bg-orange-100 hover:bg-orange-200 text-orange-700', icon: '⏸' },
    scheduled:          { label: 'Schedule',     color: 'bg-blue-600 hover:bg-blue-700 text-white',       icon: '📅' },
    completion_pending: { label: 'Mark Completing', color: 'bg-lime-600 hover:bg-lime-700 text-white',    icon: '🔜' },
  };

  return (
    <>
      <tr
        onClick={onExpand}
        className={`hover:bg-gray-50 cursor-pointer transition-colors border-b
          ${isNeedsAction ? 'bg-amber-50/50' : ''}`}
      >
        <td className="px-4 py-3.5">
          <div className="flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full flex-shrink-0 ${
              localStatus === 'in_progress' ? 'bg-green-500 animate-pulse' :
              isNeedsAction ? 'bg-amber-500 animate-pulse' : 'bg-gray-300'
            }`} />
            <div>
              <div className="font-semibold text-gray-900 text-sm">{booking.farmer?.full_name || '—'}</div>
              <div className="text-xs text-gray-400">{booking.farmer?.phone || '—'}</div>
            </div>
          </div>
        </td>
        <td className="px-4 py-3.5">
          <div className="text-sm text-gray-800 font-medium">{booking.machine?.name || '—'}</div>
          <div className="text-xs text-gray-400 capitalize">{booking.machine?.type?.replace(/_/g,' ')} · {booking.farmer?.district}</div>
        </td>
        <td className="px-4 py-3.5 text-sm text-gray-600">
          {booking.scheduled_date ? new Date(booking.scheduled_date).toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' }) : '—'}
        </td>
        <td className="px-4 py-3.5">
          <span className={`inline-flex items-center text-xs px-2.5 py-1 rounded-full font-semibold ${
            STATUS_CONFIG[localStatus]?.bg || 'bg-gray-100'} ${STATUS_CONFIG[localStatus]?.color || 'text-gray-600'}`}>
            {STATUS_CONFIG[localStatus]?.label || localStatus}
          </span>
        </td>
        <td className="px-4 py-3.5 text-xs text-gray-500">{booking.acres_covered || '—'} ac</td>
        <td className="px-4 py-3.5">
          <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform ${expanded ? 'rotate-180' : ''}`} />
        </td>
      </tr>

      {expanded && (
        <tr>
          <td colSpan={6} className="px-0 py-0">
            <div className="bg-white border-b border-gray-100 px-4 py-5 shadow-inner">

              {/* Success message after action */}
              {doneMsg && (
                <div className="mb-4 flex items-center gap-2 bg-emerald-50 border border-emerald-200 text-emerald-700 px-4 py-2.5 rounded-xl text-sm font-semibold">
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0" /> {doneMsg}
                </div>
              )}

              <div className="grid md:grid-cols-3 gap-6">

                {/* Col 1: Farmer + booking info */}
                <div className="space-y-3">
                  <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Booking Details</p>
                  <div className="bg-gray-50 rounded-2xl p-4 space-y-2.5 text-sm">
                    <div className="flex items-center gap-2">
                      <span className="text-2xl">👤</span>
                      <div>
                        <p className="font-semibold text-gray-800">{booking.farmer?.full_name || '—'}</p>
                        <p className="text-xs text-gray-500">{booking.farmer?.phone}</p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t text-xs text-gray-600">
                      <div><span className="text-gray-400">District </span><span className="font-medium">{booking.farmer?.district || '—'}</span></div>
                      <div><span className="text-gray-400">State </span><span className="font-medium">{booking.farmer?.state || '—'}</span></div>
                      <div><span className="text-gray-400">Acres </span><span className="font-medium">{booking.acres_covered || '—'}</span></div>
                      <div><span className="text-gray-400">Date </span><span className="font-medium">{booking.scheduled_date ? new Date(booking.scheduled_date).toLocaleDateString('en-IN',{day:'numeric',month:'short'}) : '—'}</span></div>
                      <div>
                        <span className="text-gray-400">Driver </span>
                        <span className={`font-medium ${driverName ? 'text-emerald-700' : 'text-gray-500'}`}>
                          {driverName || (localStatus === 'driver_assigned' ? 'Enter below →' : 'Not assigned')}
                        </span>
                      </div>
                      <div><span className="text-gray-400">Created </span><span className="font-medium">{new Date(booking.created_at).toLocaleDateString('en-IN',{day:'numeric',month:'short'})}</span></div>
                    </div>
                  </div>
                </div>

                {/* Col 2: Machine */}
                <div className="space-y-3">
                  <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Machine</p>
                  <div className="bg-gray-50 rounded-2xl p-4 space-y-2 text-sm">
                    <div className="flex items-center gap-2">
                      <span className="text-2xl">🚜</span>
                      <div>
                        <p className="font-semibold text-gray-800">{booking.machine?.name || '—'}</p>
                        <p className="text-xs text-gray-500 capitalize">{booking.machine?.type?.replace(/_/g,' ')} · {booking.machine?.district}</p>
                      </div>
                    </div>
                    <div className="pt-2 border-t">
                      <Link href={`/farmer/tracking/${booking.id}`} target="_blank"
                        className="flex items-center gap-1.5 text-xs text-blue-600 hover:underline">
                        <Eye className="w-3 h-3"/> Farmer tracking view
                      </Link>
                      {booking.farmer?.phone && (
                        <a href={`tel:${booking.farmer.phone}`}
                          className="flex items-center gap-1.5 text-xs text-emerald-600 hover:underline mt-1">
                          <Phone className="w-3 h-3"/> Call {booking.farmer.full_name}
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                {/* Col 3: Actions */}
                <div className="space-y-3">
                  <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Actions</p>
                  {transitions.length > 0 ? (
                    <div className="space-y-2">
                      {/* Driver name input — shown when assigning driver */}
                      {transitions.includes('driver_assigned') && (
                        <div>
                          <label className="text-[10px] font-semibold text-gray-500 uppercase tracking-wide mb-1 block">
                            👷 Operator / Driver Name
                          </label>
                          <input
                            type="text"
                            value={driverName}
                            onChange={e => setDriverName(e.target.value)}
                            placeholder="e.g. Ramesh Kumar, +91 98765…"
                            className="w-full text-sm border border-indigo-200 rounded-xl px-3 py-2 outline-none focus:border-indigo-400 bg-indigo-50 placeholder:text-indigo-300"
                          />
                        </div>
                      )}
                      <input
                        type="text"
                        value={reason}
                        onChange={e => setReason(e.target.value)}
                        placeholder="Add a note (optional)"
                        className="w-full text-xs border border-gray-200 rounded-xl px-3 py-2 outline-none focus:border-blue-400 bg-gray-50"
                      />
                      <div className="flex flex-col gap-2">
                        {transitions.map(newStatus => {
                          const act = ACTION_LABEL[newStatus] || { label: newStatus, color: 'bg-gray-100 text-gray-700', icon: '→' };
                          return (
                            <button
                              key={newStatus}
                              onClick={() => handleTransition(newStatus)}
                              disabled={updating}
                              className={`w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all disabled:opacity-50 ${act.color}`}
                            >
                              {updating ? <Loader2 className="w-4 h-4 animate-spin" /> : (
                                <><span>{act.icon}</span> {act.label}</>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="bg-gray-50 rounded-2xl p-4 text-center">
                      <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto mb-2" />
                      <p className="text-sm text-gray-500">
                        {['completed','rejected','cancelled'].includes(localStatus) ? `Booking ${localStatus}` : 'No actions available'}
                      </p>
                    </div>
                  )}

                  {/* Simulate work */}
                  {!['completed','cancelled','rejected'].includes(localStatus) && (
                    <SimulateBookingButton bookingId={booking.id} />
                  )}
                </div>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

export default function AdminBookingsPage() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [adminId, setAdminId] = useState('admin');
  const socketRef = useRef<any>(null);

  useEffect(() => {
    try {
      const u = JSON.parse(localStorage.getItem('krishihub_user') || '{}');
      setAdminId(u.id || 'admin');
    } catch {}
  }, []);

  const fetchBookings = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit: '100' });
      if (statusFilter !== 'all') params.set('status', statusFilter);
      const r = await fetch(`${API}/api/v1/bookings?${params}`);
      if (r.ok) {
        const data = await r.json();
        // Sort: needs_action first, then active, then by date
        const priority = (b: Booking) =>
          STATUS_CONFIG[b.status]?.group === 'needs_action' ? 3 :
          STATUS_CONFIG[b.status]?.group === 'active' ? 2 :
          STATUS_CONFIG[b.status]?.group === 'in_progress' ? 1 : 0;
        const sorted = (Array.isArray(data) ? data : []).sort(
          (a: Booking, b: Booking) => priority(b) - priority(a) || new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
        setBookings(sorted);
      }
    } catch {}
    setLoading(false);
  }, [statusFilter]);

  useEffect(() => { fetchBookings(); }, [fetchBookings]);

  // Socket.IO — real-time booking events
  useEffect(() => {
    const socket = io(API, { transports: ['websocket', 'polling'] });
    socketRef.current = socket;

    socket.on('booking_update', (updated: Booking) => {
      setBookings(prev => {
        const exists = prev.find(b => b.id === updated.id);
        if (exists) return prev.map(b => b.id === updated.id ? { ...b, ...updated } : b);
        return [updated, ...prev]; // new booking from farmer
      });
    });

    socket.on('admin_new_booking', (booking: Booking) => {
      setBookings(prev => [booking, ...prev]);
      setMsg({ type: 'ok', text: `New booking received from ${booking.farmer?.full_name || 'farmer'}` });
    });

    return () => { socket.disconnect(); };
  }, []);

  const handleStatusChange = async (bookingId: string, newStatus: string, reason?: string) => {
    try {
      const r = await fetch(`${API}/api/v1/bookings/${bookingId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus, changed_by: adminId, reason: reason || null }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Update failed');
      setBookings(prev => prev.map(b => b.id === bookingId ? { ...b, ...data } : b));
      setMsg({ type: 'ok', text: `Booking ${bookingId.slice(-6)} → ${STATUS_CONFIG[newStatus]?.label || newStatus}` });
    } catch (e: any) {
      setMsg({ type: 'err', text: e.message });
    }
  };

  const filtered = bookings.filter(b => {
    if (!search) return true;
    const s = search.toLowerCase();
    return (
      b.id.includes(s) ||
      (b.booking_reference || '').toLowerCase().includes(s) ||
      (b.farmer?.full_name || '').toLowerCase().includes(s) ||
      (b.farmer?.phone || '').includes(s) ||
      (b.machine?.name || '').toLowerCase().includes(s) ||
      (b.farmer?.district || '').toLowerCase().includes(s)
    );
  });

  const counts = {
    needs_action: bookings.filter(b => STATUS_CONFIG[b.status]?.group === 'needs_action').length,
    active:       bookings.filter(b => STATUS_CONFIG[b.status]?.group === 'active').length,
    in_progress:  bookings.filter(b => STATUS_CONFIG[b.status]?.group === 'in_progress').length,
    done:         bookings.filter(b => STATUS_CONFIG[b.status]?.group === 'done').length,
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b shadow-sm sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/dashboard" className="p-2 rounded-lg hover:bg-gray-100">
              <ChevronDown className="w-5 h-5 rotate-90 text-gray-600" />
            </Link>
            <div>
              <h1 className="font-bold text-gray-900 flex items-center gap-2">
                <Tractor className="w-5 h-5 text-blue-600" />
                All Bookings
              </h1>
              <p className="text-xs text-gray-500">{bookings.length} total — real-time via Socket.IO</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/dashboard/bookings/approvals"
              className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 text-white rounded-lg text-xs font-medium hover:bg-amber-600 transition-colors">
              <Bell className="w-3.5 h-3.5" />
              Approvals {counts.needs_action > 0 && `(${counts.needs_action})`}
            </Link>
            <button onClick={fetchBookings} disabled={loading} className="p-2 rounded-lg hover:bg-gray-100">
              <RefreshCw className={`w-4 h-4 text-gray-500 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-4 space-y-4">
        {/* KPI strip */}
        <div className="grid grid-cols-4 gap-3">
          {[
            { label: 'Needs Action', count: counts.needs_action, color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200' },
            { label: 'In Progress',  count: counts.in_progress,  color: 'text-blue-700',  bg: 'bg-blue-50 border-blue-200' },
            { label: 'Active',       count: counts.active,       color: 'text-emerald-700',bg: 'bg-emerald-50 border-emerald-200' },
            { label: 'Done',         count: counts.done,         color: 'text-gray-600',  bg: 'bg-gray-50 border-gray-200' },
          ].map(({ label, count, color, bg }) => (
            <div key={label} className={`border rounded-xl p-3 ${bg}`}>
              <div className={`text-2xl font-black ${color}`}>{count}</div>
              <div className="text-xs text-gray-600 mt-0.5">{label}</div>
            </div>
          ))}
        </div>

        {/* Message banner */}
        {msg && (
          <div className={`rounded-xl p-3 text-sm flex items-center gap-2 ${msg.type === 'ok' ? 'bg-emerald-50 border border-emerald-200 text-emerald-700' : 'bg-red-50 border border-red-200 text-red-700'}`}>
            {msg.type === 'ok' ? <CheckCircle2 className="w-4 h-4 flex-shrink-0" /> : <XCircle className="w-4 h-4 flex-shrink-0" />}
            {msg.text}
            <button onClick={() => setMsg(null)} className="ml-auto text-lg leading-none">×</button>
          </div>
        )}

        {/* Search + filter */}
        <div className="flex gap-3 flex-wrap">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text" value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search farmer, machine, district, booking ID…"
              className="w-full pl-9 pr-3 py-2 text-sm border rounded-xl outline-none focus:border-blue-400"
            />
          </div>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
            className="border rounded-xl px-3 py-2 text-sm outline-none focus:border-blue-400 bg-white">
            <option value="all">All Statuses</option>
            {Object.entries(STATUS_CONFIG).map(([key, cfg]) => (
              <option key={key} value={key}>{cfg.label}</option>
            ))}
          </select>
        </div>

        {/* Table */}
        <div className="bg-white rounded-2xl border shadow-sm overflow-hidden">
          {loading ? (
            <div className="flex justify-center py-16"><Loader2 className="w-7 h-7 animate-spin text-blue-500" /></div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-16 text-gray-400">
              <Tractor className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <div className="font-medium">No bookings found</div>
              <div className="text-sm mt-1">Bookings appear here as farmers submit them</div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide border-b">
                    <th className="px-4 py-3 text-left">Farmer</th>
                    <th className="px-4 py-3 text-left">Machine · District</th>
                    <th className="px-4 py-3 text-left">Date</th>
                    <th className="px-4 py-3 text-left">Status</th>
                    <th className="px-4 py-3 text-left">Acres</th>
                    <th className="px-4 py-3 text-left w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filtered.map(b => (
                    <BookingRow
                      key={b.id}
                      booking={b}
                      onStatusChange={handleStatusChange}
                      expanded={expandedId === b.id}
                      onExpand={() => setExpandedId(expandedId === b.id ? null : b.id)}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
