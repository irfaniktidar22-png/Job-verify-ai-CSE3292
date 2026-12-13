const express = require('express');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { getDb } = require('../db/database');
const { findDistrict } = require('../data/bangladeshDistricts');
const { authenticate, requireRole, sanitizeUser } = require('../middleware/auth');
const { STATUS, recordAuditLog } = require('../services/stateMachine');
const { hydrateVerification } = require('../services/pipelineService');

const router = express.Router();

const MONETIZATION_PLANS = [
  {
    id: 'FREE_CANDIDATE',
    audience: 'Job Seekers (18–45)',
    name: 'Verified Citizen Profile',
    priceBdt: '৳0',
    billingCycle: 'Free Forever',
    quota: 'Unlimited Reusable Profile',
    highlight: '100% Free for all Bangladeshi candidates across 64 districts',
    features: [
      'Reusable Verified Digital Profile & QR Badge',
      'NID, SSC/HSC, University Degree & Experience OCR',
      'Live verification progress & fraud-shield alerts',
      'Downloadable & printable SHA-256 verification report',
    ],
  },
  {
    id: 'PAY_PER_CHECK',
    audience: 'SMEs, Startups & Hiring Agencies',
    name: 'Micro-Fee Per Verification',
    priceBdt: '৳99',
    billingCycle: 'Per Candidate Check',
    quota: 25,
    highlight: 'Zero monthly commitment — pay only when verifying an applicant',
    features: [
      'Full AI OCR + 8-point Fraud & Tampering Check',
      'Cross-document NID & certificate validation',
      'SHA-256 tamper-proof report + QR audit certificate',
      'Instant reusable profile lookup across 64 districts',
    ],
  },
  {
    id: 'B2B_STARTER_MONTHLY',
    audience: 'Factories, Local Firms & Agencies',
    name: 'B2B Starter Monthly',
    priceBdt: '৳2,999',
    billingCycle: 'Per Month (or ৳29,990/yr — 2 months free)',
    quota: 45,
    highlight: '৳66 per check effective cost for recurring monthly hiring',
    features: [
      '45 candidate verifications / month',
      'Priority OCR & EXIF metadata forensics',
      'Recruiter team portal with status filters',
      'Printable compliance dossiers for HR audits',
    ],
  },
  {
    id: 'B2B_GROWTH_MONTHLY',
    audience: 'Banks, Corporates, RMG & NGOs',
    name: 'B2B Growth / Annual',
    priceBdt: '৳9,999',
    billingCycle: 'Per Month (or ৳99,990/yr)',
    quota: 250,
    highlight: 'Built for high-volume banks, BGMEA factories & national NGOs',
    features: [
      '250 candidate verifications / month across 64 districts',
      'Custom organization compliance remarks & audit exports',
      'Duplicate NID/certificate cross-applicant fraud ring shield',
      'Dedicated Bangladeshi compliance SLA & webhook alerts',
    ],
  },
  {
    id: 'ENTERPRISE_API',
    audience: 'Commercial Banks, BGMEA, Job Portals & Govt',
    name: 'Enterprise API & Partnership',
    priceBdt: 'Custom B2B',
    billingCycle: 'Annual Contract / Volume SLA',
    quota: 10000,
    highlight: 'Direct REST API, webhooks & HRMS/ERP integration preview',
    features: [
      'REST API (`POST /api/v1/verifications/verify`) & Sandbox Keys',
      'Real-time Webhooks (`verification.verified`, `verification.flagged`)',
      'Pluggable Porichoy / Election Commission / University Board connectors',
      'On-premise / S3-compatible isolated document storage',
    ],
  },
];

router.get('/plans-catalog', (_req, res) => {
  return res.json({ plans: MONETIZATION_PLANS });
});

router.use(authenticate, requireRole('recruiter'));

router.get('/dashboard', (req, res) => {
  const db = getDb();
  const { status, district, division, riskLevel, search } = req.query;

  const allVerifications = db
    .prepare(`
      SELECT v.id, v.status, v.district, v.division, v.risk_level, v.risk_score,
             v.verification_token, v.organization_name, v.target_role, v.request_source,
             v.submitted_at, v.verified_at, v.updated_at,
             cp.full_name, cp.nid_number, cp.headline, cp.highest_education, cp.institution_name,
             u.email AS candidate_email,
             (SELECT COUNT(*) FROM documents d WHERE d.verification_id = v.id) AS document_count
      FROM verifications v
      JOIN candidate_profiles cp ON cp.id = v.candidate_profile_id
      JOIN users u ON u.id = v.candidate_user_id
      ORDER BY v.updated_at DESC
    `)
    .all();

  const stats = {
    total: allVerifications.length,
    pending: allVerifications.filter((v) => v.status === STATUS.PENDING).length,
    underReview: allVerifications.filter((v) => v.status === STATUS.UNDER_REVIEW).length,
    verified: allVerifications.filter((v) => v.status === STATUS.VERIFIED).length,
    flagged: allVerifications.filter((v) => v.status === STATUS.FLAGGED).length,
    rejected: allVerifications.filter((v) => v.status === STATUS.REJECTED).length,
    districtsCovered: new Set(allVerifications.map((v) => v.district)).size,
    divisionsCovered: new Set(allVerifications.map((v) => v.division)).size,
  };

  let filtered = allVerifications;
  if (status && status !== 'ALL') {
    filtered = filtered.filter((v) => v.status === status);
  }
  if (district && district !== 'ALL') {
    filtered = filtered.filter((v) => v.district.toLowerCase() === String(district).toLowerCase());
  }
  if (division && division !== 'ALL') {
    filtered = filtered.filter((v) => v.division.toLowerCase() === String(division).toLowerCase());
  }
  if (riskLevel && riskLevel !== 'ALL') {
    filtered = filtered.filter((v) => v.risk_level === riskLevel);
  }
  if (search && String(search).trim()) {
    const q = String(search).trim().toLowerCase();
    filtered = filtered.filter(
      (v) =>
        (v.full_name || '').toLowerCase().includes(q) ||
        (v.candidate_email || '').toLowerCase().includes(q) ||
        (v.verification_token || '').toLowerCase().includes(q) ||
        (v.district || '').toLowerCase().includes(q) ||
        (v.target_role || '').toLowerCase().includes(q) ||
        (v.organization_name || '').toLowerCase().includes(q) ||
        (v.nid_number || '').includes(q)
    );
  }

  const sanitizedList = filtered.map((row) => ({
    ...row,
    nid_masked: `${row.nid_number.slice(0, 4)}****${row.nid_number.slice(-3)}`,
    nid_number: undefined,
  }));

  const currentPlan =
    MONETIZATION_PLANS.find((p) => p.id === req.user.plan_tier) || MONETIZATION_PLANS[1];

  return res.json({
    recruiter: req.user,
    currentPlan,
    plans: MONETIZATION_PLANS,
    stats,
    verifications: sanitizedList,
  });
});

router.post('/requests', (req, res) => {
  const {
    candidateEmail,
    candidateName,
    nidNumber,
    dateOfBirth = '1997-04-12',
    phone = '+8801711000000',
    district = 'Dhaka',
    targetRole = 'Operations & Compliance Executive',
  } = req.body || {};

  if (!candidateEmail && !nidNumber) {
    return res.status(400).json({
      error: 'Provide candidateEmail or nidNumber to request verification',
    });
  }

  const db = getDb();
  let candidateUser = null;
  let profile = null;

  if (candidateEmail) {
    candidateUser = db
      .prepare("SELECT * FROM users WHERE email = ? AND role = 'candidate'")
      .get(String(candidateEmail).trim().toLowerCase());
    if (candidateUser) {
      profile = db
        .prepare('SELECT * FROM candidate_profiles WHERE user_id = ?')
        .get(candidateUser.id);
    }
  }

  if (!profile && nidNumber) {
    const cleanNid = String(nidNumber).replace(/\D/g, '');
    profile = db.prepare('SELECT * FROM candidate_profiles WHERE nid_number = ?').get(cleanNid);
    if (profile) {
      candidateUser = db.prepare('SELECT * FROM users WHERE id = ?').get(profile.user_id);
    }
  }

  const now = new Date().toISOString();

  // If candidate does not exist yet, create a free invited candidate profile cleanly
  if (!candidateUser || !profile) {
    if (!candidateName || !candidateEmail) {
      return res.status(404).json({
        error:
          'No existing candidate matched. Provide candidateName and candidateEmail to invite and initiate a new verification request.',
      });
    }

    const matchedDistrict = findDistrict(district);
    if (!matchedDistrict) {
      return res.status(400).json({ error: `Invalid district "${district}"` });
    }

    const cleanNid = String(nidNumber || '1997269012345').replace(/\D/g, '');
    if (![10, 13, 17].includes(cleanNid.length)) {
      return res.status(400).json({
        error: 'Bangladeshi NID must be 10, 13, or 17 digits.',
      });
    }

    const newUserId = crypto.randomUUID();
    const newProfileId = crypto.randomUUID();
    const passwordHash = bcrypt.hashSync('Demo@1234', 10);

    db.prepare(`
      INSERT INTO users (
        id, email, password_hash, full_name, role, phone,
        plan_tier, verification_credits_used, verification_quota,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'candidate', ?, 'FREE_CANDIDATE', 0, 999, ?, ?)
    `).run(
      newUserId,
      String(candidateEmail).trim().toLowerCase(),
      passwordHash,
      String(candidateName).trim(),
      String(phone).trim(),
      now,
      now
    );

    db.prepare(`
      INSERT INTO candidate_profiles (
        id, user_id, full_name, nid_number, date_of_birth, phone,
        division, district, address, headline, target_sector,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      newProfileId,
      newUserId,
      String(candidateName).trim(),
      cleanNid,
      String(dateOfBirth).trim(),
      String(phone).trim(),
      matchedDistrict.division,
      matchedDistrict.name,
      `${matchedDistrict.name}, Bangladesh`,
      String(targetRole).trim(),
      'Corporate & Banking',
      now,
      now
    );

    candidateUser = db.prepare('SELECT * FROM users WHERE id = ?').get(newUserId);
    profile = db.prepare('SELECT * FROM candidate_profiles WHERE id = ?').get(newProfileId);
  }

  const verificationId = crypto.randomUUID();
  db.prepare(`
    INSERT INTO verifications (
      id, candidate_user_id, candidate_profile_id,
      requested_by_user_id, request_source, organization_name, target_role,
      district, division, status, risk_score, risk_level,
      submitted_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'RECRUITER_REQUEST', ?, ?, ?, ?, 'PENDING', 0, 'LOW', ?, ?, ?)
  `).run(
    verificationId,
    candidateUser.id,
    profile.id,
    req.user.organization_name || req.user.full_name,
    String(targetRole).trim(),
    profile.district,
    profile.division,
    now,
    now,
    now
  );

  db.prepare(
    'UPDATE users SET verification_credits_used = verification_credits_used + 1, updated_at = ? WHERE id = ?'
  ).run(now, req.user.id);

  recordAuditLog(db, {
    verificationId,
    fromStatus: null,
    toStatus: STATUS.PENDING,
    actorId: req.user.id,
    actorRole: 'recruiter',
    actorName: req.user.organization_name || req.user.full_name,
    actionType: 'CREATED',
    reason: `Organization verification requested by ${req.user.organization_name || req.user.full_name} for role: ${targetRole}`,
    createdAt: now,
  });

  return res.status(201).json({
    verification: hydrateVerification(db, verificationId, { includeFullNid: false }),
  });
});

router.post('/plan', (req, res) => {
  const { planTier } = req.body || {};
  const plan = MONETIZATION_PLANS.find((p) => p.id === planTier && p.id !== 'FREE_CANDIDATE');
  if (!plan) {
    return res.status(400).json({ error: 'Invalid organization planTier selected' });
  }

  const db = getDb();
  const now = new Date().toISOString();
  const apiKey =
    req.user.api_key_preview || `jv_live_${crypto.randomBytes(6).toString('hex')}`;

  db.prepare(`
    UPDATE users
    SET plan_tier = ?, verification_quota = ?, api_key_preview = ?, updated_at = ?
    WHERE id = ?
  `).run(plan.id, Number(plan.quota || 25), apiKey, now, req.user.id);

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  return res.json({
    user: sanitizeUser(updated),
    currentPlan: plan,
  });
});

module.exports = router;
