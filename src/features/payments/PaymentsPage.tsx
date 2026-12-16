import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus, Printer, Search } from 'lucide-react';
import { toast } from 'sonner';
import { usePortalUser } from '@/hooks/useAuth';
import {
  calcCashCollected,
  calcCustomerOwes,
  countOverdueInstallments,
} from '@/lib/finance';
import { formatDateTime, majorToMinor, minorToMajor } from '@/lib/format';
import { services } from '@/services';
import type { PaymentEnrichedDTO, PaymentMethod } from '@/types';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataTable } from '@/components/data-display/DataTable';
import { ReceiptView } from '@/components/data-display/ReceiptView';
import { DateRangeFilter, type DatePreset } from '@/components/forms/DateRangeFilter';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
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

export default function PaymentsPage() {
  const actor = usePortalUser();
  const qc = useQueryClient();

  const [dateRange, setDateRange] = useState<{
    preset: DatePreset;
    startDate?: string;
    endDate?: string;
  }>({ preset: 'all' });
  const [methodFilter, setMethodFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [receiptTarget, setReceiptTarget] = useState<PaymentEnrichedDTO | null>(null);

  const [recordOpen, setRecordOpen] = useState(false);
  const [selectedSaleId, setSelectedSaleId] = useState('');
  const [payMajor, setPayMajor] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payRef, setPayRef] = useState('');
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [payNote, setPayNote] = useState('');

  const { data: payments = [], isLoading, isError, refetch } = useQuery({
    queryKey: [
      'payments',
      actor.id,
      dateRange.startDate,
      dateRange.endDate,
      methodFilter,
      search,
    ],
    queryFn: () =>
      services.payments.list(actor, {
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
        method: methodFilter === 'all' ? undefined : (methodFilter as PaymentMethod),
        search,
      }),
  });

  const { data: allSales = [] } = useQuery({
    queryKey: ['sales', actor.id, 'for-payments-page'],
    queryFn: () => services.sales.list(actor),
  });

  const openPayableSales = useMemo(
    () =>
      allSales.filter(
        (s) =>
          (s.status === 'Reserved' || s.status === 'Active') &&
          s.discount_approval_status !== 'Pending' &&
          s.balance_due > 0,
      ),
    [allSales],
  );

  const selectedSale = openPayableSales.find((s) => s.id === selectedSaleId);

  const summary = useMemo(() => {
    const cashCollected = calcCashCollected(payments);
    const outstanding = allSales
      .filter((s) => s.status !== 'Cancelled')
      .reduce((sum, s) => sum + calcCustomerOwes(s, [], []), 0);
    // Use exact balance_due from sales DTOs which already runs finance.calcCustomerOwes
    const exactOutstanding = allSales.reduce((sum, s) => sum + s.balance_due, 0);
    const overdueCount = countOverdueInstallments(
      allSales.map((s) => ({ ...s, bike_cost_at_sale: 0 })),
      payments,
    );
    return {
      cashCollected,
      outstanding: allSales.length > 0 ? exactOutstanding : outstanding,
      overdueCount,
    };
  }, [payments, allSales]);

  const recordMut = useMutation({
    mutationFn: () =>
      services.payments.recordPayment(actor, {
        sale_id: selectedSaleId,
        amount: majorToMinor(Number(payMajor)),
        method: payMethod,
        reference_no: payRef.trim() || undefined,
        paid_at: `${payDate}T12:00:00.000Z`,
        note: payNote.trim() || undefined,
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['payments'] });
      qc.invalidateQueries({ queryKey: ['sales'] });
      qc.invalidateQueries({ queryKey: ['sale'] });
      qc.invalidateQueries({ queryKey: ['motorcycles'] });
      qc.invalidateQueries({ queryKey: ['warranties'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['audit-logs'] });
      setRecordOpen(false);
      setSelectedSaleId('');
      setPayMajor('');
      setPayRef('');
      setPayNote('');
      setReceiptTarget(res.payment);
      toast.success(
        res.warranty_created
          ? 'Final payment recorded — Motorcycle Sold & Warranty Created!'
          : 'Payment recorded successfully.',
      );
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Unable to record payment.'),
  });

  const columns: ColumnDef<PaymentEnrichedDTO, unknown>[] = [
    {
      accessorKey: 'receipt_no',
      header: 'Receipt No.',
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          <span className="font-mono font-semibold">{row.original.receipt_no}</span>
          {row.original.is_refund && <StatusBadge status="Refund" />}
        </div>
      ),
    },
    {
      accessorKey: 'paid_at',
      header: 'Date',
      cell: ({ row }) => (
        <span className="text-xs text-muted-foreground">
          {formatDateTime(row.original.paid_at)}
        </span>
      ),
    },
    {
      accessorKey: 'sale_no',
      header: 'Sale',
      cell: ({ row }) => (
        <Link
          to={`/portal/sales/${row.original.sale_id}`}
          className="font-mono text-xs font-medium text-ember hover:underline"
        >
          {row.original.sale_no}
        </Link>
      ),
    },
    {
      accessorKey: 'customer_name',
      header: 'Customer',
      cell: ({ row }) => (
        <div>
          <p className="font-medium">{row.original.customer_name}</p>
          <p className="text-xs text-muted-foreground">{row.original.bike_label}</p>
        </div>
      ),
    },
    {
      accessorKey: 'amount',
      header: 'Amount',
      cell: ({ row }) => (
        <Money amount={row.original.amount} highlightRefund className="font-semibold" />
      ),
    },
    {
      accessorKey: 'method',
      header: 'Method',
      cell: ({ row }) => (
        <div>
          <Badge variant="outline" className="capitalize">
            {row.original.method}
          </Badge>
          {row.original.reference_no && (
            <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
              {row.original.reference_no}
            </p>
          )}
        </div>
      ),
    },
    {
      accessorKey: 'received_by_name',
      header: 'Received By',
      cell: ({ row }) => <span className="text-xs">{row.original.received_by_name}</span>,
    },
    {
      id: 'actions',
      header: 'Receipt',
      cell: ({ row }) => (
        <Button
          size="sm"
          variant="outline"
          onClick={() => setReceiptTarget(row.original)}
        >
          <Printer className="h-3.5 w-3.5" />
          Print
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments & Receipts"
        description="Record customer payments, track refunds, and print official dealership receipts."
        actions={
          <Button onClick={() => setRecordOpen(true)}>
            <Plus className="h-4 w-4" />
            Record Payment
          </Button>
        }
      />

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-muted-foreground">
            Cash Collected (Filtered Period)
          </p>
          <p className="mt-1 font-heading text-2xl font-bold">
            <Money amount={summary.cashCollected} formulaKey="cashCollected" />
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-muted-foreground">
            Outstanding Customer Balances
          </p>
          <p className="mt-1 font-heading text-2xl font-bold">
            <Money amount={summary.outstanding} formulaKey="customerOwes" />
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-muted-foreground">
            Overdue Installments
          </p>
          <div className="mt-1 flex items-center gap-2">
            <span className="font-heading text-2xl font-bold tabular-nums">
              {summary.overdueCount}
            </span>
            {summary.overdueCount > 0 && <StatusBadge status="Overdue" />}
          </div>
        </Card>
      </div>

      {/* Filters */}
      <Card className="p-4 space-y-3">
        <DateRangeFilter
          preset={dateRange.preset}
          startDate={dateRange.startDate}
          endDate={dateRange.endDate}
          onChange={setDateRange}
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search receipt no., sale no., customer, VIN, or ref..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={methodFilter} onValueChange={setMethodFilter}>
            <SelectTrigger>
              <SelectValue placeholder="All payment methods" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Methods</SelectItem>
              <SelectItem value="cash">Cash</SelectItem>
              <SelectItem value="bank">Bank Transfer</SelectItem>
              <SelectItem value="mobile">Mobile Money</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </Card>

      <DataTable
        columns={columns}
        data={payments}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => refetch()}
        emptyTitle="No payment records match your filters"
      />

      {/* Record Payment Dialog */}
      <Dialog open={recordOpen} onOpenChange={setRecordOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Record Customer Payment</DialogTitle>
            <DialogDescription>
              Select an open Reserved or Active sale (pending discount approvals are excluded).
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              recordMut.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label>Open Sale *</Label>
              <Select
                value={selectedSaleId}
                onValueChange={(val) => {
                  setSelectedSaleId(val);
                  const found = openPayableSales.find((s) => s.id === val);
                  if (found) setPayMajor(String(minorToMajor(found.balance_due)));
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select sale..." />
                </SelectTrigger>
                <SelectContent>
                  {openPayableSales.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.sale_no} · {s.customer_name} (Owes ETB{' '}
                      {minorToMajor(s.balance_due).toLocaleString()})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {selectedSale && (
              <div className="rounded-input bg-slate-50 p-3 text-xs space-y-1">
                <p className="font-semibold text-foreground">{selectedSale.bike_label}</p>
                <p className="text-muted-foreground">
                  Remaining Balance:{' '}
                  <Money amount={selectedSale.balance_due} className="font-semibold text-foreground" />
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="p-amt">Amount (ETB) *</Label>
                <Input
                  id="p-amt"
                  type="number"
                  min={1}
                  max={selectedSale ? minorToMajor(selectedSale.balance_due) : undefined}
                  step="0.01"
                  value={payMajor}
                  onChange={(e) => setPayMajor(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Method *</Label>
                <Select value={payMethod} onValueChange={(v) => setPayMethod(v as PaymentMethod)}>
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

            {(payMethod === 'bank' || payMethod === 'mobile') && (
              <div className="space-y-1.5">
                <Label htmlFor="p-ref">Reference No. *</Label>
                <Input
                  id="p-ref"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  required
                />
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="p-date">Payment Date</Label>
                <Input
                  id="p-date"
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="p-note">Note</Label>
                <Input
                  id="p-note"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRecordOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!selectedSaleId || recordMut.isPending}
              >
                {recordMut.isPending ? 'Saving...' : 'Save Payment'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Printable Receipt Modal */}
      <Dialog open={Boolean(receiptTarget)} onOpenChange={(o) => !o && setReceiptTarget(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Official Receipt</DialogTitle>
          </DialogHeader>
          {receiptTarget && <ReceiptView payment={receiptTarget} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
