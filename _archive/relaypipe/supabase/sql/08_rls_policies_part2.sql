-- 08_rls_policies_part2.sql
-- RLS for payments, events, deliverables, audit logs, jobs, and contact inbox.

alter table public.payments enable row level security;
alter table public.payment_events enable row level security;
alter table public.deliverables enable row level security;
alter table public.order_audit_logs enable row level security;
alter table public.scraper_jobs enable row level security;
alter table public.contact_messages enable row level security;

drop policy if exists "payments_admin_only" on public.payments;
create policy "payments_admin_only"
  on public.payments for select to authenticated
  using (public.is_admin());

drop policy if exists "payment_events_admin_only" on public.payment_events;
create policy "payment_events_admin_only"
  on public.payment_events for select to authenticated
  using (public.is_admin());

drop policy if exists "deliverables_select_owner_or_admin" on public.deliverables;
create policy "deliverables_select_owner_or_admin"
  on public.deliverables for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.orders o
      where o.id = order_id
        and (o.user_id = auth.uid() or lower(o.contact_email) = lower(coalesce(auth.jwt()->>'email', '')))
    )
  );

drop policy if exists "deliverables_admin_write" on public.deliverables;
create policy "deliverables_admin_write"
  on public.deliverables for insert to authenticated
  with check (public.is_admin());

drop policy if exists "audit_logs_admin_only" on public.order_audit_logs;
create policy "audit_logs_admin_only"
  on public.order_audit_logs for select to authenticated
  using (public.is_admin());

drop policy if exists "scraper_jobs_admin_only" on public.scraper_jobs;
create policy "scraper_jobs_admin_only"
  on public.scraper_jobs for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "contact_public_insert" on public.contact_messages;
create policy "contact_public_insert"
  on public.contact_messages for insert to anon, authenticated
  with check (char_length(trim(name)) >= 2 and char_length(trim(message)) >= 10);

drop policy if exists "contact_admin_manage" on public.contact_messages;
create policy "contact_admin_manage"
  on public.contact_messages for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Lock RPC execution to service_role only (never callable from browser)
revoke execute on function public.record_verified_paystack_payment(
  text, text, text, integer, text, text, jsonb
) from public, anon, authenticated;
grant execute on function public.record_verified_paystack_payment(
  text, text, text, integer, text, text, jsonb
) to service_role;

-- Optional realtime subscription for Admin Dashboard
do $$ declare tbl text; begin
  foreach tbl in array array['orders', 'contact_messages', 'scraper_jobs'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I;', tbl);
    exception when duplicate_object then null; end;
  end loop;
end $$;
