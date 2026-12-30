const express = require('express');
const { getDb } = require('../db/database');
const { authenticate, authenticateStream, signStreamToken } = require('../middleware/auth');
const { STATUS, transitionVerification } = require('../services/stateMachine');
const { runVerificationPipeline, hydrateVerification } = require('../services/pipelineService');
const { hasActiveRecruiterConsent } = require('../services/consentService');
const {
  listEvidenceSources,
  addEvidenceRecord,
  recordManualReview,
} = require('../services/evidenceService');
const { generateVerificationPdfBuffer } = require('../services/pdfReportService');
const { subscribeVerificationEvents } = require('../services/liveEventsService');

const router = express.Router();

function authorizeCaseAccess(db, req, verification) {
  if (!verification) return false;
  if (req.user.role === 'admin') return true;
  if (req.user.role === 'candidate') {
    return verification.candidate_user_id === req.user.id;
  }
  if (req.user.role === 'recruiter') {
    return hasActiveRecruiterConsent(db, {
      recruiterUserId: req.user.id,
      verificationId: verification.id,
    });
  }
  return false;
}

router.get('/evidence-sources/catalog', authenticate, (_req, res) => {
  const db = getDb();
  return res.json({
    sources: listEvidenceSources(db, { includeSimulated: true }),
  });
});

router.post('/:id/stream-token', authenticate, (req, res) => {
  const db = getDb();
  const raw = db.prepare('SELECT * FROM verifications WHERE id = ?').get(req.params.id);
  if (!raw) {
    return res.status(404).json({ error: 'Verification case not found' });
  }
  if (!authorizeCaseAccess(db, req, raw)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  return res.json({
    streamToken: signStreamToken({ userId: req.user.id, verificationId: raw.id }),
    expiresInSeconds: 60,
  });
});

router.get('/:id/events', authenticateStream, (req, res) => {
  const db = getDb();
  const raw = db.prepare('SELECT * FROM verifications WHERE id = ?').get(req.params.id);
  if (!raw) {
    return res.status(404).json({ error: 'Verification case not found' });
  }
  if (!authorizeCaseAccess(db, req, raw)) {
    return res.status(403).json({ error: 'Consent or authorization required for live stream' });
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(
    `data: ${JSON.stringify({
      eventType: 'CONNECTED',
      verificationId: raw.id,
      status: raw.status,
      timestamp: new Date().toISOString(),
    })}\n\n`
  );

  const unsubscribe = subscribeVerificationEvents(raw.id, (event) => {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  });

  const keepAlive = setInterval(() => {
    res.write(': keepalive\n\n');
  }, 20000);

  req.on('close', () => {
    clearInterval(keepAlive);
    unsubscribe();
  });
});

router.use(authenticate);

router.get('/:id', (req, res) => {
  const db = getDb();
  const raw = db.prepare('SELECT * FROM verifications WHERE id = ?').get(req.params.id);
  if (!raw) {
    return res.status(404).json({ error: 'Verification case not found' });
  }
  if (!authorizeCaseAccess(db, req, raw)) {
    return res.status(403).json({
      error: 'You do not have access to this verification case (candidate consent required for recruiters).',
    });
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
    if (!authorizeCaseAccess(db, req, raw)) {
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
      verification: hydrateVerification(db, hydrated.id, {
        includeFullNid: req.user.role === 'candidate',
      }),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/evidence', (req, res, next) => {
  try {
    const db = getDb();
    const raw = db.prepare('SELECT * FROM verifications WHERE id = ?').get(req.params.id);
    if (!raw) {
      return res.status(404).json({ error: 'Verification case not found' });
    }
    if (!['admin', 'recruiter'].includes(req.user.role) || !authorizeCaseAccess(db, req, raw)) {
      return res.status(403).json({
        error: 'Only administrators or consented recruiters can submit source evidence.',
      });
    }

    const {
      documentId = null,
      sourceCode,
      referenceNumber,
      verifierContactMasked = '',
      notes = '',
      autoVerify = false,
    } = req.body || {};

    const evidence = addEvidenceRecord(db, {
      verificationId: raw.id,
      documentId,
      sourceCode,
      referenceNumber,
      verifierContactMasked,
      notes,
      actor: {
        id: req.user.id,
        role: req.user.role,
        name: req.user.organization_name || req.user.full_name,
      },
      autoVerify: req.user.role === 'admin' && Boolean(autoVerify),
    });

    return res.status(201).json({
      evidence,
      verification: hydrateVerification(db, raw.id, { includeFullNid: false }),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/manual-review', (req, res, next) => {
  try {
    const db = getDb();
    const raw = db.prepare('SELECT * FROM verifications WHERE id = ?').get(req.params.id);
    if (!raw) {
      return res.status(404).json({ error: 'Verification case not found' });
    }
    if (!['admin', 'recruiter'].includes(req.user.role) || !authorizeCaseAccess(db, req, raw)) {
      return res.status(403).json({
        error: 'Only administrators or consented recruiters can submit manual reviews.',
      });
    }

    const { checklist = {}, decision, notes } = req.body || {};
    const review = recordManualReview(db, {
      verificationId: raw.id,
      reviewer: {
        id: req.user.id,
        role: req.user.role,
        name: req.user.organization_name || req.user.full_name,
      },
      checklist,
      decision,
      notes,
    });

    return res.status(201).json({
      manualReview: review,
      verification: hydrateVerification(db, raw.id, { includeFullNid: false }),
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

    if (!['admin', 'recruiter'].includes(req.user.role) || !authorizeCaseAccess(db, req, raw)) {
      return res.status(403).json({
        error: 'Only administrators or consented recruiters can update verification status.',
      });
    }

    const { toStatus, reason, reviewerNotes } = req.body || {};
    if (!toStatus) {
      return res.status(400).json({ error: 'toStatus is required' });
    }

    // Final VERIFIED approval is performed by Admin after verified source evidence
    if (toStatus === STATUS.VERIFIED && req.user.role !== 'admin') {
      return res.status(403).json({
        error:
          'Final VERIFIED approval requires Administrator adjudication of reliable source evidence. Submit a manual recommendation or source evidence for Admin approval.',
      });
    }

    const requestOrigin = req.get('host') ? `${req.protocol}://${req.get('host')}` : null;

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
      baseUrl: requestOrigin,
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
  if (!authorizeCaseAccess(db, req, raw)) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const hydrated = hydrateVerification(db, raw.id, { includeFullNid: false });
  const report = {
    reportTitle: 'JobVerify AI — Verification Report',
    isTestData: Boolean(hydrated.is_test_data),
    generatedAt: new Date().toISOString(),
    verificationId: hydrated.id,
    verificationToken: hydrated.verification_token || 'NOT_ISSUED_YET',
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
    aiScreening: {
      advisoryOnly: true,
      disclaimer: hydrated.aiScreeningDisclaimer,
      riskScore: hydrated.risk_score,
      riskLevel: hydrated.risk_level,
      findingsCount: hydrated.fraudFindings.length,
      findings: hydrated.fraudFindings,
    },
    manualVerification: {
      evidenceSummary: hydrated.evidenceSummary,
      evidenceRecords: hydrated.evidence,
      manualReviews: hydrated.manualReviews,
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

router.get('/:id/report.pdf', async (req, res, next) => {
  try {
    const db = getDb();
    const raw = db.prepare('SELECT * FROM verifications WHERE id = ?').get(req.params.id);
    if (!raw) {
      return res.status(404).json({ error: 'Verification case not found' });
    }
    if (!authorizeCaseAccess(db, req, raw)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const hydrated = hydrateVerification(db, raw.id, { includeFullNid: false });
    const pdfBuffer = await generateVerificationPdfBuffer(hydrated);
    const filename = `job-verify-report-${hydrated.verification_token || hydrated.id.slice(0, 8)}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    return res.send(pdfBuffer);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
