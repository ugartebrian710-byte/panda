-- 07_rls_policies_part1.sql
-- RLS for profiles, tiers, orders, and non-PII public tracking RPC.

alter table public.profiles enable row level security;
alter table public.pipeline_tiers enable row level security;
alter table public.orders enable row level security;

drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin"
  on public.profiles for select to authenticated
  using (auth.uid() = id or public.is_admin());

drop policy if exists "profiles_update_own_no_role" on public.profiles;
create policy "profiles_update_own_no_role"
  on public.profiles for update to authenticated
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (select p.role from public.profiles p where p.id = auth.uid())
  );

drop policy if exists "tiers_public_select" on public.pipeline_tiers;
create policy "tiers_public_select"
  on public.pipeline_tiers for select to anon, authenticated
  using (is_active = true or public.is_admin());

drop policy if exists "tiers_admin_manage" on public.pipeline_tiers;
create policy "tiers_admin_manage"
  on public.pipeline_tiers for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "orders_select_owner_or_admin" on public.orders;
create policy "orders_select_owner_or_admin"
  on public.orders for select to authenticated
  using (
    public.is_admin()
    or user_id = auth.uid()
    or lower(contact_email) = lower(coalesce(auth.jwt()->>'email', ''))
  );

-- Orders are inserted/updated only via Netlify server functions (service role)
drop policy if exists "orders_admin_update" on public.orders;
create policy "orders_admin_update"
  on public.orders for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Public tracking lookup returning non-PII fields only (no raw UUID or email)
create or replace function public.lookup_pipeline_order(p_order_ref text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'order_ref', o.order_ref,
    'tier_name', o.tier_name,
    'output_format', o.output_format,
    'amount_usd', o.amount_usd,
    'currency_charged', o.currency_charged,
    'status', o.status,
    'payment_verified_at', o.payment_verified_at,
    'created_at', o.created_at,
    'updated_at', o.updated_at,
    'deliverables', coalesce((
      select jsonb_agg(jsonb_build_object(
        'label', d.label, 'file_url', d.file_url,
        'format', d.format, 'row_count', d.row_count,
        'sha256_checksum', d.sha256_checksum, 'created_at', d.created_at
      ) order by d.created_at desc)
      from public.deliverables d where d.order_id = o.id
    ), '[]'::jsonb)
  )
  from public.orders o
  where upper(trim(o.order_ref)) = upper(trim(p_order_ref))
  limit 1;
$$;

grant execute on function public.lookup_pipeline_order(text) to anon, authenticated;
