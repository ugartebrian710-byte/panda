import {
  AlertCircle,
  ExternalLink,
  Inbox,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  Terminal,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { CopyButton } from '../components/CopyButton';
import { StatusBadge } from '../components/StatusBadge';
import { FORMAT_LABELS, formatUsd, isSafeHttpUrl } from '../data/catalog';
import {
  adminAttachDeliverable,
  adminDispatchPipeline,
  adminUpdateMessage,
  adminUpdateOrderStatus,
  fetchAdminMessages,
  fetchAdminOrders,
  fetchAdminScraperJobs,
  fetchOrderDetailsAdmin,
  supabase,
} from '../lib/supabase';
import type {
  AdminOrderRow,
  ContactMessageRow,
  DeliverableRecord,
  MessageStatus,
  OrderAuditLog,
  OrderStatus,
  OutputFormat,
  ScraperJobRow,
  TableDensity,
  UserProfile,
} from '../types/pipeline';

interface AdminPageProps {
  profile: UserProfile | null;
  authLoading: boolean;
  onNavigate: (path: string) => void;
}

type AdminTab = 'orders' | 'inbox' | 'queue';

const ALL_STATUSES: OrderStatus[] = [
  'pending_payment',
  'paid_queued',
  'in_progress',
  'delivered',
  'needs_review',
  'refunded',
];

const DENSITY_ROW_CLASS: Record<TableDensity, string> = {
  comfortable: 'py-4 px-4',
  compact: 'py-2.5 px-3',
  dense: 'py-1.5 px-2.5 text-xs',
};

function fmtTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toISOString().replace('T', ' ').slice(0, 16);
}

export function AdminPage({ profile, authLoading, onNavigate }: AdminPageProps) {
  const [tab, setTab] = useState<AdminTab>('orders');
  const [density, setDensity] = useState<TableDensity>('compact');

  const [orders, setOrders] = useState<AdminOrderRow[]>([]);
  const [messages, setMessages] = useState<ContactMessageRow[]>([]);
  const [jobs, setJobs] = useState<ScraperJobRow[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Filters
  const [orderSearch, setOrderSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [msgSearch, setMsgSearch] = useState('');
  const [msgFilter, setMsgFilter] = useState<'all' | MessageStatus>('all');

  // Selected order drawer
  const [selectedOrder, setSelectedOrder] = useState<AdminOrderRow | null>(null);
  const [detailDeliverables, setDetailDeliverables] = useState<DeliverableRecord[]>([]);
  const [detailLogs, setDetailLogs] = useState<OrderAuditLog[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);

  // Order mutation state
  const [nextStatus, setNextStatus] = useState<OrderStatus>('in_progress');
  const [statusNote, setStatusNote] = useState('');
  const [delLabel, setDelLabel] = useState('Cleaned dataset');
  const [delUrl, setDelUrl] = useState('');
  const [delFormat, setDelFormat] = useState<OutputFormat>('csv');
  const [delRows, setDelRows] = useState('');
  const [delSha, setDelSha] = useState('');
  const [delMarkDelivered, setDelMarkDelivered] = useState(true);
  const [mutating, setMutating] = useState(false);

  // Selected message note editing
  const [activeNotes, setActiveNotes] = useState<Record<string, string>>({});

  const loadAll = useCallback(async () => {
    if (profile?.role !== 'admin') return;
    setLoadingData(true);
    const [ordRows, msgRows, jobRows] = await Promise.all([
      fetchAdminOrders(),
      fetchAdminMessages(),
      fetchAdminScraperJobs(),
    ]);
    setOrders(ordRows);
    setMessages(msgRows);
    setJobs(jobRows);
    setLoadingData(false);
  }, [profile]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Realtime refresh subscriptions when admin is viewing
  useEffect(() => {
    const client = supabase;
    if (profile?.role !== 'admin' || !client) return;
    const channel = client
      .channel('relaypipe-admin-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
        void fetchAdminOrders().then(setOrders);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'contact_messages' }, () => {
        void fetchAdminMessages().then(setMessages);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'scraper_jobs' }, () => {
        void fetchAdminScraperJobs().then(setJobs);
      })
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [profile]);

  const openOrder = async (ord: AdminOrderRow) => {
    setSelectedOrder(ord);
    setNextStatus(ord.status);
    setDelFormat(ord.output_format === 'csv_json' ? 'csv' : ord.output_format);
    setStatusNote('');
    setDetailLoading(true);
    const details = await fetchOrderDetailsAdmin(ord.order_ref);
    setDetailDeliverables(details.deliverables);
    setDetailLogs(details.auditLogs);
    setDetailLoading(false);
  };

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((ord) => {
      if (statusFilter !== 'all' && ord.status !== statusFilter) return false;
      if (!q) return true;
      return (
        ord.order_ref.toLowerCase().includes(q) ||
        ord.contact_email.toLowerCase().includes(q) ||
        ord.tier_name.toLowerCase().includes(q) ||
        (ord.paystack_reference ?? '').toLowerCase().includes(q)
      );
    });
  }, [orders, orderSearch, statusFilter]);

  const filteredMessages = useMemo(() => {
    const q = msgSearch.trim().toLowerCase();
    return messages.filter((m) => {
      if (msgFilter !== 'all' && m.status !== msgFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.topic.toLowerCase().includes(q) ||
        m.message.toLowerCase().includes(q)
      );
    });
  }, [messages, msgSearch, msgFilter]);

  const unreadCount = useMemo(
    () => messages.filter((m) => m.status === 'unread').length,
    [messages]
  );

  const handleStatusSave = async () => {
    if (!selectedOrder) return;
    setMutating(true);
    setFeedback(null);
    const res = await adminUpdateOrderStatus(selectedOrder.order_ref, nextStatus, statusNote);
    setMutating(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Status update failed.' });
      return;
    }
    setFeedback({ type: 'ok', text: `${selectedOrder.order_ref} updated to ${nextStatus}.` });
    await loadAll();
    const details = await fetchOrderDetailsAdmin(selectedOrder.order_ref);
    setDetailDeliverables(details.deliverables);
    setDetailLogs(details.auditLogs);
    setSelectedOrder((prev) => (prev ? { ...prev, status: nextStatus } : null));
    setStatusNote('');
  };

  const handleAttachDeliverable = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    if (!isSafeHttpUrl(delUrl.trim())) {
      setFeedback({ type: 'err', text: 'Enter a valid https:// or http:// deliverable URL.' });
      return;
    }
    setMutating(true);
    setFeedback(null);
    const res = await adminAttachDeliverable({
      order_ref: selectedOrder.order_ref,
      label: delLabel.trim() || 'Dataset deliverable',
      file_url: delUrl.trim(),
      format: delFormat,
      row_count: delRows.trim() ? Number(delRows) : null,
      sha256_checksum: delSha.trim(),
      mark_delivered: delMarkDelivered,
    });
    setMutating(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Deliverable attachment failed.' });
      return;
    }
    setFeedback({ type: 'ok', text: `Deliverable attached to ${selectedOrder.order_ref}.` });
    setDelUrl('');
    setDelRows('');
    setDelSha('');
    await loadAll();
    const details = await fetchOrderDetailsAdmin(selectedOrder.order_ref);
    setDetailDeliverables(details.deliverables);
    setDetailLogs(details.auditLogs);
  };

  const handleDispatch = async (orderRef: string) => {
    setMutating(true);
    setFeedback(null);
    const res = await adminDispatchPipeline(orderRef);
    setMutating(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Pipeline dispatch failed.' });
      return;
    }
    setFeedback({ type: 'ok', text: `Dispatch hook sent for ${orderRef}.` });
    await loadAll();
  };

  const handleMessageUpdate = async (msg: ContactMessageRow, status: MessageStatus) => {
    const notes = activeNotes[msg.id] ?? msg.admin_notes ?? '';
    setMutating(true);
    setFeedback(null);
    const res = await adminUpdateMessage(msg.id, status, notes);
    setMutating(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Message update failed.' });
      return;
    }
    setFeedback({ type: 'ok', text: `Message marked ${status}.` });
    await loadAll();
  };

  // Strict role gating
  if (authLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 sm:px-6 py-16">
        <div className="h-8 w-52 rounded bg-[#161922] animate-pulse" />
      </div>
    );
  }

  if (!profile || profile.role !== 'admin') {
    return (
      <div className="mx-auto max-w-lg px-4 sm:px-6 py-16">
        <div className="rounded-xl border border-[#222631] bg-[#111318] p-6 space-y-4">
          <div className="flex items-center gap-2 text-amber-300 font-semibold">
            <ShieldAlert className="h-5 w-5" />
            <span>Admin access required</span>
          </div>
          <p className="text-sm text-slate-400 leading-relaxed">
            {!profile
              ? 'Sign in with an administrator account to view orders, the contact inbox, and pipeline queue metadata.'
              : `Your current account (${profile.email}) has the "${profile.role}" role. Only accounts with the "admin" role can access this console.`}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/auth')}
            className="rounded-lg bg-[#22D3EE] px-4 py-2 text-sm font-semibold text-[#0A0B0E] hover:bg-[#67E8F9] cursor-pointer"
          >
            {profile ? 'View account' : 'Sign in'}
          </button>
        </div>
      </div>
    );
  }

  const cellPad = DENSITY_ROW_CLASS[density];

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 sm:py-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">Admin Console</h1>
          <p className="mt-1 text-xs font-mono text-slate-400">
            Role-protected · {profile.email}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loadingData}
          className="inline-flex items-center gap-2 rounded-lg border border-[#222631] bg-[#111318] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-slate-500 disabled:opacity-50 self-start cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#222631] pb-3 mb-6">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('orders')}
            className={`rounded-lg px-3.5 py-2 text-sm font-medium cursor-pointer ${
              tab === 'orders'
                ? 'bg-[#161922] text-[#22D3EE] border border-[#22D3EE]/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            Orders ({orders.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('inbox')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium cursor-pointer ${
              tab === 'inbox'
                ? 'bg-[#161922] text-[#22D3EE] border border-[#22D3EE]/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <Inbox className="h-4 w-4" />
            <span>Contact Inbox ({unreadCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('queue')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium cursor-pointer ${
              tab === 'queue'
                ? 'bg-[#161922] text-[#22D3EE] border border-[#22D3EE]/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <Terminal className="h-4 w-4" />
            <span>Pipeline Queue ({jobs.length})</span>
          </button>
        </div>

        {tab === 'orders' && (
          <div className="inline-flex items-center rounded-lg border border-[#222631] bg-[#111318] p-1">
            {(['comfortable', 'compact', 'dense'] as TableDensity[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setDensity(mode)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium capitalize cursor-pointer ${
                  density === mode ? 'bg-[#1C212B] text-[#F8FAFC]' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        )}
      </div>

      {feedback && (
        <div
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className={`mb-5 flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs ${
            feedback.type === 'ok'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
              : 'border-red-500/35 bg-red-500/10 text-red-200'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === 'err' && <AlertCircle className="h-4 w-4 shrink-0" />}
            {feedback.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-slate-400 hover:text-white cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Orders Tab */}
      {tab === 'orders' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
              <input
                type="text"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Search order ref, email, tier, or Paystack ref…"
                className="w-full rounded-lg border border-[#222631] bg-[#111318] pl-9 pr-3.5 py-2 text-sm text-[#F8FAFC] placeholder:text-slate-600"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | OrderStatus)}
              aria-label="Filter orders by status"
              className="rounded-lg border border-[#222631] bg-[#111318] px-3 py-2 text-sm text-[#F8FAFC]"
            >
              <option value="all">All statuses</option>
              {ALL_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-xl border border-[#222631] bg-[#111318] overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#222631] text-[11px] font-mono uppercase text-slate-400">
                <tr>
                  <th className="px-4 py-3">Order Ref</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Tier</th>
                  <th className="px-4 py-3">Format</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Updated (UTC)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222631]">
                {filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-sm text-slate-500">
                      {loadingData ? 'Loading orders…' : 'No matching orders found.'}
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((ord) => (
                    <tr
                      key={ord.id}
                      onClick={() => void openOrder(ord)}
                      className="hover:bg-[#161922] cursor-pointer transition-colors"
                    >
                      <td className={`${cellPad} font-mono font-medium text-[#22D3EE] whitespace-nowrap`}>
                        {ord.order_ref}
                      </td>
                      <td className={`${cellPad} text-slate-300 whitespace-nowrap`}>{ord.contact_email}</td>
                      <td className={`${cellPad} text-slate-300 whitespace-nowrap`}>{ord.tier_name}</td>
                      <td className={`${cellPad} font-mono text-xs text-slate-400 whitespace-nowrap`}>
                        {FORMAT_LABELS[ord.output_format]}
                      </td>
                      <td className={`${cellPad} text-right font-mono text-[#F8FAFC] tabular-nums whitespace-nowrap`}>
                        {formatUsd(ord.amount_usd)}
                      </td>
                      <td className={`${cellPad} font-mono text-xs whitespace-nowrap`}>
                        <span
                          className={
                            ord.payment_verified_at ? 'text-emerald-300' : 'text-amber-300'
                          }
                        >
                          {ord.payment_verified_at ? 'verified' : ord.payment_status ?? 'unverified'}
                        </span>
                      </td>
                      <td className={`${cellPad} whitespace-nowrap`}>
                        <StatusBadge status={ord.status} />
                      </td>
                      <td className={`${cellPad} font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap`}>
                        {fmtTime(ord.updated_at)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Contact Inbox Tab */}
      {tab === 'inbox' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
              <input
                type="text"
                value={msgSearch}
                onChange={(e) => setMsgSearch(e.target.value)}
                placeholder="Search sender, email, topic, or message…"
                className="w-full rounded-lg border border-[#222631] bg-[#111318] pl-9 pr-3.5 py-2 text-sm text-[#F8FAFC] placeholder:text-slate-600"
              />
            </div>
            <select
              value={msgFilter}
              onChange={(e) => setMsgFilter(e.target.value as 'all' | MessageStatus)}
              aria-label="Filter messages by state"
              className="rounded-lg border border-[#222631] bg-[#111318] px-3 py-2 text-sm text-[#F8FAFC]"
            >
              <option value="all">All states</option>
              <option value="unread">unread</option>
              <option value="read">read</option>
              <option value="archived">archived</option>
            </select>
          </div>

          {filteredMessages.length === 0 ? (
            <div className="rounded-xl border border-[#222631] bg-[#111318] p-8 text-center text-sm text-slate-500">
              {loadingData ? 'Loading messages…' : 'No messages match the current filter.'}
            </div>
          ) : (
            <div className="space-y-4">
              {filteredMessages.map((msg) => (
                <div key={msg.id} className="rounded-xl border border-[#222631] bg-[#111318] p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[#F8FAFC]">{msg.name}</span>
                        <span className="text-xs font-mono text-slate-400">{msg.email}</span>
                        <span
                          className={`rounded border px-2 py-0.5 font-mono text-[11px] ${
                            msg.status === 'unread'
                              ? 'border-[#22D3EE]/40 bg-[#22D3EE]/10 text-[#22D3EE]'
                              : msg.status === 'archived'
                                ? 'border-slate-600 bg-slate-800/50 text-slate-400'
                                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                          }`}
                        >
                          {msg.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">
                        {msg.topic}
                        {msg.company_url ? ` · ${msg.company_url}` : ''}
                        {' · '}
                        <span className="font-mono tabular-nums">{fmtTime(msg.created_at)} UTC</span>
                      </p>
                    </div>
                  </div>

                  <p className="rounded-lg border border-[#222631] bg-[#0A0B0E] p-3.5 text-sm text-slate-200 whitespace-pre-wrap">
                    {msg.message}
                  </p>

                  <div>
                    <label
                      htmlFor={`note-${msg.id}`}
                      className="block text-[11px] font-mono uppercase text-slate-400 mb-1.5"
                    >
                      Internal Reply / Follow-up Notes
                    </label>
                    <textarea
                      id={`note-${msg.id}`}
                      rows={2}
                      value={activeNotes[msg.id] ?? msg.admin_notes ?? ''}
                      onChange={(e) =>
                        setActiveNotes((prev) => ({ ...prev, [msg.id]: e.target.value }))
                      }
                      placeholder="Add scoping or reply notes…"
                      className="w-full rounded-lg border border-[#222631] bg-[#0A0B0E] px-3 py-2 text-xs text-[#F8FAFC] placeholder:text-slate-600"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {(['unread', 'read', 'archived'] as MessageStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={mutating}
                        onClick={() => void handleMessageUpdate(msg, st)}
                        className="rounded-md border border-[#222631] bg-[#161922] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500 disabled:opacity-50 cursor-pointer"
                      >
                        Mark {st}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Pipeline Queue Tab */}
      {tab === 'queue' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-[#222631] bg-[#111318] overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#222631] text-[11px] font-mono uppercase text-slate-400">
                <tr>
                  <th className="px-4 py-3">Order Ref</th>
                  <th className="px-4 py-3">Job Status</th>
                  <th className="px-4 py-3">Worker</th>
                  <th className="px-4 py-3">Dispatch Hook</th>
                  <th className="px-4 py-3 text-right">Rows</th>
                  <th className="px-4 py-3">Updated (UTC)</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222631]">
                {jobs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">
                      {loadingData ? 'Loading scraper jobs…' : 'No scraper jobs queued yet.'}
                    </td>
                  </tr>
                ) : (
                  jobs.map((job) => (
                    <tr key={job.id} className="hover:bg-[#161922]">
                      <td className="px-4 py-3 font-mono text-xs text-[#22D3EE]">{job.order_ref}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-200">{job.job_status}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-400">{job.worker_id || '—'}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-300">{job.dispatch_hook_status}</td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-[#F8FAFC] tabular-nums">
                        {job.rows_extracted.toLocaleString('en-US')}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-400 tabular-nums">
                        {fmtTime(job.updated_at)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={mutating}
                          onClick={() => void handleDispatch(job.order_ref)}
                          className="inline-flex items-center gap-1 rounded border border-[#222631] bg-[#161922] px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-[#22D3EE]/50 disabled:opacity-50 cursor-pointer"
                        >
                          <Play className="h-3 w-3" />
                          <span>Dispatch</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl border border-[#222631] bg-[#111318] p-5 space-y-2">
            <h3 className="text-xs font-mono uppercase text-[#22D3EE]">Worker Callback Reference</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              External scrapers, scripts, or GitHub Actions report job state directly to{' '}
              <span className="font-mono text-slate-200">POST /api/pipeline-callback</span> with the{' '}
              <span className="font-mono text-slate-200">x-pipeline-worker-secret</span> header.
              Frontend actions never mark scraper jobs complete.
            </p>
            <pre className="mt-2 overflow-x-auto rounded-lg border border-[#222631] bg-[#0A0B0E] p-3 font-mono text-[11px] text-slate-300">
{`{
  "order_ref": "PIPE-8F3K2A",
  "job_status": "completed",
  "worker_id": "gh-actions-01",
  "rows_extracted": 2410,
  "deliverable": {
    "label": "Cleaned CSV export",
    "file_url": "https://storage.example.com/export.csv",
    "format": "csv",
    "sha256_checksum": "..."
  }
}`}
            </pre>
          </div>
        </div>
      )}

      {/* Order Detail Drawer */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/65" role="dialog" aria-modal="true">
          <div className="h-full w-full max-w-xl overflow-y-auto border-l border-[#222631] bg-[#0A0B0E] p-5 sm:p-6 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-[#222631] pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-lg font-bold text-[#F8FAFC]">{selectedOrder.order_ref}</span>
                  <CopyButton value={selectedOrder.order_ref} />
                </div>
                <p className="mt-1 text-xs text-slate-400">{selectedOrder.contact_email}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                aria-label="Close order drawer"
                className="rounded-lg border border-[#222631] bg-[#111318] p-2 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Metadata */}
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Current status</span>
                <StatusBadge status={selectedOrder.status} />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Package &amp; amount</span>
                <span className="font-mono text-slate-200 tabular-nums">
                  {selectedOrder.tier_name} · {formatUsd(selectedOrder.amount_usd)} USD
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Paystack reference</span>
                <span className="font-mono text-slate-300">{selectedOrder.paystack_reference || '—'}</span>
              </div>
              <div>
                <span className="text-slate-400 block mb-1">Target URLs</span>
                <div className="rounded-lg border border-[#222631] bg-[#111318] p-3 font-mono text-[11px] text-slate-300 space-y-1 break-all">
                  {selectedOrder.target_urls.map((u) => (
                    <div key={u}>{u}</div>
                  ))}
                </div>
              </div>
              <div>
                <span className="text-slate-400 block mb-1">Desired columns</span>
                <p className="font-mono text-[11px] text-slate-200">{selectedOrder.desired_columns}</p>
              </div>
              {selectedOrder.custom_scope && (
                <div>
                  <span className="text-slate-400 block mb-1">Custom scope notes</span>
                  <p className="text-slate-300 leading-relaxed">{selectedOrder.custom_scope}</p>
                </div>
              )}
            </div>

            {/* Status transition */}
            <div className="rounded-xl border border-[#222631] bg-[#111318] p-4 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                Transition Order Status
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value as OrderStatus)}
                  aria-label="New order status"
                  className="rounded-lg border border-[#222631] bg-[#0A0B0E] px-3 py-2 text-xs text-[#F8FAFC]"
                >
                  {ALL_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => void handleDispatch(selectedOrder.order_ref)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#222631] bg-[#161922] px-3 py-2 text-xs font-semibold text-slate-200 hover:border-[#22D3EE]/50 disabled:opacity-50 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Trigger dispatch hook</span>
                </button>
              </div>
              <input
                type="text"
                value={statusNote}
                onChange={(e) => setStatusNote(e.target.value)}
                placeholder="Audit note (optional)"
                className="w-full rounded-lg border border-[#222631] bg-[#0A0B0E] px-3 py-2 text-xs text-[#F8FAFC] placeholder:text-slate-600"
              />
              <button
                type="button"
                disabled={mutating}
                onClick={() => void handleStatusSave()}
                className="rounded-lg bg-[#22D3EE] px-4 py-2 text-xs font-semibold text-[#0A0B0E] hover:bg-[#67E8F9] disabled:opacity-50 cursor-pointer"
              >
                Save status transition
              </button>
            </div>

            {/* Attach deliverable */}
            <form
              onSubmit={(e) => void handleAttachDeliverable(e)}
              className="rounded-xl border border-[#222631] bg-[#111318] p-4 space-y-3"
            >
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                Attach Deliverable
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={delLabel}
                  onChange={(e) => setDelLabel(e.target.value)}
                  placeholder="Label (e.g., Normalized CSV)"
                  className="rounded-lg border border-[#222631] bg-[#0A0B0E] px-3 py-2 text-xs text-[#F8FAFC]"
                />
                <select
                  value={delFormat}
                  onChange={(e) => setDelFormat(e.target.value as OutputFormat)}
                  className="rounded-lg border border-[#222631] bg-[#0A0B0E] px-3 py-2 text-xs text-[#F8FAFC]"
                >
                  <option value="csv">CSV</option>
                  <option value="json">JSON</option>
                  <option value="csv_json">CSV + JSON</option>
                  <option value="parquet">Parquet</option>
                </select>
              </div>
              <input
                type="url"
                required
                value={delUrl}
                onChange={(e) => setDelUrl(e.target.value)}
                placeholder="https://storage.example.com/signed-file.csv"
                className="w-full rounded-lg border border-[#222631] bg-[#0A0B0E] px-3 py-2 font-mono text-xs text-[#F8FAFC]"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="number"
                  min={0}
                  value={delRows}
                  onChange={(e) => setDelRows(e.target.value)}
                  placeholder="Row count (optional)"
                  className="rounded-lg border border-[#222631] bg-[#0A0B0E] px-3 py-2 font-mono text-xs text-[#F8FAFC]"
                />
                <input
                  type="text"
                  value={delSha}
                  onChange={(e) => setDelSha(e.target.value)}
                  placeholder="SHA-256 checksum (optional)"
                  className="rounded-lg border border-[#222631] bg-[#0A0B0E] px-3 py-2 font-mono text-xs text-[#F8FAFC]"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={delMarkDelivered}
                  onChange={(e) => setDelMarkDelivered(e.target.checked)}
                />
                <span>Transition order to <span className="font-mono">delivered</span></span>
              </label>
              <button
                type="submit"
                disabled={mutating}
                className="rounded-lg border border-[#22D3EE]/50 bg-[#22D3EE]/10 px-4 py-2 text-xs font-semibold text-[#22D3EE] hover:bg-[#22D3EE]/20 disabled:opacity-50 cursor-pointer"
              >
                Attach file link
              </button>
            </form>

            {/* Attached deliverables & Audit log */}
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-300 mb-2">
                  Attached Files ({detailDeliverables.length})
                </h3>
                {detailLoading ? (
                  <p className="text-xs text-slate-500">Loading…</p>
                ) : detailDeliverables.length === 0 ? (
                  <p className="text-xs text-slate-500">None attached yet.</p>
                ) : (
                  <div className="space-y-2">
                    {detailDeliverables.map((d, i) => (
                      <div key={d.id ?? i} className="flex items-center justify-between rounded-lg border border-[#222631] bg-[#111318] px-3 py-2 text-xs">
                        <span className="text-slate-200 truncate">{d.label}</span>
                        {isSafeHttpUrl(d.file_url) && (
                          <a
                            href={d.file_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#22D3EE] hover:underline shrink-0 ml-2"
                          >
                            <span>Open</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-300 mb-2">
                  Audit Log ({detailLogs.length})
                </h3>
                {detailLoading ? (
                  <p className="text-xs text-slate-500">Loading…</p>
                ) : detailLogs.length === 0 ? (
                  <p className="text-xs text-slate-500">No audit entries yet.</p>
                ) : (
                  <div className="space-y-2">
                    {detailLogs.map((log) => (
                      <div key={log.id} className="rounded-lg border border-[#222631] bg-[#111318] p-3 text-xs">
                        <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                          <span className="text-[#22D3EE]">{log.actor_type}</span>
                          <span className="text-slate-500 tabular-nums">{fmtTime(log.created_at)}</span>
                        </div>
                        <p className="mt-1 font-mono text-[11px] text-slate-200">
                          {log.from_status ? `${log.from_status} -> ` : ''}
                          {log.to_status}
                        </p>
                        {log.note && <p className="mt-1 text-slate-400">{log.note}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
