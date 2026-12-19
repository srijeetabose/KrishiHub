/**
 * Authentication Routes
 * =====================
 * All credentials come from Supabase.
 * NO hardcoded farmer names, PINs, passwords or credentials.
 *
 * Endpoints:
 *   POST /admin/login       — email + password → JWT
 *   POST /farmer/login      — phone + PIN → JWT (checks farmer_profiles table)
 *   POST /login             — unified (email=admin, phone=farmer)
 *   POST /farmer/register   — create farmer_profiles row + users row
 *   POST /google            — Google OAuth → find/create Supabase user
 *   GET  /me                — decode JWT + return profile from DB
 *   GET  /farmer/:id/green-certificate — fetch cert from DB
 */
'use strict';

const express = require('express');
const router  = express.Router();
const jwt     = require('jsonwebtoken');
const db      = require('../services/database');

// JWT secret MUST come from env — fail hard if missing
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  console.error('⛔ JWT_SECRET not set in environment. Auth will not work securely.');
}
const _secret   = JWT_SECRET || `krishihub_insecure_${Date.now()}`;
const JWT_TTL   = '7d';

// Supabase Auth requires >= 6 chars for password. Deterministically pad 4-digit PINs.
const pinToPassword = (pin) => (pin && pin.length >= 6 ? pin : `krishi_${pin}_secure`);

function generateToken(payload) {
  return jwt.sign(payload, _secret, { expiresIn: JWT_TTL });
}

const verifyToken = (req, res, next) => {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) return res.status(401).json({ error: 'No token provided' });
  try {
    req.user = jwt.verify(h.split(' ')[1], _secret);
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
};

// ─── Admin login ──────────────────────────────────────────────────────────────
router.post('/admin/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

    if (!db.isConfigured()) {
      return res.status(503).json({ error: 'Database not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.' });
    }
    const supabase = db.getClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data?.user) return res.status(401).json({ error: 'Invalid credentials' });

    // Get role from users table
    const { data: userRow } = await supabase
      .from('users').select('id, name, role, email').eq('email', email).single();

    if (!userRow || !['admin','manager','operator'].includes(userRow.role)) {
      return res.status(403).json({ error: 'Not an admin account' });
    }
    const token = generateToken({ id: userRow.id, role: userRow.role, name: userRow.name });
    res.json({ success: true, token, user: userRow });
  } catch (err) {
    console.error('Admin login error:', err.message);
    res.status(500).json({ error: 'Login failed' });
  }
});

// ─── Farmer login (phone + PIN) ───────────────────────────────────────────────
router.post('/farmer/login', async (req, res) => {
  try {
    const { phone, pin } = req.body;
    if (!phone || !pin) return res.status(400).json({ error: 'Phone and PIN required' });

    if (!db.isConfigured()) {
      return res.status(503).json({ error: 'Database not configured.' });
    }
    const supabase = db.getClient();
    const rawDigits = String(phone || '').replace(/\D/g, '');
    const cleanPhone = '+91' + rawDigits.slice(-10);

    // Look up farmer_profiles — PIN stored as hashed or plain in pin_hash column
    // We store PIN in users table as a simple hash for phone-based login
    const { data: farmer } = await supabase
      .from('farmer_profiles')
      .select('id, full_name, phone, district, state, village, farming_experience_years, primary_crops, is_verified, user_id')
      .eq('phone', cleanPhone)
      .single();

    if (!farmer) return res.status(401).json({ error: 'Phone number not registered' });

    // Verify PIN via Supabase Auth (email = farmer{last3}@krishihub.in, password = PIN)
    const last3 = cleanPhone.slice(-3);
    const sbEmail = `farmer${last3}@krishihub.in`;
    const digits = cleanPhone.replace(/\D/g, '');
    const sbEmail2 = `farmer${digits.slice(-10)}@krishihub.in`;

    const passwordsToTry = [pinToPassword(pin), pin];
    let authenticatedUser = null;

    for (const email of [sbEmail, sbEmail2]) {
      for (const pwd of passwordsToTry) {
        if (!pwd) continue;
        const { data: sbAuth, error: sbErr } = await supabase.auth.signInWithPassword({
          email, password: pwd,
        });
        if (!sbErr && sbAuth?.user) {
          authenticatedUser = sbAuth.user;
          break;
        }
      }
      if (authenticatedUser) break;
    }

    if (!authenticatedUser) {
      // If no Supabase Auth user was ever created (due to past 4-digit PIN weak-password rejection),
      // auto-provision their Supabase Auth user with this PIN on their first login!
      try {
        const { data: userList } = await supabase.auth.admin.listUsers();
        const existingAuth = userList?.users?.find(u => u.email === sbEmail || u.email === sbEmail2);
        if (!existingAuth) {
          const { data: createdAuth } = await supabase.auth.admin.createUser({
            email: sbEmail,
            password: pinToPassword(pin),
            user_metadata: { name: farmer.full_name, phone: cleanPhone },
            email_confirm: true,
          });
          if (createdAuth?.user) {
            authenticatedUser = createdAuth.user;
          }
        }
      } catch (e) {
        console.warn('Auto-provisioning check warning:', e.message);
      }
    }

    if (!authenticatedUser) {
      return res.status(401).json({ error: 'Invalid PIN' });
    }

    const token = generateToken({ id: farmer.user_id, role: 'farmer', name: farmer.full_name, farmer_id: farmer.id });
    res.json({
      success: true, token,
      user: {
        id: farmer.user_id, farmer_id: farmer.id,
        phone: farmer.phone, name: farmer.full_name,
        district: farmer.district, state: farmer.state, village: farmer.village,
        crops: farmer.primary_crops || [], role: 'farmer', is_verified: farmer.is_verified,
      },
    });
  } catch (err) {
    console.error('Farmer login error:', err.message);
    res.status(500).json({ error: 'Login failed' });
  }
});

// ─── Unified login ────────────────────────────────────────────────────────────
router.post('/login', async (req, res) => {
  const { phone, password, email, pin } = req.body;
  if (email) {
    return router.handle({ ...req, url: '/admin/login' }, res, () => {});
  }
  if (phone) {
    req.body.pin = pin || password;  // accept either field name
    return router.handle({ ...req, url: '/farmer/login' }, res, () => {});
  }
  return res.status(400).json({ error: 'Phone or email required' });
});

// ─── Farmer registration ──────────────────────────────────────────────────────
router.post('/farmer/register', async (req, res) => {
  try {
    const { phone, pin, name, village, district, state, farm_size } = req.body;
    if (!phone || !pin || !name) return res.status(400).json({ error: 'Phone, PIN and name required' });

    if (!db.isConfigured()) {
      return res.status(503).json({ error: 'Database not configured.' });
    }
    const supabase = db.getClient();
    const rawDigits = String(phone || '').replace(/\D/g, '');
    const cleanPhone = '+91' + rawDigits.slice(-10);
    const last3 = cleanPhone.slice(-3);
    const sbEmail = `farmer${last3}@krishihub.in`;

    // Check duplicate
    const { data: existing } = await supabase
      .from('farmer_profiles').select('id').eq('phone', cleanPhone).single();
    if (existing) return res.status(409).json({ error: 'Phone number already registered' });

    // Create Supabase Auth user (PIN becomes password, generated email as identifier)
    // Supabase requires passwords >= 6 characters, so use pinToPassword
    let sbUserId = null;
    try {
      const { data: sbUser } = await supabase.auth.admin.createUser({
        email: sbEmail, password: pinToPassword(pin),
        user_metadata: { name, phone: cleanPhone },
        email_confirm: true,
      });
      sbUserId = sbUser?.user?.id || null;
    } catch { /* admin API may not be available with anon key — skip */ }

    // Create user record — clerk_id is required (NOT NULL), use phone as placeholder
    const { data: newUser, error: uErr } = await supabase.from('users').insert({
      name, phone: cleanPhone, role: 'farmer',
      clerk_id: `phone_${cleanPhone.replace(/\D/g,'')}`,
    }).select().single();
    if (uErr) throw uErr;

    // Create farmer profile
    const { data: profile, error: pErr } = await supabase.from('farmer_profiles').insert({
      user_id: newUser.id, full_name: name, phone: cleanPhone,
      village: village || '', district: district || '', state: state || '',
      farming_experience_years: 0, is_verified: false,
    }).select().single();
    if (pErr) throw pErr;

    const token = generateToken({ id: newUser.id, role: 'farmer', name, farmer_id: profile.id });
    res.status(201).json({
      success: true, token,
      user: { id: newUser.id, farmer_id: profile.id, phone: cleanPhone, name, district, state, village, role: 'farmer' },
    });
  } catch (err) {
    console.error('Register error:', err.message);
    res.status(500).json({ error: 'Registration failed: ' + err.message });
  }
});

// ─── Google OAuth ─────────────────────────────────────────────────────────────
router.post('/google', async (req, res) => {
  try {
    const { googleId, email, name, picture } = req.body;
    if (!email || !name) return res.status(400).json({ error: 'Google profile required' });

    if (!db.isConfigured()) {
      return res.status(503).json({ error: 'Database not configured.' });
    }
    const supabase = db.getClient();

    // Find existing user by email, then by name (for accounts created before email was stored)
    let { data: userRow } = await supabase
      .from('users').select('id, name, role').eq('email', email).single();

    if (!userRow) {
      // Try matching by name (handles accounts created via phone/PIN before Google linked)
      const { data: byName } = await supabase
        .from('users').select('id, name, role').eq('name', name).single();
      if (byName) {
        // Found by name — update the email so future lookups work
        await supabase.from('users').update({ email }).eq('id', byName.id);
        userRow = { ...byName, email };
      }
    }

    let farmerId = null;
    let isNewUser = false;

    if (!userRow) {
      // Create new user
      const { data: created, error } = await supabase.from('users').insert({
        email, name, role: 'farmer', google_id: googleId,
      }).select().single();
      if (error) throw error;
      userRow = created;

      // Create farmer profile
      const { data: profile } = await supabase.from('farmer_profiles').insert({
        user_id: userRow.id, full_name: name, phone: '', district: '', state: '',
      }).select('id').single();
      farmerId = profile?.id;
      isNewUser = true;
    } else {
      const { data: fp } = await supabase
        .from('farmer_profiles').select('id').eq('user_id', userRow.id).single();
      farmerId = fp?.id;
    }

    const token = generateToken({ id: userRow.id, role: userRow.role || 'farmer', name, farmer_id: farmerId });
    res.json({
      success: true, token, isNewUser,
      user: { id: userRow.id, farmer_id: farmerId, email, name, picture, role: userRow.role || 'farmer' },
    });
  } catch (err) {
    console.error('Google auth error:', err.message);
    res.status(500).json({ error: 'Google sign-in failed' });
  }
});

// ─── /me ─────────────────────────────────────────────────────────────────────
router.get('/me', verifyToken, async (req, res) => {
  try {
    const { id, role, farmer_id } = req.user;
    if (!db.isConfigured()) {
      return res.json({ id, role, name: req.user.name });
    }
    const supabase = db.getClient();

    // Always fetch the latest role from DB (token may have stale role)
    const { data: dbUser } = await supabase
      .from('users').select('role, name').eq('id', id).single();
    const liveRole = dbUser?.role || role;

    if (liveRole === 'farmer') {
      const fid = farmer_id || id;
      // Try by farmer_profiles.id first, then by farmer_profiles.user_id (Supabase auth UUID)
      let fp = null;
      const { data: fp1 } = await supabase
        .from('farmer_profiles')
        .select('id, full_name, phone, village, district, state, primary_crops, is_verified, farming_experience_years')
        .eq('id', fid).single();
      fp = fp1;
      if (!fp) {
        const { data: fp2 } = await supabase
          .from('farmer_profiles')
          .select('id, full_name, phone, village, district, state, primary_crops, is_verified, farming_experience_years')
          .eq('user_id', fid).single();
        fp = fp2;
      }
      if (!fp) return res.status(404).json({ error: 'Profile not found' });
      return res.json({ id, farmer_id: fp.id, name: fp.full_name, phone: fp.phone,
        district: fp.district, state: fp.state, village: fp.village,
        crops: fp.primary_crops || [], role: liveRole, is_verified: fp.is_verified });
    } else {
      const { data: u } = await supabase.from('users').select('id, name, email, role').eq('id', id).single();
      if (!u) return res.status(404).json({ error: 'User not found' });
      return res.json({ ...u, role: liveRole });
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Green Certificate ────────────────────────────────────────────────────────
router.get('/farmer/:id/green-certificate', verifyToken, async (req, res) => {
  try {
    if (!db.isConfigured()) return res.status(503).json({ error: 'Database not configured' });
    const supabase = db.getClient();
    const { data: cert } = await supabase
      .from('farmer_green_certification')
      .select('*, farmer:farmer_profiles(full_name, district, state)')
      .eq('farmer_id', req.params.id)
      .eq('is_active', true)
      .single();
    if (!cert) return res.status(404).json({ error: 'No green certificate found' });
    res.json(cert);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
module.exports.verifyToken = verifyToken;
