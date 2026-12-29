'use strict';

const { randomBytes, createCipheriv, createDecipheriv } = require('node:crypto');

function parseKey(value) {
  const key = Buffer.from(String(value || ''), 'base64');
  if (key.length !== 32) throw new Error('MARKETPLACE_ADDRESS_ENCRYPTION_KEY must be a base64-encoded 32-byte key.');
  return key;
}

function encryptAddress(address, keyValue) {
  const key = parseKey(keyValue);
  if (!address || typeof address !== 'object' || Array.isArray(address)) throw new TypeError('Shipping address must be an object.');
  const plain = Buffer.from(JSON.stringify(address), 'utf8');
  if (plain.length > 16 * 1024) throw new RangeError('Shipping address is too large.');
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join('.');
}

function decryptAddress(value, keyValue) {
  const key = parseKey(keyValue), parts = String(value || '').split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') throw new Error('Shipping address ciphertext is invalid.');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(parts[1], 'base64url'));
  decipher.setAuthTag(Buffer.from(parts[2], 'base64url'));
  const plain = Buffer.concat([decipher.update(Buffer.from(parts[3], 'base64url')), decipher.final()]).toString('utf8');
  return JSON.parse(plain);
}

module.exports = { parseKey, encryptAddress, decryptAddress };
