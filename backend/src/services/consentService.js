const crypto = require('node:crypto');
const { appendSqliteAuditLog } = require('./auditService');
const { publishVerificationEvent } = require('./liveEventsService');

function ensureConsentRequest(db, {
  candidateUserId,
  recruiterUserId,
  verificationId,
  purpose,
  scope = 'PROFILE_AND_DOCS',
  autoGrant = false,
}) {
  const existing = db
    .prepare('SELECT * FROM consents WHERE recruiter_user_id = ? AND verification_id = ?')
    .get(recruiterUserId, verificationId);

  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

  if (existing) {
    if (autoGrant && existing.status !== 'GRANTED') {
      db.prepare(`
        UPDATE consents
        SET status = 'GRANTED', granted_at = ?, expires_at = ?, revoked_at = NULL, updated_at = ?
        WHERE id = ?
      `).run(now, expiresAt, now, existing.id);
      return db.prepare('SELECT * FROM consents WHERE id = ?').get(existing.id);
    }
    return existing;
  }

  const id = crypto.randomUUID();
  const status = autoGrant ? 'GRANTED' : 'PENDING';
  db.prepare(`
    INSERT INTO consents (
      id, candidate_user_id, recruiter_user_id, verification_id,
      scope, status, purpose, granted_at, expires_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    candidateUserId,
    recruiterUserId,
    verificationId,
    scope,
    status,
    purpose || 'Employment background verification',
    autoGrant ? now : null,
    autoGrant ? expiresAt : null,
    now,
    now
  );

  return db.prepare('SELECT * FROM consents WHERE id = ?').get(id);
}

function hasActiveRecruiterConsent(db, { recruiterUserId, verificationId }) {
  const consent = db
    .prepare('SELECT * FROM consents WHERE recruiter_user_id = ? AND verification_id = ?')
    .get(recruiterUserId, verificationId);
  if (!consent || consent.status !== 'GRANTED') {
    return false;
  }
  if (consent.expires_at && Date.parse(consent.expires_at) < Date.now()) {
    db.prepare("UPDATE consents SET status = 'EXPIRED', updated_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      consent.id
    );
    return false;
  }
  return true;
}

function updateConsentStatus(db, { consentId, candidateUserId, nextStatus, actorName }) {
  const consent = db
    .prepare('SELECT * FROM consents WHERE id = ? AND candidate_user_id = ?')
    .get(consentId, candidateUserId);

  if (!consent) {
    const err = new Error('Consent request not found');
    err.statusCode = 404;
    throw err;
  }

  const now = new Date().toISOString();
  const expiresAt =
    nextStatus === 'GRANTED'
      ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
      : consent.expires_at;

  db.prepare(`
    UPDATE consents
    SET status = ?,
        granted_at = CASE WHEN ? = 'GRANTED' THEN ? ELSE granted_at END,
        revoked_at = CASE WHEN ? = 'REVOKED' THEN ? ELSE revoked_at END,
        expires_at = ?,
        updated_at = ?
    WHERE id = ?
  `).run(nextStatus, nextStatus, now, nextStatus, now, expiresAt, now, consentId);

  appendSqliteAuditLog(db, {
    verificationId: consent.verification_id,
    actorId: candidateUserId,
    actorRole: 'candidate',
    actorName: actorName || 'Candidate',
    actionType: nextStatus === 'GRANTED' ? 'CONSENT_GRANTED' : 'CONSENT_REVOKED',
    targetType: 'consent',
    targetId: consentId,
    reason: `Candidate ${nextStatus.toLowerCase()} recruiter access (${consent.scope})`,
    createdAt: now,
  });

  publishVerificationEvent(consent.verification_id, 'CONSENT_UPDATED', {
    consentId,
    status: nextStatus,
  });

  return db.prepare('SELECT * FROM consents WHERE id = ?').get(consentId);
}

module.exports = {
  ensureConsentRequest,
  hasActiveRecruiterConsent,
  updateConsentStatus,
};
