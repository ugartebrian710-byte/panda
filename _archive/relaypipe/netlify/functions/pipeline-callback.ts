import {
  getEnv,
  getHeader,
  getSupabaseAdmin,
  isPublicHttpUrl,
  jsonResponse,
  safeTimingEqual,
  type NetlifyEvent,
  type NetlifyResponse,
} from './_lib/supabaseAdmin';

export async function handler(event: NetlifyEvent): Promise<NetlifyResponse> {
  if (event.httpMethod !== 'POST') {
    return jsonResponse(405, { error: 'Method not allowed' });
  }

  const workerSecret = getEnv('PIPELINE_WORKER_SECRET');
  const providedSecret = getHeader(event.headers, 'x-pipeline-worker-secret').trim();

  if (!workerSecret || !providedSecret || !safeTimingEqual(workerSecret, providedSecret)) {
    return jsonResponse(401, { error: 'Invalid worker secret.' });
  }

  const adminClient = getSupabaseAdmin();
  if (!adminClient) {
    return jsonResponse(503, { error: 'Supabase admin client not configured.' });
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(event.body || '{}') as Record<string, unknown>;
  } catch {
    return jsonResponse(400, { error: 'Invalid JSON payload.' });
  }

  const orderRef = String(body.order_ref ?? '').trim().toUpperCase();
  const jobStatus = String(body.job_status ?? '');
  const workerId = typeof body.worker_id === 'string' ? body.worker_id.slice(0, 80) : 'worker';
  const rowsExtracted = Math.max(0, Math.floor(Number(body.rows_extracted ?? 0)));
  const errorMessage =
    typeof body.error_message === 'string' ? body.error_message.slice(0, 500) : null;

  if (!/^PIPE-[A-Z0-9]{6}$/.test(orderRef)) {
    return jsonResponse(400, { error: 'Invalid order_ref.' });
  }

  const { data: orderRow, error: findErr } = await adminClient
    .from('orders')
    .select('id, order_ref, status')
    .eq('order_ref', orderRef)
    .single();

  if (findErr || !orderRow) {
    return jsonResponse(404, { error: 'Order not found.' });
  }

  const nowIso = new Date().toISOString();

  if (jobStatus === 'running') {
    await adminClient.from('scraper_jobs').upsert(
      {
        order_id: orderRow.id,
        order_ref: orderRef,
        job_status: 'running',
        worker_id: workerId,
        started_at: nowIso,
      },
      { onConflict: 'order_id' }
    );
    await adminClient.from('orders').update({ status: 'in_progress' }).eq('id', orderRow.id);
    await adminClient.from('order_audit_logs').insert({
      order_id: orderRow.id,
      order_ref: orderRef,
      actor_type: 'worker',
      from_status: orderRow.status,
      to_status: 'in_progress',
      note: `Worker ${workerId} started extraction.`,
    });
    return jsonResponse(200, { ok: true, status: 'in_progress' });
  }

  if (jobStatus === 'completed') {
    const fileUrl = typeof body.file_url === 'string' ? body.file_url.trim() : '';
    const format = typeof body.format === 'string' ? body.format : 'csv';
    if (fileUrl && isPublicHttpUrl(fileUrl)) {
      await adminClient.from('deliverables').insert({
        order_id: orderRow.id,
        order_ref: orderRef,
        label: String(body.label ?? `${orderRef} dataset`),
        file_url: fileUrl,
        format,
        row_count: rowsExtracted,
        sha256_checksum:
          typeof body.sha256_checksum === 'string' ? body.sha256_checksum.slice(0, 128) : null,
      });
    }

    await adminClient.from('scraper_jobs').upsert(
      {
        order_id: orderRow.id,
        order_ref: orderRef,
        job_status: 'completed',
        worker_id: workerId,
        rows_extracted: rowsExtracted,
        completed_at: nowIso,
      },
      { onConflict: 'order_id' }
    );
    await adminClient.from('orders').update({ status: 'delivered' }).eq('id', orderRow.id);
    await adminClient.from('order_audit_logs').insert({
      order_id: orderRow.id,
      order_ref: orderRef,
      actor_type: 'worker',
      from_status: orderRow.status,
      to_status: 'delivered',
      note: `Worker ${workerId} completed (${rowsExtracted} rows).`,
    });
    return jsonResponse(200, { ok: true, status: 'delivered' });
  }

  if (jobStatus === 'failed') {
    await adminClient.from('scraper_jobs').upsert(
      {
        order_id: orderRow.id,
        order_ref: orderRef,
        job_status: 'failed',
        worker_id: workerId,
        error_message: errorMessage,
        completed_at: nowIso,
      },
      { onConflict: 'order_id' }
    );
    await adminClient.from('orders').update({ status: 'needs_review' }).eq('id', orderRow.id);
    await adminClient.from('order_audit_logs').insert({
      order_id: orderRow.id,
      order_ref: orderRef,
      actor_type: 'worker',
      from_status: orderRow.status,
      to_status: 'needs_review',
      note: errorMessage || `Worker ${workerId} reported a failure.`,
    });
    return jsonResponse(200, { ok: true, status: 'needs_review' });
  }

  return jsonResponse(400, { error: 'job_status must be running, completed, or failed.' });
}
