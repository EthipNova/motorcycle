import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CheckCircle2, RotateCcw, Tag, X } from 'lucide-react';
import { toast } from 'sonner';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDate } from '@/lib/format';
import { services } from '@/services';
import type { ReturnApprovalEffects, ReturnFullDTO, SaleDTO } from '@/types';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { ReasonDialog } from '@/components/common/ReasonDialog';
import { EmptyState, PageSkeleton } from '@/components/common/StateViews';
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

export default function ApprovalsPage() {
  const actor = usePortalUser();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [rejectDiscTarget, setRejectDiscTarget] = useState<SaleDTO | null>(null);
  const [rejectReturnTarget, setRejectReturnTarget] = useState<ReturnFullDTO | null>(null);
  const [approvalEffects, setApprovalEffects] = useState<ReturnApprovalEffects | null>(null);

  const { data: sales = [], isLoading: loadingSales } = useQuery({
    queryKey: ['sales', actor.id, 'approvals'],
    queryFn: () => services.sales.list(actor),
  });

  const { data: returns = [], isLoading: loadingReturns } = useQuery({
    queryKey: ['returns', actor.id, 'approvals'],
    queryFn: () => services.returns.list(actor),
  });

  const pendingDiscounts = sales.filter((s) => s.discount_approval_status === 'Pending');
  const pendingReturns = (returns as ReturnFullDTO[]).filter((r) => r.status === 'Pending');

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ['sales'] });
    qc.invalidateQueries({ queryKey: ['sale'] });
    qc.invalidateQueries({ queryKey: ['returns'] });
    qc.invalidateQueries({ queryKey: ['payments'] });
    qc.invalidateQueries({ queryKey: ['motorcycles'] });
    qc.invalidateQueries({ queryKey: ['public-motorcycles'] });
    qc.invalidateQueries({ queryKey: ['warranties'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    qc.invalidateQueries({ queryKey: ['audit-logs'] });
  };

  const approveDiscMut = useMutation({
    mutationFn: (saleId: string) => services.sales.approveDiscount(actor, saleId),
    onSuccess: (s) => {
      invalidateAll();
      toast.success(`Discount approved for ${s.sale_no}.`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Approval failed.'),
  });

  const rejectDiscMut = useMutation({
    mutationFn: ({ saleId, reason }: { saleId: string; reason: string }) =>
      services.sales.rejectDiscount(actor, saleId, reason),
    onSuccess: () => {
      invalidateAll();
      setRejectDiscTarget(null);
      toast.success('Discount rejected.');
    },
  });

  const approveReturnMut = useMutation({
    mutationFn: (returnId: string) => services.returns.approveReturn(actor, returnId),
    onSuccess: (effects) => {
      invalidateAll();
      setApprovalEffects(effects);
      toast.success(`Return ${effects.return_record.return_no} approved.`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Approval failed.'),
  });

  const rejectReturnMut = useMutation({
    mutationFn: ({ returnId, reason }: { returnId: string; reason: string }) =>
      services.returns.rejectReturn(actor, returnId, reason),
    onSuccess: () => {
      invalidateAll();
      setRejectReturnTarget(null);
      toast.success('Return request rejected.');
    },
  });

  if (loadingSales || loadingReturns) return <PageSkeleton rows={4} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Management Approvals"
        description="Review staff discount requests and customer return/exchange requests."
      />

      <Tabs defaultValue="discounts">
        <TabsList>
          <TabsTrigger value="discounts">
            <Tag className="h-4 w-4" />
            Discounts ({pendingDiscounts.length})
          </TabsTrigger>
          <TabsTrigger value="returns">
            <RotateCcw className="h-4 w-4" />
            Returns ({pendingReturns.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="discounts" className="space-y-4">
          {pendingDiscounts.length === 0 ? (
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
                      <StatusBadge status="Pending" label="Discount Pending" />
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
                      onClick={() => approveDiscMut.mutate(s.id)}
                      disabled={approveDiscMut.isPending}
                    >
                      <Check className="h-4 w-4" />
                      Approve
                    </Button>
                    <Button
                      variant="outline"
                      className="text-danger hover:text-danger"
                      onClick={() => setRejectDiscTarget(s)}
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

        <TabsContent value="returns" className="space-y-4">
          {pendingReturns.length === 0 ? (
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
                      <StatusBadge status="Pending" />
                      {r.is_exchange && <Badge variant="ember">Exchange Requested</Badge>}
                      <span className="text-xs text-muted-foreground">
                        Requested by <strong>{r.requested_by_name}</strong> · {formatDate(r.created_at)}
                      </span>
                    </div>
                    <p className="text-sm font-medium">
                      {r.customer_name} — {r.bike_label} ({r.bike_vin})
                    </p>
                    <p className="text-xs text-muted-foreground">
                      <strong>Reason:</strong> {r.reason} · <strong>Condition:</strong> {r.condition}
                    </p>
                    <p className="text-sm">
                      Refund Amount:{' '}
                      <Money amount={r.refund_amount} className="font-bold text-danger" /> via{' '}
                      <span className="capitalize">{r.refund_method}</span>
                    </p>
                  </div>

                  <div className="flex shrink-0 gap-2">
                    <Button
                      onClick={() => approveReturnMut.mutate(r.id)}
                      disabled={approveReturnMut.isPending}
                    >
                      <Check className="h-4 w-4" />
                      Approve Return
                    </Button>
                    <Button
                      variant="outline"
                      className="text-danger hover:text-danger"
                      onClick={() => setRejectReturnTarget(r)}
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
                <span className="font-mono text-xs">{approvalEffects.refund_payment.receipt_no}</span>
              </li>
              {approvalEffects.voided_warranty && (
                <li className="flex items-center justify-between">
                  <span>Warranty Status</span>
                  <StatusBadge status="Voided" />
                </li>
              )}
              <li className="text-xs text-muted-foreground pt-1">
                Storekeeper can now inspect the motorcycle in Returns to move it to In Stock or Workshop.
              </li>
            </ul>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setApprovalEffects(null)}>
              Close
            </Button>
            {approvalEffects?.return_record.is_exchange && (
              <Button
                onClick={() => {
                  const rec = approvalEffects.return_record;
                  setApprovalEffects(null);
                  navigate(
                    `/portal/sales/new?customerId=${rec.customer_id}&exchangeForReturnId=${rec.id}`,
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
        isLoading={rejectDiscMut.isPending}
        onConfirm={async (reason) => {
          if (!rejectDiscTarget) return;
          await rejectDiscMut.mutateAsync({ saleId: rejectDiscTarget.id, reason });
        }}
      />

      <ReasonDialog
        open={Boolean(rejectReturnTarget)}
        onOpenChange={(o) => !o && setRejectReturnTarget(null)}
        title={`Reject Return ${rejectReturnTarget?.return_no ?? ''}`}
        description="Provide a reason for rejecting this return request."
        confirmLabel="Reject Return"
        isLoading={rejectReturnMut.isPending}
        onConfirm={async (reason) => {
          if (!rejectReturnTarget) return;
          await rejectReturnMut.mutateAsync({ returnId: rejectReturnTarget.id, reason });
        }}
      />
    </div>
  );
}
