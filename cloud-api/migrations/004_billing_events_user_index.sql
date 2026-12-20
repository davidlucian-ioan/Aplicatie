-- Supports account-scoped billing event lookup without exposing the table to client roles.
create index if not exists collector_billing_events_user_id_idx
  on public.collector_billing_events(user_id);
