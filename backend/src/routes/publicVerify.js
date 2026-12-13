const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const { getDb } = require('../db/database');
const { verifyStoredPayloadIntegrity, maskNid } = require('../services/cryptoReport');

const router = express.Router();

router.get('/verify/:tokenOrHash', (req, res) => {
  const input = String(req.params.tokenOrHash || '').trim();
  if (!input) {
    return res.status(400).json({ error: 'Verification token or SHA-256 hash is required' });
  }

  const db = getDb();
  const verification = db
    .prepare(
      `SELECT * FROM verifications
       WHERE UPPER(verification_token) = UPPER(?)
          OR LOWER(payload_sha256) = LOWER(?)
       LIMIT 1`
    )
    .get(input, input);

  if (!verification) {
    return res.status(404).json({
      verified: false,
      error: 'No sealed verification record matches this token or SHA-256 fingerprint.',
    });
  }

  const profile = db
    .prepare('SELECT * FROM candidate_profiles WHERE id = ?')
    .get(verification.candidate_profile_id);
  const documents = db
    .prepare(
      'SELECT id, doc_type, original_filename, file_sha256, ocr_provider, ocr_confidence, created_at FROM documents WHERE verification_id = ? ORDER BY created_at ASC'
    )
    .all(verification.id);
  const auditLogs = db
    .prepare(
      'SELECT id, from_status, to_status, actor_role, actor_name, action_type, reason, created_at FROM audit_logs WHERE verification_id = ? ORDER BY created_at ASC'
    )
    .all(verification.id);

  const cryptoIntegrity = verifyStoredPayloadIntegrity(verification);

  return res.json({
    verified: cryptoIntegrity.isValid,
    verificationToken: verification.verification_token,
    status: verification.status,
    riskScore: verification.risk_score,
    riskLevel: verification.risk_level,
    district: verification.district,
    division: verification.division,
    organizationName: verification.organization_name,
    targetRole: verification.target_role,
    timestamps: {
      submittedAt: verification.submitted_at,
      reviewedAt: verification.reviewed_at,
      verifiedAt: verification.verified_at,
      flaggedAt: verification.flagged_at,
      rejectedAt: verification.rejected_at,
    },
    candidateSummary: {
      fullName: profile?.full_name,
      nidMasked: maskNid(profile?.nid_number),
      headline: profile?.headline,
      highestEducation: profile?.highest_education,
      institutionName: profile?.institution_name,
      currentEmployer: profile?.current_employer,
    },
    cryptographicProof: {
      algorithm: 'SHA-256',
      storedSha256: cryptoIntegrity.storedSha256,
      recomputedSha256: cryptoIntegrity.recomputedSha256,
      hashesMatch: cryptoIntegrity.hashesMatch,
      tamperStatus: cryptoIntegrity.tamperStatus,
      qrDataUrl: verification.qr_data_url,
    },
    documents,
    auditLogs,
  });
});

router.get('/samples', (_req, res) => {
  const samplesDir = path.resolve(__dirname, '../../../samples');
  if (!fs.existsSync(samplesDir)) {
    return res.json({ samples: [] });
  }
  const files = fs.readdirSync(samplesDir).map((name) => {
    const stat = fs.statSync(path.join(samplesDir, name));
    return {
      filename: name,
      size: stat.size,
      downloadUrl: `/samples/${encodeURIComponent(name)}`,
      isTamperTest: name.includes('tamper') || name.includes('mismatch') || name.includes('forged'),
    };
  });
  return res.json({ samples: files });
});

module.exports = router;
