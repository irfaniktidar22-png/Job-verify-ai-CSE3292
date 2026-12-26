const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const env = require('../config/env');
const storage = require('./storageService');
const { extractDocumentWithOcr } = require('./ocrService');
const { analyzeVerificationFraud } = require('./fraudDetector');
const { STATUS, recordAuditLog, transitionVerification } = require('./stateMachine');
const { verifyStoredPayloadIntegrity, maskNid, resolveProfileNid } = require('./cryptoReport');
const { getCaseEvidenceAndReviews, checkEvidenceGate } = require('./evidenceService');
const { publishVerificationEvent } = require('./liveEventsService');

async function ingestDocument(db, {
  verificationId,
  candidateUserId,
  docType,
  file,
  profile,
  actor,
  customTextHint = '',
  isTestData = false,
}) {
  const buffer = fs.readFileSync(file.path);
  const fileSha256 = crypto.createHash('sha256').update(buffer).digest('hex');

  const ocrResult = await extractDocumentWithOcr({
    filePath: file.path,
    buffer,
    mimeType: file.mimetype,
    docType,
    profile,
    customTextHint,
  });

  // Reject binary executables/disguised unknown payloads immediately
  if (!['application/pdf', 'image/png', 'image/jpeg', 'image/webp'].includes(ocrResult.binaryInspection?.detectedMagicType)) {
    storage.remove(file.path);
    const err = new Error(
      'Uploaded file signature is unrecognized or unsupported. Upload a valid PDF, PNG, JPEG, or WebP document.'
    );
    err.statusCode = 415;
    throw err;
  }

  const verification = db
    .prepare('SELECT status, is_test_data FROM verifications WHERE id = ?')
    .get(verificationId);

  const docId = crypto.randomUUID();
  const now = new Date().toISOString();
  const effectiveTestFlag = isTestData || verification?.is_test_data ? 1 : 0;
  // Store relative path inside uploadDir so SQLite DB + uploads folder remain portable across OS/machines
  const portableRelativePath = path
    .relative(env.uploadDir, file.path)
    .replace(/\\/g, '/') || file.filename;

  db.prepare(`
    INSERT INTO documents (
      id, verification_id, candidate_user_id, doc_type,
      original_filename, stored_filename, storage_path, storage_driver,
      mime_type, file_size, file_sha256,
      ocr_status, ocr_provider, ocr_confidence, extracted_text,
      extracted_fields_json, metadata_flags_json, is_test_data, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    docId,
    verificationId,
    candidateUserId,
    docType,
    file.originalname,
    file.filename,
    portableRelativePath,
    storage.driver,
    file.mimetype,
    file.size,
    fileSha256,
    'COMPLETED',
    ocrResult.provider,
    ocrResult.confidence,
    ocrResult.rawText,
    JSON.stringify(ocrResult.extractedFields || {}),
    JSON.stringify(ocrResult.metadataFlags || []),
    effectiveTestFlag,
    now
  );

  recordAuditLog(db, {
    verificationId,
    fromStatus: verification?.status || STATUS.PENDING,
    toStatus: verification?.status || STATUS.PENDING,
    actorId: actor?.id || candidateUserId,
    actorRole: actor?.role || 'candidate',
    actorName: actor?.name || profile?.full_name || 'Candidate',
    actionType: 'DOCUMENT_ADDED',
    targetType: 'document',
    targetId: docId,
    reason: `Added ${docType} (${file.originalname}) via ${ocrResult.provider}`,
    metadata: {
      documentId: docId,
      docType,
      fileSha256,
      ocrProvider: ocrResult.provider,
      ocrConfidence: ocrResult.confidence,
      metadataFlags: ocrResult.metadataFlags.length,
    },
    createdAt: now,
  });

  publishVerificationEvent(verificationId, 'DOCUMENT_ADDED', {
    documentId: docId,
    docType,
    ocrProvider: ocrResult.provider,
  });

  return db.prepare('SELECT * FROM documents WHERE id = ?').get(docId);
}

async function runVerificationPipeline(db, {
  verificationId,
  actor = { id: null, role: 'system', name: 'Job Verify AI' },
  autoTransition = true,
}) {
  const verification = db.prepare('SELECT * FROM verifications WHERE id = ?').get(verificationId);
  if (!verification) {
    const err = new Error('Verification record not found');
    err.statusCode = 404;
    throw err;
  }

  const profile = db
    .prepare('SELECT * FROM candidate_profiles WHERE id = ?')
    .get(verification.candidate_profile_id);
  const documents = db
    .prepare('SELECT * FROM documents WHERE verification_id = ? ORDER BY created_at ASC')
    .all(verificationId);

  const fraudReport = analyzeVerificationFraud(db, { verification, profile, documents });

  const ocrSummary = {
    advisoryOnly: true,
    totalDocuments: documents.length,
    providersUsed: [...new Set(documents.map((d) => d.ocr_provider).filter(Boolean))],
    averageConfidence:
      documents.length > 0
        ? Number(
            (
              documents.reduce((sum, d) => sum + Number(d.ocr_confidence || 0), 0) / documents.length
            ).toFixed(2)
          )
        : 0,
    consolidatedFields: documents.reduce((acc, doc) => {
      const parsed = JSON.parse(doc.extracted_fields_json || '{}');
      return {
        ...acc,
        ...Object.fromEntries(Object.entries(parsed).filter(([, v]) => v !== null && v !== '')),
      };
    }, {}),
    checksPassed: fraudReport.checksPassed,
    totalChecks: fraudReport.totalChecks,
    checkBreakdown: fraudReport.checkBreakdown,
    recommendation: fraudReport.recommendation,
    scannedAt: new Date().toISOString(),
  };

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE verifications
    SET risk_score = ?,
        risk_level = ?,
        fraud_findings_json = ?,
        ocr_summary_json = ?,
        updated_at = ?
    WHERE id = ?
  `).run(
    fraudReport.riskScore,
    fraudReport.riskLevel,
    JSON.stringify(fraudReport.findings),
    JSON.stringify(ocrSummary),
    now,
    verificationId
  );

  recordAuditLog(db, {
    verificationId,
    fromStatus: verification.status,
    toStatus: verification.status,
    actorId: actor?.id || null,
    actorRole: actor?.role || 'system',
    actorName: actor?.name || 'Job Verify AI',
    actionType: 'DOCUMENT_CHECK',
    targetType: 'verification',
    targetId: verificationId,
    reason: `AI screening finished (advisory only): Risk ${fraudReport.riskScore}/100 (${fraudReport.riskLevel}), ${fraudReport.findings.length} finding(s)`,
    metadata: {
      advisoryOnly: true,
      riskScore: fraudReport.riskScore,
      riskLevel: fraudReport.riskLevel,
      recommendation: fraudReport.recommendation,
    },
    createdAt: now,
  });

  if (autoTransition) {
    let latestStatus = verification.status;
    if (latestStatus === STATUS.PENDING) {
      const updated = await transitionVerification(db, {
        verificationId,
        toStatus: STATUS.UNDER_REVIEW,
        actor: { id: actor?.id || null, role: 'system', name: 'Job Verify AI' },
        reason: 'AI screening finished; forwarded for manual review & source evidence check.',
      });
      latestStatus = updated.status;
    }

    if (latestStatus === STATUS.UNDER_REVIEW && fraudReport.riskLevel === 'HIGH') {
      const topReasons = fraudReport.findings
        .slice(0, 2)
        .map((f) => f.title)
        .join('; ');
      await transitionVerification(db, {
        verificationId,
        toStatus: STATUS.FLAGGED,
        actor: { id: null, role: 'system', name: 'AI Risk Screening' },
        reason: `Auto-flagged due to high advisory risk (${fraudReport.riskScore}/100): ${topReasons}`,
      });
    } else if (latestStatus === STATUS.FLAGGED && fraudReport.riskLevel !== 'HIGH') {
      await transitionVerification(db, {
        verificationId,
        toStatus: STATUS.UNDER_REVIEW,
        actor: { id: actor?.id || null, role: 'system', name: 'Job Verify AI' },
        reason: `Updated documents cleared high-risk alerts (Risk ${fraudReport.riskScore}/100); returned to Under Review.`,
      });
    }
  }

  publishVerificationEvent(verificationId, 'PIPELINE_COMPLETED', {
    riskScore: fraudReport.riskScore,
    riskLevel: fraudReport.riskLevel,
  });

  return hydrateVerification(db, verificationId);
}

function hydrateVerification(db, verificationId, { includeFullNid = true } = {}) {
  const verification = db.prepare('SELECT * FROM verifications WHERE id = ?').get(verificationId);
  if (!verification) return null;

  const profile = db
    .prepare('SELECT * FROM candidate_profiles WHERE id = ?')
    .get(verification.candidate_profile_id);
  const documents = db
    .prepare('SELECT * FROM documents WHERE verification_id = ? ORDER BY created_at ASC')
    .all(verificationId)
    .map((doc) => ({
      ...doc,
      url: doc.stored_filename.startsWith('samples/')
        ? storage.getPublicUrl(doc.stored_filename)
        : `/api/documents/${doc.id}/content`,
      extractedFields: JSON.parse(doc.extracted_fields_json || '{}'),
      metadataFlags: JSON.parse(doc.metadata_flags_json || '[]'),
    }));

  const auditLogs = db
    .prepare('SELECT * FROM audit_logs WHERE verification_id = ? ORDER BY seq_no ASC, created_at ASC')
    .all(verificationId)
    .map((log) => ({
      ...log,
      metadata: JSON.parse(log.metadata_json || '{}'),
    }));

  const { evidence, manualReviews, summary: evidenceSummary } = getCaseEvidenceAndReviews(
    db,
    verificationId
  );
  const evidenceGate = checkEvidenceGate(db, verification);
  const cryptoIntegrity = verifyStoredPayloadIntegrity(verification);

  const plainNid = resolveProfileNid(profile);
  const maskedNid = profile?.nid_masked || maskNid(plainNid);

  return {
    ...verification,
    isTestData: Boolean(verification.is_test_data),
    aiScreeningDisclaimer:
      'AI OCR and fraud scoring are advisory screening signals only. VERIFIED status requires verified source evidence.',
    fraudFindings: JSON.parse(verification.fraud_findings_json || '[]'),
    ocrSummary: JSON.parse(verification.ocr_summary_json || '{}'),
    profile: profile
      ? {
          ...profile,
          nid_encrypted: undefined,
          nid_hmac: undefined,
          nid_number: includeFullNid ? plainNid : maskedNid,
          nid_masked: maskedNid,
        }
      : null,
    documents,
    evidence,
    manualReviews,
    evidenceSummary,
    evidenceGate,
    auditLogs,
    cryptoIntegrity,
  };
}

module.exports = {
  ingestDocument,
  runVerificationPipeline,
  hydrateVerification,
};
