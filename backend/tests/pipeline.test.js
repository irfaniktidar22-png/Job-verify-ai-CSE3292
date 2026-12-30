const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

// Configure isolated test environment BEFORE requiring app/db modules
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'job-verify-test-'));
process.env.NODE_ENV = 'test';
process.env.DB_PATH = path.join(tempRoot, 'test.db');
process.env.UPLOAD_DIR = path.join(tempRoot, 'uploads');
process.env.OCR_PROVIDER = 'deterministic';

const { getDb, closeDb } = require('../src/db/database');
const { seedDatabase } = require('../src/db/seed');
const { createApp } = require('../src/app');
const { ALL_DISTRICTS, DIVISIONS, isValidBangladeshDistrict } = require('../src/data/bangladeshDistricts');
const { STATUS, canTransition, transitionVerification } = require('../src/services/stateMachine');
const {
  inspectBinaryDocument,
  parseBangladeshiFieldsFromText,
  extractDocumentWithOcr,
} = require('../src/services/ocrService');
const { verifyStoredPayloadIntegrity } = require('../src/services/cryptoReport');
const { verifyAuditChain } = require('../src/services/auditService');
const { generateSamplePdf, generateSamplePng } = require('../src/utils/sampleDocsGenerator');

let server;
let baseUrl;

test.before(async () => {
  const db = getDb();
  await seedDatabase(db, { forceReset: true });
  const app = createApp();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

test.after(() => {
  if (server) server.close();
  closeDb();
  fs.rmSync(tempRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

test('64 Districts of Bangladesh across 8 Divisions are complete and valid', () => {
  assert.equal(DIVISIONS.length, 8);
  assert.equal(ALL_DISTRICTS.length, 64);
  const uniqueNames = new Set(ALL_DISTRICTS.map((d) => d.name));
  assert.equal(uniqueNames.size, 64);
  assert.equal(isValidBangladeshDistrict('Dhaka'), true);
  assert.equal(isValidBangladeshDistrict("Cox's Bazar"), true);
  assert.equal(isValidBangladeshDistrict('Sunamganj'), true);
  assert.equal(isValidBangladeshDistrict('Panchagarh'), true);
  assert.equal(isValidBangladeshDistrict('Atlantis'), false);
});

test('Binary PDF & PNG Inspector detects tampering, extracts OCR text, and never fabricates unreadable images', async () => {
  const tamperedPdf = generateSamplePdf({
    title: 'TEST EXPERIENCE',
    producer: 'Adobe Photoshop 2024',
    creationDate: "D:20240101100000+06'00'",
    modDate: "D:20261210150000+06'00'",
    lines: ['Employee Name: Tariqul Islam', 'Employer: Apex Knit Ltd'],
  });
  const pdfResult = inspectBinaryDocument(tamperedPdf, 'application/pdf');
  assert.equal(pdfResult.detectedMagicType, 'application/pdf');
  assert.ok(pdfResult.detectedEditors.includes('Adobe Photoshop'));
  assert.equal(pdfResult.pdfModifiedAfterCreation, true);
  assert.ok(pdfResult.extractedText.includes('Tariqul Islam'));

  const cleanPng = generateSamplePng({
    metadata: { Author: 'Bangladesh Election Commission' },
    ocrText: 'Full Name: Nusrat Jahan Chowdhury\nNID Number: 5510928374\nDate of Birth: 1997-03-14',
  });
  const pngResult = inspectBinaryDocument(cleanPng, 'image/png');
  assert.equal(pngResult.detectedMagicType, 'image/png');
  assert.equal(pngResult.detectedEditors.length, 0);
  const parsed = parseBangladeshiFieldsFromText(pngResult.extractedText);
  assert.equal(parsed.fields.fullName, 'Nusrat Jahan Chowdhury');
  assert.equal(parsed.fields.nidNumber, '5510928374');

  // An image with no embedded text must NOT fabricate profile fields
  const blankPng = generateSamplePng({ ocrText: '' });
  const ocrBlank = await extractDocumentWithOcr({
    buffer: blankPng,
    mimeType: 'image/png',
    docType: 'NID_FRONT',
    profile: { full_name: 'Should Not Copy', nid_number: '9999999999' },
  });
  assert.equal(ocrBlank.extractedFields.fullName, null);
  assert.equal(ocrBlank.extractedFields.nidNumber, null);
  assert.ok(ocrBlank.confidence < 0.6);
});

test('State Machine enforces strict transitions and mandatory source evidence before VERIFIED', async () => {
  assert.equal(canTransition(STATUS.PENDING, STATUS.UNDER_REVIEW), true);
  assert.equal(canTransition(STATUS.PENDING, STATUS.VERIFIED), false);
  assert.equal(canTransition(STATUS.UNDER_REVIEW, STATUS.VERIFIED), true);

  const db = getDb();
  // Illegal skip directly from PENDING to VERIFIED returns 409
  await assert.rejects(
    () =>
      transitionVerification(db, {
        verificationId: 'ver-rafiqul-005',
        toStatus: STATUS.VERIFIED,
        reason: 'Illegal skip directly from PENDING to VERIFIED',
      }),
    (err) => err.statusCode === 409
  );

  // Sadia is in UNDER_REVIEW with LOW risk, but ZERO verified source evidence -> MUST fail with 422!
  await assert.rejects(
    () =>
      transitionVerification(db, {
        verificationId: 'ver-sadia-004',
        toStatus: STATUS.VERIFIED,
        actor: { id: 'admin-system-001', role: 'admin', name: 'Admin' },
        reason: 'Attempt AI-only verification without source evidence',
      }),
    (err) => err.statusCode === 422 && err.code === 'SOURCE_EVIDENCE_REQUIRED'
  );
});

test('Public SHA-256, QR, and PDF endpoints validate integrity, label synthetic demo data, and detect tampering', async () => {
  const res = await fetch(`${baseUrl}/api/public/verify/JV-BD-2026-104821`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.verified, true);
  assert.equal(data.isTestData, true);
  assert.equal(data.status, 'VERIFIED');
  assert.equal(data.district, 'Dhaka');
  assert.equal(data.cryptographicProof.hashesMatch, true);
  assert.equal(data.cryptographicProof.tamperStatus, 'INTACT_VERIFIED');
  assert.ok(data.cryptographicProof.qrDataUrl.startsWith('data:image/png;base64,'));
  assert.equal(data.riskSummary.totalChecks, 8);
  assert.ok(data.evidenceSummary.verifiedSourcesCount >= 1);

  // Public PDF report download
  const pdfRes = await fetch(`${baseUrl}/api/public/verify/JV-BD-2026-104821/report.pdf`);
  assert.equal(pdfRes.status, 200);
  assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
  const pdfBytes = Buffer.from(await pdfRes.arrayBuffer());
  const pdfText = pdfBytes.toString('latin1');
  assert.ok(pdfText.startsWith('%PDF-1.4'));
  assert.ok(pdfText.includes('SYNTHETIC DEMONSTRATION DATA'));
  assert.ok(pdfText.includes('/QR Do'));
  assert.ok(pdfText.includes('%%EOF'));

  // File tamper check endpoint
  const nusratNidPath = path.join(process.env.UPLOAD_DIR, 'samples', 'nusrat_smart_nid.png');
  const originalBytes = fs.readFileSync(nusratNidPath);
  const matchForm = new FormData();
  matchForm.append('document', new Blob([originalBytes], { type: 'image/png' }), 'nusrat_smart_nid.png');
  const matchRes = await fetch(`${baseUrl}/api/public/verify/JV-BD-2026-104821/check-file`, {
    method: 'POST',
    body: matchForm,
  });
  assert.equal(matchRes.status, 200);
  assert.equal((await matchRes.json()).matched, true);

  const alteredBytes = Buffer.concat([originalBytes, Buffer.from(' ')]);
  const mismatchForm = new FormData();
  mismatchForm.append('document', new Blob([alteredBytes], { type: 'image/png' }), 'nusrat_smart_nid.png');
  const mismatchRes = await fetch(`${baseUrl}/api/public/verify/JV-BD-2026-104821/check-file`, {
    method: 'POST',
    body: mismatchForm,
  });
  assert.equal(mismatchRes.status, 200);
  assert.equal((await mismatchRes.json()).matched, false);

  // DB payload tampering detected immediately
  const db = getDb();
  const row = db.prepare('SELECT * FROM verifications WHERE verification_token = ?').get('JV-BD-2026-104821');
  const tamperedRow = {
    ...row,
    canonical_payload_json: row.canonical_payload_json.replace('Dhaka', 'TamperedCity'),
  };
  const integrityCheck = verifyStoredPayloadIntegrity(tamperedRow);
  assert.equal(integrityCheck.isValid, false);
  assert.equal(integrityCheck.tamperStatus, 'TAMPERED_HASH_MISMATCH');
});

test('Full E2E: Candidate Encrypts NID -> Consent Grant/Revoke -> Recruiter Review -> Admin Source Evidence & PDF Seal', async () => {
  // 0. Block self-registration as admin
  const adminRegRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'attacker@example.bd',
      password: 'Password123!',
      fullName: 'Attacker',
      role: 'admin',
    }),
  });
  assert.equal(adminRegRes.status, 403);

  // 1. Register candidate in Sylhet and verify NID is encrypted at rest in SQLite
  const regRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'ayesha.test@example.bd',
      password: 'Password123!',
      fullName: 'Ayesha Siddika',
      role: 'candidate',
      nidNumber: '6123456789',
      dateOfBirth: '1998-07-10',
      district: 'Sylhet',
    }),
  });
  assert.equal(regRes.status, 201);
  const regData = await regRes.json();
  const candToken = regData.token;
  assert.equal(regData.profile.nid_number, '6123456789');

  const db = getDb();
  const rawProfile = db
    .prepare('SELECT nid_number, nid_encrypted, nid_hmac, nid_masked FROM candidate_profiles WHERE user_id = ?')
    .get(regData.user.id);
  assert.equal(rawProfile.nid_number, '6123***789');
  assert.ok(rawProfile.nid_encrypted.startsWith('v1:'));
  assert.equal(rawProfile.nid_hmac.length, 64);

  // 2. Recruiter creates verification request -> creates PENDING consent
  const recLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'hr@sonalitech.demo.jobverify.bd', password: 'Demo@1234' }),
  });
  assert.equal(recLoginRes.status, 200);
  const recToken = (await recLoginRes.json()).token;

  const reqRes = await fetch(`${baseUrl}/api/recruiter/requests`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${recToken}`,
    },
    body: JSON.stringify({
      candidateEmail: 'ayesha.test@example.bd',
      targetRole: 'Software QA Engineer',
    }),
  });
  assert.equal(reqRes.status, 201);
  const reqData = await reqRes.json();
  const verId = reqData.verification.id;
  const consentId = reqData.consent.id;
  assert.equal(reqData.consent.status, 'PENDING');

  // Recruiter CANNOT view case detail before candidate grants consent
  const blockedCaseRes = await fetch(`${baseUrl}/api/verifications/${verId}`, {
    headers: { Authorization: `Bearer ${recToken}` },
  });
  assert.equal(blockedCaseRes.status, 403);

  // 3. Candidate uploads clean degree PDF + tampered experience PDF -> auto-flag -> deletes bad PDF
  const cleanCert = generateSamplePdf({
    title: 'UNIVERSITY DEGREE CERTIFICATE',
    lines: [
      'Student Name: Ayesha Siddika',
      'Issuing Authority: Shahjalal University of Science and Technology',
      'Degree: B.Sc. in Software Engineering',
      'Graduation Year: 2021',
      'CGPA: 3.75',
    ],
  });
  const form = new FormData();
  form.append('docType', 'UNIVERSITY_DEGREE');
  form.append('document', new Blob([cleanCert], { type: 'application/pdf' }), 'ayesha_degree.pdf');

  const uploadRes = await fetch(`${baseUrl}/api/candidate/verifications/${verId}/documents`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${candToken}` },
    body: form,
  });
  assert.equal(uploadRes.status, 201);
  const uploadData = await uploadRes.json();
  const cleanDocId = uploadData.document.id;
  assert.equal(uploadData.document.extractedFields.fullName, 'Ayesha Siddika');

  // Direct unauthenticated /uploads access to real uploaded document must be blocked (401)
  const rawUploadRes = await fetch(`${baseUrl}/uploads/${uploadData.document.stored_filename}`);
  assert.equal(rawUploadRes.status, 401);

  // Authenticated candidate CAN fetch /api/documents/:docId/content
  const authedDocRes = await fetch(`${baseUrl}/api/documents/${cleanDocId}/content`, {
    headers: { Authorization: `Bearer ${candToken}` },
  });
  assert.equal(authedDocRes.status, 200);

  // Spoofed executable disguised as PDF must be rejected (415)
  const fakeForm = new FormData();
  fakeForm.append('docType', 'OTHER');
  fakeForm.append('document', new Blob([Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03])], { type: 'application/pdf' }), 'malware.pdf');
  const fakeRes = await fetch(`${baseUrl}/api/candidate/verifications/${verId}/documents`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${candToken}` },
    body: fakeForm,
  });
  assert.equal(fakeRes.status, 415);

  const tamperedCert = generateSamplePdf({
    title: 'TAMPERED EXPERIENCE',
    producer: 'Adobe Photoshop 2024',
    creationDate: "D:20230101090000+06'00'",
    modDate: "D:20261201180000+06'00'",
    lines: ['Employee Name: Ayesha Siddika'],
  });
  const tamperedForm = new FormData();
  tamperedForm.append('docType', 'EXPERIENCE_LETTER');
  tamperedForm.append('autoSubmit', 'true');
  tamperedForm.append('document', new Blob([tamperedCert], { type: 'application/pdf' }), 'bad_exp.pdf');
  const badUploadRes = await fetch(`${baseUrl}/api/candidate/verifications/${verId}/documents`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${candToken}` },
    body: tamperedForm,
  });
  assert.equal(badUploadRes.status, 201);
  const badUploadData = await badUploadRes.json();
  assert.equal(badUploadData.verification.status, 'FLAGGED');

  const delRes = await fetch(
    `${baseUrl}/api/candidate/verifications/${verId}/documents/${badUploadData.document.id}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${candToken}` },
    }
  );
  assert.equal(delRes.status, 200);
  assert.equal((await delRes.json()).verification.status, 'UNDER_REVIEW');

  // 4. Candidate grants consent -> recruiter gains access -> candidate revokes -> recruiter loses access -> grants again
  const grantRes = await fetch(`${baseUrl}/api/consents/${consentId}/grant`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${candToken}` },
  });
  assert.equal(grantRes.status, 200);

  const recCaseRes = await fetch(`${baseUrl}/api/verifications/${verId}`, {
    headers: { Authorization: `Bearer ${recToken}` },
  });
  assert.equal(recCaseRes.status, 200);

  const revokeRes = await fetch(`${baseUrl}/api/consents/${consentId}/revoke`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${candToken}` },
  });
  assert.equal(revokeRes.status, 200);
  const blockedAfterRevoke = await fetch(`${baseUrl}/api/documents/${cleanDocId}/content`, {
    headers: { Authorization: `Bearer ${recToken}` },
  });
  assert.equal(blockedAfterRevoke.status, 403);

  await fetch(`${baseUrl}/api/consents/${consentId}/grant`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${candToken}` },
  });

  // Recruiter submits manual checklist + institutional source evidence (SUBMITTED, not yet VERIFIED_BY_SOURCE)
  const reviewRes = await fetch(`${baseUrl}/api/verifications/${verId}/manual-review`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${recToken}`,
    },
    body: JSON.stringify({
      checklist: { identityMatched: true, documentsReadable: true },
      decision: 'RECOMMEND_VERIFY',
      notes: 'All documents align; awaiting registrar confirmation',
    }),
  });
  assert.equal(reviewRes.status, 201);

  // Recruiter cannot grant final VERIFIED approval directly (403)
  const recApproveRes = await fetch(`${baseUrl}/api/verifications/${verId}/transition`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${recToken}`,
    },
    body: JSON.stringify({ toStatus: 'VERIFIED' }),
  });
  assert.equal(recApproveRes.status, 403);

  // 5. Admin logs in, checks integrations, attaches/verifies non-simulated source evidence, and seals VERIFIED
  const adminLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@demo.jobverify.bd', password: 'Demo@1234' }),
  });
  assert.equal(adminLoginRes.status, 200);
  const adminToken = (await adminLoginRes.json()).token;

  const ovRes = await fetch(`${baseUrl}/api/admin/overview`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(ovRes.status, 200);
  const ovData = await ovRes.json();
  assert.equal(ovData.auditIntegrity.valid, true);
  const ecGateway = ovData.integrations.find((p) => p.provider_key === 'BD_NID_EC_GATEWAY');
  assert.equal(ecGateway.environment_mode, 'DISABLED');
  assert.equal(ecGateway.isRealGovernmentApi, false);

  // Live case cannot attach SANDBOX_TEST_EVIDENCE (422)
  const badEvRes = await fetch(`${baseUrl}/api/admin/verifications/${verId}/evidence`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      sourceCode: 'SANDBOX_TEST_EVIDENCE',
      referenceNumber: 'FAKE-SANDBOX-1',
    }),
  });
  assert.equal(badEvRes.status, 422);

  // Admin attaches verified Registrar Attestation
  const evRes = await fetch(`${baseUrl}/api/admin/verifications/${verId}/evidence`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      sourceCode: 'REGISTRAR_ATTESTATION',
      referenceNumber: 'SUST-REG-2026-9910',
      verifierContactMasked: 'registrar@sust.edu.bd',
      notes: 'Confirmed degree issuance directly with SUST Registrar Office.',
      autoVerify: true,
    }),
  });
  assert.equal(evRes.status, 201);

  const approveRes = await fetch(`${baseUrl}/api/verifications/${verId}/transition`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      toStatus: 'VERIFIED',
      reason: 'Verified via SUST Registrar confirmation and manual admin review',
    }),
  });
  assert.equal(approveRes.status, 200);
  const approved = await approveRes.json();
  assert.equal(approved.verification.status, 'VERIFIED');
  assert.equal(approved.verification.isTestData, false);
  assert.ok(approved.verification.verification_token.startsWith('JV-BD-'));
  assert.equal(approved.verification.payload_sha256.length, 64);

  // Live PDF download must NOT contain synthetic demo banner
  const livePdfRes = await fetch(`${baseUrl}/api/verifications/${verId}/report.pdf`, {
    headers: { Authorization: `Bearer ${candToken}` },
  });
  assert.equal(livePdfRes.status, 200);
  const livePdfText = Buffer.from(await livePdfRes.arrayBuffer()).toString('latin1');
  assert.ok(livePdfText.startsWith('%PDF-1.4'));
  assert.equal(livePdfText.includes('SYNTHETIC DEMONSTRATION DATA'), false);
  assert.ok(livePdfText.includes('SUST-REG-2026-9910'));

  // Audit chain remains intact across the entire workflow
  const audRes = await fetch(`${baseUrl}/api/admin/audit-logs`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(audRes.status, 200);
  const audData = await audRes.json();
  assert.equal(audData.auditIntegrity.valid, true);
  assert.equal(verifyAuditChain(db.prepare('SELECT * FROM audit_logs ORDER BY seq_no ASC').all()).valid, true);
});

test('Demo accounts (Admin + Recruiters + Candidates), custom registration, re-seeding, and DB restart persistence work cleanly', async () => {
  const demoListRes = await fetch(`${baseUrl}/api/auth/demo-accounts`);
  assert.equal(demoListRes.status, 200);
  const demoList = await demoListRes.json();
  assert.equal(demoList.isSyntheticDemoData, true);
  assert.equal(demoList.accounts.length, 12);
  assert.ok(demoList.accounts.some((a) => a.role === 'admin'));

  for (const acc of demoList.accounts) {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: acc.email, password: 'Demo@1234' }),
    });
    assert.equal(loginRes.status, 200, `Demo login failed for ${acc.email}`);
  }

  // Register a custom user, re-seed preserving custom users, simulate DB restart
  const customEmail = 'Student.AuthTest@Example.BD';
  const customPassword = 'MyTestPassword99';
  const regRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: `  ${customEmail}  `,
      password: customPassword,
      fullName: 'Tanvir Ahmed',
      role: 'candidate',
      nidNumber: '5510928379',
      dateOfBirth: '1999-03-15',
      district: 'Dhaka',
    }),
  });
  assert.equal(regRes.status, 201);
  const regData = await regRes.json();

  let db = getDb();
  await seedDatabase(db, { forceReset: true, preserveCustomUsers: true });
  closeDb();
  db = getDb();

  const customLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: '  student.authtest@example.bd ', password: customPassword }),
  });
  assert.equal(customLoginRes.status, 200);

  const meRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${regData.token}` },
  });
  assert.equal(meRes.status, 200);
  assert.equal((await meRes.json()).user.email, 'student.authtest@example.bd');
});

test('Sample PDF/PNG files are served inline with proper headers and 404 fallback', async () => {
  const pdfRes = await fetch(`${baseUrl}/uploads/samples/nusrat_experience.pdf`);
  assert.equal(pdfRes.status, 200);
  assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
  assert.equal(
    pdfRes.headers.get('content-disposition'),
    'inline; filename="nusrat_experience.pdf"'
  );
  const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
  assert.ok(pdfBuf.toString('latin1').startsWith('%PDF-1.4'));

  const pngRes = await fetch(`${baseUrl}/uploads/samples/nusrat_smart_nid.png`);
  assert.equal(pngRes.status, 200);
  assert.equal(pngRes.headers.get('content-type'), 'image/png');

  const missingRes = await fetch(`${baseUrl}/uploads/samples/does_not_exist.pdf`);
  assert.equal(missingRes.status, 404);
});

test('Candidate Verification Request full CRUD (CREATE, READ, UPDATE, DELETE) enforces validation, ownership, and state rules', async () => {
  const regRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'crud.tester@example.bd',
      password: 'Password123!',
      fullName: 'Mahfuzur Rahman',
      role: 'candidate',
      nidNumber: '4455667788',
      dateOfBirth: '1998-05-20',
      district: 'Dhaka',
    }),
  });
  assert.equal(regRes.status, 201);
  const { token: candToken } = await regRes.json();

  // Reject empty fields or invalid district
  const badCreate = await fetch(`${baseUrl}/api/candidate/verifications`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${candToken}` },
    body: JSON.stringify({ organizationName: '  ', targetRole: 'Engineer', district: 'Dhaka' }),
  });
  assert.equal(badCreate.status, 400);

  // CREATE (POST)
  const createRes = await fetch(`${baseUrl}/api/candidate/verifications`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${candToken}` },
    body: JSON.stringify({
      organizationName: 'BRAC Bank PLC',
      targetRole: 'Junior Software Engineer',
      district: 'Rajshahi',
    }),
  });
  assert.equal(createRes.status, 201);
  const created = await createRes.json();
  const verId = created.verification.id;
  assert.equal(created.verification.organization_name, 'BRAC Bank PLC');
  assert.equal(created.verification.target_role, 'Junior Software Engineer');
  assert.equal(created.verification.district, 'Rajshahi');
  assert.equal(created.verification.division, 'Rajshahi');

  // READ (GET)
  const listRes = await fetch(`${baseUrl}/api/candidate/verifications`, {
    headers: { Authorization: `Bearer ${candToken}` },
  });
  assert.equal(listRes.status, 200);
  const listed = await listRes.json();
  assert.equal(listed.count, 1);
  assert.equal(listed.verifications[0].id, verId);

  // UPDATE (PUT)
  const updateRes = await fetch(`${baseUrl}/api/candidate/verifications/${verId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${candToken}` },
    body: JSON.stringify({
      organizationName: 'Dutch-Bangla Bank PLC',
      targetRole: 'Software Engineer',
      district: 'Sylhet',
    }),
  });
  assert.equal(updateRes.status, 200);
  const updated = await updateRes.json();
  assert.equal(updated.verification.organization_name, 'Dutch-Bangla Bank PLC');
  assert.equal(updated.verification.target_role, 'Software Engineer');
  assert.equal(updated.verification.district, 'Sylhet');
  assert.equal(updated.verification.division, 'Sylhet');

  // Cross-candidate isolation: Nusrat cannot update or delete Mahfuzur's request
  const nusratLogin = await (
    await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nusrat.dhaka@demo.jobverify.bd', password: 'Demo@1234' }),
    })
  ).json();
  const idorDelete = await fetch(`${baseUrl}/api/candidate/verifications/${verId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${nusratLogin.token}` },
  });
  assert.equal(idorDelete.status, 404);

  // VERIFIED cases cannot be edited or deleted (409)
  const nusratList = await (
    await fetch(`${baseUrl}/api/candidate/verifications`, {
      headers: { Authorization: `Bearer ${nusratLogin.token}` },
    })
  ).json();
  const verifiedCase = nusratList.verifications.find((v) => v.status === 'VERIFIED');
  assert.ok(verifiedCase);
  const sealedPut = await fetch(`${baseUrl}/api/candidate/verifications/${verifiedCase.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${nusratLogin.token}` },
    body: JSON.stringify({ targetRole: 'Tampered Role' }),
  });
  assert.equal(sealedPut.status, 409);

  // DELETE
  const deleteRes = await fetch(`${baseUrl}/api/candidate/verifications/${verId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${candToken}` },
  });
  assert.equal(deleteRes.status, 200);
  const deletedBody = await deleteRes.json();
  assert.equal(deletedBody.deletedId, verId);

  const afterDelete = await (
    await fetch(`${baseUrl}/api/candidate/verifications`, {
      headers: { Authorization: `Bearer ${candToken}` },
    })
  ).json();
  assert.equal(afterDelete.count, 0);
});
