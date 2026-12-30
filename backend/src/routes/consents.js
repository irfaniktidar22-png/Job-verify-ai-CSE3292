const express = require('express');
const { getDb } = require('../db/database');
const { authenticate } = require('../middleware/auth');
const { updateConsentStatus } = require('../services/consentService');

const router = express.Router();

router.use(authenticate);

router.get('/', (req, res) => {
  const db = getDb();
  if (req.user.role === 'candidate') {
    const consents = db
      .prepare(`
        SELECT c.*, u.full_name AS recruiter_name, u.organization_name, u.organization_type,
               v.target_role, v.status AS verification_status
        FROM consents c
        JOIN users u ON u.id = c.recruiter_user_id
        JOIN verifications v ON v.id = c.verification_id
        WHERE c.candidate_user_id = ?
        ORDER BY c.created_at DESC
      `)
      .all(req.user.id);
    return res.json({ consents });
  }

  if (req.user.role === 'recruiter') {
    const consents = db
      .prepare(`
        SELECT c.*, cp.full_name AS candidate_name, cp.district, v.target_role, v.status AS verification_status
        FROM consents c
        JOIN candidate_profiles cp ON cp.user_id = c.candidate_user_id
        JOIN verifications v ON v.id = c.verification_id
        WHERE c.recruiter_user_id = ?
        ORDER BY c.created_at DESC
      `)
      .all(req.user.id);
    return res.json({ consents });
  }

  const consents = db
    .prepare(`
      SELECT c.*, cp.full_name AS candidate_name, u.organization_name, v.target_role
      FROM consents c
      JOIN candidate_profiles cp ON cp.user_id = c.candidate_user_id
      JOIN users u ON u.id = c.recruiter_user_id
      JOIN verifications v ON v.id = c.verification_id
      ORDER BY c.created_at DESC
    `)
    .all();
  return res.json({ consents });
});

router.post('/:id/grant', (req, res, next) => {
  try {
    if (req.user.role !== 'candidate') {
      return res.status(403).json({ error: 'Only the candidate can grant consent' });
    }
    const db = getDb();
    const consent = updateConsentStatus(db, {
      consentId: req.params.id,
      candidateUserId: req.user.id,
      nextStatus: 'GRANTED',
      actorName: req.user.full_name,
    });
    return res.json({ consent });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/revoke', (req, res, next) => {
  try {
    if (req.user.role !== 'candidate') {
      return res.status(403).json({ error: 'Only the candidate can revoke consent' });
    }
    const db = getDb();
    const consent = updateConsentStatus(db, {
      consentId: req.params.id,
      candidateUserId: req.user.id,
      nextStatus: 'REVOKED',
      actorName: req.user.full_name,
    });
    return res.json({ consent });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
