const crypto = require('node:crypto');
const env = require('./env');

const CIPHER_ALGO = 'aes-256-gcm';
const CIPHER_VERSION = 'v1';
const IV_BYTES = 12;

function deriveAesKey(keyMaterial = env.piiEncryptionKey) {
  if (!keyMaterial || String(keyMaterial).length < 16) {
    throw new Error('PII encryption key material must be at least 16 characters');
  }
  return crypto.createHash('sha256').update(String(keyMaterial), 'utf8').digest();
}

/**
 * Encrypt sensitive PII (e.g., NID number) using AES-256-GCM authenticated encryption.
 */
function encryptPii(plaintext, keyMaterial = env.piiEncryptionKey) {
  if (plaintext === null || plaintext === undefined || String(plaintext) === '') {
    throw new Error('Cannot encrypt empty PII value');
  }
  const key = deriveAesKey(keyMaterial);
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(CIPHER_ALGO, key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(String(plaintext), 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return [
    CIPHER_VERSION,
    iv.toString('base64'),
    authTag.toString('base64'),
    ciphertext.toString('base64'),
  ].join(':');
}

/**
 * Decrypt AES-256-GCM PII ciphertext and reject any tampering via auth tag verification.
 */
function decryptPii(encodedPayload, keyMaterial = env.piiEncryptionKey) {
  const parts = String(encodedPayload || '').split(':');
  if (parts.length !== 4 || parts[0] !== CIPHER_VERSION) {
    throw new Error('Unsupported or malformed PII ciphertext envelope');
  }
  const [, ivB64, tagB64, dataB64] = parts;
  const key = deriveAesKey(keyMaterial);
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(tagB64, 'base64');
  const ciphertext = Buffer.from(dataB64, 'base64');

  if (iv.length !== IV_BYTES || authTag.length !== 16) {
    throw new Error('Invalid AES-GCM IV or authentication tag length');
  }

  const decipher = crypto.createDecipheriv(CIPHER_ALGO, key, iv);
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plaintext.toString('utf8');
}

/**
 * Compute deterministic HMAC-SHA256 blind index for exact NID lookups without plaintext indexing.
 */
function computeNidBlindIndex(nidNumber, hmacKey = env.piiHmacKey) {
  const digits = String(nidNumber || '').replace(/\D/g, '');
  if (!digits) {
    throw new Error('Valid numeric NID is required to compute blind index');
  }
  if (!hmacKey || String(hmacKey).length < 16) {
    throw new Error('PII HMAC key must be at least 16 characters');
  }
  return crypto.createHmac('sha256', String(hmacKey)).update(digits, 'utf8').digest('hex');
}

/**
 * Mask Bangladeshi NID digits for display across non-owner views.
 */
function maskNid(nid) {
  const clean = String(nid || '').replace(/\D/g, '');
  if (clean.length <= 6) return '****';
  return `${clean.slice(0, 4)}${'*'.repeat(clean.length - 7)}${clean.slice(-3)}`;
}

module.exports = {
  encryptPii,
  decryptPii,
  computeNidBlindIndex,
  maskNid,
};
