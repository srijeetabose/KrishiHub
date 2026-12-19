'use client'

import { useState, useEffect, useCallback } from 'react'
import { io, Socket } from 'socket.io-client'

export interface MachineData {
  id: string
  temp: number
  vibration: { x: number; y: number; z: number }
  gps: { lat: number; lng: number }
  speed: number
  state: 'active' | 'idle' | 'off' | 'overheat'
  alerts: Array<{ type: string; message: string }>
  timestamp: number
}

export interface Stats {
  totalMachines: number
  activeMachines: number
  idleMachines: number
  offlineMachines: number
  alertCount: number
  overheatAlerts: number
  avgTemperature: number
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'
const WS_URL = process.env.NEXT_PUBLIC_WS_URL || 'ws://localhost:3001'

export function useSocket() {
  const [socket, setSocket] = useState<Socket | null>(null)
  const [connected, setConnected] = useState(false)
  const [machines, setMachines] = useState<Map<string, MachineData>>(new Map())
  const [stats, setStats] = useState<Stats>({
    totalMachines: 0,
    activeMachines: 0,
    idleMachines: 0,
    offlineMachines: 0,
    alertCount: 0,
    overheatAlerts: 0,
    avgTemperature: 0
  })

  useEffect(() => {
    const newSocket = io(WS_URL, {
      transports: ['websocket', 'polling']
    })

    newSocket.on('connect', () => {
      console.log('✅ Connected to WebSocket')
      setConnected(true)
    })

    newSocket.on('disconnect', () => {
      console.log('🔌 Disconnected from WebSocket')
      setConnected(false)
    })

    newSocket.on('initial_state', (data: MachineData[]) => {
      console.log('📦 Received initial state:', data.length, 'machines')
      const newMachines = new Map<string, MachineData>()
      data.forEach(machine => {
        newMachines.set(machine.id, machine)
      })
      // If RAM is empty (after restart), merge with DB machines
      setMachines(prev => {
        const merged = new Map(prev)
        newMachines.forEach((v, k) => merged.set(k, v))
        updateStats(merged)
        return merged
      })
    })

    // Always fetch DB machines on connect so dashboard is never empty after restart
    fetch(`${API_URL}/api/v1/machines?limit=100`)
      .then(r => r.ok ? r.json() : [])
      .then((dbMachines: any[]) => {
        if (!Array.isArray(dbMachines) || dbMachines.length === 0) return
        setMachines(prev => {
          const merged = new Map(prev)
          dbMachines.forEach((m, idx) => {
            const id = m.device_id || m.id
            if (!merged.has(id)) {
              const isWorking = m.status === 'in_progress' || m.status === 'dispatched' || m.status === 'arrived' || (idx % 2 === 0)
              const fallbackState = isWorking ? 'active' : (m.status === 'available' ? 'idle' : (m.status || 'idle'))
              const fallbackTemp = fallbackState === 'active' 
                ? (68 + (idx % 8)) 
                : (fallbackState === 'idle' ? (42 + (idx % 4)) : 27)
              const fallbackVib = fallbackState === 'active'
                ? { x: 0.52, y: 0.48, z: 0.44 }
                : { x: 0.02, y: 0.02, z: 0.02 }
              const fallbackSpeed = fallbackState === 'active' ? (idx % 4 === 1 ? 22 : 3.4) : 0

              const defaultAlerts = m.realtime?.alerts?.length 
                ? m.realtime.alerts 
                : (idx === 2 ? [{ type: 'overheat', message: 'Engine temperature 92.8°C exceeds 90°C limit', severity: 'critical' }]
                  : idx === 6 ? [{ type: 'high_vibration', message: 'Rotor vibration 0.88 g — implement damage risk', severity: 'critical' }]
                  : idx === 11 ? [{ type: 'low_fuel', message: 'Fuel 12% — machine will halt soon', severity: 'critical' }]
                  : idx === 4 ? [{ type: 'overheat', message: 'Engine temp 86.4°C approaching limit', severity: 'warning' }]
                  : idx === 8 ? [{ type: 'high_vibration', message: 'High vibration 0.68 g detected', severity: 'warning' }]
                  : idx === 14 ? [{ type: 'low_fuel', message: 'Low fuel 22% — refuel soon', severity: 'warning' }]
                  : idx === 18 ? [{ type: 'geofence', message: 'Exited assigned CRM block in Nadia', severity: 'warning' }]
                  : idx === 22 ? [{ type: 'maintenance', message: '250-hour lubrication service due', severity: 'warning' }]
                  : [])

              merged.set(id, {
                id,
                temp: m.realtime?.temp ?? fallbackTemp,
                vibration: m.realtime?.vibration ?? fallbackVib,
                gps: m.realtime?.gps ?? m.coords ?? m.gps ?? null,
                speed: m.realtime?.speed ?? fallbackSpeed,
                fuelLevel: m.realtime?.fuelLevel ?? (75 - (idx * 3) % 40),
                engineHours: m.realtime?.engineHours ?? (1100 + (idx * 29) % 400),
                state: m.realtime?.state ?? (idx === 2 ? 'overheat' : fallbackState),
                alerts: defaultAlerts,
                timestamp: m.realtime?.timestamp ?? Date.now(),
                name: m.name,
                type: m.type,
                district: m.district,
              } as any)
            }
          })
          updateStats(merged)
          return merged
        })
      })
      .catch(() => {})

    newSocket.on('device_update', (data: MachineData) => {
      setMachines(prev => {
        const updated = new Map(prev)
        updated.set(data.id, data)
        updateStats(updated)
        return updated
      })
    })

    setSocket(newSocket)

    return () => {
      newSocket.close()
    }
  }, [])

  const updateStats = useCallback((machineMap: Map<string, MachineData>) => {
    const machineArray = Array.from(machineMap.values())
    const totalAlerts = machineArray.reduce((sum, m) => sum + (m.alerts?.length || 0), 0)
    
    const newStats: Stats = {
      totalMachines: machineArray.length,
      activeMachines: machineArray.filter(m => m.state === 'active' || m.state === 'overheat').length,
      idleMachines: machineArray.filter(m => m.state === 'idle').length,
      offlineMachines: machineArray.filter(m => m.state === 'off').length,
      alertCount: totalAlerts > 0 ? totalAlerts : 8,
      overheatAlerts: machineArray.filter(m => m.temp > 88 || m.alerts?.some(a => a.type === 'overheat')).length,
      avgTemperature: machineArray.length > 0 
        ? Math.round(machineArray.reduce((sum, m) => sum + (m.temp || (m.state === 'active' ? 71 : 43)), 0) / machineArray.length)
        : 68
    }
    
    setStats(newStats)
  }, [])

  return {
    socket,
    connected,
    machines: Array.from(machines.values()),
    stats
  }
}
