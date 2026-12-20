import { ORDER_STATUS_META } from '../data/catalog';
import type { OrderStatus } from '../types/pipeline';

interface StatusBadgeProps {
  status: OrderStatus;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const meta = ORDER_STATUS_META[status] ?? ORDER_STATUS_META.pending_payment;
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 font-[family-name:var(--font-mono)] text-[11px] font-medium whitespace-nowrap ${meta.colorClass}`}
    >
      {meta.label}
    </span>
  );
}
