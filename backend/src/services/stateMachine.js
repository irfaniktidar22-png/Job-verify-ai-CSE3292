const { sealVerificationPayload } = require('./cryptoReport');
const { appendSqliteAuditLog } = require('./auditService');
const { checkEvidenceGate } = require('./evidenceService');
const { publishVerificationEvent } = require('./liveEventsService');

const STATUS = {
  PENDING: 'PENDING',
  UNDER_REVIEW: 'UNDER_REVIEW',
  VERIFIED: 'VERIFIED',
  FLAGGED: 'FLAGGED',
  REJECTED: 'REJECTED',
};

const ALLOWED_TRANSITIONS = {
  [STATUS.PENDING]: [STATUS.UNDER_REVIEW, STATUS.FLAGGED, STATUS.REJECTED],
  [STATUS.UNDER_REVIEW]: [STATUS.VERIFIED, STATUS.FLAGGED, STATUS.REJECTED],
  [STATUS.FLAGGED]: [STATUS.UNDER_REVIEW, STATUS.VERIFIED, STATUS.REJECTED],
  [STATUS.REJECTED]: [STATUS.PENDING],
  [STATUS.VERIFIED]: [STATUS.FLAGGED],
};

function canTransition(fromStatus, toStatus) {
  const allowed = ALLOWED_TRANSITIONS[fromStatus] || [];
  return allowed.includes(toStatus);
}

function recordAuditLog(db, opts) {
  return appendSqliteAuditLog(db, opts);
}

async function transitionVerification(db, {
  verificationId,
  toStatus,
  actor = { id: null, role: 'system', name: 'Job Verify AI' },
  reason = '',
  metadata = {},
  reviewerNotes = null,
  baseUrl = null,
}) {
  const current = db.prepare('SELECT * FROM verifications WHERE id = ?').get(verificationId);
  if (!current) {
    const err = new Error('Verification record not found');
    err.statusCode = 404;
    throw err;
  }

  if (!Object.values(STATUS).includes(toStatus)) {
    const err = new Error(`Invalid target status: ${toStatus}`);
    err.statusCode = 400;
    throw err;
  }

  if (current.status === toStatus) {
    const err = new Error(`Verification is already in ${toStatus} state`);
    err.statusCode = 409;
    throw err;
  }

  if (!canTransition(current.status, toStatus)) {
    const allowed = ALLOWED_TRANSITIONS[current.status] || [];
    const err = new Error(
      `Cannot change status from ${current.status} to ${toStatus}. Allowed next steps: ${allowed.join(', ') || 'none'}`
    );
    err.statusCode = 409;
    throw err;
  }

  // Enforce evidence-based verification: AI/OCR screening alone can NEVER classify a case as VERIFIED
  if (toStatus === STATUS.VERIFIED) {
    const gate = checkEvidenceGate(db, current);
    if (!gate.satisfied) {
      const err = new Error(gate.reason);
      err.statusCode = 422;
      err.code = 'SOURCE_EVIDENCE_REQUIRED';
      throw err;
    }
  }

  const now = new Date().toISOString();
  const timestampUpdates = {
    submitted_at: current.submitted_at,
    reviewed_at: current.reviewed_at,
    verified_at: current.verified_at,
    flagged_at: current.flagged_at,
    rejected_at: current.rejected_at,
  };

  if (toStatus === STATUS.PENDING) timestampUpdates.submitted_at = now;
  if (toStatus === STATUS.UNDER_REVIEW) timestampUpdates.reviewed_at = now;
  if (toStatus === STATUS.VERIFIED) timestampUpdates.verified_at = now;
  if (toStatus === STATUS.FLAGGED) timestampUpdates.flagged_at = now;
  if (toStatus === STATUS.REJECTED) timestampUpdates.rejected_at = now;

  const nextNotes =
    reviewerNotes !== null && reviewerNotes !== undefined ? reviewerNotes : current.reviewer_notes;

  db.prepare(`
    UPDATE verifications
    SET status = ?,
        reviewer_notes = ?,
        submitted_at = ?,
        reviewed_at = ?,
        verified_at = ?,
        flagged_at = ?,
        rejected_at = ?,
        updated_at = ?
    WHERE id = ?
  `).run(
    toStatus,
    nextNotes,
    timestampUpdates.submitted_at,
    timestampUpdates.reviewed_at,
    timestampUpdates.verified_at,
    timestampUpdates.flagged_at,
    timestampUpdates.rejected_at,
    now,
    verificationId
  );

  recordAuditLog(db, {
    verificationId,
    fromStatus: current.status,
    toStatus,
    actorId: actor?.id || null,
    actorRole: actor?.role || 'system',
    actorName: actor?.name || 'Job Verify AI',
    actionType: 'STATUS_UPDATED',
    targetType: 'verification',
    targetId: verificationId,
    reason: reason || `Status changed from ${current.status} to ${toStatus}`,
    metadata,
    createdAt: now,
  });

  if (toStatus === STATUS.VERIFIED) {
    const sealed = await sealVerificationPayload(db, verificationId, { baseUrl });
    db.prepare(`
      UPDATE candidate_profiles
      SET reusable_badge_active = 1, latest_verification_id = ?, updated_at = ?
      WHERE id = ?
    `).run(verificationId, now, current.candidate_profile_id);

    recordAuditLog(db, {
      verificationId,
      fromStatus: toStatus,
      toStatus,
      actorId: actor?.id || null,
      actorRole: 'system',
      actorName: 'QR & Hash Generator',
      actionType: 'QR_GENERATED',
      targetType: 'verification',
      targetId: verificationId,
      reason: `Created verification token ${sealed.verificationToken} with SHA-256 hash`,
      metadata: {
        verificationToken: sealed.verificationToken,
        payloadSha256: sealed.payloadSha256,
      },
      createdAt: now,
    });
  } else if (current.status === STATUS.VERIFIED && toStatus === STATUS.FLAGGED) {
    db.prepare(`
      UPDATE candidate_profiles
      SET reusable_badge_active = 0, updated_at = ?
      WHERE id = ?
    `).run(now, current.candidate_profile_id);
  }

  publishVerificationEvent(verificationId, 'STATUS_UPDATED', {
    fromStatus: current.status,
    toStatus,
    actorRole: actor?.role || 'system',
  });

  return db.prepare('SELECT * FROM verifications WHERE id = ?').get(verificationId);
}

module.exports = {
  STATUS,
  ALLOWED_TRANSITIONS,
  canTransition,
  recordAuditLog,
  transitionVerification,
};
