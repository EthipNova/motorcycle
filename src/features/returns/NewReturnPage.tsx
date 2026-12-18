import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Info, ArrowLeft, RefreshCw, RotateCcw, Search } from 'lucide-react';
import { isReturnsSupabaseEnabled } from '@/config/app';
import { usePortalUser } from '@/hooks/useAuth';
import { majorToMinor, minorToMajor } from '@/lib/format';
import { listMockSalesForReturns } from '@/services';
import { ServiceError } from '@/services/mock/store';
import type { PaymentMethod, SaleDTO } from '@/types';
import { useSaleDetail } from '@/features/sales/hooks';
import { useEligibleReturnSales, useReturnMutations } from './hooks';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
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
import { Textarea } from '@/components/ui/textarea';
import { useQuery } from '@tanstack/react-query';

export default function NewReturnPage() {
  const actor = usePortalUser();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isSupabaseReturns = isReturnsSupabaseEnabled();

  const initialSaleId = searchParams.get('saleId') ?? '';
  const isSalesRole = actor.role === 'sales';
  const [saleSearch, setSaleSearch] = useState('');
  const [selectedSaleId, setSelectedSaleId] = useState(initialSaleId);
  const [reason, setReason] = useState('');
  const [condition, setCondition] = useState('');
  const [refundMajor, setRefundMajor] = useState('');
  const [refundMethod, setRefundMethod] = useState<PaymentMethod>('bank');
  const [isExchange, setIsExchange] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const mockSalesQuery = useQuery({
    queryKey: ['mock-sales', actor.id, 'for-return', saleSearch],
    queryFn: async () => {
      const list = await listMockSalesForReturns(actor, {
        status: 'Completed',
        onlyMine: isSalesRole,
      });
      return list.filter((s) => {
        if (s.return_id) return false;
        if (!saleSearch.trim()) return true;
        const q = saleSearch.trim().toLowerCase();
        return (
          s.sale_no.toLowerCase().includes(q) ||
          s.customer_name.toLowerCase().includes(q) ||
          s.bike_vin.toLowerCase().includes(q)
        );
      });
    },
    enabled: !isSupabaseReturns,
  });

  const supabaseSalesQuery = useEligibleReturnSales(saleSearch, isSupabaseReturns);
  const prefilledSaleQuery = useSaleDetail(isSupabaseReturns && initialSaleId ? initialSaleId : undefined);

  const rawSales = isSupabaseReturns
    ? supabaseSalesQuery.data ?? []
    : mockSalesQuery.data ?? [];

  const eligibleSales: SaleDTO[] = (() => {
    const list = [...rawSales];
    const prefilled = prefilledSaleQuery.data;
    if (
      prefilled &&
      !list.some((s) => s.id === prefilled.id) &&
      (prefilled.status === 'Completed' ||
        ((prefilled.status === 'Reserved' || prefilled.status === 'Active') &&
          prefilled.paid_amount > 0))
    ) {
      list.unshift(prefilled);
    }
    return list;
  })();

  const selectedSale = eligibleSales.find((s) => s.id === selectedSaleId);

  useEffect(() => {
    if (selectedSale && !refundMajor) {
      setRefundMajor(String(minorToMajor(selectedSale.paid_amount)));
    }
  }, [selectedSale, refundMajor]);

  const { requestReturn } = useReturnMutations({ saleId: selectedSale?.id });

  const isCompletedSale = selectedSale?.status === 'Completed';
  const refundMinor = majorToMinor(Number(refundMajor) || 0);
  const salesLoading = isSupabaseReturns ? supabaseSalesQuery.isLoading : mockSalesQuery.isLoading;
  const salesError = isSupabaseReturns ? supabaseSalesQuery.error : mockSalesQuery.error;
  const refetchSales = isSupabaseReturns ? supabaseSalesQuery.refetch : mockSalesQuery.refetch;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSale || requestReturn.isPending) return;
    setFieldErrors({});
    setFormError(null);

    if (!reason.trim()) {
      setFieldErrors({ reason: 'Return reason is required.' });
      return;
    }
    if (isCompletedSale && !condition.trim()) {
      setFieldErrors({ condition: 'Observed bike condition is required for completed sales.' });
      return;
    }
    if (refundMinor < 0 || refundMinor > selectedSale.paid_amount) {
      setFieldErrors({
        refund_amount: `Refund cannot exceed net amount paid (${minorToMajor(selectedSale.paid_amount).toLocaleString()} ETB).`,
      });
      return;
    }

    try {
      const created = await requestReturn.mutateAsync({
        sale_id: selectedSale.id,
        reason: reason.trim(),
        condition: condition.trim() || undefined,
        refund_amount: refundMinor,
        refund_method: refundMinor > 0 ? refundMethod : undefined,
        is_exchange: isExchange,
      });
      if (isSalesRole) {
        navigate(`/portal/sales/${created.sale_id}`);
      } else {
        navigate(`/portal/returns/${created.id}`);
      }
    } catch (err) {
      if (err instanceof ServiceError && err.field) {
        setFieldErrors({ [err.field]: err.message });
      } else {
        setFormError(err instanceof Error ? err.message : 'Unable to submit return request.');
      }
    }
  };

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm">
        <Link to={isSalesRole ? '/portal/my-sales' : '/portal/returns'}>
          <ArrowLeft className="h-4 w-4" />
          Back
        </Link>
      </Button>

      <PageHeader
        title="Request Return / Exchange"
        description="Locate the original sale by VIN, customer, or receipt number. Manager/Owner approval automatically posts any refund and updates bike and warranty status."
      />

      <Card>
        <CardContent className="pt-6 space-y-5">
          {!isSalesRole || !initialSaleId ? (
            <div className="space-y-2">
              <Label htmlFor="ret-sale-search">1. Find Original Sale *</Label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="ret-sale-search"
                  placeholder="Search by customer name, VIN, or receipt number..."
                  value={saleSearch}
                  onChange={(e) => setSaleSearch(e.target.value)}
                  className="pl-9"
                />
              </div>
              {salesError ? (
                <div className="rounded-input border border-danger/30 bg-danger-tint p-4 text-sm text-danger space-y-2">
                  <p>
                    {salesError instanceof Error
                      ? salesError.message
                      : 'Unable to load eligible sales.'}
                  </p>
                  <Button type="button" size="sm" variant="outline" onClick={() => refetchSales()}>
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry
                  </Button>
                </div>
              ) : salesLoading ? (
                <div className="space-y-2 pt-1">
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                </div>
              ) : (
                <div className="max-h-56 space-y-2 overflow-y-auto pt-1">
                  {eligibleSales.length === 0 ? (
                    <p className="py-4 text-center text-sm text-muted-foreground">
                      No eligible paid sales without an existing open return.
                    </p>
                  ) : (
                    eligibleSales.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        aria-pressed={selectedSaleId === s.id}
                        onClick={() => {
                          setSelectedSaleId(s.id);
                          setRefundMajor(String(minorToMajor(s.paid_amount)));
                          setFieldErrors({});
                          setFormError(null);
                        }}
                        className={`flex w-full items-center justify-between rounded-input border p-3 text-left text-sm transition ${
                          selectedSaleId === s.id
                            ? 'border-ember bg-ember-tint/50'
                            : 'border-border hover:bg-muted/40'
                        }`}
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-semibold">
                              {s.sale_no} · {s.customer_name}
                            </p>
                            <StatusBadge status={s.status} />
                          </div>
                          <p className="font-mono text-xs text-muted-foreground">
                            {s.bike_label} · {s.bike_vin}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-xs text-muted-foreground">Net Paid</p>
                          <Money amount={s.paid_amount} className="font-semibold" />
                        </div>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          ) : (
            selectedSale && (
              <div className="rounded-input border border-border bg-slate-50 p-3.5 text-sm flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold">{selectedSale.sale_no}</span>
                    <StatusBadge status={selectedSale.status} />
                  </div>
                  <p className="font-medium mt-0.5">{selectedSale.customer_name}</p>
                  <p className="font-mono text-xs text-muted-foreground">
                    {selectedSale.bike_label} · {selectedSale.bike_vin}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted-foreground">Net Paid</p>
                  <Money amount={selectedSale.paid_amount} className="font-semibold" />
                </div>
              </div>
            )
          )}

          {selectedSale && (
            <form onSubmit={handleSubmit} noValidate className="space-y-4 border-t border-border pt-4">
              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-input border border-danger/30 bg-danger-tint px-3 py-2 text-xs text-danger"
                >
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {!isCompletedSale && (
                <div className="flex items-start gap-2.5 rounded-input border border-info/30 bg-info-tint/60 p-3.5 text-xs text-foreground">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-info" />
                  <span>
                    This reservation was never delivered. On approval the deposit is refunded, the
                    sale is cancelled and the bike returns to stock.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="ret-refund">
                    Refund Amount (ETB · Max {minorToMajor(selectedSale.paid_amount).toLocaleString()}) *
                  </Label>
                  <Input
                    id="ret-refund"
                    type="number"
                    min={0}
                    max={minorToMajor(selectedSale.paid_amount)}
                    step="0.01"
                    value={refundMajor}
                    aria-invalid={Boolean(fieldErrors.refund_amount)}
                    onChange={(e) => {
                      setRefundMajor(e.target.value);
                      setFieldErrors((p) => ({ ...p, refund_amount: '' }));
                    }}
                    required
                  />
                  {fieldErrors.refund_amount && (
                    <p role="alert" className="text-xs text-danger">
                      {fieldErrors.refund_amount}
                    </p>
                  )}
                </div>

                {refundMinor > 0 && (
                  <div className="space-y-1.5">
                    <Label htmlFor="ret-method">Refund Method *</Label>
                    <Select
                      value={refundMethod}
                      onValueChange={(v) => {
                        setRefundMethod(v as PaymentMethod);
                        setFieldErrors((p) => ({ ...p, refund_method: '' }));
                      }}
                    >
                      <SelectTrigger id="ret-method">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="cash">Cash</SelectItem>
                        <SelectItem value="bank">Bank Transfer</SelectItem>
                        <SelectItem value="mobile">Mobile Money</SelectItem>
                      </SelectContent>
                    </Select>
                    {fieldErrors.refund_method && (
                      <p role="alert" className="text-xs text-danger">
                        {fieldErrors.refund_method}
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ret-reason">Return Reason *</Label>
                <Textarea
                  id="ret-reason"
                  rows={2}
                  value={reason}
                  aria-invalid={Boolean(fieldErrors.reason)}
                  onChange={(e) => {
                    setReason(e.target.value);
                    setFieldErrors((p) => ({ ...p, reason: '' }));
                  }}
                  placeholder="Why is the customer returning this motorcycle?"
                  required
                />
                {fieldErrors.reason && (
                  <p role="alert" className="text-xs text-danger">
                    {fieldErrors.reason}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ret-cond">
                  Observed Physical Condition {isCompletedSale ? '*' : '(Optional)'}
                </Label>
                <Textarea
                  id="ret-cond"
                  rows={2}
                  value={condition}
                  aria-invalid={Boolean(fieldErrors.condition)}
                  onChange={(e) => {
                    setCondition(e.target.value);
                    setFieldErrors((p) => ({ ...p, condition: '' }));
                  }}
                  placeholder={
                    isCompletedSale
                      ? 'Odometer reading, bodywork scratches, keys & manuals...'
                      : 'Leave blank to default to "Not delivered"...'
                  }
                  required={isCompletedSale}
                />
                {fieldErrors.condition && (
                  <p role="alert" className="text-xs text-danger">
                    {fieldErrors.condition}
                  </p>
                )}
              </div>

              <label className="flex items-center gap-3 rounded-input border border-border bg-slate-50 p-3.5 text-sm cursor-pointer">
                <Checkbox
                  checked={isExchange}
                  onCheckedChange={(v) => setIsExchange(Boolean(v))}
                />
                <div>
                  <p className="font-medium">Exchange for another motorcycle</p>
                  <p className="text-xs text-muted-foreground">
                    After approval, opens New Sale prefilled for this customer and links both records.
                  </p>
                </div>
              </label>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => navigate(-1)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={requestReturn.isPending}>
                  <RotateCcw className="h-4 w-4" />
                  {requestReturn.isPending ? 'Submitting...' : 'Submit Return Request'}
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
