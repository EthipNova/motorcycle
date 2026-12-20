import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import { AlertTriangle, Plus, Printer, RefreshCw, Search } from 'lucide-react';
import { generateInstallmentSchedule } from '@/lib/finance';
import {
  formatAddisAbabaDateISO,
  formatDate,
  formatDateTime,
  majorToMinor,
  minorToMajor,
  toAddisAbabaPaidAtISO,
} from '@/lib/format';
import { ServiceError } from '@/services/mock/store';
import type {
  InstallmentInterval,
  PaymentEnrichedDTO,
  PaymentMethod,
  PaymentSortField,
  SalePlanType,
} from '@/types';
import {
  usePayableSales,
  usePaymentMutations,
  usePaymentsList,
  usePaymentSummary,
} from './hooks';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/common/PageHeader';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataTable } from '@/components/data-display/DataTable';
import { ReceiptView } from '@/components/data-display/ReceiptView';
import {
  DateRangeFilter,
  resolvePresetDates,
  validateDateRange,
  type DatePreset,
} from '@/components/forms/DateRangeFilter';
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
import { Skeleton } from '@/components/ui/skeleton';

const PAGE_SIZE = 15;

const SORT_COLUMN_MAP: Record<string, PaymentSortField> = {
  receipt_no: 'receipt_no',
  paid_at: 'paid_at',
  sale_no: 'sale_no',
  customer_name: 'customer_name',
  amount: 'amount',
  method: 'method',
};

export default function PaymentsPage() {
  const [dateRange, setDateRange] = useState<{
    preset: DatePreset;
    startDate?: string;
    endDate?: string;
  }>(() => ({ preset: 'month', ...resolvePresetDates('month') }));
  const [methodFilter, setMethodFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [pageIndex, setPageIndex] = useState(0);
  const [sorting, setSorting] = useState<SortingState>([]);
  const [receiptTarget, setReceiptTarget] = useState<PaymentEnrichedDTO | null>(null);

  const [recordOpen, setRecordOpen] = useState(false);
  const [saleSearch, setSaleSearch] = useState('');
  const [selectedSaleId, setSelectedSaleId] = useState('');
  const [payMajor, setPayMajor] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payRef, setPayRef] = useState('');
  const [payDate, setPayDate] = useState(() => formatAddisAbabaDateISO());
  const [payNote, setPayNote] = useState('');
  const [planType, setPlanType] = useState<SalePlanType>('full');
  const [instCount, setInstCount] = useState('3');
  const [instInterval, setInstInterval] = useState<InstallmentInterval>('monthly');
  const [firstDueDate, setFirstDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return formatAddisAbabaDateISO(d);
  });
  const [payFieldErrors, setPayFieldErrors] = useState<Record<string, string>>({});
  const [payFormError, setPayFormError] = useState<string | null>(null);

  const activeSort = sorting[0];
  const sortBy: PaymentSortField = activeSort
    ? SORT_COLUMN_MAP[activeSort.id] ?? 'paid_at'
    : 'paid_at';
  const sortDir: 'asc' | 'desc' = activeSort ? (activeSort.desc ? 'desc' : 'asc') : 'desc';

  const dateRangeError = validateDateRange(dateRange.startDate, dateRange.endDate);
  const queryStartDate = dateRange.preset === 'all' ? undefined : dateRange.startDate;
  const queryEndDate = dateRange.preset === 'all' ? undefined : dateRange.endDate;

  const {
    data: pagedResult,
    isLoading,
    isError,
    error,
    refetch,
  } = usePaymentsList(
    {
      startDate: queryStartDate,
      endDate: queryEndDate,
      method: methodFilter === 'all' ? undefined : (methodFilter as PaymentMethod),
      search: search.trim() || undefined,
      sortBy,
      sortDir,
      page: pageIndex,
      pageSize: PAGE_SIZE,
    },
    !dateRangeError,
  );

  const payments = pagedResult?.items ?? [];
  const totalCount = pagedResult?.totalCount ?? 0;

  const summaryQuery = usePaymentSummary(
    {
      startDate: queryStartDate,
      endDate: queryEndDate,
    },
    !dateRangeError,
  );

  const serverDateRangeError =
    (summaryQuery.error instanceof ServiceError && summaryQuery.error.field === 'date_range'
      ? summaryQuery.error.message
      : null) ??
    (error instanceof ServiceError && error.field === 'date_range' ? error.message : null);
  const displayedDateError = dateRangeError ?? serverDateRangeError;

  const payableSalesQuery = usePayableSales(saleSearch, recordOpen);
  const openPayableSales = payableSalesQuery.data ?? [];
  const selectedSale = openPayableSales.find((s) => s.id === selectedSaleId);

  const { recordPayment } = usePaymentMutations();

  const payAmountMinor = majorToMinor(Number(payMajor) || 0);
  const needsPlanSelection = Boolean(selectedSale && !selectedSale.plan_type);
  const installmentPreview = useMemo(() => {
    if (!selectedSale || !needsPlanSelection || planType !== 'installments') return [];
    const financed = Math.max(0, selectedSale.balance_due - Math.max(0, payAmountMinor));
    return generateInstallmentSchedule({
      amountToFinance: financed,
      installmentCount: Math.max(2, Number(instCount) || 2),
      interval: instInterval,
      firstDueDate,
    });
  }, [selectedSale, needsPlanSelection, planType, payAmountMinor, instCount, instInterval, firstDueDate]);

  const openRecordDialog = () => {
    setSaleSearch('');
    setSelectedSaleId('');
    setPayMajor('');
    setPayMethod('cash');
    setPayRef('');
    setPayDate(formatAddisAbabaDateISO());
    setPayNote('');
    setPlanType('full');
    setPayFieldErrors({});
    setPayFormError(null);
    setRecordOpen(true);
  };

  const handleSubmitRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSale || recordPayment.isPending) return;
    setPayFieldErrors({});
    setPayFormError(null);

    if (!Number.isFinite(payAmountMinor) || payAmountMinor <= 0) {
      setPayFieldErrors({ amount: 'Payment amount must be greater than 0.' });
      return;
    }
    if (payAmountMinor > selectedSale.balance_due) {
      setPayFieldErrors({
        amount: `Payment cannot exceed remaining balance (${minorToMajor(selectedSale.balance_due).toLocaleString()} ETB).`,
      });
      return;
    }
    if ((payMethod === 'bank' || payMethod === 'mobile') && !payRef.trim()) {
      setPayFieldErrors({ reference_no: `Reference number is required for ${payMethod} payments.` });
      return;
    }
    if (payDate > formatAddisAbabaDateISO()) {
      setPayFieldErrors({ paid_at: 'Payment date cannot be in the future.' });
      return;
    }
    if (needsPlanSelection && planType === 'full' && payAmountMinor !== selectedSale.balance_due) {
      setPayFieldErrors({ amount: 'Full payment must pay the entire remaining balance.' });
      return;
    }
    if (needsPlanSelection && planType === 'deposit' && payAmountMinor >= selectedSale.balance_due) {
      setPayFieldErrors({ amount: 'Deposit must be less than the remaining balance.' });
      return;
    }

    try {
      const res = await recordPayment.mutateAsync({
        sale_id: selectedSale.id,
        amount: payAmountMinor,
        method: payMethod,
        reference_no: payRef.trim() || undefined,
        paid_at: toAddisAbabaPaidAtISO(payDate),
        note: payNote.trim() || undefined,
        ...(needsPlanSelection
          ? {
              plan_type: planType,
              ...(planType === 'installments'
                ? {
                    installment_count: Number(instCount) || 2,
                    interval: instInterval,
                    first_due_date: firstDueDate,
                  }
                : {}),
            }
          : {}),
      });
      setRecordOpen(false);
      setSelectedSaleId('');
      setPayMajor('');
      setPayRef('');
      setPayNote('');
      setReceiptTarget(res.payment);
    } catch (err) {
      if (err instanceof ServiceError && err.field) {
        setPayFieldErrors({ [err.field]: err.message });
      } else {
        setPayFormError(err instanceof Error ? err.message : 'Unable to record payment.');
      }
    }
  };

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
      enableSorting: false,
      cell: ({ row }) => <span className="text-xs">{row.original.received_by_name}</span>,
    },
    {
      id: 'actions',
      header: 'Receipt',
      enableSorting: false,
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
          <Button onClick={openRecordDialog}>
            <Plus className="h-4 w-4" />
            Record Payment
          </Button>
        }
      />

      {/* Summary Strip */}
      {summaryQuery.isError && !serverDateRangeError ? (
        <Card className="border-danger/30 bg-danger-tint p-4 flex flex-wrap items-center justify-between gap-2 text-sm text-danger">
          <span>
            {summaryQuery.error instanceof Error
              ? summaryQuery.error.message
              : 'Unable to load payment summary.'}
          </span>
          <Button size="sm" variant="outline" onClick={() => summaryQuery.refetch()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Card className="p-4">
            <p className="text-xs font-semibold uppercase text-muted-foreground">
              Cash Collected (Filtered Period)
            </p>
            <div className="mt-1 font-heading text-2xl font-bold">
              {summaryQuery.isLoading ? (
                <Skeleton className="h-8 w-36" />
              ) : (
                <Money amount={summaryQuery.data?.cash_collected ?? 0} formulaKey="cashCollected" />
              )}
            </div>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-semibold uppercase text-muted-foreground">
              Outstanding Balances (As of today)
            </p>
            <div className="mt-1 font-heading text-2xl font-bold">
              {summaryQuery.isLoading ? (
                <Skeleton className="h-8 w-36" />
              ) : (
                <Money
                  amount={summaryQuery.data?.outstanding_balances ?? 0}
                  formulaKey="customerOwes"
                />
              )}
            </div>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-semibold uppercase text-muted-foreground">
              Overdue Installments (As of today)
            </p>
            <div className="mt-1 flex items-center gap-2">
              {summaryQuery.isLoading ? (
                <Skeleton className="h-8 w-16" />
              ) : (
                <>
                  <span className="font-heading text-2xl font-bold tabular-nums">
                    {summaryQuery.data?.overdue_installments ?? 0}
                  </span>
                  {(summaryQuery.data?.overdue_installments ?? 0) > 0 && (
                    <StatusBadge status="Overdue" />
                  )}
                </>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* Filters */}
      <Card className="p-4 space-y-3">
        <DateRangeFilter
          preset={dateRange.preset}
          startDate={dateRange.startDate}
          endDate={dateRange.endDate}
          showYear
          error={displayedDateError}
          onChange={(next) => {
            setDateRange(next);
            setPageIndex(0);
          }}
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search receipt no., customer, or VIN..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPageIndex(0);
              }}
              className="pl-9"
            />
          </div>
          <Select
            value={methodFilter}
            onValueChange={(val) => {
              setMethodFilter(val);
              setPageIndex(0);
            }}
          >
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
        pageSize={PAGE_SIZE}
        isLoading={!dateRangeError && isLoading}
        isError={isError && !serverDateRangeError}
        errorMessage={error instanceof Error ? error.message : undefined}
        onRetry={() => refetch()}
        serverPagination={{
          pageIndex,
          totalCount,
          onPageChange: setPageIndex,
        }}
        serverSorting={{
          sorting,
          onSortingChange: (next) => {
            setSorting(next);
            setPageIndex(0);
          },
        }}
        emptyTitle="No payment records match your filters"
        renderMobileCard={(p) => (
          <Card className="p-4 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-sm">{p.receipt_no}</span>
                  {p.is_refund && <StatusBadge status="Refund" />}
                </div>
                <p className="text-sm font-medium">{p.customer_name}</p>
                <p className="text-xs text-muted-foreground">
                  <Link to={`/portal/sales/${p.sale_id}`} className="text-ember hover:underline">
                    {p.sale_no}
                  </Link>{' '}
                  · {formatDateTime(p.paid_at)}
                </p>
              </div>
              <Money amount={p.amount} highlightRefund className="font-bold text-sm" />
            </div>
            <div className="flex items-center justify-between border-t border-border pt-2 text-xs">
              <Badge variant="outline" className="capitalize">
                {p.method}
              </Badge>
              <Button size="sm" variant="outline" onClick={() => setReceiptTarget(p)}>
                <Printer className="h-3.5 w-3.5" />
                Print
              </Button>
            </div>
          </Card>
        )}
      />

      {/* Record Payment Dialog */}
      <Dialog open={recordOpen} onOpenChange={setRecordOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Record Customer Payment</DialogTitle>
            <DialogDescription>
              Select an open Reserved or Active sale (pending discount approvals are excluded).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitRecord} className="space-y-4">
            {payFormError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-input border border-danger/30 bg-danger-tint px-3 py-2 text-xs text-danger"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{payFormError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="p-sale-search">Find Open Sale</Label>
              <Input
                id="p-sale-search"
                placeholder="Filter open sales by sale no., customer, or VIN..."
                value={saleSearch}
                onChange={(e) => setSaleSearch(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="p-sale">Open Sale *</Label>
              {payableSalesQuery.isError ? (
                <div className="rounded-input border border-danger/30 bg-danger-tint p-2.5 text-xs text-danger flex items-center justify-between">
                  <span>
                    {payableSalesQuery.error instanceof Error
                      ? payableSalesQuery.error.message
                      : 'Unable to load open sales.'}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => payableSalesQuery.refetch()}
                  >
                    Retry
                  </Button>
                </div>
              ) : (
                <Select
                  value={selectedSaleId}
                  onValueChange={(val) => {
                    setSelectedSaleId(val);
                    setPayFieldErrors({});
                    setPayFormError(null);
                    const found = openPayableSales.find((s) => s.id === val);
                    if (found) {
                      setPayMajor(String(minorToMajor(found.balance_due)));
                      setPlanType('full');
                    }
                  }}
                >
                  <SelectTrigger id="p-sale">
                    <SelectValue
                      placeholder={
                        payableSalesQuery.isLoading ? 'Loading open sales...' : 'Select sale...'
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {openPayableSales.length === 0 ? (
                      <div className="px-3 py-2 text-xs text-muted-foreground">
                        No open payable sales found.
                      </div>
                    ) : (
                      openPayableSales.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.sale_no} · {s.customer_name} (Owes ETB{' '}
                          {minorToMajor(s.balance_due).toLocaleString()})
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              )}
            </div>

            {selectedSale && (
              <div className="rounded-input bg-slate-50 p-3 text-xs space-y-1">
                <p className="font-semibold text-foreground">{selectedSale.bike_label}</p>
                <p className="text-muted-foreground">
                  Remaining Balance:{' '}
                  <Money
                    amount={selectedSale.balance_due}
                    className="font-semibold text-foreground"
                  />
                </p>
              </div>
            )}

            {needsPlanSelection && selectedSale && (
              <div className="space-y-3 rounded-input border border-border bg-slate-50 p-3.5">
                <div className="space-y-1.5">
                  <Label htmlFor="p-plan">Payment Plan (First Payment) *</Label>
                  <Select
                    value={planType}
                    onValueChange={(v) => {
                      const nextPlan = v as SalePlanType;
                      setPlanType(nextPlan);
                      if (nextPlan === 'full') {
                        setPayMajor(String(minorToMajor(selectedSale.balance_due)));
                      }
                      setPayFieldErrors((prev) => ({ ...prev, payment_plan: '', amount: '' }));
                    }}
                  >
                    <SelectTrigger id="p-plan">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="full">Full Payment (100%)</SelectItem>
                      <SelectItem value="deposit">Deposit + Balance</SelectItem>
                      <SelectItem value="installments">Installments</SelectItem>
                    </SelectContent>
                  </Select>
                  {payFieldErrors.payment_plan && (
                    <p role="alert" className="text-xs text-danger">
                      {payFieldErrors.payment_plan}
                    </p>
                  )}
                </div>

                {planType === 'installments' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <div className="space-y-1">
                        <Label htmlFor="p-inst-count">Installments</Label>
                        <Input
                          id="p-inst-count"
                          type="number"
                          min={2}
                          max={24}
                          value={instCount}
                          aria-invalid={Boolean(payFieldErrors.installment_count)}
                          onChange={(e) => {
                            setInstCount(e.target.value);
                            setPayFieldErrors((prev) => ({ ...prev, installment_count: '' }));
                          }}
                        />
                        {payFieldErrors.installment_count && (
                          <p role="alert" className="text-xs text-danger">
                            {payFieldErrors.installment_count}
                          </p>
                        )}
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="p-inst-interval">Interval</Label>
                        <Select
                          value={instInterval}
                          onValueChange={(v) => setInstInterval(v as InstallmentInterval)}
                        >
                          <SelectTrigger id="p-inst-interval">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="weekly">Weekly</SelectItem>
                            <SelectItem value="biweekly">Biweekly</SelectItem>
                            <SelectItem value="monthly">Monthly</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="p-inst-due">First Due Date</Label>
                        <Input
                          id="p-inst-due"
                          type="date"
                          value={firstDueDate}
                          aria-invalid={Boolean(payFieldErrors.first_due_date)}
                          onChange={(e) => {
                            setFirstDueDate(e.target.value);
                            setPayFieldErrors((prev) => ({ ...prev, first_due_date: '' }));
                          }}
                        />
                        {payFieldErrors.first_due_date && (
                          <p role="alert" className="text-xs text-danger">
                            {payFieldErrors.first_due_date}
                          </p>
                        )}
                      </div>
                    </div>
                    {installmentPreview.length > 0 && (
                      <div className="rounded border border-border bg-background divide-y divide-border text-xs max-h-28 overflow-y-auto">
                        {installmentPreview.map((row) => (
                          <div
                            key={row.number}
                            className="flex items-center justify-between px-2.5 py-1.5"
                          >
                            <span>
                              #{row.number} · {formatDate(row.due_date)}
                            </span>
                            <Money amount={row.amount} className="font-semibold" />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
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
                  aria-invalid={Boolean(payFieldErrors.amount)}
                  onChange={(e) => {
                    setPayMajor(e.target.value);
                    setPayFieldErrors((prev) => ({ ...prev, amount: '' }));
                  }}
                  required
                />
                {payFieldErrors.amount && (
                  <p role="alert" className="text-xs text-danger">
                    {payFieldErrors.amount}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="p-method">Method *</Label>
                <Select
                  value={payMethod}
                  onValueChange={(v) => {
                    setPayMethod(v as PaymentMethod);
                    setPayFieldErrors((prev) => ({ ...prev, method: '', reference_no: '' }));
                  }}
                >
                  <SelectTrigger id="p-method">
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
                  aria-invalid={Boolean(payFieldErrors.reference_no)}
                  onChange={(e) => {
                    setPayRef(e.target.value);
                    setPayFieldErrors((prev) => ({ ...prev, reference_no: '' }));
                  }}
                  required
                />
                {payFieldErrors.reference_no && (
                  <p role="alert" className="text-xs text-danger">
                    {payFieldErrors.reference_no}
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="p-date">Payment Date</Label>
                <Input
                  id="p-date"
                  type="date"
                  max={formatAddisAbabaDateISO()}
                  value={payDate}
                  aria-invalid={Boolean(payFieldErrors.paid_at)}
                  onChange={(e) => {
                    setPayDate(e.target.value);
                    setPayFieldErrors((prev) => ({ ...prev, paid_at: '' }));
                  }}
                  required
                />
                {payFieldErrors.paid_at && (
                  <p role="alert" className="text-xs text-danger">
                    {payFieldErrors.paid_at}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="p-note">Note</Label>
                <Input
                  id="p-note"
                  value={payNote}
                  aria-invalid={Boolean(payFieldErrors.note)}
                  onChange={(e) => {
                    setPayNote(e.target.value);
                    setPayFieldErrors((prev) => ({ ...prev, note: '' }));
                  }}
                />
                {payFieldErrors.note && (
                  <p role="alert" className="text-xs text-danger">
                    {payFieldErrors.note}
                  </p>
                )}
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRecordOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!selectedSaleId || recordPayment.isPending}
              >
                {recordPayment.isPending ? 'Saving...' : 'Save Payment'}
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
          {receiptTarget && (
            <ReceiptView
              payment={receiptTarget}
              remainingBalance={receiptTarget.remaining_balance_after}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
