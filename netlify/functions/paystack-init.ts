import crypto from 'crypto';
import {
  generateTrackingNumber,
  getEnv,
  getHeader,
  getSupabaseAdmin,
  jsonResponse,
  type NetlifyEvent,
  type NetlifyResponse,
} from './_lib/server';

// Authoritative server-side catalog pricing (never trust browser-sent totals)
const BUNDLE_CATALOG: Record<string, { title: string; priceUsd: number; quantity: number }> = {
  'buy-1': { title: 'Buy 1, Get 1 Free Gift', priceUsd: 43.99, quantity: 1 },
  'buy-2': { title: 'Buy 2, Get 15% Off + Free Gift', priceUsd: 74.78, quantity: 2 },
  'buy-3': { title: 'Buy 3, Get 25% Off + Free Gift', priceUsd: 98.98, quantity: 3 },
};

const ADDON_PRICES: Record<string, { name: string; priceUsd: number }> = {
  'cone-pack-60': { name: '60-Pack Matchday Backflow Cones', priceUsd: 11.99 },
  'cleaning-brush': { name: 'Precision Resin Care Kit', priceUsd: 7.99 },
  'gift-sleeve': { name: 'Collector Matte Gift Sleeve', priceUsd: 5.99 },
};

const EXPRESS_SHIPPING_USD = 9.95;

interface IncomingCartItem {
  bundleId?: string;
  editions?: string[];
  addonIds?: string[];
  quantity?: number;
}

export async function handler(event: NetlifyEvent): Promise<NetlifyResponse> {
  if (event.httpMethod !== 'POST') {
    return jsonResponse(405, { error: 'Method not allowed' });
  }

  const paystackSecret = getEnv('PAYSTACK_SECRET_KEY');
  const adminClient = getSupabaseAdmin();

  if (!paystackSecret || !adminClient) {
    const missing: string[] = [];
    if (!paystackSecret) missing.push('PAYSTACK_SECRET_KEY');
    if (!getEnv('SUPABASE_URL') && !getEnv('VITE_SUPABASE_URL')) missing.push('SUPABASE_URL');
    if (!getEnv('SUPABASE_SERVICE_ROLE_KEY')) missing.push('SUPABASE_SERVICE_ROLE_KEY');

    console.error('[Mist&Turf][paystack-init] Missing server env vars:', missing);
    return jsonResponse(503, {
      error: `Server payment config missing env var(s): ${missing.join(', ')}`,
      missing_env: missing,
    });
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(event.body || '{}') as Record<string, unknown>;
  } catch {
    return jsonResponse(400, { error: 'Invalid JSON request body.' });
  }

  const customerName = String(body.customer_name ?? '').trim();
  const customerEmail = String(body.customer_email ?? '').trim().toLowerCase();
  const customerPhone = String(body.customer_phone ?? '').trim();
  const shippingMethod = body.shipping_method === 'express' ? 'express' : 'standard';
  const promoRaw = String(body.promo_code ?? '').trim().toUpperCase();
  const promoCode = promoRaw === 'MIST5' || promoRaw === 'TURF10' ? promoRaw : null;
  const displayCurrency = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY'].includes(
    String(body.currency ?? 'USD')
  )
    ? String(body.currency ?? 'USD')
    : 'USD';

  const rawAddress = (body.shipping_address ?? {}) as Record<string, unknown>;
  const shippingAddress = {
    fullName: customerName,
    street: String(rawAddress.street ?? '').trim(),
    apartment: rawAddress.apartment ? String(rawAddress.apartment).trim() : undefined,
    city: String(rawAddress.city ?? '').trim(),
    state: String(rawAddress.state ?? '').trim(),
    postalCode: String(rawAddress.postalCode ?? '').trim(),
    country: String(rawAddress.country ?? '').trim(),
  };

  if (customerName.length < 2) {
    return jsonResponse(400, { error: 'Please provide your full name.' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
    return jsonResponse(400, { error: 'Please provide a valid email address.' });
  }
  if (customerPhone.length < 5) {
    return jsonResponse(400, { error: 'Please provide a valid phone number.' });
  }
  if (shippingAddress.street.length < 3 || shippingAddress.city.length < 2 || !shippingAddress.country) {
    return jsonResponse(400, { error: 'Please provide a complete shipping address.' });
  }

  const rawItems = Array.isArray(body.items) ? (body.items as IncomingCartItem[]) : [];
  if (rawItems.length === 0) {
    return jsonResponse(400, { error: 'Cart is empty.' });
  }

  // Authoritative server-side pricing computation
  let subtotalUsd = 0;
  const bundleTitles: string[] = [];
  const selectedEditions: string[] = [];
  const selectedAddonNames: string[] = [];
  let primaryBundleId = 'buy-1';

  for (let i = 0; i < rawItems.length; i += 1) {
    const item = rawItems[i];
    const bundleId = String(item.bundleId ?? '');
    const bundle = BUNDLE_CATALOG[bundleId];
    if (!bundle) {
      return jsonResponse(400, { error: `Unknown bundle ID: ${bundleId}` });
    }
    const qty = Math.max(1, Math.min(20, Math.floor(Number(item.quantity ?? 1))));
    if (i === 0) primaryBundleId = bundleId;

    let itemAddonsUsd = 0;
    const addonIds = Array.isArray(item.addonIds) ? item.addonIds : [];
    for (const rawAddonId of addonIds) {
      const addon = ADDON_PRICES[String(rawAddonId)];
      if (addon) {
        itemAddonsUsd += addon.priceUsd;
        selectedAddonNames.push(addon.name);
      }
    }

    const editions = Array.isArray(item.editions)
      ? item.editions.map((e) => String(e).trim()).filter(Boolean)
      : [];
    for (let q = 0; q < qty; q += 1) {
      selectedEditions.push(...editions);
    }

    bundleTitles.push(`${qty}x ${bundle.title}`);
    subtotalUsd += (bundle.priceUsd + itemAddonsUsd) * qty;
  }

  const discountUsd =
    promoCode === 'TURF10'
      ? subtotalUsd * 0.1
      : promoCode === 'MIST5'
        ? subtotalUsd * 0.05
        : 0;
  const shippingUsd = shippingMethod === 'express' ? EXPRESS_SHIPPING_USD : 0;
  const totalUsd = Number(Math.max(0.5, subtotalUsd - discountUsd + shippingUsd).toFixed(2));
  const amountMinorUsd = Math.round(totalUsd * 100);

  // Associate signed-in user if Bearer token provided
  let userId: string | null = null;
  const authHeader = getHeader(event.headers, 'authorization');
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const { data: authRes } = await adminClient.auth.getUser(token);
      if (authRes.user) userId = authRes.user.id;
    }
  }

  const trackingNumber = generateTrackingNumber();
  const paymentReference = `PSK-${trackingNumber}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const orderRowPayload: Record<string, unknown> = {
    tracking_number: trackingNumber,
    user_id: userId,
    customer_name: customerName,
    customer_email: customerEmail,
    customer_phone: customerPhone,
    shipping_address: shippingAddress,
    bundle_id: primaryBundleId,
    bundle_title: bundleTitles.join(' + '),
    selected_editions: selectedEditions,
    addons: selectedAddonNames,
    shipping_method: shippingMethod,
    promo_code: promoCode,
    currency: displayCurrency,
    subtotal: Number(subtotalUsd.toFixed(2)),
    discount_amount: Number(discountUsd.toFixed(2)),
    shipping_cost: Number(shippingUsd.toFixed(2)),
    total_amount: totalUsd,
    payment_method: 'Paystack Card',
    payment_status: 'pending_gateway',
    status: 'Order Confirmed',
    traffic_source: String(body.traffic_source ?? 'direct').slice(0, 64),
    utm_medium: body.utm_medium ? String(body.utm_medium).slice(0, 120) : null,
    utm_campaign: body.utm_campaign ? String(body.utm_campaign).slice(0, 120) : null,
    utm_content: body.utm_content ? String(body.utm_content).slice(0, 120) : null,
    ttclid: body.ttclid ? String(body.ttclid).slice(0, 120) : null,
    referrer: body.referrer ? String(body.referrer).slice(0, 300) : null,
  };

  // Try inserting with paystack_reference column first; fall back cleanly if migration not yet run
  let insertErr = (
    await adminClient.from('orders').insert({
      ...orderRowPayload,
      paystack_reference: paymentReference,
    })
  ).error;

  if (insertErr && insertErr.message?.includes('paystack_reference')) {
    console.warn(
      '[Mist&Turf][paystack-init] paystack_reference column missing — run supabase/paystack_migration.sql. Retrying without it.'
    );
    insertErr = (await adminClient.from('orders').insert(orderRowPayload)).error;
  }

  if (insertErr) {
    console.error('[Mist&Turf][paystack-init] Failed to insert order:', insertErr);
    return jsonResponse(500, {
      error: `Database error creating order: ${insertErr.message}`,
      code: insertErr.code ?? null,
    });
  }

  const configuredOrigin = getEnv('APP_URL');
  const hostHeader =
    getHeader(event.headers, 'x-forwarded-host') || getHeader(event.headers, 'host');
  const proto = getHeader(event.headers, 'x-forwarded-proto') || 'https';
  const baseUrl =
    configuredOrigin || (hostHeader ? `${proto}://${hostHeader}` : 'https://mistandtuff.fit');
  const callbackUrl = `${baseUrl.replace(/\/$/, '')}/?ref=${encodeURIComponent(trackingNumber)}&payment=returned#track-order`;

  let paystackRes: Response;
  try {
    paystackRes = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${paystackSecret}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: customerEmail,
        amount: amountMinorUsd,
        currency: 'USD',
        reference: paymentReference,
        callback_url: callbackUrl,
        channels: ['card'],
        metadata: {
          tracking_number: trackingNumber,
          bundle_title: bundleTitles.join(' + '),
          customer_name: customerName,
          total_usd: totalUsd,
        },
      }),
    });
  } catch (err) {
    console.error('[Mist&Turf][paystack-init] Network error calling Paystack:', err);
    return jsonResponse(502, {
      error: 'Could not reach Paystack API. Please try again.',
      tracking_number: trackingNumber,
    });
  }

  const paystackJson = (await paystackRes.json()) as {
    status?: boolean;
    message?: string;
    data?: { authorization_url?: string; reference?: string };
  };

  if (!paystackRes.ok || !paystackJson.status || !paystackJson.data?.authorization_url) {
    console.error('[Mist&Turf][paystack-init] Paystack rejected initialize:', {
      status: paystackRes.status,
      message: paystackJson.message,
    });
    return jsonResponse(502, {
      error:
        paystackJson.message ||
        'Paystack rejected transaction initialization. Confirm USD card payments are enabled on your Paystack account.',
      tracking_number: trackingNumber,
      paystack_status: paystackRes.status,
    });
  }

  return jsonResponse(200, {
    authorization_url: paystackJson.data.authorization_url,
    tracking_number: trackingNumber,
    payment_reference: paymentReference,
    total_usd: totalUsd,
    currency: 'USD',
    callback_url: callbackUrl,
  });
}
