const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const env = require('../backend/src/config/env');

function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function copyDirRecursive(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) return 0;
  fs.mkdirSync(destDir, { recursive: true });
  let count = 0;
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      count += copyDirRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
      count += 1;
    }
  }
  return count;
}

/**
 * Create a consistent snapshot backup of SQLite DB (WAL-checkpointed) and uploaded documents.
 */
function createBackup({
  dbPath = env.dbPath,
  uploadDir = env.uploadDir,
  backupDir = env.backupDir,
  targetDir = null,
} = {}) {
  if (!fs.existsSync(dbPath)) {
    throw new Error(`Database file not found at ${dbPath}`);
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outDir = targetDir ? path.resolve(targetDir) : path.join(backupDir, `backup-${stamp}`);
  fs.mkdirSync(outDir, { recursive: true });

  const destDbPath = path.join(outDir, 'job_verify_ai.db');
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    const escapedPath = destDbPath.replace(/'/g, "''");
    db.exec(`VACUUM INTO '${escapedPath}';`);
  } finally {
    db.close();
  }

  const uploadsBackupDir = path.join(outDir, 'uploads');
  const filesCopied = copyDirRecursive(uploadDir, uploadsBackupDir);

  const manifest = {
    createdAt: new Date().toISOString(),
    dbFilename: 'job_verify_ai.db',
    dbSha256: sha256File(destDbPath),
    dbSizeBytes: fs.statSync(destDbPath).size,
    uploadedFilesCount: filesCopied,
  };

  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return { backupPath: outDir, manifest };
}

if (require.main === module) {
  const outIdx = process.argv.indexOf('--out');
  const customOut = outIdx >= 0 ? process.argv[outIdx + 1] : null;
  try {
    const result = createBackup({ targetDir: customOut });
    console.log('Backup created successfully:', result);
    process.exit(0);
  } catch (err) {
    console.error('Backup failed:', err.message);
    process.exit(1);
  }
}

module.exports = { createBackup, sha256File, copyDirRecursive };
