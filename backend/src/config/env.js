const path = require('node:path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const backendRoot = path.resolve(__dirname, '../..');

function resolvePath(targetPath, fallbackRelative) {
  const val = targetPath || fallbackRelative;
  return path.isAbsolute(val) ? val : path.resolve(backendRoot, val);
}

const port = Number(process.env.PORT || 5000);
const nodeEnv = process.env.NODE_ENV || 'development';
const rawBaseUrl =
  process.env.APP_BASE_URL ||
  process.env.PUBLIC_BASE_URL ||
  process.env.RENDER_EXTERNAL_URL ||
  '';
const appBaseUrl = (
  rawBaseUrl || (nodeEnv === 'production' ? `http://localhost:${port}` : 'http://localhost:5173')
).replace(/\/$/, '');

const parsedCorsOrigins = (
  process.env.CORS_ORIGINS ||
  (rawBaseUrl ? appBaseUrl : 'http://localhost:5173,http://localhost:4173')
)
  .split(',')
  .map((s) => s.trim().replace(/\/$/, ''))
  .filter(Boolean);

if (rawBaseUrl && !parsedCorsOrigins.includes(appBaseUrl)) {
  parsedCorsOrigins.push(appBaseUrl);
}

const env = {
  port,
  nodeEnv,
  hasExplicitBaseUrl: Boolean(rawBaseUrl),
  appBaseUrl,
  publicBaseUrl: appBaseUrl,
  corsOrigins: parsedCorsOrigins,
  jwtSecret: process.env.JWT_SECRET || 'job-verify-ai-cse3292-dev-secret-key',
  piiEncryptionKey:
    process.env.PII_ENCRYPTION_KEY || 'job-verify-ai-cse3292-dev-pii-aes-key-32bytes',
  piiHmacKey: process.env.PII_HMAC_KEY || 'job-verify-ai-cse3292-dev-pii-hmac-key',
  dbPath: resolvePath(process.env.DB_PATH, './data/job_verify_ai.db'),
  storageDriver: process.env.STORAGE_DRIVER || 'local',
  uploadDir: resolvePath(process.env.UPLOAD_DIR, './uploads'),
  backupDir: resolvePath(process.env.BACKUP_DIR, './backups'),
  ocrProvider: (process.env.OCR_PROVIDER || 'auto').toLowerCase(),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  tesseractCmd: process.env.TESSERACT_CMD || 'tesseract',
  enableDemoAccounts:
    process.env.ENABLE_DEMO_ACCOUNTS !== undefined
      ? process.env.ENABLE_DEMO_ACCOUNTS === 'true'
      : nodeEnv !== 'production',
  adminBootstrapEmail: (process.env.ADMIN_BOOTSTRAP_EMAIL || '').trim().toLowerCase(),
  adminBootstrapPassword: process.env.ADMIN_BOOTSTRAP_PASSWORD || '',
  adminBootstrapName: (process.env.ADMIN_BOOTSTRAP_NAME || 'Platform Administrator').trim(),
};

/**
 * Validate mandatory security secrets and base URL when running in production mode.
 */
function validateSecurityConfig(targetEnv = env) {
  if (targetEnv.nodeEnv !== 'production') {
    return { valid: true, warnings: [] };
  }

  const weakDefaults = [
    ['JWT_SECRET', targetEnv.jwtSecret, 'job-verify-ai-cse3292-dev-secret-key'],
    ['PII_ENCRYPTION_KEY', targetEnv.piiEncryptionKey, 'job-verify-ai-cse3292-dev-pii-aes-key-32bytes'],
    ['PII_HMAC_KEY', targetEnv.piiHmacKey, 'job-verify-ai-cse3292-dev-pii-hmac-key'],
  ];

  const errors = [];
  for (const [name, value, devDefault] of weakDefaults) {
    if (!value || value === devDefault || String(value).length < 24) {
      errors.push(`${name} must be set to a strong non-default secret (>=24 chars) in production.`);
    }
  }
  if (!targetEnv.hasExplicitBaseUrl) {
    errors.push('APP_BASE_URL (or PUBLIC_BASE_URL) must be set in production.');
  }

  if (errors.length > 0) {
    const err = new Error(`Security configuration invalid: ${errors.join(' ')}`);
    err.code = 'INVALID_SECURITY_CONFIG';
    throw err;
  }

  return { valid: true, warnings: [] };
}

env.validateSecurityConfig = validateSecurityConfig;

module.exports = env;
