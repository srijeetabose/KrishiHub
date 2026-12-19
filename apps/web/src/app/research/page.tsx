'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  ChevronLeft, Database, FlaskConical, BarChart3, Loader2,
  CheckCircle2, AlertTriangle, Info, Download, Play, RefreshCw,
  FileText, Cpu, Satellite, Tractor, Brain, Shield, ExternalLink,
  TrendingUp, Clock, Zap, BookOpen
} from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

interface DatasetInfo {
  name: string;
  source: string;
  url?: string;
  size?: string;
  licence: string;
  type: 'real_world' | 'synthetic';
  note?: string;
  important?: string;
}

interface ModelResult {
  model_name: string;
  accuracy: number;
  precision: number;
  recall: number;
  f1_macro: number;
  confusion_matrix: number[][];
  train_samples: number;
  test_samples: number;
  training_time_sec: number;
  feature_importances?: Record<string, number>;
}

interface TrainingResults {
  status: string;
  models?: Record<string, ModelResult>;
  trained_at?: string;
  metadata?: Record<string, any>;
  disclaimer?: string;
  message?: string;
}

interface DatasetStatus {
  inventory?: { datasets: Record<string, DatasetInfo>; notes: string[] };
  download_status?: Record<string, any>;
  training_status?: TrainingResults;
}

const TYPE_BADGE = {
  real_world: 'bg-emerald-100 text-emerald-700',
  synthetic:  'bg-blue-100 text-blue-700',
};

const DATASET_ICONS: Record<string, typeof Tractor> = {
  lindia_tractor:  Tractor,
  tractorcan_gps:  Tractor,
  crop_burn_hf:    Satellite,
  punjab_field_geom: Satellite,
  nasa_firms:      Satellite,
  synthetic_iot:   Cpu,
};

function ConfidenceBar({ value, max = 1, color = 'bg-blue-500' }: { value: number; max?: number; color?: string }) {
  const pct = Math.min((value / max) * 100, 100);
  return (
    <div className="w-full bg-gray-100 rounded-full h-2">
      <div className={`h-2 rounded-full transition-all duration-500 ${color}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

function MetricCard({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="bg-gray-50 rounded-xl p-3 text-center">
      <div className={`text-xl font-bold ${color}`}>{value}</div>
      <div className="text-xs text-gray-500 mt-0.5">{label}</div>
    </div>
  );
}

function ModelResultCard({ name, result }: { name: string; result: ModelResult }) {
  const [expanded, setExpanded] = useState(false);
  const f1Pct = Math.round(result.f1_macro * 100);
  const color = f1Pct >= 80 ? 'text-emerald-600' : f1Pct >= 60 ? 'text-amber-600' : 'text-red-600';
  const bar   = f1Pct >= 80 ? 'bg-emerald-500' : f1Pct >= 60 ? 'bg-amber-400' : 'bg-red-500';

  return (
    <div className="border rounded-xl bg-white overflow-hidden">
      <div className="p-4 cursor-pointer" onClick={() => setExpanded(!expanded)}>
        <div className="flex items-center justify-between mb-2">
          <div className="font-semibold text-gray-800">{result.model_name}</div>
          <div className={`text-lg font-bold ${color}`}>{f1Pct}% F1</div>
        </div>
        <ConfidenceBar value={result.f1_macro} color={bar} />
        <div className="grid grid-cols-3 gap-2 mt-3 text-xs text-gray-600">
          <div>Acc: <strong>{Math.round(result.accuracy * 100)}%</strong></div>
          <div>Train: <strong>{result.train_samples.toLocaleString()}</strong></div>
          <div>Time: <strong>{result.training_time_sec}s</strong></div>
        </div>
      </div>
      {expanded && (
        <div className="border-t p-4 bg-gray-50 space-y-4">
          <div className="grid grid-cols-4 gap-2">
            <MetricCard label="Accuracy"  value={`${Math.round(result.accuracy * 100)}%`}  color="text-blue-600" />
            <MetricCard label="Precision" value={`${Math.round(result.precision * 100)}%`} color="text-purple-600" />
            <MetricCard label="Recall"    value={`${Math.round(result.recall * 100)}%`}    color="text-orange-600" />
            <MetricCard label="Macro F1"  value={`${Math.round(result.f1_macro * 100)}%`}  color={color} />
          </div>

          {/* Confusion Matrix */}
          {result.confusion_matrix?.length > 0 && (
            <div>
              <div className="text-xs font-semibold text-gray-600 mb-2">Confusion Matrix</div>
              <div className="overflow-x-auto">
                <table className="text-xs border-collapse">
                  <tbody>
                    {result.confusion_matrix.map((row, i) => (
                      <tr key={i}>
                        {row.map((val, j) => (
                          <td key={j} className={`w-10 h-10 text-center border ${
                            i === j ? 'bg-blue-100 font-bold text-blue-700' : 'bg-gray-50 text-gray-600'
                          }`}>
                            {val}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Feature importances */}
          {result.feature_importances && (
            <div>
              <div className="text-xs font-semibold text-gray-600 mb-2">Top Feature Importances</div>
              <div className="space-y-1.5">
                {Object.entries(result.feature_importances)
                  .sort((a, b) => b[1] - a[1])
                  .slice(0, 6)
                  .map(([feat, imp]) => (
                    <div key={feat} className="flex items-center gap-2 text-xs">
                      <span className="w-32 truncate text-gray-600 capitalize">{feat.replace(/_/g, ' ')}</span>
                      <div className="flex-1 bg-gray-100 rounded h-1.5">
                        <div className="h-1.5 rounded bg-blue-400" style={{ width: `${imp * 100}%` }} />
                      </div>
                      <span className="w-10 text-right text-gray-500">{(imp * 100).toFixed(1)}%</span>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function DatasetCard({ id, info }: { id: string; info: DatasetInfo }) {
  const Icon = DATASET_ICONS[id] || Database;
  return (
    <div className={`border rounded-xl p-4 ${info.type === 'synthetic' ? 'border-blue-200 bg-blue-50/50' : 'border-gray-200 bg-white'}`}>
      <div className="flex items-start justify-between mb-2">
        <div className="flex items-center gap-2">
          <Icon className="w-5 h-5 text-gray-500 flex-shrink-0" />
          <div className="font-semibold text-gray-800 text-sm">{info.name}</div>
        </div>
        <span className={`text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0 ml-2 ${TYPE_BADGE[info.type]}`}>
          {info.type === 'real_world' ? 'Real Data' : 'Synthetic'}
        </span>
      </div>
      <div className="text-xs text-gray-500 mb-2">{info.source}</div>
      {info.size && <div className="text-xs text-gray-600 mb-1"><strong>Size:</strong> {info.size}</div>}
      <div className="text-xs text-gray-600 mb-2">
        <strong>Licence:</strong>{' '}
        <span className={info.licence.includes('NC') ? 'text-amber-600 font-medium' : 'text-emerald-600 font-medium'}>
          {info.licence}
        </span>
      </div>
      {info.note && (
        <div className="text-xs text-blue-700 bg-blue-50 rounded-lg p-2 mt-1">{info.note}</div>
      )}
      {info.important && (
        <div className="text-xs text-red-700 bg-red-50 rounded-lg p-2 mt-1 font-medium">
          ⚠️ {info.important}
        </div>
      )}
      {info.url && (
        <a href={info.url} target="_blank" rel="noopener noreferrer"
          className="text-xs text-blue-500 hover:text-blue-700 flex items-center gap-1 mt-2">
          <ExternalLink className="w-3 h-3" /> View dataset
        </a>
      )}
    </div>
  );
}

export default function ResearchPage() {
  const [status, setStatus] = useState<DatasetStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetching, setFetching] = useState(false);
  const [training, setTraining] = useState(false);
  const [simScenario, setSimScenario] = useState('working');
  const [simResult, setSimResult] = useState<any>(null);
  const [simRunning, setSimRunning] = useState(false);
  const [nbr, setNbr] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'inventory' | 'training' | 'simulator' | 'burn'>('inventory');

  const loadStatus = useCallback(async () => {
    try {
      const r = await fetch(`${API}/api/v1/research/status`);
      if (r.ok) setStatus(await r.json());
    } catch { /* engine not started yet */ }
    setLoading(false);
  }, []);

  useEffect(() => { loadStatus(); }, [loadStatus]);

  const fetchDatasets = async () => {
    setFetching(true); setError(null);
    try {
      const r = await fetch(`${API}/api/v1/research/dataset/fetch`, { method: 'POST' });
      const d = await r.json();
      if (!r.ok) throw new Error(d.detail || d.error);
      await loadStatus();
    } catch (e: any) { setError(e.message); }
    setFetching(false);
  };

  const trainModels = async () => {
    setTraining(true); setError(null);
    try {
      const r = await fetch(`${API}/api/v1/research/train/activity`, { method: 'POST' });
      const d = await r.json();
      if (!r.ok) throw new Error(d.detail || d.error);
      await loadStatus();
    } catch (e: any) { setError(e.message); }
    setTraining(false);
  };

  const runSimulation = async () => {
    setSimRunning(true); setError(null);
    try {
      const r = await fetch(`${API}/api/v1/research/simulate/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario: simScenario, n: 20 }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.detail || d.error);
      setSimResult(d);
    } catch (e: any) { setError(e.message); }
    setSimRunning(false);
  };

  const evaluateNBR = async () => {
    try {
      const r = await fetch(`${API}/api/v1/research/burn/nbr/evaluate`);
      setNbr(await r.json());
    } catch (e: any) { setError(e.message); }
  };

  const trainingStatus = status?.training_status;
  const models = trainingStatus?.models;
  const inventory = status?.inventory?.datasets || {};

  const TABS = [
    { id: 'inventory', label: 'Dataset Inventory', icon: Database },
    { id: 'training',  label: 'ML Results',        icon: Brain },
    { id: 'simulator', label: 'IoT Simulator',     icon: Cpu },
    { id: 'burn',      label: 'Burn Intelligence',  icon: Satellite },
  ] as const;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-purple-50">
      {/* Header */}
      <div className="bg-white border-b shadow-sm sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/dashboard" className="p-2 rounded-lg hover:bg-gray-100 transition-colors">
              <ChevronLeft className="w-5 h-5 text-gray-600" />
            </Link>
            <div>
              <h1 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                <FlaskConical className="w-5 h-5 text-purple-600" />
                AI Research Lab
              </h1>
              <p className="text-xs text-gray-500">Public datasets · ML experiments · Synthetic simulator</p>
            </div>
          </div>
          <button onClick={loadStatus} className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-gray-50 border rounded-lg hover:bg-gray-100">
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
        {/* Tabs */}
        <div className="max-w-7xl mx-auto px-4 flex gap-1 pb-0">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} onClick={() => setActiveTab(id as any)}
              className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                activeTab === id
                  ? 'border-purple-600 text-purple-700'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}>
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-6">
        {error && (
          <div className="mb-4 bg-red-50 border border-red-200 rounded-xl p-4 text-red-700 text-sm flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            {error}
          </div>
        )}

        {/* Dataset Inventory Tab */}
        {activeTab === 'inventory' && (
          <div className="space-y-5">
            {/* Notice */}
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
              <Info className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
              <div className="text-sm text-amber-800">
                <strong>Research transparency:</strong> All real-world datasets are cited and attributed.
                Synthetic data is always tagged <code className="bg-amber-100 px-1 rounded">data_source: synthetic_simulator</code>.
                Results from synthetic data are demonstration-only and cannot be claimed as real-world validation.
              </div>
            </div>

            {/* Download actions */}
            <div className="flex gap-3 flex-wrap">
              <button onClick={fetchDatasets} disabled={fetching}
                className="flex items-center gap-2 px-5 py-2.5 bg-purple-600 text-white rounded-xl hover:bg-purple-700 disabled:opacity-50 text-sm font-medium transition-colors">
                {fetching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                {fetching ? 'Downloading…' : 'Download Tractor Datasets'}
              </button>
              <a href="https://github.com/lindiap/tractor-field-operations-dataset" target="_blank"
                className="flex items-center gap-2 px-4 py-2.5 bg-gray-800 text-white rounded-xl hover:bg-gray-900 text-sm font-medium transition-colors">
                <ExternalLink className="w-4 h-4" /> Lindia Dataset GitHub
              </a>
              <a href="https://huggingface.co/datasets/munish0838/crop-burn-detection-labeled" target="_blank"
                className="flex items-center gap-2 px-4 py-2.5 bg-orange-500 text-white rounded-xl hover:bg-orange-600 text-sm font-medium transition-colors">
                <Satellite className="w-4 h-4" /> HuggingFace Burn Dataset
              </a>
            </div>

            {/* Dataset cards */}
            {loading ? (
              <div className="flex justify-center py-16"><Loader2 className="w-7 h-7 animate-spin text-purple-500" /></div>
            ) : (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                {Object.entries(inventory).map(([id, info]) => (
                  <DatasetCard key={id} id={id} info={info as DatasetInfo} />
                ))}
                {Object.keys(inventory).length === 0 && (
                  <div className="col-span-3 text-center py-10 text-gray-400">
                    <Database className="w-10 h-10 mx-auto mb-3 opacity-30" />
                    AI engine is not running. Start it to see dataset inventory.
                  </div>
                )}
              </div>
            )}

            {/* Licence notes */}
            {status?.inventory?.notes && (
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
                <div className="font-semibold text-blue-700 text-sm mb-2 flex items-center gap-2">
                  <Shield className="w-4 h-4" /> Licence & Attribution Notes
                </div>
                <ul className="space-y-1">
                  {status.inventory.notes.map((n, i) => (
                    <li key={i} className="text-xs text-blue-800 flex items-start gap-2">
                      <span className="text-blue-400 mt-0.5">•</span> {n}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* ML Results Tab */}
        {activeTab === 'training' && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-bold text-gray-800">Activity Classification Models</h2>
                <p className="text-xs text-gray-500 mt-0.5">Random Forest · XGBoost · SVM · Session-based split</p>
              </div>
              <button onClick={trainModels} disabled={training}
                className="flex items-center gap-2 px-5 py-2.5 bg-purple-600 text-white rounded-xl hover:bg-purple-700 disabled:opacity-50 text-sm font-medium transition-colors">
                {training ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                {training ? 'Training…' : 'Train All Models'}
              </button>
            </div>

            {trainingStatus?.status === 'not_trained' && (
              <div className="bg-white rounded-xl border p-10 text-center">
                <Brain className="w-12 h-12 text-gray-200 mx-auto mb-3" />
                <div className="text-gray-500 text-sm mb-1">No training results yet</div>
                <div className="text-xs text-gray-400 mb-4">
                  Fetch the tractor datasets first, then click "Train All Models"
                </div>
              </div>
            )}

            {trainingStatus?.disclaimer && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-700 flex items-start gap-2">
                <Info className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
                {trainingStatus.disclaimer}
              </div>
            )}

            {models && (
              <div className="space-y-4">
                {/* Comparison bar chart */}
                <div className="bg-white rounded-xl border p-5">
                  <div className="font-semibold text-gray-700 text-sm mb-4 flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-purple-500" />
                    Model Comparison — Macro F1
                  </div>
                  <div className="space-y-3">
                    {Object.entries(models)
                      .sort((a, b) => b[1].f1_macro - a[1].f1_macro)
                      .map(([name, r]) => {
                        const pct = Math.round(r.f1_macro * 100);
                        const color = pct >= 80 ? 'bg-emerald-500' : pct >= 60 ? 'bg-amber-400' : 'bg-red-400';
                        return (
                          <div key={name} className="flex items-center gap-3">
                            <span className="w-28 text-xs text-gray-600 capitalize">{r.model_name}</span>
                            <div className="flex-1 bg-gray-100 rounded-full h-3">
                              <div className={`h-3 rounded-full transition-all ${color}`} style={{ width: `${pct}%` }} />
                            </div>
                            <span className="w-12 text-right text-xs font-bold text-gray-700">{pct}%</span>
                          </div>
                        );
                      })}
                  </div>
                </div>
                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {Object.entries(models).map(([name, r]) => (
                    <ModelResultCard key={name} name={name} result={r} />
                  ))}
                </div>
                {trainingStatus.trained_at && (
                  <div className="text-xs text-gray-400">
                    Trained: {new Date(trainingStatus.trained_at).toLocaleString()}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* IoT Simulator Tab */}
        {activeTab === 'simulator' && (
          <div className="space-y-5">
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-start gap-3">
              <Cpu className="w-5 h-5 text-blue-500 flex-shrink-0 mt-0.5" />
              <div className="text-sm text-blue-800">
                <strong>Synthetic data only.</strong> All readings are tagged{' '}
                <code className="bg-blue-100 px-1 rounded">data_source: synthetic_simulator</code>.
                These demonstrate the pipeline but cannot be used for real-world accuracy claims.
                To run continuously on MQTT, use: <code className="bg-blue-100 px-1 rounded">python services/simulator/synthetic_iot.py</code>
              </div>
            </div>

            <div className="bg-white rounded-xl border p-5">
              <div className="font-semibold text-gray-700 mb-4 text-sm flex items-center gap-2">
                <Zap className="w-4 h-4 text-blue-500" />
                Generate Sample Telemetry
              </div>
              <div className="flex flex-wrap gap-2 mb-4">
                {['working', 'turning', 'transit', 'idle', 'overheating', 'abnormal_vib', 'gps_failure'].map(s => (
                  <button key={s} onClick={() => setSimScenario(s)}
                    className={`text-xs px-3 py-1.5 rounded-lg capitalize transition-colors ${
                      simScenario === s ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-blue-50'
                    }`}>
                    {s.replace(/_/g, ' ')}
                  </button>
                ))}
              </div>
              <button onClick={runSimulation} disabled={simRunning}
                className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-700 disabled:opacity-50 text-sm font-medium transition-colors mb-4">
                {simRunning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                Generate 20 readings ({simScenario})
              </button>

              {simResult && (
                <div>
                  <div className="text-xs font-semibold text-gray-600 mb-2">
                    Sample output (20 readings, scenario: {simResult.scenario})
                  </div>
                  <div className="bg-gray-900 rounded-xl p-4 overflow-x-auto max-h-72">
                    <pre className="text-xs text-green-300 whitespace-pre-wrap">
                      {JSON.stringify(simResult.readings?.slice(0, 3), null, 2)}
                      {simResult.readings?.length > 3 && `\n… (${simResult.readings.length - 3} more readings)`}
                    </pre>
                  </div>
                  <div className="mt-2 text-xs text-amber-600 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" />
                    {simResult.WARNING}
                  </div>
                </div>
              )}
            </div>

            {/* Virtual fleet list */}
            <div className="bg-white rounded-xl border p-5">
              <div className="font-semibold text-gray-700 mb-3 text-sm">Default Virtual Fleet</div>
              <div className="grid md:grid-cols-2 gap-3">
                {[
                  { id: 'SIM_TRACTOR_001', name: 'Virtual Tractor Alpha', scenario: 'working', type: 'tractor' },
                  { id: 'SIM_SEEDER_002', name: 'Virtual Happy Seeder Beta', scenario: 'working', type: 'happy_seeder' },
                  { id: 'SIM_HARVESTER_003', name: 'Virtual Harvester Gamma', scenario: 'transit', type: 'harvester' },
                  { id: 'SIM_TRACTOR_004', name: 'Virtual Tractor Delta', scenario: 'idle', type: 'tractor' },
                  { id: 'SIM_TRACTOR_005', name: 'Virtual Tractor Epsilon', scenario: 'overheating', type: 'tractor' },
                ].map(m => (
                  <div key={m.id} className="bg-gray-50 rounded-lg p-3 flex items-center justify-between">
                    <div>
                      <div className="font-medium text-sm text-gray-800">{m.name}</div>
                      <div className="text-xs text-gray-500">{m.id}</div>
                    </div>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium capitalize ${
                      m.scenario === 'working' ? 'bg-emerald-100 text-emerald-700' :
                      m.scenario === 'idle' ? 'bg-gray-100 text-gray-600' :
                      m.scenario === 'transit' ? 'bg-blue-100 text-blue-700' :
                      m.scenario === 'overheating' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'
                    }`}>
                      {m.scenario.replace(/_/g, ' ')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Burn Intelligence Tab */}
        {activeTab === 'burn' && (
          <div className="space-y-5">
            <div className="grid md:grid-cols-2 gap-5">
              {/* HuggingFace dataset */}
              <div className="bg-white rounded-xl border p-5">
                <div className="font-semibold text-gray-700 mb-3 text-sm flex items-center gap-2">
                  <Satellite className="w-4 h-4 text-orange-500" />
                  Sentinel-2 Burn Dataset (HuggingFace)
                </div>
                <div className="space-y-2 text-xs text-gray-600 mb-4">
                  <div><strong>Dataset:</strong> munish0838/crop-burn-detection-labeled</div>
                  <div><strong>Size:</strong> 1,365 labelled image pairs</div>
                  <div><strong>Coverage:</strong> 68 northern Indian districts</div>
                  <div><strong>Split:</strong> District-based (geographic generalisation)</div>
                  <div><strong>Licence:</strong> <span className="text-emerald-600 font-medium">CC-BY-4.0</span></div>
                </div>
                <a href="https://huggingface.co/datasets/munish0838/crop-burn-detection-labeled"
                  target="_blank" rel="noopener noreferrer"
                  className="flex items-center gap-2 px-4 py-2 bg-orange-500 text-white rounded-lg text-xs font-medium hover:bg-orange-600 transition-colors w-fit">
                  <ExternalLink className="w-3.5 h-3.5" /> Open on HuggingFace
                </a>
              </div>

              {/* NBR classifier */}
              <div className="bg-white rounded-xl border p-5">
                <div className="font-semibold text-gray-700 mb-3 text-sm flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-red-500" />
                  NBR Spectral Classifier (Baseline)
                </div>
                <div className="text-xs text-gray-600 mb-4">
                  ΔNBR = NBR_post − NBR_pre. If ΔNBR &lt; −0.1 → burn detected.
                  Uses real Sentinel-2 data when available; clearly-labelled synthetic otherwise.
                </div>
                <button onClick={evaluateNBR}
                  className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg text-xs font-medium hover:bg-red-700 transition-colors mb-4 w-fit">
                  <Play className="w-3.5 h-3.5" /> Evaluate NBR Classifier
                </button>
                {nbr && (
                  <div className="space-y-2">
                    {nbr.WARNING && (
                      <div className="text-xs text-amber-600 bg-amber-50 rounded-lg p-2 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 flex-shrink-0" /> {nbr.WARNING}
                      </div>
                    )}
                    <div className="grid grid-cols-3 gap-2">
                      <MetricCard label="Accuracy" value={`${Math.round(nbr.accuracy * 100)}%`} color="text-blue-600" />
                      <MetricCard label="Macro F1" value={`${Math.round(nbr.f1_macro * 100)}%`} color="text-purple-600" />
                      <MetricCard label="Samples" value={String(nbr.n_samples)} color="text-gray-700" />
                    </div>
                    <div className="text-xs text-gray-400">Source: {nbr.data_source} · Threshold: {nbr.threshold}</div>
                  </div>
                )}
              </div>
            </div>

            {/* NDVI vs NBR note */}
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
              <div className="font-semibold text-blue-700 text-sm mb-2">NDVI vs NBR — Important Distinction</div>
              <div className="grid md:grid-cols-2 gap-4 text-xs text-blue-800">
                <div>
                  <strong>NDVI (vegetation health):</strong><br />
                  NDVI = (NIR−Red) / (NIR+Red)<br />
                  Useful for monitoring crop growth stages.
                  <span className="block mt-1 text-amber-700 font-medium">⚠ NDVI alone cannot prove harvesting or burning.</span>
                </div>
                <div>
                  <strong>NBR (burn detection):</strong><br />
                  NBR = (NIR−SWIR2) / (NIR+SWIR2)<br />
                  ΔNBR = NBR_pre − NBR_post<br />
                  ΔNBR &gt; 0.1 = moderate burn, &gt; 0.44 = high severity.
                </div>
              </div>
            </div>

            {/* NASA FIRMS note */}
            <div className="bg-white rounded-xl border p-5">
              <div className="font-semibold text-gray-700 text-sm mb-2 flex items-center gap-2">
                <Satellite className="w-4 h-4 text-gray-500" />
                NASA FIRMS Integration
              </div>
              <div className="text-xs text-gray-600 space-y-1">
                <div>Live thermal hotspot data is already integrated via <code className="bg-gray-100 px-1 rounded">GET /api/v1/burning/satellite/hotspots</code></div>
                <div className="text-amber-600 font-medium">⚠ Thermal hotspot ≠ agricultural stubble burning. Spatial filtering against agricultural land is required.</div>
                <div>FIRMS_MAP_KEY env var enables live NASA VIIRS data. Without it, mock hotspots are used (clearly labelled).</div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
