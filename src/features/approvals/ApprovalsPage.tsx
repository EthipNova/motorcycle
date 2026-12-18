import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, CheckCircle2, Info, RotateCcw, Tag, X } from 'lucide-react';
import { appConfig, isReturnsSupabaseEnabled } from '@/config/app';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDate } from '@/lib/format';
import {
  usePendingReturnApprovals,
  useReturnMutations,
} from '@/features/returns/hooks';
import {
  ApproveReturnDialog,
  RejectReturnDialog,
} from '@/features/returns/ReturnDecisionDialogs';
import {
  usePendingDiscountApprovals,
  useSaleMutations,
} from '@/features/sales/hooks';
import type { ReturnApprovalEffects, ReturnFullDTO, SaleDTO } from '@/types';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { ReasonDialog } from '@/components/common/ReasonDialog';
import { EmptyState, ErrorState, PageSkeleton } from '@/components/common/StateViews';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

export default function ApprovalsPage() {
  usePortalUser();
  const navigate = useNavigate();
  const isSupabaseSales = appConfig.dataSources.sales === 'supabase';
  const returnsConnected = !isSupabaseSales || isReturnsSupabaseEnabled();

  const [rejectDiscTarget, setRejectDiscTarget] = useState<SaleDTO | null>(null);
  const [approveReturnTarget, setApproveReturnTarget] = useState<ReturnFullDTO | null>(null);
  const [rejectReturnTarget, setRejectReturnTarget] = useState<ReturnFullDTO | null>(null);
  const [approvalEffects, setApprovalEffects] = useState<ReturnApprovalEffects | null>(null);

  const discountsQuery = usePendingDiscountApprovals(true);
  const pendingDiscounts = discountsQuery.data ?? [];

  const returnsQuery = usePendingReturnApprovals(returnsConnected);
  const pendingReturns = returnsConnected ? returnsQuery.data ?? [] : [];

  const { approveDiscount, rejectDiscount } = useSaleMutations();
  const { approveReturn, rejectReturn } = useReturnMutations();

  if (discountsQuery.isLoading || (returnsConnected && returnsQuery.isLoading)) {
    return <PageSkeleton rows={4} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Management Approvals"
        description="Review staff discount requests and customer return/exchange requests."
      />

      <Tabs defaultValue="discounts">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="discounts">
              <Tag className="h-4 w-4" />
              Discounts ({pendingDiscounts.length})
            </TabsTrigger>
            {!returnsConnected ? (
              <TooltipProvider>
                <Tooltip delayDuration={120}>
                  <TooltipTrigger asChild>
                    <span tabIndex={0} className="inline-flex cursor-not-allowed">
                      <TabsTrigger value="returns" disabled>
                        <RotateCcw className="h-4 w-4" />
                        Returns
                      </TabsTrigger>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>Returns is not connected to the database yet</TooltipContent>
                </Tooltip>
              </TooltipProvider>
            ) : (
              <TabsTrigger value="returns">
                <RotateCcw className="h-4 w-4" />
                Returns ({pendingReturns.length})
              </TabsTrigger>
            )}
          </TabsList>

          {!returnsConnected && (
            <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <Info className="h-3.5 w-3.5 shrink-0" />
              Returns is not connected to the database yet
            </p>
          )}
        </div>

        <TabsContent value="discounts" className="space-y-4">
          {discountsQuery.isError ? (
            <ErrorState
              title="Unable to load discount approvals"
              message={
                discountsQuery.error instanceof Error
                  ? discountsQuery.error.message
                  : 'Failed to load pending discount approvals.'
              }
              onRetry={() => discountsQuery.refetch()}
            />
          ) : pendingDiscounts.length === 0 ? (
            <EmptyState
              title="No pending discount approvals"
              description="All staff discount requests have been processed."
            />
          ) : (
            pendingDiscounts.map((s) => (
              <Card key={s.id}>
                <CardContent className="flex flex-col gap-4 pt-6 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/portal/sales/${s.id}`}
                        className="font-mono font-bold text-ember hover:underline"
                      >
                        {s.sale_no}
                      </Link>
                      <StatusBadge status="Pending" label="Awaiting discount approval" />
                      <span className="text-xs text-muted-foreground">
                        Requested by <strong>{s.sold_by_name}</strong> · {formatDate(s.created_at)}
                      </span>
                    </div>
                    <p className="text-sm font-medium">
                      {s.customer_name} — {s.bike_label} ({s.bike_vin})
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Reason: <span className="text-foreground">{s.discount_reason}</span>
                    </p>
                    <div className="flex flex-wrap gap-4 pt-1 text-xs">
                      <span>
                        List: <Money amount={s.list_price} className="font-medium" />
                      </span>
                      <span className="text-danger">
                        Requested Discount: <Money amount={s.discount} className="font-semibold" />
                      </span>
                      <span className="text-success">
                        New Final Price: <Money amount={s.final_price} className="font-bold" />
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 gap-2">
                    <Button
                      onClick={() => approveDiscount.mutate({ targetSaleId: s.id })}
                      disabled={approveDiscount.isPending}
                    >
                      <Check className="h-4 w-4" />
                      Approve
                    </Button>
                    <Button
                      variant="outline"
                      className="text-danger hover:text-danger"
                      onClick={() => setRejectDiscTarget(s)}
                      disabled={rejectDiscount.isPending}
                    >
                      <X className="h-4 w-4" />
                      Reject
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>

        {returnsConnected && (
          <TabsContent value="returns" className="space-y-4">
            {returnsQuery.isError ? (
              <ErrorState
                title="Unable to load return approvals"
                message={
                  returnsQuery.error instanceof Error
                    ? returnsQuery.error.message
                    : 'Failed to load pending returns.'
                }
                onRetry={() => returnsQuery.refetch()}
              />
            ) : pendingReturns.length === 0 ? (
              <EmptyState
                title="No pending return approvals"
                description="All return and exchange requests have been reviewed."
              />
            ) : (
              pendingReturns.map((r) => (
                <Card key={r.id}>
                  <CardContent className="flex flex-col gap-4 pt-6 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/portal/returns/${r.id}`}
                          className="font-mono font-bold text-ember hover:underline"
                        >
                          {r.return_no}
                        </Link>
                        <StatusBadge status="Pending" label="Pending approval" />
                        {r.is_exchange && <Badge variant="ember">Exchange Requested</Badge>}
                        <span className="text-xs text-muted-foreground">
                          Requested by <strong>{r.requested_by_name}</strong> ·{' '}
                          {formatDate(r.created_at)}
                        </span>
                      </div>
                      <p className="text-sm font-medium">
                        {r.customer_name} — {r.bike_label} ({r.bike_vin})
                      </p>
                      <p className="text-xs text-muted-foreground">
                        <strong>Reason:</strong> {r.reason} · <strong>Condition:</strong>{' '}
                        {r.condition}
                      </p>
                      <p className="text-sm">
                        Refund Amount:{' '}
                        <Money amount={-r.refund_amount} highlightRefund className="font-bold" />
                        {r.refund_method && (
                          <>
                            {' '}
                            via <span className="capitalize">{r.refund_method}</span>
                          </>
                        )}
                      </p>
                    </div>

                    <div className="flex shrink-0 gap-2">
                      <Button
                        onClick={() => setApproveReturnTarget(r)}
                        disabled={approveReturn.isPending}
                      >
                        <Check className="h-4 w-4" />
                        Approve Return
                      </Button>
                      <Button
                        variant="outline"
                        className="text-danger hover:text-danger"
                        onClick={() => setRejectReturnTarget(r)}
                        disabled={rejectReturn.isPending}
                      >
                        <X className="h-4 w-4" />
                        Reject
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>
        )}
      </Tabs>

      {/* Automatic Effects Summary Dialog after Return Approval */}
      <Dialog
        open={Boolean(approvalEffects)}
        onOpenChange={(o) => !o && setApprovalEffects(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-2 text-success">
              <CheckCircle2 className="h-5 w-5" />
              <DialogTitle>Return Approved — Automatic Effects</DialogTitle>
            </div>
            <DialogDescription>
              The following system updates were executed atomically for{' '}
              <strong>{approvalEffects?.return_record.return_no}</strong>:
            </DialogDescription>
          </DialogHeader>
          {approvalEffects && (
            <ul className="space-y-2.5 rounded-input border border-border bg-slate-50 p-4 text-sm">
              <li className="flex items-center justify-between">
                <span>Motorcycle Status</span>
                <StatusBadge status={approvalEffects.bike_new_status} />
              </li>
              {approvalEffects.refund_payment ? (
                <>
                  <li className="flex items-center justify-between">
                    <span>Negative Refund Payment</span>
                    <Money
                      amount={approvalEffects.refund_payment.amount}
                      highlightRefund
                      className="font-bold"
                    />
                  </li>
                  <li className="flex items-center justify-between">
                    <span>Receipt Ref</span>
                    <Link
                      to="/portal/payments"
                      className="font-mono text-xs text-ember hover:underline"
                    >
                      {approvalEffects.refund_payment.receipt_no}
                    </Link>
                  </li>
                </>
              ) : approvalEffects.refund_receipt_no ? (
                <li className="flex items-center justify-between">
                  <span>Receipt Ref</span>
                  <span className="font-mono text-xs">{approvalEffects.refund_receipt_no}</span>
                </li>
              ) : null}
              {(approvalEffects.voided_warranty || approvalEffects.warranty_voided) && (
                <li className="flex items-center justify-between">
                  <span>Warranty Status</span>
                  {approvalEffects.voided_warranty ? (
                    <Link
                      to={`/portal/warranty/${approvalEffects.voided_warranty.id}`}
                      className="hover:opacity-80"
                    >
                      <StatusBadge status="Voided" />
                    </Link>
                  ) : (
                    <StatusBadge status="Voided" />
                  )}
                </li>
              )}
              <li className="text-xs text-muted-foreground pt-1">
                {approvalEffects.awaiting_inspection === false ||
                approvalEffects.return_record.status === 'Completed'
                  ? 'Reservation return completed immediately — motorcycle returned directly to In Stock.'
                  : 'Storekeeper can now inspect the motorcycle in Returns to move it to In Stock or Workshop.'}
              </li>
            </ul>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setApprovalEffects(null)}>
              Close
            </Button>
            {approvalEffects && (
              <Button
                variant="outline"
                onClick={() => {
                  const id = approvalEffects.return_record.id;
                  setApprovalEffects(null);
                  navigate(`/portal/returns/${id}`);
                }}
              >
                View Return Detail
              </Button>
            )}
            {approvalEffects?.return_record.is_exchange && (
              <Button
                onClick={() => {
                  const rec = approvalEffects.return_record;
                  setApprovalEffects(null);
                  navigate(
                    `/portal/sales/new?customerId=${rec.customer_id}&exchangeForReturnId=${rec.id}`,
                    {
                      state: {
                        exchangeForReturnId: rec.id,
                        customerId: rec.customer_id,
                      },
                    },
                  );
                }}
              >
                Proceed to Exchange Sale
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ReasonDialog
        open={Boolean(rejectDiscTarget)}
        onOpenChange={(o) => !o && setRejectDiscTarget(null)}
        title={`Reject Discount on ${rejectDiscTarget?.sale_no ?? ''}`}
        description="Rejecting restores the sale price to list price and allows normal payment."
        confirmLabel="Reject Discount"
        isLoading={rejectDiscount.isPending}
        onConfirm={async (reason) => {
          if (!rejectDiscTarget) return;
          await rejectDiscount.mutateAsync({ targetSaleId: rejectDiscTarget.id, reason });
          setRejectDiscTarget(null);
        }}
      />

      <ApproveReturnDialog
        target={approveReturnTarget}
        onOpenChange={(o) => !o && setApproveReturnTarget(null)}
        isLoading={approveReturn.isPending}
        onConfirm={async (options) => {
          if (!approveReturnTarget) return;
          const res = await approveReturn.mutateAsync({
            returnId: approveReturnTarget.id,
            note: options.note,
            refund_reference_no: options.refund_reference_no,
          });
          setApproveReturnTarget(null);
          setApprovalEffects(res);
        }}
      />

      <RejectReturnDialog
        target={rejectReturnTarget}
        onOpenChange={(o) => !o && setRejectReturnTarget(null)}
        isLoading={rejectReturn.isPending}
        onConfirm={async (reason) => {
          if (!rejectReturnTarget) return;
          await rejectReturn.mutateAsync({ returnId: rejectReturnTarget.id, reason });
          setRejectReturnTarget(null);
        }}
      />
    </div>
  );
}
