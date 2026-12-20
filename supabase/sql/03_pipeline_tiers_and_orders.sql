-- 03_pipeline_tiers_and_orders.sql
-- Pricing tiers and pipeline orders with PIPE-XXXXXX refs.

create table if not exists public.pipeline_tiers (
  id text primary key,
  name text not null,
  summary text not null,
  price_usd numeric(10, 2) not null check (price_usd >= 0),
  max_rows integer,
  turnaround_label text not null,
  features jsonb not null default '[]'::jsonb,
  is_custom boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_ref text not null unique check (order_ref ~ '^PIPE-[A-Z0-9]{6}$'),
  user_id uuid references auth.users (id) on delete set null,
  tier_id text not null references public.pipeline_tiers (id),
  tier_name text not null,
  contact_email text not null check (contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  target_urls jsonb not null default '[]'::jsonb,
  desired_columns text not null check (char_length(trim(desired_columns)) >= 2),
  output_format public.output_format not null default 'csv_json',
  custom_scope text,
  amount_usd numeric(10, 2) not null check (amount_usd >= 0),
  currency_charged text not null default 'USD' check (currency_charged = 'USD'),
  amount_charged_minor integer not null check (amount_charged_minor >= 0),
  paystack_reference text unique,
  payment_verified_at timestamptz,
  status public.order_status not null default 'pending_payment',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_orders_ref on public.orders (order_ref);
create index if not exists idx_orders_status on public.orders (status);
create index if not exists idx_orders_created_at on public.orders (created_at desc);

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_orders_updated_at on public.orders;
create trigger trg_orders_updated_at
  before update on public.orders
  for each row execute function public.touch_updated_at();
