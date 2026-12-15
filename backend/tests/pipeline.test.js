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
const { inspectBinaryDocument, parseBangladeshiFieldsFromText } = require('../src/services/ocrService');
const { verifyStoredPayloadIntegrity } = require('../src/services/cryptoReport');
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

test('Binary PDF & PNG Inspector detects Photoshop tampering and extracts real OCR text', () => {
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
  const parsed = parseBangladeshiFieldsFromText(pngResult.extractedText, 'NID_FRONT');
  assert.equal(parsed.fields.fullName, 'Nusrat Jahan Chowdhury');
  assert.equal(parsed.fields.nidNumber, '5510928374');
});

test('State Machine enforces strict transitions and blocks invalid jumps', async () => {
  assert.equal(canTransition(STATUS.PENDING, STATUS.UNDER_REVIEW), true);
  assert.equal(canTransition(STATUS.PENDING, STATUS.VERIFIED), false);
  assert.equal(canTransition(STATUS.UNDER_REVIEW, STATUS.VERIFIED), true);

  const db = getDb();
  // Rafiqul is seeded in PENDING
  await assert.rejects(
    () =>
      transitionVerification(db, {
        verificationId: 'ver-rafiqul-005',
        toStatus: STATUS.VERIFIED,
        reason: 'Illegal skip directly from PENDING to VERIFIED',
      }),
    (err) => err.statusCode === 409
  );
});

test('Public SHA-256 & QR verification endpoint validates integrity and detects tampering', async () => {
  const res = await fetch(`${baseUrl}/api/public/verify/JV-BD-2026-104821`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.verified, true);
  assert.equal(data.status, 'VERIFIED');
  assert.equal(data.district, 'Dhaka');
  assert.equal(data.cryptographicProof.hashesMatch, true);
  assert.equal(data.cryptographicProof.tamperStatus, 'INTACT_VERIFIED');
  assert.ok(data.cryptographicProof.qrDataUrl.startsWith('data:image/png;base64,'));
  assert.equal(data.riskSummary.totalChecks, 8);
  assert.equal(data.riskSummary.checkBreakdown.length, 8);

  // Public report download endpoint
  const reportRes = await fetch(`${baseUrl}/api/public/verify/JV-BD-2026-104821/report?download=1`);
  assert.equal(reportRes.status, 200);
  const reportData = await reportRes.json();
  assert.ok(reportData.reportTitle.includes('Job Verify AI'));
  assert.equal(reportData.verified, true);

  // File tamper check endpoint: matching file vs 1-byte altered file
  const nusratNidPath = path.join(process.env.UPLOAD_DIR, 'samples', 'nusrat_smart_nid.png');
  const originalBytes = fs.readFileSync(nusratNidPath);
  const matchForm = new FormData();
  matchForm.append('document', new Blob([originalBytes], { type: 'image/png' }), 'nusrat_smart_nid.png');
  const matchRes = await fetch(`${baseUrl}/api/public/verify/JV-BD-2026-104821/check-file`, {
    method: 'POST',
    body: matchForm,
  });
  assert.equal(matchRes.status, 200);
  const matchJson = await matchRes.json();
  assert.equal(matchJson.matched, true);

  const alteredBytes = Buffer.concat([originalBytes, Buffer.from(' ')]);
  const mismatchForm = new FormData();
  mismatchForm.append('document', new Blob([alteredBytes], { type: 'image/png' }), 'nusrat_smart_nid.png');
  const mismatchRes = await fetch(`${baseUrl}/api/public/verify/JV-BD-2026-104821/check-file`, {
    method: 'POST',
    body: mismatchForm,
  });
  assert.equal(mismatchRes.status, 200);
  const mismatchJson = await mismatchRes.json();
  assert.equal(mismatchJson.matched, false);

  // Simulate DB payload tampering and ensure integrity check catches it immediately
  const db = getDb();
  const row = db.prepare('SELECT * FROM verifications WHERE verification_token = ?').get('JV-BD-2026-104821');
  const tamperedRow = {
    ...row,
    canonical_payload_json: row.canonical_payload_json.replace('Dhaka', 'TamperedCity'),
  };
  const integrityCheck = verifyStoredPayloadIntegrity(tamperedRow);
  assert.equal(integrityCheck.isValid, false);
  assert.equal(integrityCheck.hashesMatch, false);
  assert.equal(integrityCheck.tamperStatus, 'TAMPERED_HASH_MISMATCH');
});

test('Full End-to-End Candidate Upload + Fraud Auto-Flag + Recruiter Approval Flow', async () => {
  // 1. Register new candidate in Sylhet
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

  // 2. Create verification case
  const caseRes = await fetch(`${baseUrl}/api/candidate/verifications`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${candToken}`,
    },
    body: JSON.stringify({ targetRole: 'Software QA Engineer' }),
  });
  assert.equal(caseRes.status, 201);
  const caseData = await caseRes.json();
  const verId = caseData.verification.id;
  assert.equal(caseData.verification.status, 'PENDING');

  // 3. Upload clean PDF certificate matching candidate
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
  assert.equal(uploadData.document.extractedFields.fullName, 'Ayesha Siddika');

  // 4. Upload a tampered PDF, verify auto-flagging, then remove it and verify dynamic score recovery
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
  assert.equal(badUploadData.verification.risk_level, 'HIGH');
  const badDocId = badUploadData.document.id;

  const delRes = await fetch(`${baseUrl}/api/candidate/verifications/${verId}/documents/${badDocId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${candToken}` },
  });
  assert.equal(delRes.status, 200);
  const delData = await delRes.json();
  assert.equal(delData.verification.status, 'UNDER_REVIEW');
  assert.equal(delData.verification.risk_level, 'LOW');

  // 5. Log in as Recruiter and approve case -> UNDER_REVIEW -> VERIFIED with SHA-256 + QR
  const recLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'hr@sonalitech.demo.jobverify.bd',
      password: 'Demo@1234',
    }),
  });
  assert.equal(recLoginRes.status, 200);
  const recData = await recLoginRes.json();

  const approveRes = await fetch(`${baseUrl}/api/verifications/${verId}/transition`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${recData.token}`,
    },
    body: JSON.stringify({
      toStatus: 'VERIFIED',
      reason: 'Passed Sylhet degree and NID checks',
    }),
  });
  assert.equal(approveRes.status, 200);
  const approved = await approveRes.json();
  assert.equal(approved.verification.status, 'VERIFIED');
  assert.ok(approved.verification.verification_token.startsWith('JV-BD-'));
  assert.equal(approved.verification.payload_sha256.length, 64);
  assert.ok(approved.verification.qr_data_url.startsWith('data:image/png;base64,'));
});

test('Demo accounts, newly registered users, re-seeding, and DB restart persistence all work reliably', async () => {
  // 1. Every demo account returned by /api/auth/demo-accounts can log in with Demo@1234
  const demoListRes = await fetch(`${baseUrl}/api/auth/demo-accounts`);
  assert.equal(demoListRes.status, 200);
  const demoList = await demoListRes.json();
  assert.equal(demoList.accounts.length, 11);

  for (const acc of demoList.accounts) {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: acc.email, password: 'Demo@1234' }),
    });
    assert.equal(loginRes.status, 200, `Demo login failed for ${acc.email}`);
    const loginData = await loginRes.json();
    assert.equal(loginData.user.email, acc.email);
  }

  // 2. Register a new user and verify case-insensitive login works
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

  // 3. Corrupt a demo user's password_hash and verify startup seed repairs it AND re-seed preserves custom user
  let db = getDb();
  db.prepare('UPDATE users SET password_hash = ? WHERE email = ?').run(
    'broken-hash',
    'nusrat.dhaka@demo.jobverify.bd'
  );
  await seedDatabase(db, { forceReset: false });

  const repairedLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'nusrat.dhaka@demo.jobverify.bd', password: 'Demo@1234' }),
  });
  assert.equal(repairedLoginRes.status, 200);

  // Re-seed demo records while preserving newly registered users (default npm run seed behavior)
  await seedDatabase(db, { forceReset: true, preserveCustomUsers: true });

  // 4. Simulate server restart by closing SQLite (with WAL checkpoint) and reopening
  closeDb();
  db = getDb();

  // Newly registered user can still log in after re-seed + DB restart
  const customLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: '  student.authtest@example.bd ', password: customPassword }),
  });
  assert.equal(customLoginRes.status, 200);
  const customLoginData = await customLoginRes.json();
  assert.equal(customLoginData.user.full_name, 'Tanvir Ahmed');

  // Persisted JWT token still resolves /api/auth/me cleanly after restart
  const meRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${regData.token}` },
  });
  assert.equal(meRes.status, 200);
  const meData = await meRes.json();
  assert.equal(meData.user.email, 'student.authtest@example.bd');
});

test('Uploaded and sample PDF/PNG files are served inline with proper headers and 404 fallback', async () => {
  const pdfRes = await fetch(`${baseUrl}/uploads/samples/nusrat_experience.pdf`);
  assert.equal(pdfRes.status, 200);
  assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
  assert.equal(
    pdfRes.headers.get('content-disposition'),
    'inline; filename="nusrat_experience.pdf"'
  );
  assert.equal(pdfRes.headers.get('x-download-options'), null);
  assert.equal(pdfRes.headers.get('x-frame-options'), null);
  const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
  assert.ok(pdfBuf.toString('latin1').startsWith('%PDF-1.4'));
  assert.ok(pdfBuf.toString('latin1').includes('WinAnsiEncoding'));
  assert.ok(pdfBuf.toString('latin1').includes('Nusrat Jahan Chowdhury'));

  const pngRes = await fetch(`${baseUrl}/uploads/samples/nusrat_smart_nid.png`);
  assert.equal(pngRes.status, 200);
  assert.equal(pngRes.headers.get('content-type'), 'image/png');

  const dlRes = await fetch(`${baseUrl}/uploads/samples/nusrat_experience.pdf?download=1`);
  assert.equal(dlRes.status, 200);
  assert.equal(
    dlRes.headers.get('content-disposition'),
    'attachment; filename="nusrat_experience.pdf"'
  );

  const missingRes = await fetch(`${baseUrl}/uploads/samples/does_not_exist.pdf`);
  assert.equal(missingRes.status, 404);
  const missingHtml = await missingRes.text();
  assert.ok(missingHtml.includes('Document Not Found'));
});
