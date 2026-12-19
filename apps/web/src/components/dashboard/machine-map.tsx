'use client'

import { useEffect, useState } from 'react'
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet'
import L from 'leaflet'
import type { MachineData } from '@/hooks/use-socket'

// Fix Leaflet icon issue
delete (L.Icon.Default.prototype as any)._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
})

// Custom icons for different states
const createIcon = (color: string) => new L.DivIcon({
  className: 'custom-marker',
  html: `
    <div style="
      width: 24px;
      height: 24px;
      background: ${color};
      border-radius: 50%;
      border: 3px solid white;
      box-shadow: 0 2px 4px rgba(0,0,0,0.3);
    "></div>
  `,
  iconSize: [24, 24],
  iconAnchor: [12, 12],
})

const stateColors: Record<string, string> = {
  active: '#22c55e',
  idle: '#eab308',
  off: '#6b7280',
  overheat: '#ef4444'
}

interface MachineMapProps {
  machines: MachineData[]
}

function MapUpdater({ machines }: { machines: MachineData[] }) {
  const map = useMap()
  
  useEffect(() => {
    if (machines.length > 0 && machines[0]?.gps?.lat) {
      // Center on first machine with valid GPS — prefer WB machines
      const wbMachine = machines.find(m => {
        const lat = m.gps?.lat || (m as any).coords?.lat
        const lng = m.gps?.lng || (m as any).coords?.lng
        // West Bengal: lat 21-27, lng 85-90
        return lat && lng && lat >= 21 && lat <= 27 && lng >= 85 && lng <= 90
      })
      const validMachine = wbMachine || machines.find(m => {
        const lat = m.gps?.lat || (m as any).coords?.lat
        const lng = m.gps?.lng || (m as any).coords?.lng
        return lat && lng
      })
      if (validMachine) {
        const lat = validMachine.gps?.lat || (validMachine as any).coords?.lat
        const lng = validMachine.gps?.lng || (validMachine as any).coords?.lng
        map.setView([lat, lng], 8)
      }
    }
  }, [machines.length > 0])

  return null
}

export function MachineMap({ machines }: MachineMapProps) {
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  if (!mounted) {
    return <div className="h-full bg-muted animate-pulse rounded-lg" />
  }

  // Default center: India centre (shows all machines across regions)
  const defaultCenter: [number, number] = [22.5, 82.0]

  return (
    <MapContainer
      center={defaultCenter}
      zoom={7}
      style={{ height: '100%', width: '100%' }}
      className="rounded-lg"
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <MapUpdater machines={machines} />
      
      {machines.map(machine => {
        // GPS can be in .gps (live telemetry) or .coords (seeded from DB last_location)
        const lat = machine.gps?.lat || (machine as any).coords?.lat
        const lng = machine.gps?.lng || (machine as any).coords?.lng
        if (!lat || !lng) return null

        const displayName = (machine as any).name || machine.id
        
        return (
          <Marker
            key={machine.id}
            position={[lat, lng]}
            icon={createIcon(stateColors[machine.state] || stateColors.off)}
          >
            <Popup>
              <div className="p-2 min-w-[200px]">
                <h3 className="font-bold text-base">{displayName}</h3>
                <p className="text-xs text-gray-500 capitalize mb-1">
                  {(machine as any).type?.replace(/_/g,' ')} · {(machine as any).district || ''}
                </p>
                <div className="mt-2 space-y-1 text-sm">
                  <p>
                    <span className="text-gray-500">Status:</span>{' '}
                    <span className={`font-medium ${
                      machine.state === 'active' ? 'text-green-600' :
                      machine.state === 'idle' ? 'text-yellow-600' :
                      machine.state === 'overheat' ? 'text-red-600' : 'text-gray-600'
                    }`}>{machine.state.toUpperCase()}</span>
                  </p>
                  {machine.temp > 0 && <p><span className="text-gray-500">Temp:</span>{' '}
                    <span className={machine.temp > 90 ? 'text-red-600 font-bold' : ''}>{machine.temp}°C</span>
                  </p>}
                  {machine.speed > 0 && <p><span className="text-gray-500">Speed:</span> {machine.speed?.toFixed(1)} km/h</p>}
                  <p><span className="text-gray-500">GPS:</span> {lat.toFixed(4)}, {lng.toFixed(4)}</p>
                  {machine.alerts?.length > 0 && (
                    <div className="mt-2 p-2 bg-red-50 rounded text-red-600 text-xs">
                      ⚠️ {machine.alerts[0].message}
                    </div>
                  )}
                </div>
              </div>
            </Popup>
          </Marker>
        )
      })}
    </MapContainer>
  )
}
