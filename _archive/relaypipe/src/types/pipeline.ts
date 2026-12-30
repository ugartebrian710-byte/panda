export type AppRole = 'customer' | 'admin';

export type OrderStatus =
  | 'pending_payment'
  | 'paid_queued'
  | 'in_progress'
  | 'delivered'
  | 'needs_review'
  | 'refunded';

export type OutputFormat = 'csv' | 'json' | 'csv_json' | 'parquet';

export type PaymentStatus = 'initialized' | 'verified' | 'failed' | 'refunded';

export type MessageStatus = 'unread' | 'read' | 'archived';

export type JobStatus = 'queued' | 'running' | 'completed' | 'failed';

export type TableDensity = 'comfortable' | 'compact' | 'dense';

export interface PipelineTier {
  id: string;
  name: string;
  summary: string;
  price_usd: number;
  max_rows: number | null;
  turnaround_label: string;
  features: string[];
  is_custom: boolean;
  is_active: boolean;
  sort_order: number;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  role: AppRole;
}

export interface DeliverableRecord {
  id?: string;
  label: string;
  file_url: string;
  format: OutputFormat;
  row_count: number | null;
  sha256_checksum: string | null;
  created_at: string;
}

export interface PublicOrderTracking {
  order_ref: string;
  tier_name: string;
  output_format: OutputFormat;
  amount_usd: number;
  currency_charged: 'USD';
  status: OrderStatus;
  payment_verified_at: string | null;
  created_at: string;
  updated_at: string;
  deliverables: DeliverableRecord[];
}

export interface AdminOrderRow {
  id: string;
  order_ref: string;
  tier_id: string;
  tier_name: string;
  contact_email: string;
  target_urls: string[];
  desired_columns: string;
  output_format: OutputFormat;
  custom_scope: string | null;
  amount_usd: number;
  currency_charged: 'USD';
  amount_charged_minor: number;
  paystack_reference: string | null;
  payment_verified_at: string | null;
  status: OrderStatus;
  created_at: string;
  updated_at: string;
  payment_status?: PaymentStatus;
  payment_channel?: string | null;
}

export interface OrderAuditLog {
  id: string;
  order_ref: string;
  actor_type: 'system' | 'webhook' | 'admin' | 'worker';
  from_status: string | null;
  to_status: string;
  note: string | null;
  created_at: string;
}

export interface ScraperJobRow {
  id: string;
  order_ref: string;
  job_status: JobStatus;
  worker_id: string | null;
  dispatch_hook_status: string;
  rows_extracted: number;
  error_message: string | null;
  started_at: string | null;
  completed_at: string | null;
  updated_at: string;
}

export interface ContactMessageRow {
  id: string;
  name: string;
  email: string;
  company_url: string | null;
  topic: string;
  message: string;
  status: MessageStatus;
  admin_notes: string;
  created_at: string;
  updated_at: string;
}
