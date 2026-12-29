-- Redact shipping addresses before an auth user is removed. Keep transaction
-- records for accounting while preventing deletion during an unresolved order.
create or replace function public.collector_marketplace_prepare_account_deletion(
  p_user_id uuid, p_redacted_address_ciphertext text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_open_orders integer;
  v_redacted_orders integer;
begin
  if p_user_id is null or length(coalesce(p_redacted_address_ciphertext, '')) < 32
     or length(p_redacted_address_ciphertext) > 32768 then
    raise exception 'Invalid account deletion request.' using errcode = '22023';
  end if;

  -- Lock all matching rows so concurrent status changes cannot be lost while
  -- checking whether deletion would interrupt fulfillment or a dispute.
  perform 1 from public.collector_marketplace_orders
    where buyer_id = p_user_id or seller_id = p_user_id for update;

  select count(*) into v_open_orders
    from public.collector_marketplace_orders
    where (buyer_id = p_user_id or seller_id = p_user_id)
      and status in ('awaiting_payment','paid','shipped','delivered',
                     'payout_pending','refund_pending','disputed','manual_review');
  if v_open_orders > 0 then
    return jsonb_build_object('deletable', false, 'open_orders', v_open_orders);
  end if;

  update public.collector_marketplace_orders
    set shipping_address_ciphertext = p_redacted_address_ciphertext,
        updated_at = now()
    where (buyer_id = p_user_id or seller_id = p_user_id)
      and shipping_address_ciphertext <> p_redacted_address_ciphertext;
  get diagnostics v_redacted_orders = row_count;
  return jsonb_build_object('deletable', true, 'redacted_orders', v_redacted_orders);
end;
$$;

revoke all on function public.collector_marketplace_prepare_account_deletion(uuid,text) from public, anon, authenticated;
grant execute on function public.collector_marketplace_prepare_account_deletion(uuid,text) to service_role;
