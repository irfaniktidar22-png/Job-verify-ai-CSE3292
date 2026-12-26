const express = require('express');
const crypto = require('node:crypto');
const path = require('node:path');
const env = require('../config/env');
const { getDb } = require('../db/database');
const { findDistrict } = require('../data/bangladeshDistricts');
const { encryptPii, decryptPii, computeNidBlindIndex, maskNid } = require('../config/crypto');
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

function hydrateOwnerProfile(profile) {
  if (!profile) return null;
  let plainNid = profile.nid_number;
  if (profile.nid_encrypted) {
    try {
      plainNid = decryptPii(profile.nid_encrypted);
    } catch {
      plainNid = profile.nid_number;
    }
  }
  return {
    ...profile,
    nid_encrypted: undefined,
    nid_hmac: undefined,
    nid_number: plainNid,
    nid_masked: profile.nid_masked || maskNid(plainNid),
  };
}

router.get('/dashboard', (req, res) => {
  const db = getDb();
  const profile = hydrateOwnerProfile(
    db.prepare('SELECT * FROM candidate_profiles WHERE user_id = ?').get(req.user.id)
  );

  const verificationRows = db
    .prepare('SELECT id FROM verifications WHERE candidate_user_id = ? ORDER BY created_at DESC')
    .all(req.user.id);

  const verifications = verificationRows.map((r) => hydrateVerification(db, r.id, { includeFullNid: true }));
  const activeVerified = verifications.find((v) => v.status === STATUS.VERIFIED) || null;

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

  return res.json({
    user: req.user,
    profile,
    consents,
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
          isTestData: Boolean(activeVerified.is_test_data),
        }
      : { active: false },
    verifications,
  });
});

router.put('/profile', async (req, res, next) => {
  try {
    const db = getDb();
    const existingRaw = db
      .prepare('SELECT * FROM candidate_profiles WHERE user_id = ?')
      .get(req.user.id);

    if (!existingRaw) {
      return res.status(404).json({ error: 'Candidate profile not found' });
    }
    const existing = hydrateOwnerProfile(existingRaw);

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
    const nidEncrypted = encryptPii(cleanNid);
    const nidHmac = computeNidBlindIndex(cleanNid);
    const nidMasked = maskNid(cleanNid);

    db.prepare(`
      UPDATE candidate_profiles
      SET full_name = ?,
          nid_number = ?,
          nid_encrypted = ?,
          nid_hmac = ?,
          nid_masked = ?,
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
      nidMasked,
      nidEncrypted,
      nidHmac,
      nidMasked,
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

    recordAuditLog(db, {
      actorId: req.user.id,
      actorRole: 'candidate',
      actorName: String(fullName).trim(),
      actionType: 'PROFILE_UPDATED',
      targetType: 'candidate_profile',
      targetId: existing.id,
      reason: `Updated candidate profile (${matchedDistrict.name}, ${matchedDistrict.division})`,
      createdAt: now,
    });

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

    const updated = hydrateOwnerProfile(
      db.prepare('SELECT * FROM candidate_profiles WHERE user_id = ?').get(req.user.id)
    );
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
  const isTestData = req.user.is_test_data ? 1 : 0;

  db.prepare(`
    INSERT INTO verifications (
      id, candidate_user_id, candidate_profile_id,
      requested_by_user_id, request_source, organization_name, target_role,
      district, division, status, risk_score, risk_level,
      is_test_data, submitted_at, created_at, updated_at
    ) VALUES (?, ?, ?, NULL, 'CANDIDATE_SELF', ?, ?, ?, ?, 'PENDING', 0, 'LOW', ?, ?, ?, ?)
  `).run(
    verificationId,
    req.user.id,
    profile.id,
    String(organizationName).trim(),
    String(targetRole).trim(),
    profile.district,
    profile.division,
    isTestData,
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
    targetType: 'verification',
    targetId: verificationId,
    reason: `Candidate started a verification request (${profile.district}, ${profile.division})`,
    createdAt: now,
  });

  return res.status(201).json({
    verification: hydrateVerification(db, verificationId, { includeFullNid: true }),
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
        if (req.file?.path) storage.remove(req.file.path);
        return res.status(404).json({ error: 'Verification request not found' });
      }
      if (verification.status === STATUS.VERIFIED) {
        if (req.file?.path) storage.remove(req.file.path);
        return res.status(409).json({
          error: 'Verified records are locked. Create a new request to add new documents.',
        });
      }
      if (!req.file) {
        return res.status(400).json({ error: 'Please select a document file to upload' });
      }

      const docType = String(req.body?.docType || 'OTHER').toUpperCase();
      if (!VALID_DOC_TYPES.has(docType)) {
        storage.remove(req.file.path);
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
        isTestData: Boolean(verification.is_test_data || req.user.is_test_data),
      });

      const hydrated = await runVerificationPipeline(db, {
        verificationId: verification.id,
        actor: { id: req.user.id, role: 'candidate', name: profile.full_name },
        autoTransition: req.body?.autoSubmit === 'true' || req.body?.autoSubmit === true,
      });

      return res.status(201).json({
        document: {
          ...doc,
          url: `/api/documents/${doc.id}/content`,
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
      const resolvedPath = path.isAbsolute(doc.stored_filename)
        ? doc.stored_filename
        : path.resolve(env.uploadDir, doc.stored_filename);
      storage.remove(resolvedPath);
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
      targetType: 'document',
      targetId: doc.id,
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
