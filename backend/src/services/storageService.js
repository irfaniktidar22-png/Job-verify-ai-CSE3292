const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const env = require('../config/env');

class LocalStorageProvider {
  constructor(baseDir) {
    this.driver = 'local';
    this.baseDir = baseDir;
    fs.mkdirSync(this.baseDir, { recursive: true });
    fs.mkdirSync(path.join(this.baseDir, 'samples'), { recursive: true });
  }

  getPublicUrl(storedFilename) {
    return `/uploads/${storedFilename.replace(/\\/g, '/')}`;
  }

  computeSha256(filePath) {
    const buffer = fs.readFileSync(filePath);
    return crypto.createHash('sha256').update(buffer).digest('hex');
  }

  readBuffer(filePath) {
    return fs.readFileSync(filePath);
  }

  saveBuffer(relativeName, buffer) {
    const fullPath = path.join(this.baseDir, relativeName);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, buffer);
    return {
      storedFilename: relativeName.replace(/\\/g, '/'),
      storagePath: fullPath,
      storageDriver: this.driver,
      fileSize: buffer.length,
      fileSha256: crypto.createHash('sha256').update(buffer).digest('hex'),
    };
  }

  remove(filePath) {
    if (filePath && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  }
}

/**
 * Pluggable cloud storage interface (S3 / Cloudflare R2 / GCS).
 * Swap STORAGE_DRIVER=s3 and wire AWS SDK PutObject/GetObject here for production cloud deployments.
 */
class CloudStorageStubProvider extends LocalStorageProvider {
  constructor(baseDir) {
    super(baseDir);
    this.driver = 's3-compatible-local-fallback';
  }
}

function createStorageProvider() {
  if (env.storageDriver === 's3') {
    return new CloudStorageStubProvider(env.uploadDir);
  }
  return new LocalStorageProvider(env.uploadDir);
}

module.exports = createStorageProvider();
