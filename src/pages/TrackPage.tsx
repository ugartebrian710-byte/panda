import { AlertCircle, CheckCircle2, Download, Search, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CopyButton } from '../components/CopyButton';
import { StatusBadge } from '../components/StatusBadge';
import { FORMAT_LABELS, formatUsd, isSafeHttpUrl, ORDER_STATUS_META } from '../data/catalog';
import { trackPipelineOrder } from '../lib/supabase';
import type { OrderStatus, PublicOrderTracking } from '../types/pipeline';

interface TrackPageProps {
  initialRef?: string;
  paymentReturned?: boolean;
  onNavigate: (path: string) => void;
}

const STANDARD_STEPS: OrderStatus[] = ['pending_payment', 'paid_queued', 'in_progress', 'delivered'];

function formatTimestamp(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

export function TrackPage({ initialRef, paymentReturned, onNavigate }: TrackPageProps) {
  const [refInput, setRefInput] = useState(initialRef ?? '');
  const [loading, setLoading] = useState(false);
  const [order, setOrder] = useState<PublicOrderTracking | null>(null);
  const [error, setError] = useState<string | null>(null);

  const performLookup = useCallback(async (ref: string) => {
    const cleaned = ref.trim().toUpperCase();
    if (!cleaned) {
      setError('Enter your PIPE-XXXXXX order reference.');
      return;
    }
    setLoading(true);
    setError(null);
    const res = await trackPipelineOrder(cleaned);
    setLoading(false);

    if (res.order) {
      setOrder(res.order);
      setError(null);
    } else {
      setOrder(null);
      setError(res.error || 'Order not found.');
    }
  }, []);

  useEffect(() => {
    if (initialRef) {
      setRefInput(initialRef.toUpperCase());
      void performLookup(initialRef);
    }
  }, [initialRef, performLookup]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void performLookup(refInput);
  };

  const currentStepIdx = order ? STANDARD_STEPS.indexOf(order.status) : -1;

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 py-10 sm:py-14">
      <div className="mb-8">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F8FAFC]">
          Track Pipeline Order
        </h1>
        <p className="mt-2 text-sm text-slate-400">
          Live backend status lookup using your public order reference. Internal database IDs are never exposed.
        </p>
      </div>

      {paymentReturned && (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-sm text-amber-100">
          <ShieldCheck className="h-5 w-5 shrink-0 text-amber-400 mt-0.5" />
          <div>
            <p className="font-semibold">Checkout return received</p>
            <p className="mt-1 text-xs text-amber-100/80 leading-relaxed">
              Returning from Paystack does not mark an order paid on its own. Refresh below to check
              once the signed Paystack webhook transitions the order to <span className="font-mono">paid_queued</span>.
            </p>
          </div>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="flex flex-col sm:flex-row gap-3 rounded-xl border border-[#222631] bg-[#111318] p-4 sm:p-5"
      >
        <div className="flex-1">
          <label htmlFor="track-ref" className="block text-xs font-semibold uppercase tracking-wide text-slate-300 mb-2">
            Order Reference
          </label>
          <input
            id="track-ref"
            type="text"
            value={refInput}
            onChange={(e) => setRefInput(e.target.value.toUpperCase())}
            placeholder="PIPE-8F3K2A"
            className="w-full rounded-lg border border-[#222631] bg-[#0A0B0E] px-3.5 py-2.5 font-mono text-sm uppercase tracking-wider text-[#F8FAFC] placeholder:text-slate-600"
          />
        </div>
        <div className="sm:self-end">
          <button
            type="submit"
            disabled={loading}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-[#22D3EE] px-5 py-2.5 text-sm font-semibold text-[#0A0B0E] hover:bg-[#67E8F9] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Search className="h-4 w-4" />
            <span>{loading ? 'Checking…' : 'Check status'}</span>
          </button>
        </div>
      </form>

      {loading && (
        <div className="mt-6 rounded-xl border border-[#222631] bg-[#111318] p-6 space-y-4 animate-pulse">
          <div className="h-5 w-40 rounded bg-[#1C212B]" />
          <div className="h-4 w-64 rounded bg-[#1C212B]" />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            <div className="h-14 rounded-lg bg-[#161922]" />
            <div className="h-14 rounded-lg bg-[#161922]" />
            <div className="h-14 rounded-lg bg-[#161922]" />
            <div className="h-14 rounded-lg bg-[#161922]" />
          </div>
        </div>
      )}

      {!loading && error && (
        <div role="alert" className="mt-6 flex items-start gap-2.5 rounded-xl border border-red-500/35 bg-red-500/10 p-4 text-sm text-red-200">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {!loading && order && (
        <div className="mt-6 space-y-6">
          <div className="rounded-xl border border-[#222631] bg-[#111318] p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#222631]">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-xl font-bold text-[#F8FAFC] tabular-nums">
                    {order.order_ref}
                  </span>
                  <CopyButton value={order.order_ref} label="Copy ref" />
                </div>
                <p className="mt-1.5 text-sm text-slate-400">
                  {ORDER_STATUS_META[order.status]?.description}
                </p>
              </div>
              <StatusBadge status={order.status} />
            </div>

            <dl className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Package</dt>
                <dd className="mt-1 font-medium text-[#F8FAFC]">{order.tier_name}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Format</dt>
                <dd className="mt-1 font-mono text-xs text-slate-200">{FORMAT_LABELS[order.output_format]}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Amount (USD)</dt>
                <dd className="mt-1 font-mono font-semibold text-[#F8FAFC] tabular-nums">
                  {formatUsd(order.amount_usd)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Last Updated</dt>
                <dd className="mt-1 font-mono text-xs text-slate-300 tabular-nums">
                  {formatTimestamp(order.updated_at)}
                </dd>
              </div>
            </dl>

            {/* Real state milestone strip (no fake progress bars) */}
            <div className="mt-6 pt-5 border-t border-[#222631]">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {STANDARD_STEPS.map((step, idx) => {
                  const completed = currentStepIdx >= 0 && idx < currentStepIdx;
                  const active = order.status === step;
                  return (
                    <div
                      key={step}
                      className={`rounded-lg border px-3 py-2.5 text-xs ${
                        active
                          ? 'border-[#22D3EE]/60 bg-[#22D3EE]/10 text-[#F8FAFC]'
                          : completed
                            ? 'border-emerald-500/35 bg-emerald-500/5 text-emerald-300'
                            : 'border-[#222631] bg-[#0A0B0E] text-slate-500'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-medium">{step}</span>
                        {(completed || active) && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                      </div>
                    </div>
                  );
                })}
              </div>
              {order.payment_verified_at && (
                <p className="mt-3 text-xs font-mono text-slate-400 tabular-nums">
                  Payment verified by webhook: {formatTimestamp(order.payment_verified_at)}
                </p>
              )}
            </div>
          </div>

          {/* Deliverables */}
          <div className="rounded-xl border border-[#222631] bg-[#111318] p-5 sm:p-6">
            <h2 className="text-sm font-semibold text-[#F8FAFC] mb-4">Deliverables</h2>
            {order.deliverables.length === 0 ? (
              <p className="text-sm text-slate-400">
                No files attached yet. Check back once processing finishes and the status updates to{' '}
                <span className="font-mono text-slate-300">delivered</span>.
              </p>
            ) : (
              <div className="divide-y divide-[#222631]">
                {order.deliverables.map((item, idx) => (
                  <div key={item.id ?? `${item.label}-${idx}`} className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#F8FAFC]">{item.label}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs font-mono text-slate-400 tabular-nums">
                        <span>{FORMAT_LABELS[item.format] ?? item.format}</span>
                        {item.row_count !== null && <span>{item.row_count.toLocaleString('en-US')} rows</span>}
                        {item.sha256_checksum && (
                          <span className="truncate max-w-[220px]" title={item.sha256_checksum}>
                            sha256:{item.sha256_checksum.slice(0, 12)}…
                          </span>
                        )}
                      </div>
                    </div>
                    {isSafeHttpUrl(item.file_url) && (
                      <a
                        href={item.file_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#222631] bg-[#161922] px-3.5 py-2 text-xs font-semibold text-[#22D3EE] hover:border-[#22D3EE]/50 transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Download</span>
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <p className="mt-8 text-xs text-slate-500">
        Need help with an order reference?{' '}
        <button
          type="button"
          onClick={() => onNavigate('/contact')}
          className="text-[#22D3EE] hover:underline cursor-pointer"
        >
          Message the contact inbox
        </button>
        .
      </p>
    </div>
  );
}
