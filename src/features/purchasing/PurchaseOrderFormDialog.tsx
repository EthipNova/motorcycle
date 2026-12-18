import { useEffect, useMemo, useState } from 'react';
import { Info, Plus, X } from 'lucide-react';
import {
  formatAddisAbabaDateISO,
  formatMoney,
  majorToMinor,
  minorToMajor,
} from '@/lib/format';
import { ServiceError } from '@/services/mock/store';
import type { PurchaseOrderEnrichedDTO } from '@/types';
import { usePurchasingLookups, usePurchasingMutations } from './hooks';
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
import { Textarea } from '@/components/ui/textarea';

interface LineDraft {
  model_id: string;
  quantity: number;
  unit_cost_major: number | '';
  saved: boolean;
  saved_label?: string;
  registered_units: number;
  received_units: number;
}

interface PurchaseOrderFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'create' | 'edit';
  po?: PurchaseOrderEnrichedDTO;
  onCreated?: (created: PurchaseOrderEnrichedDTO) => void;
}

export function PurchaseOrderFormDialog({
  open,
  onOpenChange,
  mode,
  po,
  onCreated,
}: PurchaseOrderFormDialogProps) {
  const { data: lookups, isLoading: lookupsLoading } = usePurchasingLookups(open);
  const { createPO, updatePO } = usePurchasingMutations();

  const isEdit = mode === 'edit' && Boolean(po);
  const isReceived = isEdit && po?.status === 'Received';
  const supplierLocked =
    isReceived ||
    (isEdit &&
      Boolean(
        po &&
          (po.paid_amount > 0 ||
            po.linked_bikes.length > 0 ||
            (po.registered_units ?? 0) > 0),
      ));

  const today = formatAddisAbabaDateISO();
  const [supplierId, setSupplierId] = useState('');
  const [orderDate, setOrderDate] = useState(today);
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<LineDraft[]>([
    {
      model_id: '',
      quantity: 1,
      unit_cost_major: 350000,
      saved: false,
      registered_units: 0,
      received_units: 0,
    },
  ]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFieldErrors({});
    setFormError(null);

    if (isEdit && po) {
      setSupplierId(po.supplier_id);
      setOrderDate(po.order_date ?? po.ordered_at.slice(0, 10));
      setNotes(po.notes ?? '');
      setLines(
        po.lines.map((l) => ({
          model_id: l.model_id,
          quantity: l.quantity,
          unit_cost_major: minorToMajor(l.unit_cost),
          saved: true,
          saved_label: `${l.brand} ${l.model_name}`,
          registered_units: l.registered_units ?? 0,
          received_units: l.received_units,
        })),
      );
    } else {
      setSupplierId('');
      setOrderDate(formatAddisAbabaDateISO());
      setNotes('');
      setLines([
        {
          model_id: '',
          quantity: 1,
          unit_cost_major: 350000,
          saved: false,
          registered_units: 0,
          received_units: 0,
        },
      ]);
    }
  }, [open, isEdit, po]);

  const activeSuppliers = lookups?.suppliers ?? [];
  const supplierOptions = useMemo(() => {
    if (!isEdit || !po) return activeSuppliers;
    if (activeSuppliers.some((s) => s.id === po.supplier_id)) return activeSuppliers;
    return [
      { id: po.supplier_id, name: `${po.supplier_name} (Deactivated)` },
      ...activeSuppliers,
    ];
  }, [activeSuppliers, isEdit, po]);

  const activeModels = lookups?.models ?? [];

  const computedTotalMinor = useMemo(
    () =>
      lines.reduce((sum, l) => {
        const qty = Number(l.quantity) || 0;
        const costMinor = majorToMinor(Number(l.unit_cost_major) || 0);
        return sum + qty * costMinor;
      }, 0),
    [lines],
  );

  const isPending = createPO.isPending || updatePO.isPending;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPending) return;
    setFieldErrors({});
    setFormError(null);

    const nextErrors: Record<string, string> = {};
    if (!isReceived) {
      if (!supplierId) {
        nextErrors.supplier_id = 'Select a supplier.';
      }
      if (!orderDate) {
        nextErrors.order_date = 'Order date is required.';
      } else if (orderDate > formatAddisAbabaDateISO()) {
        nextErrors.order_date = 'Order date cannot be in the future.';
      }
      if (lines.length === 0) {
        nextErrors.lines = 'Add at least one model line.';
      } else {
        const seen = new Set<string>();
        for (const l of lines) {
          if (!l.model_id) {
            nextErrors.lines = 'Select a motorcycle model for every line.';
            break;
          }
          if (seen.has(l.model_id)) {
            nextErrors.lines = 'Each model can appear only once per purchase order.';
            break;
          }
          seen.add(l.model_id);
          if (!Number.isFinite(Number(l.quantity)) || Number(l.quantity) < 1) {
            nextErrors.lines = 'Quantity must be at least 1 for every line.';
            break;
          }
          if (l.saved && Number(l.quantity) < l.registered_units) {
            nextErrors.lines = `Quantity cannot be less than already registered units (${l.registered_units}).`;
            break;
          }
          if (
            l.unit_cost_major === '' ||
            !Number.isFinite(Number(l.unit_cost_major)) ||
            Number(l.unit_cost_major) <= 0
          ) {
            nextErrors.lines = 'Unit cost must be greater than zero for every line.';
            break;
          }
        }
        if (!nextErrors.lines && isEdit && po && computedTotalMinor < po.paid_amount) {
          nextErrors.lines = `Order total cannot be lower than amount already paid (${formatMoney(po.paid_amount)}).`;
        }
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    try {
      if (isEdit && po) {
        await updatePO.mutateAsync({
          id: po.id,
          patch: isReceived
            ? { notes }
            : {
                supplier_id: supplierId,
                order_date: orderDate,
                notes,
                lines: lines.map((l) => ({
                  model_id: l.model_id,
                  quantity: Math.round(Number(l.quantity)),
                  unit_cost: majorToMinor(Number(l.unit_cost_major)),
                })),
              },
        });
        onOpenChange(false);
      } else {
        const created = await createPO.mutateAsync({
          supplier_id: supplierId,
          order_date: orderDate,
          notes: notes.trim() || undefined,
          lines: lines.map((l) => ({
            model_id: l.model_id,
            quantity: Math.round(Number(l.quantity)),
            unit_cost: majorToMinor(Number(l.unit_cost_major)),
          })),
        });
        onOpenChange(false);
        onCreated?.(created);
      }
    } catch (err) {
      if (err instanceof ServiceError && err.field) {
        setFieldErrors({ [err.field]: err.message });
      } else {
        setFormError(err instanceof Error ? err.message : 'Unable to save purchase order.');
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {isEdit
              ? isReceived
                ? `Edit Notes — ${po?.po_number}`
                : `Edit Purchase Order — ${po?.po_number}`
              : 'Create Purchase Order'}
          </DialogTitle>
          <DialogDescription>
            {isEdit
              ? 'Update supplier order details. Existing lines cannot be removed (no hard deletes).'
              : 'Order motorcycles by model and unit cost. Physical VINs are registered when bikes arrive.'}
          </DialogDescription>
        </DialogHeader>

        {isReceived && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-input border border-info/30 bg-info/5 px-3 py-2.5 text-xs text-foreground"
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-info" />
            <span>This purchase order is Received — only notes can be updated.</span>
          </div>
        )}

        <form noValidate onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <p
              role="alert"
              className="rounded-input border border-danger/40 bg-danger/10 px-3 py-2 text-xs font-medium text-danger"
            >
              {formError}
            </p>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="po-supplier">Supplier *</Label>
              <Select
                value={supplierId}
                onValueChange={(v) => {
                  setSupplierId(v);
                  if (fieldErrors.supplier_id) {
                    setFieldErrors((p) => {
                      const next = { ...p };
                      delete next.supplier_id;
                      return next;
                    });
                  }
                }}
                disabled={supplierLocked || lookupsLoading}
              >
                <SelectTrigger
                  id="po-supplier"
                  aria-invalid={Boolean(fieldErrors.supplier_id)}
                >
                  <SelectValue placeholder={lookupsLoading ? 'Loading...' : 'Choose supplier...'} />
                </SelectTrigger>
                <SelectContent>
                  {supplierOptions.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {supplierLocked && !isReceived && (
                <p className="text-[11px] text-muted-foreground">
                  Supplier cannot change once payments or motorcycles are linked.
                </p>
              )}
              {fieldErrors.supplier_id && (
                <p role="alert" className="text-xs text-danger">
                  {fieldErrors.supplier_id}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="po-order-date">Order Date *</Label>
              <Input
                id="po-order-date"
                type="date"
                max={today}
                value={orderDate}
                disabled={isReceived}
                aria-invalid={Boolean(fieldErrors.order_date)}
                onChange={(e) => {
                  setOrderDate(e.target.value);
                  if (fieldErrors.order_date) {
                    setFieldErrors((p) => {
                      const next = { ...p };
                      delete next.order_date;
                      return next;
                    });
                  }
                }}
              />
              {fieldErrors.order_date && (
                <p role="alert" className="text-xs text-danger">
                  {fieldErrors.order_date}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <Label>Order Lines *</Label>
                {isEdit && !isReceived && (
                  <p className="text-[11px] text-muted-foreground">
                    Saved lines cannot be removed. Cost locks once units are registered.
                  </p>
                )}
              </div>
              {!isReceived && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setLines((prev) => [
                      ...prev,
                      {
                        model_id: '',
                        quantity: 1,
                        unit_cost_major: 350000,
                        saved: false,
                        registered_units: 0,
                        received_units: 0,
                      },
                    ])
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Line
                </Button>
              )}
            </div>

            {lines.map((line, idx) => {
              const otherSelected = new Set(
                lines.filter((_, i) => i !== idx).map((l) => l.model_id).filter(Boolean),
              );
              const lineModels = activeModels.filter(
                (m) => !otherSelected.has(m.id) || m.id === line.model_id,
              );
              const costLocked = isReceived || (line.saved && line.registered_units > 0);
              const modelSelectOptions =
                line.saved &&
                line.model_id &&
                !lineModels.some((m) => m.id === line.model_id)
                  ? [
                      {
                        id: line.model_id,
                        brand: line.saved_label ?? 'Saved',
                        name: '(Deactivated)',
                        engine_cc: 0,
                      },
                      ...lineModels,
                    ]
                  : lineModels;

              return (
                <div
                  key={line.saved ? `saved-${line.model_id}` : `new-${idx}`}
                  className="grid grid-cols-1 gap-2 rounded-input border border-border p-3 sm:grid-cols-12 sm:items-end"
                >
                  <div className="sm:col-span-5 space-y-1">
                    <Label htmlFor={`po-line-model-${idx}`}>Model</Label>
                    <Select
                      value={line.model_id}
                      disabled={line.saved || isReceived || lookupsLoading}
                      onValueChange={(val) => {
                        const mdl = activeModels.find((m) => m.id === val);
                        setLines((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? {
                                  ...row,
                                  model_id: val,
                                  unit_cost_major:
                                    mdl && mdl.default_price !== undefined
                                      ? Math.round(minorToMajor(mdl.default_price) * 0.78)
                                      : row.unit_cost_major,
                                }
                              : row,
                          ),
                        );
                        if (fieldErrors.lines) {
                          setFieldErrors((p) => {
                            const next = { ...p };
                            delete next.lines;
                            return next;
                          });
                        }
                      }}
                    >
                      <SelectTrigger id={`po-line-model-${idx}`}>
                        <SelectValue placeholder="Model..." />
                      </SelectTrigger>
                      <SelectContent>
                        {modelSelectOptions.map((m) => (
                          <SelectItem key={m.id} value={m.id}>
                            {m.brand} {m.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {line.saved && (
                      <p className="text-[11px] text-muted-foreground">
                        Registered: {line.registered_units} · Received: {line.received_units}
                      </p>
                    )}
                  </div>

                  <div className="sm:col-span-2 space-y-1">
                    <Label htmlFor={`po-line-qty-${idx}`}>Qty</Label>
                    <Input
                      id={`po-line-qty-${idx}`}
                      type="number"
                      min={line.saved ? Math.max(1, line.registered_units) : 1}
                      disabled={isReceived}
                      value={line.quantity}
                      onChange={(e) => {
                        setLines((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, quantity: Number(e.target.value) } : row,
                          ),
                        );
                        if (fieldErrors.lines) {
                          setFieldErrors((p) => {
                            const next = { ...p };
                            delete next.lines;
                            return next;
                          });
                        }
                      }}
                    />
                  </div>

                  <div className="sm:col-span-3 space-y-1">
                    <Label htmlFor={`po-line-cost-${idx}`}>Unit Cost (ETB)</Label>
                    <Input
                      id={`po-line-cost-${idx}`}
                      type="number"
                      min={1}
                      disabled={costLocked}
                      value={line.unit_cost_major}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setLines((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? { ...row, unit_cost_major: raw === '' ? '' : Number(raw) }
                              : row,
                          ),
                        );
                        if (fieldErrors.lines) {
                          setFieldErrors((p) => {
                            const next = { ...p };
                            delete next.lines;
                            return next;
                          });
                        }
                      }}
                    />
                    {line.saved && line.registered_units > 0 && !isReceived && (
                      <p className="text-[10px] text-muted-foreground">
                        Locked ({line.registered_units} registered)
                      </p>
                    )}
                  </div>

                  <div className="sm:col-span-2 flex justify-end">
                    {!line.saved && !isReceived ? (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label="Remove order line"
                        disabled={!isEdit && lines.length === 1}
                        onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <X className="h-4 w-4 text-danger" />
                      </Button>
                    ) : (
                      <span className="text-[11px] font-medium text-muted-foreground pb-2">
                        {formatMoney(
                          (Number(line.quantity) || 0) *
                            majorToMinor(Number(line.unit_cost_major) || 0),
                        )}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}

            {fieldErrors.lines && (
              <p role="alert" className="text-xs text-danger">
                {fieldErrors.lines}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-input bg-slate-50 px-3 py-2 text-xs">
              <span className="text-muted-foreground">
                Order Total Preview:{' '}
                <strong className="text-foreground">{formatMoney(computedTotalMinor)}</strong>
              </span>
              {isEdit && po && po.paid_amount > 0 && (
                <span className="text-muted-foreground">
                  Already paid: <strong className="text-foreground">{formatMoney(po.paid_amount)}</strong>
                </span>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="po-notes">Notes</Label>
            <Textarea
              id="po-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending
                ? 'Saving...'
                : isEdit
                  ? 'Save Changes'
                  : 'Create Purchase Order'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
