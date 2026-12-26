const express = require('express');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { getDb } = require('../db/database');
const { findDistrict } = require('../data/bangladeshDistricts');
const { encryptPii, computeNidBlindIndex, maskNid } = require('../config/crypto');
const { authenticate, requireRole, sanitizeUser } = require('../middleware/auth');
const { STATUS, recordAuditLog } = require('../services/stateMachine');
const { hydrateVerification } = require('../services/pipelineService');
const { ensureConsentRequest } = require('../services/consentService');

const router = express.Router();

const SERVICE_PLANS = [
  {
    id: 'FREE_CANDIDATE',
    audience: 'Candidates / Job Seekers',
    name: 'Free Candidate Account',
    priceBdt: '৳0',
    billingCycle: 'Free',
    quota: 'Unlimited',
    highlight: 'Free for all job seekers across all 64 districts of Bangladesh',
    features: [
      'Save your verified profile and QR code',
      'Upload NID, SSC/HSC, university degree, and job letters',
      'See document check results in real time',
      'Download PDF verification report with SHA-256 hash',
    ],
  },
  {
    id: 'PAY_PER_CHECK',
    audience: 'Small Businesses & Startups',
    name: 'Pay Per Check',
    priceBdt: '৳99',
    billingCycle: 'Per Check',
    quota: 25,
    highlight: 'No monthly fee — pay only when you check a candidate',
    features: [
      'Tesseract OCR extraction and editing detection',
      'NID, certificate, and date consistency checks',
      'Consent-scoped candidate requests & PDF reports',
      'Works for candidates in all 64 districts',
    ],
  },
  {
    id: 'B2B_STARTER_MONTHLY',
    audience: 'Growing Teams & Local Companies',
    name: 'Monthly Starter Plan',
    priceBdt: '৳2,999',
    billingCycle: 'Per Month',
    quota: 45,
    highlight: 'Best for regular monthly hiring',
    features: [
      '45 candidate checks per month',
      'File metadata and duplicate document checks',
      'Recruiter dashboard with search and district filters',
      'Downloadable PDF verification reports',
    ],
  },
  {
    id: 'B2B_GROWTH_MONTHLY',
    audience: 'Banks, Factories & NGOs',
    name: 'Monthly Growth Plan',
    priceBdt: '৳9,999',
    billingCycle: 'Per Month',
    quota: 250,
    highlight: 'Built for organizations hiring across multiple districts',
    features: [
      '250 candidate checks per month',
      'Reviewer checklists, evidence submission & audit history',
      'Duplicate file warning across accounts',
      'Full 64-district summary view',
    ],
  },
  {
    id: 'ENTERPRISE_API',
    audience: 'Large Organizations',
    name: 'Organization Custom Plan',
    priceBdt: 'Custom',
    billingCycle: 'Yearly Plan',
    quota: 10000,
    highlight: 'High-volume verification quota for large HR departments',
    features: [
      'Up to 10,000 candidate checks',
      'Shareable QR, PDF & SHA-256 verification links',
      'Full activity history and JSON/PDF report export',
      'Consent-gated audit compliance',
    ],
  },
];

router.get('/plans-catalog', (_req, res) => {
  return res.json({ plans: SERVICE_PLANS });
});

router.use(authenticate, requireRole('recruiter'));

router.get('/dashboard', (req, res) => {
  const db = getDb();
  const { status, district, division, riskLevel, search } = req.query;

  // Scope recruiter view strictly to cases requested by this recruiter or with an active consent row
  const allVerifications = db
    .prepare(`
      SELECT v.id, v.status, v.district, v.division, v.risk_level, v.risk_score,
             v.verification_token, v.organization_name, v.target_role, v.request_source,
             v.is_test_data, v.submitted_at, v.verified_at, v.updated_at,
             cp.full_name, cp.nid_masked, cp.nid_number, cp.headline, cp.highest_education, cp.institution_name,
             u.email AS candidate_email,
             c.status AS consent_status, c.id AS consent_id,
             (SELECT COUNT(*) FROM documents d WHERE d.verification_id = v.id) AS document_count,
             (SELECT COUNT(*) FROM verification_evidence ve WHERE ve.verification_id = v.id AND ve.evidence_status = 'VERIFIED_BY_SOURCE') AS verified_evidence_count
      FROM verifications v
      JOIN candidate_profiles cp ON cp.id = v.candidate_profile_id
      JOIN users u ON u.id = v.candidate_user_id
      LEFT JOIN consents c ON c.verification_id = v.id AND c.recruiter_user_id = ?
      WHERE c.recruiter_user_id = ? OR v.requested_by_user_id = ?
      ORDER BY v.updated_at DESC
    `)
    .all(req.user.id, req.user.id, req.user.id);

  const stats = {
    total: allVerifications.length,
    pending: allVerifications.filter((v) => v.status === STATUS.PENDING).length,
    underReview: allVerifications.filter((v) => v.status === STATUS.UNDER_REVIEW).length,
    verified: allVerifications.filter((v) => v.status === STATUS.VERIFIED).length,
    flagged: allVerifications.filter((v) => v.status === STATUS.FLAGGED).length,
    rejected: allVerifications.filter((v) => v.status === STATUS.REJECTED).length,
    consented: allVerifications.filter((v) => v.consent_status === 'GRANTED').length,
    awaitingConsent: allVerifications.filter((v) => v.consent_status !== 'GRANTED').length,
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
        (v.organization_name || '').toLowerCase().includes(q)
    );
  }

  const sanitizedList = filtered.map((row) => {
    const hasConsent = row.consent_status === 'GRANTED';
    return {
      ...row,
      isTestData: Boolean(row.is_test_data),
      hasConsent,
      candidate_email: hasConsent ? row.candidate_email : 'Protected (Consent Required)',
      nid_masked: hasConsent ? row.nid_masked || maskNid(row.nid_number) : 'Consent Required',
      nid_number: undefined,
      risk_score: hasConsent ? row.risk_score : null,
      risk_level: hasConsent ? row.risk_level : null,
      document_count: hasConsent ? row.document_count : 0,
      highest_education: hasConsent ? row.highest_education : null,
      institution_name: hasConsent ? row.institution_name : null,
    };
  });

  const currentPlan =
    SERVICE_PLANS.find((p) => p.id === req.user.plan_tier) || SERVICE_PLANS[1];

  return res.json({
    recruiter: req.user,
    currentPlan,
    plans: SERVICE_PLANS,
    stats,
    verifications: sanitizedList,
  });
});

router.post('/requests', (req, res) => {
  const db = getDb();

  if (
    Number(req.user.verification_quota || 0) > 0 &&
    Number(req.user.verification_credits_used || 0) >= Number(req.user.verification_quota)
  ) {
    return res.status(402).json({
      error: 'Verification quota reached for your current plan. Upgrade your service plan to continue.',
    });
  }

  const {
    candidateEmail,
    candidateName,
    nidNumber,
    dateOfBirth = '1997-04-12',
    phone = '+8801711000000',
    district = 'Dhaka',
    targetRole = 'Operations & Compliance Executive',
    purpose = 'Pre-employment background verification',
  } = req.body || {};

  if (!candidateEmail && !nidNumber) {
    return res.status(400).json({
      error: 'Provide candidateEmail or nidNumber to request verification',
    });
  }

  let candidateUser = null;
  let profile = null;

  if (candidateEmail) {
    candidateUser = db
      .prepare("SELECT * FROM users WHERE LOWER(email) = LOWER(?) AND role = 'candidate'")
      .get(String(candidateEmail).trim().toLowerCase());
    if (candidateUser) {
      profile = db
        .prepare('SELECT * FROM candidate_profiles WHERE user_id = ?')
        .get(candidateUser.id);
    }
  }

  if (!profile && nidNumber) {
    const cleanNid = String(nidNumber).replace(/\D/g, '');
    if (cleanNid) {
      const nidHmac = computeNidBlindIndex(cleanNid);
      profile = db
        .prepare('SELECT * FROM candidate_profiles WHERE nid_hmac = ? OR nid_number = ?')
        .get(nidHmac, cleanNid);
      if (profile) {
        candidateUser = db.prepare('SELECT * FROM users WHERE id = ?').get(profile.user_id);
      }
    }
  }

  const now = new Date().toISOString();
  let invitedTempSetup = false;

  if (!candidateUser || !profile) {
    if (!candidateName || !candidateEmail) {
      return res.status(404).json({
        error:
          'No existing candidate matched. Provide candidateName and candidateEmail to invite a new candidate.',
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
    // Never use a static hardcoded demo password for newly invited users
    const randomInviteSecret = crypto.randomBytes(18).toString('base64url');
    const passwordHash = bcrypt.hashSync(randomInviteSecret, 10);
    const nidEncrypted = encryptPii(cleanNid);
    const nidHmac = computeNidBlindIndex(cleanNid);
    const nidMasked = maskNid(cleanNid);
    invitedTempSetup = true;

    db.prepare(`
      INSERT INTO users (
        id, email, password_hash, full_name, role, account_status, phone,
        plan_tier, verification_credits_used, verification_quota,
        is_test_data, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'candidate', 'PENDING_CLAIM', ?, 'FREE_CANDIDATE', 0, 999, 0, ?, ?)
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
        id, user_id, full_name, nid_number, nid_encrypted, nid_hmac, nid_masked,
        date_of_birth, phone, division, district, address, headline, target_sector,
        is_test_data, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `).run(
      newProfileId,
      newUserId,
      String(candidateName).trim(),
      nidMasked,
      nidEncrypted,
      nidHmac,
      nidMasked,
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
  const isTestData = req.user.is_test_data && candidateUser.is_test_data ? 1 : 0;

  db.prepare(`
    INSERT INTO verifications (
      id, candidate_user_id, candidate_profile_id,
      requested_by_user_id, request_source, organization_name, target_role,
      district, division, status, risk_score, risk_level,
      is_test_data, submitted_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'RECRUITER_REQUEST', ?, ?, ?, ?, 'PENDING', 0, 'LOW', ?, ?, ?, ?)
  `).run(
    verificationId,
    candidateUser.id,
    profile.id,
    req.user.id,
    req.user.organization_name || req.user.full_name,
    String(targetRole).trim(),
    profile.district,
    profile.division,
    isTestData,
    now,
    now,
    now
  );

  // Create explicit PENDING consent request so candidate must approve access before PII/docs are shared
  const consent = ensureConsentRequest(db, {
    candidateUserId: candidateUser.id,
    recruiterUserId: req.user.id,
    verificationId,
    purpose: `${req.user.organization_name || req.user.full_name}: ${purpose}`,
    autoGrant: false,
  });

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
    targetType: 'verification',
    targetId: verificationId,
    reason: `Verification & consent requested by ${req.user.organization_name || req.user.full_name} for ${targetRole}`,
    createdAt: now,
  });

  return res.status(201).json({
    consentRequired: true,
    invitedNewCandidate: invitedTempSetup,
    consent,
    verification: hydrateVerification(db, verificationId, { includeFullNid: false }),
  });
});

router.post('/plan', (req, res) => {
  const { planTier } = req.body || {};
  const plan = SERVICE_PLANS.find((p) => p.id === planTier && p.id !== 'FREE_CANDIDATE');
  if (!plan) {
    return res.status(400).json({ error: 'Invalid plan selected' });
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

  recordAuditLog(db, {
    actorId: req.user.id,
    actorRole: 'recruiter',
    actorName: req.user.organization_name || req.user.full_name,
    actionType: 'PLAN_UPDATED',
    targetType: 'user',
    targetId: req.user.id,
    reason: `Switched recruiter quota plan to ${plan.name}`,
    createdAt: now,
  });

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  return res.json({
    user: sanitizeUser(updated),
    currentPlan: plan,
  });
});

module.exports = router;
