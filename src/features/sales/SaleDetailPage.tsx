import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ServiceError } from '@/services/mock/store';
import ForbiddenPage from '@/features/auth/ForbiddenPage';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Check,
  CreditCard,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { appConfig, isReturnsSupabaseEnabled } from '@/config/app';
import { permissions } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { triggerPrintPdf } from '@/lib/export';
import { generateInstallmentSchedule } from '@/lib/finance';
import {
  formatAddisAbabaDateISO,
  formatDate,
  formatDateTime,
  majorToMinor,
  minorToMajor,
  toAddisAbabaPaidAtISO,
} from '@/lib/format';
import { services } from '@/services';
import { getReturnStatusDisplayLabel } from '@/services/supabase/returnsAndWarrantyMapper';
import type {
  InstallmentInterval,
  PaymentEnrichedDTO,
  PaymentMethod,
  SalePlanType,
} from '@/types';
import { usePaymentMutations } from '@/features/payments/hooks';
import { useReturnMutations, useSaleReturns } from '@/features/returns/hooks';
import { useSaleDetail, useSaleMutations } from './hooks';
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
import { Skeleton } from '@/components/ui/skeleton';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

export default function SaleDetailPage() {
  const { id } = useParams();
  const actor = usePortalUser();
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const isSupabaseSales = appConfig.dataSources.sales === 'supabase';
  const isReturnsReady = !isSupabaseSales || isReturnsSupabaseEnabled();
  const locationState =
    (location.state as { exchangeLinkReturnId?: string; exchangeLinkError?: string } | null) ??
    null;

  const [payOpen, setPayOpen] = useState(false);
  const [payMajor, setPayMajor] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('bank');
  const [payRef, setPayRef] = useState('');
  const [payDate, setPayDate] = useState(() => formatAddisAbabaDateISO());
  const [payNote, setPayNote] = useState('');
  const [planType, setPlanType] = useState<SalePlanType>('full');
  const [instCount, setInstCount] = useState('3');
  const [instInterval, setInstInterval] = useState<InstallmentInterval>('monthly');
  const [firstDueDate, setFirstDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return formatAddisAbabaDateISO(d);
  });
  const [payFieldErrors, setPayFieldErrors] = useState<Record<string, string>>({});
  const [payFormError, setPayFormError] = useState<string | null>(null);

  const [receiptModal, setReceiptModal] = useState<PaymentEnrichedDTO | null>(null);
  const [rejectDiscountOpen, setRejectDiscountOpen] = useState(false);
  const [cancelSaleOpen, setCancelSaleOpen] = useState(false);
  const [cancelRefundMethod, setCancelRefundMethod] = useState<PaymentMethod>('cash');

  const { data: sale, isLoading, isError, error, refetch } = useSaleDetail(id);

  const saleReturnsQuery = useSaleReturns(id);
  const returnsForSale = saleReturnsQuery.data ?? [];

  const paymentsQuery = useQuery({
    queryKey: ['payments', 'sale', id, actor.id, actor.role],
    queryFn: () => services.payments.list(actor, { saleId: id }),
    enabled: Boolean(id) && permissions.canRecordPayment(actor.role),
  });
  const payments = paymentsQuery.data ?? [];

  const { approveDiscount, rejectDiscount, cancelSale } = useSaleMutations(id);
  const { recordPayment } = usePaymentMutations();
  const { linkExchangeSale } = useReturnMutations({ saleId: id });
  const [exchangeRetryDismissed, setExchangeRetryDismissed] = useState(false);
  const [exchangeLinkRetryErr, setExchangeLinkRetryErr] = useState<string | null>(
    locationState?.exchangeLinkError ?? null,
  );

  const payAmountMinor = majorToMinor(Number(payMajor) || 0);
  const needsPlanSelection = Boolean(sale && !sale.plan_type);
  const installmentPreview = useMemo(() => {
    if (!sale || !needsPlanSelection || planType !== 'installments') return [];
    const financed = Math.max(0, sale.balance_due - Math.max(0, payAmountMinor));
    return generateInstallmentSchedule({
      amountToFinance: financed,
      installmentCount: Math.max(2, Number(instCount) || 2),
      interval: instInterval,
      firstDueDate,
    });
  }, [sale, needsPlanSelection, planType, payAmountMinor, instCount, instInterval, firstDueDate]);

  if (isLoading) return <PageSkeleton rows={5} />;
  if (error instanceof ServiceError && error.status === 403) {
    return <ForbiddenPage />;
  }
  if (isError || !sale) {
    return (
      <ErrorState
        title="Sale not found"
        message={
          error instanceof Error ? error.message : 'Unable to load sale record or access restricted.'
        }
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

  const openSaleReturn = returnsForSale.find(
    (r) => r.status === 'Pending' || r.status === 'Approved',
  );
  const latestSaleReturn = returnsForSale[0];

  const isReturnEligibleSale =
    sale.status === 'Completed' ||
    ((sale.status === 'Reserved' || sale.status === 'Active') && sale.paid_amount > 0);

  const canStartReturn =
    permissions.canRequestReturn(actor.role) &&
    isReturnEligibleSale &&
    !sale.return_id &&
    !openSaleReturn;

  const awaitingFirstPayment =
    sale.status === 'Active' &&
    !sale.plan_type &&
    sale.paid_amount === 0 &&
    sale.discount_approval_status !== 'Pending';

  const todayISO = formatAddisAbabaDateISO();
  const displayWarrantyStatus = (() => {
    if (!sale.warranty_status && !sale.warranty_id) return null;
    if (sale.warranty_status === 'voided') return 'Voided';
    if (sale.warranty_end_date && sale.warranty_end_date < todayISO) return 'Expired';
    return 'Active';
  })();

  const openRecordPaymentDialog = () => {
    const fullMajor = String(minorToMajor(sale.balance_due));
    setPayMajor(fullMajor);
    setPayMethod('bank');
    setPayRef('');
    setPayDate(formatAddisAbabaDateISO());
    setPayNote('');
    setPlanType('full');
    setPayFieldErrors({});
    setPayFormError(null);
    setPayOpen(true);
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (recordPayment.isPending) return;
    setPayFieldErrors({});
    setPayFormError(null);

    if (!Number.isFinite(payAmountMinor) || payAmountMinor <= 0) {
      setPayFieldErrors({ amount: 'Payment amount must be greater than 0.' });
      return;
    }
    if (payAmountMinor > sale.balance_due) {
      setPayFieldErrors({
        amount: `Payment cannot exceed remaining balance (${minorToMajor(sale.balance_due).toLocaleString()} ETB).`,
      });
      return;
    }
    if ((payMethod === 'bank' || payMethod === 'mobile') && !payRef.trim()) {
      setPayFieldErrors({ reference_no: `Reference number is required for ${payMethod} payments.` });
      return;
    }
    if (payDate > formatAddisAbabaDateISO()) {
      setPayFieldErrors({ paid_at: 'Payment date cannot be in the future.' });
      return;
    }
    if (needsPlanSelection && planType === 'full' && payAmountMinor !== sale.balance_due) {
      setPayFieldErrors({ amount: 'Full payment must pay the entire remaining balance.' });
      return;
    }
    if (needsPlanSelection && planType === 'deposit' && payAmountMinor >= sale.balance_due) {
      setPayFieldErrors({ amount: 'Deposit must be less than the total balance (or choose Full).' });
      return;
    }

    try {
      const res = await recordPayment.mutateAsync({
        sale_id: sale.id,
        amount: payAmountMinor,
        method: payMethod,
        reference_no: payRef.trim() || undefined,
        paid_at: toAddisAbabaPaidAtISO(payDate),
        note: payNote.trim() || undefined,
        ...(needsPlanSelection
          ? {
              plan_type: planType,
              ...(planType === 'installments'
                ? {
                    installment_count: Number(instCount) || 2,
                    interval: instInterval,
                    first_due_date: firstDueDate,
                  }
                : {}),
            }
          : {}),
      });
      qc.invalidateQueries({ queryKey: ['public-motorcycles'] });
      setPayOpen(false);
      setPayRef('');
      setPayNote('');
      setReceiptModal(res.payment);
    } catch (err) {
      if (err instanceof ServiceError && err.field) {
        setPayFieldErrors({ [err.field]: err.message });
      } else {
        setPayFormError(err instanceof Error ? err.message : 'Payment failed.');
      }
    }
  };

  return (
    <div className="space-y-6">
      <div className="no-print">
        <Button asChild variant="ghost" size="sm">
          <Link to={actor.role === 'sales' ? '/portal/my-sales' : '/portal/sales'}>
            <ArrowLeft className="h-4 w-4" />
            {actor.role === 'sales' ? 'Back to My Sales' : 'Back to Sales'}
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
              <StatusBadge status="Pending" label="Awaiting discount approval" />
            )}
            {awaitingFirstPayment && (
              <StatusBadge status="Due" label="Awaiting first payment" />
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
                <Button
                  onClick={() => approveDiscount.mutate({ targetSaleId: sale.id })}
                  disabled={approveDiscount.isPending}
                >
                  <Check className="h-4 w-4" />
                  Approve Discount
                </Button>
                <Button
                  variant="outline"
                  className="text-danger"
                  onClick={() => setRejectDiscountOpen(true)}
                  disabled={rejectDiscount.isPending}
                >
                  <X className="h-4 w-4" />
                  Reject Discount
                </Button>
              </>
            )}
            {canRecordPay && (
              <Button onClick={openRecordPaymentDialog}>
                <CreditCard className="h-4 w-4" />
                Record Payment
              </Button>
            )}
            {canStartReturn &&
              (!isReturnsReady ? (
                <TooltipProvider>
                  <Tooltip delayDuration={120}>
                    <TooltipTrigger asChild>
                      <span tabIndex={0} className="inline-flex cursor-not-allowed">
                        <Button variant="secondary" disabled>
                          <RotateCcw className="h-4 w-4" />
                          Start Return
                        </Button>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>Returns is not connected to the database yet</TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              ) : (
                <Button
                  variant="secondary"
                  onClick={() => navigate(`/portal/returns/new?saleId=${sale.id}`)}
                >
                  <RotateCcw className="h-4 w-4" />
                  Start Return
                </Button>
              ))}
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

      {sale.status === 'Cancelled' && (
        <Card className="border-danger/30 bg-danger-tint/40 p-4 text-sm">
          <p className="font-semibold text-danger">Sale Cancelled</p>
          <p className="text-xs text-muted-foreground">
            {sale.cancel_reason ? `Reason: ${sale.cancel_reason}` : 'Cancelled'}
            {sale.cancelled_by_name ? ` · By ${sale.cancelled_by_name}` : ''}
            {sale.cancelled_at ? ` · ${formatDateTime(sale.cancelled_at)}` : ''}
          </p>
        </Card>
      )}

      {latestSaleReturn && (
        <Card className="border-border bg-slate-50 p-4 text-sm flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <RotateCcw className="h-4 w-4 text-muted-foreground" />
            <span>
              Return{' '}
              <span className="font-mono font-semibold text-foreground">
                {latestSaleReturn.return_no}
              </span>
            </span>
            <StatusBadge
              status={latestSaleReturn.status}
              label={getReturnStatusDisplayLabel(latestSaleReturn.status)}
            />
            {latestSaleReturn.is_exchange && <Badge variant="ember">Exchange</Badge>}
          </div>
          {isReturnsReady && (actor.role === 'owner' || actor.role === 'manager') && (
            <Button asChild size="sm" variant="outline">
              <Link to={`/portal/returns/${latestSaleReturn.id}`}>View Return</Link>
            </Button>
          )}
        </Card>
      )}

      {sale.exchange_return_id ? (
        <Card className="border-info/30 bg-info-tint/50 p-4 text-sm">
          This sale is an <strong>Exchange Replacement</strong>{' '}
          {isReturnsReady && actor.role !== 'sales' && actor.role !== 'cashier' ? (
            <>
              —{' '}
              <Link
                to={`/portal/returns/${sale.exchange_return_id}`}
                className="font-semibold text-info underline"
              >
                Exchange for return
              </Link>
            </>
          ) : (
            <>
              linked to return <span className="font-mono font-semibold">{sale.exchange_return_id}</span>
            </>
          )}
          .
        </Card>
      ) : (
        locationState?.exchangeLinkReturnId &&
        !exchangeRetryDismissed && (
          <Card className="border-warning/40 bg-warning-tint p-4 text-sm space-y-2">
            <p className="font-semibold text-warning">
              Return link incomplete: {exchangeLinkRetryErr ?? 'This exchange sale is not linked yet.'}
            </p>
            <Button
              size="sm"
              variant="outline"
              disabled={linkExchangeSale.isPending}
              onClick={async () => {
                try {
                  await linkExchangeSale.mutateAsync({
                    returnId: locationState.exchangeLinkReturnId!,
                    saleId: sale.id,
                  });
                  setExchangeRetryDismissed(true);
                  setExchangeLinkRetryErr(null);
                } catch (err) {
                  setExchangeLinkRetryErr(
                    err instanceof Error ? err.message : 'Unable to link exchange return.',
                  );
                }
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {linkExchangeSale.isPending ? 'Linking...' : 'Link to return'}
            </Button>
          </Card>
        )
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
                <dd className="mt-0.5 text-sm font-medium">
                  {actor.role !== 'cashier' &&
                  (!isSupabaseSales || appConfig.dataSources.customers === 'supabase') ? (
                    <Link
                      to={`/portal/customers/${sale.customer_id}`}
                      className="text-foreground hover:text-ember hover:underline"
                    >
                      {sale.customer_name}
                    </Link>
                  ) : (
                    sale.customer_name
                  )}
                </dd>
              </div>
              <div>
                <dt className="font-semibold uppercase text-muted-foreground">Sales Rep</dt>
                <dd className="mt-0.5 text-sm font-medium">{sale.sold_by_name}</dd>
              </div>
              <div>
                <dt className="font-semibold uppercase text-muted-foreground">Motorcycle</dt>
                <dd className="mt-0.5 text-sm font-medium">
                  {!isSupabaseSales || appConfig.dataSources.inventory === 'supabase' ? (
                    <Link
                      to={`/portal/inventory/${sale.motorcycle_id}`}
                      className="text-ember hover:underline"
                    >
                      {sale.bike_label}
                    </Link>
                  ) : (
                    sale.bike_label
                  )}
                </dd>
              </div>
              <div>
                <dt className="font-semibold uppercase text-muted-foreground">Plan Type</dt>
                <dd className="mt-0.5 text-sm capitalize font-medium">
                  {sale.plan_type ? sale.plan_type : 'Not set (awaiting first payment)'}
                </dd>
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

            {(sale.warranty_id || displayWarrantyStatus) && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-input border border-success/30 bg-success-tint/50 p-3.5">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-sm font-medium text-success">
                    <ShieldCheck className="h-4 w-4" />
                    <span>Warranty: {displayWarrantyStatus ?? 'Active'}</span>
                  </div>
                  {sale.warranty_end_date && (
                    <p className="text-xs text-muted-foreground">
                      Valid until {formatDate(sale.warranty_end_date)}
                    </p>
                  )}
                </div>
                {permissions.canManageWarranty(actor.role) &&
                  (!isReturnsReady ? (
                    <TooltipProvider>
                      <Tooltip delayDuration={120}>
                        <TooltipTrigger asChild>
                          <span tabIndex={0} className="inline-flex cursor-not-allowed">
                            <Button size="sm" variant="outline" disabled>
                              Open Warranty
                            </Button>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>Warranty is not connected to the database yet</TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  ) : (
                    sale.warranty_id && (
                      <Button asChild size="sm" variant="outline">
                        <Link to={`/portal/warranty/${sale.warranty_id}`}>Open Warranty</Link>
                      </Button>
                    )
                  ))}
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
            {paymentsQuery.isError ? (
              <div className="rounded-input border border-danger/30 bg-danger-tint p-4 text-sm text-danger space-y-2">
                <p>
                  {paymentsQuery.error instanceof Error
                    ? paymentsQuery.error.message
                    : 'Unable to load payment records.'}
                </p>
                <Button size="sm" variant="outline" onClick={() => paymentsQuery.refetch()}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry
                </Button>
              </div>
            ) : paymentsQuery.isLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            ) : payments.length === 0 ? (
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
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Record Payment</DialogTitle>
            <DialogDescription>
              Remaining balance: <Money amount={sale.balance_due} />
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitPayment} className="space-y-4">
            {payFormError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-input border border-danger/30 bg-danger-tint px-3 py-2 text-xs text-danger"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{payFormError}</span>
              </div>
            )}

            {needsPlanSelection && (
              <div className="space-y-3 rounded-input border border-border bg-slate-50 p-3.5">
                <div className="space-y-1.5">
                  <Label htmlFor="rec-plan">Payment Plan (First Payment) *</Label>
                  <Select
                    value={planType}
                    onValueChange={(v) => {
                      const nextPlan = v as SalePlanType;
                      setPlanType(nextPlan);
                      if (nextPlan === 'full') {
                        setPayMajor(String(minorToMajor(sale.balance_due)));
                      }
                      setPayFieldErrors((prev) => ({ ...prev, payment_plan: '', amount: '' }));
                    }}
                  >
                    <SelectTrigger id="rec-plan">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="full">Full Payment (100%)</SelectItem>
                      <SelectItem value="deposit">Deposit + Balance</SelectItem>
                      <SelectItem value="installments">Installments</SelectItem>
                    </SelectContent>
                  </Select>
                  {payFieldErrors.payment_plan && (
                    <p role="alert" className="text-xs text-danger">
                      {payFieldErrors.payment_plan}
                    </p>
                  )}
                </div>

                {planType === 'installments' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <div className="space-y-1">
                        <Label htmlFor="rec-inst-count">Installments</Label>
                        <Input
                          id="rec-inst-count"
                          type="number"
                          min={2}
                          max={24}
                          value={instCount}
                          aria-invalid={Boolean(payFieldErrors.installment_count)}
                          onChange={(e) => {
                            setInstCount(e.target.value);
                            setPayFieldErrors((prev) => ({ ...prev, installment_count: '' }));
                          }}
                        />
                        {payFieldErrors.installment_count && (
                          <p role="alert" className="text-xs text-danger">
                            {payFieldErrors.installment_count}
                          </p>
                        )}
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="rec-inst-interval">Interval</Label>
                        <Select
                          value={instInterval}
                          onValueChange={(v) => {
                            setInstInterval(v as InstallmentInterval);
                            setPayFieldErrors((prev) => ({ ...prev, interval: '' }));
                          }}
                        >
                          <SelectTrigger id="rec-inst-interval">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="weekly">Weekly</SelectItem>
                            <SelectItem value="biweekly">Biweekly</SelectItem>
                            <SelectItem value="monthly">Monthly</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="rec-inst-due">First Due Date</Label>
                        <Input
                          id="rec-inst-due"
                          type="date"
                          value={firstDueDate}
                          aria-invalid={Boolean(payFieldErrors.first_due_date)}
                          onChange={(e) => {
                            setFirstDueDate(e.target.value);
                            setPayFieldErrors((prev) => ({ ...prev, first_due_date: '' }));
                          }}
                        />
                        {payFieldErrors.first_due_date && (
                          <p role="alert" className="text-xs text-danger">
                            {payFieldErrors.first_due_date}
                          </p>
                        )}
                      </div>
                    </div>
                    {installmentPreview.length > 0 && (
                      <div className="rounded border border-border bg-background divide-y divide-border text-xs max-h-28 overflow-y-auto">
                        {installmentPreview.map((row) => (
                          <div key={row.number} className="flex items-center justify-between px-2.5 py-1.5">
                            <span>#{row.number} · {formatDate(row.due_date)}</span>
                            <Money amount={row.amount} className="font-semibold" />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="rec-amt">Amount (ETB) *</Label>
              <Input
                id="rec-amt"
                type="number"
                min={1}
                max={minorToMajor(sale.balance_due)}
                step="0.01"
                value={payMajor}
                aria-invalid={Boolean(payFieldErrors.amount)}
                onChange={(e) => {
                  setPayMajor(e.target.value);
                  setPayFieldErrors((prev) => ({ ...prev, amount: '' }));
                  setPayFormError(null);
                }}
                required
              />
              {payFieldErrors.amount && (
                <p role="alert" className="text-xs text-danger">
                  {payFieldErrors.amount}
                </p>
              )}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="rec-method">Method *</Label>
                <Select
                  value={payMethod}
                  onValueChange={(v) => {
                    setPayMethod(v as PaymentMethod);
                    setPayFieldErrors((prev) => ({ ...prev, method: '', reference_no: '' }));
                  }}
                >
                  <SelectTrigger id="rec-method">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="bank">Bank Transfer</SelectItem>
                    <SelectItem value="mobile">Mobile Money</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="rec-date">Payment Date *</Label>
                <Input
                  id="rec-date"
                  type="date"
                  max={formatAddisAbabaDateISO()}
                  value={payDate}
                  aria-invalid={Boolean(payFieldErrors.paid_at)}
                  onChange={(e) => {
                    setPayDate(e.target.value);
                    setPayFieldErrors((prev) => ({ ...prev, paid_at: '' }));
                  }}
                  required
                />
                {payFieldErrors.paid_at && (
                  <p role="alert" className="text-xs text-danger">
                    {payFieldErrors.paid_at}
                  </p>
                )}
              </div>
            </div>
            {(payMethod === 'bank' || payMethod === 'mobile') && (
              <div className="space-y-1.5">
                <Label htmlFor="rec-ref">Reference No. *</Label>
                <Input
                  id="rec-ref"
                  value={payRef}
                  aria-invalid={Boolean(payFieldErrors.reference_no)}
                  onChange={(e) => {
                    setPayRef(e.target.value);
                    setPayFieldErrors((prev) => ({ ...prev, reference_no: '' }));
                  }}
                  required
                />
                {payFieldErrors.reference_no && (
                  <p role="alert" className="text-xs text-danger">
                    {payFieldErrors.reference_no}
                  </p>
                )}
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="rec-note">Note</Label>
              <Input
                id="rec-note"
                value={payNote}
                aria-invalid={Boolean(payFieldErrors.note)}
                onChange={(e) => {
                  setPayNote(e.target.value);
                  setPayFieldErrors((prev) => ({ ...prev, note: '' }));
                }}
              />
              {payFieldErrors.note && (
                <p role="alert" className="text-xs text-danger">
                  {payFieldErrors.note}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPayOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={recordPayment.isPending}>
                {recordPayment.isPending ? 'Recording...' : 'Record Payment'}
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
            <ReceiptView
              payment={receiptModal}
              remainingBalance={receiptModal.remaining_balance_after ?? sale.balance_due}
            />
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
        isLoading={rejectDiscount.isPending}
        onConfirm={async (reason) => {
          await rejectDiscount.mutateAsync({ targetSaleId: sale.id, reason });
          setRejectDiscountOpen(false);
        }}
      />

      {/* Cancel Sale Reason */}
      <ReasonDialog
        open={cancelSaleOpen}
        onOpenChange={setCancelSaleOpen}
        title={`Cancel Sale ${sale.sale_no}`}
        description={
          isSupabaseSales
            ? sale.paid_amount > 0
              ? 'This sale already has recorded payments and cannot be cancelled. Use Start Return to refund payments first.'
              : 'Cancelling returns the motorcycle to In Stock. Sales with recorded payments cannot be cancelled.'
            : 'Cancelling returns the motorcycle to In Stock. Any payments collected will be refunded as a negative entry.'
        }
        confirmLabel="Confirm Cancellation"
        isLoading={cancelSale.isPending}
        extraContent={
          !isSupabaseSales && sale.paid_amount > 0 ? (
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
          await cancelSale.mutateAsync({
            targetSaleId: sale.id,
            reason,
            refundMethod: cancelRefundMethod,
          });
          setCancelSaleOpen(false);
        }}
      />
    </div>
  );
}
