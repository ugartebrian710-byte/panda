-- 05_deliverables_and_audit_logs.sql
-- Deliverables, order status audit trail, and scraper job queue.

create table if not exists public.deliverables (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  order_ref text not null,
  label text not null,
  file_url text not null check (file_url ~* '^https?://'),
  storage_path text,
  format public.output_format not null default 'csv',
  row_count integer check (row_count is null or row_count >= 0),
  sha256_checksum text,
  uploaded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_deliverables_order_id on public.deliverables (order_id);

create table if not exists public.order_audit_logs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  order_ref text not null,
  actor_id uuid references auth.users (id) on delete set null,
  actor_type text not null check (actor_type in ('system', 'webhook', 'admin', 'worker')),
  from_status text,
  to_status text not null,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_order_id on public.order_audit_logs (order_id, created_at desc);

create table if not exists public.scraper_jobs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders (id) on delete cascade,
  order_ref text not null unique,
  job_status public.job_status not null default 'queued',
  worker_id text,
  dispatch_hook_status text not null default 'not_configured',
  rows_extracted integer not null default 0 check (rows_extracted >= 0),
  error_message text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_scraper_jobs_updated_at on public.scraper_jobs;
create trigger trg_scraper_jobs_updated_at
  before update on public.scraper_jobs
  for each row execute function public.touch_updated_at();
