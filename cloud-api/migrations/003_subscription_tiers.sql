-- Collector paid tiers and server-authoritative per-tier AI cost allowances.
-- Apply after 001_billing_and_ai_usage.sql and 002_global_ai_budget_and_pricing.sql.
-- Tier prices are product metadata; these budgets are internal cost allowances, not retail prices.
alter table public.collector_entitlements
  add column if not exists plan_tier text;
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname='collector_entitlements_plan_tier_check'
      and conrelid='public.collector_entitlements'::regclass
  ) then
    alter table public.collector_entitlements
      add constraint collector_entitlements_plan_tier_check
      check (plan_tier is null or plan_tier in ('small','medium','large'));
  end if;
end;
$$;

-- Replace the RevenueCat RPC with a tier-aware signature. Product IDs are mapped
-- by the server through explicit allowlists before this function is called.
drop function if exists public.collector_apply_revenuecat_event(text,uuid,text,text,text,timestamptz,timestamptz,boolean,text);
create or replace function public.collector_apply_revenuecat_event(
  p_event_id text, p_user_id uuid, p_event_type text, p_product_id text,
  p_store text, p_expires_at timestamptz, p_event_timestamp timestamptz,
  p_is_pro_product boolean, p_cancel_reason text, p_plan_tier text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_active boolean;
  v_user_id uuid;
begin
  if coalesce(length(trim(p_event_id)),0)=0 or coalesce(length(trim(p_event_type)),0)=0
     or (p_plan_tier is not null and p_plan_tier not in ('small','medium','large')) then
    raise exception 'invalid_revenuecat_event';
  end if;
  select id into v_user_id from auth.users where id=p_user_id;
  insert into public.collector_billing_events(event_id,user_id,event_type,product_id,event_timestamp)
    values(p_event_id,v_user_id,p_event_type,p_product_id,coalesce(p_event_timestamp,now()))
    on conflict(event_id) do nothing;
  if not found then return jsonb_build_object('processed',true,'duplicate',true); end if;
  if v_user_id is null or not coalesce(p_is_pro_product,false) then
    return jsonb_build_object('processed',true,'ignored',true);
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text,0));
  if exists(select 1 from public.collector_entitlements where user_id=v_user_id
      and updated_at > coalesce(p_event_timestamp,now())) then
    return jsonb_build_object('processed',true,'stale',true);
  end if;
  if p_event_type in ('INITIAL_PURCHASE','RENEWAL','PRODUCT_CHANGE','UNCANCELLATION','TEMPORARY_ENTITLEMENT_GRANT','SUBSCRIPTION_EXTENDED','REFUND_REVERSED') then
    v_active := p_expires_at is null or p_expires_at > now();
  elsif p_event_type = 'CANCELLATION' and p_cancel_reason = 'CUSTOMER_SUPPORT' then
    v_active := false;
  elsif p_event_type in ('CANCELLATION','BILLING_ISSUE','SUBSCRIPTION_PAUSED') then
    v_active := p_expires_at is not null and p_expires_at > now();
  elsif p_event_type in ('EXPIRATION','REFUND') then
    v_active := false;
  else
    return jsonb_build_object('processed',true,'ignored',true);
  end if;
  insert into public.collector_entitlements(user_id,entitlement,plan_tier,product_id,store,is_active,expires_at,updated_at)
    values(v_user_id,case when v_active then 'pro' else 'free' end,
      case when v_active then p_plan_tier else null end,p_product_id,p_store,v_active,p_expires_at,coalesce(p_event_timestamp,now()))
    on conflict(user_id) do update set entitlement=excluded.entitlement,
      plan_tier=excluded.plan_tier,product_id=excluded.product_id,store=excluded.store,
      is_active=excluded.is_active,expires_at=excluded.expires_at,updated_at=excluded.updated_at;
  return jsonb_build_object('processed',true,'active',v_active,'plan_tier',case when v_active then p_plan_tier else null end);
end;
$$;
revoke all on function public.collector_apply_revenuecat_event(text,uuid,text,text,text,timestamptz,timestamptz,boolean,text,text) from public,anon,authenticated;
grant execute on function public.collector_apply_revenuecat_event(text,uuid,text,text,text,timestamptz,timestamptz,boolean,text,text) to service_role;

-- The wrapper selects the allowance from the tier stored with the entitlement
-- inside the database transaction. A missing tier allowance fails closed.
drop function if exists public.collector_reserve_ai_usage_v3(uuid,uuid,date,date,bigint,bigint,bigint,bigint,bigint,bigint,text);
create or replace function public.collector_reserve_ai_usage_v3(
  p_user_id uuid, p_request_id uuid, p_period_start date, p_period_end date,
  p_legacy_budget_microusd bigint, p_small_budget_microusd bigint,
  p_medium_budget_microusd bigint, p_large_budget_microusd bigint,
  p_reserve_microusd bigint, p_global_budget_microusd bigint, p_operation text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_tier text;
  v_budget bigint;
begin
  select plan_tier into v_tier from public.collector_entitlements where user_id=p_user_id for share;
  if not found then
    v_budget := p_legacy_budget_microusd;
  elsif v_tier='small' then
    v_budget := p_small_budget_microusd;
  elsif v_tier='medium' then
    v_budget := p_medium_budget_microusd;
  elsif v_tier='large' then
    v_budget := p_large_budget_microusd;
  else
    v_budget := p_legacy_budget_microusd;
  end if;
  if v_budget is null or v_budget<=0 then
    return jsonb_build_object('allowed',false,'reason','plan_budget_not_configured','plan_tier',v_tier);
  end if;
  return public.collector_reserve_ai_usage_v2(
    p_user_id,p_request_id,p_period_start,p_period_end,v_budget,
    p_reserve_microusd,p_global_budget_microusd,p_operation
  );
end;
$$;
revoke all on function public.collector_reserve_ai_usage_v3(uuid,uuid,date,date,bigint,bigint,bigint,bigint,bigint,bigint,text) from public,anon,authenticated;
grant execute on function public.collector_reserve_ai_usage_v3(uuid,uuid,date,date,bigint,bigint,bigint,bigint,bigint,bigint,text) to service_role;
