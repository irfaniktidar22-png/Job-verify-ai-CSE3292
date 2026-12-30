const express = require('express');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const env = require('../config/env');
const { getDb } = require('../db/database');
const { findDistrict } = require('../data/bangladeshDistricts');
const { encryptPii, decryptPii, computeNidBlindIndex, maskNid } = require('../config/crypto');
const { signToken, sanitizeUser, authenticate } = require('../middleware/auth');
const { validateSelfRegistrationRole } = require('../middleware/rbac');
const { createRateLimiter } = require('../middleware/rateLimit');
const { appendSqliteAuditLog } = require('../services/auditService');

const router = express.Router();

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: env.nodeEnv === 'production' ? 20 : 200,
  message: 'Too many authentication attempts. Please try again later.',
});

function hydrateOwnerProfile(profile) {
  if (!profile) return null;
  let plainNid = profile.nid_number;
  if (profile.nid_encrypted) {
    try {
      plainNid = decryptPii(profile.nid_encrypted);
    } catch {
      plainNid = profile.nid_number;
    }
  }
  return {
    ...profile,
    nid_encrypted: undefined,
    nid_hmac: undefined,
    nid_number: plainNid,
    nid_masked: profile.nid_masked || maskNid(plainNid),
  };
}

router.post('/register', authLimiter, (req, res) => {
  const {
    email,
    password,
    fullName,
    role = 'candidate',
    phone = '',
    organizationName = '',
    organizationType = '',
    nidNumber = '',
    dateOfBirth = '',
    district = 'Dhaka',
  } = req.body || {};

  if (!email || !password || !fullName) {
    return res.status(400).json({ error: 'Email, password, and full name are required' });
  }

  const roleCheck = validateSelfRegistrationRole(role);
  if (!roleCheck.allowed) {
    return res.status(403).json({ error: roleCheck.error });
  }
  const cleanRole = roleCheck.role;

  if (String(password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  const db = getDb();
  const normalizedEmail = String(email).trim().toLowerCase();
  const cleanFullName = String(fullName).trim();
  if (!normalizedEmail || !cleanFullName) {
    return res.status(400).json({ error: 'Valid email and full name are required' });
  }

  const existing = db
    .prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)')
    .get(normalizedEmail);

  // Allow claiming a recruiter-invited candidate account (PENDING_CLAIM) via registration
  const isClaimingInvitedAccount =
    existing && existing.role === 'candidate' && existing.account_status === 'PENDING_CLAIM' && cleanRole === 'candidate';

  if (existing && !isClaimingInvitedAccount) {
    return res.status(409).json({
      error: 'An account with this email already exists. Please login instead.',
    });
  }

  let cleanNid = '';
  if (cleanRole === 'candidate') {
    cleanNid = String(nidNumber || '1998269104512').replace(/\D/g, '') || '1998269104512';
    if (![10, 13, 17].includes(cleanNid.length)) {
      return res.status(400).json({
        error: 'Bangladeshi NID must be 10 (Smart NID), 13, or 17 digits.',
      });
    }
  }

  const now = new Date().toISOString();
  const passwordHash = bcrypt.hashSync(String(password), 10);
  let userId = existing?.id || crypto.randomUUID();
  let profile = null;

  db.exec('BEGIN');
  try {
    if (isClaimingInvitedAccount) {
      const matchedDistrict = findDistrict(district) || findDistrict('Dhaka');
      const defaultDob = dateOfBirth || '1998-05-14';
      const nidEncrypted = encryptPii(cleanNid);
      const nidHmac = computeNidBlindIndex(cleanNid);
      const nidMasked = maskNid(cleanNid);

      db.prepare(`
        UPDATE users
        SET password_hash = ?, full_name = ?, phone = ?, account_status = 'ACTIVE', updated_at = ?
        WHERE id = ?
      `).run(passwordHash, cleanFullName, String(phone).trim(), now, userId);

      db.prepare(`
        UPDATE candidate_profiles
        SET full_name = ?, nid_number = ?, nid_encrypted = ?, nid_hmac = ?, nid_masked = ?,
            date_of_birth = ?, phone = ?, division = ?, district = ?, updated_at = ?
        WHERE user_id = ?
      `).run(
        cleanFullName,
        nidMasked,
        nidEncrypted,
        nidHmac,
        nidMasked,
        defaultDob,
        String(phone || '+8801700000000').trim(),
        matchedDistrict.division,
        matchedDistrict.name,
        now,
        userId
      );

      profile = hydrateOwnerProfile(
        db.prepare('SELECT * FROM candidate_profiles WHERE user_id = ?').get(userId)
      );

      appendSqliteAuditLog(db, {
        actorId: userId,
        actorRole: 'candidate',
        actorName: cleanFullName,
        actionType: 'INVITED_ACCOUNT_CLAIMED',
        targetType: 'user',
        targetId: userId,
        reason: `Candidate claimed recruiter-invited account (${normalizedEmail})`,
        createdAt: now,
      });
    } else {
      const planTier = cleanRole === 'candidate' ? 'FREE_CANDIDATE' : 'PAY_PER_CHECK';
      const verificationQuota = cleanRole === 'candidate' ? 999 : 25;
      const apiKeyPreview =
        cleanRole === 'recruiter' ? `jv_live_${crypto.randomBytes(6).toString('hex')}` : null;

      db.prepare(`
        INSERT INTO users (
          id, email, password_hash, full_name, role, account_status, phone,
          organization_name, organization_type, plan_tier,
          verification_credits_used, verification_quota, api_key_preview,
          is_test_data, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?, 0, ?, ?, 0, ?, ?)
      `).run(
        userId,
        normalizedEmail,
        passwordHash,
        cleanFullName,
        cleanRole,
        String(phone).trim(),
        cleanRole === 'recruiter'
          ? String(organizationName || `${cleanFullName} Organization`).trim()
          : null,
        cleanRole === 'recruiter' ? String(organizationType || 'Company').trim() : null,
        planTier,
        verificationQuota,
        apiKeyPreview,
        now,
        now
      );

      if (cleanRole === 'candidate') {
        const matchedDistrict = findDistrict(district) || findDistrict('Dhaka');
        const profileId = crypto.randomUUID();
        const defaultDob = dateOfBirth || '1998-05-14';
        const nidEncrypted = encryptPii(cleanNid);
        const nidHmac = computeNidBlindIndex(cleanNid);
        const nidMasked = maskNid(cleanNid);

        db.prepare(`
          INSERT INTO candidate_profiles (
            id, user_id, full_name, nid_number, nid_encrypted, nid_hmac, nid_masked,
            date_of_birth, phone, division, district, address, headline, target_sector,
            is_test_data, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
        `).run(
          profileId,
          userId,
          cleanFullName,
          nidMasked,
          nidEncrypted,
          nidHmac,
          nidMasked,
          defaultDob,
          String(phone || '+8801700000000').trim(),
          matchedDistrict.division,
          matchedDistrict.name,
          `${matchedDistrict.name}, Bangladesh`,
          'Job Seeker',
          'IT & Software',
          now,
          now
        );
        profile = hydrateOwnerProfile(
          db.prepare('SELECT * FROM candidate_profiles WHERE id = ?').get(profileId)
        );
      }

      appendSqliteAuditLog(db, {
        actorId: userId,
        actorRole: cleanRole,
        actorName: cleanFullName,
        actionType: 'AUTH_REGISTERED',
        targetType: 'user',
        targetId: userId,
        reason: `Registered new ${cleanRole} account (${normalizedEmail})`,
        createdAt: now,
      });
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  const token = signToken(user);

  return res.status(201).json({
    token,
    user: sanitizeUser(user),
    profile,
  });
});

router.post('/login', authLimiter, (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const db = getDb();
  const user = db
    .prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)')
    .get(normalizedEmail);

  if (user && user.account_status === 'PENDING_CLAIM') {
    return res.status(403).json({
      error: 'This invited account has not been activated yet. Please register with this email to claim it.',
    });
  }

  if (!user || !user.password_hash || !bcrypt.compareSync(String(password), user.password_hash)) {
    appendSqliteAuditLog(db, {
      actorId: user?.id || null,
      actorRole: user?.role || 'anonymous',
      actorName: normalizedEmail,
      actionType: 'AUTH_LOGIN_FAILED',
      targetType: 'user',
      targetId: user?.id || normalizedEmail,
      reason: 'Invalid email or password',
    });
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  if (user.account_status && user.account_status !== 'ACTIVE') {
    return res.status(403).json({
      error: `Account is ${user.account_status}. Please contact the platform administrator.`,
    });
  }

  let profile = null;
  if (user.role === 'candidate') {
    profile = hydrateOwnerProfile(
      db.prepare('SELECT * FROM candidate_profiles WHERE user_id = ?').get(user.id)
    );
  }

  appendSqliteAuditLog(db, {
    actorId: user.id,
    actorRole: user.role,
    actorName: user.organization_name || user.full_name,
    actionType: 'AUTH_LOGIN_SUCCESS',
    targetType: 'user',
    targetId: user.id,
    reason: `Successful ${user.role} login`,
  });

  const token = signToken(user);
  return res.json({
    token,
    user: sanitizeUser(user),
    profile,
  });
});

router.get('/me', authenticate, (req, res) => {
  const db = getDb();
  let profile = null;
  if (req.user.role === 'candidate') {
    profile = hydrateOwnerProfile(
      db.prepare('SELECT * FROM candidate_profiles WHERE user_id = ?').get(req.user.id)
    );
  }
  return res.json({
    user: req.user,
    profile,
  });
});

router.get('/demo-accounts', (_req, res) => {
  if (!env.enableDemoAccounts) {
    return res.status(404).json({ error: 'Demo accounts are disabled in production mode.' });
  }
  const db = getDb();
  const users = db
    .prepare(`
      SELECT u.id, u.email, u.full_name, u.role, u.organization_name, u.organization_type,
             u.plan_tier, u.is_test_data, cp.district, cp.division,
             (SELECT v.status FROM verifications v WHERE v.candidate_user_id = u.id ORDER BY v.created_at DESC LIMIT 1) AS latest_status
      FROM users u
      LEFT JOIN candidate_profiles cp ON cp.user_id = u.id
      WHERE u.is_test_data = 1 OR LOWER(u.email) LIKE '%@%demo.jobverify.bd'
      ORDER BY CASE u.role WHEN 'admin' THEN 1 WHEN 'recruiter' THEN 2 ELSE 3 END, u.created_at ASC
    `)
    .all();

  return res.json({
    isSyntheticDemoData: true,
    demoPasswordHint: 'Demo@1234',
    accounts: users,
  });
});

module.exports = router;
