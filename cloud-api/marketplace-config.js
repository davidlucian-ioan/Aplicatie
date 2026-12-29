'use strict';

const { parseKey } = require('./marketplace-address');

function parseCountryCurrencyAllowlist(value = '') {
  const result = new Map();
  for (const raw of String(value).split(',')) {
    const entry = raw.trim();
    if (!entry) continue;
    const match = /^([A-Z]{2}):([A-Z]{3})$/.exec(entry);
    if (!match) throw new TypeError('MARKETPLACE_COUNTRY_CURRENCIES entries must use ISO COUNTRY:CURRENCY codes.');
    const [, country, currency] = match;
    if (result.has(country)) throw new TypeError(`Duplicate marketplace country: ${country}.`);
    if (!Intl.supportedValuesOf('currency').includes(currency)) throw new TypeError(`Unsupported marketplace currency: ${currency}.`);
    result.set(country, currency);
  }
  return result;
}

function marketplaceReadiness(env = process.env) {
  let countryCurrencies;
  try { countryCurrencies = parseCountryCurrencyAllowlist(env.MARKETPLACE_COUNTRY_CURRENCIES); }
  catch (error) { return { enabled: false, reason: 'invalid_country_currency_allowlist', error: error.message, countryCurrencies: new Map() }; }
  const missing = [];
  if (env.MARKETPLACE_ENABLED !== 'true') missing.push('MARKETPLACE_ENABLED');
  if (!env.STRIPE_SECRET_KEY) missing.push('STRIPE_SECRET_KEY');
  if (!env.STRIPE_WEBHOOK_SECRET) missing.push('STRIPE_WEBHOOK_SECRET');
  if (!countryCurrencies.size) missing.push('MARKETPLACE_COUNTRY_CURRENCIES');
  if (!env.MARKETPLACE_ADDRESS_ENCRYPTION_KEY) missing.push('MARKETPLACE_ADDRESS_ENCRYPTION_KEY');
  else { try { parseKey(env.MARKETPLACE_ADDRESS_ENCRYPTION_KEY); } catch { missing.push('MARKETPLACE_ADDRESS_ENCRYPTION_KEY_INVALID'); } }
  if (!/^https:\/\//i.test(String(env.MARKETPLACE_APP_BASE_URL || ''))) missing.push('MARKETPLACE_APP_BASE_URL');
  return { enabled: missing.length === 0, reason: missing.length ? 'marketplace_not_configured' : null, missing, countryCurrencies };
}

module.exports = { parseCountryCurrencyAllowlist, marketplaceReadiness };
