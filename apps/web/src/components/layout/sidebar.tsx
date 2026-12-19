'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { 
  LayoutDashboard, 
  Tractor, 
  Calendar, 
  Settings,
  Bell,
  Cpu,
  Wheat,
  Brain,
  FileText,
  CalendarClock,
  LogOut,
  Home,
  CheckCircle2,
  Flame
} from 'lucide-react'
import { cn } from '@/lib/utils'

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'

const navItems = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/dashboard/machines', label: 'Machines', icon: Tractor },
  { href: '/dashboard/scheduling', label: 'Scheduling', icon: CalendarClock },
  { href: '/dashboard/fire-sentinel', label: 'Fire Sentinel', icon: Flame },
  { href: '/dashboard/analytics', label: 'AI Analytics', icon: Brain },
  { href: '/dashboard/reports', label: 'Live Reports', icon: FileText },
  { href: '/dashboard/bookings', label: 'Bookings', icon: Calendar },
  { href: '/dashboard/alerts', label: 'Alerts', icon: Bell },
  { href: '/crop-residue', label: 'Crop Residue', icon: Wheat },
  { href: '/dashboard/simulator', label: 'Simulator', icon: Cpu },
]

export function Sidebar() {
  const pathname = usePathname()
  const router = useRouter()
  const [pendingBookings, setPendingBookings] = useState(0)
  const [activeAlerts, setActiveAlerts] = useState(8)

  const fetchPending = async () => {
    try {
      const res = await fetch(`${API}/api/v1/bookings?status=pending&limit=50`)
      if (res.ok) {
        const data = await res.json()
        if (Array.isArray(data)) {
          setPendingBookings(data.length)
        }
      }
    } catch {}
  }

  useEffect(() => {
    fetchPending()
    const timer = setInterval(fetchPending, 8000)
    return () => clearInterval(timer)
  }, [])

  const handleLogout = () => {
    localStorage.removeItem('krishihub_token')
    localStorage.removeItem('krishihub_user')
    Object.keys(localStorage).filter(k => k.startsWith('sb-')).forEach(k => localStorage.removeItem(k))
    sessionStorage.removeItem('krishihub_login_mode')
    router.replace('/login?switch=1')
  }

  return (
    <aside className="w-64 bg-gradient-to-b from-emerald-900 via-emerald-800 to-teal-900 flex flex-col shadow-xl">
      {/* Logo */}
      <div className="h-20 flex items-center px-4 border-b border-emerald-700/50">
        <img src="/logokrishihub.png" alt="KrishiHub" className="h-14 w-auto object-contain" />
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
        {navItems.map(item => {
          const Icon = item.icon
          const isActive = pathname === item.href || (item.href === '/dashboard/bookings' && pathname.startsWith('/dashboard/bookings'))
          
          return (
            <div key={item.href} className="space-y-1">
              <Link
                href={item.href}
                className={cn(
                  "flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all duration-200",
                  isActive 
                    ? "bg-gradient-to-r from-emerald-400 to-teal-400 text-emerald-900 shadow-lg shadow-emerald-500/25 font-bold" 
                    : "text-emerald-100/80 hover:text-white hover:bg-emerald-700/50"
                )}
              >
                <Icon className="w-5 h-5 flex-shrink-0" />
                <span className="flex-1">{item.label}</span>
                {item.label === 'Bookings' && pendingBookings > 0 && (
                  <span className="bg-amber-400 text-amber-950 font-black text-[11px] px-2 py-0.5 rounded-full animate-pulse shadow">
                    {pendingBookings} New
                  </span>
                )}
                {item.label === 'Alerts' && (
                  <span className="bg-red-500 text-white font-black text-[11px] px-2 py-0.5 rounded-full shadow">
                    {activeAlerts}
                  </span>
                )}
              </Link>

              {/* Quick Approval Sub-link */}
              {item.label === 'Bookings' && pendingBookings > 0 && (
                <Link
                  href="/dashboard/bookings/approvals"
                  className={cn(
                    "flex items-center gap-2 pl-11 pr-3 py-1.5 rounded-lg text-xs font-semibold transition-all",
                    pathname === '/dashboard/bookings/approvals'
                      ? "text-amber-300 bg-emerald-800/80"
                      : "text-amber-300/90 hover:text-amber-200 hover:bg-emerald-700/30"
                  )}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-amber-400" />
                  <span>Approvals Queue ({pendingBookings})</span>
                </Link>
              )}
            </div>
          )
        })}
      </nav>

      {/* Footer */}
      <div className="p-4 border-t border-emerald-700/50 space-y-1">
        <Link
          href="/"
          className="flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-emerald-100/80 hover:text-white hover:bg-emerald-700/50 transition-all duration-200"
        >
          <Home className="w-5 h-5" />
          Home
        </Link>
        <Link
          href="/dashboard/settings"
          className="flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-emerald-100/80 hover:text-white hover:bg-emerald-700/50 transition-all duration-200"
        >
          <Settings className="w-5 h-5" />
          Settings
        </Link>
        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-red-300 hover:bg-red-500/20 hover:text-red-200 transition-all duration-200"
        >
          <LogOut className="w-5 h-5" />
          Logout
        </button>
        <div className="mt-4 px-4 text-xs text-emerald-300/60">
          <p>v2.1</p>
        </div>
      </div>
    </aside>
  )
}
