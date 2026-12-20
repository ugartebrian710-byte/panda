-- 06_contact_messages.sql
-- Public /contact submissions surfaced in Admin Inbox.

create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 120),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  company_url text,
  topic text not null check (char_length(trim(topic)) between 2 and 100),
  message text not null check (char_length(trim(message)) between 10 and 4000),
  status public.message_status not null default 'unread',
  admin_notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_contact_status on public.contact_messages (status, created_at desc);

drop trigger if exists trg_contact_messages_updated_at on public.contact_messages;
create trigger trg_contact_messages_updated_at
  before update on public.contact_messages
  for each row execute function public.touch_updated_at();
