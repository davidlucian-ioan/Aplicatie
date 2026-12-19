-- Cloud API reads only entitlement and per-user budget state directly.
-- Global usage and billing event mutations remain behind privileged RPCs.
grant select on table public.collector_entitlements, public.collector_ai_budgets to service_role;
