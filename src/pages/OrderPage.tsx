import { AlertCircle, ArrowLeft, Lock } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CopyButton } from '../components/CopyButton';
import {
  FORMAT_LABELS,
  formatUsd,
  isSafeHttpUrl,
} from '../data/catalog';
import { initPaystackCheckout } from '../lib/supabase';
import type { OutputFormat, PipelineTier } from '../types/pipeline';

interface OrderPageProps {
  tiers: PipelineTier[];
  initialTierId?: string;
  userEmail?: string;
  onNavigate: (path: string) => void;
}

const OUTPUT_FORMATS: OutputFormat[] = ['csv_json', 'csv', 'json', 'parquet'];

export function OrderPage({ tiers, initialTierId, userEmail, onNavigate }: OrderPageProps) {
  const defaultTierId = useMemo(() => {
    if (initialTierId && tiers.some((t) => t.id === initialTierId)) {
      return initialTierId;
    }
    return tiers[0]?.id ?? 'starter-snapshot';
  }, [initialTierId, tiers]);

  const [tierId, setTierId] = useState(defaultTierId);
  const [targetUrlsText, setTargetUrlsText] = useState('');
  const [desiredColumns, setDesiredColumns] = useState('name, source_url, category, price, updated_at');
  const [outputFormat, setOutputFormat] = useState<OutputFormat>('csv_json');
  const [contactEmail, setContactEmail] = useState(userEmail ?? '');
  const [customScope, setCustomScope] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdRef, setCreatedRef] = useState<string | null>(null);

  useEffect(() => {
    if (initialTierId && tiers.some((t) => t.id === initialTierId)) {
      setTierId(initialTierId);
    }
  }, [initialTierId, tiers]);

  useEffect(() => {
    if (userEmail && !contactEmail) {
      setContactEmail(userEmail);
    }
  }, [userEmail, contactEmail]);

  const selectedTier = tiers.find((t) => t.id === tierId) ?? tiers[0];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setCreatedRef(null);

    const urls = targetUrlsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    if (urls.length === 0) {
      setError('Enter at least one target URL (one per line).');
      return;
    }
    if (urls.length > 20) {
      setError('Limit intake submissions to 20 URLs. Use the Contact form for larger lists.');
      return;
    }
    const invalidUrl = urls.find((u) => !isSafeHttpUrl(u));
    if (invalidUrl) {
      setError(`Invalid URL format: "${invalidUrl}". Use full https:// or http:// addresses.`);
      return;
    }
    if (desiredColumns.trim().length < 3) {
      setError('Specify the desired output columns or fields.');
      return;
    }
    if (!contactEmail.trim() || !contactEmail.includes('@')) {
      setError('Enter a valid contact email for order confirmation and delivery.');
      return;
    }

    setSubmitting(true);
    const result = await initPaystackCheckout({
      tier_id: selectedTier.id,
      target_urls: urls,
      desired_columns: desiredColumns.trim(),
      output_format: outputFormat,
      contact_email: contactEmail.trim().toLowerCase(),
      custom_scope: customScope.trim(),
      currency: 'USD',
    });
    setSubmitting(false);

    if (result.order_ref) {
      setCreatedRef(result.order_ref);
    }

    if (!result.ok || !result.authorization_url) {
      setError(
        result.error ||
          'Checkout could not be initialized. No payment has been recorded.'
      );
      return;
    }

    // Validate Paystack redirect URL before leaving the page
    if (isSafeHttpUrl(result.authorization_url)) {
      window.location.href = result.authorization_url;
    } else {
      setError('Received an invalid payment redirect URL from the server.');
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 py-10 sm:py-14">
      <button
        type="button"
        onClick={() => onNavigate('/')}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-[#F8FAFC] mb-6 cursor-pointer"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Back to packages</span>
      </button>

      <div className="mb-8">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F8FAFC]">
          Start a Pipeline Order
        </h1>
        <p className="mt-2 text-sm text-slate-400">
          Your order receives a <span className="font-mono text-slate-300">PIPE-XXXXXX</span> reference
          and moves to <span className="font-mono text-slate-300">paid_queued</span> only after our
          server verifies the Paystack webhook.
        </p>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left: Form Inputs */}
        <div className="lg:col-span-2 space-y-6 rounded-xl border border-[#222631] bg-[#111318] p-5 sm:p-6">
          <div>
            <label htmlFor="tier-select" className="block text-xs font-semibold uppercase tracking-wide text-slate-300 mb-2">
              Pipeline Package
            </label>
            <select
              id="tier-select"
              value={tierId}
              onChange={(e) => setTierId(e.target.value)}
              className="w-full rounded-lg border border-[#222631] bg-[#0A0B0E] px-3.5 py-2.5 text-sm text-[#F8FAFC]"
            >
              {tiers.map((tier) => (
                <option key={tier.id} value={tier.id}>
                  {tier.name} — {formatUsd(tier.price_usd)}
                  {tier.is_custom ? '+' : ''} USD
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="target-urls" className="block text-xs font-semibold uppercase tracking-wide text-slate-300 mb-2">
              Target Source URL(s)
            </label>
            <textarea
              id="target-urls"
              required
              rows={4}
              value={targetUrlsText}
              onChange={(e) => setTargetUrlsText(e.target.value)}
              placeholder={'https://example.com/directory\nhttps://example.com/catalog?page=1'}
              className="w-full rounded-lg border border-[#222631] bg-[#0A0B0E] px-3.5 py-2.5 font-mono text-xs text-[#F8FAFC] placeholder:text-slate-600 leading-relaxed"
            />
            <p className="mt-1.5 text-xs text-slate-500">
              One public <span className="font-mono">https://</span> or <span className="font-mono">http://</span> URL per line (max 20).
            </p>
          </div>

          <div>
            <label htmlFor="desired-columns" className="block text-xs font-semibold uppercase tracking-wide text-slate-300 mb-2">
              Desired Columns / Fields
            </label>
            <input
              id="desired-columns"
              type="text"
              required
              value={desiredColumns}
              onChange={(e) => setDesiredColumns(e.target.value)}
              placeholder="product_name, price_usd, sku, category, source_url"
              className="w-full rounded-lg border border-[#222631] bg-[#0A0B0E] px-3.5 py-2.5 font-mono text-xs text-[#F8FAFC] placeholder:text-slate-600"
            />
          </div>

          <div>
            <label htmlFor="output-format" className="block text-xs font-semibold uppercase tracking-wide text-slate-300 mb-2">
              Output Format
            </label>
            <select
              id="output-format"
              value={outputFormat}
              onChange={(e) => setOutputFormat(e.target.value as OutputFormat)}
              className="w-full rounded-lg border border-[#222631] bg-[#0A0B0E] px-3.5 py-2.5 text-sm text-[#F8FAFC]"
            >
              {OUTPUT_FORMATS.map((fmt) => (
                <option key={fmt} value={fmt}>
                  {FORMAT_LABELS[fmt]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="contact-email" className="block text-xs font-semibold uppercase tracking-wide text-slate-300 mb-2">
              Contact Email
            </label>
            <input
              id="contact-email"
              type="email"
              required
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="you@company.com"
              className="w-full rounded-lg border border-[#222631] bg-[#0A0B0E] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder:text-slate-600"
            />
          </div>

          <div>
            <label htmlFor="custom-scope" className="block text-xs font-semibold uppercase tracking-wide text-slate-300 mb-2">
              Notes / Pagination / Custom Scope <span className="text-slate-500 normal-case font-normal">(optional)</span>
            </label>
            <textarea
              id="custom-scope"
              rows={3}
              value={customScope}
              onChange={(e) => setCustomScope(e.target.value)}
              placeholder="Pagination rules, deduplication keys, date filters, or scheduling preferences."
              className="w-full rounded-lg border border-[#222631] bg-[#0A0B0E] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder:text-slate-600"
            />
          </div>

          {error && (
            <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-red-500/35 bg-red-500/10 p-3.5 text-sm text-red-200">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
              <div className="space-y-1.5">
                <p>{error}</p>
                {createdRef && (
                  <div className="flex items-center gap-2 pt-1">
                    <span className="font-mono text-xs text-slate-200">{createdRef}</span>
                    <CopyButton value={createdRef} label="Copy ref" />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right: Order Summary */}
        <aside className="space-y-5">
          <div className="rounded-xl border border-[#222631] bg-[#111318] p-5">
            <h2 className="text-sm font-semibold text-[#F8FAFC] pb-3 border-b border-[#222631]">
              Order Summary
            </h2>

            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex items-start justify-between gap-3">
                <dt className="text-slate-400">Package</dt>
                <dd className="text-right font-medium text-[#F8FAFC]">{selectedTier?.name}</dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-slate-400">Format</dt>
                <dd className="font-mono text-xs text-slate-200">{FORMAT_LABELS[outputFormat]}</dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-slate-400">Turnaround</dt>
                <dd className="text-right text-xs text-slate-300">{selectedTier?.turnaround_label}</dd>
              </div>
              <div className="pt-3 border-t border-[#222631] flex items-baseline justify-between gap-3">
                <dt className="font-medium text-slate-300">Total (USD)</dt>
                <dd className="font-mono text-xl font-bold text-[#F8FAFC] tabular-nums">
                  {formatUsd(selectedTier?.price_usd ?? 49)}
                  {selectedTier?.is_custom ? '+' : ''}
                </dd>
              </div>
            </dl>

            <p className="mt-4 text-[11px] leading-relaxed text-slate-500">
              Pricing is verified server-side against the active catalog before Paystack initialization.
              Orders are billed globally in USD via card checkout.
            </p>

            <button
              type="submit"
              disabled={submitting}
              className="mt-5 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#22D3EE] px-4 py-3 text-sm font-semibold text-[#0A0B0E] hover:bg-[#67E8F9] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Lock className="h-4 w-4" />
              <span>{submitting ? 'Initializing Paystack…' : 'Proceed to Paystack'}</span>
            </button>
          </div>

          <div className="rounded-xl border border-[#222631] bg-[#111318] p-4 text-xs text-slate-400 leading-relaxed">
            <p className="font-semibold text-slate-200 mb-1">Server-verified payments</p>
            Browser redirects never mark orders paid. Fulfillment begins strictly after Paystack
            HMAC SHA-512 webhook verification succeeds.
          </div>
        </aside>
      </form>
    </div>
  );
}
