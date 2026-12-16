import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, RotateCcw, Search } from 'lucide-react';
import { toast } from 'sonner';
import { usePortalUser } from '@/hooks/useAuth';
import { majorToMinor, minorToMajor } from '@/lib/format';
import { services } from '@/services';
import type { PaymentMethod } from '@/types';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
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
import { Textarea } from '@/components/ui/textarea';

export default function NewReturnPage() {
  const actor = usePortalUser();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();

  const initialSaleId = searchParams.get('saleId') ?? '';
  const [saleSearch, setSaleSearch] = useState('');
  const [selectedSaleId, setSelectedSaleId] = useState(initialSaleId);
  const [reason, setReason] = useState('');
  const [condition, setCondition] = useState('');
  const [refundMajor, setRefundMajor] = useState('');
  const [refundMethod, setRefundMethod] = useState<PaymentMethod>('bank');
  const [isExchange, setIsExchange] = useState(false);

  const { data: sales = [] } = useQuery({
    queryKey: ['sales', actor.id, 'for-return'],
    queryFn: () =>
      services.sales.list(actor, {
        status: 'Completed',
        onlyMine: actor.role === 'sales',
      }),
  });

  const eligibleSales = useMemo(() => {
    return sales.filter((s) => {
      if (s.return_id) return false;
      if (!saleSearch.trim()) return true;
      const q = saleSearch.trim().toLowerCase();
      return (
        s.sale_no.toLowerCase().includes(q) ||
        s.customer_name.toLowerCase().includes(q) ||
        s.bike_vin.toLowerCase().includes(q)
      );
    });
  }, [sales, saleSearch]);

  const selectedSale = sales.find((s) => s.id === selectedSaleId);

  const createMut = useMutation({
    mutationFn: () =>
      services.returns.requestReturn(actor, {
        sale_id: selectedSaleId,
        reason,
        condition,
        refund_amount: majorToMinor(Number(refundMajor)),
        refund_method: refundMethod,
        is_exchange: isExchange,
      }),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ['returns'] });
      qc.invalidateQueries({ queryKey: ['sales'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['audit-logs'] });
      toast.success(`Return ${created.return_no} submitted for Manager approval.`);
      if (actor.role === 'sales') {
        navigate(`/portal/sales/${created.sale_id}`);
      } else {
        navigate(`/portal/returns/${created.id}`);
      }
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Unable to submit return.'),
  });

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm">
        <Link to={actor.role === 'sales' ? '/portal/my-sales' : '/portal/returns'}>
          <ArrowLeft className="h-4 w-4" />
          Back
        </Link>
      </Button>

      <PageHeader
        title="Request Return / Exchange"
        description="Locate the completed sale by VIN, customer, or sale number. Approval automatically updates bike status, refund payment, and warranty."
      />

      <Card>
        <CardContent className="pt-6 space-y-5">
          <div className="space-y-2">
            <Label>1. Find Completed Sale *</Label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search by VIN, customer name, or sale no..."
                value={saleSearch}
                onChange={(e) => setSaleSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <div className="max-h-52 space-y-2 overflow-y-auto pt-1">
              {eligibleSales.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted-foreground">
                  No eligible completed sales without an existing return.
                </p>
              ) : (
                eligibleSales.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setSelectedSaleId(s.id);
                      setRefundMajor(String(minorToMajor(s.paid_amount)));
                    }}
                    className={`flex w-full items-center justify-between rounded-input border p-3 text-left text-sm transition ${
                      selectedSaleId === s.id
                        ? 'border-ember bg-ember-tint/50'
                        : 'border-border hover:bg-muted/40'
                    }`}
                  >
                    <div>
                      <p className="font-semibold">
                        {s.sale_no} · {s.customer_name}
                      </p>
                      <p className="font-mono text-xs text-muted-foreground">
                        {s.bike_label} · {s.bike_vin}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-muted-foreground">Paid</p>
                      <Money amount={s.paid_amount} className="font-semibold" />
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>

          {selectedSale && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createMut.mutate();
              }}
              className="space-y-4 border-t border-border pt-4"
            >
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
                    onChange={(e) => setRefundMajor(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Refund Method *</Label>
                  <Select
                    value={refundMethod}
                    onValueChange={(v) => setRefundMethod(v as PaymentMethod)}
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

              <div className="space-y-1.5">
                <Label htmlFor="ret-reason">Return Reason *</Label>
                <Textarea
                  id="ret-reason"
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Why is the customer returning this motorcycle?"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ret-cond">Observed Physical Condition *</Label>
                <Textarea
                  id="ret-cond"
                  rows={2}
                  value={condition}
                  onChange={(e) => setCondition(e.target.value)}
                  placeholder="Odometer reading, bodywork scratches, keys & manuals..."
                  required
                />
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
                <Button type="submit" disabled={createMut.isPending}>
                  <RotateCcw className="h-4 w-4" />
                  {createMut.isPending ? 'Submitting...' : 'Submit Return Request'}
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
