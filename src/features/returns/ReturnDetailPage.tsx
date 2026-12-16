import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, CheckCircle2, ClipboardCheck, X } from 'lucide-react';
import { toast } from 'sonner';
import { permissions } from '@/config/permissions';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDateTime } from '@/lib/format';
import { services } from '@/services';
import type { ReturnApprovalEffects, ReturnFullDTO, ReturnStorekeeperDTO } from '@/types';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { ReasonDialog } from '@/components/common/ReasonDialog';
import { ErrorState, PageSkeleton } from '@/components/common/StateViews';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

export default function ReturnDetailPage() {
  const { id } = useParams();
  const actor = usePortalUser();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const isStorekeeper = actor.role === 'storekeeper';
  const [rejectOpen, setRejectOpen] = useState(false);
  const [inspectOpen, setInspectOpen] = useState(false);
  const [outcome, setOutcome] = useState<'In Stock' | 'Workshop'>('In Stock');
  const [inspectNote, setInspectNote] = useState('');
  const [effects, setEffects] = useState<ReturnApprovalEffects | null>(null);

  const { data: ret, isLoading, isError, refetch } = useQuery({
    queryKey: ['return', id, actor.id, actor.role],
    queryFn: () => services.returns.getById(actor, id!),
    enabled: Boolean(id),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['return', id] });
    qc.invalidateQueries({ queryKey: ['returns'] });
    qc.invalidateQueries({ queryKey: ['motorcycles'] });
    qc.invalidateQueries({ queryKey: ['public-motorcycles'] });
    qc.invalidateQueries({ queryKey: ['payments'] });
    qc.invalidateQueries({ queryKey: ['warranties'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    qc.invalidateQueries({ queryKey: ['audit-logs'] });
  };

  const approveMut = useMutation({
    mutationFn: () => services.returns.approveReturn(actor, id!),
    onSuccess: (res) => {
      invalidate();
      setEffects(res);
      toast.success('Return approved — bike Returned, refund posted, warranty voided.');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Approval failed.'),
  });

  const rejectMut = useMutation({
    mutationFn: (reason: string) => services.returns.rejectReturn(actor, id!, reason),
    onSuccess: () => {
      invalidate();
      setRejectOpen(false);
      toast.success('Return rejected.');
    },
  });

  const inspectMut = useMutation({
    mutationFn: () => services.returns.completeInspection(actor, id!, outcome, inspectNote),
    onSuccess: () => {
      invalidate();
      setInspectOpen(false);
      toast.success(`Bike moved to ${outcome}.`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Inspection failed.'),
  });

  if (isLoading) return <PageSkeleton rows={4} />;
  if (isError || !ret) return <ErrorState title="Return not found" onRetry={() => refetch()} />;

  // Storekeeper view: strictly bike, VIN, condition only
  if (isStorekeeper) {
    const storeRet = ret as ReturnStorekeeperDTO;
    return (
      <div className="space-y-6">
        <Button asChild variant="ghost" size="sm">
          <Link to="/portal/returns">
            <ArrowLeft className="h-4 w-4" />
            Inspection Queue
          </Link>
        </Button>

        <PageHeader
          title={`Inspection: ${storeRet.return_no}`}
          description={`${storeRet.bike_label} · VIN: ${storeRet.bike_vin}`}
          badge={<StatusBadge status={storeRet.status} />}
          actions={
            storeRet.status === 'Approved' ? (
              <Button onClick={() => setInspectOpen(true)}>
                <ClipboardCheck className="h-4 w-4" />
                Inspect & Route Bike
              </Button>
            ) : undefined
          }
        />

        <Card>
          <CardHeader>
            <CardTitle>Physical Inspection Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p>
              <strong>Motorcycle:</strong> {storeRet.bike_label} ({storeRet.bike_color})
            </p>
            <p>
              <strong>VIN:</strong> <span className="font-mono">{storeRet.bike_vin}</span>
            </p>
            <p>
              <strong>Reported Condition:</strong> {storeRet.condition}
            </p>
            <p>
              <strong>Return Reason:</strong> {storeRet.reason}
            </p>
            {storeRet.inspection_outcome && (
              <p>
                <strong>Routed To:</strong> <StatusBadge status={storeRet.inspection_outcome} /> —{' '}
                {storeRet.inspection_note}
              </p>
            )}
          </CardContent>
        </Card>

        <Dialog open={inspectOpen} onOpenChange={setInspectOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Complete Return Inspection</DialogTitle>
            </DialogHeader>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                inspectMut.mutate();
              }}
              className="space-y-4"
            >
              <div className="grid grid-cols-2 gap-3">
                {(['In Stock', 'Workshop'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    aria-pressed={outcome === opt}
                    onClick={() => setOutcome(opt)}
                    className={`rounded-input border p-3 text-left text-sm ${
                      outcome === opt ? 'border-ember bg-ember-tint/60 font-semibold' : 'border-border'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
              <div className="space-y-1.5">
                <Label>Inspection Note *</Label>
                <Textarea
                  rows={3}
                  value={inspectNote}
                  onChange={(e) => setInspectNote(e.target.value)}
                  required
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setInspectOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={inspectMut.isPending}>
                  Move to {outcome}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  const full = ret as ReturnFullDTO;
  const canApprove = permissions.canApproveReturn(actor.role) && full.status === 'Pending';
  const canInspect = permissions.canInspectReturn(actor.role) && full.status === 'Approved';

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm">
        <Link to="/portal/returns">
          <ArrowLeft className="h-4 w-4" />
          Returns
        </Link>
      </Button>

      <PageHeader
        title={`Return ${full.return_no}`}
        description={`${full.customer_name} · ${full.bike_label} (VIN: ${full.bike_vin})`}
        badge={
          <div className="flex items-center gap-2">
            <StatusBadge status={full.status} pulseOnce />
            {full.is_exchange && <Badge variant="ember">Exchange</Badge>}
          </div>
        }
        actions={
          <>
            {canApprove && (
              <>
                <Button onClick={() => approveMut.mutate()} disabled={approveMut.isPending}>
                  <Check className="h-4 w-4" />
                  Approve Return
                </Button>
                <Button
                  variant="outline"
                  className="text-danger"
                  onClick={() => setRejectOpen(true)}
                >
                  <X className="h-4 w-4" />
                  Reject
                </Button>
              </>
            )}
            {canInspect && (
              <Button onClick={() => setInspectOpen(true)}>
                <ClipboardCheck className="h-4 w-4" />
                Inspect & Move Bike
              </Button>
            )}
            {full.is_exchange &&
              (full.status === 'Approved' || full.status === 'Completed') &&
              !full.exchange_sale_id && (
                <Button
                  onClick={() =>
                    navigate(
                      `/portal/sales/new?customerId=${full.customer_id}&exchangeForReturnId=${full.id}`,
                    )
                  }
                >
                  Start Exchange Sale
                </Button>
              )}
          </>
        }
      />

      {effects && (
        <Card className="border-success/40 bg-success-tint/50 p-4">
          <div className="flex items-center gap-2 font-semibold text-success">
            <CheckCircle2 className="h-5 w-5" />
            Automatic Effects Executed
          </div>
          <p className="mt-1 text-sm text-foreground">
            Bike moved to <strong>Returned</strong>, negative refund of{' '}
            <Money amount={effects.refund_payment.amount} highlightRefund /> recorded (
            <span className="font-mono">{effects.refund_payment.receipt_no}</span>), and linked
            warranty automatically <strong>Voided</strong>.
          </p>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Return Summary</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p>
              <strong>Original Sale:</strong>{' '}
              <Link to={`/portal/sales/${full.sale_id}`} className="font-mono text-ember hover:underline">
                {full.sale_no}
              </Link>
            </p>
            <p>
              <strong>Reason:</strong> {full.reason}
            </p>
            <p>
              <strong>Condition:</strong> {full.condition}
            </p>
            <p>
              <strong>Refund Amount:</strong>{' '}
              <Money amount={-full.refund_amount} highlightRefund className="font-bold" /> via{' '}
              <span className="capitalize">{full.refund_method}</span>
            </p>
            <p className="text-xs text-muted-foreground">
              Requested by {full.requested_by_name} on {formatDateTime(full.created_at)}
              {full.approved_by_name && ` · Reviewed by ${full.approved_by_name}`}
            </p>
            {full.rejection_reason && (
              <p className="rounded bg-danger-tint p-2.5 text-xs text-danger">
                Rejected: {full.rejection_reason}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Inspection & Exchange Link</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {full.inspection_outcome ? (
              <div className="space-y-1">
                <p>
                  <strong>Routed To:</strong> <StatusBadge status={full.inspection_outcome} />
                </p>
                <p className="text-muted-foreground">{full.inspection_note}</p>
                <p className="text-xs text-muted-foreground">
                  Inspected by {full.inspected_by_name} · {formatDateTime(full.inspected_at)}
                </p>
              </div>
            ) : (
              <p className="text-muted-foreground">
                {full.status === 'Approved'
                  ? 'Awaiting Storekeeper inspection to move bike to In Stock or Workshop.'
                  : 'Pending return approval.'}
              </p>
            )}

            {full.exchange_sale_id && (
              <div className="rounded-input border border-info/30 bg-info-tint/50 p-3">
                <p className="text-xs font-semibold uppercase text-info">Linked Exchange Sale</p>
                <Link
                  to={`/portal/sales/${full.exchange_sale_id}`}
                  className="font-mono font-bold text-info hover:underline"
                >
                  {full.exchange_sale_no ?? full.exchange_sale_id}
                </Link>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={inspectOpen} onOpenChange={setInspectOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Inspect & Move Motorcycle</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              inspectMut.mutate();
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-2 gap-3">
              {(['In Stock', 'Workshop'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setOutcome(opt)}
                  className={`rounded-input border p-3 text-left text-sm ${
                    outcome === opt ? 'border-ember bg-ember-tint/60 font-semibold' : 'border-border'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
            <div className="space-y-1.5">
              <Label>Inspection Note *</Label>
              <Textarea
                rows={3}
                value={inspectNote}
                onChange={(e) => setInspectNote(e.target.value)}
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setInspectOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={inspectMut.isPending}>
                Confirm Move
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ReasonDialog
        open={rejectOpen}
        onOpenChange={setRejectOpen}
        title={`Reject ${full.return_no}`}
        description="Provide a reason for rejecting this return request."
        confirmLabel="Reject Return"
        isLoading={rejectMut.isPending}
        onConfirm={async (reason) => {
          await rejectMut.mutateAsync(reason);
        }}
      />
    </div>
  );
}
