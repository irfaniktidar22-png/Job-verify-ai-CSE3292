const express = require('express');
const { getDb } = require('../db/database');
const { authenticate, requireRole, sanitizeUser } = require('../middleware/auth');
const { appendSqliteAuditLog, verifyAuditChain } = require('../services/auditService');
const {
  listEvidenceSources,
  addEvidenceRecord,
  adjudicateEvidence,
} = require('../services/evidenceService');
const { STATUS } = require('../services/stateMachine');

const router = express.Router();

router.use(authenticate, requireRole('admin'));

router.get('/overview', (_req, res) => {
  const db = getDb();

  const users = db
    .prepare('SELECT id, role, account_status, is_test_data FROM users')
    .all();
  const verifications = db
    .prepare('SELECT id, status, risk_level, district, division, is_test_data FROM verifications')
    .all();
  const pendingEvidence = db
    .prepare(
      "SELECT COUNT(*) AS count FROM verification_evidence WHERE evidence_status = 'SUBMITTED'"
    )
    .get().count;
  const integrations = db
    .prepare('SELECT * FROM integration_providers ORDER BY provider_key ASC')
    .all()
    .map((p) => ({
      ...p,
      isRealGovernmentApi: Boolean(p.is_real_government_api),
    }));

  const auditRows = db.prepare('SELECT * FROM audit_logs ORDER BY seq_no ASC').all();
  const auditChain = verifyAuditChain(auditRows);

  return res.json({
    usersSummary: {
      total: users.length,
      candidates: users.filter((u) => u.role === 'candidate').length,
      recruiters: users.filter((u) => u.role === 'recruiter').length,
      admins: users.filter((u) => u.role === 'admin').length,
      suspended: users.filter((u) => u.account_status === 'SUSPENDED').length,
      syntheticDemoUsers: users.filter((u) => u.is_test_data === 1).length,
    },
    verificationsSummary: {
      total: verifications.length,
      pending: verifications.filter((v) => v.status === STATUS.PENDING).length,
      underReview: verifications.filter((v) => v.status === STATUS.UNDER_REVIEW).length,
      verified: verifications.filter((v) => v.status === STATUS.VERIFIED).length,
      flagged: verifications.filter((v) => v.status === STATUS.FLAGGED).length,
      rejected: verifications.filter((v) => v.status === STATUS.REJECTED).length,
      highRisk: verifications.filter((v) => v.risk_level === 'HIGH').length,
      districtsCovered: new Set(verifications.map((v) => v.district)).size,
      testDataCases: verifications.filter((v) => v.is_test_data === 1).length,
      liveCases: verifications.filter((v) => v.is_test_data === 0).length,
    },
    pendingEvidenceCount: pendingEvidence,
    auditIntegrity: auditChain,
    integrations,
  });
});

router.get('/users', (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(`
      SELECT u.*, cp.district, cp.division, cp.nid_masked
      FROM users u
      LEFT JOIN candidate_profiles cp ON cp.user_id = u.id
      ORDER BY u.created_at DESC
    `)
    .all()
    .map((row) => ({
      ...sanitizeUser(row),
      isTestData: Boolean(row.is_test_data),
    }));

  return res.json({ users: rows });
});

router.patch('/users/:id/status', (req, res) => {
  const { accountStatus } = req.body || {};
  if (!['ACTIVE', 'SUSPENDED'].includes(accountStatus)) {
    return res.status(400).json({ error: 'accountStatus must be ACTIVE or SUSPENDED' });
  }
  if (req.params.id === req.user.id) {
    return res.status(400).json({ error: 'Administrators cannot suspend their own active account' });
  }

  const db = getDb();
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: 'User not found' });
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE users SET account_status = ?, updated_at = ? WHERE id = ?').run(
    accountStatus,
    now,
    existing.id
  );

  appendSqliteAuditLog(db, {
    actorId: req.user.id,
    actorRole: 'admin',
    actorName: req.user.full_name,
    actionType: 'ADMIN_USER_STATUS_UPDATED',
    targetType: 'user',
    targetId: existing.id,
    reason: `Changed account ${existing.email} status from ${existing.account_status || 'ACTIVE'} to ${accountStatus}`,
    createdAt: now,
  });

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(existing.id);
  return res.json({ user: sanitizeUser(updated) });
});

router.get('/verifications', (req, res) => {
  const db = getDb();
  const { status, riskLevel, district, testFilter, search } = req.query;

  let rows = db
    .prepare(`
      SELECT v.id, v.status, v.district, v.division, v.risk_level, v.risk_score,
             v.verification_token, v.organization_name, v.target_role, v.request_source,
             v.is_test_data, v.submitted_at, v.verified_at, v.updated_at,
             cp.full_name, cp.nid_masked, cp.headline, cp.highest_education, cp.institution_name,
             u.email AS candidate_email,
             (SELECT COUNT(*) FROM documents d WHERE d.verification_id = v.id) AS document_count,
             (SELECT COUNT(*) FROM verification_evidence ve WHERE ve.verification_id = v.id) AS evidence_count,
             (SELECT COUNT(*) FROM verification_evidence ve WHERE ve.verification_id = v.id AND ve.evidence_status = 'VERIFIED_BY_SOURCE') AS verified_evidence_count,
             (SELECT COUNT(*) FROM manual_reviews mr WHERE mr.verification_id = v.id) AS manual_reviews_count
      FROM verifications v
      JOIN candidate_profiles cp ON cp.id = v.candidate_profile_id
      JOIN users u ON u.id = v.candidate_user_id
      ORDER BY v.updated_at DESC
    `)
    .all();

  if (status && status !== 'ALL') {
    rows = rows.filter((r) => r.status === status);
  }
  if (riskLevel && riskLevel !== 'ALL') {
    rows = rows.filter((r) => r.risk_level === riskLevel);
  }
  if (district && district !== 'ALL') {
    rows = rows.filter((r) => r.district.toLowerCase() === String(district).toLowerCase());
  }
  if (testFilter === 'LIVE') {
    rows = rows.filter((r) => r.is_test_data === 0);
  } else if (testFilter === 'TEST') {
    rows = rows.filter((r) => r.is_test_data === 1);
  }
  if (search && String(search).trim()) {
    const q = String(search).trim().toLowerCase();
    rows = rows.filter(
      (r) =>
        (r.full_name || '').toLowerCase().includes(q) ||
        (r.candidate_email || '').toLowerCase().includes(q) ||
        (r.verification_token || '').toLowerCase().includes(q) ||
        (r.organization_name || '').toLowerCase().includes(q) ||
        (r.district || '').toLowerCase().includes(q)
    );
  }

  return res.json({
    verifications: rows.map((r) => ({
      ...r,
      isTestData: Boolean(r.is_test_data),
    })),
  });
});

router.get('/evidence-sources', (_req, res) => {
  const db = getDb();
  return res.json({ sources: listEvidenceSources(db, { includeSimulated: true }) });
});

router.post('/verifications/:id/evidence', (req, res, next) => {
  try {
    const db = getDb();
    const {
      documentId = null,
      sourceCode,
      referenceNumber,
      verifierContactMasked = '',
      notes = '',
      autoVerify = true,
    } = req.body || {};

    const evidence = addEvidenceRecord(db, {
      verificationId: req.params.id,
      documentId,
      sourceCode,
      referenceNumber,
      verifierContactMasked,
      notes,
      actor: { id: req.user.id, role: 'admin', name: req.user.full_name },
      autoVerify,
    });

    return res.status(201).json({ evidence });
  } catch (err) {
    return next(err);
  }
});

router.patch('/evidence/:evidenceId', (req, res, next) => {
  try {
    const db = getDb();
    const { status, notes = '' } = req.body || {};
    const evidence = adjudicateEvidence(db, {
      evidenceId: req.params.evidenceId,
      status,
      actor: { id: req.user.id, role: 'admin', name: req.user.full_name },
      notes,
    });
    return res.json({ evidence });
  } catch (err) {
    return next(err);
  }
});

router.get('/audit-logs', (req, res) => {
  const db = getDb();
  const limit = Math.min(200, Math.max(10, Number(req.query.limit || 80)));
  const actionFilter = String(req.query.actionType || 'ALL');
  const roleFilter = String(req.query.actorRole || 'ALL');

  const allOrdered = db.prepare('SELECT * FROM audit_logs ORDER BY seq_no ASC').all();
  const auditIntegrity = verifyAuditChain(allOrdered);

  let logs = [...allOrdered].reverse();
  if (actionFilter !== 'ALL') {
    logs = logs.filter((l) => l.action_type === actionFilter);
  }
  if (roleFilter !== 'ALL') {
    logs = logs.filter((l) => l.actor_role === roleFilter);
  }

  return res.json({
    auditIntegrity,
    logs: logs.slice(0, limit).map((l) => ({
      ...l,
      metadata: JSON.parse(l.metadata_json || '{}'),
    })),
  });
});

router.get('/integrations', (_req, res) => {
  const db = getDb();
  const providers = db
    .prepare('SELECT * FROM integration_providers ORDER BY provider_key ASC')
    .all()
    .map((p) => ({
      ...p,
      isRealGovernmentApi: Boolean(p.is_real_government_api),
    }));
  return res.json({ providers });
});

module.exports = router;
