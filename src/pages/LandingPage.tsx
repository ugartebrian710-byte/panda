import { ArrowRight, Check, Database, FileSpreadsheet, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { CopyButton } from '../components/CopyButton';
import {
  formatUsd,
  INTAKE_RULES,
  SAMPLE_MOCK_CSV,
  SAMPLE_MOCK_JSON,
} from '../data/catalog';
import type { PipelineTier } from '../types/pipeline';

interface LandingPageProps {
  tiers: PipelineTier[];
  onNavigate: (path: string) => void;
}

export function LandingPage({ tiers, onNavigate }: LandingPageProps) {
  const [schemaTab, setSchemaTab] = useState<'json' | 'csv'>('json');

  const activeSchema = schemaTab === 'json' ? SAMPLE_MOCK_JSON : SAMPLE_MOCK_CSV;

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6">
      {/* Hero */}
      <section className="py-16 sm:py-24 border-b border-[#222631]">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-md border border-[#222631] bg-[#111318] px-3 py-1 text-xs font-medium text-slate-300 mb-6">
            <Database className="h-3.5 w-3.5 text-[#22D3EE]" />
            <span>Automated Scraper &amp; Data Pipeline Delivery</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-[#F8FAFC] leading-[1.12]">
            Structured web data, delivered as clean pipelines.
          </h1>

          <p className="mt-5 text-base sm:text-lg text-slate-400 leading-relaxed max-w-2xl">
            Submit your target public URLs and required columns. Receive deduplicated, schema-normalized
            CSV, JSON, or Parquet datasets with checksums and real-time order tracking.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/order')}
              className="inline-flex items-center gap-2 rounded-lg bg-[#22D3EE] px-5 py-3 text-sm font-semibold text-[#0A0B0E] hover:bg-[#67E8F9] transition-colors cursor-pointer"
            >
              <span>Start an order</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/track')}
              className="inline-flex items-center gap-2 rounded-lg border border-[#222631] bg-[#111318] px-5 py-3 text-sm font-semibold text-[#F1F5F9] hover:border-slate-500 transition-colors cursor-pointer"
            >
              <span>Track order</span>
            </button>
          </div>
        </div>

        {/* Concise factual workflow strip */}
        <div className="mt-14 grid grid-cols-1 sm:grid-cols-3 gap-6 pt-8 border-t border-[#222631]">
          <div>
            <p className="font-mono text-xs text-[#22D3EE] tabular-nums">STEP 01</p>
            <p className="mt-1.5 text-sm font-semibold text-[#F8FAFC]">Scope &amp; checkout</p>
            <p className="mt-1 text-sm text-slate-400">
              Select a package, enter public source URLs, define columns, and pay via Paystack.
            </p>
          </div>
          <div>
            <p className="font-mono text-xs text-[#22D3EE] tabular-nums">STEP 02</p>
            <p className="mt-1.5 text-sm font-semibold text-[#F8FAFC]">Verified queue</p>
            <p className="mt-1 text-sm text-slate-400">
              Orders enter <span className="font-mono text-xs text-slate-300">paid_queued</span> only after
              server-side webhook verification.
            </p>
          </div>
          <div>
            <p className="font-mono text-xs text-[#22D3EE] tabular-nums">STEP 03</p>
            <p className="mt-1.5 text-sm font-semibold text-[#F8FAFC]">Checksummed delivery</p>
            <p className="mt-1 text-sm text-slate-400">
              Track progress with your <span className="font-mono text-xs text-slate-300">PIPE-XXXXXX</span>{' '}
              reference and download verified files.
            </p>
          </div>
        </div>
      </section>

      {/* Pricing Tiers */}
      <section id="packages" className="py-16 sm:py-20 border-b border-[#222631]">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F8FAFC]">
              Pipeline Packages
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              Fixed global USD pricing with transparent row limits and turnaround expectations.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {tiers.map((tier) => {
            const isPopular = tier.id === 'growth-pipeline';
            return (
              <div
                key={tier.id}
                className={`flex flex-col rounded-xl border p-6 transition-colors ${
                  isPopular
                    ? 'border-[#22D3EE]/50 bg-[#111318]'
                    : 'border-[#222631] bg-[#111318] hover:border-slate-600'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold text-[#F8FAFC]">{tier.name}</h3>
                    <p className="mt-1 text-xs font-mono text-slate-400">{tier.turnaround_label}</p>
                  </div>
                  {isPopular && (
                    <span className="rounded border border-[#22D3EE]/40 bg-[#22D3EE]/10 px-2 py-0.5 text-[11px] font-semibold text-[#22D3EE] whitespace-nowrap">
                      Standard
                    </span>
                  )}
                </div>

                <div className="mt-6 pb-6 border-b border-[#222631]">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-3xl font-bold text-[#F8FAFC] font-mono tabular-nums">
                      {formatUsd(tier.price_usd)}
                      {tier.is_custom ? '+' : ''}
                    </span>
                    <span className="text-xs font-medium text-slate-400">USD</span>
                  </div>
                  <p className="mt-3 text-sm text-slate-400 leading-relaxed">{tier.summary}</p>
                </div>

                <ul className="mt-6 flex-1 space-y-3">
                  {tier.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2.5 text-sm text-slate-300">
                      <Check className="h-4 w-4 shrink-0 text-[#22D3EE] mt-0.5" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  onClick={() => onNavigate(`/order?tier=${encodeURIComponent(tier.id)}`)}
                  className={`mt-8 w-full inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
                    isPopular
                      ? 'bg-[#22D3EE] text-[#0A0B0E] hover:bg-[#67E8F9]'
                      : 'border border-[#222631] bg-[#161922] text-[#F1F5F9] hover:border-slate-500'
                  }`}
                >
                  <span>{tier.is_custom ? 'Request custom scope' : `Order ${tier.name}`}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            );
          })}
        </div>

        <p className="mt-5 text-xs text-slate-500">
          All packages are billed globally in USD via card checkout on Paystack.
        </p>
      </section>

      {/* Intake Rules */}
      <section className="py-16 sm:py-20 border-b border-[#222631]">
        <div className="mb-10 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-mono text-[#22D3EE] mb-2">
            <ShieldCheck className="h-4 w-4" />
            <span>INTAKE &amp; FULFILLMENT RULES</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F8FAFC]">
            What qualifies for extraction
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {INTAKE_RULES.map((rule) => (
            <div key={rule.title} className="border-t border-[#222631] pt-5">
              <h3 className="text-sm font-semibold text-[#F8FAFC]">{rule.title}</h3>
              <p className="mt-2.5 text-sm text-slate-400 leading-relaxed">{rule.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Sample Output Schema Preview */}
      <section className="py-16 sm:py-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-mono text-amber-300 mb-2">
              <FileSpreadsheet className="h-4 w-4" />
              <span>SAMPLE MOCK SCHEMA PREVIEW — NOT CLIENT DATA</span>
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">
              Output schema example
            </h2>
            <p className="mt-1.5 text-sm text-slate-400">
              Illustrative mock rows showing column normalization, UTC timestamps, and explicit nulls.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex items-center rounded-lg border border-[#222631] bg-[#111318] p-1">
              <button
                type="button"
                onClick={() => setSchemaTab('json')}
                className={`rounded-md px-3 py-1 text-xs font-mono font-medium transition-colors cursor-pointer ${
                  schemaTab === 'json' ? 'bg-[#1C212B] text-[#22D3EE]' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                JSON
              </button>
              <button
                type="button"
                onClick={() => setSchemaTab('csv')}
                className={`rounded-md px-3 py-1 text-xs font-mono font-medium transition-colors cursor-pointer ${
                  schemaTab === 'csv' ? 'bg-[#1C212B] text-[#22D3EE]' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                CSV
              </button>
            </div>
            <CopyButton value={activeSchema} label="Copy sample" />
          </div>
        </div>

        <div className="rounded-xl border border-[#222631] bg-[#111318] overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#222631] px-4 py-2.5 text-xs font-mono text-slate-400">
            <span>sample_mock_output.{schemaTab}</span>
            <span>UTC ISO-8601 · UTF-8</span>
          </div>
          <pre className="overflow-x-auto p-4 sm:p-5 text-xs sm:text-[13px] leading-relaxed font-mono text-slate-200">
            <code>{activeSchema}</code>
          </pre>
        </div>

        <div className="mt-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-[#222631] bg-[#111318] p-6">
          <div>
            <h3 className="text-base font-semibold text-[#F8FAFC]">Need custom selectors or a recurring job?</h3>
            <p className="mt-1 text-sm text-slate-400">
              Send your target source and column list through our intake inbox before paying.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('/contact')}
              className="rounded-lg border border-[#222631] bg-[#161922] px-4 py-2.5 text-sm font-semibold text-[#F1F5F9] hover:border-slate-500 transition-colors cursor-pointer"
            >
              Contact inbox
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/order')}
              className="rounded-lg bg-[#22D3EE] px-4 py-2.5 text-sm font-semibold text-[#0A0B0E] hover:bg-[#67E8F9] transition-colors cursor-pointer"
            >
              Start an order
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
