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
  jwtSecret: process.env.JWT_SECRET || 'job-verify-ai-cse3292-dev-secret-key',
  dbPath: resolvePath(process.env.DB_PATH, './data/job_verify_ai.db'),
  storageDriver: process.env.STORAGE_DRIVER || 'local',
  uploadDir: resolvePath(process.env.UPLOAD_DIR, './uploads'),
  ocrProvider: (process.env.OCR_PROVIDER || 'auto').toLowerCase(),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  tesseractCmd: process.env.TESSERACT_CMD || 'tesseract',
};

module.exports = env;
