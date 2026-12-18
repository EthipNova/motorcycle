import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Info,
  Printer,
  ShieldOff,
  X,
} from 'lucide-react';
import { isReturnsSupabaseEnabled } from '@/config/app';
import { permissions } from '@/config/permissions';
import ForbiddenPage from '@/features/auth/ForbiddenPage';
import { useWarrantyBySaleId } from '@/features/warranty/hooks';
import { usePortalUser } from '@/hooks/useAuth';
import { formatDateTime } from '@/lib/format';
import { ServiceError } from '@/services/mock/store';
import { getReturnStatusDisplayLabel } from '@/services/supabase/returnsAndWarrantyMapper';
import type { ReturnApprovalEffects, ReturnFullDTO, ReturnStorekeeperDTO } from '@/types';
import {
  useReturnDetail,
  useReturnMutations,
  useReturnRefundPayment,
} from './hooks';
import { ApproveReturnDialog, RejectReturnDialog } from './ReturnDecisionDialogs';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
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
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

export default function ReturnDetailPage() {
  const { id } = useParams();
  const actor = usePortalUser();
  const navigate = useNavigate();
  const isSupabaseReturns = isReturnsSupabaseEnabled();

  const isStorekeeper = actor.role === 'storekeeper';
  const [approveOpen, setApproveOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [inspectOpen, setInspectOpen] = useState(false);
  const [outcome, setOutcome] = useState<'In Stock' | 'Workshop'>('In Stock');
  const [inspectNote, setInspectNote] = useState('');
  const [inspectFieldErrors, setInspectFieldErrors] = useState<Record<string, string>>({});
  const [inspectFormError, setInspectFormError] = useState<string | null>(null);
  const [effects, setEffects] = useState<ReturnApprovalEffects | null>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);

  const { data: ret, isLoading, isError, error, refetch } = useReturnDetail(id);

  const fullCandidate = !isStorekeeper ? (ret as ReturnFullDTO | null | undefined) : undefined;
  const isDecidedPositive =
    fullCandidate?.status === 'Approved' || fullCandidate?.status === 'Completed';

  const refundPaymentQuery = useReturnRefundPayment(
    fullCandidate?.id,
    Boolean(fullCandidate && isDecidedPositive && fullCandidate.refund_amount > 0),
  );
  const linkedWarrantyQuery = useWarrantyBySaleId(
    fullCandidate?.sale_id,
    Boolean(fullCandidate && isDecidedPositive && isSupabaseReturns),
  );

  const { approveReturn, rejectReturn, completeInspection } = useReturnMutations({
    returnId: id,
    saleId: fullCandidate?.sale_id,
  });

  if (isLoading) return <PageSkeleton rows={4} />;
  if (error instanceof ServiceError && error.status === 403) {
    return <ForbiddenPage />;
  }
  if (isError || !ret) {
    return (
      <ErrorState
        title="Return not found"
        message={error instanceof Error ? error.message : 'Unable to load return record.'}
        onRetry={() => refetch()}
      />
    );
  }

  const openInspectModal = () => {
    setOutcome('In Stock');
    setInspectNote('');
    setInspectFieldErrors({});
    setInspectFormError(null);
    setInspectOpen(true);
  };

  const handleInspectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || completeInspection.isPending) return;
    setInspectFieldErrors({});
    setInspectFormError(null);

    if (outcome === 'Workshop' && !inspectNote.trim()) {
      setInspectFieldErrors({
        note: 'An inspection note is required when routing a bike to Workshop.',
      });
      return;
    }

    try {
      await completeInspection.mutateAsync({
        returnId: id,
        outcome,
        note: inspectNote.trim() || undefined,
      });
      setInspectOpen(false);
    } catch (err) {
      if (err instanceof ServiceError && err.field) {
        setInspectFieldErrors({ [err.field]: err.message });
      } else {
        setInspectFormError(err instanceof Error ? err.message : 'Inspection failed.');
      }
    }
  };

  // Storekeeper view: strictly returns_store_queue (bike, VIN, condition, inspection only — zero money/customer data)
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
          badge={
            <StatusBadge
              status={storeRet.status}
              label={getReturnStatusDisplayLabel(storeRet.status)}
            />
          }
          actions={
            storeRet.status === 'Approved' ? (
              <Button onClick={openInspectModal}>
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
              <strong>Motorcycle:</strong> {storeRet.bike_label}
              {storeRet.bike_color ? ` (${storeRet.bike_color})` : ''}
              {storeRet.bike_year ? ` · ${storeRet.bike_year}` : ''}
            </p>
            <p>
              <strong>VIN:</strong> <span className="font-mono">{storeRet.bike_vin}</span>
            </p>
            {storeRet.bike_status && (
              <p className="flex items-center gap-2">
                <strong>Current Bike Status:</strong>
                <StatusBadge status={storeRet.bike_status} />
              </p>
            )}
            <p>
              <strong>Reported Condition:</strong> {storeRet.condition}
            </p>
            {storeRet.reason && (
              <p>
                <strong>Return Reason:</strong> {storeRet.reason}
              </p>
            )}
            {storeRet.approved_at && (
              <p className="text-xs text-muted-foreground">
                Approved at {formatDateTime(storeRet.approved_at)}
              </p>
            )}
            {storeRet.inspection_outcome && (
              <div className="rounded-input border border-border bg-slate-50 p-3 space-y-1">
                <div className="flex items-center gap-2">
                  <strong>Routed To:</strong>
                  <StatusBadge status={storeRet.inspection_outcome} />
                </div>
                {storeRet.inspection_note && <p>{storeRet.inspection_note}</p>}
                {storeRet.inspected_at && (
                  <p className="text-xs text-muted-foreground">
                    Inspected at {formatDateTime(storeRet.inspected_at)}
                  </p>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <Dialog open={inspectOpen} onOpenChange={setInspectOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Complete Return Inspection</DialogTitle>
              <DialogDescription>
                {storeRet.bike_label} (VIN: {storeRet.bike_vin})
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleInspectSubmit} noValidate className="space-y-4">
              {inspectFormError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-input border border-danger/30 bg-danger-tint px-3 py-2 text-xs text-danger"
                >
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{inspectFormError}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                {(['In Stock', 'Workshop'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    aria-pressed={outcome === opt}
                    onClick={() => {
                      setOutcome(opt);
                      setInspectFieldErrors((p) => ({ ...p, note: '', result: '' }));
                    }}
                    className={`rounded-input border p-3 text-left text-sm ${
                      outcome === opt
                        ? 'border-ember bg-ember-tint/60 font-semibold'
                        : 'border-border'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="store-inspect-note">
                  Inspection Note {outcome === 'Workshop' ? '*' : '(Optional)'}
                </Label>
                <Textarea
                  id="store-inspect-note"
                  rows={3}
                  value={inspectNote}
                  aria-invalid={Boolean(inspectFieldErrors.note)}
                  onChange={(e) => {
                    setInspectNote(e.target.value);
                    setInspectFieldErrors((p) => ({ ...p, note: '' }));
                  }}
                  required={outcome === 'Workshop'}
                />
                {inspectFieldErrors.note && (
                  <p role="alert" className="text-xs text-danger">
                    {inspectFieldErrors.note}
                  </p>
                )}
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setInspectOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={completeInspection.isPending}>
                  {completeInspection.isPending ? 'Saving...' : `Move to ${outcome}`}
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
  const isUndeliveredReservation =
    full.sale_status !== undefined && full.sale_status !== 'Completed';
  const actualRefundPayment = effects?.refund_payment ?? refundPaymentQuery.data ?? null;
  const actualWarranty = effects?.voided_warranty ?? linkedWarrantyQuery.data ?? null;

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
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              status={full.status}
              label={getReturnStatusDisplayLabel(full.status)}
              pulseOnce
            />
            {full.is_exchange && <Badge variant="ember">Exchange</Badge>}
          </div>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {canApprove && (
              <>
                <Button onClick={() => setApproveOpen(true)} disabled={approveReturn.isPending}>
                  <Check className="h-4 w-4" />
                  Approve Return
                </Button>
                <Button
                  variant="outline"
                  className="text-danger"
                  onClick={() => setRejectOpen(true)}
                  disabled={rejectReturn.isPending}
                >
                  <X className="h-4 w-4" />
                  Reject
                </Button>
              </>
            )}
            {canInspect && (
              <Button onClick={openInspectModal}>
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
                      {
                        state: {
                          exchangeForReturnId: full.id,
                          customerId: full.customer_id,
                        },
                      },
                    )
                  }
                >
                  Start Exchange Sale
                </Button>
              )}
          </div>
        }
      />

      {/* Preview before approval */}
      {full.status === 'Pending' && (
        <Card className="border-info/30 bg-info-tint/50 p-4 text-sm space-y-1.5">
          <div className="flex items-center gap-2 font-semibold text-foreground">
            <Info className="h-4 w-4 text-info" />
            Preview of Automatic Effects Upon Approval
          </div>
          <ul className="list-disc pl-5 text-xs text-muted-foreground space-y-1">
            <li>
              Refund of{' '}
              <strong className="text-danger">
                <Money amount={-full.refund_amount} />
              </strong>{' '}
              recorded as a negative payment, and sale{' '}
              <span className="font-mono font-semibold text-foreground">{full.sale_no}</span>{' '}
              marked Cancelled.
            </li>
            <li>Linked warranty (if active) will be automatically voided.</li>
            <li>
              {isUndeliveredReservation
                ? 'Bike returns straight to In Stock immediately (no inspection required).'
                : 'Bike becomes Returned and awaits inspection to route to In Stock or Workshop.'}
            </li>
          </ul>
        </Card>
      )}

      {/* Immediate decision summary */}
      {effects && (
        <Card className="border-success/40 bg-success-tint/50 p-4">
          <div className="flex items-center gap-2 font-semibold text-success">
            <CheckCircle2 className="h-5 w-5" />
            Automatic Effects Executed
          </div>
          <p className="mt-1 text-sm text-foreground">
            Bike status is now <strong>{effects.bike_new_status}</strong>
            {effects.refund_payment ? (
              <>
                , negative refund of{' '}
                <Money amount={effects.refund_payment.amount} highlightRefund /> recorded (
                <span className="font-mono">{effects.refund_payment.receipt_no}</span>)
              </>
            ) : effects.refund_receipt_no ? (
              <>
                , refund receipt{' '}
                <span className="font-mono">{effects.refund_receipt_no}</span> recorded
              </>
            ) : null}
            {(effects.voided_warranty || effects.warranty_voided) &&
              ', and linked warranty automatically Voided'}
            .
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
              <Link
                to={`/portal/sales/${full.sale_id}`}
                className="font-mono text-ember hover:underline"
              >
                {full.sale_no}
              </Link>
              {full.sale_status && (
                <span className="ml-2 text-xs text-muted-foreground">({full.sale_status})</span>
              )}
            </p>
            <p>
              <strong>Customer:</strong>{' '}
              <Link to={`/portal/customers/${full.customer_id}`} className="hover:underline">
                {full.customer_name}
              </Link>{' '}
              · {full.customer_phone}
            </p>
            <p>
              <strong>Reason:</strong> {full.reason}
            </p>
            <p>
              <strong>Condition:</strong> {full.condition}
            </p>
            <p>
              <strong>Refund Amount:</strong>{' '}
              <Money amount={-full.refund_amount} highlightRefund className="font-bold" />
              {full.refund_method && (
                <>
                  {' '}
                  via <span className="capitalize">{full.refund_method}</span>
                </>
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              Requested by {full.requested_by_name} on {formatDateTime(full.created_at)}
              {(full.decided_by_name ?? full.approved_by_name) &&
                ` · Reviewed by ${full.decided_by_name ?? full.approved_by_name}`}
              {full.decided_at && ` on ${formatDateTime(full.decided_at)}`}
            </p>
            {full.decision_note && full.status !== 'Rejected' && (
              <p className="text-xs text-muted-foreground">
                <strong>Decision note:</strong> {full.decision_note}
              </p>
            )}
            {full.rejection_reason && (
              <p className="rounded bg-danger-tint p-2.5 text-xs text-danger">
                Rejected: {full.rejection_reason}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Actual Outcome, Inspection & Exchange</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            {isDecidedPositive && (
              <div className="space-y-2.5">
                {actualRefundPayment && (
                  <div className="rounded-input border border-border bg-slate-50 p-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold uppercase text-muted-foreground">
                        Refund Payment Recorded
                      </p>
                      <p className="font-mono text-xs font-semibold">
                        {actualRefundPayment.receipt_no} ·{' '}
                        <Money amount={actualRefundPayment.amount} highlightRefund />
                      </p>
                      {actualRefundPayment.reference_no && (
                        <p className="text-xs text-muted-foreground">
                          Ref: {actualRefundPayment.reference_no}
                        </p>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => setReceiptOpen(true)}>
                        <Printer className="h-3.5 w-3.5" />
                        Receipt
                      </Button>
                      <Button asChild size="sm" variant="outline">
                        <Link to="/portal/payments">Payments</Link>
                      </Button>
                    </div>
                  </div>
                )}

                {actualWarranty && (
                  <div className="rounded-input border border-border bg-slate-50 p-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldOff className="h-4 w-4 text-danger shrink-0" />
                      <div>
                        <p className="text-xs font-semibold uppercase text-muted-foreground">
                          Warranty Status
                        </p>
                        <div className="flex items-center gap-2 mt-0.5">
                          <StatusBadge status={actualWarranty.status} />
                          {actualWarranty.void_reason && (
                            <span className="text-xs text-muted-foreground">
                              {actualWarranty.void_reason}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <Button asChild size="sm" variant="outline">
                      <Link to={`/portal/warranty/${actualWarranty.id}`}>Open Warranty</Link>
                    </Button>
                  </div>
                )}
              </div>
            )}

            {full.inspection_outcome ? (
              <div className="space-y-1">
                <p>
                  <strong>Routed To:</strong> <StatusBadge status={full.inspection_outcome} />
                </p>
                {full.inspection_note && (
                  <p className="text-muted-foreground">{full.inspection_note}</p>
                )}
                <p className="text-xs text-muted-foreground">
                  Inspected by {full.inspected_by_name ?? 'Staff'} ·{' '}
                  {formatDateTime(full.inspected_at)}
                </p>
              </div>
            ) : (
              <p className="text-muted-foreground">
                {full.status === 'Approved'
                  ? 'Awaiting Storekeeper inspection to move bike to In Stock or Workshop.'
                  : full.status === 'Completed'
                    ? isUndeliveredReservation
                      ? 'Completed at approval — reservation bike returned directly to In Stock.'
                      : 'Inspection completed.'
                    : full.status === 'Rejected'
                      ? 'Return request was rejected.'
                      : 'Pending manager approval.'}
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

      {/* Inspection Dialog */}
      <Dialog open={inspectOpen} onOpenChange={setInspectOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Inspect & Move Motorcycle</DialogTitle>
            <DialogDescription>
              {full.bike_label} (VIN: {full.bike_vin})
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleInspectSubmit} noValidate className="space-y-4">
            {inspectFormError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-input border border-danger/30 bg-danger-tint px-3 py-2 text-xs text-danger"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{inspectFormError}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              {(['In Stock', 'Workshop'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  aria-pressed={outcome === opt}
                  onClick={() => {
                    setOutcome(opt);
                    setInspectFieldErrors((p) => ({ ...p, note: '', result: '' }));
                  }}
                  className={`rounded-input border p-3 text-left text-sm ${
                    outcome === opt
                      ? 'border-ember bg-ember-tint/60 font-semibold'
                      : 'border-border'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mgr-inspect-note">
                Inspection Note {outcome === 'Workshop' ? '*' : '(Optional)'}
              </Label>
              <Textarea
                id="mgr-inspect-note"
                rows={3}
                value={inspectNote}
                aria-invalid={Boolean(inspectFieldErrors.note)}
                onChange={(e) => {
                  setInspectNote(e.target.value);
                  setInspectFieldErrors((p) => ({ ...p, note: '' }));
                }}
                required={outcome === 'Workshop'}
              />
              {inspectFieldErrors.note && (
                <p role="alert" className="text-xs text-danger">
                  {inspectFieldErrors.note}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setInspectOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={completeInspection.isPending}>
                {completeInspection.isPending ? 'Saving...' : 'Confirm Move'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ApproveReturnDialog
        target={approveOpen ? full : null}
        onOpenChange={setApproveOpen}
        isLoading={approveReturn.isPending}
        onConfirm={async (options) => {
          const res = await approveReturn.mutateAsync({
            returnId: full.id,
            note: options.note,
            refund_reference_no: options.refund_reference_no,
          });
          setEffects(res);
          setApproveOpen(false);
        }}
      />

      <RejectReturnDialog
        target={rejectOpen ? full : null}
        onOpenChange={setRejectOpen}
        isLoading={rejectReturn.isPending}
        onConfirm={async (reason) => {
          await rejectReturn.mutateAsync({ returnId: full.id, reason });
          setRejectOpen(false);
        }}
      />

      <Dialog open={receiptOpen} onOpenChange={setReceiptOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Refund Receipt</DialogTitle>
          </DialogHeader>
          {actualRefundPayment && (
            <ReceiptView
              payment={actualRefundPayment}
              remainingBalance={actualRefundPayment.remaining_balance_after ?? 0}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
