-- Destination-specific shipping prices and explicit domain attributes travel
-- with both the listing and the immutable order snapshot.
alter table public.collector_marketplace_listings
  add column if not exists shipping_rates jsonb not null default '{}'::jsonb,
  add column if not exists sale_characteristics jsonb not null default '{}'::jsonb;

alter table public.collector_marketplace_orders
  add column if not exists collection_domain text,
  add column if not exists sale_characteristics jsonb not null default '{}'::jsonb;

do $$ begin
  if not exists (select 1 from pg_constraint where conname='collector_marketplace_listings_shipping_rates_check') then
    alter table public.collector_marketplace_listings add constraint collector_marketplace_listings_shipping_rates_check
      check (jsonb_typeof(shipping_rates)='object' and jsonb_object_length(shipping_rates)<=100);
  end if;
  if not exists (select 1 from pg_constraint where conname='collector_marketplace_listings_sale_characteristics_check') then
    alter table public.collector_marketplace_listings add constraint collector_marketplace_listings_sale_characteristics_check
      check (jsonb_typeof(sale_characteristics)='object' and jsonb_object_length(sale_characteristics)<=12);
  end if;
  if not exists (select 1 from pg_constraint where conname='collector_marketplace_orders_sale_characteristics_check') then
    alter table public.collector_marketplace_orders add constraint collector_marketplace_orders_sale_characteristics_check
      check (jsonb_typeof(sale_characteristics)='object' and jsonb_object_length(sale_characteristics)<=12);
  end if;
  if not exists (select 1 from pg_constraint where conname='collector_marketplace_orders_collection_domain_check') then
    alter table public.collector_marketplace_orders add constraint collector_marketplace_orders_collection_domain_check
      check (collection_domain is null or collection_domain in (
        'coins_currency','stamps_postal','trading_cards','toys_figures','comics_manga','books_manuscripts',
        'art_decorative','antiques_vintage','sports_memorabilia','watches_jewelry','fashion_sneakers',
        'music_media','models_miniatures','plants_botanical','aquatic_life','minerals_fossils','other'
      ));
  end if;
end $$;

-- Preserve the existing single-price behavior for listings created before this migration.
update public.collector_marketplace_listings listing
  set shipping_rates = coalesce((
    select jsonb_object_agg(destination.country_code, to_jsonb(listing.shipping_minor))
      from unnest(listing.ships_to) as destination(country_code)
  ), '{}'::jsonb)
  where listing.shipping_rates = '{}'::jsonb and cardinality(listing.ships_to)>0;

create or replace function public.collector_marketplace_reserve_order(
  p_request_id uuid, p_listing_id uuid, p_buyer_id uuid, p_quantity integer,
  p_shipping_country char(2), p_currency char(3), p_shipping_address_ciphertext text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_listing public.collector_marketplace_listings%rowtype;
  v_item_amount bigint;
  v_shipping_amount bigint;
  v_commission bigint;
  v_order public.collector_marketplace_orders%rowtype;
  v_destination text := rtrim(p_shipping_country::text);
begin
  if p_quantity < 1 or p_quantity > 10000 or length(coalesce(p_shipping_address_ciphertext,'')) < 32
     or length(p_shipping_address_ciphertext) > 32768 then
    raise exception 'invalid_marketplace_order';
  end if;
  if exists(select 1 from public.collector_marketplace_orders where request_id=p_request_id) then
    select * into v_order from public.collector_marketplace_orders where request_id=p_request_id;
    if v_order.buyer_id <> p_buyer_id or v_order.listing_id <> p_listing_id then raise exception 'request_id_reused'; end if;
    return jsonb_build_object('created',true,'duplicate',true,'order_id',v_order.order_id,
      'gross_amount_minor',v_order.gross_amount_minor,'currency',v_order.currency,
      'commission_minor',v_order.commission_minor,'shipping_amount_minor',v_order.shipping_amount_minor);
  end if;
  select * into v_listing from public.collector_marketplace_listings
    where listing_id=p_listing_id for update;
  if not found or v_listing.status <> 'active' then raise exception 'listing_unavailable'; end if;
  if v_listing.seller_id=p_buyer_id then raise exception 'self_purchase_not_allowed'; end if;
  if v_listing.quantity < p_quantity then raise exception 'insufficient_listing_quantity'; end if;
  if v_listing.currency <> p_currency or not (p_shipping_country = any(v_listing.ships_to)) then
    raise exception 'shipping_market_not_supported';
  end if;
  if not (v_listing.shipping_rates ? v_destination) then raise exception 'shipping_rate_missing'; end if;
  begin
    v_shipping_amount := (v_listing.shipping_rates->>v_destination)::bigint;
  exception when others then
    raise exception 'shipping_rate_invalid';
  end;
  if v_shipping_amount < 0 or v_shipping_amount > 1000000000000 then raise exception 'shipping_rate_invalid'; end if;
  v_item_amount := v_listing.price_minor * p_quantity;
  if v_item_amount > 9007199254740991 - v_shipping_amount then raise exception 'order_amount_too_large'; end if;
  v_commission := (v_item_amount * 200 + 5000) / 10000;
  insert into public.collector_marketplace_orders(
    request_id,listing_id,buyer_id,seller_id,listing_title_snapshot,collection_entity_id,collection_entity_name_snapshot,
    collection_location_id,collection_location_name_snapshot,collection_domain,quantity,
    item_amount_minor,shipping_amount_minor,gross_amount_minor,commission_bps,
    commission_minor,currency,shipping_country,shipping_address_ciphertext,sale_characteristics,status
  ) values (
    p_request_id,p_listing_id,p_buyer_id,v_listing.seller_id,v_listing.title,v_listing.collection_entity_id,
    v_listing.collection_entity_name_snapshot,v_listing.collection_location_id,v_listing.collection_location_name_snapshot,v_listing.collection_domain,p_quantity,
    v_item_amount,v_shipping_amount,v_item_amount+v_shipping_amount,200,
    v_commission,p_currency,p_shipping_country,p_shipping_address_ciphertext,v_listing.sale_characteristics,'awaiting_payment'
  ) returning * into v_order;
  update public.collector_marketplace_listings set quantity=quantity-p_quantity,
    status=case when quantity-p_quantity=0 then 'sold' else status end,updated_at=now()
    where listing_id=p_listing_id;
  return jsonb_build_object('created',true,'duplicate',false,'order_id',v_order.order_id,
    'gross_amount_minor',v_order.gross_amount_minor,'currency',v_order.currency,
    'commission_minor',v_order.commission_minor,'shipping_amount_minor',v_order.shipping_amount_minor);
end;
$$;

revoke all on function public.collector_marketplace_reserve_order(uuid,uuid,uuid,integer,char,char,text) from public, anon, authenticated;
grant execute on function public.collector_marketplace_reserve_order(uuid,uuid,uuid,integer,char,char,text) to service_role;
