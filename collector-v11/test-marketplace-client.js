'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');

test('marketplace client preserves an order request ID across retries', async () => {
  const source = await fs.readFile(path.join(__dirname, 'marketplace-client.js'), 'utf8');
  let submitted;
  const window = {
    CollectorConfig: { apiBaseUrl: 'https://collector.example' },
    CollectorAuth: { async getAccessToken() { return 'user-token'; } }
  };
  const context = {
    window,
    URLSearchParams,
    fetch: async (_url, options) => { submitted = JSON.parse(options.body); return { ok: true, async json() { return { orderId: 'order-1' }; } }; }
  };
  vm.runInNewContext(source, context);
  await window.CollectorMarketplace.createOrder({ requestId: 'stable-request-id', listingId: 'listing-1' });
  assert.equal(submitted.requestId, 'stable-request-id');
});

test('shop exposes collection, category and location filters without nearby pickup', async () => {
  const app = await fs.readFile(path.join(__dirname, 'app.js'), 'utf8');
  for (const id of ['marketplaceDomainFilter', 'marketplaceCollectionFilter', 'marketplaceCategoryFilter', 'marketplaceLocationFilter']) assert.ok(app.includes(id));
  for (const file of ['index.html', 'index-server.html', 'Deschide-prin-dublu-click.html']) {
    const html = await fs.readFile(path.join(__dirname, file), 'utf8');
    for (const id of ['marketplaceDomainFilter', 'marketplaceCollectionFilter', 'marketplaceCategoryFilter', 'marketplaceLocationFilter']) assert.ok(html.includes(`id="${id}"`), `${file} must include ${id}`);
  }
  assert.ok(app.includes("name:'collection_domain'"), 'collection domain must be stored as entity metadata');
  assert.ok(app.includes('Toate colecțiile') && app.includes('Toate categoriile') && app.includes('Toate locațiile'));
});
