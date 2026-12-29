-- Shared marketplace for physical collection items. This migration is not production-applied.
-- Service-role API owns all reads and writes; clients never receive direct table access.
create table if not exists public.collector_marketplace_sellers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  stripe_account_id text unique,
  country_code char(2) not null check (country_code ~ '^[A-Z]{2}$'),
  charges_enabled boolean not null default false,
  payouts_enabled boolean not null default false,
  details_submitted boolean not null default false,
  onboarding_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.collector_marketplace_listings (
  listing_id uuid primary key default gen_random_uuid(),
  seller_id uuid references auth.users(id) on delete cascade,
  seller_display_name text not null check (length(trim(seller_display_name)) between 1 and 100),
  collection_entity_id text not null check (length(trim(collection_entity_id)) between 1 and 120),
  collection_entity_name_snapshot text not null check (length(trim(collection_entity_name_snapshot)) between 1 and 120),
  collection_domain text check (collection_domain is null or collection_domain in (
    'coins_currency','stamps_postal','trading_cards','toys_figures','comics_manga','books_manuscripts',
    'art_decorative','antiques_vintage','sports_memorabilia','watches_jewelry','fashion_sneakers',
    'music_media','models_miniatures','plants_botanical','aquatic_life','minerals_fossils','other'
  )),
  collection_location_id text,
  collection_location_name_snapshot text not null default '',
  title text not null check (length(trim(title)) between 1 and 120),
  description text not null default '' check (length(description) <= 5000),
  category text not null check (length(trim(category)) between 1 and 80),
  item_condition text not null check (item_condition in ('new','like_new','good','fair','for_parts')),
  price_minor bigint not null check (price_minor between 1 and 1000000000000),
  shipping_minor bigint not null default 0 check (shipping_minor between 0 and 1000000000000),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  seller_country char(2) not null check (seller_country ~ '^[A-Z]{2}$'),
  ships_to char(2)[] not null default '{}',
  quantity integer not null default 1 check (quantity between 1 and 10000),
  local_stock_reserved_quantity integer not null default 0 check (local_stock_reserved_quantity between 0 and 10000),
  local_stock_reservation_intent_key text,
  photo_storage_paths text[] not null default '{}',
  public_history_snapshot jsonb not null default '[]'::jsonb check (jsonb_typeof(public_history_snapshot)='array' and jsonb_array_length(public_history_snapshot)<=50),
  status text not null default 'draft' check (status in ('draft','active','paused','sold','removed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (cardinality(ships_to) <= 100),
  check (cardinality(photo_storage_paths) <= 8)
);
create index if not exists collector_marketplace_listings_browse_idx
  on public.collector_marketplace_listings(status, currency, seller_country, created_at desc);
create index if not exists collector_marketplace_listings_seller_idx
  on public.collector_marketplace_listings(seller_id, status, updated_at desc);
-- A local collection balance has no cross-device sync today; allow only one
-- non-removed listing per seller/entity/location to prevent duplicate offers.
create unique index if not exists collector_marketplace_one_listing_per_local_balance_idx
  on public.collector_marketplace_listings(seller_id, collection_entity_id, coalesce(collection_location_id, ''))
  where status <> 'removed';

create table if not exists public.collector_marketplace_orders (
  order_id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique,
  listing_id uuid references public.collector_marketplace_listings(listing_id) on delete set null,
  buyer_id uuid references auth.users(id) on delete set null,
  seller_id uuid references auth.users(id) on delete set null,
  listing_title_snapshot text not null,
  collection_entity_id text not null,
  collection_entity_name_snapshot text not null,
  collection_location_id text,
  collection_location_name_snapshot text not null default '',
  quantity integer not null check (quantity between 1 and 10000),
  item_amount_minor bigint not null check (item_amount_minor > 0),
  shipping_amount_minor bigint not null check (shipping_amount_minor >= 0),
  gross_amount_minor bigint not null check (gross_amount_minor > 0),
  commission_bps integer not null default 200 check (commission_bps = 200),
  commission_minor bigint not null check (commission_minor >= 0),
  processor_fee_minor bigint check (processor_fee_minor is null or processor_fee_minor >= 0),
  seller_net_minor bigint check (seller_net_minor is null or seller_net_minor >= 0),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  shipping_country char(2) not null check (shipping_country ~ '^[A-Z]{2}$'),
  shipping_address_ciphertext text not null,
  status text not null default 'awaiting_payment' check (status in (
    'awaiting_payment','paid','shipped','delivered','payout_pending','paid_out',
    'cancelled','refund_pending','refunded','disputed','manual_review'
  )),
  stripe_payment_intent_id text unique,
  stripe_charge_id text unique,
  stripe_transfer_id text unique,
  tracking_carrier text,
  tracking_reference text,
  paid_at timestamptz,
  shipped_at timestamptz,
  delivered_at timestamptz,
  buyer_confirmed_at timestamptz,
  paid_out_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (length(coalesce(tracking_carrier,'')) <= 80),
  check (length(coalesce(tracking_reference,'')) <= 200)
);
create index if not exists collector_marketplace_orders_buyer_idx
  on public.collector_marketplace_orders(buyer_id, created_at desc);
create index if not exists collector_marketplace_orders_seller_idx
  on public.collector_marketplace_orders(seller_id, created_at desc);
create index if not exists collector_marketplace_orders_status_idx
  on public.collector_marketplace_orders(status, updated_at);

create table if not exists public.collector_marketplace_events (
  event_id text primary key,
  order_id uuid references public.collector_marketplace_orders(order_id) on delete set null,
  event_type text not null,
  occurred_at timestamptz not null default now(),
  payload jsonb not null default '{}'::jsonb
);

create or replace function public.collector_marketplace_reserve_order(
  p_request_id uuid, p_listing_id uuid, p_buyer_id uuid, p_quantity integer,
  p_shipping_country char(2), p_currency char(3), p_shipping_address_ciphertext text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_listing public.collector_marketplace_listings%rowtype;
  v_item_amount bigint;
  v_commission bigint;
  v_order public.collector_marketplace_orders%rowtype;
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
      'commission_minor',v_order.commission_minor);
  end if;
  select * into v_listing from public.collector_marketplace_listings
    where listing_id=p_listing_id for update;
  if not found or v_listing.status <> 'active' then raise exception 'listing_unavailable'; end if;
  if v_listing.seller_id=p_buyer_id then raise exception 'self_purchase_not_allowed'; end if;
  if v_listing.quantity < p_quantity then raise exception 'insufficient_listing_quantity'; end if;
  if v_listing.currency <> p_currency or not (p_shipping_country = any(v_listing.ships_to)) then
    raise exception 'shipping_market_not_supported';
  end if;
  v_item_amount := v_listing.price_minor * p_quantity;
  v_commission := (v_item_amount * 200 + 5000) / 10000;
  insert into public.collector_marketplace_orders(
    request_id,listing_id,buyer_id,seller_id,listing_title_snapshot,collection_entity_id,collection_entity_name_snapshot,
    collection_location_id,collection_location_name_snapshot,quantity,
    item_amount_minor,shipping_amount_minor,gross_amount_minor,commission_bps,
    commission_minor,currency,shipping_country,shipping_address_ciphertext,status
  ) values (
    p_request_id,p_listing_id,p_buyer_id,v_listing.seller_id,v_listing.title,v_listing.collection_entity_id,
    v_listing.collection_entity_name_snapshot,v_listing.collection_location_id,v_listing.collection_location_name_snapshot,p_quantity,
    v_item_amount,v_listing.shipping_minor,v_item_amount+v_listing.shipping_minor,200,
    v_commission,p_currency,p_shipping_country,p_shipping_address_ciphertext,'awaiting_payment'
  ) returning * into v_order;
  update public.collector_marketplace_listings set quantity=quantity-p_quantity,
    status=case when quantity-p_quantity=0 then 'sold' else status end,updated_at=now()
    where listing_id=p_listing_id;
  return jsonb_build_object('created',true,'duplicate',false,'order_id',v_order.order_id,
    'gross_amount_minor',v_order.gross_amount_minor,'currency',v_order.currency,
    'commission_minor',v_order.commission_minor);
end;
$$;

create or replace function public.collector_marketplace_publish_listing(p_listing_id uuid, p_seller_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_listing public.collector_marketplace_listings%rowtype;
begin
  select * into v_listing from public.collector_marketplace_listings where listing_id=p_listing_id for update;
  if not found or v_listing.seller_id<>p_seller_id then return jsonb_build_object('published',false,'reason','listing_not_found'); end if;
  if v_listing.status='active' then return jsonb_build_object('published',true,'duplicate',true); end if;
  if v_listing.status<>'draft' or v_listing.quantity<1 or v_listing.local_stock_reserved_quantity<>v_listing.quantity
     or length(coalesce(v_listing.local_stock_reservation_intent_key,''))=0 then
    return jsonb_build_object('published',false,'reason','local_inventory_not_reserved');
  end if;
  update public.collector_marketplace_listings set status='active',updated_at=now() where listing_id=p_listing_id;
  return jsonb_build_object('published',true,'duplicate',false);
end;
$$;

create or replace function public.collector_marketplace_confirm_local_reservation(
  p_listing_id uuid, p_seller_id uuid, p_quantity integer, p_intent_key text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_listing public.collector_marketplace_listings%rowtype;
begin
  select * into v_listing from public.collector_marketplace_listings where listing_id=p_listing_id for update;
  if not found or v_listing.seller_id<>p_seller_id then return jsonb_build_object('confirmed',false,'reason','listing_not_found'); end if;
  if v_listing.status<>'draft' or p_quantity<>v_listing.quantity or p_quantity<1 or length(coalesce(p_intent_key,''))>160 or length(coalesce(p_intent_key,''))<1 then
    return jsonb_build_object('confirmed',false,'reason','reservation_mismatch');
  end if;
  if v_listing.local_stock_reserved_quantity>0 then
    if v_listing.local_stock_reserved_quantity<>p_quantity or v_listing.local_stock_reservation_intent_key<>p_intent_key then
      return jsonb_build_object('confirmed',false,'reason','reservation_already_recorded');
    end if;
    return jsonb_build_object('confirmed',true,'duplicate',true);
  end if;
  update public.collector_marketplace_listings set local_stock_reserved_quantity=p_quantity,
    local_stock_reservation_intent_key=p_intent_key,updated_at=now() where listing_id=p_listing_id;
  return jsonb_build_object('confirmed',true,'duplicate',false);
end;
$$;

create or replace function public.collector_marketplace_unpublish_listing(p_listing_id uuid, p_seller_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_listing public.collector_marketplace_listings%rowtype;
begin
  select * into v_listing from public.collector_marketplace_listings where listing_id=p_listing_id for update;
  if not found or v_listing.seller_id<>p_seller_id then return jsonb_build_object('unpublished',false,'reason','listing_not_found'); end if;
  if exists(select 1 from public.collector_marketplace_orders where listing_id=p_listing_id and status='awaiting_payment') then
    return jsonb_build_object('unpublished',false,'reason','pending_orders');
  end if;
  if v_listing.status in ('active','paused','draft') then
    update public.collector_marketplace_listings set status='removed',updated_at=now() where listing_id=p_listing_id;
    return jsonb_build_object('unpublished',true,'duplicate',false,'remaining_quantity',v_listing.quantity,
      'collection_entity_id',v_listing.collection_entity_id,'collection_location_id',v_listing.collection_location_id,
      'listing_id',v_listing.listing_id);
  end if;
  if v_listing.status='removed' then return jsonb_build_object('unpublished',true,'duplicate',true,
    'remaining_quantity',v_listing.quantity,'collection_entity_id',v_listing.collection_entity_id,
    'collection_location_id',v_listing.collection_location_id,'listing_id',v_listing.listing_id); end if;
  return jsonb_build_object('unpublished',false,'reason','listing_not_active');
end;
$$;

create or replace function public.collector_marketplace_cancel_unpaid_order(p_order_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_order public.collector_marketplace_orders%rowtype;
begin
  select * into v_order from public.collector_marketplace_orders where order_id=p_order_id for update;
  if not found then return jsonb_build_object('cancelled',false,'reason','order_not_found'); end if;
  if v_order.status='cancelled' then return jsonb_build_object('cancelled',true,'duplicate',true); end if;
  if v_order.status<>'awaiting_payment' or v_order.stripe_payment_intent_id is not null then
    return jsonb_build_object('cancelled',false,'reason','order_not_unpaid');
  end if;
  update public.collector_marketplace_orders set status='cancelled',updated_at=now() where order_id=p_order_id;
  if v_order.listing_id is not null then
    update public.collector_marketplace_listings set quantity=quantity+v_order.quantity,
      status=case when status='sold' then 'active' else status end,updated_at=now()
      where listing_id=v_order.listing_id and status in ('active','paused','sold');
  end if;
  insert into public.collector_marketplace_events(event_id,order_id,event_type,payload)
    values('cancel:'||p_order_id::text,p_order_id,'unpaid_order_cancelled',jsonb_build_object('reason',left(coalesce(p_reason,''),100)))
    on conflict(event_id) do nothing;
  return jsonb_build_object('cancelled',true,'duplicate',false);
end;
$$;

create or replace function public.collector_marketplace_mark_paid(
  p_order_id uuid, p_payment_intent_id text, p_charge_id text, p_processor_fee_minor bigint, p_event_id text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_order public.collector_marketplace_orders%rowtype; v_net bigint;
begin
  if p_processor_fee_minor < 0 or length(coalesce(p_event_id,''))=0 then raise exception 'invalid_marketplace_payment'; end if;
  insert into public.collector_marketplace_events(event_id,order_id,event_type)
    values(p_event_id,p_order_id,'payment_succeeded') on conflict(event_id) do nothing;
  if not found then return jsonb_build_object('paid',true,'duplicate',true); end if;
  select * into v_order from public.collector_marketplace_orders where order_id=p_order_id for update;
  if not found or v_order.stripe_payment_intent_id is not null and v_order.stripe_payment_intent_id<>p_payment_intent_id then
    raise exception 'marketplace_payment_order_mismatch';
  end if;
  if v_order.status='paid' then return jsonb_build_object('paid',true,'duplicate',true); end if;
  if v_order.status<>'awaiting_payment' then raise exception 'marketplace_order_not_payable'; end if;
  v_net := v_order.gross_amount_minor-v_order.commission_minor-p_processor_fee_minor;
  if v_net < 0 then
    update public.collector_marketplace_orders set status='manual_review',stripe_payment_intent_id=p_payment_intent_id,
      stripe_charge_id=p_charge_id,processor_fee_minor=p_processor_fee_minor,updated_at=now() where order_id=p_order_id;
    return jsonb_build_object('paid',false,'manual_review',true);
  end if;
  update public.collector_marketplace_orders set status='paid',stripe_payment_intent_id=p_payment_intent_id,
    stripe_charge_id=p_charge_id,processor_fee_minor=p_processor_fee_minor,seller_net_minor=v_net,
    paid_at=now(),updated_at=now() where order_id=p_order_id;
  return jsonb_build_object('paid',true,'duplicate',false,'seller_net_minor',v_net);
end;
$$;

create or replace function public.collector_marketplace_mark_shipped(
  p_order_id uuid, p_seller_id uuid, p_carrier text, p_tracking_reference text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_order public.collector_marketplace_orders%rowtype;
begin
  select * into v_order from public.collector_marketplace_orders where order_id=p_order_id for update;
  if not found or v_order.seller_id<>p_seller_id then return jsonb_build_object('updated',false,'reason','order_not_found'); end if;
  if v_order.status='shipped' then return jsonb_build_object('updated',true,'duplicate',true); end if;
  if v_order.status<>'paid' or length(trim(coalesce(p_carrier,'')))=0 or length(trim(coalesce(p_tracking_reference,'')))=0 then
    return jsonb_build_object('updated',false,'reason','order_not_ready_to_ship');
  end if;
  update public.collector_marketplace_orders set status='shipped',tracking_carrier=left(trim(p_carrier),80),
    tracking_reference=left(trim(p_tracking_reference),200),shipped_at=now(),updated_at=now() where order_id=p_order_id;
  return jsonb_build_object('updated',true,'duplicate',false);
end;
$$;

create or replace function public.collector_marketplace_confirm_delivery(p_order_id uuid, p_buyer_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_order public.collector_marketplace_orders%rowtype;
begin
  select * into v_order from public.collector_marketplace_orders where order_id=p_order_id for update;
  if not found or v_order.buyer_id<>p_buyer_id then return jsonb_build_object('confirmed',false,'reason','order_not_found'); end if;
  if v_order.status='paid_out' then
    return jsonb_build_object('confirmed',true,'duplicate',true,'paid_out',true,'seller_net_minor',v_order.seller_net_minor,
      'seller_id',v_order.seller_id,'currency',v_order.currency);
  end if;
  if v_order.status='payout_pending' then
    return jsonb_build_object('confirmed',true,'duplicate',true,'seller_net_minor',v_order.seller_net_minor,
      'seller_id',v_order.seller_id,'currency',v_order.currency);
  end if;
  if v_order.status<>'shipped' or v_order.seller_net_minor is null then return jsonb_build_object('confirmed',false,'reason','order_not_delivered_or_paid'); end if;
  update public.collector_marketplace_orders set status='payout_pending',delivered_at=now(),buyer_confirmed_at=now(),updated_at=now()
    where order_id=p_order_id;
  return jsonb_build_object('confirmed',true,'duplicate',false,'seller_net_minor',v_order.seller_net_minor,
    'seller_id',v_order.seller_id,'currency',v_order.currency);
end;
$$;

create or replace function public.collector_marketplace_mark_paid_out(p_order_id uuid, p_transfer_id text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_order public.collector_marketplace_orders%rowtype;
begin
  select * into v_order from public.collector_marketplace_orders where order_id=p_order_id for update;
  if not found then return jsonb_build_object('paid_out',false,'reason','order_not_found'); end if;
  if v_order.status='paid_out' then return jsonb_build_object('paid_out',true,'duplicate',true); end if;
  if v_order.status<>'payout_pending' or length(coalesce(p_transfer_id,''))=0 then raise exception 'marketplace_order_not_ready_for_payout'; end if;
  update public.collector_marketplace_orders set status='paid_out',stripe_transfer_id=p_transfer_id,paid_out_at=now(),updated_at=now()
    where order_id=p_order_id;
  return jsonb_build_object('paid_out',true,'duplicate',false);
end;
$$;

revoke all on function public.collector_marketplace_reserve_order(uuid,uuid,uuid,integer,char,char,text) from public, anon, authenticated;
revoke all on function public.collector_marketplace_publish_listing(uuid,uuid) from public, anon, authenticated;
revoke all on function public.collector_marketplace_confirm_local_reservation(uuid,uuid,integer,text) from public, anon, authenticated;
revoke all on function public.collector_marketplace_unpublish_listing(uuid,uuid) from public, anon, authenticated;
revoke all on function public.collector_marketplace_cancel_unpaid_order(uuid,text) from public, anon, authenticated;
revoke all on function public.collector_marketplace_mark_paid(uuid,text,text,bigint,text) from public, anon, authenticated;
revoke all on function public.collector_marketplace_mark_shipped(uuid,uuid,text,text) from public, anon, authenticated;
revoke all on function public.collector_marketplace_confirm_delivery(uuid,uuid) from public, anon, authenticated;
revoke all on function public.collector_marketplace_mark_paid_out(uuid,text) from public, anon, authenticated;
grant execute on function public.collector_marketplace_reserve_order(uuid,uuid,uuid,integer,char,char,text) to service_role;
grant execute on function public.collector_marketplace_publish_listing(uuid,uuid) to service_role;
grant execute on function public.collector_marketplace_confirm_local_reservation(uuid,uuid,integer,text) to service_role;
grant execute on function public.collector_marketplace_unpublish_listing(uuid,uuid) to service_role;
grant execute on function public.collector_marketplace_cancel_unpaid_order(uuid,text) to service_role;
grant execute on function public.collector_marketplace_mark_paid(uuid,text,text,bigint,text) to service_role;
grant execute on function public.collector_marketplace_mark_shipped(uuid,uuid,text,text) to service_role;
grant execute on function public.collector_marketplace_confirm_delivery(uuid,uuid) to service_role;
grant execute on function public.collector_marketplace_mark_paid_out(uuid,text) to service_role;

alter table public.collector_marketplace_sellers enable row level security;
alter table public.collector_marketplace_listings enable row level security;
alter table public.collector_marketplace_orders enable row level security;
alter table public.collector_marketplace_events enable row level security;
revoke all on public.collector_marketplace_sellers, public.collector_marketplace_listings,
  public.collector_marketplace_orders, public.collector_marketplace_events from anon, authenticated;
grant select, insert, update, delete on public.collector_marketplace_sellers,
  public.collector_marketplace_listings, public.collector_marketplace_orders,
  public.collector_marketplace_events to service_role;
