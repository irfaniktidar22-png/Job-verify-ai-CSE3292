const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const env = require('../config/env');
const { getDb } = require('./database');
const { generateSamplePng, generateSamplePdf } = require('../utils/sampleDocsGenerator');
const { extractDocumentWithOcr } = require('../services/ocrService');
const { analyzeVerificationFraud } = require('../services/fraudDetector');
const { encryptPii, computeNidBlindIndex, maskNid } = require('../config/crypto');
const { STATUS, recordAuditLog, transitionVerification } = require('./../services/stateMachine');
const { sealVerificationPayload } = require('../services/cryptoReport');
const { ensureConsentRequest } = require('../services/consentService');
const { addEvidenceRecord, recordManualReview } = require('../services/evidenceService');

function writeDefenseSampleFiles() {
  const samplesDir = path.resolve(__dirname, '../../../samples');
  fs.mkdirSync(samplesDir, { recursive: true });

  const cleanNidPng = generateSamplePng({
    accentRgb: [6, 95, 70],
    metadata: {
      Author: 'Bangladesh Election Commission',
      Software: 'EC-NID-Portal-2.0',
    },
    ocrText: [
      'Full Name: Sadia Afrin Mim',
      'NID Number: 8254910374',
      'Date of Birth: 1999-08-21',
      'District: Sylhet',
      'Issuing Authority: Bangladesh Election Commission',
    ].join('\n'),
  });

  const cleanCertPdf = generateSamplePdf({
    title: 'ACADEMIC TRANSCRIPT & DEGREE CERTIFICATE',
    producer: 'Official University Registrar PDF Engine',
    creator: 'SUST Academic ERP',
    lines: [
      'Student Name: Sadia Afrin Mim',
      'Issuing Authority: Shahjalal University of Science and Technology',
      'Degree: B.Sc. in Computer Science & Engineering',
      'Graduation Year: 2023',
      'CGPA: 3.78',
      'Document No: SUST-CSE-2023-0842',
    ],
  });

  const tamperedExpPdf = generateSamplePdf({
    title: 'EXPERIENCE CERTIFICATE (TAMPER TEST)',
    producer: 'Adobe Photoshop 2024 (Windows)',
    creator: 'Adobe Photoshop CC',
    creationDate: "D:20230210090000+06'00'",
    modDate: "D:20261128221500+06'00'",
    lines: [
      'Employee Name: Tariqul Islam',
      'Employer: Apex Apparel Export Ltd.',
      'Designation: Senior Merchandiser',
      'Start Date: 2021-01-01',
      'End Date: 2024-06-30',
      'Document No: EXP-FAKE-992',
    ],
  });

  const mismatchPdf = generateSamplePdf({
    title: 'UNIVERSITY DEGREE CERTIFICATE (MISMATCH TEST)',
    producer: 'Canva Design Tool',
    creator: 'Canva Web',
    lines: [
      'Student Name: Md. Unrelated Person',
      'Issuing Authority: Unknown Private Institute',
      'Degree: MBA in Finance',
      'Graduation Year: 2024',
      'CGPA: 4.92',
      'Document No: CERT-BAD-404',
    ],
  });

  fs.writeFileSync(path.join(samplesDir, 'clean_smart_nid_demo.png'), cleanNidPng);
  fs.writeFileSync(path.join(samplesDir, 'clean_university_certificate_demo.pdf'), cleanCertPdf);
  fs.writeFileSync(path.join(samplesDir, 'tampered_photoshop_experience.pdf'), tamperedExpPdf);
  fs.writeFileSync(path.join(samplesDir, 'mismatched_name_forged_cgpa.pdf'), mismatchPdf);
}

async function saveGeneratedDoc(db, {
  verificationId,
  candidateUserId,
  docType,
  filename,
  mimeType,
  buffer,
  profile,
  createdAt,
}) {
  const sampleUploadDir = path.join(env.uploadDir, 'samples');
  fs.mkdirSync(sampleUploadDir, { recursive: true });
  const storedRelative = `samples/${filename}`;
  const fullPath = path.join(env.uploadDir, storedRelative);
  fs.writeFileSync(fullPath, buffer);

  const fileSha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const ocr = await extractDocumentWithOcr({
    filePath: fullPath,
    buffer,
    mimeType,
    docType,
    profile,
  });

  const docId = crypto.randomUUID();
  db.prepare(`
    INSERT INTO documents (
      id, verification_id, candidate_user_id, doc_type,
      original_filename, stored_filename, storage_path, storage_driver,
      mime_type, file_size, file_sha256,
      ocr_status, ocr_provider, ocr_confidence, extracted_text,
      extracted_fields_json, metadata_flags_json, is_test_data, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'local', ?, ?, ?, 'COMPLETED', ?, ?, ?, ?, ?, 1, ?)
  `).run(
    docId,
    verificationId,
    candidateUserId,
    docType,
    filename,
    storedRelative,
    fullPath,
    mimeType,
    buffer.length,
    fileSha256,
    ocr.provider,
    ocr.confidence,
    ocr.rawText,
    JSON.stringify(ocr.extractedFields || {}),
    JSON.stringify(ocr.metadataFlags || []),
    createdAt
  );
}

async function seedDatabase(db, { forceReset = false, preserveCustomUsers = false } = {}) {
  writeDefenseSampleFiles();

  const passwordHash = bcrypt.hashSync('Demo@1234', 10);
  const baseTime = new Date('2026-12-01T09:00:00.000Z');
  const ts = (hoursOffset) => new Date(baseTime.getTime() + hoursOffset * 3600 * 1000).toISOString();

  // 0. Seed Synthetic Platform Admin
  const admins = [
    {
      id: 'admin-system-001',
      email: 'admin@demo.jobverify.bd',
      fullName: 'Platform Admin (Demo)',
      phone: '+8801700998877',
      orgName: 'JobVerify AI Compliance Board',
      orgType: 'Platform Governance',
    },
  ];

  // 1. Seed Recruiters
  const recruiters = [
    {
      id: 'rec-sonali-001',
      email: 'hr@sonalitech.demo.jobverify.bd',
      fullName: 'Arifur Rahman Khan',
      phone: '+8801711223344',
      orgName: 'Sonali Tech & RMG Holdings',
      orgType: 'Tech / RMG Corporate',
      planTier: 'B2B_GROWTH_MONTHLY',
      creditsUsed: 18,
      quota: 250,
      apiKey: 'jv_live_sonali_84a2f1',
    },
    {
      id: 'rec-padma-002',
      email: 'compliance@padmabank.demo.jobverify.bd',
      fullName: 'Farzana Yasmin',
      phone: '+8801819334455',
      orgName: 'Padma Commercial Bank PLC',
      orgType: 'Bank / Financial Institution',
      planTier: 'ENTERPRISE_API',
      creditsUsed: 142,
      quota: 10000,
      apiKey: 'jv_live_padma_99c3e7',
    },
  ];

  // 2. Define Bangladeshi Candidate demo cases across all 8 Divisions
  const candidates = [
    {
      userId: 'cand-nusrat-001',
      profileId: 'prof-nusrat-001',
      verificationId: 'ver-nusrat-001',
      email: 'nusrat.dhaka@demo.jobverify.bd',
      fullName: 'Nusrat Jahan Chowdhury',
      nid: '5510928374',
      dob: '1997-03-14',
      phone: '+8801715448821',
      division: 'Dhaka',
      district: 'Dhaka',
      address: 'House 24, Road 7, Dhanmondi, Dhaka 1205',
      headline: 'Full Stack Software Engineer',
      targetSector: 'IT & Software',
      education: 'B.Sc. in Computer Science & Engineering',
      institution: 'Bangladesh University of Engineering and Technology (BUET)',
      gradYear: 2020,
      cgpa: '3.84',
      employer: 'Dhaka Fintech Systems Ltd.',
      yearsExp: 4.5,
      requestSource: 'RECRUITER_REQUEST',
      requestedBy: 'rec-sonali-001',
      orgName: 'Sonali Tech & RMG Holdings',
      targetRole: 'Senior Software Engineer',
      presetToken: 'JV-BD-2026-104821',
      targetStatus: STATUS.VERIFIED,
      docs: [
        {
          docType: 'NID_FRONT',
          filename: 'nusrat_smart_nid.png',
          mimeType: 'image/png',
          buffer: generateSamplePng({
            accentRgb: [6, 95, 70],
            metadata: { Author: 'Bangladesh Election Commission' },
            ocrText: 'Full Name: Nusrat Jahan Chowdhury\nNID Number: 5510928374\nDate of Birth: 1997-03-14\nDistrict: Dhaka\nIssuing Authority: Election Commission Bangladesh',
          }),
        },
        {
          docType: 'UNIVERSITY_DEGREE',
          filename: 'nusrat_buet_degree.pdf',
          mimeType: 'application/pdf',
          buffer: generateSamplePdf({
            title: 'BUET OFFICIAL B.SC. DEGREE CERTIFICATE',
            lines: [
              'Student Name: Nusrat Jahan Chowdhury',
              'Issuing Authority: BUET',
              'Degree: B.Sc. in CSE',
              'Graduation Year: 2020',
              'CGPA: 3.84',
              'Document No: BUET-CSE-2020-112',
            ],
          }),
        },
        {
          docType: 'EXPERIENCE_LETTER',
          filename: 'nusrat_experience.pdf',
          mimeType: 'application/pdf',
          buffer: generateSamplePdf({
            title: 'EMPLOYMENT VERIFICATION LETTER',
            lines: [
              'Employee Name: Nusrat Jahan Chowdhury',
              'Employer: Dhaka Fintech Systems Ltd.',
              'Designation: Software Engineer',
              'Start Date: 2021-01-10',
              'End Date: 2025-11-30',
              'Document No: DFS-HR-2025-441',
            ],
          }),
        },
      ],
    },
    {
      userId: 'cand-mahmudul-002',
      profileId: 'prof-mahmudul-002',
      verificationId: 'ver-mahmudul-002',
      email: 'mahmudul.cumilla@demo.jobverify.bd',
      fullName: 'Mahmudul Hasan',
      nid: '19941926781023451',
      dob: '1994-11-05',
      phone: '+8801812776610',
      division: 'Chattogram',
      district: 'Cumilla',
      address: 'Kandirpar, Cumilla Sadar, Cumilla 3500',
      headline: 'Branch Operations & Credit Officer',
      targetSector: 'Banking & Finance',
      education: 'BBA & MBA in Finance',
      institution: 'University of Chittagong',
      gradYear: 2018,
      cgpa: '3.68',
      employer: 'Eastern Microfinance & Commerce',
      yearsExp: 6,
      requestSource: 'RECRUITER_REQUEST',
      requestedBy: 'rec-padma-002',
      orgName: 'Padma Commercial Bank PLC',
      targetRole: 'Senior Officer (Branch Operations)',
      presetToken: 'JV-BD-2026-209314',
      targetStatus: STATUS.VERIFIED,
      docs: [
        {
          docType: 'NID_FRONT',
          filename: 'mahmudul_nid.png',
          mimeType: 'image/png',
          buffer: generateSamplePng({
            accentRgb: [15, 118, 110],
            metadata: { Author: 'Bangladesh Election Commission' },
            ocrText: 'Full Name: Mahmudul Hasan\nNID Number: 19941926781023451\nDate of Birth: 1994-11-05\nDistrict: Cumilla',
          }),
        },
        {
          docType: 'UNIVERSITY_DEGREE',
          filename: 'mahmudul_cu_mba.pdf',
          mimeType: 'application/pdf',
          buffer: generateSamplePdf({
            title: 'UNIVERSITY OF CHITTAGONG - MBA TRANSCRIPT',
            lines: [
              'Student Name: Mahmudul Hasan',
              'Issuing Authority: University of Chittagong',
              'Degree: MBA in Finance',
              'Graduation Year: 2018',
              'CGPA: 3.68',
              'Document No: CU-FIN-2018-092',
            ],
          }),
        },
      ],
    },
    {
      userId: 'cand-tariqul-003',
      profileId: 'prof-tariqul-003',
      verificationId: 'ver-tariqul-003',
      email: 'tariqul.gazipur@demo.jobverify.bd',
      fullName: 'Tariqul Islam',
      nid: '19923310482910045',
      dob: '1997-06-18', // Intentional mismatch with 17-digit NID 1992 prefix!
      phone: '+8801911883322',
      division: 'Dhaka',
      district: 'Gazipur',
      address: 'Board Bazar, Gazipur Sadar, Gazipur',
      headline: 'Senior RMG Merchandiser',
      targetSector: 'RMG & Textiles',
      education: 'B.Sc. in Textile Engineering',
      institution: 'BUTEX Affiliated Institute',
      gradYear: 2019,
      cgpa: '3.45',
      employer: 'Gazipur Knit Composite Ltd.',
      yearsExp: 4,
      requestSource: 'RECRUITER_REQUEST',
      requestedBy: 'rec-sonali-001',
      orgName: 'Sonali Tech & RMG Holdings',
      targetRole: 'Compliance & Merchandising Lead',
      targetStatus: STATUS.FLAGGED,
      docs: [
        {
          docType: 'NID_FRONT',
          filename: 'tariqul_nid.png',
          mimeType: 'image/png',
          buffer: generateSamplePng({
            accentRgb: [180, 83, 9],
            metadata: { Author: 'Scanned Image' },
            ocrText: 'Full Name: Tariqul Islam\nNID Number: 19923310482910045\nDate of Birth: 1997-06-18\nDistrict: Gazipur',
          }),
        },
        {
          docType: 'UNIVERSITY_DEGREE',
          filename: 'tariqul_degree_mismatch.pdf',
          mimeType: 'application/pdf',
          buffer: generateSamplePdf({
            title: 'B.SC. TEXTILE DEGREE CERTIFICATE',
            lines: [
              'Student Name: Md. Tarikul Haque', // Intentional mismatch
              'Issuing Authority: BUTEX Affiliated Institute',
              'Degree: B.Sc. in Textile Engineering',
              'Graduation Year: 2019',
              'CGPA: 3.45',
            ],
          }),
        },
        {
          docType: 'EXPERIENCE_LETTER',
          filename: 'tariqul_exp_photoshop.pdf',
          mimeType: 'application/pdf',
          buffer: generateSamplePdf({
            title: 'EXPERIENCE CERTIFICATE',
            producer: 'Adobe Photoshop 2024',
            creator: 'Adobe Photoshop CC',
            creationDate: "D:20240102100000+06'00'",
            modDate: "D:20261205183000+06'00'",
            lines: [
              'Employee Name: Tariqul Islam',
              'Employer: Gazipur Knit Composite Ltd.',
              'Designation: Senior Merchandiser',
              'Start Date: 2021-02-01',
              'End Date: 2025-01-31',
            ],
          }),
        },
      ],
    },
    {
      userId: 'cand-sadia-004',
      profileId: 'prof-sadia-004',
      verificationId: 'ver-sadia-004',
      email: 'sadia.sylhet@demo.jobverify.bd',
      fullName: 'Sadia Afrin Mim',
      nid: '8254910374',
      dob: '1999-08-21',
      phone: '+8801722994411',
      division: 'Sylhet',
      district: 'Sylhet',
      address: 'Zindabazar, Sylhet 3100',
      headline: 'Junior Data Analyst & SQA Engineer',
      targetSector: 'IT & Software',
      education: 'B.Sc. in Computer Science & Engineering',
      institution: 'Shahjalal University of Science and Technology',
      gradYear: 2023,
      cgpa: '3.78',
      employer: 'Sylhet Digital Labs',
      yearsExp: 1.5,
      requestSource: 'CANDIDATE_SELF',
      requestedBy: null,
      orgName: 'My Verification Profile',
      targetRole: 'Data Analyst / QA Engineer',
      targetStatus: STATUS.UNDER_REVIEW,
      docs: [
        {
          docType: 'NID_FRONT',
          filename: 'sadia_smart_nid.png',
          mimeType: 'image/png',
          buffer: generateSamplePng({
            accentRgb: [6, 95, 70],
            metadata: { Author: 'Bangladesh Election Commission' },
            ocrText: 'Full Name: Sadia Afrin Mim\nNID Number: 8254910374\nDate of Birth: 1999-08-21\nDistrict: Sylhet',
          }),
        },
        {
          docType: 'UNIVERSITY_DEGREE',
          filename: 'sadia_sust_transcript.pdf',
          mimeType: 'application/pdf',
          buffer: generateSamplePdf({
            title: 'SUST ACADEMIC CERTIFICATE',
            lines: [
              'Student Name: Sadia Afrin Mim',
              'Issuing Authority: Shahjalal University of Science and Technology',
              'Degree: B.Sc. in CSE',
              'Graduation Year: 2023',
              'CGPA: 3.78',
              'Document No: SUST-2023-8841',
            ],
          }),
        },
      ],
    },
    {
      userId: 'cand-rafiqul-005',
      profileId: 'prof-rafiqul-005',
      verificationId: 'ver-rafiqul-005',
      email: 'rafiqul.bogura@demo.jobverify.bd',
      fullName: 'Rafiqul Islam',
      nid: '4491028375',
      dob: '1993-02-10',
      phone: '+8801755667788',
      division: 'Rajshahi',
      district: 'Bogura',
      address: 'Satmatha, Bogura Sadar, Bogura 5800',
      headline: 'Production & Factory Floor Supervisor',
      targetSector: 'Manufacturing & Engineering',
      education: 'Diploma in Mechanical Engineering',
      institution: 'Bogura Polytechnic Institute',
      gradYear: 2015,
      cgpa: '3.55',
      employer: 'North Bengal Agro Machinery Ltd.',
      yearsExp: 8,
      requestSource: 'RECRUITER_REQUEST',
      requestedBy: 'rec-sonali-001',
      orgName: 'Sonali Tech & RMG Holdings',
      targetRole: 'Plant Floor Supervisor',
      targetStatus: STATUS.PENDING,
      docs: [
        {
          docType: 'NID_FRONT',
          filename: 'rafiqul_nid.png',
          mimeType: 'image/png',
          buffer: generateSamplePng({
            accentRgb: [30, 64, 175],
            metadata: { Author: 'Bangladesh Election Commission' },
            ocrText: 'Full Name: Rafiqul Islam\nNID Number: 4491028375\nDate of Birth: 1993-02-10\nDistrict: Bogura',
          }),
        },
        {
          docType: 'EXPERIENCE_LETTER',
          filename: 'rafiqul_experience.pdf',
          mimeType: 'application/pdf',
          buffer: generateSamplePdf({
            title: 'SERVICE EXPERIENCE CERTIFICATE',
            lines: [
              'Employee Name: Rafiqul Islam',
              'Employer: North Bengal Agro Machinery Ltd.',
              'Designation: Production Supervisor',
              'Start Date: 2017-03-01',
              'End Date: 2026-10-01',
              'Document No: NBA-HR-2026-19',
            ],
          }),
        },
      ],
    },
    {
      userId: 'cand-kamrul-006',
      profileId: 'prof-kamrul-006',
      verificationId: 'ver-kamrul-006',
      email: 'kamrul.khulna@demo.jobverify.bd',
      fullName: 'Kamrul Hasan',
      nid: '7712309481',
      dob: '2001-04-12',
      phone: '+8801933445566',
      division: 'Khulna',
      district: 'Khulna',
      address: 'Sonadanga, Khulna 9100',
      headline: 'Accounts Assistant',
      targetSector: 'Banking & Finance',
      education: 'BBA in Accounting',
      institution: 'Khulna University',
      gradYear: 2014, // Intentional timeline impossibility: graduated at age 13!
      cgpa: '4.85', // Intentional invalid CGPA > 4.00
      employer: 'Delta Trading Khulna',
      yearsExp: 2,
      requestSource: 'RECRUITER_REQUEST',
      requestedBy: 'rec-padma-002',
      orgName: 'Padma Commercial Bank PLC',
      targetRole: 'Junior Teller',
      targetStatus: STATUS.REJECTED,
      docs: [
        {
          docType: 'UNIVERSITY_DEGREE',
          filename: 'kamrul_forged_degree.pdf',
          mimeType: 'application/pdf',
          buffer: generateSamplePdf({
            title: 'UNIVERSITY DEGREE TRANSCRIPT',
            producer: 'iLovePDF Modifier',
            lines: [
              'Student Name: Kamrul Hasan',
              'Issuing Authority: Khulna University',
              'Degree: BBA in Accounting',
              'Graduation Year: 2014',
              'CGPA: 4.85',
            ],
          }),
        },
      ],
    },
    {
      userId: 'cand-farhana-007',
      profileId: 'prof-farhana-007',
      verificationId: 'ver-farhana-007',
      email: 'farhana.rangpur@demo.jobverify.bd',
      fullName: 'Farhana Akter',
      nid: '6391028475',
      dob: '1996-09-18',
      phone: '+8801744559922',
      division: 'Rangpur',
      district: 'Rangpur',
      address: 'Jahaj Company More, Rangpur 5400',
      headline: 'Field Program Coordinator (NGO)',
      targetSector: 'NGO & Development',
      education: 'MSS in Development Studies',
      institution: 'Begum Rokeya University, Rangpur',
      gradYear: 2019,
      cgpa: '3.72',
      employer: 'Northern Rural Upliftment NGO',
      yearsExp: 5,
      requestSource: 'CANDIDATE_SELF',
      requestedBy: null,
      orgName: 'My Verification Profile',
      targetRole: 'District Field Coordinator',
      presetToken: 'JV-BD-2026-318450',
      targetStatus: STATUS.VERIFIED,
      docs: [
        {
          docType: 'NID_FRONT',
          filename: 'farhana_nid.png',
          mimeType: 'image/png',
          buffer: generateSamplePng({
            accentRgb: [6, 95, 70],
            metadata: { Author: 'Bangladesh Election Commission' },
            ocrText: 'Full Name: Farhana Akter\nNID Number: 6391028475\nDate of Birth: 1996-09-18\nDistrict: Rangpur',
          }),
        },
      ],
    },
    {
      userId: 'cand-mehedi-008',
      profileId: 'prof-mehedi-008',
      verificationId: 'ver-mehedi-008',
      email: 'mehedi.barishal@demo.jobverify.bd',
      fullName: 'Mehedi Hasan',
      nid: '3184920175',
      dob: '1998-01-25',
      phone: '+8801766332211',
      division: 'Barishal',
      district: 'Barishal',
      address: 'Nathullabad, Barishal 8200',
      headline: 'Pharmaceutical Territory Executive',
      targetSector: 'Healthcare & Pharma',
      education: 'B.Pharm',
      institution: 'University of Barishal',
      gradYear: 2021,
      cgpa: '3.61',
      employer: 'Coastal Pharma Distributors',
      yearsExp: 3,
      requestSource: 'RECRUITER_REQUEST',
      requestedBy: 'rec-sonali-001',
      orgName: 'Sonali Tech & RMG Holdings',
      targetRole: 'Regional Logistics Officer',
      targetStatus: STATUS.UNDER_REVIEW,
      docs: [
        {
          docType: 'NID_FRONT',
          filename: 'mehedi_nid.png',
          mimeType: 'image/png',
          buffer: generateSamplePng({
            accentRgb: [15, 118, 110],
            metadata: { Author: 'Bangladesh Election Commission' },
            ocrText: 'Full Name: Mehedi Hasan\nNID Number: 3184920175\nDate of Birth: 1998-01-25\nDistrict: Barishal',
          }),
        },
      ],
    },
    {
      userId: 'cand-tasnim-009',
      profileId: 'prof-tasnim-009',
      verificationId: 'ver-tasnim-009',
      email: 'tasnim.mymensingh@demo.jobverify.bd',
      fullName: 'Tasnim Tabassum',
      nid: '9048172635',
      dob: '1997-12-03',
      phone: '+8801833112299',
      division: 'Mymensingh',
      district: 'Mymensingh',
      address: 'Charpara, Mymensingh 2200',
      headline: 'Agri-Supply Chain Specialist',
      targetSector: 'Agro & Supply Chain',
      education: 'B.Sc. in Agricultural Economics',
      institution: 'Bangladesh Agricultural University (BAU)',
      gradYear: 2020,
      cgpa: '3.89',
      employer: 'Mymensingh Agro Exports',
      yearsExp: 4,
      requestSource: 'RECRUITER_REQUEST',
      requestedBy: 'rec-padma-002',
      orgName: 'Padma Commercial Bank PLC',
      targetRole: 'Agri-SME Credit Analyst',
      presetToken: 'JV-BD-2026-412908',
      targetStatus: STATUS.VERIFIED,
      docs: [
        {
          docType: 'NID_FRONT',
          filename: 'tasnim_nid.png',
          mimeType: 'image/png',
          buffer: generateSamplePng({
            accentRgb: [6, 95, 70],
            metadata: { Author: 'Bangladesh Election Commission' },
            ocrText: 'Full Name: Tasnim Tabassum\nNID Number: 9048172635\nDate of Birth: 1997-12-03\nDistrict: Mymensingh',
          }),
        },
      ],
    },
  ];

  const demoUserIds = [
    ...admins.map((a) => a.id),
    ...recruiters.map((r) => r.id),
    ...candidates.map((c) => c.userId),
  ];
  const demoEmails = [
    ...admins.map((a) => a.email.toLowerCase()),
    ...recruiters.map((r) => r.email.toLowerCase()),
    ...candidates.map((c) => c.email.toLowerCase()),
  ];
  const demoVerificationIds = candidates.map((c) => c.verificationId);
  const demoPresetTokens = candidates.map((c) => c.presetToken).filter(Boolean);

  if (!forceReset) {
    const existingDemoUsers = db
      .prepare("SELECT id, email, password_hash FROM users WHERE LOWER(email) LIKE '%@%demo.jobverify.bd'")
      .all();

    // Ensure any existing demo users always have a valid Demo@1234 hash
    let repairedHashes = 0;
    for (const demoUser of existingDemoUsers) {
      if (!demoUser.password_hash || !bcrypt.compareSync('Demo@1234', demoUser.password_hash)) {
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, demoUser.id);
        repairedHashes += 1;
      }
    }

    const existingEmailSet = new Set(existingDemoUsers.map((u) => u.email.toLowerCase()));
    const allDemoPresent = demoEmails.every((email) => existingEmailSet.has(email));

    if (allDemoPresent) {
      // Ensure every sample uploaded document file exists on disk so View File never 404s
      const sampleUploadDir = path.join(env.uploadDir, 'samples');
      fs.mkdirSync(sampleUploadDir, { recursive: true });
      for (const c of candidates) {
        for (const d of c.docs) {
          const targetPath = path.join(sampleUploadDir, d.filename);
          if (!fs.existsSync(targetPath)) {
            fs.writeFileSync(targetPath, d.buffer);
          }
        }
      }
      return {
        seeded: false,
        repairedHashes,
        reason: 'Demo accounts already populated',
      };
    }
  }

  // Save links from any custom candidate verifications requested by demo recruiters
  const customLinksByRecruiter = new Map();
  if (preserveCustomUsers || !forceReset) {
    for (const rec of recruiters) {
      const linkedRows = db
        .prepare(
          `SELECT id FROM verifications
           WHERE requested_by_user_id = ?
             AND candidate_user_id NOT IN (${demoUserIds.map(() => '?').join(', ')})`
        )
        .all(rec.id, ...demoUserIds);
      if (linkedRows.length > 0) {
        customLinksByRecruiter.set(
          rec.id,
          linkedRows.map((row) => row.id)
        );
      }
    }
  }

  if (forceReset && !preserveCustomUsers) {
    db.exec(`
      DELETE FROM audit_logs;
      DELETE FROM manual_reviews;
      DELETE FROM verification_evidence;
      DELETE FROM consents;
      DELETE FROM documents;
      DELETE FROM verifications;
      DELETE FROM candidate_profiles;
      DELETE FROM users;
    `);
  } else {
    // Reset only demo candidate verifications so custom user consents & reviews on demo recruiters are never cascaded
    const candIds = candidates.map((c) => c.userId);
    const candEmails = candidates.map((c) => c.email.toLowerCase());
    const verPlaceholders = demoVerificationIds.map(() => '?').join(', ');

    db.prepare(`DELETE FROM verifications WHERE id IN (${verPlaceholders})`).run(
      ...demoVerificationIds
    );
    if (demoPresetTokens.length > 0) {
      const tokPlaceholders = demoPresetTokens.map(() => '?').join(', ');
      db.prepare(`DELETE FROM verifications WHERE verification_token IN (${tokPlaceholders})`).run(
        ...demoPresetTokens
      );
    }
    db.prepare(
      `DELETE FROM users WHERE id IN (${candIds.map(() => '?').join(', ')}) OR LOWER(email) IN (${candEmails.map(() => '?').join(', ')})`
    ).run(...candIds, ...candEmails);
  }

  for (const adm of admins) {
    db.prepare(`
      INSERT INTO users (
        id, email, password_hash, full_name, role, account_status, phone,
        organization_name, organization_type, plan_tier,
        verification_credits_used, verification_quota, is_test_data, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'admin', 'ACTIVE', ?, ?, ?, 'ENTERPRISE_API', 0, 10000, 1, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        password_hash = excluded.password_hash,
        full_name = excluded.full_name,
        account_status = 'ACTIVE',
        updated_at = excluded.updated_at
    `).run(
      adm.id,
      adm.email,
      passwordHash,
      adm.fullName,
      adm.phone,
      adm.orgName,
      adm.orgType,
      ts(0),
      ts(0)
    );
  }

  for (const rec of recruiters) {
    db.prepare(`
      INSERT INTO users (
        id, email, password_hash, full_name, role, account_status, phone,
        organization_name, organization_type, plan_tier,
        verification_credits_used, verification_quota, api_key_preview,
        is_test_data, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'recruiter', 'ACTIVE', ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        password_hash = excluded.password_hash,
        full_name = excluded.full_name,
        account_status = 'ACTIVE',
        organization_name = excluded.organization_name,
        plan_tier = excluded.plan_tier,
        verification_quota = excluded.verification_quota,
        updated_at = excluded.updated_at
    `).run(
      rec.id,
      rec.email,
      passwordHash,
      rec.fullName,
      rec.phone,
      rec.orgName,
      rec.orgType,
      rec.planTier,
      rec.creditsUsed,
      rec.quota,
      rec.apiKey,
      ts(0),
      ts(0)
    );

    const linkedVerificationIds = customLinksByRecruiter.get(rec.id) || [];
    for (const verId of linkedVerificationIds) {
      db.prepare('UPDATE verifications SET requested_by_user_id = ? WHERE id = ?').run(
        rec.id,
        verId
      );
    }
  }

  for (let idx = 0; idx < candidates.length; idx += 1) {
    const c = candidates[idx];
    const createdAt = ts(idx + 1);

    const nidEncrypted = encryptPii(c.nid);
    const nidHmac = computeNidBlindIndex(c.nid);
    const nidMasked = maskNid(c.nid);

    db.prepare(`
      INSERT INTO users (
        id, email, password_hash, full_name, role, account_status, phone,
        plan_tier, verification_credits_used, verification_quota,
        is_test_data, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'candidate', 'ACTIVE', ?, 'FREE_CANDIDATE', 0, 999, 1, ?, ?)
    `).run(c.userId, c.email, passwordHash, c.fullName, c.phone, createdAt, createdAt);

    db.prepare(`
      INSERT INTO candidate_profiles (
        id, user_id, full_name, nid_number, nid_encrypted, nid_hmac, nid_masked, date_of_birth, phone,
        division, district, address, headline, target_sector,
        highest_education, institution_name, graduation_year, gpa_or_cgpa,
        current_employer, years_experience, reusable_badge_active,
        latest_verification_id, is_test_data, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 1, ?, ?)
    `).run(
      c.profileId,
      c.userId,
      c.fullName,
      nidMasked,
      nidEncrypted,
      nidHmac,
      nidMasked,
      c.dob,
      c.phone,
      c.division,
      c.district,
      c.address,
      c.headline,
      c.targetSector,
      c.education,
      c.institution,
      c.gradYear,
      c.cgpa,
      c.employer,
      c.yearsExp,
      c.verificationId,
      createdAt,
      createdAt
    );

    db.prepare(`
      INSERT INTO verifications (
        id, candidate_user_id, candidate_profile_id,
        requested_by_user_id, request_source, organization_name, target_role,
        district, division, status, risk_score, risk_level,
        verification_token, is_test_data, submitted_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 0, 'LOW', ?, 1, ?, ?, ?)
    `).run(
      c.verificationId,
      c.userId,
      c.profileId,
      c.requestedBy,
      c.requestSource,
      c.orgName,
      c.targetRole,
      c.district,
      c.division,
      c.presetToken || null,
      createdAt,
      createdAt,
      createdAt
    );

    if (c.requestedBy) {
      ensureConsentRequest(db, {
        candidateUserId: c.userId,
        recruiterUserId: c.requestedBy,
        verificationId: c.verificationId,
        purpose: `${c.orgName} — ${c.targetRole} (Synthetic Demo Consent)`,
        autoGrant: true,
      });
    }

    recordAuditLog(db, {
      verificationId: c.verificationId,
      fromStatus: null,
      toStatus: STATUS.PENDING,
      actorId: c.requestedBy || c.userId,
      actorRole: c.requestedBy ? 'recruiter' : 'candidate',
      actorName: c.requestedBy ? c.orgName : c.fullName,
      actionType: 'CREATED',
      reason: `Verification initialized for ${c.fullName} (${c.district}, ${c.division})`,
      createdAt,
    });

    const profileRow = db.prepare('SELECT * FROM candidate_profiles WHERE id = ?').get(c.profileId);

    for (const d of c.docs) {
      await saveGeneratedDoc(db, {
        verificationId: c.verificationId,
        candidateUserId: c.userId,
        docType: d.docType,
        filename: d.filename,
        mimeType: d.mimeType,
        buffer: d.buffer,
        profile: profileRow,
        createdAt: ts(idx + 1.5),
      });
    }

    // Run real fraud detector & store summary
    const docsRows = db
      .prepare('SELECT * FROM documents WHERE verification_id = ?')
      .all(c.verificationId);
    const verificationRow = db.prepare('SELECT * FROM verifications WHERE id = ?').get(c.verificationId);
    const fraud = analyzeVerificationFraud(db, {
      verification: verificationRow,
      profile: profileRow,
      documents: docsRows,
    });

    const ocrSummary = {
      totalDocuments: docsRows.length,
      providersUsed: [...new Set(docsRows.map((d) => d.ocr_provider))],
      averageConfidence: 0.94,
      checksPassed: fraud.checksPassed,
      totalChecks: fraud.totalChecks,
      checkBreakdown: fraud.checkBreakdown,
      recommendation: fraud.recommendation,
      scannedAt: ts(idx + 2),
    };

    db.prepare(`
      UPDATE verifications
      SET risk_score = ?, risk_level = ?, fraud_findings_json = ?, ocr_summary_json = ?
      WHERE id = ?
    `).run(
      fraud.riskScore,
      fraud.riskLevel,
      JSON.stringify(fraud.findings),
      JSON.stringify(ocrSummary),
      c.verificationId
    );

    // Advance status to match the demo case state
    if (c.targetStatus !== STATUS.PENDING) {
      await transitionVerification(db, {
        verificationId: c.verificationId,
        toStatus: STATUS.UNDER_REVIEW,
        actor: { id: null, role: 'system', name: 'Job Verify AI' },
        reason: `Automatic document check completed (Risk ${fraud.riskScore}/100 - ${fraud.riskLevel})`,
      });
    }

    if (c.targetStatus === STATUS.VERIFIED) {
      addEvidenceRecord(db, {
        verificationId: c.verificationId,
        sourceCode: 'SANDBOX_TEST_EVIDENCE',
        referenceNumber: `DEMO-REF-${c.presetToken || c.verificationId.slice(-6)}`,
        verifierContactMasked: 'demo-registrar@sandbox.jobverify.bd',
        notes: 'Synthetic source evidence attached by seed harness for demo presentation.',
        actor: {
          id: 'admin-system-001',
          role: 'admin',
          name: 'Platform Admin (Demo)',
        },
        autoVerify: true,
        isTestData: true,
      });

      recordManualReview(db, {
        verificationId: c.verificationId,
        reviewer: {
          id: 'admin-system-001',
          role: 'admin',
          name: 'Platform Admin (Demo)',
        },
        checklist: {
          identityMatched: true,
          academicMatched: true,
          tamperFree: true,
          sourceEvidenceConfirmed: true,
        },
        decision: 'RECOMMEND_VERIFY',
        notes: 'Synthetic demo case passed AI screening and sandbox source evidence check.',
      });

      await transitionVerification(db, {
        verificationId: c.verificationId,
        toStatus: STATUS.VERIFIED,
        actor: {
          id: 'admin-system-001',
          role: 'admin',
          name: 'Platform Admin (Demo)',
        },
        reason: 'Verified via sandbox source evidence and manual admin review.',
        reviewerNotes: 'All uploaded documents matched profile details with synthetic demo evidence.',
      });
      if (c.presetToken) {
        db.prepare('UPDATE verifications SET verification_token = ? WHERE id = ?').run(
          c.presetToken,
          c.verificationId
        );
        await sealVerificationPayload(db, c.verificationId);
      }
    } else if (c.targetStatus === STATUS.FLAGGED) {
      await transitionVerification(db, {
        verificationId: c.verificationId,
        toStatus: STATUS.FLAGGED,
        actor: { id: null, role: 'system', name: 'Document Check System' },
        reason:
          'Auto-flagged: Adobe Photoshop found in Experience PDF, certificate name mismatch, and NID birth-year mismatch.',
        reviewerNotes: 'Needs manual check of original documents.',
      });
    } else if (c.targetStatus === STATUS.REJECTED) {
      await transitionVerification(db, {
        verificationId: c.verificationId,
        toStatus: STATUS.REJECTED,
        actor: {
          id: 'rec-padma-002',
          role: 'recruiter',
          name: 'Padma Commercial Bank PLC',
        },
        reason: 'Rejected due to invalid CGPA (4.85/4.00), graduation year mismatch, and edited PDF file.',
        reviewerNotes: 'Document check failed.',
      });
    }
  }

  return { seeded: true, candidatesCount: candidates.length, recruitersCount: recruiters.length };
}

if (require.main === module) {
  if (env.nodeEnv === 'production' && !process.argv.includes('--force-prod-seed')) {
    console.error('Refusing to seed synthetic demo data in production mode.');
    process.exit(1);
  }
  const wipeAll = process.argv.includes('--wipe');
  const resetDemo = process.argv.includes('--reset-demo');
  const db = getDb();
  seedDatabase(db, {
    forceReset: wipeAll || resetDemo,
    preserveCustomUsers: !wipeAll,
  })
    .then((result) => {
      console.log('Seed completed:', result);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}

module.exports = {
  seedDatabase,
  writeDefenseSampleFiles,
};
