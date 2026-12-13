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
  const profileNidCheck = validateBangladeshiNid(profile.nid_number);
  const profileBirthYear = parseYear(profile.date_of_birth);
  if (!profileNidCheck.validFormat) {
    addFinding({
      code: 'INVALID_NID_FORMAT',
      category: 'IDENTITY',
      severity: 'HIGH',
      points: 35,
      title: 'Invalid Bangladesh NID Format',
      description: profileNidCheck.reason,
      fieldAffected: 'nid_number',
      expectedValue: '10, 13, or 17 numeric digits',
      detectedValue: profile.nid_number,
    });
  } else if (profileNidCheck.digits.length === 17 && profileBirthYear) {
    const nidPrefixYear = Number(profileNidCheck.digits.slice(0, 4));
    if (nidPrefixYear !== profileBirthYear) {
      addFinding({
        code: 'NID_17_BIRTH_YEAR_MISMATCH',
        category: 'IDENTITY',
        severity: 'HIGH',
        points: 35,
        title: '17-Digit NID Birth Year Prefix Conflict',
        description: `Old 17-digit Bangladesh NID starts with birth year ${nidPrefixYear}, which conflicts with profile DOB year ${profileBirthYear}.`,
        fieldAffected: 'nid_number / date_of_birth',
        expectedValue: String(profileBirthYear),
        detectedValue: String(nidPrefixYear),
      });
    }
  }

  // 2. Age & Education/Work Timeline Plausibility
  const currentYear = new Date().getUTCFullYear();
  if (profileBirthYear) {
    const age = currentYear - profileBirthYear;
    if (age < 18) {
      addFinding({
        code: 'UNDERAGE_APPLICANT',
        category: 'TIMELINE',
        severity: 'HIGH',
        points: 40,
        title: 'Applicant Below Legal Working Age (18)',
        description: `Calculated age is ${age} years based on DOB ${profile.date_of_birth}.`,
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
        title: 'Implausible Graduation Timeline',
        description: `Graduation year ${profile.graduation_year} occurs at age ${profile.graduation_year - profileBirthYear}.`,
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

    // 3a. Metadata / Editor Tampering Flags
    for (const flag of metadataFlags) {
      if (flag.code === 'EDITING_SOFTWARE_DETECTED') {
        addFinding({
          code: 'TAMPER_SOFTWARE_METADATA',
          category: 'METADATA_TAMPER',
          severity: 'HIGH',
          points: 45,
          title: `Editing Software Detected (${flag.editor})`,
          description: `${doc.original_filename} contains embedded metadata from ${flag.editor}, indicating post-issuance image or PDF editing.`,
          fieldAffected: 'file_metadata',
          expectedValue: 'Official scanner / unmodified authority PDF',
          detectedValue: flag.editor,
          documentId: doc.id,
        });
      } else if (flag.code === 'MIME_MAGIC_MISMATCH') {
        addFinding({
          code: 'MIME_MAGIC_MISMATCH',
          category: 'METADATA_TAMPER',
          severity: 'HIGH',
          points: 35,
          title: 'File Extension / Binary Signature Spoofing',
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

    // 3b. Cross-Account Duplicate Document SHA-256 Check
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
          title: 'Duplicate Document Hash Across Candidates',
          description: `SHA-256 fingerprint of ${doc.original_filename} matches a document already uploaded under a different candidate account (${duplicate.full_name}).`,
          fieldAffected: 'file_sha256',
          expectedValue: 'Unique candidate document',
          detectedValue: doc.file_sha256.slice(0, 16) + '...',
          documentId: doc.id,
        });
      }
    }

    // 3c. Cross-Document Name Consistency
    if (extracted.fullName) {
      const sim = nameSimilarity(profile.full_name, extracted.fullName);
      if (sim < 0.72) {
        addFinding({
          code: 'CROSS_DOC_NAME_MISMATCH',
          category: 'CROSS_DOC_NAME',
          severity: 'HIGH',
          points: 30,
          title: 'Candidate Name Mismatch Across Documents',
          description: `Name extracted from ${doc.doc_type} ("${extracted.fullName}") does not match profile name ("${profile.full_name}") [similarity ${(sim * 100).toFixed(0)}%].`,
          fieldAffected: 'full_name',
          expectedValue: profile.full_name,
          detectedValue: extracted.fullName,
          documentId: doc.id,
        });
      }
    }

    // 3d. Cross-Document NID Consistency
    if (extracted.nidNumber) {
      const cleanDocNid = String(extracted.nidNumber).replace(/\D/g, '');
      const cleanProfileNid = String(profile.nid_number).replace(/\D/g, '');
      if (cleanDocNid && cleanProfileNid && cleanDocNid !== cleanProfileNid) {
        addFinding({
          code: 'CROSS_DOC_NID_MISMATCH',
          category: 'IDENTITY',
          severity: 'HIGH',
          points: 40,
          title: 'NID Number Mismatch Between Profile and Document',
          description: `Extracted NID (${cleanDocNid}) from ${doc.doc_type} differs from declared profile NID (${cleanProfileNid}).`,
          fieldAffected: 'nid_number',
          expectedValue: cleanProfileNid,
          detectedValue: cleanDocNid,
          documentId: doc.id,
        });
      }
    }

    // 3e. Cross-Document DOB Consistency
    if (extracted.dateOfBirth && profile.date_of_birth && extracted.dateOfBirth !== profile.date_of_birth) {
      addFinding({
        code: 'CROSS_DOC_DOB_MISMATCH',
        category: 'TIMELINE',
        severity: 'HIGH',
        points: 30,
        title: 'Date of Birth Mismatch',
        description: `Extracted DOB (${extracted.dateOfBirth}) in ${doc.doc_type} conflicts with declared profile DOB (${profile.date_of_birth}).`,
        fieldAffected: 'date_of_birth',
        expectedValue: profile.date_of_birth,
        detectedValue: extracted.dateOfBirth,
        documentId: doc.id,
      });
    }

    // 3f. GPA / CGPA Plausibility & Graduation Year Check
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
            title: 'Out-of-Bounds GPA / CGPA Value',
            description: `Extracted grade ${numericGrade} exceeds valid Bangladesh ${isUniversity ? 'University CGPA (4.00)' : 'SSC/HSC GPA (5.00)'} scale.`,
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
        title: 'Certificate Graduation Year Impossible for Birth Year',
        description: `Certificate indicates graduation in ${extracted.graduationYear}, only ${extracted.graduationYear - profileBirthYear} years after birth year ${profileBirthYear}.`,
        fieldAffected: 'graduation_year',
        expectedValue: `>= ${profileBirthYear + 16}`,
        detectedValue: String(extracted.graduationYear),
        documentId: doc.id,
      });
    }

    // 3g. Experience Date Plausibility
    if (extracted.employmentStart && extracted.employmentEnd) {
      const startTs = Date.parse(extracted.employmentStart);
      const endTs = Date.parse(extracted.employmentEnd);
      if (!Number.isNaN(startTs) && !Number.isNaN(endTs) && endTs < startTs) {
        addFinding({
          code: 'EXPERIENCE_DATE_INVERSION',
          category: 'TIMELINE',
          severity: 'MEDIUM',
          points: 25,
          title: 'Employment End Date Precedes Start Date',
          description: `Experience letter lists end date (${extracted.employmentEnd}) earlier than start date (${extracted.employmentStart}).`,
          fieldAffected: 'employment_dates',
          documentId: doc.id,
        });
      }
    }

    // 3h. OCR Confidence Check
    if (typeof doc.ocr_confidence === 'number' && doc.ocr_confidence < 0.6) {
      addFinding({
        code: 'LOW_OCR_CONFIDENCE',
        category: 'OCR_QUALITY',
        severity: 'MEDIUM',
        points: 20,
        title: 'Low OCR Readability / Blurry Scan',
        description: `Document ${doc.original_filename} yielded ${(doc.ocr_confidence * 100).toFixed(0)}% OCR confidence; manual review required.`,
        fieldAffected: 'ocr_confidence',
        expectedValue: '>= 60%',
        detectedValue: `${(doc.ocr_confidence * 100).toFixed(0)}%`,
        documentId: doc.id,
      });
    }
  }

  // 4. Document Completeness Signal
  if (!documents || documents.length === 0) {
    addFinding({
      code: 'NO_DOCUMENTS_ATTACHED',
      category: 'COMPLETENESS',
      severity: 'MEDIUM',
      points: 25,
      title: 'No Supporting Documents Uploaded',
      description: 'Upload at least one NID or credential document before final verification.',
      fieldAffected: 'documents',
    });
  }

  const finalScore = Math.min(100, Math.max(4, riskScore === 0 ? 6 : riskScore));
  const riskLevel = finalScore >= 55 ? 'HIGH' : finalScore >= 25 ? 'MEDIUM' : 'LOW';
  const recommendation =
    riskLevel === 'HIGH'
      ? 'FLAG_TAMPER_SUSPECTED'
      : riskLevel === 'MEDIUM'
        ? 'MANUAL_REVIEW_REQUIRED'
        : 'APPROVE_ELIGIBLE';

  return {
    riskScore: finalScore,
    riskLevel,
    recommendation,
    checksPassed: Math.max(0, totalChecks - failedCheckCategories.size),
    totalChecks,
    findings,
  };
}

module.exports = {
  normalizeName,
  nameSimilarity,
  validateBangladeshiNid,
  analyzeVerificationFraud,
};
