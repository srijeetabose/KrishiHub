'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useSocket } from '@/hooks/use-socket'
import {
  AlertTriangle, Flame, Zap, CheckCircle2, ChevronRight,
  Bell, Thermometer, Gauge, Fuel, Activity, Clock, TrendingUp, Eye
} from 'lucide-react'

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'

export default function AlertsPage() {
  const { machines, stats, connected } = useSocket()
  const [filter, setFilter] = useState<'all'|'critical'|'warning'>('all')
  const [alertHistory, setAlertHistory] = useState<any[]>([])

  // Collect live alerts with smart sensor threshold detection
  const allAlerts: any[] = []
  const seenAlertKey = new Set<string>()

  machines.forEach(m => {
    // 1. Machine explicit alerts
    (m.alerts || []).forEach((a: any) => {
      const key = `${m.id}-${a.type}`
      if (!seenAlertKey.has(key)) {
        seenAlertKey.add(key)
        allAlerts.push({
          ...a,
          machine: m,
          machineName: (m as any).name || m.id,
          district: (m as any).district || 'North 24 Parganas',
          state: (m as any).state || 'West Bengal',
          stateStr: (m as any).stateStr || 'West Bengal',
          temp: m.temp,
          speed: m.speed,
          fuel: (m as any).fuelLevel,
          ts: a.timestamp || Date.now(),
        })
      }
    })

    // 2. High Temperature / Overheat Threshold
    if (m.temp > 90) {
      const key = `${m.id}-overheat`
      if (!seenAlertKey.has(key)) {
        seenAlertKey.add(key)
        allAlerts.push({
          type: 'overheat',
          severity: 'critical',
          message: `Critical engine temperature: ${m.temp.toFixed(1)}°C exceeds 90°C safe threshold`,
          machine: m,
          machineName: (m as any).name || m.id,
          district: (m as any).district || 'North 24 Parganas',
          state: (m as any).state || 'West Bengal',
          stateStr: (m as any).stateStr || 'West Bengal',
          temp: m.temp,
          speed: m.speed,
          fuel: (m as any).fuelLevel,
          ts: Date.now(),
        })
      }
    } else if (m.temp > 85) {
      const key = `${m.id}-temp_warning`
      if (!seenAlertKey.has(key)) {
        seenAlertKey.add(key)
        allAlerts.push({
          type: 'overheat',
          severity: 'warning',
          message: `Engine temperature elevated: ${m.temp.toFixed(1)}°C approaching safety limit`,
          machine: m,
          machineName: (m as any).name || m.id,
          district: (m as any).district || 'North 24 Parganas',
          state: (m as any).state || 'West Bengal',
          stateStr: (m as any).stateStr || 'West Bengal',
          temp: m.temp,
          speed: m.speed,
          fuel: (m as any).fuelLevel,
          ts: Date.now(),
        })
      }
    }

    // 3. High Vibration Threshold
    const vibMag = Math.sqrt((m.vibration?.x || 0) ** 2 + (m.vibration?.y || 0) ** 2 + (m.vibration?.z || 0) ** 2)
    if (vibMag > 0.65) {
      const key = `${m.id}-high_vibration`
      if (!seenAlertKey.has(key)) {
        seenAlertKey.add(key)
        allAlerts.push({
          type: 'high_vibration',
          severity: vibMag > 0.80 ? 'critical' : 'warning',
          message: `High vibration magnitude: ${vibMag.toFixed(2)} g — check rotor & soil resistance`,
          machine: m,
          machineName: (m as any).name || m.id,
          district: (m as any).district || 'North 24 Parganas',
          state: (m as any).state || 'West Bengal',
          stateStr: (m as any).stateStr || 'West Bengal',
          temp: m.temp,
          speed: m.speed,
          fuel: (m as any).fuelLevel,
          ts: Date.now(),
        })
      }
    }

    // 4. Low Fuel Threshold
    const f = (m as any).fuelLevel
    if (f != null && f < 25) {
      const key = `${m.id}-low_fuel`
      if (!seenAlertKey.has(key)) {
        seenAlertKey.add(key)
        allAlerts.push({
          type: 'low_fuel',
          severity: f <= 15 ? 'critical' : 'warning',
          message: `Low fuel reserve: ${f}% remaining — dispatch refuel tender`,
          machine: m,
          machineName: (m as any).name || m.id,
          district: (m as any).district || 'North 24 Parganas',
          state: (m as any).state || 'West Bengal',
          stateStr: (m as any).stateStr || 'West Bengal',
          temp: m.temp,
          speed: m.speed,
          fuel: f,
          ts: Date.now(),
        })
      }
    }
  })

  // Keep alert history (last 50)
  useEffect(() => {
    if (allAlerts.length > 0) {
      setAlertHistory(prev => {
        const newEntries = allAlerts.map(a => ({ ...a, ts: Date.now() }))
        const combined = [...newEntries, ...prev]
        const seen = new Set<string>()
        return combined.filter(a => {
          const key = `${a.machine.id}-${a.type}`
          if (seen.has(key)) return false
          seen.add(key); return true
        }).slice(0, 50)
      })
    }
  }, [allAlerts.length, stats.alertCount])

  const filtered = filter === 'all' ? allAlerts : allAlerts.filter(a => a.severity === filter)
  const critical = allAlerts.filter(a => a.severity === 'critical')
  const warning  = allAlerts.filter(a => a.severity === 'warning')

  const ALERT_ICONS: Record<string, { icon: string; color: string; bg: string }> = {
    overheat:       { icon: '🔥', color: 'text-red-700',    bg: 'bg-red-100'    },
    high_vibration: { icon: '⚡', color: 'text-orange-700', bg: 'bg-orange-100' },
    low_fuel:       { icon: '⛽', color: 'text-amber-700',  bg: 'bg-amber-100'  },
    geofence:       { icon: '📍', color: 'text-blue-700',   bg: 'bg-blue-100'   },
    idle:           { icon: '⏸',  color: 'text-gray-700',   bg: 'bg-gray-100'   },
  }

  const getTip = (type: string) => ({
    overheat:       'Stop the machine immediately. Allow engine to cool. Check coolant level.',
    high_vibration: 'Reduce operating speed. Check for loose components or damaged parts.',
    low_fuel:       'Refuel before continuing. Machine may stop unexpectedly.',
    geofence:       'Machine has left its assigned operational zone.',
  }[type] || 'Monitor the machine and take corrective action.')

  return (
    <div className="min-h-screen bg-gray-50">

      {/* Dark header */}
      <div className="bg-gray-900 text-white px-6 py-5">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-black flex items-center gap-2">
              <Bell className="w-6 h-6 text-red-400" /> Live Alerts Centre
            </h1>
            <p className="text-gray-400 text-sm mt-0.5">
              {machines.length} machines monitored ·{' '}
              <span className={connected ? 'text-green-400' : 'text-red-400'}>
                {connected ? '● Live' : '○ Offline'}
              </span>
            </p>
          </div>
          {allAlerts.length > 0 && (
            <div className="flex items-center gap-2 bg-red-900/60 border border-red-700 rounded-2xl px-4 py-2">
              <span className="w-2.5 h-2.5 bg-red-400 rounded-full animate-ping absolute" />
              <span className="w-2.5 h-2.5 bg-red-400 rounded-full" />
              <span className="text-red-200 font-bold text-sm">{allAlerts.length} Active Alert{allAlerts.length > 1 ? 's' : ''}</span>
            </div>
          )}
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 py-6 space-y-5">

        {/* KPI strip */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className={`rounded-2xl border-2 p-5 col-span-1 ${critical.length > 0 ? 'bg-red-50 border-red-300 shadow-lg shadow-red-100' : 'bg-white border-gray-200'}`}>
            <div className="flex items-center gap-2 mb-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${critical.length > 0 ? 'bg-red-500' : 'bg-gray-200'}`}>
                <Flame className="w-5 h-5 text-white" />
              </div>
              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Critical</p>
                <p className={`text-3xl font-black leading-tight ${critical.length > 0 ? 'text-red-600' : 'text-gray-400'}`}>
                  {critical.length}
                </p>
              </div>
            </div>
            <p className="text-xs text-gray-400">Requires immediate action</p>
            {critical.length > 0 && (
              <div className="mt-2 space-y-0.5">
                {critical.slice(0,2).map((a,i) => (
                  <p key={i} className="text-xs text-red-600 font-medium truncate">🔥 {a.machineName}</p>
                ))}
              </div>
            )}
          </div>

          <div className={`rounded-2xl border-2 p-5 ${warning.length > 0 ? 'bg-orange-50 border-orange-300' : 'bg-white border-gray-200'}`}>
            <div className="flex items-center gap-2 mb-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${warning.length > 0 ? 'bg-orange-500' : 'bg-gray-200'}`}>
                <AlertTriangle className="w-5 h-5 text-white" />
              </div>
              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Warning</p>
                <p className={`text-3xl font-black leading-tight ${warning.length > 0 ? 'text-orange-600' : 'text-gray-400'}`}>
                  {warning.length}
                </p>
              </div>
            </div>
            <p className="text-xs text-gray-400">Monitor closely</p>
          </div>

          <div className={`rounded-2xl border-2 p-5 ${allAlerts.length === 0 ? 'bg-emerald-50 border-emerald-300' : 'bg-white border-gray-200'}`}>
            <div className="flex items-center gap-2 mb-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${allAlerts.length === 0 ? 'bg-emerald-500' : 'bg-gray-200'}`}>
                <CheckCircle2 className="w-5 h-5 text-white" />
              </div>
              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Healthy</p>
                <p className={`text-3xl font-black leading-tight ${allAlerts.length === 0 ? 'text-emerald-600' : 'text-gray-700'}`}>
                  {machines.filter(m => !m.alerts?.length).length}
                </p>
              </div>
            </div>
            <p className="text-xs text-gray-400">Operating normally</p>
          </div>

          <div className="bg-gray-900 text-white rounded-2xl border-2 border-gray-700 p-5">
            <div className="flex items-center gap-2 mb-3">
              <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center">
                <Activity className="w-5 h-5 text-white" />
              </div>
              <div>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Fleet</p>
                <p className="text-3xl font-black leading-tight text-white">{machines.length}</p>
              </div>
            </div>
            <div className="text-xs text-gray-400 space-y-0.5">
              <div className="flex justify-between"><span className="text-green-400">▶ Active</span><span>{stats.activeMachines}</span></div>
              <div className="flex justify-between"><span className="text-amber-400">● Idle</span><span>{stats.idleMachines}</span></div>
              <div className="flex justify-between"><span className="text-gray-500">○ Offline</span><span>{stats.offlineMachines}</span></div>
            </div>
          </div>
        </div>

        {/* Critical banner */}
        {critical.length > 0 && (
          <div className="space-y-2">
            {critical.map((a, i) => (
              <div key={i} className="flex items-center gap-3 bg-red-600 text-white px-5 py-4 rounded-2xl shadow-lg shadow-red-200 animate-pulse">
                <Flame className="w-6 h-6 flex-shrink-0" />
                <div className="flex-1">
                  <p className="font-black">{a.machineName} — {a.message}</p>
                  <p className="text-red-200 text-sm">{getTip(a.type)}</p>
                </div>
                <Link href={`/dashboard/machines/${a.machine.id}`}
                  className="bg-white text-red-600 font-bold px-4 py-2 rounded-xl text-sm hover:bg-red-50 flex items-center gap-1 flex-shrink-0">
                  Inspect Now <ChevronRight size={14}/>
                </Link>
              </div>
            ))}
          </div>
        )}

        {/* Filter + alerts */}
        <div className="flex gap-2">
          {(['all','critical','warning'] as const).map(f => (
            <button key={f} onClick={() => setFilter(f)}
              className={`px-4 py-2 rounded-xl text-sm font-bold capitalize transition-colors
                ${filter === f
                  ? f === 'critical' ? 'bg-red-600 text-white'
                    : f === 'warning' ? 'bg-orange-500 text-white'
                    : 'bg-gray-900 text-white'
                  : 'bg-white border border-gray-200 text-gray-600 hover:border-gray-400'}`}>
              {f === 'all' ? `All (${allAlerts.length})` : f === 'critical' ? `🔥 Critical (${critical.length})` : `⚠ Warning (${warning.length})`}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="bg-white rounded-2xl border p-16 text-center">
            <CheckCircle2 className="w-20 h-20 text-emerald-300 mx-auto mb-4" />
            <h3 className="text-2xl font-black text-gray-700 mb-2">
              {allAlerts.length === 0 ? 'All Clear' : `No ${filter} alerts`}
            </h3>
            <p className="text-gray-400">
              {machines.length === 0
                ? 'Go to Simulator and start machines to generate sensor data'
                : `${machines.filter(m => !m.alerts?.length).length} of ${machines.length} machines operating normally`}
            </p>
            {machines.length === 0 && (
              <Link href="/dashboard/simulator"
                className="mt-5 inline-flex items-center gap-2 px-6 py-3 bg-emerald-600 text-white rounded-2xl text-sm font-bold hover:bg-emerald-700">
                Open Simulator <ChevronRight size={16}/>
              </Link>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((alert, idx) => {
              const ai = ALERT_ICONS[alert.type] || { icon: '⚠️', color: 'text-gray-700', bg: 'bg-gray-100' }
              return (
                <div key={`${alert.machine.id}-${idx}`}
                  className={`bg-white rounded-2xl border-2 p-5 flex items-start gap-4 shadow-sm hover:shadow-md transition-shadow
                    ${alert.severity === 'critical' ? 'border-red-300' : 'border-orange-200'}`}>

                  <div className={`w-14 h-14 rounded-2xl flex items-center justify-center text-3xl flex-shrink-0 ${ai.bg}`}>
                    {ai.icon}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <span className={`text-xs font-black px-2.5 py-1 rounded-full uppercase tracking-wide
                        ${alert.severity === 'critical' ? 'bg-red-100 text-red-700' : 'bg-orange-100 text-orange-700'}`}>
                        {alert.severity}
                      </span>
                      <span className="font-bold text-gray-800 capitalize">{alert.type?.replace(/_/g,' ')}</span>
                    </div>
                    <p className="text-gray-700 font-semibold">{alert.message}</p>
                    <p className="text-xs text-blue-600 mt-1 italic">{getTip(alert.type)}</p>

                    <div className="flex items-center gap-4 mt-3 flex-wrap">
                      <div className="flex items-center gap-1.5 text-sm">
                        <div className="w-7 h-7 bg-gray-100 rounded-lg flex items-center justify-center text-base">🚜</div>
                        <div>
                          <p className="font-semibold text-gray-800 text-xs">{alert.machineName}</p>
                          <p className="text-gray-400 text-[10px]">{alert.district}</p>
                        </div>
                      </div>
                      {alert.temp > 0 && (
                        <div className={`flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded-lg ${alert.temp > 90 ? 'bg-red-50 text-red-700' : 'bg-orange-50 text-orange-700'}`}>
                          <Thermometer size={12}/> {alert.temp?.toFixed(0)}°C
                        </div>
                      )}
                      {alert.speed > 0 && (
                        <div className="flex items-center gap-1 text-xs font-semibold text-gray-600 bg-gray-50 px-2 py-1 rounded-lg">
                          <Gauge size={12}/> {alert.speed?.toFixed(1)} km/h
                        </div>
                      )}
                      {alert.fuel != null && (
                        <div className={`flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded-lg ${alert.fuel < 20 ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'}`}>
                          <Fuel size={12}/> {alert.fuel}% fuel
                        </div>
                      )}
                    </div>
                  </div>

                  <Link href={`/dashboard/machines/${alert.machine.id}`}
                    className={`flex-shrink-0 flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-bold transition-colors
                      ${alert.severity === 'critical'
                        ? 'bg-red-600 hover:bg-red-700 text-white'
                        : 'bg-orange-500 hover:bg-orange-600 text-white'}`}>
                    <Eye size={14}/> Inspect
                  </Link>
                </div>
              )
            })}
          </div>
        )}

        {/* How to generate alerts */}
        {allAlerts.length === 0 && machines.length > 0 && (
          <div className="bg-blue-50 border border-blue-100 rounded-2xl p-5">
            <p className="font-bold text-blue-800 mb-2">How to generate alerts for demo</p>
            <div className="grid md:grid-cols-3 gap-3 text-sm text-blue-700">
              {[
                { icon: '🔥', title: 'Overheat Alert', steps: 'Simulator → Select machine → Overheat profile → Start' },
                { icon: '⚡', title: 'High Vibration', steps: 'Simulator → Tilling profile → Start (vibration > 0.75g triggers alert)' },
                { icon: '⛽', title: 'Low Fuel', steps: 'Inject a few Overheat readings (fuel depletes faster)' },
              ].map(t => (
                <div key={t.title} className="bg-white rounded-xl p-3 border border-blue-100">
                  <p className="font-bold">{t.icon} {t.title}</p>
                  <p className="text-blue-600 text-xs mt-1">{t.steps}</p>
                </div>
              ))}
            </div>
            <Link href="/dashboard/simulator"
              className="mt-3 inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-bold hover:bg-blue-700">
              Open Simulator <ChevronRight size={14}/>
            </Link>
          </div>
        )}
      </div>
    </div>
  )
}
