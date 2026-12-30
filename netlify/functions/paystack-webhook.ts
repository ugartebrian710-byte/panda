import crypto from 'crypto';
import {
  getEnv,
  getHeader,
  getSupabaseAdmin,
  jsonResponse,
  safeTimingEqual,
  type NetlifyEvent,
  type NetlifyResponse,
} from './_lib/server';

export async function handler(event: NetlifyEvent): Promise<NetlifyResponse> {
  if (event.httpMethod !== 'POST') {
    return jsonResponse(405, { error: 'Method not allowed' });
  }

  const paystackSecret = getEnv('PAYSTACK_SECRET_KEY');
  const adminClient = getSupabaseAdmin();
  if (!paystackSecret || !adminClient) {
    console.error('[Mist&Turf][paystack-webhook] Missing PAYSTACK_SECRET_KEY or Supabase service role key.');
    return jsonResponse(503, { error: 'Webhook handler misconfigured.' });
  }

  const rawBodyBuffer = event.isBase64Encoded
    ? Buffer.from(event.body ?? '', 'base64')
    : Buffer.from(event.body ?? '', 'utf8');

  const receivedSig = getHeader(event.headers, 'x-paystack-signature').trim();
  if (!receivedSig) {
    return jsonResponse(401, { error: 'Missing x-paystack-signature header.' });
  }

  const computedSig = crypto
    .createHmac('sha512', paystackSecret)
    .update(rawBodyBuffer)
    .digest('hex');

  if (!safeTimingEqual(computedSig, receivedSig)) {
    console.error('[Mist&Turf][paystack-webhook] Invalid HMAC SHA-512 signature.');
    return jsonResponse(401, { error: 'Invalid Paystack signature.' });
  }

  let payload: {
    event?: string;
    data?: {
      id?: string | number;
      reference?: string;
      amount?: number;
      currency?: string;
      channel?: string;
      status?: string;
      paid_at?: string;
      metadata?: {
        tracking_number?: string;
      };
    };
  };

  try {
    payload = JSON.parse(rawBodyBuffer.toString('utf8'));
  } catch {
    return jsonResponse(400, { error: 'Invalid JSON payload.' });
  }

  const eventType = String(payload.event ?? '');
  const data = payload.data ?? {};
  const paymentReference = String(data.reference ?? '').trim();
  const trackingNumber = String(data.metadata?.tracking_number ?? '').trim().toUpperCase();

  if (!eventType || !paymentReference) {
    return jsonResponse(400, { error: 'Missing event type or payment reference.' });
  }

  const providerEventId = `${eventType}:${String(data.id ?? paymentReference)}:${paymentReference}`;

  // Idempotency check against public.payment_events (gracefully continues if table missing)
  const { error: eventInsertErr } = await adminClient.from('payment_events').insert({
    provider: 'paystack',
    provider_event_id: providerEventId,
    event_type: eventType,
    payment_reference: paymentReference,
    payload_summary: {
      status: data.status ?? null,
      channel: data.channel ?? null,
      currency: data.currency ?? null,
      amount: data.amount ?? null,
      paid_at: data.paid_at ?? null,
      tracking_number: trackingNumber || null,
    },
  });

  if (eventInsertErr) {
    if (eventInsertErr.code === '23505') {
      return jsonResponse(200, { received: true, duplicate: true, outcome: 'duplicate' });
    }
    console.warn(
      '[Mist&Turf][paystack-webhook] Could not log to payment_events (run supabase/paystack_migration.sql):',
      eventInsertErr.message
    );
  }

  if (eventType !== 'charge.success') {
    return jsonResponse(200, { received: true, duplicate: false, outcome: 'ignored' });
  }

  // Locate order by paystack_reference first, then tracking_number metadata
  let orderQuery = adminClient
    .from('orders')
    .select('id, tracking_number, total_amount, payment_status');

  let { data: orderRow, error: findErr } = await orderQuery
    .eq('paystack_reference', paymentReference)
    .maybeSingle();

  if ((findErr || !orderRow) && /^MT-[A-Z0-9]{6}$/.test(trackingNumber)) {
    const fallbackRes = await adminClient
      .from('orders')
      .select('id, tracking_number, total_amount, payment_status')
      .eq('tracking_number', trackingNumber)
      .maybeSingle();
    orderRow = fallbackRes.data;
    findErr = fallbackRes.error;
  }

  if (findErr || !orderRow) {
    console.error('[Mist&Turf][paystack-webhook] Order not found for payment:', {
      paymentReference,
      trackingNumber,
      error: findErr?.message ?? null,
    });
    return jsonResponse(200, { received: true, outcome: 'order_not_found' });
  }

  // Verify amount & currency match expected USD total
  const paidMinor = Number(data.amount ?? 0);
  const expectedMinor = Math.round(Number(orderRow.total_amount ?? 0) * 100);
  const paidCurrency = String(data.currency ?? '').toUpperCase();

  if (paidCurrency !== 'USD' || paidMinor < expectedMinor) {
    console.error('[Mist&Turf][paystack-webhook] Amount/currency mismatch:', {
      tracking_number: orderRow.tracking_number,
      paidMinor,
      expectedMinor,
      paidCurrency,
    });
    return jsonResponse(200, { received: true, outcome: 'amount_mismatch' });
  }

  if (orderRow.payment_status === 'paid') {
    return jsonResponse(200, {
      received: true,
      duplicate: true,
      outcome: 'already_paid',
      tracking_number: orderRow.tracking_number,
    });
  }

  const updatePayload: Record<string, unknown> = {
    payment_status: 'paid',
    payment_method: `Paystack (${String(data.channel ?? 'card')})`,
    payment_verified_at: new Date().toISOString(),
  };

  let { error: updErr } = await adminClient
    .from('orders')
    .update(updatePayload)
    .eq('id', orderRow.id);

  if (updErr && updErr.message?.includes('payment_verified_at')) {
    updErr = (
      await adminClient
        .from('orders')
        .update({
          payment_status: 'paid',
          payment_method: `Paystack (${String(data.channel ?? 'card')})`,
        })
        .eq('id', orderRow.id)
    ).error;
  }

  if (updErr) {
    console.error('[Mist&Turf][paystack-webhook] Failed to mark order paid:', updErr);
    return jsonResponse(500, { error: 'Database update failed.' });
  }

  console.info('[Mist&Turf][paystack-webhook] Order verified & marked paid:', {
    tracking_number: orderRow.tracking_number,
    paymentReference,
  });

  return jsonResponse(200, {
    received: true,
    duplicate: false,
    outcome: 'verified',
    tracking_number: orderRow.tracking_number,
  });
}
