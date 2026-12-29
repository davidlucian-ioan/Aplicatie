-- Collector global AI spend cap and per-model cost attribution.
-- Apply after 001_billing_and_ai_usage.sql. Existing usage is backfilled into the global ledger.
create table if not exists public.collector_ai_global_budgets (
  period_start date primary key,
  period_end date not null,
  budget_microusd bigint not null check (budget_microusd >= 0),
  used_microusd bigint not null default 0 check (used_microusd >= 0),
  reserved_microusd bigint not null default 0 check (reserved_microusd >= 0),
  updated_at timestamptz not null default now(),
  check (period_end > period_start)
);
alter table public.collector_ai_usage
  add column if not exists operation text not null default 'interpret',
  add column if not exists global_budget_microusd bigint;
-- Preserve this month's spend when enabling the global cap on an existing installation.
-- The max-bigint budget is a temporary sentinel: the first new reservation clamps it to
-- the configured global cap via the trigger below. Mark legacy rows so their later settlement
-- (or stale-reservation cleanup) also updates the global ledger.
lock table public.collector_ai_usage in share row exclusive mode;
update public.collector_ai_usage
  set global_budget_microusd=9223372036854775807
  where global_budget_microusd is null;
insert into public.collector_ai_global_budgets(
  period_start,period_end,budget_microusd,used_microusd,reserved_microusd
)
select period_start,(period_start + interval '1 month')::date,9223372036854775807,
  coalesce(sum(case when status<>'reserved' then actual_microusd else 0 end),0)::bigint,
  coalesce(sum(case when status='reserved' then reserved_microusd else 0 end),0)::bigint
from public.collector_ai_usage
group by period_start
on conflict(period_start) do nothing;

create or replace function public.collector_sync_global_ai_usage()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_start date;
  v_budget bigint;
begin
  if tg_op = 'INSERT' and new.global_budget_microusd is not null then
    insert into public.collector_ai_global_budgets(period_start,period_end,budget_microusd)
      values(new.period_start,(new.period_start + interval '1 month')::date,new.global_budget_microusd)
      on conflict(period_start) do update set
        budget_microusd=least(public.collector_ai_global_budgets.budget_microusd,excluded.budget_microusd),
        updated_at=now();
    select budget_microusd into v_budget from public.collector_ai_global_budgets
      where period_start=new.period_start for update;
    if (select used_microusd + reserved_microusd from public.collector_ai_global_budgets where period_start=new.period_start)
       + new.reserved_microusd > v_budget then
      raise exception 'global_ai_budget_exceeded';
    end if;
    update public.collector_ai_global_budgets set
      reserved_microusd=reserved_microusd+new.reserved_microusd,updated_at=now()
      where period_start=new.period_start;
  elsif tg_op = 'UPDATE' and old.status='reserved' and new.status<>'reserved'
        and old.global_budget_microusd is not null then
    update public.collector_ai_global_budgets set
      reserved_microusd=greatest(0,reserved_microusd-old.reserved_microusd),
      used_microusd=used_microusd+new.actual_microusd,updated_at=now()
      where period_start=old.period_start;
  end if;
  return new;
end;
$$;
drop trigger if exists collector_ai_usage_global_budget on public.collector_ai_usage;
create trigger collector_ai_usage_global_budget
  after insert or update of status on public.collector_ai_usage
  for each row execute function public.collector_sync_global_ai_usage();

create or replace function public.collector_reserve_ai_usage_v2(
  p_user_id uuid, p_request_id uuid, p_period_start date, p_period_end date,
  p_budget_microusd bigint, p_reserve_microusd bigint,
  p_global_budget_microusd bigint, p_operation text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_entitlement public.collector_entitlements%rowtype;
  v_budget public.collector_ai_budgets%rowtype;
  v_stale_reserved bigint := 0;
begin
  if p_budget_microusd < 0 or p_reserve_microusd <= 0 or p_global_budget_microusd <= 0
     or p_period_end <= p_period_start or p_operation not in ('interpret','transcribe','vision','vision_compare') then
    raise exception 'invalid_usage_budget';
  end if;
  select * into v_entitlement from public.collector_entitlements where user_id=p_user_id for share;
  if not found or v_entitlement.entitlement<>'pro' or not v_entitlement.is_active
     or (v_entitlement.expires_at is not null and v_entitlement.expires_at<=now()) then
    return jsonb_build_object('allowed',false,'reason','subscription_required');
  end if;
  insert into public.collector_ai_budgets(user_id,period_start,period_end,budget_microusd)
    values(p_user_id,p_period_start,p_period_end,p_budget_microusd) on conflict(user_id,period_start) do nothing;
  select * into v_budget from public.collector_ai_budgets
    where user_id=p_user_id and period_start=p_period_start for update;
  update public.collector_ai_budgets set budget_microusd=least(budget_microusd,p_budget_microusd),updated_at=now()
    where user_id=p_user_id and period_start=p_period_start;
  select * into v_budget from public.collector_ai_budgets
    where user_id=p_user_id and period_start=p_period_start;
  select coalesce(sum(reserved_microusd),0) into v_stale_reserved
    from public.collector_ai_usage where user_id=p_user_id and period_start=p_period_start
      and status='reserved' and created_at<now()-interval '10 minutes';
  if v_stale_reserved>0 then
    update public.collector_ai_usage set actual_microusd=reserved_microusd,status='failed',settled_at=now()
      where user_id=p_user_id and period_start=p_period_start and status='reserved'
        and created_at<now()-interval '10 minutes';
    update public.collector_ai_budgets set reserved_microusd=greatest(0,reserved_microusd-v_stale_reserved),
      used_microusd=used_microusd+v_stale_reserved,updated_at=now()
      where user_id=p_user_id and period_start=p_period_start;
    v_budget.reserved_microusd:=greatest(0,v_budget.reserved_microusd-v_stale_reserved);
    v_budget.used_microusd:=v_budget.used_microusd+v_stale_reserved;
  end if;
  if exists(select 1 from public.collector_ai_usage where request_id=p_request_id) then
    return jsonb_build_object('allowed',false,'reason','duplicate_request');
  end if;
  if v_budget.used_microusd+v_budget.reserved_microusd+p_reserve_microusd>v_budget.budget_microusd then
    return jsonb_build_object('allowed',false,'reason','monthly_budget_exceeded',
      'used_microusd',v_budget.used_microusd,'reserved_microusd',v_budget.reserved_microusd,
      'budget_microusd',v_budget.budget_microusd);
  end if;
  begin
    insert into public.collector_ai_usage(request_id,user_id,period_start,reserved_microusd,status,
      operation,global_budget_microusd)
      values(p_request_id,p_user_id,p_period_start,p_reserve_microusd,'reserved',p_operation,p_global_budget_microusd);
  exception when others then
    if sqlerrm='global_ai_budget_exceeded' then
      return jsonb_build_object('allowed',false,'reason','global_monthly_budget_exceeded');
    end if;
    raise;
  end;
  update public.collector_ai_budgets set reserved_microusd=reserved_microusd+p_reserve_microusd,updated_at=now()
    where user_id=p_user_id and period_start=p_period_start;
  return jsonb_build_object('allowed',true,'budget_microusd',v_budget.budget_microusd,
    'used_microusd',v_budget.used_microusd,'reserved_microusd',v_budget.reserved_microusd+p_reserve_microusd);
end;
$$;
revoke all on function public.collector_reserve_ai_usage_v2(uuid,uuid,date,date,bigint,bigint,bigint,text) from public,anon,authenticated;
grant execute on function public.collector_reserve_ai_usage_v2(uuid,uuid,date,date,bigint,bigint,bigint,text) to service_role;
alter table public.collector_ai_global_budgets enable row level security;
revoke all on public.collector_ai_global_budgets from anon,authenticated;

revoke all on function public.collector_sync_global_ai_usage() from public,anon,authenticated;
revoke all on function public.collector_reserve_ai_usage(uuid,uuid,date,date,bigint,bigint) from public,anon,authenticated,service_role;
