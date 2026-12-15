const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const env = require('../config/env');

// Simple local disk storage helper for uploaded documents
fs.mkdirSync(env.uploadDir, { recursive: true });
fs.mkdirSync(path.join(env.uploadDir, 'samples'), { recursive: true });

module.exports = {
  driver: env.storageDriver === 's3' ? 'local-fallback' : 'local',

  getPublicUrl(storedFilename) {
    return `/uploads/${storedFilename.replace(/\\/g, '/')}`;
  },

  computeSha256(filePath) {
    const buffer = fs.readFileSync(filePath);
    return crypto.createHash('sha256').update(buffer).digest('hex');
  },

  readBuffer(filePath) {
    return fs.readFileSync(filePath);
  },

  saveBuffer(relativeName, buffer) {
    const fullPath = path.join(env.uploadDir, relativeName);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, buffer);
    return {
      storedFilename: relativeName.replace(/\\/g, '/'),
      storagePath: fullPath,
      storageDriver: 'local',
      fileSize: buffer.length,
      fileSha256: crypto.createHash('sha256').update(buffer).digest('hex'),
    };
  },

  remove(filePath) {
    if (filePath && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  },
};
