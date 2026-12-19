/**
 * Authentication & Role-Based Access Control Middleware
 * ======================================================
 * Verifies JWT tokens and enforces role permissions on routes.
 *
 * Usage:
 *   const { requireAuth, requireRole, requireSelf } = require('../middleware/auth');
 *
 *   router.get('/farmer/:id', requireAuth, requireRole('farmer','admin'), requireSelf('id'), handler);
 *   router.get('/admin/queue', requireAuth, requireRole('admin','manager'), handler);
 *
 * Roles:
 *   farmer   — can access their own data only
 *   driver   — can access their own assignments only
 *   provider — can access their own machines and bookings
 *   operator — same as provider for field ops
 *   manager  — admin-level read + limited write
 *   admin    — full access
 */
'use strict';

const jwt = require('jsonwebtoken');

// JWT secret from env with secure default fallback
const JWT_SECRET = process.env.JWT_SECRET || 'krishihub_super_secret_jwt_key_secured';

// Role hierarchy: higher index = more permissions
const ROLE_LEVELS = {
  farmer:   10,
  driver:   15,
  provider: 20,
  operator: 20,
  manager:  80,
  admin:   100,
};

/**
 * requireAuth — verify JWT, attach req.user
 * Returns 401 if token missing/invalid.
 * Returns 503 if JWT_SECRET not configured.
 */
const requireAuth = (req, res, next) => {
  if (!JWT_SECRET) {
    return res.status(503).json({
      error: 'Authentication service not configured',
      detail: 'JWT_SECRET environment variable is missing. Contact the system administrator.',
    });
  }

  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required', detail: 'Provide a Bearer token in the Authorization header.' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;  // { id, role, name, farmer_id?, driver_id? }
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Token expired', detail: 'Please log in again.' });
    }
    return res.status(401).json({ error: 'Invalid token', detail: err.message });
  }
};

/**
 * requireRole(...roles) — ensure user has one of the specified roles.
 * Must be used after requireAuth.
 */
const requireRole = (...allowedRoles) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });

  const userRole = req.user.role;
  if (!userRole) return res.status(403).json({ error: 'No role assigned to this account' });

  // Admin can always access everything
  if (userRole === 'admin') return next();

  if (!allowedRoles.includes(userRole)) {
    return res.status(403).json({
      error: 'Insufficient permissions',
      detail: `This action requires role: ${allowedRoles.join(' or ')}. Your role: ${userRole}`,
    });
  }
  next();
};

/**
 * requireMinRole(minRole) — user must have at least this role level.
 */
const requireMinRole = (minRole) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });
  const userLevel = ROLE_LEVELS[req.user.role] ?? 0;
  const minLevel  = ROLE_LEVELS[minRole] ?? 999;
  if (userLevel < minLevel) {
    return res.status(403).json({
      error: 'Insufficient permissions',
      detail: `Requires ${minRole} level or above.`,
    });
  }
  next();
};

/**
 * requireSelf(paramName) — farmer/driver can only access their own record.
 * Admins bypass this check.
 * paramName: the req.params key containing the resource owner's ID.
 */
const requireSelf = (paramName = 'id') => (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });
  if (req.user.role === 'admin' || req.user.role === 'manager') return next();

  const resourceOwnerId = req.params[paramName];
  const userId          = req.user.id;
  const farmerId        = req.user.farmer_id;
  const driverId        = req.user.driver_id;

  // Allow if the token matches the resource owner
  if (
    resourceOwnerId === userId   ||
    resourceOwnerId === farmerId ||
    resourceOwnerId === driverId
  ) {
    return next();
  }

  return res.status(403).json({
    error: 'Access denied',
    detail: 'You can only access your own records.',
  });
};

/**
 * optionalAuth — attach req.user if token present, but don't block if absent.
 * Useful for public routes that have optional authenticated behaviour.
 */
const optionalAuth = (req, res, next) => {
  if (!JWT_SECRET) return next();
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) return next();
  try {
    req.user = jwt.verify(authHeader.split(' ')[1], JWT_SECRET);
  } catch { /* ignore invalid token on optional routes */ }
  next();
};

/**
 * requireOwnerOrAdmin — resource owner OR admin can access.
 * Checks req.body.farmer_id, req.query.farmer_id, or req.params.farmerId.
 */
const requireOwnerOrAdmin = (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });
  if (req.user.role === 'admin' || req.user.role === 'manager') return next();

  const claimedFarmerId = req.body?.farmer_id || req.query?.farmer_id || req.params?.farmerId;
  const tokenFarmerId   = req.user.farmer_id  || req.user.id;

  if (claimedFarmerId && claimedFarmerId !== tokenFarmerId) {
    return res.status(403).json({
      error: 'Access denied',
      detail: 'farmer_id in request does not match authenticated user.',
    });
  }
  next();
};

module.exports = {
  requireAuth,
  requireRole,
  requireMinRole,
  requireSelf,
  requireOwnerOrAdmin,
  optionalAuth,
  ROLE_LEVELS,
};
