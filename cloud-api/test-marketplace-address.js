'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { encryptAddress, decryptAddress } = require('./marketplace-address');

const key = Buffer.alloc(32, 19).toString('base64');

test('shipping address is authenticated-encrypted and round-trips with the configured key', () => {
  const address = { name: 'Test Buyer', street: 'Example 12', postalCode: '000000', country: 'RO' };
  const ciphertext = encryptAddress(address, key);
  assert.match(ciphertext, /^v1\./);
  assert.deepEqual(decryptAddress(ciphertext, key), address);
  assert.throws(() => decryptAddress(ciphertext, Buffer.alloc(32, 20).toString('base64')));
});

test('shipping address encryption rejects invalid keys, non-objects and oversized payloads', () => {
  assert.throws(() => encryptAddress({ street: 'X' }, 'bad-key'), /32-byte key/);
  assert.throws(() => encryptAddress('not-an-object', key), /must be an object/);
  assert.throws(() => encryptAddress({ line: 'x'.repeat(17 * 1024) }, key), /too large/);
});
