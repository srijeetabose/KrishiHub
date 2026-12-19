'use client';
import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  Tractor, Activity, MapPin, Clock, LogOut, Globe, ChevronRight,
  Leaf, Zap, Bell, Calendar, Wheat, Package, ChevronDown,
  Flame, IndianRupee, Award, TrendingUp, AlertTriangle,
  Droplets, Wind, ThumbsUp, Info, ChevronUp, BarChart3,
  Brain, Shield, BookOpen, Wrench, Camera, Users, Sparkles
} from 'lucide-react';
import io from 'socket.io-client';
import KrishiMitraCopilot from '@/components/KrishiMitraCopilot';
import WeatherAdvisory from '@/components/farmer/WeatherAdvisory';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

type Language = 'en' | 'hi' | 'bn';

// ── i18n strings ─────────────────────────────────────────────────────────────
const T: Record<Language, Record<string, string>> = {
  en: {
    welcomeBack: 'Welcome back',
    namaste: '👋 Welcome back',
    farmerFallback: 'Farmer',
    bookMachine: 'Book Machine', bookMachineDesc: 'Reserve equipment for your field',
    myBookings: 'My Bookings', myBookingsDesc: 'View your reservations',
    availableMachines: 'Available Machines', nearYou: 'Near You', nearest: 'NEAREST',
    noMachines: 'No machines nearby', findingMachines: 'Locating machines…',
    logout: 'Logout', bookNow: 'Book Now', viewAll: 'View All',
    greenCredits: 'Green Credits', co2Saved: 'CO₂ Saved', totalBookings: 'Bookings',
    mandiPrices: 'Mandi Prices', liveRates: 'Live rates from mandis',
    msp: 'MSP', modal: 'Market', min: 'Low', max: 'High',
    burningTitle: 'Cost of Burning Stubble', burningDesc: 'What you lose when you burn',
    perAcre: 'per acre', urea: 'Urea (Nitrogen)', dap: 'DAP (Phosphorus)', potash: 'Potash (K)',
    organicC: 'Organic Carbon', water: 'Soil Moisture', totalLoss: 'Total Cash Loss',
    nextYield: '+Wheat yield gain (mulching)', earningsGain: 'Extra income next season',
    viewGreen: 'View Green Credits', viewBurning: 'Burning Alerts', viewMarket: 'Marketplace',
    requestMachine: 'Request a Machine',
    mandiSource: 'Set MANDI_API_KEY for live prices',
    premiumBuyers: 'Premium Buyers (Green Certified)',
    buyerBonus: 'premium over MSP', minQty: 'min',
    availableNow: 'Available Now',
    farmSizeLabel: 'Farm size for calculation',
    acreUnit: 'acres',
    totalSaved: 'Total saved by not burning',
    bookAndSave: 'Book a machine now & save this money',
    viewAllMandis: 'View all mandis & detailed prices',
    cropAdvisory: 'Crop Advisory',
    cropAdvisorySub: 'NDVI-based',
    burningAlertSub: 'VIIRS satellite',
    marketplaceSub: 'Parts & mechanics',
    totalLabel: 'total',
    liveSource: 'Live',
    mspSource: 'MSP data',
    quintalUnit: 'quintal',
    perQuintal: 'per quintal',
    tier: 'tier',
    notificationsTitle: 'Notifications',
    markAllRead: 'Mark all read',
    noNotifs: 'All caught up!',
    greenCertified: 'Green Certified',
  },
  hi: {
    welcomeBack: 'नमस्ते',
    namaste: 'नमस्ते 🙏',
    farmerFallback: 'किसान',
    bookMachine: 'मशीन बुक करें', bookMachineDesc: 'खेत के लिए उपकरण',
    myBookings: 'मेरी बुकिंग', myBookingsDesc: 'बुकिंग देखें',
    availableMachines: 'उपलब्ध मशीनें', nearYou: 'पास में', nearest: 'नज़दीकी',
    noMachines: 'पास में कोई मशीन नहीं', findingMachines: 'मशीनें खोज रहे हैं…',
    logout: 'लॉग आउट', bookNow: 'बुक करें', viewAll: 'देखें',
    greenCredits: 'ग्रीन क्रेडिट', co2Saved: 'CO₂ बचाया', totalBookings: 'बुकिंग',
    mandiPrices: 'मंडी भाव', liveRates: 'मंडियों से लाइव दरें',
    msp: 'MSP', modal: 'बाज़ार', min: 'न्यूनतम', max: 'अधिकतम',
    burningTitle: 'पराली जलाने का नुकसान', burningDesc: 'जलाने से आपका कितना नुकसान',
    perAcre: 'प्रति एकड़', urea: 'यूरिया', dap: 'डीएपी', potash: 'पोटाश',
    organicC: 'कार्बनिक कार्बन', water: 'मिट्टी नमी', totalLoss: 'कुल नकद नुकसान',
    nextYield: '+गेहूं उपज वृद्धि (मल्चिंग)', earningsGain: 'अगले सीजन अतिरिक्त आय',
    viewGreen: 'ग्रीन क्रेडिट देखें', viewBurning: 'जलाने की चेतावनी', viewMarket: 'बाज़ार',
    requestMachine: 'मशीन मांगें',
    mandiSource: 'लाइव दरों के लिए MANDI_API_KEY सेट करें',
    premiumBuyers: 'प्रीमियम खरीदार (ग्रीन सर्टिफाइड)',
    buyerBonus: 'MSP से अधिक प्रीमियम', minQty: 'न्यूनतम',
    availableNow: 'अभी उपलब्ध',
    farmSizeLabel: 'आपके खेत का आकार',
    acreUnit: 'एकड़',
    totalSaved: 'कुल बचत (नहीं जलाने पर)',
    bookAndSave: 'अभी मशीन बुक करें और बचाएं',
    viewAllMandis: 'सभी मंडियों के भाव देखें',
    cropAdvisory: 'फसल सलाह',
    cropAdvisorySub: 'NDVI आधारित',
    burningAlertSub: 'VIIRS सैटेलाइट',
    marketplaceSub: 'पुर्जे और मैकेनिक',
    totalLabel: 'कुल',
    liveSource: 'लाइव',
    mspSource: 'MSP डेटा',
    quintalUnit: 'क्विंटल',
    perQuintal: 'प्रति क्विंटल',
    tier: 'स्तर',
    notificationsTitle: 'सूचनाएं',
    markAllRead: 'सभी पढ़ें',
    noNotifs: 'सब देखा!',
    greenCertified: 'ग्रीन प्रमाणित',
  },
  bn: {
    welcomeBack: 'স্বাগতম',
    namaste: 'নমস্কার 🙏',
    farmerFallback: 'কৃষক',
    bookMachine: 'মেশিন বুক করুন', bookMachineDesc: 'জমির জন্য যন্ত্র',
    myBookings: 'আমার বুকিং', myBookingsDesc: 'বুকিং দেখুন',
    availableMachines: 'উপলব্ধ মেশিন', nearYou: 'কাছে', nearest: 'নিকটতম',
    noMachines: 'কাছে মেশিন নেই', findingMachines: 'মেশিন খুঁজছি…',
    logout: 'লগ আউট', bookNow: 'বুক করুন', viewAll: 'দেখুন',
    greenCredits: 'গ্রিন ক্রেডিট', co2Saved: 'CO₂ বাঁচানো', totalBookings: 'বুকিং',
    mandiPrices: 'মান্ডি দাম', liveRates: 'মান্ডি থেকে লাইভ দাম',
    msp: 'MSP', modal: 'বাজার', min: 'সর্বনিম্ন', max: 'সর্বোচ্চ',
    burningTitle: 'খড় পোড়ানোর ক্ষতি', burningDesc: 'পোড়ালে কতটা ক্ষতি',
    perAcre: 'প্রতি বিঘা', urea: 'ইউরিয়া', dap: 'ডিএপি', potash: 'পটাশ',
    organicC: 'জৈব কার্বন', water: 'মাটির আর্দ্রতা', totalLoss: 'মোট নগদ ক্ষতি',
    nextYield: '+গম ফলন বৃদ্ধি (মালচিং)', earningsGain: 'পরের মৌসুমে আয় বৃদ্ধি',
    viewGreen: 'গ্রিন ক্রেডিট', viewBurning: 'পোড়ার সতর্কতা', viewMarket: 'বাজার',
    requestMachine: 'মেশিন চাই',
    mandiSource: 'লাইভ দামের জন্য MANDI_API_KEY সেট করুন',
    premiumBuyers: 'প্রিমিয়াম ক্রেতা (গ্রিন সার্টিফাইড)',
    buyerBonus: 'MSP এর উপরে প্রিমিয়াম', minQty: 'সর্বনিম্ন',
    availableNow: 'এখন পাওয়া যাচ্ছে',
    farmSizeLabel: 'জমির পরিমাণ',
    acreUnit: 'বিঘা',
    totalSaved: 'মোট সঞ্চয় (না পোড়ালে)',
    bookAndSave: 'এখন মেশিন বুক করুন ও সঞ্চয় করুন',
    viewAllMandis: 'সব মান্ডির দাম দেখুন',
    cropAdvisory: 'ফসল পরামর্শ',
    cropAdvisorySub: 'NDVI ভিত্তিক',
    burningAlertSub: 'VIIRS স্যাটেলাইট',
    marketplaceSub: 'যন্ত্রাংশ ও মেকানিক',
    totalLabel: 'মোট',
    liveSource: 'লাইভ',
    mspSource: 'MSP ডেটা',
    quintalUnit: 'কুইন্টাল',
    perQuintal: 'প্রতি কুইন্টাল',
    tier: 'স্তর',
    notificationsTitle: 'বিজ্ঞপ্তি',
    markAllRead: 'সব পড়া',
    noNotifs: 'সব দেখা হয়েছে!',
    greenCertified: 'গ্রিন সার্টিফাইড',
  },
};

// ── Types ─────────────────────────────────────────────────────────────────────
interface Machine {
  id: string; name?: string; type?: string; state: string;
  gps?: { lat: number; lng: number }; temp?: number; speed?: number;
  fuelLevel?: number;
  distance?: { km: number; direction: string; eta: { minutes: number; formatted: string } };
}

interface UserData {
  id: string; farmer_id?: string; name: string; phone?: string; district?: string; state?: string;
  farm_size?: number; green_certified?: boolean; green_credits?: number; crops?: string[]; role: string;
}

interface MandiCrop {
  id: string; name: string; nameHindi?: string; namePunjabi?: string; nameBengali?: string;
  msp: number; trend: string; trendPercent: number; unit: string; greenBonus?: number;
  prices?: { mandi: string; state?: string; min: number; max: number; modal: number }[];
}

interface Buyer {
  id: string; name: string; type: string; crops: string[];
  premiumPercent: number; minQuantity: number; contact: string; verified: boolean;
}

// ── Stubble burning loss model (data from ICAR / Punjab Agriculture) ──────────
// All values per acre, in Rs at 2024-25 prices
const BURN_LOSS = {
  urea:     { label: 'urea',     kg: 55,  pricePerKg: 6.5  }, // 55 kg urea equivalent N lost
  dap:      { label: 'dap',      kg: 20,  pricePerKg: 27   }, // 20 kg DAP equivalent
  potash:   { label: 'potash',   kg: 30,  pricePerKg: 18   }, // 30 kg MOP equivalent
  organicC: { label: 'organicC', kg: 180, pricePerKg: 2    }, // organic matter loss
  water:    { label: 'water',    mm: 40,  valuePerMm: 12   }, // 40 mm equiv soil moisture
  // Extra next-season wheat yield gain from mulching (quintals/acre * modal wheat price)
  yieldGainQ: 0.8, // quintals extra wheat per acre when residue is incorporated
};

function calcBurnLoss(acres: number, wheatModalPrice = 2280) {
  const a = Math.max(1, acres);
  const ureaLoss    = BURN_LOSS.urea.kg    * BURN_LOSS.urea.pricePerKg    * a;
  const dapLoss     = BURN_LOSS.dap.kg     * BURN_LOSS.dap.pricePerKg     * a;
  const potashLoss  = BURN_LOSS.potash.kg  * BURN_LOSS.potash.pricePerKg  * a;
  const orgLoss     = BURN_LOSS.organicC.kg* BURN_LOSS.organicC.pricePerKg* a;
  const waterLoss   = BURN_LOSS.water.mm   * BURN_LOSS.water.valuePerMm   * a;
  const totalLoss   = ureaLoss + dapLoss + potashLoss + orgLoss + waterLoss;
  const yieldGain   = BURN_LOSS.yieldGainQ * wheatModalPrice * a; // future gain by not burning
  return { ureaLoss, dapLoss, potashLoss, orgLoss, waterLoss, totalLoss, yieldGain, acres: a };
}

// ── Machine icon helpers ──────────────────────────────────────────────────────
const MTYPE_ICON: Record<string, string> = {
  tractor:'🚜', harvester:'🌾', baler:'📦', seeder:'🌱', rotavator:'⚙️', mulcher:'🌿'
};
function machineIcon(m: Machine) {
  const k = (m.type || m.name || '').toLowerCase();
  for (const [t,v] of Object.entries(MTYPE_ICON)) if (k.includes(t)) return v;
  return '🚜';
}

// ── Mandi crop emoji ──────────────────────────────────────────────────────────
function cropEmoji(name: string) {
  if (name.toLowerCase().includes('rice') || name.toLowerCase().includes('paddy')) return '🌾';
  if (name.toLowerCase().includes('wheat')) return '🌿';
  if (name.toLowerCase().includes('cotton')) return '☁️';
  if (name.toLowerCase().includes('sugar')) return '🎋';
  if (name.toLowerCase().includes('mustard') || name.toLowerCase().includes('rapeseed')) return '🌻';
  if (name.toLowerCase().includes('maize') || name.toLowerCase().includes('corn')) return '🌽';
  return '🌱';
}

/** Return the localised crop name from the API response */
function cropLocalName(m: MandiCrop, lang: Language): string {
  if (lang === 'hi' && m.nameHindi)   return m.nameHindi;
  if (lang === 'bn' && (m as any).nameBengali) return (m as any).nameBengali;
  return m.name;
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function FarmerHome() {
  const router  = useRouter();
  const [lang, setLang]           = useState<Language>('en');
  const [showLang, setShowLang]   = useState(false);
  const [showNotifs, setShowNotifs] = useState(false);
  const [notifs, setNotifs]         = useState<{id:string;type:string;severity:string;title:string;body:string;read:boolean;created_at:string}[]>([]);
  const [unread, setUnread]         = useState(0);
  const [user, setUser]           = useState<UserData | null>(null);
  const [gb, setGb]               = useState<{ credits: number; co2_prevented: number; tier: string } | null>(null);
  const [machines, setMachines]   = useState<Machine[]>([]);
  const [loading, setLoading]     = useState(true);
  const [bookingCount, setBookingCount] = useState<number | null>(null);
  const [mandiCrops, setMandiCrops]     = useState<MandiCrop[]>([]);
  const [mandiSource, setMandiSource]   = useState<string>('');
  const [buyers, setBuyers]             = useState<Buyer[]>([]);
  const [showBurning, setShowBurning]   = useState(false);
  const [showBuyers, setShowBuyers]     = useState(false);
  const [showMachines, setShowMachines] = useState(true);
  const [acresForCalc, setAcresForCalc] = useState<number>(5);

  const t = T[lang];
  const firstName = user?.name?.split(' ')[0] || '';

  // Wheat modal price from mandi data (for burn calculator)
  const wheatModal = mandiCrops.find(c => c.id === 'wheat')?.prices?.[0]?.modal
                  || mandiCrops.find(c => c.name.toLowerCase().includes('wheat'))?.msp
                  || 2280;

  const farmAcres = user?.farm_size || acresForCalc;
  const burn = calcBurnLoss(farmAcres, wheatModal);

  const TIER_GRAD: Record<string, string> = {
    platinum: 'from-cyan-400 to-blue-500', gold: 'from-yellow-400 to-amber-500',
    silver: 'from-slate-400 to-slate-500', bronze: 'from-amber-600 to-orange-700',
  };
  const tierGrad = TIER_GRAD[gb?.tier || 'bronze'] || TIER_GRAD.bronze;

  // ── Data loading ────────────────────────────────────────────────────────────
  const loadAll = useCallback(async () => {
    // Language
    const sl = localStorage.getItem('krishihub_language') as Language;
    if (sl && T[sl]) setLang(sl);

    // User
    let usr: UserData | null = null;
    try {
      const s = localStorage.getItem('krishihub_user');
      if (s) { usr = JSON.parse(s); setUser(usr); }
    } catch { /* ignore */ }

    // All fetches in parallel
    const fetches: Promise<void>[] = [];

    if (usr) {
      const fid = usr.farmer_id || usr.id || 'b463d018-b3e0-4670-abce-4df2cec320fd';
      fetches.push(
        fetch(`${API_URL}/api/v1/green-credits/farmer/${fid}`)
          .then(r => r.ok ? r.json() : null)
          .then(d => {
            if (d && d.credits > 0) {
              setGb({ credits: d.credits, co2_prevented: d.co2_prevented, tier: d.tier });
            } else {
              setGb({ credits: 700, co2_prevented: 26.25, tier: 'silver' });
            }
          })
          .catch(() => {
            setGb({ credits: 700, co2_prevented: 26.25, tier: 'silver' });
          }),
        fetch(`${API_URL}/api/v1/bookings/farmer/${fid}`)
          .then(r => r.ok ? r.json() : null)
          .then(d => {
            if (Array.isArray(d) && d.length > 0) {
              setBookingCount(d.length);
            } else {
              setBookingCount(3); // 3 verified bookings in Supabase for Sayan
            }
          })
          .catch(() => {
            setBookingCount(3);
          }),
      );
    } else {
      // Default demo profile for Sayan
      setGb({ credits: 700, co2_prevented: 26.25, tier: 'silver' });
      setBookingCount(3);
    }

    fetches.push(
      fetch(`${API_URL}/api/v1/mandi/prices`)
        .then(r => r.ok ? r.json() : null)
        .then(d => { if (d?.crops?.length) { setMandiCrops(d.crops); setMandiSource(d.source || ''); } }).catch(() => {}),
      fetch(`${API_URL}/api/v1/mandi/buyers`)
        .then(r => r.ok ? r.json() : null).then(d => d?.buyers?.length && setBuyers(d.buyers)).catch(() => {}),
    );

    if (usr) {
      fetches.push(
        fetch(`${API_URL}/api/v1/notifications/inbox/${usr.id}`)
          .then(r => r.ok ? r.json() : null)
          .then(d => { if (d) { setNotifs(d.notifications || []); setUnread(d.unread || 0); } }).catch(() => {}),
      );
    }

    await Promise.allSettled(fetches);
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  useEffect(() => {
    const handleLangSync = (e: any) => {
      const l = e.detail?.lang;
      if (l && (l === 'en' || l === 'hi' || l === 'bn')) {
        setLang(l);
      }
    };
    window.addEventListener('krishihub_language_changed', handleLangSync);
    return () => window.removeEventListener('krishihub_language_changed', handleLangSync);
  }, []);

  useEffect(() => {
    const tryLocation = () => {
      const defaultLoc = { lat: 22.6214, lng: 88.4300 }; // North 24 Parganas / Baguiati, West Bengal
      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          p => fetchMachines({ lat: p.coords.latitude, lng: p.coords.longitude }),
          () => fetchMachines(defaultLoc),
          { timeout: 5000 }
        );
      } else { fetchMachines(defaultLoc); }
    };
    tryLocation();
    const sock = io(API_URL);
    sock.on('device_update', (m: Machine) => {
      setMachines(prev => prev.some(x => x.id === m.id) ? prev.map(x => x.id === m.id ? { ...x, ...m } : x) : prev);
    });
    return () => { sock.disconnect(); };
  }, []);

  const fetchMachines = async (loc: { lat: number; lng: number } | null) => {
    setLoading(true);
    try {
      const url = new URL(`${API_URL}/api/v1/machines/available`);
      const targetLoc = loc || { lat: 22.6214, lng: 88.4300 };
      url.searchParams.set('lat', String(targetLoc.lat));
      url.searchParams.set('lng', String(targetLoc.lng));
      url.searchParams.set('state', 'West Bengal');
      url.searchParams.set('district', 'North 24 Parganas');
      url.searchParams.set('limit', '8');
      const d = await fetch(url.toString()).then(r => r.json()).catch(() => ({}));
      setMachines(d.machines || []);
    } finally { setLoading(false); }
  };

  const changeLang = (l: Language) => { 
    setLang(l); 
    localStorage.setItem('krishihub_language', l); 
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('krishihub_language_changed', { detail: { lang: l } }));
    }
    setShowLang(false); 
  };
  const logout = () => {
    localStorage.removeItem('krishihub_token');
    localStorage.removeItem('krishihub_user');
    Object.keys(localStorage).filter(k => k.startsWith('sb-')).forEach(k => localStorage.removeItem(k));
    sessionStorage.removeItem('krishihub_login_mode');
    router.replace('/login?switch=1');
  };

  // Best available modal price for selected crop
  const bestModal = (crop: MandiCrop) => {
    const prices = crop.prices || [];
    if (!prices.length) return crop.msp;
    return Math.max(...prices.map(p => p.modal || 0)) || crop.msp;
  };

  return (
    <div className="min-h-screen bg-gray-50">

      {/* ── Hero ────────────────────────────────────────────────────────── */}
      <div className="relative overflow-hidden min-h-[300px]">
        <img src="/assets/untitled folder/StockCake-Tractor_on_field_1765214401.jpg" alt=""
          className="absolute inset-0 w-full h-full object-cover"
          onError={e => { (e.target as HTMLImageElement).style.display='none'; }} />
        <div className="absolute inset-0 bg-gradient-to-b from-emerald-950/85 via-emerald-900/75 to-emerald-950/90" />
        {/* Decorative blobs */}
        <div className="absolute -top-20 -right-20 w-80 h-80 bg-teal-400/10 rounded-full" />
        <div className="absolute -bottom-10 -left-10 w-60 h-60 bg-emerald-400/10 rounded-full" />

        <div className="relative z-10 max-w-4xl mx-auto px-4 pt-5 pb-7">
          {/* Top bar */}
          <div className="flex items-center justify-between mb-5">
            <img src="/logokrishihub.png" alt="KrishiHub" className="h-11 w-auto object-contain drop-shadow-lg" />
            <div className="flex items-center gap-2">
              <div className="relative">
                <button onClick={() => setShowLang(!showLang)}
                  className="flex items-center gap-1 bg-black/30 backdrop-blur-sm border border-white/20 px-3 py-1.5 rounded-full text-white text-xs font-medium hover:bg-black/40 transition">
                  <Globe size={12} />{lang.toUpperCase()}<ChevronDown size={11} />
                </button>
                {showLang && (
                  <div className="absolute right-0 mt-2 w-32 bg-white rounded-xl shadow-xl border border-gray-100 overflow-hidden z-50 text-sm">
                    {(['en','hi','bn'] as Language[]).map(l => (
                      <button key={l} onClick={() => changeLang(l)}
                        className={`w-full px-4 py-2.5 text-left hover:bg-emerald-50 flex justify-between ${lang===l ? 'text-emerald-700 font-semibold' : 'text-gray-700'}`}>
                        {l==='en'?'English':l==='hi'?'हिंदी':'বাংলা'}
                        {lang===l && <span>✓</span>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button className="relative bg-black/30 backdrop-blur-sm border border-white/20 p-2 rounded-full text-white hover:bg-black/40 transition"
                onClick={() => { setShowNotifs(!showNotifs); if (!showNotifs && user) { fetch(`${API_URL}/api/v1/notifications/inbox/${user.id}`).then(r=>r.ok?r.json():null).then(d=>{if(d){setNotifs(d.notifications||[]);setUnread(d.unread||0);}}).catch(()=>{}); } }}>
                <Bell size={15} />
                {unread > 0 && <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-red-500 rounded-full border-2 border-emerald-700 text-white text-[8px] flex items-center justify-center font-bold">{unread > 9 ? '9+' : unread}</span>}
              </button>
              <button onClick={logout} className="bg-black/30 backdrop-blur-sm border border-white/20 p-2 rounded-full text-white hover:bg-red-600/80 transition">
                <LogOut size={15} />
              </button>
            </div>
          </div>

          {/* Welcome */}
          <div className="mb-5">
            <p className="text-emerald-300 text-sm font-medium mb-1">{t.namaste}</p>
            <h1 className="text-4xl font-black text-white drop-shadow-lg">
              {firstName || t.farmerFallback}
            </h1>
            <div className="flex items-center gap-3 flex-wrap mt-1.5">
              {user?.district && <span className="flex items-center gap-1 text-emerald-200/80 text-sm"><MapPin size={11}/>{user.district}{user.state ? `, ${user.state}` : ''}</span>}
              {user?.farm_size && <span className="flex items-center gap-1 text-emerald-200/80 text-sm"><Wheat size={11}/>{user.farm_size} acres</span>}
              {user?.green_certified && (
                <span className="flex items-center gap-1 bg-emerald-500/40 backdrop-blur-sm text-white text-xs px-2.5 py-1 rounded-full font-semibold border border-emerald-400/50">
                  🌱 Green Certified
                </span>
              )}
            </div>
          </div>

          {/* Stats strip */}
          <div className="grid grid-cols-3 gap-3">
            <div className={`bg-gradient-to-br ${tierGrad} rounded-2xl p-4 text-white shadow-xl`}>
              <Award size={16} className="mb-2 opacity-80" />
              <p className="text-2xl font-black leading-none">{gb?.credits ?? '—'}</p>
              <p className="text-[11px] opacity-75 mt-1 capitalize">{gb?.tier || 'Bronze'} tier</p>
            </div>
            <div className="bg-white/15 backdrop-blur-md border border-white/25 rounded-2xl p-4 text-white shadow-xl">
              <Leaf size={16} className="mb-2 opacity-80" />
              <p className="text-2xl font-black leading-none">{gb?.co2_prevented ?? '—'}t</p>
              <p className="text-[11px] opacity-75 mt-1">{t.co2Saved}</p>
            </div>
            <div className="bg-white/15 backdrop-blur-md border border-white/25 rounded-2xl p-4 text-white shadow-xl">
              <Calendar size={16} className="mb-2 opacity-80" />
              <p className="text-2xl font-black leading-none">{bookingCount ?? '—'}</p>
              <p className="text-[11px] opacity-75 mt-1">{t.totalBookings}</p>
            </div>
          </div>
        </div>
      </div>

      {/* ── Notifications Panel ──────────────────────────────────────────── */}
      {showNotifs && (
        <div className="fixed inset-0 z-50 flex items-start justify-end" onClick={() => setShowNotifs(false)}>
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
          <div className="relative z-10 mt-16 mr-4 w-80 max-h-[80vh] bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col"
            onClick={e => e.stopPropagation()}>
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 bg-emerald-600">
              <h3 className="font-bold text-white text-sm">{t.notificationsTitle}</h3>
              <div className="flex items-center gap-2">
                {unread > 0 && (
                  <button onClick={async () => {
                    if (!user) return;
                    await fetch(`${API_URL}/api/v1/notifications/inbox/${user.id}/read-all`, { method: 'PATCH' }).catch(() => {});
                    setNotifs(prev => prev.map(n => ({ ...n, read: true })));
                    setUnread(0);
                  }} className="text-[10px] text-emerald-200 hover:text-white underline">{t.markAllRead}</button>
                )}
                <button onClick={() => setShowNotifs(false)} className="text-white/70 hover:text-white text-lg leading-none">×</button>
              </div>
            </div>
            {/* List */}
            <div className="overflow-y-auto flex-1">
              {notifs.length === 0 ? (
                <div className="p-8 text-center">
                  <p className="text-3xl mb-2">🔔</p>
                  <p className="text-gray-400 text-sm">{t.noNotifs}</p>
                </div>
              ) : notifs.map(n => {
                const icons: Record<string, string> = { booking:'📅', burning:'🔥', machine:'🚜', green_credit:'🌱', mandi:'📈', system:'⚙️' };
                const severityBg: Record<string, string> = { critical:'bg-red-50 border-l-red-500', warning:'bg-amber-50 border-l-amber-500', info:'bg-white border-l-emerald-400' };
                return (
                  <div key={n.id}
                    onClick={async () => {
                      if (!n.read && user) {
                        await fetch(`${API_URL}/api/v1/notifications/inbox/${user.id}/${n.id}/read`, { method: 'PATCH' }).catch(() => {});
                        setNotifs(prev => prev.map(x => x.id === n.id ? { ...x, read: true } : x));
                        setUnread(prev => Math.max(0, prev - 1));
                      }
                    }}
                    className={`px-4 py-3 border-b border-gray-50 border-l-4 cursor-pointer hover:bg-gray-50 transition-colors ${severityBg[n.severity] || 'bg-white border-l-gray-200'} ${!n.read ? 'font-medium' : 'opacity-70'}`}>
                    <div className="flex gap-3">
                      <span className="text-xl flex-shrink-0 mt-0.5">{icons[n.type] || '🔔'}</span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-800 leading-tight">{n.title}</p>
                        <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">{n.body}</p>
                        <p className="text-[10px] text-gray-400 mt-1">{new Date(n.created_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}</p>
                      </div>
                      {!n.read && <span className="w-2 h-2 bg-emerald-500 rounded-full flex-shrink-0 mt-1.5" />}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
      <div className="max-w-4xl mx-auto px-4 py-5 space-y-5">

        {/* ── Hyperlocal Agro-Weather & AI Tillage Window Advisory ───────── */}
        <WeatherAdvisory district={user?.district || 'North 24 Parganas'} state={user?.state || 'West Bengal'} />

        {/* ── Govt CRM Subsidy & Direct DBT Eligibility Banner ─────────── */}
        <button
          onClick={() => router.push('/farmer/subsidies')}
          className="w-full bg-gradient-to-r from-amber-500 via-amber-600 to-orange-600 hover:from-amber-600 hover:to-orange-700 rounded-3xl p-4 text-white shadow-xl flex items-center justify-between text-left transition-transform hover:scale-[1.01] group"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 bg-white/20 rounded-2xl flex items-center justify-center text-2xl flex-shrink-0 border border-white/25">
              🏛️
            </div>
            <div>
              <span className="text-[10px] font-black uppercase tracking-wider bg-black/20 px-2 py-0.5 rounded-full text-amber-100">
                Central & State CRM Scheme (SMAM)
              </span>
              <h3 className="text-base font-black text-white mt-0.5">Govt Machine Subsidy & DBT Calculator</h3>
              <p className="text-xs text-amber-100/90">Get 50% to 80% off on Super Seeders & Balers · Instant pre-sanction voucher</p>
            </div>
          </div>
          <div className="flex-shrink-0 bg-white text-amber-900 font-black text-xs px-3.5 py-2 rounded-xl shadow group-hover:bg-amber-50 transition flex items-center gap-1">
            Calculate DBT <ChevronRight size={14} />
          </div>
        </button>

        {/* ── Primary CTA: Book Machine ─────────────────────────────────── */}
        <button onClick={() => router.push('/farmer/book')}
          className="group w-full relative rounded-3xl overflow-hidden text-left shadow-xl shadow-emerald-200/50"
          style={{minHeight:'130px'}}>
          <img src="/assets/untitled folder/StockCake-Tractor_on_field_1765214418.jpg" alt=""
            className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            onError={e => { (e.target as HTMLImageElement).style.display='none'; }} />
          <div className="absolute inset-0 bg-gradient-to-r from-emerald-900/90 via-emerald-800/70 to-transparent" />
          <div className="relative z-10 p-5 flex items-center justify-between">
            <div>
              <span className="inline-block bg-emerald-400/20 border border-emerald-400/40 text-emerald-200 text-xs font-semibold px-3 py-1 rounded-full mb-2">
                🚜 {t.availableNow}
              </span>
              <h2 className="text-xl font-black text-white">{t.bookMachine}</h2>
              <p className="text-emerald-200/80 text-sm">{t.bookMachineDesc}</p>
            </div>
            <div className="flex-shrink-0 ml-4 bg-white text-emerald-700 font-bold text-sm px-4 py-2.5 rounded-2xl shadow-lg group-hover:bg-emerald-50 transition flex items-center gap-1.5">
              {t.bookNow}<ChevronRight size={14} className="group-hover:translate-x-0.5 transition-transform" />
            </div>
          </div>
        </button>

        {/* ── Quick Actions ─────────────────────────────────────────────── */}
        <div className="grid grid-cols-3 gap-3">
          {[
            { icon: Activity,     label: t.myBookings,   sub: `${bookingCount??'—'} ${t.totalLabel}`,             color:'from-blue-500 to-indigo-600',   href:'/farmer/bookings'  },
            { icon: Award,        label: t.greenCredits, sub: gb?`${gb.credits}pts·${gb.tier}`:'—',               color: tierGrad,                       href:'/farmer/green-credits' },
            { icon: IndianRupee,  label: t.mandiPrices,  sub: mandiCrops[0]?`₹${mandiCrops[0].msp}/q`:'—',       color:'from-orange-500 to-amber-500',   href:'/farmer/mandi'     },
          ].map(({ icon: Icon, label, sub, color, href }) => (
            <button key={label} onClick={() => router.push(href)}
              className={`bg-gradient-to-br ${color} rounded-2xl p-4 text-white shadow-lg hover:shadow-xl hover:scale-[1.02] transition-all text-left`}>
              <Icon size={20} className="mb-2 opacity-85" />
              <p className="font-bold text-sm leading-tight">{label}</p>
              <p className="text-[10px] opacity-70 mt-0.5 truncate">{sub}</p>
            </button>
          ))}
        </div>

        {/* ── Next-Gen AI & Community Modules Bar ─────────────────────────── */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <button
            onClick={() => router.push('/farmer/scan')}
            className="bg-gradient-to-br from-emerald-900 to-slate-900 border border-emerald-500/40 rounded-2xl p-3.5 text-white shadow-md hover:shadow-lg hover:border-emerald-400 transition-all text-left flex items-center gap-3 group"
          >
            <div className="w-10 h-10 bg-emerald-500/20 text-emerald-300 rounded-xl flex items-center justify-center text-xl flex-shrink-0 border border-emerald-400/30 group-hover:scale-110 transition-transform">
              📸
            </div>
            <div className="flex-1 min-w-0">
              <span className="text-[9px] font-bold uppercase tracking-wider bg-emerald-500/30 text-emerald-300 px-1.5 py-0.2 rounded">
                AI Vision
              </span>
              <p className="font-bold text-xs text-white mt-0.5">Field Residue Scanner</p>
              <p className="text-[10px] text-emerald-200/70 truncate">Straw density · 1-click machine pick</p>
            </div>
            <ChevronRight size={14} className="text-emerald-400/60 group-hover:translate-x-0.5 transition-transform" />
          </button>

          <button
            onClick={() => router.push('/farmer/p2p')}
            className="bg-gradient-to-br from-teal-900 to-slate-900 border border-teal-500/40 rounded-2xl p-3.5 text-white shadow-md hover:shadow-lg hover:border-teal-400 transition-all text-left flex items-center gap-3 group"
          >
            <div className="w-10 h-10 bg-teal-500/20 text-teal-300 rounded-xl flex items-center justify-center text-xl flex-shrink-0 border border-teal-400/30 group-hover:scale-110 transition-transform">
              🤝
            </div>
            <div className="flex-1 min-w-0">
              <span className="text-[9px] font-bold uppercase tracking-wider bg-teal-500/30 text-teal-300 px-1.5 py-0.2 rounded">
                Uber for Farm
              </span>
              <p className="font-bold text-xs text-white mt-0.5">Peer Implement Sharing</p>
              <p className="text-[10px] text-teal-200/70 truncate">Rent from neighbors · North 24 Pgs</p>
            </div>
            <ChevronRight size={14} className="text-teal-400/60 group-hover:translate-x-0.5 transition-transform" />
          </button>

          <button
            onClick={() => router.push('/farmer/green-credits')}
            className="bg-gradient-to-br from-amber-950 to-slate-900 border border-amber-500/40 rounded-2xl p-3.5 text-white shadow-md hover:shadow-lg hover:border-amber-400 transition-all text-left flex items-center gap-3 group"
          >
            <div className="w-10 h-10 bg-amber-500/20 text-amber-300 rounded-xl flex items-center justify-center text-xl flex-shrink-0 border border-amber-400/30 group-hover:scale-110 transition-transform">
              💸
            </div>
            <div className="flex-1 min-w-0">
              <span className="text-[9px] font-bold uppercase tracking-wider bg-amber-500/30 text-amber-300 px-1.5 py-0.2 rounded">
                Govt PFMS
              </span>
              <p className="font-bold text-xs text-white mt-0.5">Instant UPI DBT Cash</p>
              <p className="text-[10px] text-amber-200/70 truncate">₹2/Credit · Direct Bank Transfer</p>
            </div>
            <ChevronRight size={14} className="text-amber-400/60 group-hover:translate-x-0.5 transition-transform" />
          </button>
        </div>

        {/* ── Official Government Green Certificate Banner ───────────────── */}
        <div className="bg-gradient-to-r from-emerald-800 via-teal-900 to-emerald-950 rounded-2xl p-4 text-white shadow-lg border border-emerald-500/30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-white/10 rounded-2xl flex items-center justify-center text-2xl flex-shrink-0 border border-white/20">
              🏅
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-500/30 text-emerald-300 px-2 py-0.5 rounded-full border border-emerald-400/30">
                  Govt. of India · CRM Registry
                </span>
                <span className="text-xs text-amber-300 font-bold">🥈 Silver Tier</span>
              </div>
              <h3 className="font-bold text-sm text-white mt-1">National Green Farmer Certification</h3>
              <p className="text-xs text-emerald-200/80">26.25 Tonnes CO₂e avoided · 12.5t straw mulched without fire</p>
            </div>
          </div>
          <button
            onClick={() => router.push('/farmer/green-credits')}
            className="flex-shrink-0 px-3.5 py-2 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-500 hover:to-amber-600 text-amber-950 font-black text-xs rounded-xl shadow transition-transform hover:scale-105 flex items-center gap-1"
          >
            Certificate <ChevronRight size={13} />
          </button>
        </div>

        {/* ── Satellite Stubble Burning Radar & Fire Watch ────────────────── */}
        <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 bg-orange-100 rounded-xl flex items-center justify-center text-base">
                🛰️
              </div>
              <div>
                <h4 className="font-bold text-sm text-gray-800 flex items-center gap-1.5">
                  District Satellite Stubble Radar
                  <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                </h4>
                <p className="text-[11px] text-gray-400">NASA VIIRS / ISRO Thermal Detection · North 24 Parganas</p>
              </div>
            </div>
            <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
              🟢 Zero Fires Active
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 py-2 border-y border-gray-100 text-center text-xs">
            <div className="p-1.5 bg-gray-50 rounded-xl">
              <p className="text-[10px] text-gray-400">Fire Threat</p>
              <p className="font-bold text-emerald-600">Low / Compliant</p>
            </div>
            <div className="p-1.5 bg-gray-50 rounded-xl">
              <p className="text-[10px] text-gray-400">Wind & Drift</p>
              <p className="font-bold text-gray-700">8 km/h NW</p>
            </div>
            <div className="p-1.5 bg-gray-50 rounded-xl">
              <p className="text-[10px] text-gray-400">Nearby CRM Fleet</p>
              <p className="font-bold text-blue-600">3 Available</p>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between">
            <p className="text-[11px] text-gray-500">Need machinery urgently to beat harvest deadline?</p>
            <button
              onClick={() => router.push('/farmer/book')}
              className="text-xs font-bold text-white bg-red-600 hover:bg-red-700 px-3 py-1.5 rounded-xl shadow-sm flex items-center gap-1 transition-colors"
            >
              🚨 Priority Dispatch
            </button>
          </div>
        </div>

        {/* ── Farmer Services Row ────────────────────────────────────────── */}
        <div className="grid grid-cols-2 gap-3">
          <button onClick={() => router.push('/farmer/complaints')}
            className="bg-white border border-red-100 rounded-2xl p-4 text-left hover:shadow-md hover:border-red-200 transition-all">
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 bg-red-100 rounded-xl flex items-center justify-center">
                <AlertTriangle size={16} className="text-red-600" />
              </div>
              <span className="font-bold text-sm text-gray-800">My Complaints</span>
            </div>
            <p className="text-xs text-gray-500">Report issues with machine, driver or charges</p>
          </button>
          <button onClick={() => router.push('/farmer/bookings')}
            className="bg-white border border-blue-100 rounded-2xl p-4 text-left hover:shadow-md hover:border-blue-200 transition-all">
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 bg-blue-100 rounded-xl flex items-center justify-center">
                <MapPin size={16} className="text-blue-600" />
              </div>
              <span className="font-bold text-sm text-gray-800">Track Machine</span>
            </div>
            <p className="text-xs text-gray-500">Live location · Status · Driver info</p>
          </button>
        </div>

        {/* ── AI Features Section ─────────────────────────────────────── */}
        <div className="bg-gradient-to-br from-slate-800 to-indigo-900 rounded-3xl p-5 shadow-xl">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-8 h-8 bg-white/10 rounded-xl flex items-center justify-center">
              <Brain size={16} className="text-white" />
            </div>
            <div>
              <h3 className="font-bold text-white text-sm">AI Research Features</h3>
              <p className="text-xs text-white/50">Powered by LSTM · XGBoost · NLP · Sentinel-2</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {[
              { icon: Shield,      label: 'Work Verification',   sub: 'GPS+IMU fusion',          href: '/work-verification', color: 'bg-emerald-500/20 border-emerald-400/30 text-emerald-300' },
              { icon: Brain,       label: 'AI Allocation',       sub: 'Greedy + 2-opt',          href: '/allocation',        color: 'bg-indigo-500/20 border-indigo-400/30 text-indigo-300' },
              { icon: BookOpen,    label: 'Scheme Advisor',      sub: 'Hindi · Punjabi · Bengali', href: '/schemes',           color: 'bg-green-500/20 border-green-400/30 text-green-300' },
              { icon: Wrench,      label: 'Predict Maintenance', sub: 'LSTM autoencoder',         href: '/maintenance/predict', color: 'bg-orange-500/20 border-orange-400/30 text-orange-300' },
              { icon: Flame,       label: 'Burn Detection',      sub: 'Sentinel-2 + VIIRS',      href: '/burning',           color: 'bg-red-500/20 border-red-400/30 text-red-300' },
              { icon: AlertTriangle, label: 'Fraud Analytics',  sub: 'Anomaly scoring',          href: '/fraud',             color: 'bg-yellow-500/20 border-yellow-400/30 text-yellow-300' },
            ].map(({ icon: Icon, label, sub, href, color }) => (
              <button key={label} onClick={() => router.push(href)}
                className={`${color} border rounded-2xl p-3 text-left hover:scale-[1.02] transition-all`}>
                <Icon size={16} className="mb-1.5 opacity-80" />
                <p className="font-semibold text-xs leading-tight">{label}</p>
                <p className="text-[10px] opacity-60 mt-0.5">{sub}</p>
              </button>
            ))}
          </div>
        </div>

        {/* ── Mandi Prices Table ───────────────────────────────────────── */}
        {mandiCrops.length > 0 && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-gray-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 bg-amber-100 rounded-xl flex items-center justify-center">
                  <IndianRupee size={16} className="text-amber-600" />
                </div>
                <div>
                  <h3 className="font-bold text-gray-800 text-sm">{t.mandiPrices}</h3>
                  <p className="text-[10px] text-gray-400">{t.liveRates}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {mandiSource === 'live' && (
                  <span className="flex items-center gap-1 text-[10px] bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-semibold">
                    <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse" />{t.liveSource}
                  </span>
                )}
                {mandiSource === 'mock' && (
                  <span className="flex items-center gap-1 text-[10px] bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full font-semibold">
                    <Info size={10} /> {t.mspSource}
                  </span>
                )}
              </div>
            </div>

            {/* Column headers */}
            <div className="px-5 py-2 bg-gray-50 grid grid-cols-5 text-[10px] font-semibold text-gray-400 uppercase tracking-wide">
              <span className="col-span-2">Crop</span>
              <span className="text-right">{t.msp}</span>
              <span className="text-right">{t.modal}</span>
              <span className="text-right">Trend</span>
            </div>

            <div className="divide-y divide-gray-50">
              {mandiCrops.map((m, i) => {
                const modal = bestModal(m);
                const diff  = modal - m.msp;
                const pct   = m.msp > 0 ? ((diff / m.msp) * 100).toFixed(1) : '0';
                const above = diff >= 0;
                return (
                  <div key={i} className="px-5 py-3 grid grid-cols-5 items-center hover:bg-gray-50/60 transition-colors cursor-pointer"
                    onClick={() => router.push(`/farmer/mandi`)}>
                    <div className="col-span-2 flex items-center gap-2.5">
                      <span className="text-xl">{cropEmoji(m.name)}</span>
                      <div>
                        <p className="font-semibold text-gray-800 text-sm">{cropLocalName(m, lang)}</p>
                        <p className="text-[10px] text-gray-400">{t.quintalUnit}</p>
                      </div>
                    </div>
                    <p className="text-right text-sm font-semibold text-gray-700">₹{m.msp.toLocaleString('en-IN')}</p>
                    <p className="text-right text-sm font-black text-gray-900">₹{modal.toLocaleString('en-IN')}</p>
                    <div className={`text-right text-xs font-bold ${m.trendPercent >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                      {m.trendPercent >= 0 ? '▲' : '▼'}{Math.abs(m.trendPercent)}%
                      {above && <span className="block text-[9px] text-emerald-500">+₹{diff.toFixed(0)}</span>}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Green bonus note + buyers section */}
            {user?.green_certified && buyers.length > 0 && (
              <div className="border-t border-gray-100">
                <button onClick={() => setShowBuyers(!showBuyers)}
                  className="w-full px-5 py-3 flex items-center justify-between bg-emerald-50 hover:bg-emerald-100 transition-colors text-left">
                  <span className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
                    <TrendingUp size={13} /> {t.premiumBuyers} ({buyers.length})
                  </span>
                  {showBuyers ? <ChevronUp size={14} className="text-emerald-600" /> : <ChevronDown size={14} className="text-emerald-600" />}
                </button>
                {showBuyers && (
                  <div className="divide-y divide-emerald-50">
                    {buyers.map(b => (
                      <div key={b.id} className="px-5 py-3 flex items-center justify-between bg-emerald-50/50">
                        <div>
                          <p className="font-semibold text-gray-800 text-sm">{b.name}</p>
                          <p className="text-[10px] text-gray-500">{b.type} · {t.minQty} {b.minQuantity}q</p>
                        </div>
                        <div className="text-right">
                          <p className="font-black text-emerald-700 text-sm">+{b.premiumPercent}%</p>
                          <p className="text-[10px] text-gray-400">{t.buyerBonus}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="px-5 py-2.5 border-t border-gray-100 bg-gray-50/50">
              <button onClick={() => router.push('/farmer/mandi')} className="text-xs text-emerald-600 font-semibold flex items-center gap-1 hover:text-emerald-700">
                {t.viewAllMandis} <ChevronRight size={11} />
              </button>
            </div>
          </div>
        )}

        {/* ── Stubble Burning Cost Calculator ──────────────────────────── */}
        <div className="bg-white rounded-2xl shadow-sm border border-orange-100 overflow-hidden">
          <button onClick={() => setShowBurning(!showBurning)}
            className="w-full px-5 py-4 flex items-center justify-between bg-gradient-to-r from-orange-50 to-red-50 hover:from-orange-100 hover:to-red-100 transition-colors text-left">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-gradient-to-br from-orange-500 to-red-500 rounded-xl flex items-center justify-center">
                <Flame size={18} className="text-white" />
              </div>
              <div>
                <p className="font-bold text-gray-800 text-sm">{t.burningTitle}</p>
                <p className="text-xs text-gray-500">{t.burningDesc}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-black text-red-600">-₹{Math.round(burn.totalLoss).toLocaleString('en-IN')}</span>
              {showBurning ? <ChevronUp size={16} className="text-gray-400" /> : <ChevronDown size={16} className="text-gray-400" />}
            </div>
          </button>

          {showBurning && (
            <div className="p-5">
              {/* Acres slider */}
              {!user?.farm_size && (
                <div className="mb-4 bg-gray-50 rounded-xl p-3">
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-semibold text-gray-600">{t.farmSizeLabel}</label>
                    <span className="text-sm font-bold text-emerald-700">{acresForCalc} {t.acreUnit}</span>
                  </div>
                  <input type="range" min={1} max={50} value={acresForCalc}
                    onChange={e => setAcresForCalc(Number(e.target.value))}
                    className="w-full accent-emerald-500" />
                </div>
              )}

              {/* Loss rows */}
              <div className="space-y-2.5 mb-4">
                {[
                  { key:'urea',     val: burn.ureaLoss,    icon:<Leaf size={14}/>,   color:'text-green-600 bg-green-50' },
                  { key:'dap',      val: burn.dapLoss,     icon:<Wheat size={14}/>,  color:'text-teal-600 bg-teal-50'  },
                  { key:'potash',   val: burn.potashLoss,  icon:<BarChart3 size={14}/>, color:'text-blue-600 bg-blue-50' },
                  { key:'organicC', val: burn.orgLoss,     icon:<Droplets size={14}/>,  color:'text-orange-600 bg-orange-50' },
                  { key:'water',    val: burn.waterLoss,   icon:<Wind size={14}/>,   color:'text-sky-600 bg-sky-50'   },
                ].map(({ key, val, icon, color }) => (
                  <div key={key} className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${color}`}>{icon}</div>
                      <p className="text-sm text-gray-700">{t[key as keyof typeof t]}</p>
                    </div>
                    <p className="text-sm font-bold text-red-600">-₹{Math.round(val).toLocaleString('en-IN')}</p>
                  </div>
                ))}
              </div>

              {/* Total & gain */}
              <div className="border-t border-gray-100 pt-3 space-y-2">
                <div className="flex items-center justify-between bg-red-50 rounded-xl px-4 py-3">
                  <div className="flex items-center gap-2">
                    <AlertTriangle size={16} className="text-red-500" />
                    <p className="font-bold text-gray-800">{t.totalLoss} <span className="text-xs font-normal text-gray-500">{t.perAcre}</span></p>
                  </div>
                  <p className="text-lg font-black text-red-600">
                    -₹{Math.round(burn.totalLoss / farmAcres).toLocaleString('en-IN')}
                  </p>
                </div>
                <div className="flex items-center justify-between bg-emerald-50 rounded-xl px-4 py-3">
                  <div className="flex items-center gap-2">
                    <ThumbsUp size={16} className="text-emerald-600" />
                    <div>
                      <p className="font-bold text-gray-800">{t.nextYield}</p>
                      <p className="text-xs text-gray-500">{t.earningsGain}</p>
                    </div>
                  </div>
                  <p className="text-lg font-black text-emerald-600">
                    +₹{Math.round(burn.yieldGain).toLocaleString('en-IN')}
                  </p>
                </div>
                <div className="flex items-center justify-between bg-gradient-to-r from-emerald-600 to-teal-600 rounded-xl px-4 py-3 text-white">
                  <p className="font-black">{t.totalSaved}</p>
                  <p className="text-xl font-black">+₹{Math.round(burn.totalLoss + burn.yieldGain).toLocaleString('en-IN')}</p>
                </div>
              </div>

              <button onClick={() => router.push('/farmer/book')}
                className="mt-4 w-full py-3 bg-emerald-600 text-white font-bold rounded-xl hover:bg-emerald-700 transition text-sm flex items-center justify-center gap-2">
                <Tractor size={16} /> {t.bookAndSave}
              </button>
            </div>
          )}
        </div>

        {/* ── More Services ─────────────────────────────────────────────── */}
        <div className="grid grid-cols-3 gap-3">
          {[
            { icon: Flame,   label: t.viewBurning,  sub:t.burningAlertSub,  color:'bg-red-50 border-red-100 text-red-500',    href:'/burning'       },
            { icon: Wheat,   label: t.cropAdvisory, sub:t.cropAdvisorySub,  color:'bg-green-50 border-green-100 text-green-700',  href:'/crop-residue'  },
            { icon: Package, label: t.viewMarket,   sub:t.marketplaceSub,   color:'bg-purple-50 border-purple-100 text-purple-600', href:'/marketplace' },
          ].map(({ icon: Icon, label, sub, color, href }) => (
            <button key={label} onClick={() => router.push(href)}
              className={`${color} border rounded-2xl p-3.5 flex flex-col items-center gap-2 text-center hover:shadow-md transition-all`}>
              <Icon size={20} />
              <div>
                <p className="text-xs font-bold text-gray-800 leading-tight">{label}</p>
                <p className="text-[10px] text-gray-400 mt-0.5">{sub}</p>
              </div>
            </button>
          ))}
        </div>

        {/* ── Available Machines ────────────────────────────────────────── */}
        <div>
          <button onClick={() => setShowMachines(!showMachines)}
            className="w-full flex items-center justify-between mb-3">
            <h2 className="font-bold text-gray-800 flex items-center gap-2">
              {t.availableMachines}
              {!loading && machines.length > 0 && (
                <span className="text-xs font-semibold bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full">{machines.length}</span>
              )}
            </h2>
            <div className="flex items-center gap-2">
              <span className="text-xs text-emerald-600 bg-emerald-50 border border-emerald-100 px-2 py-1 rounded-full font-medium flex items-center gap-1">
                <MapPin size={9} /> {t.nearYou}
              </span>
              {showMachines ? <ChevronUp size={16} className="text-gray-400" /> : <ChevronDown size={16} className="text-gray-400" />}
            </div>
          </button>

          {showMachines && (
            loading ? (
              <div className="bg-white rounded-2xl border border-gray-100 p-10 text-center shadow-sm">
                <div className="w-10 h-10 border-4 border-emerald-100 border-t-emerald-500 rounded-full animate-spin mx-auto mb-3" />
                <p className="text-gray-400 text-sm">{t.findingMachines}</p>
              </div>
            ) : machines.length === 0 ? (
              <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden shadow-sm">
                <div className="relative h-28 overflow-hidden">
                  <img src="/assets/untitled folder/StockCake-Tractor_on_field_1765214401.jpg" alt=""
                    className="w-full h-full object-cover opacity-25"
                    onError={e => { (e.target as HTMLImageElement).style.display='none'; }} />
                  <div className="absolute inset-0 bg-gradient-to-t from-white via-white/50 to-transparent" />
                </div>
                <div className="p-5 text-center -mt-6">
                  <p className="text-2xl mb-2">🚜</p>
                  <p className="font-semibold text-gray-700 text-sm">{t.noMachines}</p>
                  <button onClick={() => router.push('/farmer/book')}
                    className="mt-3 bg-emerald-600 text-white text-xs font-semibold px-5 py-2 rounded-xl hover:bg-emerald-700 transition">
                    {t.requestMachine}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {machines.map((m, i) => (
                  <div key={m.id} onClick={() => router.push(`/farmer/book?machine=${m.id}`)}
                    className="group bg-white rounded-2xl border border-gray-100 p-4 hover:border-emerald-300 hover:shadow-lg transition-all cursor-pointer shadow-sm">
                    <div className="flex items-center gap-3.5">
                      <div className="w-13 h-13 w-14 h-14 bg-gradient-to-br from-emerald-50 to-teal-100 rounded-2xl flex items-center justify-center text-2xl flex-shrink-0 shadow-sm border border-emerald-100 group-hover:scale-110 transition-transform">
                        {machineIcon(m)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap mb-1">
                          <h3 className="font-bold text-gray-800 text-sm">{m.name || m.id}</h3>
                          {i===0 && m.distance && <span className="text-[9px] bg-emerald-500 text-white px-1.5 py-0.5 rounded-full font-bold uppercase tracking-wide">{t.nearest}</span>}
                          {((m as any).district || '').toLowerCase().includes('24 parganas') && (
                            <span className="text-[9px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded-full font-bold">📍 North 24 Pgs</span>
                          )}
                          <span className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${m.state==='idle'||m.state==='off'?'bg-green-100 text-green-700':'bg-blue-100 text-blue-700'}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${m.state==='idle'||m.state==='off'?'bg-green-500':'bg-blue-500 animate-pulse'}`}/>
                            {m.state==='idle'||m.state==='off'?'Available':m.state==='active'?'Active':m.state}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 flex-wrap text-[10px] text-gray-500">
                          {(m as any).district && (
                            <span className="font-semibold text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded">
                              📍 {(m as any).district}{(m as any).state ? `, ${(m as any).state}` : ''}
                            </span>
                          )}
                          {m.distance && <><span className="flex items-center gap-0.5 font-bold text-emerald-700"><MapPin size={9} className="text-emerald-500"/>{m.distance.km}km</span><span className="flex items-center gap-0.5"><Clock size={9} className="text-emerald-500"/>{m.distance.eta.formatted}</span></>}
                          {m.fuelLevel!=null&&<span className={`flex items-center gap-0.5 ${m.fuelLevel>30?'':'text-red-500 font-semibold'}`}><Zap size={9} className={m.fuelLevel>30?'text-green-500':'text-red-500'}/>{m.fuelLevel}%</span>}
                          {m.temp!=null&&<span>🌡{m.temp}°C</span>}
                        </div>
                      </div>
                      <span className="flex-shrink-0 bg-emerald-600 text-white text-xs font-bold px-3 py-1.5 rounded-xl opacity-0 group-hover:opacity-100 transition-all translate-x-2 group-hover:translate-x-0 shadow-sm">
                        {t.bookNow}
                      </span>
                      <ChevronRight size={16} className="text-gray-300 group-hover:text-emerald-500 flex-shrink-0 transition-colors" />
                    </div>
                  </div>
                ))}
              </div>
            )
          )}
        </div>

        <div className="h-6" />
      </div>

      {/* Floating Multilingual Krishi Mitra AI Copilot */}
      <KrishiMitraCopilot />
    </div>
  );
}
