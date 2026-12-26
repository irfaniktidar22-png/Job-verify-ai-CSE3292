const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const env = require('../config/env');

let dbInstance = null;

function tableHasColumn(db, tableName, colName) {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all();
  return cols.some((c) => c.name === colName);
}

function getTableSql(db, tableName) {
  const row = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(tableName);
  return row?.sql || '';
}

function safeAddColumn(db, tableName, colName, colDef) {
  if (!tableHasColumn(db, tableName, colName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${colName} ${colDef};`);
  }
}

function initSchema(db) {
  db.exec(`
    PRAGMA foreign_keys = OFF;
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA busy_timeout = 5000;
  `);

  // Non-destructive migration for existing v1/v2 users table to include 'admin' and 'PENDING_CLAIM'
  const existingUsersSql = getTableSql(db, 'users');
  if (existingUsersSql && (!existingUsersSql.includes("'admin'") || !existingUsersSql.includes("'PENDING_CLAIM'"))) {
    const hasAccountStatus = tableHasColumn(db, 'users', 'account_status');
    const hasIsTestData = tableHasColumn(db, 'users', 'is_test_data');
    const statusExpr = hasAccountStatus ? 'account_status' : "'ACTIVE'";
    const testDataExpr = hasIsTestData
      ? 'is_test_data'
      : "CASE WHEN LOWER(email) LIKE '%@%demo.jobverify.bd' THEN 1 ELSE 0 END";
    db.exec(`
      BEGIN;
      CREATE TABLE users_v2 (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        full_name TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('candidate', 'recruiter', 'admin')),
        account_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(account_status IN ('ACTIVE', 'SUSPENDED', 'PENDING_CLAIM')),
        phone TEXT,
        organization_name TEXT,
        organization_type TEXT,
        plan_tier TEXT NOT NULL DEFAULT 'FREE_CANDIDATE',
        verification_credits_used INTEGER NOT NULL DEFAULT 0,
        verification_quota INTEGER NOT NULL DEFAULT 0,
        api_key_preview TEXT,
        is_test_data INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO users_v2 (
        id, email, password_hash, full_name, role, account_status, phone,
        organization_name, organization_type, plan_tier,
        verification_credits_used, verification_quota, api_key_preview,
        is_test_data, created_at, updated_at
      )
      SELECT
        id, email, password_hash, full_name, role, ${statusExpr}, phone,
        organization_name, organization_type, plan_tier,
        verification_credits_used, verification_quota, api_key_preview,
        ${testDataExpr},
        created_at, updated_at
      FROM users;
      DROP TABLE users;
      ALTER TABLE users_v2 RENAME TO users;
      COMMIT;
    `);
  }

  // Non-destructive migration for existing v1 audit_logs table lacking hash-chain columns
  const existingAuditSql = getTableSql(db, 'audit_logs');
  if (existingAuditSql && !tableHasColumn(db, 'audit_logs', 'entry_hash')) {
    db.exec(`
      BEGIN;
      CREATE TABLE audit_logs_v2 (
        seq_no INTEGER PRIMARY KEY AUTOINCREMENT,
        id TEXT UNIQUE NOT NULL,
        verification_id TEXT REFERENCES verifications(id) ON DELETE SET NULL,
        from_status TEXT,
        to_status TEXT,
        actor_id TEXT,
        actor_role TEXT NOT NULL,
        actor_name TEXT NOT NULL,
        action_type TEXT NOT NULL,
        target_type TEXT NOT NULL DEFAULT 'verification',
        target_id TEXT,
        reason TEXT,
        metadata_json TEXT NOT NULL DEFAULT '{}',
        prev_entry_hash TEXT NOT NULL DEFAULT '',
        entry_hash TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
      INSERT INTO audit_logs_v2 (
        id, verification_id, from_status, to_status,
        actor_id, actor_role, actor_name, action_type,
        target_type, target_id, reason, metadata_json,
        prev_entry_hash, entry_hash, created_at
      )
      SELECT
        id, verification_id, from_status, to_status,
        actor_id, actor_role, actor_name, action_type,
        'verification', verification_id, reason, metadata_json,
        '', id, created_at
      FROM audit_logs
      ORDER BY created_at ASC;
      DROP TABLE audit_logs;
      ALTER TABLE audit_logs_v2 RENAME TO audit_logs;
      COMMIT;
    `);
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('candidate', 'recruiter', 'admin')),
      account_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(account_status IN ('ACTIVE', 'SUSPENDED', 'PENDING_CLAIM')),
      phone TEXT,
      organization_name TEXT,
      organization_type TEXT,
      plan_tier TEXT NOT NULL DEFAULT 'FREE_CANDIDATE',
      verification_credits_used INTEGER NOT NULL DEFAULT 0,
      verification_quota INTEGER NOT NULL DEFAULT 0,
      api_key_preview TEXT,
      is_test_data INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS candidate_profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      nid_number TEXT NOT NULL,
      nid_encrypted TEXT,
      nid_hmac TEXT,
      nid_masked TEXT,
      date_of_birth TEXT NOT NULL,
      phone TEXT NOT NULL,
      division TEXT NOT NULL,
      district TEXT NOT NULL,
      address TEXT,
      headline TEXT,
      target_sector TEXT,
      highest_education TEXT,
      institution_name TEXT,
      graduation_year INTEGER,
      gpa_or_cgpa TEXT,
      current_employer TEXT,
      years_experience REAL NOT NULL DEFAULT 0,
      reusable_badge_active INTEGER NOT NULL DEFAULT 0,
      latest_verification_id TEXT,
      is_test_data INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS verifications (
      id TEXT PRIMARY KEY,
      candidate_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      candidate_profile_id TEXT NOT NULL REFERENCES candidate_profiles(id) ON DELETE CASCADE,
      requested_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      assigned_admin_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      request_source TEXT NOT NULL DEFAULT 'CANDIDATE_SELF',
      organization_name TEXT,
      target_role TEXT,
      district TEXT NOT NULL,
      division TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING', 'UNDER_REVIEW', 'VERIFIED', 'FLAGGED', 'REJECTED')),
      risk_score INTEGER NOT NULL DEFAULT 0,
      risk_level TEXT NOT NULL DEFAULT 'LOW' CHECK(risk_level IN ('LOW', 'MEDIUM', 'HIGH')),
      fraud_findings_json TEXT NOT NULL DEFAULT '[]',
      ocr_summary_json TEXT NOT NULL DEFAULT '{}',
      verification_token TEXT UNIQUE,
      payload_sha256 TEXT,
      canonical_payload_json TEXT,
      qr_data_url TEXT,
      reviewer_notes TEXT,
      is_test_data INTEGER NOT NULL DEFAULT 0,
      submitted_at TEXT NOT NULL,
      reviewed_at TEXT,
      verified_at TEXT,
      flagged_at TEXT,
      rejected_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      verification_id TEXT NOT NULL REFERENCES verifications(id) ON DELETE CASCADE,
      candidate_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      doc_type TEXT NOT NULL CHECK(doc_type IN ('NID_FRONT', 'NID_BACK', 'SSC_HSC_CERTIFICATE', 'UNIVERSITY_DEGREE', 'EXPERIENCE_LETTER', 'OTHER')),
      original_filename TEXT NOT NULL,
      stored_filename TEXT NOT NULL,
      storage_path TEXT NOT NULL,
      storage_driver TEXT NOT NULL DEFAULT 'local',
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      file_sha256 TEXT NOT NULL,
      ocr_status TEXT NOT NULL DEFAULT 'COMPLETED',
      ocr_provider TEXT,
      ocr_confidence REAL,
      extracted_text TEXT,
      extracted_fields_json TEXT NOT NULL DEFAULT '{}',
      metadata_flags_json TEXT NOT NULL DEFAULT '[]',
      is_test_data INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS consents (
      id TEXT PRIMARY KEY,
      candidate_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recruiter_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      verification_id TEXT NOT NULL REFERENCES verifications(id) ON DELETE CASCADE,
      scope TEXT NOT NULL DEFAULT 'PROFILE_AND_DOCS' CHECK(scope IN ('PROFILE_AND_DOCS', 'REPORT_ONLY')),
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING', 'GRANTED', 'REVOKED', 'EXPIRED')),
      purpose TEXT NOT NULL,
      granted_at TEXT,
      expires_at TEXT,
      revoked_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(recruiter_user_id, verification_id)
    );

    CREATE TABLE IF NOT EXISTS evidence_sources (
      code TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      source_category TEXT NOT NULL CHECK(source_category IN ('INSTITUTIONAL', 'EMPLOYER', 'NOTARY', 'SANDBOX')),
      is_authoritative INTEGER NOT NULL DEFAULT 1,
      is_simulated INTEGER NOT NULL DEFAULT 0,
      enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS verification_evidence (
      id TEXT PRIMARY KEY,
      verification_id TEXT NOT NULL REFERENCES verifications(id) ON DELETE CASCADE,
      document_id TEXT REFERENCES documents(id) ON DELETE SET NULL,
      source_code TEXT NOT NULL REFERENCES evidence_sources(code) ON DELETE RESTRICT,
      submitted_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      verified_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      reference_number TEXT NOT NULL,
      verifier_contact_masked TEXT,
      evidence_status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK(evidence_status IN ('SUBMITTED', 'VERIFIED_BY_SOURCE', 'REJECTED')),
      notes TEXT,
      is_test_data INTEGER NOT NULL DEFAULT 0,
      verified_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS manual_reviews (
      id TEXT PRIMARY KEY,
      verification_id TEXT NOT NULL REFERENCES verifications(id) ON DELETE CASCADE,
      reviewer_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reviewer_role TEXT NOT NULL CHECK(reviewer_role IN ('recruiter', 'admin')),
      reviewer_name TEXT NOT NULL,
      checklist_json TEXT NOT NULL DEFAULT '{}',
      decision TEXT NOT NULL CHECK(decision IN ('RECOMMEND_VERIFY', 'FLAG', 'REJECT', 'ESCALATE')),
      notes TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      seq_no INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT UNIQUE NOT NULL,
      verification_id TEXT REFERENCES verifications(id) ON DELETE SET NULL,
      from_status TEXT,
      to_status TEXT,
      actor_id TEXT,
      actor_role TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      action_type TEXT NOT NULL,
      target_type TEXT NOT NULL DEFAULT 'verification',
      target_id TEXT,
      reason TEXT,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      prev_entry_hash TEXT NOT NULL DEFAULT '',
      entry_hash TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS integration_providers (
      provider_key TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      environment_mode TEXT NOT NULL CHECK(environment_mode IN ('DISABLED', 'SANDBOX_ONLY', 'LIVE')),
      is_real_government_api INTEGER NOT NULL DEFAULT 0,
      description TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  safeAddColumn(db, 'users', 'account_status', "TEXT NOT NULL DEFAULT 'ACTIVE'");
  safeAddColumn(db, 'users', 'is_test_data', 'INTEGER NOT NULL DEFAULT 0');
  safeAddColumn(db, 'candidate_profiles', 'nid_encrypted', 'TEXT');
  safeAddColumn(db, 'candidate_profiles', 'nid_hmac', 'TEXT');
  safeAddColumn(db, 'candidate_profiles', 'nid_masked', 'TEXT');
  safeAddColumn(db, 'candidate_profiles', 'is_test_data', 'INTEGER NOT NULL DEFAULT 0');
  safeAddColumn(db, 'verifications', 'assigned_admin_id', 'TEXT');
  safeAddColumn(db, 'verifications', 'is_test_data', 'INTEGER NOT NULL DEFAULT 0');
  safeAddColumn(db, 'documents', 'ocr_status', "TEXT NOT NULL DEFAULT 'COMPLETED'");
  safeAddColumn(db, 'documents', 'is_test_data', 'INTEGER NOT NULL DEFAULT 0');

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_verifications_status ON verifications(status);
    CREATE INDEX IF NOT EXISTS idx_verifications_district ON verifications(district);
    CREATE INDEX IF NOT EXISTS idx_verifications_candidate ON verifications(candidate_user_id);
    CREATE INDEX IF NOT EXISTS idx_verifications_token ON verifications(verification_token);
    CREATE INDEX IF NOT EXISTS idx_documents_sha256 ON documents(file_sha256);
    CREATE INDEX IF NOT EXISTS idx_candidate_profiles_nid_hmac ON candidate_profiles(nid_hmac);
    CREATE INDEX IF NOT EXISTS idx_consents_candidate ON consents(candidate_user_id, status);
    CREATE INDEX IF NOT EXISTS idx_consents_recruiter ON consents(recruiter_user_id, verification_id);
    CREATE INDEX IF NOT EXISTS idx_evidence_verification ON verification_evidence(verification_id, evidence_status);
    CREATE INDEX IF NOT EXISTS idx_audit_verification ON audit_logs(verification_id);
    CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_logs(action_type, created_at);
  `);

  const now = new Date().toISOString();
  db.exec(`
    INSERT OR IGNORE INTO evidence_sources (code, display_name, source_category, is_authoritative, is_simulated, enabled) VALUES
      ('REGISTRAR_ATTESTATION', 'University Registrar / Education Board Verification Record', 'INSTITUTIONAL', 1, 0, 1),
      ('EMPLOYER_HR_CONFIRMATION', 'Employer HR Written / Reference Verification', 'EMPLOYER', 1, 0, 1),
      ('NOTARIZED_PHYSICAL_CHECK', 'Attested Physical Document Inspection', 'NOTARY', 1, 0, 1),
      ('SANDBOX_TEST_EVIDENCE', 'Synthetic Demo Source Fixture (Test Data Only)', 'SANDBOX', 1, 1, 1);
  `);

  const upsertIntegration = db.prepare(`
    INSERT OR IGNORE INTO integration_providers (
      provider_key, display_name, environment_mode, is_real_government_api, description, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?)
  `);
  upsertIntegration.run(
    'BD_NID_EC_GATEWAY',
    'Bangladesh Election Commission NID API',
    'DISABLED',
    0,
    'Not integrated. No fabricated government NID lookups exist; NID consistency relies on OCR/metadata screening plus manual inspection.',
    now
  );
  upsertIntegration.run(
    'BD_EDU_BOARD_GATEWAY',
    'Bangladesh Education Board / UGC Registry API',
    'DISABLED',
    0,
    'Not integrated. Academic claims require manual registrar attestation or HR confirmation evidence before approval.',
    now
  );
  upsertIntegration.run(
    'TESSERACT_JS_OCR',
    'Tesseract.js + Binary Metadata Inspection (Advisory)',
    'LIVE',
    0,
    'Extracts text and detects editing metadata as advisory screening signals only; never classifies documents as authentic alone.',
    now
  );
  upsertIntegration.run(
    'MANUAL_SOURCE_EVIDENCE',
    'Admin / Institutional Evidence Verification Workflow',
    'LIVE',
    0,
    'Human-verified source evidence records required before any case can transition to VERIFIED.',
    now
  );
  upsertIntegration.run(
    'SYNTHETIC_DEMO_HARNESS',
    'Synthetic Demonstration Data & Sample Fixtures',
    'SANDBOX_ONLY',
    0,
    'Clearly tagged synthetic demo profiles and sample PDFs/PNGs separated via is_test_data=1.',
    now
  );

  db.exec('PRAGMA foreign_keys = ON;');
}

function getDb(customPath) {
  if (dbInstance && !customPath) {
    return dbInstance;
  }

  const targetPath = customPath || env.dbPath;
  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const db = new DatabaseSync(targetPath);
  initSchema(db);

  if (!customPath) {
    dbInstance = db;
  }
  return db;
}

function closeDb() {
  if (dbInstance) {
    try {
      dbInstance.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch {
      // Ignore checkpoint errors if DB is read-only or already closing
    }
    dbInstance.close();
    dbInstance = null;
  }
}

module.exports = {
  getDb,
  closeDb,
  initSchema,
};
