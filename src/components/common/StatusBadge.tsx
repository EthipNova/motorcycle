import { Badge, type BadgeProps } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

const STATUS_VARIANT_MAP: Record<string, BadgeProps['variant']> = {
  // Motorcycle statuses (Section 8)
  Ordered: 'slate',
  'In Transit': 'info',
  'In Stock': 'success',
  Available: 'success',
  Reserved: 'warning',
  Sold: 'default',
  Returned: 'ember',
  Workshop: 'purple',

  // Sales / Approval / Payment / Return / Warranty / PO / Expense / User / Lead
  Active: 'success',
  Completed: 'success',
  Approved: 'success',
  Received: 'success',
  Resolved: 'success',
  Converted: 'success',
  Paid: 'success',

  Pending: 'warning',
  'Partially Received': 'warning',
  'In Review': 'warning',
  Contacted: 'warning',
  Partial: 'warning',
  Due: 'slate',

  New: 'info',
  Open: 'info',

  Expired: 'default',
  Closed: 'default',

  Cancelled: 'danger',
  Voided: 'danger',
  Rejected: 'danger',
  Overdue: 'danger',
  Deactivated: 'danger',
  Refund: 'danger',
};

interface StatusBadgeProps {
  status: string;
  label?: string;
  pulseOnce?: boolean;
  className?: string;
}

export function StatusBadge({
  status,
  label,
  pulseOnce = false,
  className,
}: StatusBadgeProps) {
  const variant = STATUS_VARIANT_MAP[status] ?? 'slate';
  return (
    <Badge
      variant={variant}
      className={cn(pulseOnce && 'animate-badge-once', className)}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" aria-hidden="true" />
      {label ?? status}
    </Badge>
  );
}
