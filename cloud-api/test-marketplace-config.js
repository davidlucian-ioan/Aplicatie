'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseCountryCurrencyAllowlist, marketplaceReadiness } = require('./marketplace-config');

test('country and currency allowlist accepts explicit multiple launch markets', () => {
  const markets = parseCountryCurrencyAllowlist('RO:RON,DE:EUR,US:USD,JP:JPY');
  assert.equal(markets.size, 4);
  assert.equal(markets.get('RO'), 'RON');
  assert.equal(markets.get('JP'), 'JPY');
});

test('country and currency allowlist rejects malformed, duplicate and unsupported entries', () => {
  assert.throws(() => parseCountryCurrencyAllowlist('Romania:RON'), /ISO COUNTRY:CURRENCY/);
  assert.throws(() => parseCountryCurrencyAllowlist('RO:RON,RO:EUR'), /Duplicate marketplace country/);
  assert.throws(() => parseCountryCurrencyAllowlist('RO:XXX'), /Unsupported marketplace currency/);
});

test('marketplace stays disabled until flag, Stripe secrets, encryption key and country/currency allowlist are configured', () => {
  const base = { MARKETPLACE_ENABLED: 'true', STRIPE_SECRET_KEY: 'sk_test', STRIPE_WEBHOOK_SECRET: 'whsec_test', MARKETPLACE_COUNTRY_CURRENCIES: 'RO:RON,DE:EUR', MARKETPLACE_ADDRESS_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'), MARKETPLACE_APP_BASE_URL: 'https://collector.example' };
  assert.equal(marketplaceReadiness(base).enabled, true);
  for (const key of Object.keys(base)) {
    const config = { ...base }; delete config[key];
    assert.equal(marketplaceReadiness(config).enabled, false, `${key} must be required`);
  }
  assert.equal(marketplaceReadiness({ ...base, MARKETPLACE_ENABLED: 'false' }).enabled, false);
  assert.equal(marketplaceReadiness({ ...base, MARKETPLACE_COUNTRY_CURRENCIES: 'RO:bad' }).reason, 'invalid_country_currency_allowlist');
});

test('marketplace schema keeps listings, orders and money records behind service role access', () => {
  const sql = fs.readFileSync(path.join(__dirname, 'migrations', '006_marketplace.sql'), 'utf8');
  for (const table of ['collector_marketplace_sellers', 'collector_marketplace_listings', 'collector_marketplace_orders', 'collector_marketplace_events']) {
    assert.match(sql, new RegExp(`create table if not exists public\\.${table}`, 'i'));
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`, 'i'));
  }
  assert.match(sql, /commission_bps integer not null default 200 check \(commission_bps = 200\)/i);
  assert.match(sql, /shipping_address_ciphertext text not null/i);
  assert.match(sql, /public_history_snapshot jsonb not null default '\[\]'::jsonb/i);
  assert.match(sql, /collection_domain text check[\s\S]{0,400}'aquatic_life'/i);
  assert.match(sql, /revoke all[\s\S]{0,250}from anon, authenticated/i);
  assert.match(sql, /unique index if not exists collector_marketplace_one_listing_per_local_balance_idx[\s\S]*where status <> 'removed'/i);
  assert.match(sql, /to service_role/i);
});

test('account deletion migration blocks unresolved orders and redacts retained shipping addresses', () => {
  const sql = fs.readFileSync(path.join(__dirname, 'migrations', '007_marketplace_account_deletion.sql'), 'utf8');
  assert.match(sql, /status in \('awaiting_payment','paid','shipped','delivered'[\s\S]*'manual_review'\)/i);
  assert.match(sql, /shipping_address_ciphertext = p_redacted_address_ciphertext/i);
  assert.match(sql, /revoke all[\s\S]*from public, anon, authenticated/i);
  assert.match(sql, /to service_role/i);
});

test('marketplace migration stores destination rates and copies allowlisted sale characteristics to the order', () => {
  const sql = fs.readFileSync(path.join(__dirname, 'migrations', '008_marketplace_shipping_and_characteristics.sql'), 'utf8');
  assert.match(sql, /add column if not exists shipping_rates jsonb/i);
  assert.match(sql, /add column if not exists sale_characteristics jsonb/i);
  assert.match(sql, /v_listing\.shipping_rates->>v_destination/i);
  assert.match(sql, /p_shipping_country,p_shipping_address_ciphertext,v_listing\.sale_characteristics,'awaiting_payment'/i);
  assert.match(sql, /collection_domain_check/i);
  assert.match(sql, /revoke all[\s\S]*from public, anon, authenticated/i);
  assert.match(sql, /to service_role/i);
});

test('Render Docker image includes runtime modules imported by marketplace service', () => {
  const dockerfile = fs.readFileSync(path.join(__dirname, 'Dockerfile'), 'utf8');
  assert.match(dockerfile, /COPY collector-v11\/collection-domains\.js \.\/collector-v11\/collection-domains\.js/);
  assert.match(dockerfile, /COPY collector-v11\/marketplace-listing-data\.js \.\/collector-v11\/marketplace-listing-data\.js/);
});
