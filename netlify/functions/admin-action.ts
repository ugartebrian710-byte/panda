import {
  getSupabaseAdmin,
  isPublicHttpUrl,
  jsonResponse,
  requireAdminUser,
  triggerPipelineDispatchHook,
  type NetlifyEvent,
  type NetlifyResponse,
} from './_lib/supabaseAdmin';

const VALID_ORDER_STATUSES = new Set([
  'pending_payment',
  'paid_queued',
  'in_progress',
  'delivered',
  'needs_review',
  'refunded',
]);

const VALID_MESSAGE_STATUSES = new Set(['unread', 'read', 'archived']);
const VALID_FORMATS = new Set(['csv', 'json', 'csv_json', 'parquet']);

export async function handler(event: NetlifyEvent): Promise<NetlifyResponse> {
  if (event.httpMethod !== 'POST') {
    return jsonResponse(405, { error: 'Method not allowed' });
  }

  const adminClient = getSupabaseAdmin();
  if (!adminClient) {
    return jsonResponse(503, { error: 'Supabase admin client not configured.' });
  }

  const adminUser = await requireAdminUser(event, adminClient);
  if (!adminUser) {
    return jsonResponse(403, { error: 'Admin authorization required.' });
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(event.body || '{}') as Record<string, unknown>;
  } catch {
    return jsonResponse(400, { error: 'Invalid JSON request body.' });
  }

  const action = String(body.action ?? '');

  if (action === 'update_order_status') {
    const orderRef = String(body.order_ref ?? '').trim().toUpperCase();
    const nextStatus = String(body.status ?? '');
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '';

    if (!VALID_ORDER_STATUSES.has(nextStatus)) {
      return jsonResponse(400, { error: 'Invalid order status.' });
    }

    const { data: currentOrder, error: findErr } = await adminClient
      .from('orders')
      .select('id, order_ref, status')
      .eq('order_ref', orderRef)
      .single();

    if (findErr || !currentOrder) {
      return jsonResponse(404, { error: 'Order not found.' });
    }

    const { error: updErr } = await adminClient
      .from('orders')
      .update({ status: nextStatus })
      .eq('id', currentOrder.id);

    if (updErr) {
      return jsonResponse(500, { error: 'Failed to update order status.' });
    }

    await adminClient.from('order_audit_logs').insert({
      order_id: currentOrder.id,
      order_ref: currentOrder.order_ref,
      actor_id: adminUser.userId,
      actor_type: 'admin',
      from_status: currentOrder.status,
      to_status: nextStatus,
      note: note || `Updated by ${adminUser.email}.`,
    });

    return jsonResponse(200, { ok: true, order_ref: orderRef, status: nextStatus });
  }

  if (action === 'attach_deliverable') {
    const orderRef = String(body.order_ref ?? '').trim().toUpperCase();
    const label = String(body.label ?? '').trim().slice(0, 120);
    const fileUrl = String(body.file_url ?? '').trim();
    const format = String(body.format ?? 'csv');
    const rowCount =
      body.row_count === null || body.row_count === undefined || body.row_count === ''
        ? null
        : Math.max(0, Math.floor(Number(body.row_count)));
    const sha256 =
      typeof body.sha256_checksum === 'string' && body.sha256_checksum.trim()
        ? body.sha256_checksum.trim().slice(0, 128)
        : null;

    if (!label || !isPublicHttpUrl(fileUrl) || !VALID_FORMATS.has(format)) {
      return jsonResponse(400, {
        error: 'Provide a valid label, public https:// file URL, and format.',
      });
    }

    const { data: orderRow, error: findErr } = await adminClient
      .from('orders')
      .select('id, order_ref, status')
      .eq('order_ref', orderRef)
      .single();

    if (findErr || !orderRow) {
      return jsonResponse(404, { error: 'Order not found.' });
    }

    const { data: created, error: insErr } = await adminClient
      .from('deliverables')
      .insert({
        order_id: orderRow.id,
        order_ref: orderRow.order_ref,
        label,
        file_url: fileUrl,
        format,
        row_count: rowCount,
        sha256_checksum: sha256,
        uploaded_by: adminUser.userId,
      })
      .select()
      .single();

    if (insErr) {
      return jsonResponse(500, { error: 'Failed to attach deliverable.' });
    }

    if (body.mark_delivered === true) {
      await adminClient.from('orders').update({ status: 'delivered' }).eq('id', orderRow.id);
      await adminClient.from('order_audit_logs').insert({
        order_id: orderRow.id,
        order_ref: orderRow.order_ref,
        actor_id: adminUser.userId,
        actor_type: 'admin',
        from_status: orderRow.status,
        to_status: 'delivered',
        note: `Deliverable attached (${label}).`,
      });
    }

    return jsonResponse(200, { ok: true, deliverable: created });
  }

  if (action === 'update_contact_status') {
    const id = String(body.id ?? '').trim();
    const status = String(body.status ?? '');
    const adminNotes = typeof body.admin_notes === 'string' ? body.admin_notes.slice(0, 2000) : '';

    if (!id || !VALID_MESSAGE_STATUSES.has(status)) {
      return jsonResponse(400, { error: 'Invalid contact message update.' });
    }

    const { error } = await adminClient
      .from('contact_messages')
      .update({ status, admin_notes: adminNotes })
      .eq('id', id);

    if (error) {
      return jsonResponse(500, { error: 'Failed to update contact message.' });
    }

    return jsonResponse(200, { ok: true });
  }

  if (action === 'dispatch_pipeline') {
    const orderRef = String(body.order_ref ?? '').trim().toUpperCase();
    const { data: orderRow, error } = await adminClient
      .from('orders')
      .select('id, order_ref, tier_id, target_urls, desired_columns, output_format')
      .eq('order_ref', orderRef)
      .single();

    if (error || !orderRow) {
      return jsonResponse(404, { error: 'Order not found.' });
    }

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

    return jsonResponse(200, { ok: true, dispatch_hook_status: dispatchStatus });
  }

  return jsonResponse(400, { error: 'Unsupported admin action.' });
}
