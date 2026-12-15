const express = require('express');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const multer = require('multer');
const { getDb } = require('../db/database');
const { verifyStoredPayloadIntegrity, maskNid, sha256Hex } = require('../services/cryptoReport');

const router = express.Router();

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

function lookupVerification(db, tokenOrHash) {
  const input = String(tokenOrHash || '').trim();
  if (!input) return null;
  return db
    .prepare(
      `SELECT * FROM verifications
       WHERE UPPER(verification_token) = UPPER(?)
          OR LOWER(payload_sha256) = LOWER(?)
       LIMIT 1`
    )
    .get(input, input);
}

function buildPublicVerificationResponse(db, verification) {
  const profile = db
    .prepare('SELECT * FROM candidate_profiles WHERE id = ?')
    .get(verification.candidate_profile_id);
  const documents = db
    .prepare(
      'SELECT id, doc_type, original_filename, file_size, file_sha256, ocr_provider, ocr_confidence, created_at FROM documents WHERE verification_id = ? ORDER BY created_at ASC'
    )
    .all(verification.id);
  const auditLogs = db
    .prepare(
      'SELECT id, from_status, to_status, actor_role, actor_name, action_type, reason, created_at FROM audit_logs WHERE verification_id = ? ORDER BY created_at ASC'
    )
    .all(verification.id);

  const cryptoIntegrity = verifyStoredPayloadIntegrity(verification);
  const ocrSummary = JSON.parse(verification.ocr_summary_json || '{}');
  const fraudFindings = JSON.parse(verification.fraud_findings_json || '[]');

  return {
    verified: cryptoIntegrity.isValid,
    verificationToken: verification.verification_token,
    status: verification.status,
    riskScore: verification.risk_score,
    riskLevel: verification.risk_level,
    riskSummary: {
      checksPassed: ocrSummary.checksPassed ?? null,
      totalChecks: ocrSummary.totalChecks ?? 8,
      checkBreakdown: ocrSummary.checkBreakdown || [],
    },
    fraudFindings,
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
  };
}

router.get('/verify/:tokenOrHash', (req, res) => {
  const input = String(req.params.tokenOrHash || '').trim();
  if (!input) {
    return res.status(400).json({ error: 'Verification token or SHA-256 hash is required' });
  }

  const db = getDb();
  const verification = lookupVerification(db, input);
  if (!verification) {
    return res.status(404).json({
      verified: false,
      error: 'No verification record matches this token or SHA-256 hash.',
    });
  }

  return res.json(buildPublicVerificationResponse(db, verification));
});

router.get('/verify/:tokenOrHash/report', (req, res) => {
  const db = getDb();
  const verification = lookupVerification(db, req.params.tokenOrHash);
  if (!verification) {
    return res.status(404).json({ error: 'No verification record matches this token or hash.' });
  }

  const payload = buildPublicVerificationResponse(db, verification);
  const report = {
    reportTitle: 'Job Verify AI — Public Verification Report (CSE Project)',
    generatedAt: new Date().toISOString(),
    ...payload,
    cryptographicProof: {
      ...payload.cryptographicProof,
      qrDataUrl: undefined,
    },
  };

  if (req.query.download === '1') {
    const filename = `job-verify-public-${verification.verification_token || verification.id.slice(0, 8)}.json`;
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  }
  return res.json(report);
});

router.post('/verify/:tokenOrHash/check-file', memoryUpload.single('document'), (req, res) => {
  const db = getDb();
  const verification = lookupVerification(db, req.params.tokenOrHash);
  if (!verification) {
    return res.status(404).json({ error: 'No verification record matches this token or hash.' });
  }
  if (!req.file) {
    return res.status(400).json({ error: 'Please select a file to check its SHA-256 hash.' });
  }

  const uploadedSha256 = sha256Hex(req.file.buffer);
  const uploadedBuf = Buffer.from(uploadedSha256, 'utf8');

  const documents = db
    .prepare('SELECT id, doc_type, original_filename, file_sha256, file_size FROM documents WHERE verification_id = ?')
    .all(verification.id);

  const matchedDoc = documents.find((doc) => {
    const docBuf = Buffer.from(String(doc.file_sha256 || ''), 'utf8');
    return docBuf.length === uploadedBuf.length && crypto.timingSafeEqual(docBuf, uploadedBuf);
  });

  return res.json({
    matched: Boolean(matchedDoc),
    uploadedFilename: req.file.originalname,
    uploadedSize: req.file.size,
    uploadedSha256,
    matchedDocument: matchedDoc || null,
    message: matchedDoc
      ? `Exact SHA-256 match with verified document "${matchedDoc.original_filename}".`
      : 'Hash mismatch: this file does not match any verified document in this record.',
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
