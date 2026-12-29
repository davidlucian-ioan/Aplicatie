'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { MarketplaceService } = require('./marketplace-service');

function makeEnv(extra = {}) {
  return {
    SUPABASE_URL: 'https://db.example.test', SUPABASE_SERVICE_ROLE_KEY: 'service-secret',
    MARKETPLACE_ENABLED: 'true', MARKETPLACE_COUNTRY_CURRENCIES: 'RO:RON,DE:EUR,US:USD',
    MARKETPLACE_ADDRESS_ENCRYPTION_KEY: Buffer.alloc(32, 3).toString('base64'),
    MARKETPLACE_APP_BASE_URL: 'https://collector.example', STRIPE_SECRET_KEY: 'sk_test_market',
    STRIPE_WEBHOOK_SECRET: 'whsec_test_market', ...extra
  };
}
const response = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, async json() { return body; } });

test('listing creation is blocked until seller onboarding is complete', async () => {
  const service = new MarketplaceService({ env: makeEnv(), fetchImpl: async () => response([{ charges_enabled: false, payouts_enabled: false, details_submitted: false }]) });
  await assert.rejects(service.createListing({ userId: 'seller', listing: { sellerCountry: 'RO' } }), error => error.code === 'seller_onboarding_required');
});

test('listing creation validates the configured country and ships-to allowlist', async () => {
  let inserted;
  const fetchImpl = async (url, options) => {
    if (url.includes('collector_marketplace_sellers')) return response([{ charges_enabled: true, payouts_enabled: true, details_submitted: true, country_code: 'RO' }]);
    if (url.includes('collector_marketplace_listings')) { inserted = JSON.parse(options.body); return response([{ listing_id: 'listing-1', ...inserted }], 201); }
    throw new Error('unexpected URL ' + url);
  };
  const service = new MarketplaceService({ env: makeEnv(), fetchImpl });
  await assert.rejects(service.createListing({ userId: 'seller', listing: { sellerCountry: 'RO', shipsTo: ['GB'], sellerDisplayName: 'Colecționar', title: 'Carte', category: 'carte', condition: 'good', quantity: 1, priceMinor: 1250 } }), /țară neactivată/);
  const listing = await service.createListing({ userId: 'seller', listing: { sellerCountry: 'RO', shipsTo: ['RO', 'DE'], shippingRates: { RO: 300, DE: 900 }, saleCharacteristics: { species: 'Red Cherry', water_ph: 7.2, water_temperature_c: 24 }, collectionEntityId: 'local-1', collectionEntityName: 'Album', collectionDomain: 'aquatic_life', collectionLocationId: null, collectionLocationName: '', sellerDisplayName: 'Colecționar', title: 'Carte', description: '', category: 'carte', condition: 'good', quantity: 1, priceMinor: 1250, shippingMinor: 300, publicHistory: [{ at: '2025-01-02T00:00:00.000Z', description: 'Adăugat în colecție.' }] } });
  assert.equal(listing.status, 'draft');
  assert.equal(inserted.currency, 'RON');
  assert.equal(inserted.collection_entity_id, 'local-1');
  assert.equal(inserted.collection_domain, 'aquatic_life');
  assert.deepEqual(inserted.ships_to, ['RO', 'DE']);
  assert.deepEqual(inserted.shipping_rates, { RO: 300, DE: 900 });
  assert.deepEqual(inserted.sale_characteristics, { species: 'Red Cherry', water_ph: 7.2, water_temperature_c: 24 });
  assert.deepEqual(inserted.photo_storage_paths, []);
  assert.deepEqual(inserted.public_history_snapshot, [{ at: '2025-01-02T00:00:00.000Z', description: 'Adăugat în colecție.' }]);
});

test('listing country must match the verified Stripe seller account country', async () => {
  const fetchImpl = async url => {
    if (url.includes('collector_marketplace_sellers')) return response([{ charges_enabled: true, payouts_enabled: true, details_submitted: true, country_code: 'RO' }]);
    throw new Error('listing insert must not be reached');
  };
  const service = new MarketplaceService({ env: makeEnv(), fetchImpl });
  await assert.rejects(service.createListing({ userId: 'seller', listing: {
    sellerCountry: 'DE', shipsTo: ['DE'], collectionEntityId: 'local-1', collectionEntityName: 'Album',
    sellerDisplayName: 'Colecționar', title: 'Carte', category: 'carte', condition: 'good', quantity: 1, priceMinor: 1250
  } }), error => error.code === 'seller_country_mismatch');
});

test('public shop browse returns collection and collection-location facets', async () => {
  let url;
  const service = new MarketplaceService({ env: makeEnv(), fetchImpl: async requested => { url = requested; return response([]); } });
  await service.browseListings({ country: 'DE', limit: 100 });
  const query = new URL(url).searchParams;
  assert.match(query.get('select'), /collection_entity_name_snapshot/);
  assert.match(query.get('select'), /collection_domain/);
  assert.match(query.get('select'), /collection_location_name_snapshot/);
  assert.equal(query.get('limit'), '100');
});

test('checkout charges destination-specific shipping in the seller currency and uses server-owned return URLs', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    if (url.includes('collector_marketplace_listings')) return response([{ listing_id: 'listing-1', title: 'Album rar', seller_id: 'seller-1', seller_country: 'RO', currency: 'RON', quantity: 1, status: 'active', ships_to: ['DE'], shipping_rates: { DE: 900 } }]);
    if (url.includes('/rpc/collector_marketplace_reserve_order')) return response({ created: true, order_id: 'order-1', gross_amount_minor: 10500, commission_minor: 200 });
    if (url === 'https://api.stripe.com/v1/checkout/sessions') {
      assert.equal(options.body.get('line_items[0][price_data][currency]'), 'ron');
      assert.equal(options.body.get('line_items[0][price_data][unit_amount]'), '10500');
      assert.equal(options.body.get('line_items[0][price_data][product_data][name]'), 'Album rar');
      assert.equal(options.body.get('success_url'), 'https://collector.example/marketplace/checkout/success?session_id={CHECKOUT_SESSION_ID}');
      assert.match(options.body.get('cancel_url'), /^https:\/\/collector\.example\/marketplace\/checkout\/cancel/);
      return response({ id: 'cs_test_1', url: 'https://checkout.stripe.test/session' });
    }
    throw new Error('unexpected URL ' + url);
  };
  const service = new MarketplaceService({ env: makeEnv(), fetchImpl });
  const order = await service.createOrder({ userId: 'buyer-1', requestId: '11111111-1111-4111-8111-111111111111', listingId: 'listing-1', quantity: 1, shippingCountry: 'DE', address: { name: 'Buyer', line1: 'Street 1', city: 'Berlin', postalCode: '10115', country: 'DE' } });
  assert.equal(order.currency, 'RON');
  assert.equal(order.checkoutUrl, 'https://checkout.stripe.test/session');
  const reservation = calls.find(call => call.url.includes('/rpc/collector_marketplace_reserve_order'));
  assert.equal(JSON.parse(reservation.options.body).p_shipping_country, 'DE');
  assert.equal(JSON.parse(reservation.options.body).p_currency, 'RON');
  assert.equal(calls.length, 3);
});

test('delivery confirmation retries an idempotent transfer when the DB has not recorded payout yet', async () => {
  let transferCreated = 0;
  const fetchImpl = async (url, options) => {
    if (url.includes('/rpc/collector_marketplace_confirm_delivery')) return response({ confirmed: true, duplicate: true, seller_net_minor: 9700, seller_id: 'seller-1', currency: 'RON' });
    if (url.includes('collector_marketplace_sellers')) return response([{ stripe_account_id: 'acct_seller', payouts_enabled: true }]);
    if (url.includes('/v1/transfers?')) return response({ data: [] });
    if (url === 'https://api.stripe.com/v1/transfers') { transferCreated++; assert.equal(options.headers['Idempotency-Key'], 'collector-payout-order-1'); return response({ id: 'tr_1' }); }
    if (url.includes('/rpc/collector_marketplace_mark_paid_out')) return response({ paid_out: true });
    throw new Error('unexpected URL ' + url);
  };
  const service = new MarketplaceService({ env: makeEnv(), fetchImpl });
  assert.deepEqual(await service.releaseAfterBuyerConfirmation({ userId: 'buyer-1', orderId: 'order-1' }), { released: true, duplicate: true });
  assert.equal(transferCreated, 1);
});

test('marketplace configuration fails closed and never calls Stripe when disabled', async () => {
  let calls = 0;
  const service = new MarketplaceService({ env: makeEnv({ MARKETPLACE_ENABLED: 'false' }), fetchImpl: async () => { calls++; return response({}); } });
  await assert.rejects(service.browseListings({ country: 'RO', currency: 'RON' }), error => error.status === 503);
  assert.equal(calls, 0);
});
