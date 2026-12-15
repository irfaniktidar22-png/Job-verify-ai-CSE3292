const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const env = require('../config/env');

let dbInstance = null;

function initSchema(db) {
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('candidate', 'recruiter')),
      phone TEXT,
      organization_name TEXT,
      organization_type TEXT,
      plan_tier TEXT NOT NULL DEFAULT 'FREE_CANDIDATE',
      verification_credits_used INTEGER NOT NULL DEFAULT 0,
      verification_quota INTEGER NOT NULL DEFAULT 0,
      api_key_preview TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS candidate_profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      nid_number TEXT NOT NULL,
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
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS verifications (
      id TEXT PRIMARY KEY,
      candidate_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      candidate_profile_id TEXT NOT NULL REFERENCES candidate_profiles(id) ON DELETE CASCADE,
      requested_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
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
      ocr_provider TEXT,
      ocr_confidence REAL,
      extracted_text TEXT,
      extracted_fields_json TEXT NOT NULL DEFAULT '{}',
      metadata_flags_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      verification_id TEXT NOT NULL REFERENCES verifications(id) ON DELETE CASCADE,
      from_status TEXT,
      to_status TEXT NOT NULL,
      actor_id TEXT,
      actor_role TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      action_type TEXT NOT NULL,
      reason TEXT,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_verifications_status ON verifications(status);
    CREATE INDEX IF NOT EXISTS idx_verifications_district ON verifications(district);
    CREATE INDEX IF NOT EXISTS idx_verifications_candidate ON verifications(candidate_user_id);
    CREATE INDEX IF NOT EXISTS idx_verifications_token ON verifications(verification_token);
    CREATE INDEX IF NOT EXISTS idx_documents_sha256 ON documents(file_sha256);
    CREATE INDEX IF NOT EXISTS idx_audit_verification ON audit_logs(verification_id);
  `);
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
