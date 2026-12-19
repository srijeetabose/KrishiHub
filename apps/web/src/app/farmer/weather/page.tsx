'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { 
  ArrowLeft, 
  CloudSun, 
  Droplets, 
  Wind, 
  Sun, 
  CloudRain, 
  Tractor, 
  Sparkles, 
  Calendar, 
  CheckCircle2, 
  AlertTriangle,
  Info,
  MapPin,
  ChevronRight,
  TrendingUp
} from 'lucide-react';

interface ForecastDay {
  day: string;
  date: string;
  tempMax: number;
  tempMin: number;
  humidity: number;
  windSpeed: number;
  rainProb: number;
  soilMoisture: number;
  tillageScore: number;
  windowStatus: 'Optimal' | 'Favorable' | 'Sub-optimal' | 'Avoid';
  recommendedMachine: string;
  notes: string;
}

const FORECAST_DAYS: ForecastDay[] = [
  {
    day: 'Today',
    date: '16 Nov',
    tempMax: 28,
    tempMin: 18,
    humidity: 56,
    windSpeed: 8,
    rainProb: 5,
    soilMoisture: 22,
    tillageScore: 94,
    windowStatus: 'Optimal',
    recommendedMachine: 'Super Seeder & Rotavator',
    notes: 'Topsoil dry and crumbly. Perfect moisture retention for direct drilling.',
  },
  {
    day: 'Tomorrow',
    date: '17 Nov',
    tempMax: 29,
    tempMin: 19,
    humidity: 52,
    windSpeed: 10,
    rainProb: 0,
    soilMoisture: 20,
    tillageScore: 96,
    windowStatus: 'Optimal',
    recommendedMachine: 'Super Seeder / Happy Seeder',
    notes: 'Peak tillage window. Calm winds ensure clean mulch placement without drifting.',
  },
  {
    day: 'Wednesday',
    date: '18 Nov',
    tempMax: 29,
    tempMin: 18,
    humidity: 55,
    windSpeed: 11,
    rainProb: 10,
    soilMoisture: 19,
    tillageScore: 91,
    windowStatus: 'Optimal',
    recommendedMachine: 'Straw Baler & Rake',
    notes: 'Residue sufficiently brittle for high-density square/round baling.',
  },
  {
    day: 'Thursday',
    date: '19 Nov',
    tempMax: 27,
    tempMin: 17,
    humidity: 68,
    windSpeed: 16,
    rainProb: 35,
    soilMoisture: 28,
    tillageScore: 68,
    windowStatus: 'Favorable',
    recommendedMachine: 'Rotavator / Mulcher',
    notes: 'Afternoon breeze picking up. Morning shift recommended before 11:30 AM.',
  },
  {
    day: 'Friday',
    date: '20 Nov',
    tempMax: 26,
    tempMin: 16,
    humidity: 74,
    windSpeed: 18,
    rainProb: 55,
    soilMoisture: 36,
    tillageScore: 42,
    windowStatus: 'Avoid',
    recommendedMachine: 'Postpone Heavy Machinery',
    notes: 'Scattered light showers expected. Soil saturation may cause tractor wheel slip.',
  },
];

export default function WeatherAdvisoryPage() {
  const router = useRouter();
  const [selectedDayIndex, setSelectedDayIndex] = useState(0);
  const [district, setDistrict] = useState('North 24 Parganas');
  const [state, setState] = useState('West Bengal');

  const selected = FORECAST_DAYS[selectedDayIndex];

  return (
    <div className="min-h-screen bg-slate-50 pb-12">
      
      {/* Header */}
      <div className="bg-gradient-to-r from-emerald-800 to-teal-800 text-white px-4 pt-6 pb-12 shadow-lg">
        <div className="max-w-3xl mx-auto">
          <div className="flex items-center justify-between mb-4">
            <button 
              onClick={() => router.push('/farmer')}
              className="p-2.5 bg-white/10 hover:bg-white/20 rounded-2xl transition-colors flex items-center gap-2 text-sm font-semibold"
            >
              <ArrowLeft size={18} /> Back to Dashboard
            </button>
            <div className="flex items-center gap-1.5 bg-black/20 px-3 py-1.5 rounded-full text-xs font-semibold">
              <MapPin size={13} className="text-emerald-300" />
              <span>{district}, {state}</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center text-2xl">
              🌤️
            </div>
            <div>
              <span className="text-xs text-emerald-200 font-bold uppercase tracking-wider">
                KrishiHub Agro-Meteorology
              </span>
              <h1 className="text-2xl font-black">Hyperlocal Weather & AI Tillage Window</h1>
              <p className="text-xs text-emerald-100 mt-0.5">
                Precision soil-moisture and aerodynamic advice for residue mulching and direct seeding.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Main Container */}
      <div className="max-w-3xl mx-auto px-4 -mt-6 space-y-5">
        
        {/* Selected Day Hero Card */}
        <div className="bg-white rounded-3xl p-6 shadow-md border border-slate-200/80 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                Selected Advisory Day
              </span>
              <h2 className="text-xl font-black text-slate-800 mt-0.5">
                {selected.day} ({selected.date})
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <span className={`px-3 py-1 rounded-full text-xs font-black border ${
                selected.windowStatus === 'Optimal'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : selected.windowStatus === 'Favorable'
                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                  : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}>
                ● {selected.windowStatus} Window
              </span>

              <div className="px-3 py-1 bg-slate-100 rounded-full text-xs font-black text-slate-700">
                Score: {selected.tillageScore}/100
              </div>
            </div>
          </div>

          {/* Metrics Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            <div className="bg-slate-50 rounded-2xl p-3 border border-slate-200/60">
              <p className="text-[11px] text-slate-400 font-semibold">Temperature</p>
              <p className="text-base font-black text-slate-800 mt-1">{selected.tempMax}° / {selected.tempMin}°C</p>
              <p className="text-[10px] text-slate-500 mt-0.5">Day / Night</p>
            </div>

            <div className="bg-slate-50 rounded-2xl p-3 border border-slate-200/60">
              <p className="text-[11px] text-slate-400 font-semibold">Soil Moisture</p>
              <p className="text-base font-black text-emerald-600 mt-1">{selected.soilMoisture}%</p>
              <p className="text-[10px] text-emerald-700 font-semibold mt-0.5">Ideal (18-24%)</p>
            </div>

            <div className="bg-slate-50 rounded-2xl p-3 border border-slate-200/60">
              <p className="text-[11px] text-slate-400 font-semibold">Wind Velocity</p>
              <p className="text-base font-black text-slate-800 mt-1">{selected.windSpeed} km/h</p>
              <p className="text-[10px] text-slate-500 mt-0.5">Calm / Gentle</p>
            </div>

            <div className="bg-slate-50 rounded-2xl p-3 border border-slate-200/60">
              <p className="text-[11px] text-slate-400 font-semibold">Precipitation</p>
              <p className="text-base font-black text-blue-600 mt-1">{selected.rainProb}%</p>
              <p className="text-[10px] text-slate-500 mt-0.5">Rain Threat</p>
            </div>
          </div>

          {/* AI Recommendation Banner */}
          <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4 text-emerald-900 text-xs space-y-1.5">
            <p className="font-bold flex items-center gap-1.5 text-emerald-800">
              <Sparkles className="w-4 h-4 text-emerald-600" /> Agronomist Window Verdict:
            </p>
            <p className="text-slate-700 leading-relaxed font-medium">
              {selected.notes}
            </p>
            <div className="pt-2 flex items-center justify-between text-emerald-800 font-bold border-t border-emerald-200/60">
              <span>🚜 Best Implement: <strong>{selected.recommendedMachine}</strong></span>
              <button 
                onClick={() => router.push(`/farmer/book?date=${selected.date}`)}
                className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black shadow-sm transition-transform hover:scale-105 flex items-center gap-1"
              >
                Book for this Date <ChevronRight size={13} />
              </button>
            </div>
          </div>
        </div>

        {/* 5-Day Strip Selector */}
        <div className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200/80 space-y-3">
          <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
            <Calendar size={16} className="text-emerald-600" /> 5-Day Tillage Horizon Forecast
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
            {FORECAST_DAYS.map((f, idx) => {
              const isSelected = selectedDayIndex === idx;
              return (
                <button
                  key={f.day}
                  onClick={() => setSelectedDayIndex(idx)}
                  className={`p-3 rounded-2xl border text-center transition-all ${
                    isSelected 
                      ? 'bg-gradient-to-b from-emerald-500 to-teal-600 text-white border-emerald-600 shadow-md scale-[1.02]' 
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  <p className={`text-xs font-black ${isSelected ? 'text-white' : 'text-slate-800'}`}>{f.day}</p>
                  <p className={`text-[10px] ${isSelected ? 'text-emerald-100' : 'text-slate-400'}`}>{f.date}</p>
                  <div className="my-1.5 text-lg font-black">{f.tempMax}°</div>
                  <div className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                    isSelected 
                      ? 'bg-white/20 text-white' 
                      : f.windowStatus === 'Optimal' 
                      ? 'bg-emerald-100 text-emerald-800' 
                      : 'bg-amber-100 text-amber-800'
                  }`}>
                    {f.windowStatus}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Daily Tillage Guidelines Card */}
        <div className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200/80 space-y-3">
          <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
            <Info size={16} className="text-blue-600" /> Scientific Tillage Parameters
          </h3>

          <div className="space-y-2 text-xs text-slate-600 leading-relaxed">
            <div className="p-3 bg-slate-50 rounded-xl flex items-start gap-2">
              <CheckCircle2 size={15} className="text-emerald-600 flex-shrink-0 mt-0.5" />
              <span>
                <strong>Super Seeder & Happy Seeder:</strong> Work best when soil moisture is between 18% and 24%. Excess moisture (&gt;30%) causes seed slot compaction, while dry soil (&lt;14%) impairs germination.
              </span>
            </div>
            <div className="p-3 bg-slate-50 rounded-xl flex items-start gap-2">
              <CheckCircle2 size={15} className="text-emerald-600 flex-shrink-0 mt-0.5" />
              <span>
                <strong>Straw Baler & Rake:</strong> Ideal during afternoon hours (12:00 PM – 04:00 PM) when humidity drops below 55% and sun exposure maximizes dry matter compression without mold.
              </span>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
