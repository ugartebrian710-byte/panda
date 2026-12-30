-- 09_seed_tiers.sql
-- Seed default USD pricing tiers (idempotent).

insert into public.pipeline_tiers (
  id, name, summary, price_usd, max_rows, turnaround_label, features, is_custom, is_active, sort_order
)
values
  (
    'starter-snapshot',
    'Starter Snapshot',
    'Single directory or product catalog extraction with clean schema formatting.',
    49.00,
    2500,
    '24h target delivery',
    '[
      "1 target directory or catalog source",
      "Up to 2,500 cleaned rows",
      "Delivered as CSV + JSON",
      "Basic null trimming and type normalization",
      "24h target delivery"
    ]'::jsonb,
    false,
    true,
    1
  ),
  (
    'growth-pipeline',
    'Growth Pipeline',
    'Multi-page paginated extraction with deduplication and typed schema normalization.',
    149.00,
    25000,
    '48h target delivery',
    '[
      "Multi-page and pagination traversal",
      "Deduplication and schema normalization",
      "CSV, JSON, or Parquet output",
      "SHA-256 checksum on deliverables",
      "48h target delivery + 1 re-run included"
    ]'::jsonb,
    false,
    true,
    2
  ),
  (
    'custom-volume',
    'Custom / High-Volume Job',
    'Scoped extraction with custom selectors, session handling notes, and scheduled hooks.',
    299.00,
    null,
    'Scoped after intake review',
    '[
      "Custom CSS / XPath / API endpoint mapping",
      "Anti-bot and session handling assessment",
      "Scheduled or webhook-ready delivery",
      "Dedicated intake review before processing",
      "Custom row limits and format specs"
    ]'::jsonb,
    true,
    true,
    3
  )
on conflict (id) do update set
  name = excluded.name,
  summary = excluded.summary,
  price_usd = excluded.price_usd,
  max_rows = excluded.max_rows,
  turnaround_label = excluded.turnaround_label,
  features = excluded.features,
  is_custom = excluded.is_custom,
  sort_order = excluded.sort_order,
  updated_at = now();

-- To grant admin access after your user signs up via /auth, run:
-- update public.profiles set role = 'admin' where lower(email) = 'you@yourdomain.com';
