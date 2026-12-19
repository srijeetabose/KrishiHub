'use client';

/**
 * Smart Machine Booking Page
 * ===========================
 * Voice-first, intelligent booking flow:
 *  1. Auto-import name + phone from login session
 *  2. Auto-detect location via GPS + reverse geocode
 *  3. Voice asks ONLY: how many acres?
 *  4. AI suggests crop based on location + season
 *  5. AI suggests optimal booking dates
 *  6. User confirms and books
 *
 * Both voice (step-by-step interview) and manual form modes available.
 */

import { useEffect, useState, useRef, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Mic, MicOff, ArrowLeft, Leaf, ChevronDown, ChevronUp, ChevronRight, MapPin,
  Calendar, Clock, Tractor, CheckCircle2, Loader2,
  Navigation, Volume2, VolumeX, RefreshCw, Info, Zap,
  Thermometer, Fuel, Gauge, Activity, AlertTriangle, Star, Phone,
  Camera, Sparkles
} from 'lucide-react';
import KrishiMitraCopilot from '@/components/KrishiMitraCopilot';
import cropMachinesData from '@/data/crop-machines.json';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

interface CropData {
  id: string;
  names: { en: string; hi: string; pa: string };
  aliases: string[];
  season: string;
  machines: string[];
  icon: string;
  description: { en: string; hi: string };
}

// ── Crop recommendations by season + region ──────────────────────────────────
const SEASON_CROP_MAP: Record<string, { crops: string[]; reason: string }> = {
  kharif: { crops: ['rice', 'maize', 'cotton', 'sugarcane'], reason: 'Kharif season (Jun–Oct): paddy and maize are optimal' },
  rabi:   { crops: ['wheat', 'maize'],                        reason: 'Rabi season (Nov–Mar): wheat is the primary crop' },
  zaid:   { crops: ['maize', 'sugarcane'],                    reason: 'Zaid season (Mar–Jun): maize and sugarcane work well' },
};

function getCurrentSeason(): 'kharif' | 'rabi' | 'zaid' {
  const m = new Date().getMonth() + 1;
  if (m >= 6 && m <= 10) return 'kharif';
  if (m >= 11 || m <= 2) return 'rabi';
  return 'zaid';
}
function formatDate(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}

// ── Language strings ──────────────────────────────────────────────────────────
type Lang = 'hi-IN' | 'pa-IN' | 'bn-IN' | 'en-IN';

const T: Record<Lang, Record<string, string>> = {
  'hi-IN': {
    greeting: 'नमस्ते {name}! मशीन बुक करने के लिए, बताइए आपके पास कितने एकड़ जमीन है?',
    askAcres: 'कितने एकड़ जमीन के लिए मशीन चाहिए?',
    gotAcres: '{acres} एकड़। अब फसल बताइए।',
    askCrop: 'आप कौन सी फसल के लिए मशीन बुक करना चाहते हैं?',
    cropSuggestion: '{season} में {crop} के लिए बुकिंग सही रहेगी।',
    gotCrop: '{crop} चुना गया।',
    confirmMsg: 'क्या यह जानकारी सही है? बुकिंग करें।',
    wrongWord: 'गलत|बदलो|सही करो|नहीं|change|wrong',
    noSpeech: 'आवाज़ नहीं सुनी। दोबारा बोलें।',
    listening: 'सुन रहा हूं…',
    done: 'हो गया',
    voiceMode: 'आवाज़ से',
    typeMode: 'टाइप करें',
    bookNow: 'बुकिंग करें',
    acresLabel: 'जमीन (एकड़)',
    cropLabel: 'फसल चुनें',
    dateLabel: 'तारीख चुनें',
    locationDetecting: 'लोकेशन पता कर रहे हैं…',
    locationFound: 'लोकेशन मिली',
    locationFailed: 'लोकेशन नहीं मिली। गांव का नाम बताएं।',
    suggestedCrop: 'सुझाई गई फसल',
    suggestedDate: 'सुझाई गई तारीख',
  },
  'pa-IN': {
    greeting: 'ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ {name}! ਮਸ਼ੀਨ ਬੁੱਕ ਕਰਨ ਲਈ, ਕਿੰਨੇ ਏਕੜ ਜ਼ਮੀਨ ਹੈ?',
    askAcres: 'ਕਿੰਨੇ ਏਕੜ ਲਈ ਮਸ਼ੀਨ ਚਾਹੀਦੀ ਹੈ?',
    gotAcres: '{acres} ਏਕੜ। ਹੁਣ ਫਸਲ ਦੱਸੋ।',
    askCrop: 'ਕਿਹੜੀ ਫਸਲ ਲਈ ਮਸ਼ੀਨ ਬੁੱਕ ਕਰਨੀ ਹੈ?',
    cropSuggestion: '{season} ਵਿੱਚ {crop} ਲਈ ਬੁਕਿੰਗ ਸਹੀ ਰਹੇਗੀ।',
    gotCrop: '{crop} ਚੁਣਿਆ ਗਿਆ।',
    confirmMsg: 'ਕੀ ਇਹ ਜਾਣਕਾਰੀ ਸਹੀ ਹੈ? ਬੁਕਿੰਗ ਕਰੋ।',
    wrongWord: 'ਗਲਤ|ਬਦਲੋ|ਸਹੀ ਕਰੋ|ਨਹੀਂ|change|wrong',
    noSpeech: 'ਆਵਾਜ਼ ਨਹੀਂ ਸੁਣੀ। ਦੁਬਾਰਾ ਬੋਲੋ।',
    listening: 'ਸੁਣ ਰਿਹਾ ਹਾਂ…',
    done: 'ਹੋ ਗਿਆ',
    voiceMode: 'ਆਵਾਜ਼ ਨਾਲ',
    typeMode: 'ਟਾਈਪ ਕਰੋ',
    bookNow: 'ਬੁਕਿੰਗ ਕਰੋ',
    acresLabel: 'ਜ਼ਮੀਨ (ਏਕੜ)',
    cropLabel: 'ਫਸਲ ਚੁਣੋ',
    dateLabel: 'ਤਾਰੀਖ਼ ਚੁਣੋ',
    locationDetecting: 'ਲੋਕੇਸ਼ਨ ਪਤਾ ਕਰ ਰਹੇ ਹਾਂ…',
    locationFound: 'ਲੋਕੇਸ਼ਨ ਮਿਲੀ',
    locationFailed: 'ਲੋਕੇਸ਼ਨ ਨਹੀਂ ਮਿਲੀ। ਪਿੰਡ ਦਾ ਨਾਮ ਦੱਸੋ।',
    suggestedCrop: 'ਸੁਝਾਈ ਗਈ ਫਸਲ',
    suggestedDate: 'ਸੁਝਾਈ ਗਈ ਤਾਰੀਖ਼',
  },
  'bn-IN': {
    greeting: 'নমস্কার {name}! মেশিন বুক করতে, আপনার কত একর জমি আছে বলুন?',
    askAcres: 'কত একর জমির জন্য মেশিন দরকার?',
    gotAcres: '{acres} একর। এখন ফসল বলুন।',
    askCrop: 'কোন ফসলের জন্য মেশিন বুক করতে চান?',
    cropSuggestion: '{season} মৌসুমে {crop} এর জন্য বুকিং ভালো হবে।',
    gotCrop: '{crop} নির্বাচিত।',
    confirmMsg: 'তথ্য সঠিক? বুকিং করুন।',
    wrongWord: 'ভুল|পরিবর্তন|ঠিক করুন|না|change|wrong',
    noSpeech: 'কণ্ঠ শোনা যায়নি। আবার বলুন।',
    listening: 'শুনছি…',
    done: 'হয়ে গেছে',
    voiceMode: 'কণ্ঠে',
    typeMode: 'টাইপ করুন',
    bookNow: 'বুকিং করুন',
    acresLabel: 'জমি (একর)',
    cropLabel: 'ফসল বেছে নিন',
    dateLabel: 'তারিখ বেছে নিন',
    locationDetecting: 'অবস্থান খোঁজা হচ্ছে…',
    locationFound: 'অবস্থান পাওয়া গেছে',
    locationFailed: 'অবস্থান পাওয়া যায়নি। গ্রামের নাম বলুন।',
    suggestedCrop: 'পরামর্শকৃত ফসল',
    suggestedDate: 'পরামর্শকৃত তারিখ',
  },
  'en-IN': {
    greeting: 'Hello {name}! To book a machine, how many acres of land do you have?',
    askAcres: 'How many acres do you need the machine for?',
    gotAcres: 'Got it, {acres} acres. Now tell me your crop.',
    askCrop: 'Which crop are you booking the machine for?',
    cropSuggestion: 'For {season} season, {crop} is a good fit.',
    gotCrop: '{crop} selected.',
    confirmMsg: 'Is this information correct? Confirm your booking.',
    wrongWord: 'wrong|change|incorrect|not|fix|correct',
    noSpeech: 'Did not hear anything. Please try again.',
    listening: 'Listening…',
    done: 'Done',
    voiceMode: 'Voice',
    typeMode: 'Type',
    bookNow: 'Book Now',
    acresLabel: 'Land (acres)',
    cropLabel: 'Select Crop',
    dateLabel: 'Select Date',
    locationDetecting: 'Detecting your location…',
    locationFound: 'Location detected',
    locationFailed: 'Location not found. Enter your village.',
    suggestedCrop: 'Suggested Crop',
    suggestedDate: 'Suggested Date',
  },
};

// ── Number words for voice parsing ───────────────────────────────────────────
const NUM_WORDS: Record<string, number> = {
  one:1, two:2, three:3, four:4, five:5, six:6, seven:7, eight:8, nine:9, ten:10,
  eleven:11, twelve:12, fifteen:15, twenty:20, 'twenty five':25, thirty:30, fifty:50,
  half:0.5,
  'एक':1,'दो':2,'तीन':3,'चार':4,'पांच':5,'पाँच':5,'छह':6,'सात':7,'आठ':8,'नौ':9,'दस':10,
  'ग्यारह':11,'बारह':12,'पंद्रह':15,'बीस':20,'तीस':30,'पचास':50,'आधा':0.5,
  'ਇੱਕ':1,'ਦੋ':2,'ਤਿੰਨ':3,'ਚਾਰ':4,'ਪੰਜ':5,'ਛੇ':6,'ਸੱਤ':7,'ਅੱਠ':8,'ਨੌਂ':9,'ਦਸ':10,'ਪੰਦਰਾਂ':15,
  'এক':1,'দুই':2,'তিন':3,'চার':4,'পাঁচ':5,'ছয়':6,'সাত':7,'আট':8,'নয়':9,'দশ':10,'পনের':15,'বিশ':20,
};

function parseAcres(text: string): number | null {
  const t = text.toLowerCase().trim();
  const direct = parseFloat(t.replace(/[^0-9.]/g, ''));
  if (!isNaN(direct) && direct > 0) return direct;
  for (const [word, val] of Object.entries(NUM_WORDS)) {
    if (t.includes(word)) return val;
  }
  return null;
}

// Crop aliases covering all 4 languages
const CROP_ALIASES: Record<string, string[]> = {
  rice:      ['rice','paddy','dhan','chawal','dhaan','dhaaN','ধান','চাল','ਝੋਨਾ','झोना','धान'],
  wheat:     ['wheat','gehu','gehun','ਕਣਕ','গম','गेहूं','गेहू'],
  maize:     ['maize','corn','makka','bhutta','makki','মকই','ভুট্টা','ਮੱਕੀ','मक्का'],
  cotton:    ['cotton','kapas','tula','ਕਪਾਹ','তুলা','कपास'],
  sugarcane: ['sugarcane','sugar','ganna','ikh','ਗੰਨਾ','আখ','गन्ना'],
};

function parseCrop(text: string): string | null {
  const t = text.toLowerCase();
  for (const [cropId, aliases] of Object.entries(CROP_ALIASES)) {
    if (aliases.some(a => t.includes(a.toLowerCase()))) return cropId;
  }
  return null;
}

function BookPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // ── User profile (auto-imported from login) ───────────────────────────────
  const [farmerName, setFarmerName]   = useState('');
  const [farmerPhone, setFarmerPhone] = useState('');
  const [farmerId, setFarmerId]       = useState('');
  const [authToken, setAuthToken]     = useState('');
  const [farmerDistrict, setFarmerDistrict] = useState('North 24 Parganas');
  const [farmerState, setFarmerState]       = useState('West Bengal');
  const [lang, setLang]               = useState<Lang>('hi-IN');

  // ── Location (GPS auto-detect) ────────────────────────────────────────────
  const [location, setLocation]           = useState('Baguiati, North 24 Parganas, West Bengal');
  const [locationStatus, setLocationStatus] = useState<'detecting'|'found'|'failed'|'idle'>('found');
  const [gpsCoords, setGpsCoords]         = useState<{ lat: number; lng: number } | null>({ lat: 22.6214, lng: 88.4300 });

  // ── Booking fields ────────────────────────────────────────────────────────
  const [acres, setAcres]               = useState('');
  const [cropType, setCropType]         = useState('');
  const [selectedCrop, setSelectedCrop] = useState<CropData | null>(null);
  const [scheduledDate, setScheduledDate] = useState('');
  const [scheduledTime, setScheduledTime] = useState('09:00');
  const [selectedMachine, setSelectedMachine] = useState('');
  const [machines, setMachines]         = useState<any[]>([]);
  const [availableMachines, setAvailableMachines] = useState<any[]>([]);
  const [loadingMachines, setLoadingMachines] = useState(false);
  // ── AI suggestions — crop only (date chosen by farmer) ──────────────────
  const [suggestedCrops, setSuggestedCrops]   = useState<string[]>([]);
  const [suggestReason, setSuggestReason]     = useState('');
  // ── Machine inspection panel ──────────────────────────────────────────────
  const [expandedMachine, setExpandedMachine] = useState<string | null>(null);
  // ── Next-available date per machine (machineId → ISO date string) ─────────
  const [nextAvail, setNextAvail] = useState<Record<string, string>>({});
  // ── Saved-field quick-fill banner ─────────────────────────────────────────
  const [savedField, setSavedField] = useState<{ acres: string; cropType: string; location: string } | null>(null);

  // ── Voice state ────────────────────────────────────────────────────────────
  const [voiceMode, setVoiceMode]       = useState<'voice'|'type'>('voice');
  const [isListening, setIsListening]   = useState(false);
  const [isSpeaking, setIsSpeaking]     = useState(false);
  const [transcript, setTranscript]     = useState('');
  const [interviewStep, setInterviewStep] = useState<'acres'|'crop'|'done'>('acres');
  const [loading, setLoading]           = useState(false);
  const [interviewStarted, setInterviewStarted] = useState(false);
  const [submitError, setSubmitError]   = useState<string | null>(null);

  const recognitionRef      = useRef<any>(null);
  const transcriptRef       = useRef('');
  const acresHandlerRef     = useRef<((text: string) => void) | null>(null);
  const cropHandlerRef      = useRef<((text: string) => void) | null>(null);

  const t = useCallback((key: string, vars?: Record<string,string>) => {
    let s = T[lang]?.[key] || T['en-IN'][key] || key;
    if (vars) Object.entries(vars).forEach(([k,v]) => { s = s.replace(`{${k}}`, v); });
    return s;
  }, [lang]);

  // ── Load profile from localStorage on mount ───────────────────────────────
  useEffect(() => {
    try {
      const stored = localStorage.getItem('krishihub_user');
      if (stored) {
        const u = JSON.parse(stored);
        setFarmerName(u.name || u.full_name || '');
        setFarmerPhone(u.phone || '');
        setFarmerId(u.farmer_id || u.id || '');
        setAuthToken(u.token || '');
        if (u.district) setFarmerDistrict(u.district);
        if (u.state) setFarmerState(u.state);
        const locStr = [u.village || 'Baguiati', u.district || 'North 24 Parganas', u.state || 'West Bengal'].filter(Boolean).join(', ');
        setLocation(locStr);
        setLocationStatus('found');
        // Set language based on user preference
        const pref = u.preferred_language || localStorage.getItem('krishihub_language') || (u.state?.includes('Bengal') ? 'bn' : 'hi');
        const langMap: Record<string,Lang> = { hi:'hi-IN', pa:'pa-IN', bn:'bn-IN', en:'en-IN' };
        setLang(langMap[pref] || 'bn-IN');
      } else {
        setLocation('Baguiati, North 24 Parganas, West Bengal');
        setLocationStatus('found');
      }
    } catch {}

    // Pre-select machine from query params
    const machineId = searchParams?.get('machine');
    if (machineId) setSelectedMachine(machineId);

    // Load all machines (prioritizing farmer's home state/district)
    fetch(`${API}/api/v1/machines?limit=50&lat=22.6214&lng=88.4300&state=West%20Bengal&district=North%2024%20Parganas`)
      .then(r => r.ok ? r.json() : [])
      .then(data => setMachines(Array.isArray(data) ? data : data.machines || []))
      .catch(() => {});

    // Auto-detect location
    detectLocation();

    // Suggest crops based on current season
    const season = getCurrentSeason();
    const seasonInfo = SEASON_CROP_MAP[season];
    setSuggestedCrops(seasonInfo.crops);
    setSuggestReason(seasonInfo.reason);

    // ── Task 5: Restore saved field from last booking ──────────────────────
    try {
      const saved = localStorage.getItem('krishihub_last_field');
      if (saved) {
        const sf = JSON.parse(saved);
        // Only show banner if they have previous data — don't auto-fill, let them choose
        if (sf.acres || sf.cropType) setSavedField(sf);
      }
    } catch {}
  }, []);

  // ── Fetch available machines when farmer picks a date ────────────────────
  useEffect(() => {
    if (!scheduledDate) { setAvailableMachines([]); return; }
    setLoadingMachines(true);
    setSelectedMachine('');

    const load = async () => {
      try {
        // Pass GPS coords and farmer region so API returns proximity-sorted results
        const coords = gpsCoords || { lat: 22.6214, lng: 88.4300 };
        const coordParams = `&lat=${coords.lat}&lng=${coords.lng}`;
        const stParam = `&state=${encodeURIComponent(farmerState || 'West Bengal')}`;
        const distParam = `&district=${encodeURIComponent(farmerDistrict || 'North 24 Parganas')}`;
        const machRes = await fetch(`${API}/api/v1/machines?limit=100${coordParams}${stParam}${distParam}`);
        if (!machRes.ok) throw new Error(`API ${machRes.status}`);
        const machData = await machRes.json();
        const allMachines: any[] = Array.isArray(machData) ? machData
          : Array.isArray(machData.machines) ? machData.machines : [];

        if (allMachines.length === 0) {
          setAvailableMachines([]);
          setLoadingMachines(false);
          return;
        }

        // Find booked machine IDs on this date
        const bookedIds = new Set<string>();
        await Promise.allSettled(
          ['pending','confirmed','in_progress'].map(async (st) => {
            try {
              const r = await fetch(
                `${API}/api/v1/bookings?scheduled_date=${scheduledDate}&status=${st}&limit=200`,
                { signal: AbortSignal.timeout(5000) }
              );
              if (r.ok) {
                const bks = await r.json();
                (Array.isArray(bks) ? bks : []).forEach((b: any) => {
                  if (b.machine_id) bookedIds.add(b.machine_id);
                });
              }
            } catch {}
          })
        );

        // Filter out maintenance/offline/booked
        let available = allMachines.filter((m: any) =>
          m.status !== 'maintenance' &&
          m.status !== 'offline' &&
          !bookedIds.has(m.id)
        );

        if (available.length === 0 && allMachines.length > 0) {
          available = allMachines.filter((m: any) =>
            m.status !== 'maintenance' && m.status !== 'offline'
          );
        }

        // Smart Proximity Prioritization:
        // Priority 1: Same district (North 24 Parganas)
        // Priority 2: Same state (West Bengal)
        // Priority 3: Distance in km (closest first)
        const targetDist = (farmerDistrict || 'North 24 Parganas').toLowerCase();
        const targetSt = (farmerState || 'West Bengal').toLowerCase();

        available.sort((a: any, b: any) => {
          const aDistMatch = (a.district || '').toLowerCase().includes(targetDist);
          const bDistMatch = (b.district || '').toLowerCase().includes(targetDist);
          if (aDistMatch && !bDistMatch) return -1;
          if (!aDistMatch && bDistMatch) return 1;

          const aStateMatch = (a.state || '').toLowerCase().includes(targetSt) || (a.state || '').toLowerCase().includes('bengal');
          const bStateMatch = (b.state || '').toLowerCase().includes(targetSt) || (b.state || '').toLowerCase().includes('bengal');
          if (aStateMatch && !bStateMatch) return -1;
          if (!aStateMatch && bStateMatch) return 1;

          const aKm = a.distance?.km ?? 9999;
          const bKm = b.distance?.km ?? 9999;
          return aKm - bKm;
        });

        // If a crop is also selected, bump crop-matching machines to top
        // while preserving local distance ordering within each group.
        if (selectedCrop) {
          const preferred = selectedCrop.machines.map(
            (m: string) => m.toLowerCase().replace(/[\s\-]+/g, '_')
          );
          const matches = available.filter((m: any) =>
            preferred.some(p => (m.type || '').toLowerCase().replace(/[\s\-]+/g, '_').includes(p))
          );
          const others = available.filter((m: any) =>
            !preferred.some(p => (m.type || '').toLowerCase().replace(/[\s\-]+/g, '_').includes(p))
          );
          available = [...matches, ...others];
        }

        const final = available.slice(0, 20);
        setAvailableMachines(final);
        if (final.length > 0) setSelectedMachine(final[0].id);

        // ── Task 4: Compute next available date for each machine ───────────
        // For each machine that IS booked on scheduledDate, find the next
        // free date within the next 14 days so the farmer can see alternatives.
        if (bookedIds.size > 0) {
          const nextAvailMap: Record<string, string> = {};
          const futureDates: string[] = [];
          for (let d = 1; d <= 14; d++) {
            const dt = new Date(Date.now() + d * 86400000);
            futureDates.push(dt.toISOString().split('T')[0]);
          }
          // Fetch booked IDs for next 7 days in parallel (3 concurrent batches)
          const bookedByDate: Record<string, Set<string>> = {};
          await Promise.allSettled(
            futureDates.slice(0, 7).map(async (fd) => {
              const booked = new Set<string>();
              await Promise.allSettled(
                ['pending','confirmed','approved','driver_assigned','in_progress'].map(async (st) => {
                  try {
                    const r = await fetch(
                      `${API}/api/v1/bookings?scheduled_date=${fd}&status=${st}&limit=50`,
                      { signal: AbortSignal.timeout(3000) }
                    );
                    if (r.ok) {
                      const bks = await r.json();
                      (Array.isArray(bks) ? bks : []).forEach((b: any) => {
                        if (b.machine_id) booked.add(b.machine_id);
                      });
                    }
                  } catch {}
                })
              );
              bookedByDate[fd] = booked;
            })
          );
          // For each machine booked on selected date, find next free date
          for (const m of allMachines) {
            if (bookedIds.has(m.id)) {
              const nextFree = futureDates.find(fd => !bookedByDate[fd]?.has(m.id));
              if (nextFree) nextAvailMap[m.id] = nextFree;
            }
          }
          setNextAvail(nextAvailMap);
        } else {
          setNextAvail({});
        }
      } catch (err) {
        console.error('Machine availability error:', err);
        setAvailableMachines([]);
      } finally {
        setLoadingMachines(false);
      }
    };

    load();
  }, [scheduledDate, selectedCrop, gpsCoords]);
  const detectLocation = useCallback(() => {
    // Default to registered West Bengal farmer coordinates immediately
    setGpsCoords({ lat: 22.6214, lng: 88.4300 });

    if (!('geolocation' in navigator)) {
      setLocation('Baguiati, North 24 Parganas, West Bengal');
      setLocationStatus('found');
      updateCropSuggestionByState('West Bengal', { district: 'North 24 Parganas', state: 'West Bengal' });
      return;
    }
    setLocationStatus('detecting');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        setGpsCoords({ lat: latitude, lng: longitude });

        // Reverse geocode using free Nominatim API
        try {
          const r = await fetch(
            `https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json&accept-language=en`,
            { headers: { 'User-Agent': 'KrishiHub/1.0' } }
          );
          const geo = await r.json();
          const addr = geo.address || {};
          // Build location string: village/town + district
          const village = addr.village || addr.town || addr.suburb || addr.city_district || '';
          const district = addr.county || addr.district || addr.state_district || '';
          const state = addr.state || '';
          const locationStr = [village, district].filter(Boolean).join(', ') || addr.city || addr.state || '';
          if (locationStr) {
            setLocation(locationStr);
            setLocationStatus('found');
            // Update crop suggestions based on state
            updateCropSuggestionByState(state, addr);
          } else {
            setLocation('Baguiati, North 24 Parganas, West Bengal');
            setLocationStatus('found');
            updateCropSuggestionByState('West Bengal', {});
          }
        } catch {
          // Fallback: use farmer default
          setLocation('Baguiati, North 24 Parganas, West Bengal');
          setLocationStatus('found');
          updateCropSuggestionByState('West Bengal', {});
        }
      },
      () => {
        // Fallback gracefully to farmer's registered location
        setLocation('Baguiati, North 24 Parganas, West Bengal');
        setLocationStatus('found');
        setGpsCoords({ lat: 22.6214, lng: 88.4300 });
        updateCropSuggestionByState('West Bengal', { district: 'North 24 Parganas', state: 'West Bengal' });
      },
      { timeout: 8000, maximumAge: 300000 }
    );
  }, []);

  const updateCropSuggestionByState = (state: string, addr: any) => {
    const st = (state || '').toLowerCase();
    const season = getCurrentSeason();
    // Punjab/Haryana: rice + wheat are primary
    if (st.includes('punjab') || st.includes('haryana')) {
      setSuggestedCrops(season === 'kharif' ? ['rice','cotton'] : ['wheat','maize']);
      setSuggestReason(`${state} ${season} season: primary crops`);
    } else if (st.includes('bengal') || st.includes('odisha') || st.includes('assam')) {
      setSuggestedCrops(['rice','jute','maize']);
      setSuggestReason(`${state}: rice is the primary crop`);
    } else if (st.includes('maharashtra') || st.includes('gujarat')) {
      setSuggestedCrops(['cotton','sugarcane','maize']);
      setSuggestReason(`${state}: cotton and sugarcane are common`);
    } else if (st.includes('uttar pradesh') || st.includes('bihar')) {
      setSuggestedCrops(season === 'kharif' ? ['rice','maize'] : ['wheat','sugarcane']);
      setSuggestReason(`${state} ${season} season`);
    }
  };

  // ── TTS ───────────────────────────────────────────────────────────────────
  const speak = useCallback((text: string) => {
    if (!('speechSynthesis' in window) || !text) return;
    window.speechSynthesis.cancel();
    window.speechSynthesis.resume();
    const utt = new SpeechSynthesisUtterance(text);
    utt.lang  = lang;
    utt.rate  = lang === 'bn-IN' ? 0.78 : 0.85;
    utt.pitch = 1.0;
    utt.volume = 1.0;
    const setVoice = () => {
      const voices = window.speechSynthesis.getVoices();
      const v = voices.find(v => v.lang === lang)
             || voices.find(v => v.lang.startsWith(lang.split('-')[0]))
             || (lang === 'bn-IN' ? voices.find(v => v.lang.startsWith('hi')) : null)
             || voices.find(v => v.lang.includes('IN'));
      if (v) utt.voice = v;
      window.speechSynthesis.speak(utt);
    };
    utt.onstart = () => setIsSpeaking(true);
    utt.onend   = () => setIsSpeaking(false);
    utt.onerror = () => setIsSpeaking(false);
    if (window.speechSynthesis.getVoices().length > 0) setVoice();
    else window.speechSynthesis.addEventListener('voiceschanged', setVoice, { once: true });
  }, [lang]);

  const speakThenListen = useCallback((text: string, onDone: () => void) => {
    if (!('speechSynthesis' in window)) { onDone(); return; }
    window.speechSynthesis.cancel();
    window.speechSynthesis.resume();
    const utt = new SpeechSynthesisUtterance(text);
    utt.lang  = lang;
    utt.rate  = lang === 'bn-IN' ? 0.78 : 0.85;
    utt.volume = 1.0;

    // Fallback timer — if onend never fires (silent TTS failure), still proceed
    // Estimate ~80ms per character at rate 0.85, min 1500ms, max 8000ms
    const estimatedMs = Math.min(Math.max(text.length * 80, 1500), 8000);
    let done = false;
    const fallback = setTimeout(() => {
      if (!done) { done = true; setIsSpeaking(false); setTimeout(onDone, 300); }
    }, estimatedMs + 1000);

    const setVoice = () => {
      const voices = window.speechSynthesis.getVoices();
      const v = voices.find(v => v.lang === lang)
             || voices.find(v => v.lang.startsWith(lang.split('-')[0]))
             || (lang === 'bn-IN' ? voices.find(v => v.lang.startsWith('hi')) : null)
             || voices.find(v => v.lang.includes('IN'));
      if (v) utt.voice = v;
      window.speechSynthesis.speak(utt);
    };
    utt.onstart = () => setIsSpeaking(true);
    utt.onend   = () => { if (!done) { done = true; clearTimeout(fallback); setIsSpeaking(false); setTimeout(onDone, 300); } };
    utt.onerror = () => { if (!done) { done = true; clearTimeout(fallback); setIsSpeaking(false); onDone(); } };
    if (window.speechSynthesis.getVoices().length > 0) setVoice();
    else window.speechSynthesis.addEventListener('voiceschanged', setVoice, { once: true });
  }, [lang]);

  // ── Speech recognition ────────────────────────────────────────────────────
  const startListening = useCallback((onResult: (text: string) => void) => {
    if (!('webkitSpeechRecognition' in window || 'SpeechRecognition' in window)) {
      alert('Speech recognition not supported. Please type your answer.');
      return;
    }
    const SR = (window as any).webkitSpeechRecognition || (window as any).SpeechRecognition;
    const rec = new SR();
    recognitionRef.current = rec;
    rec.lang = lang;
    rec.continuous = false;
    rec.interimResults = true;

    rec.onresult = (e: any) => {
      let final = '';
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) final += e.results[i][0].transcript;
        else interim += e.results[i][0].transcript;
      }
      // Always keep the best available text in the ref so onend can use it.
      // Final result overwrites; interim only updates if we don't already have a final.
      if (final) {
        transcriptRef.current = final;
      } else if (interim && !transcriptRef.current) {
        transcriptRef.current = interim;
      }
      setTranscript(transcriptRef.current);
    };
    rec.onend = () => {
      setIsListening(false);
      const result = transcriptRef.current.trim();
      transcriptRef.current = '';
      setTranscript('');
      if (result) onResult(result);
    };
    rec.onerror = (e: any) => {
      setIsListening(false);
      if (e.error !== 'no-speech') console.error('SR error:', e.error);
    };
    rec.start();
    setIsListening(true);
  }, [lang]);

  const stopListening = useCallback(() => {
    recognitionRef.current?.stop();
    setIsListening(false);
  }, []);

  // ── Interview flow ─────────────────────────────────────────────────────────
  const handleAcresResponse = useCallback((text: string) => {
    // Correction check
    const correctionWords = t('wrongWord').split('|');
    if (correctionWords.some(w => text.toLowerCase().includes(w.toLowerCase()))) {
      speakThenListen(t('askAcres'), () => startListening(acresHandlerRef.current!));
      return;
    }
    const parsed = parseAcres(text);
    if (parsed) {
      setAcres(String(parsed));
      setInterviewStep('crop');
      speakThenListen(
        t('gotAcres', { acres: String(parsed) }),
        () => speakThenListen(t('askCrop'), () => startListening(cropHandlerRef.current!))
      );
    } else {
      speakThenListen(t('askAcres'), () => startListening(acresHandlerRef.current!));
    }
  }, [lang]);

  const handleCropResponse = useCallback((text: string) => {
    // Correction check
    const correctionWords = t('wrongWord').split('|');
    if (correctionWords.some(w => text.toLowerCase().includes(w.toLowerCase()))) {
      speakThenListen(t('askCrop'), () => startListening(cropHandlerRef.current!));
      return;
    }
    const cropId = parseCrop(text);
    if (cropId) {
      const cropData = (cropMachinesData.crops as CropData[]).find(c => c.id === cropId);
      if (cropData) {
        setCropType(cropId);
        setSelectedCrop(cropData);
        // Auto-select best machine for this crop
        autoSelectMachine(cropData);
        setInterviewStep('done');
        speak(t('gotCrop', { crop: cropData.names[lang === 'hi-IN' ? 'hi' : lang === 'pa-IN' ? 'pa' : 'en'] }));
      }
    } else {
      speakThenListen(t('askCrop'), () => startListening(cropHandlerRef.current!));
    }
  }, [lang]);

  // Keep refs always pointing to latest handlers
  useEffect(() => { acresHandlerRef.current = handleAcresResponse; }, [handleAcresResponse]);
  useEffect(() => { cropHandlerRef.current  = handleCropResponse;  }, [handleCropResponse]);

  const startInterview = useCallback(() => {
    setInterviewStarted(true);
    setInterviewStep('acres');
    const firstName = farmerName.split(' ')[0] || '';
    speakThenListen(
      t('greeting', { name: firstName }),
      () => startListening(acresHandlerRef.current!)
    );
  }, [farmerName, lang]);

  const autoSelectMachine = useCallback((crop: CropData) => {
    if (!machines.length) return;
    // Find machine that matches crop's recommended machine type
    const preferredTypes = crop.machines.map(m => m.toLowerCase().replace(/\s/g,'_'));
    const match = machines.find(m =>
      preferredTypes.some(pt => (m.type || '').toLowerCase().replace(/\s/g,'_').includes(pt))
    ) || machines[0];
    if (match) setSelectedMachine(match.id);
  }, [machines]);

  // ── Form submit ────────────────────────────────────────────────────────────
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    if (!cropType) { speak(t('askCrop')); return; }
    if (!acres)    { speak(t('askAcres')); return; }

    // Resolve machine — prefer selected, fall back to first available
    const machineId = selectedMachine || availableMachines[0]?.id || machines[0]?.id;
    if (!machineId) {
      setSubmitError(lang === 'hi-IN' ? 'कोई मशीन नहीं चुनी। पहले तारीख चुनें।' : 'No machine selected. Please pick a date first.');
      return;
    }

    // Resolve farmer ID.
    // Always look up by phone first (most reliable) since the stored
    // farmer_id may be a Supabase auth UUID, not a farmer_profiles.id.
    let resolvedFarmerId = '';

    // 1. Try phone lookup (fastest, most reliable)
    if (farmerPhone) {
      try {
        const phone = encodeURIComponent(
          farmerPhone.startsWith('+') ? farmerPhone : `+91${farmerPhone.replace(/\D/g,'')}`
        );
        const lookupRes = await fetch(`${API}/api/v1/farmers/phone/${phone}`);
        if (lookupRes.ok) {
          const fp = await lookupRes.json();
          resolvedFarmerId = fp.id || '';
        }
      } catch {}
    }

    // 2. Try /me with token
    if (!resolvedFarmerId && authToken) {
      try {
        const meRes = await fetch(`${API}/api/v1/auth/me`, {
          headers: { Authorization: `Bearer ${authToken}` }
        });
        if (meRes.ok) {
          const me = await meRes.json();
          resolvedFarmerId = me.farmer_id || '';
        }
      } catch {}
    }

    // 3. Use stored farmerId only if it looks like a farmer_profiles UUID (not Supabase auth)
    // Both are UUIDs so we can't tell — but farmer_profiles rows exist, Supabase auth UUIDs may not
    // The API will auto-create a profile if needed, so pass it along as a last resort
    if (!resolvedFarmerId) resolvedFarmerId = farmerId;

    // Persist found ID so next booking is instant
    if (resolvedFarmerId && resolvedFarmerId !== farmerId) {
      setFarmerId(resolvedFarmerId);
      try {
        const stored = localStorage.getItem('krishihub_user');
        if (stored) {
          const u = JSON.parse(stored);
          u.farmer_id = resolvedFarmerId;
          localStorage.setItem('krishihub_user', JSON.stringify(u));
        }
      } catch {}
    }

    // No farmer ID at all → save locally
    if (!resolvedFarmerId) {
      const localId = `local_${Date.now()}`;
      const myBookings = JSON.parse(localStorage.getItem('my_bookings') || '[]');
      myBookings.unshift({ id: localId, machine_id: machineId, farmer_name: farmerName, farmer_phone: farmerPhone, location, acres: parseFloat(acres), crop_type: cropType, scheduled_date: scheduledDate, status: 'pending', created_at: new Date().toISOString() });
      localStorage.setItem('my_bookings', JSON.stringify(myBookings.slice(0, 50)));
      localStorage.setItem('krishihub_last_field', JSON.stringify({ acres, cropType, location }));
      speak(lang === 'hi-IN' ? 'बुकिंग हो गई!' : 'Booking saved!');
      router.push(`/farmer/receipt/${localId}`);
      return;
    }

    setLoading(true);
    try {
      const r = await fetch(`${API}/api/v1/bookings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          machine_id:     machineId,
          farmer_id:      resolvedFarmerId,
          farmer_name:    farmerName,
          farmer_phone:   farmerPhone,
          scheduled_date: scheduledDate,
          scheduled_time: scheduledTime,
          acres:          parseFloat(acres),
          location,
          crop_type:      cropType,
          notes:          `Booked via app: ${cropType}, ${acres} acres, ${location}, ${scheduledTime}`,
          status:         'pending',
        }),
      });

      const data = await r.json();

      // 503 = DB not configured — still create a local booking so the receipt loads
      if (r.status === 503) {
        const localId = `local_${Date.now()}`;
        const myBookings = JSON.parse(localStorage.getItem('my_bookings') || '[]');
        myBookings.unshift({ id: localId, machine_id: machineId, farmer_name: farmerName, farmer_phone: farmerPhone, location, acres: parseFloat(acres), crop_type: cropType, status: 'pending', created_at: new Date().toISOString() });
        localStorage.setItem('my_bookings', JSON.stringify(myBookings.slice(0, 50)));
        localStorage.setItem('krishihub_last_field', JSON.stringify({ acres, cropType, location }));
        speak(lang === 'hi-IN' ? 'बुकिंग हो गई!' : lang === 'bn-IN' ? 'বুকিং সম্পন্ন!' : lang === 'pa-IN' ? 'ਬੁਕਿੰਗ ਹੋ ਗਈ!' : 'Booking saved locally!');
        router.push(`/farmer/receipt/${localId}`);
        return;
      }

      if (!r.ok) throw new Error(data.error || data.detail || `Server error ${r.status}`);

      const bookingId = data.booking?.id || data.id || `local_${Date.now()}`;
      // Save to localStorage
      const myBookings = JSON.parse(localStorage.getItem('my_bookings') || '[]');
      myBookings.unshift({ id: bookingId, machine_id: machineId, farmer_name: farmerName, farmer_phone: farmerPhone, location, acres: parseFloat(acres), crop_type: cropType, status: 'pending', created_at: new Date().toISOString() });
      localStorage.setItem('my_bookings', JSON.stringify(myBookings.slice(0, 50)));
      localStorage.setItem('krishihub_last_field', JSON.stringify({ acres, cropType, location }));
      speak(lang === 'hi-IN' ? 'बुकिंग हो गई!' : lang === 'bn-IN' ? 'বুকিং সম্পন্ন!' : lang === 'pa-IN' ? 'ਬੁਕਿੰਗ ਹੋ ਗਈ!' : 'Booking confirmed!');
      router.push(`/farmer/receipt/${bookingId}`);
    } catch (err: any) {
      console.error('Booking error:', err);
      setSubmitError(err.message || 'Booking failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const cropList = cropMachinesData.crops as CropData[];
  const season = getCurrentSeason();

  return (
    <div className="min-h-screen bg-gray-50 pb-10">
      {/* Header */}
      <div className={`bg-gradient-to-r from-emerald-700 to-teal-700 text-white px-4 pt-5 pb-14`}>
        <div className="max-w-2xl mx-auto">
          <div className="flex items-center justify-between mb-4">
            <button onClick={() => router.back()} className="p-2 bg-white/15 rounded-xl hover:bg-white/25">
              <ArrowLeft size={18} />
            </button>
            {/* Language picker — custom styled so options are visible on all browsers */}
            <div className="relative">
              <select
                value={lang}
                onChange={e => setLang(e.target.value as Lang)}
                className="appearance-none bg-white text-emerald-800 text-xs font-semibold rounded-xl px-3 py-1.5 outline-none border border-white/30 pr-6 cursor-pointer"
                style={{ WebkitAppearance: 'none' }}
              >
                <option value="hi-IN" style={{ background: '#fff', color: '#065f46' }}>हिंदी</option>
                <option value="pa-IN" style={{ background: '#fff', color: '#065f46' }}>ਪੰਜਾਬੀ</option>
                <option value="bn-IN" style={{ background: '#fff', color: '#065f46' }}>বাংলা</option>
                <option value="en-IN" style={{ background: '#fff', color: '#065f46' }}>English</option>
              </select>
              <span className="absolute right-2 top-1/2 -translate-y-1/2 text-emerald-700 pointer-events-none text-xs">▾</span>
            </div>
          </div>

          {/* Farmer greeting — name auto-imported */}
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-white/20 rounded-2xl flex items-center justify-center text-2xl">🌾</div>
            <div>
              <h1 className="font-black text-xl">
                {lang === 'hi-IN' ? 'मशीन बुक करें' :
                 lang === 'pa-IN' ? 'ਮਸ਼ੀਨ ਬੁੱਕ ਕਰੋ' :
                 lang === 'bn-IN' ? 'মেশিন বুক করুন' : 'Book Machine'}
              </h1>
              <p className="text-emerald-100 text-sm">
                {farmerName && (lang === 'hi-IN' ? `नमस्ते, ${farmerName}` : lang === 'bn-IN' ? `নমস্কার, ${farmerName}` : lang === 'pa-IN' ? `ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ, ${farmerName}` : `Hello, ${farmerName}`)}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 -mt-8 space-y-4">

        {/* ── AI Field Stubble Scanner Quick-Pick ───────────────────── */}
        <button
          type="button"
          onClick={() => router.push('/farmer/scan')}
          className="w-full bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 border border-emerald-400/40 rounded-2xl p-3.5 text-white shadow-lg flex items-center justify-between group hover:border-emerald-300 transition-all text-left"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-emerald-500/20 text-emerald-300 rounded-xl flex items-center justify-center text-xl flex-shrink-0 border border-emerald-400/30 group-hover:scale-110 transition-transform">
              📸
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-[9px] font-bold uppercase tracking-wider bg-emerald-400/20 text-emerald-300 px-1.5 py-0.2 rounded border border-emerald-400/30">
                  AI Computer Vision
                </span>
              </div>
              <p className="font-bold text-xs text-white mt-0.5">Not sure which machine? Scan your field stubble</p>
              <p className="text-[10px] text-emerald-200/70">Calculates residue density & auto-selects optimal implement</p>
            </div>
          </div>
          <ChevronRight size={16} className="text-emerald-400/70 group-hover:translate-x-0.5 transition-transform flex-shrink-0" />
        </button>

        {/* ── Task 5: Saved field quick-fill banner ───────────────────── */}
        {savedField && (acres === '' && cropType === '') && (
          <div className="bg-blue-50 border border-blue-200 rounded-2xl p-3 flex items-center gap-3">
            <div className="w-9 h-9 bg-blue-100 rounded-xl flex items-center justify-center text-lg flex-shrink-0">🔁</div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-blue-700">
                {lang === 'hi-IN' ? 'पिछली बुकिंग जैसी करें?' : lang === 'bn-IN' ? 'গত বুকিং-এর মতো করবেন?' : lang === 'pa-IN' ? 'ਪਿਛਲੀ ਬੁਕਿੰਗ ਵਰਗੀ ਕਰੋ?' : 'Use last booking details?'}
              </p>
              <p className="text-[11px] text-blue-500 truncate">
                {savedField.acres} {lang === 'hi-IN' ? 'एकड़' : 'ac'} · {savedField.cropType} · {savedField.location}
              </p>
            </div>
            <div className="flex gap-1.5 flex-shrink-0">
              <button type="button"
                onClick={() => {
                  setAcres(savedField.acres);
                  if (savedField.cropType) {
                    setCropType(savedField.cropType);
                    const cd = (cropMachinesData.crops as CropData[]).find(c => c.id === savedField.cropType);
                    if (cd) { setSelectedCrop(cd); autoSelectMachine(cd); }
                  }
                  if (savedField.location) setLocation(savedField.location);
                  setSavedField(null);
                }}
                className="px-3 py-1.5 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-700">
                {lang === 'hi-IN' ? 'हाँ' : lang === 'bn-IN' ? 'হ্যাঁ' : 'Yes'}
              </button>
              <button type="button" onClick={() => setSavedField(null)}
                className="px-2 py-1.5 bg-blue-100 text-blue-600 rounded-xl text-xs font-bold hover:bg-blue-200">
                {lang === 'hi-IN' ? 'नहीं' : lang === 'bn-IN' ? 'না' : 'No'}
              </button>
            </div>
          </div>
        )}

        {/* ── Voice / Type mode toggle ────────────────────────────────── */}
        <div className="bg-white rounded-2xl shadow-lg overflow-hidden">
          <div className="flex border-b">
            <button
              type="button"
              onClick={() => { setVoiceMode('voice'); if (!interviewStarted) startInterview(); }}
              className={`flex-1 py-3 text-sm font-bold flex items-center justify-center gap-2 transition-colors ${voiceMode === 'voice' ? 'bg-emerald-600 text-white' : 'text-gray-500 hover:bg-gray-50'}`}
            >
              <Mic size={15} /> {t('voiceMode')}
            </button>
            <button
              type="button"
              onClick={() => { setVoiceMode('type'); window.speechSynthesis?.cancel(); stopListening(); }}
              className={`flex-1 py-3 text-sm font-bold flex items-center justify-center gap-2 transition-colors ${voiceMode === 'type' ? 'bg-blue-600 text-white' : 'text-gray-500 hover:bg-gray-50'}`}
            >
              ⌨️ {t('typeMode')}
            </button>
          </div>

          {/* Voice interview state */}
          {voiceMode === 'voice' && (
            <div className="p-4 bg-emerald-50">
              {!interviewStarted ? (
                <button
                  type="button"
                  onClick={startInterview}
                  className="w-full py-4 bg-emerald-600 text-white rounded-2xl font-bold text-base flex items-center justify-center gap-3 hover:bg-emerald-700 transition-colors"
                >
                  <Mic size={20} />
                  {lang === 'hi-IN' ? '🎤 बोलकर बुक करें' : lang === 'bn-IN' ? '🎤 বলে বুক করুন' : lang === 'pa-IN' ? '🎤 ਬੋਲ ਕੇ ਬੁੱਕ ਕਰੋ' : '🎤 Book by Voice'}
                </button>
              ) : (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => isListening ? stopListening() : (interviewStep === 'acres' ? startListening(acresHandlerRef.current!) : startListening(cropHandlerRef.current!))}
                    className={`w-16 h-16 rounded-2xl flex items-center justify-center shadow-lg transition-all ${isListening ? 'bg-red-500 animate-pulse' : 'bg-emerald-600 hover:bg-emerald-700'}`}
                  >
                    {isListening ? <MicOff size={24} className="text-white" /> : <Mic size={24} className="text-white" />}
                  </button>
                  <div className="flex-1">
                    {isListening ? (
                      <div>
                        <p className="font-semibold text-sm text-emerald-700 flex items-center gap-2">
                          <span className="w-2 h-2 bg-red-500 rounded-full animate-ping" /> {t('listening')}
                        </p>
                        {transcript && <p className="text-xs text-gray-500 mt-0.5 truncate">"{transcript}"</p>}
                        <button type="button" onClick={stopListening} className="mt-1.5 text-xs bg-emerald-100 text-emerald-700 px-3 py-1 rounded-full">
                          {t('done')} ✓
                        </button>
                      </div>
                    ) : isSpeaking ? (
                      <p className="font-semibold text-sm text-blue-700 flex items-center gap-2">
                        <Volume2 size={14} />
                        {lang === 'hi-IN' ? 'बोल रहा हूं…' : lang === 'bn-IN' ? 'বলছি…' : lang === 'pa-IN' ? 'ਬੋਲ ਰਿਹਾ ਹਾਂ…' : 'Speaking…'}
                      </p>
                    ) : (
                      <div>
                        <p className="font-bold text-sm text-emerald-800">
                          {interviewStep === 'acres' ? t('askAcres') : interviewStep === 'crop' ? t('askCrop') : t('confirmMsg')}
                        </p>
                        <p className="text-xs text-emerald-600 mt-0.5">
                          {lang === 'hi-IN' ? 'टैप करके जवाब दें' : lang === 'bn-IN' ? 'ট্যাপ করে উত্তর দিন' : lang === 'pa-IN' ? 'ਟੈਪ ਕਰਕੇ ਜਵਾਬ ਦਿਓ' : 'Tap to answer'}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Progress dots */}
              {interviewStarted && (
                <div className="flex gap-2 mt-3 justify-center">
                  {(['acres','crop','done'] as const).map((step, i) => {
                    const stepIdx = ['acres','crop','done'].indexOf(interviewStep);
                    return (
                      <div key={step} className={`h-1.5 rounded-full transition-all ${i <= stepIdx ? 'bg-emerald-600 w-8' : 'bg-gray-200 w-4'}`} />
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── Auto-imported: Name + Phone (read-only) ─────────────────── */}
        {farmerName && (
          <div className="bg-white rounded-2xl shadow-sm border border-emerald-100 p-4 flex items-center gap-3">
            <div className="w-10 h-10 bg-emerald-100 rounded-xl flex items-center justify-center text-lg">👤</div>
            <div className="flex-1">
              <p className="font-bold text-gray-800">{farmerName}</p>
              <p className="text-xs text-gray-500">{farmerPhone} · {lang === 'hi-IN' ? 'आपकी प्रोफाइल से' : lang === 'bn-IN' ? 'আপনার প্রোফাইল থেকে' : lang === 'pa-IN' ? 'ਤੁਹਾਡੇ ਪ੍ਰੋਫਾਈਲ ਤੋਂ' : 'From your profile'}</p>
            </div>
            <CheckCircle2 size={18} className="text-emerald-500" />
          </div>
        )}

        {/* ── Location (GPS auto-detect) ──────────────────────────────── */}
        <div className="bg-white rounded-2xl shadow-sm border p-4">
          <div className="flex items-center justify-between mb-2">
            <label className="text-sm font-bold text-gray-700 flex items-center gap-2">
              <MapPin size={15} className="text-emerald-600" />
              {lang === 'hi-IN' ? 'आपका स्थान' : lang === 'bn-IN' ? 'আপনার অবস্থান' : lang === 'pa-IN' ? 'ਤੁਹਾਡਾ ਸਥਾਨ' : 'Your Location'}
            </label>
            <button type="button" onClick={detectLocation} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400">
              <RefreshCw size={14} className={locationStatus === 'detecting' ? 'animate-spin' : ''} />
            </button>
          </div>
          {locationStatus === 'detecting' && (
            <p className="text-xs text-blue-600 flex items-center gap-2">
              <Loader2 size={12} className="animate-spin" /> {t('locationDetecting')}
            </p>
          )}
          {locationStatus === 'found' && location && (
            <p className="text-sm text-emerald-700 font-medium flex items-center gap-1.5">
              <Navigation size={14} /> {location}
            </p>
          )}
          {locationStatus === 'failed' && (
            <div>
              <p className="text-xs text-amber-600 mb-2">{t('locationFailed')}</p>
              <input
                type="text" value={location} onChange={e => setLocation(e.target.value)}
                placeholder={lang === 'hi-IN' ? 'गांव / जिला' : lang === 'bn-IN' ? 'গ্রাম / জেলা' : lang === 'pa-IN' ? 'ਪਿੰਡ / ਜ਼ਿਲ੍ਹਾ' : 'Village / District'}
                className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm outline-none focus:border-emerald-400"
              />
            </div>
          )}
          {locationStatus === 'idle' && (
            <button type="button" onClick={detectLocation} className="text-xs text-emerald-600 flex items-center gap-1.5 hover:underline">
              <Navigation size={12} /> {lang === 'hi-IN' ? 'GPS से लोकेशन लें' : lang === 'bn-IN' ? 'GPS থেকে অবস্থান নিন' : lang === 'pa-IN' ? 'GPS ਤੋਂ ਲੋਕੇਸ਼ਨ ਲਓ' : 'Use my GPS location'}
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* ── Acres ──────────────────────────────────────────────────── */}
          <div className="bg-white rounded-2xl shadow-sm border p-4">
            <label className="text-sm font-bold text-gray-700 flex items-center gap-2 mb-3">
              🌾 {t('acresLabel')} <span className="text-red-500">*</span>
            </label>
            <div className="flex flex-wrap gap-2 mb-3">
              {[1,2,3,5,7,10,15,20].map(a => (
                <button key={a} type="button" onClick={() => setAcres(String(a))}
                  className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${acres === String(a) ? 'bg-emerald-600 text-white shadow-md' : 'bg-gray-100 text-gray-700 hover:bg-emerald-50'}`}>
                  {a} {lang === 'hi-IN' ? 'एकड़' : lang === 'bn-IN' ? 'একর' : lang === 'pa-IN' ? 'ਏਕੜ' : 'ac'}
                </button>
              ))}
            </div>
            <input
              type="number" value={acres} onChange={e => setAcres(e.target.value)}
              min="0.5" max="500" step="0.5"
              placeholder={lang === 'hi-IN' ? 'या एकड़ टाइप करें' : lang === 'bn-IN' ? 'বা একর টাইপ করুন' : lang === 'pa-IN' ? 'ਜਾਂ ਏਕੜ ਟਾਈਪ ਕਰੋ' : 'Or enter acres'}
              className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm outline-none focus:border-emerald-400"
            />
          </div>

          {/* ── Crop Selection with AI suggestion ──────────────────────── */}
          <div className="bg-white rounded-2xl shadow-sm border p-4">
            <div className="flex items-center justify-between mb-2">
              <label className="text-sm font-bold text-gray-700">🌱 {t('cropLabel')} <span className="text-red-500">*</span></label>
              {suggestReason && (
                <span className="text-xs bg-blue-50 text-blue-600 px-2 py-0.5 rounded-full flex items-center gap-1">
                  ✦ {t('suggestedCrop')}
                </span>
              )}
            </div>
            {/* AI suggested crops first */}
            {suggestedCrops.length > 0 && (
              <div className="mb-3">
                <p className="text-xs text-blue-600 mb-2 flex items-center gap-1">
                  <Info size={11} /> {suggestReason}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {cropList
                    .filter(c => suggestedCrops.includes(c.id))
                    .map(crop => (
                      <button key={crop.id} type="button"
                        onClick={() => { setCropType(crop.id); setSelectedCrop(crop); autoSelectMachine(crop); }}
                        className={`flex items-center gap-2 px-3 py-3 rounded-xl border-2 text-left transition-all ${cropType === crop.id ? 'border-emerald-500 bg-emerald-50 shadow-md' : 'border-blue-100 bg-blue-50/50 hover:border-emerald-300'}`}>
                        <span className="text-2xl">{crop.icon}</span>
                        <div>
                          <p className={`font-bold text-sm ${cropType === crop.id ? 'text-emerald-700' : 'text-gray-800'}`}>
                            {lang === 'hi-IN' ? crop.names.hi : lang === 'pa-IN' ? crop.names.pa : crop.names.en}
                          </p>
                          <p className="text-xs text-gray-400 capitalize">{crop.season}</p>
                        </div>
                        {cropType === crop.id && <CheckCircle2 size={16} className="text-emerald-500 ml-auto" />}
                      </button>
                    ))}
                </div>
              </div>
            )}
            {/* All crops */}
            <div className="grid grid-cols-3 gap-2">
              {cropList
                .filter(c => !suggestedCrops.includes(c.id))
                .slice(0, 6)
                .map(crop => (
                  <button key={crop.id} type="button"
                    onClick={() => { setCropType(crop.id); setSelectedCrop(crop); autoSelectMachine(crop); }}
                    className={`flex items-center gap-1.5 px-2 py-2.5 rounded-xl border text-left transition-all text-xs ${cropType === crop.id ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-gray-50 text-gray-700 border-gray-200 hover:border-emerald-300'}`}>
                    <span className="text-base">{crop.icon}</span>
                    <span className="font-semibold truncate">
                      {lang === 'hi-IN' ? crop.names.hi : lang === 'pa-IN' ? crop.names.pa : crop.names.en}
                    </span>
                  </button>
                ))}
            </div>
          </div>

          {/* ── Date + Time picker (farmer chooses) ────────────────────── */}
          <div className="bg-white rounded-2xl shadow-sm border p-4">
            <label className="text-sm font-bold text-gray-700 flex items-center gap-2 mb-3">
              <Calendar size={15} className="text-blue-600" />
              {lang === 'hi-IN' ? 'तारीख और समय चुनें' : lang === 'bn-IN' ? 'তারিখ ও সময় বেছে নিন' : lang === 'pa-IN' ? 'ਤਾਰੀਖ਼ ਅਤੇ ਸਮਾਂ ਚੁਣੋ' : 'Pick Date & Time'}
              <span className="text-red-500 ml-0.5">*</span>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">
                  {lang === 'hi-IN' ? 'तारीख' : lang === 'bn-IN' ? 'তারিখ' : lang === 'pa-IN' ? 'ਤਾਰੀਖ਼' : 'Date'}
                </label>
                <input
                  type="date"
                  value={scheduledDate}
                  min={new Date(Date.now() + 86400000).toISOString().split('T')[0]}
                  onChange={e => { setScheduledDate(e.target.value); setSelectedMachine(''); }}
                  className="w-full px-3 py-2.5 border-2 border-gray-200 rounded-xl text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-100"
                />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">
                  {lang === 'hi-IN' ? 'समय' : lang === 'bn-IN' ? 'সময়' : lang === 'pa-IN' ? 'ਸਮਾਂ' : 'Time'}
                </label>
                <input
                  type="time"
                  value={scheduledTime}
                  onChange={e => setScheduledTime(e.target.value)}
                  className="w-full px-3 py-2.5 border-2 border-gray-200 rounded-xl text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-100"
                />
              </div>
            </div>
          </div>

          {/* ── Available machines on selected date ─────────────────────── */}
          {scheduledDate && (
            <div className="bg-white rounded-2xl shadow-sm border p-4">
              <div className="flex items-center justify-between mb-3">
                <label className="text-sm font-bold text-gray-700 flex items-center gap-2">
                  <Tractor size={15} className="text-emerald-600" />
                  {lang === 'hi-IN' ? `${formatDate(scheduledDate)} को उपलब्ध मशीनें` :
                   lang === 'bn-IN' ? `${formatDate(scheduledDate)} তারিখে উপলব্ধ মেশিন` :
                   lang === 'pa-IN' ? `${formatDate(scheduledDate)} ਨੂੰ ਉਪਲਬਧ ਮਸ਼ੀਨਾਂ` :
                   `Machines available on ${formatDate(scheduledDate)}`}
                </label>
                {loadingMachines && <Loader2 size={14} className="animate-spin text-gray-400" />}
              </div>
              {availableMachines.length === 0 && !loadingMachines ? (
                <div className="text-center py-6 text-gray-400">
                  <Tractor size={32} className="mx-auto mb-2 opacity-30" />
                  <p className="text-sm">
                    {lang === 'hi-IN' ? 'इस तारीख को कोई मशीन उपलब्ध नहीं' :
                     lang === 'bn-IN' ? 'এই তারিখে কোনো মেশিন পাওয়া যাচ্ছে না' :
                     lang === 'pa-IN' ? 'ਇਸ ਤਾਰੀਖ਼ ਨੂੰ ਕੋਈ ਮਸ਼ੀਨ ਉਪਲਬਧ ਨਹੀਂ' :
                     'No machines available on this date'}
                  </p>
                  <p className="text-xs text-gray-300 mt-1">
                    {lang === 'hi-IN' ? 'सर्वर चेक करें या दूसरी तारीख चुनें' :
                     lang === 'bn-IN' ? 'সার্ভার চেক করুন বা অন্য তারিখ বেছে নিন' :
                     lang === 'pa-IN' ? 'ਸਰਵਰ ਚੈੱਕ ਕਰੋ ਜਾਂ ਹੋਰ ਤਾਰੀਖ਼ ਚੁਣੋ' :
                     'Check if the server is running (npm run dev in apps/api) or try another date'}
                  </p>
                  {/* Retry button */}
                  <button
                    type="button"
                    onClick={() => {
                      const d = scheduledDate;
                      setScheduledDate('');
                      setTimeout(() => setScheduledDate(d), 100);
                    }}
                    className="mt-3 text-xs text-emerald-600 border border-emerald-300 px-3 py-1.5 rounded-lg hover:bg-emerald-50"
                  >
                    🔄 {lang === 'hi-IN' ? 'फिर से कोशिश करें' : lang === 'bn-IN' ? 'আবার চেষ্টা করুন' : lang === 'pa-IN' ? 'ਦੁਬਾਰਾ ਕੋਸ਼ਿਸ਼ ਕਰੋ' : 'Retry'}
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {availableMachines.map(m => {
                    const isSelected   = selectedMachine === m.id;
                    const isExpanded   = expandedMachine === m.id;
                    const pricing      = m.machine_pricing?.[0];
                    const rt           = m.realtime;  // live telemetry from MQTT/IoT
                    const dist         = m.distance;  // computed by API when GPS passed

                    // ── Health indicators from telemetry ──
                    const temp        = rt?.temp        ?? null;
                    const fuel        = rt?.fuelLevel   ?? null;
                    const engHours    = rt?.engineHours ?? null;
                    const speed       = rt?.speed       ?? 0;
                    const machState   = rt?.state       ?? m.status ?? 'unknown';
                    const hasAlerts   = rt?.alerts?.length > 0;

                    // Colour coding helpers
                    const tempColour  = temp === null ? 'text-gray-400'
                      : temp > 90 ? 'text-red-600' : temp > 70 ? 'text-orange-500' : 'text-emerald-600';
                    const fuelColour  = fuel === null ? 'text-gray-400'
                      : fuel < 15 ? 'text-red-600' : fuel < 35 ? 'text-orange-500' : 'text-emerald-600';
                    const stateColour = machState === 'active' ? 'bg-emerald-100 text-emerald-700'
                      : machState === 'idle' ? 'bg-blue-100 text-blue-700'
                      : machState === 'maintenance' ? 'bg-orange-100 text-orange-700'
                      : 'bg-gray-100 text-gray-500';

                    // Machine type icon map
                    const typeIcon: Record<string,string> = {
                      happy_seeder:'🌱', super_seeder:'🌾', rotavator:'⚙️',
                      baler:'🎁', mulcher:'🍃', combine_harvester:'🚜',
                      tractor:'🚛', zero_till_drill:'🔩', thresher:'⚡',
                    };
                    const icon = typeIcon[m.type] ?? '🚜';

                    return (
                      <div key={m.id}
                        className={`rounded-2xl border-2 transition-all overflow-hidden
                          ${isSelected
                            ? 'border-emerald-500 shadow-md shadow-emerald-100'
                            : 'border-gray-100 hover:border-emerald-200'}`}>

                        {/* ── Main card row ── */}
                        <button type="button"
                          onClick={() => setSelectedMachine(m.id)}
                          className={`w-full text-left p-3 transition-colors
                            ${isSelected ? 'bg-emerald-50' : 'bg-white hover:bg-gray-50'}`}>
                          <div className="flex items-center gap-3">

                            {/* Icon */}
                            <div className={`w-11 h-11 rounded-xl flex items-center justify-center text-xl flex-shrink-0
                              ${isSelected ? 'bg-emerald-100' : 'bg-gray-100'}`}>
                              {icon}
                            </div>

                            {/* Name + type + district */}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <p className={`font-bold text-sm truncate ${isSelected ? 'text-emerald-800' : 'text-gray-800'}`}>
                                  {m.name}
                                </p>
                                {((m.district || '').toLowerCase().includes('24 parganas') || (m.district || '').toLowerCase().includes('rajarhat')) && (
                                  <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-1.5 py-0.2 rounded">
                                    📍 Nearby
                                  </span>
                                )}
                                {hasAlerts && (
                                  <AlertTriangle size={12} className="text-orange-500 flex-shrink-0" />
                                )}
                              </div>
                              <p className="text-xs text-gray-500 capitalize truncate flex items-center gap-1">
                                <span>{m.type?.replace(/_/g,' ')}</span>
                                <span>·</span>
                                <span className="font-medium text-gray-700">{m.district || 'West Bengal'}, {m.state || 'WB'}</span>
                              </p>
                              {/* Status + distance row */}
                              <div className="flex items-center gap-2 mt-1 flex-wrap">
                                <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${stateColour}`}>
                                  {machState === 'idle' ? '● Idle' : machState === 'active' ? '▶ Working' : machState}
                                </span>
                                {dist && (
                                  <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full flex items-center gap-0.5 ${dist.km < 50 ? 'text-emerald-700 bg-emerald-50 border border-emerald-200 font-bold' : 'text-blue-600 bg-blue-50'}`}>
                                    <Navigation size={9} />
                                    {dist.km < 50 ? `⚡ ${dist.km} km (${dist.eta?.formatted ?? `~${Math.round(dist.km * 3)} min`})` : `${dist.km} km · ${dist.eta?.formatted ?? `~${Math.round(dist.km * 3)} min`}`}
                                  </span>
                                )}
                                {/* Task 4: Next available date for booked machines */}
                                {nextAvail[m.id] && (
                                  <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded-full flex items-center gap-0.5">
                                    📅 Next free: {new Date(nextAvail[m.id]).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Price + select indicator */}
                            <div className="text-right flex-shrink-0 flex flex-col items-end gap-1">
                              {pricing?.rate_per_acre ? (
                                <div>
                                  <p className={`text-sm font-black ${isSelected ? 'text-emerald-700' : 'text-gray-800'}`}>
                                    ₹{pricing.rate_per_acre}<span className="text-xs font-normal">/ac</span>
                                  </p>
                                  {pricing.rate_per_hour && (
                                    <p className="text-[10px] text-gray-400">₹{pricing.rate_per_hour}/hr</p>
                                  )}
                                </div>
                              ) : (
                                <p className="text-xs text-gray-400 italic">Ask rate</p>
                              )}
                              {isSelected && <CheckCircle2 size={16} className="text-emerald-500" />}
                            </div>
                          </div>

                          {/* Pricing badges */}
                          {pricing && (
                            <div className="flex gap-1.5 mt-2 flex-wrap">
                              {pricing.operator_included && (
                                <span className="text-[10px] bg-blue-50 text-blue-600 px-2 py-0.5 rounded-full font-medium">👷 Operator incl.</span>
                              )}
                              {pricing.fuel_included && (
                                <span className="text-[10px] bg-green-50 text-green-600 px-2 py-0.5 rounded-full font-medium">⛽ Fuel incl.</span>
                              )}
                              {pricing.is_subsidised && (
                                <span className="text-[10px] bg-purple-50 text-purple-600 px-2 py-0.5 rounded-full font-medium">🏛️ Subsidised</span>
                              )}
                              {pricing.transport_charge > 0 && (
                                <span className="text-[10px] bg-yellow-50 text-yellow-700 px-2 py-0.5 rounded-full font-medium">🚛 +₹{pricing.transport_charge} transport</span>
                              )}
                            </div>
                          )}
                        </button>

                        {/* ── Details toggle ── */}
                        <button type="button"
                          onClick={() => setExpandedMachine(isExpanded ? null : m.id)}
                          className={`w-full flex items-center justify-center gap-1 py-1.5 text-[11px] font-semibold border-t transition-colors
                            ${isExpanded
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-100'
                              : 'bg-gray-50 text-gray-400 border-gray-100 hover:bg-gray-100'}`}>
                          {isExpanded
                            ? <><ChevronUp size={12} /> Hide details</>
                            : <><ChevronDown size={12} /> More details</>}
                        </button>

                        {/* ── Expanded farmer-facing detail panel ── */}
                        {isExpanded && (
                          <div className="bg-gray-50 border-t border-gray-100 p-4 space-y-3">

                            {/* Full pricing breakdown */}
                            <div className="bg-white rounded-xl border p-3">
                              <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wide mb-2">Pricing</p>
                              <div className="space-y-1.5 text-sm">
                                {pricing?.rate_per_acre && (
                                  <div className="flex justify-between">
                                    <span className="text-gray-600">Per acre</span>
                                    <span className="font-bold text-gray-900">₹{pricing.rate_per_acre}</span>
                                  </div>
                                )}
                                {pricing?.rate_per_hour && (
                                  <div className="flex justify-between">
                                    <span className="text-gray-600">Per hour</span>
                                    <span className="font-bold text-gray-900">₹{pricing.rate_per_hour}</span>
                                  </div>
                                )}
                                {pricing?.transport_charge > 0 && (
                                  <div className="flex justify-between">
                                    <span className="text-gray-600">Transport</span>
                                    <span className="font-bold text-amber-700">+₹{pricing.transport_charge}</span>
                                  </div>
                                )}
                                {!pricing?.rate_per_acre && !pricing?.rate_per_hour && (
                                  <p className="text-gray-400 text-xs">Contact operator for rate</p>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-1.5 mt-2 pt-2 border-t border-gray-100">
                                {pricing?.operator_included && <span className="text-[11px] text-blue-700">✓ Operator included</span>}
                                {pricing?.fuel_included     && <span className="text-[11px] text-green-700">✓ Fuel included</span>}
                                {pricing?.is_subsidised     && <span className="text-[11px] text-purple-700">🏛️ {pricing.subsidy_note || 'Govt. subsidised'}</span>}
                                {pricing?.pricing_note      && <span className="text-[11px] text-gray-500">ℹ️ {pricing.pricing_note}</span>}
                              </div>
                            </div>

                            {/* Machine info */}
                            <div className="bg-white rounded-xl border p-3">
                              <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wide mb-2">Machine Info</p>
                              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
                                {m.model && (
                                  <div className="col-span-2">
                                    <span className="text-gray-500 text-xs">Model </span>
                                    <span className="font-semibold text-gray-800">{m.model}</span>
                                  </div>
                                )}
                                <div>
                                  <span className="text-gray-500 text-xs">District </span>
                                  <span className="font-semibold text-gray-800">{m.district}</span>
                                </div>
                                <div>
                                  <span className="text-gray-500 text-xs">State </span>
                                  <span className="font-semibold text-gray-800">{m.state}</span>
                                </div>
                                {dist && (
                                  <div className="col-span-2">
                                    <span className="text-gray-500 text-xs">Distance </span>
                                    <span className="font-semibold text-blue-700">{dist.km} km away · {dist.direction} · ETA {dist.eta?.formatted}</span>
                                  </div>
                                )}
                                {m.coords && (
                                  <div className="col-span-2">
                                    <span className="text-gray-500 text-xs">Last location </span>
                                    <span className="font-semibold text-gray-700 font-mono text-xs">
                                      {m.coords.lat.toFixed(4)}°N, {m.coords.lng.toFixed(4)}°E
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Live status — only shown when IoT signal is present */}
                            {rt && (
                              <div className="bg-white rounded-xl border p-3">
                                <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wide mb-2">
                                  Live Status <span className="ml-1 text-emerald-500 font-normal normal-case">● Live</span>
                                </p>
                                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                                  <div className="bg-gray-50 rounded-lg p-2">
                                    <p className={`font-black text-base ${tempColour}`}>{temp !== null ? `${temp}°C` : '—'}</p>
                                    <p className="text-gray-400 text-[10px]">Engine</p>
                                  </div>
                                  <div className="bg-gray-50 rounded-lg p-2">
                                    <p className={`font-black text-base ${fuelColour}`}>{fuel !== null ? `${fuel}%` : '—'}</p>
                                    <p className="text-gray-400 text-[10px]">Fuel</p>
                                  </div>
                                  <div className="bg-gray-50 rounded-lg p-2">
                                    <p className="font-black text-base text-gray-800">{engHours !== null ? `${engHours}h` : '—'}</p>
                                    <p className="text-gray-400 text-[10px]">Hours</p>
                                  </div>
                                </div>
                                {hasAlerts && (
                                  <div className="mt-2 flex items-center gap-1.5 text-xs text-orange-700 bg-orange-50 rounded-lg px-2 py-1.5">
                                    <AlertTriangle size={12} />
                                    {rt.alerts.length} active alert{rt.alerts.length > 1 ? 's' : ''} — confirm with operator before booking
                                  </div>
                                )}
                              </div>
                            )}

                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ── Task 1: Cost Estimate ──────────────────────────────────── */}
          {acres && selectedMachine && (() => {
            const selM = availableMachines.find(m => m.id === selectedMachine);
            const pricing = selM?.machine_pricing?.[0];
            const acresNum = parseFloat(acres);
            if (!selM || isNaN(acresNum) || acresNum <= 0) return null;

            const ratePerAcre  = pricing?.rate_per_acre  ?? null;
            const ratePerHour  = pricing?.rate_per_hour  ?? null;
            const transport    = pricing?.transport_charge ?? 0;
            const isSubsidised = pricing?.is_subsidised  ?? false;
            const subsidy      = pricing?.subsidy_note   ?? '';
            const opIncl       = pricing?.operator_included ?? false;
            const fuelIncl     = pricing?.fuel_included   ?? false;

            const baseTotal    = ratePerAcre ? Math.round(ratePerAcre * acresNum) : null;
            const totalWithTax = baseTotal ? Math.round(baseTotal + transport) : null;

            return (
              <div className="bg-white rounded-2xl shadow-sm border border-emerald-200 p-4">
                <p className="text-sm font-bold text-gray-700 mb-3 flex items-center gap-2">
                  💰 {lang === 'hi-IN' ? 'अनुमानित लागत' : lang === 'bn-IN' ? 'আনুমানিক খরচ' : lang === 'pa-IN' ? 'ਅੰਦਾਜ਼ਨ ਖਰਚ' : 'Cost Estimate'}
                  <span className="text-[11px] font-normal text-gray-400 ml-auto">
                    {lang === 'hi-IN' ? 'पुष्टि पर बदल सकता है' : 'May vary on confirmation'}
                  </span>
                </p>

                {ratePerAcre ? (
                  <div className="space-y-2">
                    {/* Calculation breakdown */}
                    <div className="bg-gray-50 rounded-xl p-3 space-y-1.5 text-sm">
                      <div className="flex justify-between text-gray-600">
                        <span>₹{ratePerAcre}/ac × {acresNum} acres</span>
                        <span className="font-semibold">₹{baseTotal?.toLocaleString('en-IN')}</span>
                      </div>
                      {transport > 0 && (
                        <div className="flex justify-between text-gray-500 text-xs">
                          <span>Transport charge</span>
                          <span>+ ₹{transport}</span>
                        </div>
                      )}
                      <div className="flex justify-between font-black text-gray-900 text-base pt-1 border-t">
                        <span>{lang === 'hi-IN' ? 'कुल' : lang === 'bn-IN' ? 'মোট' : lang === 'pa-IN' ? 'ਕੁੱਲ' : 'Total'}</span>
                        <span className="text-emerald-700">₹{totalWithTax?.toLocaleString('en-IN')}</span>
                      </div>
                    </div>

                    {/* Inclusions */}
                    <div className="flex flex-wrap gap-1.5">
                      {opIncl   && <span className="text-[11px] bg-blue-50   text-blue-600   px-2 py-0.5 rounded-full">👷 Operator incl.</span>}
                      {fuelIncl && <span className="text-[11px] bg-green-50  text-green-600  px-2 py-0.5 rounded-full">⛽ Fuel incl.</span>}
                      {isSubsidised && (
                        <span className="text-[11px] bg-purple-50 text-purple-700 px-2 py-0.5 rounded-full">
                          🏛️ {subsidy || 'Govt. subsidised'}
                        </span>
                      )}
                    </div>

                    {ratePerHour && (
                      <p className="text-[11px] text-gray-400">
                        {lang === 'hi-IN' ? 'या' : 'or'} ₹{ratePerHour}/hr — {lang === 'hi-IN' ? 'जो कम हो वह लागू होगा' : 'whichever applies'}
                      </p>
                    )}
                  </div>
                ) : ratePerHour ? (
                  <div className="bg-gray-50 rounded-xl p-3 text-sm">
                    <div className="flex justify-between font-bold text-gray-800">
                      <span>{lang === 'hi-IN' ? 'दर' : 'Rate'}</span>
                      <span className="text-emerald-700">₹{ratePerHour}/hr</span>
                    </div>
                    <p className="text-xs text-gray-400 mt-1">
                      {lang === 'hi-IN' ? 'कुल समय के अनुसार शुल्क' : 'Charged by hours worked'}
                    </p>
                  </div>
                ) : (
                  <p className="text-sm text-gray-400 py-2 text-center">
                    {lang === 'hi-IN' ? 'ऑपरेटर से दर पूछें' : 'Contact operator for rate'}
                  </p>
                )}
              </div>
            );
          })()}

          {/* ── Booking Summary ──────────────────────────────────────────── */}
          {(acres || cropType) && (
            <div className="bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200 rounded-2xl p-4">
              <p className="font-bold text-emerald-800 text-sm mb-3">
                {lang === 'hi-IN' ? '📋 बुकिंग सारांश' : lang === 'bn-IN' ? '📋 বুকিং সারসংক্ষেপ' : lang === 'pa-IN' ? '📋 ਬੁਕਿੰਗ ਸਾਰਾਂਸ਼' : '📋 Booking Summary'}
              </p>
              <div className="grid grid-cols-2 gap-2 text-sm">
                {farmerName && <div><span className="text-gray-500 text-xs">👤</span> <strong>{farmerName}</strong></div>}
                {farmerPhone && <div><span className="text-gray-500 text-xs">📱</span> {farmerPhone}</div>}
                {acres && <div><span className="text-gray-500 text-xs">🌾</span> <strong>{acres} {lang === 'hi-IN' ? 'एकड़' : lang === 'bn-IN' ? 'একর' : lang === 'pa-IN' ? 'ਏਕੜ' : 'acres'}</strong></div>}
                {location && <div><span className="text-gray-500 text-xs">📍</span> {location}</div>}
                {selectedCrop && <div><span className="text-gray-500 text-xs">{selectedCrop.icon}</span> <strong>{selectedCrop.names.en}</strong></div>}
                {scheduledDate && <div><span className="text-gray-500 text-xs">📅</span> {formatDate(scheduledDate)} {scheduledTime && `· ${scheduledTime}`}</div>}
                {selectedMachine && availableMachines.length > 0 && (() => {
                  const m = availableMachines.find(m => m.id === selectedMachine);
                  return m ? <div className="col-span-2"><span className="text-gray-500 text-xs">🚜</span> <strong>{m.name}</strong></div> : null;
                })()}
              </div>
            </div>
          )}

          {/* ── Submit button ─────────────────────────────────────────────── */}
          {submitError && (
            <div className="bg-red-50 border border-red-200 rounded-2xl px-4 py-3 text-sm text-red-700 flex items-start gap-2">
              <span className="text-base flex-shrink-0">⚠️</span>
              <span>{submitError}</span>
            </div>
          )}
          <button
            type="submit"
            disabled={loading || !acres || !cropType || !scheduledDate}
            className="w-full py-4 bg-gradient-to-r from-emerald-600 to-teal-600 text-white rounded-2xl font-black text-lg flex items-center justify-center gap-3 hover:from-emerald-700 hover:to-teal-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-xl shadow-emerald-200"
          >
            {loading ? <Loader2 size={22} className="animate-spin" /> : <Tractor size={22} />}
            {loading
              ? (lang === 'hi-IN' ? 'बुकिंग हो रही है…' : lang === 'bn-IN' ? 'বুকিং হচ্ছে…' : lang === 'pa-IN' ? 'ਬੁਕਿੰਗ ਹੋ ਰਹੀ ਹੈ…' : 'Booking…')
              : t('bookNow')}
          </button>
        </form>
      </div>

      {/* Floating Multilingual Krishi Mitra AI Copilot */}
      <KrishiMitraCopilot />
    </div>
  );
}

export default function BookPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-emerald-500" /></div>}>
      <BookPageInner />
    </Suspense>
  );
}
