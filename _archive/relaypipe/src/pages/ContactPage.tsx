import { AlertCircle, CheckCircle2, Send } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { isSupabaseConfigured, submitContactMessage } from '../lib/supabase';

const TOPICS = [
  'Custom extraction scope',
  'Anti-bot / pagination question',
  'Existing order inquiry',
  'Webhook / scheduled pipeline',
  'Billing & Paystack',
];

export function ContactPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [companyUrl, setCompanyUrl] = useState('');
  const [topic, setTopic] = useState(TOPICS[0]);
  const [message, setMessage] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (name.trim().length < 2) {
      setError('Enter your name.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (message.trim().length < 10) {
      setError('Please include a brief description (at least 10 characters).');
      return;
    }

    setSubmitting(true);
    const res = await submitContactMessage({
      name,
      email,
      company_url: companyUrl,
      topic,
      message,
    });
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error || 'Could not submit your message. Please try again.');
      return;
    }

    setSubmitted(true);
    setName('');
    setEmail('');
    setCompanyUrl('');
    setMessage('');
  };

  return (
    <div className="mx-auto max-w-2xl px-4 sm:px-6 py-10 sm:py-14">
      <div className="mb-8">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F8FAFC]">
          Contact &amp; Custom Scope Inbox
        </h1>
        <p className="mt-2 text-sm text-slate-400">
          Messages are stored securely in Supabase and reviewed inside the Admin Inbox.
        </p>
      </div>

      {!isSupabaseConfigured && (
        <div className="mb-6 flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-amber-100">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
          <span>
            Supabase environment variables are not configured in this preview. Set{' '}
            <span className="font-mono">VITE_SUPABASE_URL</span> and{' '}
            <span className="font-mono">VITE_SUPABASE_ANON_KEY</span> to enable live submissions.
          </span>
        </div>
      )}

      {submitted ? (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-6 space-y-3">
          <div className="flex items-center gap-2 text-emerald-300 font-semibold">
            <CheckCircle2 className="h-5 w-5" />
            <span>Message delivered to inbox</span>
          </div>
          <p className="text-sm text-emerald-100/80 leading-relaxed">
            Your inquiry has been saved. We will review the details and follow up via email.
          </p>
          <button
            type="button"
            onClick={() => setSubmitted(false)}
            className="mt-2 rounded-lg border border-[#222631] bg-[#111318] px-4 py-2 text-xs font-semibold text-[#F1F5F9] hover:border-slate-500 cursor-pointer"
          >
            Send another message
          </button>
        </div>
      ) : (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-5 rounded-xl border border-[#222631] bg-[#111318] p-5 sm:p-6"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label htmlFor="contact-name" className="block text-xs font-semibold uppercase tracking-wide text-slate-300 mb-2">
                Name
              </label>
              <input
                id="contact-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Jane Doe"
                className="w-full rounded-lg border border-[#222631] bg-[#0A0B0E] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder:text-slate-600"
              />
            </div>

            <div>
              <label htmlFor="contact-email-input" className="block text-xs font-semibold uppercase tracking-wide text-slate-300 mb-2">
                Email
              </label>
              <input
                id="contact-email-input"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full rounded-lg border border-[#222631] bg-[#0A0B0E] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder:text-slate-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label htmlFor="contact-company" className="block text-xs font-semibold uppercase tracking-wide text-slate-300 mb-2">
                Company / Target URL <span className="text-slate-500 normal-case font-normal">(optional)</span>
              </label>
              <input
                id="contact-company"
                type="text"
                value={companyUrl}
                onChange={(e) => setCompanyUrl(e.target.value)}
                placeholder="https://example.com"
                className="w-full rounded-lg border border-[#222631] bg-[#0A0B0E] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder:text-slate-600"
              />
            </div>

            <div>
              <label htmlFor="contact-topic" className="block text-xs font-semibold uppercase tracking-wide text-slate-300 mb-2">
                Topic
              </label>
              <select
                id="contact-topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                className="w-full rounded-lg border border-[#222631] bg-[#0A0B0E] px-3.5 py-2.5 text-sm text-[#F8FAFC]"
              >
                {TOPICS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="contact-message" className="block text-xs font-semibold uppercase tracking-wide text-slate-300 mb-2">
              Message
            </label>
            <textarea
              id="contact-message"
              required
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Describe the target source, desired columns, row estimate, and delivery format."
              className="w-full rounded-lg border border-[#222631] bg-[#0A0B0E] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder:text-slate-600"
            />
          </div>

          {error && (
            <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-red-500/35 bg-red-500/10 p-3.5 text-sm text-red-200">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-lg bg-[#22D3EE] px-5 py-2.5 text-sm font-semibold text-[#0A0B0E] hover:bg-[#67E8F9] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <Send className="h-4 w-4" />
            <span>{submitting ? 'Sending…' : 'Send message'}</span>
          </button>
        </form>
      )}
    </div>
  );
}
