'use client'

/**
 * Live Reports — Command Centre
 * ================================
 * Designed for a district officer / fleet manager who opens this every morning.
 *
 * Sections:
 *  1. Alert bar — machines that need attention RIGHT NOW
 *  2. Fleet health scorecard — utilisation, burning risk, compliance
 *  3. Bookings needing action today
 *  4. Machine activity heat-map over time
 *  5. Full machine table with inline actions
 *  6. Export report
 */

'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { useSocket } from '@/hooks/use-socket'
import {
  FileText, Download, RefreshCcw, AlertTriangle, CheckCircle2,
  Tractor, Thermometer, Fuel, Activity, Clock, TrendingUp,
  MapPin, Zap, Eye, ChevronRight, XCircle, Bell, Flame,
  Navigation, Gauge, Users, Leaf
} from 'lucide-react'
import {
  AreaChart, Area, LineChart, Line, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend
} from 'recharts'

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'

interface Snap {
  time: string
  active: number
  idle: number
  alerts: number
  avgTemp: number
}

export default function LiveReportsPage() {
  const { machines, stats, connected } = useSocket()
  const [bookings,  setBookings]  = useState<any[]>([])
  const [history,   setHistory]   = useState<Snap[]>([])
  const [lastSnap,  setLastSnap]  = useState(0)
  const [loading,   setLoading]   = useState(false)
  const [adminId,   setAdminId]   = useState('admin')

  // Load bookings needing action
  const loadBookings = useCallback(async () => {
    setLoading(true)
    try {
      const r = await fetch(`${API}/api/v1/bookings?limit=50`)
      if (r.ok) setBookings(await r.json())
    } catch {}
    setLoading(false)
  }, [])

  useEffect(() => {
    try { const u = JSON.parse(localStorage.getItem('krishihub_user') || '{}'); setAdminId(u.id || 'admin') } catch {}
    loadBookings()
    const t = setInterval(loadBookings, 30000)
    return () => clearInterval(t)
  }, [loadBookings])

  // Snapshot history every 5s
  useEffect(() => {
    const now = Date.now()
    if (machines.length > 0 && now - lastSnap > 5000) {
      setLastSnap(now)
      setHistory(prev => [...prev, {
        time: new Date().toLocaleTimeString('en-IN').slice(0, 5),
        active: stats.activeMachines,
        idle:   stats.idleMachines,
        alerts: stats.alertCount,
        avgTemp: stats.avgTemperature,
      }].slice(-60))
    }
  }, [stats.activeMachines, stats.alertCount, machines.length, lastSnap])

  // Derived
  const alertMachines   = machines.filter(m => m.alerts?.length > 0)
  const overheatMachines= machines.filter(m => m.temp > 90)
  const lowFuelMachines = machines.filter(m => (m as any).fuelLevel != null && (m as any).fuelLevel < 20)
  const fleetEff        = machines.length > 0 ? Math.round((stats.activeMachines / machines.length) * 100) : 0
  const pendingBookings = bookings.filter(b => ['pending','pending_admin_approval'].includes(b.status))
  const activeBookings  = bookings.filter(b => ['dispatched','arrived','in_progress'].includes(b.status))
  const totalAcres      = bookings.filter(b => b.status === 'completed').reduce((s, b) => s + (b.acres_covered || 0), 0)
  const statusDist      = [
    { name: 'Active',  value: stats.activeMachines,  color: '#22c55e' },
    { name: 'Idle',    value: stats.idleMachines,     color: '#f59e0b' },
    { name: 'Alerts',  value: stats.alertCount,       color: '#ef4444' },
    { name: 'Offline', value: stats.offlineMachines,  color: '#6b7280' },
  ].filter(d => d.value > 0)

  // Advance booking status
  const advance = async (bookingId: string, status: string) => {
    await fetch(`${API}/api/v1/bookings/${bookingId}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, changed_by: adminId, reason: 'Actioned from Live Reports' }),
    })
    loadBookings()
  }

  // Export
  const exportReport = () => {
    const d = {
      generatedAt: new Date().toISOString(),
      fleet: { total: machines.length, active: stats.activeMachines, idle: stats.idleMachines, alerts: stats.alertCount, efficiency: `${fleetEff}%` },
      criticalAlerts: alertMachines.map(m => ({ id: m.id, name: (m as any).name, temp: m.temp, alerts: m.alerts })),
      bookings: { pending: pendingBookings.length, active: activeBookings.length, totalAcresCovered: totalAcres },
      machines: machines.map(m => ({ id: m.id, name: (m as any).name, state: m.state, temp: m.temp, speed: m.speed, fuel: (m as any).fuelLevel })),
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }))
    a.download = `krishihub-report-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
  }

  return (
    <div className="min-h-screen bg-gray-50">

      {/* ── Dark header ── */}
      <div className="bg-gray-900 text-white px-6 py-5">
        <div className="max-w-7xl mx-auto flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-2xl font-black flex items-center gap-2">
              <FileText className="w-6 h-6 text-blue-400" /> Live Command Report
            </h1>
            <p className="text-gray-400 text-sm mt-0.5">
              {new Date().toLocaleDateString('en-IN', { weekday:'long', day:'numeric', month:'long', year:'numeric' })}
              {' · '}{machines.length} machines · <span className={connected ? 'text-green-400' : 'text-red-400'}>{connected ? '● Live' : '○ Offline'}</span>
            </p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => { loadBookings() }} disabled={loading}
              className="flex items-center gap-2 px-3 py-2 bg-gray-700 hover:bg-gray-600 rounded-lg text-sm transition-colors">
              <RefreshCcw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button onClick={exportReport}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-lg text-sm font-semibold transition-colors">
              <Download className="w-4 h-4" /> Export Report
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-6 space-y-6">

        {/* ── 1. URGENT ALERT BANNER ── */}
        {(overheatMachines.length > 0 || lowFuelMachines.length > 0 || pendingBookings.length > 0) && (
          <div className="space-y-2">
            {overheatMachines.map(m => (
              <div key={m.id} className="flex items-center gap-3 bg-red-600 text-white px-4 py-3 rounded-xl shadow-lg shadow-red-200 animate-pulse">
                <Flame className="w-5 h-5 flex-shrink-0" />
                <span className="font-bold">OVERHEAT ALERT:</span>
                <span>{(m as any).name || m.id} — {m.temp?.toFixed(0)}°C (limit: 90°C)</span>
                <Link href={`/dashboard/machines/${m.id}`} className="ml-auto flex items-center gap-1 bg-white/20 hover:bg-white/30 px-3 py-1 rounded-lg text-sm font-semibold">
                  View <ChevronRight className="w-4 h-4" />
                </Link>
              </div>
            ))}
            {lowFuelMachines.map(m => (
              <div key={m.id} className="flex items-center gap-3 bg-orange-500 text-white px-4 py-3 rounded-xl shadow-lg shadow-orange-200">
                <Fuel className="w-5 h-5 flex-shrink-0" />
                <span className="font-bold">LOW FUEL:</span>
                <span>{(m as any).name || m.id} — {(m as any).fuelLevel?.toFixed(0)}% remaining</span>
                <Link href={`/dashboard/machines/${m.id}`} className="ml-auto flex items-center gap-1 bg-white/20 hover:bg-white/30 px-3 py-1 rounded-lg text-sm font-semibold">
                  View <ChevronRight className="w-4 h-4" />
                </Link>
              </div>
            ))}
            {pendingBookings.length > 0 && (
              <div className="flex items-center gap-3 bg-amber-500 text-white px-4 py-3 rounded-xl shadow-lg shadow-amber-200">
                <Bell className="w-5 h-5 flex-shrink-0" />
                <span className="font-bold">{pendingBookings.length} booking{pendingBookings.length > 1 ? 's' : ''} waiting for approval</span>
                <Link href="/dashboard/bookings" className="ml-auto flex items-center gap-1 bg-white/20 hover:bg-white/30 px-3 py-1 rounded-lg text-sm font-semibold">
                  Review All <ChevronRight className="w-4 h-4" />
                </Link>
              </div>
            )}
          </div>
        )}

        {/* ── 2. SCORECARD ── */}
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {[
            { label:'Fleet Efficiency',  val:`${fleetEff}%`,              sub:`${stats.activeMachines} working`,    icon:<Activity size={18}/>,    bg:'bg-emerald-500', good: fleetEff > 30 },
            { label:'Total Machines',    val:machines.length,              sub:'in DB',                              icon:<Tractor size={18}/>,     bg:'bg-blue-500',    good: true },
            { label:'Active Now',        val:stats.activeMachines,         sub:'tilling fields',                     icon:<Zap size={18}/>,         bg:'bg-green-500',   good: stats.activeMachines > 0 },
            { label:'Idle',              val:stats.idleMachines,           sub:'engine on, not working',             icon:<Clock size={18}/>,       bg:'bg-amber-500',   good: null },
            { label:'Critical Alerts',   val:alertMachines.length,         sub:`${overheatMachines.length} overheat`,icon:<AlertTriangle size={18}/>,bg:'bg-red-500',   good: alertMachines.length === 0 },
            { label:'Acres Completed',   val:totalAcres.toFixed(0),        sub:'this season',                        icon:<Leaf size={18}/>,        bg:'bg-teal-500',    good: true },
          ].map(c => (
            <div key={c.label} className="bg-white rounded-2xl border p-4 flex flex-col gap-2">
              <div className={`w-9 h-9 rounded-xl ${c.bg} flex items-center justify-center text-white`}>
                {c.icon}
              </div>
              <div>
                <p className="text-2xl font-black text-gray-900 leading-tight">{c.val}</p>
                <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide">{c.label}</p>
                <p className="text-[10px] text-gray-400">{c.sub}</p>
              </div>
            </div>
          ))}
        </div>

        {/* ── 3. BOOKINGS NEEDING ACTION ── */}
        {pendingBookings.length > 0 && (
          <div className="bg-white rounded-2xl border p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-bold text-gray-800 flex items-center gap-2">
                <Bell className="w-5 h-5 text-amber-500" />
                Bookings Waiting for Your Action ({pendingBookings.length})
              </h2>
              <Link href="/dashboard/bookings" className="text-sm text-blue-600 hover:underline flex items-center gap-1">
                View all <ChevronRight size={14}/>
              </Link>
            </div>
            <div className="space-y-2">
              {pendingBookings.slice(0, 5).map(b => (
                <div key={b.id} className="flex items-center gap-3 bg-amber-50 border border-amber-100 rounded-xl px-4 py-3">
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-gray-800 text-sm truncate">
                      {b.farmer?.full_name || 'Farmer'} — {b.machine?.name || b.machine_id?.slice(-8)}
                    </p>
                    <p className="text-xs text-gray-500">
                      {b.scheduled_date ? new Date(b.scheduled_date).toLocaleDateString('en-IN', { day:'numeric', month:'short' }) : '—'} ·
                      {b.acres_covered || '?'} acres · {b.farmer?.district || '—'}
                    </p>
                  </div>
                  <div className="flex gap-2 flex-shrink-0">
                    <button onClick={() => advance(b.id, 'approved')}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-colors">
                      ✓ Approve
                    </button>
                    <button onClick={() => advance(b.id, 'rejected')}
                      className="px-3 py-1.5 bg-red-100 hover:bg-red-200 text-red-700 rounded-lg text-xs font-bold transition-colors">
                      ✗ Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── 4. ACTIVE BOOKINGS IN PROGRESS ── */}
        {activeBookings.length > 0 && (
          <div className="bg-white rounded-2xl border p-5">
            <h2 className="font-bold text-gray-800 flex items-center gap-2 mb-4">
              <Tractor className="w-5 h-5 text-green-600" />
              Work In Progress — {activeBookings.length} machines deployed
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {activeBookings.slice(0, 6).map(b => {
                const liveM = machines.find(m => m.id === b.machine?.device_id)
                return (
                  <div key={b.id} className="bg-green-50 border border-green-100 rounded-xl p-3 flex items-start gap-3">
                    <div className="w-9 h-9 bg-green-100 rounded-xl flex items-center justify-center text-xl flex-shrink-0">🚜</div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-sm text-gray-800 truncate">{b.machine?.name || '—'}</p>
                      <p className="text-xs text-gray-500">{b.farmer?.full_name} · {b.farmer?.district}</p>
                      {liveM && (
                        <div className="flex gap-2 mt-1 flex-wrap">
                          <span className="text-[10px] bg-white border rounded-full px-1.5 py-0.5">{liveM.temp?.toFixed(0)}°C</span>
                          <span className="text-[10px] bg-white border rounded-full px-1.5 py-0.5">{liveM.speed?.toFixed(0)} km/h</span>
                          <span className={`text-[10px] rounded-full px-1.5 py-0.5 font-semibold ${liveM.state === 'active' ? 'bg-green-200 text-green-800' : 'bg-gray-100 text-gray-600'}`}>
                            {liveM.state}
                          </span>
                        </div>
                      )}
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      b.status === 'in_progress' ? 'bg-green-200 text-green-800' :
                      b.status === 'arrived'     ? 'bg-teal-100 text-teal-700' :
                      'bg-cyan-100 text-cyan-700'}`}>
                      {b.status.replace(/_/g,' ')}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* ── 5. CHARTS ROW ── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">

          {/* Activity timeline */}
          <div className="lg:col-span-2 bg-white rounded-2xl border p-5">
            <h3 className="font-bold text-gray-700 mb-4 flex items-center gap-2">
              <Activity size={16} className="text-blue-500"/> Fleet Activity Timeline
            </h3>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={history}>
                  <defs>
                    <linearGradient id="gActive" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#22c55e" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="#22c55e" stopOpacity={0}/>
                    </linearGradient>
                    <linearGradient id="gIdle" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.2}/>
                      <stop offset="95%" stopColor="#f59e0b" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0"/>
                  <XAxis dataKey="time" tick={{ fontSize:10 }} />
                  <YAxis tick={{ fontSize:10 }}/>
                  <Tooltip contentStyle={{ borderRadius:'12px', fontSize:'12px' }}/>
                  <Area type="monotone" dataKey="active" stroke="#22c55e" strokeWidth={2} fill="url(#gActive)" name="Active"/>
                  <Area type="monotone" dataKey="idle"   stroke="#f59e0b" strokeWidth={2} fill="url(#gIdle)"   name="Idle"/>
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Status donut */}
          <div className="bg-white rounded-2xl border p-5">
            <h3 className="font-bold text-gray-700 mb-4 flex items-center gap-2">
              <Gauge size={16} className="text-purple-500"/> Status Now
            </h3>
            {statusDist.length > 0 ? (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={statusDist} cx="50%" cy="45%" innerRadius={48} outerRadius={72} paddingAngle={3} dataKey="value"
                      label={({ name, value }) => value > 0 ? `${name}: ${value}` : ''} labelLine={false}>
                      {statusDist.map((e, i) => <Cell key={i} fill={e.color}/>)}
                    </Pie>
                    <Tooltip/>
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-56 flex items-center justify-center text-sm text-gray-400">
                Run simulator to populate
              </div>
            )}
          </div>
        </div>

        {/* ── 6. FULL MACHINE TABLE ── */}
        <div className="bg-white rounded-2xl border overflow-hidden">
          <div className="px-5 py-4 border-b flex items-center justify-between bg-gray-50">
            <h3 className="font-bold text-gray-700 flex items-center gap-2">
              <Tractor size={16}/> All Machines — Live Status
            </h3>
            <span className="text-xs text-gray-400">{machines.length} total</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                  <th className="text-left py-3 px-4">Machine</th>
                  <th className="text-left py-3 px-4">State</th>
                  <th className="text-left py-3 px-4">Temp</th>
                  <th className="text-left py-3 px-4">Speed</th>
                  <th className="text-left py-3 px-4">Fuel</th>
                  <th className="text-left py-3 px-4">Location</th>
                  <th className="text-left py-3 px-4">Alerts</th>
                  <th className="py-3 px-4"/>
                </tr>
              </thead>
              <tbody className="divide-y">
                {machines.slice(0, 20).map(m => {
                  const hasAlert = m.alerts?.length > 0
                  const fuel = (m as any).fuelLevel
                  return (
                    <tr key={m.id} className={`hover:bg-gray-50 transition-colors ${hasAlert ? 'bg-red-50/40' : ''}`}>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-gray-800">{(m as any).name || m.id}</p>
                        <p className="text-xs text-gray-400 capitalize">{(m as any).type?.replace(/_/g,' ')} · {(m as any).district}</p>
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold text-white
                          ${m.state === 'active' ? 'bg-green-500' : m.state === 'idle' ? 'bg-amber-500' : m.state === 'overheat' ? 'bg-red-500' : 'bg-gray-400'}`}>
                          {m.state === 'active' ? '▶' : m.state === 'idle' ? '●' : '⚠'} {m.state}
                        </span>
                      </td>
                      <td className={`py-3 px-4 font-semibold ${m.temp > 90 ? 'text-red-600' : m.temp > 70 ? 'text-orange-500' : 'text-gray-700'}`}>
                        {m.temp > 0 ? `${m.temp?.toFixed(0)}°C` : '—'}
                      </td>
                      <td className="py-3 px-4 text-gray-700">{m.speed > 0 ? `${m.speed?.toFixed(1)} km/h` : '—'}</td>
                      <td className="py-3 px-4">
                        {fuel != null ? (
                          <div className="flex items-center gap-2">
                            <div className="flex-1 bg-gray-200 rounded-full h-1.5 w-14">
                              <div className={`h-full rounded-full ${fuel < 20 ? 'bg-red-500' : fuel < 40 ? 'bg-orange-400' : 'bg-emerald-500'}`}
                                style={{ width: `${fuel}%` }}/>
                            </div>
                            <span className={`text-xs font-semibold ${fuel < 20 ? 'text-red-600' : 'text-gray-600'}`}>{fuel}%</span>
                          </div>
                        ) : '—'}
                      </td>
                      <td className="py-3 px-4 text-xs text-gray-500">
                        {m.gps?.lat ? `${m.gps.lat.toFixed(3)}, ${m.gps.lng.toFixed(3)}` : (m as any).district || '—'}
                      </td>
                      <td className="py-3 px-4">
                        {hasAlert
                          ? <span className="flex items-center gap-1 text-red-600 font-semibold text-xs"><AlertTriangle size={12}/>{m.alerts!.length}</span>
                          : <CheckCircle2 size={14} className="text-emerald-500"/>}
                      </td>
                      <td className="py-3 px-4">
                        <Link href={`/dashboard/machines/${m.id}`}
                          className="flex items-center gap-1 text-blue-600 hover:underline text-xs font-medium">
                          <Eye size={12}/> Details
                        </Link>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {machines.length > 20 && (
              <div className="px-5 py-3 bg-gray-50 border-t text-center">
                <Link href="/dashboard/machines" className="text-sm text-blue-600 hover:underline">
                  View all {machines.length} machines →
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <p className="text-center text-xs text-gray-400">
          KrishiHub v2.1 · Report generated {new Date().toLocaleString('en-IN')} ·
          <span className={`ml-1 ${connected ? 'text-green-500' : 'text-red-400'}`}>{connected ? '● Live' : '○ Offline'}</span>
        </p>
      </div>
    </div>
  )
}
