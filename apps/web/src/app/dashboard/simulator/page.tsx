'use client';

/**
 * IoT Machine Simulator — Admin Control Panel
 * =============================================
 * Lets an admin:
 *   1. Pick any machine from the fleet
 *   2. Choose a sensor state (Idle / Transit / Tilling / Overheat)
 *   3. Start/stop a live simulation loop (injects readings every 2s)
 *   4. Run a full automated booking demo (idle→transit→tilling→complete)
 *   5. See a live mini-graph of the vibration output
 *
 * All readings are injected via POST /api/v1/simulate/* which writes to
 * machineStates and emits Socket.io device_update events — identical to
 * real MQTT data. The receipt vibration graph, tracking page telemetry,
 * and admin dashboard map all update live.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import io from 'socket.io-client';
import {
  Play, Square, Zap, Thermometer, Activity, AlertTriangle,
  Gauge, RefreshCw, ChevronLeft, Radio, Clock, CheckCircle2,
  Fuel, Navigation
} from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
const WS  = process.env.NEXT_PUBLIC_WS_URL  || 'http://localhost:3001';

// ── State profiles ──────────────────────────────────────────────────────
const PROFILES = {
  idle: {
    label: 'Idle',
    icon: '⏸️',
    description: 'Engine on, stationary. Low vibration.',
    color: 'bg-gray-100 text-gray-700 border-gray-300',
    activeColor: 'bg-gray-700 text-white border-gray-700',
    vibRange: '0–10%',
    tempRange: '38–45°C',
    speedRange: '0 km/h',
  },
  transit: {
    label: 'Transit',
    icon: '🚛',
    description: 'Moving to field on road. Medium vibration.',
    color: 'bg-blue-50 text-blue-700 border-blue-200',
    activeColor: 'bg-blue-600 text-white border-blue-600',
    vibRange: '20–45%',
    tempRange: '50–60°C',
    speedRange: '15–35 km/h',
  },
  tilling: {
    label: 'Tilling',
    icon: '⚙️',
    description: 'Working in field. HIGH vibration — work verified.',
    color: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    activeColor: 'bg-emerald-600 text-white border-emerald-600',
    vibRange: '65–90%',
    tempRange: '65–75°C',
    speedRange: '2–5 km/h',
  },
  overheat: {
    label: 'Overheat',
    icon: '🔥',
    description: 'Working but engine temperature critical. Triggers alert.',
    color: 'bg-red-50 text-red-700 border-red-200',
    activeColor: 'bg-red-600 text-white border-red-600',
    vibRange: '65–90%',
    tempRange: '92–102°C ⚠️',
    speedRange: '1–3 km/h',
  },
} as const;

type Profile = keyof typeof PROFILES;

interface LiveReading {
  ts:   number;
  vib:  number;  // composite 0-100
  temp: number;
  speed:number;
}

// ── SVG mini-graph ────────────────────────────────────────────────────────
function MiniGraph({ readings, profile }: { readings: LiveReading[]; profile: Profile }) {
  if (readings.length < 2) return (
    <div className="h-20 flex items-center justify-center text-gray-400 text-xs">
      Waiting for data…
    </div>
  );

  const W = 300, H = 70;
  const pts = readings.slice(-40);
  const xs  = pts.map((_, i) => (i / (pts.length - 1)) * W);
  const ys  = pts.map(p => H - (p.vib / 100) * H);
  const path= pts.map((_, i) => `${i === 0 ? 'M' : 'L'}${xs[i].toFixed(1)},${ys[i].toFixed(1)}`).join(' ');
  const fill= `${path} L${W},${H} L0,${H} Z`;

  const color = profile === 'tilling' || profile === 'overheat' ? '#16a34a'
    : profile === 'transit' ? '#2563eb' : '#6b7280';

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-20">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.4" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {/* Zone lines */}
      <line x1="0" y1={H - H * 0.6} x2={W} y2={H - H * 0.6} stroke="#16a34a" strokeWidth="0.5" strokeDasharray="4,3" opacity="0.5" />
      <line x1="0" y1={H - H * 0.2} x2={W} y2={H - H * 0.2} stroke="#2563eb" strokeWidth="0.5" strokeDasharray="4,3" opacity="0.5" />
      <text x="2" y={H - H * 0.6 - 2} fontSize="7" fill="#16a34a" opacity="0.8">Tilling zone</text>
      {/* Fill + line */}
      <path d={fill} fill="url(#g)" />
      <path d={path} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" />
      {/* Latest dot */}
      <circle cx={xs[xs.length - 1]} cy={ys[ys.length - 1]} r="3" fill={color} />
    </svg>
  );
}

// ── Main page ────────────────────────────────────────────────────────────
export default function SimulatorPage() {
  const router = useRouter();

  const [machines,      setMachines]      = useState<any[]>([]);
  const [bookings,      setBookings]      = useState<any[]>([]);
  const [selMachine,    setSelMachine]    = useState('');
  const [selBooking,    setSelBooking]    = useState('');
  const [profile,       setProfile]       = useState<Profile>('tilling');
  const [running,       setRunning]       = useState<string[]>([]);
  const [liveData,      setLiveData]      = useState<Record<string, LiveReading[]>>({});
  const [latestReading, setLatestReading] = useState<Record<string, any>>({});
  const [demoActive,    setDemoActive]    = useState<string | null>(null);
  const [demoPhase,     setDemoPhase]     = useState('');
  const [demoSecs,      setDemoSecs]      = useState(30); // configurable duration
  const [demoElapsed,   setDemoElapsed]   = useState(0);
  const [msg,           setMsg]           = useState<{ text: string; ok: boolean } | null>(null);
  const socketRef = useRef<any>(null);
  const demoTimerRef = useRef<NodeJS.Timeout | null>(null);

  const toast = (text: string, ok = true) => { setMsg({ text, ok }); setTimeout(() => setMsg(null), 4000); };

  // ── Fetch machines + pending bookings ────────────────────────────────
  useEffect(() => {
    fetch(`${API}/api/v1/machines?limit=100`)
      .then(r => r.json()).then(d => setMachines(Array.isArray(d) ? d : [])).catch(() => {});
    fetch(`${API}/api/v1/bookings?limit=50`)
      .then(r => r.json()).then(d => setBookings(Array.isArray(d) ? d : [])).catch(() => {});
    fetchRunning();
  }, []);

  const fetchRunning = async () => {
    const r = await fetch(`${API}/api/v1/simulate/running`).catch(() => null);
    if (r?.ok) { const d = await r.json(); setRunning(d.running || []); }
  };

  // ── Socket.io: receive live readings ─────────────────────────────────
  useEffect((): (() => void) => {
    const socket = io(WS, { transports: ['websocket', 'polling'] });
    socketRef.current = socket;

    socket.on('device_update', (data: any) => {
      if (!data.id) return;
      const vib = data.vibration
        ? Math.min(Math.round(Math.sqrt(data.vibration.x**2 + data.vibration.y**2 + data.vibration.z**2) * 50), 100)
        : 0;
      const pt: LiveReading = { ts: data.timestamp || Date.now(), vib, temp: data.temp || 0, speed: data.speed || 0 };

      setLiveData(prev => {
        const existing = prev[data.id] || [];
        return { ...prev, [data.id]: [...existing.slice(-60), pt] };
      });
      setLatestReading(prev => ({ ...prev, [data.id]: data }));
    });

    // Booking status updates for demo phase display
    socket.on('booking_update', (data: any) => {
      if (data.id === demoActive) {
        const phases: Record<string, string> = {
          dispatched: '🚛 Phase 1: Machine dispatched…',
          arrived:    '📍 Phase 2: Machine arrived at field…',
          in_progress:'⚙️ Phase 3: Tilling in progress…',
          completed:  '✅ Demo complete!',
        };
        if (phases[data.status]) setDemoPhase(phases[data.status]);
        if (data.status === 'completed') { setDemoActive(null); }
      }
    });

    return () => socket.disconnect();
  }, [demoActive]);

  // ── Start simulation loop ─────────────────────────────────────────────
  const startSim = async () => {
    if (!selMachine) { toast('Select a machine first', false); return; }
    const m = machines.find(m => m.id === selMachine || m.device_id === selMachine);
    const deviceId = m?.device_id || selMachine;

    const r = await fetch(`${API}/api/v1/simulate/start/${deviceId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile, interval_ms: 2000 }),
    });
    if (r.ok) {
      await fetchRunning();
      toast(`▶ ${PROFILES[profile].label} simulation started for ${m?.name || deviceId}`);
    } else {
      toast('Failed to start simulation', false);
    }
  };

  // ── Stop simulation loop ──────────────────────────────────────────────
  const stopSim = async (deviceId?: string) => {
    const target = deviceId || (() => {
      const m = machines.find(m => m.id === selMachine || m.device_id === selMachine);
      return m?.device_id || selMachine;
    })();
    await fetch(`${API}/api/v1/simulate/stop/${target}`, { method: 'POST' });
    await fetchRunning();
    toast(`⏹ Simulation stopped`);
  };

  // ── One-shot inject ───────────────────────────────────────────────────
  const pushOne = async () => {
    if (!selMachine) { toast('Select a machine first', false); return; }
    const m = machines.find(m => m.id === selMachine || m.device_id === selMachine);
    const deviceId = m?.device_id || selMachine;
    await fetch(`${API}/api/v1/simulate/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ machine_id: deviceId, profile }),
    });
    toast('📡 Single reading injected');
  };

  // ── Full booking demo ─────────────────────────────────────────────────
  const startBookingDemo = async () => {
    if (!selBooking) { toast('Select a booking first', false); return; }
    const r = await fetch(`${API}/api/v1/simulate/booking/${selBooking}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ duration_s: demoSecs }),
    });
    if (r.ok) {
      setDemoActive(selBooking);
      setDemoElapsed(0);
      setDemoPhase('🚛 Phase 1: Machine dispatched…');
      toast(`🎬 Demo started — ${demoSecs}s total`);
      // Countdown timer
      if (demoTimerRef.current) clearInterval(demoTimerRef.current);
      demoTimerRef.current = setInterval(() => {
        setDemoElapsed(prev => {
          if (prev >= demoSecs - 1) {
            clearInterval(demoTimerRef.current!);
            return demoSecs;
          }
          return prev + 1;
        });
      }, 1000);
    } else {
      toast('Failed to start demo', false);
    }
  };

  const selectedMachineName = machines.find(m => m.id === selMachine || m.device_id === selMachine)?.name || '';
  const selDeviceId = machines.find(m => m.id === selMachine || m.device_id === selMachine)?.device_id || selMachine;
  const isRunning = running.includes(selDeviceId);
  const liveReadings = liveData[selDeviceId] || [];
  const latest = latestReading[selDeviceId];

  const pendingBookings = bookings.filter(b =>
    ['pending','approved','confirmed','dispatched','arrived','in_progress'].includes(b.status)
  );

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-gray-900 text-white px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push('/dashboard')} className="p-2 hover:bg-white/10 rounded-lg">
            <ChevronLeft size={18} />
          </button>
          <div>
            <h1 className="font-black text-lg flex items-center gap-2">
              <Radio size={18} className="text-emerald-400" /> IoT Machine Simulator
            </h1>
            <p className="text-gray-400 text-xs">Inject live sensor data · Populate vibration graph · Demo full booking flow</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {running.length > 0 && (
            <span className="text-xs bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-2 py-1 rounded-full flex items-center gap-1">
              <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-pulse" />
              {running.length} running
            </span>
          )}
          <button onClick={fetchRunning} className="p-2 hover:bg-white/10 rounded-lg">
            <RefreshCw size={14} className="text-gray-400" />
          </button>
        </div>
      </div>

      {/* Toast */}
      {msg && (
        <div className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-semibold flex items-center gap-2
          ${msg.ok ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'}`}>
          {msg.ok ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
          {msg.text}
        </div>
      )}

      <div className="max-w-5xl mx-auto px-4 py-6 grid grid-cols-1 md:grid-cols-2 gap-6">

        {/* ── LEFT COLUMN: Machine + Profile ── */}
        <div className="space-y-5">

          {/* Machine selector */}
          <div className="bg-white rounded-2xl border p-5">
            <p className="font-bold text-gray-700 text-sm mb-3 flex items-center gap-2">
              <Gauge size={15} className="text-blue-500" /> Select Machine
            </p>
            <select value={selMachine} onChange={e => setSelMachine(e.target.value)}
              className="w-full border rounded-xl px-3 py-2.5 text-sm outline-none focus:border-blue-400 bg-white">
              <option value="">Choose a machine…</option>
              {machines.map(m => (
                <option key={m.id} value={m.id}>
                  {m.name} · {m.district}, {m.state} {m.device_id ? `· ${m.device_id}` : ''}
                </option>
              ))}
            </select>
            {selMachine && (
              <div className={`mt-2 flex items-center gap-2 text-xs px-2 py-1 rounded-lg ${isRunning ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-50 text-gray-500'}`}>
                <span className={`w-2 h-2 rounded-full ${isRunning ? 'bg-emerald-500 animate-pulse' : 'bg-gray-300'}`} />
                {isRunning ? `Simulating (${selDeviceId})` : 'Not simulating'}
              </div>
            )}
          </div>

          {/* State profile selector */}
          <div className="bg-white rounded-2xl border p-5">
            <p className="font-bold text-gray-700 text-sm mb-3 flex items-center gap-2">
              <Activity size={15} className="text-purple-500" /> Sensor Profile
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(Object.entries(PROFILES) as [Profile, typeof PROFILES[Profile]][]).map(([key, p]) => (
                <button key={key} onClick={() => setProfile(key)}
                  className={`text-left p-3 rounded-xl border-2 transition-all ${profile === key ? p.activeColor : p.color}`}>
                  <div className="text-xl mb-1">{p.icon}</div>
                  <div className="font-bold text-sm">{p.label}</div>
                  <div className="text-[10px] opacity-80 mt-0.5">{p.description}</div>
                </button>
              ))}
            </div>

            {/* Profile specs */}
            <div className="mt-3 bg-gray-50 rounded-xl p-3 grid grid-cols-3 gap-2 text-center text-xs">
              {[
                { icon: <Zap size={11} />, label: 'Vibration', val: PROFILES[profile].vibRange },
                { icon: <Thermometer size={11} />, label: 'Temp', val: PROFILES[profile].tempRange },
                { icon: <Activity size={11} />, label: 'Speed', val: PROFILES[profile].speedRange },
              ].map(s => (
                <div key={s.label}>
                  <div className="flex items-center justify-center gap-0.5 text-gray-400 mb-0.5">{s.icon} {s.label}</div>
                  <div className="font-semibold text-gray-700">{s.val}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Control buttons */}
          <div className="bg-white rounded-2xl border p-5 space-y-3">
            <p className="font-bold text-gray-700 text-sm flex items-center gap-2">
              <Play size={15} className="text-emerald-500" /> Controls
            </p>

            <div className="grid grid-cols-3 gap-2">
              {/* Start loop */}
              <button onClick={startSim} disabled={!selMachine || isRunning}
                className="col-span-1 py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 transition-colors">
                <Play size={14} /> Start
              </button>

              {/* Stop loop */}
              <button onClick={() => stopSim()} disabled={!selMachine || !isRunning}
                className="col-span-1 py-3 bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 transition-colors">
                <Square size={14} /> Stop
              </button>

              {/* One-shot */}
              <button onClick={pushOne} disabled={!selMachine}
                className="col-span-1 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 transition-colors">
                <Zap size={14} /> Push 1
              </button>
            </div>

            <p className="text-[11px] text-gray-400">
              <strong>Start</strong> — continuous loop every 2s &nbsp;·&nbsp;
              <strong>Stop</strong> — halt loop &nbsp;·&nbsp;
              <strong>Push 1</strong> — single inject
            </p>

            {/* Stop all */}
            {running.length > 0 && (
              <button onClick={async () => { await Promise.all(running.map(id => fetch(`${API}/api/v1/simulate/stop/${id}`, { method: 'POST' }))); fetchRunning(); toast('All simulations stopped'); }}
                className="w-full py-2 bg-gray-800 hover:bg-gray-900 text-white rounded-xl text-xs font-semibold transition-colors">
                ⏹ Stop All Running Simulations ({running.length})
              </button>
            )}
          </div>
        </div>

        {/* ── RIGHT COLUMN: Live Graph + Booking Demo ── */}
        <div className="space-y-5">

          {/* Live graph */}
          <div className="bg-gray-950 rounded-2xl p-5 text-white">
            <div className="flex items-center justify-between mb-3">
              <p className="font-bold text-sm text-emerald-400 flex items-center gap-2">
                <Activity size={14} /> Live Vibration Output
              </p>
              {latest && (
                <span className="text-[10px] text-gray-500">
                  {new Date(latest.timestamp).toLocaleTimeString('en-IN')}
                </span>
              )}
            </div>

            <MiniGraph readings={liveReadings} profile={profile} />

            {/* Telemetry strip */}
            {latest ? (
              <div className="grid grid-cols-4 gap-2 mt-3">
                {[
                  {
                    icon: <Zap size={12} />,
                    label: 'Vibration',
                    val: liveReadings.length ? `${liveReadings[liveReadings.length - 1].vib}%` : '—',
                    color: liveReadings[liveReadings.length - 1]?.vib >= 60 ? 'text-emerald-400'
                         : liveReadings[liveReadings.length - 1]?.vib >= 20 ? 'text-blue-400' : 'text-gray-400',
                  },
                  {
                    icon: <Thermometer size={12} />,
                    label: 'Temp',
                    val: `${latest.temp}°C`,
                    color: latest.temp > 90 ? 'text-red-400' : latest.temp > 70 ? 'text-orange-400' : 'text-emerald-400',
                  },
                  {
                    icon: <Activity size={12} />,
                    label: 'Speed',
                    val: `${latest.speed} km/h`,
                    color: 'text-white',
                  },
                  {
                    icon: <Fuel size={12} />,
                    label: 'Fuel',
                    val: `${latest.fuelLevel || '—'}%`,
                    color: (latest.fuelLevel || 100) < 20 ? 'text-red-400' : 'text-emerald-400',
                  },
                ].map(s => (
                  <div key={s.label} className="bg-gray-900 rounded-xl p-2.5 text-center">
                    <div className="text-gray-500 flex items-center justify-center mb-0.5">{s.icon}</div>
                    <div className={`font-black text-sm ${s.color}`}>{s.val}</div>
                    <div className="text-[9px] text-gray-500">{s.label}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-4 text-gray-600 text-xs">
                Start a simulation to see live telemetry
              </div>
            )}

            {/* Alert badges */}
            {latest?.alerts?.length > 0 && (
              <div className="mt-2 space-y-1">
                {latest.alerts.map((a: any, i: number) => (
                  <div key={i} className="flex items-center gap-2 bg-orange-500/10 border border-orange-500/20 rounded-lg px-2.5 py-1.5 text-xs">
                    <AlertTriangle size={10} className="text-orange-400" />
                    <span className="text-orange-300">{a.message}</span>
                    <span className={`ml-auto text-[9px] font-bold px-1 py-0.5 rounded ${a.severity === 'critical' ? 'bg-red-500/20 text-red-400' : 'bg-orange-500/20 text-orange-400'}`}>
                      {a.severity}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Full booking demo */}
          <div className="bg-white rounded-2xl border p-5">
            <p className="font-bold text-gray-700 text-sm mb-1 flex items-center gap-2">
              <Clock size={15} className="text-amber-500" /> Full Booking Demo
            </p>
            <p className="text-xs text-gray-400 mb-3">
              Runs a full work cycle for a booking: dispatched → arrived → tilling → completed.
              The vibration graph on the farmer receipt updates every 5 seconds.
            </p>

            {/* Duration picker */}
            <div className="mb-3">
              <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-1.5">
                Demo Duration
              </label>
              <div className="flex gap-2 flex-wrap">
                {[10, 20, 30, 60, 120].map(s => (
                  <button key={s} onClick={() => setDemoSecs(s)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors
                      ${demoSecs === s ? 'bg-amber-500 text-white border-amber-500' : 'bg-gray-50 text-gray-600 border-gray-200 hover:border-amber-400'}`}>
                    {s < 60 ? `${s}s` : `${s/60}min`}
                  </button>
                ))}
                <div className="flex items-center gap-1.5 bg-gray-50 border border-gray-200 rounded-xl px-2">
                  <input type="number" min={10} max={300} value={demoSecs}
                    onChange={e => setDemoSecs(Math.max(10, Math.min(300, parseInt(e.target.value)||30)))}
                    className="w-14 text-xs bg-transparent outline-none text-gray-700 font-bold"/>
                  <span className="text-xs text-gray-400">s</span>
                </div>
              </div>
            </div>

            <select value={selBooking} onChange={e => setSelBooking(e.target.value)}
              className="w-full border rounded-xl px-3 py-2.5 text-sm outline-none focus:border-amber-400 bg-white mb-3">
              <option value="">Choose a booking to demo…</option>
              {pendingBookings.map(b => (
                <option key={b.id} value={b.id}>
                  {b.id.slice(-8)} · {(b.farmer?.full_name || b.farmer_name || 'Farmer')} · {b.machine?.name || b.machine_id?.slice(-8)} · {b.status}
                </option>
              ))}
            </select>

            {demoActive ? (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                <div className="flex items-center justify-between mb-2">
                  <div className="font-semibold text-amber-700 text-sm flex items-center gap-2">
                    <div className="w-3 h-3 border-2 border-amber-600 border-t-transparent rounded-full animate-spin" />
                    Demo Running
                  </div>
                  <span className="text-xs font-mono text-amber-600">{demoElapsed}s / {demoSecs}s</span>
                </div>
                {/* Progress bar */}
                <div className="h-2 bg-amber-100 rounded-full overflow-hidden mb-2">
                  <div className="h-full bg-amber-500 rounded-full transition-all duration-1000"
                    style={{ width: `${Math.min((demoElapsed / demoSecs) * 100, 100)}%` }} />
                </div>
                <p className="text-amber-600 text-xs">{demoPhase}</p>
                <p className="text-amber-500 text-[10px] mt-1">
                  Booking: #{demoActive.slice(-8)} · Receipt graph updates every 5s
                </p>
              </div>
            ) : (
              <button onClick={startBookingDemo} disabled={!selBooking}
                className="w-full py-3 bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-colors">
                <Play size={16} /> Run Demo ({demoSecs}s)
              </button>
            )}

            <div className="mt-3 grid grid-cols-4 gap-1 text-center text-[10px] text-gray-400">
              {[
                { icon: '📋', label: '0s',                              desc: 'Pending' },
                { icon: '🚛', label: `${Math.round(demoSecs*0.15)}s`,   desc: 'Dispatched' },
                { icon: '⚙️', label: `${Math.round(demoSecs*0.35)}s`,   desc: 'Tilling' },
                { icon: '✅', label: `${demoSecs}s`,                    desc: 'Complete' },
              ].map(s => (
                <div key={s.label} className="bg-gray-50 rounded-lg p-1.5">
                  <div className="text-base">{s.icon}</div>
                  <div className="font-semibold text-gray-600">{s.label}</div>
                  <div>{s.desc}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Active simulations */}
          {running.length > 0 && (
            <div className="bg-white rounded-2xl border p-5">
              <p className="font-bold text-gray-700 text-sm mb-3 flex items-center gap-2">
                <Radio size={14} className="text-emerald-500" /> Active Loops
              </p>
              <div className="space-y-2">
                {running.map(id => {
                  const m = machines.find(m => m.device_id === id);
                  return (
                    <div key={id} className="flex items-center justify-between bg-emerald-50 border border-emerald-100 rounded-xl px-3 py-2.5">
                      <div>
                        <p className="text-sm font-semibold text-emerald-800">{m?.name || id}</p>
                        <p className="text-[11px] text-emerald-600 font-mono">{id}</p>
                      </div>
                      <button onClick={() => stopSim(id)}
                        className="p-1.5 bg-red-100 hover:bg-red-200 rounded-lg transition-colors">
                        <Square size={12} className="text-red-600" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
