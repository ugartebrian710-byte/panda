import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { EDITION_IMAGES, EDITIONS, INITIAL_REVIEWS } from '../data/catalog';
import type {
  ContactMessagePayload,
  CurrencyCode,
  Edition,
  NewOrderPayload,
  OrderRecord,
  OrderStatus,
  ReviewItem,
  SubscriberRecord,
  TrafficEventRecord,
  UserProfile,
} from '../types/store';
import { debugError, debugInfo, debugWarn } from './debug';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    supabaseUrl.startsWith('http') &&
    !supabaseUrl.includes('your-project')
);

if (!isSupabaseConfigured) {
  debugWarn(
    'supabase.init',
    'Supabase env vars missing or placeholder — running in local browser fallback mode.',
    {
      hasUrl: Boolean(supabaseUrl),
      hasAnonKey: Boolean(supabaseAnonKey),
      urlPrefix: supabaseUrl ? supabaseUrl.slice(0, 24) : '(empty)',
      fix: 'Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Netlify Environment Variables and redeploy.',
    }
  );
} else {
  debugInfo('supabase.init', 'Supabase client initialized', {
    url: supabaseUrl,
  });
}

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;

const STORAGE_ORDERS_KEY = 'mistandturf_orders_v1';
const STORAGE_REVIEWS_KEY = 'mistandturf_reviews_v1';
const STORAGE_MESSAGES_KEY = 'mistandturf_messages_v1';
const STORAGE_SUBSCRIBERS_KEY = 'mistandturf_subscribers_v1';
const STORAGE_TRAFFIC_KEY = 'mistandturf_traffic_v1';
const STORAGE_EDITIONS_KEY = 'mistandturf_editions_v1';

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch (err) {
    debugWarn('storage.read', `Failed to read/parse localStorage key "${key}"`, err);
    return fallback;
  }
}

function writeLocal<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new CustomEvent('mistandturf:local-sync'));
  } catch (err) {
    debugWarn('storage.write', `Failed to write localStorage key "${key}"`, err);
  }
}

export function generateTrackingNumber(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `MT-${suffix}`;
}

export async function fetchUserProfile(user: User | null): Promise<UserProfile | null> {
  if (!user) return null;
  if (!supabase) {
    const email = (user.email ?? '').toLowerCase();
    return {
      id: user.id,
      email: user.email ?? '',
      full_name: (user.user_metadata?.full_name as string | undefined) ?? null,
      role: ['ugartebrian710@gmail.com', 'mistymessi@gmail.com'].includes(email)
        ? 'admin'
        : 'customer',
    };
  }

  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, full_name, role')
    .eq('id', user.id)
    .single();

  if (error || !data) {
    debugError(
      'profiles.fetch',
      `Could not load profile row for user ${user.id}; falling back to customer role.`,
      error,
      'Ensure supabase/schema.sql has been executed and public.profiles RLS allows users to read their own row.'
    );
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

export async function fetchEditions(): Promise<Edition[]> {
  if (!supabase) {
    return readLocal<Edition[]>(STORAGE_EDITIONS_KEY, EDITIONS);
  }

  const { data, error } = await supabase
    .from('editions')
    .select('*')
    .order('sort_order', { ascending: true });

  if (error) {
    debugError(
      'editions.fetch',
      'Failed to load editions from Supabase; using built-in catalog fallback.',
      error,
      'Verify public.editions table exists (run supabase/schema.sql) and has public SELECT policy.'
    );
    return readLocal<Edition[]>(STORAGE_EDITIONS_KEY, EDITIONS);
  }

  if (!Array.isArray(data) || data.length === 0) {
    debugWarn(
      'editions.fetch',
      'Supabase public.editions returned 0 rows; using built-in catalog fallback.',
      'Re-run section 2 of supabase/schema.sql to seed all 10 editions.'
    );
    return EDITIONS;
  }

  return data.map((row) => ({
    id: String(row.id),
    number: Number(row.sort_order ?? 0),
    sku: row.sku ? String(row.sku) : undefined,
    name: String(row.name),
    subtitle: String(row.subtitle),
    stock_quantity: Number(row.stock_quantity ?? 0),
    units_sold: Number(row.units_sold ?? 0),
    revenue_usd: Number(row.revenue_usd ?? 0),
    is_active: row.is_active !== false,
    imageUrl: EDITION_IMAGES[String(row.id)],
  }));
}

export async function updateEditionAdmin(
  editionId: string,
  patch: { stock_quantity?: number; is_active?: boolean }
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) {
    const local = readLocal<Edition[]>(STORAGE_EDITIONS_KEY, EDITIONS);
    const updated = local.map((ed) => (ed.id === editionId ? { ...ed, ...patch } : ed));
    writeLocal(STORAGE_EDITIONS_KEY, updated);
    return { ok: true };
  }

  const { error } = await supabase
    .from('editions')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', editionId);

  if (error) {
    debugError(
      'editions.update',
      `Failed to update edition "${editionId}".`,
      error,
      'Check that the signed-in user has role = "admin" in public.profiles.'
    );
    return { ok: false, error: error.message };
  }

  return { ok: true };
}

export async function fetchReviews(): Promise<{ reviews: ReviewItem[]; error?: string }> {
  if (!supabase) {
    return { reviews: readLocal<ReviewItem[]>(STORAGE_REVIEWS_KEY, INITIAL_REVIEWS) };
  }

  const { data, error } = await supabase
    .from('reviews')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    debugError(
      'reviews.fetch',
      'Failed to load reviews from Supabase; using built-in initial reviews.',
      error,
      'Verify public.reviews table exists and allows public SELECT.'
    );
    return {
      reviews: readLocal<ReviewItem[]>(STORAGE_REVIEWS_KEY, INITIAL_REVIEWS),
      error: error.message,
    };
  }

  if (!Array.isArray(data) || data.length === 0) {
    return { reviews: INITIAL_REVIEWS };
  }

  return { reviews: data as ReviewItem[] };
}

export async function createReview(input: {
  author_name: string;
  location: string;
  edition_name: string;
  rating: number;
  title: string;
  body: string;
}): Promise<{ ok: true; review: ReviewItem } | { ok: false; error: string }> {
  const newReview: ReviewItem = {
    id: `rev-${Date.now()}`,
    author_name: input.author_name.trim(),
    location: input.location.trim() || 'Worldwide',
    edition_name: input.edition_name,
    rating: Math.max(1, Math.min(5, Math.round(input.rating))),
    title: input.title.trim(),
    body: input.body.trim(),
    verified_purchase: false,
    created_at: new Date().toISOString(),
  };

  if (!supabase) {
    const existing = readLocal<ReviewItem[]>(STORAGE_REVIEWS_KEY, INITIAL_REVIEWS);
    writeLocal(STORAGE_REVIEWS_KEY, [newReview, ...existing]);
    return { ok: true, review: newReview };
  }

  const { data, error } = await supabase
    .from('reviews')
    .insert({
      author_name: newReview.author_name,
      location: newReview.location,
      edition_name: newReview.edition_name,
      rating: newReview.rating,
      title: newReview.title,
      body: newReview.body,
      verified_purchase: false,
    })
    .select('*')
    .single();

  if (error || !data) {
    debugError(
      'reviews.insert',
      'Failed to submit customer review to Supabase.',
      error,
      'Check public.reviews insert policy and field length constraints (title >= 2 chars, body >= 5 chars).'
    );
    return { ok: false, error: error?.message || 'Could not submit review right now.' };
  }

  return { ok: true, review: data as ReviewItem };
}

export async function createOrder(
  payload: NewOrderPayload
): Promise<{ ok: boolean; order: OrderRecord; persistedToDb: boolean; error?: string }> {
  const orderRecord: OrderRecord = {
    tracking_number: payload.tracking_number,
    status: payload.status,
    bundle_title: payload.bundle_title,
    selected_editions: payload.selected_editions,
    addons: payload.addons,
    shipping_method: payload.shipping_method,
    destination_city: payload.shipping_address.city,
    destination_country: payload.shipping_address.country,
    currency: payload.currency,
    total_amount: payload.total_amount,
    created_at: new Date().toISOString(),
    customer_name: payload.customer_name,
    customer_email: payload.customer_email,
    customer_phone: payload.customer_phone,
    shipping_address: payload.shipping_address,
    promo_code: payload.promo_code,
    payment_method: payload.payment_method,
    payment_status: payload.payment_status ?? 'pending_gateway',
    traffic_source: payload.traffic_source ?? 'direct',
    utm_campaign: payload.utm_campaign ?? null,
    ttclid: payload.ttclid ?? null,
  };

  if (!supabase) {
    debugWarn(
      'orders.create',
      `Supabase not configured — saved order ${payload.tracking_number} locally only (not persisted to database).`
    );
    const localOrders = readLocal<OrderRecord[]>(STORAGE_ORDERS_KEY, []);
    writeLocal(STORAGE_ORDERS_KEY, [orderRecord, ...localOrders]);
    return { ok: true, order: orderRecord, persistedToDb: false };
  }

  const { error } = await supabase.from('orders').insert({
    tracking_number: payload.tracking_number,
    user_id: payload.user_id ?? null,
    customer_name: payload.customer_name,
    customer_email: payload.customer_email,
    customer_phone: payload.customer_phone,
    shipping_address: payload.shipping_address,
    bundle_id: payload.bundle_id,
    bundle_title: payload.bundle_title,
    selected_editions: payload.selected_editions,
    addons: payload.addons,
    shipping_method: payload.shipping_method,
    promo_code: payload.promo_code,
    currency: payload.currency,
    subtotal: payload.subtotal,
    discount_amount: payload.discount_amount,
    shipping_cost: payload.shipping_cost,
    total_amount: payload.total_amount,
    payment_method: payload.payment_method,
    payment_status: payload.payment_status ?? 'pending_gateway',
    status: payload.status,
    traffic_source: payload.traffic_source ?? 'direct',
    utm_medium: payload.utm_medium ?? null,
    utm_campaign: payload.utm_campaign ?? null,
    utm_content: payload.utm_content ?? null,
    ttclid: payload.ttclid ?? null,
    referrer: payload.referrer ?? null,
  });

  if (error) {
    debugError(
      'orders.create',
      `Supabase INSERT failed for order ${payload.tracking_number}; falling back to localStorage copy.`,
      error,
      'Verify supabase/schema.sql has been run, public.orders allows anon INSERT, and tracking_number matches ^MT-[A-Z0-9]{6}$.'
    );
    const localOrders = readLocal<OrderRecord[]>(STORAGE_ORDERS_KEY, []);
    writeLocal(STORAGE_ORDERS_KEY, [orderRecord, ...localOrders]);
    return {
      ok: false,
      order: orderRecord,
      persistedToDb: false,
      error: error.message,
    };
  }

  debugInfo('orders.create', `Order ${payload.tracking_number} saved to Supabase.`, {
    tracking_number: payload.tracking_number,
    total_amount: payload.total_amount,
    currency: payload.currency,
  });

  const localOrders = readLocal<OrderRecord[]>(STORAGE_ORDERS_KEY, []);
  writeLocal(STORAGE_ORDERS_KEY, [orderRecord, ...localOrders]);
  return { ok: true, order: orderRecord, persistedToDb: true };
}

export async function lookupOrderByTracking(
  trackingNumber: string
): Promise<{ order: OrderRecord | null; error?: string }> {
  const cleaned = trackingNumber.trim().toUpperCase();
  if (!cleaned) return { order: null };

  if (supabase) {
    const { data, error } = await supabase.rpc('lookup_order_status', {
      p_tracking_number: cleaned,
    });

    if (error) {
      debugError(
        'orders.lookup',
        `RPC lookup_order_status failed for "${cleaned}".`,
        error,
        'Ensure public.lookup_order_status(text) exists and has GRANT EXECUTE to anon, authenticated.'
      );
    } else if (Array.isArray(data) && data.length > 0) {
      const row = data[0] as Record<string, unknown>;
      return {
        order: {
          tracking_number: String(row.tracking_number),
          status: row.status as OrderStatus,
          bundle_title: String(row.bundle_title),
          selected_editions: Array.isArray(row.selected_editions)
            ? row.selected_editions.map(String)
            : [],
          addons: Array.isArray(row.addons) ? row.addons.map(String) : [],
          shipping_method: row.shipping_method === 'express' ? 'express' : 'standard',
          destination_city: String(row.destination_city ?? ''),
          destination_country: String(row.destination_country ?? ''),
          currency: (row.currency as CurrencyCode) ?? 'USD',
          total_amount: Number(row.total_amount ?? 0),
          created_at: String(row.created_at),
        },
      };
    }
  }

  const localOrders = readLocal<OrderRecord[]>(STORAGE_ORDERS_KEY, []);
  const match = localOrders.find((o) => o.tracking_number.toUpperCase() === cleaned) ?? null;
  if (!match) {
    debugInfo('orders.lookup', `No order found for tracking number "${cleaned}".`);
  }
  return { order: match };
}

export async function fetchMyOrders(email: string): Promise<OrderRecord[]> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) return [];

  if (!supabase) {
    return readLocal<OrderRecord[]>(STORAGE_ORDERS_KEY, []).filter(
      (o) => (o.customer_email ?? '').toLowerCase() === cleanEmail
    );
  }

  const { data, error } = await supabase
    .from('orders')
    .select('*')
    .ilike('customer_email', cleanEmail)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    debugError(
      'orders.fetchMyOrders',
      `Failed to fetch orders for ${cleanEmail}.`,
      error,
      'Ensure the user is signed in and matches the RLS policy on public.orders.'
    );
    return [];
  }

  return (data ?? []).map(mapOrderRow);
}

function mapOrderRow(row: Record<string, unknown>): OrderRecord {
  const addr = (row.shipping_address ?? {}) as { city?: string; country?: string };
  return {
    id: row.id ? String(row.id) : undefined,
    tracking_number: String(row.tracking_number),
    status: row.status as OrderStatus,
    bundle_title: String(row.bundle_title),
    selected_editions: Array.isArray(row.selected_editions)
      ? row.selected_editions.map(String)
      : [],
    addons: Array.isArray(row.addons) ? row.addons.map(String) : [],
    shipping_method: row.shipping_method === 'express' ? 'express' : 'standard',
    destination_city: String(addr.city ?? ''),
    destination_country: String(addr.country ?? ''),
    currency: (row.currency as CurrencyCode) ?? 'USD',
    total_amount: Number(row.total_amount ?? 0),
    created_at: String(row.created_at),
    customer_name: row.customer_name ? String(row.customer_name) : undefined,
    customer_email: row.customer_email ? String(row.customer_email) : undefined,
    customer_phone: row.customer_phone ? String(row.customer_phone) : undefined,
    shipping_address: row.shipping_address as OrderRecord['shipping_address'],
    promo_code: row.promo_code ? String(row.promo_code) : null,
    payment_method: row.payment_method ? String(row.payment_method) : undefined,
    payment_status: row.payment_status ? String(row.payment_status) : undefined,
    traffic_source: row.traffic_source ? String(row.traffic_source) : 'direct',
    utm_campaign: row.utm_campaign ? String(row.utm_campaign) : null,
    ttclid: row.ttclid ? String(row.ttclid) : null,
  };
}

export async function fetchAllOrdersAdmin(): Promise<OrderRecord[]> {
  if (!supabase) {
    return readLocal<OrderRecord[]>(STORAGE_ORDERS_KEY, []);
  }

  const { data, error } = await supabase
    .from('orders')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);

  if (error) {
    debugError(
      'admin.orders.fetch',
      'Failed to load all orders for Admin Dashboard.',
      error,
      'Ensure the signed-in account has role = "admin" in public.profiles.'
    );
    return [];
  }

  return (data ?? []).map(mapOrderRow);
}

export async function updateOrderStatusAdmin(
  trackingNumber: string,
  status: OrderStatus
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) {
    const local = readLocal<OrderRecord[]>(STORAGE_ORDERS_KEY, []);
    const next = local.map((o) =>
      o.tracking_number === trackingNumber ? { ...o, status } : o
    );
    writeLocal(STORAGE_ORDERS_KEY, next);
    return { ok: true };
  }

  const { error } = await supabase
    .from('orders')
    .update({ status })
    .eq('tracking_number', trackingNumber);

  if (error) {
    debugError(
      'admin.orders.updateStatus',
      `Failed to update status for ${trackingNumber} -> ${status}.`,
      error,
      'Check admin role in public.profiles and RLS UPDATE policy on public.orders.'
    );
    return { ok: false, error: error.message };
  }

  return { ok: true };
}

export async function submitContactMessage(
  input: ContactMessagePayload
): Promise<{ ok: boolean; error?: string }> {
  const cleanMsg: ContactMessagePayload = {
    id: `msg-${Date.now()}`,
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    order_number: input.order_number?.trim() || null,
    message: input.message.trim(),
    created_at: new Date().toISOString(),
  };

  if (!supabase) {
    debugWarn(
      'contact.submit',
      'Supabase not configured — contact message saved locally only.'
    );
    const local = readLocal<ContactMessagePayload[]>(STORAGE_MESSAGES_KEY, []);
    writeLocal(STORAGE_MESSAGES_KEY, [cleanMsg, ...local]);
    return { ok: true };
  }

  const { error } = await supabase.from('contact_messages').insert({
    name: cleanMsg.name,
    email: cleanMsg.email,
    order_number: cleanMsg.order_number,
    message: cleanMsg.message,
  });

  if (error) {
    debugError(
      'contact.submit',
      'Failed to save contact message to Supabase.',
      error,
      'Verify public.contact_messages exists and allows anon INSERT.'
    );
    return { ok: false, error: error.message };
  }

  return { ok: true };
}

export async function fetchContactMessagesAdmin(): Promise<ContactMessagePayload[]> {
  if (!supabase) {
    return readLocal<ContactMessagePayload[]>(STORAGE_MESSAGES_KEY, []);
  }

  const { data, error } = await supabase
    .from('contact_messages')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);

  if (error) {
    debugError(
      'admin.messages.fetch',
      'Failed to load contact messages for Admin Dashboard.',
      error,
      'Check admin role in public.profiles and SELECT policy on public.contact_messages.'
    );
    return [];
  }

  return (data ?? []) as ContactMessagePayload[];
}

export async function subscribeLeadEmail(input: {
  email: string;
  promo_code: string;
  traffic_source: string;
  utm_campaign?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  const rec: SubscriberRecord = {
    id: `sub-${Date.now()}`,
    email: input.email.trim().toLowerCase(),
    promo_code: input.promo_code,
    traffic_source: input.traffic_source || 'direct',
    utm_campaign: input.utm_campaign ?? null,
    created_at: new Date().toISOString(),
  };

  if (!supabase) {
    const local = readLocal<SubscriberRecord[]>(STORAGE_SUBSCRIBERS_KEY, []);
    if (!local.some((s) => s.email === rec.email)) {
      writeLocal(STORAGE_SUBSCRIBERS_KEY, [rec, ...local]);
    }
    return { ok: true };
  }

  const { error } = await supabase.from('newsletter_subscribers').insert({
    email: rec.email,
    promo_code: rec.promo_code,
    traffic_source: rec.traffic_source,
    utm_campaign: rec.utm_campaign,
  });

  if (error) {
    // Unique violation (already subscribed) still unlocks promo cleanly
    if (error.code === '23505') {
      debugInfo('leads.subscribe', `Email already subscribed (${rec.email}); unlocking code anyway.`);
      return { ok: true };
    }
    debugError(
      'leads.subscribe',
      'Failed to save newsletter subscriber to Supabase.',
      error,
      'Verify public.newsletter_subscribers table exists and allows anon INSERT.'
    );
    return { ok: false, error: error.message };
  }

  return { ok: true };
}

export async function fetchSubscribersAdmin(): Promise<SubscriberRecord[]> {
  if (!supabase) {
    return readLocal<SubscriberRecord[]>(STORAGE_SUBSCRIBERS_KEY, []);
  }

  const { data, error } = await supabase
    .from('newsletter_subscribers')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);

  if (error) {
    debugError(
      'admin.subscribers.fetch',
      'Failed to load newsletter subscribers for Admin Dashboard.',
      error,
      'Check admin role in public.profiles and SELECT policy on public.newsletter_subscribers.'
    );
    return [];
  }

  return (data ?? []) as SubscriberRecord[];
}

export async function logTrafficEvent(input: {
  session_id: string;
  source: string;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  ttclid: string | null;
  referrer: string | null;
  landing_path: string;
  event_type: TrafficEventRecord['event_type'];
  edition_id?: string | null;
}): Promise<void> {
  const rec: TrafficEventRecord = {
    id: `trf-${Date.now()}`,
    ...input,
    created_at: new Date().toISOString(),
  };

  if (!supabase) {
    const local = readLocal<TrafficEventRecord[]>(STORAGE_TRAFFIC_KEY, []);
    writeLocal(STORAGE_TRAFFIC_KEY, [rec, ...local.slice(0, 199)]);
    return;
  }

  const { error } = await supabase.from('traffic_events').insert({
    session_id: input.session_id,
    source: input.source,
    utm_medium: input.utm_medium,
    utm_campaign: input.utm_campaign,
    utm_content: input.utm_content,
    ttclid: input.ttclid,
    referrer: input.referrer,
    landing_path: input.landing_path,
    event_type: input.event_type,
    edition_id: input.edition_id ?? null,
  });

  if (error) {
    debugError(
      'traffic.log',
      `Failed to log traffic event "${input.event_type}".`,
      error,
      'Verify public.traffic_events table exists and allows anon INSERT with non-empty session_id.'
    );
  }
}

export async function fetchTrafficEventsAdmin(): Promise<TrafficEventRecord[]> {
  if (!supabase) {
    return readLocal<TrafficEventRecord[]>(STORAGE_TRAFFIC_KEY, []);
  }

  const { data, error } = await supabase
    .from('traffic_events')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);

  if (error) {
    debugError(
      'admin.traffic.fetch',
      'Failed to load traffic analytics for Admin Dashboard.',
      error,
      'Check admin role in public.profiles and SELECT policy on public.traffic_events.'
    );
    return [];
  }

  return (data ?? []) as TrafficEventRecord[];
}

export async function initPaystackOrder(input: {
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  shipping_address: {
    street: string;
    apartment?: string;
    city: string;
    state: string;
    postalCode: string;
    country: string;
  };
  items: Array<{
    bundleId: string;
    editions: string[];
    addonIds: string[];
    quantity: number;
  }>;
  shipping_method: 'standard' | 'express';
  promo_code: string | null;
  currency: CurrencyCode;
  traffic_source?: string;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  utm_content?: string | null;
  ttclid?: string | null;
  referrer?: string | null;
}): Promise<{
  ok: boolean;
  authorization_url?: string;
  tracking_number?: string;
  payment_reference?: string;
  total_usd?: number;
  error?: string;
}> {
  let accessToken: string | null = null;
  if (supabase) {
    try {
      const { data } = await supabase.auth.getSession();
      accessToken = data.session?.access_token ?? null;
    } catch (err) {
      debugWarn('paystack.init', 'Could not read auth session token; continuing as guest.', err);
    }
  }

  try {
    debugInfo('paystack.init', 'Sending order to /api/paystack-init', {
      itemCount: input.items.length,
      shipping_method: input.shipping_method,
      promo_code: input.promo_code,
    });

    const res = await fetch('/api/paystack-init', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(input),
    });

    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      const msg =
        'Paystack endpoint (/api/paystack-init) is not reachable here. Deploy to Netlify with Functions enabled and PAYSTACK_SECRET_KEY + SUPABASE_SERVICE_ROLE_KEY set.';
      debugError('paystack.init', msg, { status: res.status, contentType });
      return { ok: false, error: msg };
    }

    const json = (await res.json()) as {
      authorization_url?: string;
      tracking_number?: string;
      payment_reference?: string;
      total_usd?: number;
      error?: string;
      missing_env?: string[];
      paystack_status?: number;
    };

    if (!res.ok || !json.authorization_url) {
      const msg = json.error || 'Could not initialize Paystack checkout.';
      debugError('paystack.init', `Paystack init failed (HTTP ${res.status}): ${msg}`, json);
      return {
        ok: false,
        tracking_number: json.tracking_number,
        error: msg,
      };
    }

    debugInfo('paystack.init', 'Paystack checkout initialized', {
      tracking_number: json.tracking_number,
      payment_reference: json.payment_reference,
      total_usd: json.total_usd,
    });

    return {
      ok: true,
      authorization_url: json.authorization_url,
      tracking_number: json.tracking_number,
      payment_reference: json.payment_reference,
      total_usd: json.total_usd,
    };
  } catch (err) {
    const msg = 'Network error reaching /api/paystack-init. Check connection and Netlify deployment.';
    debugError('paystack.init', msg, err);
    return { ok: false, error: msg };
  }
}
