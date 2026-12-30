const crypto = require('node:crypto');
const path = require('node:path');
const env = require('../config/env');
const { getDb } = require('../db/database');
const { findDistrict } = require('../data/bangladeshDistricts');
const storage = require('../services/storageService');
const { STATUS, recordAuditLog } = require('../services/stateMachine');
const { hydrateVerification } = require('../services/pipelineService');

function removeUploadedFiles(db, verificationId) {
  const docs = db.prepare('SELECT stored_filename FROM documents WHERE verification_id = ?').all(verificationId);
  const baseDir = path.resolve(env.uploadDir);
  for (const doc of docs) {
    if (!doc.stored_filename || doc.stored_filename.startsWith('samples/')) continue;
    const filePath = path.isAbsolute(doc.stored_filename)
      ? path.resolve(doc.stored_filename)
      : path.resolve(baseDir, doc.stored_filename);
    if (filePath.startsWith(`${baseDir}${path.sep}`)) storage.remove(filePath);
  }
}

/**
 * CREATE: Insert a new verification request into the `verifications` table.
 */
function createVerification(req, res) {
  const db = getDb();
  const profile = db.prepare('SELECT * FROM candidate_profiles WHERE user_id = ?').get(req.user.id);
  if (!profile) return res.status(404).json({ error: 'Candidate profile not found' });

  const organizationName =
    req.body?.organizationName === undefined ? 'My Verification Profile' : String(req.body.organizationName).trim();
  const targetRole =
    req.body?.targetRole === undefined ? profile.headline || 'Job Seeker' : String(req.body.targetRole).trim();
  if (!organizationName || !targetRole) {
    return res.status(400).json({ error: 'Organization name and target role are required.' });
  }

  const matched = req.body?.district
    ? findDistrict(String(req.body.district))
    : { name: profile.district, division: profile.division };
  if (!matched) {
    return res.status(400).json({ error: `Invalid district "${req.body.district}". Must be one of the 64 districts of Bangladesh.` });
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO verifications (
      id, candidate_user_id, candidate_profile_id, requested_by_user_id,
      request_source, organization_name, target_role, district, division,
      status, risk_score, risk_level, is_test_data, submitted_at, created_at, updated_at
    ) VALUES (?, ?, ?, NULL, 'CANDIDATE_SELF', ?, ?, ?, ?, 'PENDING', 0, 'LOW', ?, ?, ?, ?)
  `).run(id, req.user.id, profile.id, organizationName, targetRole, matched.name, matched.division, req.user.is_test_data ? 1 : 0, now, now, now);

  recordAuditLog(db, {
    verificationId: id, fromStatus: null, toStatus: STATUS.PENDING, actorId: req.user.id,
    actorRole: 'candidate', actorName: profile.full_name, actionType: 'CREATED',
    targetType: 'verification', targetId: id,
    reason: `Candidate started a verification request (${matched.name}, ${matched.division})`, createdAt: now,
  });
  return res.status(201).json({
    message: 'Verification request created (CREATE)',
    verification: hydrateVerification(db, id, { includeFullNid: true }),
  });
}

/**
 * READ: Fetch all verification requests owned by the authenticated candidate.
 */
function getVerifications(req, res) {
  const db = getDb();
  const rows = db
    .prepare('SELECT id FROM verifications WHERE candidate_user_id = ? ORDER BY created_at DESC')
    .all(req.user.id);
  const verifications = rows.map((row) => hydrateVerification(db, row.id, { includeFullNid: true }));
  return res.status(200).json({ status: 'success', count: verifications.length, verifications });
}

/**
 * UPDATE: Edit organization name, target role, or district on a non-verified request.
 */
function updateVerification(req, res) {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM verifications WHERE id = ? AND candidate_user_id = ?').get(req.params.id, req.user.id);
  if (!existing) return res.status(404).json({ error: 'Verification request not found' });
  if (existing.status === STATUS.VERIFIED) {
    return res.status(409).json({ error: 'Verified records are cryptographically sealed and cannot be edited.' });
  }

  const nextOrg = req.body?.organizationName !== undefined ? String(req.body.organizationName).trim() : existing.organization_name;
  const nextRole = req.body?.targetRole !== undefined ? String(req.body.targetRole).trim() : existing.target_role;
  if (!nextOrg || !nextRole) return res.status(400).json({ error: 'Organization name and target role cannot be empty.' });
  if (existing.request_source === 'RECRUITER_REQUEST' && req.body?.organizationName !== undefined && nextOrg !== existing.organization_name) {
    return res.status(403).json({ error: 'Cannot change requesting organization on a recruiter-initiated request.' });
  }

  const matched = findDistrict(req.body?.district !== undefined ? String(req.body.district).trim() : existing.district);
  if (!matched) return res.status(400).json({ error: `Invalid district "${req.body.district}". Must be one of the 64 districts of Bangladesh.` });

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE verifications
    SET organization_name = ?, target_role = ?, district = ?, division = ?, updated_at = ?
    WHERE id = ? AND candidate_user_id = ?
  `).run(nextOrg, nextRole, matched.name, matched.division, now, existing.id, req.user.id);

  recordAuditLog(db, {
    verificationId: existing.id, fromStatus: existing.status, toStatus: existing.status, actorId: req.user.id,
    actorRole: 'candidate', actorName: req.user.full_name, actionType: 'VERIFICATION_UPDATED',
    targetType: 'verification', targetId: existing.id,
    reason: `Updated request details (${nextOrg} — ${nextRole}, ${matched.name})`, createdAt: now,
  });
  return res.status(200).json({
    message: 'Verification request updated (UPDATE)',
    verification: hydrateVerification(db, existing.id, { includeFullNid: true }),
  });
}

/**
 * DELETE: Remove a candidate-created verification request and clean up uploaded files.
 */
function deleteVerification(req, res) {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM verifications WHERE id = ? AND candidate_user_id = ?').get(req.params.id, req.user.id);
  if (!existing) return res.status(404).json({ error: 'Verification request not found' });
  if (existing.status === STATUS.VERIFIED) {
    return res.status(409).json({ error: 'Verified cases with issued tokens cannot be deleted.' });
  }
  if (existing.request_source !== 'CANDIDATE_SELF') {
    return res.status(403).json({ error: 'Recruiter-initiated requests cannot be deleted; revoke consent instead.' });
  }

  removeUploadedFiles(db, existing.id);
  db.prepare('DELETE FROM verifications WHERE id = ? AND candidate_user_id = ?').run(existing.id, req.user.id);

  recordAuditLog(db, {
    verificationId: null, fromStatus: existing.status, toStatus: null, actorId: req.user.id,
    actorRole: 'candidate', actorName: req.user.full_name, actionType: 'VERIFICATION_DELETED',
    targetType: 'verification', targetId: existing.id,
    reason: `Deleted verification request (${existing.organization_name} — ${existing.target_role})`, createdAt: new Date().toISOString(),
  });
  return res.status(200).json({ message: 'Verification request deleted (DELETE)', deletedId: existing.id });
}

module.exports = { createVerification, getVerifications, updateVerification, deleteVerification };
