'use strict';

const { randomUUID } = require('node:crypto');
const { marketplaceReadiness } = require('./marketplace-config');
const { calculateMarketplaceSettlement } = require('./marketplace-money');
const { encryptAddress, decryptAddress } = require('./marketplace-address');
const CollectionDomains = require('../collector-v11/collection-domains');
const MarketplaceListingData = require('../collector-v11/marketplace-listing-data');

class MarketplaceService {
  constructor({ env = process.env, fetchImpl = global.fetch } = {}) {
    this.env = env;
    this.fetch = fetchImpl;
    this.readiness = marketplaceReadiness(env);
    this.supabaseUrl = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
    this.serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || '');
  }

  get configured() { return this.readiness.enabled && Boolean(this.supabaseUrl && this.serviceKey && this.fetch); }
  requireConfigured() {
    if (!this.configured) throw Object.assign(new Error('Marketplace-ul este dezactivat sau configurarea sa este incompletă.'), { status: 503, code: 'marketplace_unavailable' });
  }

  async supabase(path, { method = 'GET', body, prefer } = {}) {
    this.requireConfigured();
    let response;
    try {
      response = await this.fetch(`${this.supabaseUrl}/rest/v1/${path}`, {
        method,
        headers: {
          apikey: this.serviceKey,
          Authorization: `Bearer ${this.serviceKey}`,
          Accept: 'application/json',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(prefer ? { Prefer: prefer } : {})
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) })
      });
    } catch { throw Object.assign(new Error('Marketplace database unavailable.'), { status: 503 }); }
    const result = await response.json().catch(() => null);
    if (!response.ok) throw Object.assign(new Error('Marketplace database request failed.'), { status: 503, details: result });
    return result;
  }

  async rpc(name, args) {
    const result = await this.supabase(`rpc/${name}`, { method: 'POST', body: args });
    return result && !Array.isArray(result) ? result : result?.[0] || {};
  }

  async stripe(path, { method = 'POST', params = {}, idempotencyKey } = {}) {
    this.requireConfigured();
    const url = `https://api.stripe.com/v1/${path}`;
    const headers = { Authorization: `Bearer ${this.env.STRIPE_SECRET_KEY}`, Accept: 'application/json' };
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
    const options = { method, headers };
    if (method !== 'GET') {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      options.body = new URLSearchParams(Object.entries(params).map(([key, value]) => [key, String(value)]));
    }
    let response;
    try { response = await this.fetch(url + (method === 'GET' ? `?${new URLSearchParams(params)}` : ''), options); }
    catch { throw Object.assign(new Error('Payment provider unavailable.'), { status: 503 }); }
    const result = await response.json().catch(() => null);
    if (!response.ok) throw Object.assign(new Error('Payment provider rejected the request.'), { status: response.status >= 500 ? 503 : 400, code: result?.error?.code || 'payment_provider_error' });
    return result;
  }

  marketFor(country, currency) {
    const countryCode = String(country || '').toUpperCase(), currencyCode = String(currency || '').toUpperCase();
    if (this.readiness.countryCurrencies.get(countryCode) !== currencyCode) {
      throw Object.assign(new Error('Țara sau moneda nu este activată în marketplace.'), { status: 400, code: 'market_not_supported' });
    }
    return { country: countryCode, currency: currencyCode };
  }

  async createSellerOnboarding({ userId, country }) {
    this.requireConfigured();
    const market = this.marketFor(country, this.readiness.countryCurrencies.get(String(country || '').toUpperCase()));
    const appBase = String(this.env.MARKETPLACE_APP_BASE_URL).replace(/\/+$/, '');
    const existing = (await this.supabase(`collector_marketplace_sellers?select=*&user_id=eq.${encodeURIComponent(userId)}&limit=1`))?.[0];
    let accountId = existing?.stripe_account_id;
    if (existing && existing.country_code !== market.country) throw Object.assign(new Error('Țara contului de vânzător nu poate fi schimbată după configurare.'), { status: 409 });
    if (!accountId) {
      const account = await this.stripe('accounts', {
        params: { type: 'express', country: market.country, 'capabilities[transfers][requested]': 'true' },
        idempotencyKey: `collector-seller-${userId}`
      });
      accountId = account.id;
      await this.supabase('collector_marketplace_sellers?on_conflict=user_id', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: { user_id: userId, stripe_account_id: accountId, country_code: market.country }
      });
    }
    const link = await this.stripe('account_links', { params: {
      account: accountId, type: 'account_onboarding',
      refresh_url: `${appBase}/marketplace/seller/onboarding/refresh`,
      return_url: `${appBase}/marketplace/seller/onboarding/complete`
    }, idempotencyKey: `collector-onboarding-${userId}-${randomUUID()}` });
    return { url: link.url, expiresAt: link.expires_at };
  }

  async createListing({ userId, listing }) {
    this.requireConfigured();
    if (!listing || typeof listing !== 'object' || Array.isArray(listing)) throw Object.assign(new Error('Listing invalid.'), { status: 400 });
    const country = String(listing.sellerCountry || '').toUpperCase();
    const currency = this.readiness.countryCurrencies.get(country);
    this.marketFor(country, currency);
    const collectionDomain = listing.collectionDomain || null;
    if (collectionDomain !== null && !CollectionDomains.isKnown(collectionDomain)) throw Object.assign(new Error('Domeniul colecției nu este recunoscut.'), { status: 400, code: 'invalid_collection_domain' });
    const seller = (await this.supabase(`collector_marketplace_sellers?select=charges_enabled,payouts_enabled,details_submitted,country_code&user_id=eq.${encodeURIComponent(userId)}&limit=1`))?.[0];
    if (!seller || !seller.charges_enabled || !seller.payouts_enabled || !seller.details_submitted) {
      throw Object.assign(new Error('Finalizează verificarea Stripe înainte de a publica un anunț.'), { status: 403, code: 'seller_onboarding_required' });
    }
    if (seller.country_code !== country) {
      throw Object.assign(new Error('Țara anunțului trebuie să fie aceeași cu țara contului Stripe verificat.'), { status: 400, code: 'seller_country_mismatch' });
    }
    const text = (value, max, field, required = true) => {
      const normalized = String(value || '').trim();
      if ((required && !normalized) || normalized.length > max) throw Object.assign(new Error(`Câmp invalid: ${field}.`), { status: 400 });
      return normalized;
    };
    const amount = (value, field, min = 0) => {
      if (!Number.isSafeInteger(value) || value < min || value > 1_000_000_000_000) throw Object.assign(new Error(`Sumă invalidă: ${field}.`), { status: 400 });
      return value;
    };
    const condition = ['new', 'like_new', 'good', 'fair', 'for_parts'].includes(listing.condition) ? listing.condition : null;
    const quantity = Number(listing.quantity);
    const shipsTo = Array.isArray(listing.shipsTo) ? [...new Set(listing.shipsTo.map(value => String(value).toUpperCase()))] : [];
    const publicHistory = Array.isArray(listing.publicHistory) ? listing.publicHistory : [];
    if (!condition || !Number.isInteger(quantity) || quantity < 1 || quantity > 10000 || !shipsTo.length || shipsTo.length > 100 || publicHistory.length > 50) {
      throw Object.assign(new Error('Starea, cantitatea sau țările de livrare sunt invalide.'), { status: 400 });
    }
    const safePublicHistory = publicHistory.map(entry => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry) || typeof entry.at !== 'string' || !Number.isFinite(Date.parse(entry.at))) throw Object.assign(new Error('Istoricul public conține o înregistrare invalidă.'), { status: 400 });
      const description = String(entry.description || '').trim();
      if (!description || description.length > 500) throw Object.assign(new Error('O intrare din istoricul public trebuie să aibă cel mult 500 de caractere.'), { status: 400 });
      return { at: new Date(entry.at).toISOString(), description };
    });
    for (const destination of shipsTo) if (!this.readiness.countryCurrencies.has(destination)) throw Object.assign(new Error('Livrarea include o țară neactivată.'), { status: 400 });
    const submittedRates = listing.shippingRates && typeof listing.shippingRates === 'object' && !Array.isArray(listing.shippingRates) ? Object.entries(listing.shippingRates) : null;
    const rawRates = submittedRates ? Object.fromEntries(submittedRates.map(([destination, value]) => [String(destination).toUpperCase(), value])) : null;
    const fallbackShipping = amount(listing.shippingMinor ?? 0, 'shippingMinor');
    if (rawRates && (submittedRates.length !== Object.keys(rawRates).length || Object.keys(rawRates).length !== shipsTo.length || Object.keys(rawRates).some(destination => !shipsTo.includes(destination)))) throw Object.assign(new Error('Fiecare destinație selectată trebuie să aibă exact un tarif de transport.'), { status: 400 });
    const shippingRates = Object.fromEntries(shipsTo.map(destination => [destination, rawRates && Object.hasOwn(rawRates, destination) ? amount(rawRates[destination], `shippingRates.${destination}`) : fallbackShipping]));
    const saleCharacteristics = MarketplaceListingData.normalizeCharacteristics(collectionDomain, listing.saleCharacteristics);
    const rows = await this.supabase('collector_marketplace_listings', { method: 'POST', prefer: 'return=representation', body: {
      seller_id: userId,
      seller_display_name: text(listing.sellerDisplayName, 100, 'sellerDisplayName'),
      collection_entity_id: text(listing.collectionEntityId, 120, 'collectionEntityId'),
      collection_entity_name_snapshot: text(listing.collectionEntityName, 120, 'collectionEntityName'),
      collection_domain: collectionDomain,
      collection_location_id: listing.collectionLocationId ? text(listing.collectionLocationId, 120, 'collectionLocationId') : null,
      collection_location_name_snapshot: text(listing.collectionLocationName || '', 120, 'collectionLocationName', false),
      title: text(listing.title, 120, 'title'),
      description: text(listing.description, 5000, 'description', false),
      category: text(listing.category, 80, 'category'),
      item_condition: condition,
      price_minor: amount(listing.priceMinor, 'priceMinor', 1),
      shipping_minor: shippingRates[country] ?? fallbackShipping,
      shipping_rates: shippingRates,
      sale_characteristics: saleCharacteristics,
      currency,
      seller_country: country,
      ships_to: shipsTo,
      quantity,
      photo_storage_paths: [],
      public_history_snapshot: safePublicHistory,
      status: 'draft'
    } });
    return rows?.[0] || null;
  }

  async publishListing({ userId, listingId }) {
    this.requireConfigured();
    const result = await this.rpc('collector_marketplace_publish_listing', { p_listing_id: listingId, p_seller_id: userId });
    if (!result.published) throw Object.assign(new Error('Anunțul nu poate fi publicat.'), { status: 409, code: result.reason });
    return result;
  }

  async confirmLocalReservation({ userId, listingId, quantity, intentKey }) {
    this.requireConfigured();
    const result = await this.rpc('collector_marketplace_confirm_local_reservation', {
      p_listing_id: listingId, p_seller_id: userId, p_quantity: quantity, p_intent_key: intentKey
    });
    if (!result.confirmed) throw Object.assign(new Error('Rezervarea locală a stocului nu a putut fi confirmată.'), { status: 409, code: result.reason });
    return result;
  }

  async unpublishListing({ userId, listingId }) {
    this.requireConfigured();
    const result = await this.rpc('collector_marketplace_unpublish_listing', { p_listing_id: listingId, p_seller_id: userId });
    if (!result.unpublished) throw Object.assign(new Error('Anunțul nu poate fi retras.'), { status: 409, code: result.reason });
    return result;
  }

  async browseListings({ country, currency, limit = 50, offset = 0 } = {}) {
    this.requireConfigured();
    const destinationCountry = String(country || '').toUpperCase();
    if (!this.readiness.countryCurrencies.has(destinationCountry)) throw Object.assign(new Error('Țara de livrare nu este activată în marketplace.'), { status: 400, code: 'market_not_supported' });
    const currencyCode = currency ? String(currency).toUpperCase() : null;
    if (currencyCode && ![...this.readiness.countryCurrencies.values()].includes(currencyCode)) throw Object.assign(new Error('Moneda nu este activată în marketplace.'), { status: 400, code: 'market_not_supported' });
    const safeLimit = Math.max(1, Math.min(100, Math.floor(Number(limit) || 50)));
    const safeOffset = Math.max(0, Math.min(100000, Math.floor(Number(offset) || 0)));
    const filters = { select: 'listing_id,seller_id,seller_display_name,collection_entity_name_snapshot,collection_domain,collection_location_name_snapshot,title,description,category,item_condition,price_minor,shipping_minor,shipping_rates,sale_characteristics,currency,seller_country,ships_to,quantity,photo_storage_paths,public_history_snapshot,created_at', status: 'eq.active', ships_to: `cs.{${destinationCountry}}`, quantity: 'gt.0', order: 'created_at.desc', limit: String(safeLimit), offset: String(safeOffset) };
    if (currencyCode) filters.currency = `eq.${currencyCode}`;
    const query = new URLSearchParams(filters);
    return await this.supabase(`collector_marketplace_listings?${query}`) || [];
  }

  async getMyListings({ userId }) {
    this.requireConfigured();
    const query = new URLSearchParams({ select: 'listing_id,collection_entity_id,collection_entity_name_snapshot,collection_location_id,collection_location_name_snapshot,title,category,item_condition,price_minor,shipping_minor,shipping_rates,sale_characteristics,currency,seller_country,ships_to,quantity,local_stock_reserved_quantity,local_stock_reservation_intent_key,status,created_at,updated_at', seller_id: `eq.${userId}`, status: 'in.(draft,active,paused,removed)', order: 'updated_at.desc', limit: '100' });
    return await this.supabase(`collector_marketplace_listings?${query}`) || [];
  }

  async createOrder({ userId, requestId, listingId, quantity, shippingCountry, address }) {
    this.requireConfigured();
    const destinationCountry = String(shippingCountry || '').toUpperCase();
    if (!this.readiness.countryCurrencies.has(destinationCountry)) throw Object.assign(new Error('Țara de livrare nu este activată în marketplace.'), { status: 400, code: 'market_not_supported' });
    const listing = (await this.supabase(`collector_marketplace_listings?select=listing_id,title,seller_id,seller_country,currency,price_minor,shipping_minor,shipping_rates,quantity,status,ships_to&listing_id=eq.${encodeURIComponent(listingId)}&limit=1`))?.[0];
    if (!listing || listing.status !== 'active' || !listing.ships_to?.includes(destinationCountry)) throw Object.assign(new Error('Anunțul nu este disponibil pentru țara de livrare.'), { status: 409, code: 'listing_unavailable' });
    const market = this.marketFor(listing.seller_country, listing.currency);
    const shippingAmount = listing.shipping_rates?.[destinationCountry];
    if (!Number.isSafeInteger(shippingAmount) || shippingAmount < 0) throw Object.assign(new Error('Anunțul nu are un tarif valid de transport pentru țara selectată.'), { status: 409, code: 'shipping_rate_missing' });
    if (typeof requestId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) throw Object.assign(new Error('requestId must be a UUID.'), { status: 400 });
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10000) throw Object.assign(new Error('Cantitate invalidă.'), { status: 400 });
    if (!address || typeof address !== 'object' || Array.isArray(address) || String(address.country || '').toUpperCase() !== destinationCountry) throw Object.assign(new Error('Adresa de livrare trebuie să includă țara selectată.'), { status: 400 });
    for (const [field, max] of [['name',120],['line1',180],['line2',180],['city',100],['region',100],['postalCode',32],['phone',40]]) {
      const value=String(address[field]||'').trim();
      if ((field!=='line2'&&field!=='region'&&field!=='phone'&&!value)||value.length>max) throw Object.assign(new Error(`Adresa conține un câmp invalid: ${field}.`), { status: 400 });
    }
    const ciphertext = encryptAddress(address, this.env.MARKETPLACE_ADDRESS_ENCRYPTION_KEY);
    const reservation = await this.rpc('collector_marketplace_reserve_order', {
      p_request_id: requestId, p_listing_id: listingId, p_buyer_id: userId, p_quantity: quantity,
      p_shipping_country: destinationCountry, p_currency: market.currency, p_shipping_address_ciphertext: ciphertext
    });
    if (!reservation.created || !reservation.order_id) throw Object.assign(new Error('Anunțul nu mai poate fi cumpărat.'), { status: 409, code: 'listing_unavailable' });
    let session;
    try {
      session = await this.stripe('checkout/sessions', { params: {
        mode: 'payment', 'payment_method_types[0]': 'card',
        'line_items[0][price_data][currency]': market.currency.toLowerCase(),
        'line_items[0][price_data][unit_amount]': reservation.gross_amount_minor,
        'line_items[0][price_data][product_data][name]': String(listing.title).slice(0, 120),
        'line_items[0][quantity]': 1,
        success_url: `${String(this.env.MARKETPLACE_APP_BASE_URL).replace(/\/+$/, '')}/marketplace/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${String(this.env.MARKETPLACE_APP_BASE_URL).replace(/\/+$/, '')}/marketplace/checkout/cancel?order_id=${encodeURIComponent(reservation.order_id)}`,
        'metadata[collector_order_id]': reservation.order_id,
        'payment_intent_data[metadata][collector_order_id]': reservation.order_id
      }, idempotencyKey: `collector-checkout-${requestId}` });
    } catch (error) {
      // Only a definitive provider rejection is safe to release. A timeout is ambiguous,
      // so its stock reservation stays until Stripe's expired-session webhook arrives.
      if (Number(error?.status) < 500) await this.rpc('collector_marketplace_cancel_unpaid_order', { p_order_id: reservation.order_id, p_reason: 'checkout_create_rejected' });
      throw error;
    }
    return { orderId: reservation.order_id, checkoutUrl: session.url, totalMinor: reservation.gross_amount_minor, currency: market.currency, commissionMinor: reservation.commission_minor };
  }

  async releaseAfterBuyerConfirmation({ userId, orderId }) {
    this.requireConfigured();
    const result = await this.rpc('collector_marketplace_confirm_delivery', { p_order_id: orderId, p_buyer_id: userId });
    if (!result.confirmed) throw Object.assign(new Error('Comanda nu poate fi confirmată ca livrată.'), { status: 409, code: result.reason });
    if (result.paid_out) return { released: true, duplicate: true };
    const seller = (await this.supabase(`collector_marketplace_sellers?select=stripe_account_id,payouts_enabled&user_id=eq.${encodeURIComponent(result.seller_id)}&limit=1`))?.[0];
    if (!seller?.stripe_account_id || !seller.payouts_enabled) throw Object.assign(new Error('Contul de plată al vânzătorului necesită verificare.'), { status: 409, code: 'seller_payout_unavailable' });
    const existing = await this.stripe('transfers', { method: 'GET', params: { destination: seller.stripe_account_id, transfer_group: `collector-order-${orderId}`, limit: 1 } });
    const transfer = existing.data?.[0] || await this.stripe('transfers', { params: {
      amount: result.seller_net_minor, currency: String(result.currency).toLowerCase(), destination: seller.stripe_account_id,
      transfer_group: `collector-order-${orderId}`, 'metadata[collector_order_id]': orderId
    }, idempotencyKey: `collector-payout-${orderId}` });
    await this.rpc('collector_marketplace_mark_paid_out', { p_order_id: orderId, p_transfer_id: transfer.id });
    return { released: true, duplicate: Boolean(result.duplicate) };
  }

  async handleStripeEvent(event) {
    this.requireConfigured();
    if (!event || typeof event.id !== 'string' || typeof event.type !== 'string') throw Object.assign(new Error('Stripe webhook event invalid.'), { status: 400 });
    if (event.type === 'account.updated') {
      const account = event.data?.object;
      if (!account?.id) return { ignored: true };
      await this.supabase(`collector_marketplace_sellers?stripe_account_id=eq.${encodeURIComponent(account.id)}`, {
        method: 'PATCH', prefer: 'return=minimal', body: {
          charges_enabled: Boolean(account.charges_enabled), payouts_enabled: Boolean(account.payouts_enabled),
          details_submitted: Boolean(account.details_submitted), onboarding_updated_at: new Date().toISOString()
        }
      });
      return { processed: true };
    }
    if (event.type === 'checkout.session.expired') {
      const orderId = event.data?.object?.metadata?.collector_order_id;
      if (orderId) await this.rpc('collector_marketplace_cancel_unpaid_order', { p_order_id: orderId, p_reason: 'checkout_expired' });
      return { processed: Boolean(orderId) };
    }
    if (event.type !== 'checkout.session.completed') return { ignored: true };
    const session = event.data?.object, orderId = session?.metadata?.collector_order_id;
    if (!orderId || session.payment_status !== 'paid' || typeof session.payment_intent !== 'string') return { ignored: true };
    const intent = await this.stripe(`payment_intents/${encodeURIComponent(session.payment_intent)}`, { method: 'GET', params: { 'expand[]': 'latest_charge.balance_transaction' } });
    const charge = typeof intent.latest_charge === 'object' ? intent.latest_charge : null;
    const balanceTransaction = charge && typeof charge.balance_transaction === 'object' ? charge.balance_transaction : null;
    if (!charge?.id || !Number.isSafeInteger(balanceTransaction?.fee)) throw Object.assign(new Error('Stripe payment fee is not available yet.'), { status: 503 });
    const result = await this.rpc('collector_marketplace_mark_paid', {
      p_order_id: orderId, p_payment_intent_id: intent.id, p_charge_id: charge.id,
      p_processor_fee_minor: balanceTransaction.fee, p_event_id: event.id
    });
    return { processed: true, manualReview: Boolean(result.manual_review) };
  }

  async getOrders({ userId, role = 'buyer' }) {
    this.requireConfigured();
    if (!['buyer', 'seller'].includes(role)) throw Object.assign(new Error('Order role invalid.'), { status: 400 });
    const field = role === 'buyer' ? 'buyer_id' : 'seller_id';
    const addressField = role === 'seller' ? ',shipping_address_ciphertext' : '';
    const rows = await this.supabase(`collector_marketplace_orders?select=order_id,listing_id,listing_title_snapshot,collection_entity_id,collection_entity_name_snapshot,collection_location_id,collection_location_name_snapshot,collection_domain,sale_characteristics,quantity,item_amount_minor,shipping_amount_minor,gross_amount_minor,commission_minor,processor_fee_minor,seller_net_minor,currency,shipping_country,status,tracking_carrier,tracking_reference,paid_at,shipped_at,delivered_at,buyer_confirmed_at,paid_out_at,created_at,${field}${addressField}&${field}=eq.${encodeURIComponent(userId)}&order=created_at.desc&limit=100`);
    return (rows || []).map(row => role === 'seller' ? { ...row, shippingAddress: decryptAddress(row.shipping_address_ciphertext, this.env.MARKETPLACE_ADDRESS_ENCRYPTION_KEY) } : row);
  }

  async markShipped({ userId, orderId, carrier, trackingReference }) {
    this.requireConfigured();
    const result = await this.rpc('collector_marketplace_mark_shipped', { p_order_id: orderId, p_seller_id: userId, p_carrier: carrier, p_tracking_reference: trackingReference });
    if (!result.updated) throw Object.assign(new Error('Comanda nu poate fi marcată ca expediată.'), { status: 409, code: result.reason });
    return result;
  }
}

module.exports = { MarketplaceService };
