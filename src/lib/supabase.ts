import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { DEFAULT_TIERS } from '../data/catalog';
import type {
  AdminOrderRow,
  ContactMessageRow,
  DeliverableRecord,
  MessageStatus,
  OrderAuditLog,
  OrderStatus,
  OutputFormat,
  PipelineTier,
  PublicOrderTracking,
  ScraperJobRow,
  UserProfile,
} from '../types/pipeline';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    supabaseUrl.startsWith('http') &&
    !supabaseUrl.includes('your-project')
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;

async function getAccessToken(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export async function fetchPipelineTiers(): Promise<PipelineTier[]> {
  if (!supabase) return DEFAULT_TIERS;
  const { data, error } = await supabase
    .from('pipeline_tiers')
    .select('*')
    .eq('is_active', true)
    .order('sort_order', { ascending: true });

  if (error || !Array.isArray(data) || data.length === 0) return DEFAULT_TIERS;

  return data.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    summary: String(row.summary),
    price_usd: Number(row.price_usd),
    max_rows: row.max_rows === null ? null : Number(row.max_rows),
    turnaround_label: String(row.turnaround_label),
    features: Array.isArray(row.features) ? row.features.map(String) : [],
    is_custom: Boolean(row.is_custom),
    is_active: Boolean(row.is_active),
    sort_order: Number(row.sort_order ?? 0),
  }));
}

export async function fetchUserProfile(user: User | null): Promise<UserProfile | null> {
  if (!user || !supabase) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, full_name, role')
    .eq('id', user.id)
    .single();

  if (error || !data) {
    return {
      id: user.id,
      email: user.email ?? '',
      full_name: (user.user_metadata?.full_name as string | undefined) ?? null,
      role: 'customer',
    };
  }

  return {
    id: String(data.id),
    email: String(data.email),
    full_name: data.full_name ? String(data.full_name) : null,
    role: data.role === 'admin' ? 'admin' : 'customer',
  };
}

export async function initPaystackCheckout(input: {
  tier_id: string;
  target_urls: string[];
  desired_columns: string;
  output_format: OutputFormat;
  contact_email: string;
  custom_scope: string;
  currency: 'USD';
}): Promise<{
  ok: boolean;
  authorization_url?: string;
  order_ref?: string;
  error?: string;
}> {
  const token = await getAccessToken();

  try {
    const res = await fetch('/api/paystack-init', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(input),
    });

    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        error:
          'Payment endpoint is available once deployed on Netlify Functions with PAYSTACK_SECRET_KEY and SUPABASE_SERVICE_ROLE_KEY configured.',
      };
    }

    const json = (await res.json()) as {
      authorization_url?: string;
      order_ref?: string;
      error?: string;
    };

    if (!res.ok || !json.authorization_url) {
      return {
        ok: false,
        order_ref: json.order_ref,
        error: json.error || 'Could not initialize Paystack checkout.',
      };
    }

    return {
      ok: true,
      authorization_url: json.authorization_url,
      order_ref: json.order_ref,
    };
  } catch {
    return {
      ok: false,
      error:
        'Could not reach /api/paystack-init. Ensure the site is deployed on Netlify with Functions enabled.',
    };
  }
}

export async function trackPipelineOrder(
  orderRef: string
): Promise<{ order: PublicOrderTracking | null; error?: string }> {
  const cleaned = orderRef.trim().toUpperCase();
  if (!/^PIPE-[A-Z0-9]{6}$/.test(cleaned)) {
    return { order: null, error: 'Order references follow the format PIPE-XXXXXX.' };
  }

  // Prefer Supabase RPC directly if configured, fallback to Netlify endpoint
  if (supabase) {
    const { data, error } = await supabase.rpc('lookup_pipeline_order', {
      p_order_ref: cleaned,
    });
    if (!error && data) {
      return { order: data as PublicOrderTracking };
    }
    if (!error && !data) {
      return { order: null, error: `No order found with reference ${cleaned}.` };
    }
  }

  try {
    const res = await fetch(`/api/order-track?ref=${encodeURIComponent(cleaned)}`);
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return {
        order: null,
        error: 'Tracking requires a connected Supabase project or deployed Netlify endpoint.',
      };
    }
    const json = (await res.json()) as { order?: PublicOrderTracking; error?: string };
    if (!res.ok || !json.order) {
      return { order: null, error: json.error || `No order found with reference ${cleaned}.` };
    }
    return { order: json.order };
  } catch {
    return {
      order: null,
      error: 'Unable to verify order right now. Please try again shortly.',
    };
  }
}

export async function submitContactMessage(input: {
  name: string;
  email: string;
  company_url?: string;
  topic: string;
  message: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) {
    return {
      ok: false,
      error: 'Supabase connection is not configured yet (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).',
    };
  }

  const { error } = await supabase.from('contact_messages').insert({
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    company_url: input.company_url?.trim() || null,
    topic: input.topic.trim(),
    message: input.message.trim(),
  });

  if (error) {
    return { ok: false, error: 'Could not save your message. Please verify inputs and try again.' };
  }

  return { ok: true };
}

export async function fetchCustomerOrders(): Promise<PublicOrderTracking[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('orders')
    .select(
      'order_ref, tier_name, output_format, amount_usd, currency_charged, status, payment_verified_at, created_at, updated_at'
    )
    .order('created_at', { ascending: false })
    .limit(30);

  if (error || !Array.isArray(data)) return [];
  return data.map((row) => ({
    order_ref: String(row.order_ref),
    tier_name: String(row.tier_name),
    output_format: row.output_format as OutputFormat,
    amount_usd: Number(row.amount_usd),
    currency_charged: 'USD',
    status: row.status as OrderStatus,
    payment_verified_at: row.payment_verified_at ? String(row.payment_verified_at) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    deliverables: [],
  }));
}

// ---------- ADMIN READ QUERIES (RLS-protected) ----------

export async function fetchAdminOrders(): Promise<AdminOrderRow[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('orders')
    .select('*, payments(status, channel)')
    .order('created_at', { ascending: false })
    .limit(200);

  if (error || !Array.isArray(data)) return [];
  return data.map((row) => {
    const paymentsArr = Array.isArray(row.payments) ? row.payments : [];
    const latestPay = paymentsArr[0] as { status?: string; channel?: string } | undefined;
    return {
      id: String(row.id),
      order_ref: String(row.order_ref),
      tier_id: String(row.tier_id),
      tier_name: String(row.tier_name),
      contact_email: String(row.contact_email),
      target_urls: Array.isArray(row.target_urls) ? row.target_urls.map(String) : [],
      desired_columns: String(row.desired_columns),
      output_format: row.output_format as OutputFormat,
      custom_scope: row.custom_scope ? String(row.custom_scope) : null,
      amount_usd: Number(row.amount_usd),
      currency_charged: 'USD',
      amount_charged_minor: Number(row.amount_charged_minor),
      paystack_reference: row.paystack_reference ? String(row.paystack_reference) : null,
      payment_verified_at: row.payment_verified_at ? String(row.payment_verified_at) : null,
      status: row.status as OrderStatus,
      created_at: String(row.created_at),
      updated_at: String(row.updated_at),
      payment_status: latestPay?.status as AdminOrderRow['payment_status'],
      payment_channel: latestPay?.channel ?? null,
    };
  });
}

export async function fetchOrderDetailsAdmin(orderRef: string): Promise<{
  deliverables: DeliverableRecord[];
  auditLogs: OrderAuditLog[];
}> {
  if (!supabase) return { deliverables: [], auditLogs: [] };
  const [delRes, logRes] = await Promise.all([
    supabase
      .from('deliverables')
      .select('id, label, file_url, format, row_count, sha256_checksum, created_at')
      .eq('order_ref', orderRef)
      .order('created_at', { ascending: false }),
    supabase
      .from('order_audit_logs')
      .select('id, order_ref, actor_type, from_status, to_status, note, created_at')
      .eq('order_ref', orderRef)
      .order('created_at', { ascending: false }),
  ]);

  return {
    deliverables: (delRes.data ?? []) as DeliverableRecord[],
    auditLogs: (logRes.data ?? []) as OrderAuditLog[],
  };
}

export async function fetchAdminMessages(): Promise<ContactMessageRow[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('contact_messages')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);
  if (error || !Array.isArray(data)) return [];
  return data as ContactMessageRow[];
}

export async function fetchAdminScraperJobs(): Promise<ScraperJobRow[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('scraper_jobs')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(200);
  if (error || !Array.isArray(data)) return [];
  return data as ScraperJobRow[];
}

// ---------- ADMIN MUTATIONS (Server-verified via Netlify Function) ----------

async function callAdminAction(payload: Record<string, unknown>): Promise<{ ok: boolean; error?: string; data?: Record<string, unknown> }> {
  const token = await getAccessToken();
  if (!token) {
    return { ok: false, error: 'You must be signed in as admin.' };
  }

  try {
    const res = await fetch('/api/admin-action', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        error: 'Admin mutation endpoint runs on deployed Netlify Functions.',
      };
    }

    const json = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      return { ok: false, error: String(json.error ?? 'Admin action failed.') };
    }
    return { ok: true, data: json };
  } catch {
    return { ok: false, error: 'Could not reach /api/admin-action.' };
  }
}

export function adminUpdateOrderStatus(orderRef: string, status: OrderStatus, note?: string) {
  return callAdminAction({ action: 'update_order_status', order_ref: orderRef, status, note });
}

export function adminAttachDeliverable(input: {
  order_ref: string;
  label: string;
  file_url: string;
  format: OutputFormat;
  row_count: number | null;
  sha256_checksum: string;
  mark_delivered: boolean;
}) {
  return callAdminAction({ action: 'attach_deliverable', ...input });
}

export function adminUpdateMessage(id: string, status: MessageStatus, adminNotes: string) {
  return callAdminAction({
    action: 'update_contact_status',
    id,
    status,
    admin_notes: adminNotes,
  });
}

export function adminDispatchPipeline(orderRef: string) {
  return callAdminAction({ action: 'dispatch_pipeline', order_ref: orderRef });
}
