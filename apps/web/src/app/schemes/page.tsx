'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  ChevronLeft, Search, Loader2, BookOpen, IndianRupee, ExternalLink,
  MapPin, Info, Mic, MicOff, Send, ChevronRight, Award, FileText, Globe
} from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

interface SchemeResult {
  scheme: string;
  state: string;
  answer: string;
  source: string;
  relevance_score: number;
}

interface StaticScheme {
  scheme_name?: string;
  name?: string;
  state: string;
  benefit?: string;
  apply_at?: string;
  eligibility?: string;
  benefit_amount?: number | string;
  application_url?: string;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  results?: SchemeResult[];
  time: string;
}

const QUICK_QUERIES = [
  { label: 'Happy Seeder subsidy', hi: 'हैप्पी सीडर सब्सिडी' },
  { label: 'Crop insurance', hi: 'फसल बीमा' },
  { label: 'Solar pump scheme', hi: 'सोलर पंप योजना' },
  { label: 'Kisan Credit Card', hi: 'किसान क्रेडिट कार्ड' },
];

const INDIAN_STATES = [
  'All India', 'Punjab', 'Haryana', 'Uttar Pradesh', 'Bihar',
  'Rajasthan', 'Maharashtra', 'Madhya Pradesh', 'Gujarat', 'West Bengal',
];

function SchemeResultCard({ r }: { r: SchemeResult }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="bg-white border border-green-200 rounded-xl overflow-hidden">
      <div className="p-4 cursor-pointer" onClick={() => setExpanded(!expanded)}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="font-semibold text-gray-800 text-sm">{r.scheme}</div>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full flex items-center gap-1">
                <MapPin className="w-2.5 h-2.5" />
                {r.state}
              </span>
              {r.relevance_score > 0 && (
                <span className="text-xs text-gray-400">
                  {r.relevance_score} keyword match{r.relevance_score !== 1 ? 'es' : ''}
                </span>
              )}
            </div>
          </div>
          <ChevronRight className={`w-4 h-4 text-gray-400 flex-shrink-0 transition-transform ${expanded ? 'rotate-90' : ''}`} />
        </div>
      </div>
      {expanded && (
        <div className="px-4 pb-4 border-t pt-3 bg-green-50">
          <p className="text-sm text-gray-700 leading-relaxed">{r.answer}</p>
          <div className="mt-3 text-xs text-gray-400 flex items-center gap-1">
            <FileText className="w-3 h-3" />
            Source: {r.source}
          </div>
        </div>
      )}
    </div>
  );
}

function StaticSchemeCard({ s }: { s: StaticScheme }) {
  const name = s.scheme_name || s.name || 'Unknown Scheme';
  const benefit = s.benefit || s.benefit_amount || '';
  const applyAt = s.apply_at || s.application_url || '';
  return (
    <div className="bg-white border rounded-xl p-4 hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between mb-2">
        <div className="font-semibold text-gray-800 text-sm">{name}</div>
        <span className="text-xs bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full whitespace-nowrap ml-2">
          {s.state}
        </span>
      </div>
      {benefit && (
        <div className="flex items-start gap-1.5 text-sm text-green-700 mb-1">
          <IndianRupee className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
          <span>{benefit}</span>
        </div>
      )}
      {applyAt && (
        <div className="flex items-start gap-1.5 text-xs text-gray-500 mt-1">
          <ExternalLink className="w-3 h-3 mt-0.5 flex-shrink-0" />
          <span>{applyAt}</span>
        </div>
      )}
    </div>
  );
}

export default function SchemesPage() {
  const [query, setQuery] = useState('');
  const [state, setState] = useState('All India');
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [schemes, setSchemes] = useState<StaticScheme[]>([]);
  const [schemesLoading, setSchemesLoading] = useState(true);
  const [listening, setListening] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);

  // Load all schemes on mount
  useEffect(() => {
    setSchemesLoading(true);
    fetch(`${API}/api/v1/schemes`)
      .then(r => r.json())
      .then(d => setSchemes(d.schemes || []))
      .catch(() => {})
      .finally(() => setSchemesLoading(false));
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chat]);

  const askScheme = async (q = query) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setChat(prev => [...prev, {
      role: 'user', text: trimmed,
      time: new Date().toLocaleTimeString(),
    }]);
    setQuery('');
    setLoading(true);
    try {
      const r = await fetch(`${API}/api/v1/schemes/query`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: trimmed,
          state: state === 'All India' ? undefined : state,
          top_k: 3,
        }),
      });
      const data = await r.json();
      const results: SchemeResult[] = data.results || [];
      let responseText = '';
      if (results.length === 0) {
        responseText = "I couldn't find specific schemes matching your query. Try searching for 'subsidy', 'insurance', or 'solar pump'.";
      } else {
        responseText = `Found ${results.length} relevant scheme${results.length > 1 ? 's' : ''} for your query:`;
      }
      setChat(prev => [...prev, {
        role: 'assistant', text: responseText,
        results, time: new Date().toLocaleTimeString(),
      }]);
    } catch {
      setChat(prev => [...prev, {
        role: 'assistant',
        text: 'Service unavailable. Please ensure the AI engine is running.',
        time: new Date().toLocaleTimeString(),
      }]);
    } finally {
      setLoading(false);
    }
  };

  const toggleVoice = () => {
    if (!('webkitSpeechRecognition' in window || 'SpeechRecognition' in window)) {
      alert('Voice input not supported in this browser');
      return;
    }
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const SR = (window as any).webkitSpeechRecognition || (window as any).SpeechRecognition;
    const r = new SR();
    r.lang = 'hi-IN';
    r.interimResults = false;
    r.onresult = (e: any) => {
      const transcript = e.results[0][0].transcript;
      setQuery(transcript);
      setListening(false);
    };
    r.onerror = () => setListening(false);
    r.onend = () => setListening(false);
    recognitionRef.current = r;
    r.start();
    setListening(true);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-green-50 to-emerald-50">
      {/* Header */}
      <div className="bg-white border-b shadow-sm sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center gap-3">
          <Link href="/farmer" className="p-2 rounded-lg hover:bg-gray-100 transition-colors">
            <ChevronLeft className="w-5 h-5 text-gray-600" />
          </Link>
          <div>
            <h1 className="text-lg font-bold text-gray-900 flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-green-600" />
              Government Scheme Advisor
            </h1>
            <p className="text-xs text-gray-500">RAG-powered · Hindi / Punjabi / Bengali / English</p>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 py-6">
        <div className="grid md:grid-cols-5 gap-6">
          {/* Chat panel */}
          <div className="md:col-span-3 flex flex-col">
            {/* Quick query pills */}
            <div className="flex flex-wrap gap-2 mb-4">
              {QUICK_QUERIES.map(q => (
                <button
                  key={q.label}
                  onClick={() => askScheme(q.label)}
                  className="text-xs px-3 py-1.5 bg-green-100 text-green-700 rounded-full hover:bg-green-200 transition-colors border border-green-200">
                  {q.label}
                </button>
              ))}
            </div>

            {/* Chat history */}
            <div className="flex-1 bg-white rounded-2xl border shadow-sm flex flex-col overflow-hidden min-h-[420px]">
              <div className="flex-1 overflow-y-auto p-4 space-y-4 max-h-[500px]">
                {chat.length === 0 && (
                  <div className="flex flex-col items-center justify-center h-full text-center py-10">
                    <Award className="w-12 h-12 text-green-200 mx-auto mb-3" />
                    <div className="font-medium text-gray-500">Ask about government schemes</div>
                    <div className="text-xs text-gray-400 mt-1 max-w-xs">
                      Subsidies on Happy Seeder, crop insurance, solar pumps, Kisan Credit Card and more.
                      Ask in Hindi, Punjabi, Bengali, or English.
                    </div>
                  </div>
                )}
                {chat.map((msg, i) => (
                  <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[85%] ${msg.role === 'user'
                      ? 'bg-green-600 text-white rounded-2xl rounded-tr-sm px-4 py-2.5'
                      : 'bg-gray-50 border rounded-2xl rounded-tl-sm px-4 py-2.5'
                    }`}>
                      <p className="text-sm">{msg.text}</p>
                      {msg.results && msg.results.length > 0 && (
                        <div className="mt-3 space-y-2">
                          {msg.results.map((r, j) => (
                            <SchemeResultCard key={j} r={r} />
                          ))}
                        </div>
                      )}
                      <div className={`text-xs mt-1 ${msg.role === 'user' ? 'text-green-200' : 'text-gray-400'}`}>
                        {msg.time}
                      </div>
                    </div>
                  </div>
                ))}
                {loading && (
                  <div className="flex justify-start">
                    <div className="bg-gray-50 border rounded-2xl rounded-tl-sm px-4 py-3 flex items-center gap-2 text-sm text-gray-500">
                      <Loader2 className="w-4 h-4 animate-spin text-green-500" />
                      Searching scheme database…
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Input */}
              <div className="border-t p-3">
                <div className="flex items-center gap-2">
                  {/* State filter */}
                  <select
                    value={state}
                    onChange={e => setState(e.target.value)}
                    className="text-xs border rounded-lg px-2 py-2 bg-gray-50 text-gray-700 outline-none focus:border-green-400">
                    {INDIAN_STATES.map(s => <option key={s}>{s}</option>)}
                  </select>
                  <input
                    type="text"
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && askScheme()}
                    placeholder="सब्सिडी के बारे में पूछें… / Ask about subsidies…"
                    className="flex-1 text-sm border rounded-xl px-3 py-2 outline-none focus:border-green-400 focus:ring-1 focus:ring-green-100"
                  />
                  <button
                    onClick={toggleVoice}
                    className={`p-2 rounded-xl transition-colors ${listening ? 'bg-red-100 text-red-600' : 'bg-gray-100 text-gray-600 hover:bg-green-100 hover:text-green-600'}`}>
                    {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                  <button
                    onClick={() => askScheme()}
                    disabled={loading || !query.trim()}
                    className="p-2 rounded-xl bg-green-600 text-white hover:bg-green-700 disabled:opacity-50 transition-colors">
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Disclaimer */}
            <div className="mt-3 bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start gap-2 text-xs text-amber-700">
              <Info className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
              Information sourced from official government documents. Verify eligibility and apply through official portals.
            </div>
          </div>

          {/* Schemes directory */}
          <div className="md:col-span-2">
            <div className="font-semibold text-gray-700 mb-3 flex items-center gap-2 text-sm">
              <Globe className="w-4 h-4 text-green-600" />
              All Schemes Directory
            </div>
            {schemesLoading ? (
              <div className="flex justify-center py-10">
                <Loader2 className="w-6 h-6 animate-spin text-green-500" />
              </div>
            ) : (
              <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1">
                {schemes.map((s, i) => <StaticSchemeCard key={i} s={s} />)}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
