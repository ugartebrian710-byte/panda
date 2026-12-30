import type { OrderStatus, OutputFormat, PipelineTier } from '../types/pipeline';

export const DEFAULT_TIERS: PipelineTier[] = [
  {
    id: 'starter-snapshot',
    name: 'Starter Snapshot',
    summary: 'Single directory or product catalog extraction with clean schema formatting.',
    price_usd: 49,
    max_rows: 2500,
    turnaround_label: '24h target delivery',
    features: [
      '1 target directory or catalog source',
      'Up to 2,500 cleaned rows',
      'Delivered as CSV + JSON',
      'Basic null trimming and type normalization',
      '24h target delivery',
    ],
    is_custom: false,
    is_active: true,
    sort_order: 1,
  },
  {
    id: 'growth-pipeline',
    name: 'Growth Pipeline',
    summary: 'Multi-page paginated extraction with deduplication and typed schema normalization.',
    price_usd: 149,
    max_rows: 25000,
    turnaround_label: '48h target delivery',
    features: [
      'Multi-page and pagination traversal',
      'Deduplication and schema normalization',
      'CSV, JSON, or Parquet output',
      'SHA-256 checksum on deliverables',
      '48h target delivery + 1 re-run included',
    ],
    is_custom: false,
    is_active: true,
    sort_order: 2,
  },
  {
    id: 'custom-volume',
    name: 'Custom / High-Volume Job',
    summary: 'Scoped extraction with custom selectors, session handling notes, and scheduled hooks.',
    price_usd: 299,
    max_rows: null,
    turnaround_label: 'Scoped after intake review',
    features: [
      'Custom CSS / XPath / API endpoint mapping',
      'Anti-bot and session handling assessment',
      'Scheduled or webhook-ready delivery',
      'Dedicated intake review before processing',
      'Custom row limits and format specs',
    ],
    is_custom: true,
    is_active: true,
    sort_order: 3,
  },
];

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; description: string; colorClass: string }
> = {
  pending_payment: {
    label: 'pending_payment',
    description: 'Order initialized. Waiting for server-verified Paystack webhook.',
    colorClass: 'text-amber-300 border-amber-500/35 bg-amber-500/10',
  },
  paid_queued: {
    label: 'paid_queued',
    description: 'Payment verified by webhook. Queued for extraction dispatch.',
    colorClass: 'text-cyan-300 border-cyan-500/35 bg-cyan-500/10',
  },
  in_progress: {
    label: 'in_progress',
    description: 'Extraction and normalization pipeline is actively running.',
    colorClass: 'text-sky-300 border-sky-500/35 bg-sky-500/10',
  },
  delivered: {
    label: 'delivered',
    description: 'Dataset cleaned, checksummed, and ready for download below.',
    colorClass: 'text-emerald-300 border-emerald-500/35 bg-emerald-500/10',
  },
  needs_review: {
    label: 'needs_review',
    description: 'Target structure or scope flagged for manual engineering review.',
    colorClass: 'text-orange-300 border-orange-500/35 bg-orange-500/10',
  },
  refunded: {
    label: 'refunded',
    description: 'Order refunded and closed.',
    colorClass: 'text-slate-300 border-slate-500/35 bg-slate-500/10',
  },
};

export const FORMAT_LABELS: Record<OutputFormat, string> = {
  csv: 'CSV',
  json: 'JSON',
  csv_json: 'CSV + JSON',
  parquet: 'Parquet',
};

export const SAMPLE_MOCK_JSON = `[
  {
    "record_id": "row_0001",
    "source_url": "https://example-directory.test/listings/104",
    "name": "Example Supplier Ltd",
    "category": "Industrial Packaging",
    "city": "Chicago",
    "country_code": "US",
    "price_usd": 14.50,
    "in_stock": true,
    "extracted_at": "2026-12-20T08:12:00Z"
  },
  {
    "record_id": "row_0002",
    "source_url": "https://example-directory.test/listings/105",
    "name": "Northside Logistics Co",
    "category": "Freight Services",
    "city": "Berlin",
    "country_code": "DE",
    "price_usd": null,
    "in_stock": true,
    "extracted_at": "2026-12-20T08:12:01Z"
  }
]`;

export const SAMPLE_MOCK_CSV = `record_id,source_url,name,category,city,country_code,price_usd,in_stock,extracted_at
row_0001,https://example-directory.test/listings/104,Example Supplier Ltd,Industrial Packaging,Chicago,US,14.50,true,2026-12-20T08:12:00Z
row_0002,https://example-directory.test/listings/105,Northside Logistics Co,Freight Services,Berlin,DE,,true,2026-12-20T08:12:01Z`;

export const INTAKE_RULES = [
  {
    title: '01. Public or Authorized Sources',
    body: 'We extract publicly accessible catalogs, directories, and APIs, or sources where you hold explicit written permission. We do not bypass private authentication walls or personal-data restrictions.',
  },
  {
    title: '02. Explicit Column Schema',
    body: 'List exact field names (for example: product_name, price, sku, seller_url, updated_at). Clear schemas reduce normalization ambiguity and prevent re-run delays.',
  },
  {
    title: '03. Server-Verified Fulfillment',
    body: 'Every job moves to paid_queued only after our backend verifies Paystack HMAC SHA-512 webhooks. Duplicate retries are ignored automatically.',
  },
];

export function formatUsd(amount: number): string {
  return `$${Number(amount).toLocaleString('en-US', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
