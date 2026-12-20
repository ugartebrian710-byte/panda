import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';

export interface NetlifyEvent {
  httpMethod: string;
  headers: Record<string, string | undefined>;
  body: string | null;
  isBase64Encoded?: boolean;
  queryStringParameters?: Record<string, string | undefined> | null;
}

export interface NetlifyResponse {
  statusCode: number;
  headers?: Record<string, string>;
  body: string;
}

export function jsonResponse(
  statusCode: number,
  data: Record<string, unknown>,
  extraHeaders?: Record<string, string>
): NetlifyResponse {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
    body: JSON.stringify(data),
  };
}

export function getEnv(name: string): string {
  return (process.env[name] ?? '').trim();
}

export function getSupabaseAdmin(): SupabaseClient | null {
  const url = getEnv('SUPABASE_URL') || getEnv('VITE_SUPABASE_URL');
  const serviceKey = getEnv('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function getHeader(
  headers: Record<string, string | undefined>,
  name: string
): string {
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target && typeof v === 'string') return v;
  }
  return '';
}

export function safeTimingEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function isPublicHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '169.254.169.254' ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return Boolean(host.includes('.'));
  } catch {
    return false;
  }
}

export function generateOrderRef(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `PIPE-${suffix}`;
}

export async function requireAdminUser(
  event: NetlifyEvent,
  adminClient: SupabaseClient
): Promise<{ userId: string; email: string } | null> {
  const authHeader = getHeader(event.headers, 'authorization');
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  const { data: userData, error: userErr } = await adminClient.auth.getUser(token);
  if (userErr || !userData.user) return null;

  const { data: profile, error: profErr } = await adminClient
    .from('profiles')
    .select('id, email, role')
    .eq('id', userData.user.id)
    .single();

  if (profErr || !profile || profile.role !== 'admin') return null;
  return { userId: String(profile.id), email: String(profile.email) };
}

export async function triggerPipelineDispatchHook(payload: {
  order_ref: string;
  tier_id: string;
  target_urls: string[];
  desired_columns: string;
  output_format: string;
}): Promise<'dispatched' | 'not_configured' | 'failed'> {
  const hookUrl = getEnv('PIPELINE_DISPATCH_WEBHOOK_URL');
  if (!hookUrl) return 'not_configured';
  if (!isPublicHttpUrl(hookUrl)) return 'failed';

  const body = JSON.stringify(payload);
  const secret = getEnv('PIPELINE_WORKER_SECRET');
  const signature = secret
    ? crypto.createHmac('sha256', secret).update(body).digest('hex')
    : '';

  try {
    const res = await fetch(hookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(signature ? { 'x-pipeline-signature': signature } : {}),
      },
      body,
    });
    return res.ok ? 'dispatched' : 'failed';
  } catch {
    return 'failed';
  }
}
