-- ============================================================================
-- MIST & TURF — PAYSTACK PAYMENT MIGRATION (Idempotent)
-- Paste into Supabase SQL Editor and click RUN.
-- ============================================================================

alter table public.orders add column if not exists paystack_reference text unique;
alter table public.orders add column if not exists payment_verified_at timestamptz;

create table if not exists public.payment_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'paystack',
  provider_event_id text not null unique,
  event_type text not null,
  payment_reference text not null,
  processed_at timestamptz not null default now(),
  payload_summary jsonb not null default '{}'::jsonb
);

alter table public.payment_events enable row level security;

drop policy if exists "Admins can view payment events" on public.payment_events;
create policy "Admins can view payment events"
  on public.payment_events
  for select
  to authenticated
  using (public.is_admin());
