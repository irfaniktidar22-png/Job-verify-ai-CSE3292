const express = require('express');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const multer = require('multer');
const env = require('../config/env');
const { getDb } = require('../db/database');
const { createRateLimiter } = require('../middleware/rateLimit');
const { verifyStoredPayloadIntegrity, maskNid, sha256Hex } = require('../services/cryptoReport');
const { hydrateVerification } = require('../services/pipelineService');
const { generateVerificationPdfBuffer } = require('../services/pdfReportService');

const router = express.Router();

const publicLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: env.nodeEnv === 'production' ? 60 : 500,
  message: 'Too many public verification lookups. Please wait a minute.',
});

router.use(publicLimiter);

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

function lookupVerification(db, tokenOrHash) {
  const input = String(tokenOrHash || '').trim();
  if (!input || input.length > 128) return null;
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
  const hydrated = hydrateVerification(db, verification.id, { includeFullNid: false });
  const cryptoIntegrity = verifyStoredPayloadIntegrity(verification);
  const ocrSummary = JSON.parse(verification.ocr_summary_json || '{}');
  const fraudFindings = JSON.parse(verification.fraud_findings_json || '[]');
  const verifiedEvidence = (hydrated.evidence || []).filter(
    (e) => e.evidence_status === 'VERIFIED_BY_SOURCE'
  );

  return {
    verified: cryptoIntegrity.isValid,
    isTestData: Boolean(verification.is_test_data),
    aiScreeningDisclaimer: hydrated.aiScreeningDisclaimer,
    verificationId: verification.id,
    verificationToken: verification.verification_token,
    status: verification.status,
    riskScore: verification.risk_score,
    riskLevel: verification.risk_level,
    riskSummary: {
      advisoryOnly: true,
      checksPassed: ocrSummary.checksPassed ?? null,
      totalChecks: ocrSummary.totalChecks ?? 8,
      checkBreakdown: ocrSummary.checkBreakdown || [],
    },
    evidenceSummary: {
      verifiedSourcesCount: verifiedEvidence.length,
      sources: verifiedEvidence.map((e) => ({
        sourceCode: e.source_code,
        sourceName: e.source_name,
        referenceNumber: e.reference_number,
        verifiedAt: e.verified_at,
        isSimulated: Boolean(e.is_simulated || e.is_test_data),
      })),
    },
    manualReviewsCount: hydrated.manualReviews?.length || 0,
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
      fullName: hydrated.profile?.full_name,
      nidMasked: hydrated.profile?.nid_masked || maskNid(hydrated.profile?.nid_number),
      headline: hydrated.profile?.headline,
      highestEducation: hydrated.profile?.highest_education,
      institutionName: hydrated.profile?.institution_name,
      currentEmployer: hydrated.profile?.current_employer,
    },
    cryptographicProof: {
      algorithm: 'SHA-256',
      storedSha256: cryptoIntegrity.storedSha256,
      recomputedSha256: cryptoIntegrity.recomputedSha256,
      hashesMatch: cryptoIntegrity.hashesMatch,
      tamperStatus: cryptoIntegrity.tamperStatus,
      qrDataUrl: verification.qr_data_url,
    },
    documents: (hydrated.documents || []).map((d) => ({
      id: d.id,
      doc_type: d.doc_type,
      original_filename: d.original_filename,
      file_size: d.file_size,
      file_sha256: d.file_sha256,
      ocr_provider: d.ocr_provider,
      ocr_confidence: d.ocr_confidence,
      created_at: d.created_at,
    })),
    auditLogs: (hydrated.auditLogs || []).map((l) => ({
      id: l.id,
      from_status: l.from_status,
      to_status: l.to_status,
      actor_role: l.actor_role,
      actor_name: l.actor_name,
      action_type: l.action_type,
      reason: l.reason,
      created_at: l.created_at,
    })),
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
    reportTitle: 'JobVerify AI — Public Verification Report',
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

router.get('/verify/:tokenOrHash/report.pdf', async (req, res, next) => {
  try {
    const db = getDb();
    const verification = lookupVerification(db, req.params.tokenOrHash);
    if (!verification) {
      return res.status(404).json({ error: 'No verification record matches this token or hash.' });
    }

    const hydrated = hydrateVerification(db, verification.id, { includeFullNid: false });
    const pdfBuffer = await generateVerificationPdfBuffer(hydrated);
    const filename = `job-verify-public-${verification.verification_token || verification.id.slice(0, 8)}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    return res.send(pdfBuffer);
  } catch (err) {
    return next(err);
  }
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
    .prepare(
      'SELECT id, doc_type, original_filename, file_sha256, file_size FROM documents WHERE verification_id = ?'
    )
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
  if (!env.enableDemoAccounts) {
    return res.status(404).json({ error: 'Sample test files are disabled in production mode.' });
  }
  const samplesDir = path.resolve(__dirname, '../../../samples');
  if (!fs.existsSync(samplesDir)) {
    return res.json({ isSyntheticDemoData: true, samples: [] });
  }
  const files = fs.readdirSync(samplesDir).map((name) => {
    const stat = fs.statSync(path.join(samplesDir, name));
    return {
      filename: name,
      size: stat.size,
      downloadUrl: `/samples/${encodeURIComponent(name)}`,
      isSyntheticTest: true,
      isTamperTest: name.includes('tamper') || name.includes('mismatch') || name.includes('forged'),
    };
  });
  return res.json({ isSyntheticDemoData: true, samples: files });
});

module.exports = router;
