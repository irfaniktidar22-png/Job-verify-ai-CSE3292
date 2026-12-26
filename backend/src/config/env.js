const path = require('node:path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const backendRoot = path.resolve(__dirname, '../..');

function resolvePath(targetPath, fallbackRelative) {
  const val = targetPath || fallbackRelative;
  return path.isAbsolute(val) ? val : path.resolve(backendRoot, val);
}

const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || 'http://localhost:5173').replace(/\/$/, ''),
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:5173,http://localhost:4173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  jwtSecret: process.env.JWT_SECRET || 'job-verify-ai-cse3292-dev-secret-key',
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET || 'job-verify-ai-cse3292-dev-refresh-secret-key',
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  jwtRefreshExpiresDays: Number(process.env.JWT_REFRESH_EXPIRES_DAYS || 7),
  piiEncryptionKey:
    process.env.PII_ENCRYPTION_KEY || 'job-verify-ai-cse3292-dev-pii-aes-key-32bytes',
  piiHmacKey: process.env.PII_HMAC_KEY || 'job-verify-ai-cse3292-dev-pii-hmac-key',
  dbDriver: (process.env.DB_DRIVER || 'sqlite').toLowerCase(),
  databaseUrl: process.env.DATABASE_URL || '',
  pgPoolMax: Number(process.env.PG_POOL_MAX || 15),
  dbPath: resolvePath(process.env.DB_PATH, './data/job_verify_ai.db'),
  storageDriver: process.env.STORAGE_DRIVER || 'local',
  uploadDir: resolvePath(process.env.UPLOAD_DIR, './uploads'),
  vaultDir: resolvePath(process.env.VAULT_DIR, './storage/uploads'),
  ocrProvider: (process.env.OCR_PROVIDER || 'auto').toLowerCase(),
  ocrServiceUrl: (process.env.OCR_SERVICE_URL || 'http://127.0.0.1:8001').replace(/\/$/, ''),
  ocrServiceSecret: process.env.OCR_SERVICE_SECRET || 'dev-ocr-bridge-secret',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  tesseractCmd: process.env.TESSERACT_CMD || 'tesseract',
  enableDemoAccounts:
    process.env.ENABLE_DEMO_ACCOUNTS !== undefined
      ? process.env.ENABLE_DEMO_ACCOUNTS === 'true'
      : (process.env.NODE_ENV || 'development') !== 'production',
};

/**
 * Validate mandatory security secrets when running in production mode.
 */
function validateSecurityConfig(targetEnv = env) {
  if (targetEnv.nodeEnv !== 'production') {
    return { valid: true, warnings: [] };
  }

  const weakDefaults = [
    ['JWT_SECRET', targetEnv.jwtSecret, 'job-verify-ai-cse3292-dev-secret-key'],
    ['JWT_REFRESH_SECRET', targetEnv.jwtRefreshSecret, 'job-verify-ai-cse3292-dev-refresh-secret-key'],
    ['PII_ENCRYPTION_KEY', targetEnv.piiEncryptionKey, 'job-verify-ai-cse3292-dev-pii-aes-key-32bytes'],
    ['PII_HMAC_KEY', targetEnv.piiHmacKey, 'job-verify-ai-cse3292-dev-pii-hmac-key'],
    ['OCR_SERVICE_SECRET', targetEnv.ocrServiceSecret, 'dev-ocr-bridge-secret'],
  ];

  const errors = [];
  for (const [name, value, devDefault] of weakDefaults) {
    if (!value || value === devDefault || String(value).length < 24) {
      errors.push(`${name} must be set to a strong non-default secret (>=24 chars) in production.`);
    }
  }
  if (targetEnv.dbDriver === 'postgres' && !targetEnv.databaseUrl) {
    errors.push('DATABASE_URL is required when DB_DRIVER=postgres in production.');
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
