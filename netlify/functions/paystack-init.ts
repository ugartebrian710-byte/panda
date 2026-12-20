import crypto from 'crypto';
import {
  generateOrderRef,
  getEnv,
  getHeader,
  getSupabaseAdmin,
  isPublicHttpUrl,
  jsonResponse,
  type NetlifyEvent,
  type NetlifyResponse,
} from './_lib/supabaseAdmin';

const FALLBACK_TIER_PRICES: Record<string, { name: string; priceUsd: number; isCustom: boolean }> = {
  'starter-snapshot': { name: 'Starter Snapshot', priceUsd: 49, isCustom: false },
  'growth-pipeline': { name: 'Growth Pipeline', priceUsd: 149, isCustom: false },
  'custom-volume': { name: 'Custom / High-Volume Job', priceUsd: 299, isCustom: true },
};

const VALID_FORMATS = new Set(['csv', 'json', 'csv_json', 'parquet']);

export async function handler(event: NetlifyEvent): Promise<NetlifyResponse> {
  if (event.httpMethod !== 'POST') {
    return jsonResponse(405, { error: 'Method not allowed' });
  }

  const adminClient = getSupabaseAdmin();
  const paystackSecret = getEnv('PAYSTACK_SECRET_KEY');
  if (!adminClient || !paystackSecret) {
    return jsonResponse(503, {
      error:
        'Server payment configuration is incomplete. Ensure SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and PAYSTACK_SECRET_KEY are set in Netlify.',
    });
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(event.body || '{}') as Record<string, unknown>;
  } catch {
    return jsonResponse(400, { error: 'Invalid JSON request body.' });
  }

  const tierId = typeof body.tier_id === 'string' ? body.tier_id.trim() : '';
  const contactEmail = typeof body.contact_email === 'string' ? body.contact_email.trim().toLowerCase() : '';
  const desiredColumns = typeof body.desired_columns === 'string' ? body.desired_columns.trim() : '';
  const outputFormat = typeof body.output_format === 'string' ? body.output_format.trim() : 'csv_json';
  const customScope = typeof body.custom_scope === 'string' ? body.custom_scope.trim().slice(0, 2000) : null;
  const currency = 'USD';
  const rawUrls = Array.isArray(body.target_urls) ? body.target_urls : [];

  const targetUrls = rawUrls
    .map((u) => (typeof u === 'string' ? u.trim() : ''))
    .filter(Boolean)
    .slice(0, 25);

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
    return jsonResponse(400, { error: 'Please provide a valid contact email address.' });
  }
  if (targetUrls.length === 0 || targetUrls.some((u) => !isPublicHttpUrl(u))) {
    return jsonResponse(400, {
      error: 'Provide at least one valid public http:// or https:// target URL.',
    });
  }
  if (desiredColumns.length < 2) {
    return jsonResponse(400, { error: 'Please specify the desired output columns or fields.' });
  }
  if (!VALID_FORMATS.has(outputFormat)) {
    return jsonResponse(400, { error: 'Invalid output format selected.' });
  }

  // Authoritative server-side price lookup from DB (never trust frontend amounts)
  let tierName = '';
  let amountUsd = 0;

  const { data: dbTier } = await adminClient
    .from('pipeline_tiers')
    .select('id, name, price_usd, is_active')
    .eq('id', tierId)
    .single();

  if (dbTier && dbTier.is_active) {
    tierName = String(dbTier.name);
    amountUsd = Number(dbTier.price_usd);
  } else if (FALLBACK_TIER_PRICES[tierId]) {
    tierName = FALLBACK_TIER_PRICES[tierId].name;
    amountUsd = FALLBACK_TIER_PRICES[tierId].priceUsd;
  } else {
    return jsonResponse(400, { error: 'Selected pricing tier was not found.' });
  }

  const amountChargedMinor = Math.round(amountUsd * 100);

  // Optional user association if signed in
  let userId: string | null = null;
  const authHeader = getHeader(event.headers, 'authorization');
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const { data: authRes } = await adminClient.auth.getUser(token);
      if (authRes.user) userId = authRes.user.id;
    }
  }

  const orderRef = generateOrderRef();
  const paymentReference = `PSK-${orderRef}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const { data: insertedOrder, error: orderErr } = await adminClient
    .from('orders')
    .insert({
      order_ref: orderRef,
      user_id: userId,
      tier_id: tierId,
      tier_name: tierName,
      contact_email: contactEmail,
      target_urls: targetUrls,
      desired_columns: desiredColumns,
      output_format: outputFormat,
      custom_scope: customScope,
      amount_usd: amountUsd,
      currency_charged: currency,
      amount_charged_minor: amountChargedMinor,
      paystack_reference: paymentReference,
      status: 'pending_payment',
    })
    .select('id, order_ref')
    .single();

  if (orderErr || !insertedOrder) {
    return jsonResponse(500, { error: 'Failed to create pipeline order record.' });
  }

  await adminClient.from('payments').insert({
    order_id: insertedOrder.id,
    order_ref: orderRef,
    provider: 'paystack',
    payment_reference: paymentReference,
    amount_minor: amountChargedMinor,
    currency,
    status: 'initialized',
  });

  await adminClient.from('order_audit_logs').insert({
    order_id: insertedOrder.id,
    order_ref: orderRef,
    actor_id: userId,
    actor_type: 'system',
    from_status: null,
    to_status: 'pending_payment',
    note: `Order initialized via Paystack (${currency}).`,
  });

  const configuredOrigin = getEnv('APP_URL');
  const hostHeader = getHeader(event.headers, 'x-forwarded-host') || getHeader(event.headers, 'host');
  const proto = getHeader(event.headers, 'x-forwarded-proto') || 'https';
  const baseUrl = configuredOrigin || (hostHeader ? `${proto}://${hostHeader}` : 'https://localhost');
  const callbackUrl = `${baseUrl.replace(/\/$/, '')}/track?ref=${encodeURIComponent(orderRef)}&payment=returned`;

  const paystackRes = await fetch('https://api.paystack.co/transaction/initialize', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${paystackSecret}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: contactEmail,
      amount: amountChargedMinor,
      currency,
      reference: paymentReference,
      callback_url: callbackUrl,
      channels: ['card'],
      metadata: {
        order_ref: orderRef,
        tier_id: tierId,
        output_format: outputFormat,
      },
    }),
  });

  const paystackJson = (await paystackRes.json()) as {
    status?: boolean;
    message?: string;
    data?: { authorization_url?: string; access_code?: string; reference?: string };
  };

  if (!paystackRes.ok || !paystackJson.status || !paystackJson.data?.authorization_url) {
    return jsonResponse(502, {
      error: paystackJson.message || 'Paystack could not initialize checkout for this currency.',
      order_ref: orderRef,
    });
  }

  return jsonResponse(200, {
    authorization_url: paystackJson.data.authorization_url,
    order_ref: orderRef,
    payment_reference: paymentReference,
    amount_usd: amountUsd,
    currency_charged: currency,
    amount_charged_minor: amountChargedMinor,
  });
}
