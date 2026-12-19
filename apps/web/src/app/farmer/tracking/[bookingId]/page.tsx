'use client';

/**
 * Live Machine Tracking — Farmer View
 * =====================================
 * Shows the farmer:
 *   1. Live Leaflet map with machine marker + farmer field pin
 *   2. Distance & ETA to their field
 *   3. Status timeline (booking progress)
 *   4. Live CRM telemetry strip — temp, fuel, speed, vibration state
 *   5. Socket.io real-time updates (falls back to 15-second polling)
 *
 * Data sources:
 *   - Booking: GET /api/v1/bookings/:id
 *   - Live machine state: GET /api/v1/machines/:deviceId  (realtime field)
 *   - Socket.io: device_update events filtered by machine device_id
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  ChevronLeft, MapPin, Thermometer, Zap, AlertTriangle,
  CheckCircle2, Clock, Truck, Navigation, RefreshCw,
  Fuel, Gauge, Activity, Wifi, WifiOff, Star
} from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL    || 'http://localhost:3001';
const WS  = process.env.NEXT_PUBLIC_WS_URL     || 'http://localhost:3001';

// ── Types ──────────────────────────────────────────────────────────────────
interface LatLng { lat: number; lng: number }

interface LiveState {
  gps:         { lat: number; lng: number } | null;
  temp:        number | null;
  fuelLevel:   number | null;
  engineHours: number | null;
  speed:       number;
  state:       string;   // 'idle' | 'active' | 'maintenance'
  vibration?:  { x: number; y: number; z: number };
  alerts?:     { type: string; message: string; severity: string }[];
  timestamp:   number;
}

interface Booking {
  id:             string;
  status:         string;
  scheduled_date: string;
  acres_covered?: number;
  crop_type?:     string;
  location?:      string;
  machine_id:     string;
  machine?: {
    id:        string;
    name:      string;
    type:      string;
    device_id: string;
    district?: string;
    state?:    string;
  };
  farmer?: {
    full_name: string;
    phone:     string;
    district?: string;
  };
  farmer_name?:  string;
  farmer_phone?: string;
  live_machine_state?: LiveState;
}

// ── Helpers ────────────────────────────────────────────────────────────────
function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) *
    Math.cos((b.lat * Math.PI) / 180) *
    Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function etaMin(km: number, speedKmh: number): number {
  const effective = Math.max(speedKmh, 10); // assume at least 10 km/h on road
  return Math.round((km / effective) * 60);
}

function fmtEta(min: number): string {
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)}h ${min % 60}m`;
}

function vibState(live: LiveState | null): { label: string; color: string; bg: string } {
  if (!live) return { label: 'No signal', color: 'text-gray-400', bg: 'bg-gray-100' };
  const { state } = live;
  if (state === 'active')      return { label: '⚙️ Tilling',    color: 'text-emerald-700', bg: 'bg-emerald-100' };
  if (state === 'idle')        return { label: '● Idle',         color: 'text-blue-600',    bg: 'bg-blue-100'    };
  if (state === 'maintenance') return { label: '🔧 Maintenance', color: 'text-orange-600',  bg: 'bg-orange-100'  };
  return { label: state,        color: 'text-gray-500',    bg: 'bg-gray-100'    };
}

// ── Status timeline definition ─────────────────────────────────────────────
const TIMELINE = [
  { key: 'pending',         label: 'Request Sent',       icon: '📋' },
  { key: 'approved',        label: 'Approved',           icon: '✅' },
  { key: 'driver_assigned', label: 'Driver Assigned',    icon: '👷' },
  { key: 'dispatched',      label: 'Machine Dispatched', icon: '🚛' },
  { key: 'arrived',         label: 'Machine Arrived',    icon: '📍' },
  { key: 'in_progress',     label: 'Work In Progress',   icon: '⚙️' },
  { key: 'completed',       label: 'Work Completed',     icon: '🌾' },
];
const TL_KEYS = TIMELINE.map(t => t.key);

// ── Leaflet map (SSR-safe dynamic import) ──────────────────────────────────
const LiveMap = dynamic(() => import('./LiveMap'), { ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center bg-gray-100 rounded-xl">
      <div className="text-center text-gray-400">
        <div className="w-8 h-8 border-4 border-blue-400 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
        <p className="text-xs">Loading map…</p>
      </div>
    </div>
  ),
});

// ── Main page ──────────────────────────────────────────────────────────────
export default function TrackingPage() {
  const { bookingId } = useParams<{ bookingId: string }>();
  const router = useRouter();

  const [booking,      setBooking]      = useState<Booking | null>(null);
  const [live,         setLive]         = useState<LiveState | null>(null);
  const [history,      setHistory]      = useState<any[]>([]);
  const [loading,      setLoading]      = useState(true);
  const [wsConnected,  setWsConnected]  = useState(false);
  const [lastUpdate,   setLastUpdate]   = useState<Date | null>(null);
  const [farmerCoords, setFarmerCoords] = useState<LatLng | null>(null);

  const socketRef  = useRef<any>(null);
  const pollRef    = useRef<NodeJS.Timeout | null>(null);
  const deviceIdRef = useRef<string | null>(null);

  // ── Fetch booking + history ──────────────────────────────────────────────
  const fetchBooking = useCallback(async () => {
    if (!bookingId) return;
    try {
      const [bRes, hRes] = await Promise.allSettled([
        fetch(`${API}/api/v1/bookings/${bookingId}`).then(r => r.json()),
        fetch(`${API}/api/v1/bookings/${bookingId}/history`).then(r => r.ok ? r.json() : []),
      ]);

      if (bRes.status === 'fulfilled' && !bRes.value?.error) {
        const b: Booking = bRes.value;
        setBooking(b);
        deviceIdRef.current = b.machine?.device_id || b.machine_id;

        // If the booking already carries live_machine_state, seed it
        if (b.live_machine_state) {
          setLive(b.live_machine_state);
          setLastUpdate(new Date());
        }
      }

      if (hRes.status === 'fulfilled' && Array.isArray(hRes.value)) {
        setHistory(hRes.value);
      }
    } catch {}
    setLoading(false);
  }, [bookingId]);

  // ── Fetch machine live state directly ─────────────────────────────────────
  const fetchLive = useCallback(async () => {
    const id = deviceIdRef.current;
    if (!id) return;
    try {
      const r = await fetch(`${API}/api/v1/machines/${id}`);
      if (!r.ok) return;
      const data = await r.json();
      const rt: LiveState | null = data.realtime || null;
      if (rt) { setLive(rt); setLastUpdate(new Date()); }
    } catch {}
  }, []);

  // ── GPS: get farmer's current location ───────────────────────────────────
  useEffect(() => {
    if (!('geolocation' in navigator)) return;
    navigator.geolocation.getCurrentPosition(
      pos => setFarmerCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => {},
      { timeout: 8000, maximumAge: 300_000 }
    );
  }, []);

  // ── Socket.io real-time subscription ──────────────────────────────────────
  useEffect(() => {
    // Dynamic import to avoid SSR issues
    import('socket.io-client').then(({ io }) => {
      const socket = io(WS, { transports: ['websocket', 'polling'], reconnectionDelay: 2000 });
      socketRef.current = socket;

      socket.on('connect',    () => setWsConnected(true));
      socket.on('disconnect', () => setWsConnected(false));

      socket.on('device_update', (data: any) => {
        const id = deviceIdRef.current;
        if (!id) return;
        // Match by device_id OR machine id field in the payload
        if (data.id !== id && data.device_id !== id) return;
        const rt: LiveState = {
          gps:         data.gps  || null,
          temp:        data.temp ?? null,
          fuelLevel:   data.fuelLevel   ?? data.fuel_level ?? null,
          engineHours: data.engineHours ?? data.engine_hours ?? null,
          speed:       data.speed  ?? 0,
          state:       data.state  ?? 'idle',
          vibration:   data.vibration ?? null,
          alerts:      data.alerts ?? [],
          timestamp:   data.timestamp ?? Date.now(),
        };
        setLive(rt);
        setLastUpdate(new Date());
      });

      // Also listen for booking status updates
      socket.on('booking_update', (data: any) => {
        if (data.id === bookingId) {
          setBooking(prev => prev ? { ...prev, status: data.status } : prev);
        }
      });
      socket.on(`booking_${bookingId}`, (data: any) => {
        setBooking(prev => prev ? { ...prev, ...data } : prev);
      });
    }).catch(() => {});

    return () => { socketRef.current?.disconnect(); };
  }, [bookingId]);

  // ── Polling fallback (every 15 s) ─────────────────────────────────────────
  useEffect(() => {
    fetchBooking();
    pollRef.current = setInterval(() => { fetchLive(); }, 15_000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [fetchBooking, fetchLive]);

  // ── Fetch live state once booking loads ───────────────────────────────────
  useEffect(() => {
    if (booking) fetchLive();
  }, [booking?.id]);

  // ── Derived values ─────────────────────────────────────────────────────────
  const machineCoords: LatLng | null = live?.gps?.lat ? { lat: live.gps.lat, lng: live.gps.lng } : null;
  const statusIdx = booking ? TL_KEYS.indexOf(booking.status) : -1;
  const isActive  = booking && !['completed', 'cancelled', 'rejected'].includes(booking.status);
  const isCompleted = booking?.status === 'completed';

  const distKm = machineCoords && farmerCoords ? haversineKm(machineCoords, farmerCoords) : null;
  const etaMins = distKm !== null && live ? etaMin(distKm, live.speed) : null;
  const vs = vibState(live);

  // Colour helpers
  const tempColor = live?.temp == null ? 'text-gray-400'
    : live.temp > 90 ? 'text-red-600' : live.temp > 70 ? 'text-orange-500' : 'text-emerald-600';
  const fuelColor = live?.fuelLevel == null ? 'text-gray-400'
    : live.fuelLevel < 15 ? 'text-red-600' : live.fuelLevel < 35 ? 'text-orange-500' : 'text-emerald-600';

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
    </div>
  );

  if (!booking) return (
    <div className="min-h-screen flex items-center justify-center text-gray-400 text-sm">
      Booking not found
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-50">

      {/* ── Header ── */}
      <div className="bg-white border-b shadow-sm sticky top-0 z-40">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button onClick={() => router.back()} className="p-2 rounded-xl hover:bg-gray-100">
              <ChevronLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="font-bold text-gray-900 text-sm">Live Machine Tracking</h1>
              <p className="text-[11px] text-gray-400">Booking #{bookingId.slice(-8)}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {/* Connection indicator */}
            <div className={`flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-full
              ${wsConnected ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>
              {wsConnected ? <Wifi size={10} /> : <WifiOff size={10} />}
              {wsConnected ? 'Live' : 'Polling'}
            </div>
            <button onClick={() => { fetchBooking(); fetchLive(); }}
              className="p-2 rounded-xl hover:bg-gray-100">
              <RefreshCw className="w-4 h-4 text-gray-500" />
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-4 space-y-4">

        {/* ── LIVE MAP ── */}
        <div className="bg-white rounded-2xl shadow-sm border overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b bg-gray-50">
            <div className="flex items-center gap-2 text-sm font-semibold text-gray-700">
              <Navigation size={14} className="text-blue-500" />
              Live Map
            </div>
            {lastUpdate && (
              <span className="text-[11px] text-gray-400">
                Updated {lastUpdate.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            )}
          </div>

          {/* Map container — 280px tall */}
          <div style={{ height: '280px', position: 'relative' }}>
            <LiveMap
              machineCoords={machineCoords}
              farmerCoords={farmerCoords}
              machineName={booking.machine?.name || 'Machine'}
              farmerName={booking.farmer_name || booking.farmer?.full_name || 'Your Field'}
            />
          </div>

          {/* Distance / ETA bar */}
          {(distKm !== null || machineCoords) && (
            <div className="px-4 py-3 border-t bg-blue-50 flex items-center justify-between gap-4 flex-wrap">
              {distKm !== null ? (
                <>
                  <div className="flex items-center gap-2">
                    <MapPin size={14} className="text-blue-600" />
                    <div>
                      <span className="font-black text-blue-700 text-base">{distKm.toFixed(1)} km</span>
                      <span className="text-[11px] text-blue-500 ml-1">from your field</span>
                    </div>
                  </div>
                  {etaMins !== null && (
                    <div className="flex items-center gap-2">
                      <Clock size={14} className="text-blue-600" />
                      <div>
                        <span className="font-black text-blue-700 text-base">{fmtEta(etaMins)}</span>
                        <span className="text-[11px] text-blue-500 ml-1">ETA</span>
                      </div>
                    </div>
                  )}
                  {live && live.speed > 0 && (
                    <div className="text-[11px] text-blue-500">
                      Moving at {live.speed.toFixed(1)} km/h
                    </div>
                  )}
                </>
              ) : (
                <p className="text-xs text-blue-600">Machine GPS available — allow location for distance</p>
              )}
            </div>
          )}

          {!machineCoords && !['completed','cancelled','rejected'].includes(booking.status) && (
            <div className="px-4 py-3 border-t text-center text-xs text-gray-400">
              <Navigation size={16} className="mx-auto mb-1 opacity-30" />
              GPS signal will appear once the machine is dispatched
            </div>
          )}
        </div>

        {/* ── LIVE TELEMETRY STRIP ── */}
        {live ? (
          <div className="bg-gray-950 text-white rounded-2xl p-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-bold text-emerald-400 uppercase tracking-wide">
                📡 Live CRM Sensor Data
              </p>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${vs.bg} ${vs.color}`}>
                {vs.label}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {/* Temperature */}
              <div className="bg-gray-900 rounded-xl p-3 text-center">
                <Thermometer size={14} className="mx-auto mb-1 text-gray-400" />
                <p className={`text-lg font-black ${tempColor}`}>
                  {live.temp !== null ? `${live.temp}°` : '—'}
                </p>
                {live.temp !== null && (
                  <div className="mt-1 h-1 bg-gray-700 rounded-full overflow-hidden">
                    <div className={`h-full rounded-full ${live.temp > 90 ? 'bg-red-500' : live.temp > 70 ? 'bg-orange-400' : 'bg-emerald-400'}`}
                      style={{ width: `${Math.min((live.temp / 120) * 100, 100)}%` }} />
                  </div>
                )}
                <p className="text-[9px] text-gray-500 mt-1">Engine</p>
              </div>

              {/* Fuel */}
              <div className="bg-gray-900 rounded-xl p-3 text-center">
                <Fuel size={14} className="mx-auto mb-1 text-gray-400" />
                <p className={`text-lg font-black ${fuelColor}`}>
                  {live.fuelLevel !== null ? `${live.fuelLevel}%` : '—'}
                </p>
                {live.fuelLevel !== null && (
                  <div className="mt-1 h-1 bg-gray-700 rounded-full overflow-hidden">
                    <div className={`h-full rounded-full ${live.fuelLevel < 15 ? 'bg-red-500' : live.fuelLevel < 35 ? 'bg-orange-400' : 'bg-emerald-400'}`}
                      style={{ width: `${live.fuelLevel}%` }} />
                  </div>
                )}
                <p className="text-[9px] text-gray-500 mt-1">Fuel</p>
              </div>

              {/* Speed */}
              <div className="bg-gray-900 rounded-xl p-3 text-center">
                <Activity size={14} className="mx-auto mb-1 text-gray-400" />
                <p className="text-lg font-black text-white">
                  {live.speed?.toFixed(0) ?? '0'}
                </p>
                <p className="text-[9px] text-gray-500 mt-1">km/h</p>
              </div>

              {/* Engine hours */}
              <div className="bg-gray-900 rounded-xl p-3 text-center">
                <Gauge size={14} className="mx-auto mb-1 text-gray-400" />
                <p className="text-lg font-black text-white">
                  {live.engineHours != null ? `${live.engineHours}` : '—'}
                </p>
                <p className="text-[9px] text-gray-500 mt-1">Eng.hrs</p>
              </div>
            </div>

            {/* Active alerts */}
            {live.alerts && live.alerts.length > 0 && (
              <div className="mt-3 space-y-1.5">
                {live.alerts.map((a, i) => (
                  <div key={i} className="flex items-start gap-2 bg-orange-500/15 border border-orange-500/30 rounded-xl px-3 py-2">
                    <AlertTriangle size={12} className="text-orange-400 mt-0.5 flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-[11px] font-semibold text-orange-300 capitalize">{a.type?.replace(/_/g,' ')}</p>
                      <p className="text-[10px] text-orange-400/80">{a.message}</p>
                    </div>
                    <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full flex-shrink-0
                      ${a.severity === 'critical' ? 'bg-red-500/25 text-red-400' : 'bg-orange-500/25 text-orange-400'}`}>
                      {a.severity}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <p className="text-[10px] text-gray-600 mt-3">
              Last signal: {new Date(live.timestamp).toLocaleTimeString('en-IN')}
            </p>
          </div>
        ) : (
          <div className="bg-gray-100 rounded-2xl p-4 text-center border border-dashed">
            <Zap size={24} className="mx-auto mb-2 text-gray-300" />
            <p className="text-sm text-gray-500">No live sensor data yet</p>
            <p className="text-xs text-gray-400 mt-1">
              Telemetry appears once machine is dispatched and IoT device is active
            </p>
          </div>
        )}

        {/* ── BOOKING INFO ── */}
        <div className="bg-white rounded-2xl shadow-sm border p-4">
          <div className="flex items-center gap-2 mb-3">
            <Truck size={15} className="text-gray-500" />
            <p className="font-bold text-sm text-gray-700">Booking Info</p>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <div>
              <p className="text-[11px] text-gray-400">Machine</p>
              <p className="font-semibold text-gray-800 text-xs">{booking.machine?.name || booking.machine_id?.slice(-10)}</p>
            </div>
            <div>
              <p className="text-[11px] text-gray-400">Type</p>
              <p className="font-semibold text-gray-800 text-xs capitalize">{booking.machine?.type?.replace(/_/g,' ') || '—'}</p>
            </div>
            <div>
              <p className="text-[11px] text-gray-400">Date</p>
              <p className="font-semibold text-gray-800 text-xs">
                {booking.scheduled_date ? new Date(booking.scheduled_date).toLocaleDateString('en-IN', { day:'numeric', month:'short' }) : '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-gray-400">Area</p>
              <p className="font-semibold text-gray-800 text-xs">{booking.acres_covered || '—'} acres</p>
            </div>
            <div>
              <p className="text-[11px] text-gray-400">Crop</p>
              <p className="font-semibold text-gray-800 text-xs capitalize">{booking.crop_type || '—'}</p>
            </div>
            <div>
              <p className="text-[11px] text-gray-400">Location</p>
              <p className="font-semibold text-gray-800 text-xs truncate">{booking.location || '—'}</p>
            </div>
          </div>
        </div>

        {/* ── STATUS TIMELINE ── */}
        <div className="bg-white rounded-2xl shadow-sm border p-4">
          <p className="font-bold text-sm text-gray-700 mb-4">Booking Progress</p>
          <div className="relative">
            {/* Vertical connector line */}
            <div className="absolute left-4 top-4 bottom-4 w-px bg-gray-200" />

            <div className="space-y-4">
              {TIMELINE.map((step, idx) => {
                const done    = idx <= statusIdx && statusIdx >= 0;
                const current = idx === statusIdx;
                const histEnt = history.find((h: any) => h.new_status === step.key);

                return (
                  <div key={step.key} className="flex items-start gap-3 relative">
                    {/* Circle */}
                    <div className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center text-sm flex-shrink-0 transition-all
                      ${done && !current ? 'bg-emerald-500 text-white shadow-sm'
                      : current ? 'bg-blue-500 text-white ring-4 ring-blue-100 shadow-md animate-pulse'
                      : 'bg-gray-100 text-gray-400'}`}>
                      {done && !current ? '✓' : step.icon}
                    </div>

                    {/* Content */}
                    <div className="flex-1 pt-1 pb-2 min-w-0">
                      <p className={`text-sm font-semibold ${done ? 'text-gray-800' : 'text-gray-400'}`}>
                        {step.label}
                      </p>
                      {histEnt && (
                        <p className="text-[11px] text-gray-400 mt-0.5">
                          {new Date(histEnt.created_at).toLocaleString('en-IN', {
                            day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
                          })}
                        </p>
                      )}
                      {histEnt?.reason && (
                        <p className="text-[11px] text-gray-500 mt-0.5 italic">"{histEnt.reason}"</p>
                      )}
                    </div>

                    {current && (
                      <span className="text-[10px] font-bold bg-blue-100 text-blue-600 px-2 py-0.5 rounded-full mt-1 flex-shrink-0">
                        Current
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* ── POST-COMPLETION ACTIONS ── */}
        {isCompleted && (
          <div className="space-y-3">
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
              <div className="flex items-center gap-2 mb-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                <p className="font-bold text-emerald-700 text-sm">Work Completed!</p>
              </div>
              <div className="space-y-2">
                <Link href={`/farmer/receipt/${bookingId}`}
                  className="flex items-center justify-between w-full py-2.5 px-3 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 transition-colors">
                  <span>📄 View Receipt + Work Proof</span>
                  <ChevronLeft className="w-4 h-4 rotate-180" />
                </Link>
                <Link href={`/farmer/review/${bookingId}`}
                  className="flex items-center justify-between w-full py-2.5 px-3 bg-amber-500 text-white rounded-xl text-sm font-semibold hover:bg-amber-600 transition-colors">
                  <span className="flex items-center gap-2"><Star className="w-4 h-4" /> Rate Your Experience</span>
                  <ChevronLeft className="w-4 h-4 rotate-180" />
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* ── REJECTED / CANCELLED ── */}
        {['cancelled', 'rejected'].includes(booking.status) && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-4">
            <div className="flex items-center gap-2 mb-1">
              <AlertTriangle className="w-4 h-4 text-red-600" />
              <p className="font-bold text-red-700 text-sm capitalize">Booking {booking.status}</p>
            </div>
            {history.find((h: any) => h.new_status === booking.status)?.reason && (
              <p className="text-xs text-red-600 mt-1">
                Reason: {history.find((h: any) => h.new_status === booking.status)?.reason}
              </p>
            )}
            <Link href="/farmer/book"
              className="mt-3 block w-full py-2.5 bg-red-600 text-white rounded-xl text-sm font-semibold text-center hover:bg-red-700 transition-colors">
              Book a New Machine
            </Link>
          </div>
        )}

        {/* ── COMPLAINT LINK (always visible for active/completed) ── */}
        {!['cancelled', 'rejected'].includes(booking.status || '') && (
          <div className="bg-white border rounded-2xl p-4">
            <p className="text-xs text-gray-500 mb-2">Having a problem with this booking?</p>
            <Link href="/farmer/complaints"
              className="flex items-center justify-between py-2 px-3 bg-red-50 border border-red-100 rounded-xl text-sm text-red-600 hover:bg-red-100 transition-colors">
              <span className="flex items-center gap-2">
                <AlertTriangle size={14} /> File a Complaint
              </span>
              <ChevronLeft className="w-3.5 h-3.5 rotate-180" />
            </Link>
          </div>
        )}

      </div>
    </div>
  );
}
