const ROLES = Object.freeze({
  CANDIDATE: 'candidate',
  RECRUITER: 'recruiter',
  ADMIN: 'admin',
});

const SELF_REGISTRATION_ROLES = new Set([ROLES.CANDIDATE, ROLES.RECRUITER]);

/**
 * Enforce active account status and one of the allowed RBAC roles.
 */
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (req.user.account_status && req.user.account_status !== 'ACTIVE') {
      return res.status(403).json({
        error: `Account is ${req.user.account_status}. Contact an administrator.`,
      });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Forbidden: requires ${allowedRoles.join(' or ')} role`,
      });
    }
    return next();
  };
}

/**
 * Block self-registration for privileged roles such as 'admin'.
 */
function validateSelfRegistrationRole(role) {
  const normalized = String(role || ROLES.CANDIDATE).trim().toLowerCase();
  if (!SELF_REGISTRATION_ROLES.has(normalized)) {
    return {
      allowed: false,
      role: normalized,
      error: 'Self-registration is permitted only for candidate or recruiter accounts.',
    };
  }
  return { allowed: true, role: normalized, error: null };
}

module.exports = {
  ROLES,
  SELF_REGISTRATION_ROLES,
  requireRole,
  validateSelfRegistrationRole,
};
