import { useEffect, useState } from 'react';
import {
  formatAddisAbabaDateISO,
  formatMoney,
  majorToMinor,
  minorToMajor,
} from '@/lib/format';
import { ServiceError } from '@/services/mock/store';
import type { PaymentMethod, PurchaseOrderEnrichedDTO } from '@/types';
import { usePurchasingMutations } from './hooks';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface SupplierPaymentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  supplierId: string;
  payablePOs: PurchaseOrderEnrichedDTO[];
  defaultPoId?: string;
}

export function SupplierPaymentDialog({
  open,
  onOpenChange,
  supplierId,
  payablePOs,
  defaultPoId,
}: SupplierPaymentDialogProps) {
  const { recordSupplierPayment } = usePurchasingMutations();

  const today = formatAddisAbabaDateISO();
  const [selectedPoId, setSelectedPoId] = useState('');
  const [amountMajor, setAmountMajor] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('bank');
  const [referenceNo, setReferenceNo] = useState('');
  const [paidDate, setPaidDate] = useState(today);
  const [note, setNote] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFieldErrors({});
    setFormError(null);
    const initialPo =
      payablePOs.find((p) => p.id === defaultPoId) ?? payablePOs[0];
    setSelectedPoId(initialPo?.id ?? '');
    setAmountMajor(initialPo ? String(minorToMajor(initialPo.balance_owed)) : '');
    setMethod('bank');
    setReferenceNo('');
    setPaidDate(formatAddisAbabaDateISO());
    setNote('');
  }, [open, defaultPoId, payablePOs]);

  const selectedPo = payablePOs.find((p) => p.id === selectedPoId);
  const maxPayableMinor = selectedPo?.balance_owed ?? 0;

  const clearFieldError = (field: string) => {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (recordSupplierPayment.isPending || !selectedPo) return;
    setFieldErrors({});
    setFormError(null);

    const amountNum = Number(amountMajor);
    const amountMinor = majorToMinor(amountNum);
    const nextErrors: Record<string, string> = {};

    if (!amountMajor.trim() || !Number.isFinite(amountNum) || amountMinor <= 0) {
      nextErrors.amount = 'Enter a payment amount greater than zero.';
    } else if (amountMinor > maxPayableMinor) {
      nextErrors.amount = `Payment cannot exceed remaining balance. Maximum payable: ${formatMoney(maxPayableMinor)}.`;
    }

    if ((method === 'bank' || method === 'mobile') && !referenceNo.trim()) {
      nextErrors.reference_no = 'Reference number is required for bank and mobile payments.';
    }

    if (!paidDate) {
      nextErrors.paid_at = 'Payment date is required.';
    } else if (paidDate > formatAddisAbabaDateISO()) {
      nextErrors.paid_at = 'Payment date cannot be in the future.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    try {
      await recordSupplierPayment.mutateAsync({
        supplier_id: supplierId,
        po_id: selectedPo.id,
        amount: amountMinor,
        method,
        reference_no: method === 'cash' ? undefined : referenceNo.trim(),
        paid_at: paidDate,
        note: note.trim() || undefined,
      });
      onOpenChange(false);
    } catch (err) {
      if (err instanceof ServiceError && err.field) {
        setFieldErrors({ [err.field]: err.message });
      } else {
        setFormError(err instanceof Error ? err.message : 'Unable to record supplier payment.');
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {payablePOs.length === 1 && selectedPo
              ? `Record Payment for ${selectedPo.po_number}`
              : 'Record Supplier Payment'}
          </DialogTitle>
          <DialogDescription>
            Payments apply to non-cancelled purchase orders (including advance payments).
          </DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <p
              role="alert"
              className="rounded-input border border-danger/40 bg-danger/10 px-3 py-2 text-xs font-medium text-danger"
            >
              {formError}
            </p>
          )}

          {payablePOs.length > 1 && (
            <div className="space-y-1.5">
              <Label htmlFor="sp-po">Purchase Order *</Label>
              <Select
                value={selectedPoId}
                onValueChange={(val) => {
                  setSelectedPoId(val);
                  const found = payablePOs.find((p) => p.id === val);
                  if (found) setAmountMajor(String(minorToMajor(found.balance_owed)));
                  clearFieldError('amount');
                }}
              >
                <SelectTrigger id="sp-po">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {payablePOs.map((po) => (
                    <SelectItem key={po.id} value={po.id}>
                      {po.po_number} (Owes {formatMoney(po.balance_owed)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sp-amount">Amount (ETB) *</Label>
              <Input
                id="sp-amount"
                type="number"
                min={1}
                step="any"
                value={amountMajor}
                aria-invalid={Boolean(fieldErrors.amount)}
                onChange={(e) => {
                  setAmountMajor(e.target.value);
                  clearFieldError('amount');
                }}
              />
              {selectedPo && (
                <p className="text-[11px] text-muted-foreground">
                  Maximum payable: {formatMoney(selectedPo.balance_owed)}
                </p>
              )}
              {fieldErrors.amount && (
                <p role="alert" className="text-xs text-danger">
                  {fieldErrors.amount}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sp-method">Method *</Label>
              <Select
                value={method}
                onValueChange={(v) => {
                  const nextMethod = v as PaymentMethod;
                  setMethod(nextMethod);
                  clearFieldError('method');
                  if (nextMethod === 'cash') clearFieldError('reference_no');
                }}
              >
                <SelectTrigger id="sp-method" aria-invalid={Boolean(fieldErrors.method)}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="bank">Bank Transfer</SelectItem>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="mobile">Mobile Money</SelectItem>
                </SelectContent>
              </Select>
              {fieldErrors.method && (
                <p role="alert" className="text-xs text-danger">
                  {fieldErrors.method}
                </p>
              )}
            </div>
          </div>

          {(method === 'bank' || method === 'mobile') && (
            <div className="space-y-1.5">
              <Label htmlFor="sp-ref">Reference No. *</Label>
              <Input
                id="sp-ref"
                value={referenceNo}
                aria-invalid={Boolean(fieldErrors.reference_no)}
                onChange={(e) => {
                  setReferenceNo(e.target.value);
                  clearFieldError('reference_no');
                }}
                placeholder="e.g. CBE-998120"
              />
              {fieldErrors.reference_no && (
                <p role="alert" className="text-xs text-danger">
                  {fieldErrors.reference_no}
                </p>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="sp-date">Payment Date *</Label>
            <Input
              id="sp-date"
              type="date"
              max={today}
              value={paidDate}
              aria-invalid={Boolean(fieldErrors.paid_at)}
              onChange={(e) => {
                setPaidDate(e.target.value);
                clearFieldError('paid_at');
              }}
            />
            {fieldErrors.paid_at && (
              <p role="alert" className="text-xs text-danger">
                {fieldErrors.paid_at}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sp-note">Note</Label>
            <Input id="sp-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!selectedPo || recordSupplierPayment.isPending}
            >
              {recordSupplierPayment.isPending ? 'Saving...' : 'Save Payment'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
