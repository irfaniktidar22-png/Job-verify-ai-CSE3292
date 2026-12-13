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
  fs.rmSync(tempRoot, { recursive: true, force: true });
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

  // 4. Submit case -> transitions PENDING -> UNDER_REVIEW
  const submitRes = await fetch(`${baseUrl}/api/candidate/verifications/${verId}/submit`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${candToken}` },
  });
  assert.equal(submitRes.status, 200);
  const submitData = await submitRes.json();
  assert.equal(submitData.verification.status, 'UNDER_REVIEW');
  assert.equal(submitData.verification.risk_level, 'LOW');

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
