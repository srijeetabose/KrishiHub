'use client'

import { useState, useEffect } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { useSocket } from '@/hooks/use-socket'
import {
  ArrowLeft, Thermometer, MapPin, Gauge,
  AlertTriangle, Clock, Vibrate, Play, Square, Zap
} from 'lucide-react'
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, AreaChart, Area
} from 'recharts'

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'

interface HistoryPoint { time: string; temp: number; speed: number; vibration: number }

export default function MachineDetailPage() {
  const params    = useParams()
  const machineId = params.id as string
  const { machines, connected } = useSocket()

  const [history,        setHistory]        = useState<HistoryPoint[]>([])
  const [lastTimestamp,  setLastTimestamp]  = useState<number>(0)
  const [dbMachine,      setDbMachine]      = useState<any>(null)
  const [simRunning,     setSimRunning]     = useState(false)
  const [simProfile,     setSimProfile]     = useState<'idle'|'transit'|'tilling'|'overheat'>('tilling')
  const [simMsg,         setSimMsg]         = useState('')

  const socketMachine = machines.find(m => m.id === machineId)

  // Build machine object: live socket data OR DB fallback
  const machine = socketMachine ?? (dbMachine ? {
    id:          dbMachine.device_id || dbMachine.id,
    temp:        dbMachine.realtime?.temp        ?? 0,
    speed:       dbMachine.realtime?.speed       ?? 0,
    fuelLevel:   dbMachine.realtime?.fuelLevel   ?? null,
    engineHours: dbMachine.realtime?.engineHours ?? null,
    vibration:   dbMachine.realtime?.vibration   ?? { x: 0, y: 0, z: 0 },
    gps:         dbMachine.realtime?.gps         ?? dbMachine.coords ?? null,
    state:       dbMachine.realtime?.state       ?? (dbMachine.status === 'available' ? 'idle' : 'off'),
    alerts:      dbMachine.realtime?.alerts      ?? [],
    timestamp:   dbMachine.realtime?.timestamp   ?? Date.now(),
    name:        dbMachine.name,
    type:        dbMachine.type,
    model:       dbMachine.model,
    district:    dbMachine.district,
    stateStr:    dbMachine.state,
    pricing:     dbMachine.machine_pricing?.[0] ?? null,
  } : null)

  // DB fallback when socket doesn't have this machine yet
  useEffect(() => {
    if (socketMachine) return
    fetch(`${API}/api/v1/machines/${machineId}`)
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d) setDbMachine(d) })
      .catch(() => {})
  }, [machineId, socketMachine])

  // Check active sim loops
  useEffect(() => {
    fetch(`${API}/api/v1/simulate/running`)
      .then(r => r.ok ? r.json() : { running: [] })
      .then(d => setSimRunning((d.running || []).includes(machineId)))
      .catch(() => {})
  }, [machineId])

  // History chart data
  useEffect(() => {
    if (!machine || machine.timestamp === lastTimestamp) return
    setLastTimestamp(machine.timestamp)
    const vib = Math.sqrt(
      (machine.vibration?.x || 0) ** 2 +
      (machine.vibration?.y || 0) ** 2 +
      (machine.vibration?.z || 0) ** 2
    )
    setHistory(prev => [...prev, {
      time:      new Date().toLocaleTimeString().slice(0, 5),
      temp:      machine.temp,
      speed:     machine.speed,
      vibration: vib,
    }].slice(-30))
  }, [machine?.timestamp])

  const startSim = async () => {
    const r = await fetch(`${API}/api/v1/simulate/start/${machineId}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile: simProfile, interval_ms: 2000 }),
    })
    if (r.ok) { setSimRunning(true); setSimMsg(`▶ ${simProfile} started`) }
  }
  const stopSim = async () => {
    await fetch(`${API}/api/v1/simulate/stop/${machineId}`, { method: 'POST' })
    setSimRunning(false); setSimMsg('⏹ Stopped')
  }

  const stateColor = (s: string) =>
    ({ active: 'bg-green-500', idle: 'bg-yellow-500', off: 'bg-gray-500', overheat: 'bg-red-500' }[s] ?? 'bg-gray-500')
  const stateLabel = (s: string) =>
    ({ active: 'Active', idle: 'Idle', off: 'Offline', overheat: 'Overheating!' }[s] ?? s)

  if (!machine) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-[60vh]">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto" />
          <p className="mt-4 text-muted-foreground">
            {connected ? `Loading ${machineId}…` : 'Connecting…'}
          </p>
          <Link href="/dashboard/machines" className="mt-4 text-primary hover:underline inline-block">
            ← Back to Machines
          </Link>
        </div>
      </div>
    )
  }

  const vibMag    = Math.sqrt((machine.vibration?.x||0)**2+(machine.vibration?.y||0)**2+(machine.vibration?.z||0)**2).toFixed(4)
  const dispName  = (machine as any).name || machineId

  return (
    <div className="p-6 space-y-6">

      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div className="flex items-center gap-4">
          <Link href="/dashboard/machines" className="p-2 hover:bg-muted rounded-lg">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl font-bold">{dispName}</h1>
              <span className={`px-3 py-1 rounded-full text-white text-sm ${stateColor(machine.state)}`}>
                {stateLabel(machine.state)}
              </span>
              {!socketMachine && (
                <span className="text-xs text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">DB data</span>
              )}
            </div>
            <p className="text-muted-foreground text-sm mt-0.5 capitalize">
              {(machine as any).type?.replace(/_/g,' ')}
              {(machine as any).district ? ` · ${(machine as any).district}` : ''}
              {(machine as any).model    ? ` · ${(machine as any).model}`    : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className={`w-3 h-3 rounded-full ${connected ? 'bg-green-500 animate-pulse' : 'bg-red-500'}`} />
          <span className="text-sm text-muted-foreground">{connected ? 'Live' : 'Disconnected'}</span>
        </div>
      </div>

      {/* Alerts */}
      {machine.alerts && machine.alerts.length > 0 && (
        <div className="bg-red-50 border border-red-300 rounded-xl p-4">
          <div className="flex items-center gap-2 text-red-700 font-semibold mb-1">
            <AlertTriangle className="w-5 h-5" /> Active Alerts
          </div>
          {machine.alerts.map((a: any, i: number) => (
            <p key={i} className="text-red-600 text-sm">• {a.message}</p>
          ))}
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { icon: <Thermometer className="w-5 h-5 text-orange-600"/>, bg:'bg-orange-100', val:`${machine.temp?.toFixed(1)}°C`,       label:'Temperature' },
          { icon: <Gauge        className="w-5 h-5 text-blue-600"  />, bg:'bg-blue-100',  val:`${machine.speed?.toFixed(1)} km/h`,    label:'Speed'       },
          { icon: <Vibrate      className="w-5 h-5 text-purple-600"/>, bg:'bg-purple-100', val:vibMag,                                label:'Vibration'   },
          { icon: <MapPin       className="w-5 h-5 text-green-600" />, bg:'bg-green-100',
            val: machine.gps?.lat ? `${machine.gps.lat.toFixed(4)}, ${machine.gps.lng.toFixed(4)}` : '—',
            label:'GPS' },
        ].map(c => (
          <div key={c.label} className="bg-card rounded-xl border p-4">
            <div className="flex items-center gap-3">
              <div className={`p-2 rounded-lg ${c.bg}`}>{c.icon}</div>
              <div>
                <p className="text-xl font-bold leading-tight">{c.val}</p>
                <p className="text-xs text-muted-foreground">{c.label}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Simulator panel */}
      <div className="bg-gray-950 text-white rounded-2xl p-5">
        <p className="font-bold text-emerald-400 text-sm mb-3 flex items-center gap-2">
          <Zap size={15}/> Inject Live Sensor Data
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex gap-2 flex-wrap">
            {(['idle','transit','tilling','overheat'] as const).map(p => (
              <button key={p} onClick={() => setSimProfile(p)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold capitalize transition-colors border
                  ${simProfile===p ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-gray-800 text-gray-300 border-gray-700 hover:border-emerald-500'}`}>
                {p==='idle'?'⏸ Idle':p==='transit'?'🚛 Transit':p==='tilling'?'⚙️ Tilling':'🔥 Overheat'}
              </button>
            ))}
          </div>
          {simRunning
            ? <button onClick={stopSim} className="flex items-center gap-1.5 px-4 py-2 bg-red-600 hover:bg-red-700 rounded-xl text-sm font-bold">
                <Square size={14}/> Stop
              </button>
            : <button onClick={startSim} className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 rounded-xl text-sm font-bold">
                <Play size={14}/> Start Loop
              </button>
          }
        </div>
        {simMsg && <p className="text-xs text-emerald-400 mt-2">{simMsg}</p>}
        <p className="text-xs text-gray-500 mt-2">
          Broadcasts every 2s · updates dashboard map and farmer receipt vibration graph
        </p>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-card rounded-xl border p-4">
          <h3 className="font-semibold mb-4 flex items-center gap-2">
            <Thermometer className="w-4 h-4"/> Temperature History
          </h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={history}>
                <CartesianGrid strokeDasharray="3 3"/>
                <XAxis dataKey="time" tick={{ fontSize:10 }}/>
                <YAxis domain={[30,120]}/>
                <Tooltip/>
                <Area type="monotone" dataKey="temp" stroke="#f97316" fill="#fed7aa" name="Temp (°C)"/>
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="bg-card rounded-xl border p-4">
          <h3 className="font-semibold mb-4 flex items-center gap-2">
            <Gauge className="w-4 h-4"/> Speed History
          </h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={history}>
                <CartesianGrid strokeDasharray="3 3"/>
                <XAxis dataKey="time" tick={{ fontSize:10 }}/>
                <YAxis domain={[0,35]}/>
                <Tooltip/>
                <Line type="monotone" dataKey="speed" stroke="#3b82f6" strokeWidth={2} dot={false} name="Speed (km/h)"/>
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Vibration */}
      <div className="bg-card rounded-xl border p-4">
        <h3 className="font-semibold mb-4 flex items-center gap-2">
          <Vibrate className="w-4 h-4"/> Vibration Analysis
        </h3>
        <div className="grid grid-cols-3 gap-4 mb-4">
          {([['X', machine.vibration?.x, 'text-red-500'], ['Y', machine.vibration?.y, 'text-green-500'], ['Z', machine.vibration?.z, 'text-blue-500']] as [string,number|undefined,string][])
            .map(([ax, val, col]) => (
              <div key={ax} className="text-center p-4 bg-muted rounded-xl">
                <p className={`text-3xl font-bold ${col}`}>{(val??0).toFixed(3)}</p>
                <p className="text-sm text-muted-foreground">{ax}-Axis</p>
              </div>
            ))}
        </div>
        <div className="h-48">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={history}>
              <CartesianGrid strokeDasharray="3 3"/>
              <XAxis dataKey="time" tick={{ fontSize:10 }}/>
              <YAxis/>
              <Tooltip/>
              <Line type="monotone" dataKey="vibration" stroke="#8b5cf6" strokeWidth={2} dot={false} name="Magnitude"/>
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="text-center text-sm text-muted-foreground">
        <Clock className="w-4 h-4 inline mr-1"/>
        Last update: {new Date(machine.timestamp).toLocaleString()}
      </div>
    </div>
  )
}
