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
    },
    env.jwtSecret,
    { expiresIn: '24h' }
  );
}

function sanitizeUser(user) {
  if (!user) return null;
  const { password_hash, ...safe } = user;
  return safe;
}

function extractTokenFromRequest(req, allowQueryToken = false) {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (allowQueryToken && req.query?.token) {
    return String(req.query.token).trim();
  }
  return null;
}

function createAuthenticateMiddleware({ allowQueryToken = false } = {}) {
  return (req, res, next) => {
    const token = extractTokenFromRequest(req, allowQueryToken);
    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    try {
      const payload = jwt.verify(token, env.jwtSecret);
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
      req.authToken = token;
      return next();
    } catch {
      return res.status(401).json({ error: 'Invalid or expired authentication token' });
    }
  };
}

const authenticate = createAuthenticateMiddleware({ allowQueryToken: false });
const authenticateMediaOrStream = createAuthenticateMiddleware({ allowQueryToken: true });

module.exports = {
  signToken,
  sanitizeUser,
  authenticate,
  authenticateMediaOrStream,
  requireRole,
};
