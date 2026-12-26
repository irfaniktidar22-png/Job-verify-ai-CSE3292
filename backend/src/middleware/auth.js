const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { getDb } = require('../db/database');
const { requireRole } = require('./rbac');

function signToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      email: user.email,
      fullName: user.full_name,
      typ: 'access',
    },
    env.jwtSecret,
    { expiresIn: '24h' }
  );
}

/**
 * Issue a short-lived (60s) verification-scoped token solely for EventSource SSE streams
 * so long-lived access JWTs are never placed into URL query parameters.
 */
function signStreamToken({ userId, verificationId }) {
  return jwt.sign(
    {
      sub: userId,
      vid: verificationId,
      typ: 'sse',
    },
    env.jwtSecret,
    { expiresIn: '60s' }
  );
}

function sanitizeUser(user) {
  if (!user) return null;
  const { password_hash, ...safe } = user;
  return safe;
}

function authenticate(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const payload = jwt.verify(token, env.jwtSecret);
    if (payload.typ && payload.typ !== 'access') {
      return res.status(401).json({ error: 'Invalid access token type' });
    }
    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub);
    if (!user) {
      return res.status(401).json({ error: 'User account not found' });
    }
    if (user.account_status && user.account_status !== 'ACTIVE') {
      return res.status(403).json({
        error: `Account is ${user.account_status}. Contact platform administrator.`,
      });
    }
    req.user = sanitizeUser(user);
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

function authenticateStream(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const queryToken = req.query?.streamToken ? String(req.query.streamToken).trim() : null;
  const token = bearerToken || queryToken;

  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const payload = jwt.verify(token, env.jwtSecret);
    if (queryToken && (payload.typ !== 'sse' || payload.vid !== req.params.id)) {
      return res.status(403).json({ error: 'Invalid stream token scope' });
    }
    if (bearerToken && payload.typ && payload.typ !== 'access') {
      return res.status(401).json({ error: 'Invalid access token type' });
    }
    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub);
    if (!user || (user.account_status && user.account_status !== 'ACTIVE')) {
      return res.status(403).json({ error: 'User account inactive or not found' });
    }
    req.user = sanitizeUser(user);
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired stream token' });
  }
}

module.exports = {
  signToken,
  signStreamToken,
  sanitizeUser,
  authenticate,
  authenticateStream,
  requireRole,
};
