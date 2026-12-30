const { decryptPii } = require('../config/crypto');

function resolvePlainNid(profile) {
  if (!profile) return '';
  if (profile.nid_encrypted) {
    try {
      return decryptPii(profile.nid_encrypted);
    } catch {
      // Fallback to raw field if unencrypted legacy row
    }
  }
  return String(profile.nid_number || '');
}

function normalizeName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/\b(md|mohammad|mohammed|mst|mosammat|mr|ms|mrs|dr|engr)\b\.?/g, ' ')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function nameSimilarity(nameA, nameB) {
  const a = normalizeName(nameA);
  const b = normalizeName(nameB);
  if (!a || !b) return 1;
  if (a === b) return 1;

  const maxLen = Math.max(a.length, b.length);
  const levScore = maxLen === 0 ? 1 : 1 - levenshtein(a, b) / maxLen;

  const tokensA = new Set(a.split(' '));
  const tokensB = new Set(b.split(' '));
  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection += 1;
  }
  const union = new Set([...tokensA, ...tokensB]).size;
  const jaccard = union === 0 ? 1 : intersection / union;

  return Math.max(levScore, jaccard);
}

function parseYear(dateOrYear) {
  if (!dateOrYear) return null;
  const str = String(dateOrYear);
  const match = str.match(/\b(19\d{2}|20\d{2})\b/);
  return match ? Number(match[1]) : null;
}

function validateBangladeshiNid(nid) {
  const digits = String(nid || '').replace(/\D/g, '');
  if (!digits) {
    return { validFormat: false, reason: 'Missing NID number' };
  }
  if (![10, 13, 17].includes(digits.length)) {
    return {
      validFormat: false,
      reason: `Bangladeshi NID must be 10 (Smart NID), 13, or 17 digits; found ${digits.length} digits`,
    };
  }
  return { validFormat: true, digits, type: digits.length === 10 ? 'Smart NID' : `${digits.length}-digit NID` };
}

function analyzeVerificationFraud(db, { verification, profile, documents }) {
  const findings = [];
  let riskScore = 0;
  const totalChecks = 8;
  let failedCheckCategories = new Set();

  const addFinding = ({
    code,
    category,
    severity,
    points,
    title,
    description,
    fieldAffected,
    expectedValue = null,
    detectedValue = null,
    documentId = null,
  }) => {
    riskScore += points;
    failedCheckCategories.add(category);
    findings.push({
      code,
      category,
      severity,
      points,
      title,
      description,
      fieldAffected,
      expectedValue,
      detectedValue,
      documentId,
    });
  };

  // 1. Validate Profile NID format & 17-digit birth year prefix rule
  const plainProfileNid = resolvePlainNid(profile);
  const profileNidCheck = validateBangladeshiNid(plainProfileNid);
  const profileBirthYear = parseYear(profile.date_of_birth);
  if (profileNidCheck.validFormat) {
    if (profileNidCheck.digits.length === 17 && profileBirthYear) {
      const nidPrefixYear = Number(profileNidCheck.digits.slice(0, 4));
      if (nidPrefixYear !== profileBirthYear) {
        addFinding({
          code: 'NID_17_BIRTH_YEAR_MISMATCH',
          category: 'IDENTITY',
          severity: 'HIGH',
          points: 35,
          title: 'NID Birth Year Does Not Match Date of Birth',
          description: `This 17-digit NID starts with birth year ${nidPrefixYear}, which does not match the profile birth year ${profileBirthYear}.`,
          fieldAffected: 'nid_number / date_of_birth',
          expectedValue: String(profileBirthYear),
          detectedValue: String(nidPrefixYear),
        });
      }
    }
  } else {
    addFinding({
      code: 'INVALID_NID_FORMAT',
      category: 'IDENTITY',
      severity: 'HIGH',
      points: 35,
      title: 'Invalid NID Number Format',
      description: profileNidCheck.reason,
      fieldAffected: 'nid_number',
      expectedValue: '10, 13, or 17 numeric digits',
      detectedValue: plainProfileNid,
    });
  }

  // 2. Age & Education/Work Timeline Check
  const currentYear = new Date().getUTCFullYear();
  if (profileBirthYear) {
    const age = currentYear - profileBirthYear;
    if (age < 18) {
      addFinding({
        code: 'UNDERAGE_APPLICANT',
        category: 'TIMELINE',
        severity: 'HIGH',
        points: 40,
        title: 'Applicant Under Age 18',
        description: `Calculated age is ${age} years based on date of birth ${profile.date_of_birth}.`,
        fieldAffected: 'date_of_birth',
        expectedValue: 'Age >= 18',
        detectedValue: String(age),
      });
    }
    if (profile.graduation_year && profile.graduation_year - profileBirthYear < 16) {
      addFinding({
        code: 'IMPLAUSIBLE_GRADUATION_AGE',
        category: 'TIMELINE',
        severity: 'HIGH',
        points: 30,
        title: 'Unusual Graduation Year',
        description: `Graduation year ${profile.graduation_year} is only ${profile.graduation_year - profileBirthYear} years after birth year ${profileBirthYear}.`,
        fieldAffected: 'graduation_year',
        expectedValue: `>= ${profileBirthYear + 16}`,
        detectedValue: String(profile.graduation_year),
      });
    }
  }

  // 3. Per-Document Checks (Metadata Tamper, Duplicate File Hash, Cross-Doc Consistency, GPA/Confidence)
  for (const doc of documents || []) {
    const metadataFlags = Array.isArray(doc.metadata_flags)
      ? doc.metadata_flags
      : JSON.parse(doc.metadata_flags_json || '[]');
    const extracted = doc.extracted_fields || JSON.parse(doc.extracted_fields_json || '{}');

    // 3a. File Metadata / Editor Check
    for (const flag of metadataFlags) {
      if (flag.code === 'EDITING_SOFTWARE_DETECTED') {
        addFinding({
          code: 'TAMPER_SOFTWARE_METADATA',
          category: 'METADATA_TAMPER',
          severity: 'HIGH',
          points: 45,
          title: `Edited File Detected (${flag.editor})`,
          description: `${doc.original_filename} shows editing metadata from ${flag.editor}.`,
          fieldAffected: 'file_metadata',
          expectedValue: 'Original / unedited document',
          detectedValue: flag.editor,
          documentId: doc.id,
        });
      } else if (flag.code === 'MIME_MAGIC_MISMATCH') {
        addFinding({
          code: 'MIME_MAGIC_MISMATCH',
          category: 'METADATA_TAMPER',
          severity: 'HIGH',
          points: 35,
          title: 'File Type Does Not Match File Header',
          description: flag.message,
          fieldAffected: 'file_header',
          documentId: doc.id,
        });
      } else if (flag.code === 'PDF_MOD_DATE_MISMATCH') {
        addFinding({
          code: 'PDF_MOD_DATE_MISMATCH',
          category: 'METADATA_TAMPER',
          severity: 'MEDIUM',
          points: 20,
          title: 'PDF Modified After Creation Date',
          description: flag.message,
          fieldAffected: 'pdf_mod_date',
          documentId: doc.id,
        });
      }
    }

    // 3b. Duplicate Document Check Across Accounts
    if (db && doc.file_sha256) {
      const duplicate = db
        .prepare(
          `SELECT d.id, d.candidate_user_id, u.full_name
           FROM documents d
           JOIN users u ON u.id = d.candidate_user_id
           WHERE d.file_sha256 = ? AND d.candidate_user_id != ?
           LIMIT 1`
        )
        .get(doc.file_sha256, verification.candidate_user_id);

      if (duplicate) {
        addFinding({
          code: 'DUPLICATE_DOCUMENT_REUSE',
          category: 'DUPLICATE_HASH',
          severity: 'HIGH',
          points: 50,
          title: 'Same File Used by Another Account',
          description: `The SHA-256 hash of ${doc.original_filename} matches a file already uploaded by ${duplicate.full_name}.`,
          fieldAffected: 'file_sha256',
          expectedValue: 'Unique candidate document',
          detectedValue: doc.file_sha256.slice(0, 16) + '...',
          documentId: doc.id,
        });
      }
    }

    // 3c. Cross-Document Name Check
    if (extracted.fullName) {
      const sim = nameSimilarity(profile.full_name, extracted.fullName);
      if (sim < 0.72) {
        addFinding({
          code: 'CROSS_DOC_NAME_MISMATCH',
          category: 'CROSS_DOC_NAME',
          severity: 'HIGH',
          points: 30,
          title: 'Name Does Not Match Profile',
          description: `Name in ${doc.doc_type} ("${extracted.fullName}") does not match profile name ("${profile.full_name}") [${(sim * 100).toFixed(0)}% match].`,
          fieldAffected: 'full_name',
          expectedValue: profile.full_name,
          detectedValue: extracted.fullName,
          documentId: doc.id,
        });
      }
    }

    // 3d. Cross-Document NID Check
    if (extracted.nidNumber) {
      const cleanDocNid = String(extracted.nidNumber).replace(/\D/g, '');
      const cleanProfileNid = String(plainProfileNid).replace(/\D/g, '');
      if (cleanDocNid && cleanProfileNid && cleanDocNid !== cleanProfileNid) {
        addFinding({
          code: 'CROSS_DOC_NID_MISMATCH',
          category: 'IDENTITY',
          severity: 'HIGH',
          points: 40,
          title: 'NID Number Does Not Match Profile',
          description: `NID in ${doc.doc_type} (${cleanDocNid}) does not match profile NID (${cleanProfileNid}).`,
          fieldAffected: 'nid_number',
          expectedValue: cleanProfileNid,
          detectedValue: cleanDocNid,
          documentId: doc.id,
        });
      }
    }

    // 3e. Cross-Document Date of Birth Check
    if (extracted.dateOfBirth && profile.date_of_birth && extracted.dateOfBirth !== profile.date_of_birth) {
      addFinding({
        code: 'CROSS_DOC_DOB_MISMATCH',
        category: 'TIMELINE',
        severity: 'HIGH',
        points: 30,
        title: 'Date of Birth Does Not Match',
        description: `Date of birth in ${doc.doc_type} (${extracted.dateOfBirth}) does not match profile DOB (${profile.date_of_birth}).`,
        fieldAffected: 'date_of_birth',
        expectedValue: profile.date_of_birth,
        detectedValue: extracted.dateOfBirth,
        documentId: doc.id,
      });
    }

    // 3f. GPA / CGPA Range & Graduation Year Check
    if (extracted.gpaOrGrade) {
      const numericGrade = Number.parseFloat(extracted.gpaOrGrade);
      if (!Number.isNaN(numericGrade)) {
        const isUniversity = doc.doc_type === 'UNIVERSITY_DEGREE';
        const maxScale = isUniversity ? 4.0 : 5.0;
        if (numericGrade > maxScale || numericGrade <= 0) {
          addFinding({
            code: 'INVALID_GPA_SCALE',
            category: 'ACADEMIC_ANOMALY',
            severity: 'HIGH',
            points: 35,
            title: 'Invalid GPA / CGPA Value',
            description: `Extracted grade ${numericGrade} is outside the valid ${isUniversity ? 'University CGPA (4.00)' : 'SSC/HSC GPA (5.00)'} range.`,
            fieldAffected: 'gpa_or_cgpa',
            expectedValue: `<= ${maxScale.toFixed(2)}`,
            detectedValue: String(numericGrade),
            documentId: doc.id,
          });
        }
      }
    }

    if (extracted.graduationYear && profileBirthYear && extracted.graduationYear - profileBirthYear < 16) {
      addFinding({
        code: 'DOC_IMPLAUSIBLE_GRADUATION_YEAR',
        category: 'TIMELINE',
        severity: 'HIGH',
        points: 30,
        title: 'Graduation Year Does Not Match Birth Year',
        description: `Certificate shows graduation in ${extracted.graduationYear}, only ${extracted.graduationYear - profileBirthYear} years after birth year ${profileBirthYear}.`,
        fieldAffected: 'graduation_year',
        expectedValue: `>= ${profileBirthYear + 16}`,
        detectedValue: String(extracted.graduationYear),
        documentId: doc.id,
      });
    }

    // 3g. Experience Date Check
    if (extracted.employmentStart && extracted.employmentEnd) {
      const startTs = Date.parse(extracted.employmentStart);
      const endTs = Date.parse(extracted.employmentEnd);
      if (!Number.isNaN(startTs) && !Number.isNaN(endTs) && endTs < startTs) {
        addFinding({
          code: 'EXPERIENCE_DATE_INVERSION',
          category: 'TIMELINE',
          severity: 'MEDIUM',
          points: 25,
          title: 'Job End Date Is Before Start Date',
          description: `Experience letter shows end date (${extracted.employmentEnd}) earlier than start date (${extracted.employmentStart}).`,
          fieldAffected: 'employment_dates',
          documentId: doc.id,
        });
      }
    }

    // 3h. OCR Readability Check
    if (typeof doc.ocr_confidence === 'number' && doc.ocr_confidence < 0.6) {
      addFinding({
        code: 'LOW_OCR_CONFIDENCE',
        category: 'OCR_QUALITY',
        severity: 'MEDIUM',
        points: 20,
        title: 'Document Text Is Hard to Read',
        description: `File ${doc.original_filename} had ${(doc.ocr_confidence * 100).toFixed(0)}% OCR readability and needs manual review.`,
        fieldAffected: 'ocr_confidence',
        expectedValue: '>= 60%',
        detectedValue: `${(doc.ocr_confidence * 100).toFixed(0)}%`,
        documentId: doc.id,
      });
    }
  }

  // 4. Document Missing Check
  if (!documents || documents.length === 0) {
    addFinding({
      code: 'NO_DOCUMENTS_ATTACHED',
      category: 'COMPLETENESS',
      severity: 'MEDIUM',
      points: 25,
      title: 'No Documents Uploaded',
      description: 'Add at least one NID, certificate, or experience letter before submitting.',
      fieldAffected: 'documents',
    });
  }

  const checkRules = [
    {
      id: 'FILE_SIGNATURE',
      label: 'File Type & Header Match',
      codes: ['MIME_MAGIC_MISMATCH'],
      passDetail: 'File headers match the uploaded file types.',
    },
    {
      id: 'EDITING_METADATA',
      label: 'Editing Software & PDF Dates',
      codes: ['TAMPER_SOFTWARE_METADATA', 'PDF_MOD_DATE_MISMATCH'],
      passDetail: 'No Photoshop, Canva, or PDF editor signatures found.',
    },
    {
      id: 'DUPLICATE_HASH',
      label: 'Duplicate File Check (SHA-256)',
      codes: ['DUPLICATE_DOCUMENT_REUSE'],
      passDetail: 'Every uploaded file hash is unique to this account.',
    },
    {
      id: 'CROSS_DOC_NAME',
      label: 'Candidate Name Match',
      codes: ['CROSS_DOC_NAME_MISMATCH'],
      passDetail: 'Names on uploaded documents match the candidate profile.',
    },
    {
      id: 'IDENTITY',
      label: 'NID Format & Cross-Check',
      codes: ['INVALID_NID_FORMAT', 'NID_17_BIRTH_YEAR_MISMATCH', 'CROSS_DOC_NID_MISMATCH'],
      passDetail: 'NID format and number match profile and birth year.',
    },
    {
      id: 'TIMELINE',
      label: 'Date of Birth & Timeline',
      codes: [
        'UNDERAGE_APPLICANT',
        'IMPLAUSIBLE_GRADUATION_AGE',
        'CROSS_DOC_DOB_MISMATCH',
        'DOC_IMPLAUSIBLE_GRADUATION_YEAR',
        'EXPERIENCE_DATE_INVERSION',
      ],
      passDetail: 'Age, birth date, graduation, and job dates are consistent.',
    },
    {
      id: 'ACADEMIC_ANOMALY',
      label: 'GPA / CGPA Range',
      codes: ['INVALID_GPA_SCALE'],
      passDetail: 'GPA and CGPA values are within valid grading scales.',
    },
    {
      id: 'DOCUMENT_QUALITY',
      label: 'Readability & Completeness',
      codes: ['LOW_OCR_CONFIDENCE', 'NO_DOCUMENTS_ATTACHED'],
      passDetail: 'Documents are uploaded and text readability is good.',
    },
  ];

  const checkBreakdown = checkRules.map((rule) => {
    const matched = findings.filter((f) => rule.codes.includes(f.code));
    const pointsAdded = matched.reduce((sum, f) => sum + Number(f.points || 0), 0);
    return {
      id: rule.id,
      label: rule.label,
      status: matched.length > 0 ? 'FLAG' : 'PASS',
      pointsAdded,
      detail: matched.length > 0 ? matched.map((m) => m.title).join('; ') : rule.passDetail,
    };
  });

  const checksPassed = checkBreakdown.filter((c) => c.status === 'PASS').length;
  const finalScore = Math.min(100, Math.max(4, riskScore === 0 ? 6 : riskScore));
  const riskLevel = finalScore >= 55 ? 'HIGH' : finalScore >= 25 ? 'MEDIUM' : 'LOW';
  const recommendation =
    riskLevel === 'HIGH'
      ? 'HIGH_RISK_TAMPER_SUSPECTED'
      : riskLevel === 'MEDIUM'
        ? 'MANUAL_REVIEW_REQUIRED'
        : 'LOW_RISK_READY_FOR_EVIDENCE_REVIEW';

  return {
    advisoryOnly: true,
    riskScore: finalScore,
    riskLevel,
    recommendation,
    checksPassed,
    totalChecks,
    checkBreakdown,
    findings,
  };
}

module.exports = {
  normalizeName,
  nameSimilarity,
  validateBangladeshiNid,
  analyzeVerificationFraud,
};
