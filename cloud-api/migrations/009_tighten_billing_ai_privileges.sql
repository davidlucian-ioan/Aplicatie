-- Tighten Collector billing/AI database access after live privilege audit.
-- Client roles receive no direct table access; Cloud API reads only entitlement and
-- per-user budget state. Mutations remain behind SECURITY DEFINER RPCs.
revoke all on table
  public.collector_entitlements,
  public.collector_ai_budgets,
  public.collector_ai_usage,
  public.collector_billing_events,
  public.collector_ai_global_budgets
from service_role;

grant select on table
  public.collector_entitlements,
  public.collector_ai_budgets
to service_role;

revoke all on function public.collector_apply_revenuecat_event(
  text, uuid, text, text, text, timestamptz, timestamptz, boolean, text, text
) from public, anon, authenticated;
grant execute on function public.collector_apply_revenuecat_event(
  text, uuid, text, text, text, timestamptz, timestamptz, boolean, text, text
) to service_role;

revoke all on function public.collector_reserve_ai_usage_v2(
  uuid, uuid, date, date, bigint, bigint, bigint, text
) from public, anon, authenticated;
grant execute on function public.collector_reserve_ai_usage_v2(
  uuid, uuid, date, date, bigint, bigint, bigint, text
) to service_role;

revoke all on function public.collector_reserve_ai_usage_v3(
  uuid, uuid, date, date, bigint, bigint, bigint, bigint, bigint, bigint, text
) from public, anon, authenticated;
grant execute on function public.collector_reserve_ai_usage_v3(
  uuid, uuid, date, date, bigint, bigint, bigint, bigint, bigint, bigint, text
) to service_role;

revoke all on function public.collector_settle_ai_usage(
  uuid, uuid, bigint, integer, integer, text, boolean
) from public, anon, authenticated;
grant execute on function public.collector_settle_ai_usage(
  uuid, uuid, bigint, integer, integer, text, boolean
) to service_role;

-- The old v1 reservation RPC is intentionally not callable by service_role;
-- Cloud API uses the tier-aware v3 entry point.
revoke all on function public.collector_reserve_ai_usage(
  uuid, uuid, date, date, bigint, bigint
) from public, anon, authenticated, service_role;
