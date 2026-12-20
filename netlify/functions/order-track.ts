import {
  getSupabaseAdmin,
  jsonResponse,
  type NetlifyEvent,
  type NetlifyResponse,
} from './_lib/supabaseAdmin';

export async function handler(event: NetlifyEvent): Promise<NetlifyResponse> {
  if (event.httpMethod !== 'GET') {
    return jsonResponse(405, { error: 'Method not allowed' });
  }

  const ref = String(event.queryStringParameters?.ref ?? '').trim().toUpperCase();
  if (!/^PIPE-[A-Z0-9]{6}$/.test(ref)) {
    return jsonResponse(400, {
      error: 'Enter a valid order reference in the format PIPE-XXXXXX.',
    });
  }

  const adminClient = getSupabaseAdmin();
  if (!adminClient) {
    return jsonResponse(503, { error: 'Tracking service is not configured.' });
  }

  const { data, error } = await adminClient.rpc('lookup_pipeline_order', {
    p_order_ref: ref,
  });

  if (error) {
    return jsonResponse(500, { error: 'Could not look up order status.' });
  }
  if (!data) {
    return jsonResponse(404, { error: `No order found with reference ${ref}.` });
  }

  return jsonResponse(200, { order: data });
}
