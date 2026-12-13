const express = require('express');
const { getDb } = require('../db/database');
const { authenticate } = require('../middleware/auth');
const { transitionVerification } = require('../services/stateMachine');
const { runVerificationPipeline, hydrateVerification } = require('../services/pipelineService');

const router = express.Router();

router.use(authenticate);

function authorizeCaseAccess(req, verification) {
  if (!verification) return false;
  if (req.user.role === 'recruiter') return true;
  return req.user.role === 'candidate' && verification.candidate_user_id === req.user.id;
}

router.get('/:id', (req, res) => {
  const db = getDb();
  const raw = db.prepare('SELECT * FROM verifications WHERE id = ?').get(req.params.id);
  if (!raw) {
    return res.status(404).json({ error: 'Verification case not found' });
  }
  if (!authorizeCaseAccess(req, raw)) {
    return res.status(403).json({ error: 'You do not have access to this verification case' });
  }

  const includeFullNid = req.user.role === 'candidate';
  return res.json({
    verification: hydrateVerification(db, raw.id, { includeFullNid }),
  });
});

router.post('/:id/run-pipeline', async (req, res, next) => {
  try {
    const db = getDb();
    const raw = db.prepare('SELECT * FROM verifications WHERE id = ?').get(req.params.id);
    if (!raw) {
      return res.status(404).json({ error: 'Verification case not found' });
    }
    if (!authorizeCaseAccess(req, raw)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const hydrated = await runVerificationPipeline(db, {
      verificationId: raw.id,
      actor: {
        id: req.user.id,
        role: req.user.role,
        name: req.user.organization_name || req.user.full_name,
      },
      autoTransition: req.body?.autoTransition !== false,
    });

    return res.json({
      verification: hydrated,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/transition', async (req, res, next) => {
  try {
    const db = getDb();
    const raw = db.prepare('SELECT * FROM verifications WHERE id = ?').get(req.params.id);
    if (!raw) {
      return res.status(404).json({ error: 'Verification case not found' });
    }

    if (req.user.role !== 'recruiter') {
      return res.status(403).json({
        error: 'Only authorized recruiters / compliance officers can perform verification status decisions.',
      });
    }

    const { toStatus, reason, reviewerNotes } = req.body || {};
    if (!toStatus) {
      return res.status(400).json({ error: 'toStatus is required' });
    }

    await transitionVerification(db, {
      verificationId: raw.id,
      toStatus,
      actor: {
        id: req.user.id,
        role: req.user.role,
        name: req.user.organization_name || req.user.full_name,
      },
      reason: reason || `Reviewer decision: ${toStatus}`,
      reviewerNotes: reviewerNotes !== undefined ? String(reviewerNotes) : null,
    });

    return res.json({
      verification: hydrateVerification(db, raw.id, { includeFullNid: false }),
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id/report', (req, res) => {
  const db = getDb();
  const raw = db.prepare('SELECT * FROM verifications WHERE id = ?').get(req.params.id);
  if (!raw) {
    return res.status(404).json({ error: 'Verification case not found' });
  }
  if (!authorizeCaseAccess(req, raw)) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const hydrated = hydrateVerification(db, raw.id, { includeFullNid: false });
  const report = {
    reportTitle: 'Job Verify AI — Official Verification Audit Report (BD-64)',
    courseReference: 'CSE 3292',
    generatedAt: new Date().toISOString(),
    verificationId: hydrated.id,
    verificationToken: hydrated.verification_token || 'PENDING_ISSUANCE',
    status: hydrated.status,
    candidate: {
      fullName: hydrated.profile?.full_name,
      nidMasked: hydrated.profile?.nid_masked,
      district: hydrated.district,
      division: hydrated.division,
      highestEducation: hydrated.profile?.highest_education,
      institutionName: hydrated.profile?.institution_name,
      headline: hydrated.profile?.headline,
    },
    organizationContext: {
      requestedBy: hydrated.organization_name,
      targetRole: hydrated.target_role,
      requestSource: hydrated.request_source,
    },
    riskAssessment: {
      riskScore: hydrated.risk_score,
      riskLevel: hydrated.risk_level,
      findingsCount: hydrated.fraudFindings.length,
      findings: hydrated.fraudFindings,
    },
    cryptographicProof: {
      payloadSha256: hydrated.payload_sha256,
      integrity: hydrated.cryptoIntegrity,
      canonicalPayload: hydrated.canonical_payload_json
        ? JSON.parse(hydrated.canonical_payload_json)
        : null,
    },
    documents: hydrated.documents.map((d) => ({
      docType: d.doc_type,
      filename: d.original_filename,
      fileSha256: d.file_sha256,
      ocrProvider: d.ocr_provider,
      ocrConfidence: d.ocr_confidence,
      extractedFields: d.extractedFields,
    })),
    timestamps: {
      submittedAt: hydrated.submitted_at,
      reviewedAt: hydrated.reviewed_at,
      verifiedAt: hydrated.verified_at,
      flaggedAt: hydrated.flagged_at,
      rejectedAt: hydrated.rejected_at,
    },
    auditHistory: hydrated.auditLogs,
  };

  if (req.query.download === '1') {
    const filename = `job-verify-report-${hydrated.verification_token || hydrated.id.slice(0, 8)}.json`;
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  }
  return res.json(report);
});

module.exports = router;
