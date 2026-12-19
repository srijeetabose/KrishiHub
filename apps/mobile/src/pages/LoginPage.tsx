/**
 * KrishiHub Mobile Login Page
 * - Sign In tab: Phone+PIN or Google
 * - Sign Up tab: full registration form + Google
 * - If already logged in: shows "Continue" card + option to switch account
 */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Phone, Lock, Eye, EyeOff, User, MapPin, Loader, LogOut, Leaf, Shield } from 'lucide-react';
import { Geolocation } from '@capacitor/geolocation';
import './LoginPage.css';

type Tab = 'signin' | 'signup';

const DEMO = [
  { label: 'Gurpreet (Green ✓)', phone: '9876543210', pin: '1234' },
  { label: 'Harjinder (Green ✓)', phone: '8765432109', pin: '4321' },
  { label: 'Rajender', phone: '9123456789', pin: '5678' },
];

export default function LoginPage() {
  const navigate     = useNavigate();
  const { user, login, register, googleSignIn, logout, isAuthenticated } = useAuth();

  const [tab, setTab]           = useState<Tab>('signin');
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');
  const [showPin, setShowPin]   = useState(false);

  // Sign-in
  const [siPhone, setSiPhone]   = useState('');
  const [siPin, setSiPin]       = useState('');

  // Sign-up
  const [suName, setSuName]     = useState('');
  const [suPhone, setSuPhone]   = useState('');
  const [suPin, setSuPin]       = useState('');
  const [suPin2, setSuPin2]     = useState('');
  const [suVillage, setSuVillage] = useState('');
  const [suDistrict, setSuDistrict] = useState('');
  const [suState, setSuState]   = useState('');
  const [locLoading, setLocLoading] = useState(false);

  const go = () => navigate('/');

  // ── Already logged in ───────────────────────────────────────────────────
  if (isAuthenticated && user) {
    return (
      <div className="login-page">
        <div className="login-container">
          <div className="already-in-card">
            <img src="/logokrishihub.png" alt="KrishiHub" className="logo-img-sm" />
            <div className="already-avatar">
              {user.role === 'admin'
                ? <Shield size={32} className="avatar-icon admin" />
                : <Leaf size={32} className="avatar-icon farmer" />}
            </div>
            <h2>Welcome back,<br /><strong>{user.name}</strong></h2>
            <p className="already-role">{user.role} {user.district ? `· ${user.district}` : ''}</p>
            {(user as any).green_certified && (
              <span className="green-badge">🌱 Green Certified · {(user as any).green_credits} credits</span>
            )}
            <button className="btn-primary" onClick={go}>Continue →</button>
            <button className="btn-ghost" onClick={() => { logout(); }}>
              <LogOut size={16} /> Sign out &amp; switch account
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Sign In ─────────────────────────────────────────────────────────────
  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!siPhone || !siPin) { setError('Phone and PIN required'); return; }
    setError(''); setLoading(true);
    const result = await login(siPhone, siPin);
    if (result.success) { go(); }
    else setError(result.error || 'Sign-in failed');
    setLoading(false);
  };

  // ── Sign Up ─────────────────────────────────────────────────────────────
  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suName || !suPhone || !suPin) { setError('Name, phone and PIN are required'); return; }
    if (suPhone.replace(/\D/g,'').length < 10) { setError('Enter a valid 10-digit phone number'); return; }
    if (suPin.length !== 4) { setError('PIN must be 4 digits'); return; }
    if (suPin !== suPin2) { setError('PINs do not match'); return; }
    setError(''); setLoading(true);
    const result = await register({ name: suName, phone: suPhone, pin: suPin, village: suVillage, district: suDistrict, state: suState });
    if (result.success) { go(); }
    else setError(result.error || 'Registration failed');
    setLoading(false);
  };

  // ── Google ──────────────────────────────────────────────────────────────
  const handleGoogle = async () => {
    setError(''); setLoading(true);
    // Production: use Google Identity Services native plugin for Capacitor
    // For now: simulated demo profile
    const mockProfile = {
      googleId: 'google_' + Date.now(),
      email: 'farmer.demo@gmail.com',
      name: 'Demo Google User',
      picture: `https://ui-avatars.com/api/?name=Demo&background=16a34a&color=fff`,
    };
    const result = await googleSignIn(mockProfile);
    if (result.success) { go(); }
    else setError(result.error || 'Google sign-in failed');
    setLoading(false);
  };

  // ── GPS location fill ───────────────────────────────────────────────────
  const fillLocation = async () => {
    setLocLoading(true);
    try {
      const perm = await Geolocation.requestPermissions();
      if (perm.location !== 'granted') { setLocLoading(false); return; }
      const pos  = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 15000 });
      const res  = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${pos.coords.latitude}&lon=${pos.coords.longitude}&addressdetails=1`, { headers: { 'User-Agent': 'KrishiHub-App' } });
      const data = await res.json();
      const a    = data.address || {};
      setSuVillage(a.village || a.town || a.city || '');
      setSuDistrict(a.county || a.state_district || '');
      setSuState(a.state || '');
    } catch { /* ignore */ } finally { setLocLoading(false); }
  };

  return (
    <div className="login-page">
      <div className="login-container">

        {/* Logo */}
        <div className="login-logo-wrap">
          <img src="/logokrishihub.png" alt="KrishiHub" className="logo-img" />
        </div>

        {/* Tabs */}
        <div className="auth-tabs">
          <button className={`auth-tab ${tab === 'signin' ? 'active' : ''}`} onClick={() => { setTab('signin'); setError(''); }}>Sign In</button>
          <button className={`auth-tab ${tab === 'signup' ? 'active' : ''}`} onClick={() => { setTab('signup'); setError(''); }}>Create Account</button>
        </div>

        {error && <div className="error-banner">⚠ {error}</div>}

        {/* ── SIGN IN ─────────────────────────────────────────────────── */}
        {tab === 'signin' && (
          <div className="auth-form">
            {/* Google */}
            <button className="google-btn" onClick={handleGoogle} disabled={loading}>
              <svg width="20" height="20" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
              </svg>
              Continue with Google
            </button>

            <div className="divider"><span>or use phone</span></div>

            <form onSubmit={handleSignIn}>
              <div className="form-group">
                <label>Phone Number</label>
                <div className="input-wrap">
                  <Phone size={16} className="input-icon" />
                  <input type="tel" value={siPhone} onChange={e => setSiPhone(e.target.value)} placeholder="+91 98765 43210" />
                </div>
              </div>
              <div className="form-group">
                <label>PIN</label>
                <div className="input-wrap">
                  <Lock size={16} className="input-icon" />
                  <input type={showPin ? 'text' : 'password'} value={siPin} onChange={e => setSiPin(e.target.value)} placeholder="4-digit PIN" maxLength={4} />
                  <button type="button" className="eye-btn" onClick={() => setShowPin(!showPin)}>{showPin ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                </div>
              </div>
              <button type="submit" className="btn-primary" disabled={loading}>
                {loading ? <Loader size={16} className="spin" /> : null} Sign In →
              </button>
            </form>

            {/* Demo shortcuts */}
            <div className="demo-section">
              <p className="demo-label">Demo accounts</p>
              <div className="demo-pills">
                {DEMO.map(d => (
                  <button key={d.label} className="demo-pill" onClick={() => { setSiPhone(d.phone); setSiPin(d.pin); setError(''); }}>
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            <p className="switch-text">New here? <button onClick={() => { setTab('signup'); setError(''); }}>Create account</button></p>
          </div>
        )}

        {/* ── SIGN UP ─────────────────────────────────────────────────── */}
        {tab === 'signup' && (
          <div className="auth-form">
            <button className="google-btn" onClick={handleGoogle} disabled={loading}>
              <svg width="20" height="20" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
              </svg>
              Sign up with Google
            </button>

            <div className="divider"><span>or fill in details</span></div>

            <form onSubmit={handleSignUp}>
              <div className="form-group">
                <label>Full Name *</label>
                <div className="input-wrap">
                  <User size={16} className="input-icon" />
                  <input value={suName} onChange={e => setSuName(e.target.value)} placeholder="Gurpreet Singh" />
                </div>
              </div>
              <div className="form-group">
                <label>Phone Number *</label>
                <div className="input-wrap">
                  <Phone size={16} className="input-icon" />
                  <input type="tel" value={suPhone} onChange={e => setSuPhone(e.target.value)} placeholder="9876543210" />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>PIN (4 digits) *</label>
                  <input type="password" value={suPin} onChange={e => setSuPin(e.target.value.replace(/\D/,'').slice(0,4))} placeholder="••••" maxLength={4} className="input-plain" />
                </div>
                <div className="form-group">
                  <label>Confirm PIN *</label>
                  <input type="password" value={suPin2} onChange={e => setSuPin2(e.target.value.replace(/\D/,'').slice(0,4))} placeholder="••••" maxLength={4} className="input-plain" />
                </div>
              </div>

              <div className="location-row">
                <p className="loc-label"><MapPin size={12} /> Location <span className="optional">(optional)</span></p>
                <button type="button" className="loc-btn" onClick={fillLocation} disabled={locLoading}>
                  {locLoading ? <Loader size={12} className="spin" /> : '📍'} Auto-detect
                </button>
              </div>
              <div className="form-row3">
                <input value={suVillage} onChange={e => setSuVillage(e.target.value)} placeholder="Village" className="input-plain" />
                <input value={suDistrict} onChange={e => setSuDistrict(e.target.value)} placeholder="District" className="input-plain" />
                <input value={suState} onChange={e => setSuState(e.target.value)} placeholder="State" className="input-plain" />
              </div>

              <button type="submit" className="btn-primary" disabled={loading}>
                {loading ? <Loader size={16} className="spin" /> : null} Create Account
              </button>
            </form>

            <p className="terms-text">By signing up you agree to our Terms &amp; Privacy Policy.</p>
            <p className="switch-text">Already have an account? <button onClick={() => { setTab('signin'); setError(''); }}>Sign in</button></p>
          </div>
        )}

        <div className="login-footer">
          <p>भारत सरकार | Government of India</p>
        </div>
      </div>
    </div>
  );
}
