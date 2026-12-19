'use client';

import { useState, useEffect } from 'react';
import { 
  Flame, 
  Satellite, 
  ShieldAlert, 
  Navigation, 
  Tractor, 
  CheckCircle2, 
  Clock, 
  MapPin, 
  Wind, 
  Sparkles, 
  RefreshCw, 
  AlertTriangle,
  Send,
  Radio,
  FileCheck2,
  TrendingDown
} from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

interface Hotspot {
  id: string;
  lat: number;
  lng: number;
  acq_datetime: string;
  confidence: string;
  brightness: number;
  frp_mw: number;
  source: string;
  location: string;
  state: string;
  district: string;
  crop: string;
  acres_at_risk: number;
  smoke_direction: string;
  aqi_threat: string;
  nearest_machine: string;
  nearest_machine_id: string;
  status: 'active_alert' | 'intercepted';
}

interface Interception {
  id: string;
  hotspot_id: string;
  location: string;
  lat: number;
  lng: number;
  machine_id: string;
  machine_name: string;
  dispatched_to: string;
  status: 'en_route' | 'arrived' | 'completed';
  eta_mins: number;
  dispatched_at: string;
  acres_saved: number;
  co2e_prevented_t: number;
}

export default function FireSentinelPage() {
  const [hotspots, setHotspots] = useState<Hotspot[]>([]);
  const [interceptions, setInterceptions] = useState<Interception[]>([]);
  const [selectedRegion, setSelectedRegion] = useState<string>('All');
  const [loading, setLoading] = useState(false);
  const [dispatchingId, setDispatchingId] = useState<string | null>(null);
  const [modalHotspot, setModalHotspot] = useState<Hotspot | null>(null);
  const [farmerLead, setFarmerLead] = useState('');
  const [dispatchNotes, setDispatchNotes] = useState('Govt 80% DBT Subsidized Zero-Smoke Mulch Unit');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const fetchSentinelData = async () => {
    setLoading(true);
    try {
      const [hRes, iRes] = await Promise.all([
        fetch(`${API}/api/v1/burning/hotspots`),
        fetch(`${API}/api/v1/burning/interceptions`)
      ]);
      if (hRes.ok) {
        const hData = await hRes.json();
        setHotspots(hData.hotspots || []);
      }
      if (iRes.ok) {
        const iData = await iRes.json();
        setInterceptions(iData.interceptions || []);
      }
    } catch {
      // Fallback
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSentinelData();
    const timer = setInterval(fetchSentinelData, 12000);
    return () => clearInterval(timer);
  }, []);

  const handleInterceptDispatch = async () => {
    if (!modalHotspot) return;
    setDispatchingId(modalHotspot.id);
    try {
      const res = await fetch(`${API}/api/v1/burning/intercept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotspotId: modalHotspot.id,
          machineId: modalHotspot.nearest_machine_id,
          machineName: modalHotspot.nearest_machine.split('(')[0].trim(),
          targetLocation: modalHotspot.location,
          farmerName: farmerLead || 'Cluster Farmer Lead',
          notes: dispatchNotes
        })
      });

      if (res.ok) {
        setToastMessage(`⚡ Interceptor dispatched to ${modalHotspot.location}! Machine en route.`);
        setModalHotspot(null);
        setFarmerLead('');
        fetchSentinelData();
      }
    } catch {
      setToastMessage('Failed to dispatch interceptor. Please check API server.');
    } finally {
      setDispatchingId(null);
      setTimeout(() => setToastMessage(null), 5000);
    }
  };

  const filteredHotspots = hotspots.filter(h => {
    if (selectedRegion === 'All') return true;
    return h.state.toLowerCase().includes(selectedRegion.toLowerCase());
  });

  const activeAlertsCount = hotspots.filter(h => h.status === 'active_alert').length;
  const interceptedCount = interceptions.length;
  const totalAcresAtRisk = hotspots.reduce((acc, h) => acc + (h.acres_at_risk || 0), 0);
  const totalCo2eSaved = interceptions.reduce((acc, i) => acc + (i.co2e_prevented_t || 0), 0);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-gray-50 to-emerald-50/20 p-6 space-y-6">
      
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-6 right-6 z-50 bg-emerald-700 text-white px-5 py-3.5 rounded-2xl shadow-xl flex items-center gap-3 border border-emerald-500 animate-in fade-in slide-in-from-top-4">
          <Sparkles className="w-5 h-5 text-emerald-200" />
          <span className="font-semibold text-sm">{toastMessage}</span>
        </div>
      )}

      {/* Header Banner */}
      <div className="bg-white rounded-3xl p-6 shadow-sm border border-slate-200/80 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 mb-1.5">
            <span className="px-3 py-1 bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold rounded-full flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-rose-600 animate-pulse" /> Live Satellite Feed
            </span>
            <span className="px-2.5 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-medium rounded-full">
              ISRO INSAT-3D & NASA VIIRS Active
            </span>
          </div>
          <h1 className="text-2xl font-black text-slate-800 tracking-tight flex items-center gap-2">
            🛰️ Satellite Fire Sentinel & Auto-Dispatch
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Real-time thermal anomaly detection across West Bengal, Punjab & Haryana with 1-click CRM interceptor dispatch.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button 
            onClick={fetchSentinelData}
            disabled={loading}
            className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold rounded-2xl flex items-center gap-2 transition-all"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh Telemetry
          </button>
        </div>
      </div>

      {/* 4 Metric Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Active Hotspots</span>
            <div className="p-2 bg-rose-50 text-rose-600 rounded-xl">
              <Flame className="w-5 h-5" />
            </div>
          </div>
          <p className="text-3xl font-black text-slate-800 mt-2">{activeAlertsCount}</p>
          <div className="text-xs text-rose-600 font-semibold mt-1 flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5" /> High fire danger detected
          </div>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Acreage At Risk</span>
            <div className="p-2 bg-amber-50 text-amber-600 rounded-xl">
              <Wind className="w-5 h-5" />
            </div>
          </div>
          <p className="text-3xl font-black text-slate-800 mt-2">{totalAcresAtRisk.toFixed(1)} <span className="text-sm font-semibold text-slate-400">acres</span></p>
          <p className="text-xs text-slate-500 mt-1">Across {hotspots.length} target clusters</p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Interceptions Dispatched</span>
            <div className="p-2 bg-blue-50 text-blue-600 rounded-xl">
              <Navigation className="w-5 h-5" />
            </div>
          </div>
          <p className="text-3xl font-black text-slate-800 mt-2">{interceptedCount}</p>
          <p className="text-xs text-blue-600 font-semibold mt-1">⚡ CRM units dispatched on site</p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">CO₂e Averted</span>
            <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl">
              <TrendingDown className="w-5 h-5" />
            </div>
          </div>
          <p className="text-3xl font-black text-emerald-600 mt-2">{totalCo2eSaved.toFixed(1)} <span className="text-sm font-semibold text-emerald-600/70">tons</span></p>
          <p className="text-xs text-emerald-700 font-semibold mt-1">From zero-smoke field tilling</p>
        </div>
      </div>

      {/* Main Grid: Live Hotspots Feed + Active Missions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left Column: Live Hotspots Feed (2 Cols) */}
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm space-y-5">
            
            {/* Filter Tabs */}
            <div className="flex items-center justify-between flex-wrap gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-rose-500" />
                <h2 className="font-black text-slate-800 text-lg">Thermal Hotspot Ingestion</h2>
              </div>

              <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-2xl text-xs font-bold">
                {['All', 'West Bengal', 'Punjab', 'Haryana'].map(region => (
                  <button
                    key={region}
                    onClick={() => setSelectedRegion(region)}
                    className={`px-3 py-1.5 rounded-xl transition-all ${
                      selectedRegion === region
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    {region}
                  </button>
                ))}
              </div>
            </div>

            {/* Hotspots List */}
            <div className="space-y-3.5">
              {filteredHotspots.length === 0 ? (
                <div className="text-center py-10 text-slate-400">
                  <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto mb-2 opacity-50" />
                  <p className="text-sm font-semibold">No active burning threats detected in {selectedRegion}.</p>
                </div>
              ) : (
                filteredHotspots.map(hs => (
                  <div 
                    key={hs.id}
                    className={`rounded-2xl p-5 border transition-all ${
                      hs.status === 'intercepted'
                        ? 'bg-slate-50/70 border-slate-200 opacity-80'
                        : 'bg-white border-rose-200/80 shadow-sm hover:shadow-md'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            hs.status === 'intercepted'
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                              : 'bg-rose-100 text-rose-800 border border-rose-200 flex items-center gap-1'
                          }`}>
                            {hs.status === 'intercepted' ? '✓ INTERCEPTED' : '🔥 ACTIVE ANOMALY'}
                          </span>
                          <span className="text-xs font-semibold text-slate-400">{hs.source}</span>
                          <span className="text-xs font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md">
                            FRP: {hs.frp_mw} MW
                          </span>
                        </div>

                        <h3 className="text-base font-bold text-slate-800 mt-2 flex items-center gap-1.5">
                          <MapPin className="w-4 h-4 text-rose-500" />
                          {hs.location}
                        </h3>

                        <div className="flex items-center gap-4 text-xs text-slate-500 mt-1 flex-wrap">
                          <span>Crop: <strong>{hs.crop}</strong></span>
                          <span>At Risk: <strong>{hs.acres_at_risk} acres</strong></span>
                          <span>Smoke: <strong>{hs.smoke_direction}</strong></span>
                        </div>
                      </div>

                      {/* Action Button */}
                      <div className="flex-shrink-0">
                        {hs.status === 'intercepted' ? (
                          <div className="text-right">
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-200">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Unit Dispatched
                            </span>
                          </div>
                        ) : (
                          <button
                            onClick={() => {
                              setModalHotspot(hs);
                              setFarmerLead(`Farmer Cluster Lead (${hs.district})`);
                            }}
                            className="w-full sm:w-auto px-4 py-2.5 bg-gradient-to-r from-rose-600 to-amber-600 hover:from-rose-700 hover:to-amber-700 text-white rounded-xl text-xs font-black shadow-md shadow-rose-200 flex items-center justify-center gap-2 transition-all"
                          >
                            <Tractor className="w-4 h-4" /> ⚡ Auto-Dispatch Interceptor
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Nearest Machine Footer */}
                    <div className="mt-3.5 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                      <span className="flex items-center gap-1.5 font-medium text-slate-700">
                        🚜 Nearest CRM Unit: <strong className="text-emerald-700">{hs.nearest_machine}</strong>
                      </span>
                      <span className="text-rose-600 font-semibold">{hs.aqi_threat}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Active Interception Missions Log */}
        <div className="space-y-4">
          <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
              <Navigation className="w-5 h-5 text-blue-600" />
              <h2 className="font-black text-slate-800 text-lg">Active Missions</h2>
            </div>

            <p className="text-xs text-slate-500">
              Machinery dispatched directly to farmer fields to mulch crop residue before burning occurs.
            </p>

            <div className="space-y-3">
              {interceptions.map(mission => (
                <div key={mission.id} className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-bold text-slate-500">{mission.id}</span>
                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                      mission.status === 'arrived' 
                        ? 'bg-emerald-100 text-emerald-800' 
                        : 'bg-blue-100 text-blue-800 animate-pulse'
                    }`}>
                      {mission.status === 'arrived' ? 'ARRIVED ON SITE' : `EN ROUTE (${mission.eta_mins}m)`}
                    </span>
                  </div>

                  <p className="text-sm font-bold text-slate-800">{mission.machine_name}</p>
                  <p className="text-xs text-slate-500 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" /> {mission.location}
                  </p>

                  <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between text-xs font-semibold text-emerald-700">
                    <span>{mission.acres_saved} acres saved</span>
                    <span>+{mission.co2e_prevented_t}t CO₂e avoided</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-gradient-to-r from-emerald-50 to-teal-50 rounded-2xl p-4 border border-emerald-200 text-xs space-y-1.5 text-emerald-900">
              <p className="font-bold flex items-center gap-1.5">
                <FileCheck2 className="w-4 h-4 text-emerald-700" /> Zero-Burn Direct DBT Benefit
              </p>
              <p className="text-[11px] text-emerald-700 leading-relaxed">
                Intercepted farmers receive free CRM tilling subsidized under Central CRM Scheme Component 3, earning 250 Green Credit points per acre.
              </p>
            </div>
          </div>
        </div>

      </div>

      {/* Interception Dispatch Modal */}
      {modalHotspot && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-5 animate-in fade-in zoom-in-95">
            <div className="flex items-start justify-between">
              <div>
                <span className="px-2.5 py-0.5 bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold rounded-full">
                  Emergency Interceptor Dispatch
                </span>
                <h3 className="text-xl font-black text-slate-800 mt-1">
                  Dispatch CRM Machinery
                </h3>
              </div>
              <button 
                onClick={() => setModalHotspot(null)}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400"
              >
                ✕
              </button>
            </div>

            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Target Hotspot:</span>
                <span className="font-bold text-slate-800">{modalHotspot.id} ({modalHotspot.location})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Acreage at Risk:</span>
                <span className="font-bold text-slate-800">{modalHotspot.acres_at_risk} acres</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Recommended Unit:</span>
                <span className="font-bold text-emerald-700">{modalHotspot.nearest_machine}</span>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Farmer Contact / Cluster Lead</label>
                <input 
                  type="text" 
                  value={farmerLead} 
                  onChange={e => setFarmerLead(e.target.value)}
                  placeholder="e.g. Sayan Adhikari (+91 91236 91332)"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Dispatch Protocol Notes</label>
                <input 
                  type="text" 
                  value={dispatchNotes} 
                  onChange={e => setDispatchNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setModalHotspot(null)}
                className="px-4 py-2.5 rounded-xl text-slate-600 hover:bg-slate-100 text-sm font-semibold transition-all"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(dispatchingId)}
                onClick={handleInterceptDispatch}
                className="px-5 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-sm font-bold rounded-xl shadow-lg shadow-emerald-200 flex items-center gap-2 transition-all disabled:opacity-50"
              >
                {dispatchingId ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                Confirm & Dispatch Unit
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
