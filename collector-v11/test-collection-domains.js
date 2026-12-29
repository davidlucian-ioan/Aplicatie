'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const domains = require('./collection-domains');

test('default collection domains cover broad collector markets and aquatic hobby collections', () => {
  const rows = domains.list();
  const ids = rows.map(row => row.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ['coins_currency', 'stamps_postal', 'trading_cards', 'toys_figures', 'antiques_vintage', 'aquatic_life', 'plants_botanical', 'minerals_fossils', 'other']) {
    assert.ok(domains.isKnown(id), `${id} must be a supported domain`);
  }
  assert.equal(domains.get('aquatic_life').label, 'Acvaristică și viețuitoare acvatice');
  assert.equal(domains.isKnown('arbitrary-user-text'), false);
});
