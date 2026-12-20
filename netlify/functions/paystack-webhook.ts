import crypto from 'crypto';
import {
  getEnv,
  getHeader,
  getSupabaseAdmin,
  jsonResponse,
  safeTimingEqual,
  triggerPipelineDispatchHook,
  type NetlifyEvent,
  type NetlifyResponse,
} from './_lib/supabaseAdmin';

export async function handler(event: NetlifyEvent): Promise<NetlifyResponse> {
  if (event.httpMethod !== 'POST') {
    return jsonResponse(405, { error: 'Method not allowed' });
  }

  const paystackSecret = getEnv('PAYSTACK_SECRET_KEY');
  const adminClient = getSupabaseAdmin();
  if (!paystackSecret || !adminClient) {
    return jsonResponse(503, { error: 'Webhook handler misconfigured.' });
  }

  const rawBodyBuffer = event.isBase64Encoded
    ? Buffer.from(event.body ?? '', 'base64')
    : Buffer.from(event.body ?? '', 'utf8');

  const receivedSig = getHeader(event.headers, 'x-paystack-signature').trim();
  if (!receivedSig) {
    return jsonResponse(401, { error: 'Missing Paystack signature header.' });
  }

  const computedSig = crypto
    .createHmac('sha512', paystackSecret)
    .update(rawBodyBuffer)
    .digest('hex');

  if (!safeTimingEqual(computedSig, receivedSig)) {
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

  if (!eventType || !paymentReference) {
    return jsonResponse(400, { error: 'Missing event type or payment reference.' });
  }

  // Deterministic unique event id guarantees duplicate retries are idempotent
  const providerEventId = `${eventType}:${String(data.id ?? paymentReference)}:${paymentReference}`;

  const { data: rpcResult, error: rpcError } = await adminClient.rpc(
    'record_verified_paystack_payment',
    {
      p_provider_event_id: providerEventId,
      p_event_type: eventType,
      p_payment_reference: paymentReference,
      p_amount_minor: Number(data.amount ?? 0),
      p_currency: String(data.currency ?? 'USD'),
      p_channel: String(data.channel ?? 'unknown'),
      p_payload_summary: {
        status: data.status ?? null,
        paid_at: data.paid_at ?? null,
        channel: data.channel ?? null,
      },
    }
  );

  if (rpcError) {
    return jsonResponse(500, { error: 'Failed to record webhook event.' });
  }

  const resultObj = (rpcResult ?? {}) as {
    status?: string;
    transitioned?: boolean;
    order_id?: string;
    order_ref?: string;
  };

  if (resultObj.transitioned && resultObj.order_id && resultObj.order_ref) {
    const { data: orderRow } = await adminClient
      .from('orders')
      .select('id, order_ref, tier_id, target_urls, desired_columns, output_format')
      .eq('id', resultObj.order_id)
      .single();

    await adminClient.from('order_audit_logs').insert({
      order_id: resultObj.order_id,
      order_ref: resultObj.order_ref,
      actor_type: 'webhook',
      from_status: 'pending_payment',
      to_status: 'paid_queued',
      note: `Paystack ${eventType} verified (${String(data.channel ?? 'card')}).`,
    });

    if (orderRow) {
      const dispatchStatus = await triggerPipelineDispatchHook({
        order_ref: String(orderRow.order_ref),
        tier_id: String(orderRow.tier_id),
        target_urls: Array.isArray(orderRow.target_urls)
          ? (orderRow.target_urls as string[])
          : [],
        desired_columns: String(orderRow.desired_columns),
        output_format: String(orderRow.output_format),
      });

      await adminClient.from('scraper_jobs').upsert(
        {
          order_id: orderRow.id,
          order_ref: orderRow.order_ref,
          job_status: 'queued',
          dispatch_hook_status: dispatchStatus,
        },
        { onConflict: 'order_id' }
      );
    }
  }

  return jsonResponse(200, {
    received: true,
    outcome: resultObj.status ?? 'ok',
    duplicate: resultObj.status === 'duplicate',
  });
}
