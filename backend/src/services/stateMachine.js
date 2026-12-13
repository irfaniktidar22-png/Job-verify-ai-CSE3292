const crypto = require('node:crypto');
const { sealVerificationPayload } = require('./cryptoReport');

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

function recordAuditLog(db, {
  verificationId,
  fromStatus = null,
  toStatus,
  actorId = null,
  actorRole = 'system',
  actorName = 'Job Verify AI Pipeline',
  actionType = 'STATUS_TRANSITION',
  reason = '',
  metadata = {},
  createdAt = new Date().toISOString(),
}) {
  const id = crypto.randomUUID();
  db.prepare(`
    INSERT INTO audit_logs (
      id, verification_id, from_status, to_status,
      actor_id, actor_role, actor_name, action_type,
      reason, metadata_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    verificationId,
    fromStatus,
    toStatus,
    actorId,
    actorRole,
    actorName,
    actionType,
    reason,
    JSON.stringify(metadata || {}),
    createdAt
  );
  return id;
}

async function transitionVerification(db, {
  verificationId,
  toStatus,
  actor = { id: null, role: 'system', name: 'Job Verify AI Engine' },
  reason = '',
  metadata = {},
  reviewerNotes = null,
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
      `Invalid state transition: ${current.status} -> ${toStatus}. Allowed next states: ${allowed.join(', ') || 'none'}`
    );
    err.statusCode = 409;
    throw err;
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

  const nextNotes = reviewerNotes !== null && reviewerNotes !== undefined
    ? reviewerNotes
    : current.reviewer_notes;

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
    actorName: actor?.name || 'Job Verify AI Engine',
    actionType: 'STATUS_TRANSITION',
    reason: reason || `Transitioned from ${current.status} to ${toStatus}`,
    metadata,
    createdAt: now,
  });

  if (toStatus === STATUS.VERIFIED) {
    const sealed = await sealVerificationPayload(db, verificationId);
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
      actorRole: 'crypto-engine',
      actorName: 'SHA-256 & QR Trust Authority',
      actionType: 'CRYPTO_SEALED',
      reason: `Issued verification token ${sealed.verificationToken} with SHA-256 fingerprint`,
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

  return db.prepare('SELECT * FROM verifications WHERE id = ?').get(verificationId);
}

module.exports = {
  STATUS,
  ALLOWED_TRANSITIONS,
  canTransition,
  recordAuditLog,
  transitionVerification,
};
