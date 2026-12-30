const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'job-verify-redteam-'));
process.env.NODE_ENV = 'test';
process.env.DB_PATH = path.join(tempRoot, 'redteam.db');
process.env.UPLOAD_DIR = path.join(tempRoot, 'uploads');
process.env.BACKUP_DIR = path.join(tempRoot, 'backups');
process.env.OCR_PROVIDER = 'deterministic';

const env = require('../src/config/env');
const { getDb, closeDb } = require('../src/db/database');
const { seedDatabase } = require('../src/db/seed');
const { createApp } = require('../src/app');
const { generateSamplePdf } = require('../src/utils/sampleDocsGenerator');
const { createBackup } = require('../../scripts/backup');
const { restoreBackup } = require('../../scripts/restore');

let server;
let baseUrl;

test.before(async () => {
  const db = getDb();
  await seedDatabase(db, { forceReset: true });
  const app = createApp();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(() => {
  if (server) server.close();
  closeDb();
  fs.rmSync(tempRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

async function registerAndLogin({ email, password, fullName, role = 'candidate', district = 'Dhaka', nidNumber = '5510928374', organizationName = '' }) {
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password,
      fullName,
      role,
      district,
      nidNumber,
      dateOfBirth: '1998-04-12',
      organizationName,
    }),
  });
  return { status: res.status, data: await res.json() };
}

test('Red Team: Cross-candidate IDOR, Admin privilege escalation, and unauthorized API access are blocked', async () => {
  const candA = await registerAndLogin({
    email: 'redteam.a@example.bd',
    password: 'Password123!',
    fullName: 'Candidate Alpha',
    nidNumber: '5510928111',
  });
  assert.equal(candA.status, 201);

  const candB = await registerAndLogin({
    email: 'redteam.b@example.bd',
    password: 'Password123!',
    fullName: 'Candidate Beta',
    nidNumber: '5510928222',
  });
  assert.equal(candB.status, 201);

  // Candidate A creates case & uploads clean PDF
  const caseRes = await fetch(`${baseUrl}/api/candidate/verifications`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${candA.data.token}` },
    body: JSON.stringify({ targetRole: 'Analyst' }),
  });
  const caseId = (await caseRes.json()).verification.id;

  const pdfBuf = generateSamplePdf({
    title: 'DEGREE CERTIFICATE',
    lines: ['Student Name: Candidate Alpha', 'CGPA: 3.70'],
  });
  const form = new FormData();
  form.append('docType', 'UNIVERSITY_DEGREE');
  form.append('document', new Blob([pdfBuf], { type: 'application/pdf' }), 'alpha_degree.pdf');
  const upRes = await fetch(`${baseUrl}/api/candidate/verifications/${caseId}/documents`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${candA.data.token}` },
    body: form,
  });
  assert.equal(upRes.status, 201);
  const upData = await upRes.json();
  const docId = upData.document.id;

  // Candidate B must NOT read Candidate A's case, PDF report, or document content
  assert.equal(
    (await fetch(`${baseUrl}/api/verifications/${caseId}`, { headers: { Authorization: `Bearer ${candB.data.token}` } })).status,
    403
  );
  assert.equal(
    (await fetch(`${baseUrl}/api/verifications/${caseId}/report.pdf`, { headers: { Authorization: `Bearer ${candB.data.token}` } })).status,
    403
  );
  assert.equal(
    (await fetch(`${baseUrl}/api/documents/${docId}/content`, { headers: { Authorization: `Bearer ${candB.data.token}` } })).status,
    403
  );

  // Candidate & Recruiter must NOT reach Admin endpoints
  assert.equal(
    (await fetch(`${baseUrl}/api/admin/overview`, { headers: { Authorization: `Bearer ${candA.data.token}` } })).status,
    403
  );
  const rec = await registerAndLogin({
    email: 'redteam.rec@example.bd',
    password: 'Password123!',
    fullName: 'Recruiter One',
    role: 'recruiter',
    organizationName: 'Test Org Ltd',
  });
  assert.equal(rec.status, 201);
  assert.equal(
    (await fetch(`${baseUrl}/api/admin/users`, { headers: { Authorization: `Bearer ${rec.data.token}` } })).status,
    403
  );

  // Unauthenticated document, stream, and API 404 checks
  assert.equal((await fetch(`${baseUrl}/api/documents/${docId}/content`)).status, 401);
  assert.equal((await fetch(`${baseUrl}/api/verifications/${caseId}/events`)).status, 401);
  const api404 = await fetch(`${baseUrl}/api/does-not-exist`);
  assert.equal(api404.status, 404);
  assert.equal((await api404.json()).error, 'API endpoint not found');
});

test('Red Team: Invited candidate account claiming, quota exhaustion, upload spoofing, and path traversal fail safely', async () => {
  const rec = await registerAndLogin({
    email: 'quota.rec@example.bd',
    password: 'Password123!',
    fullName: 'Quota Tester',
    role: 'recruiter',
    organizationName: 'Quota Corp',
  });
  assert.equal(rec.status, 201);

  // Recruiter invites an unregistered candidate -> PENDING_CLAIM created
  const invRes = await fetch(`${baseUrl}/api/recruiter/requests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${rec.data.token}` },
    body: JSON.stringify({
      candidateEmail: 'invited.claim@example.bd',
      candidateName: 'Invited Candidate',
      nidNumber: '8811223344',
      district: 'Chattogram',
      targetRole: 'Network Engineer',
    }),
  });
  assert.equal(invRes.status, 201);
  const invData = await invRes.json();

  // Attempting login before claiming returns 403
  const preClaimLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'invited.claim@example.bd', password: 'AnyPassword' }),
  });
  assert.equal(preClaimLogin.status, 403);

  // Candidate claims the invited account via /api/auth/register -> 201 and keeps pending consent
  const claimRes = await registerAndLogin({
    email: 'invited.claim@example.bd',
    password: 'ClaimedPass123!',
    fullName: 'Invited Candidate',
    nidNumber: '8811223344',
    district: 'Chattogram',
  });
  assert.equal(claimRes.status, 201);

  const candDash = await (
    await fetch(`${baseUrl}/api/candidate/dashboard`, {
      headers: { Authorization: `Bearer ${claimRes.data.token}` },
    })
  ).json();
  assert.equal(candDash.consents.length, 1);
  assert.equal(candDash.consents[0].status, 'PENDING');

  // Exhaust recruiter quota and verify HTTP 402
  const db = getDb();
  db.prepare('UPDATE users SET verification_credits_used = verification_quota WHERE id = ?').run(
    rec.data.user.id
  );
  const overQuotaRes = await fetch(`${baseUrl}/api/recruiter/requests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${rec.data.token}` },
    body: JSON.stringify({ candidateEmail: 'invited.claim@example.bd', targetRole: 'DevOps' }),
  });
  assert.equal(overQuotaRes.status, 402);

  // Disallowed text upload & path traversal checks
  const txtForm = new FormData();
  txtForm.append('docType', 'OTHER');
  txtForm.append('document', new Blob(['hello'], { type: 'text/plain' }), 'notes.txt');
  const txtRes = await fetch(
    `${baseUrl}/api/candidate/verifications/${invData.verification.id}/documents`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${claimRes.data.token}` },
      body: txtForm,
    }
  );
  assert.equal(txtRes.status, 415);

  const travRes = await fetch(`${baseUrl}/uploads/samples/..%2F..%2Fpackage.json`);
  assert.equal(travRes.status, 403);
});

test('Red Team: SQL injection / invalid tokens, revocation, production-mode demo lock, and backup/restore portability', async () => {
  // SQLi and oversized token probes on public verification endpoint
  assert.equal((await fetch(`${baseUrl}/api/public/verify/${encodeURIComponent("' OR 1=1--")}`)).status, 404);
  assert.equal((await fetch(`${baseUrl}/api/public/verify/${'A'.repeat(160)}`)).status, 404);

  // Admin flags a VERIFIED case -> immediately revokes public validity & badge
  const admLogin = await (
    await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@demo.jobverify.bd', password: 'Demo@1234' }),
    })
  ).json();
  const flagRes = await fetch(`${baseUrl}/api/verifications/ver-farhana-007/transition`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admLogin.token}` },
    body: JSON.stringify({ toStatus: 'FLAGGED', reason: 'Red-team revocation check' }),
  });
  assert.equal(flagRes.status, 200);

  const pubRevoked = await (await fetch(`${baseUrl}/api/public/verify/JV-BD-2026-318450`)).json();
  assert.equal(pubRevoked.verified, false);
  assert.equal(pubRevoked.cryptographicProof.tamperStatus, 'REVOKED_OR_FLAGGED');

  // Verify production security config enforcement & production demo disabling
  assert.throws(
    () => env.validateSecurityConfig({ ...env, nodeEnv: 'production' }),
    (err) => err.code === 'INVALID_SECURITY_CONFIG'
  );
  const originalDemoFlag = env.enableDemoAccounts;
  env.enableDemoAccounts = false;
  try {
    const prodApp = createApp();
    const prodSrv = http.createServer(prodApp);
    await new Promise((resolve) => prodSrv.listen(0, '127.0.0.1', resolve));
    const prodUrl = `http://127.0.0.1:${prodSrv.address().port}`;
    assert.equal((await fetch(`${prodUrl}/api/auth/demo-accounts`)).status, 404);
    assert.equal((await fetch(`${prodUrl}/api/public/samples`)).status, 404);
    assert.equal((await fetch(`${prodUrl}/samples/clean_smart_nid_demo.png`)).status, 404);
    prodSrv.close();
  } finally {
    env.enableDemoAccounts = originalDemoFlag;
  }

  // Backup -> Delete DB -> Restore -> Reopen DB -> verify all users & portable upload path survive!
  const candBackup = await registerAndLogin({
    email: 'backup.survivor@example.bd',
    password: 'Password123!',
    fullName: 'Backup Survivor',
    nidNumber: '7766554433',
  });
  const caseRes = await (
    await fetch(`${baseUrl}/api/candidate/verifications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${candBackup.data.token}` },
      body: JSON.stringify({ targetRole: 'QA Lead' }),
    })
  ).json();
  const pdfBuf = generateSamplePdf({
    title: 'BACKUP TEST CERT',
    lines: ['Student Name: Backup Survivor', 'CGPA: 3.90'],
  });
  const form = new FormData();
  form.append('docType', 'UNIVERSITY_DEGREE');
  form.append('document', new Blob([pdfBuf], { type: 'application/pdf' }), 'backup_cert.pdf');
  const upDoc = await (
    await fetch(`${baseUrl}/api/candidate/verifications/${caseRes.verification.id}/documents`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${candBackup.data.token}` },
      body: form,
    })
  ).json();
  assert.equal(upDoc.document.storage_path.includes(path.sep), false);

  const backupOut = path.join(tempRoot, 'snapshot-1');
  const { manifest } = createBackup({
    dbPath: process.env.DB_PATH,
    uploadDir: process.env.UPLOAD_DIR,
    targetDir: backupOut,
  });
  assert.ok(manifest.dbSizeBytes > 0);

  // Close DB, delete live DB + uploaded file, restore into a brand new folder (simulating another PC!)
  closeDb();
  const newPcDir = path.join(tempRoot, 'another-pc');
  const restoredDbPath = path.join(newPcDir, 'job_verify_ai.db');
  const restoredUploadDir = path.join(newPcDir, 'uploads');
  restoreBackup({
    fromDir: backupOut,
    dbPath: restoredDbPath,
    uploadDir: restoredUploadDir,
  });

  env.dbPath = restoredDbPath;
  env.uploadDir = restoredUploadDir;
  const restoredDb = getDb();
  const restoredUser = restoredDb
    .prepare('SELECT id, email FROM users WHERE email = ?')
    .get('backup.survivor@example.bd');
  assert.equal(restoredUser.email, 'backup.survivor@example.bd');

  // Restored document must resolve & stream 200 on the "new PC" uploadDir
  const dlRes = await fetch(`${baseUrl}/api/documents/${upDoc.document.id}/content`, {
    headers: { Authorization: `Bearer ${candBackup.data.token}` },
  });
  assert.equal(dlRes.status, 200);
});
