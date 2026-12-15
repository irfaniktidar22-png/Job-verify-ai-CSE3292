const express = require('express');
const crypto = require('node:crypto');
const { getDb } = require('../db/database');
const { findDistrict } = require('../data/bangladeshDistricts');
const { authenticate, requireRole } = require('../middleware/auth');
const { uploadMiddleware } = require('../middleware/upload');
const storage = require('../services/storageService');
const { STATUS, recordAuditLog, transitionVerification } = require('../services/stateMachine');
const { ingestDocument, runVerificationPipeline, hydrateVerification } = require('../services/pipelineService');

const router = express.Router();

router.use(authenticate, requireRole('candidate'));

const VALID_DOC_TYPES = new Set([
  'NID_FRONT',
  'NID_BACK',
  'SSC_HSC_CERTIFICATE',
  'UNIVERSITY_DEGREE',
  'EXPERIENCE_LETTER',
  'OTHER',
]);

router.get('/dashboard', (req, res) => {
  const db = getDb();
  const profile = db
    .prepare('SELECT * FROM candidate_profiles WHERE user_id = ?')
    .get(req.user.id);

  const verificationRows = db
    .prepare('SELECT id FROM verifications WHERE candidate_user_id = ? ORDER BY created_at DESC')
    .all(req.user.id);

  const verifications = verificationRows.map((r) => hydrateVerification(db, r.id));
  const activeVerified = verifications.find((v) => v.status === STATUS.VERIFIED) || null;

  return res.json({
    user: req.user,
    profile,
    reusableVerifiedBadge: activeVerified
      ? {
          active: true,
          verificationId: activeVerified.id,
          verificationToken: activeVerified.verification_token,
          payloadSha256: activeVerified.payload_sha256,
          qrDataUrl: activeVerified.qr_data_url,
          verifiedAt: activeVerified.verified_at,
          district: activeVerified.district,
          division: activeVerified.division,
        }
      : { active: false },
    verifications,
  });
});

router.put('/profile', async (req, res, next) => {
  try {
    const db = getDb();
    const existing = db
      .prepare('SELECT * FROM candidate_profiles WHERE user_id = ?')
      .get(req.user.id);

    if (!existing) {
      return res.status(404).json({ error: 'Candidate profile not found' });
    }

    const {
      fullName = existing.full_name,
      nidNumber = existing.nid_number,
      dateOfBirth = existing.date_of_birth,
      phone = existing.phone,
      district = existing.district,
      address = existing.address,
      headline = existing.headline,
      targetSector = existing.target_sector,
      highestEducation = existing.highest_education,
      institutionName = existing.institution_name,
      graduationYear = existing.graduation_year,
      gpaOrCgpa = existing.gpa_or_cgpa,
      currentEmployer = existing.current_employer,
      yearsExperience = existing.years_experience,
    } = req.body || {};

    const matchedDistrict = findDistrict(district);
    if (!matchedDistrict) {
      return res.status(400).json({
        error: `Invalid district "${district}". Must be one of the 64 districts of Bangladesh.`,
      });
    }

    const cleanNid = String(nidNumber).replace(/\D/g, '');
    if (![10, 13, 17].includes(cleanNid.length)) {
      return res.status(400).json({
        error: 'Bangladeshi NID must be 10 (Smart NID), 13, or 17 digits.',
      });
    }

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE candidate_profiles
      SET full_name = ?,
          nid_number = ?,
          date_of_birth = ?,
          phone = ?,
          division = ?,
          district = ?,
          address = ?,
          headline = ?,
          target_sector = ?,
          highest_education = ?,
          institution_name = ?,
          graduation_year = ?,
          gpa_or_cgpa = ?,
          current_employer = ?,
          years_experience = ?,
          updated_at = ?
      WHERE user_id = ?
    `).run(
      String(fullName).trim(),
      cleanNid,
      String(dateOfBirth).trim(),
      String(phone).trim(),
      matchedDistrict.division,
      matchedDistrict.name,
      String(address || '').trim(),
      String(headline || '').trim(),
      String(targetSector || '').trim(),
      String(highestEducation || '').trim(),
      String(institutionName || '').trim(),
      graduationYear ? Number(graduationYear) : null,
      gpaOrCgpa ? String(gpaOrCgpa).trim() : null,
      String(currentEmployer || '').trim(),
      Number(yearsExperience || 0),
      now,
      req.user.id
    );

    db.prepare('UPDATE users SET full_name = ?, phone = ?, updated_at = ? WHERE id = ?').run(
      String(fullName).trim(),
      String(phone).trim(),
      now,
      req.user.id
    );

    // Keep unverified requests synced with updated profile district and re-calculate risk score
    db.prepare(`
      UPDATE verifications
      SET district = ?, division = ?, updated_at = ?
      WHERE candidate_user_id = ? AND status != 'VERIFIED'
    `).run(matchedDistrict.name, matchedDistrict.division, now, req.user.id);

    const editableVerifications = db
      .prepare("SELECT id FROM verifications WHERE candidate_user_id = ? AND status != 'VERIFIED'")
      .all(req.user.id);

    for (const v of editableVerifications) {
      await runVerificationPipeline(db, {
        verificationId: v.id,
        actor: { id: req.user.id, role: 'candidate', name: String(fullName).trim() },
        autoTransition: false,
      });
    }

    const updated = db
      .prepare('SELECT * FROM candidate_profiles WHERE user_id = ?')
      .get(req.user.id);
    return res.json({ profile: updated });
  } catch (err) {
    return next(err);
  }
});

router.post('/verifications', (req, res) => {
  const db = getDb();
  const profile = db
    .prepare('SELECT * FROM candidate_profiles WHERE user_id = ?')
    .get(req.user.id);

  if (!profile) {
    return res.status(404).json({ error: 'Candidate profile not found' });
  }

  const { targetRole = profile.headline || 'Job Seeker', organizationName = 'My Verification Profile' } =
    req.body || {};

  const verificationId = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO verifications (
      id, candidate_user_id, candidate_profile_id,
      requested_by_user_id, request_source, organization_name, target_role,
      district, division, status, risk_score, risk_level,
      submitted_at, created_at, updated_at
    ) VALUES (?, ?, ?, NULL, 'CANDIDATE_SELF', ?, ?, ?, ?, 'PENDING', 0, 'LOW', ?, ?, ?)
  `).run(
    verificationId,
    req.user.id,
    profile.id,
    String(organizationName).trim(),
    String(targetRole).trim(),
    profile.district,
    profile.division,
    now,
    now,
    now
  );

  recordAuditLog(db, {
    verificationId,
    fromStatus: null,
    toStatus: STATUS.PENDING,
    actorId: req.user.id,
    actorRole: 'candidate',
    actorName: profile.full_name,
    actionType: 'CREATED',
    reason: `Candidate started a verification request (${profile.district}, ${profile.division})`,
    createdAt: now,
  });

  return res.status(201).json({
    verification: hydrateVerification(db, verificationId),
  });
});

router.post(
  '/verifications/:id/documents',
  uploadMiddleware.single('document'),
  async (req, res, next) => {
    try {
      const db = getDb();
      const verification = db
        .prepare('SELECT * FROM verifications WHERE id = ? AND candidate_user_id = ?')
        .get(req.params.id, req.user.id);

      if (!verification) {
        return res.status(404).json({ error: 'Verification request not found' });
      }
      if (verification.status === STATUS.VERIFIED) {
        return res.status(409).json({
          error: 'Verified records are locked. Create a new request to add new documents.',
        });
      }
      if (!req.file) {
        return res.status(400).json({ error: 'Please select a document file to upload' });
      }

      const docType = String(req.body?.docType || 'OTHER').toUpperCase();
      if (!VALID_DOC_TYPES.has(docType)) {
        return res.status(400).json({
          error: `Invalid docType. Allowed: ${[...VALID_DOC_TYPES].join(', ')}`,
        });
      }

      const profile = db
        .prepare('SELECT * FROM candidate_profiles WHERE id = ?')
        .get(verification.candidate_profile_id);

      const doc = await ingestDocument(db, {
        verificationId: verification.id,
        candidateUserId: req.user.id,
        docType,
        file: req.file,
        profile,
        actor: { id: req.user.id, role: 'candidate', name: profile.full_name },
        customTextHint: req.body?.customTextHint || '',
      });

      // Automatically refresh fraud risk summary when new evidence arrives
      const hydrated = await runVerificationPipeline(db, {
        verificationId: verification.id,
        actor: { id: req.user.id, role: 'candidate', name: profile.full_name },
        autoTransition: req.body?.autoSubmit === 'true' || req.body?.autoSubmit === true,
      });

      return res.status(201).json({
        document: {
          ...doc,
          extractedFields: JSON.parse(doc.extracted_fields_json || '{}'),
          metadataFlags: JSON.parse(doc.metadata_flags_json || '[]'),
        },
        verification: hydrated,
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.delete('/verifications/:id/documents/:docId', async (req, res, next) => {
  try {
    const db = getDb();
    const verification = db
      .prepare('SELECT * FROM verifications WHERE id = ? AND candidate_user_id = ?')
      .get(req.params.id, req.user.id);

    if (!verification) {
      return res.status(404).json({ error: 'Verification request not found' });
    }
    if (verification.status === STATUS.VERIFIED) {
      return res.status(409).json({ error: 'Cannot remove documents from an already verified record' });
    }

    const doc = db
      .prepare('SELECT * FROM documents WHERE id = ? AND verification_id = ?')
      .get(req.params.docId, verification.id);

    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }

    db.prepare('DELETE FROM documents WHERE id = ?').run(doc.id);
    if (doc.stored_filename && !doc.stored_filename.startsWith('samples/')) {
      storage.remove(doc.storage_path);
    }

    const now = new Date().toISOString();
    recordAuditLog(db, {
      verificationId: verification.id,
      fromStatus: verification.status,
      toStatus: verification.status,
      actorId: req.user.id,
      actorRole: 'candidate',
      actorName: req.user.full_name,
      actionType: 'DOCUMENT_REMOVED',
      reason: `Removed ${doc.doc_type} (${doc.original_filename})`,
      createdAt: now,
    });

    const hydrated = await runVerificationPipeline(db, {
      verificationId: verification.id,
      actor: { id: req.user.id, role: 'candidate', name: req.user.full_name },
      autoTransition: verification.status === STATUS.FLAGGED,
    });

    return res.json({ verification: hydrated });
  } catch (err) {
    return next(err);
  }
});

router.post('/verifications/:id/submit', async (req, res, next) => {
  try {
    const db = getDb();
    const verification = db
      .prepare('SELECT * FROM verifications WHERE id = ? AND candidate_user_id = ?')
      .get(req.params.id, req.user.id);

    if (!verification) {
      return res.status(404).json({ error: 'Verification case not found' });
    }

    const docCount = db
      .prepare('SELECT COUNT(*) AS count FROM documents WHERE verification_id = ?')
      .get(verification.id).count;

    if (docCount === 0) {
      return res.status(400).json({
        error: 'Please add at least one document (NID, certificate, or experience letter) first.',
      });
    }

    if (verification.status === STATUS.REJECTED) {
      await transitionVerification(db, {
        verificationId: verification.id,
        toStatus: STATUS.PENDING,
        actor: { id: req.user.id, role: 'candidate', name: req.user.full_name },
        reason: 'Candidate resubmitted updated documents.',
      });
    }

    const hydrated = await runVerificationPipeline(db, {
      verificationId: verification.id,
      actor: { id: req.user.id, role: 'candidate', name: req.user.full_name },
      autoTransition: true,
    });

    return res.json({ verification: hydrated });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
