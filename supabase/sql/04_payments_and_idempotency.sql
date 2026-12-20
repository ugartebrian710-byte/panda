-- 04_payments_and_idempotency.sql
-- Paystack ledger + idempotent webhook processing RPC.

create table if not exists public.payment_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'paystack',
  provider_event_id text not null unique,
  event_type text not null,
  payment_reference text not null,
  processed_at timestamptz not null default now(),
  payload_summary jsonb not null default '{}'::jsonb
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  order_ref text not null,
  provider text not null default 'paystack',
  payment_reference text not null unique,
  amount_minor integer not null check (amount_minor >= 0),
  currency text not null default 'USD' check (currency = 'USD'),
  channel text,
  status public.payment_status not null default 'initialized',
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_payments_order_id on public.payments (order_id);

-- Atomic, idempotent webhook verification handler
create or replace function public.record_verified_paystack_payment(
  p_provider_event_id text,
  p_event_type text,
  p_payment_reference text,
  p_amount_minor integer,
  p_currency text,
  p_channel text,
  p_payload_summary jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_event_inserted integer;
begin
  insert into public.payment_events (
    provider, provider_event_id, event_type, payment_reference, payload_summary
  )
  values (
    'paystack', p_provider_event_id, p_event_type, p_payment_reference, coalesce(p_payload_summary, '{}'::jsonb)
  )
  on conflict (provider_event_id) do nothing;

  get diagnostics v_event_inserted = row_count;
  if v_event_inserted = 0 then
    return jsonb_build_object('status', 'duplicate', 'transitioned', false);
  end if;

  select * into v_order
  from public.orders
  where paystack_reference = p_payment_reference
  for update;

  if not found then
    return jsonb_build_object('status', 'order_not_found', 'transitioned', false);
  end if;

  if p_event_type = 'charge.success' then
    if p_amount_minor < v_order.amount_charged_minor
       or upper(p_currency) <> upper(v_order.currency_charged) then
      return jsonb_build_object('status', 'amount_mismatch', 'transitioned', false);
    end if;

    update public.payments
    set status = 'verified', channel = p_channel, verified_at = now(), updated_at = now()
    where payment_reference = p_payment_reference;

    if v_order.status = 'pending_payment' then
      update public.orders
      set status = 'paid_queued', payment_verified_at = now(), updated_at = now()
      where id = v_order.id;

      return jsonb_build_object(
        'status', 'verified', 'transitioned', true,
        'order_id', v_order.id, 'order_ref', v_order.order_ref
      );
    end if;
    return jsonb_build_object('status', 'already_paid', 'transitioned', false, 'order_ref', v_order.order_ref);
  end if;

  return jsonb_build_object('status', 'ignored', 'transitioned', false, 'order_ref', v_order.order_ref);
end;
$$;
