import { useEffect, useState } from 'react';
import { AlertTriangle, Check, Info } from 'lucide-react';
import { ServiceError } from '@/services/mock/store';
import type { ReturnFullDTO } from '@/types';
import { Money } from '@/components/common/Money';
import { ReasonDialog } from '@/components/common/ReasonDialog';
import { Button } from '@/components/ui/button';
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
import { Textarea } from '@/components/ui/textarea';

interface ApproveReturnDialogProps {
  target: ReturnFullDTO | null;
  onOpenChange: (open: boolean) => void;
  isLoading?: boolean;
  onConfirm: (options: { note?: string; refund_reference_no?: string }) => Promise<void>;
}

export function ApproveReturnDialog({
  target,
  onOpenChange,
  isLoading = false,
  onConfirm,
}: ApproveReturnDialogProps) {
  const [refundRef, setRefundRef] = useState('');
  const [note, setNote] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (target) {
      setRefundRef('');
      setNote('');
      setFieldErrors({});
      setFormError(null);
    }
  }, [target]);

  if (!target) return null;

  const isUndeliveredReservation =
    target.sale_status !== undefined && target.sale_status !== 'Completed';
  const requiresRef =
    target.refund_amount > 0 &&
    (target.refund_method === 'bank' || target.refund_method === 'mobile');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    setFieldErrors({});
    setFormError(null);

    if (requiresRef && !refundRef.trim()) {
      setFieldErrors({
        refund_reference_no: `Refund reference number is required for ${target.refund_method} refunds.`,
      });
      return;
    }

    try {
      await onConfirm({
        note: note.trim() || undefined,
        refund_reference_no: requiresRef ? refundRef.trim() : undefined,
      });
    } catch (err) {
      if (err instanceof ServiceError && err.field) {
        setFieldErrors({ [err.field]: err.message });
      } else {
        setFormError(err instanceof Error ? err.message : 'Return approval failed.');
      }
    }
  };

  return (
    <Dialog open={Boolean(target)} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Approve Return {target.return_no}</DialogTitle>
          <DialogDescription>
            {target.customer_name} · {target.bike_label} ({target.bike_vin})
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-input border border-danger/30 bg-danger-tint px-3 py-2 text-xs text-danger"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Automatic Effects Preview */}
          <div className="rounded-input border border-info/30 bg-info-tint/50 p-3.5 space-y-1.5 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-foreground">
              <Info className="h-3.5 w-3.5 text-info shrink-0" />
              Automatic Effects on Approval
            </div>
            <ul className="list-disc pl-4 space-y-1 text-muted-foreground">
              {target.refund_amount > 0 ? (
                <li>
                  Negative refund payment of{' '}
                  <strong className="text-danger">
                    <Money amount={-target.refund_amount} />
                  </strong>{' '}
                  recorded via <span className="capitalize">{target.refund_method ?? 'cash'}</span>.
                </li>
              ) : (
                <li>No monetary refund (ETB 0).</li>
              )}
              <li>Sale {target.sale_no} becomes Cancelled and linked warranty (if any) is Voided.</li>
              <li>
                {isUndeliveredReservation
                  ? 'Reservation was never delivered — bike returns directly to In Stock and this return completes immediately.'
                  : 'Bike moves to Returned and awaits Storekeeper inspection before In Stock or Workshop routing.'}
              </li>
            </ul>
          </div>

          {requiresRef && (
            <div className="space-y-1.5">
              <Label htmlFor="ret-approve-ref">
                Refund Transaction Reference ({target.refund_method}) *
              </Label>
              <Input
                id="ret-approve-ref"
                value={refundRef}
                aria-invalid={Boolean(fieldErrors.refund_reference_no)}
                onChange={(e) => {
                  setRefundRef(e.target.value);
                  setFieldErrors((p) => ({ ...p, refund_reference_no: '' }));
                }}
                placeholder="Bank or mobile transfer reference..."
                required
              />
              {fieldErrors.refund_reference_no && (
                <p role="alert" className="text-xs text-danger">
                  {fieldErrors.refund_reference_no}
                </p>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="ret-approve-note">Approval Note (Optional)</Label>
            <Textarea
              id="ret-approve-note"
              rows={2}
              value={note}
              aria-invalid={Boolean(fieldErrors.note)}
              onChange={(e) => {
                setNote(e.target.value);
                setFieldErrors((p) => ({ ...p, note: '' }));
              }}
              placeholder="Optional note for audit trail..."
            />
            {fieldErrors.note && (
              <p role="alert" className="text-xs text-danger">
                {fieldErrors.note}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isLoading}>
              <Check className="h-4 w-4" />
              {isLoading ? 'Approving...' : 'Approve Return'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface RejectReturnDialogProps {
  target: ReturnFullDTO | null;
  onOpenChange: (open: boolean) => void;
  isLoading?: boolean;
  onConfirm: (reason: string) => Promise<void>;
}

export function RejectReturnDialog({
  target,
  onOpenChange,
  isLoading = false,
  onConfirm,
}: RejectReturnDialogProps) {
  return (
    <ReasonDialog
      open={Boolean(target)}
      onOpenChange={onOpenChange}
      title={`Reject ${target?.return_no ?? 'Return'}`}
      description="Provide a clear reason for rejecting this return request. The original sale and warranty remain unchanged."
      confirmLabel="Reject Return"
      isLoading={isLoading}
      onConfirm={onConfirm}
    />
  );
}
