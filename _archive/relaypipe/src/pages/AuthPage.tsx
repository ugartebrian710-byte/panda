import { AlertCircle, ArrowRight, LogOut, ShieldCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { CopyButton } from '../components/CopyButton';
import { StatusBadge } from '../components/StatusBadge';
import { FORMAT_LABELS, formatUsd } from '../data/catalog';
import { fetchCustomerOrders, isSupabaseConfigured, supabase } from '../lib/supabase';
import type { PublicOrderTracking, UserProfile } from '../types/pipeline';

interface AuthPageProps {
  profile: UserProfile | null;
  onAuthChanged: () => void;
  onNavigate: (path: string) => void;
}

export function AuthPage({ profile, onAuthChanged, onNavigate }: AuthPageProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [orders, setOrders] = useState<PublicOrderTracking[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);

  useEffect(() => {
    if (!profile) {
      setOrders([]);
      return;
    }
    setOrdersLoading(true);
    void fetchCustomerOrders().then((rows) => {
      setOrders(rows);
      setOrdersLoading(false);
    });
  }, [profile]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!supabase) {
      setError('Supabase authentication is not configured yet (set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY).');
      return;
    }

    setBusy(true);
    if (mode === 'signin') {
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      setBusy(false);
      if (signInErr) {
        setError(signInErr.message);
        return;
      }
      onAuthChanged();
    } else {
      const { data, error: signUpErr } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { full_name: fullName.trim() || null },
        },
      });
      setBusy(false);
      if (signUpErr) {
        setError(signUpErr.message);
        return;
      }
      if (data.session) {
        onAuthChanged();
      } else {
        setNotice('Account created. Check your email inbox to confirm your address before signing in.');
        setMode('signin');
      }
    }
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    onAuthChanged();
  };

  if (profile) {
    return (
      <div className="mx-auto max-w-4xl px-4 sm:px-6 py-10 sm:py-14 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-[#222631] bg-[#111318] p-6">
          <div>
            <p className="text-xs font-mono uppercase text-slate-400">Signed in as {profile.role}</p>
            <h1 className="mt-1 text-xl font-bold text-[#F8FAFC]">{profile.email}</h1>
            {profile.full_name && <p className="text-sm text-slate-400">{profile.full_name}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {profile.role === 'admin' && (
              <button
                type="button"
                onClick={() => onNavigate('/admin')}
                className="inline-flex items-center gap-2 rounded-lg bg-[#22D3EE] px-4 py-2 text-sm font-semibold text-[#0A0B0E] hover:bg-[#67E8F9] cursor-pointer"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>Open Admin Console</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex items-center gap-2 rounded-lg border border-[#222631] bg-[#161922] px-4 py-2 text-sm font-medium text-slate-200 hover:border-slate-500 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign out</span>
            </button>
          </div>
        </div>

        <section className="rounded-xl border border-[#222631] bg-[#111318] overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#222631] px-5 py-4">
            <h2 className="text-sm font-semibold text-[#F8FAFC]">Your Pipeline Orders</h2>
            <button
              type="button"
              onClick={() => onNavigate('/order')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#22D3EE] hover:underline cursor-pointer"
            >
              <span>New order</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {ordersLoading ? (
            <div className="p-6 space-y-3 animate-pulse">
              <div className="h-10 rounded bg-[#161922]" />
              <div className="h-10 rounded bg-[#161922]" />
            </div>
          ) : orders.length === 0 ? (
            <div className="p-6 text-sm text-slate-400">
              No orders linked to this account yet. You can also track any order by reference on the Track Order page.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#222631] text-xs font-mono text-slate-400">
                  <tr>
                    <th className="px-5 py-3">Order Ref</th>
                    <th className="px-5 py-3">Package</th>
                    <th className="px-5 py-3">Format</th>
                    <th className="px-5 py-3 text-right">Amount</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Track</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#222631]">
                  {orders.map((ord) => (
                    <tr key={ord.order_ref} className="hover:bg-[#161922]">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-medium text-[#F8FAFC]">{ord.order_ref}</span>
                          <CopyButton value={ord.order_ref} />
                        </div>
                      </td>
                      <td className="px-5 py-3 text-slate-300">{ord.tier_name}</td>
                      <td className="px-5 py-3 font-mono text-xs text-slate-400">{FORMAT_LABELS[ord.output_format]}</td>
                      <td className="px-5 py-3 text-right font-mono text-xs text-[#F8FAFC] tabular-nums">
                        {formatUsd(ord.amount_usd)}
                      </td>
                      <td className="px-5 py-3">
                        <StatusBadge status={ord.status} />
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/track?ref=${encodeURIComponent(ord.order_ref)}`)}
                          className="text-xs font-semibold text-[#22D3EE] hover:underline cursor-pointer"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md px-4 sm:px-6 py-12 sm:py-16">
      <div className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">
          {mode === 'signin' ? 'Sign in to RelayPipe' : 'Create an account'}
        </h1>
        <p className="mt-2 text-sm text-slate-400">
          Access your saved order references. Admin access is strictly enforced via Supabase role policies.
        </p>
      </div>

      {!isSupabaseConfigured && (
        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-amber-100">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
          <span>
            Supabase is not configured in this environment. Set{' '}
            <span className="font-mono">VITE_SUPABASE_URL</span> and{' '}
            <span className="font-mono">VITE_SUPABASE_ANON_KEY</span>.
          </span>
        </div>
      )}

      <div className="rounded-xl border border-[#222631] bg-[#111318] p-6">
        <div className="mb-6 grid grid-cols-2 rounded-lg border border-[#222631] bg-[#0A0B0E] p-1">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setError(null);
            }}
            className={`rounded-md py-1.5 text-xs font-semibold cursor-pointer ${
              mode === 'signin' ? 'bg-[#1C212B] text-[#F8FAFC]' : 'text-slate-400'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
            className={`rounded-md py-1.5 text-xs font-semibold cursor-pointer ${
              mode === 'signup' ? 'bg-[#1C212B] text-[#F8FAFC]' : 'text-slate-400'
            }`}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {mode === 'signup' && (
            <div>
              <label htmlFor="auth-name" className="block text-xs font-semibold uppercase tracking-wide text-slate-300 mb-2">
                Full Name <span className="text-slate-500 normal-case font-normal">(optional)</span>
              </label>
              <input
                id="auth-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your name"
                className="w-full rounded-lg border border-[#222631] bg-[#0A0B0E] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder:text-slate-600"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-semibold uppercase tracking-wide text-slate-300 mb-2">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              className="w-full rounded-lg border border-[#222631] bg-[#0A0B0E] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder:text-slate-600"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-semibold uppercase tracking-wide text-slate-300 mb-2">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-lg border border-[#222631] bg-[#0A0B0E] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder:text-slate-600"
            />
          </div>

          {notice && (
            <div className="rounded-lg border border-cyan-500/35 bg-cyan-500/10 p-3 text-xs text-cyan-100">
              {notice}
            </div>
          )}

          {error && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-200">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-[#22D3EE] px-4 py-2.5 text-sm font-semibold text-[#0A0B0E] hover:bg-[#67E8F9] disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Please wait…' : mode === 'signin' ? 'Sign In' : 'Create Account'}
          </button>
        </form>
      </div>
    </div>
  );
}
