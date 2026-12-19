'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { 
  CloudSun, 
  Droplets, 
  Wind, 
  Sparkles, 
  ChevronRight, 
  Calendar, 
  CheckCircle2, 
  AlertCircle,
  Tractor,
  ArrowRight
} from 'lucide-react';

interface WeatherAdvisoryProps {
  district?: string;
  state?: string;
}

export default function WeatherAdvisory({ 
  district = 'North 24 Parganas', 
  state = 'West Bengal' 
}: WeatherAdvisoryProps) {
  const router = useRouter();

  // Simulated agro-weather engine data with seasonal intelligence
  const [weatherData, setWeatherData] = useState({
    temp: 26,
    humidity: 58,
    windSpeed: 9, // km/h
    rainProbability: 5, // %
    soilMoisture: 22, // % (ideal is 18-24% for Super Seeder)
    tillageScore: 94, // 0 - 100
    windowLabel: 'Optimal Tillage Window Active',
    bestWindow: 'Tomorrow 06:30 AM – 11:30 AM',
    equipmentRecommended: 'Super Seeder & Rotavator',
    advisoryText: 'Low humidity and calm wind ensure stubble decomposes rapidly without fungal rot. Ideal for direct wheat/mustard seeding.'
  });

  return (
    <div className="bg-gradient-to-br from-teal-900 via-emerald-900 to-slate-900 rounded-3xl p-5 text-white shadow-xl border border-emerald-500/30 overflow-hidden relative">
      {/* Background glow decoration */}
      <div className="absolute -top-12 -right-12 w-48 h-48 bg-emerald-400/10 rounded-full blur-2xl pointer-events-none" />

      {/* Header */}
      <div className="flex items-center justify-between mb-4 relative z-10">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-xl">
            🌤️
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-400/20 text-emerald-300 px-2 py-0.5 rounded-full border border-emerald-400/30">
                IMD & AI Agro-Advisory
              </span>
              <span className="text-xs text-emerald-300 font-semibold">{district}, {state}</span>
            </div>
            <h3 className="text-base font-black text-white mt-0.5">
              Hyperlocal Weather & AI Tillage Window
            </h3>
          </div>
        </div>

        <button
          onClick={() => router.push('/farmer/weather')}
          className="text-xs font-bold text-emerald-300 hover:text-white flex items-center gap-1 transition-colors bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-xl border border-white/15"
        >
          5-Day View <ChevronRight size={13} />
        </button>
      </div>

      {/* Main Grid: Weather Telemetry + AI Tillage Score */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 relative z-10">
        
        {/* Left: Weather KPIs (2 columns span on small, 2 on md) */}
        <div className="md:col-span-2 bg-white/10 backdrop-blur-md rounded-2xl p-4 border border-white/15 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-black text-white">{weatherData.temp}°C</span>
              <span className="text-xs text-emerald-200">Partly Cloudy · Pleasant</span>
            </div>
            <div className="text-right">
              <span className="text-[10px] font-bold text-emerald-300 uppercase tracking-wider block">Recommended Machine</span>
              <span className="text-xs font-black text-white">{weatherData.equipmentRecommended}</span>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2 pt-2 border-t border-white/10 text-center">
            <div className="bg-white/5 rounded-xl p-2">
              <p className="text-[10px] text-emerald-200/70">Humidity</p>
              <p className="text-xs font-bold text-white mt-0.5">{weatherData.humidity}%</p>
            </div>
            <div className="bg-white/5 rounded-xl p-2">
              <p className="text-[10px] text-emerald-200/70">Wind</p>
              <p className="text-xs font-bold text-white mt-0.5">{weatherData.windSpeed} km/h</p>
            </div>
            <div className="bg-white/5 rounded-xl p-2">
              <p className="text-[10px] text-emerald-200/70">Rain Prob.</p>
              <p className="text-xs font-bold text-emerald-300 mt-0.5">{weatherData.rainProbability}%</p>
            </div>
            <div className="bg-white/5 rounded-xl p-2">
              <p className="text-[10px] text-emerald-200/70">Soil Moisture</p>
              <p className="text-xs font-bold text-emerald-300 mt-0.5">{weatherData.soilMoisture}%</p>
            </div>
          </div>

          <p className="text-[11px] text-emerald-100/80 leading-relaxed italic">
            💡 {weatherData.advisoryText}
          </p>
        </div>

        {/* Right: AI Tillage Window Score & Direct Booking CTA */}
        <div className="bg-gradient-to-br from-emerald-600/40 to-teal-700/40 backdrop-blur-md rounded-2xl p-4 border border-emerald-400/30 flex flex-col justify-between text-center">
          <div>
            <span className="text-[10px] font-black uppercase tracking-wider text-emerald-200">
              AI Tillage Readiness
            </span>
            <div className="flex items-center justify-center gap-1.5 my-1.5">
              <span className="text-3xl font-black text-white">{weatherData.tillageScore}</span>
              <span className="text-xs font-bold text-emerald-300">/ 100</span>
            </div>
            <span className="inline-block px-2.5 py-0.5 bg-emerald-400/20 text-emerald-200 text-[10px] font-bold rounded-full border border-emerald-400/40">
              ✓ {weatherData.windowLabel}
            </span>
            <p className="text-[10px] text-emerald-100 mt-2">
              Best Slot: <strong>{weatherData.bestWindow}</strong>
            </p>
          </div>

          <button
            onClick={() => router.push('/farmer/book')}
            className="w-full mt-3 py-2.5 bg-white hover:bg-emerald-50 text-emerald-900 rounded-xl font-black text-xs shadow-lg transition-transform hover:scale-[1.02] flex items-center justify-center gap-1.5"
          >
            <Tractor size={14} className="text-emerald-700" /> Book for Best Slot
          </button>
        </div>

      </div>
    </div>
  );
}
