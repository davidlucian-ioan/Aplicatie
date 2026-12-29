'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateMarketplaceSettlement, currencyExponent, PLATFORM_COMMISSION_BPS } = require('./marketplace-money');

test('2% commission is calculated on the item subtotal, while processor fees apply separately', () => {
  assert.equal(PLATFORM_COMMISSION_BPS, 200);
  assert.deepEqual(calculateMarketplaceSettlement({
    itemAmountMinor: 10_000,
    shippingAmountMinor: 1_000,
    processorFeeMinor: 350,
    currency: 'RON'
  }), {
    currency: 'RON', currencyExponent: 2,
    itemAmountMinor: 10_000, shippingAmountMinor: 1_000, grossAmountMinor: 11_000,
    commissionBps: 200, commissionMinor: 200, processorFeeMinor: 350, sellerNetMinor: 10_450
  });
});

test('settlement supports currencies with zero, two and three minor-unit decimals', () => {
  assert.equal(currencyExponent('JPY'), 0);
  assert.equal(currencyExponent('EUR'), 2);
  assert.equal(currencyExponent('BHD'), 3);
  assert.equal(calculateMarketplaceSettlement({ itemAmountMinor: 1_000, processorFeeMinor: 10, currency: 'JPY' }).commissionMinor, 20);
});

test('commission uses deterministic half-up rounding in minor units', () => {
  assert.equal(calculateMarketplaceSettlement({ itemAmountMinor: 25, processorFeeMinor: 0, currency: 'EUR' }).commissionMinor, 1);
  assert.equal(calculateMarketplaceSettlement({ itemAmountMinor: 24, processorFeeMinor: 0, currency: 'EUR' }).commissionMinor, 0);
});

test('invalid currencies, fractional minor units, unsafe values and negative seller settlements are rejected', () => {
  assert.throws(() => calculateMarketplaceSettlement({ itemAmountMinor: 100, processorFeeMinor: 0, currency: 'NOT-A-CURRENCY' }), /ISO 4217|supported/);
  assert.throws(() => calculateMarketplaceSettlement({ itemAmountMinor: 1.25, processorFeeMinor: 0, currency: 'EUR' }), /safe integer/);
  assert.throws(() => calculateMarketplaceSettlement({ itemAmountMinor: 100, processorFeeMinor: Number.MAX_SAFE_INTEGER + 1, currency: 'EUR' }), /safe integer/);
  assert.throws(() => calculateMarketplaceSettlement({ itemAmountMinor: 100, processorFeeMinor: 100, currency: 'EUR' }), /Fees exceed/);
});
