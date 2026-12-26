const fs = require('node:fs');
const path = require('node:path');
const env = require('../backend/src/config/env');
const { sha256File, copyDirRecursive } = require('./backup');

/**
 * Restore SQLite database and uploaded files from a verified backup snapshot.
 */
function restoreBackup({
  fromDir,
  dbPath = env.dbPath,
  uploadDir = env.uploadDir,
} = {}) {
  if (!fromDir) {
    throw new Error('Provide a backup folder path via --from <dir>');
  }
  const resolvedSource = path.resolve(fromDir);
  const manifestPath = path.join(resolvedSource, 'manifest.json');
  const backupDbPath = path.join(resolvedSource, 'job_verify_ai.db');
  const backupUploadsDir = path.join(resolvedSource, 'uploads');

  if (!fs.existsSync(manifestPath) || !fs.existsSync(backupDbPath)) {
    throw new Error(`Invalid backup directory (missing manifest.json or job_verify_ai.db): ${resolvedSource}`);
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const actualSha = sha256File(backupDbPath);
  if (manifest.dbSha256 && actualSha !== manifest.dbSha256) {
    throw new Error('Backup integrity check failed: database SHA-256 mismatch');
  }

  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  if (fs.existsSync(dbPath)) {
    const safetyCopy = `${dbPath}.pre-restore-${Date.now()}.bak`;
    fs.copyFileSync(dbPath, safetyCopy);
  }

  // Remove stale SQLite WAL/SHM files before restoring snapshot
  for (const suffix of ['-wal', '-shm']) {
    const walPath = `${dbPath}${suffix}`;
    if (fs.existsSync(walPath)) fs.unlinkSync(walPath);
  }

  fs.copyFileSync(backupDbPath, dbPath);

  let restoredFiles = 0;
  if (fs.existsSync(backupUploadsDir)) {
    restoredFiles = copyDirRecursive(backupUploadsDir, uploadDir);
  }

  return {
    restoredDbPath: dbPath,
    restoredUploadDir: uploadDir,
    restoredFiles,
    dbSha256: actualSha,
  };
}

if (require.main === module) {
  const fromIdx = process.argv.indexOf('--from');
  const argDir = fromIdx >= 0 ? process.argv[fromIdx + 1] : process.argv[2];
  try {
    const result = restoreBackup({ fromDir: argDir });
    console.log('Restore completed successfully:', result);
    process.exit(0);
  } catch (err) {
    console.error('Restore failed:', err.message);
    process.exit(1);
  }
}

module.exports = { restoreBackup };
