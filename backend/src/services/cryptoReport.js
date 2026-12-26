const crypto = require('node:crypto');
const QRCode = require('qrcode');
const env = require('../config/env');
const { decryptPii, maskNid } = require('../config/crypto');

function sortDeep(value) {
  if (Array.isArray(value)) {
    return value.map(sortDeep);
  }
  if (value && typeof value === 'object') {
    return Object.keys(value)
      .sort()
      .reduce((acc, key) => {
        acc[key] = sortDeep(value[key]);
        return acc;
      }, {});
  }
  return value;
}

function resolveProfileNid(profile) {
  if (!profile) return '';
  if (profile.nid_encrypted) {
    try {
      return decryptPii(profile.nid_encrypted);
    } catch {
      // Fallback if migrating legacy row
    }
  }
  return String(profile.nid_number || '');
}

function sha256Hex(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function generateVerificationToken(existingToken) {
  if (existingToken) return existingToken;
  const year = new Date().getUTCFullYear();
  const suffix = crypto.randomInt(100000, 999999);
  return `JV-BD-${year}-${suffix}`;
}

function buildCanonicalPayload({ verification, profile, documents, evidence = [] }) {
  const plainNid = resolveProfileNid(profile);
  const verifiedEvidence = (evidence || []).filter((e) => e.evidence_status === 'VERIFIED_BY_SOURCE');

  const canonicalObject = sortDeep({
    issuer: 'JobVerify AI (CSE3292)',
    standard: 'JV-BD-EVIDENCE-V2',
    isTestData: Boolean(verification.is_test_data),
    verificationId: verification.id,
    verificationToken: verification.verification_token,
    verifiedAt: verification.verified_at || new Date().toISOString(),
    candidate: {
      profileId: profile.id,
      fullName: profile.full_name,
      nidMasked: profile.nid_masked || maskNid(plainNid),
      nidDigestSha256: sha256Hex(String(plainNid).trim()),
      dateOfBirth: profile.date_of_birth,
      district: verification.district,
      division: verification.division,
      highestEducation: profile.highest_education || '',
      institutionName: profile.institution_name || '',
    },
    riskAssessment: {
      advisoryOnly: true,
      riskScore: verification.risk_score,
      riskLevel: verification.risk_level,
    },
    evidenceSummary: verifiedEvidence.map((e) => ({
      id: e.id,
      sourceCode: e.source_code,
      referenceNumber: e.reference_number,
      verifiedAt: e.verified_at,
    })),
    documents: (documents || []).map((doc) => ({
      id: doc.id,
      docType: doc.doc_type,
      fileSha256: doc.file_sha256,
      ocrProvider: doc.ocr_provider,
    })),
  });

  return JSON.stringify(canonicalObject);
}

async function sealVerificationPayload(db, verificationId, { baseUrl } = {}) {
  const verification = db.prepare('SELECT * FROM verifications WHERE id = ?').get(verificationId);
  if (!verification) {
    throw new Error('Verification record not found');
  }

  const profile = db
    .prepare('SELECT * FROM candidate_profiles WHERE id = ?')
    .get(verification.candidate_profile_id);
  const documents = db
    .prepare(
      'SELECT id, doc_type, file_sha256, ocr_provider FROM documents WHERE verification_id = ? ORDER BY created_at ASC'
    )
    .all(verificationId);
  const evidence = db
    .prepare(
      "SELECT id, source_code, reference_number, evidence_status, verified_at FROM verification_evidence WHERE verification_id = ? AND evidence_status = 'VERIFIED_BY_SOURCE' ORDER BY created_at ASC"
    )
    .all(verificationId);

  const verificationToken = generateVerificationToken(verification.verification_token);
  const verifiedAt = verification.verified_at || new Date().toISOString();

  const canonicalPayloadJson = buildCanonicalPayload({
    verification: { ...verification, verification_token: verificationToken, verified_at: verifiedAt },
    profile,
    documents,
    evidence,
  });

  const payloadSha256 = sha256Hex(canonicalPayloadJson);
  const resolvedBaseUrl = (
    env.hasExplicitBaseUrl ? env.appBaseUrl : baseUrl || env.appBaseUrl
  ).replace(/\/$/, '');
  const verifyUrl = `${resolvedBaseUrl}/verify/${verificationToken}`;

  const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
    width: 260,
    margin: 2,
    color: {
      dark: '#111827',
      light: '#ffffff',
    },
  });

  db.prepare(`
    UPDATE verifications
    SET verification_token = ?,
        payload_sha256 = ?,
        canonical_payload_json = ?,
        qr_data_url = ?,
        verified_at = ?
    WHERE id = ?
  `).run(
    verificationToken,
    payloadSha256,
    canonicalPayloadJson,
    qrDataUrl,
    verifiedAt,
    verificationId
  );

  return {
    verificationToken,
    payloadSha256,
    canonicalPayloadJson,
    qrDataUrl,
    verifyUrl,
  };
}

function verifyStoredPayloadIntegrity(verification) {
  if (!verification || !verification.canonical_payload_json || !verification.payload_sha256) {
    return {
      isValid: false,
      recomputedSha256: null,
      storedSha256: verification?.payload_sha256 || null,
      tamperStatus: 'UNSEALED',
    };
  }

  const recomputedSha256 = sha256Hex(verification.canonical_payload_json);
  const storedBuf = Buffer.from(String(verification.payload_sha256), 'utf8');
  const recomputedBuf = Buffer.from(recomputedSha256, 'utf8');

  const hashesMatch =
    storedBuf.length === recomputedBuf.length &&
    crypto.timingSafeEqual(storedBuf, recomputedBuf);

  return {
    isValid: hashesMatch && verification.status === 'VERIFIED',
    hashesMatch,
    recomputedSha256,
    storedSha256: verification.payload_sha256,
    tamperStatus: !hashesMatch
      ? 'TAMPERED_HASH_MISMATCH'
      : verification.status === 'VERIFIED'
        ? 'INTACT_VERIFIED'
        : `REVOKED_OR_${verification.status}`,
  };
}

module.exports = {
  maskNid,
  resolveProfileNid,
  sha256Hex,
  buildCanonicalPayload,
  sealVerificationPayload,
  verifyStoredPayloadIntegrity,
};
