'use strict';

const PLATFORM_COMMISSION_BPS = 200;

function currencyExponent(currency) {
  const code = String(currency || '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) throw new TypeError('Currency must be an ISO 4217 code.');
  if (!Intl.supportedValuesOf('currency').includes(code)) throw new TypeError('Currency is not supported by this runtime.');
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits;
  } catch {
    throw new TypeError('Currency is not supported by this runtime.');
  }
}

function integerAmount(value, name) {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`${name} must be a non-negative safe integer.`);
  return BigInt(value);
}

function calculateMarketplaceSettlement({ itemAmountMinor, shippingAmountMinor = 0, processorFeeMinor, currency }) {
  const item = integerAmount(itemAmountMinor, 'itemAmountMinor');
  const shipping = integerAmount(shippingAmountMinor, 'shippingAmountMinor');
  const processor = integerAmount(processorFeeMinor, 'processorFeeMinor');
  if (item <= 0n) throw new RangeError('itemAmountMinor must be greater than zero.');
  if (currencyExponent(currency) < 0 || currencyExponent(currency) > 3) throw new TypeError('Currency exponent is invalid.');

  // Half-up rounding on the currency's integer minor units. Commission is charged on items,
  // while payment processing is assessed against the full amount, including shipping.
  const commission = (item * BigInt(PLATFORM_COMMISSION_BPS) + 5_000n) / 10_000n;
  const gross = item + shipping;
  const sellerNet = gross - commission - processor;
  if (sellerNet < 0n) throw new RangeError('Fees exceed the order amount; settlement is not payable.');

  for (const [name, value] of [['grossAmountMinor', gross], ['commissionMinor', commission], ['processorFeeMinor', processor], ['sellerNetMinor', sellerNet]]) {
    if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError(`${name} exceeds the safe amount range.`);
  }
  return Object.freeze({
    currency: String(currency).trim().toUpperCase(),
    currencyExponent: currencyExponent(currency),
    itemAmountMinor: Number(item),
    shippingAmountMinor: Number(shipping),
    grossAmountMinor: Number(gross),
    commissionBps: PLATFORM_COMMISSION_BPS,
    commissionMinor: Number(commission),
    processorFeeMinor: Number(processor),
    sellerNetMinor: Number(sellerNet)
  });
}

module.exports = { PLATFORM_COMMISSION_BPS, currencyExponent, calculateMarketplaceSettlement };
