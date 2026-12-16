import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ServiceError } from '@/services/mock/store';
import ForbiddenPage from '@/features/auth/ForbiddenPage';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Check,
  CreditCard,
  Printer,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { permissions } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { triggerPrintPdf } from '@/lib/export';
import { formatDate, formatDateTime, majorToMinor, minorToMajor } from '@/lib/format';
import { services } from '@/services';
import type { PaymentEnrichedDTO, PaymentMethod } from '@/types';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { ReasonDialog } from '@/components/common/ReasonDialog';
import { ErrorState, PageSkeleton } from '@/components/common/StateViews';
import { StatusBadge } from '@/components/common/StatusBadge';
import { ReceiptView } from '@/components/data-display/ReceiptView';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export default function SaleDetailPage() {
  const { id } = useParams();
  const actor = usePortalUser();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [payOpen, setPayOpen] = useState(false);
  const [payMajor, setPayMajor] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('bank');
  const [payRef, setPayRef] = useState('');
  const [payNote, setPayNote] = useState('');

  const [receiptModal, setReceiptModal] = useState<PaymentEnrichedDTO | null>(null);
  const [rejectDiscountOpen, setRejectDiscountOpen] = useState(false);
  const [cancelSaleOpen, setCancelSaleOpen] = useState(false);
  const [cancelRefundMethod, setCancelRefundMethod] = useState<PaymentMethod>('cash');

  const { data: sale, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['sale', id, actor.id, actor.role],
    queryFn: () => services.sales.getById(actor, id!),
    enabled: Boolean(id),
  });

  const { data: payments = [] } = useQuery({
    queryKey: ['payments', 'sale', id, actor.id],
    queryFn: () => services.payments.list(actor, { saleId: id }),
    enabled: Boolean(id) && permissions.canRecordPayment(actor.role),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['sale', id] });
    qc.invalidateQueries({ queryKey: ['sales'] });
    qc.invalidateQueries({ queryKey: ['payments'] });
    qc.invalidateQueries({ queryKey: ['motorcycles'] });
    qc.invalidateQueries({ queryKey: ['public-motorcycles'] });
    qc.invalidateQueries({ queryKey: ['warranties'] });
    qc.invalidateQueries({ queryKey: ['customers'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    qc.invalidateQueries({ queryKey: ['audit-logs'] });
  };

  const approveDiscMut = useMutation({
    mutationFn: () => services.sales.approveDiscount(actor, id!),
    onSuccess: () => {
      invalidate();
      toast.success('Discount approved. Payments are now enabled.');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Approval failed.'),
  });

  const rejectDiscMut = useMutation({
    mutationFn: (reason: string) => services.sales.rejectDiscount(actor, id!, reason),
    onSuccess: () => {
      invalidate();
      setRejectDiscountOpen(false);
      toast.success('Discount rejected; price reverted to list price.');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Rejection failed.'),
  });

  const cancelMut = useMutation({
    mutationFn: (reason: string) =>
      services.sales.cancelSale(actor, id!, reason, cancelRefundMethod),
    onSuccess: () => {
      invalidate();
      setCancelSaleOpen(false);
      toast.success('Sale cancelled and motorcycle returned to In Stock.');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Cancellation failed.'),
  });

  const recordPayMut = useMutation({
    mutationFn: () =>
      services.payments.recordPayment(actor, {
        sale_id: id!,
        amount: majorToMinor(Number(payMajor)),
        method: payMethod,
        reference_no: payRef.trim() || undefined,
        note: payNote.trim() || undefined,
      }),
    onSuccess: (res) => {
      invalidate();
      setPayOpen(false);
      setPayRef('');
      setPayNote('');
      setReceiptModal(res.payment);
      if (res.warranty_created) {
        toast.success('Final payment received — Motorcycle Sold & Warranty Activated!');
      } else {
        toast.success('Payment recorded and receipt generated.');
      }
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Payment failed.'),
  });

  if (isLoading) return <PageSkeleton rows={5} />;
  if (error instanceof ServiceError && error.status === 403) {
    return <ForbiddenPage />;
  }
  if (isError || !sale) {
    return (
      <ErrorState
        title="Sale not found"
        message="Unable to load sale record or access restricted."
        onRetry={() => refetch()}
      />
    );
  }

  const canRecordPay =
    permissions.canRecordPayment(actor.role) &&
    (sale.status === 'Reserved' || sale.status === 'Active') &&
    sale.discount_approval_status !== 'Pending' &&
    sale.balance_due > 0;

  const canApproveDisc =
    permissions.canApproveDiscount(actor.role) &&
    sale.discount_approval_status === 'Pending';

  const canCancel =
    permissions.canCancelSale(actor.role) &&
    (sale.status === 'Reserved' || sale.status === 'Active');

  const canStartReturn =
    permissions.canRequestReturn(actor.role) &&
    sale.status === 'Completed' &&
    !sale.return_id;

  return (
    <div className="space-y-6">
      <div className="no-print">
        <Button asChild variant="ghost" size="sm">
          <Link to={actor.role === 'sales' ? '/portal/my-sales' : '/portal/sales'}>
            <ArrowLeft className="h-4 w-4" />
            Back to Sales
          </Link>
        </Button>
      </div>

      <PageHeader
        title={`Sale ${sale.sale_no}`}
        description={`${sale.customer_name} · ${sale.bike_label} (VIN: ${sale.bike_vin})`}
        badge={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={sale.status} pulseOnce />
            {sale.has_overdue_installment && <StatusBadge status="Overdue" />}
            {sale.discount_approval_status === 'Pending' && (
              <StatusBadge status="Pending" label="Discount Pending" />
            )}
          </div>
        }
        actions={
          <div className="no-print flex flex-wrap gap-2">
            <Button variant="outline" onClick={triggerPrintPdf}>
              <Printer className="h-4 w-4" />
              Print Invoice
            </Button>
            {canApproveDisc && (
              <>
                <Button onClick={() => approveDiscMut.mutate()} disabled={approveDiscMut.isPending}>
                  <Check className="h-4 w-4" />
                  Approve Discount
                </Button>
                <Button
                  variant="outline"
                  className="text-danger"
                  onClick={() => setRejectDiscountOpen(true)}
                >
                  <X className="h-4 w-4" />
                  Reject Discount
                </Button>
              </>
            )}
            {canRecordPay && (
              <Button
                onClick={() => {
                  setPayMajor(String(minorToMajor(sale.balance_due)));
                  setPayOpen(true);
                }}
              >
                <CreditCard className="h-4 w-4" />
                Record Payment
              </Button>
            )}
            {canStartReturn && (
              <Button
                variant="secondary"
                onClick={() => navigate(`/portal/returns/new?saleId=${sale.id}`)}
              >
                <RotateCcw className="h-4 w-4" />
                Start Return
              </Button>
            )}
            {canCancel && (
              <Button
                variant="outline"
                className="text-danger hover:text-danger"
                onClick={() => setCancelSaleOpen(true)}
              >
                <Ban className="h-4 w-4" />
                Cancel Sale
              </Button>
            )}
          </div>
        }
      />

      {sale.discount_approval_status === 'Pending' && (
        <Card className="border-warning/40 bg-warning-tint/60 p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 text-warning" />
            <div className="text-sm">
              <p className="font-semibold text-foreground">
                Discount of <Money amount={sale.discount} /> Awaiting Approval
              </p>
              <p className="text-muted-foreground">
                Reason: {sale.discount_reason}. Payments are blocked until a Manager or Owner
                approves or rejects this discount.
              </p>
            </div>
          </div>
        </Card>
      )}

      {sale.exchange_return_id && (
        <Card className="border-info/30 bg-info-tint/50 p-4 text-sm">
          This sale is an <strong>Exchange Replacement</strong> linked to return{' '}
          {actor.role !== 'sales' && actor.role !== 'cashier' ? (
            <Link
              to={`/portal/returns/${sale.exchange_return_id}`}
              className="font-semibold text-info underline"
            >
              View Original Return
            </Link>
          ) : (
            <span className="font-mono font-semibold">{sale.exchange_return_id}</span>
          )}
          .
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Price Breakdown & Details */}
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Price & Sale Breakdown</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="space-y-2 rounded-input bg-slate-50 p-4">
              <div className="flex justify-between">
                <span className="text-muted-foreground">List Price</span>
                <Money amount={sale.list_price} />
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Discount</span>
                <Money amount={-sale.discount} className={sale.discount > 0 ? 'text-danger' : ''} />
              </div>
              {sale.discount_reason && (
                <p className="text-xs text-muted-foreground">
                  Reason: {sale.discount_reason}
                  {sale.discount_approved_by_name && ` · Approved by ${sale.discount_approved_by_name}`}
                </p>
              )}
              {sale.discount_approval_status === 'Rejected' && sale.discount_rejection_reason && (
                <p className="text-xs text-danger">
                  Discount rejected: {sale.discount_rejection_reason}
                </p>
              )}
              <div className="flex justify-between border-t border-border pt-2 font-bold text-base">
                <span>Final Price</span>
                <Money amount={sale.final_price} />
              </div>
              <div className="flex justify-between text-success">
                <span>Payments Collected (Net)</span>
                <Money amount={sale.paid_amount} />
              </div>
              <div className="flex justify-between font-bold">
                <span>Customer Owes</span>
                <Money amount={sale.balance_due} formulaKey="customerOwes" />
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="font-semibold uppercase text-muted-foreground">Customer</dt>
                <dd className="mt-0.5 text-sm font-medium">{sale.customer_name}</dd>
              </div>
              <div>
                <dt className="font-semibold uppercase text-muted-foreground">Sales Rep</dt>
                <dd className="mt-0.5 text-sm font-medium">{sale.sold_by_name}</dd>
              </div>
              <div>
                <dt className="font-semibold uppercase text-muted-foreground">Motorcycle</dt>
                <dd className="mt-0.5 text-sm font-medium">
                  <Link
                    to={`/portal/inventory/${sale.motorcycle_id}`}
                    className="text-ember hover:underline"
                  >
                    {sale.bike_label}
                  </Link>
                </dd>
              </div>
              <div>
                <dt className="font-semibold uppercase text-muted-foreground">Plan Type</dt>
                <dd className="mt-0.5 text-sm capitalize font-medium">{sale.plan_type}</dd>
              </div>
            </dl>

            {/* Owner / Flagged Manager Cost & Gross Profit Panel */}
            {'bike_cost_at_sale' in sale && sale.bike_cost_at_sale !== undefined && (
              <div className="rounded-input border border-border bg-graphite-900 p-4 text-white space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Cost & Margin (Snapshotted at Sale)
                </p>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-300">Bike Cost at Sale</span>
                  <Money amount={sale.bike_cost_at_sale} />
                </div>
                <div className="flex justify-between text-base font-bold text-success">
                  <span>Gross Profit</span>
                  <Money amount={sale.gross_profit ?? 0} formulaKey="grossProfit" />
                </div>
              </div>
            )}

            {sale.warranty_id && (
              <div className="flex items-center justify-between rounded-input border border-success/30 bg-success-tint/50 p-3.5">
                <div className="flex items-center gap-2 text-sm font-medium text-success">
                  <ShieldCheck className="h-4 w-4" />
                  Warranty Linked
                </div>
                {permissions.canManageWarranty(actor.role) && (
                  <Button asChild size="sm" variant="outline">
                    <Link to={`/portal/warranty/${sale.warranty_id}`}>Open Warranty</Link>
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Payments Timeline */}
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Payments & Receipts ({payments.length})</CardTitle>
          </CardHeader>
          <CardContent>
            {payments.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No payments recorded on this sale yet.
              </p>
            ) : (
              <div className="space-y-3">
                {payments.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-input border border-border p-3.5 text-sm"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold">{p.receipt_no}</span>
                        <Badge variant="outline" className="capitalize">
                          {p.method}
                        </Badge>
                        {p.is_refund && <StatusBadge status="Refund" />}
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {formatDateTime(p.paid_at)} · By {p.received_by_name}
                        {p.reference_no ? ` · Ref: ${p.reference_no}` : ''}
                      </p>
                      {p.note && <p className="mt-0.5 text-xs text-muted-foreground">{p.note}</p>}
                    </div>
                    <div className="flex items-center gap-3">
                      <Money amount={p.amount} highlightRefund className="font-bold" />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="no-print"
                        onClick={() => setReceiptModal(p)}
                      >
                        <Printer className="h-3.5 w-3.5" />
                        Receipt
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Installment Schedule */}
      {sale.installment_schedule_status.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Installment Schedule</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="py-2 pr-4">#</th>
                  <th className="py-2 pr-4">Due Date</th>
                  <th className="py-2 pr-4">Amount</th>
                  <th className="py-2 pr-4">Paid Toward</th>
                  <th className="py-2 pr-4">Remaining</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {sale.installment_schedule_status.map((row) => (
                  <tr key={row.number}>
                    <td className="py-2.5 pr-4 font-mono">#{row.number}</td>
                    <td className="py-2.5 pr-4">{formatDate(row.due_date)}</td>
                    <td className="py-2.5 pr-4">
                      <Money amount={row.amount} />
                    </td>
                    <td className="py-2.5 pr-4 text-success">
                      <Money amount={row.paid_toward} />
                    </td>
                    <td className="py-2.5 pr-4 font-semibold">
                      <Money amount={row.remaining} />
                    </td>
                    <td className="py-2.5">
                      <StatusBadge status={row.state} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Record Payment Dialog */}
      <Dialog open={payOpen} onOpenChange={setPayOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Record Payment</DialogTitle>
            <DialogDescription>
              Remaining balance: <Money amount={sale.balance_due} />
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              recordPayMut.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="rec-amt">Amount (ETB) *</Label>
              <Input
                id="rec-amt"
                type="number"
                min={1}
                max={minorToMajor(sale.balance_due)}
                step="0.01"
                value={payMajor}
                onChange={(e) => setPayMajor(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Method *</Label>
              <Select value={payMethod} onValueChange={(v) => setPayMethod(v as PaymentMethod)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="bank">Bank Transfer</SelectItem>
                  <SelectItem value="mobile">Mobile Money</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {(payMethod === 'bank' || payMethod === 'mobile') && (
              <div className="space-y-1.5">
                <Label htmlFor="rec-ref">Reference No. *</Label>
                <Input
                  id="rec-ref"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  required
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="rec-note">Note</Label>
              <Input
                id="rec-note"
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPayOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={recordPayMut.isPending}>
                {recordPayMut.isPending ? 'Recording...' : 'Record Payment'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Receipt Preview Dialog */}
      <Dialog open={Boolean(receiptModal)} onOpenChange={(o) => !o && setReceiptModal(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Payment Receipt</DialogTitle>
          </DialogHeader>
          {receiptModal && (
            <ReceiptView payment={receiptModal} remainingBalance={sale.balance_due} />
          )}
        </DialogContent>
      </Dialog>

      {/* Reject Discount Reason */}
      <ReasonDialog
        open={rejectDiscountOpen}
        onOpenChange={setRejectDiscountOpen}
        title="Reject Requested Discount"
        description="Rejecting restores the final sale price to full list price and unlocks payments."
        confirmLabel="Reject Discount"
        isLoading={rejectDiscMut.isPending}
        onConfirm={async (reason) => {
          await rejectDiscMut.mutateAsync(reason);
        }}
      />

      {/* Cancel Sale Reason */}
      <ReasonDialog
        open={cancelSaleOpen}
        onOpenChange={setCancelSaleOpen}
        title={`Cancel Sale ${sale.sale_no}`}
        description="Cancelling returns the motorcycle to In Stock. Any payments collected will be refunded as a negative entry."
        confirmLabel="Confirm Cancellation"
        isLoading={cancelMut.isPending}
        extraContent={
          sale.paid_amount > 0 ? (
            <div className="space-y-2 rounded-input border border-warning/40 bg-warning-tint p-3 text-xs">
              <p className="font-semibold text-warning">
                Refund <Money amount={sale.paid_amount} /> automatically on cancel
              </p>
              <div className="space-y-1">
                <Label>Refund Method</Label>
                <Select
                  value={cancelRefundMethod}
                  onValueChange={(v) => setCancelRefundMethod(v as PaymentMethod)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="bank">Bank Transfer</SelectItem>
                    <SelectItem value="mobile">Mobile Money</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          ) : undefined
        }
        onConfirm={async (reason) => {
          await cancelMut.mutateAsync(reason);
        }}
      />
    </div>
  );
}
