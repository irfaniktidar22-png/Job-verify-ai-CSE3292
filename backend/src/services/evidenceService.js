const crypto = require('node:crypto');
const { appendSqliteAuditLog } = require('./auditService');

/**
 * Return available source evidence catalog.
 */
function listEvidenceSources(db, { includeSimulated = true } = {}) {
  const query = includeSimulated
    ? 'SELECT * FROM evidence_sources WHERE enabled = 1 ORDER BY is_simulated ASC, display_name ASC'
    : 'SELECT * FROM evidence_sources WHERE enabled = 1 AND is_simulated = 0 ORDER BY display_name ASC';
  return db.prepare(query).all();
}

/**
 * Retrieve all evidence entries and manual reviews attached to a verification case.
 */
function getCaseEvidenceAndReviews(db, verificationId) {
  const evidence = db
    .prepare(`
      SELECT ve.*, es.display_name AS source_name, es.source_category, es.is_authoritative, es.is_simulated,
             u_sub.full_name AS submitted_by_name, u_ver.full_name AS verified_by_name
      FROM verification_evidence ve
      JOIN evidence_sources es ON es.code = ve.source_code
      LEFT JOIN users u_sub ON u_sub.id = ve.submitted_by_user_id
      LEFT JOIN users u_ver ON u_ver.id = ve.verified_by_user_id
      WHERE ve.verification_id = ?
      ORDER BY ve.created_at DESC
    `)
    .all(verificationId);

  const manualReviews = db
    .prepare(`
      SELECT * FROM manual_reviews
      WHERE verification_id = ?
      ORDER BY created_at DESC
    `)
    .all(verificationId)
    .map((r) => ({
      ...r,
      checklist: JSON.parse(r.checklist_json || '{}'),
    }));

  const verifiedEvidenceCount = evidence.filter((e) => e.evidence_status === 'VERIFIED_BY_SOURCE').length;
  const authoritativeLiveCount = evidence.filter(
    (e) => e.evidence_status === 'VERIFIED_BY_SOURCE' && e.is_authoritative === 1 && e.is_simulated === 0
  ).length;

  return {
    evidence,
    manualReviews,
    summary: {
      totalEvidence: evidence.length,
      verifiedEvidenceCount,
      authoritativeLiveCount,
      manualReviewsCount: manualReviews.length,
    },
  };
}

/**
 * Check whether a verification case meets the mandatory source-evidence gate for VERIFIED status.
 * Never allows AI-only approval without reliable source evidence.
 */
function checkEvidenceGate(db, verification) {
  const rows = db
    .prepare(`
      SELECT ve.id, ve.source_code, ve.evidence_status, ve.is_test_data,
             es.is_authoritative, es.is_simulated, es.enabled
      FROM verification_evidence ve
      JOIN evidence_sources es ON es.code = ve.source_code
      WHERE ve.verification_id = ?
        AND ve.evidence_status = 'VERIFIED_BY_SOURCE'
        AND es.is_authoritative = 1
        AND es.enabled = 1
    `)
    .all(verification.id);

  const eligible = verification.is_test_data
    ? rows
    : rows.filter((r) => r.is_test_data === 0 && r.is_simulated === 0);

  return {
    satisfied: eligible.length > 0,
    eligibleCount: eligible.length,
    reason:
      eligible.length > 0
        ? `${eligible.length} verified source evidence record(s) attached`
        : verification.is_test_data
          ? 'At least one VERIFIED_BY_SOURCE evidence record is required before marking VERIFIED.'
          : 'Live verifications require at least one non-simulated VERIFIED_BY_SOURCE institutional or employer evidence record (AI/OCR screening alone is never sufficient).',
  };
}

function addEvidenceRecord(db, {
  verificationId,
  documentId = null,
  sourceCode,
  referenceNumber,
  verifierContactMasked = '',
  notes = '',
  actor,
  autoVerify = false,
  isTestData = false,
}) {
  const verification = db.prepare('SELECT * FROM verifications WHERE id = ?').get(verificationId);
  if (!verification) {
    const err = new Error('Verification case not found');
    err.statusCode = 404;
    throw err;
  }

  const source = db
    .prepare('SELECT * FROM evidence_sources WHERE code = ? AND enabled = 1')
    .get(String(sourceCode || '').trim());
  if (!source) {
    const err = new Error('Invalid or disabled evidence source code');
    err.statusCode = 400;
    throw err;
  }

  if (source.is_simulated === 1 && !verification.is_test_data) {
    const err = new Error('Sandbox test evidence cannot be attached to a non-test verification case.');
    err.statusCode = 422;
    throw err;
  }

  const cleanRef = String(referenceNumber || '').trim();
  if (!cleanRef) {
    const err = new Error('Source reference number or confirmation ID is required.');
    err.statusCode = 400;
    throw err;
  }

  const canAutoVerify = Boolean(autoVerify && actor?.role === 'admin');
  const status = canAutoVerify ? 'VERIFIED_BY_SOURCE' : 'SUBMITTED';
  const now = new Date().toISOString();
  const id = crypto.randomUUID();

  db.prepare(`
    INSERT INTO verification_evidence (
      id, verification_id, document_id, source_code,
      submitted_by_user_id, verified_by_user_id, reference_number,
      verifier_contact_masked, evidence_status, notes, is_test_data,
      verified_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    verificationId,
    documentId || null,
    source.code,
    actor?.id || null,
    canAutoVerify ? actor?.id || null : null,
    cleanRef,
    String(verifierContactMasked || '').trim() || null,
    status,
    String(notes || '').trim() || null,
    isTestData || source.is_simulated || verification.is_test_data ? 1 : 0,
    canAutoVerify ? now : null,
    now,
    now
  );

  appendSqliteAuditLog(db, {
    verificationId,
    fromStatus: verification.status,
    toStatus: verification.status,
    actorId: actor?.id || null,
    actorRole: actor?.role || 'system',
    actorName: actor?.name || 'System',
    actionType: canAutoVerify ? 'EVIDENCE_VERIFIED' : 'EVIDENCE_SUBMITTED',
    targetType: 'evidence',
    targetId: id,
    reason: `${source.display_name} (${cleanRef}) marked ${status}`,
    metadata: { sourceCode: source.code, referenceNumber: cleanRef, evidenceStatus: status },
    createdAt: now,
  });

  return db.prepare('SELECT * FROM verification_evidence WHERE id = ?').get(id);
}

function adjudicateEvidence(db, { evidenceId, status, actor, notes = '' }) {
  if (!['VERIFIED_BY_SOURCE', 'REJECTED'].includes(status)) {
    const err = new Error('Evidence status must be VERIFIED_BY_SOURCE or REJECTED');
    err.statusCode = 400;
    throw err;
  }
  const existing = db.prepare('SELECT * FROM verification_evidence WHERE id = ?').get(evidenceId);
  if (!existing) {
    const err = new Error('Evidence record not found');
    err.statusCode = 404;
    throw err;
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE verification_evidence
    SET evidence_status = ?,
        verified_by_user_id = ?,
        notes = COALESCE(NULLIF(?, ''), notes),
        verified_at = ?,
        updated_at = ?
    WHERE id = ?
  `).run(
    status,
    actor?.id || null,
    String(notes || '').trim(),
    status === 'VERIFIED_BY_SOURCE' ? now : null,
    now,
    evidenceId
  );

  const verification = db
    .prepare('SELECT status FROM verifications WHERE id = ?')
    .get(existing.verification_id);

  appendSqliteAuditLog(db, {
    verificationId: existing.verification_id,
    fromStatus: verification?.status || null,
    toStatus: verification?.status || null,
    actorId: actor?.id || null,
    actorRole: actor?.role || 'admin',
    actorName: actor?.name || 'Admin',
    actionType: status === 'VERIFIED_BY_SOURCE' ? 'EVIDENCE_VERIFIED' : 'EVIDENCE_REJECTED',
    targetType: 'evidence',
    targetId: evidenceId,
    reason: `Admin marked evidence (${existing.reference_number}) as ${status}${notes ? `: ${notes}` : ''}`,
    createdAt: now,
  });

  return db.prepare('SELECT * FROM verification_evidence WHERE id = ?').get(evidenceId);
}

function recordManualReview(db, { verificationId, reviewer, checklist = {}, decision, notes }) {
  if (!['RECOMMEND_VERIFY', 'FLAG', 'REJECT', 'ESCALATE'].includes(decision)) {
    const err = new Error('Invalid manual review decision');
    err.statusCode = 400;
    throw err;
  }
  const cleanNotes = String(notes || '').trim();
  if (!cleanNotes) {
    const err = new Error('Reviewer notes are required for a manual review decision');
    err.statusCode = 400;
    throw err;
  }

  const verification = db.prepare('SELECT * FROM verifications WHERE id = ?').get(verificationId);
  if (!verification) {
    const err = new Error('Verification case not found');
    err.statusCode = 404;
    throw err;
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO manual_reviews (
      id, verification_id, reviewer_user_id, reviewer_role, reviewer_name,
      checklist_json, decision, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    verificationId,
    reviewer.id,
    reviewer.role,
    reviewer.name,
    JSON.stringify(checklist || {}),
    decision,
    cleanNotes,
    now
  );

  appendSqliteAuditLog(db, {
    verificationId,
    fromStatus: verification.status,
    toStatus: verification.status,
    actorId: reviewer.id,
    actorRole: reviewer.role,
    actorName: reviewer.name,
    actionType: 'MANUAL_REVIEW_RECORDED',
    targetType: 'manual_review',
    targetId: id,
    reason: `Manual review (${decision}): ${cleanNotes}`,
    metadata: { checklist, decision },
    createdAt: now,
  });

  return db.prepare('SELECT * FROM manual_reviews WHERE id = ?').get(id);
}

module.exports = {
  listEvidenceSources,
  getCaseEvidenceAndReviews,
  checkEvidenceGate,
  addEvidenceRecord,
  adjudicateEvidence,
  recordManualReview,
};
