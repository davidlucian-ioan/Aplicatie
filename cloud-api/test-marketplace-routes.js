'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { marketplaceListingAction } = require('./server');

test('listing action route recognizes local reservation, publish and unpublish operations', () => {
  const listingId = '22222222-2222-4222-8222-222222222222';
  for (const action of ['reserve', 'publish', 'unpublish']) {
    const match = marketplaceListingAction(`/api/marketplace/listings/${listingId}/${action}`);
    assert.ok(match, `${action} must be routed`);
    assert.equal(match[1], listingId);
    assert.equal(match[2], action);
  }
  assert.equal(marketplaceListingAction(`/api/marketplace/listings/${listingId}/delete`), null);
});
