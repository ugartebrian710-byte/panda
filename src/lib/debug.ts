const PREFIX = '[Mist&Turf]';

function sanitizeDetails(details: unknown): unknown {
  if (!details || typeof details !== 'object') return details;
  const redactKeys = new Set([
    'password',
    'cardNumber',
    'card_number',
    'cvc',
    'cardCvc',
    'token',
    'access_token',
    'refresh_token',
    'authorization',
    'secret',
    'service_role_key',
  ]);
  const src = details as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(src)) {
    out[k] = redactKeys.has(k) ? '[REDACTED]' : v;
  }
  return out;
}

export function debugInfo(scope: string, message: string, details?: unknown): void {
  if (details !== undefined) {
    console.info(`${PREFIX}[${scope}] ${message}`, sanitizeDetails(details));
  } else {
    console.info(`${PREFIX}[${scope}] ${message}`);
  }
}

export function debugWarn(scope: string, message: string, details?: unknown): void {
  if (details !== undefined) {
    console.warn(`${PREFIX}[${scope}] ${message}`, sanitizeDetails(details));
  } else {
    console.warn(`${PREFIX}[${scope}] ${message}`);
  }
}

export function debugError(
  scope: string,
  message: string,
  error?: unknown,
  hint?: string
): void {
  const errObj =
    error && typeof error === 'object'
      ? (error as {
          message?: string;
          code?: string;
          details?: string;
          hint?: string;
          status?: number;
          name?: string;
        })
      : null;

  console.error(`${PREFIX}[${scope}] ${message}`, {
    name: errObj?.name ?? null,
    code: errObj?.code ?? null,
    status: errObj?.status ?? null,
    message: errObj?.message ?? (typeof error === 'string' ? error : error ?? null),
    details: errObj?.details ?? null,
    supabaseHint: errObj?.hint ?? null,
    fixHint: hint ?? null,
    url: typeof window !== 'undefined' ? window.location.href : null,
    timestamp: new Date().toISOString(),
  });
}

let handlersInstalled = false;

export function installGlobalErrorHandlers(): void {
  if (handlersInstalled || typeof window === 'undefined') return;
  handlersInstalled = true;

  window.addEventListener('error', (event) => {
    debugError(
      'window.onerror',
      event.message || 'Uncaught runtime error',
      event.error,
      `Source: ${event.filename || 'unknown'}:${event.lineno}:${event.colno}`
    );
  });

  window.addEventListener('unhandledrejection', (event) => {
    debugError(
      'unhandledrejection',
      'Unhandled Promise rejection detected',
      event.reason,
      'Inspect the stack trace and network tab for the failing async call.'
    );
  });
}
