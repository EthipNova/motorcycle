import { Printer } from 'lucide-react';
import { appConfig } from '@/config/app';
import { formatDateTime, formatMoney } from '@/lib/format';
import { triggerPrintPdf } from '@/lib/export';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { OrnixLogo } from '@/components/common/OrnixLogo';
import type { PaymentEnrichedDTO } from '@/types';

interface ReceiptViewProps {
  payment: PaymentEnrichedDTO;
  remainingBalance?: number;
  showPrintButton?: boolean;
}

export function ReceiptView({
  payment,
  remainingBalance,
  showPrintButton = true,
}: ReceiptViewProps) {
  const balanceToShow = remainingBalance ?? payment.remaining_balance_after ?? 0;

  return (
    <div className="print-reset rounded-card border border-border bg-white p-6 text-foreground shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <OrnixLogo variant="dark" />
          <p className="mt-2 text-xs text-muted-foreground">{appConfig.dealershipAddress}</p>
          <p className="text-xs text-muted-foreground">
            {appConfig.dealershipPhone} · {appConfig.dealershipEmail}
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {payment.is_refund ? 'Refund Voucher' : 'Official Payment Receipt'}
          </p>
          <p className="mt-0.5 font-mono text-base font-bold text-foreground">
            {payment.receipt_no}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {formatDateTime(payment.paid_at)}
          </p>
        </div>
      </div>

      <Separator className="my-4" />

      <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
        <div>
          <p className="text-xs font-semibold uppercase text-muted-foreground">Customer</p>
          <p className="font-medium">{payment.customer_name}</p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase text-muted-foreground">Sale Reference</p>
          <p className="font-mono font-medium">{payment.sale_no}</p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase text-muted-foreground">Motorcycle</p>
          <p className="font-medium">{payment.bike_label}</p>
          <p className="font-mono text-xs text-muted-foreground">VIN: {payment.bike_vin}</p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase text-muted-foreground">Payment Method</p>
          <p className="capitalize font-medium">
            {payment.method}
            {payment.reference_no ? ` · Ref: ${payment.reference_no}` : ''}
          </p>
        </div>
      </div>

      <Separator className="my-4" />

      <div className="rounded-input bg-slate-50 p-4 space-y-2">
        <div className="flex items-center justify-between text-base font-semibold">
          <span>{payment.is_refund ? 'Refund Issued' : 'Amount Received'}</span>
          <span
            className={`tabular-nums ${payment.is_refund ? 'text-danger' : 'text-success'}`}
          >
            {formatMoney(payment.amount)}
          </span>
        </div>
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>Remaining Sale Balance</span>
          <span className="font-medium tabular-nums text-foreground">
            {formatMoney(balanceToShow)}
          </span>
        </div>
        {payment.note && (
          <p className="pt-1 text-xs text-muted-foreground">Note: {payment.note}</p>
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
        <span>
          Processed by: <strong className="text-foreground">{payment.received_by_name}</strong>
        </span>
        {showPrintButton && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="no-print"
            onClick={triggerPrintPdf}
          >
            <Printer className="h-4 w-4" />
            Print / Save as PDF
          </Button>
        )}
      </div>
    </div>
  );
}
