const crypto = require('crypto');
const { query } = require('../config/db');

function key() {
  const value = process.env.IDENTITY_DOCUMENT_KEY || '';
  if (!/^[a-f0-9]{64}$/i.test(value)) {
    const error = new Error('Identity document encryption is not configured.');
    error.status = 503;
    throw error;
  }
  return Buffer.from(value, 'hex');
}

function encrypt(data, enrollmentId, documentId) {
  const nonce = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), nonce);
  cipher.setAAD(Buffer.from(`${enrollmentId}:${documentId}`));
  const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
  return { encrypted, nonce, tag: cipher.getAuthTag() };
}

function decrypt(document, enrollmentId) {
  const decipher = crypto.createDecipheriv('aes-256-gcm', key(), document.nonce);
  decipher.setAAD(Buffer.from(`${enrollmentId}:${document.id}`));
  decipher.setAuthTag(document.auth_tag);
  return Buffer.concat([decipher.update(document.encrypted_data), decipher.final()]);
}

async function cleanupExpired() {
  await query("DELETE FROM identity_documents WHERE processed_at IS NOT NULL AND processed_at <= NOW() - INTERVAL '14 days'");
}

module.exports = { encrypt, decrypt, cleanupExpired };
