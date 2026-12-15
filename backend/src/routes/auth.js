const express = require('express');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { getDb } = require('../db/database');
const { findDistrict } = require('../data/bangladeshDistricts');
const { signToken, sanitizeUser, authenticate } = require('../middleware/auth');

const router = express.Router();

router.post('/register', (req, res) => {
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
  if (!['candidate', 'recruiter'].includes(role)) {
    return res.status(400).json({ error: 'role must be candidate or recruiter' });
  }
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
    .prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)')
    .get(normalizedEmail);
  if (existing) {
    return res.status(409).json({
      error: 'An account with this email already exists. Please login instead.',
    });
  }

  const now = new Date().toISOString();
  const userId = crypto.randomUUID();
  const passwordHash = bcrypt.hashSync(String(password), 10);

  const planTier = role === 'candidate' ? 'FREE_CANDIDATE' : 'PAY_PER_CHECK';
  const verificationQuota = role === 'candidate' ? 999 : 10;
  const apiKeyPreview =
    role === 'recruiter' ? `jv_live_${crypto.randomBytes(6).toString('hex')}` : null;

  let profile = null;
  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO users (
        id, email, password_hash, full_name, role, phone,
        organization_name, organization_type, plan_tier,
        verification_credits_used, verification_quota, api_key_preview,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
    `).run(
      userId,
      normalizedEmail,
      passwordHash,
      cleanFullName,
      role,
      String(phone).trim(),
      role === 'recruiter' ? String(organizationName || `${cleanFullName} Organization`).trim() : null,
      role === 'recruiter' ? String(organizationType || 'Company').trim() : null,
      planTier,
      verificationQuota,
      apiKeyPreview,
      now,
      now
    );

    if (role === 'candidate') {
      const matchedDistrict = findDistrict(district) || findDistrict('Dhaka');
      const profileId = crypto.randomUUID();
      const defaultNid = String(nidNumber || '1998269104512').replace(/\D/g, '') || '1998269104512';
      const defaultDob = dateOfBirth || '1998-05-14';
      db.prepare(`
        INSERT INTO candidate_profiles (
          id, user_id, full_name, nid_number, date_of_birth, phone,
          division, district, address, headline, target_sector,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        profileId,
        userId,
        cleanFullName,
        defaultNid,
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
      profile = db.prepare('SELECT * FROM candidate_profiles WHERE id = ?').get(profileId);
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

router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const db = getDb();
  const user = db
    .prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)')
    .get(normalizedEmail);

  if (!user || !user.password_hash || !bcrypt.compareSync(String(password), user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  let profile = null;
  if (user.role === 'candidate') {
    profile = db.prepare('SELECT * FROM candidate_profiles WHERE user_id = ?').get(user.id);
  }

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
    profile = db.prepare('SELECT * FROM candidate_profiles WHERE user_id = ?').get(req.user.id);
  }
  return res.json({
    user: req.user,
    profile,
  });
});

router.get('/demo-accounts', (_req, res) => {
  const db = getDb();
  const users = db
    .prepare(`
      SELECT u.id, u.email, u.full_name, u.role, u.organization_name, u.organization_type, u.plan_tier,
             cp.district, cp.division,
             (SELECT v.status FROM verifications v WHERE v.candidate_user_id = u.id ORDER BY v.created_at DESC LIMIT 1) AS latest_status
      FROM users u
      LEFT JOIN candidate_profiles cp ON cp.user_id = u.id
      WHERE LOWER(u.email) LIKE '%@%demo.jobverify.bd'
      ORDER BY u.role DESC, u.created_at ASC
    `)
    .all();

  return res.json({
    demoPasswordHint: 'Demo@1234',
    accounts: users,
  });
});

module.exports = router;
