'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import {
  Phone, Mail, Lock, Eye, EyeOff, Loader2,
  User, ArrowRight, Shield, Leaf, ChevronRight,
} from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
const SUPABASE_URL  = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const SUPABASE_ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

type Tab = 'signin' | 'signup';
type Mode = 'farmer' | 'admin';

export default function LoginPage() {
  const router = useRouter();
  const [tab,  setTab]    = useState<Tab>('signin');
  const [mode, setMode]   = useState<Mode>('farmer');
  const [loading, setLoading]     = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');
  const [showPw, setShowPw] = useState(false);

  // Farmer sign-in fields
  const [phone,    setPhone]    = useState('');
  const [pin,      setPin]      = useState('');
  // Admin sign-in fields
  const [email,    setEmail]    = useState('');
  const [password, setPassword] = useState('');
  // Sign-up fields
  const [suName,     setSuName]     = useState('');
  const [suPhone,    setSuPhone]    = useState('');
  const [suPin,      setSuPin]      = useState('');
  const [suPin2,     setSuPin2]     = useState('');
  const [suVillage,  setSuVillage]  = useState('');
  const [suDistrict, setSuDistrict] = useState('');
  const [suState,    setSuState]    = useState('');

  // Sync requested mode from URL (?mode=admin|farmer) & avoid bouncing when switching portals
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlMode = params.get('mode');
    const isSwitching = params.get('switch') === '1';
    const isOAuthCallback = window.location.hash.includes('access_token=');

    if (urlMode === 'admin' || urlMode === 'farmer') {
      setMode(urlMode);
      setTab('signin');
    }

    // Do not auto-redirect using stale localStorage when switching portals or returning from OAuth
    if (isSwitching || isOAuthCallback) return;

    const stored = localStorage.getItem('krishihub_user');
    if (stored) {
      try {
        const u = JSON.parse(stored);
        if (urlMode === 'admin' && !['admin', 'manager', 'operator'].includes(u.role)) {
          return; // User explicitly wants Admin login — stay on Admin login form
        }
        if (u.role === 'admin' || u.role === 'manager' || u.role === 'operator') router.replace('/dashboard');
        else router.replace('/farmer');
      } catch { /* invalid stored data */ }
    }
  }, []);

  const save = (token: string, user: any) => {
    localStorage.setItem('krishihub_token', token);
    localStorage.setItem('krishihub_user', JSON.stringify({ ...user, token }));
  };

  const redirect = (user: any) => {
    const role = user.role || 'farmer';
    if (['admin','manager','operator'].includes(role)) router.push('/dashboard');
    else router.push('/farmer');
  };

  // ── Farmer sign-in (phone + PIN via our API + Supabase) ──────────────────
  const handleFarmerSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      // Try our API first (handles Supabase lookup)
      const r = await fetch(`${API}/api/v1/auth/farmer/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, pin }),
      });
      const contentType = r.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error('Backend API not reachable on port 3001. Please ensure "npm run dev" is running in apps/api.');
      }
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Sign-in failed');
      save(d.token, d.user);
      redirect(d.user);
    } catch (err: any) {
      // Fallback: try Supabase email auth if API fails (for seeded users)
      if (SUPABASE_URL && SUPABASE_ANON) {
        try {
          const cleanPhone = phone.replace(/\D/g,'').slice(-10);
          const sbEmail = `farmer${cleanPhone.slice(-3)}@krishihub.in`;
          const securePin = pin && pin.length >= 6 ? pin : `krishi_${pin}_secure`;
          let sbRes = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_ANON },
            body: JSON.stringify({ email: sbEmail, password: securePin }),
          });
          let sbData = await sbRes.json();
          if (!sbData.access_token) {
            sbRes = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_ANON },
              body: JSON.stringify({ email: sbEmail, password: pin }),
            });
            sbData = await sbRes.json();
          }
          if (sbData.access_token) {
            // Fetch full profile from our API to get farmer_id
            let user: any = { id: sbData.user?.id, name: sbData.user?.user_metadata?.name || 'Farmer', role: 'farmer', token: sbData.access_token };
            try {
              const meRes = await fetch(`${API}/api/v1/auth/me`, {
                headers: { Authorization: `Bearer ${sbData.access_token}` }
              });
              if (meRes.ok) {
                const me = await meRes.json();
                user = { ...user, ...me, token: sbData.access_token };
              }
            } catch {}
            save(sbData.access_token, user);
            redirect(user);
            return;
          }
        } catch { /* fall through */ }
      }
      setError(err.message || 'Sign-in failed. Check phone and PIN.');
    } finally { setLoading(false); }
  };

  // ── Admin sign-in (email + password) ─────────────────────────────────────
  const handleAdminSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      // Call backend /admin/login first (validates Supabase password + checks admin role + signs API JWT)
      const r = await fetch(`${API}/api/v1/auth/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const ct = r.headers.get('content-type') || '';
      if (!ct.includes('application/json')) {
        throw new Error('Backend API not reachable on port 3001. Please ensure "npm run dev" is running in apps/api.');
      }
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Admin login failed');
      save(d.token, d.user);
      redirect(d.user);
    } catch (err: any) {
      setError(err.message || 'Admin login failed');
    } finally { setLoading(false); }
  };

  // ── Google OAuth ─────────────────────────────────────────────────────────
  const handleGoogle = async () => {
    setError(''); setGoogleLoading(true);
    if (!SUPABASE_URL || !SUPABASE_ANON) {
      setError('Google sign-in requires Supabase credentials in .env.local');
      setGoogleLoading(false); return;
    }
    sessionStorage.setItem('krishihub_login_mode', mode);
    // Trigger Supabase Google OAuth (prompt=select_account prevents silent re-login to a farmer account)
    const params = new URLSearchParams({
      provider: 'google',
      redirect_to: `${window.location.origin}/login?mode=${mode}`,
      prompt: 'select_account',
    });
    window.location.href = `${SUPABASE_URL}/auth/v1/authorize?${params}`;
  };

  // Check for OAuth callback (access_token in URL hash)
  useEffect(() => {
    const hash = window.location.hash;
    if (hash.includes('access_token=')) {
      const urlParams = new URLSearchParams(window.location.search);
      const intendedMode = urlParams.get('mode') || sessionStorage.getItem('krishihub_login_mode') || 'farmer';
      sessionStorage.removeItem('krishihub_login_mode');

      const params = new URLSearchParams(hash.slice(1));
      const token = params.get('access_token');
      if (token) {
        fetch(`${SUPABASE_URL}/auth/v1/user`, {
          headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON },
        }).then(r => r.json()).then(sbUser => {
          const user = { id: sbUser.id, name: sbUser.user_metadata?.full_name || sbUser.email?.split('@')[0] || 'User', role: 'farmer', email: sbUser.email, picture: sbUser.user_metadata?.avatar_url };
          // Register/lookup in our DB and issue backend JWT
          fetch(`${API}/api/v1/auth/google`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ googleId: sbUser.id, email: sbUser.email, name: user.name, picture: user.picture }),
          }).then(r => r.ok ? r.json() : null).then(async d => {
            const appToken = d?.token || token;
            let redirectUser: any = { ...user, ...(d?.user || {}), role: d?.user?.role || 'farmer' };
            try {
              const meRes = await fetch(`${API}/api/v1/auth/me`, {
                headers: { Authorization: `Bearer ${appToken}` }
              });
              if (meRes.ok) {
                const me = await meRes.json();
                redirectUser = { ...redirectUser, ...me, token: appToken };
              }
            } catch {}

            // Clean the URL hash so refreshes don't replay the callback
            window.history.replaceState(null, '', `${window.location.pathname}?mode=${intendedMode}`);

            if (intendedMode === 'admin' && !['admin', 'manager', 'operator'].includes(redirectUser.role)) {
              localStorage.removeItem('krishihub_token');
              localStorage.removeItem('krishihub_user');
              setMode('admin');
              setError(`Google account (${sbUser.email || redirectUser.name}) has role "${redirectUser.role}", not Admin. Sign in with an Admin account.`);
              return;
            }

            save(appToken, redirectUser);
            redirect(redirectUser);
          });
        });
      }
    }
  }, []);

  // ── Sign-up ───────────────────────────────────────────────────────────────
  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!suName || !suPhone || !suPin) { setError('Name, phone and PIN are required'); return; }
    if (suPhone.replace(/\D/g,'').length < 10) { setError('Enter a valid 10-digit phone'); return; }
    if (suPin.length !== 4 || !/^\d{4}$/.test(suPin)) { setError('PIN must be exactly 4 digits'); return; }
    if (suPin !== suPin2) { setError('PINs do not match'); return; }
    setLoading(true);
    try {
      const r = await fetch(`${API}/api/v1/auth/farmer/register`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: suName, phone: suPhone, pin: suPin, village: suVillage, district: suDistrict, state: suState }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Registration failed');
      save(d.token, d.user);
      redirect(d.user);
    } catch (err: any) { setError(err.message); }
    finally { setLoading(false); }
  };

  const DISTRICTS_BY_STATE: Record<string, string[]> = {
    'Punjab':          ['Amritsar','Barnala','Bathinda','Faridkot','Fatehgarh Sahib','Fazilka','Ferozepur','Gurdaspur','Hoshiarpur','Jalandhar','Kapurthala','Ludhiana','Mansa','Moga','Mohali','Muktsar','Nawanshahr','Pathankot','Patiala','Rupnagar','Sangrur','Tarn Taran'],
    'Haryana':         ['Ambala','Bhiwani','Charkhi Dadri','Faridabad','Fatehabad','Gurugram','Hisar','Jhajjar','Jind','Kaithal','Karnal','Kurukshetra','Mahendragarh','Nuh','Palwal','Panchkula','Panipat','Rewari','Rohtak','Sirsa','Sonipat','Yamunanagar'],
    'Uttar Pradesh':   ['Agra','Aligarh','Allahabad','Ambedkar Nagar','Amethi','Amroha','Auraiya','Azamgarh','Baghpat','Bahraich','Ballia','Balrampur','Banda','Barabanki','Bareilly','Basti','Bijnor','Budaun','Bulandshahr','Chandauli','Chitrakoot','Deoria','Etah','Etawah','Farrukhabad','Fatehpur','Firozabad','Gautam Buddha Nagar','Ghaziabad','Ghazipur','Gonda','Gorakhpur','Hamirpur','Hardoi','Hathras','Jalaun','Jaunpur','Jhansi','Kannauj','Kanpur Dehat','Kanpur Nagar','Kasganj','Kaushambi','Kheri','Kushinagar','Lalitpur','Lucknow','Maharajganj','Mahoba','Mainpuri','Mathura','Mau','Meerut','Mirzapur','Moradabad','Muzaffarnagar','Pilibhit','Pratapgarh','Raebareli','Rampur','Saharanpur','Sambhal','Sant Kabir Nagar','Shahjahanpur','Shamli','Shrawasti','Siddharthnagar','Sitapur','Sonbhadra','Sultanpur','Unnao','Varanasi'],
    'Bihar':           ['Araria','Arwal','Aurangabad','Banka','Begusarai','Bhagalpur','Bhojpur','Buxar','Darbhanga','East Champaran','Gaya','Gopalganj','Jamui','Jehanabad','Kaimur','Katihar','Khagaria','Kishanganj','Lakhisarai','Madhepura','Madhubani','Munger','Muzaffarpur','Nalanda','Nawada','Patna','Purnia','Rohtas','Saharsa','Samastipur','Saran','Sheikhpura','Sheohar','Sitamarhi','Siwan','Supaul','Vaishali','West Champaran'],
    'West Bengal':     ['Alipurduar','Bankura','Birbhum','Cooch Behar','Dakshin Dinajpur','Darjeeling','Hooghly','Howrah','Jalpaiguri','Jhargram','Kalimpong','Kolkata','Malda','Murshidabad','Nadia','North 24 Parganas','Paschim Bardhaman','Paschim Medinipur','Purba Bardhaman','Purba Medinipur','Purulia','South 24 Parganas','Uttar Dinajpur'],
    'Rajasthan':       ['Ajmer','Alwar','Banswara','Baran','Barmer','Bharatpur','Bhilwara','Bikaner','Bundi','Chittorgarh','Churu','Dausa','Dholpur','Dungarpur','Hanumangarh','Jaipur','Jaisalmer','Jalore','Jhalawar','Jhunjhunu','Jodhpur','Karauli','Kota','Nagaur','Pali','Pratapgarh','Rajsamand','Sawai Madhopur','Sikar','Sirohi','Sri Ganganagar','Tonk','Udaipur'],
    'Maharashtra':     ['Ahmednagar','Akola','Amravati','Aurangabad','Beed','Bhandara','Buldhana','Chandrapur','Dhule','Gadchiroli','Gondia','Hingoli','Jalgaon','Jalna','Kolhapur','Latur','Mumbai City','Mumbai Suburban','Nagpur','Nanded','Nandurbar','Nashik','Osmanabad','Palghar','Parbhani','Pune','Raigad','Ratnagiri','Sangli','Satara','Sindhudurg','Solapur','Thane','Wardha','Washim','Yavatmal'],
    'Madhya Pradesh':  ['Agar Malwa','Alirajpur','Anuppur','Ashoknagar','Balaghat','Barwani','Betul','Bhind','Bhopal','Burhanpur','Chhatarpur','Chhindwara','Damoh','Datia','Dewas','Dhar','Dindori','Guna','Gwalior','Harda','Hoshangabad','Indore','Jabalpur','Jhabua','Katni','Khandwa','Khargone','Mandla','Mandsaur','Morena','Narsinghpur','Neemuch','Panna','Raisen','Rajgarh','Ratlam','Rewa','Sagar','Satna','Sehore','Seoni','Shahdol','Shajapur','Sheopur','Shivpuri','Sidhi','Singrauli','Tikamgarh','Ujjain','Umaria','Vidisha'],
    'Gujarat':         ['Ahmedabad','Amreli','Anand','Aravalli','Banaskantha','Bharuch','Bhavnagar','Botad','Chhota Udaipur','Dahod','Dang','Devbhoomi Dwarka','Gandhinagar','Gir Somnath','Jamnagar','Junagadh','Kheda','Kutch','Mahisagar','Mehsana','Morbi','Narmada','Navsari','Panchmahal','Patan','Porbandar','Rajkot','Sabarkantha','Surat','Surendranagar','Tapi','Vadodara','Valsad'],
    'Odisha':          ['Angul','Balangir','Balasore','Bargarh','Bhadrak','Boudh','Cuttack','Deogarh','Dhenkanal','Gajapati','Ganjam','Jagatsinghpur','Jajpur','Jharsuguda','Kalahandi','Kandhamal','Kendrapara','Kendujhar','Khordha','Koraput','Malkangiri','Mayurbhanj','Nabarangpur','Nayagarh','Nuapada','Puri','Rayagada','Sambalpur','Subarnapur','Sundergarh'],
    'Assam':           ['Baksa','Barpeta','Biswanath','Bongaigaon','Cachar','Charaideo','Chirang','Darrang','Dhemaji','Dhubri','Dibrugarh','Goalpara','Golaghat','Hailakandi','Hojai','Jorhat','Kamrup','Kamrup Metropolitan','Karbi Anglong','Karimganj','Kokrajhar','Lakhimpur','Majuli','Morigaon','Nagaon','Nalbari','Sivasagar','Sonitpur','South Salmara-Mankachar','Tinsukia','Udalguri'],
  };

  const ALL_STATES = Object.keys(DISTRICTS_BY_STATE).sort();
  const DISTRICTS = suState ? (DISTRICTS_BY_STATE[suState] || []) : Object.values(DISTRICTS_BY_STATE).flat().sort();

  return (
    <div className="min-h-screen flex bg-gray-50">
      {/* ── Left branding ─────────────────────────────────────────────────── */}
      <div className="hidden lg:flex lg:w-5/12 relative overflow-hidden flex-col justify-between p-12">
        <div className="absolute inset-0 bg-gradient-to-br from-emerald-800 to-teal-900" />
        <div className="relative z-10">
          <div className="flex items-center gap-3 mb-2">
            <Leaf className="w-8 h-8 text-emerald-300" />
            <span className="text-white font-black text-2xl">KrishiHub</span>
          </div>
          <p className="text-emerald-200 text-sm">Smart Agricultural Management</p>
        </div>
        <div className="relative z-10 space-y-6">
          <h2 className="text-3xl font-bold text-white leading-snug">AI-Powered Crop Residue<br />Management Platform</h2>
          <p className="text-emerald-100/80 text-sm max-w-sm">Real-time IoT monitoring, Gemini AI voice assistant, satellite-verified green credits, and multilingual farmer support.</p>
          <div className="grid grid-cols-2 gap-2">
            {['IoT Tracking','AI Voice Agent','Green Credits','VIIRS Detection','Mandi Prices','Scheme Advisor'].map(f => (
              <span key={f} className="px-3 py-1.5 bg-white/10 rounded-lg text-xs text-white border border-white/20">{f}</span>
            ))}
          </div>
        </div>
        <div className="relative z-10 text-emerald-400/60 text-xs">Punjab · Haryana · Uttar Pradesh</div>
      </div>

      {/* ── Right: login form ──────────────────────────────────────────────── */}
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          {/* Logo mobile */}
          <div className="flex items-center gap-2 mb-8 lg:hidden">
            <Leaf className="w-7 h-7 text-emerald-600" />
            <span className="font-black text-xl text-gray-800">KrishiHub</span>
          </div>

          {/* Mode toggle: Farmer / Admin */}
          <div className="flex gap-1 bg-gray-100 p-1 rounded-2xl mb-6">
            <button onClick={() => { setMode('farmer'); setTab('signin'); setError(''); }}
              className={`flex-1 py-2.5 text-sm font-semibold rounded-xl transition-all ${mode === 'farmer' ? 'bg-white shadow text-emerald-700' : 'text-gray-500 hover:text-gray-700'}`}>
              🌾 Farmer Login
            </button>
            <button onClick={() => { setMode('admin'); setTab('signin'); setError(''); }}
              className={`flex-1 py-2.5 text-sm font-semibold rounded-xl transition-all ${mode === 'admin' ? 'bg-white shadow text-blue-700' : 'text-gray-500 hover:text-gray-700'}`}>
              🛡️ Admin Login
            </button>
          </div>

          {/* Sign In / Sign Up tabs (farmer only) */}
          {mode === 'farmer' && (
            <div className="flex gap-1 mb-5">
              {(['signin','signup'] as Tab[]).map(t => (
                <button key={t} onClick={() => { setTab(t); setError(''); }}
                  className={`flex-1 py-2 text-sm font-medium rounded-xl transition-colors ${tab === t ? 'bg-emerald-600 text-white' : 'text-gray-500 hover:bg-gray-100'}`}>
                  {t === 'signin' ? 'Sign In' : 'Create Account'}
                </button>
              ))}
            </div>
          )}

          {error && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700 flex items-start gap-2">
              <span className="text-red-500 mt-0.5">⚠</span>
              {error}
            </div>
          )}

          {/* ── FARMER SIGN IN ─────────────────────────────────────────────── */}
          {mode === 'farmer' && tab === 'signin' && (
            <form onSubmit={handleFarmerSignIn} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Mobile Number</label>
                <div className="relative">
                  <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    type="tel" value={phone} onChange={e => setPhone(e.target.value)} required
                    placeholder="+91 98765 43210"
                    className="w-full pl-10 pr-4 py-3 border border-gray-200 rounded-xl text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-100"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">4-digit PIN</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    type={showPw ? 'text' : 'password'} value={pin} onChange={e => setPin(e.target.value)}
                    maxLength={4} placeholder="••••" required
                    className="w-full pl-10 pr-10 py-3 border border-gray-200 rounded-xl text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-100 tracking-widest"
                  />
                  <button type="button" onClick={() => setShowPw(!showPw)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">
                    {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <button type="submit" disabled={loading}
                className="w-full py-3 bg-emerald-600 text-white rounded-xl font-semibold text-sm hover:bg-emerald-700 disabled:opacity-50 flex items-center justify-center gap-2 transition-colors">
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
                {loading ? 'Signing in…' : 'Sign In'}
              </button>

              {/* Google */}
              <div className="relative my-1"><div className="absolute inset-0 flex items-center"><div className="w-full border-t border-gray-200" /></div><div className="relative flex justify-center text-xs"><span className="bg-gray-50 px-3 text-gray-400">or</span></div></div>
              <button type="button" onClick={handleGoogle} disabled={googleLoading}
                className="w-full py-3 border border-gray-200 rounded-xl text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 flex items-center justify-center gap-2 transition-colors">
                {googleLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <img src="https://www.google.com/favicon.ico" alt="G" className="w-4 h-4" />}
                Continue with Google
              </button>
            </form>
          )}

          {/* ── FARMER SIGN UP ─────────────────────────────────────────────── */}
          {mode === 'farmer' && tab === 'signup' && (
            <form onSubmit={handleSignUp} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-gray-600 mb-1">Full Name *</label>
                  <input value={suName} onChange={e => setSuName(e.target.value)} required placeholder="Ranjit Singh"
                    className="w-full px-3 py-2.5 border rounded-xl text-sm outline-none focus:border-emerald-500" />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-gray-600 mb-1">Mobile Number *</label>
                  <input value={suPhone} onChange={e => setSuPhone(e.target.value)} required placeholder="+91 98765 43210" type="tel"
                    className="w-full px-3 py-2.5 border rounded-xl text-sm outline-none focus:border-emerald-500" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">PIN (4 digits) *</label>
                  <input value={suPin} onChange={e => setSuPin(e.target.value)} required maxLength={4} placeholder="••••" type="password"
                    className="w-full px-3 py-2.5 border rounded-xl text-sm outline-none focus:border-emerald-500 tracking-widest" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Confirm PIN *</label>
                  <input value={suPin2} onChange={e => setSuPin2(e.target.value)} required maxLength={4} placeholder="••••" type="password"
                    className="w-full px-3 py-2.5 border rounded-xl text-sm outline-none focus:border-emerald-500 tracking-widest" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Village</label>
                  <input value={suVillage} onChange={e => setSuVillage(e.target.value)} placeholder="Village name"
                    className="w-full px-3 py-2.5 border rounded-xl text-sm outline-none focus:border-emerald-500" />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-gray-600 mb-1">State</label>
                  <select value={suState} onChange={e => { setSuState(e.target.value); setSuDistrict(''); }}
                    className="w-full px-3 py-2.5 border rounded-xl text-sm outline-none focus:border-emerald-500 bg-white">
                    <option value="">Select State…</option>
                    {ALL_STATES.map(s => <option key={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">District</label>
                  <select value={suDistrict} onChange={e => setSuDistrict(e.target.value)}
                    className="w-full px-3 py-2.5 border rounded-xl text-sm outline-none focus:border-emerald-500 bg-white">
                    <option value="">Select District…</option>
                    {DISTRICTS.map(d => <option key={d}>{d}</option>)}
                  </select>
                </div>
              </div>
              <button type="submit" disabled={loading}
                className="w-full py-3 bg-emerald-600 text-white rounded-xl font-semibold text-sm hover:bg-emerald-700 disabled:opacity-50 flex items-center justify-center gap-2">
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <User className="w-4 h-4" />}
                {loading ? 'Creating account…' : 'Create Account'}
              </button>
              <button type="button" onClick={handleGoogle} disabled={googleLoading}
                className="w-full py-2.5 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50 flex items-center justify-center gap-2">
                {googleLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <img src="https://www.google.com/favicon.ico" alt="G" className="w-4 h-4" />}
                Sign up with Google
              </button>
            </form>
          )}

          {/* ── ADMIN SIGN IN ──────────────────────────────────────────────── */}
          {mode === 'admin' && (
            <form onSubmit={handleAdminSignIn} className="space-y-4">
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-xs text-blue-700 flex items-start gap-2">
                <Shield className="w-4 h-4 mt-0.5 flex-shrink-0" />
                Admin access is restricted. Contact your system administrator if you need access.
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Admin Email</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input type="email" value={email} onChange={e => setEmail(e.target.value)} required
                    placeholder="admin@krishihub.in"
                    className="w-full pl-10 pr-4 py-3 border border-gray-200 rounded-xl text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-100" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Password</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input type={showPw ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} required
                    placeholder="••••••••"
                    className="w-full pl-10 pr-10 py-3 border border-gray-200 rounded-xl text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-100" />
                  <button type="button" onClick={() => setShowPw(!showPw)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">
                    {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <button type="submit" disabled={loading}
                className="w-full py-3 bg-blue-600 text-white rounded-xl font-semibold text-sm hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2 transition-colors">
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Shield className="w-4 h-4" />}
                {loading ? 'Signing in…' : 'Admin Sign In'}
              </button>

              {/* Google login also works for admins whose account was created via Google */}
              <div className="relative my-1">
                <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-gray-200" /></div>
                <div className="relative flex justify-center text-xs"><span className="bg-gray-50 px-3 text-gray-400">or</span></div>
              </div>
              <button type="button" onClick={handleGoogle} disabled={googleLoading}
                className="w-full py-3 border border-gray-200 rounded-xl text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 flex items-center justify-center gap-2 transition-colors">
                {googleLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <img src="https://www.google.com/favicon.ico" alt="G" className="w-4 h-4" />}
                Continue with Google (if your account uses Google)
              </button>

              <p className="text-center text-xs text-gray-400 mt-2">
                Admin accounts are created by system administrators only.
              </p>
            </form>
          )}

          <p className="text-center text-xs text-gray-400 mt-6">
            KrishiHub — Smart Crop Residue Management · Govt. of India aligned
          </p>
        </div>
      </div>
    </div>
  );
}
